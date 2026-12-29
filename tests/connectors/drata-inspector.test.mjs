import assert from 'node:assert/strict';
import test from 'node:test';
import { createSandbox, evaluation, statuses } from '../helpers/sandbox.mjs';

const SOURCE = 'drata-inspector';
const script = name => `plugins/connectors/${SOURCE}/scripts/${name}`;
const TENANT = 'drata-us';
const CONFIG = '~/.config/claude-grc/connectors/drata-inspector.yaml';

const summary = (extra = {}) => ({
  status: 'COMPLIANT',
  controls: { total: 90, passing: 90, needs_attention: 0 },
  monitors: { total: 40, passing: 40, failed: 0 },
  personnel: { total: 12, with_issues: 0 },
  connections: { total: 3, connected: 3, disconnected: 0, never_connected: 0, failed: 0 },
  ...extra,
});
const items = (key, list, matching = list.length) => ({ matching, showing: list.length, [key]: list });
// How drata-cli reports an error with --json: on stdout, exit code 1.
const error = (code, message, status) => ({ code: 1, json: { ok: false, error: { code, message, details: status ? { status } : null } } });
const HEALTHY = {
  summary: { json: summary() },
  controls: { json: items('controls', []) },
  monitors: { json: items('monitors', []) },
  connections: { json: items('connections', [{ id: 1, alias: 'aws', status: 'CONNECTED' }]) },
  personnel: { json: items('personnel', []) },
  evidence: { json: items('evidence', []) },
};

function setup(t, answers = {}) {
  const sandbox = createSandbox(t);
  sandbox.write(CONFIG, 'drata_command: "drata"\nregion: "us"\n');
  sandbox.stubCommand('drata', Object.entries({ ...HEALTHY, ...answers }).map(([name, answer]) => ({ args: [name], ...answer })));
  return { sandbox, collect: (...args) => sandbox.run(script('collect.js'), args) };
}

test('a compliant tenant passes', async t => {
  const { sandbox, collect } = setup(t);
  const { code, stdout, stderr } = await collect();
  assert.equal(code, 0, stderr);
  assert.equal(stdout, 'drata-inspector: 1 resources, 3 evaluations, 0 failing (0 high, 0 medium), 0 inconclusive.\n');
  assert.deepEqual(sandbox.lastRun().failing_severities, { critical: 0, high: 0, medium: 0, low: 0, info: 0 });
  assert.deepEqual(statuses(sandbox.findings(SOURCE), TENANT), { 'GOV-03': 'pass', 'MON-01.2': 'pass', 'CPL-02': 'pass' });
});

test('every item Drata lists as a problem fails with its own control and severity', async t => {
  const { sandbox, collect } = setup(t, {
    summary: { json: summary({ status: 'NEEDS_ATTENTION', monitors: { total: 40, passing: 39, failed: 1 }, connections: { total: 3, connected: 2, never_connected: 1 } }) },
    controls: { json: items('controls', [{ id: 1, code: 'DCF-1', status: 'NO_OWNER' }, { id: 2, code: 'DCF-2', status: 'NEEDS_EVIDENCE' }, { id: 3, code: 'DCF-3', status: 'NOT_READY' }]) },
    monitors: { json: items('monitors', [{ id: 7, name: 'MFA on', status: 'FAILED', controls: ['DCF-2'] }]) },
    connections: { json: items('connections', [{ id: 1, alias: 'aws', status: 'CONNECTED' }, { id: 2, alias: 'jira', status: 'NEVER_CONNECTED' }]) },
    personnel: { json: items('personnel', [{ id: 55, email: 'jane.doe@example.com', status: 'CURRENT_EMPLOYEE', failing_devices: 2 }]) },
    evidence: { json: items('evidence', [{ id: 9, name: 'Pen test', updatedAt: '2025-01-01T00:00:00Z', versions: 1 }]) },
  });
  const { code, stdout, stderr } = await collect();
  assert.equal(code, 0, stderr);
  assert.equal(stdout, 'drata-inspector: 8 resources, 10 evaluations, 10 failing (5 high, 5 medium), 0 inconclusive.\n');

  const failures = sandbox.findings(SOURCE).flatMap(d => d.evaluations.map(e => [d.resource.id, e.control_id, e.status, e.severity].join(' ')));
  assert.deepEqual(failures.sort(), [
    '2 CPL-02 fail medium', '55 END-02 fail medium', '7 MON-01.2 fail high', '9 CPL-02 fail medium',
    'DCF-1 GOV-01 fail medium', 'DCF-2 CPL-02 fail high', 'DCF-3 GOV-03 fail high',
    'drata-us CPL-02 fail medium', 'drata-us GOV-03 fail high', 'drata-us MON-01.2 fail high',
  ]);
  const everything = stdout + stderr + sandbox.files('~/.cache').map(f => sandbox.read(`~/.cache/${f}`)).join('');
  assert.doesNotMatch(everything, /jane\.doe/);
});

for (const [name, answer] of [
  ['an empty tenant, which drata-cli calls compliant', summary({ controls: { total: 0, passing: 0 }, monitors: { total: 0, passing: 0, failed: 0 }, connections: { total: 0, connected: 0 } })],
  ['a summary without details', { status: 'COMPLIANT' }],
  ['an empty summary', {}],
]) {
  test(`${name}: nothing passes`, async t => {
    const { sandbox, collect } = setup(t, { summary: { json: answer } });
    await collect();
    assert.deepEqual(statuses(sandbox.findings(SOURCE), TENANT), { 'GOV-03': 'inconclusive', 'MON-01.2': 'inconclusive', 'CPL-02': 'inconclusive' });
  });
}

test('a workflow the key may not run is inconclusive; the others still count', async t => {
  const { sandbox, collect } = setup(t, { personnel: error('api_request_failed', 'Drata API request failed (403 Forbidden): {}', 403) });
  const { code, stderr } = await collect();
  assert.equal(code, 4);
  assert.match(stderr, /personnel did not complete: Drata API request failed \(403 Forbidden\)/);
  const findings = sandbox.findings(SOURCE);
  assert.deepEqual(statuses(findings, TENANT), { 'GOV-03': 'pass', 'MON-01.2': 'pass', 'CPL-02': 'pass', 'END-02': 'inconclusive' });
  assert.equal(sandbox.lastRun().errors, 1);
});

test('when the control list fails or is cut short, every control it can fail is inconclusive', async t => {
  for (const controls of [error('api_request_failed', 'Drata API request failed (500)', 500), { json: items('controls', [], 30) }]) {
    const { sandbox, collect } = setup(t, { controls });
    await collect('--quiet');
    const findings = sandbox.findings(SOURCE);
    for (const id of ['GOV-01', 'GOV-03', 'CPL-02']) assert.equal(evaluation(findings, TENANT, id, /controls_failing/).status, 'inconclusive');
  }
});

test('an unreadable summary leaves its controls inconclusive', async t => {
  const { sandbox, collect } = setup(t, { summary: { stdout: 'Update available!' } });
  assert.equal((await collect('--quiet')).code, 4);
  assert.deepEqual(statuses(sandbox.findings(SOURCE), TENANT), { 'GOV-03': 'inconclusive', 'MON-01.2': 'inconclusive', 'CPL-02': 'inconclusive' });
});

test('a list cut short by --limit says so', async t => {
  const { sandbox, collect } = setup(t, { evidence: { json: items('evidence', [{ id: 9, name: 'Pen test' }], 30) } });
  await collect('--limit=1', '--evidence-days=90');
  assert.ok(evaluation(sandbox.findings(SOURCE), TENANT, 'CPL-02', /listed 1 of 30 items/));
  assert.match(sandbox.calls('drata').at(-1).line, /evidence expiring --json --compact --days 90 --limit 1 /);
});

test('--output and --quiet control what is printed', async t => {
  const { collect } = setup(t);
  const { summary: run } = JSON.parse((await collect('--output=json')).stdout);
  assert.deepEqual([run.source, run.counters.pass, run.errors], [SOURCE, 3, 0]);
  const silent = await collect('--output=silent', '--quiet');
  assert.equal(silent.stdout + silent.stderr, '');
  assert.equal((await collect('--output=xml')).code, 2);
});

for (const [name, answer, code, message] of [
  ['no API key', error('missing_api_key', 'Missing Drata API key. Use auth login.'), 2, /Missing Drata API key/],
  ['a rejected API key', error('api_request_failed', 'Drata API request failed (401 Unauthorized): {}', 401), 2, /401 Unauthorized/],
]) {
  test(`${name} stops the run`, async t => {
    const { sandbox, collect } = setup(t, { summary: answer });
    const result = await collect();
    assert.equal(result.code, code);
    assert.match(result.stderr, message);
    assert.equal(sandbox.calls('drata').length, 1);
    assert.equal(sandbox.exists('~/.cache/claude-grc/runs.log'), false);
  });
}

test('setup saves a config collect and status can use, and refuses a failed login', async t => {
  const sandbox = createSandbox(t);
  const run = name => sandbox.run(script(name));
  assert.equal((await run('collect.js')).code, 5);
  assert.match((await run('status.sh')).stdout, /not-configured/);

  const missing = await run('setup.sh');
  assert.deepEqual([missing.code, /npm install -g drata-cli/.test(missing.stderr)], [5, true]);

  const drata = auth => sandbox.stubCommand('drata', [{ args: ['--version'], stdout: '0.2.0\n' }, { args: ['auth', 'check'], ...auth }, ...Object.entries(HEALTHY).map(([name, answer]) => ({ args: [name], ...answer }))]);
  drata({ code: 1 });
  assert.equal((await run('setup.sh')).code, 2);
  assert.equal(sandbox.exists(CONFIG), false);

  drata({ json: { authenticated: true } });
  assert.equal((await run('setup.sh')).code, 0);
  assert.match((await run('status.sh')).stdout, /status: +ready[^]*last run: +never/);
  assert.equal((await run('collect.js')).code, 0);
  assert.match((await run('status.sh')).stdout, /status: +ready[^]*cached: +1 resources, 3 evaluations/);

  drata({ code: 1 });
  const expired = await run('status.sh');
  assert.deepEqual([expired.code, /credentials-expired/.test(expired.stdout)], [2, true]);
});

test('a drata CLI removed after setup is reported as such', async t => {
  const sandbox = createSandbox(t);
  sandbox.write(CONFIG, 'drata_command: "drata"\n');
  const { code, stderr } = await sandbox.run(script('collect.js'));
  assert.equal(code, 5);
  assert.match(stderr, /drata CLI not found .*npm install -g drata-cli/);
});
