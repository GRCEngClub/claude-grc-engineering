import assert from 'node:assert/strict';
import test from 'node:test';
import { createSandbox, evaluation, statuses } from '../helpers/sandbox.mjs';

const SOURCE = 'tenable-inspector';
const script = name => `plugins/connectors/${SOURCE}/scripts/${name}`;
const BASE = 'https://tenable.example';
const CONFIG = '~/.config/claude-grc/connectors/tenable-inspector';
const env = { TENABLE_ACCESS_KEY: 'access-value-1', TENABLE_SECRET_KEY: 'secret-value-1' };

const daysAgo = n => new Date(Date.now() - n * 86400000).toISOString();
const scan = (id, extra = {}) => ({ id, name: `Scan ${id}`, status: 'completed', enabled: true, rrules: 'FREQ=WEEKLY;INTERVAL=1', owner: 'jane.doe@example.com', ...extra });
const scans = list => ({ url: `${BASE}/scans`, json: { scans: list } });
const vulnerabilities = list => ({ url: `${BASE}/workbenches/vulnerabilities`, json: { vulnerabilities: list } });
// The documented response has no dates.
const undated = { plugin_id: 1, plugin_name: 'Old OpenSSL', severity: 3, count: 2 };

function setup(t, routes) {
  const sandbox = createSandbox(t);
  sandbox.write(`${CONFIG}.yaml`, `base_url: "${BASE}"\ndefaults:\n  limit: 100\n  max_vulnerability_age_days: 30\n`);
  sandbox.stubFetch(routes);
  return { sandbox, collect: (...args) => sandbox.run(script('collect.js'), args, { env }) };
}

test('a recurring scan that completes passes; being listed is not enough', async t => {
  const { sandbox, collect } = setup(t, [scans([
    scan(1),
    scan(2, { rrules: null }),
    scan(3, { enabled: false }),
    scan(4, { status: 'aborted' }),
  ]), vulnerabilities([undated])]);
  const { code, stdout, stderr } = await collect();
  assert.equal(code, 0, stderr);
  assert.equal(stdout, 'tenable-inspector: 5 resources, 9 evaluations, 0 failing, 8 inconclusive.\n');
  assert.deepEqual(sandbox.lastRun().failing_severities, { critical: 0, high: 0, medium: 0, low: 0, info: 0 });
  const findings = sandbox.findings(SOURCE);
  assert.deepEqual(['1', '2', '3', '4'].map(id => statuses(findings, id)['VPM-06']), ['pass', 'inconclusive', 'inconclusive', 'inconclusive']);
  assert.match(evaluation(findings, '4', 'VPM-06').message, /last ended as 'aborted'/);
});

test('a scan name says nothing about credentials', async t => {
  const { sandbox, collect } = setup(t, [scans([scan(1, { name: 'Weekly credentialed scan' }), scan(2, { name: 'Non-credentialed scan' })]), vulnerabilities([undated])]);
  await collect();
  const findings = sandbox.findings(SOURCE);
  assert.deepEqual(['1', '2'].map(id => statuses(findings, id)['VPM-06.3']), ['inconclusive', 'inconclusive']);
});

test('an account without scans fails', async t => {
  const { sandbox, collect } = setup(t, [scans([]), vulnerabilities([undated])]);
  assert.match((await collect()).stdout, / 1 failing, 1 inconclusive\.\n$/);
  assert.equal(evaluation(sandbox.findings(SOURCE), BASE, 'VPM-06').severity, 'high');
  assert.equal(sandbox.lastRun().failing_severities.high, 1);
});

for (const [name, rows, status, message] of [
  ['found 45 days ago and still seen today', [{ first_found: daysAgo(45), last_found: daysAgo(0), last_seen: daysAgo(0) }], 'fail', /^1 .* older than 30 days/],
  ['found last week', [{ first_found: daysAgo(7) }], 'pass', /No vulnerability groups older/],
  ['one of them without a date', [{ first_found: daysAgo(7) }, undated], 'inconclusive', /when 1 of 2 .* first found\. Check in Tenable/],
  ['none returned', [], 'inconclusive', /no vulnerabilities at all/],
]) {
  test(`vulnerabilities, ${name}: VPM-04 is ${status}`, async t => {
    const { sandbox, collect } = setup(t, [scans([scan(1)]), vulnerabilities(rows)]);
    await collect();
    const finding = evaluation(sandbox.findings(SOURCE), BASE, 'VPM-04');
    assert.equal(finding.status, status);
    assert.match(finding.message, message);
  });
}

test('what Tenable refuses is inconclusive and the run partial', async t => {
  const { sandbox, collect } = setup(t, [
    { ...scans([]), status: 429, json: {} },
    { ...vulnerabilities([]), status: 403, json: { error: 'Access denied' } },
  ]);
  assert.equal((await collect()).code, 4);
  const findings = sandbox.findings(SOURCE);
  assert.deepEqual(statuses(findings, BASE), { 'VPM-06': 'inconclusive', 'VPM-04': 'inconclusive' });
  assert.match(evaluation(findings, BASE, 'VPM-06').message, /http_429/);
  assert.match(evaluation(findings, BASE, 'VPM-04').message, /Access denied/);
});

test('neither keys nor scan owners are printed or cached', async t => {
  const { sandbox, collect } = setup(t, [scans([scan(1)]), vulnerabilities([undated])]);
  const { stdout, stderr } = await collect('--output=json');
  const cache = sandbox.files('~/.cache').map(f => sandbox.read(`~/.cache/${f}`)).join('');
  assert.doesNotMatch(stdout + stderr + cache, /(access|secret)-value-1|jane/);
  assert.equal(JSON.parse(stdout).summary.counters.pass, 1);
  assert.equal((await collect('--output=silent')).stdout, '');
});

test('setup and credential problems stop the run with a clear message', async t => {
  const sandbox = createSandbox(t);
  const collect = extra => sandbox.run(script('collect.js'), [], { env: extra });
  const missing = await collect(env);
  assert.deepEqual([missing.code, /Run \/tenable-inspector:setup first/.test(missing.stderr)], [5, true]);

  sandbox.write(`${CONFIG}.yaml`, `base_url: "${BASE}"\n`);
  const none = await collect({});
  assert.deepEqual([none.code, /missing Tenable access\/secret key/.test(none.stderr)], [2, true]);

  sandbox.stubFetch([{ url: BASE, status: 401, json: { error: 'Invalid Credentials' } }]);
  const rejected = await collect(env);
  assert.deepEqual([rejected.code, /rejected the API keys: Invalid Credentials/.test(rejected.stderr)], [2, true]);
  assert.equal(sandbox.exists('~/.cache/claude-grc/runs.log'), false);
});

test('setup checks the keys, saves them privately, and collect and status can use them', async t => {
  const sandbox = createSandbox(t);
  const run = (name, args = [], extra = {}) => sandbox.run(script(name), args, { env: extra });
  const args = [`--base-url=${BASE}`, '--access-key=access-value-1', '--secret-key=secret-value-1'];
  assert.match((await run('status.sh')).stdout, /not-configured/);

  sandbox.stubFetch([{ url: BASE, status: 401 }]);
  const refused = await run('setup.sh', args);
  assert.deepEqual([refused.code, /auth check failed: HTTP 401/.test(refused.stderr), sandbox.files('~/.config')], [2, true, []]);

  sandbox.stubFetch([scans([scan(1)]), vulnerabilities([undated])]);
  const { code, stdout, stderr } = await run('setup.sh', args);
  assert.equal(code, 0, stderr);
  assert.doesNotMatch(stdout + stderr, /(access|secret)-value-1/);
  assert.equal(sandbox.mode(`${CONFIG}.env`), 0o600);
  assert.match((await run('status.sh')).stdout, /status: +ready\n.*\n +last run: +never/);
  assert.equal((await run('collect.js')).code, 0);
  assert.match((await run('status.sh')).stdout, /last run: +0h ago/);

  // Exported keys win over the saved ones, as in collect.
  sandbox.stubFetch([{ url: BASE, status: 401 }]);
  const expired = await run('status.sh', [], { TENABLE_ACCESS_KEY: 'new-key', TENABLE_SECRET_KEY: 'new-secret' });
  assert.deepEqual([expired.code, /credentials-expired/.test(expired.stdout)], [2, true]);
  assert.equal(sandbox.calls('fetch').at(-1).headers['x-apikeys'], 'accessKey=new-key; secretKey=new-secret');
});
