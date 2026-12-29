import assert from 'node:assert/strict';
import test from 'node:test';
import { createSandbox, evaluation, statuses } from '../helpers/sandbox.mjs';

const COLLECT = 'plugins/connectors/github-inspector/scripts/collect.js';
const SETUP = 'plugins/connectors/github-inspector/scripts/setup.sh';
const STATUS = 'plugins/connectors/github-inspector/scripts/status.sh';
const CONFIG = '~/.config/claude-grc/connectors/github-inspector.yaml';
const API = 'acme/api';

const scanning = status => ({ secret_scanning: { status } });
// Shaped like a list entry: GitHub leaves security_and_analysis out of those.
const repo = (full_name, over = {}) => ({ full_name, default_branch: 'main', visibility: 'private', owner: { login: full_name.split('/')[0] }, html_url: `https://github.com/${full_name}`, permissions: { admin: true }, ...over });
const list = (...repos) => ({ args: ['api', '--paginate'], json: repos });
const single = (over = {}) => ({ args: ['api', `/repos/${API}`], json: repo(API, { security_and_analysis: scanning('enabled'), ...over }) });
// gh prints the response body on stdout and its own summary on stderr.
const refused = (args, message, status) => ({ args, code: 1, stdout: JSON.stringify({ message, status: String(status) }), stderr: `gh: ${message} (HTTP ${status})` });
const NOT_PROTECTED = refused(/\/protection$/, 'Branch not protected', 404);
const rules = (...active) => ({ args: /\/rules\/branches\//, json: active });
const protection = (reviews, checks) => ({ args: /\/protection$/, json: { required_pull_request_reviews: { required_approving_review_count: reviews }, required_status_checks: { checks: checks.map(context => ({ context })) } } });

const SECURE = [
  list(repo(API)),
  single(),
  protection(1, ['ci']),
  rules(),
  { args: /\/vulnerability-alerts/, stdout: '' },
  { args: /\/code-scanning\/alerts/, json: [] },
  { args: ['api', '/rate_limit', '--jq', '.rate.remaining'], stdout: '4990\n' },
  { args: ['api', '/rate_limit'], stdout: '4990/5000\n' },
  { args: ['--version'], stdout: 'gh version 2.60.0 (2026-01-01)' },
  { args: ['auth', 'status'], stdout: "  - Token scopes: 'repo', 'read:org'" },
  { args: ['api', 'user'], stdout: 'octo-example\n' },
];

function setup(t, overrides = []) {
  const sandbox = createSandbox(t);
  sandbox.write(CONFIG, 'version: 1\nsource: github-inspector\ndefaults:\n  scope: "@me"\n  include_archived: false\n  include_forks: false\n  concurrency: 4\n');
  sandbox.stubCommand('gh', [...overrides, ...SECURE]);
  return {
    sandbox,
    collect: (...args) => sandbox.run(COLLECT, args),
    async findings(...args) {
      await sandbox.run(COLLECT, args);
      return sandbox.findings('github-inspector');
    },
  };
}

test('a well configured repository passes every check', async t => {
  const { sandbox, collect } = setup(t);
  const { code, stdout } = await collect('--quiet');
  assert.equal(code, 0);
  assert.equal(stdout, 'github-inspector: 1 resources, 5 evaluations, 0 failing (0 high, 0 medium, 0 low), 0 inconclusive.\n');
  assert.deepEqual(statuses(sandbox.findings('github-inspector'), API), { 'CHG-02': 'pass', 'CHG-02.1': 'pass', 'MON-01': 'pass', 'MON-01.4': 'pass', 'IAO-04': 'pass' });
  assert.equal(sandbox.lastRun().rate_limit_remaining, 4990);
  assert.deepEqual(sandbox.unexpectedCalls(), []);
});

for (const [name, override, control, severity] of [
  ['an unprotected default branch', NOT_PROTECTED, 'CHG-02', 'high'],
  ['protection without a required review', protection(0, ['ci']), 'CHG-02', 'medium'],
  ['protection without status checks', protection(1, []), 'CHG-02.1', 'medium'],
  ['secret scanning turned off', single({ security_and_analysis: scanning('disabled') }), 'MON-01', 'high'],
  ['Dependabot alerts turned off', refused(/vulnerability-alerts/, 'Not Found', 404), 'MON-01.4', 'medium'],
  ['a repository never analysed', refused(/code-scanning/, 'no analysis found', 404), 'IAO-04', 'medium'],
  ['code scanning turned off', refused(/code-scanning/, 'Code scanning is not enabled for this repository.', 403), 'IAO-04', 'medium'],
]) {
  test(`${name} fails ${control} as ${severity}`, async t => {
    const found = evaluation(await setup(t, [override]).findings(), API, control);
    assert.deepEqual([found.status, found.severity], ['fail', severity]);
  });
}

const reviewRule = count => ({ type: 'pull_request', parameters: { required_approving_review_count: count } });
const checksRule = { type: 'required_status_checks', parameters: { required_status_checks: [{ context: 'ci' }] } };
for (const [name, overrides, expected] of [
  ['a ruleset alone protects the branch', [NOT_PROTECTED, rules(reviewRule(1), checksRule)], ['pass', 'pass']],
  ['a ruleset adds what classic protection lacks', [protection(0, ['ci']), rules(reviewRule(2))], ['pass', 'pass']],
  ['a ruleset that only blocks deletion does not require review', [NOT_PROTECTED, rules({ type: 'deletion' })], ['fail', 'fail']],
  ['a ruleset counts even when classic protection is hidden', [refused(/\/protection$/, 'Not Found', 404), rules(reviewRule(1))], ['pass', 'inconclusive']],
  ['hidden classic protection is not "unprotected"', [refused(/\/protection$/, 'Not Found', 404)], ['inconclusive', 'inconclusive']],
  ['unreadable rulesets leave an unprotected branch open', [NOT_PROTECTED, refused(/\/rules\//, 'Not Found', 404)], ['inconclusive', 'inconclusive']],
]) {
  test(`branch rules: ${name}`, async t => {
    const found = statuses(await setup(t, overrides).findings(), API);
    assert.deepEqual([found['CHG-02'], found['CHG-02.1']], expected);
  });
}

test('a default branch with a slash in its name is looked up correctly', async t => {
  const { sandbox, findings } = setup(t, [list(repo(API, { default_branch: 'release/v2' }))]);
  assert.equal(statuses(await findings(), API)['CHG-02'], 'pass');
  assert.ok(sandbox.calls('gh').some(call => call.line.endsWith('/branches/release%2Fv2/protection')));
});

for (const [name, override, control] of [
  // Only admins learn whether alerts are on; the response carries unrelated digits such as 204 in its headers.
  ['Dependabot, without admin access', [list(repo(API, { permissions: { admin: false } })), { ...refused(/vulnerability-alerts/, 'Not Found', 404), stdout: 'HTTP/2.0 404 Not Found\nX-Request-Id: A204B\n' }], 'MON-01.4'],
  ['code scanning, on a plain Not Found', [refused(/code-scanning/, 'Not Found', 404)], 'IAO-04'],
  ['code scanning, without the scope', [refused(/code-scanning/, 'Resource not accessible by personal access token', 403)], 'IAO-04'],
]) {
  test(`${name}, is inconclusive`, async t => {
    assert.equal(evaluation(await setup(t, override).findings(), API, control).status, 'inconclusive');
  });
}

// Issue 326: list endpoints leave out security_and_analysis, so every listed repository used to be inconclusive.
test('secret scanning is read from each repository, because the list leaves it out', async t => {
  const { sandbox, findings } = setup(t, [list(repo('acme/web'), repo(API)), { args: ['api', '/repos/acme/web'], json: repo('acme/web', { security_and_analysis: scanning('disabled') }) }]);
  const docs = await findings('--scope=org:acme');
  assert.deepEqual([statuses(docs, API)['MON-01'], statuses(docs, 'acme/web')['MON-01']], ['pass', 'fail']);
  assert.ok(sandbox.calls('gh').some(call => call.line.includes('/orgs/acme/repos')));
});

for (const [name, override] of [
  ['the individual read fails', refused(['api', `/repos/${API}`], 'Not Found', 404)],
  ['the caller is not an admin, so GitHub leaves it out there too', single({ security_and_analysis: undefined })],
]) {
  test(`secret scanning is inconclusive when ${name}`, async t => {
    const found = evaluation(await setup(t, [override]).findings(), API, 'MON-01');
    assert.equal(found.status, 'inconclusive');
    assert.match(found.message, /repository admins/);
  });
}

test('every page is read, whatever brackets the descriptions hold; archived repositories and forks are left out', async t => {
  const pages = [
    [repo('acme/a', { description: 'arrays end with ]' }), repo('acme/old', { archived: true })],
    [repo('acme/b', { description: 'an open [ and a quote \\" too' }), repo('acme/fork', { fork: true })],
  ];
  const everyRepo = { args: /^gh api \/repos\/acme\/[a-z]+$/, json: repo('acme/x', { security_and_analysis: scanning('enabled') }) };
  const { sandbox, collect } = setup(t, [{ args: ['api', '--paginate'], stdout: pages.map(p => JSON.stringify(p)).join('') }, everyRepo]);
  await collect();
  assert.deepEqual(sandbox.findings('github-inspector').map(d => d.resource.id).sort(), ['acme/a', 'acme/b']);
  await collect('--include-archived', '--include-forks');
  assert.equal(sandbox.lastRun().resources, 4);
  await collect('--limit=1');
  assert.equal(sandbox.lastRun().resources, 1);
});

for (const [name, args, override, code, message] of [
  ['no login', [], { args: ['api'], code: 4, stderr: 'To get started with GitHub CLI, please run:  gh auth login\nAlternatively, populate the GH_TOKEN environment variable.' }, 2, /not authenticated. Run gh auth login/],
  ['a revoked token', [], refused(['api'], 'Bad credentials', 401), 2, /not authenticated/],
  ['an unknown organization', ['--scope=org:nope'], refused(['--paginate'], 'Not Found', 404), 2, /'org:nope'.*Not Found/],
  ['an unknown repository', ['--scope=repo:acme/nope'], refused(['api', '/repos/acme/nope'], 'Not Found', 404), 2, /'repo:acme\/nope'/],
  ['a malformed scope', ['--scope=acme'], refused(['api'], 'unused', 500), 2, /Unknown scope format: acme/],
  ['a spent rate limit, halfway', [], refused(/code-scanning/, 'API rate limit exceeded for user ID 1.', 403), 3, /rate limited/],
  ['a truncated listing', [], { args: ['--paginate'], stdout: '[{"full_name": "acme/api"}][{"full_name": }]' }, 1, /Could not read the repositories/],
]) {
  test(`${name} stops the run with exit ${code}, one clear line and no findings`, async t => {
    const { sandbox, collect } = setup(t, [override]);
    const result = await collect('--quiet', ...args);
    assert.equal(result.code, code);
    assert.match(result.stderr, message);
    assert.equal(result.stderr.trim().split('\n').length, 1);
    assert.deepEqual([result.stdout, sandbox.findings('github-inspector')], ['', []]);
  });
}

test('a repository about which nothing could be read makes the run partial', async t => {
  const { sandbox, collect } = setup(t, [list(repo(API), repo('acme/locked')), refused(/\/repos\/acme\/locked/, 'Not Accessible', 403)]);
  assert.equal((await collect('--quiet')).code, 4);
  assert.equal(sandbox.lastRun().errors, 1);
  const docs = sandbox.findings('github-inspector');
  assert.deepEqual([...new Set(Object.values(statuses(docs, 'acme/locked')))], ['inconclusive']);
  assert.equal(statuses(docs, API)['CHG-02'], 'pass');
});

// Issue 327: the severity breakdown used to include evaluations that did not fail.
test('the summary and runs.log count only failing evaluations', async t => {
  const { sandbox, collect } = setup(t, [NOT_PROTECTED, refused(/code-scanning/, 'Not Found', 404)]);
  const { stdout } = await collect('--quiet');
  assert.equal(stdout, 'github-inspector: 1 resources, 5 evaluations, 1 failing (1 high, 0 medium, 0 low), 1 inconclusive.\n');
  const { counters, failing_severities: severities } = sandbox.lastRun();
  assert.deepEqual([counters.fail, counters.inconclusive, severities.high, severities.low], [1, 1, 1, 0]);
});

test('--output=json points at the cached findings and --output=silent prints nothing', async t => {
  const { sandbox, collect } = setup(t);
  const report = JSON.parse((await collect(`--scope=repo:${API}`, '--output=json', '--quiet')).stdout);
  assert.ok(report.cache_path.endsWith(`${report.run_id}.json`));
  assert.equal(sandbox.findings('github-inspector').length, 1);
  assert.deepEqual(await collect('--output=silent', '--quiet'), { code: 0, stdout: '', stderr: '' });
});

test('a missing config exits 5 and an unknown flag exits 2', async t => {
  const { code, stderr } = await createSandbox(t).run(COLLECT);
  assert.equal(code, 5);
  assert.match(stderr, /\/github-inspector:setup/);
  assert.equal((await setup(t).collect('--org=acme')).code, 2);
});

test('setup writes a config collect can use, and status then follows the runs', async t => {
  const { sandbox, collect } = setup(t);
  const result = await sandbox.run(SETUP);
  assert.equal(result.code, 0, result.stderr);
  assert.match(sandbox.read(CONFIG), /authenticated_as: "octo-example"/);
  assert.match((await sandbox.run(STATUS)).stdout, /auth: +valid \(octo-example[^]*ready \(no runs yet\)/);
  assert.equal((await collect('--quiet')).code, 0);
  assert.match((await sandbox.run(STATUS)).stdout, /status: +ready\n[^]*cached: +1 resources, 5 evaluations\n +rate limit: +4990\/5000/);
});

test('setup and status exit 2 without a login', async t => {
  const { sandbox } = setup(t, [{ args: ['auth', 'status'], code: 1, stderr: 'You are not logged into any GitHub hosts.' }]);
  const [first, second] = [await sandbox.run(SETUP), await sandbox.run(STATUS)];
  assert.deepEqual([first.code, second.code], [2, 2]);
  assert.match(first.stderr, /gh auth login --scopes=/);
  assert.match(second.stdout, /auth-expired/);
  assert.match((await createSandbox(t).run(STATUS)).stdout, /not-configured/);
});
