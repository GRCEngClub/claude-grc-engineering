import assert from 'node:assert/strict';
import test from 'node:test';
import { createSandbox, evaluation, statuses } from '../helpers/sandbox.mjs';

const COLLECT = 'plugins/connectors/azure-inspector/scripts/collect.js';
const SETUP = 'plugins/connectors/azure-inspector/scripts/setup.sh';
const STATUS = 'plugins/connectors/azure-inspector/scripts/status.sh';
const CONFIG = '~/.config/claude-grc/connectors/azure-inspector.yaml';
const SUB = '00000000-0000-4000-8000-000000000001';
const TENANT = '00000000-0000-4000-8000-00000000000a';

const policy = (over = {}, conditions = {}) => ({
  id: 'p1', displayName: 'MFA for everyone', state: 'enabled',
  grantControls: { operator: 'OR', builtInControls: ['mfa'], customAuthenticationFactors: [], termsOfUse: [], authenticationStrength: null },
  conditions: { users: { includeUsers: ['All'] }, applications: { includeApplications: ['All'] }, clientAppTypes: ['all'], signInRiskLevels: [], userRiskLevels: [], platforms: null, locations: null, devices: null, ...conditions },
  ...over,
});
const strength = properties => ({ operator: 'AND', builtInControls: [], authenticationStrength: { id: 's1', ...properties } });
const securityDefaults = isEnabled => ({ args: /identitySecurityDefaultsEnforcementPolicy/, json: { isEnabled } });
const policies = (...value) => ({ args: /conditionalAccess\/policies/, json: { value } });
const account = (over = {}) => ({ args: ['storage', 'account', 'list'], json: [{
  name: 'acmelogs', id: `/subscriptions/${SUB}/resourceGroups/prod/providers/Microsoft.Storage/storageAccounts/acmelogs`, location: 'westeurope',
  encryption: { services: { blob: { enabled: true }, file: { enabled: true } } }, allowBlobPublicAccess: false, minimumTlsVersion: 'TLS1_2', ...over,
}] });
const vault = (properties = {}) => ({ args: ['keyvault', 'show'], json: { name: 'acme-kv', properties: { enableSoftDelete: true, enablePurgeProtection: true, enableRbacAuthorization: true, ...properties } } });
const diagnostics = (...value) => ({ args: ['monitor', 'diagnostic-settings', 'subscription', 'list'], json: { value } });
const plans = (...value) => ({ args: ['security', 'pricing', 'list'], json: { value: value.map(([name, pricingTier, deprecated]) => ({ name, pricingTier, deprecated })) } });
const denied = args => ({ args, code: 1, stderr: 'ERROR: (AuthorizationFailed) The client does not have authorization to perform the action. Corporate policy applies.' });

const SECURE = [
  securityDefaults(false),
  policies(policy()),
  account(),
  // The real list answers without `properties`, so the settings must come from `show`.
  { args: ['keyvault', 'list', '--resource-type', 'vault'], json: [{ name: 'acme-kv', id: `/subscriptions/${SUB}/resourceGroups/prod/providers/Microsoft.KeyVault/vaults/acme-kv`, location: 'westeurope', tags: {} }] },
  vault(),
  diagnostics({ name: 'to-siem', logs: [{ category: 'Administrative', enabled: true }] }),
  plans(['VirtualMachines', 'Standard'], ['StorageAccounts', 'Standard'], ['Dns', 'Free', true], ['FoundationalCspm', 'Free']),
  { args: ['account', 'show'], json: { id: SUB, name: 'Acme Prod', tenantId: TENANT, user: { name: 'scanner' } } },
  { args: ['version'], stdout: '2.72.0' },
];

function setup(t, overrides = []) {
  const sandbox = createSandbox(t);
  sandbox.write(CONFIG, `version: 1\nsource: azure-inspector\nsubscription_id: "${SUB}"\ntenant_id: "${TENANT}"\ndefaults:\n  services: ["entra", "storage", "keyvault", "monitor", "defender"]\n`);
  sandbox.stubCommand('az', [...overrides, ...SECURE]);
  return {
    sandbox,
    collect: (...args) => sandbox.run(COLLECT, args),
    async findings(...args) {
      await sandbox.run(COLLECT, args);
      return sandbox.findings('azure-inspector');
    },
  };
}

test('a well configured subscription passes every check', async t => {
  const { sandbox, collect } = setup(t);
  const { code, stdout } = await collect('--quiet');
  assert.equal(code, 0);
  assert.equal(stdout, 'azure-inspector: 5 resources, 9 evaluations, 0 failing (0 critical, 0 high, 0 medium), 0 inconclusive.\n');
  const docs = sandbox.findings('azure-inspector');
  assert.deepEqual(statuses(docs, TENANT), { 'IAC-06': 'pass' });
  assert.deepEqual(statuses(docs, 'acmelogs'), { 'CRY-05': 'pass', 'IAC-20': 'pass', 'CRY-03': 'pass' });
  assert.deepEqual(statuses(docs, 'acme-kv'), { 'BCD-11': 'pass', 'IAC-08': 'pass' });
  assert.deepEqual(statuses(docs, SUB), { 'MON-02': 'pass', 'MON-01.2': 'pass' });
  assert.deepEqual(sandbox.unexpectedCalls(), []);
});

const vaultFinding = (docs, about) => docs.find(d => d.resource.id === 'acme-kv').evaluations.find(e => about.test(e.message || ''));
for (const [name, override, resource, control, severity, message] of [
  ['no enabled Conditional Access policy', policies(policy({ state: 'enabledForReportingButNotEnforced' })), TENANT, 'IAC-06', 'high', /No enabled/],
  ['storage encryption turned off', account({ encryption: { services: { blob: { enabled: true }, file: { enabled: false } } } }), 'acmelogs', 'CRY-05', 'high', /disabled/],
  ['public blobs allowed', account({ allowBlobPublicAccess: true }), 'acmelogs', 'IAC-20', 'critical', /public access/],
  ['TLS 1.0 accepted', account({ minimumTlsVersion: 'TLS1_0' }), 'acmelogs', 'CRY-03', 'medium', /TLS1_0/],
  ['Key Vault access policies', vault({ enableRbacAuthorization: false }), 'acme-kv', 'IAC-08', 'medium', /RBAC/],
  ['no activity log export', diagnostics(), SUB, 'MON-02', 'high', /No subscription diagnostic settings/],
  ['an export without administrative activity', diagnostics({ name: 'health', logs: [{ category: 'ServiceHealth', enabled: true }, { category: 'Administrative', enabled: false }] }), SUB, 'MON-02', 'high', /None of the 1/],
  ['Defender on for the free plans only', plans(['FoundationalCspm', 'Standard'], ['Discovery', 'Standard'], ['VirtualMachines', 'Free']), SUB, 'MON-01.2', 'high', /No Defender/],
]) {
  test(`${name} fails ${control} as ${severity}`, async t => {
    const found = evaluation(await setup(t, [override]).findings(), resource, control);
    assert.deepEqual([found.status, found.severity], ['fail', severity]);
    assert.match(found.message, message);
  });
}

test('Key Vault soft delete and purge protection are judged separately', async t => {
  const docs = await setup(t, [vault({ enableSoftDelete: false, enablePurgeProtection: null })]).findings();
  assert.deepEqual([/soft delete/i, /purge protection/i].map(about => { const e = vaultFinding(docs, about); return [e.status, e.severity]; }), [['fail', 'high'], ['fail', 'medium']]);
});

for (const [name, narrower] of [
  ['blocks legacy sign-ins only', policy({ grantControls: { operator: 'OR', builtInControls: ['block'] } })],
  ['covers one group', policy({}, { users: { includeUsers: [], includeGroups: ['g1'] } })],
  ['covers one app', policy({}, { applications: { includeApplications: ['app-1'] } })],
  ['applies to risky sign-ins only', policy({}, { signInRiskLevels: ['high'] })],
  ['skips trusted locations', policy({}, { locations: { includeLocations: ['All'], excludeLocations: ['AllTrusted'] } })],
  ['covers one platform', policy({}, { platforms: { includePlatforms: ['iOS'], excludePlatforms: [] } })],
  ['skips one platform', policy({}, { platforms: { includePlatforms: ['all'], excludePlatforms: ['linux'] } })],
  ['picks devices by a filter', policy({}, { devices: { deviceFilter: { mode: 'exclude', rule: 'device.isCompliant -eq True' } } })],
  ['names no client app types', policy({}, { clientAppTypes: null })],
  ['covers browsers only', policy({}, { clientAppTypes: ['browser'] })],
  ['picks apps by a filter', policy({}, { applications: { includeApplications: ['All'], applicationFilter: { mode: 'include', rule: 'x' } } })],
  ['uses an authentication strength with single-factor methods', policy({ grantControls: strength({ requirementsSatisfied: 'none', allowedCombinations: ['password'] }) })],
  ['uses an authentication strength Azure says nothing about', policy({ grantControls: strength({}) })],
  ['accepts a compliant device instead of MFA', policy({ grantControls: { operator: 'OR', builtInControls: ['mfa', 'compliantDevice'] } })],
]) {
  test(`a Conditional Access policy that ${name} is not proof of MFA`, async t => {
    const found = evaluation(await setup(t, [policies(narrower)]).findings('--services=entra'), TENANT, 'IAC-06');
    assert.equal(found.status, 'inconclusive');
    assert.match(found.message, /none requires MFA for all users/);
  });
}

for (const [name, conditions] of [
  ['every location', { locations: { includeLocations: ['All'], excludeLocations: [] } }],
  ['every platform', { platforms: { includePlatforms: ['all'], excludePlatforms: [] } }],
  ['every client app type by name', { clientAppTypes: ['browser', 'mobileAppsAndDesktopClients', 'exchangeActiveSync', 'other'] }],
]) {
  test(`an MFA policy that lists ${name} is not narrowed by it`, async t => {
    const found = evaluation(await setup(t, [policies(policy({}, conditions))]).findings('--services=entra'), TENANT, 'IAC-06');
    assert.equal(found.status, 'pass');
  });
}

test('security defaults instead of Conditional Access need a look, not a fail', async t => {
  const found = evaluation(await setup(t, [policies(), securityDefaults(true)]).findings('--services=entra'), TENANT, 'IAC-06');
  assert.equal(found.status, 'inconclusive');
  assert.match(found.message, /Security defaults are on/);
});

test('the MFA policy is found on a later page and may use an authentication strength', async t => {
  const next = 'https://graph.microsoft.com/v1.0/identity/conditionalAccess/policies?$skiptoken=abc';
  const strong = policy({ grantControls: strength({ requirementsSatisfied: 'mfa', allowedCombinations: ['fido2'] }) });
  const found = evaluation(await setup(t, [
    { args: /skiptoken=abc/, json: { value: [strong] } },
    { args: ['rest'], json: { value: [], '@odata.nextLink': next } },
  ]).findings('--services=entra'), TENANT, 'IAC-06');
  assert.equal(found.status, 'pass');
  assert.match(found.message, /'MFA for everyone'/);
});

for (const [left, conditions] of [
  ['1 user(s), 2 group(s)', { users: { includeUsers: ['All'], excludeUsers: ['break-glass'], excludeGroups: ['g1', 'g2'], excludeRoles: [] } }],
  ['guests or external users', { users: { includeUsers: ['All'], excludeGuestsOrExternalUsers: { guestOrExternalUserTypes: 'b2bCollaborationGuest' } } }],
  ['1 app(s)', { applications: { includeApplications: ['All'], excludeApplications: ['app-1'] } }],
  ['apps matching a filter', { applications: { includeApplications: ['All'], applicationFilter: { mode: 'exclude', rule: 'CustomSecurityAttribute.Apps_Mfa -eq "no"' } } }],
]) {
  test(`an MFA policy that leaves out ${left} needs a look, unless another one leaves out nothing`, async t => {
    const narrower = policy({ displayName: 'MFA with exceptions' }, conditions);
    const alone = evaluation(await setup(t, [policies(narrower)]).findings('--services=entra'), TENANT, 'IAC-06');
    assert.deepEqual([alone.status, alone.severity], ['inconclusive', 'low']);
    assert.ok(alone.message.includes(`except ${left}.`), alone.message);
    const both = evaluation(await setup(t, [policies(narrower, policy())]).findings('--services=entra'), TENANT, 'IAC-06');
    assert.equal(both.status, 'pass');
    assert.match(both.message, /'MFA for everyone'/);
  });
}

test('Defender on for some plans is inconclusive and names the ones left out', async t => {
  const found = evaluation(await setup(t, [plans(['VirtualMachines', 'Standard'], ['SqlServers', 'Free'])]).findings(), SUB, 'MON-01.2');
  assert.equal(found.status, 'inconclusive');
  assert.match(found.message, /Free for SqlServers/);
});

for (const [name, override, resource, controls] of [
  ['a vault that cannot be read', denied(['keyvault', 'show']), 'acme-kv', ['BCD-11', 'IAC-08']],
  ['a vault without a soft delete state', vault({ enableSoftDelete: undefined }), 'acme-kv', []],
  ['Conditional Access without the Graph permission', denied(['rest']), TENANT, ['IAC-06']],
  ['storage without an encryption state', account({ encryption: null }), 'acmelogs', ['CRY-05']],
]) {
  test(`${name} is inconclusive`, async t => {
    const docs = await setup(t, [override]).findings();
    if (!controls.length) assert.equal(vaultFinding(docs, /soft delete/).status, 'inconclusive');
    for (const control of controls) assert.equal(evaluation(docs, resource, control).status, 'inconclusive');
  });
}

test('an empty subscription is not applicable, not a pass', async t => {
  const docs = await setup(t, [{ args: ['storage', 'account', 'list'], json: [] }, { args: ['keyvault', 'list'], json: [] }]).findings('--services=storage,keyvault');
  assert.deepEqual(statuses(docs), { 'CRY-05': 'not_applicable', 'BCD-11': 'not_applicable', 'IAC-08': 'not_applicable' });
});

// The denial text contains "Corporate", which used to be taken for a rate limit.
test('a denied service makes the run partial and the others are still reported', async t => {
  const { sandbox, collect } = setup(t, [denied(['storage', 'account', 'list'])]);
  const { code, stdout } = await collect();
  assert.equal(code, 4);
  assert.match(stdout, /1 partial error/);
  assert.equal(sandbox.findings('azure-inspector').length, 4);
});

for (const [name, stderr, code] of [
  ['an expired login', "ERROR: AADSTS70043: The refresh token has expired. Please run 'az login'.", 2],
  ['an unknown subscription', `ERROR: Subscription '${SUB}' not found. Check the spelling and casing and try again.`, 2],
  ['throttling', 'ERROR: (TooManyRequests) The request is being throttled.', 3],
]) {
  test(`${name} stops the run with exit ${code}`, async t => {
    const { sandbox, collect } = setup(t, [{ args: ['storage', 'account', 'list'], code: 1, stderr }]);
    const result = await collect('--services=storage');
    assert.equal(result.code, code);
    assert.ok(result.stderr.includes(stderr));
    assert.deepEqual([result.stdout, sandbox.findings('azure-inspector')], ['', []]);
  });
}

test('the summary and runs.log count only failing evaluations', async t => {
  const { sandbox, collect } = setup(t, [policies(policy({}, { signInRiskLevels: ['high'] })), account({ allowBlobPublicAccess: true })]);
  const { stdout } = await collect('--services=entra,storage', '--quiet');
  assert.equal(stdout, 'azure-inspector: 2 resources, 4 evaluations, 1 failing (1 critical, 0 high, 0 medium), 1 inconclusive.\n');
  const { counters, failing_severities: severities } = sandbox.lastRun();
  assert.deepEqual([counters.pass, counters.fail, counters.inconclusive, severities.medium], [2, 1, 1, 0]);
});

test('--subscription scans that subscription, and the output modes behave', async t => {
  const other = '00000000-0000-4000-8000-000000000002';
  const { sandbox, collect } = setup(t);
  const report = JSON.parse((await collect(`--subscription=${other}`, '--services=storage', '--output=json', '--quiet')).stdout);
  assert.equal(report.summary.subscription_id, other);
  assert.ok(sandbox.calls('az').every(call => call.line.includes(`--subscription ${other}`)));
  assert.equal((await collect('--output=silent', '--quiet')).stdout, '');
  assert.equal((await collect('--output=xml')).code, 2);
  assert.equal((await collect('--nope')).code, 2);
});

test('without a config it says to run setup and exits 5', async t => {
  const { code, stderr } = await createSandbox(t).run(COLLECT);
  assert.equal(code, 5);
  assert.match(stderr, /\/azure-inspector:setup/);
});

test('setup writes a config collect can use, and status then follows the runs', async t => {
  const { sandbox, collect } = setup(t);
  const result = await sandbox.run(SETUP, []);
  assert.equal(result.code, 0, result.stderr);
  assert.match((await sandbox.run(STATUS)).stdout, /status: +ready[^]*last run: +never/);
  assert.equal((await collect('--quiet')).code, 0);
  assert.equal(sandbox.lastRun().tenant_id, TENANT);
  assert.match((await sandbox.run(STATUS)).stdout, /cached: +5 resources, 9 evaluations/);
});

test('setup and status explain a missing login or subscription with exit 2', async t => {
  const loggedOut = setup(t, [{ args: ['account', 'show'], code: 1, stderr: "Please run 'az login' to setup account." }]).sandbox;
  for (const [script, message] of [[SETUP, /No active Azure account[^]*az login/], [STATUS, /credentials-expired-or-subscription-inaccessible/]]) {
    const { code, stdout, stderr } = await loggedOut.run(script);
    assert.equal(code, 2);
    assert.match(stdout + stderr, message);
  }
  const noAccess = setup(t, [{ args: ['account', 'show', '--subscription'], code: 1, stderr: 'not found' }]).sandbox;
  const { code, stderr } = await noAccess.run(SETUP, ['--subscription=nope']);
  assert.equal(code, 2);
  assert.match(stderr, /Cannot access subscription 'nope'/);
  assert.match((await createSandbox(t).run(STATUS)).stdout, /not-configured/);
});
