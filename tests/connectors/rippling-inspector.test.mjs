import assert from 'node:assert/strict';
import test from 'node:test';
import { createSandbox, evaluation, statuses } from '../helpers/sandbox.mjs';

const SOURCE = 'rippling-inspector';
const script = name => `plugins/connectors/${SOURCE}/scripts/${name}`;
const API = 'https://rest.ripplingapis.com';
const CONFIG = `~/.config/claude-grc/connectors/${SOURCE}.yaml`;
const env = { RIPPLING_API_TOKEN: 'token-value-1' };
const daysAgo = n => new Date(Date.now() - n * 86_400_000).toISOString();

// Everything Rippling may send about a person that must never leave the script.
const PERSONAL = {
  name: 'Jane Example', display_name: 'Jane Example', work_email: 'jane@corp.example', personal_email: 'jane@home.example',
  title: 'Senior Welder', compensation: { annual: 98765 }, termination_details: { reason: 'Misconduct', type: 'INVOLUNTARY' },
};
const LEAKS = /Jane|corp\.example|home\.example|Welder|98765|Misconduct|INVOLUNTARY|token-value-1/;

const worker = (id, status, over = {}) => ({
  ...PERSONAL, id, user_id: `u-${id}`, status, manager_id: 'boss', user: { ...PERSONAL, active: status !== 'TERMINATED' }, ...over,
});
const gone = (id, days, over = {}) => worker(id, 'TERMINATED', { end_date: daysAgo(days), ...over });
const device = (id, over = {}) => ({
  id, name: "Jane Example's Mac", platform: 'MACOS', lifecycle_state: 'ACTIVE', is_encrypted: true, is_managed: true,
  enrollment_status: 'ENROLLED', last_checkin_at: daysAgo(1), worker_id: 'w1', worker: worker('w1', 'ACTIVE'), ...over,
});
const account = (id, push_state) => ({ id, push_state, app_handle: 'slack', app_display_name: 'jane@corp.example', worker_id: 'w2' });
const results = (rows, over = {}) => ({ json: { results: rows, next_link: null, ...over } });

const SECURE = {
  companies: results([{ id: 'company-1', name: 'Example Corp' }]),
  workers: results([worker('boss', 'ACTIVE', { manager_id: null }), worker('w1', 'ACTIVE'), gone('w2', 10)]),
  devices: results([device('d1')]),
  'app-users': results([account('a1', 'DELETE_CONFIRMED')]),
  'activity-log': results([{ id: 'e1', status: 'SUCCESS', actor_type: 'USER', actor: PERSONAL }]),
};
const routes = answers => Object.entries({ ...SECURE, ...answers }).map(([path, answer]) => ({ url: `${API}/${path}/`, method: 'GET', ...answer }));

function setup(t, answers) {
  const sandbox = createSandbox(t);
  sandbox.write(CONFIG, 'company_id: "company-1"\ntoken_env: "RIPPLING_API_TOKEN"\n');
  sandbox.stubFetch(routes(answers));
  return { sandbox, collect: (...args) => sandbox.run(script('collect.js'), args, { env }) };
}
const cache = sandbox => sandbox.files('~/.cache').map(f => sandbox.read(`~/.cache/${f}`)).join('');

test('a well-run company passes', async t => {
  const { sandbox, collect } = setup(t);
  const { code, stdout, stderr } = await collect();
  assert.equal(code, 0, stderr);
  assert.match(stdout, /^rippling-inspector: 6 resources, 9 evaluations, 0 failing \(0 critical, 0 high, 0 medium\), 1 inconclusive\.\n/);
  const findings = sandbox.findings(SOURCE);
  assert.deepEqual(statuses(findings), {
    'IAC-07.2': 'pass', 'IAC-17': 'pass', 'CRY-05': 'pass', 'END-01': 'pass', 'AST-02': 'pass', 'MON-01': 'pass', 'MON-10': 'inconclusive',
  });
  assert.ok(findings.every(d => d.resource.account_id === 'company-1'));
  assert.deepEqual(sandbox.unexpectedCalls(), []);
});

for (const [name, answers, id, control, status, severity] of [
  ['an active account 40 days after leaving', { workers: results([gone('w2', 40, { user: { active: true } })]) }, 'u-w2', 'IAC-07.2', 'fail', 'critical'],
  ['an active account 5 days after leaving', { workers: results([gone('w2', 5, { user: { active: true } })]) }, 'u-w2', 'IAC-07.2', 'fail', 'high'],
  ['an account Rippling did not return', { workers: results([gone('w2', 5, { user: null })]) }, 'offboarding', 'IAC-07.2', 'inconclusive', 'medium'],
  ['a leaver without a linked user', { workers: results([worker('w1', 'ACTIVE'), gone('w2', 5, { user_id: null, user: null })]) }, 'offboarding', 'IAC-07.2', 'inconclusive', 'medium'],
  ['a worker list without a single worker', { workers: results([]) }, 'offboarding', 'IAC-07.2', 'inconclusive', 'medium'],
  ['a hidden worker status', { workers: results([worker('w1', null)], { __meta: { redacted_fields: [{ name: 'status' }] } }) }, 'offboarding', 'IAC-07.2', 'inconclusive', 'medium'],
  ['two workers without a manager', { workers: results([worker('w1', 'ACTIVE', { manager_id: null }), worker('w3', 'ACTIVE', { manager_id: null })]) }, 'managers', 'IAC-17', 'fail', 'low'],
  ['reporting lines without workers', { workers: results([]) }, 'managers', 'IAC-17', 'inconclusive', 'low'],
  ['hidden managers', { workers: results([worker('w1', 'ACTIVE', { manager_id: null })], { __meta: { redacted_fields: [{ name: 'manager_id' }] } }) }, 'managers', 'IAC-17', 'inconclusive', 'low'],
  ['an app account that was never removed', { 'app-users': results([account('a1', 'CREATE_CONFIRMED')]) }, 'a1', 'IAC-07.2', 'fail', 'high'],
  ['an app account whose removal failed', { 'app-users': results([account('a1', 'DELETE_FAILED')]) }, 'a1', 'IAC-07.2', 'fail', 'high'],
  ['an app account waiting for removal', { 'app-users': results([account('a1', 'DELETE_PENDING')]) }, 'a1', 'IAC-07.2', 'fail', 'medium'],
  ['an app account in an unknown state', { 'app-users': results([account('a1', null)]) }, 'a1', 'IAC-07.2', 'inconclusive', 'low'],
  ['a leaver without any app account', { 'app-users': results([]) }, 'app-users', 'IAC-07.2', 'inconclusive', 'low'],
  ['app accounts without workers', { workers: results([]) }, 'app-users', 'IAC-07.2', 'inconclusive', 'medium'],
  ['a company nobody left', { workers: results([worker('w1', 'ACTIVE')]) }, 'app-users', 'IAC-07.2', 'pass', 'info'],
  ['a leaver without an end date', { workers: results([gone('w2', 5, { end_date: null })]) }, 'app-users-coverage', 'IAC-07.2', 'inconclusive', 'low'],
  ['an unencrypted laptop', { devices: results([device('d1', { is_encrypted: false })]) }, 'd1', 'CRY-05', 'fail', 'high'],
  ['a laptop without an encryption state', { devices: results([device('d1', { is_encrypted: null })]) }, 'd1', 'CRY-05', 'inconclusive', 'low'],
  ['a phone, whose encryption Rippling does not report', { devices: results([device('d1', { platform: 'IOS', is_encrypted: null })]) }, 'd1', 'CRY-05', 'not_applicable', 'info'],
  ['an unmanaged laptop', { devices: results([device('d1', { is_managed: false })]) }, 'd1', 'END-01', 'fail', 'medium'],
  ['a laptop not seen for 45 days', { devices: results([device('d1', { last_checkin_at: daysAgo(45) })]) }, 'd1', 'AST-02', 'fail', 'low'],
  ['a laptop a leaver still has', { devices: results([device('d1', { worker: gone('w1', 5) })]) }, 'd1', 'AST-10', 'fail', 'medium'],
  ['a locked laptop of a leaver', { devices: results([device('d1', { worker: gone('w1', 5), lifecycle_state: 'LOCKED' })]) }, 'd1', 'AST-10', 'pass', 'info'],
  ['a laptop whose holder is hidden', { devices: results([device('d1', { worker: null })]) }, 'd1', 'AST-10', 'inconclusive', 'low'],
  ['a company without devices', { devices: results([]) }, 'devices', 'END-01', 'inconclusive', 'low'],
  ['an empty activity log', { 'activity-log': results([]) }, 'activity-log', 'MON-01', 'inconclusive', 'low'],
]) {
  test(`${name}: ${control} ${status}`, async t => {
    const { sandbox, collect } = setup(t, answers);
    const { code, stderr } = await collect('--quiet');
    assert.equal(code, 0, stderr);
    const found = evaluation(sandbox.findings(SOURCE), id, control);
    assert.deepEqual([found.status, found.severity], [status, severity]);
  });
}

test('someone who left and came back is not reported', async t => {
  const user = { user_id: 'u-1', user: { active: true } };
  const { sandbox, collect } = setup(t, { workers: results([gone('w2', 400, user), worker('w5', 'ACTIVE', user)]) });
  await collect('--services=access');
  assert.ok(!sandbox.findings(SOURCE).some(d => d.resource.id === 'u-1'));
});

test('a leaver without app accounts is reported beside one whose accounts were removed', async t => {
  const { sandbox, collect } = setup(t, { workers: results([gone('w2', 10), gone('w4', 20)]) });
  sandbox.stubFetch([
    { url: /\/app-users\/.*w4/, method: 'GET', ...results([]) },
    ...routes({ workers: results([gone('w2', 10), gone('w4', 20)]) }),
  ]);
  await collect('--services=apps');
  const findings = sandbox.findings(SOURCE);
  assert.equal(evaluation(findings, 'a1', 'IAC-07.2').status, 'pass');
  const found = evaluation(findings, 'app-users', 'IAC-07.2');
  assert.equal(found.status, 'inconclusive');
  assert.match(found.message, /for 1 of the 2 terminated worker/);
  assert.deepEqual(findings.find(d => d.resource.id === 'app-users').raw_attributes, { worker_ids: ['w4'] });
});

test('names, emails, pay and termination reasons never leave the script, even in Rippling\'s errors', async t => {
  const { sandbox, collect } = setup(t, {
    workers: results([worker('boss', 'ACTIVE', { manager_id: null }), gone('w2', 40, { user: { ...PERSONAL, active: true } }), gone('w4', 5)]),
    devices: results([device('d1', { is_encrypted: false, worker: gone('w1', 5) })]),
    'app-users': { status: 400, json: { message: 'Jane Example (jane@corp.example) cannot be looked up' } },
    'activity-log': { status: 403, json: { detail: 'Jane Example has insufficient oauth scopes' } },
  });
  const { stdout, stderr } = await collect('--output=json');
  const everything = stdout + stderr + cache(sandbox);
  assert.doesNotMatch(everything, LEAKS);
  assert.match(everything, /u-w2/);
  assert.match(evaluation(sandbox.findings(SOURCE), 'activity-log', 'MON-01').message, /HTTP 403 on \/activity-log\/\. Insufficient scopes\. The token needs activity-log\.read/);
});

test('findings are readable only by the user, and the summary counts only failures', async t => {
  const { sandbox, collect } = setup(t, { devices: results([device('d1', { is_encrypted: false, is_managed: false })]) });
  const { stdout } = await collect('--services=devices');
  assert.match(stdout, /1 resources, 3 evaluations, 2 failing \(0 critical, 1 high, 1 medium\), 0 inconclusive/);
  const [file] = sandbox.files(`~/.cache/claude-grc/findings/${SOURCE}`);
  assert.equal(sandbox.mode(`~/.cache/claude-grc/findings/${SOURCE}/${file}`), 0o600);
  assert.deepEqual(sandbox.lastRun().severities, { critical: 0, high: 1, medium: 1, low: 0, info: 0 });
  assert.equal((await collect('--quiet', '--output=silent')).stdout, '');
});

test('every page is read, and a list cut off by --max-pages proves nothing', async t => {
  const next = `${API}/workers/?cursor=2`;
  const pages = [
    { url: next, ...results([worker('w5', 'ACTIVE', { user_id: 'u-w2' })]) },
    ...routes({ workers: results([gone('w2', 40, { user: { active: true } })], { next_link: next }) }),
  ];
  const { sandbox, collect } = setup(t);
  sandbox.stubFetch(pages);
  await collect('--services=access');
  assert.equal(evaluation(sandbox.findings(SOURCE), 'offboarding', 'IAC-07.2').status, 'pass');

  const cut = setup(t);
  cut.sandbox.stubFetch(pages);
  await cut.collect('--services=access', '--max-pages=1');
  assert.deepEqual(statuses(cut.sandbox.findings(SOURCE)), { 'IAC-07.2': 'inconclusive', 'IAC-17': 'inconclusive' });
});

test('the token is not sent to another host', async t => {
  const { sandbox, collect } = setup(t, { workers: results([worker('w1', 'ACTIVE')], { next_link: 'https://elsewhere.example/workers/?cursor=2' }) });
  const { code, stderr } = await collect();
  assert.equal(code, 1);
  assert.match(stderr, /Refusing to follow a link to https:\/\/elsewhere\.example/);
  assert.ok(sandbox.calls('fetch').every(c => c.url.startsWith(API)));
});

test('a rate limit is waited out, and one that lasts exits 3 with the rest written', async t => {
  const limited = { status: 429, headers: { 'retry-after': '0' } };
  const brief = setup(t, { devices: { responses: [limited, SECURE.devices] } });
  assert.equal((await brief.collect()).code, 0);
  assert.equal(statuses(brief.sandbox.findings(SOURCE), 'd1')['CRY-05'], 'pass');

  const long = setup(t, { devices: { status: 429, headers: { 'retry-after': '600' } } });
  const { code, stdout } = await long.collect();
  assert.equal(code, 3);
  assert.match(stdout, /1 service\(s\) failed; results are partial/);
  assert.equal(long.sandbox.calls('fetch').filter(c => c.url.includes('/devices/')).length, 1);
  const findings = long.sandbox.findings(SOURCE);
  assert.deepEqual([statuses(findings, 'devices')['END-01'], statuses(findings, 'managers')['IAC-17']], ['inconclusive', 'pass']);
});

for (const [name, answer, code] of [
  ['a server error', { status: 503, headers: { 'retry-after': '0' } }, 4],
  ['an answer without a list', { json: { ok: true } }, 4],
  ['a missing permission', { status: 403, json: ['Insufficient entitlements'] }, 0],
]) {
  test(`${name} makes the device check inconclusive (exit ${code})`, async t => {
    const { sandbox, collect } = setup(t, { devices: answer });
    assert.equal((await collect()).code, code);
    const findings = sandbox.findings(SOURCE);
    assert.equal(statuses(findings, 'devices')['END-01'], 'inconclusive');
    assert.equal(statuses(findings, 'managers')['IAC-17'], 'pass');
    assert.equal(sandbox.lastRun().errors, code === 0 ? 0 : 1);
  });
}

test('setup, token and argument problems stop the run with a clear message', async t => {
  const { sandbox, collect } = setup(t);
  const unset = await sandbox.run(script('collect.js'));
  assert.deepEqual([unset.code, /RIPPLING_API_TOKEN is not set/.test(unset.stderr)], [2, true]);
  const flag = await collect('--services=payroll');
  assert.deepEqual([flag.code, /subset of access,devices,apps,activity/.test(flag.stderr)], [2, true]);

  sandbox.stubFetch(routes({ companies: { status: 401, json: { detail: 'Invalid token for jane@corp.example' } } }));
  const rejected = await collect();
  assert.deepEqual([rejected.code, /rejected the token \(HTTP 401\)/.test(rejected.stderr)], [2, true]);
  assert.doesNotMatch(rejected.stderr, LEAKS);

  const fresh = createSandbox(t);
  const missing = await fresh.run(script('collect.js'), [], { env });
  assert.deepEqual([missing.code, /Run \/rippling-inspector:setup first/.test(missing.stderr)], [5, true]);
});

test('setup saves the company and the variable name, never the token; status reports what is wrong', async t => {
  const sandbox = createSandbox(t);
  const acme = { ACME_RIPPLING: 'token-value-1' };
  const status = async (extra = acme) => {
    const { code, stdout } = await sandbox.run(script('status.sh'), [], { env: extra });
    return [code, stdout.match(/status: +(.*)/)[1]];
  };
  const run = extra => sandbox.run(script('setup.js'), ['--token-env=ACME_RIPPLING'], { env: extra });
  assert.deepEqual(await status(), [2, 'not-configured']);
  assert.equal((await run({})).code, 2);

  sandbox.stubFetch(routes({ companies: { status: 401 } }));
  assert.equal((await run(acme)).code, 2);
  assert.ok(!sandbox.exists(CONFIG));

  sandbox.stubFetch(routes());
  const { code, stdout, stderr } = await run(acme);
  assert.equal(code, 0, stderr);
  assert.equal(sandbox.mode(CONFIG), 0o600);
  assert.match(sandbox.read(CONFIG), /company_id: "company-1"\ntoken_env: "ACME_RIPPLING"/);
  assert.doesNotMatch(stdout + sandbox.read(CONFIG), /token-value-1/);

  assert.deepEqual(await status(), [0, 'ready (no runs yet)']);
  assert.deepEqual(await status({}), [2, 'token-missing']);
  assert.equal((await sandbox.run(script('collect.js'), [], { env: acme })).code, 0);
  assert.deepEqual(await status(), [0, 'ready']);
  sandbox.stubFetch(routes({ companies: results([{ id: 'company-2' }]) }));
  assert.deepEqual(await status(), [2, 'company-mismatch']);
  sandbox.stubFetch(routes({ companies: { status: 401 } }));
  assert.deepEqual(await status(), [2, 'token-invalid']);
});
