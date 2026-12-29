import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { createSandbox, evaluation, statuses } from '../helpers/sandbox.mjs';

const COLLECT = 'plugins/connectors/aws-inspector/scripts/collect.js';
const SETUP = 'plugins/connectors/aws-inspector/scripts/setup.sh';
const STATUS = 'plugins/connectors/aws-inspector/scripts/status.sh';
const CONFIG = '~/.config/claude-grc/connectors/aws-inspector.yaml';
const ACCOUNT = '111122223333';

const identity = (account = ACCOUNT) => ({ args: ['sts', 'get-caller-identity'], json: { Account: account, Arn: `arn:aws:iam::${account}:role/SecurityAudit` } });
const denied = (args, operation) => ({ args, code: 254, stderr: `An error occurred (AccessDenied) when calling the ${operation} operation: not authorized` });
const trail = (over = {}) => ({ Name: 'org-trail', TrailARN: `arn:aws:cloudtrail:us-east-1:${ACCOUNT}:trail/org-trail`, HomeRegion: 'us-east-1', IsMultiRegionTrail: true, LogFileValidationEnabled: true, ...over });
const trails = (...trailList) => ({ args: ['cloudtrail', 'describe-trails'], json: { trailList } });

const STRONG_POLICY = { MinimumPasswordLength: 14, RequireSymbols: true, RequireNumbers: true, RequireUppercaseCharacters: true, RequireLowercaseCharacters: true, ExpirePasswords: true, MaxPasswordAge: 90, PasswordReusePrevention: 24 };
const ALL_BLOCKED = { BlockPublicAcls: true, IgnorePublicAcls: true, BlockPublicPolicy: true, RestrictPublicBuckets: true };
const SECURE = [
  identity(),
  { args: ['iam', 'get-account-summary'], json: { SummaryMap: { AccountMFAEnabled: 1, AccountAccessKeysPresent: 0 } } },
  { args: ['iam', 'get-account-password-policy'], json: { PasswordPolicy: STRONG_POLICY } },
  { args: ['ec2', 'get-ebs-encryption-by-default'], json: { EbsEncryptionByDefault: true } },
  { args: ['s3api', 'list-buckets'], json: { Buckets: [{ Name: 'logs' }] } },
  { args: ['s3api', 'get-bucket-encryption'], json: { ServerSideEncryptionConfiguration: { Rules: [{ ApplyServerSideEncryptionByDefault: { SSEAlgorithm: 'AES256' } }] } } },
  { args: ['s3api', 'get-public-access-block'], json: { PublicAccessBlockConfiguration: ALL_BLOCKED } },
  { args: ['s3api', 'get-bucket-versioning'], json: { Status: 'Enabled' } },
  trails(trail()),
  { args: ['cloudtrail', 'get-trail-status'], json: { IsLogging: true } },
];

// An account where everything is right, except for what `overrides` answers.
function setup(t, overrides = []) {
  const sandbox = createSandbox(t);
  sandbox.write(CONFIG, `version: 1\nsource: aws-inspector\naccount_id: "${ACCOUNT}"\nprofile: ""\ndefault_region: "us-east-1"\ndefaults:\n  regions: ["us-east-1"]\n  services: ["iam", "s3", "cloudtrail", "ebs"]\n`);
  sandbox.stubCommand('aws', [...overrides, ...SECURE]);
  return {
    sandbox,
    collect: (...args) => sandbox.run(COLLECT, args),
    async findings(...args) {
      await sandbox.run(COLLECT, args);
      return sandbox.findings('aws-inspector');
    },
  };
}

test('a well configured account passes every check', async t => {
  const { sandbox, collect } = setup(t);
  const { code, stdout } = await collect('--quiet');
  assert.equal(code, 0);
  assert.equal(stdout, 'aws-inspector: 4 resources, 10 evaluations, 0 failing (0 critical, 0 high, 0 medium), 0 inconclusive.\n');
  const findings = sandbox.findings('aws-inspector');
  assert.deepEqual(statuses(findings, ACCOUNT), { 'IAC-01.1': 'pass', 'IAC-15.1': 'pass', 'IAC-02': 'pass' });
  assert.deepEqual(statuses(findings, 'logs'), { 'CRY-05': 'pass', 'DCH-01.2': 'pass', 'AST-05': 'pass' });
  assert.deepEqual(statuses(findings, 'org-trail'), { 'MON-02': 'pass', 'MON-02.1': 'pass', 'MON-02.2': 'pass' });
  assert.deepEqual(statuses(findings, 'ebs-us-east-1'), { 'CRY-05': 'pass' });
  assert.deepEqual(sandbox.unexpectedCalls(), []);
});

const notFound = (args, code) => ({ args, code: 254, stderr: `An error occurred (${code}) when calling the operation: not found` });
for (const [name, override, resource, control, severity, message] of [
  ['root without MFA', { args: ['iam', 'get-account-summary'], json: { SummaryMap: { AccountMFAEnabled: 0, AccountAccessKeysPresent: 0 } } }, ACCOUNT, 'IAC-01.1', 'critical', /MFA/],
  ['root access keys', { args: ['iam', 'get-account-summary'], json: { SummaryMap: { AccountMFAEnabled: 1, AccountAccessKeysPresent: 1 } } }, ACCOUNT, 'IAC-15.1', 'critical', /access keys/],
  ['no password policy', notFound(['iam', 'get-account-password-policy'], 'NoSuchEntity'), ACCOUNT, 'IAC-02', 'high', /No account password policy/],
  ['a short password minimum', { args: ['iam', 'get-account-password-policy'], json: { PasswordPolicy: { ...STRONG_POLICY, MinimumPasswordLength: 8 } } }, ACCOUNT, 'IAC-02', 'high', /MinimumPasswordLength=8/],
  ['EBS encryption off', { args: ['ec2', 'get-ebs-encryption-by-default'], json: { EbsEncryptionByDefault: false } }, 'ebs-us-east-1', 'CRY-05', 'high', /disabled in us-east-1/],
  ['an unencrypted bucket', notFound(['s3api', 'get-bucket-encryption'], 'ServerSideEncryptionConfigurationNotFoundError'), 'logs', 'CRY-05', 'high', /encryption/],
  ['a partly public bucket', { args: ['s3api', 'get-public-access-block'], json: { PublicAccessBlockConfiguration: { ...ALL_BLOCKED, BlockPublicPolicy: false } } }, 'logs', 'DCH-01.2', 'critical', /not fully enforced/],
  ['no public access block', notFound(['s3api', 'get-public-access-block'], 'NoSuchPublicAccessBlockConfiguration'), 'logs', 'DCH-01.2', 'critical', /No public access block/],
  // The CLI prints nothing at all for a bucket that never had versioning.
  ['a bucket without versioning', { args: ['s3api', 'get-bucket-versioning'], stdout: '' }, 'logs', 'AST-05', 'medium', /unset/],
  ['no trail at all', trails(), 'cloudtrail-us-east-1', 'MON-02', 'high', /No CloudTrail trail covers us-east-1/],
  ['a single-region trail', trails(trail({ IsMultiRegionTrail: false })), 'org-trail', 'MON-02', 'high', /single-region/],
  ['no log file validation', trails(trail({ LogFileValidationEnabled: false })), 'org-trail', 'MON-02.1', 'medium', /validation/],
  ['a stopped trail', { args: ['cloudtrail', 'get-trail-status'], json: { IsLogging: false } }, 'org-trail', 'MON-02.2', 'high', /not actively logging/],
]) {
  test(`${name} fails ${control} as ${severity}`, async t => {
    const found = evaluation(await setup(t, [override]).findings(), resource, control);
    assert.deepEqual([found.status, found.severity], ['fail', severity]);
    assert.match(found.message, message);
  });
}

for (const [name, args, resource, controls, code] of [
  ['the account summary', ['iam', 'get-account-summary'], ACCOUNT, ['IAC-01.1', 'IAC-15.1'], 4],
  ['the password policy', ['iam', 'get-account-password-policy'], ACCOUNT, ['IAC-02'], 4],
  ['EBS defaults', ['ec2', 'get-ebs-encryption-by-default'], 'ebs-us-east-1', ['CRY-05'], 4],
  ['one bucket\'s encryption', ['s3api', 'get-bucket-encryption'], 'logs', ['CRY-05'], 0],
  ['one bucket\'s public access block', ['s3api', 'get-public-access-block'], 'logs', ['DCH-01.2'], 0],
  ['one bucket\'s versioning', ['s3api', 'get-bucket-versioning'], 'logs', ['AST-05'], 0],
  ['one trail\'s status', ['cloudtrail', 'get-trail-status'], 'org-trail', ['MON-02.2'], 0],
]) {
  test(`no permission to read ${name} is inconclusive and exits ${code}`, async t => {
    const { sandbox, collect } = setup(t, [denied(args, 'Read')]);
    assert.equal((await collect()).code, code);
    for (const control of controls) {
      const found = evaluation(sandbox.findings('aws-inspector'), resource, control);
      assert.equal(found.status, 'inconclusive');
      assert.match(found.message, /AccessDenied/);
    }
  });
}

test('a service that cannot be listed makes the run partial, and the rest is still reported', async t => {
  const { sandbox, collect } = setup(t, [denied(['s3api', 'list-buckets'], 'ListBuckets')]);
  const { code, stdout } = await collect();
  assert.equal(code, 4);
  assert.match(stdout, /1 partial error/);
  assert.equal(sandbox.lastRun().errors, 1);
  assert.ok(sandbox.findings('aws-inspector').length);
});

test('a region covered by a multi-region trail from another region passes, and that trail\'s status is read by ARN', async t => {
  const { sandbox, findings } = setup(t);
  assert.deepEqual(statuses(await findings('--services=cloudtrail', '--regions=eu-west-1'), 'cloudtrail-eu-west-1'), { 'MON-02': 'pass', 'MON-02.2': 'pass' });
  const [status] = sandbox.calls('aws').filter(c => c.line.includes('get-trail-status'));
  assert.equal(status.args[status.args.indexOf('--name') + 1], trail().TrailARN);
});

test('rejected credentials stop the run with exit 2 and write no findings', async t => {
  const { sandbox, collect } = setup(t, [{ args: ['sts', 'get-caller-identity'], code: 255, stderr: 'Error when retrieving token from sso: Token has expired and refresh failed' }]);
  const { code, stdout, stderr } = await collect();
  assert.equal(code, 2);
  assert.match(stderr, /credentials did not resolve: .*Token has expired.*aws sso login/);
  assert.equal(stdout, '');
  assert.deepEqual(sandbox.findings('aws-inspector'), []);
});

test('--profile labels findings with that profile\'s account, not the configured one', async t => {
  const { findings } = setup(t, [identity('444455556666')]);
  const docs = await findings('--profile=other');
  assert.deepEqual([...new Set(docs.map(d => d.resource.account_id))], ['444455556666']);
});

test('throttling stops the run with exit 3', async t => {
  const { collect } = setup(t, [{ args: ['s3api', 'get-bucket-versioning'], code: 254, stderr: 'An error occurred (SlowDown) when calling the GetBucketVersioning operation: Please reduce your request rate.' }]);
  const { code, stderr } = await collect();
  assert.equal(code, 3);
  assert.match(stderr, /rate limited.*SlowDown/);
});

test('without a config it says to run setup and exits 5', async t => {
  const { code, stderr } = await createSandbox(t).run(COLLECT);
  assert.equal(code, 5);
  assert.match(stderr, /\/aws-inspector:setup/);
});

test('a misspelt service or flag is an error, not an empty clean run', async t => {
  const { collect } = setup(t);
  for (const [arg, message] of [['--services=iam,S3', /Unknown service: S3/], ['--region=us-east-1', /Unknown flag: --region/]]) {
    const { code, stderr } = await collect(arg);
    assert.equal(code, 2);
    assert.match(stderr, message);
  }
});

// Issue 327: the severity breakdown used to include evaluations that did not fail.
test('the summary and runs.log count only failing evaluations', async t => {
  const { sandbox, collect } = setup(t, [
    { args: ['iam', 'get-account-summary'], json: { SummaryMap: { AccountMFAEnabled: 0, AccountAccessKeysPresent: 0 } } },
    denied(['iam', 'get-account-password-policy'], 'GetAccountPasswordPolicy'),
  ]);
  const { stdout } = await collect('--services=iam');
  assert.match(stdout, /^aws-inspector: 1 resources, 3 evaluations, 1 failing \(1 critical, 0 high, 0 medium\), 1 inconclusive\.$/m);
  const { counters, failing_severities: failing, account_id } = sandbox.lastRun();
  assert.deepEqual([counters.pass, counters.fail, counters.inconclusive, failing.critical, failing.high, account_id], [1, 1, 1, 1, 0, ACCOUNT]);
});

test('--output=json points at the cached findings and --output=silent prints nothing', async t => {
  const { sandbox, collect } = setup(t);
  const report = JSON.parse((await collect('--output=json', '--quiet')).stdout);
  assert.ok(report.cache_path.endsWith(`${report.run_id}.json`));
  assert.equal(sandbox.findings('aws-inspector').length, report.summary.resources);
  assert.deepEqual(await collect('--output=silent', '--quiet'), { code: 0, stdout: '', stderr: '' });
});

test('setup writes a config that collect can use', async t => {
  const { sandbox, collect } = setup(t, [{ args: ['--version'], stdout: 'aws-cli/2.15.1 Python/3.11' }]);
  const result = await sandbox.run(SETUP, ['--profile=audit', '--region=eu-west-1']);
  assert.equal(result.code, 0, result.stderr);
  assert.ok(!/WARNING/.test(result.stdout));
  assert.equal((await collect('--services=ebs')).code, 0);
  assert.deepEqual(statuses(sandbox.findings('aws-inspector')), { 'CRY-05': 'pass' });
  assert.deepEqual(sandbox.lastRun().regions, ['eu-west-1']);
});

test('setup warns about an administrator, and leaves the config alone when credentials fail', async t => {
  const { sandbox } = setup(t, [{ args: ['--version'], stdout: 'aws-cli/2.15.1' }, { args: ['sts', 'get-caller-identity'], responses: [
    { json: { Account: ACCOUNT, Arn: `arn:aws:iam::${ACCOUNT}:root` } },
    { code: 255, stderr: 'Unable to locate credentials' },
  ] }]);
  assert.match((await sandbox.run(SETUP, ['--region=us-east-1'])).stdout, /WARNING/);
  const before = sandbox.read(CONFIG);
  const { code, stderr } = await sandbox.run(SETUP, ['--region=eu-west-1']);
  assert.equal(code, 2);
  assert.match(stderr, /Unable to locate credentials/);
  assert.equal(sandbox.read(CONFIG), before);
});

test('status tells apart not configured, expired, never run, fresh and stale', async t => {
  const { sandbox, collect } = setup(t, [{ args: ['--version'], stdout: 'aws-cli/2.15.1' }]);
  const status = async () => { const { code, stdout } = await sandbox.run(STATUS); return [code, stdout.match(/status: +(.*)/)[1]]; };
  assert.deepEqual(await status(), [0, 'ready (no runs yet)']);
  await collect();
  assert.deepEqual(await status(), [0, 'ready']);

  const [file] = sandbox.files('~/.cache/claude-grc/findings/aws-inspector');
  const old = new Date(Date.now() - 8 * 86_400_000);
  fs.utimesSync(sandbox.path(`~/.cache/claude-grc/findings/aws-inspector/${file}`), old, old);
  assert.deepEqual(await status(), [0, 'stale']);

  sandbox.stubCommand('aws', [{ args: ['--version'], stdout: 'aws-cli/2.15.1' }, { args: ['sts'], code: 255, stderr: 'ExpiredToken' }]);
  assert.deepEqual(await status(), [2, 'credentials-expired']);
  assert.match((await createSandbox(t).run(STATUS)).stdout, /not-configured/);
});
