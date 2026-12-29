import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { createSandbox, evaluation, statuses } from '../helpers/sandbox.mjs';

const SOURCE = 'splunk-inspector';
const script = name => `plugins/connectors/${SOURCE}/scripts/${name}`;
const BASE = 'https://splunk.example:8089';
const CONFIG = '~/.config/claude-grc/connectors/splunk-inspector';
const TOKEN = 'splunk-token-value-1';
const DAY = 86400;

const entry = list => ({ json: { entry: list } });
const index = (name, days, content = {}) => ({ name, content: { disabled: false, frozenTimePeriodInSecs: days * DAY, totalEventCount: 10, maxTime: new Date().toISOString(), ...content } });
const role = (name, capabilities, imported_capabilities = []) => ({ name, content: { capabilities, imported_capabilities } });
const user = (name, type) => ({ name, content: { type, email: `${name}@example.com`, realname: 'Jane Doe' } });
const search = sharing => ({ name: 'Weekly report', acl: { sharing, owner: 'jane.doe', app: 'search' } });
const SECURE = {
  info: entry([{ name: 'server-info' }]),
  indexes: entry([index('main', 90), index('_audit', 180)]),
  roles: entry([role('analyst', ['search'])]),
  users: entry([user('jane.doe', 'SAML'), user('splunk-system-user', 'System')]),
  searches: entry([search('user')]),
};
const PATHS = { info: '/services/server/info', indexes: '/services/data/indexes', roles: '/services/authorization/roles', users: '/services/authentication/users', searches: '/servicesNS/-/-/saved/searches' };
const stub = (sandbox, answers = {}) => sandbox.stubFetch(Object.entries({ ...SECURE, ...answers }).map(([name, answer]) => ({ url: BASE + PATHS[name], ...answer })));

function setup(t, answers) {
  const sandbox = createSandbox(t);
  sandbox.write(`${CONFIG}.yaml`, `base_url: "${BASE}"\ninsecure: false\ndefaults:\n  min_retention_days: 30\n`);
  stub(sandbox, answers);
  return { sandbox, collect: (...args) => sandbox.run(script('collect.js'), args, { env: { SPLUNK_TOKEN: TOKEN } }) };
}

test('a well configured deployment passes', async t => {
  const { sandbox, collect } = setup(t);
  const { code, stdout, stderr } = await collect();
  assert.equal(code, 0, stderr);
  assert.equal(stdout, 'splunk-inspector: 6 resources, 6 evaluations, 0 failing (0 high, 0 medium), 0 inconclusive.\n');
  assert.deepEqual(sandbox.lastRun().failing_severities, { critical: 0, high: 0, medium: 0, low: 0, info: 0 });
  const findings = sandbox.findings(SOURCE);
  assert.deepEqual(statuses(findings, BASE), { 'IAC-02': 'pass', 'IAC-21': 'pass', 'MON-03': 'pass' });
  assert.deepEqual(['main', 'analyst'].map(id => statuses(findings, id)), [{ 'MON-10': 'pass' }, { 'IAC-21': 'pass' }]);
  // Without count=0 Splunk returns only the first 30.
  assert.deepEqual(sandbox.calls('fetch').slice(1).map(c => new URL(c.url).searchParams.get('count')), ['0', '0', '0', '0']);
});

for (const [name, answers, resource, control, status, severity, message] of [
  ['short retention', { indexes: entry([index('_audit', 180), index('web', 29)]) }, 'web', 'MON-10', 'fail', 'high', /29 day\(s\), below 30/],
  ['an index without a retention value', { indexes: entry([index('_audit', 180), index('web', 0)]) }, 'web', 'MON-10', 'inconclusive', 'info', /does not expose/],
  ['no audit index', { indexes: entry([index('main', 90)]) }, BASE, 'MON-03', 'fail', 'high', /No Splunk _audit/],
  ['a disabled audit index', { indexes: entry([index('_audit', 180, { disabled: true })]) }, BASE, 'MON-03', 'fail', 'high', /disabled/],
  ['an audit index that went quiet', { indexes: entry([index('_audit', 180, { maxTime: '2026-01-02T03:04:05-0700' })]) }, BASE, 'MON-03', 'inconclusive', 'info', /no events from the last 24 hours/],
  ['an admin role', { roles: entry([role('ops', ['admin_all_objects', 'search'])]) }, 'ops', 'IAC-21', 'fail', 'medium', /admin_all_objects/],
  ['a role that inherits admin rights', { roles: entry([role('ops', ['search'], ['edit_roles'])]) }, 'ops', 'IAC-21', 'fail', 'medium', /edit_roles/],
  ['a local user', { users: entry([user('jane.doe', 'Splunk'), user('b', 'LDAP')]) }, BASE, 'IAC-02', 'fail', 'medium', /^1 Splunk user/],
  ['a user of unknown type', { users: entry([user('jane.doe', undefined)]) }, BASE, 'IAC-02', 'inconclusive', 'info', /how 1 user/],
  ['a globally shared search', { searches: entry([search('global'), search('user')]) }, BASE, 'IAC-21', 'fail', 'medium', /^1 saved search/],
]) {
  test(`${name}: ${control} is ${status}`, async t => {
    const { sandbox, collect } = setup(t, answers);
    assert.equal((await collect()).code, 0);
    const finding = evaluation(sandbox.findings(SOURCE), resource, control);
    assert.deepEqual([finding.status, finding.severity], [status, severity]);
    assert.match(finding.message, message);
    assert.equal(sandbox.lastRun().counters.fail, status === 'fail' ? 1 : 0);
  });
}

test('--min-retention-days overrides the configured minimum', async t => {
  const { collect } = setup(t);
  assert.match((await collect('--min-retention-days=365')).stdout, / 2 failing \(2 high, 0 medium\)/);
});

test('what the account may not read, or gets back empty, is never a pass or a fail', async t => {
  for (const [answer, code, errors] of [[{ status: 403, json: { messages: [{ text: 'insufficient permission' }] } }, 4, 4], [entry([]), 0, 0]]) {
    const { sandbox, collect } = setup(t, { indexes: answer, roles: answer, users: answer, searches: answer });
    assert.equal((await collect()).code, code);
    assert.deepEqual(statuses(sandbox.findings(SOURCE), BASE), { 'MON-10': 'inconclusive', 'MON-03': 'inconclusive', 'IAC-21': 'inconclusive', 'IAC-02': 'inconclusive' });
    assert.equal(sandbox.lastRun().errors, errors);
  }
});

test('neither credentials nor user details are printed or cached', async t => {
  const { sandbox, collect } = setup(t, { users: entry([user('jane.doe', 'Splunk')]), searches: entry([search('app')]) });
  const { stdout, stderr } = await collect('--output=json');
  const cache = sandbox.files('~/.cache').map(f => sandbox.read(`~/.cache/${f}`)).join('');
  assert.doesNotMatch(stdout + stderr + cache, /splunk-token-value-1|jane/i);
  assert.equal(JSON.parse(stdout).summary.counters.fail, 2);
  const silent = await collect('--output=silent', '--quiet');
  assert.equal(silent.stdout + silent.stderr, '');
});

test('setup and credential problems stop the run with a clear message', async t => {
  const sandbox = createSandbox(t);
  const collect = env => sandbox.run(script('collect.js'), [], { env });
  const missing = await collect({ SPLUNK_TOKEN: TOKEN });
  assert.deepEqual([missing.code, /Run \/splunk-inspector:setup first/.test(missing.stderr)], [5, true]);

  sandbox.write(`${CONFIG}.yaml`, `base_url: "${BASE}"\n`);
  const none = await collect({ SPLUNK_USERNAME: 'svc' });
  assert.deepEqual([none.code, /missing Splunk token or username\/password/.test(none.stderr)], [2, true]);

  stub(sandbox, { info: { status: 401, json: { messages: [{ text: 'call not properly authenticated' }] } } });
  const rejected = await collect({ SPLUNK_TOKEN: TOKEN });
  assert.deepEqual([rejected.code, /call not properly authenticated/.test(rejected.stderr)], [2, true]);
  assert.equal(sandbox.exists('~/.cache/claude-grc/runs.log'), false);
});

// Setup saves the password in a file that status used to run as shell code.
test('a password with shell characters works in setup, collect and status alike', async t => {
  const sandbox = createSandbox(t);
  const password = 'p$HOME`id`"x\\y';
  const run = (name, ...args) => sandbox.run(script(name), args);
  assert.match((await run('status.sh')).stdout, /not-configured/);

  const args = [`--base-url=${BASE}`, '--username=svc', `--password=${password}`];
  stub(sandbox, { info: { status: 401, json: {} } });
  const refused = await run('setup.sh', ...args);
  assert.deepEqual([refused.code, /auth check failed: http_401/.test(refused.stderr), sandbox.files('~/.config')], [2, true, []]);

  stub(sandbox);
  // An older version may have left a file that others can read; writing to it keeps its permissions.
  fs.chmodSync(sandbox.write(`${CONFIG}.env`, ''), 0o644);
  const { code, stdout, stderr } = await run('setup.sh', ...args);
  assert.equal(code, 0, stderr);
  assert.equal(sandbox.mode(`${CONFIG}.env`), 0o600);
  assert.ok(!(stdout + stderr).includes(password));
  assert.match((await run('status.sh')).stdout, /status: +ready[^]*last run: +never/);
  assert.equal((await run('collect.js')).code, 0);
  assert.match((await run('status.sh')).stdout, /status: +ready[^]*cached: +6 resources, 6 evaluations/);

  const sent = new Set(sandbox.calls('fetch').map(c => c.headers.authorization));
  assert.deepEqual([...sent], [`Basic ${Buffer.from(`svc:${password}`).toString('base64')}`]);
});

test('status reports rejected credentials, and lets exported ones win as collect does', async t => {
  const sandbox = createSandbox(t);
  sandbox.write(`${CONFIG}.yaml`, `base_url: "${BASE}"\n`);
  sandbox.write(`${CONFIG}.env`, 'SPLUNK_TOKEN="old"\n');
  stub(sandbox, { info: { status: 401, json: {} } });
  const { code, stdout } = await sandbox.run(script('status.sh'), [], { env: { SPLUNK_TOKEN: TOKEN } });
  assert.deepEqual([code, /credentials-expired/.test(stdout)], [2, true]);
  assert.equal(sandbox.calls('fetch').at(-1).headers.authorization, `Bearer ${TOKEN}`);
});
