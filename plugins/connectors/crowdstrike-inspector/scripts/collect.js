#!/usr/bin/env node

import { realpathSync } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { pathToFileURL } from 'node:url';

const CONFIG_DIR = process.env.CLAUDE_GRC_CONFIG_DIR || path.join(os.homedir(), '.config', 'claude-grc');
const CONFIG_FILE = path.join(CONFIG_DIR, 'connectors', 'crowdstrike-inspector.yaml');
const ENV_FILE = path.join(CONFIG_DIR, 'connectors', 'crowdstrike-inspector.env');
const CACHE_DIR = path.join(os.homedir(), '.cache', 'claude-grc', 'findings', 'crowdstrike-inspector');
const RUNS_LOG = path.join(os.homedir(), '.cache', 'claude-grc', 'runs.log');
const SOURCE = 'crowdstrike-inspector';
const SOURCE_VERSION = '0.1.0';
const EXIT = { OK: 0, USAGE: 2, AUTH: 2, PARTIAL: 4, NOT_CONFIGURED: 5 };

// Findings and the run log say where the organization is weak: only this user may read them.
process.umask(0o077);

async function main(argv) {
  const args = parseArgs(argv);
  if (args.help) {
    process.stdout.write(usage());
    return;
  }
  let config;
  try { config = parseYaml(await fs.readFile(CONFIG_FILE, 'utf8')); }
  catch { fail(EXIT.NOT_CONFIGURED, `config missing (${CONFIG_FILE}). Run /crowdstrike-inspector:setup first.`); }
  const env = await loadEnv();
  const baseUrl = config.base_url || process.env.FALCON_BASE_URL || 'https://api.crowdstrike.com';
  const clientId = process.env.FALCON_CLIENT_ID || env.FALCON_CLIENT_ID;
  const clientSecret = process.env.FALCON_CLIENT_SECRET || env.FALCON_CLIENT_SECRET;
  const limit = args.limit || config.defaults?.limit || 100;
  if (!clientId || !clientSecret) fail(EXIT.AUTH, 'missing Falcon client id/secret.');

  const token = await getToken(baseUrl, clientId, clientSecret);
  const runId = makeRunId();
  const collectedAt = new Date().toISOString();
  const startedAt = Date.now();
  const errors = [];
  const findings = [];

  const hostIds = await probe(baseUrl, `/devices/queries/devices/v1?limit=${limit}`, token);
  if (hostIds.ok) {
    const ids = hostIds.raw?.resources || [];
    const total = Math.max(ids.length, hostIds.raw?.meta?.pagination?.total || 0);
    let read = 0;
    let detailsError = null;
    // The details endpoint takes at most 100 IDs per request.
    for (let i = 0; i < ids.length && !detailsError; i += 100) {
      const details = await probe(baseUrl, `/devices/entities/devices/v2?ids=${ids.slice(i, i + 100).map(encodeURIComponent).join('&ids=')}`, token);
      detailsError = details.error;
      for (const host of details.raw?.resources || []) {
        findings.push(hostFinding(host, { runId, collectedAt, baseUrl }));
        read++;
      }
    }
    if (detailsError) errors.push({ endpoint: 'host-details', error: detailsError });
    const gap = detailsError ? `Falcon host details could not be read: ${detailsError}`
      : total === 0 ? 'Falcon returned no hosts. Check that the sensor is deployed and that the API client may read hosts.'
        : read < total ? `Only ${read} of ${total} Falcon hosts were checked. Raise --limit to check the rest.` : null;
    if (gap) findings.push(tenantFinding({ runId, collectedAt, baseUrl }, [inconclusive('END-04', gap)], { hosts_total: total, hosts_read: read }));
  } else {
    errors.push({ endpoint: 'host-ids', error: hostIds.error });
    findings.push(tenantFinding({ runId, collectedAt, baseUrl }, [inconclusive('END-04', `Falcon host inventory could not be read: ${hostIds.error}`)], { hostIds: hostIds.raw }));
  }

  // These lists say what exists, not whether it is set up well, so a person has to look.
  for (const [name, endpoint, control, check] of [
    ['prevention policies', '/policy/queries/prevention/v1?limit=1', 'CFG-02', 'Check in the Falcon console that every host group has an enabled prevention policy with the settings you require.'],
    ['host groups', '/devices/queries/host-groups/v1?limit=1', 'AST-02', 'Check in the Falcon console that every host belongs to the right host group.']
  ]) {
    const res = await probe(baseUrl, endpoint, token);
    const total = res.raw?.meta?.pagination?.total ?? null;
    findings.push(tenantFinding({ runId, collectedAt, baseUrl }, [
      inconclusive(control, res.ok ? `CrowdStrike ${name} found: ${total ?? 'unknown'}. ${check}` : `CrowdStrike ${name} could not be evaluated: ${res.error}`)
    ], { [name.replaceAll(' ', '_')]: { total } }));
    if (!res.ok) errors.push({ endpoint: name, error: res.error });
  }
  findings.push(tenantFinding({ runId, collectedAt, baseUrl }, [
    inconclusive('MON-01.2', 'This connector does not read Falcon detection settings. Check in the Falcon console that detections are on, that someone reviews them, and that exclusions are justified.')
  ], {}));

  await fs.mkdir(CACHE_DIR, { recursive: true });
  // Earlier versions left this folder, and what they wrote in it, open to other users.
  await fs.chmod(path.dirname(RUNS_LOG), 0o700);
  const cachePath = path.join(CACHE_DIR, `${runId}.json`);
  await fs.writeFile(cachePath, JSON.stringify(findings, null, 2));
  const counters = { pass: 0, fail: 0, inconclusive: 0, not_applicable: 0, skipped: 0 };
  const severities = { critical: 0, high: 0, medium: 0, low: 0, info: 0 };
  const failingSeverities = { critical: 0, high: 0, medium: 0, low: 0, info: 0 };
  for (const doc of findings) for (const ev of doc.evaluations) {
    counters[ev.status] = (counters[ev.status] || 0) + 1;
    if (ev.severity) severities[ev.severity] = (severities[ev.severity] || 0) + 1;
    if (ev.status === 'fail' && ev.severity) failingSeverities[ev.severity] = (failingSeverities[ev.severity] || 0) + 1;
  }
  const manifest = { source: SOURCE, run_id: runId, started_at: new Date(startedAt).toISOString(), duration_ms: Date.now() - startedAt, scope: baseUrl, resources: findings.length, evaluations: findings.reduce((n, d) => n + d.evaluations.length, 0), counters, severities, failing_severities: failingSeverities, errors: errors.length };
  await fs.appendFile(RUNS_LOG, JSON.stringify(manifest) + '\n');
  if (args.output === 'json') process.stdout.write(JSON.stringify({ run_id: runId, cache_path: cachePath, summary: manifest }, null, 2) + '\n');
  else if (args.output !== 'silent') process.stdout.write(`${SOURCE}: ${findings.length} resources, ${manifest.evaluations} evaluations, ${counters.fail || 0} failing, ${counters.inconclusive || 0} inconclusive.\n`);
  process.exit(errors.length ? EXIT.PARTIAL : EXIT.OK);
}

function hostFinding(host, ctx) {
  const ageDays = (Date.now() - Date.parse(host.last_seen)) / 86400000;
  const status = String(host.status || '').toLowerCase();
  const ev = Number.isNaN(ageDays) && !status.includes('offline')
    ? inconclusive('END-04', `Falcon did not say when host '${host.hostname || host.device_id}' was last seen.`)
    : ageDays > 7 || status.includes('offline')
    ? failHigh('END-04', `Falcon host '${host.hostname || host.device_id}' has stale/offline sensor telemetry.`, 'Restore Falcon sensor coverage or formally retire the endpoint from inventory.')
    : pass('END-04', `Falcon host '${host.hostname || host.device_id}' has recent sensor telemetry.`);
  // The full record also names the last user who signed in; keep only what the check used.
  const { device_id, hostname, platform_name, os_version, agent_version, last_seen } = host;
  const raw = { host: { device_id, hostname, platform_name, os_version, agent_version, last_seen, status: host.status } };
  return doc(ctx, 'crowdstrike_host', host.device_id || host.id || host.hostname, [ev], raw, { hostname: host.hostname || null, platform: host.platform_name || null });
}

function tenantFinding(ctx, evaluations, raw) {
  return doc(ctx, 'crowdstrike_tenant', ctx.baseUrl, evaluations, raw, {});
}

function doc(ctx, type, id, evaluations, raw, metadata) {
  return { schema_version: '1.0.0', source: SOURCE, source_version: SOURCE_VERSION, run_id: ctx.runId, collected_at: ctx.collectedAt, resource: { type, id: String(id), uri: ctx.baseUrl, region: null, account_id: ctx.baseUrl }, evaluations, raw_attributes: raw, metadata };
}

async function getToken(baseUrl, clientId, clientSecret) {
  const body = new URLSearchParams({ client_id: clientId, client_secret: clientSecret });
  const response = await fetch(`${baseUrl.replace(/\/$/, '')}/oauth2/token`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body })
    .catch(err => fail(1, `could not reach ${baseUrl}: ${err.cause?.message || err.message}`));
  const json = await response.json().catch(() => ({}));
  if (!response.ok || !json.access_token) fail(EXIT.AUTH, json.errors?.[0]?.message || json.error || `Falcon auth failed: ${response.status}`);
  return json.access_token;
}

async function probe(baseUrl, endpoint, token) {
  try {
    const response = await fetch(`${baseUrl.replace(/\/$/, '')}${endpoint}`, { headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' } });
    const raw = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(raw.errors?.[0]?.message || raw.error || `http_${response.status}`);
    return { ok: true, raw, error: null };
  } catch (err) {
    return { ok: false, raw: null, error: err.message };
  }
}

async function loadEnv() {
  try {
    const text = await fs.readFile(ENV_FILE, 'utf8');
    return Object.fromEntries(text.split(/\r?\n/).map(l => l.match(/^([A-Z0-9_]+)="?(.*?)"?$/)).filter(Boolean).map(m => [m[1], m[2]]));
  } catch { return {}; }
}

function usage() {
  return `Usage: node collect.js [options]

Collect CrowdStrike Falcon endpoint posture and emit v1 findings.

Options:
  --output=<fmt>  summary (default) | json | silent
  --limit=<n>     Host ID cap (default: 100)
  --quiet         Suppress stderr progress logs
  -h, --help      Show this help message and exit
`;
}

function parseArgs(argv) {
  const out = { output: 'summary', quiet: false, limit: 0, help: false };
  for (const tok of argv) {
    if (tok === '--help' || tok === '-h') { out.help = true; return out; }
    if (!tok.startsWith('--')) continue;
    const [k, v] = tok.slice(2).split('=');
    if (k === 'output' && ['summary', 'json', 'silent'].includes(v)) out.output = v;
    else if (k === 'quiet') out.quiet = true;
    else if (k === 'limit') out.limit = parseInt(v, 10);
    else fail(EXIT.USAGE, `Unknown flag: --${k}`);
  }
  return out;
}

function pass(controlId, message) { return { control_framework: 'SCF', control_id: controlId, status: 'pass', severity: 'info', message }; }
function inconclusive(controlId, message) { return { control_framework: 'SCF', control_id: controlId, status: 'inconclusive', severity: 'info', message }; }
function failHigh(controlId, message, summary) { return { control_framework: 'SCF', control_id: controlId, status: 'fail', severity: 'high', message, remediation: { summary, ref: 'engineer://generate-implementation/crowdstrike_sensor_coverage', effort_hours: 1, automation: 'manual' } }; }
function parseYaml(text) {
  const out = {};
  const stack = [{ indent: -1, obj: out }];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/\s+$/, '');
    if (!line || line.trimStart().startsWith('#')) continue;
    const indent = line.search(/\S/);
    while (stack.length > 1 && indent <= stack[stack.length - 1].indent) stack.pop();
    const parent = stack[stack.length - 1].obj;
    const m = line.slice(indent).match(/^([A-Za-z0-9_-]+):\s*(.*)$/);
    if (!m) continue;
    const key = m[1];
    let val = m[2];
    if (val.startsWith('#')) val = '';
    if (val === '') {
      const child = {};
      parent[key] = child;
      stack.push({ indent, obj: child });
    } else {
      const quoted = val.match(/^(["'])(.*?)\1/);
      if (quoted) val = quoted[2];
      else {
        val = val.replace(/\s+#.*$/, '');
        if (val === 'true' || val === 'false') val = val === 'true';
        else if (/^-?\d+(\.\d+)?$/.test(val)) val = Number(val);
      }
      parent[key] = val;
    }
  }
  return out;
}
function makeRunId() { return `${new Date().toISOString().replace(/[-:.TZ]/g, '').slice(0, 14)}-${crypto.randomBytes(4).toString('hex')}`; }
function fail(code, msg) { process.stderr.write(`[${SOURCE}] ${msg}\n`); process.exit(code); }
// `process.argv[1]` is undefined under `node --eval` and some embedders, where
// pathToFileURL would throw; treat those as non-CLI rather than crashing on import.
const invokedFromCLI = process.argv[1] !== undefined
  && import.meta.url === (() => { try { return pathToFileURL(realpathSync(process.argv[1])).href; } catch { return null; } })();

if (invokedFromCLI) {
  main(process.argv.slice(2)).catch(err => { process.stderr.write(`[${SOURCE}] unhandled error: ${err.stack || err.message}\n`); process.exit(1); });
}

export { parseYaml };
