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

// Builds a script for made-up commands and runs it against a fake cloud CLI.
async function collect(t, commands, routes, { provider = 'aws', env, control = {}, setup } = {}) {
  const sandbox = createSandbox(t);
  if (provider === 'azure') sandbox.stubCommand('az', [{ args: ['account', 'show', '--query', 'id'], stdout: 'sub-1\n' }, { args: ['account', 'show'], stdout: 'Example\tsub-1\tauditor\n' }, ...routes]);
  else sandbox.stubCommand('aws', [...SIGNED_IN, ...routes]);
  setup?.(sandbox);
  const { script } = await buildEvidenceScript({ title: 'Test', provider, controls: [{ id: 'XX-1', title: 'Title', commands, ...control }] });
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

test('every version of the AWS CLI reads the Region that the report names', async t => {
  const commands = [{ cmd: 'echo "$AWS_REGION $AWS_DEFAULT_REGION"', description: 'Show both variables' }];
  for (const [env, region] of [[{ AWS_REGION: 'eu-west-1' }, 'eu-west-1'], [{ AWS_DEFAULT_REGION: 'eu-west-2' }, 'eu-west-2'], [{ AWS_REGION: 'eu-west-1', AWS_DEFAULT_REGION: 'eu-west-2' }, 'eu-west-1'], [{}, 'eu-central-1']]) {
    const { stdout } = await collect(t, commands, [], { env });
    assert.ok(stdout.includes(`Region: ${region}. `) && stdout.includes(`\n${region} ${region}\n`), stdout);
  }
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

test('a call that AWS does not support is a failure, not a setting that is missing', async t => {
  const { code, stdout } = await collect(t, [{ cmd: 'aws cloudtrail describe-trails', description: 'List trails' }], [
    { args: ['describe-trails'], code: 254, stderr: 'An error occurred (UnsupportedOperationException) when calling the DescribeTrails operation: not supported\n' },
  ]);
  assert.equal(code, 1);
  assert.match(stdout, /INCOMPLETE: aws cloudtrail describe-trails failed with exit status 254: .*UnsupportedOperationException/);
  assert.doesNotMatch(stdout, /NOT CONFIGURED/);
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

test('a filter that fails in the middle of a pipe is reported', async t => {
  const { code, stdout } = await collect(t, [{ cmd: "aws iam list-users | jq '.Users[].UserName' | sort", description: 'List users' }], [{ args: ['list-users'], json: {} }]);
  assert.equal(code, 1);
  assert.match(stdout, /INCOMPLETE: jq failed with exit status 5: jq: error.*Cannot iterate over null/);
  assert.doesNotMatch(stdout, /NONE FOUND/);
});

test('finding nothing is an answer, and a last command that fails is not', async t => {
  const routes = [{ args: ['list-users'], stdout: 'ana\n' }];
  const none = await collect(t, [{ cmd: 'aws iam list-users | grep root', description: 'Find root' }], routes);
  assert.equal(none.code, 0);
  assert.match(none.stdout, /NONE FOUND/);
  const failed = await collect(t, [{ cmd: "aws iam list-users | awk 'END { exit 2 }'", description: 'Find root' }], routes);
  assert.equal(failed.code, 1);
  assert.match(failed.stdout, /INCOMPLETE: the check failed with exit status 2/);
});

test('a list with more pages is incomplete, unless the report says where the command stops', async t => {
  const routes = [{ args: ['list-licenses'], stdout: '{\n    "Licenses": [],\n    "NextToken": "abc"\n}\n' }];
  const all = await collect(t, [{ cmd: 'aws license-manager list-licenses', description: 'List licenses' }], routes);
  assert.equal(all.code, 1);
  assert.match(all.stdout, /INCOMPLETE: the list has more pages/);
  const some = await collect(t, [{ cmd: 'aws license-manager list-licenses --max-results 5', description: 'List licenses' }], routes);
  assert.equal(some.code, 0);
  assert.match(some.stdout, />> List licenses\n {3}Result limit: 5\. There can be more\.\n/);
  const newest = await buildEvidenceScript({ title: 'Test', provider: 'gcp', controls: [{ id: 'XX-1', commands: [{ cmd: 'gcloud artifacts docker images list us-docker.pkg.dev/p/r --show-occurrences-from=20', description: 'List images' }] }] });
  assert.match(newest.script, /^run_check 'List images' '20' /m);
});

test('graph_list reads every page of a Microsoft Graph list', async t => {
  const next = 'https://graph.microsoft.com/v1.0/users?$top=2&$skiptoken=abc';
  const { sandbox, code, stdout } = await collect(t, [{ cmd: `graph_list "https://graph.microsoft.com/v1.0/users?\\$top=2" 'value[].{Name:displayName}'`, description: 'List users' }], [
    { args: ['--uri', next], json: { rows: [{ Name: 'Cy' }], next: null } },
    { args: ['--uri', 'https://graph.microsoft.com/v1.0/users?$top=2'], json: { rows: [{ Name: 'Ana' }, { Name: 'Bo' }], next } },
  ], { provider: 'azure' });
  assert.match(stdout, />> List users\n\{"Name":"Ana"\}\n\{"Name":"Bo"\}\n\{"Name":"Cy"\}\n\n/);
  assert.equal(code, 0);
  const calls = sandbox.calls('az').filter(call => call.args[0] === 'rest');
  assert.equal(calls.length, 2);
  for (const { args } of calls) {
    assert.equal(args[args.indexOf('--method') + 1], 'GET');
    assert.equal(args[args.indexOf('--query') + 1], '{rows: value[].{Name:displayName}, next: "@odata.nextLink"}');
  }
});

test('a Microsoft Graph page that is refused makes the check incomplete', async t => {
  const { code, stdout } = await collect(t, [{ cmd: "graph_list https://graph.microsoft.com/v1.0/users 'value[].id'", description: 'List users' }], [
    { args: ['--uri', 'https://graph.microsoft.com/v1.0/users'], json: { rows: ['1'], next: 'https://graph.microsoft.com/page2' } },
    { args: ['--uri', 'https://graph.microsoft.com/page2'], code: 1, stderr: 'ERROR: Forbidden\n' },
  ], { provider: 'azure' });
  assert.equal(code, 1);
  assert.match(stdout, />> List users\n"1"\nINCOMPLETE: az rest --method failed with exit status 1: ERROR: Forbidden/);
});

test('resource_graph reads every page of a query on this subscription', async t => {
  const page = (ids, skip_token, total_records) => ({ json: { count: ids.length, data: ids.map(id => ({ id })), skip_token, total_records } });
  const commands = [{ cmd: 'resource_graph "resources | project id"', description: 'List resources' }];
  const { sandbox, code, stdout } = await collect(t, commands, [
    { args: ['--skip-token', 'abc'], ...page(['c'], null, 3) },
    { args: ['graph', 'query', '-q', 'resources | project id', '--subscriptions', 'sub-1'], ...page(['a', 'b'], 'abc', 3) },
  ], { provider: 'azure' });
  assert.equal(code, 0);
  assert.match(stdout, />> List resources\n\{"id":"a"\}\n\{"id":"b"\}\n\{"id":"c"\}\n\n/);
  assert.deepEqual(sandbox.unexpectedCalls(), []);
  // Azure gives no token for the next page when a query does not project `id`.
  const cut = await collect(t, commands, [{ args: ['graph', 'query'], ...page(['a', 'b'], null, 3) }], { provider: 'azure' });
  assert.equal(cut.code, 1);
  assert.match(cut.stdout, /INCOMPLETE: the query returned 2 of 3 rows/);
});

test('object_tags prints the tags of the objects, not of the bucket', async t => {
  const { sandbox, code, stdout } = await collect(t, [{ cmd: 'object_tags "$BUCKET" 5', for_each: 'bucket', description: 'Check tags' }], [
    BUCKETS,
    { args: ['list-objects-v2', '--bucket', 'logs', '--max-items', '5'], json: null },
    { args: ['list-objects-v2', '--bucket', 'data', '--max-items', '5'], json: ['my plan.pdf', 'None'] },
    { args: ['get-object-tagging', '--bucket', 'data', '--key', 'my plan.pdf'], stdout: 'ECCN\t9E001\nOwner\tana\n' },
    { args: ['get-object-tagging', '--bucket', 'data', '--key', 'None'], stdout: '' },
  ]);
  assert.equal(code, 0);
  assert.match(stdout, />> Check tags\n {3}Result limit: 5\. There can be more\.\n-- BUCKET: logs\nNONE FOUND: [^\n]*\n-- BUCKET: data\nmy plan\.pdf\tECCN\t9E001\nmy plan\.pdf\tOwner\tana\nNone\tNO TAGS\n/);
  assert.deepEqual(sandbox.unexpectedCalls(), []);
});

test('a reader that stops early is not a failure', async t => {
  const { code, stdout } = await collect(t, [{ cmd: 'aws iam list-users | head -n 1', description: 'First user' }], [], {
    setup: sandbox => fs.writeFileSync(path.join(sandbox.bin, 'aws'), '#!/bin/bash\ncase "$*" in *get-caller-identity*|configure*) echo x; exit;; esac\nfor ((i = 0; i < 100000; i++)); do echo "user $i" || exit 1; done\n', { mode: 0o755 }),
  });
  assert.match(stdout, />> First user\n {3}Result limit: 1\. There can be more\.\nuser 0\n\n/);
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

test('a value that names nothing is a failure, not a missing setting', async t => {
  const { code, stdout } = await collect(t, [{ cmd: 'aws dynamodb describe-table --table-name "$TRAINING_TABLE"', needs: ['TRAINING_TABLE'], description: 'Check records' }], [
    { args: ['describe-table'], code: 254, stderr: 'An error occurred (ResourceNotFoundException) when calling the DescribeTable operation: not found\n' },
  ], { env: { TRAINING_TABLE: 'typo' } });
  assert.equal(code, 1);
  assert.match(stdout, /INCOMPLETE: check the value of TRAINING_TABLE: ResourceNotFoundException/);
});

test('credential_report waits until AWS has built the report', async t => {
  const { sandbox, code, stdout } = await collect(t, [{ cmd: "credential_report | cut -d ',' -f 1,8", description: 'Check MFA' }], [
    { args: ['generate-credential-report'], responses: [{ stdout: 'STARTED\n' }, { stdout: 'INPROGRESS\n' }, { stdout: 'COMPLETE\n' }] },
    { args: ['get-credential-report'], stdout: `${Buffer.from('ana,b,c,d,e,f,g,true\n').toString('base64')}\n` },
  ], { setup: sandbox => sandbox.stubCommand('sleep', [{ args: ['2'] }]) });
  assert.equal(code, 0);
  assert.match(stdout, />> Check MFA\nana,true\n/);
  assert.equal(sandbox.calls('sleep').length, 2);
});

test('a credential report that cannot be decoded makes the check incomplete', async t => {
  const { code, stdout } = await collect(t, [{ cmd: "credential_report | cut -d ',' -f 1,8", description: 'Check MFA' }], [
    { args: ['generate-credential-report'], stdout: 'COMPLETE\n' },
    { args: ['get-credential-report'], stdout: 'not base64!\n' },
  ]);
  assert.equal(code, 1);
  assert.match(stdout, /INCOMPLETE: base64 failed with exit status \d+/);
});

test('metadata_items shows settings and hides everything else', async t => {
  const items = [{ key: 'enable-oslogin', value: 'TRUE' }, { key: 'startup-script', value: 'export TOKEN=hunter2' }, { key: 'kube-env', value: 'hunter2' }];
  for (const answer of [{ metadata: { items } }, { commonInstanceMetadata: { items } }]) {
    const { code, stdout } = await collect(t, [{ cmd: 'aws fake | metadata_items', description: 'Check metadata' }], [{ args: ['fake'], json: answer }]);
    assert.equal(code, 0);
    assert.match(stdout, /\{"key":"enable-oslogin","value":"TRUE"\}\n\{"key":"startup-script","value":"not shown"\}\n\{"key":"kube-env","value":"not shown"\}\n/);
    assert.doesNotMatch(stdout, /hunter2/);
  }
  const empty = await collect(t, [{ cmd: 'aws fake | metadata_items', description: 'Check metadata' }], [{ args: ['fake'], json: { name: 'vm' } }]);
  assert.match(empty.stdout, /NONE FOUND/);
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

for (const [description, provider, topic] of [
  ['MFA for all root users', 'aws', 'Multi-factor authentication'],
  ['All S3 buckets encrypted', 'aws', 'S3 bucket encryption'],
  ['Database encryption at rest', 'aws', 'Database encryption'],
  ['encryption at rest', 'aws', 'S3 bucket encryption, Database encryption'],
  ['Security groups restrict access', 'aws', 'Security groups and network ACLs'],
  ['Role-based access controls', 'azure', 'Role-based access control'],
  ['Azure Key Vault secrets', 'azure', 'Key vaults'],
  ['IAM bindings audit', 'gcp', 'IAM bindings and service accounts'],
  ['RBAC roles configured', 'kubernetes', 'RBAC roles and bindings'],
]) {
  test(`the description "${description}" gives the ${provider} commands for: ${topic}`, async t => {
    const sandbox = createSandbox(t);
    const { code, stdout, stderr } = await sandbox.run(SCRIPT, [description, provider]);
    assert.equal(code, 0, stderr);
    assert.ok(stdout.includes(`Control: ${description}\nTopic: ${topic}\nProvider: ${provider}\n`), stdout);
    const [file, ...others] = sandbox.files();
    assert.deepEqual(others, []);
    const script = sandbox.read(file);
    assert.deepEqual([...script.matchAll(/^echo '=== Topic: (.*) ==='$/gm)].map(m => m[1]).join(', '), topic);
    assert.match(script, /^run_check /m);
  });
}

test('a topic that no command can read says how to collect it by hand, next to the commands of the others', async t => {
  const sandbox = createSandbox(t);
  sandbox.stubCommand('gcloud', [{ args: [], stdout: 'example\n' }]);
  const { code, stdout } = await sandbox.run(SCRIPT, ['MFA and KMS', 'gcp']);
  assert.equal(code, 0);
  assert.match(stdout, /^Topic: 2-Step Verification, Cloud KMS keys$/m);
  assert.match(stdout, /collect it by hand:\n {2}2-Step Verification: gcloud cannot read .*Google Admin console/);

  const report = await sandbox.run(path.join(sandbox.work, sandbox.files()[0]));
  assert.equal(report.code, 0);
  assert.match(report.stdout, /=== Topic: 2-Step Verification ===\nBY HAND: gcloud cannot read .*Google Admin console/);
  assert.match(report.stdout, /=== Topic: Cloud KMS keys ===\n\n?>> /);
});

test('/loop:evidence-sweep decides on words that the report uses', async t => {
  const [, complete, byHand] = /last lines of the report say "([^"]+)", and no line of the report starts with "([^"]+)"/
    .exec(fs.readFileSync(new URL('../../plugins/workflows/loop/skills/evidence-sweep/SKILL.md', import.meta.url), 'utf8'));
  const command = { cmd: 'aws s3api list-buckets', description: 'List buckets' };
  const lastLines = ({ stdout }) => stdout.trimEnd().split('\n').slice(-3).join('\n');

  const done = await collect(t, [command], [BUCKETS]);
  assert.equal(done.code, 0);
  assert.ok(lastLines(done).includes(complete));
  const skipped = await collect(t, [{ ...command, needs: ['TRAINING_BUCKET'] }], [BUCKETS]);
  assert.equal(skipped.code, 0);
  assert.ok(!lastLines(skipped).includes(complete));
  const manual = await collect(t, [command], [BUCKETS], { control: { manual: "Export the owner's list" } });
  assert.ok(manual.stdout.includes(`\n${byHand}: Export the owner's list\n`));
  assert.ok(!done.stdout.includes(byHand));
});

// A script that checks nothing must not look like evidence.
for (const [args, message] of [
  [['CC-6'], /No aws commands fit "CC-6"\. Use a control ID such as AC-2, or name one of these topics: Multi-factor authentication, S3 bucket encryption, /],
  [['Visitors sign in at reception', 'azure'], /No azure commands fit/],
  [['2-step verification', 'gcp'], /gcloud cannot read 2-Step Verification[^]*Google Admin console/],
  [['MFA for all root users', 'aws', 'python'], /only available as a bash script, not python/],
  [['MFA for all root users', './evidence'], /Unknown cloud provider: \.\/evidence/],
]) {
  test(`collect-evidence ${args.join(' ')} is an error, not an empty script`, async t => {
    const sandbox = createSandbox(t);
    const { code, stderr } = await sandbox.run(SCRIPT, args);
    assert.equal(code, 1);
    assert.match(stderr, message);
    assert.deepEqual(sandbox.files(), []);
  });
}

test('a description is text in the script, never a command', async t => {
  const sandbox = createSandbox(t);
  sandbox.stubCommand('aws', SIGNED_IN);
  const description = 'MFA "$(touch pwned)" `touch pwned`\ntouch pwned';
  assert.equal((await sandbox.run(SCRIPT, [description])).code, 0);
  const [file] = sandbox.files();
  const { stdout } = await sandbox.run(path.join(sandbox.work, file));
  assert.ok(stdout.includes('MFA "$(touch pwned)" `touch pwned` touch pwned evidence collection'));
  assert.deepEqual(sandbox.files(), [file]);
});
