import assert from 'node:assert/strict';
import test from 'node:test';
import { createSandbox, evaluation, statuses } from '../helpers/sandbox.mjs';

const SOURCE = 'wiz-inspector';
const script = name => `plugins/connectors/${SOURCE}/scripts/${name}`;
const API = 'https://api.us1.wiz.example/graphql';
const AUTH = 'https://auth.wiz.example/oauth/token';
const CONFIG = '~/.config/claude-grc/connectors/wiz-inspector';
const env = { WIZ_CLIENT_ID: 'client-1', WIZ_CLIENT_SECRET: 'secret-value-1' };
const LISTS = ['cloudResources', 'configurationFindings', 'issues', 'vulnerabilities'];

const token = { url: AUTH, json: { access_token: 'token-value-1' } };
const list = (name, nodes, pageInfo = { hasNextPage: false }) => ({ data: { [name]: { nodes, pageInfo } } });
const resource = { id: 'r1', name: 'bucket', type: 'BUCKET', subscriptionId: 'acct-1' };

// Every query goes to one URL, so answers are given in the order the script asks:
// one entry per page, by list name.
function setup(t, pages = {}, config = '') {
  const sandbox = createSandbox(t);
  sandbox.write(`${CONFIG}.yaml`, `auth_url: "${AUTH}"\napi_url: "${API}"\n${config}`);
  const answers = LISTS.flatMap(name => pages[name] ?? [list(name, name === 'cloudResources' ? [resource] : [])]);
  sandbox.stubFetch([token, { url: API, method: 'POST', responses: answers.map(a => (a.data || a.errors ? { json: a } : a)) }]);
  const queries = () => sandbox.calls('fetch').filter(c => c.url === API).map(c => JSON.parse(c.body));
  return { sandbox, queries, collect: (...args) => sandbox.run(script('collect.js'), args, { env }) };
}

test('a scope with resources and nothing open passes; the inventory itself needs a look', async t => {
  const { sandbox, collect } = setup(t);
  const { code, stdout, stderr } = await collect();
  assert.equal(code, 0, stderr);
  assert.equal(stdout, 'wiz-inspector: 4 resources, 4 evaluations, 0 failing, 1 inconclusive.\n');
  const findings = sandbox.findings(SOURCE);
  assert.deepEqual(statuses(findings, API), { 'AST-01': 'inconclusive', 'CFG-01': 'pass', 'RSK-01': 'pass', 'VPM-02': 'pass' });
  assert.match(evaluation(findings, API, 'AST-01').message, /for 1 resource\(s\)\. Check that every cloud account/);
});

test('nothing open in a scope without resources is inconclusive', async t => {
  const { sandbox, queries, collect } = setup(t, { cloudResources: [list('cloudResources', [])] });
  await collect('--project-id=typo');
  assert.deepEqual(new Set(Object.values(statuses(sandbox.findings(SOURCE), API))), new Set(['inconclusive']));
  assert.deepEqual(queries().map(q => q.variables.filterBy), Array(4).fill({ project: ['typo'] }));
});

test('open items fail with Wiz\'s severity, under the control their tags point to', async t => {
  const { sandbox, collect } = setup(t, {
    configurationFindings: [list('configurationFindings', [
      { id: 'c1', name: 'No encryption', severity: 'HIGH', status: 'OPEN', resource, frameworkCategories: [{ name: 'NIST 800-53 SC-28' }] },
      { id: 'c2', name: 'Public bucket', severity: 'LOW', status: 'RESOLVED', resource },
      { id: 'c3', name: 'Not checked', severity: 'HIGH', result: 'NOT_ASSESSED', resource },
    ])],
    issues: [list('issues', [{ id: 'i1', title: 'Exposed VM', severity: 'CRITICAL', status: 'IN_PROGRESS', entitySnapshot: resource }])],
    vulnerabilities: [list('vulnerabilities', [{ id: 'v1', name: 'CVE-2026-0001', severity: 'MEDIUM', status: 'OPEN' }, { id: 'v2', name: 'CVE-2026-0002' }])],
  });
  const { code, stdout } = await collect();
  assert.equal(code, 0);
  assert.match(stdout, /, 3 failing, 3 inconclusive\.\n$/);
  const results = sandbox.findings(SOURCE).filter(d => d.resource.type !== 'wiz_tenant').map(d => [d.resource.id, d.evaluations[0].control_id, d.evaluations[0].status, d.evaluations[0].severity]);
  assert.deepEqual(results, [
    ['c1', 'CRY-05', 'fail', 'high'],
    ['c2', 'CFG-01', 'pass', 'info'],
    ['c3', 'CFG-01', 'inconclusive', 'high'],
    ['i1', 'RSK-01', 'fail', 'critical'],
    ['v1', 'VPM-02', 'fail', 'medium'],
    ['v2', 'VPM-02', 'inconclusive', 'medium'],
  ]);
  assert.deepEqual(sandbox.lastRun().failing_severities, { critical: 1, high: 1, medium: 1, low: 0, info: 0 });
  assert.equal(sandbox.findings(SOURCE).find(d => d.resource.id === 'c1').resource.account_id, 'acct-1');
});

test('every page is read', async t => {
  const issue = id => ({ id, title: id, severity: 'HIGH', status: 'OPEN' });
  const { queries, collect } = setup(t, { issues: [list('issues', [issue('i1')], { hasNextPage: true, endCursor: 'p2' }), list('issues', [issue('i2')])] });
  assert.match((await collect('--limit=1')).stdout, /, 2 failing, 1 inconclusive\.\n$/);
  assert.deepEqual(queries().slice(2, 4).map(q => [q.variables.first, q.variables.after]), [[1, null], [1, 'p2']]);
});

for (const [name, page, message] of [
  ['a GraphQL error', { errors: [{ message: 'missing scope read:issues' }] }, /missing scope read:issues/],
  ['a rate limit', { status: 429 }, /http_429/],
  ['an answer without the list', { data: { issues: null } }, /returned no issues list/],
  ['an empty answer', { data: {} }, /returned no issues list/],
  ['a next page without a cursor', list('issues', [], { hasNextPage: true, endCursor: null }), /without exhausting results/],
]) {
  test(`${name} is inconclusive and the run partial`, async t => {
    const { sandbox, collect } = setup(t, { issues: [page] });
    const { code, stdout } = await collect();
    assert.equal(code, 4);
    assert.match(stdout, /\(1 partial errors\)\n$/);
    const findings = sandbox.findings(SOURCE);
    assert.deepEqual([statuses(findings, API)['RSK-01'], statuses(findings, API)['VPM-02']], ['inconclusive', 'pass']);
    assert.match(evaluation(findings, API, 'RSK-01').message, message);
    assert.equal(sandbox.lastRun().errors, 1);
  });
}

test('credentials are neither printed nor cached', async t => {
  const { sandbox, collect } = setup(t);
  const { stdout, stderr } = await collect('--output=json');
  const cache = sandbox.files('~/.cache').map(f => sandbox.read(`~/.cache/${f}`)).join('');
  assert.doesNotMatch(stdout + stderr + cache, /(secret|token)-value-1/);
  assert.deepEqual(JSON.parse(stdout).errors, []);
  assert.equal((await collect('--output=silent')).stdout, '');
});

test('setup and credential problems stop the run with a clear message', async t => {
  const sandbox = createSandbox(t);
  const collect = extra => sandbox.run(script('collect.js'), [], { env: extra });
  const missing = await collect(env);
  assert.deepEqual([missing.code, /Run \/wiz-inspector:setup first/.test(missing.stderr)], [5, true]);

  sandbox.write(`${CONFIG}.yaml`, `auth_url: "${AUTH}"\napi_url: "${API}"\n`);
  const none = await collect({});
  assert.deepEqual([none.code, /missing Wiz API URL, client id, or client secret/.test(none.stderr)], [2, true]);

  sandbox.stubFetch([{ url: AUTH, status: 401, json: { error: 'access_denied' } }]);
  const rejected = await collect(env);
  assert.deepEqual([rejected.code, /token request failed: access_denied/.test(rejected.stderr)], [2, true]);

  sandbox.stubFetch([{ url: AUTH, error: 'connect ECONNREFUSED' }]);
  const offline = await collect(env);
  assert.deepEqual([offline.code, offline.stderr], [1, `[wiz-inspector] could not reach ${AUTH}: connect ECONNREFUSED\n`]);
});

test('setup checks the credentials and saves only the names of the variables that hold them', async t => {
  const sandbox = createSandbox(t);
  const run = (name, args = [], extra = {}) => sandbox.run(script(name), args, { env: extra });
  const acme = { ACME_WIZ_ID: 'client-1', ACME_WIZ_SECRET: 'secret-value-1' };
  const args = [`--api-url=${API}`, `--auth-url=${AUTH}`, '--client-id-env=ACME_WIZ_ID', '--client-secret-env=ACME_WIZ_SECRET', '--project-id=proj-1'];
  assert.match((await run('status.sh')).stdout, /not-configured/);

  sandbox.stubFetch([{ url: AUTH, status: 401 }]);
  const refused = await run('setup.sh', args, acme);
  assert.deepEqual([refused.code, /check failed: HTTP 401/.test(refused.stderr), sandbox.files('~/.config')], [2, true, []]);

  sandbox.stubFetch([token, { url: API, json: list('cloudResources', []) }]);
  const { code, stdout, stderr } = await run('setup.sh', args, acme);
  assert.equal(code, 0, stderr);
  assert.doesNotMatch(stdout + stderr + sandbox.files('~/.config').map(f => sandbox.read(`~/.config/${f}`)).join(''), /secret-value-1/);

  assert.match((await run('status.sh', [], acme)).stdout, /status: +ready[^]*scope: +proj-1[^]*last run: +never/);
  const unset = await run('status.sh');
  assert.deepEqual([unset.code, /export ACME_WIZ_ID and ACME_WIZ_SECRET/.test(unset.stdout)], [2, true]);
});
