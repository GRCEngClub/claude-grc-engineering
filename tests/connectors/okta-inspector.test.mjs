import assert from 'node:assert/strict';
import test from 'node:test';
import { createSandbox, evaluation, statuses } from '../helpers/sandbox.mjs';

const SOURCE = 'okta-inspector';
const script = name => `plugins/connectors/${SOURCE}/scripts/${name}`;
const DOMAIN = 'acme.okta.example';
const CONFIG = '~/.config/claude-grc/connectors/okta-inspector.yaml';
const TOKEN = 'okta-token-value-1';
const api = path => `https://${DOMAIN}/api/v1${path}`;
const daysAgo = n => new Date(Date.now() - n * 86400000).toISOString();

const passwordPolicy = (extra = {}) => ({
  id: 'pwd', name: 'Staff', status: 'ACTIVE',
  settings: { password: { complexity: { minLength: 14, minNumber: 1 }, age: { maxAgeDays: 90, historyCount: 24 } } },
  ...extra,
});
const required = { enroll: { self: 'REQUIRED' } };
const mfaPolicy = settings => ({ json: [{ id: 'mfa', status: 'ACTIVE', settings }] });
const rules = (lifetime, idle) => ({ json: [{ actions: { signon: { session: { maxSessionLifetimeMinutes: lifetime, maxSessionIdleMinutes: idle } } } }] });
const factors = (n, factorType = 'webauthn') => ({ json: Array.from({ length: n }, (_, i) => ({ id: `f${i}`, factorType, status: 'ACTIVE' })) });
const superAdmin = { json: [{ type: 'SUPER_ADMIN', status: 'ACTIVE' }] };

// Name -> [url, answer]. A test replaces answers by name, or adds routes with their own url.
const SECURE = {
  password: [api('/policies?type=PASSWORD'), { json: [passwordPolicy()] }],
  mfa: [api('/policies?type=MFA_ENROLL'), mfaPolicy({ factors: { okta_otp: required } })],
  signon: [api('/policies?type=OKTA_SIGN_ON'), { json: [{ id: 'so', name: 'Default', status: 'ACTIVE' }] }],
  rules: [api('/policies/so/rules'), rules(720, 15)],
  users: [api('/users?filter='), { json: [{ id: 'u1', lastLogin: daysAgo(2), profile: { login: 'jane.doe@example.com' } }] }],
  admins: [api('/iam/assignees/users'), { json: { value: [{ id: 'a1' }, { id: 'a2' }] } }],
  roles1: [api('/users/a1/roles'), superAdmin],
  roles2: [api('/users/a2/roles'), { json: [{ type: 'HELP_DESK_ADMIN', status: 'ACTIVE' }] }],
  factors1: [api('/users/a1/factors'), factors(2)],
};

function setup(t, answers = {}, extraRoutes = []) {
  const sandbox = createSandbox(t);
  sandbox.write(CONFIG, `domain: "${DOMAIN}"\norg_id: "org1"\ntoken_env: "OKTA_API_TOKEN"\n`);
  sandbox.stubFetch([...extraRoutes, ...Object.entries(SECURE).map(([name, [url, answer]]) => ({ url, ...(answers[name] ?? answer) }))]);
  return { sandbox, collect: (...args) => sandbox.run(script('collect.js'), args, { env: { OKTA_API_TOKEN: TOKEN } }) };
}

test('a well configured org passes every check', async t => {
  const { sandbox, collect } = setup(t);
  const { code, stdout, stderr } = await collect();
  assert.equal(code, 0, stderr);
  assert.equal(stdout, 'okta-inspector: 5 resources, 8 evaluations, 0 failing (0 critical, 0 high, 0 medium), 0 inconclusive.\n');
  const findings = sandbox.findings(SOURCE);
  assert.deepEqual(Object.fromEntries(['pwd', 'mfa-org1', 'so', 'users-org1', 'admin-factors-org1'].map(id => [id, statuses(findings, id)])), {
    pwd: { 'IAC-10.1': 'pass' },
    'mfa-org1': { 'IAC-06': 'pass' },
    so: { 'IAC-14': 'pass', 'IAC-25': 'pass' },
    'users-org1': { 'IAC-15.3': 'pass' },
    'admin-factors-org1': { 'IAC-16': 'pass', 'IAC-06': 'pass', 'IAC-10': 'pass' },
  });
  assert.deepEqual(sandbox.unexpectedCalls(), []);
});

const sixAdmins = Array.from({ length: 6 }, (_, i) => ({ id: `s${i}` }));
for (const [name, answers, resource, control, status, severity, message, extra] of [
  ['a short password', { password: { json: [passwordPolicy({ settings: { password: { complexity: { minLength: 8, minNumber: 1 }, age: { maxAgeDays: 90, historyCount: 24 } } } })] } }, 'pwd', 'IAC-10.1', 'fail', 'high', /minLength=8/],
  ['a password that never expires', { password: { json: [passwordPolicy({ settings: { password: { complexity: { minLength: 14, minNumber: 1 }, age: { maxAgeDays: 0, historyCount: 24 } } } })] } }, 'pwd', 'IAC-10.1', 'fail', 'high', /maxAgeDays=unset/],
  ['optional MFA', { mfa: mfaPolicy({ factors: { okta_otp: { enroll: { self: 'OPTIONAL' } } } }) }, 'mfa-org1', 'IAC-06', 'fail', 'high', /No active MFA enrollment policy/],
  ['MFA required on Identity Engine', { mfa: mfaPolicy({ type: 'AUTHENTICATORS', authenticators: [{ key: 'okta_verify', ...required }] }) }, 'mfa-org1', 'IAC-06', 'pass'],
  ['only a password required on Identity Engine', { mfa: mfaPolicy({ type: 'AUTHENTICATORS', authenticators: [{ key: 'okta_password', ...required }] }) }, 'mfa-org1', 'IAC-06', 'fail', 'high', /No active MFA/],
  ['only email required on Identity Engine', { mfa: mfaPolicy({ type: 'AUTHENTICATORS', authenticators: [{ key: 'okta_email', ...required }] }) }, 'mfa-org1', 'IAC-06', 'fail', 'high', /email do not count/],
  ['only a security question required on Classic Engine', { mfa: mfaPolicy({ factors: { okta_question: required } }) }, 'mfa-org1', 'IAC-06', 'fail', 'high', /No active MFA/],
  ['unlimited sessions', { rules: rules(0, 15) }, 'so', 'IAC-14', 'fail', 'medium', /unlimited/],
  ['a long idle timeout', { rules: rules(720, 60) }, 'so', 'IAC-25', 'fail', 'medium', /60min/],
  ['rules without a session limit', { rules: { json: [{}] } }, 'so', 'IAC-14', 'inconclusive', 'low', /could not be evaluated/],
  ['a user idle for 91 days', { users: { json: [{ id: 'u1', lastLogin: daysAgo(91) }] } }, 'users-org1', 'IAC-15.3', 'fail', 'medium', /1 user\(s\) inactive >90d/],
  ['an account never used', { users: { json: [{ id: 'u1', lastLogin: null, activated: daysAgo(200) }] } }, 'users-org1', 'IAC-15.3', 'fail', 'medium', /never logged in/],
  ['a super admin without MFA', { factors1: factors(0) }, 'admin-factors-org1', 'IAC-06', 'fail', 'critical', /1 super-admin user\(s\) have no MFA/],
  ['a super admin with only a security question', { factors1: factors(1, 'question') }, 'admin-factors-org1', 'IAC-06', 'fail', 'critical', /1 super-admin user\(s\) have no MFA/],
  ['a super admin whose backup is email', { factors1: { json: [...factors(1).json, ...factors(1, 'email').json] } }, 'admin-factors-org1', 'IAC-10', 'fail', 'high', /1 super-admin\(s\) have fewer than 2 MFA factors/],
  ['a super admin without any factor', { factors1: factors(0) }, 'admin-factors-org1', 'IAC-10', 'fail', 'high', /1 super-admin\(s\) have fewer than 2 MFA factors/],
  ['a super admin with one factor', { factors1: factors(1) }, 'admin-factors-org1', 'IAC-10', 'fail', 'high', /1 super-admin\(s\) have fewer than 2 MFA factors/],
  ['six super admins', { admins: { json: { value: sixAdmins } } }, 'admin-factors-org1', 'IAC-16', 'fail', 'medium', /^6 super admins/, [{ url: /\/users\/s\d\/roles$/, ...superAdmin }, { url: /\/users\/s\d\/factors$/, ...factors(2) }]],
]) {
  test(`${name}: ${control} is ${status}`, async t => {
    const { sandbox, collect } = setup(t, answers, extra);
    assert.equal((await collect()).code, 0);
    const finding = evaluation(sandbox.findings(SOURCE), resource, control);
    assert.equal(finding.status, status);
    if (severity) assert.equal(finding.severity, severity);
    if (message) assert.match(finding.message, message);
  });
}

test('a disabled password policy is ignored', async t => {
  const { sandbox, collect } = setup(t, { password: { json: [passwordPolicy(), { id: 'old', name: 'Old', status: 'INACTIVE' }] } });
  await collect('--services=policies');
  assert.equal(sandbox.findings(SOURCE).some(d => d.resource.id === 'old'), false);
});

test('users and admins beyond the first page count', async t => {
  const { sandbox, collect } = setup(t, {
    users: { json: [{ id: 'u1', lastLogin: daysAgo(1) }], headers: { link: `<${api('/users?after=p2')}>; rel="next"` } },
    admins: { json: { value: [{ id: 'a2' }], _links: { next: { href: api('/iam/more?after=p2') } } } },
  }, [
    { url: api('/users?after=p2'), json: [{ id: 'u2', lastLogin: daysAgo(400) }] },
    { url: api('/iam/more?after=p2'), json: { value: [{ id: 'a1' }] } },
  ]);
  await collect();
  const findings = sandbox.findings(SOURCE);
  assert.equal(evaluation(findings, 'users-org1', 'IAC-15.3').status, 'fail');
  assert.equal(evaluation(findings, 'admin-factors-org1', 'IAC-16').status, 'pass');
});

// Issue 327: the breakdown used to count the inconclusive "low" ones as well.
test('the severity breakdown in the summary counts only failing evaluations', async t => {
  const { sandbox, collect } = setup(t, { rules: { json: [{}] }, factors1: factors(1) });
  const { stdout } = await collect();
  assert.equal(stdout, 'okta-inspector: 5 resources, 8 evaluations, 1 failing (0 critical, 1 high, 0 medium), 2 inconclusive.\n');
  const { counters, severities, failing_severities: failing } = sandbox.lastRun();
  assert.deepEqual([counters.inconclusive, severities.low, failing.low, failing.high], [2, 2, 0, 1]);
});

const forbidden = { status: 403, json: {} };
for (const [name, answers, resource, expected] of [
  ['password policies', { password: forbidden }, 'org1', { 'IAC-10.1': 'inconclusive' }],
  ['sign-on rules', { rules: { status: 500 } }, 'so', { 'IAC-14': 'inconclusive', 'IAC-25': 'inconclusive' }],
  ['users', { users: forbidden }, 'org1', { 'IAC-15.3': 'inconclusive' }],
  ['the admin list', { admins: forbidden }, 'org1', { 'IAC-16': 'inconclusive', 'IAC-06': 'inconclusive', 'IAC-10': 'inconclusive' }],
  ['the role of one admin', { roles2: forbidden }, 'admin-factors-org1', { 'IAC-16': 'inconclusive', 'IAC-06': 'inconclusive', 'IAC-10': 'inconclusive' }],
  ['the factors of a super admin', { factors1: forbidden }, 'admin-factors-org1', { 'IAC-16': 'pass', 'IAC-06': 'inconclusive', 'IAC-10': 'inconclusive' }],
]) {
  test(`when the token may not read ${name}, that is inconclusive and the rest still counts`, async t => {
    const { sandbox, collect } = setup(t, answers);
    const { code, stdout } = await collect();
    assert.equal(code, 4);
    assert.match(stdout, /, 0 failing .*\n\(1 partial errors\)\n$/);
    assert.deepEqual(statuses(sandbox.findings(SOURCE), resource), expected);
    assert.ok(sandbox.lastRun().counters.pass > 0);
  });
}

test('a list with no super admin at all is not a pass', async t => {
  const { sandbox, collect } = setup(t, { admins: { json: { value: [] } } });
  await collect('--services=factors');
  const findings = sandbox.findings(SOURCE);
  assert.deepEqual(statuses(findings, 'org1'), { 'IAC-16': 'inconclusive', 'IAC-06': 'inconclusive', 'IAC-10': 'inconclusive' });
});

test('a rate limit is waited out once, then reported with exit code 3', async t => {
  const limited = { status: 429, headers: { 'x-rate-limit-reset': String(Math.floor(Date.now() / 1000)) } };
  const { sandbox, collect } = setup(t, { users: { responses: [limited, SECURE.users[1]] } });
  assert.equal((await collect('--services=users')).code, 0);
  assert.equal(evaluation(sandbox.findings(SOURCE), 'users-org1', 'IAC-15.3').status, 'pass');

  const again = setup(t, { users: limited });
  const { code, stderr } = await again.collect('--services=users');
  assert.equal(code, 3);
  assert.match(stderr, /rate limited; waiting/);
  assert.equal(again.sandbox.calls('fetch').length, 2);
  assert.equal(evaluation(again.sandbox.findings(SOURCE), 'org1', 'IAC-15.3').status, 'inconclusive');
});

test('setup and token problems stop the run with a clear message', async t => {
  const sandbox = createSandbox(t);
  const run = (env, ...args) => sandbox.run(script('collect.js'), args, { env });
  const missing = await run({ OKTA_API_TOKEN: TOKEN });
  assert.deepEqual([missing.code, /Run \/okta-inspector:setup/.test(missing.stderr)], [5, true]);

  sandbox.write(CONFIG, `domain: "${DOMAIN}"\ntoken_env: "ACME_OKTA"\n`);
  const noToken = await run({});
  assert.deepEqual([noToken.code, /ACME_OKTA is not set/.test(noToken.stderr)], [2, true]);

  sandbox.stubFetch([{ url: api(''), status: 401, json: {} }]);
  const rejected = await run({ ACME_OKTA: TOKEN });
  assert.deepEqual([rejected.code, /Token is invalid or expired/.test(rejected.stderr)], [2, true]);
  assert.equal(sandbox.exists('~/.cache/claude-grc/runs.log'), false);

  const service = await run({ ACME_OKTA: TOKEN }, '--services=policies,logs');
  assert.deepEqual([service.code, /Unknown service: logs/.test(service.stderr)], [2, true]);
});

test('neither the token nor user names are printed or cached', async t => {
  const { sandbox, collect } = setup(t);
  const { stdout, stderr } = await collect('--output=json');
  const cache = sandbox.files('~/.cache').map(f => sandbox.read(`~/.cache/${f}`)).join('');
  assert.doesNotMatch(stdout + stderr + cache, /okta-token-value-1|jane\.doe/);
  assert.deepEqual(JSON.parse(stdout).errors, []);
  const silent = await collect('--output=silent', '--quiet');
  assert.equal(silent.stdout + silent.stderr, '');
});

const curl = (sandbox, me, org = '{"id":"00o1"}\n200') => sandbox.stubCommand('curl', [
  { args: /\/api\/v1\/users\/me$/, ...me },
  { args: /\/api\/v1\/org$/, stdout: org },
]);

test('setup records the org and never the token; status reads it back', async t => {
  const sandbox = createSandbox(t);
  const env = { ACME_OKTA: TOKEN };
  curl(sandbox, { stdout: '{"id":"u9","profile":{"login":"svc-grc"}}\n200' });
  const { code, stdout, stderr } = await sandbox.run(script('setup.sh'), [`--domain=https://${DOMAIN}/`, '--token-env=ACME_OKTA'], { env });
  assert.equal(code, 0, stderr);
  assert.deepEqual(sandbox.calls('curl').map(call => call.input), Array(2).fill(`Authorization: SSWS ${TOKEN}\n`));
  assert.match(sandbox.read(CONFIG), /domain: "acme\.okta\.example"\norg_id: "00o1"\ncaller: "svc-grc"\ntoken_env: "ACME_OKTA"/);
  assert.doesNotMatch(stdout + stderr + sandbox.read(CONFIG), /okta-token-value-1/);

  const status = extra => sandbox.run(script('status.sh'), [], { env: extra });
  curl(sandbox, { stdout: '200' });
  const ready = await status(env);
  assert.deepEqual([ready.code, /ready \(no runs yet\)/.test(ready.stdout)], [0, true]);
  assert.match((await status({})).stdout, /token-missing/);
  curl(sandbox, { stdout: '401' });
  assert.match((await status(env)).stdout, /token-invalid \(HTTP 401\)/);
  curl(sandbox, { stdout: '000', code: 6 });
  assert.match((await status(env)).stdout, /network-error/);
});

for (const [name, answer, message] of [
  ['a rejected token', { stdout: '{}\n401' }, /401 — token invalid/],
  ['an unknown domain', { stdout: '{}\n404' }, /not recognized by Okta/],
  ['no connection', { stdout: '\n000', stderr: 'curl: (6) Could not resolve host', code: 6 }, /Network failure contacting/],
]) {
  test(`setup explains ${name} and writes no config`, async t => {
    const sandbox = createSandbox(t);
    curl(sandbox, answer);
    const { code, stderr } = await sandbox.run(script('setup.sh'), [`--domain=${DOMAIN}`], { env: { OKTA_API_TOKEN: TOKEN } });
    assert.equal(code, 2);
    assert.match(stderr, message);
    assert.equal(sandbox.exists(CONFIG), false);
  });
}
