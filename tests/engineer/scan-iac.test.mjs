import assert from 'node:assert/strict';
import test from 'node:test';
import { createSandbox } from '../helpers/sandbox.mjs';

const SCRIPT = 'plugins/personas/engineer/scripts/scan-iac.js';
const ALL = 'SOC2,PCI-DSS,NIST,ISO,GDPR';

// Writes `files` into ./iac and scans it. Returns the JSON report.
async function scan(t, files, { frameworks = 'SOC2,PCI-DSS,NIST', flags = [] } = {}) {
  const sandbox = createSandbox(t);
  for (const [name, content] of Object.entries(files)) sandbox.write(`iac/${name}`, content);
  const { code, stdout, stderr } = await sandbox.run(SCRIPT, ['iac', frameworks, 'json', ...flags]);
  assert.equal(code, 0, stderr);
  return { ...JSON.parse(stdout), sandbox, raw: stdout };
}

const checks = report => report.violations.map(v => v.check).sort();

const deployment = (container, spec = '') => `
apiVersion: apps/v1
kind: Deployment
metadata: { name: api }
spec:
  template:
    spec:
${spec}
      containers:
        - name: api
${container.split('\n').map(line => `          ${line}`).join('\n')}
`;

// ── What counts towards the score ───────────────────────────────────────────

test('an insecure Kubernetes Deployment fails instead of scoring 100%', async t => {
  const report = await scan(t, {
    'deploy.yaml': deployment(`image: nginx:latest
securityContext: { privileged: true, runAsUser: 0 }
env:
  - { name: DB_PASSWORD, value: hunter2 }`, '      hostNetwork: true'),
  });
  assert.equal(report.summary.compliancePercentage, 0);
  assert.deepEqual(checks(report), ['host-namespace', 'mutable-image-tag', 'plaintext-secret-env', 'privileged-container', 'run-as-root']);
  assert.equal(report.violations[0].check, 'privileged-container', 'the most severe finding comes first');
});

test('a hardened Deployment passes the controls that were checked, and only those', async t => {
  const { summary, violations, notEvaluated } = await scan(t, {
    'deploy.yaml': deployment(`image: registry.example.com/api@sha256:${'a'.repeat(64)}
securityContext: { runAsUser: 1000 }
env:
  - name: DB_PASSWORD
    valueFrom: { secretKeyRef: { name: db, key: password } }`),
  });
  assert.deepEqual(violations, []);
  assert.equal(summary.compliancePercentage, 100);
  assert.ok(summary.evaluated < summary.totalControls);
  assert.ok(notEvaluated.some(c => c.controlId === 'encryption_at_rest'), 'encryption was never looked at');
});

test('a directory with nothing to check has no score, not a perfect one', async t => {
  for (const files of [{ 'README.md': 'hello' }, { 'ns.yaml': 'apiVersion: v1\nkind: Namespace\nmetadata: { name: prod }\n' }]) {
    const report = await scan(t, files);
    assert.equal(report.summary.compliancePercentage, null);
    assert.equal(report.summary.evaluated, 0);
    assert.deepEqual(Object.values(report.complianceByFramework), [null, null, null]);
  }
});

test('resources no check covers are listed, not counted as compliant', async t => {
  const report = await scan(t, { 'main.tf': 'resource "aws_lambda_function" "a" {}\nresource "aws_lambda_function" "b" {}\n' });
  const [entry] = report.uncheckedResources;
  assert.deepEqual({ type: entry.type, count: entry.count }, { type: 'aws_lambda_function', count: 2 });
  assert.equal(report.resourcesChecked, 0);
});

test('one finding against a control mapped to three frameworks fails it in all three', async t => {
  const { complianceByFramework } = await scan(t, { 'main.tf': 'resource "aws_ebs_volume" "d" { size = 10 }' });
  assert.deepEqual(complianceByFramework, { SOC2: 0, 'PCI-DSS': 0, NIST: 0 });
});

// ── Formats and frameworks the scanner does not support ─────────────────────

test('unsupported templates are named as skipped and never scored', async t => {
  const report = await scan(t, {
    'cfn.yaml': 'AWSTemplateFormatVersion: "2010-09-09"\nResources:\n  B:\n    Type: AWS::S3::Bucket\n    Properties: { BucketName: !Sub "${AWS::StackName}-b" }\n',
    'no-version.yaml': 'Resources:\n  B:\n    Type: AWS::S3::Bucket\n    Properties: { BucketName: !Ref Name }\n',
    'tags.yaml': 'Resources:\n  B:\n    Type: AWS::S3::Bucket\n    Properties: { BucketName: !Select [0, !GetAZs ], Tags: !If [A, !GetAtt C.Arn, !Transform { Name: x }] }\n',
    'cfn.json': { Resources: { B: { Type: 'AWS::S3::Bucket' } } },
    'arm.json': { $schema: 'https://schema.management.azure.com/schemas/2019-04-01/deploymentTemplate.json#', resources: [] },
    'Pulumi.prod.yaml': 'config: {}\n',
    'broken.yaml': 'a: [1,\n',
    'broken.json': '{',
    'package.json': { name: 'app' },
  });
  assert.equal(report.summary.compliancePercentage, null);
  const reasons = Object.fromEntries(report.skippedFiles.map(f => [f.file.replace('iac/', ''), f.reason]));
  assert.equal(Object.keys(reasons).length, 9);
  for (const file of ['cfn.yaml', 'no-version.yaml', 'tags.yaml', 'cfn.json']) assert.match(reasons[file], /CloudFormation/);
  assert.match(reasons['arm.json'], /ARM/);
  assert.match(reasons['Pulumi.prod.yaml'], /Pulumi/);
  assert.match(reasons['broken.yaml'], /not valid YAML/);
  assert.match(reasons['broken.json'], /not valid JSON/);
  assert.match(reasons['package.json'], /not recognised/);
});

test('a CloudFormation template quoted in a Kubernetes file does not hide its workloads', async t => {
  const pod = 'apiVersion: v1\nkind: Pod\nmetadata: { name: p }\nspec: { containers: [{ name: c, image: "a:1", securityContext: { privileged: true } }] }\n';
  const template = 'AWSTemplateFormatVersion: "2010-09-09"\nResources:\n  B:\n    Type: AWS::S3::Bucket\n';
  const configMap = `apiVersion: v1\nkind: ConfigMap\nmetadata: { name: t }\ndata:\n  template.yaml: |\n${template.replace(/^(?=.)/gm, '    ')}`;
  const quoted = await scan(t, { 'k8s.yaml': `${configMap}---\n${pod}` });
  assert.deepEqual(quoted.violations.map(v => v.resource), ['Pod.p']);
  assert.deepEqual(quoted.skippedFiles, []);

  // A real template beside the workload is still named as skipped.
  const mixed = await scan(t, { 'k8s.yaml': `${template}---\n${pod}` });
  assert.deepEqual(mixed.violations.map(v => v.resource), ['Pod.p']);
  assert.match(mixed.skippedFiles[0].reason, /CloudFormation/);
});

test('a framework without checks is reported as such, whatever the resources do', async t => {
  const report = await scan(t, { 'main.tf': 'resource "aws_ebs_volume" "d" { encrypted = true }' }, { frameworks: 'HIPAA,SOC2' });
  assert.deepEqual(report.unmappedFrameworks, ['HIPAA']);
  assert.deepEqual(report.complianceByFramework, { HIPAA: null, SOC2: 1 });
});

test('common spellings of a framework reach its checks', async t => {
  const names = ['soc 2', 'SOC-2', 'PCI', 'pci-dss', 'NIST SP 800-53', 'nist800-53', 'NIST-800-53', 'ISO27001', 'ISO/IEC 27001', 'iso 27002', 'gdpr'];
  const report = await scan(t, { 'main.tf': 'resource "aws_s3_bucket" "b" {}' }, { frameworks: names.join(',') });
  assert.deepEqual(report.unmappedFrameworks, []);
});

test('other NIST and ISO publications are not mistaken for the supported ones', async t => {
  const names = ['NIST 800-171', 'NIST CSF', 'NIST AI RMF', 'ISO 42001'];
  const report = await scan(t, { 'main.tf': 'resource "aws_s3_bucket" "b" {}' }, { frameworks: names.join(',') });
  assert.deepEqual(report.unmappedFrameworks, names);
  assert.equal(report.summary.compliancePercentage, null);
});

// ── Terraform: storage ──────────────────────────────────────────────────────

const SECURE_BUCKET = `
resource "aws_s3_bucket" "b" { bucket = "b" }
resource "aws_s3_bucket_server_side_encryption_configuration" "b" {
  bucket = aws_s3_bucket.b.id
  rule {
    apply_server_side_encryption_by_default { sse_algorithm = "aws:kms" }
  }
}
resource "aws_s3_bucket_versioning" "b" {
  bucket = aws_s3_bucket.b.id
  versioning_configuration { status = "Enabled" }
}
`;
const ACCESS_BLOCK = `
resource "aws_s3_bucket_public_access_block" "b" {
  bucket                  = aws_s3_bucket.b.id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}
`;

test('a bucket protected by resources in another file of the module passes', async t => {
  const report = await scan(t, { 'bucket.tf': SECURE_BUCKET, 'access.tf': ACCESS_BLOCK });
  assert.deepEqual(report.violations, []);
});

test('protection that exists but is switched off is a finding', async t => {
  const report = await scan(t, {
    'main.tf': SECURE_BUCKET.replace('"Enabled"', '"Suspended"') + ACCESS_BLOCK.replace('restrict_public_buckets = true', 'restrict_public_buckets = false'),
  });
  assert.deepEqual(checks(report), ['public_access_block-disabled', 'versioning-disabled']);
});

test('protection of a different bucket does not count', async t => {
  const report = await scan(t, { 'main.tf': `${SECURE_BUCKET}${ACCESS_BLOCK}\nresource "aws_s3_bucket" "b_logs" {}` });
  assert.deepEqual([...new Set(report.violations.map(v => v.resource))], ['aws_s3_bucket.b_logs']);
  assert.equal(report.violations.length, 3);
});

test('a commented-out resource or setting is ignored', async t => {
  const report = await scan(t, {
    'main.tf': `
# resource "aws_ebs_volume" "old" { size = 1 }
/* resource "aws_ebs_volume" "older" { size = 1 } */
resource "aws_ebs_volume" "live" {
  size = 10
  # encrypted = true
}`,
  });
  assert.deepEqual(report.violations.map(v => [v.resource, v.check]), [['aws_ebs_volume.live', 'encrypted']]);
});

test('a setting given by a variable is unresolved, not a pass or a fixable failure', async t => {
  const report = await scan(t, { 'main.tf': 'resource "aws_rds_cluster" "db" { storage_encrypted = var.encrypt }' });
  assert.deepEqual(report.violations.map(v => [v.check, v.autoFixable]), [['storage_encrypted-unresolved', false]]);
});

// ── Terraform: network ──────────────────────────────────────────────────────

const group = (...rules) => `resource "aws_security_group" "g" {\n${rules.map(([cidr, from, to = from, protocol = 'tcp']) =>
  `  ingress {\n    from_port = ${from}\n    to_port = ${to}\n    protocol = "${protocol}"\n    ${cidr.includes(':') ? 'ipv6_' : ''}cidr_blocks = ["${cidr}"]\n  }`).join('\n')}\n}`;

test('ingress rules are judged one at a time', async t => {
  // HTTPS from anywhere and SSH from the VPN is fine. Read together as text,
  // the two blocks look like SSH from anywhere.
  const report = await scan(t, { 'main.tf': group(['0.0.0.0/0', 443], ['10.0.0.0/8', 22]) });
  assert.deepEqual(report.violations, []);
});

for (const [name, rules, expected] of [
  ['SSH from anywhere', [['0.0.0.0/0', 22]], ['open-ssh']],
  ['SSH from anywhere over IPv6', [['::/0', 22]], ['open-ssh']],
  ['SSH and RDP inside a wide port range', [['0.0.0.0/0', 0, 4000]], ['open-rdp', 'open-ssh']],
  ['every port', [['0.0.0.0/0', 0, 65535]], ['open-all-ports']],
  ['every protocol', [['0.0.0.0/0', 0, 0, '-1']], ['open-all-ports']],
  ['UDP only', [['0.0.0.0/0', 22, 22, 'udp']], []],
  ['ports from a variable', [['0.0.0.0/0', 'var.port']], ['open-ingress-unresolved']],
]) {
  test(`security group with ${name}`, async t => {
    assert.deepEqual(checks(await scan(t, { 'main.tf': group(...rules) })), expected);
  });
}

test('exposure is found in standalone, dynamic, Azure and Google rules', async t => {
  const report = await scan(t, {
    'main.tf': `
resource "aws_security_group_rule" "in" {
  type        = "ingress"
  from_port   = 22
  to_port     = 22
  protocol    = "tcp"
  cidr_blocks = ["0.0.0.0/0"]
}
resource "aws_security_group_rule" "out" {
  type        = "egress"
  from_port   = 0
  to_port     = 65535
  protocol    = "tcp"
  cidr_blocks = ["0.0.0.0/0"]
}
resource "aws_vpc_security_group_ingress_rule" "v" {
  cidr_ipv4   = "0.0.0.0/0"
  from_port   = 3389
  to_port     = 3389
  ip_protocol = "tcp"
}
resource "aws_security_group" "dyn" {
  dynamic "ingress" {
    for_each = [1]
    content {
      from_port   = 22
      to_port     = 22
      protocol    = "tcp"
      cidr_blocks = ["0.0.0.0/0"]
    }
  }
}
resource "azurerm_network_security_group" "az" {
  security_rule {
    direction                  = "Inbound"
    access                     = "Allow"
    protocol                   = "Tcp"
    source_address_prefix      = "Internet"
    destination_port_ranges    = ["80", "20-25"]
  }
  security_rule {
    direction                  = "Inbound"
    access                     = "Deny"
    protocol                   = "*"
    source_address_prefix      = "*"
    destination_port_range     = "3389"
  }
}
resource "google_compute_firewall" "gcp" {
  source_ranges = ["0.0.0.0/0"]
  allow { protocol = "tcp" }
}
resource "google_compute_firewall" "ping" {
  source_ranges = ["0.0.0.0/0"]
  allow { protocol = "icmp" }
}`,
  });
  assert.deepEqual(Object.fromEntries(report.violations.map(v => [v.resource, v.check])), {
    'aws_security_group_rule.in': 'open-ssh',
    'aws_vpc_security_group_ingress_rule.v': 'open-rdp',
    'aws_security_group.dyn': 'open-ssh',
    'azurerm_network_security_group.az': 'open-ssh',
    'google_compute_firewall.gcp': 'open-all-ports',
  });
});

// Each rule would expose SSH if it let the internet in.
for (const [protocol, from, cidr, expected] of [
  ['var.protocol', 0, '0.0.0.0/0', ['open-ingress-unresolved']],
  ['var.protocol', 443, '0.0.0.0/0', ['open-ingress-unresolved']],
  ['var.protocol', 22, '0.0.0.0/0', ['open-ssh']],
  ['var.protocol', 0, '10.0.0.0/8', []],
  ['-1', 0, '0.0.0.0/0', ['open-all-ports']],
  ['6', 22, '0.0.0.0/0', ['open-ssh']],
  ['17', 22, '0.0.0.0/0', []],
]) {
  test(`a security group rule with protocol = ${protocol}, port ${from}, open to ${cidr} reports ${expected.join(', ') || 'nothing'}`, async t => {
    const report = await scan(t, { 'main.tf': `resource "aws_security_group" "g" {\n  ingress {\n    from_port = ${from}\n    to_port = ${from}\n    protocol = ${protocol}\n    cidr_blocks = ["${cidr}"]\n  }\n}` });
    assert.deepEqual(checks(report), expected);
  });
}

const AWS_RULE = lines => `resource "aws_security_group_rule" "r" {\n  from_port = 22\n  to_port = 22\n  protocol = "tcp"\n${lines}\n}`;
const AZURE_RULE = lines => `resource "azurerm_network_security_rule" "r" {\n  protocol = "Tcp"\n  destination_port_range = "22"\n${lines}\n}`;
const GOOGLE_RULE = lines => `resource "google_compute_firewall" "r" {\n  allow {\n    protocol = "tcp"\n    ports = ["22"]\n  }\n${lines}\n}`;
const [OPEN, CLOSED, UNCHECKED] = ['open', 'closed', 'unchecked'];

for (const [name, resource, expected] of [
  ['an AWS rule whose type is a variable', AWS_RULE('type = var.type\ncidr_blocks = ["0.0.0.0/0"]'), UNCHECKED],
  ['an AWS rule whose type is a variable and whose source is private', AWS_RULE('type = var.type\ncidr_blocks = ["10.0.0.0/8"]'), CLOSED],
  ['an AWS rule whose source is a variable', AWS_RULE('type = "ingress"\ncidr_blocks = var.cidrs'), UNCHECKED],
  ['an AWS rule with a variable next to an open source', AWS_RULE('type = "ingress"\ncidr_blocks = [var.office, "0.0.0.0/0"]'), OPEN],
  ['an AWS rule for one address from a variable', AWS_RULE('type = "ingress"\ncidr_blocks = ["${var.office_ip}/32"]'), CLOSED],
  ['an AWS rule whose prefix length is a variable', AWS_RULE('type = "ingress"\ncidr_blocks = ["0.0.0.0/${var.bits}"]'), UNCHECKED],
  ['an AWS rule for another security group', AWS_RULE('type = "ingress"\nsource_security_group_id = aws_security_group.lb.id'), CLOSED],
  ['an Azure rule whose direction is a variable', AZURE_RULE('direction = var.direction\naccess = "Allow"\nsource_address_prefix = "*"'), UNCHECKED],
  ['an Azure rule whose source is a variable', AZURE_RULE('direction = "Inbound"\naccess = "Allow"\nsource_address_prefix = var.source'), UNCHECKED],
  ['a Google rule without any source', GOOGLE_RULE(''), OPEN],
  ['a Google rule with empty sources', GOOGLE_RULE('source_ranges = []\nsource_tags = []'), OPEN],
  ['a Google rule limited to a tag', GOOGLE_RULE('source_tags = ["bastion"]'), CLOSED],
  ['a Google rule limited to a service account', GOOGLE_RULE('source_service_accounts = [google_service_account.ci.email]'), CLOSED],
  ['a Google rule whose tags are a variable', GOOGLE_RULE('source_tags = var.tags'), UNCHECKED],
  ['a Google rule with a tag and an open range', GOOGLE_RULE('source_ranges = ["0.0.0.0/0"]\nsource_tags = ["bastion"]'), OPEN],
  ['a Google rule whose ranges are a variable', GOOGLE_RULE('source_ranges = var.ranges'), UNCHECKED],
  ['a Google egress rule', GOOGLE_RULE('direction = "EGRESS"'), CLOSED],
  ['a disabled Google rule', GOOGLE_RULE('disabled = true'), CLOSED],
]) {
  test(`${name} is ${expected}`, async t => {
    const report = await scan(t, { 'main.tf': resource });
    assert.deepEqual(checks(report), expected === OPEN ? ['open-ssh'] : []);
    assert.equal(report.uncheckedResources.length, expected === UNCHECKED ? 1 : 0);
    assert.equal(report.summary.compliancePercentage, { [OPEN]: 0, [CLOSED]: 100, [UNCHECKED]: null }[expected]);
  });
}

test('an unresolved source only matters for ports that would be a finding', async t => {
  const report = await scan(t, { 'main.tf': group(['0.0.0.0/0', 443]).replace('["0.0.0.0/0"]', 'var.cidrs') });
  assert.equal(report.summary.compliancePercentage, 100);
});

test('a rule that cannot be resolved does not hide an open one beside it', async t => {
  const report = await scan(t, { 'main.tf': group(['10.0.0.0/8', 22], ['0.0.0.0/0', 3389]).replace('["10.0.0.0/8"]', 'var.cidrs') });
  assert.deepEqual(checks(report), ['open-rdp']);
});

test('a port from a variable beside a literal one is not overlooked', async t => {
  const ports = list => scan(t, { 'main.tf': `resource "google_compute_firewall" "r" {\n  source_ranges = ["0.0.0.0/0"]\n  allow {\n    protocol = "tcp"\n    ports = ${list}\n  }\n}` });
  assert.deepEqual(checks(await ports('["443", var.port]')), ['open-ingress-unresolved']);
  assert.deepEqual(checks(await ports('["22", var.port]')), ['open-ssh']);
  assert.deepEqual(checks(await ports('[]')), ['open-all-ports']);
});

// ── Terraform: IAM and logging ──────────────────────────────────────────────

test('a wildcard IAM policy is found in both HCL and JSON form', async t => {
  const report = await scan(t, {
    'main.tf': `
resource "aws_iam_policy" "hcl" {
  policy = jsonencode({ Statement = [{ Effect = "Allow", Action = "*", Resource = "*" }] })
}
resource "aws_iam_role_policy" "json" {
  policy = <<EOP
{ "Statement": [{ "Effect": "Allow", "Action": "*", "Resource": "*" }] }
EOP
}
resource "aws_iam_policy" "narrow" {
  policy = jsonencode({ Statement = [{ Effect = "Allow", Action = "s3:GetObject", Resource = "arn:aws:s3:::b/*" }] })
}`,
  });
  assert.deepEqual(report.violations.map(v => v.resource).sort(), ['aws_iam_policy.hcl', 'aws_iam_role_policy.json']);
});

const POLICY = (...statements) => `resource "aws_iam_policy" "p" {\n  policy = jsonencode({ Statement = [${statements.map(s => `{ ${s} }`).join(', ')}] })\n}`;
const NARROW = 'Effect = "Allow", Action = ["s3:GetObject"], Resource = "${aws_s3_bucket.b.arn}/*"';

for (const [name, resource, expected] of [
  ['a wildcard Deny beside a narrow Allow', POLICY(NARROW, 'Effect = "Deny", Action = "*", Resource = "*"'), 100],
  ['a wildcard Allow beside a Deny', POLICY('Effect = "Deny", Action = "iam:*", Resource = "arn:x"', 'Condition = { Bool = { "aws:x" = "true" } }, Effect = "Allow", Action = "*", Resource = "*"'), 0],
  ['a wildcard Deny in a JSON document', 'resource "aws_iam_policy" "p" {\n  policy = <<EOP\n{ "Statement": [{ "Action": "*", "Effect": "Deny", "Resource": "*" }, { "Effect": "Allow", "Action": "s3:GetObject", "Resource": "arn:x" }] }\nEOP\n}', 100],
  ['actions from a variable', POLICY('Effect = "Allow", Action = var.actions, Resource = "arn:x"'), null],
  ['a variable in its list of actions', POLICY('Effect = "Allow", Action = ["s3:GetObject", var.action], Resource = [var.resource]'), null],
  ['an action that is only an interpolation', POLICY('Effect = "Allow", Action = ["${var.action}"], Resource = "arn:x"'), null],
  ['actions built by a function', POLICY('Effect = "Allow", Action = concat(["s3:GetObject"], var.actions), Resource = "arn:x"'), null],
  ['a variable action that is denied', POLICY(NARROW, 'Effect = "Deny", Action = [var.action], Resource = "*"'), 100],
  ['a variable inside an otherwise fixed action', POLICY('Effect = "Allow", Action = "${var.service}:Get*", Resource = "arn:x"'), 100],
  ['narrow actions listed over several lines', POLICY('Effect = "Allow"\n Action = [\n "s3:GetObject",\n "s3:PutObject",\n ]\n Resource = "arn:x"\n'), 100],
  ['a wildcard Allow after a closing brace in a string', POLICY('Effect = "Allow", Condition = { StringEquals = { "aws:PrincipalTag/team" = "ops}" } }, Action = "*", Resource = "*"'), 0],
  ['a narrow Allow with an opening brace in a string beside a wildcard Deny', POLICY(`${NARROW}, Sid = "{"`, 'Effect = "Deny", Action = "*", Resource = "*"'), 100],
  ['a brace in a string of a JSON document', 'resource "aws_iam_policy" "p" {\n  policy = <<EOP\n{ "Statement": [{ "Effect": "Allow", "Condition": { "StringLike": { "aws:x": "a\\"}" } }, "Action": "*", "Resource": "*" }] }\nEOP\n}', 0],
  ['a brace in a string inside an interpolation', POLICY('Effect = "Allow", Sid = "${replace(var.sid, "}", "")}", Action = "*", Resource = "*"'), 0],
  ['a wildcard whose effect is a variable', POLICY('Effect = var.effect, Action = "*", Resource = "*"'), null],
]) {
  test(`an IAM policy with ${name} scores ${expected}`, async t => {
    const report = await scan(t, { 'main.tf': resource });
    assert.equal(report.summary.compliancePercentage, expected);
    assert.equal(report.uncheckedResources.length, expected === null ? 1 : 0);
  });
}

test('an IAM policy defined elsewhere is unchecked, not compliant', async t => {
  const report = await scan(t, { 'main.tf': 'resource "aws_iam_policy" "p" { policy = data.aws_iam_policy_document.p.json }' });
  assert.equal(report.summary.compliancePercentage, null);
  assert.match(report.uncheckedResources[0].reason, /cannot read/);
});

test('the CloudTrail retention reminder is a recommendation and does not cost the score', async t => {
  const report = await scan(t, { 'main.tf': 'resource "aws_cloudtrail" "t" {\n  is_multi_region_trail = true\n  enable_log_file_validation = true\n}' });
  assert.equal(report.summary.compliancePercentage, 100);
  assert.deepEqual(report.recommendations.map(r => r.check), ['cloudtrail-retention']);
});

// ── Kubernetes ──────────────────────────────────────────────────────────────

test('every workload kind, every document and every list item is checked', async t => {
  const pod = { containers: [{ name: 'c', image: 'app' }] };
  const templated = kind => ({ apiVersion: 'v1', kind, metadata: { name: kind.toLowerCase() }, spec: { template: { spec: pod } } });
  const report = await scan(t, {
    'list.json': { kind: 'List', items: ['Deployment', 'StatefulSet', 'DaemonSet', 'Job'].map(templated) },
    'multi.yaml': [
      { kind: 'Pod', metadata: { name: 'pod' }, spec: pod },
      { kind: 'CronJob', metadata: { name: 'cronjob' }, spec: { jobTemplate: { spec: { template: { spec: pod } } } } },
    ].map(doc => JSON.stringify(doc)).join('\n---\n'),
  });
  assert.deepEqual(report.violations.map(v => v.resource.split('.')[1]).sort(), ['cronjob', 'daemonset', 'deployment', 'job', 'pod', 'statefulset']);
});

test('init containers are checked, and a container overrides the pod user', async t => {
  const report = await scan(t, {
    'pod.json': {
      kind: 'Pod', metadata: { name: 'p' },
      spec: {
        securityContext: { runAsUser: 0 },
        initContainers: [{ name: 'setup', image: 'a:1', securityContext: { privileged: true } }],
        containers: [{ name: 'app', image: 'localhost:5000/a:1', securityContext: { runAsUser: 1000 } }],
      },
    },
  });
  assert.deepEqual(checks(report), ['privileged-container', 'run-as-root']);
  for (const v of report.violations) assert.match(v.issue, /'setup'/);
  assert.doesNotMatch(JSON.stringify(report.violations), /'app'/);
});

test('a plain-text credential is named but its value never reaches the output', async t => {
  const files = { 'deploy.yaml': deployment('image: a:1\nenv:\n  - { name: STRIPE_API_KEY, value: sk_live_do_not_print }\n  - { name: LOG_LEVEL, value: debug }') };
  for (const format of ['json', 'detailed', 'summary', 'sarif']) {
    const sandbox = createSandbox(t);
    sandbox.write('iac/deploy.yaml', files['deploy.yaml']);
    const { stdout, stderr } = await sandbox.run(SCRIPT, ['iac', 'SOC2', format]);
    assert.doesNotMatch(stdout + stderr, /sk_live/);
    if (format !== 'summary') assert.match(stdout, /STRIPE_API_KEY/);
  }
});

// ── Options ─────────────────────────────────────────────────────────────────

const MIXED = { 'main.tf': `${SECURE_BUCKET.replace('"Enabled"', '"Suspended"')}${ACCESS_BLOCK}\n${group(['0.0.0.0/0', 22])}` };

test('--severity hides lower findings without improving the score', async t => {
  const all = await scan(t, MIXED);
  const high = await scan(t, MIXED, { flags: ['--severity=high'] });
  assert.deepEqual(checks(all), ['open-ssh', 'versioning-disabled']);
  assert.deepEqual(checks(high), ['open-ssh']);
  assert.equal(high.summary.hiddenBySeverity, 1);
  assert.equal(high.summary.compliancePercentage, all.summary.compliancePercentage);
});

test('--exclude skips a path or a folder name, and nothing that merely starts like it', async t => {
  const bad = 'resource "aws_ebs_volume" "d" {}';
  const files = { 'main.tf': bad, 'test/a.tf': bad, 'mods/test/b.tf': bad, 'testing/c.tf': bad, 'mods/x/d.tf': bad };
  const scanned = async exclude => (await scan(t, files, { flags: [`--exclude=${exclude}`] })).violations.map(v => v.file).sort();
  assert.deepEqual(await scanned('test/'), ['iac/main.tf', 'iac/mods/x/d.tf', 'iac/testing/c.tf']);
  assert.deepEqual(await scanned('./mods/x,main.tf'), ['iac/mods/test/b.tf', 'iac/test/a.tf', 'iac/testing/c.tf']);
});

test('an excluded file is no evidence of protection, and --fix does not repeat what it defines', async t => {
  const files = { 'main.tf': 'resource "aws_s3_bucket" "b" {\n  bucket = "b"\n}\n', 'old.tf': ACCESS_BLOCK };
  const { sandbox, ...all } = await scan(t, files);
  assert.ok(!checks(all).some(c => c.startsWith('public-access')), checks(all));
  const partial = await sandbox.run(SCRIPT, ['iac', ALL, 'json', '--exclude=old.tf', '--fix']);
  assert.equal(JSON.parse(partial.stdout).violations.length, all.violations.length + 1);
  assert.doesNotMatch(sandbox.read('iac/main.tf'), /aws_s3_bucket_public_access_block/);
});

for (const [name, args, message] of [
  ['a missing directory', ['nope', 'SOC2'], /nope is not a directory/],
  ['a single file', ['main.tf', 'SOC2'], /map-control reads one file/],
  ['an unknown format', ['.', 'SOC2', 'xml'], /unknown output format "xml"/],
  ['an unknown severity', ['.', 'SOC2', '--severity=urgent'], /unknown severity "urgent"/],
  ['an empty framework list', ['.', ','], /at least one framework/],
]) {
  test(`${name} is rejected with a message, not a stack trace`, async t => {
    const sandbox = createSandbox(t);
    sandbox.write('main.tf', '');
    const { code, stdout, stderr } = await sandbox.run(SCRIPT, args);
    assert.equal(code, 1);
    assert.match(stderr, message);
    assert.doesNotMatch(stderr, /\n\s+at /);
    assert.equal(stdout, '');
  });
}

// ── Output ──────────────────────────────────────────────────────────────────

test('the text report says what was not checked', async t => {
  const sandbox = createSandbox(t);
  sandbox.write('iac/ns.yaml', 'kind: Namespace\nmetadata: { name: prod }\n');
  sandbox.write('iac/cfn.json', { AWSTemplateFormatVersion: '2010-09-09' });
  for (const format of ['detailed', 'summary']) {
    const { stdout } = await sandbox.run(SCRIPT, ['iac', 'SOC2,HIPAA', format]);
    assert.match(stdout, /Compliance: not evaluated/);
    assert.match(stdout, /no checks for: HIPAA/);
    assert.match(stdout, /Namespace x1/);
    assert.match(stdout, /cfn\.json: CloudFormation/);
    assert.doesNotMatch(stdout, /100%/);
  }
});

test('SARIF points at the finding with a URI GitHub can map to a file', async t => {
  const sandbox = createSandbox(t);
  sandbox.write('infra code/main.tf', `\n\n${group(['0.0.0.0/0', 22])}`);
  const { stdout } = await sandbox.run(SCRIPT, ['infra code', 'SOC2,NIST', 'sarif']);
  const { version, runs: [{ tool, results }] } = JSON.parse(stdout);
  assert.equal(version, '2.1.0');
  assert.equal(results.length, 1);
  const [{ ruleId, level, locations: [{ physicalLocation }] }] = results;
  assert.deepEqual({ ruleId, level }, { ruleId: 'network_security/open-ssh', level: 'error' });
  assert.deepEqual(physicalLocation, { artifactLocation: { uri: 'infra%20code/main.tf' }, region: { startLine: 3 } });
  const rule = tool.driver.rules.find(r => r.id === ruleId);
  assert.ok(Number(rule.properties['security-severity']) >= 9);
  assert.deepEqual(rule.properties.tags, ['compliance', 'NIST SC-7', 'SOC2 CC6.6']);
});

// ── Auto-fix ────────────────────────────────────────────────────────────────

test('--fix repairs what it can, keeps a backup, and the result passes a new scan', async t => {
  const original = `resource "aws_s3_bucket" "b" {\n  bucket = "b"\n}\n\nresource "aws_ebs_volume" "d" {\n  encrypted = false # for now\n}\n`;
  const { sandbox } = await scan(t, { 'main.tf': original });
  const fix = await sandbox.run(SCRIPT, ['iac', 'SOC2,PCI-DSS,NIST', '--fix']);
  assert.equal(fix.code, 0, fix.stderr);
  assert.equal(sandbox.read('iac/main.tf.backup'), original);
  assert.match(sandbox.read('iac/main.tf'), /encrypted = true # for now/);

  const after = JSON.parse((await sandbox.run(SCRIPT, ['iac', 'SOC2,PCI-DSS,NIST', 'json'])).stdout);
  assert.deepEqual(after.violations, []);
  assert.equal(after.summary.compliancePercentage, 100);

  const fixed = sandbox.read('iac/main.tf');
  await sandbox.run(SCRIPT, ['iac', 'SOC2,PCI-DSS,NIST', '--fix']);
  assert.equal(sandbox.read('iac/main.tf'), fixed, 'a second run changes nothing');
  assert.equal(sandbox.read('iac/main.tf.backup'), original);
});

test('--fix leaves findings below --severity alone and says so', async t => {
  const original = 'resource "aws_s3_bucket" "b" {\n  bucket = "b"\n}\n';
  const { sandbox, violations } = await scan(t, { 'main.tf': original });
  const fixable = violations.filter(v => v.autoFixable).map(v => v.severity);
  const fix = async severity => sandbox.run(SCRIPT, ['iac', ALL, '--fix', `--severity=${severity}`]);

  const critical = await fix('critical');
  assert.equal(sandbox.read('iac/main.tf'), original);
  assert.match(critical.stderr, new RegExp(`Not fixed: ${fixable.length} auto-fixable findings`));

  const high = await fix('high');
  assert.match(high.stderr, new RegExp(`Applied ${fixable.filter(s => s === 'HIGH').length} fixes`));
  assert.match(high.stderr, /Not fixed: 1 auto-fixable finding below/);
  assert.match(sandbox.read('iac/main.tf'), /server_side_encryption_configuration/);
  assert.doesNotMatch(sandbox.read('iac/main.tf'), /versioning/);
});

test('generated S3 resources follow the bucket for_each and count', async t => {
  const { sandbox } = await scan(t, {
    'main.tf': 'resource "aws_s3_bucket" "each" {\n  for_each = toset(["a"])\n}\nresource "aws_s3_bucket" "many" {\n  count = 2\n}\n',
  });
  await sandbox.run(SCRIPT, ['iac', ALL, '--fix']);
  const fixed = sandbox.read('iac/main.tf');
  assert.match(fixed, /for_each = aws_s3_bucket\.each\n\s+bucket\s+= each\.value\.id/);
  assert.match(fixed, /count\s+= length\(aws_s3_bucket\.many\)\n\s+bucket = aws_s3_bucket\.many\[count\.index\]\.id/);
  const after = JSON.parse((await sandbox.run(SCRIPT, ['iac', ALL, 'json'])).stdout);
  assert.deepEqual(after.violations, []);
});

test('without --fix nothing in the scanned directory changes', async t => {
  const { sandbox } = await scan(t, MIXED);
  assert.deepEqual(sandbox.files('iac'), ['main.tf']);
  assert.equal(sandbox.read('iac/main.tf'), MIXED['main.tf']);
});
