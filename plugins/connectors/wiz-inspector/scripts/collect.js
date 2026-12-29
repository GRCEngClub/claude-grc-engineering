#!/usr/bin/env node
import { realpathSync } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { pathToFileURL } from 'node:url';

const CONFIG_DIR = process.env.CLAUDE_GRC_CONFIG_DIR || path.join(os.homedir(), '.config', 'claude-grc');
const CONFIG_FILE = path.join(CONFIG_DIR, 'connectors', 'wiz-inspector.yaml');
const ENV_FILE = path.join(CONFIG_DIR, 'connectors', 'wiz-inspector.env');
const CACHE_DIR = path.join(os.homedir(), '.cache', 'claude-grc', 'findings', 'wiz-inspector');
const RUNS_LOG = path.join(os.homedir(), '.cache', 'claude-grc', 'runs.log');
const SOURCE = 'wiz-inspector';
const SOURCE_VERSION = '0.1.0';
const EXIT = { OK: 0, USAGE: 2, AUTH: 2, PARTIAL: 4, NOT_CONFIGURED: 5 };

const QUERIES = {
  configurationFindings: `query ConfigurationFindings($first: Int, $after: String, $filterBy: ConfigurationFindingFilters) {
    configurationFindings(first: $first, after: $after, filterBy: $filterBy) {
      nodes {
        id name title severity status result cloudPlatform
        resource { id name type nativeType subscriptionId cloudAccountId region }
        project { id name }
        control { id name }
        frameworkCategories { name }
      }
      pageInfo { hasNextPage endCursor }
    }
  }`,
  issues: `query Issues($first: Int, $after: String, $filterBy: IssueFilters) {
    issues(first: $first, after: $after, filterBy: $filterBy) {
      nodes {
        id title severity status type createdAt
        entitySnapshot { id name type nativeType subscriptionId cloudAccountId region }
        project { id name }
        frameworkCategories { name }
      }
      pageInfo { hasNextPage endCursor }
    }
  }`,
  vulnerabilities: `query Vulnerabilities($first: Int, $after: String, $filterBy: VulnerabilityFilters) {
    vulnerabilities(first: $first, after: $after, filterBy: $filterBy) {
      nodes {
        id name severity status firstDetectedAt cveIds
        vulnerableAsset { id name type nativeType subscriptionId cloudAccountId region }
        project { id name }
        frameworkCategories { name }
      }
      pageInfo { hasNextPage endCursor }
    }
  }`,
  cloudResources: `query CloudResources($first: Int, $after: String, $filterBy: CloudResourceFilters) {
    cloudResources(first: $first, after: $after, filterBy: $filterBy) {
      nodes {
        id name type nativeType cloudPlatform subscriptionId cloudAccountId region
        project { id name }
      }
      pageInfo { hasNextPage endCursor }
    }
  }`
};

// Findings and the run log say where the organization is weak: only this user may read them.
process.umask(0o077);

async function main(argv) {
  const args = parseArgs(argv);
  let config;
  try { config = parseYaml(await fs.readFile(CONFIG_FILE, 'utf8')); }
  catch { fail(EXIT.NOT_CONFIGURED, `config missing (${CONFIG_FILE}). Run /wiz-inspector:setup first.`); }

  const env = await loadEnv();
  const authUrl = process.env.WIZ_AUTH_URL || config.auth_url || 'https://auth.app.wiz.io/oauth/token';
  const apiUrl = process.env.WIZ_API_URL || config.api_url;
  const clientIdEnv = config.client_id_env || 'WIZ_CLIENT_ID';
  const clientSecretEnv = config.client_secret_env || 'WIZ_CLIENT_SECRET';
  const clientId = process.env[clientIdEnv] || process.env.WIZ_CLIENT_ID || env.WIZ_CLIENT_ID;
  const clientSecret = process.env[clientSecretEnv] || process.env.WIZ_CLIENT_SECRET || env.WIZ_CLIENT_SECRET;
  const projectId = args.projectId || process.env.WIZ_PROJECT_ID || config.project_id || '';
  const limit = args.limit || config.defaults?.limit || 100;
  const fixtureDir = args.fixtureDir || process.env.WIZ_FIXTURE_DIR || '';
  if (!apiUrl || !clientId || !clientSecret) fail(EXIT.AUTH, 'missing Wiz API URL, client id, or client secret.');

  const startedAt = Date.now(), runId = makeRunId(), collectedAt = new Date().toISOString();
  const ctx = {
    runId,
    collectedAt,
    apiUrl,
    region: regionFromUrl(apiUrl),
    projectId,
    scopeType: projectId ? 'project' : 'tenant',
    fixtureDir
  };
  const findings = [], errors = [];
  const token = await getToken(authUrl, clientId, clientSecret, fixtureDir);

  const filterBy = projectId ? { project: [projectId] } : undefined;
  // Inventory first: "no open findings" only means something where Wiz sees resources.
  await collectInventory(apiUrl, token, limit, filterBy, ctx, findings, errors);
  await collectConfigurationFindings(apiUrl, token, limit, filterBy, ctx, findings, errors);
  await collectIssues(apiUrl, token, limit, filterBy, ctx, findings, errors);
  await collectVulnerabilities(apiUrl, token, limit, filterBy, ctx, findings, errors);

  await fs.mkdir(CACHE_DIR, { recursive: true });
  // Earlier versions left this folder, and what they wrote in it, open to other users.
  await fs.chmod(path.dirname(RUNS_LOG), 0o700);
  const cachePath = path.join(CACHE_DIR, `${runId}.json`);
  await fs.writeFile(cachePath, JSON.stringify(findings, null, 2));
  const manifest = summarize(findings, {
    source: SOURCE,
    run_id: runId,
    started_at: new Date(startedAt).toISOString(),
    duration_ms: Date.now() - startedAt,
    scope: apiUrl,
    scope_type: ctx.scopeType,
    project_id: projectId || null,
    resources: findings.length,
    errors: errors.length
  });
  await fs.mkdir(path.dirname(RUNS_LOG), { recursive: true });
  await fs.appendFile(RUNS_LOG, JSON.stringify(manifest) + '\n');
  if (args.output === 'json') process.stdout.write(JSON.stringify({ run_id: runId, cache_path: cachePath, summary: manifest, errors }, null, 2) + '\n');
  else if (args.output !== 'silent') {
    process.stdout.write(`${SOURCE}: ${findings.length} resources, ${manifest.evaluations} evaluations, ${manifest.counters.fail} failing, ${manifest.counters.inconclusive} inconclusive.\n`);
    if (errors.length) process.stdout.write(`(${errors.length} partial errors)\n`);
  }
  process.exit(errors.length ? EXIT.PARTIAL : EXIT.OK);
}

async function collectConfigurationFindings(apiUrl, token, limit, filterBy, ctx, findings, errors) {
  const res = await collectConnection(apiUrl, token, 'configurationFindings', QUERIES.configurationFindings, limit, filterBy, ctx);
  if (!res.ok) return recordError('configurationFindings', 'CFG-01', res.error, ctx, findings, errors);
  if (res.truncated) recordTruncation('configurationFindings', 'CFG-01', res, ctx, findings, errors);
  else if (res.rows.length === 0) findings.push(tenant(ctx, [noneOpen('CFG-01', 'configuration findings', ctx)], { configurationFindings: [] }, { pages: res.pages, resource_count: 0 }));
  for (const row of res.rows) findings.push(wizFinding(ctx, 'wiz_configuration_finding', row.id, row, [openRiskEval(mapControl(row, 'CFG-01'), row, 'configuration finding', 'wiz_configuration_finding')], { pages: res.pages }));
}

async function collectIssues(apiUrl, token, limit, filterBy, ctx, findings, errors) {
  const res = await collectConnection(apiUrl, token, 'issues', QUERIES.issues, limit, filterBy, ctx);
  if (!res.ok) return recordError('issues', 'RSK-01', res.error, ctx, findings, errors);
  if (res.truncated) recordTruncation('issues', 'RSK-01', res, ctx, findings, errors);
  else if (res.rows.length === 0) findings.push(tenant(ctx, [noneOpen('RSK-01', 'issues', ctx)], { issues: [] }, { pages: res.pages, resource_count: 0 }));
  for (const row of res.rows) findings.push(wizFinding(ctx, 'wiz_issue', row.id, row, [openRiskEval(mapControl(row, 'RSK-01'), row, 'issue', 'wiz_issue')], { pages: res.pages }));
}

async function collectVulnerabilities(apiUrl, token, limit, filterBy, ctx, findings, errors) {
  const res = await collectConnection(apiUrl, token, 'vulnerabilities', QUERIES.vulnerabilities, limit, filterBy, ctx);
  if (!res.ok) return recordError('vulnerabilities', 'VPM-02', res.error, ctx, findings, errors);
  if (res.truncated) recordTruncation('vulnerabilities', 'VPM-02', res, ctx, findings, errors);
  else if (res.rows.length === 0) findings.push(tenant(ctx, [noneOpen('VPM-02', 'vulnerabilities', ctx)], { vulnerabilities: [] }, { pages: res.pages, resource_count: 0 }));
  for (const row of res.rows) findings.push(wizFinding(ctx, 'wiz_vulnerability', row.id, row, [openRiskEval(mapControl(row, 'VPM-02'), row, 'vulnerability', 'wiz_vulnerability')], { pages: res.pages }));
}

async function collectInventory(apiUrl, token, limit, filterBy, ctx, findings, errors) {
  const res = await collectConnection(apiUrl, token, 'cloudResources', QUERIES.cloudResources, limit, filterBy, ctx);
  if (!res.ok) return recordError('cloudResources', 'AST-01', res.error, ctx, findings, errors);
  const evals = res.truncated
    ? [inconclusive('AST-01', `Wiz cloud resource inventory pagination stopped after ${res.pages} page(s) without exhausting results; the ${res.rows.length} collected resource(s) are a partial inventory.`)]
    : res.rows.length ? [inconclusive('AST-01', `Wiz returned cloud resource inventory for ${res.rows.length} resource(s). Check that every cloud account in scope is connected to Wiz.`)] : [inconclusive('AST-01', 'Wiz cloud resource inventory query returned no resources for the inspected scope.')];
  ctx.seesResources = res.rows.length > 0;
  if (res.truncated) errors.push({ endpoint: 'cloudResources', error: `pagination truncated after ${res.pages} page(s)` });
  findings.push(tenant(ctx, evals, { cloudResources: res.rows }, { pages: res.pages, resource_count: res.rows.length, truncated: res.truncated }));
}

// An empty list from a scope without resources, such as a mistyped project ID, proves nothing.
function noneOpen(controlId, label, ctx) {
  return ctx.seesResources
    ? pass(controlId, `Wiz returned no open ${label} for the inspected scope.`)
    : inconclusive(controlId, `Wiz returned no open ${label}, but no cloud resources for this scope either. Check the project ID and that the service account may read the inventory.`);
}

function recordTruncation(endpoint, controlId, res, ctx, findings, errors) {
  const msg = `Wiz ${endpoint} pagination stopped after ${res.pages} page(s) without exhausting results; the ${res.rows.length} collected row(s) are partial.`;
  errors.push({ endpoint, error: msg });
  findings.push(tenant(ctx, [inconclusive(controlId, msg)], { [endpoint]: null }, { endpoint, pages: res.pages, truncated: true }));
}

const MAX_PAGES = 200;

async function collectConnection(apiUrl, token, endpoint, query, limit, filterBy, ctx) {
  const rows = [];
  let after = null;
  let pages = 0;
  let truncated = false;
  const seenCursors = new Set();
  do {
    const variables = { first: limit, after, filterBy };
    const res = await gql(apiUrl, token, query, variables, endpoint, pages + 1, ctx.fixtureDir);
    if (!res.ok) return { ok: false, rows, pages, error: res.error };
    const connection = res.raw?.[endpoint];
    if (!nodes(connection)) return { ok: false, rows, pages, error: `Wiz returned no ${endpoint} list` };
    rows.push(...nodes(connection));
    pages++;
    const pageInfo = connection?.pageInfo || {};
    after = pageInfo.hasNextPage ? pageInfo.endCursor : null;
    if (pageInfo.hasNextPage && (!after || seenCursors.has(after))) {
      truncated = true;
      break;
    }
    if (after) seenCursors.add(after);
    if (after && pages >= MAX_PAGES) {
      truncated = true;
      break;
    }
  } while (after);
  return { ok: true, rows, pages, truncated };
}

function wizFinding(ctx, type, id, row, evaluations, extraMetadata = {}) {
  const resource = row.resource || row.entitySnapshot || row.vulnerableAsset || row;
  const project = normalizeProject(row.project, ctx.projectId);
  return doc(ctx, type, id || row.name || type, evaluations, row, {
    ...baseMetadata(ctx, resource),
    ...extraMetadata,
    name: row.name || row.title || null,
    wiz_severity: row.severity || null,
    wiz_status: row.status || row.result || null,
    cloud_platform: row.cloudPlatform || resource.cloudPlatform || null,
    project,
    framework_tags: frameworkTags(row),
    wiz_control: row.control || null
  }, resource);
}

function openRiskEval(controlId, row, label, remediationRef) {
  const status = normalizeStatus(row.status || row.result);
  const severity = status === 'pass' ? 'info' : mapSeverity(row.severity, 'medium');
  const title = row.title || row.name || row.id || label;
  if (status === 'pass') return pass(controlId, `Wiz ${label} '${title}' is ${row.status || row.result || 'resolved'}.`);
  return {
    control_framework: 'SCF',
    control_id: controlId,
    status,
    severity,
    message: status === 'fail'
      ? `Wiz ${label} '${title}' is open with severity ${row.severity || 'unknown'}.`
      : `Wiz ${label} '${title}' has status ${row.status || row.result || 'unknown'}.`,
    remediation: { summary: `Remediate or accept the Wiz ${label} in accordance with cloud risk management procedures.`, ref: `engineer://generate-implementation/${remediationRef}`, effort_hours: severity === 'critical' ? 4 : 2, automation: 'manual' }
  };
}

async function getToken(authUrl, clientId, clientSecret, fixtureDir) {
  if (fixtureDir) {
    const raw = JSON.parse(await fs.readFile(path.join(fixtureDir, 'auth.json'), 'utf8'));
    if (!raw.access_token) fail(EXIT.AUTH, 'Wiz fixture auth.json did not include access_token.');
    return raw.access_token;
  }
  const body = new URLSearchParams({ grant_type: 'client_credentials', audience: 'wiz-api', client_id: clientId, client_secret: clientSecret });
  const r = await fetch(authUrl, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body })
    .catch(err => fail(1, `could not reach ${authUrl}: ${err.cause?.message || err.message}`));
  const raw = await r.json().catch(() => ({}));
  if (!r.ok || !raw.access_token) fail(EXIT.AUTH, `Wiz token request failed: ${raw.error || raw.message || `http_${r.status}`}`);
  return raw.access_token;
}

async function gql(apiUrl, token, query, variables, endpoint, page, fixtureDir) {
  try {
    const raw = fixtureDir
      ? JSON.parse(await fs.readFile(path.join(fixtureDir, `${endpoint}-${page}.json`), 'utf8'))
      : await postGraphql(apiUrl, token, query, variables);
    if (raw.errors?.length) throw new Error(raw.errors.map(e => e.message).join('; '));
    return { ok: true, raw: raw.data };
  } catch (e) { return { ok: false, raw: null, error: e.message }; }
}

async function postGraphql(apiUrl, token, query, variables) {
  const r = await fetch(apiUrl, { method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: JSON.stringify({ query, variables }) });
  const raw = await r.json().catch(() => ({}));
  if (!r.ok || raw.errors?.length) throw new Error(raw.errors?.map(e => e.message).join('; ') || `http_${r.status}`);
  return raw;
}

function recordError(endpoint, controlId, error, ctx, findings, errors) {
  errors.push({ endpoint, error });
  findings.push(tenant(ctx, [inconclusive(controlId, `Wiz ${endpoint} could not be evaluated: ${error}`)], { [endpoint]: null }, { endpoint, error }));
}

function tenant(ctx, evaluations, raw, metadata = {}) {
  return doc(ctx, 'wiz_tenant', ctx.apiUrl, evaluations, raw, {
    ...baseMetadata(ctx, {}),
    ...metadata
  }, {});
}

function doc(ctx, type, id, evaluations, raw, metadata, resource = {}) {
  return {
    schema_version: '1.0.0',
    source: SOURCE,
    source_version: SOURCE_VERSION,
    run_id: ctx.runId,
    collected_at: ctx.collectedAt,
    resource: {
      type,
      id: String(id),
      uri: uriFor(type, id, ctx.apiUrl),
      region: resource.region || ctx.region,
      account_id: resource.subscriptionId || resource.cloudAccountId || ctx.apiUrl
    },
    evaluations,
    raw_attributes: raw,
    metadata
  };
}

function baseMetadata(ctx, resource) {
  return {
    tenant_region: ctx.region,
    scope_type: ctx.scopeType,
    project_id: ctx.projectId || null,
    cloud_account_id: resource.subscriptionId || resource.cloudAccountId || null
  };
}

function mapControl(row, fallback) {
  const text = frameworkTags(row).join(' ').toUpperCase();
  if (/\bSC-28\b|CC6\.7|ENCRYPT|CRYPTO/.test(text)) return 'CRY-05';
  if (/\bAU-2\b|\bAU-6\b|CC7\.2|LOGGING|MONITOR/.test(text)) return 'MON-02';
  if (/\bRA-5\b|VULNERAB/.test(text)) return 'VPM-02';
  if (/\bRA-3\b|RISK/.test(text)) return 'RSK-01';
  if (/\bAC-2\b|CC6\.1|ACCESS|IDENTITY|IAM/.test(text)) return 'IAC-01';
  if (/\bCM-\d+\b|CONFIG/.test(text)) return 'CFG-01';
  if (/\bSC-7\b|NETWORK|SEGMENT/.test(text)) return 'NET-03';
  return fallback;
}

function frameworkTags(row) {
  return [
    ...(row.frameworkCategories || []),
    ...(row.frameworks || []),
    ...(row.complianceFrameworks || []),
    ...(row.rule?.frameworkCategories || [])
  ].map(v => typeof v === 'string' ? v : v?.name || v?.id).filter(Boolean);
}

function normalizeProject(project, projectId) {
  if (project?.id || project?.name) return { id: project.id || projectId || null, name: project.name || null };
  return projectId ? { id: projectId, name: null } : null;
}

function normalizeStatus(v) {
  const s = String(v || '').trim().toLowerCase().replace(/[_\s-]+/g, '_');
  if (['resolved', 'closed', 'fixed', 'passed', 'pass', 'ok', 'success', 'succeeded', 'completed'].includes(s)) return 'pass';
  if (['not_applicable', 'not_applicable_due_to_cloud_platform', 'irrelevant'].includes(s)) return 'not_applicable';
  if (['', 'unknown', 'indeterminate', 'inconclusive', 'error', 'not_assessed'].includes(s)) return 'inconclusive';
  if (['skipped', 'ignored'].includes(s)) return 'skipped';
  return 'fail';
}

function uriFor(type, id, fallback) { return id && id !== fallback ? `wiz://${type.replace(/^wiz_/, '').replaceAll('_', '-')}/${id}` : fallback; }
function nodes(v) { return Array.isArray(v?.nodes) ? v.nodes : Array.isArray(v) ? v : null; }
function mapSeverity(v, defaultSeverity = 'medium') {
  const s = String(v || '').trim().toLowerCase();
  if (s === 'informational' || s === 'none') return 'info';
  return ['critical', 'high', 'medium', 'low', 'info'].includes(s) ? s : defaultSeverity;
}
function pass(controlId, message) { return { control_framework: 'SCF', control_id: controlId, status: 'pass', severity: 'info', message }; }
function inconclusive(controlId, message) { return { control_framework: 'SCF', control_id: controlId, status: 'inconclusive', severity: 'info', message }; }
async function loadEnv() { try { return Object.fromEntries((await fs.readFile(ENV_FILE, 'utf8')).split(/\r?\n/).map(l => l.match(/^([A-Z0-9_]+)="?(.*?)"?$/)).filter(Boolean).map(m => [m[1], m[2]])); } catch { return {}; } }
const USAGE = `Usage: node collect.js [--output=summary|json|silent] [--limit=<n>] [--project-id=<id>] [--fixture-dir=<path>] [-h|--help]

Collects Wiz GraphQL posture, issues, vulnerabilities, and cloud inventory to ~/.cache/claude-grc/findings/wiz-inspector/.
`;
function parseArgs(argv) {
  const out = { output: 'summary', limit: 0, projectId: '', fixtureDir: '' };
  for (const tok of argv) {
    if (tok === '--help' || tok === '-h') {
      process.stdout.write(USAGE);
      process.exit(0);
    }
    if (!tok.startsWith('--')) continue;
    const [k, v = ''] = tok.slice(2).split('=');
    if (k === 'output' && ['summary', 'json', 'silent'].includes(v)) out.output = v;
    else if (k === 'limit') out.limit = parseInt(v, 10);
    else if (k === 'project-id') out.projectId = v;
    else if (k === 'fixture-dir') out.fixtureDir = v;
    else fail(EXIT.USAGE, `Unknown flag: --${k}`);
  }
  return out;
}
function parseYaml(text) { const out = {}, stack = [out]; let parent = null; for (const line of text.split(/\r?\n/)) { const m = line.match(/^(\s*)([A-Za-z0-9_-]+):\s*"?([^"]*)"?$/); if (!m) continue; if (m[1].length === 0) { parent = m[2]; out[parent] = m[3] === '' ? {} : scalar(m[3]); } else if (parent && typeof out[parent] === 'object') out[parent][m[2]] = scalar(m[3]); } return stack[0]; }
function scalar(v) { return /^\d+$/.test(v) ? Number(v) : v; }
function regionFromUrl(apiUrl) { const m = String(apiUrl).match(/https:\/\/api[.-]([a-z0-9-]+)\.app\.wiz\.io/i); return m?.[1] || null; }
function makeRunId() { return `${new Date().toISOString().replace(/[-:.TZ]/g, '').slice(0, 14)}-${crypto.randomBytes(4).toString('hex')}`; }
function summarize(findings, base) { const counters = { pass: 0, fail: 0, inconclusive: 0, not_applicable: 0, skipped: 0 }, severities = { critical: 0, high: 0, medium: 0, low: 0, info: 0 }, failing_severities = { critical: 0, high: 0, medium: 0, low: 0, info: 0 }; let evaluations = 0; for (const d of findings) for (const e of d.evaluations) { evaluations++; counters[e.status]++; if (e.severity) severities[e.severity]++; if (e.status === 'fail' && e.severity) failing_severities[e.severity]++; } return { ...base, evaluations, counters, severities, failing_severities }; }
function fail(code, msg) { process.stderr.write(`[${SOURCE}] ${msg}\n`); process.exit(code); }

if (process.argv[1] !== undefined && import.meta.url === (() => { try { return pathToFileURL(realpathSync(process.argv[1])).href; } catch { return null; } })()) {
  main(process.argv.slice(2)).catch(err => { process.stderr.write(`[${SOURCE}] unhandled error: ${err.stack || err.message}\n`); process.exit(1); });
}
