import assert from 'node:assert/strict';
import test from 'node:test';
import { createSandbox, evaluation, statuses } from '../helpers/sandbox.mjs';

const SOURCE = 'slack-inspector';
const script = name => `plugins/connectors/${SOURCE}/scripts/${name}`;
const CONFIG = '~/.config/claude-grc/connectors/slack-inspector';
const TOKEN = 'slack-token-value-1';
const TEAM = 'T1';

const user = extra => ({ json: { ok: true, user: { id: 'U1', is_bot: false, has_2fa: true, real_name: 'Jane Doe', profile: { email: 'jane.doe@example.com', phone: '555-0100' }, ...extra } } });
const refused = error => ({ json: { ok: false, error } });
// What an Enterprise admin's token gets.
const ADMIN = {
  'auth.test': { json: { ok: true, team: 'Acme', team_id: TEAM, url: 'https://acme.slack.example/', user_id: 'U1', user: 'jane.doe' } },
  'team.info': { json: { ok: true, team: { id: TEAM, name: 'Acme' } } },
  'users.info': user(),
  'admin.conversations.getCustomRetention': { json: { ok: true, is_policy_enabled: true, duration_days: 365 } },
  'admin.apps.approved.list': { json: { ok: true, approved_apps: [{ app: { id: 'A1', name: 'Standup' } }, { app: { id: 'A2', name: 'Calendar' } }] } },
  'discovery.enterprise.info': { json: { ok: true } },
};
const stub = (sandbox, answers = {}) => sandbox.stubFetch(Object.entries({ ...ADMIN, ...answers }).map(([method, answer]) => ({ url: `https://slack.com/api/${method}`, ...answer })));

function setup(t, answers, config = '') {
  const sandbox = createSandbox(t);
  sandbox.write(`${CONFIG}.yaml`, `team_id: "${TEAM}"\n${config}`);
  stub(sandbox, answers);
  return { sandbox, collect: (...args) => sandbox.run(script('collect.js'), args, { env: { SLACK_TOKEN: TOKEN } }) };
}

test('readable admin data is not proof: only the 2FA check passes', async t => {
  const { sandbox, collect } = setup(t, {}, 'defaults:\n  retention_channel_id: "C1"\n');
  const { code, stdout, stderr } = await collect();
  assert.equal(code, 0, stderr);
  assert.equal(stdout, 'slack-inspector: 1 resources, 6 evaluations, 0 failing (0 high, 0 medium, 0 low), 5 inconclusive.\n');
  assert.deepEqual(sandbox.lastRun().failing_severities, { critical: 0, high: 0, medium: 0, low: 0, info: 0 });
  const findings = sandbox.findings(SOURCE);
  assert.deepEqual(statuses(findings, TEAM), {
    'IAC-02': 'pass',
    'GOV-03': 'inconclusive', 'DCH-07': 'inconclusive', 'TPM-03': 'inconclusive', 'DLP-01': 'inconclusive', 'IAC-04': 'inconclusive',
  });
  assert.match(evaluation(findings, TEAM, 'DCH-07').message, /Channel C1 keeps messages for 365 days\. Check the retention/);
  assert.match(evaluation(findings, TEAM, 'TPM-03').message, /apps found: 2\. Check that members need approval/);
  assert.deepEqual(sandbox.unexpectedCalls(), []);
});

for (const [name, answer, status, message] of [
  ['an account without 2FA', user({ has_2fa: false }), 'fail', /does not have 2FA enabled/],
  ['a bot token', user({ is_bot: true, has_2fa: false }), 'inconclusive', /for a bot token/],
  ['a token that may not see 2FA', user({ has_2fa: undefined }), 'inconclusive', /to this token/],
  ['a missing scope', refused('missing_scope'), 'inconclusive', /missing_scope/],
  ['a rate limit', { status: 429, headers: { 'retry-after': '30' }, json: { ok: false, error: 'ratelimited' } }, 'inconclusive', /ratelimited/],
]) {
  test(`${name}: IAC-02 is ${status}`, async t => {
    const { sandbox, collect } = setup(t, { 'users.info': answer });
    const { stdout } = await collect();
    const finding = evaluation(sandbox.findings(SOURCE), TEAM, 'IAC-02');
    assert.equal(finding.status, status);
    assert.match(finding.message, message);
    assert.match(stdout, status === 'fail' ? / 1 failing \(1 high,/ : / 0 failing \(0 high,/);
  });
}

test('a bot token without admin scopes gets no pass and no fail', async t => {
  const { sandbox, collect } = setup(t, {
    'users.info': user({ is_bot: true, has_2fa: false }),
    'admin.apps.approved.list': refused('not_allowed_token_type'),
    'discovery.enterprise.info': refused('enterprise_required'),
  });
  assert.equal((await collect()).code, 0);
  const findings = sandbox.findings(SOURCE);
  assert.deepEqual(new Set(Object.values(statuses(findings, TEAM))), new Set(['inconclusive']));
  assert.match(evaluation(findings, TEAM, 'TPM-03').message, /not_allowed_token_type/);
  assert.match(evaluation(findings, TEAM, 'DLP-01').message, /enterprise_required/);
});

test('unreadable workspace details make the run partial', async t => {
  const { sandbox, collect } = setup(t, { 'team.info': refused('missing_scope') });
  assert.equal((await collect()).code, 4);
  assert.equal(sandbox.lastRun().errors, 1);
  assert.match(evaluation(sandbox.findings(SOURCE), TEAM, 'GOV-03').message, /missing_scope/);
});

test('neither the token nor personal data is printed or cached', async t => {
  const { sandbox, collect } = setup(t);
  const { stdout, stderr } = await collect('--output=json');
  const cache = sandbox.files('~/.cache').map(f => sandbox.read(`~/.cache/${f}`)).join('');
  assert.doesNotMatch(stdout + stderr + cache, /slack-token-value-1|jane|555-0100/i);
  assert.equal(JSON.parse(stdout).summary.scope, TEAM);
  const silent = await collect('--output=silent', '--quiet');
  assert.equal(silent.stdout + silent.stderr, '');
});

test('setup and token problems stop the run with a clear message', async t => {
  const sandbox = createSandbox(t);
  const collect = env => sandbox.run(script('collect.js'), [], { env });
  const missing = await collect({ SLACK_TOKEN: TOKEN });
  assert.deepEqual([missing.code, /Run \/slack-inspector:setup first/.test(missing.stderr)], [5, true]);

  sandbox.write(`${CONFIG}.yaml`, `team_id: "${TEAM}"\n`);
  const noToken = await collect({});
  assert.deepEqual([noToken.code, /missing Slack token/.test(noToken.stderr)], [2, true]);

  stub(sandbox, { 'auth.test': refused('invalid_auth') });
  const rejected = await collect({ SLACK_TOKEN: TOKEN });
  assert.deepEqual([rejected.code, /auth\.test failed: invalid_auth/.test(rejected.stderr)], [2, true]);
  assert.equal(sandbox.exists('~/.cache/claude-grc/runs.log'), false);
});

test('setup checks the token, saves it privately, and collect and status can use it', async t => {
  const sandbox = createSandbox(t);
  const run = (name, ...args) => sandbox.run(script(name), args);
  assert.match((await run('status.sh')).stdout, /not-configured/);

  stub(sandbox, { 'auth.test': refused('invalid_auth') });
  const refusal = await run('setup.sh', `--token=${TOKEN}`);
  assert.deepEqual([refusal.code, /invalid_auth/.test(refusal.stderr), sandbox.files('~/.config')], [2, true, []]);

  stub(sandbox);
  const { code, stdout, stderr } = await run('setup.sh', `--token=${TOKEN}`);
  assert.equal(code, 0, stderr);
  assert.doesNotMatch(stdout + stderr + sandbox.read(`${CONFIG}.yaml`), /slack-token-value-1/);
  assert.equal(sandbox.mode(`${CONFIG}.token`), 0o600);

  assert.match((await run('status.sh')).stdout, /status: +ready[^]*last run: +never/);
  assert.equal((await run('collect.js')).code, 0);
  assert.match((await run('status.sh')).stdout, /status: +ready[^]*cached: +1 resources, 6 evaluations/);

  stub(sandbox, { 'auth.test': refused('token_revoked') });
  const expired = await run('status.sh');
  assert.deepEqual([expired.code, /credentials-expired\n +slack error: +token_revoked/.test(expired.stdout)], [2, true]);
});
