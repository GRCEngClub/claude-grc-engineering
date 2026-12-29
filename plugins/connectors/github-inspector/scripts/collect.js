#!/usr/bin/env node

import { realpathSync } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { pathToFileURL } from 'node:url';

const execFileP = promisify(execFile);

const CONFIG_DIR = process.env.CLAUDE_GRC_CONFIG_DIR || path.join(os.homedir(), '.config', 'claude-grc');
const CONFIG_FILE = path.join(CONFIG_DIR, 'connectors', 'github-inspector.yaml');
const CACHE_DIR = path.join(os.homedir(), '.cache', 'claude-grc', 'findings', 'github-inspector');
const RUNS_LOG = path.join(os.homedir(), '.cache', 'claude-grc', 'runs.log');
const SOURCE = 'github-inspector';
const SOURCE_VERSION = '0.1.0';

const EXIT = { OK: 0, USAGE: 2, AUTH: 2, RATE_LIMITED: 3, PARTIAL: 4, NOT_CONFIGURED: 5 };

// Findings and the run log say where the organization is weak: only this user may read them.
process.umask(0o077);

async function main(argv) {
  const args = parseArgs(argv);
  const log = args.quiet ? () => {} : (m) => process.stderr.write(`[${SOURCE}] ${m}\n`);
  let config;
  try {
    config = parseYaml(await fs.readFile(CONFIG_FILE, 'utf8'));
  } catch (err) {
    fail(EXIT.NOT_CONFIGURED, `config missing (${CONFIG_FILE}). Run /github-inspector:setup first.`);
  }

  const scope = args.scope || config?.defaults?.scope || '@me';
  const concurrency = Math.min(8, Math.max(1, args.concurrency || config?.defaults?.concurrency || 4));
  const includeArchived = args.includeArchived ?? config?.defaults?.include_archived ?? false;
  const includeForks = args.includeForks ?? config?.defaults?.include_forks ?? false;

  await fs.mkdir(CACHE_DIR, { recursive: true });
  // Earlier versions left this folder, and what they wrote in it, open to other users.
  await fs.chmod(path.dirname(RUNS_LOG), 0o700);
  const runId = makeRunId();
  const startedAt = Date.now();

  log(`scope=${scope} concurrency=${concurrency}`);

  let repos;
  try {
    repos = await enumerateRepos(scope, { includeArchived, includeForks, limit: args.limit });
  } catch (err) {
    fail([403, 404].includes(err.status) ? EXIT.USAGE : 1, `Could not read the repositories of '${scope}': ${err.message}. Check the name and that your token may see it.`);
  }
  log(`repos to scan: ${repos.length}`);

  const findings = [];
  const errors = [];
  let rateLimitRemaining = null;
  let counters = { pass: 0, fail: 0, inconclusive: 0 };
  let sevCounters = { critical: 0, high: 0, medium: 0, low: 0, info: 0 };
  let failingSeverities = { critical: 0, high: 0, medium: 0, low: 0, info: 0 };

  await runPool(repos, concurrency, async (repo, i) => {
    try {
      const doc = await evaluateRepo(repo, runId);
      findings.push(doc);
      if (doc.evaluations.every(e => e.status === 'inconclusive')) {
        errors.push({ repo: repo.full_name, error: 'nothing could be read' });
        log(`${repo.full_name}: nothing could be read`);
      }
      for (const e of doc.evaluations) {
        counters[e.status] = (counters[e.status] || 0) + 1;
        if (e.severity) sevCounters[e.severity] = (sevCounters[e.severity] || 0) + 1;
        if (e.status === 'fail' && e.severity) failingSeverities[e.severity] = (failingSeverities[e.severity] || 0) + 1;
      }
      if (i % 10 === 0) log(`progress: ${i + 1}/${repos.length}`);
    } catch (err) {
      errors.push({ repo: repo.full_name, error: err.message });
      log(`skipped ${repo.full_name}: ${err.message}`);
    }
  });

  try {
    const { stdout } = await gh(['api', '/rate_limit', '--jq', '.rate.remaining']);
    rateLimitRemaining = parseInt(stdout.trim(), 10);
  } catch { }

  const cachePath = path.join(CACHE_DIR, `${runId}.json`);
  await fs.writeFile(cachePath, JSON.stringify(findings, null, 2));

  const durationMs = Date.now() - startedAt;
  const manifest = {
    source: SOURCE,
    run_id: runId,
    started_at: new Date(startedAt).toISOString(),
    duration_ms: durationMs,
    scope,
    resources: findings.length,
    evaluations: findings.reduce((n, d) => n + d.evaluations.length, 0),
    counters,
    severities: sevCounters,
    failing_severities: failingSeverities,
    errors: errors.length,
    rate_limit_remaining: rateLimitRemaining
  };
  await fs.appendFile(RUNS_LOG, JSON.stringify(manifest) + '\n');

  const summary = `${SOURCE}: ${findings.length} resources, ${manifest.evaluations} evaluations, ${counters.fail || 0} failing (${failingSeverities.high || 0} high, ${failingSeverities.medium || 0} medium, ${failingSeverities.low || 0} low), ${counters.inconclusive || 0} inconclusive.`;
  if (args.output === 'json') {
    process.stdout.write(JSON.stringify({ run_id: runId, cache_path: cachePath, summary: manifest }, null, 2) + '\n');
  } else if (args.output !== 'silent') {
    process.stdout.write(summary + '\n');
  }

  if (errors.length && findings.length === 0) fail(EXIT.PARTIAL, 'all repo scans failed; see logs');
  if (errors.length) process.exit(EXIT.PARTIAL);
  process.exit(EXIT.OK);
}

function parseArgs(argv) {
  const out = { scope: null, refresh: false, output: 'summary', limit: 0, concurrency: 0, quiet: false };
  for (const tok of argv) {
    if (!tok.startsWith('--')) continue;
    const [k, v] = tok.slice(2).split('=');
    switch (k) {
      case 'scope': out.scope = v; break;
      case 'refresh': out.refresh = true; break;
      case 'output': out.output = v; break;
      case 'limit': out.limit = parseInt(v, 10); break;
      case 'concurrency': out.concurrency = parseInt(v, 10); break;
      case 'quiet': out.quiet = true; break;
      case 'include-archived': out.includeArchived = v === undefined || v === 'true'; break;
      case 'include-forks': out.includeForks = v === undefined || v === 'true'; break;
      default: fail(EXIT.USAGE, `Unknown flag: --${k}`);
    }
  }
  return out;
}

async function enumerateRepos(scope, { includeArchived, includeForks, limit }) {
  if (scope.startsWith('repo:')) {
    const slug = scope.slice(5);
    const { stdout } = await gh(['api', `/repos/${slug}`]);
    return [JSON.parse(stdout)];
  }
  let endpoint;
  if (scope === '@me') endpoint = '/user/repos?affiliation=owner&per_page=100';
  else if (scope.startsWith('org:')) endpoint = `/orgs/${scope.slice(4)}/repos?per_page=100`;
  else fail(EXIT.USAGE, `Unknown scope format: ${scope}`);

  const { stdout } = await gh(['api', '--paginate', endpoint]);
  const repos = parseConcatenatedJsonArrays(stdout);
  return repos.filter(r => {
    if (!includeArchived && r.archived) return false;
    if (!includeForks && r.fork) return false;
    return true;
  }).slice(0, limit || undefined);
}

function parseConcatenatedJsonArrays(s) {
  // gh --paginate returns e.g. "[{...},{...}][{...}]" across page boundaries.
  // Parse by tracking bracket depth and then JSON.parse the slices.
  // Brackets inside strings, such as a repo description, do not count.
  const out = [];
  let depth = 0, start = -1, inString = false;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (inString) {
      if (ch === '\\') i++;
      else if (ch === '"') inString = false;
    } else if (ch === '"') inString = true;
    else if (ch === '[') { if (depth === 0) start = i; depth++; }
    else if (ch === ']') {
      depth--;
      if (depth === 0 && start !== -1) {
        out.push(...JSON.parse(s.slice(start, i + 1)));
        start = -1;
      }
    }
  }
  return out;
}

async function evaluateRepo(repo, runId) {
  const fullName = repo.full_name;
  const defaultBranch = repo.default_branch || 'main';
  const collectedAt = new Date().toISOString();

  const evaluations = [];
  const rawAttributes = { owner: repo.owner?.login, visibility: repo.visibility, default_branch: defaultBranch, pushed_at: repo.pushed_at };

  const rules = await readBranchRules(fullName, defaultBranch);
  const unread = `Could not read all branch rules, which takes admin access to the repository: ${rules.unreadable}`;
  if (rules.reviews >= 1) {
    evaluations.push({ control_framework: 'SCF', control_id: 'CHG-02', status: 'pass', severity: 'info' });
  } else if (rules.unreadable) {
    evaluations.push({ control_framework: 'SCF', control_id: 'CHG-02', status: 'inconclusive', severity: 'medium', message: unread });
  } else if (!rules.exist) {
    evaluations.push({
      control_framework: 'SCF', control_id: 'CHG-02',
      status: 'fail', severity: 'high',
      message: `Default branch '${defaultBranch}' has no protection rule or ruleset; direct pushes are permitted.`,
      remediation: {
        summary: 'Enable branch protection with required PR reviews and status checks.',
        ref: 'engineer://generate-implementation/change_management/github',
        effort_hours: 0.25,
        automation: 'auto_fixable'
      }
    });
  } else {
    evaluations.push({
      control_framework: 'SCF', control_id: 'CHG-02',
      status: 'fail', severity: 'medium',
      message: `Branch protection exists but requires 0 approving reviews.`,
      remediation: { summary: 'Set required_approving_review_count >= 1.', ref: 'engineer://generate-implementation/change_management/github', effort_hours: 0.1, automation: 'auto_fixable' }
    });
  }
  if (rules.checks) {
    evaluations.push({ control_framework: 'SCF', control_id: 'CHG-02.2', status: 'pass', severity: 'info' });
  } else if (rules.unreadable) {
    evaluations.push({ control_framework: 'SCF', control_id: 'CHG-02.2', status: 'inconclusive', severity: 'medium', message: unread });
  } else if (!rules.exist) {
    evaluations.push({ control_framework: 'SCF', control_id: 'CHG-02.2', status: 'not_applicable', severity: 'info', message: 'No branch protection exists; required-status-checks cannot be evaluated.' });
  } else {
    evaluations.push({
      control_framework: 'SCF', control_id: 'CHG-02.2',
      status: 'fail', severity: 'medium',
      message: 'No required status checks configured on default branch.',
      remediation: { summary: 'Require at least one passing status check before merge.', ref: 'engineer://generate-implementation/change_management/github', effort_hours: 0.2, automation: 'semi_automated' }
    });
  }

  // List endpoints (/user/repos, /orgs/*/repos) omit security_and_analysis; only GET /repos/{owner}/{repo} returns it.
  let securityAndAnalysis = repo.security_and_analysis;
  if (securityAndAnalysis === undefined) {
    try {
      const { stdout } = await gh(['api', `/repos/${fullName}`]);
      securityAndAnalysis = JSON.parse(stdout).security_and_analysis;
    } catch {
      // leave undefined: reported as inconclusive below
    }
  }
  const secretScanning = securityAndAnalysis?.secret_scanning?.status;
  if (secretScanning === 'enabled') {
    evaluations.push({ control_framework: 'SCF', control_id: 'MON-01', status: 'pass', severity: 'info' });
  } else if (secretScanning === 'disabled') {
    evaluations.push({
      control_framework: 'SCF', control_id: 'MON-01',
      status: 'fail', severity: 'high',
      message: 'Secret scanning is disabled for this repository.',
      remediation: { summary: 'Enable GitHub Secret Scanning (Advanced Security on private repos).', ref: 'engineer://generate-implementation/continuous_monitoring/github', effort_hours: 0.1, automation: 'auto_fixable' }
    });
  } else {
    evaluations.push({ control_framework: 'SCF', control_id: 'MON-01', status: 'inconclusive', severity: 'low', message: 'Secret scanning status unknown — GitHub only returns security_and_analysis to repository admins.' });
  }

  try {
    // Answers 204 when alerts are on, and 404 when they are off or the caller is not an admin.
    await gh(['api', `/repos/${fullName}/vulnerability-alerts`]);
    evaluations.push({ control_framework: 'SCF', control_id: 'VPM-06', status: 'pass', severity: 'info' });
  } catch (err) {
    if (err.status === 404 && (repo.permissions?.admin || /disabled/i.test(err.message))) {
      evaluations.push({
        control_framework: 'SCF', control_id: 'VPM-06',
        status: 'fail', severity: 'medium',
        message: 'Dependabot vulnerability alerts are not enabled.',
        remediation: { summary: 'Enable Dependabot alerts in repo Security settings.', ref: 'engineer://generate-implementation/vulnerability_management/github', effort_hours: 0.1, automation: 'auto_fixable' }
      });
    } else {
      evaluations.push({ control_framework: 'SCF', control_id: 'VPM-06', status: 'inconclusive', severity: 'low', message: `Could not determine Dependabot status, which takes admin access to the repository: ${err.message}` });
    }
  }

  try {
    const alerts = JSON.parse((await gh(['api', `/repos/${fullName}/code-scanning/alerts?per_page=1`])).stdout);
    if (!Array.isArray(alerts)) throw new Error('unexpected response');
    evaluations.push({ control_framework: 'SCF', control_id: 'IAO-04', status: 'pass', severity: 'info' });
  } catch (err) {
    if (/no analysis found|code scanning is not enabled/i.test(err.message)) {
      evaluations.push({
        control_framework: 'SCF', control_id: 'IAO-04',
        status: 'fail', severity: 'medium',
        message: 'Code scanning is not enabled.',
        remediation: { summary: 'Enable CodeQL via Actions or a third-party SAST.', ref: 'engineer://generate-implementation/secure_coding/github', effort_hours: 0.5, automation: 'semi_automated' }
      });
    } else {
      evaluations.push({ control_framework: 'SCF', control_id: 'IAO-04', status: 'inconclusive', severity: 'low', message: `Code scanning check failed — missing security_events scope? ${err.message}` });
    }
  }

  return {
    schema_version: '1.0.0',
    source: SOURCE,
    source_version: SOURCE_VERSION,
    run_id: runId,
    collected_at: collectedAt,
    resource: {
      type: 'github_repository',
      id: fullName,
      uri: repo.html_url || `https://github.com/${fullName}`,
      account_id: repo.owner?.login || null
    },
    evaluations,
    raw_attributes: rawAttributes,
    metadata: { source: SOURCE, source_version: SOURCE_VERSION }
  };
}

// A branch can have a classic protection rule, rulesets, or both; GitHub enforces all of them together.
async function readBranchRules(fullName, branch) {
  const encoded = encodeURIComponent(branch);
  let classic = null, active = [], unreadable = '';
  try {
    classic = JSON.parse((await gh(['api', `/repos/${fullName}/branches/${encoded}/protection`])).stdout);
  } catch (err) {
    // Any other 404 means the caller may not look, not that the branch is unprotected.
    if (!/Branch not protected/i.test(err.message)) unreadable = err.message;
  }
  try {
    active = JSON.parse((await gh(['api', `/repos/${fullName}/rules/branches/${encoded}?per_page=100`])).stdout);
  } catch (err) {
    unreadable ||= err.message;
  }
  const parameters = type => active.filter(r => r.type === type).map(r => r.parameters || {});
  return {
    exist: Boolean(classic || active.length),
    reviews: Math.max(0, ...[classic?.required_pull_request_reviews, ...parameters('pull_request')].map(r => r?.required_approving_review_count ?? 0)),
    checks: [classic?.required_status_checks?.checks, ...parameters('required_status_checks').map(p => p.required_status_checks)].flatMap(c => c || []).length,
    unreadable
  };
}

async function gh(args) {
  try {
    return await execFileP('gh', args, { maxBuffer: 64 * 1024 * 1024 });
  } catch (err) {
    const stderr = String(err.stderr || '');
    if (/HTTP 401|gh auth login/i.test(stderr)) fail(EXIT.AUTH, 'gh is not authenticated. Run gh auth login.');
    if (/rate limit exceeded|secondary rate limit|HTTP 429/i.test(stderr)) fail(EXIT.RATE_LIMITED, `GitHub rate limited the scan: ${stderr.split('\n')[0]} Retry later.`);
    const e = new Error(stderr.split('\n').slice(0, 3).join(' ').trim() || err.message);
    e.status = Number(stderr.match(/HTTP (\d{3})/)?.[1]);
    throw e;
  }
}

async function runPool(items, concurrency, worker) {
  let idx = 0;
  const lane = async () => {
    while (idx < items.length) {
      const i = idx++;
      await worker(items[i], i);
    }
  };
  await Promise.all(Array.from({ length: concurrency }, lane));
}

function makeRunId() {
  const d = new Date();
  const date = d.toISOString().replace(/[-:T.Z]/g, '').slice(0, 14);
  const rand = crypto.randomBytes(4).toString('hex');
  return `${date}-${rand}`;
}

function parseYaml(src) {
  const out = {};
  const stack = [{ indent: -1, obj: out }];
  for (const raw of src.split('\n')) {
    const line = raw.replace(/\s+$/, '');
    if (!line || line.trimStart().startsWith('#')) continue;
    const indent = line.search(/\S/);
    while (stack.length && indent <= stack[stack.length - 1].indent) stack.pop();
    const parent = stack[stack.length - 1].obj;
    const m = line.slice(indent).match(/^([A-Za-z0-9_]+):\s*(.*)$/);
    if (!m) continue;
    const key = m[1];
    let val = m[2];
    if (val === '') {
      const child = {};
      parent[key] = child;
      stack.push({ indent, obj: child });
    } else {
      if (val.startsWith('"') && val.endsWith('"')) val = val.slice(1, -1);
      else if (val === 'true' || val === 'false') val = val === 'true';
      else if (/^-?\d+(\.\d+)?$/.test(val)) val = Number(val);
      parent[key] = val;
    }
  }
  return out;
}

function fail(code, msg) {
  process.stderr.write(`[${SOURCE}] ${msg}\n`);
  process.exit(code);
}

function usage() {
  return `Usage: node collect.js [options]

Scan GitHub repositories for compliance posture and emit v1 findings.

Options:
  --scope=<value>            @me, org:<name>, or repo:<owner>/<name>
  --refresh                  Ignore cache and re-query GitHub
  --output=<fmt>             summary (default) | json | silent
  --limit=<n>                Cap the number of repositories scanned
  --concurrency=<n>          Parallel API calls (default: 4, max: 8)
  --include-archived[=bool]  Include archived repositories
  --include-forks[=bool]     Include forked repositories
  --quiet                    Suppress stderr progress logs
  -h, --help                 Show this help message and exit
`;
}

const invokedFromCLI = import.meta.url === (() => { try { return pathToFileURL(realpathSync(process.argv[1])).href; } catch { return null; } })();
if (invokedFromCLI) {
  const argv = process.argv.slice(2);
  if (argv.includes('--help') || argv.includes('-h')) {
    process.stdout.write(usage());
  } else {
    main(argv).catch(err => {
      process.stderr.write(`[${SOURCE}] unexpected error: ${err.stack || err.message}\n`);
      process.exit(1);
    });
  }
}
