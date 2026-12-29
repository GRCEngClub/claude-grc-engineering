#!/usr/bin/env node
import { realpathSync } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
const execFileP = promisify(execFile);
const CONFIG_DIR = process.env.CLAUDE_GRC_CONFIG_DIR || path.join(os.homedir(), '.config', 'claude-grc');
const CONFIG_FILE = path.join(CONFIG_DIR, 'connectors', 'snowflake-inspector.yaml');
const CACHE_DIR = path.join(os.homedir(), '.cache', 'claude-grc', 'findings', 'snowflake-inspector');
const RUNS_LOG = path.join(os.homedir(), '.cache', 'claude-grc', 'runs.log');
const SOURCE = 'snowflake-inspector', SOURCE_VERSION = '0.1.0';
const EXIT = { OK: 0, USAGE: 2, AUTH: 2, PARTIAL: 4, NOT_CONFIGURED: 5 };
// Findings and the run log say where the organization is weak: only this user may read them.
process.umask(0o077);

async function main(argv) {
  const args = parseArgs(argv);
  let config; try { config = parseYaml(await fs.readFile(CONFIG_FILE, 'utf8')); } catch { fail(EXIT.NOT_CONFIGURED, `config missing (${CONFIG_FILE}). Run /snowflake-inspector:setup first.`); }
  if (!config.account) fail(EXIT.NOT_CONFIGURED, `config (${CONFIG_FILE}) has no 'account'. Re-run /snowflake-inspector:setup.`);
  const startedAt = Date.now(), runId = makeRunId(), collectedAt = new Date().toISOString();
  const ctx = { runId, collectedAt, account: String(config.account) };
  const findings = [], errors = [];
  // User IDs, not names: names are often email addresses.
  const checks = [
    ['users', "select user_id, type, has_mfa, disabled from snowflake.account_usage.users where deleted_on is null"],
    ['network_policy', "show parameters like 'NETWORK_POLICY' in account"],
    ['masking_policies', "select count(*) as count from snowflake.account_usage.masking_policies where deleted is null"],
    ['row_access_policies', "select count(*) as count from snowflake.account_usage.row_access_policies where deleted is null"],
    ['databases', "show databases"]
  ];
  const results = {}, raw = {};
  for (const [name, sql] of checks) {
    const res = results[name] = await snowsql(config, sql);
    // Every further query would sign in again, and repeated failures can lock the user out.
    if (!res.ok && CANNOT_CONNECT.test(res.error)) fail(EXIT.AUTH, `Snowflake sign-in failed: ${res.error}`);
    raw[name] = res.ok ? res.rows : res.error;
    if (!res.ok) errors.push({ check: name, error: res.error });
  }
  if (results.databases.ok) raw.databases = results.databases.rows.map(({ name, kind, retention_time }) => ({ name, kind, retention_time }));
  findings.push(tenant(ctx, [
    evalMfa(results.users),
    evalNetworkPolicy(results.network_policy),
    evalCount(results.masking_policies, 'DCH-03.2', 'masking policies', 'cover every column with sensitive data'),
    evalCount(results.row_access_policies, 'IAC-20.1', 'row access policies', 'cover every table that needs them'),
    inconclusive('IAC-25', 'This connector does not read Snowflake session policies. Check that a session policy with a suitable SESSION_IDLE_TIMEOUT_MINS is set on the account.'),
    evalRetention(results.databases, config.defaults?.min_retention_days || 1)
  ], raw));
  await fs.mkdir(CACHE_DIR, { recursive: true });
  // Earlier versions left this folder, and what they wrote in it, open to other users.
  await fs.chmod(path.dirname(RUNS_LOG), 0o700);
  const cachePath = path.join(CACHE_DIR, `${runId}.json`);
  await fs.writeFile(cachePath, JSON.stringify(findings, null, 2));
  const counters = { pass: 0, fail: 0, inconclusive: 0, not_applicable: 0, skipped: 0 }, severities = { critical: 0, high: 0, medium: 0, low: 0, info: 0 }, failing_severities = { critical: 0, high: 0, medium: 0, low: 0, info: 0 };
  for (const d of findings) for (const e of d.evaluations) { counters[e.status]++; if (e.severity) severities[e.severity]++; if (e.status === 'fail' && e.severity) failing_severities[e.severity]++; }
  const manifest = { source: SOURCE, run_id: runId, started_at: new Date(startedAt).toISOString(), duration_ms: Date.now() - startedAt, scope: config.account, resources: findings.length, evaluations: findings[0].evaluations.length, counters, severities, failing_severities, errors: errors.length };
  await fs.appendFile(RUNS_LOG, JSON.stringify(manifest) + '\n');
  if (args.output === 'json') process.stdout.write(JSON.stringify({ run_id: runId, cache_path: cachePath, summary: manifest }, null, 2) + '\n');
  else if (args.output !== 'silent') process.stdout.write(`${SOURCE}: ${findings.length} resources, ${manifest.evaluations} evaluations, ${counters.fail} failing, ${counters.inconclusive} inconclusive.\n`);
  process.exit(errors.length ? EXIT.PARTIAL : EXIT.OK);
}
// SnowSQL's error when it cannot sign in, whatever the reason.
const CANNOT_CONNECT = /\b250001\b/;
async function snowsql(config, sql) {
  const argv = ['-a', config.account, '-u', config.user, '-q', sql, '-o', 'output_format=json', '-o', 'friendly=false', '-o', 'timing=false', '-o', 'exit_on_error=true'];
  if (config.warehouse) argv.splice(4, 0, '-w', config.warehouse);
  if (config.role) argv.splice(4, 0, '-r', config.role);
  try {
    const { stdout } = await execFileP('snowsql', argv, { maxBuffer: 10 * 1024 * 1024 });
    let parsed;
    try { parsed = JSON.parse(stdout); } catch { throw new Error(firstLine(stdout) || 'SnowSQL returned nothing'); }
    return { ok: true, rows: Array.isArray(parsed) ? parsed : parsed.data || [] };
  } catch (e) {
    if (e.code === 'ENOENT') fail(EXIT.NOT_CONFIGURED, 'snowsql not found. Install SnowSQL, then run /snowflake-inspector:setup.');
    return { ok: false, error: firstLine(e.stderr) || firstLine(e.stdout) || e.message };
  }
}
function firstLine(text) { return String(text || '').trim().split('\n')[0]; }
// Snowflake does not let these user types enroll in MFA or sign in with a password.
const NO_MFA_POSSIBLE = ['SERVICE', 'SERVICE_AGENT', 'SNOWFLAKE_SERVICE'];
function evalMfa({ ok, rows, error }) {
  if (!ok) return inconclusive('IAC-06', `Snowflake user MFA posture could not be evaluated: ${error}`);
  const active = rows.filter(r => !truthy(r.DISABLED ?? r.disabled) && !NO_MFA_POSSIBLE.includes(r.TYPE ?? r.type));
  if (!active.length) return inconclusive('IAC-06', 'Snowflake returned no active users. Check that the role may read SNOWFLAKE.ACCOUNT_USAGE.USERS.');
  const noMfa = active.filter(r => !truthy(r.HAS_MFA ?? r.has_mfa));
  return noMfa.length ? failHigh('IAC-06', `${noMfa.length} active Snowflake user(s) do not show MFA enabled.`, 'Require MFA or federated SSO controls for Snowflake users.') : pass('IAC-06', 'All inspected active Snowflake users show MFA enabled.');
}
function evalNetworkPolicy({ ok, rows, error }) {
  if (!ok) return inconclusive('NET-04', `Snowflake network policies could not be evaluated: ${error}`);
  const active = rows[0]?.value ?? rows[0]?.VALUE;
  return active ? pass('NET-04', `Network policy '${active}' is active for the Snowflake account.`) : inconclusive('NET-04', 'No network policy is active for the whole Snowflake account. Check whether every user and integration has its own.');
}
// A policy protects nothing until it is attached, and the API cannot say what is sensitive.
function evalCount({ ok, rows, error }, control, label, check) {
  if (!ok) return inconclusive(control, `Snowflake ${label} could not be evaluated: ${error}`);
  const count = Number(rows[0]?.COUNT ?? rows[0]?.count ?? 0);
  return inconclusive(control, count > 0 ? `Snowflake account has ${count} ${label}. Check that they ${check}.` : `No Snowflake ${label} were detected; verify applicability for sensitive datasets.`);
}
function evalRetention({ ok, rows, error }, minDays) {
  if (!ok) return inconclusive('BCD-11', `Snowflake data retention settings could not be evaluated: ${error}`);
  // Shared, imported and application databases are not the account's own data.
  const own = rows.filter(r => r.kind === 'STANDARD' && !r.origin);
  if (!own.length) return inconclusive('BCD-11', 'The role sees no databases of this account. Check that it may read them.');
  const short = own.filter(r => !(Number(r.retention_time || 0) >= minDays));
  return short.length
    ? failHigh('BCD-11', `${short.length} of ${own.length} Snowflake database(s) keep changed or deleted data for less than ${minDays} day(s): ${short.slice(0, 5).map(r => r.name).join(', ')}${short.length > 5 ? ', ...' : ''}.`, `Set DATA_RETENTION_TIME_IN_DAYS to at least ${minDays} on these databases.`)
    : pass('BCD-11', `All ${own.length} Snowflake database(s) this role can see keep changed or deleted data for at least ${minDays} day(s).`);
}
function tenant(ctx, evaluations, raw) { return { schema_version: '1.0.0', source: SOURCE, source_version: SOURCE_VERSION, run_id: ctx.runId, collected_at: ctx.collectedAt, resource: { type: 'snowflake_account', id: ctx.account, uri: null, region: null, account_id: ctx.account }, evaluations, raw_attributes: raw, metadata: {} }; }
function truthy(v) { return ['true', 'yes', '1', 'y'].includes(String(v).toLowerCase()); }
function pass(id, message) { return { control_framework: 'SCF', control_id: id, status: 'pass', severity: 'info', message }; }
function inconclusive(id, message) { return { control_framework: 'SCF', control_id: id, status: 'inconclusive', severity: 'info', message }; }
function failHigh(id, message, summary) { return { control_framework: 'SCF', control_id: id, status: 'fail', severity: 'high', message, remediation: { summary, ref: 'engineer://generate-implementation/snowflake_security', effort_hours: 1, automation: 'manual' } }; }
const USAGE = `Usage: node collect.js [--output=summary|json|silent] [--quiet] [-h|--help]

Queries Snowflake ACCOUNT_USAGE via snowsql and writes Findings to ~/.cache/claude-grc/findings/snowflake-inspector/.
`;
function parseArgs(argv) { const out = { output: 'summary', quiet: false }; for (const tok of argv) { if (tok === '--help' || tok === '-h') { process.stdout.write(USAGE); process.exit(0); } if (!tok.startsWith('--')) continue; const [k, v] = tok.slice(2).split('='); if (k === 'output' && ['summary', 'json', 'silent'].includes(v)) out.output = v; else if (k === 'quiet') out.quiet = true; else fail(EXIT.USAGE, `Unknown flag: --${k}`); } return out; }
function parseYaml(text) { const out = { defaults: {} }; let inDefaults = false; for (const line of text.split(/\r?\n/)) { if (line.startsWith('defaults:')) { inDefaults = true; continue; } const m = line.match(/^(\s*)([A-Za-z0-9_-]+):\s*"?([^"]*)"?$/); if (m) (inDefaults && m[1] ? out.defaults : out)[m[2]] = /^\d+$/.test(m[3]) ? Number(m[3]) : m[3]; } return out; }
function makeRunId() { return `${new Date().toISOString().replace(/[-:.TZ]/g, '').slice(0, 14)}-${crypto.randomBytes(4).toString('hex')}`; }
function fail(code, msg) { process.stderr.write(`[${SOURCE}] ${msg}\n`); process.exit(code); }
// `process.argv[1]` is undefined under `node --eval` and some embedders, where
// pathToFileURL would throw; treat those as non-CLI rather than crashing on import.
const invokedFromCLI = process.argv[1] !== undefined
  && import.meta.url === (() => { try { return pathToFileURL(realpathSync(process.argv[1])).href; } catch { return null; } })();

if (invokedFromCLI) {
  main(process.argv.slice(2)).catch(e => { process.stderr.write(`[${SOURCE}] unhandled error: ${e.stack || e.message}\n`); process.exit(1); });
}
