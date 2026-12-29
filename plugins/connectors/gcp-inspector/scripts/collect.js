#!/usr/bin/env node

import { realpathSync } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { pathToFileURL } from 'node:url';
import { fileURLToPath } from 'node:url';
import { publishEvidence } from './publish-evidence.js';

const execFileP = promisify(execFile);

const CONFIG_DIR = process.env.CLAUDE_GRC_CONFIG_DIR || path.join(os.homedir(), '.config', 'claude-grc');
const CONFIG_FILE = path.join(CONFIG_DIR, 'connectors', 'gcp-inspector.yaml');
const CACHE_DIR = path.join(os.homedir(), '.cache', 'claude-grc', 'findings', 'gcp-inspector');
const RUNS_LOG = path.join(os.homedir(), '.cache', 'claude-grc', 'runs.log');
const EVIDENCE_DIR = path.join(os.homedir(), '.cache', 'claude-grc', 'evidence', 'gcp-inspector');
const SECRET_SCRIPTS = fileURLToPath(new URL('./secret-metadata/', import.meta.url));
const SOURCE = 'gcp-inspector';
const SOURCE_VERSION = '0.1.0';

const EXIT = { OK: 0, USAGE: 2, AUTH: 2, RATE_LIMITED: 3, PARTIAL: 4, NOT_CONFIGURED: 5 };

// Findings and the run log say where the organization is weak: only this user may read them.
process.umask(0o077);

async function main(argv) {
  const args = parseArgs(argv);
  if (args.help) {
    process.stdout.write(usage());
    return;
  }
  const log = args.quiet ? () => {} : (m) => process.stderr.write(`[${SOURCE}] ${m}\n`);

  let config;
  try { config = parseYaml(await fs.readFile(CONFIG_FILE, 'utf8')); }
  catch { fail(EXIT.NOT_CONFIGURED, `config missing (${CONFIG_FILE}). Run /gcp-inspector:setup first.`); }

  const project = args.project || config.project_id;
  const services = args.services?.length ? args.services : (config.defaults?.services || ['iam', 'storage', 'logging', 'kms', 'compute']);
  if (!project) fail(EXIT.NOT_CONFIGURED, 'project_id missing. Re-run /gcp-inspector:setup.');
  if (new Set(services).size !== services.length) fail(EXIT.USAGE, 'Duplicate services are not allowed.');
  const unknown = services.filter(s => s !== 'secret-manager' && !Object.hasOwn(serviceHandlers, s));
  if (unknown.length) fail(EXIT.USAGE, `Unknown service: ${unknown.join(', ')}. Choose from ${[...Object.keys(serviceHandlers), 'secret-manager'].join(', ')}.`);
  if (services.includes('secret-manager') && !args.services.includes('secret-manager')) {
    fail(EXIT.USAGE, 'Secret Manager requires explicit --services=secret-manager opt-in.');
  }

  await fs.mkdir(CACHE_DIR, { recursive: true });
  // Earlier versions left this folder, and what they wrote in it, open to other users.
  await fs.chmod(path.dirname(RUNS_LOG), 0o700);
  const runId = makeRunId();
  const startedAt = Date.now();
  log(`project=${project} services=${services.join(',')}`);

  const findings = [];
  const errors = [];
  const ctx = { project, runId, errors };
  let secretEvidencePath;

  for (const svc of services) {
    try {
      if (svc === 'secret-manager') {
        const evidence = await collectSecretEvidence(ctx);
        await fs.mkdir(EVIDENCE_DIR, { recursive: true, mode: 0o700 });
        const target = path.join(EVIDENCE_DIR, `${runId}.json`);
        await publishEvidence(target, evidence);
        secretEvidencePath = target;
        continue;
      }
      const results = await serviceHandlers[svc](ctx, log);
      findings.push(...results);
    } catch (err) {
      errors.push({ service: svc, error: err.message });
      log(`${svc} failed: ${err.message}`);
    }
  }

  const cachePath = path.join(CACHE_DIR, `${runId}.json`);
  await fs.writeFile(cachePath, JSON.stringify(findings, null, 2));

  const counters = { pass: 0, fail: 0, inconclusive: 0, not_applicable: 0, skipped: 0 };
  const sev = { critical: 0, high: 0, medium: 0, low: 0, info: 0 };
  const failingSev = { critical: 0, high: 0, medium: 0, low: 0, info: 0 };
  for (const d of findings) for (const e of d.evaluations) {
    counters[e.status] = (counters[e.status] || 0) + 1;
    if (e.severity) sev[e.severity] = (sev[e.severity] || 0) + 1;
    if (e.status === 'fail' && e.severity) failingSev[e.severity] = (failingSev[e.severity] || 0) + 1;
  }

  const manifest = {
    source: SOURCE, run_id: runId,
    started_at: new Date(startedAt).toISOString(),
    duration_ms: Date.now() - startedAt,
    project_id: project, services,
    resources: findings.length,
    evaluations: findings.reduce((n, d) => n + d.evaluations.length, 0),
    counters, severities: sev, failing_severities: failingSev, errors: errors.length
  };
  if (secretEvidencePath) manifest.secret_manager_evidence_path = secretEvidencePath;
  await fs.appendFile(RUNS_LOG, JSON.stringify(manifest) + '\n');

  const summary = `${SOURCE}: ${findings.length} resources, ${manifest.evaluations} evaluations, ${counters.fail || 0} failing (${failingSev.critical || 0} critical, ${failingSev.high || 0} high, ${failingSev.medium || 0} medium), ${counters.inconclusive || 0} inconclusive.`;
  if (args.output === 'json') process.stdout.write(JSON.stringify({ run_id: runId, cache_path: cachePath, summary: manifest, errors }, null, 2) + '\n');
  else if (args.output !== 'silent') {
    process.stdout.write(summary + '\n');
    if (errors.length) process.stdout.write(`(${errors.length} partial errors — see JSON output for details)\n`);
  }

  process.exit(errors.length ? EXIT.PARTIAL : EXIT.OK);
}

async function collectSecretEvidence(ctx) {
  const deadline = performance.now() + 5 * 60 * 1000;
  const checkDeadline = () => {
    if (performance.now() >= deadline) throw new Error('Secret Manager collection time budget exceeded.');
  };
  async function helper(script, args) {
    checkDeadline();
    let stdout;
    try {
      ({ stdout } = await execFileP(process.execPath, [path.join(SECRET_SCRIPTS, script), ...args], {
        maxBuffer: 16 * 1024 * 1024, timeout: 120000
      }));
    } catch {
      throw new Error('Secret Manager metadata collection failed; provider output suppressed.');
    }
    checkDeadline();
    try { return JSON.parse(stdout); }
    catch { throw new Error('Invalid Secret Manager metadata response.'); }
  }
  const inventory = await helper('list.js', [ctx.project]);
  if (inventory.project !== ctx.project || !Array.isArray(inventory.secrets)) throw new Error('Invalid Secret Manager inventory.');
  if (inventory.secrets.length > 100) throw new Error('Secret Manager inventory exceeds the 100-secret safety limit.');
  const seen = new Set();
  const secrets = [];
  for (const item of inventory.secrets) {
    const name = item?.name;
    if (typeof name !== 'string' || seen.has(name)) throw new Error('Invalid Secret Manager inventory.');
    seen.add(name);
    const id = name.split('/').pop();
    const history = await helper('history.js', [ctx.project, id]);
    if (history.project !== ctx.project || history.name !== name) throw new Error('Secret Manager inventory changed or project scope mismatch.');
    secrets.push(history);
  }
  return { source: SOURCE, run_id: ctx.runId, collected_at: new Date().toISOString(), project_id: ctx.project, secrets };
}

const serviceHandlers = {
  async iam(ctx, log) {
    const findings = [];
    const project = ctx.project;
    const resource = { type: 'gcp_project_iam', id: project, uri: `//cloudresourcemanager.googleapis.com/projects/${project}`, account_id: project };
    const evaluations = [];

    try {
      const { stdout } = await gcloud(['projects', 'get-iam-policy', project, '--format=json']);
      const policy = JSON.parse(stdout);
      const primitive = new Set(['roles/owner', 'roles/editor']);
      const offenders = [];
      for (const b of policy.bindings || []) {
        if (!primitive.has(b.role)) continue;
        for (const m of b.members || []) {
          if (m.startsWith('user:')) offenders.push({ member: m, role: b.role });
        }
      }
      if (offenders.length === 0) {
        evaluations.push({ control_framework: 'SCF', control_id: 'IAC-21', status: 'pass', severity: 'info' });
      } else {
        evaluations.push({
          control_framework: 'SCF', control_id: 'IAC-21',
          status: 'fail', severity: 'high',
          message: `${offenders.length} user account(s) hold primitive role(s): ${offenders.slice(0, 5).map(o => `${o.member} (${o.role})`).join('; ')}${offenders.length > 5 ? ', …' : ''}.`,
          remediation: {
            summary: 'Replace primitive roles with predefined or custom roles. roles/owner and roles/editor are over-broad.',
            ref: 'engineer://generate-implementation/least_privilege/gcp',
            effort_hours: 1,
            automation: 'semi_automated'
          }
        });
      }
    } catch (err) {
      evaluations.push({ control_framework: 'SCF', control_id: 'IAC-21', status: 'inconclusive', severity: 'medium', message: `IAM policy fetch failed: ${err.message}` });
      ctx.errors.push({ service: 'iam', error: err.message });
    }

    try {
      const { stdout } = await gcloud(['iam', 'service-accounts', 'list', `--project=${project}`, '--format=json']);
      const sas = JSON.parse(stdout);
      const now = Date.now();
      const staleKeys = [];
      const unreadable = [];
      for (const sa of sas) {
        if (sa.disabled) continue;
        try {
          const { stdout: keysOut } = await gcloud(['iam', 'service-accounts', 'keys', 'list', `--iam-account=${sa.email}`, '--managed-by=user', `--project=${project}`, '--format=json']);
          const keys = JSON.parse(keysOut || '[]');
          for (const k of keys) {
            if (!k.validAfterTime) continue;
            const ageDays = Math.floor((now - Date.parse(k.validAfterTime)) / 86400000);
            if (ageDays > 90) staleKeys.push({ sa: sa.email, key_id: k.name.split('/').pop(), age_days: ageDays });
          }
        } catch { unreadable.push(sa.email); }
      }
      if (!staleKeys.length && unreadable.length) {
        evaluations.push({
          control_framework: 'SCF', control_id: 'IAC-10', status: 'inconclusive', severity: 'medium',
          message: `Could not list the keys of ${unreadable.length} service account(s): ${unreadable.slice(0, 5).join(', ')}${unreadable.length > 5 ? ', …' : ''}. Grant iam.serviceAccountKeys.list and scan again.`
        });
      } else if (!staleKeys.length) {
        evaluations.push({ control_framework: 'SCF', control_id: 'IAC-10', status: 'pass', severity: 'info' });
      } else {
        const oldestKey = staleKeys.reduce((a, b) => (b.age_days > a.age_days ? b : a));
        evaluations.push({
          control_framework: 'SCF', control_id: 'IAC-10',
          status: 'fail', severity: 'medium',
          message: `${staleKeys.length} service-account key(s) older than 90 days. Oldest: ${oldestKey.sa} key ${oldestKey.key_id} (${oldestKey.age_days}d).`,
          remediation: { summary: 'Rotate service account keys or replace with Workload Identity / IAM conditions where possible.', ref: 'engineer://generate-implementation/key_rotation/gcp', effort_hours: 2, automation: 'semi_automated' }
        });
      }
    } catch (err) {
      evaluations.push({ control_framework: 'SCF', control_id: 'IAC-10', status: 'inconclusive', severity: 'medium', message: `Service account enumeration failed: ${err.message}` });
      ctx.errors.push({ service: 'iam', error: err.message });
    }

    findings.push(buildDoc(ctx, resource, evaluations));
    return findings;
  },

  async storage(ctx, log) {
    const findings = [];
    let buckets;
    try {
      const { stdout } = await gcloud(['storage', 'buckets', 'list', `--project=${ctx.project}`, '--format=json']);
      buckets = JSON.parse(stdout || '[]');
    } catch (err) {
      ctx.errors.push({ service: 'storage', error: err.message });
      return [buildDoc(ctx,
        { type: 'gcp_storage_project', id: ctx.project, uri: `//cloudresourcemanager.googleapis.com/projects/${ctx.project}`, account_id: ctx.project },
        [{ control_framework: 'SCF', control_id: 'CRY-05', status: 'inconclusive', severity: 'medium', message: `Bucket enumeration failed: ${err.message}` }])];
    }
    log(`storage: ${buckets.length} buckets`);
    for (const b of buckets) {
      const name = b.name || b.metadata?.name;
      if (!name) continue;
      const resource = { type: 'gcp_storage_bucket', id: name, uri: `//storage.googleapis.com/${name}`, region: (b.location || '').toLowerCase(), account_id: ctx.project };
      const evaluations = [];

      // gcloud renames the API's fields (publicAccessPrevention is public_access_prevention) and leaves out unset ones.
      const pap = b.public_access_prevention;
      if (!pap) {
        evaluations.push({ control_framework: 'SCF', control_id: 'IAC-20', status: 'inconclusive', severity: 'medium', message: 'gcloud did not report public access prevention for this bucket. Check it with gcloud storage buckets describe.' });
      } else if (pap === 'enforced') {
        evaluations.push({ control_framework: 'SCF', control_id: 'IAC-20', status: 'pass', severity: 'info' });
      } else {
        evaluations.push({
          control_framework: 'SCF', control_id: 'IAC-20', status: 'fail', severity: 'critical',
          message: `Public access prevention is '${pap}'. Bucket is not protected from accidental public exposure.`,
          remediation: { summary: 'Set publicAccessPrevention=enforced on the bucket.', ref: 'engineer://generate-implementation/storage_public_access/gcp', effort_hours: 0.1, automation: 'auto_fixable' }
        });
      }

      const uba = b.uniform_bucket_level_access;
      if (uba == null) evaluations.push({ control_framework: 'SCF', control_id: 'IAC-20', status: 'inconclusive', severity: 'medium', message: 'gcloud did not report uniform bucket-level access for this bucket. Check it with gcloud storage buckets describe.' });
      else if (uba) evaluations.push({ control_framework: 'SCF', control_id: 'IAC-20', status: 'pass', severity: 'info' });
      else evaluations.push({
        control_framework: 'SCF', control_id: 'IAC-20', status: 'fail', severity: 'medium',
        message: 'Uniform bucket-level access is disabled; ACLs can grant object-level permissions.',
        remediation: { summary: 'Enable uniformBucketLevelAccess to force IAM-only access control.', ref: 'engineer://generate-implementation/storage_uniform_access/gcp', effort_hours: 0.1, automation: 'auto_fixable' }
      });

      if (b.default_kms_key) {
        evaluations.push({ control_framework: 'SCF', control_id: 'CRY-05', status: 'pass', severity: 'info' });
      } else {
        evaluations.push({
          control_framework: 'SCF', control_id: 'CRY-05', status: 'pass', severity: 'info',
          message: 'Google-managed encryption (default). For regulated workloads, consider CMEK.'
        });
      }

      const logging = b.logging_config?.logBucket;
      if (logging) evaluations.push({ control_framework: 'SCF', control_id: 'MON-03', status: 'pass', severity: 'info' });
      else evaluations.push({
        control_framework: 'SCF', control_id: 'MON-03', status: 'fail', severity: 'low',
        message: 'Bucket access logging not configured.',
        remediation: { summary: 'Enable access logging to a dedicated log sink bucket.', ref: 'engineer://generate-implementation/storage_logging/gcp', effort_hours: 0.25, automation: 'auto_fixable' }
      });

      findings.push(buildDoc(ctx, resource, evaluations));
    }
    return findings;
  },

  async logging(ctx, log) {
    const resource = { type: 'gcp_logging', id: `logging-${ctx.project}`, uri: `//logging.googleapis.com/projects/${ctx.project}`, account_id: ctx.project };
    const evaluations = [];
    try {
      const { stdout } = await gcloud(['logging', 'sinks', 'list', `--project=${ctx.project}`, '--format=json']);
      const sinks = JSON.parse(stdout || '[]');
      // Every project has the built-in _Default and _Required sinks, so they say nothing about long-term retention.
      const own = sinks.filter(s => !['_Default', '_Required'].includes(s.name) && !s.disabled);
      const auditSinks = own.filter(exportsAuditLogs);
      if (own.length) {
        evaluations.push(auditSinks.length
          ? { control_framework: 'SCF', control_id: 'MON-02', status: 'pass', severity: 'info', message: `Audit logs are exported by: ${auditSinks.map(s => s.name).join(', ')}.` }
          : { control_framework: 'SCF', control_id: 'MON-02', status: 'inconclusive', severity: 'medium', message: `Could not tell from their filters whether these sinks export audit logs: ${own.map(s => s.name).join(', ')}. Check that one includes cloudaudit.googleapis.com.` });
        evaluations.push({
          control_framework: 'SCF', control_id: 'MON-08', status: 'inconclusive', severity: 'medium',
          message: `This scan does not read who can access the sink destinations. Check that none is public: ${[...new Set(own.map(s => s.destination))].join(', ')}.`
        });
      } else {
        evaluations.push({
          control_framework: 'SCF', control_id: 'MON-02', status: 'fail', severity: 'high',
          message: 'No log sink of this project exports its logs. Google keeps Admin Activity logs for 400 days, but Data Access logs only for 30 days by default. A sink on the folder or organization is not visible here.',
          remediation: { summary: 'Create a log sink exporting audit logs to long-term storage (GCS or BigQuery).', ref: 'engineer://generate-implementation/audit_logging/gcp', effort_hours: 1, automation: 'auto_fixable' }
        });
      }
    } catch (err) {
      evaluations.push({ control_framework: 'SCF', control_id: 'MON-02', status: 'inconclusive', severity: 'medium', message: `Log sinks fetch failed: ${err.message}` });
      ctx.errors.push({ service: 'logging', error: err.message });
    }
    return [buildDoc(ctx, resource, evaluations)];
  },

  async kms(ctx, log) {
    const findings = [];
    const locations = ['global', 'us', 'us-central1', 'us-east1', 'us-west1', 'europe', 'europe-west1', 'asia'];
    const keyrings = [];
    const unreadable = [];
    const projectDoc = evaluation => buildDoc(ctx, { type: 'gcp_kms', id: `kms-${ctx.project}`, uri: `//cloudresourcemanager.googleapis.com/projects/${ctx.project}`, account_id: ctx.project },
      [{ control_framework: 'SCF', control_id: 'CRY-09', ...evaluation }]);
    let lastError;
    for (const loc of locations) {
      try {
        const { stdout } = await gcloud(['kms', 'keyrings', 'list', `--location=${loc}`, `--project=${ctx.project}`, '--format=json']);
        for (const kr of JSON.parse(stdout || '[]')) keyrings.push({ ...kr, location: loc });
      } catch (err) {
        if (err.code === 'API_DISABLED') {
          return [projectDoc({ status: 'not_applicable', severity: 'info', message: 'The Cloud KMS API is not enabled in this project.' })];
        }
        unreadable.push(loc);
        lastError = err;
      }
    }

    if (unreadable.length) {
      findings.push(projectDoc({ status: 'inconclusive', severity: 'medium', message: `Could not list key rings in ${unreadable.join(', ')}: ${lastError.message}` }));
      if (unreadable.length === locations.length) ctx.errors.push({ service: 'kms', error: lastError.message });
    } else if (!keyrings.length) {
      return [projectDoc({ status: 'not_applicable', severity: 'info', message: `No key rings found in the locations this scan covers: ${locations.join(', ')}.` })];
    }

    for (const kr of keyrings) {
      const krName = kr.name.split('/').pop();
      try {
        const { stdout } = await gcloud(['kms', 'keys', 'list', `--keyring=${krName}`, `--location=${kr.location}`, `--project=${ctx.project}`, '--format=json']);
        const keys = JSON.parse(stdout || '[]');
        for (const k of keys) {
          const keyName = k.name.split('/').pop();
          const resource = { type: 'gcp_kms_key', id: k.name, uri: `//cloudkms.googleapis.com/${k.name}`, region: kr.location, account_id: ctx.project };
          const evaluations = [];
          const period = k.rotationPeriod;  // e.g. "7776000s" (90d)
          if (k.purpose !== 'ENCRYPT_DECRYPT') {
            evaluations.push({ control_framework: 'SCF', control_id: 'CRY-09', status: 'not_applicable', severity: 'info', message: `Purpose '${k.purpose}' — rotation semantics differ.` });
          } else if (!period) {
            evaluations.push({
              control_framework: 'SCF', control_id: 'CRY-09', status: 'fail', severity: 'medium',
              message: `Key ${keyName} has no automatic rotation configured.`,
              remediation: { summary: 'Set rotationPeriod to 7776000s (90d) or shorter.', ref: 'engineer://generate-implementation/key_rotation/gcp', effort_hours: 0.1, automation: 'auto_fixable' }
            });
          } else {
            const seconds = parseInt(period, 10);
            if (seconds > 7776000) evaluations.push({
              control_framework: 'SCF', control_id: 'CRY-09', status: 'fail', severity: 'medium',
              message: `Key ${keyName} rotation period is ${Math.round(seconds/86400)}d — exceeds 90d baseline.`,
              remediation: { summary: 'Shorten rotationPeriod to 7776000s (90d).', ref: 'engineer://generate-implementation/key_rotation/gcp', effort_hours: 0.1, automation: 'auto_fixable' }
            });
            else evaluations.push({ control_framework: 'SCF', control_id: 'CRY-09', status: 'pass', severity: 'info' });
          }
          findings.push(buildDoc(ctx, resource, evaluations));
        }
      } catch (err) {
        findings.push(buildDoc(ctx, { type: 'gcp_kms_keyring', id: kr.name, uri: `//cloudkms.googleapis.com/${kr.name}`, region: kr.location, account_id: ctx.project },
          [{ control_framework: 'SCF', control_id: 'CRY-09', status: 'inconclusive', severity: 'low', message: err.message }]));
      }
    }
    return findings;
  },

  async compute(ctx, log) {
    const resource = { type: 'gcp_compute_project', id: `compute-${ctx.project}`, uri: `//compute.googleapis.com/projects/${ctx.project}`, account_id: ctx.project };
    const evaluations = [];
    try {
      const { stdout } = await gcloud(['compute', 'project-info', 'describe', `--project=${ctx.project}`, '--format=json']);
      const info = JSON.parse(stdout);
      const metadata = info.commonInstanceMetadata?.items || [];
      const osLogin = metadata.find(i => i.key === 'enable-oslogin');
      // Compute Engine accepts TRUE, Y, Yes and 1, in any case.
      if (/^(true|y|yes|1)$/i.test(osLogin?.value)) {
        evaluations.push({ control_framework: 'SCF', control_id: 'IAC-02', status: 'pass', severity: 'info' });
      } else {
        evaluations.push({
          control_framework: 'SCF', control_id: 'IAC-02', status: 'fail', severity: 'medium',
          message: 'OS Login is not enabled at the project level; instances may fall back to SSH keys in metadata.',
          remediation: { summary: 'Set project metadata enable-oslogin=TRUE.', ref: 'engineer://generate-implementation/compute_os_login/gcp', effort_hours: 0.1, automation: 'auto_fixable' }
        });
      }
    } catch (err) {
      if (err.code === 'API_DISABLED') {
        evaluations.push({ control_framework: 'SCF', control_id: 'IAC-02', status: 'not_applicable', severity: 'info', message: 'The Compute Engine API is not enabled in this project.' });
      } else {
        evaluations.push({ control_framework: 'SCF', control_id: 'IAC-02', status: 'inconclusive', severity: 'low', message: err.message });
        ctx.errors.push({ service: 'compute', error: err.message });
      }
    }
    return [buildDoc(ctx, resource, evaluations)];
  }
};

// A sink without a filter exports everything. A filter counts when it only picks logs by name, joined by OR:
// any other condition could leave audit entries out, and is for a person to judge.
function exportsAuditLogs({ filter, exclusions }) {
  if (exclusions?.length) return false;
  if (!filter || filter === '(empty filter)') return true;
  const rest = filter.replace(/(?<![-\w])logName\s*(=~|[:=])\s*("[^"]*"|[^\s()"]+)|(?<![-\w])log_id\("[^"]*"\)/gi, '');
  return filter.includes('cloudaudit.googleapis.com') && /^(\s|[()]|\bOR\b)*$/.test(rest);
}

function buildDoc(ctx, resource, evaluations) {
  return {
    schema_version: '1.0.0',
    source: SOURCE,
    source_version: SOURCE_VERSION,
    run_id: ctx.runId,
    collected_at: new Date().toISOString(),
    resource,
    evaluations
  };
}

async function gcloud(args) {
  try {
    return await execFileP('gcloud', args, { maxBuffer: 64 * 1024 * 1024 });
  } catch (err) {
    const stderr = String(err.stderr || '').trim();
    // gcloud may print warnings before the error.
    const lines = stderr.split('\n');
    const message = lines.find(l => l.startsWith('ERROR')) || lines[0] || err.message;
    if (/active account selected|problem refreshing .*auth tokens|reauthentication|credentials are no longer valid|does not have any valid credentials|invalid_grant|UNAUTHENTICATED|ReauthFailed/i.test(stderr)) {
      fail(EXIT.AUTH, `gcloud credentials are missing or expired: ${message} Run gcloud auth login.`);
    }
    if (/RESOURCE_EXHAUSTED|Quota exceeded|rateLimitExceeded|HTTPError 429/i.test(stderr)) {
      fail(EXIT.RATE_LIMITED, `GCP rate limited the scan: ${message} Retry later.`);
    }
    const e = new Error(message);
    if (/API has not been used in project|SERVICE_DISABLED|not enabled on project/i.test(stderr)) e.code = 'API_DISABLED';
    throw e;
  }
}

function usage() {
  return `Usage: node collect.js [options]

Scan GCP IAM, Cloud Storage, Logging, KMS, and Compute compliance posture and emit v1 findings.

Options:
  --project=<id>    Override configured GCP project ID
  --services=<csv>  Subset of iam,storage,logging,kms,compute,secret-manager
  --output=<fmt>    summary (default) | json | silent
  --refresh         Ignore cache and re-query GCP
  --quiet           Suppress stderr progress logs
  -h, --help        Show this help message and exit
`;
}

function parseArgs(argv) {
  const out = { project: '', services: [], output: 'summary', quiet: false, help: false };
  let servicesSeen = false;
  for (const tok of argv) {
    if (tok === '--help' || tok === '-h') { out.help = true; return out; }
    if (!tok.startsWith('--')) continue;
    const [k, v] = tok.slice(2).split('=');
    switch (k) {
      case 'project':  out.project = v || ''; break;
      case 'services':
        if (servicesSeen) fail(EXIT.USAGE, 'Repeated --services flag is not allowed.');
        servicesSeen = true;
        out.services = String(v || '').split(',').map(s => s.trim()).filter(Boolean); break;
      case 'output':   out.output = v || 'summary'; break;
      case 'refresh':  break;
      case 'quiet':    out.quiet = true; break;
      default: fail(EXIT.USAGE, `Unknown flag: --${k}`);
    }
  }
  return out;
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
    const trimmed = line.slice(indent);
    const listMatch = trimmed.match(/^-\s+(.*)$/);
    if (listMatch) {
      if (!Array.isArray(parent._list)) parent._list = [];
      let v = listMatch[1];
      if (v.startsWith('"') && v.endsWith('"')) v = v.slice(1, -1);
      parent._list.push(v);
      continue;
    }
    const m = trimmed.match(/^([A-Za-z0-9_]+):\s*(.*)$/);
    if (!m) continue;
    const key = m[1];
    let val = m[2];
    if (val === '') {
      const child = {}; parent[key] = child; stack.push({ indent, obj: child });
    } else if (val.startsWith('[') && val.endsWith(']')) {
      parent[key] = val.slice(1, -1).split(',').map(s => s.trim().replace(/^"|"$/g, '')).filter(Boolean);
    } else {
      if (val.startsWith('"') && val.endsWith('"')) val = val.slice(1, -1);
      else if (val === 'true' || val === 'false') val = val === 'true';
      else if (/^-?\d+(\.\d+)?$/.test(val)) val = Number(val);
      parent[key] = val;
    }
  }
  const fix = (o) => {
    if (!o || typeof o !== 'object') return;
    for (const [k, v] of Object.entries(o)) {
      if (v && typeof v === 'object' && !Array.isArray(v)) {
        if (Array.isArray(v._list) && Object.keys(v).length === 1) { o[k] = v._list; continue; }
        fix(v);
      }
    }
  };
  fix(out);
  return out;
}

function makeRunId() {
  const d = new Date();
  const date = d.toISOString().replace(/[-:T.Z]/g, '').slice(0, 14);
  const rand = crypto.randomBytes(4).toString('hex');
  return `${date}-${rand}`;
}

function fail(code, msg) {
  process.stderr.write(`[${SOURCE}] ${msg}\n`);
  process.exit(code);
}

const invokedFromCLI = process.argv[1] !== undefined
  && import.meta.url === (() => { try { return pathToFileURL(realpathSync(process.argv[1])).href; } catch { return null; } })();
if (invokedFromCLI) {
  main(process.argv.slice(2)).catch(err => {
    process.stderr.write(`[${SOURCE}] unexpected error: ${err.stack || err.message}\n`);
    process.exit(1);
  });
}
