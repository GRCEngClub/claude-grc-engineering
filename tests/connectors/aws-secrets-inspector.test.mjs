import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { createSandbox, evaluation, statuses } from '../helpers/sandbox.mjs';

const COLLECT = 'plugins/connectors/aws-secrets-inspector/scripts/collect.js';
const SETUP = 'plugins/connectors/aws-secrets-inspector/scripts/setup.sh';
const STATUS = 'plugins/connectors/aws-secrets-inspector/scripts/status.sh';
const CONFIG = '~/.config/claude-grc/connectors/aws-secrets-inspector.yaml';
const SECRETS = '~/.config/claude-grc/secrets';
const ACCOUNT = '111122223333';
const ARN = `arn:aws:secretsmanager:us-east-1:${ACCOUNT}:secret:prod-db-AbCdEf`;
const VALUE = 's3cr3t-Pa55word"with\nnewline';

const daysAgo = days => new Date(Date.now() - days * 86_400_000);
const identity = (account = ACCOUNT) => ({ args: ['sts', 'get-caller-identity'], json: { Account: account, Arn: `arn:aws:iam::${account}:role/SecurityAudit` } });
const describe = (over = {}) => ({ args: ['secretsmanager', 'describe-secret'], json: {
  ARN, Name: 'prod-db', RotationEnabled: true, RotationRules: { AutomaticallyAfterDays: 30 },
  KmsKeyId: `arn:aws:kms:us-east-1:${ACCOUNT}:key/0000-1111`, LastAccessedDate: daysAgo(3).toISOString(), LastRotatedDate: daysAgo(10).toISOString(), ...over,
} });
const policy = document => ({ args: ['secretsmanager', 'get-resource-policy'], json: { ARN, ...(document === undefined ? {} : { ResourcePolicy: typeof document === 'string' ? document : JSON.stringify(document) }) } });
const allow = statement => policy({ Version: '2012-10-17', Statement: [{ Effect: 'Allow', Action: 'secretsmanager:GetSecretValue', Resource: '*', ...statement }] });
const secretValue = (over = {}) => ({ args: ['secretsmanager', 'get-secret-value'], json: { ARN, Name: 'prod-db', VersionId: 'v-1', VersionStages: ['AWSCURRENT'], CreatedDate: '2026-01-01T00:00:00Z', SecretString: VALUE, ...over } });
const failing = (args, message) => ({ args, code: 254, stderr: `An error occurred (${message}) when calling the operation: made up` });

const SECURE = [
  identity(),
  { args: ['secretsmanager', 'list-secrets'], json: { SecretList: [{ ARN, Name: 'prod-db' }] } },
  describe(),
  policy(),
  { args: ['--version'], stdout: 'aws-cli/2.15.1' },
];

function setup(t, overrides = []) {
  const sandbox = createSandbox(t);
  sandbox.write(CONFIG, `version: 1\nsource: aws-secrets-inspector\naccount_id: "${ACCOUNT}"\nprofile: ""\ndefault_region: "us-east-1"\ndefaults:\n  regions: ["us-east-1"]\n`);
  sandbox.stubCommand('aws', [...overrides, ...SECURE]);
  return {
    sandbox,
    collect: (...args) => sandbox.run(COLLECT, args),
    async findings(...args) {
      await sandbox.run(COLLECT, args);
      return sandbox.findings('aws-secrets-inspector');
    },
  };
}
// Rotation and the KMS key are both reported as CRY-09, told apart by their message.
const cry09 = (docs, about) => docs.flatMap(d => d.evaluations).find(e => e.control_id === 'CRY-09' && about.test(e.message));

test('a rotated, customer-key, private, recently used secret passes, and its value is never requested', async t => {
  const { sandbox, collect } = setup(t);
  const { code, stdout } = await collect('--quiet');
  assert.equal(code, 0);
  assert.equal(stdout, 'aws-secrets-inspector: 1 resources, 4 evaluations, 0 failing (0 critical, 0 high, 0 medium), 0 inconclusive.\n');
  assert.deepEqual(statuses(sandbox.findings('aws-secrets-inspector'), ARN), { 'CRY-09': 'pass', 'IAC-21': 'pass', 'IAC-15.3': 'pass' });
  assert.ok(!sandbox.calls('aws').some(call => /get-secret-value/.test(call.line)));
  assert.equal(sandbox.mode(`~/.cache/claude-grc/findings/aws-secrets-inspector/${sandbox.lastRun().run_id}.json`), 0o600);
});

test('a secret without rotation fails CRY-09 as high', async t => {
  const found = cry09(await setup(t, [describe({ RotationEnabled: undefined })]).findings(), /rotation/);
  assert.deepEqual([found.status, found.severity], ['fail', 'high']);
});

for (const [name, KmsKeyId] of [
  ['no key', undefined],
  ['the AWS managed key by alias', 'alias/aws/secretsmanager'],
  ['the AWS managed key by alias ARN', `arn:aws:kms:us-east-1:${ACCOUNT}:alias/aws/secretsmanager`],
]) {
  test(`${name} is not a customer-managed key`, async t => {
    const found = cry09(await setup(t, [describe({ KmsKeyId })]).findings(), /key/);
    assert.deepEqual([found.status, found.severity], ['fail', 'high']);
  });
}

for (const [name, answer, status] of [
  ['everyone reading the value', allow({ Principal: '*' }), 'fail'],
  ['everyone, written as an AWS principal', allow({ Principal: { AWS: ['*'] } }), 'fail'],
  ['everyone, through an action wildcard', allow({ Principal: '*', Action: 'secretsmanager:Get*' }), 'fail'],
  ['everyone overwriting the value', allow({ Principal: '*', Action: ['secretsmanager:PutSecretValue'] }), 'fail'],
  ['everyone, through NotAction', allow({ Principal: '*', Action: undefined, NotAction: 'secretsmanager:DeleteSecret' }), 'fail'],
  ['everyone except one role', allow({ NotPrincipal: { AWS: `arn:aws:iam::${ACCOUNT}:role/app` } }), 'fail'],
  ['one role', allow({ Principal: { AWS: `arn:aws:iam::${ACCOUNT}:role/app` } }), 'pass'],
  ['everyone in one organization', allow({ Principal: '*', Condition: { StringEquals: { 'aws:PrincipalOrgID': 'o-example' } } }), 'inconclusive'],
  ['an empty condition', allow({ Principal: '*', Condition: {} }), 'fail'],
  ['one limited and one open statement', policy({ Statement: [{ Effect: 'Allow', Principal: '*', Action: '*', Condition: { StringEquals: { 'aws:SourceVpce': 'vpce-1' } } }, { Effect: 'Allow', Principal: '*', Action: '*' }] }), 'fail'],
  ['a deny for everyone', policy({ Statement: { Effect: 'Deny', Principal: '*', Action: '*', Resource: '*' } }), 'pass'],
  ['a policy that is not JSON', policy('{"Statement": [{"Effect": "Allow", "Principal"'), 'inconclusive'],
  ['no permission to read the policy', failing(['secretsmanager', 'get-resource-policy'], 'AccessDeniedException'), 'inconclusive'],
  ['no policy, reported as an error', failing(['secretsmanager', 'get-resource-policy'], 'ResourcePolicyNotFoundException'), 'pass'],
]) {
  test(`resource policy: ${name} is ${status}`, async t => {
    const found = evaluation(await setup(t, [answer]).findings(), ARN, 'IAC-21');
    assert.equal(found.status, status);
    if (status === 'fail') assert.equal(found.severity, 'critical');
  });
}

for (const [name, LastAccessedDate, status] of [
  ['200 days ago', daysAgo(200).toISOString(), 'fail'],
  ['3 days ago', daysAgo(3).toISOString(), 'pass'],
  ['3 days ago, as the epoch seconds some CLI settings print', daysAgo(3).getTime() / 1000, 'pass'],
  ['never', undefined, 'inconclusive'],
]) {
  test(`last access ${name} is ${status}`, async t => {
    const found = evaluation(await setup(t, [describe({ LastAccessedDate })]).findings(), ARN, 'IAC-15.3');
    assert.equal(found.status, status);
    if (status === 'fail') assert.match(found.message, /not been accessed in 200 day/);
  });
}

test('a secret that cannot be described is inconclusive throughout', async t => {
  const docs = await setup(t, [failing(['secretsmanager', 'describe-secret'], 'AccessDeniedException')]).findings();
  assert.deepEqual(statuses(docs, ARN), { 'CRY-09': 'inconclusive', 'IAC-21': 'inconclusive', 'IAC-15.3': 'inconclusive' });
});

test('a region that cannot be listed makes the run partial, and a replica seen twice counts once', async t => {
  const { sandbox, collect } = setup(t, [failing(/list-secrets --region eu-west-1/, 'AccessDeniedException')]);
  const { code, stdout } = await collect('--regions=us-east-1,us-west-2,eu-west-1', '--quiet');
  assert.equal(code, 4);
  assert.match(stdout, /1 resources.*\n\(1 partial error/);
  assert.equal(sandbox.lastRun().errors, 1);
});

for (const [name, override, code, message] of [
  ['an expired session', { args: ['sts', 'get-caller-identity'], code: 255, stderr: 'Token has expired and refresh failed' }, 2, /did not resolve: Token has expired.*aws sso login/],
  ['throttling', failing(['secretsmanager', 'describe-secret'], 'ThrottlingException'), 3, /rate limited.*ThrottlingException/],
]) {
  test(`${name} stops the scan with exit ${code}`, async t => {
    const { sandbox, collect } = setup(t, [override]);
    const result = await collect();
    assert.equal(result.code, code);
    assert.match(result.stderr, message);
    assert.deepEqual(sandbox.findings('aws-secrets-inspector'), []);
  });
}

test('--profile labels findings with that profile\'s account, not the configured one', async t => {
  const [doc] = await setup(t, [identity('444455556666')]).findings('--profile=audit-target');
  assert.equal(doc.resource.account_id, '444455556666');
});

// Issue 327: the severity breakdown used to include evaluations that did not fail.
test('the summary and runs.log count only failing evaluations', async t => {
  const { sandbox, collect } = setup(t, [describe({ RotationEnabled: false }), failing(['secretsmanager', 'get-resource-policy'], 'AccessDeniedException')]);
  const { stdout } = await collect('--quiet');
  assert.equal(stdout, 'aws-secrets-inspector: 1 resources, 4 evaluations, 1 failing (0 critical, 1 high, 0 medium), 1 inconclusive.\n');
  const { counters, failing_severities: severities } = sandbox.lastRun();
  assert.deepEqual([counters.pass, counters.fail, counters.inconclusive, severities.high, severities.medium], [2, 1, 1, 1, 0]);
});

test('retrieve prints the value on stdout and nowhere else', async t => {
  const { sandbox, collect } = setup(t, [secretValue()]);
  const { code, stdout, stderr } = await collect('--retrieve=prod-db');
  assert.equal(code, 0);
  assert.equal(JSON.parse(stdout).secret_string, VALUE);
  assert.ok(!stderr.includes('s3cr3t'));
  assert.deepEqual(sandbox.files('~/'), ['.cache/claude-grc/runs.log', '.config/claude-grc/connectors/aws-secrets-inspector.yaml']);
  assert.ok(!sandbox.read('~/.cache/claude-grc/runs.log').includes('s3cr3t'));
  assert.ok(!sandbox.calls().some(call => call.line.includes('s3cr3t')));
  const { mode, secret_name, destination } = sandbox.lastRun();
  assert.deepEqual([mode, secret_name, destination], ['retrieve', 'prod-db', 'stdout']);
});

for (const [name, target] of [
  ['an unexpanded ~, which is what bash passes on', `${SECRETS}/app/prod-db`],
  ['an absolute path', null],
]) {
  test(`--write-to with ${name} writes an owner-only file and keeps the value off stdout`, async t => {
    const { sandbox, collect } = setup(t, [secretValue()]);
    const file = `${SECRETS}/app/prod-db`;
    const { code, stdout, stderr } = await collect('--retrieve=prod-db', `--write-to=${target ?? sandbox.path(file)}`);
    assert.equal(code, 0, stderr);
    assert.match(stdout, /^aws-secrets-inspector:retrieve wrote \d+ bytes to /);
    assert.ok(!(stdout + stderr + sandbox.read('~/.cache/claude-grc/runs.log')).includes('s3cr3t'));
    assert.equal(sandbox.readJson(file).secret_string, VALUE);
    assert.deepEqual([sandbox.mode(file), sandbox.mode(`${SECRETS}/app`), sandbox.mode(SECRETS)], [0o600, 0o700, 0o700]);
    assert.deepEqual(sandbox.files(), []);
  });
}

for (const [name, arg] of [
  ['a path elsewhere', () => '--write-to=/tmp/grc-never-written'],
  ['a ../ escape', s => `--write-to=${s.path(SECRETS)}/../stolen`],
  ['a relative path', () => '--write-to=prod-db'],
  ['a link that leads outside', s => {
    fs.mkdirSync(s.path(SECRETS), { recursive: true, mode: 0o700 });
    fs.symlinkSync(s.work, s.path(`${SECRETS}/link`));
    return `--write-to=${s.path(SECRETS)}/link/prod-db`;
  }],
  ['no path at all, as with an unset variable', () => '--write-to='],
]) {
  test(`--write-to with ${name} is refused without showing the value`, async t => {
    const { sandbox, collect } = setup(t, [secretValue()]);
    const { code, stdout, stderr } = await collect('--retrieve=prod-db', arg(sandbox));
    assert.equal(code, 2);
    assert.match(stderr, /--write-to/);
    assert.equal(stdout, '');
    assert.ok(!stderr.includes('s3cr3t'));
    assert.ok(!sandbox.files('~/').some(file => /prod-db|stolen/.test(file)) && !sandbox.files().length);
  });
}

test('retrieve asks for exactly the secret, version and region it was given', async t => {
  const { sandbox, collect } = setup(t, [secretValue()]);
  // "=" is a legal character in a secret name.
  await collect('--retrieve=app/key=v1', '--version-stage=AWSPREVIOUS', '--region=eu-west-1');
  assert.equal(sandbox.calls('aws')[0].line, 'aws secretsmanager get-secret-value --secret-id app/key=v1 --region eu-west-1 --output json --version-stage AWSPREVIOUS');
});

for (const [name, answer, code, message] of [
  ['a missing secret', failing(['secretsmanager', 'get-secret-value'], 'ResourceNotFoundException'), 6, /'prod-db' not found/],
  ['denied access', failing(['secretsmanager', 'get-secret-value'], 'AccessDeniedException'), 2, /AccessDeniedException/],
  ['expired credentials', failing(['secretsmanager', 'get-secret-value'], 'ExpiredTokenException'), 2, /auth failed/],
  ['throttling', failing(['secretsmanager', 'get-secret-value'], 'ThrottlingException'), 3, /rate limited/],
  ['output that is not JSON', { args: ['secretsmanager', 'get-secret-value'], stdout: `s3cr3t: ${VALUE}` }, 2, /did not return JSON/],
]) {
  test(`retrieve: ${name} exits ${code} and shows no value`, async t => {
    const result = await setup(t, [answer]).collect('--retrieve=prod-db');
    assert.equal(result.code, code);
    assert.match(result.stderr, message);
    assert.ok(!(result.stdout + result.stderr).includes('s3cr3t'));
  });
}

test('usage errors and a missing config are told apart', async t => {
  const { sandbox, collect } = setup(t);
  for (const args of [['--retrieve'], ['--retrieve=a', '--regions=us-east-1,us-east-2'], ['--nope']]) {
    assert.equal((await collect(...args)).code, 2, args.join(' '));
  }
  assert.deepEqual(sandbox.calls('aws'), []);
  for (const args of [[], ['--retrieve=prod-db']]) {
    const { code, stderr } = await createSandbox(t).run(COLLECT, args);
    assert.equal(code, 5);
    assert.match(stderr, /\/aws-secrets-inspector:setup/);
  }
});

test('setup creates an owner-only secrets directory and a config collect can use', async t => {
  const { sandbox, collect } = setup(t);
  fs.mkdirSync(sandbox.path(SECRETS), { recursive: true, mode: 0o755 });
  const result = await sandbox.run(SETUP, ['--region=eu-west-1']);
  assert.equal(result.code, 0, result.stderr);
  assert.equal(sandbox.mode(SECRETS), 0o700);
  assert.equal((await collect('--quiet')).code, 0);
  assert.deepEqual(sandbox.lastRun().regions, ['eu-west-1']);
});

test('status checks list access in the configured region', async t => {
  const { sandbox } = setup(t, [{ args: /list-secrets(?!.*--region us-east-1)/, code: 253, stderr: 'You must specify a region.' }]);
  assert.match((await sandbox.run(STATUS)).stdout, /list-secrets: +ok[^]*status: +ready \(no runs yet\)/);
  await sandbox.run(COLLECT);
  assert.match((await sandbox.run(STATUS)).stdout, /status: +ready\n[^]*cached: +1 resources, 4 evaluations/);
});

test('status says when listing is denied, credentials expired or nothing is configured', async t => {
  const denied = await setup(t, [failing(['secretsmanager', 'list-secrets'], 'AccessDeniedException')]).sandbox.run(STATUS);
  assert.match(denied.stdout, /list-secrets: +denied/);
  const expired = await setup(t, [{ args: ['sts'], code: 255, stderr: 'ExpiredToken' }]).sandbox.run(STATUS);
  assert.deepEqual([expired.code, /credentials-expired/.test(expired.stdout)], [2, true]);
  const missing = await createSandbox(t).run(STATUS);
  assert.deepEqual([missing.code, /not-configured/.test(missing.stdout)], [2, true]);
});
