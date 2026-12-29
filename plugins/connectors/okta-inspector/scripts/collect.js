#!/usr/bin/env node

import { realpathSync } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { pathToFileURL } from 'node:url';

const CONFIG_DIR = process.env.CLAUDE_GRC_CONFIG_DIR || path.join(os.homedir(), '.config', 'claude-grc');
const CONFIG_FILE = path.join(CONFIG_DIR, 'connectors', 'okta-inspector.yaml');
const CACHE_DIR = path.join(os.homedir(), '.cache', 'claude-grc', 'findings', 'okta-inspector');
const RUNS_LOG = path.join(os.homedir(), '.cache', 'claude-grc', 'runs.log');
const SOURCE = 'okta-inspector';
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
  catch { fail(EXIT.NOT_CONFIGURED, `config missing (${CONFIG_FILE}). Run /okta-inspector:setup --domain=<org>.okta.com first.`); }

  const domain = config.domain;
  const orgId = config.org_id || 'unknown';
  const tokenEnv = config.token_env || 'OKTA_API_TOKEN';
  const token = process.env[tokenEnv];
  if (!token) fail(EXIT.AUTH, `Token env var ${tokenEnv} is not set. Export it and re-run.`);

  const services = args.services?.length ? args.services : Object.keys(SERVICES);
  const unknown = services.filter(svc => !SERVICES[svc]);
  if (unknown.length) fail(EXIT.USAGE, `Unknown service: ${unknown.join(', ')}. Use ${Object.keys(SERVICES).join(', ')}.`);
  const inactiveThreshold = args.inactiveThresholdDays ?? config.defaults?.inactive_threshold_days ?? 90;

  await fs.mkdir(CACHE_DIR, { recursive: true });
  // Earlier versions left this folder, and what they wrote in it, open to other users.
  await fs.chmod(path.dirname(RUNS_LOG), 0o700);
  const runId = makeRunId();
  const startedAt = Date.now();
  log(`domain=${domain} services=${services.join(',')}`);

  const findings = [];
  const errors = [];
  const ctx = {
    domain, orgId, token, runId, inactiveThreshold, log,
    unreadable(what, err) {
      if (err.code === 'OKTA_AUTH') fail(EXIT.AUTH, err.message);
      errors.push({ service: what, error: err.message, rate_limited: err.code === 'OKTA_RATE_LIMIT' });
      log(`${what} failed: ${err.message}`);
    }
  };

  for (const [check, controls] of services.flatMap(svc => Object.entries(SERVICES[svc]))) {
    try {
      findings.push(...await checks[check](ctx, log));
    } catch (err) {
      ctx.unreadable(check, err);
      findings.push(buildDoc(ctx, { type: 'okta_org', id: orgId, account_id: orgId },
        controls.map(id => inconclusive(id, `Could not be read: ${err.message}`))));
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
    domain, org_id: orgId, services,
    resources: findings.length,
    evaluations: findings.reduce((n, d) => n + d.evaluations.length, 0),
    counters, severities: sev, failing_severities: failingSev, errors: errors.length
  };
  await fs.appendFile(RUNS_LOG, JSON.stringify(manifest) + '\n');

  const summary = `${SOURCE}: ${findings.length} resources, ${manifest.evaluations} evaluations, ${counters.fail || 0} failing (${failingSev.critical || 0} critical, ${failingSev.high || 0} high, ${failingSev.medium || 0} medium), ${counters.inconclusive || 0} inconclusive.`;
  if (args.output === 'json') process.stdout.write(JSON.stringify({ run_id: runId, cache_path: cachePath, summary: manifest, errors }, null, 2) + '\n');
  else if (args.output !== 'silent') {
    process.stdout.write(summary + '\n');
    if (errors.length) process.stdout.write(`(${errors.length} partial errors)\n`);
  }

  process.exit(errors.some(e => e.rate_limited) ? EXIT.RATE_LIMITED : errors.length ? EXIT.PARTIAL : EXIT.OK);
}

// What each service checks, and the controls left open when a check cannot run.
const SERVICES = {
  policies: { passwordPolicies: ['IAC-10.1'], mfaPolicies: ['IAC-06'], signOnPolicies: ['IAC-14', 'IAC-25'] },
  users: { users: ['IAC-15.3'] },
  factors: { adminFactors: ['IAC-16', 'IAC-06', 'IAC-10'] }
};

// Requiring only these is not MFA. A security question (`okta_question` on Classic Engine) is
// something you know, like a password. NIST SP 800-63B does not accept email, and Okta can limit it to recovery.
const NOT_MFA = ['okta_password', 'security_question', 'okta_question', 'okta_email'];
const NOT_MFA_FACTOR_TYPES = ['question', 'email'];

const checks = {
  async passwordPolicies(ctx, log) {
    const findings = [];
    const pwdPolicies = (await oktaList(ctx, '/api/v1/policies?type=PASSWORD')).filter(p => p.status !== 'INACTIVE');
    log(`policies: ${pwdPolicies.length} active password policies`);
    if (!pwdPolicies.length) throw new Error('Okta returned no active password policy.');
    for (const p of pwdPolicies) {
      const resource = { type: 'okta_password_policy', id: p.id, uri: `https://${ctx.domain}/admin/access/policies`, account_id: ctx.orgId };
      const evaluations = [];
      const c = p.settings?.password?.complexity || {};
      const a = p.settings?.password?.age || {};
      const issues = [];
      if ((c.minLength || 0) < 14) issues.push(`minLength=${c.minLength || 0} (<14)`);
      if (c.minNumber === 0 && c.minSymbol === 0 && c.minLowerCase === 0 && c.minUpperCase === 0) issues.push('no complexity requirements');
      if (!a.maxAgeDays || a.maxAgeDays > 90) issues.push(`maxAgeDays=${a.maxAgeDays || 'unset'} (>90)`);
      if ((a.historyCount || 0) < 24) issues.push(`historyCount=${a.historyCount || 0} (<24)`);
      if (issues.length === 0) {
        evaluations.push({ control_framework: 'SCF', control_id: 'IAC-10.1', status: 'pass', severity: 'info' });
      } else {
        evaluations.push({
          control_framework: 'SCF', control_id: 'IAC-10.1', status: 'fail', severity: 'high',
          message: `Password policy '${p.name}' is below baseline: ${issues.join(', ')}.`,
          remediation: {
            summary: 'Tighten password complexity, age, and history to FedRAMP/NIST baseline.',
            ref: 'engineer://generate-implementation/password_policy/okta',
            effort_hours: 0.25,
            automation: 'semi_automated'
          }
        });
      }
      findings.push(buildDoc(ctx, resource, evaluations));
    }
    return findings;
  },

  async mfaPolicies(ctx, log) {
    const findings = [];
    const mfaPolicies = await oktaList(ctx, '/api/v1/policies?type=MFA_ENROLL');
    log(`policies: ${mfaPolicies.length} MFA enrollment policies`);
    let mfaRequired = false;
    for (const p of mfaPolicies) {
      // Classic Engine lists factors by name, Identity Engine lists authenticators by key.
      const settings = [...Object.entries(p.settings?.factors || {}), ...(p.settings?.authenticators || []).map(a => [a.key, a])];
      const requiredFactors = settings.filter(([key, cfg]) => cfg?.enroll?.self === 'REQUIRED' && !NOT_MFA.includes(key));
      if (p.status === 'ACTIVE' && requiredFactors.length > 0) mfaRequired = true;
    }
    const mfaResource = { type: 'okta_org_mfa_posture', id: `mfa-${ctx.orgId}`, account_id: ctx.orgId };
    if (mfaRequired) {
      findings.push(buildDoc(ctx, mfaResource, [{ control_framework: 'SCF', control_id: 'IAC-06', status: 'pass', severity: 'info' }]));
    } else {
      findings.push(buildDoc(ctx, mfaResource, [{
        control_framework: 'SCF', control_id: 'IAC-06', status: 'fail', severity: 'high',
        message: 'No active MFA enrollment policy requires a second factor. Security questions and email do not count.',
        remediation: { summary: 'Configure an MFA enrollment policy requiring WebAuthn or TOTP for all users.', ref: 'engineer://generate-implementation/mfa_enforcement/okta', effort_hours: 0.5, automation: 'semi_automated' }
      }]));
    }
    return findings;
  },

  async signOnPolicies(ctx, log) {
    const findings = [];
    const soPolicies = (await oktaList(ctx, '/api/v1/policies?type=OKTA_SIGN_ON')).filter(p => p.status === 'ACTIVE');
    log(`policies: ${soPolicies.length} active sign-on policies`);
    if (!soPolicies.length) throw new Error('Okta returned no active sign-on policy.');
    for (const p of soPolicies) {
      const resource = { type: 'okta_signon_policy', id: p.id, uri: `https://${ctx.domain}/admin/access/policies`, account_id: ctx.orgId };
      const evaluations = [];
      try {
        const rules = await oktaList(ctx, `/api/v1/policies/${p.id}/rules`);
        const longest = mostPermissiveSessionValue(rules, 'maxSessionLifetimeMinutes');
        const longestIdle = mostPermissiveSessionValue(rules, 'maxSessionIdleMinutes');
        evaluations.push(sessionEvaluation({
          controlId: 'IAC-14',
          policyName: p.name,
          value: longest,
          baselineMinutes: 720,
          label: 'session lifetime',
          baselineLabel: '>720min/12h baseline',
          remediationSummary: 'Cap maxSessionLifetimeMinutes at 720 (12 hours) or less.',
          missingMessage: `Policy '${p.name}' has no rule declaring maxSessionLifetimeMinutes; session lifetime could not be evaluated.`
        }));
        evaluations.push(sessionEvaluation({
          controlId: 'IAC-25',
          policyName: p.name,
          value: longestIdle,
          baselineMinutes: 15,
          label: 'idle timeout',
          baselineLabel: '>15min baseline',
          remediationSummary: 'Cap maxSessionIdleMinutes at 15 or less.',
          missingMessage: `Policy '${p.name}' has no rule declaring maxSessionIdleMinutes; idle timeout could not be evaluated.`
        }));
      } catch (err) {
        ctx.unreadable('sign-on rules', err);
        evaluations.push(...['IAC-14', 'IAC-25'].map(id => inconclusive(id, `Rules fetch failed: ${err.message}`)));
      }
      findings.push(buildDoc(ctx, resource, evaluations));
    }

    return findings;
  },

  async users(ctx, log) {
    const threshold = ctx.inactiveThreshold;
    const thresholdDate = new Date(Date.now() - threshold * 86400000).toISOString();
    const users = await oktaList(ctx, `/api/v1/users?filter=status eq "ACTIVE"&limit=200`);
    log(`users: ${users.length} active users`);
    if (!users.length) throw new Error('Okta returned no active users.');
    const stale = users.filter(u => {
      const last = u.lastLogin ? Date.parse(u.lastLogin) : null;
      if (!last) return false;
      return last < Date.parse(thresholdDate);
    });
    const neverLogged = users.filter(u => !u.lastLogin && u.activated && Date.parse(u.activated) < Date.parse(thresholdDate));

    const resource = { type: 'okta_user_inventory', id: `users-${ctx.orgId}`, account_id: ctx.orgId };
    const evaluations = [];
    if (!stale.length && !neverLogged.length) {
      evaluations.push({ control_framework: 'SCF', control_id: 'IAC-15.3', status: 'pass', severity: 'info' });
    } else {
      const parts = [];
      if (stale.length) parts.push(`${stale.length} user(s) inactive >${threshold}d`);
      if (neverLogged.length) parts.push(`${neverLogged.length} user(s) never logged in (activated >${threshold}d ago)`);
      evaluations.push({
        control_framework: 'SCF', control_id: 'IAC-15.3', status: 'fail', severity: 'medium',
        message: `${parts.join(' · ')}.`,
        remediation: {
          summary: `Deactivate or re-certify users inactive beyond ${threshold} days.`,
          ref: 'engineer://generate-implementation/user_lifecycle/okta',
          effort_hours: 1,
          automation: 'semi_automated'
        }
      });
    }
    return [buildDoc(ctx, resource, evaluations)];
  },

  async adminFactors(ctx, log) {
    // Okta lists everyone with any admin role; which role takes a call per person.
    const assignees = await oktaList(ctx, '/api/v1/iam/assignees/users');
    const admins = [];
    let rolesUnread = 0;
    for (const { id } of assignees) {
      try {
        const roles = await oktaList(ctx, `/api/v1/users/${id}/roles`);
        if (roles.some(role => role.type === 'SUPER_ADMIN' && role.status !== 'INACTIVE')) admins.push(id);
      } catch (err) {
        ctx.unreadable('admin roles', err);
        rolesUnread++;
      }
    }
    log(`factors: ${admins.length} super admins`);
    // Every org has a super admin, so none means the token cannot see them.
    if (!admins.length) throw new Error('Okta returned no super admins. Check that the token may read admin roles.');
    const resource = { type: 'okta_admin_factors', id: `admin-factors-${ctx.orgId}`, account_id: ctx.orgId };
    const evaluations = [];

    if (admins.length > 5) {
      evaluations.push({
        control_framework: 'SCF', control_id: 'IAC-16', status: 'fail', severity: 'medium',
        message: `${admins.length} super admins exceeds typical baseline (≤5).`,
        remediation: { summary: 'Use role-based admin delegation instead of blanket super-admin.', ref: 'engineer://generate-implementation/admin_scope/okta', effort_hours: 2, automation: 'manual' }
      });
    } else if (rolesUnread) {
      evaluations.push(inconclusive('IAC-16', `${admins.length} super admins found, but the roles of ${rolesUnread} admin(s) could not be read.`));
    } else {
      evaluations.push({ control_framework: 'SCF', control_id: 'IAC-16', status: 'pass', severity: 'info' });
    }

    let adminsWithoutMFA = 0;
    let adminsWithoutBackup = 0;
    let unread = rolesUnread;
    for (const id of admins) {
      try {
        const factors = await oktaList(ctx, `/api/v1/users/${id}/factors`);
        const active = factors.filter(f => f.status === 'ACTIVE' && !NOT_MFA_FACTOR_TYPES.includes(f.factorType));
        if (active.length === 0) adminsWithoutMFA++;
        if (active.length < 2) adminsWithoutBackup++;
      } catch (err) {
        ctx.unreadable('admin factors', err);
        unread++;
      }
    }
    const unreadMessage = `The roles or MFA factors of ${unread} admin(s) could not be read.`;

    if (adminsWithoutMFA > 0) {
      evaluations.push({
        control_framework: 'SCF', control_id: 'IAC-06', status: 'fail', severity: 'critical',
        message: `${adminsWithoutMFA} super-admin user(s) have no MFA factor enrolled. Security questions and email do not count.`,
        remediation: { summary: 'Require WebAuthn enrollment for all admins before next login.', ref: 'engineer://generate-implementation/mfa_enforcement/okta', effort_hours: 0.5, automation: 'semi_automated' }
      });
    } else if (unread) {
      evaluations.push(inconclusive('IAC-06', unreadMessage));
    } else {
      evaluations.push({ control_framework: 'SCF', control_id: 'IAC-06', status: 'pass', severity: 'info' });
    }
    if (adminsWithoutBackup > 0) {
      evaluations.push({
        control_framework: 'SCF', control_id: 'IAC-10', status: 'fail', severity: 'high',
        message: `${adminsWithoutBackup} super-admin(s) have fewer than 2 MFA factors, so no backup.`,
        remediation: { summary: 'Require enrollment of at least two distinct factor types per admin.', ref: 'engineer://generate-implementation/mfa_enforcement/okta', effort_hours: 0.5, automation: 'semi_automated' }
      });
    } else if (unread) {
      evaluations.push(inconclusive('IAC-10', unreadMessage));
    } else {
      evaluations.push({ control_framework: 'SCF', control_id: 'IAC-10', status: 'pass', severity: 'info' });
    }

    return [buildDoc(ctx, resource, evaluations)];
  }
};

function isFiniteNumber(v) {
  return typeof v === 'number' && Number.isFinite(v);
}

/**
 * Most permissive value a policy's rules allow for a session setting.
 *
 * Okta encodes "unlimited" as 0, which is the *weakest* setting but the
 * smallest number, so a plain Math.max would rank it as the strictest and
 * report unlimited sessions as compliant. Unlimited is mapped to Infinity for
 * the comparison and reported back as 0.
 *
 * Returns null when no rule declares the setting, which the caller reports as
 * inconclusive rather than pass.
 */
function mostPermissiveSessionValue(rules, key) {
  const declared = rules.map(r => r.actions?.signon?.session?.[key]).filter(isFiniteNumber);
  if (!declared.length) return null;
  return declared.some(v => v === 0) ? 0 : Math.max(...declared);
}

function sessionEvaluation({ controlId, policyName, value, baselineMinutes, label, baselineLabel, remediationSummary, missingMessage }) {
  if (value === null) {
    return { control_framework: 'SCF', control_id: controlId, status: 'inconclusive', severity: 'low', message: missingMessage };
  }
  if (value === 0 || value > baselineMinutes) {
    return {
      control_framework: 'SCF', control_id: controlId, status: 'fail', severity: 'medium',
      message: `Policy '${policyName}' allows ${label} ${value === 0 ? 'unlimited' : value + 'min'} (${baselineLabel}).`,
      remediation: { summary: remediationSummary, ref: 'engineer://generate-implementation/session_policy/okta', effort_hours: 0.1, automation: 'auto_fixable' }
    };
  }
  return {
    control_framework: 'SCF', control_id: controlId, status: 'pass', severity: 'info',
    message: `Policy '${policyName}' caps ${label} at ${value}min.`
  };
}

function inconclusive(controlId, message) {
  return { control_framework: 'SCF', control_id: controlId, status: 'inconclusive', severity: 'low', message };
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

async function oktaGet(ctx, url, retry = true) {
  const pathAndQuery = url.replace(`https://${ctx.domain}`, '');
  const res = await fetch(url, { headers: { 'Authorization': `SSWS ${ctx.token}`, 'Accept': 'application/json' } });
  if (res.status === 401) {
    const e = new Error(`Okta 401 on ${pathAndQuery}. Token is invalid or expired.`);
    e.code = 'OKTA_AUTH';
    throw e;
  }
  if (res.status === 429) {
    // X-Rate-Limit-Reset is when the limit lifts, in epoch seconds. Okta's limits are per minute.
    const wait = Number(res.headers.get('x-rate-limit-reset')) * 1000 - Date.now();
    if (retry && wait < 90_000) {
      ctx.log(`rate limited; waiting ${Math.max(1, Math.ceil(wait / 1000))}s`);
      await new Promise(resolve => setTimeout(resolve, Math.max(1000, wait)));
      return oktaGet(ctx, url, false);
    }
    const e = new Error(`Okta rate limit on ${pathAndQuery}.`);
    e.code = 'OKTA_RATE_LIMIT';
    throw e;
  }
  if (res.status === 403) throw new Error(`Okta 403 on ${pathAndQuery}. The token may not read this.`);
  if (!res.ok) throw new Error(`Okta HTTP ${res.status} on ${pathAndQuery}`);
  return res;
}

// Every page of a list. Most endpoints return an array and link to the next page
// in a header; the IAM ones return { value, _links }.
async function oktaList(ctx, pathAndQuery) {
  let url = `https://${ctx.domain}${pathAndQuery}`;
  const out = [];
  while (url) {
    const res = await oktaGet(ctx, url);
    const data = await res.json();
    const items = Array.isArray(data) ? data : data?.value;
    if (!Array.isArray(items)) throw new Error(`Okta returned no list on ${pathAndQuery}`);
    out.push(...items);
    const next = /<([^>]+)>;\s*rel="next"/.exec(res.headers.get('link') || '')?.[1] ?? data._links?.next?.href;
    url = next === url ? null : next;
  }
  return out;
}

function usage() {
  return `Usage: node collect.js [options]

Scan Okta authentication policies, MFA, sessions, users, and admin factors and emit v1 findings.

Options:
  --services=<csv>               Subset of policies,users,factors (default: all)
  --output=<fmt>                 summary (default) | json | silent
  --include-deactivated          Include deactivated users in scan
  --inactive-threshold-days=<n>  Inactivity threshold in days (default: 90)
  --quiet                        Suppress stderr progress logs
  -h, --help                     Show this help message and exit
`;
}

function parseArgs(argv) {
  const out = { services: [], output: 'summary', quiet: false, includeDeactivated: false, inactiveThresholdDays: null, help: false };
  for (const tok of argv) {
    if (tok === '--help' || tok === '-h') { out.help = true; return out; }
    if (!tok.startsWith('--')) continue;
    const [k, v] = tok.slice(2).split('=');
    switch (k) {
      case 'services': out.services = String(v || '').split(',').map(s => s.trim()).filter(Boolean); break;
      case 'output':   out.output = v || 'summary'; break;
      case 'include-deactivated': out.includeDeactivated = true; break;
      case 'inactive-threshold-days': out.inactiveThresholdDays = parseInt(v, 10); break;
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
    const m = line.slice(indent).match(/^([A-Za-z0-9_]+):\s*(.*)$/);
    if (!m) continue;
    const key = m[1]; let val = m[2];
    if (val === '') { const child = {}; parent[key] = child; stack.push({ indent, obj: child }); }
    else {
      if (val.startsWith('"') && val.endsWith('"')) val = val.slice(1, -1);
      else if (val === 'true' || val === 'false') val = val === 'true';
      else if (/^-?\d+(\.\d+)?$/.test(val)) val = Number(val);
      parent[key] = val;
    }
  }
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

export { mostPermissiveSessionValue, sessionEvaluation };
