import assert from 'node:assert/strict';
import test from 'node:test';
import { createSandbox } from '../helpers/sandbox.mjs';

const SCRIPT = 'plugins/personas/engineer/scripts/map-control.js';

async function map(t, file, content, framework) {
  const sandbox = createSandbox(t);
  sandbox.write(file, content);
  return { sandbox, ...await sandbox.run(SCRIPT, [file, ...(framework ? [framework] : [])]) };
}

test('matching lines are listed as evidence to review, with their line numbers', async t => {
  const { sandbox, code, stdout } = await map(t, 'iac/db.tf', 'resource "aws_db_instance" "db" {\n  storage_encrypted = true\n}\n', 'NIST80053');
  assert.equal(code, 0);
  assert.match(stdout, /## SC-28: /);
  assert.match(stdout, /`iac\/db\.tf:2` - storage_encrypted = true/);
  assert.ok(stdout.includes(sandbox.read('iac/db_compliance_report.md').trim()), 'the saved report is the printed one');
});

test('a security group open to the internet is never called satisfied', async t => {
  const { stdout } = await map(t, 'sg.tf', 'resource "aws_security_group" "open" {\n  ingress { cidr_blocks = ["0.0.0.0/0"] }\n}\n');
  assert.match(stdout, /review needed/);
  assert.doesNotMatch(stdout, /satisfied/i);
});

test('attaching AdministratorAccess is a violation', async t => {
  const { stdout } = await map(t, 'iam.tf', 'policy_arn = "arn:aws:iam::aws:policy/AdministratorAccess"\n', 'nist800-53');
  assert.match(stdout, /## AC-6: [^]*Status:\*\* ⚠️ Violation/);
  assert.match(stdout, /Violations: 1/);
});

test('commented-out settings are not evidence', async t => {
  const terraform = await map(t, 'a.tf', '# storage_encrypted = true\n  // encrypted = true\n/* kms_key_id = "k" */\n/*\nresource "aws_iam_role" "r" {}\n"AdministratorAccess"\n*/\nname = "n" # vpc_id\n');
  assert.match(terraform.stdout, /Mappings found: 0/);
  const kubernetes = await map(t, 'a.yaml', 'kind: Pod\n# serviceAccountName: api\nspec: {} # runAsNonRoot: true\n', 'nist800-53');
  assert.match(kubernetes.stdout, /Mappings found: 0/);
});

test('a setting after a block comment keeps its line number', async t => {
  const { stdout } = await map(t, 'a.tf', '/* storage\n   settings */\nstorage_encrypted = true # both "/*" and "#" are fine here\n', 'nist800-53');
  assert.match(stdout, /`a\.tf:3` - storage_encrypted = true/);
  assert.match(stdout, /Mappings found: 1/);
});

test('Kubernetes manifests are mapped', async t => {
  const { stdout } = await map(t, 'pod.yaml', 'kind: Pod\nspec:\n  serviceAccountName: api\n', 'ISO27001');
  assert.match(stdout, /## A\.5\.16: /);
});

for (const [name, file, content, framework, message] of [
  ['an unsupported framework', 'a.tf', '', 'HIPAA', /Unsupported framework: HIPAA/],
  ['a CloudFormation template', 'cfn.yaml', 'Resources: {}\n', 'SOC2', /not a Terraform file .* or a Kubernetes manifest/],
  ['any other file', 'main.py', '', 'SOC2', /not a Terraform file/],
]) {
  test(`${name} is an error, not an empty report`, async t => {
    const { sandbox, code, stderr } = await map(t, file, content, framework);
    assert.equal(code, 1);
    assert.match(stderr, message);
    assert.deepEqual(sandbox.files(), [file]);
  });
}
