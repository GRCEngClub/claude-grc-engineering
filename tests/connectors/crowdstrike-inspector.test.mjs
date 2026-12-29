import assert from 'node:assert/strict';
import test from 'node:test';
import { createSandbox, evaluation, statuses } from '../helpers/sandbox.mjs';

const SOURCE = 'crowdstrike-inspector';
const script = name => `plugins/connectors/${SOURCE}/scripts/${name}`;
const TENANT = 'https://falcon.example';
const CONFIG = '~/.config/claude-grc/connectors/crowdstrike-inspector';
const env = { FALCON_CLIENT_ID: 'client-1', FALCON_CLIENT_SECRET: 'secret-value-1' };

const daysAgo = n => new Date(Date.now() - n * 86400000).toISOString();
const host = (id, extra = {}) => ({ device_id: id, hostname: `host-${id}`, platform_name: 'Linux', status: 'normal', last_seen: daysAgo(1), last_login_user: 'jane.doe', ...extra });
const token = { url: `${TENANT}/oauth2/token`, status: 201, json: { access_token: 'token-value-1' } };
const list = (path, resources, total = resources.length) => ({ url: `${TENANT}${path}`, json: { resources, meta: { pagination: { total } } } });
const hosts = (docs, total) => [
  list('/devices/queries/devices/v1', docs.map(h => h.device_id), total),
  { url: `${TENANT}/devices/entities/devices/v2`, json: { resources: docs } },
];
const policies = [list('/policy/queries/prevention/v1', ['p-1'], 3), list('/devices/queries/host-groups/v1', ['g-1'], 2)];

function setup(t, routes) {
  const sandbox = createSandbox(t);
  sandbox.write(`${CONFIG}.yaml`, `base_url: "${TENANT}"\ndefaults:\n  limit: 100\n`);
  sandbox.stubFetch([token, ...routes]);
  return { sandbox, collect: (...args) => sandbox.run(script('collect.js'), args, { env }) };
}

test('a host reporting this week passes, a silent or offline one fails, one without a date is inconclusive', async t => {
  const { sandbox, collect } = setup(t, [...hosts([
    host('ok'),
    host('stale', { last_seen: daysAgo(8) }),
    host('offline', { status: 'offline' }),
    host('undated', { last_seen: undefined }),
  ]), ...policies]);
  const { code, stdout, stderr } = await collect();
  assert.equal(code, 0, stderr);
  assert.match(stdout, /^crowdstrike-inspector: 7 resources, 7 evaluations, 2 failing, 4 inconclusive\.\n$/);

  const findings = sandbox.findings(SOURCE);
  const results = Object.fromEntries(['ok', 'stale', 'offline', 'undated'].map(id => [id, statuses(findings, id)['END-04']]));
  assert.deepEqual(results, { ok: 'pass', stale: 'fail', offline: 'fail', undated: 'inconclusive' });
  assert.equal(evaluation(findings, 'stale', 'END-04').severity, 'high');
  assert.deepEqual(sandbox.lastRun().failing_severities, { critical: 0, high: 2, medium: 0, low: 0, info: 0 });
});

test('an answering policy endpoint is not proof of a good policy', async t => {
  const { sandbox, collect } = setup(t, [...hosts([host('ok')]), ...policies]);
  await collect();
  const findings = sandbox.findings(SOURCE);
  assert.deepEqual(statuses(findings, TENANT), { 'CFG-02': 'inconclusive', 'MON-01.2': 'inconclusive', 'AST-02': 'inconclusive' });
  assert.match(evaluation(findings, TENANT, 'CFG-02').message, /found: 3\. Check in the Falcon console/);
  assert.deepEqual(sandbox.unexpectedCalls(), []);
});

test('hosts beyond --limit are reported as not checked', async t => {
  const { sandbox, collect } = setup(t, [...hosts([host('a'), host('b')], 2300), ...policies]);
  await collect('--limit=2');
  assert.match(sandbox.calls('fetch')[1].url, /limit=2$/);
  const { status, message } = evaluation(sandbox.findings(SOURCE), TENANT, 'END-04');
  assert.equal(status, 'inconclusive');
  assert.match(message, /2 of 2300 Falcon hosts/);
});

test('host details are requested at most 100 at a time', async t => {
  const { sandbox, collect } = setup(t, [...hosts(Array.from({ length: 150 }, (_, i) => host(`h${i}`))), ...policies]);
  await collect('--limit=150');
  const sizes = sandbox.calls('fetch').filter(c => c.url.includes('/devices/entities/')).map(c => new URL(c.url).searchParams.getAll('ids').length);
  assert.deepEqual(sizes, [100, 50]);
});

for (const [name, routes, code, message] of [
  ['no hosts', hosts([]), 0, /returned no hosts/],
  ['a refused host list', [{ url: `${TENANT}/devices/`, status: 403, json: { errors: [{ message: 'access denied' }] } }], 4, /access denied/],
  ['refused host details', [hosts([host('a')])[0], { url: `${TENANT}/devices/entities`, status: 429, json: {} }], 4, /http_429/],
]) {
  test(`${name}: endpoint coverage is inconclusive`, async t => {
    const { sandbox, collect } = setup(t, [...policies, ...routes]);
    assert.equal((await collect()).code, code);
    const finding = evaluation(sandbox.findings(SOURCE), TENANT, 'END-04');
    assert.equal(finding.status, 'inconclusive');
    assert.match(finding.message, message);
  });
}

test('neither credentials nor user names are printed or cached', async t => {
  const { sandbox, collect } = setup(t, [...hosts([host('ok')]), ...policies]);
  const { stdout, stderr } = await collect('--output=json');
  const cache = sandbox.files('~/.cache').map(f => sandbox.read(`~/.cache/${f}`)).join('');
  assert.doesNotMatch(stdout + stderr + cache, /secret-value-1|token-value-1|jane\.doe/);
  assert.equal(JSON.parse(stdout).summary.counters.pass, 1);
  assert.equal((await collect('--output=silent')).stdout, '');
});

test('setup and credential problems stop the run with a clear message', async t => {
  const sandbox = createSandbox(t);
  const collect = extra => sandbox.run(script('collect.js'), [], { env: extra });

  let result = await collect(env);
  assert.equal(result.code, 5);
  assert.match(result.stderr, /Run \/crowdstrike-inspector:setup first/);

  sandbox.write(`${CONFIG}.yaml`, `base_url: "${TENANT}"\n`);
  result = await collect({});
  assert.equal(result.code, 2);
  assert.match(result.stderr, /missing Falcon client id\/secret/);

  sandbox.stubFetch([{ url: token.url, status: 401, json: { errors: [{ message: 'access denied, invalid client' }] } }]);
  result = await collect(env);
  assert.equal(result.code, 2);
  assert.match(result.stderr, /access denied, invalid client/);

  sandbox.stubFetch([{ url: token.url, error: 'connect ECONNREFUSED' }]);
  result = await collect(env);
  assert.equal(result.code, 1);
  assert.match(result.stderr, /^\[crowdstrike-inspector\] could not reach https:\/\/falcon\.example: connect ECONNREFUSED\n$/);
});

test('setup checks the credentials, saves them privately, and collect and status can use them', async t => {
  const sandbox = createSandbox(t);
  const args = [`--base-url=${TENANT}`, '--client-id=client-1', '--client-secret=secret-value-1'];

  sandbox.stubFetch([{ ...token, status: 401, json: {} }]);
  const refused = await sandbox.run(script('setup.sh'), args);
  assert.equal(refused.code, 2);
  assert.match(refused.stderr, /Falcon auth failed: http_401/);
  assert.equal(sandbox.exists(`${CONFIG}.env`), false);

  sandbox.stubFetch([token, ...hosts([host('ok')]), ...policies]);
  const { code, stdout, stderr } = await sandbox.run(script('setup.sh'), args);
  assert.equal(code, 0, stderr);
  assert.doesNotMatch(stdout + stderr, /secret-value-1/);
  assert.equal(sandbox.mode(`${CONFIG}.env`), 0o600);

  assert.match((await sandbox.run(script('status.sh'))).stdout, /status: +ready\n.*\n +last run: +never/);
  assert.equal((await sandbox.run(script('collect.js'))).code, 0);
  assert.match((await sandbox.run(script('status.sh'))).stdout, /status: +ready[^]*cached: +4 resources/);
});

test('status tells a missing setup from rejected credentials, and uses the credentials collect would', async t => {
  const sandbox = createSandbox(t);
  const status = extra => sandbox.run(script('status.sh'), [], { env: extra });
  let result = await status({});
  assert.deepEqual([result.code, /not-configured/.test(result.stdout)], [2, true]);

  sandbox.write(`${CONFIG}.yaml`, `base_url: "${TENANT}"\n`);
  sandbox.write(`${CONFIG}.env`, 'FALCON_CLIENT_ID="old"\nFALCON_CLIENT_SECRET="old"\n');
  sandbox.stubFetch([{ ...token, status: 401 }]);
  result = await status({});
  assert.deepEqual([result.code, /credentials-expired/.test(result.stdout)], [2, true]);

  sandbox.stubFetch([token]);
  assert.equal((await status(env)).code, 0);
  assert.match(sandbox.calls('fetch').at(-1).body, /client_id=client-1&client_secret=secret-value-1/);
});
