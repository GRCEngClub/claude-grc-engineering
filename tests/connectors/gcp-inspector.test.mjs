import assert from 'node:assert/strict';
import test from 'node:test';
import { createSandbox, evaluation, statuses } from '../helpers/sandbox.mjs';

const COLLECT = 'plugins/connectors/gcp-inspector/scripts/collect.js';
const SETUP = 'plugins/connectors/gcp-inspector/scripts/setup.sh';
const STATUS = 'plugins/connectors/gcp-inspector/scripts/status.sh';
const CONFIG = '~/.config/claude-grc/connectors/gcp-inspector.yaml';
const PROJECT = 'acme-prod';
const LOGGING = `logging-${PROJECT}`;
const KMS = `kms-${PROJECT}`;
const RING = `projects/${PROJECT}/locations/global/keyRings/app`;
const APP = `app@${PROJECT}.iam.gserviceaccount.com`;

const daysAgo = days => new Date(Date.now() - days * 86_400_000).toISOString();
const iamPolicy = (...bindings) => ({ args: ['projects', 'get-iam-policy'], json: { bindings } });
const accounts = (...emails) => ({ args: ['iam', 'service-accounts', 'list'], json: emails.map(email => ({ email })) });
const keyList = (email, days) => ({ args: new RegExp(`keys list --iam-account=${email}`), json: [{ name: `projects/${PROJECT}/serviceAccounts/${email}/keys/abc123`, validAfterTime: daysAgo(days) }] });
// What `gcloud storage buckets list --format=json` prints: renamed fields, unset ones left out.
const bucket = (over = {}) => ({ args: ['storage', 'buckets', 'list'], json: [{
  name: 'acme-data', location: 'EUROPE-WEST1', public_access_prevention: 'enforced', uniform_bucket_level_access: true,
  default_kms_key: `${RING}/cryptoKeys/data`, logging_config: { logBucket: 'acme-logs' }, ...over,
}] });
const BUILT_IN = [
  { name: '_Required', destination: 'logging.googleapis.com/projects/acme-prod/locations/global/buckets/_Required', filter: 'LOG_ID("cloudaudit.googleapis.com/activity")' },
  { name: '_Default', destination: 'logging.googleapis.com/projects/acme-prod/locations/global/buckets/_Default', filter: 'NOT LOG_ID("cloudaudit.googleapis.com/activity")' },
];
const sinks = (...own) => ({ args: ['logging', 'sinks', 'list'], json: [...BUILT_IN, ...own.map(s => ({ name: 'archive', destination: 'storage.googleapis.com/acme-logs', ...s }))] });
const key = (over = {}) => ({ args: ['kms', 'keys', 'list'], json: [{ name: `${RING}/cryptoKeys/data`, purpose: 'ENCRYPT_DECRYPT', rotationPeriod: '7776000s', ...over }] });
const osLogin = value => ({ args: ['compute', 'project-info', 'describe'], json: { commonInstanceMetadata: { items: value === undefined ? [] : [{ key: 'enable-oslogin', value }] } } });
const failing = (args, stderr) => ({ args, code: 1, stderr });
const denied = args => failing(args, 'WARNING: a new version of gcloud is available.\nERROR: (gcloud) PERMISSION_DENIED: The caller does not have permission');

const SECURE = [
  iamPolicy({ role: 'roles/viewer', members: ['user:dev@example.com'] }, { role: 'roles/editor', members: [`serviceAccount:${APP}`] }),
  accounts(APP), keyList(APP, 10),
  bucket(),
  sinks({}),
  { args: /kms keyrings list --location=global/, json: [{ name: RING }] },
  { args: ['kms', 'keyrings', 'list'], json: [] },
  key(),
  osLogin('TRUE'),
  { args: ['--version'], stdout: 'Google Cloud SDK 500.0.0' },
  { args: ['auth', 'list'], stdout: 'scanner@example.com' },
  { args: ['projects', 'describe'], json: { projectId: PROJECT, projectNumber: '1234567890' } },
];

function setup(t, overrides = []) {
  const sandbox = createSandbox(t);
  sandbox.write(CONFIG, `version: 1\nsource: gcp-inspector\nproject_id: "${PROJECT}"\ndefaults:\n  services: ["iam", "storage", "logging", "kms", "compute"]\n`);
  sandbox.stubCommand('gcloud', [...overrides, ...SECURE]);
  return {
    sandbox,
    collect: (...args) => sandbox.run(COLLECT, args),
    async findings(...args) {
      await sandbox.run(COLLECT, args);
      return sandbox.findings('gcp-inspector');
    },
  };
}

test('a well configured project passes everything but the sink destinations, which a person must check', async t => {
  const { sandbox, collect } = setup(t);
  const { code, stdout } = await collect('--quiet');
  assert.equal(code, 0);
  assert.equal(stdout, 'gcp-inspector: 5 resources, 10 evaluations, 0 failing (0 critical, 0 high, 0 medium), 1 inconclusive.\n');
  const docs = sandbox.findings('gcp-inspector');
  assert.deepEqual(statuses(docs, PROJECT), { 'IAC-07.2': 'pass', 'IAC-15.1': 'pass' });
  assert.deepEqual(statuses(docs, 'acme-data'), { 'DCH-01.2': 'pass', 'IAC-10': 'pass', 'CRY-05': 'pass', 'MON-01.2': 'pass' });
  assert.deepEqual(statuses(docs, LOGGING), { 'MON-02': 'pass', 'MON-02.1': 'inconclusive' });
  assert.match(evaluation(docs, LOGGING, 'MON-02.1').message, /storage\.googleapis\.com\/acme-logs/);
  assert.deepEqual(statuses(docs, `${RING}/cryptoKeys/data`), { 'CRY-09': 'pass' });
  assert.deepEqual(statuses(docs, `compute-${PROJECT}`), { 'IAC-02': 'pass' });
  assert.deepEqual(sandbox.unexpectedCalls(), []);
});

for (const [name, override, resource, control, severity, message] of [
  ['a user with roles/editor', iamPolicy({ role: 'roles/editor', members: ['user:dev@example.com'] }), PROJECT, 'IAC-07.2', 'high', /dev@example\.com \(roles\/editor\)/],
  ['a service account key of 120 days', keyList(APP, 120), PROJECT, 'IAC-15.1', 'medium', /abc123 \(120d\)/],
  ['a bucket without enforced public access prevention', bucket({ public_access_prevention: 'inherited' }), 'acme-data', 'DCH-01.2', 'critical', /'inherited'/],
  ['a bucket with ACLs', bucket({ uniform_bucket_level_access: false }), 'acme-data', 'IAC-10', 'medium', /ACLs/],
  ['a bucket without access logging', bucket({ logging_config: undefined }), 'acme-data', 'MON-01.2', 'low', /not configured/],
  ['a project with only the built-in log sinks', sinks(), LOGGING, 'MON-02', 'high', /Data Access logs only for 30 days/],
  ['a project whose own sink is disabled', sinks({ disabled: true }), LOGGING, 'MON-02', 'high', /No log sink/],
  ['a key that never rotates', key({ rotationPeriod: undefined }), `${RING}/cryptoKeys/data`, 'CRY-09', 'medium', /no automatic rotation/],
  ['a key that rotates yearly', key({ rotationPeriod: '31536000s' }), `${RING}/cryptoKeys/data`, 'CRY-09', 'medium', /365d/],
  ['OS Login unset', osLogin(), `compute-${PROJECT}`, 'IAC-02', 'medium', /OS Login/],
]) {
  test(`${name} fails ${control} as ${severity}`, async t => {
    const found = evaluation(await setup(t, [override]).findings(), resource, control);
    assert.deepEqual([found.status, found.severity], ['fail', severity]);
    assert.match(found.message, message);
  });
}

for (const [filter, status, over = {}] of [
  ['(empty filter)', 'pass'],
  ['logName:"cloudaudit.googleapis.com%2Factivity" OR LOG_ID("cloudaudit.googleapis.com/data_access")', 'pass'],
  ['logName:"cloudaudit.googleapis.com" AND severity>=ERROR', 'inconclusive'],
  ['-logName:"cloudaudit.googleapis.com"', 'inconclusive'],
  ['resource.type="gce_instance"', 'inconclusive'],
  ['(empty filter)', 'inconclusive', { exclusions: [{ name: 'no-audit', filter: 'logName:cloudaudit.googleapis.com' }] }],
]) {
  test(`a log sink with filter ${filter}${over.exclusions ? ' and an exclusion' : ''} is ${status}`, async t => {
    const found = evaluation(await setup(t, [sinks({ filter, ...over })]).findings('--services=logging'), LOGGING, 'MON-02');
    assert.equal(found.status, status);
    assert.match(found.message, /archive/);
  });
}

for (const [name, override, resource, controls, code] of [
  ['the IAM policy', denied(['projects', 'get-iam-policy']), PROJECT, ['IAC-07.2'], 4],
  ['the service accounts', denied(['iam', 'service-accounts', 'list']), PROJECT, ['IAC-15.1'], 4],
  ['one service account\'s keys', denied(['iam', 'service-accounts', 'keys']), PROJECT, ['IAC-15.1'], 0],
  ['the buckets', denied(['storage']), PROJECT, ['CRY-05'], 4],
  ['the sinks', denied(['logging']), LOGGING, ['MON-02'], 4],
  ['any key ring', denied(['kms', 'keyrings']), KMS, ['CRY-09'], 4],
  ['the key rings of one location', denied(/keyrings list --location=asia/), KMS, ['CRY-09'], 0],
  ['the keys of a ring', denied(['kms', 'keys']), RING, ['CRY-09'], 0],
  ['the compute metadata', denied(['compute']), `compute-${PROJECT}`, ['IAC-02'], 4],
  ['bucket fields gcloud left out', bucket({ public_access_prevention: undefined, uniform_bucket_level_access: undefined }), 'acme-data', ['DCH-01.2', 'IAC-10'], 0],
]) {
  test(`not being able to read ${name} is inconclusive and exits ${code}`, async t => {
    const { sandbox, collect } = setup(t, [override]);
    assert.equal((await collect()).code, code);
    for (const control of controls) assert.equal(evaluation(sandbox.findings('gcp-inspector'), resource, control).status, 'inconclusive');
  });
}

test('an error is reported with gcloud\'s error line, not the warning above it', async t => {
  assert.match(evaluation(await setup(t, [denied(['compute'])]).findings(), `compute-${PROJECT}`, 'IAC-02').message, /PERMISSION_DENIED/);
});

test('an old key still fails when another account\'s keys are unreadable', async t => {
  const docs = await setup(t, [accounts('locked@x.iam', APP), denied(/keys list --iam-account=locked/), keyList(APP, 200)]).findings('--services=iam');
  assert.equal(evaluation(docs, PROJECT, 'IAC-15.1').status, 'fail');
});

test('a service whose API is off is not applicable, and so is a project without key rings', async t => {
  const off = name => `ERROR: (gcloud) PERMISSION_DENIED: ${name} API has not been used in project 123 before or it is disabled.`;
  const docs = await setup(t, [failing(['kms'], off('Cloud KMS')), failing(['compute'], off('Compute Engine'))]).findings('--services=kms,compute');
  assert.deepEqual(statuses(docs), { 'CRY-09': 'not_applicable', 'IAC-02': 'not_applicable' });

  const empty = evaluation(await setup(t, [{ args: ['kms', 'keyrings'], json: [] }]).findings('--services=kms'), KMS, 'CRY-09');
  assert.equal(empty.status, 'not_applicable');
  assert.match(empty.message, /europe-west1/);
});

for (const value of ['true', 'Y', '1']) {
  test(`OS Login set to "${value}" passes, as Compute Engine accepts it`, async t => {
    assert.equal(evaluation(await setup(t, [osLogin(value)]).findings('--services=compute'), `compute-${PROJECT}`, 'IAC-02').status, 'pass');
  });
}

for (const [name, stderr, code, message] of [
  ['no login', 'ERROR: (gcloud.projects.get-iam-policy) You do not currently have an active account selected.', 2, /gcloud auth login/],
  ['an expired login', 'ERROR: (gcloud) There was a problem refreshing your current auth tokens: Reauthentication failed.', 2, /gcloud auth login/],
  ['an exhausted quota', "ERROR: (gcloud) RESOURCE_EXHAUSTED: Quota exceeded for quota metric 'Read requests'", 3, /rate limited/],
]) {
  test(`${name} stops the run with exit ${code}`, async t => {
    const { sandbox, collect } = setup(t, [failing(['projects', 'get-iam-policy'], stderr)]);
    const result = await collect();
    assert.equal(result.code, code);
    assert.match(result.stderr, message);
    assert.deepEqual([result.stdout, sandbox.findings('gcp-inspector')], ['', []]);
  });
}

// Issue 327: the severity breakdown used to include evaluations that did not fail.
test('the summary and runs.log count only failing evaluations', async t => {
  const { sandbox, collect } = setup(t, [osLogin('FALSE'), denied(['logging'])]);
  const { stdout } = await collect('--services=logging,compute', '--quiet');
  assert.match(stdout, /^gcp-inspector: 2 resources, 2 evaluations, 1 failing \(0 critical, 0 high, 1 medium\), 1 inconclusive\.\n\(1 partial error/);
  const { counters, failing_severities: severities, errors } = sandbox.lastRun();
  assert.deepEqual([counters.fail, counters.inconclusive, severities.medium, errors], [1, 1, 1, 1]);
});

test('--project scans that project, and usage errors are caught before anything runs', async t => {
  const { sandbox, collect } = setup(t);
  await collect('--project=other-project', '--services=compute');
  assert.ok(sandbox.calls('gcloud').every(call => call.line.includes('--project=other-project')));
  const before = sandbox.calls().length;
  for (const args of [['--nope'], ['--services=iam,bigquery'], ['--services=iam,iam'], ['--services=iam', '--services=kms']]) {
    assert.equal((await collect(...args)).code, 2, args.join(' '));
  }
  assert.equal(sandbox.calls().length, before);
  assert.equal((await createSandbox(t).run(COLLECT)).code, 5);
});

const SECRET = `projects/1234567890/secrets/db-password`;
const SECRET_ROUTES = [
  { args: ['secrets', 'list'], json: [{ name: SECRET, labels: { owner: 'person@example.com' } }] },
  { args: ['secrets', 'describe'], json: { name: SECRET, createTime: '2026-01-01T00:00:00Z', labels: { owner: 'person@example.com' } } },
  { args: ['secrets', 'versions', 'list'], json: [{ name: `${SECRET}/versions/1`, state: 'ENABLED', createTime: '2026-01-01T00:00:00Z' }] },
];

test('Secret Manager evidence is metadata only, kept apart from findings and readable by the owner alone', async t => {
  const { sandbox, collect } = setup(t, SECRET_ROUTES);
  const report = JSON.parse((await collect('--services=secret-manager', '--output=json', '--quiet')).stdout);
  const [file] = sandbox.files('~/.cache/claude-grc/evidence/gcp-inspector');
  assert.ok(report.summary.secret_manager_evidence_path.endsWith(file));
  const evidence = sandbox.readJson(`~/.cache/claude-grc/evidence/gcp-inspector/${file}`);
  assert.deepEqual(evidence.secrets.map(s => [s.name, s.versions.length]), [[SECRET, 1]]);
  assert.ok(!JSON.stringify(evidence).includes('person@example.com'));
  assert.equal(sandbox.mode(`~/.cache/claude-grc/evidence/gcp-inspector/${file}`), 0o600);
  assert.deepEqual(sandbox.findings('gcp-inspector'), []);
  assert.ok(!sandbox.calls().some(call => /versions access/.test(call.line)));
});

test('Secret Manager needs an explicit --services, and a failed read leaves no evidence behind', async t => {
  const { sandbox, collect } = setup(t, [failing(['secrets', 'versions', 'list'], 'ERROR: secret detail'), ...SECRET_ROUTES]);
  const failed = await collect('--services=secret-manager');
  assert.equal(failed.code, 4);
  assert.ok(!(failed.stdout + failed.stderr).includes('secret detail'));
  assert.deepEqual(sandbox.files('~/.cache/claude-grc/evidence'), []);

  sandbox.write(CONFIG, sandbox.read(CONFIG).replace('"compute"]', '"compute", "secret-manager"]'));
  const { code, stderr } = await collect();
  assert.equal(code, 2);
  assert.match(stderr, /explicit --services=secret-manager/);
});

test('setup writes a config collect can use, and status then follows the runs', async t => {
  const { sandbox, collect } = setup(t);
  const result = await sandbox.run(SETUP, ['--project=acme-prod', '--region=europe-west1']);
  assert.equal(result.code, 0, result.stderr);
  assert.match(result.stdout, /acme-prod \(number 1234567890\)/);
  assert.match((await sandbox.run(STATUS)).stdout, /ready \(no runs yet\)/);
  assert.equal((await collect('--quiet')).code, 0);
  assert.match((await sandbox.run(STATUS)).stdout, /status: +ready\n[^]*cached: +5 resources, 10 evaluations/);
});

test('setup and status exit 2 without a login or without access to the project', async t => {
  const cases = [
    [{ args: ['auth', 'list'], stdout: '' }, /No active gcloud account/, /credentials-expired/],
    [denied(['projects', 'describe']), /Cannot describe project 'acme-prod'[^]*PERMISSION_DENIED/, /project-inaccessible/],
  ];
  for (const [override, setupSays, statusSays] of cases) {
    const { sandbox } = setup(t, [override]);
    const before = sandbox.read(CONFIG);
    const [first, second] = [await sandbox.run(SETUP, ['--project=acme-prod']), await sandbox.run(STATUS)];
    assert.deepEqual([first.code, second.code], [2, 2]);
    assert.match(first.stderr, setupSays);
    assert.match(second.stdout, statusSays);
    assert.equal(sandbox.read(CONFIG), before);
  }
  assert.match((await createSandbox(t).run(STATUS)).stdout, /not-configured/);
});
