import assert from 'node:assert/strict';
import test from 'node:test';
import { createSandbox, evaluation, statuses } from '../helpers/sandbox.mjs';

const SOURCE = 'datadog-inspector';
const script = name => `plugins/connectors/${SOURCE}/scripts/${name}`;
const SITE = 'dd.example';
const API = `https://api.${SITE}`;
const CONFIG = '~/.config/claude-grc/connectors/datadog-inspector';
const env = { DD_API_KEY: 'api-key-value-1', DD_APP_KEY: 'app-key-value-1' };

const saml = (enabled, strict) => ({ public_id: 'org-1', settings: { saml: { enabled }, saml_strict_mode: { enabled: strict } } });
const SECURE = {
  validate: { json: { valid: true } },
  indexes: { json: { indexes: [{ name: 'main', num_retention_days: 15 }] } },
  monitors: { json: [{ id: 1, name: 'prod checkout latency', creator: { email: 'jane.doe@example.com' } }] },
  audit: { json: { data: [{ id: 'e1', attributes: { attributes: { usr: { email: 'jane.doe@example.com' } } } }] } },
  roles: { json: { data: [{ id: 'r1', attributes: { name: 'Admin', user_count: 4 } }], meta: { page: { total_count: 6 } } } },
  org: { json: { orgs: [saml(true, true)] } },
};
const PATHS = { validate: '/api/v1/validate', indexes: '/api/v1/logs/config/indexes', monitors: '/api/v1/monitor', audit: '/api/v2/audit/events', roles: '/api/v2/roles', org: '/api/v1/org' };
const stub = (sandbox, answers = {}) => sandbox.stubFetch(Object.entries({ ...SECURE, ...answers }).map(([name, answer]) => ({ url: API + PATHS[name], ...answer })));

function setup(t, answers) {
  const sandbox = createSandbox(t);
  sandbox.write(`${CONFIG}.yaml`, `site: "${SITE}"\n`);
  stub(sandbox, answers);
  return { sandbox, collect: (...args) => sandbox.run(script('collect.js'), args, { env }) };
}

test('a well configured organization passes what the API can prove, and nothing else', async t => {
  const { sandbox, collect } = setup(t);
  const { code, stdout, stderr } = await collect();
  assert.equal(code, 0, stderr);
  assert.equal(stdout, 'datadog-inspector: 1 resources, 6 evaluations, 0 failing (0 high), 2 inconclusive.\n');
  assert.deepEqual(sandbox.lastRun().failing_severities, { critical: 0, high: 0, medium: 0, low: 0, info: 0 });

  const findings = sandbox.findings(SOURCE);
  assert.deepEqual(statuses(findings, SITE), {
    'DCH-07': 'pass', 'MON-01.2': 'pass', 'LOG-08': 'pass', 'IAC-04': 'pass',
    'GOV-03': 'inconclusive', 'IAC-07': 'inconclusive',
  });
  assert.match(evaluation(findings, SITE, 'IAC-07').message, /roles found: 6\. Check that/);
  assert.equal(sandbox.lastRun().errors, 0);
  assert.deepEqual(sandbox.unexpectedCalls(), []);
});

for (const [name, answers, control, status, message] of [
  ['short log retention', { indexes: { json: { indexes: [{ name: 'main', num_retention_days: 15 }, { name: 'debug', num_retention_days: 3 }] } } }, 'DCH-07', 'fail', /^1 Datadog log index/],
  ['no log indexes', { indexes: { json: { indexes: [] } } }, 'DCH-07', 'inconclusive', /no indexes/],
  ['no monitor for a critical service', { monitors: { json: [{ id: 1, name: 'product catalog', priority: 3 }] } }, 'MON-01.2', 'fail', /No critical or production/],
  ['a priority 1 monitor', { monitors: { json: [{ id: 1, name: 'checkout', priority: 1 }] } }, 'MON-01.2', 'pass', /1 critical/],
  ['an empty audit trail', { audit: { json: { data: [] } } }, 'LOG-08', 'inconclusive', /no events for the last 24 hours/],
  ['SAML off', { org: { json: { orgs: [saml(false, false)] } } }, 'IAC-04', 'fail', /single sign-on is off/],
  ['SAML on but not required', { org: { json: { orgs: [saml(true, false)] } } }, 'IAC-04', 'inconclusive', /Login Methods/],
  ['one of two organizations without SAML', { org: { json: { orgs: [saml(true, true), saml(false, false)] } } }, 'IAC-04', 'fail', /off/],
]) {
  test(`${name}: ${control} is ${status}`, async t => {
    const { sandbox, collect } = setup(t, answers);
    await collect();
    const finding = evaluation(sandbox.findings(SOURCE), SITE, control);
    assert.equal(finding.status, status);
    assert.match(finding.message, message);
    if (status === 'fail') {
      assert.equal(finding.severity, 'high');
      assert.deepEqual([sandbox.lastRun().counters.fail, sandbox.lastRun().failing_severities.high], [1, 1]);
    }
  });
}

test('anything the keys may not read is inconclusive, and the reason is kept', async t => {
  const refused = { status: 403, json: { errors: ['Forbidden'] } };
  const { sandbox, collect } = setup(t, { indexes: refused, monitors: refused, audit: refused, roles: refused, org: { status: 429, json: { errors: ['Rate limited'] } } });
  assert.match((await collect()).stdout, /6 evaluations, 0 failing/);
  const findings = sandbox.findings(SOURCE);
  assert.deepEqual(new Set(Object.values(statuses(findings, SITE))), new Set(['inconclusive']));
  assert.match(evaluation(findings, SITE, 'DCH-07').message, /Forbidden/);
  assert.match(evaluation(findings, SITE, 'IAC-04').message, /Rate limited/);
  assert.equal(sandbox.lastRun().errors, 5);
});

test('neither keys nor email addresses are printed or cached', async t => {
  const { sandbox, collect } = setup(t);
  const { stdout, stderr } = await collect('--output=json');
  const cache = sandbox.files('~/.cache').map(f => sandbox.read(`~/.cache/${f}`)).join('');
  assert.doesNotMatch(stdout + stderr + cache, /key-value-1|jane\.doe/);
  assert.equal(sandbox.exists(JSON.parse(stdout).cache_path.replace(sandbox.home, '~')), true);
  assert.equal((await collect('--output=silent')).stdout, '');
});

test('setup and credential problems stop the run with a clear message', async t => {
  const sandbox = createSandbox(t);
  const collect = extra => sandbox.run(script('collect.js'), [], { env: extra });
  const missing = await collect(env);
  assert.deepEqual([missing.code, /Run \/datadog-inspector:setup first/.test(missing.stderr)], [5, true]);

  sandbox.write(`${CONFIG}.yaml`, `site: "${SITE}"\n`);
  const noKeys = await collect({});
  assert.deepEqual([noKeys.code, /missing Datadog API\/app key/.test(noKeys.stderr)], [2, true]);

  stub(sandbox, { validate: { status: 403, json: { errors: ['Forbidden'] } } });
  const refused = await collect(env);
  assert.deepEqual([refused.code, /credential validation failed: Forbidden/.test(refused.stderr)], [2, true]);
  assert.equal(sandbox.exists('~/.cache/claude-grc/runs.log'), false);
});

test('setup checks the keys, saves them privately, and collect and status can use them', async t => {
  const sandbox = createSandbox(t);
  const args = ['--api-key=api-key-value-1', '--app-key=app-key-value-1', `--site=${SITE}`];
  stub(sandbox, { validate: { status: 403, json: { errors: ['Forbidden'] } } });
  const refused = await sandbox.run(script('setup.sh'), args);
  assert.deepEqual([refused.code, /failed: Forbidden/.test(refused.stderr), sandbox.exists(`${CONFIG}.env`)], [2, true, false]);

  stub(sandbox);
  const { code, stdout, stderr } = await sandbox.run(script('setup.sh'), args);
  assert.equal(code, 0, stderr);
  assert.doesNotMatch(stdout + stderr, /key-value-1/);
  assert.equal(sandbox.mode(`${CONFIG}.env`), 0o600);

  assert.match((await sandbox.run(script('status.sh'))).stdout, /status: +ready[^]*last run: +never/);
  assert.equal((await sandbox.run(script('collect.js'))).code, 0);
  assert.match((await sandbox.run(script('status.sh'))).stdout, /status: +ready[^]*cached: +1 resources, 6 evaluations/);
});

test('status tells a missing setup from rejected keys, and uses the keys collect would', async t => {
  const sandbox = createSandbox(t);
  const status = extra => sandbox.run(script('status.sh'), [], { env: extra });
  const missing = await status({});
  assert.deepEqual([missing.code, /not-configured/.test(missing.stdout)], [2, true]);

  sandbox.write(`${CONFIG}.yaml`, `site: "${SITE}"\n`);
  sandbox.write(`${CONFIG}.env`, 'DD_API_KEY="old"\nDD_APP_KEY="old"\n');
  stub(sandbox, { validate: { status: 403, json: {} } });
  const refused = await status({});
  assert.deepEqual([refused.code, /credentials-expired/.test(refused.stdout)], [2, true]);

  stub(sandbox);
  assert.equal((await status(env)).code, 0);
  assert.equal(sandbox.calls('fetch').at(-1).headers['dd-api-key'], 'api-key-value-1');
});
