import assert from 'node:assert/strict';
import test from 'node:test';
import { createSandbox, evaluation, statuses } from '../helpers/sandbox.mjs';

const SOURCE = 'snowflake-inspector';
const script = name => `plugins/connectors/${SOURCE}/scripts/${name}`;
const ACCOUNT = 'ACME-1';
const CONFIG = '~/.config/claude-grc/connectors/snowflake-inspector.yaml';

const user = (id, extra = {}) => ({ USER_ID: id, TYPE: null, HAS_MFA: true, DISABLED: 'false', ...extra });
const database = (name, retention_time, extra = {}) => ({ name, retention_time: String(retention_time), kind: 'STANDARD', origin: '', owner: 'JANE.DOE', ...extra });
const count = COUNT => ({ json: [{ COUNT }] });
const SECURE = {
  users: { json: [user('1'), user('2', { DISABLED: 'true', HAS_MFA: false }), user('3', { TYPE: 'SERVICE', HAS_MFA: null })] },
  network: { json: [{ key: 'NETWORK_POLICY', value: 'OFFICE_ONLY', level: 'ACCOUNT' }] },
  masking: count(4),
  rowAccess: count(2),
  databases: { json: [database('SALES', 7), database('SNOWFLAKE', 0, { kind: 'APPLICATION', origin: 'SNOWFLAKE.ACCOUNT_USAGE' })] },
};
const QUERIES = { users: /account_usage\.users/, network: /like 'NETWORK_POLICY' in account/, masking: /masking_policies/, rowAccess: /row_access_policies/, databases: /show databases/ };
// SnowSQL adds a "1 Row(s) produced" line below the result unless timing is off.
const timed = answer => ({ ...answer, stdout: `${JSON.stringify(answer.json)}\n1 Row(s) produced. Time Elapsed: 0.2s\n`, json: undefined });
const routes = answers => Object.entries({ ...SECURE, ...answers }).flatMap(([name, answer]) => [
  ...(answer.json ? [{ args: new RegExp(`${QUERIES[name].source}.*timing=false`), ...answer }, { args: QUERIES[name], ...timed(answer) }] : [{ args: QUERIES[name], ...answer }]),
]);

function setup(t, answers) {
  const sandbox = createSandbox(t);
  sandbox.write(CONFIG, `account: "${ACCOUNT}"\nuser: "AUDITOR"\nwarehouse: "WH"\nrole: "AUDIT"\ndefaults:\n  min_retention_days: 1\n`);
  sandbox.stubCommand('snowsql', routes(answers));
  return { sandbox, collect: (...args) => sandbox.run(script('collect.js'), args) };
}

test('a well configured account passes what a query can prove, and nothing else', async t => {
  const { sandbox, collect } = setup(t);
  const { code, stdout, stderr } = await collect();
  assert.equal(code, 0, stderr);
  assert.equal(stdout, 'snowflake-inspector: 1 resources, 6 evaluations, 0 failing, 3 inconclusive.\n');
  assert.deepEqual(sandbox.lastRun().failing_severities, { critical: 0, high: 0, medium: 0, low: 0, info: 0 });
  const findings = sandbox.findings(SOURCE);
  assert.deepEqual(statuses(findings, ACCOUNT), {
    'IAC-06': 'pass', 'NET-04': 'pass', 'BCD-11': 'pass',
    'DCH-03.2': 'inconclusive', 'IAC-20.1': 'inconclusive', 'IAC-25': 'inconclusive',
  });
  assert.match(evaluation(findings, ACCOUNT, 'DCH-03.2').message, /has 4 masking policies\. Check that they cover/);
  assert.match(sandbox.calls('snowsql')[0].line, /-a ACME-1 -u AUDITOR -r AUDIT -w WH -q select/);
});

for (const [name, answers, control, status, message] of [
  ['an active user without MFA', { users: { json: [user('1'), user('2', { HAS_MFA: false })] } }, 'IAC-06', 'fail', /^1 active Snowflake user/],
  ['a legacy service user, who can sign in with a password', { users: { json: [user('1', { TYPE: 'LEGACY_SERVICE', HAS_MFA: false })] } }, 'IAC-06', 'fail', /^1 active/],
  ['no users', { users: { json: [] } }, 'IAC-06', 'inconclusive', /no active users/],
  ['a network policy that is not active', { network: { json: [{ key: 'NETWORK_POLICY', value: '' }] } }, 'NET-04', 'inconclusive', /No network policy is active/],
  ['no masking policies', { masking: count(0) }, 'DCH-03.2', 'inconclusive', /No Snowflake masking policies/],
  ['a database without Time Travel', { databases: { json: [database('SALES', 7), database('HR', 0)] } }, 'BCD-11', 'fail', /^1 of 2 Snowflake database\(s\) .* less than 1 day\(s\): HR\./],
  ['only shared databases', { databases: { json: [database('SHARED', 1, { kind: 'IMPORTED DATABASE', origin: 'X.Y' })] } }, 'BCD-11', 'inconclusive', /sees no databases/],
]) {
  test(`${name}: ${control} is ${status}`, async t => {
    const { sandbox, collect } = setup(t, answers);
    assert.equal((await collect()).code, 0);
    const finding = evaluation(sandbox.findings(SOURCE), ACCOUNT, control);
    assert.equal(finding.status, status);
    assert.match(finding.message, message);
    const failing = status === 'fail' ? 1 : 0;
    assert.deepEqual([sandbox.lastRun().counters.fail, sandbox.lastRun().failing_severities.high], [failing, failing]);
  });
}

test('a query the role may not run is inconclusive, with the reason Snowflake gave', async t => {
  const denied = "002003 (02000): SQL compilation error: Database 'SNOWFLAKE' does not exist or not authorized.";
  const { sandbox, collect } = setup(t, { users: { code: 5, stderr: `${denied}\n` }, network: { stdout: `${denied}\n` } });
  assert.equal((await collect()).code, 4);
  const findings = sandbox.findings(SOURCE);
  for (const control of ['IAC-06', 'NET-04']) {
    assert.equal(evaluation(findings, ACCOUNT, control).status, 'inconclusive');
    assert.match(evaluation(findings, ACCOUNT, control).message, /not authorized/);
  }
  assert.equal(statuses(findings, ACCOUNT)['BCD-11'], 'pass');
  assert.equal(sandbox.lastRun().errors, 2);
});

test('a failed sign-in stops after one attempt, so it cannot lock the user out', async t => {
  const { sandbox, collect } = setup(t, { users: { code: 1, stderr: '250001 (08001): Failed to connect to DB: Incorrect username or password was specified.\n' } });
  const { code, stderr } = await collect();
  assert.equal(code, 2);
  assert.match(stderr, /sign-in failed: 250001 .*Incorrect username or password/);
  assert.equal(sandbox.calls('snowsql').length, 1);
  assert.equal(sandbox.exists('~/.cache/claude-grc/runs.log'), false);
});

test('user names are neither printed nor cached', async t => {
  const { sandbox, collect } = setup(t);
  const { stdout, stderr } = await collect('--output=json');
  const cache = sandbox.files('~/.cache').map(f => sandbox.read(`~/.cache/${f}`)).join('');
  assert.doesNotMatch(stdout + stderr + cache, /jane/i);
  assert.doesNotMatch(sandbox.calls('snowsql')[0].line, /\bname\b/);
  assert.equal(JSON.parse(stdout).summary.scope, ACCOUNT);
  assert.equal((await collect('--output=silent')).stdout, '');
});

test('a missing setup or snowsql is explained', async t => {
  const sandbox = createSandbox(t);
  const missing = await sandbox.run(script('collect.js'));
  assert.deepEqual([missing.code, /Run \/snowflake-inspector:setup first/.test(missing.stderr)], [5, true]);
  sandbox.write(CONFIG, 'account: "ACME-1"\nuser: "AUDITOR"\n');
  const noCli = await sandbox.run(script('collect.js'));
  assert.deepEqual([noCli.code, /snowsql not found/.test(noCli.stderr)], [5, true]);
});

test('setup saves a config collect and status can use, and refuses a failed sign-in', async t => {
  const sandbox = createSandbox(t);
  const run = (name, ...args) => sandbox.run(script(name), args);
  const args = [`--account=${ACCOUNT}`, '--user=AUDITOR'];
  assert.equal((await run('setup.sh', ...args)).code, 5);
  assert.match((await run('status.sh')).stdout, /not-configured/);

  const login = answer => sandbox.stubCommand('snowsql', [{ args: /select (current_account\(\)|1);/, ...answer }, ...routes()]);
  login({ code: 1 });
  assert.equal((await run('setup.sh', ...args)).code, 2);
  assert.equal(sandbox.exists(CONFIG), false);

  login({ stdout: ACCOUNT });
  assert.equal((await run('setup.sh', ...args)).code, 0);
  assert.match((await run('status.sh')).stdout, /status: +ready\n.*\n +last run: +never/);
  assert.equal((await run('collect.js')).code, 0);
  assert.match((await run('status.sh')).stdout, /status: +ready[^]*last run: +0h ago/);

  login({ code: 1 });
  const expired = await run('status.sh');
  assert.deepEqual([expired.code, /credentials-expired/.test(expired.stdout)], [2, true]);
});
