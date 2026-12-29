import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { buildEvidenceScript } from '../../plugins/personas/engineer/src/evidence-script.js';
import { createSandbox } from '../helpers/sandbox.mjs';

const SCRIPT = 'plugins/personas/engineer/scripts/collect-evidence.js';
const SIGNED_IN = [
  { args: ['get-caller-identity'], stdout: '111122223333\tarn:aws:iam::111122223333:user/auditor\n' },
  { args: ['configure', 'get', 'region'], stdout: 'eu-central-1\n' },
];
const BUCKETS = { args: ['list-buckets'], stdout: 'logs\ndata\n' };
const denied = operation => ({ code: 254, stderr: `\nAn error occurred (AccessDenied) when calling the ${operation} operation: not allowed\n` });

// Builds a script for made-up commands and runs it against a fake AWS CLI.
async function collect(t, commands, routes, { env, control = {}, setup } = {}) {
  const sandbox = createSandbox(t);
  sandbox.stubCommand('aws', [...SIGNED_IN, ...routes]);
  setup?.(sandbox);
  const { script } = await buildEvidenceScript({ title: 'Test', provider: 'aws', controls: [{ id: 'XX-1', title: 'Title', commands, ...control }] });
  return { sandbox, script, ...await sandbox.run(sandbox.write('collect.sh', script), [], { env }) };
}

test('a command runs for every resource, and each result says what was found', async t => {
  const { sandbox, code, stdout } = await collect(t, [
    { cmd: 'aws s3api get-bucket-policy --bucket "$BUCKET"', for_each: 'bucket', description: 'Check policies', pass_criteria: 'No public access' },
  ], [
    BUCKETS,
    { args: ['--bucket', 'logs'], stdout: '{"Policy":"private"}\n' },
    { args: ['--bucket', 'data'], code: 254, stderr: 'An error occurred (NoSuchBucketPolicy) when calling the GetBucketPolicy operation: none\n' },
  ]);
  assert.equal(code, 0);
  assert.match(stdout, />> Check policies\n {3}Look for: No public access\n-- BUCKET: logs\n\{"Policy":"private"\}\n-- BUCKET: data\nNOT CONFIGURED: NoSuchBucketPolicy\n/);
  assert.match(stdout, /finished: 1 checks, 0 incomplete, 0 skipped/);
  assert.deepEqual(sandbox.unexpectedCalls(), []);
});

test('the report names the account and Region it covers', async t => {
  const { stdout } = await collect(t, [], []);
  assert.match(stdout, /AWS account and identity: 111122223333\tarn:aws:iam::111122223333:user\/auditor/);
  assert.match(stdout, /Region: eu-central-1\./);
});

test('one refused resource makes the check incomplete, and the others still run', async t => {
  const { code, stdout } = await collect(t, [
    { cmd: 'aws s3api get-bucket-policy --bucket "$BUCKET"', for_each: 'bucket', description: 'Check policies' },
  ], [BUCKETS, { args: ['--bucket', 'logs'], ...denied('GetBucketPolicy') }, { args: ['--bucket', 'data'], stdout: 'policy of data\n' }]);
  assert.equal(code, 1);
  assert.match(stdout, /-- BUCKET: logs\nINCOMPLETE: aws s3api get-bucket-policy failed with exit status 254: An error occurred \(AccessDenied\)/);
  assert.match(stdout, /-- BUCKET: data\npolicy of data\n/);
  assert.match(stdout, /finished: 1 checks, 1 incomplete, 0 skipped/);
});

test('nothing to check is different from a list that failed', async t => {
  const commands = [{ cmd: 'aws s3api get-bucket-policy --bucket "$BUCKET"', for_each: 'bucket', description: 'Check policies' }];
  // The AWS CLI prints None when a list is missing from its answer.
  for (const stdout of ['', 'None\n']) {
    const empty = await collect(t, commands, [{ args: ['list-buckets'], stdout }]);
    assert.equal(empty.code, 0);
    assert.match(empty.stdout, /NONE FOUND: there are no S3 buckets to check/);
  }
  const failed = await collect(t, commands, [{ args: ['list-buckets'], ...denied('ListBuckets') }]);
  assert.equal(failed.code, 1);
  assert.match(failed.stdout, /INCOMPLETE: could not list all S3 buckets\nINCOMPLETE: aws s3api list-buckets failed/);
  assert.doesNotMatch(failed.stdout, /NONE FOUND/);
});

test('a list is fetched once, however many commands use it', async t => {
  const { sandbox } = await collect(t, ['get-bucket-policy', 'get-bucket-acl'].map(operation => ({
    cmd: `aws s3api ${operation} --bucket "$BUCKET"`, for_each: 'bucket', description: operation,
  })), [BUCKETS, { args: ['s3api'], stdout: 'x\n' }]);
  assert.equal(sandbox.calls('aws').filter(call => call.args.includes('list-buckets')).length, 1);
  assert.equal(sandbox.calls('aws').filter(call => call.args.includes('--bucket')).length, 4);
});

for (const [where, cmd] of [
  ['a pipe', 'aws iam list-users | sort'],
  ['a loop', 'for i in 1 2; do aws iam list-users; done; echo done'],
  ['a substitution', 'echo "Users: $(aws iam list-users)"'],
  ['a command that hides its errors', 'aws iam list-users 2>/dev/null || echo "No users"'],
]) {
  test(`a failure inside ${where} is reported`, async t => {
    const { code, stdout } = await collect(t, [{ cmd, description: 'List users' }], [{ args: ['list-users'], ...denied('ListUsers') }]);
    assert.equal(code, 1);
    assert.match(stdout, /INCOMPLETE: aws iam list-users failed with exit status 254: .*AccessDenied/);
  });
}

test('a reader that stops early is not a failure', async t => {
  const { code, stdout } = await collect(t, [{ cmd: 'aws iam list-users | head -n 1', description: 'First user' }], [], {
    setup: sandbox => fs.writeFileSync(path.join(sandbox.bin, 'aws'), '#!/bin/bash\ncase "$*" in *get-caller-identity*|configure*) echo x; exit;; esac\nfor ((i = 0; i < 100000; i++)); do echo "user $i" || exit 1; done\n', { mode: 0o755 }),
  });
  assert.match(stdout, />> First user\nuser 0\n\n/);
  assert.equal(code, 0);
});

test('a command that returns nothing says so', async t => {
  const { stdout } = await collect(t, [{ cmd: 'aws iam list-users', description: 'List users' }], [{ args: ['list-users'], stdout: '' }]);
  assert.match(stdout, />> List users\nNONE FOUND: the command returned nothing/);
});

test('a check that needs a value only the user knows is skipped until it is set', async t => {
  const commands = [{ cmd: 'aws s3 ls "s3://$TRAINING_BUCKET/"', needs: ['TRAINING_BUCKET'], description: 'List records' }];
  const skipped = await collect(t, commands, []);
  assert.equal(skipped.code, 0);
  assert.match(skipped.stdout, /SKIPPED: set TRAINING_BUCKET and run this script again/);
  assert.match(skipped.stdout, /finished: 1 checks, 0 incomplete, 1 skipped/);
  assert.match(skipped.script, /^# {3}TRAINING_BUCKET: the bucket that holds your security training records$/m);
  const set = await collect(t, commands, [{ args: ['s3', 'ls', 's3://records/'], stdout: '2026.csv\n' }], { env: { TRAINING_BUCKET: 'records' } });
  assert.match(set.stdout, /2026\.csv/);
});

test('a command without an input or setting of that name cannot be built', async () => {
  const build = command => buildEvidenceScript({ title: 'Test', provider: 'aws', controls: [{ id: 'XX-1', commands: [{ cmd: 'true', description: 'x', ...command }] }] });
  await assert.rejects(build({ for_each: 'unicorn' }), /Unknown evidence input for aws: unicorn/);
  await assert.rejects(build({ needs: ['UNICORN'] }), /Unknown evidence setting: UNICORN/);
});

test('the hand-written script of a control runs as well as its commands', async t => {
  const { stdout } = await collect(t, [{ cmd: 'echo from the command', description: 'Command' }], [], { control: { evidence_script: '#!/bin/bash\necho from the script\nexit 0\n' } });
  assert.match(stdout, />> Overview for XX-1\nfrom the script\n/);
  assert.match(stdout, />> Command\nfrom the command\n/);
});

test('titles and descriptions are text, never commands', async t => {
  const text = `it's "$(touch pwned)" \`touch pwned\` $HOME`;
  const { sandbox, code, stdout } = await collect(t, [{ cmd: 'echo ok', description: text, pass_criteria: text }], [], { control: { title: `${text}\ntouch pwned` } });
  assert.equal(code, 0);
  assert.ok(stdout.includes(`>> ${text}\n   Look for: ${text}\nok\n`));
  assert.ok(stdout.includes(`=== XX-1: ${text} touch pwned ===`));
  assert.deepEqual(sandbox.files(), ['collect.sh']);
});

test('the script leaves no temporary files behind', async t => {
  const { sandbox } = await collect(t, [{ cmd: 'aws iam list-users', description: 'List users' }], [{ args: ['list-users'], ...denied('ListUsers') }], {
    env: { TMPDIR: '.' },
  });
  assert.deepEqual(sandbox.files(), ['collect.sh']);
  assert.deepEqual(fs.readdirSync(sandbox.work), ['collect.sh']);
});

// Without these the report would be a long list of failures, or evidence of the wrong account.
for (const [name, provider, routes, message] of [
  ['AWS sign-in', 'aws', [{ args: ['get-caller-identity'], code: 253, stderr: 'Unable to locate credentials\n' }], /Unable to locate credentials[^]*Sign in to AWS first/],
  ['an AWS Region', 'aws', [SIGNED_IN[0], { args: ['configure', 'get', 'region'], code: 1 }], /Set AWS_REGION/],
  ['Azure sign-in', 'azure', [{ args: ['account', 'show'], code: 1, stderr: "Please run 'az login'\n" }], /Sign in to Azure first/],
  ['a Google Cloud project', 'gcp', [{ args: ['get-value', 'project'], stdout: '', stderr: '(unset)\n' }], /Choose a project first/],
  ['Google Cloud sign-in', 'gcp', [{ args: ['get-value', 'project'], stdout: 'p\n' }, { args: ['projects', 'describe', 'p'], code: 1 }], /Sign in to Google Cloud first/],
  ['a Kubernetes cluster', 'kubernetes', [{ args: ['get', '--raw', '/version'], code: 1, stderr: 'connection refused\n' }], /connection refused[^]*Connect kubectl to a cluster first/],
]) {
  test(`the script stops without ${name}`, async t => {
    const sandbox = createSandbox(t);
    sandbox.stubCommand({ aws: 'aws', azure: 'az', gcp: 'gcloud', kubernetes: 'kubectl' }[provider], routes);
    const { script } = await buildEvidenceScript({ title: 'Test', provider, controls: [{ id: 'XX-1', commands: [{ cmd: 'echo ran', description: 'x' }] }] });
    const { code, stdout, stderr } = await sandbox.run(sandbox.write('collect.sh', script));
    assert.equal(code, 2);
    assert.match(stderr, message);
    assert.doesNotMatch(stdout, /ran/);
  });
}

test('the script stops when a program it calls is not installed', async t => {
  const sandbox = createSandbox(t);
  const { script } = await buildEvidenceScript({ title: 'Test', provider: 'aws', controls: [{ id: 'XX-1', commands: [{ cmd: "aws iam list-users | jq '.Users'", description: 'x' }] }] });
  // A PATH with nothing but what the script needs before it looks for the CLIs.
  for (const name of ['bash', 'mktemp', 'rm', 'date']) {
    const found = ['/usr/bin', '/bin'].map(dir => path.join(dir, name)).find(file => fs.existsSync(file));
    fs.symlinkSync(found, path.join(sandbox.bin, name));
  }
  const { code, stderr } = await sandbox.run(sandbox.write('collect.sh', script), [], { env: { PATH: sandbox.bin } });
  assert.equal(code, 2);
  assert.match(stderr, /Install these programs first: aws jq/);
});

for (const [target, provider, expected] of [
  ['AC-2', 'aws', /Control: AC-2 Account Management\nProvider: aws/],
  ['ia-2(1)', 'aws', /Control: IA-2\(1\) /],
  ['KSI-IAM-APM', 'azure', /Control: KSI-IAM-APM .*\nProvider: azure/],
  ['EAR-3', 'gcp', /Control: EAR-3 .*\nProvider: gcp/],
  ['itar', 'aws', /Control: itar[^]*Controls with commands: 7 of 7/],
  ['fedramp-low', 'AZURE', /Control: fedramp-low\nProvider: azure[^]*Controls with commands: \d+ of 155/],
]) {
  test(`collect-evidence ${target} ${provider} writes one script that can be run`, async t => {
    const sandbox = createSandbox(t);
    const { code, stdout, stderr } = await sandbox.run(SCRIPT, [target, provider]);
    assert.equal(code, 0, stderr);
    assert.match(stdout, expected);
    const [file, ...others] = sandbox.files();
    assert.deepEqual(others, []);
    assert.match(file, /^evidence_\d+\.sh$/);
    assert.ok(stdout.includes(file));
    assert.equal(sandbox.mode(file) & 0o700, 0o700);
    assert.match(sandbox.read(file), /^#!\/bin\/bash\n[^]*\nfinish\n$/);
  });
}

test('collect-evidence lists the values only the user knows', async t => {
  const sandbox = createSandbox(t);
  const { stdout } = await sandbox.run(SCRIPT, ['AT-4', 'aws']);
  assert.match(stdout, /skipped until you set it:\n {2}TRAINING_BUCKET: the bucket .*\n {2}TRAINING_TABLE: /);
});

test('the script for a control list names the controls it has no commands for', async t => {
  const sandbox = createSandbox(t);
  await sandbox.run(SCRIPT, ['fedramp-low', 'kubernetes']);
  const script = sandbox.read(sandbox.files()[0]);
  const covered = [...script.matchAll(/^echo '=== ([A-Z]{2}-\d+(?:\(\d+\))?): /gm)].map(m => m[1]);
  const [, count, manual] = /No Kubernetes commands for these (\d+) controls[^]*?\necho '([^']+)'/.exec(script);
  assert.equal(manual.split(', ').length, Number(count));
  assert.equal(new Set([...covered, ...manual.split(', ')]).size, 155);
});

for (const [args, message] of [
  [['AC-2', 'aws', 'python'], /only available as a bash script, not python/],
  [['AC-2', 'oracle'], /Unknown cloud provider: oracle\. Must be one of: aws, azure, gcp, kubernetes/],
  [['AC-2(1)'], /no commands for NIST 800-53 AC-2\(1\)\. Check the ID, or collect/],
  [['KSI-XXX-YYY'], /KSI not found/],
  [['EAR-99'], /Control not found: EAR-99\. EAR has: EAR-1, /],
  [['itar', 'kubernetes'], /ITAR has no evidence commands for kubernetes/],
  [['IRAP-GOV-2', 'azure'], /IRAP-GOV-2 has no evidence commands for azure\. It has them for: aws/],
]) {
  test(`collect-evidence ${args.join(' ')} is an error and writes nothing`, async t => {
    const sandbox = createSandbox(t);
    const { code, stderr } = await sandbox.run(SCRIPT, args);
    assert.equal(code, 1);
    assert.match(stderr, message);
    assert.deepEqual(sandbox.files(), []);
  });
}

// "CC-6" looks like a control ID but no NIST family is called CC.
for (const [description, format, extension] of [['MFA for all root users', [], 'py'], ['All S3 buckets encrypted', ['aws', 'bash'], 'sh'], ['CC-6', ['aws'], 'py']]) {
  test(`the description "${description}" still gives a ${extension} template with instructions`, async t => {
    const sandbox = createSandbox(t);
    const { code, stdout } = await sandbox.run(SCRIPT, [description, ...format]);
    assert.equal(code, 0);
    assert.match(stdout, /Next steps:/);
    const files = sandbox.files();
    assert.equal(files.length, 2);
    assert.ok(files.some(file => file.endsWith(`.${extension}`)));
    assert.ok(files.some(file => file.endsWith('_instructions.md')));
  });
}
