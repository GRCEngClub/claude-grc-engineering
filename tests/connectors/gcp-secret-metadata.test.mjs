import assert from 'node:assert/strict';
import test from 'node:test';
import { createSandbox } from '../helpers/sandbox.mjs';

const script = name => `plugins/connectors/gcp-secret-metadata/scripts/${name}.js`;
const PROJECT = 'example-project';
const NUMBER = '123456789012';
// Stands for anything that must not be repeated: a payload, a label, or what gcloud says on failure.
const PRIVATE = 'private-canary-7f3a';
const MAPPING = { args: ['projects', 'describe', PROJECT], json: { projectId: PROJECT, projectNumber: NUMBER } };
const FAILS = { code: 1, stdout: PRIVATE, stderr: `ERROR: ${PRIVATE}` };

function setup(t, routes) {
  const sandbox = createSandbox(t);
  sandbox.stubCommand('gcloud', routes);
  return { sandbox, run: (name, args, options) => sandbox.run(script(name), args, options) };
}

test('list prints only secret names, whether gcloud uses the project ID or its number', async t => {
  const secret = (project, name) => ({ name: `projects/${project}/secrets/${name}`, labels: { owner: PRIVATE }, etag: PRIVATE });
  const { run } = setup(t, [MAPPING, { args: ['secrets', 'list', `--project=${PROJECT}`], json: [secret(PROJECT, 'api-key'), secret(NUMBER, 'db')] }]);
  const { code, stdout, stderr } = await run('list', [PROJECT]);
  assert.deepEqual([code, stderr], [0, '']);
  assert.deepEqual(JSON.parse(stdout), { project: PROJECT, secrets: [{ name: `projects/${PROJECT}/secrets/api-key` }, { name: `projects/${NUMBER}/secrets/db` }] });
});

const NAME = `projects/${NUMBER}/secrets/api-key`;
const DETAILS = { name: NAME, createTime: '2026-01-02T03:04:05Z', rotation: { nextRotationTime: '2026-04-01T00:00:00Z', rotationPeriod: '7776000s' }, labels: { owner: PRIVATE }, annotations: { note: PRIVATE } };
const VERSIONS = [
  { name: `${NAME}/versions/2`, state: 'ENABLED', createTime: '2026-02-02T00:00:00.123456789Z', etag: PRIVATE },
  { name: `${NAME}/versions/1`, state: 'DESTROYED', createTime: '2026-01-02T00:00:00Z', destroyTime: '2026-03-02T00:00:00Z' },
];
const historyRoutes = ({ details = DETAILS, versions = VERSIONS, mapping = MAPPING } = {}) => [
  mapping, { args: ['secrets', 'describe'], json: details }, { args: ['secrets', 'versions', 'list'], json: versions },
];

test('history prints the version states and the rotation schedule, and nothing else about the secret', async t => {
  const { run } = setup(t, historyRoutes());
  const { code, stdout } = await run('history', [PROJECT, 'api-key']);
  assert.equal(code, 0);
  const { etag, ...newest } = VERSIONS[0];
  assert.deepEqual(JSON.parse(stdout), {
    project: PROJECT, name: NAME, createTime: DETAILS.createTime, rotation: DETAILS.rotation, versions: [newest, VERSIONS[1]],
  });
});

test('a secret without a rotation schedule shows null, not an empty schedule', async t => {
  const { run } = setup(t, historyRoutes({ details: { name: NAME } }));
  assert.equal(JSON.parse((await run('history', [PROJECT, 'api-key'])).stdout).rotation, null);
});

test('metadata that cannot be read or trusted gives no partial output and no provider text', async t => {
  const list = json => [MAPPING, { args: ['secrets', 'list'], json }];
  const good = { name: `projects/${PROJECT}/secrets/good` };
  for (const [what, name, routes, message] of [
    ['a failed list', 'list', [{ args: ['secrets', 'list'], ...FAILS }], /Check gcloud authentication, permissions and project/],
    ['a secret of another project', 'list', list([good, { name: `projects/999/secrets/${PRIVATE}` }]), /out-of-scope/],
    ['an entry without a name', 'list', list([good, { labels: PRIVATE }]), /malformed/],
    ['a denied project lookup', 'list', [{ args: ['projects', 'describe'], ...FAILS }, list([{ name: NAME }])[1]], /check project lookup permission/],
    ['a failed version list', 'history', [MAPPING, { args: ['secrets', 'versions', 'list'], ...FAILS }, { args: ['secrets', 'describe'], json: DETAILS }], /collection failed/],
    ['details of another secret', 'history', historyRoutes({ details: { name: `projects/${NUMBER}/secrets/${PRIVATE}` }, versions: [] }), /out-of-scope/],
    ['details from another project', 'history', historyRoutes({ details: { name: 'projects/999/secrets/api-key' }, versions: [] }), /out-of-scope/],
    ['an unknown version state', 'history', historyRoutes({ versions: [VERSIONS[0], { ...VERSIONS[1], state: PRIVATE }] }), /malformed/],
    ['an impossible date', 'history', historyRoutes({ details: { ...DETAILS, createTime: '2026-02-30T00:00:00Z' } }), /malformed/],
  ]) {
    const { run } = setup(t, routes);
    const { code, stdout, stderr } = await run(name, name === 'list' ? [PROJECT] : [PROJECT, 'api-key']);
    assert.deepEqual([code, stdout], [1, ''], what);
    assert.match(stderr, message, what);
    assert.ok(!stderr.includes(PRIVATE), what);
  }
});

// The trusted command: saves the value and its own arguments, and talks on both streams.
const CHILD = ['--', 'sh', '-c', 'printf %s "$GCP_SECRET_VALUE" > received; printf %s "$*" > arguments; echo "$GCP_SECRET_VALUE"; echo "$GCP_SECRET_VALUE" >&2', 'collector', '--as typed; $HOME'];
const payload = (value, encoding = 'base64') => ({ args: ['secrets', 'versions', 'access'], stdout: `${Buffer.from(value).toString(encoding)}\n` });
const helper = (...options) => [PROJECT, 'api-key', 'latest', 'GCP_SECRET_VALUE', ...options, ...CHILD];

test('run hands the exact value to the command and shows it nowhere', async t => {
  for (const [value, encoding] of [[PRIVATE, 'base64'], [` ${PRIVATE} "$HOME"\n`, 'base64'], ['\uFEFFpässwörd~~~???', 'base64url']]) {
    const { sandbox, run } = setup(t, [payload(value, encoding)]);
    const { code, stdout, stderr } = await run('run', helper());
    assert.deepEqual([code, stdout, stderr], [0, '', '']);
    assert.equal(sandbox.read('received'), value);
    assert.deepEqual(sandbox.files(), ['arguments', 'received']);
    assert.equal(sandbox.read('arguments'), '--as typed; $HOME');
  }
});

test('run asks for exactly the project, version and location it was given', async t => {
  const ACCESS = ['secrets', 'versions', 'access'];
  for (const [args, expected] of [
    [[PROJECT, 'api-key', 'latest', 'GCP_SECRET_VALUE'], [...ACCESS, 'latest', '--secret=api-key', `--project=${PROJECT}`]],
    [[PROJECT, 'api-key', '7', 'GCP_SECRET_VALUE', '--location=us-central1'], [...ACCESS, '7', '--secret=api-key', `--project=${PROJECT}`, '--location=us-central1']],
    [['--configured-project', 'api-key', 'latest', 'GCP_SECRET_VALUE'], [...ACCESS, 'latest', '--secret=api-key', '--project=configured-project-1']],
  ]) {
    const { sandbox, run } = setup(t, [{ args: ['config', 'get', 'project'], stdout: 'configured-project-1\n' }, payload('value')]);
    assert.equal((await run('run', [...args, ...CHILD])).code, 0);
    assert.deepEqual(sandbox.calls('gcloud').at(-1).args.slice(0, expected.length), expected);
    assert.equal(sandbox.calls('gcloud').length, args[0] === '--configured-project' ? 2 : 1);
  }
});

test('run does not start the command without a usable value', async t => {
  const access = answer => [{ args: ['secrets', 'versions', 'access'], ...answer }];
  const configured = answer => [{ args: ['config', 'get', 'project'], ...answer }, payload(PRIVATE)];
  for (const [what, routes, args, message] of [
    ['denied', access(FAILS), helper(), /Secret access failed/],
    ['empty', access({ stdout: '\n' }), helper(), /unsupported payload/],
    ['not base64', access({ stdout: `${PRIVATE}!\n` }), helper(), /unsupported payload/],
    ['binary', [payload(Buffer.from([0xff, 0xfe, 0x01]))], helper(), /unsupported payload/],
    ['with a NUL byte', [payload(`${PRIVATE}\0`)], helper(), /unsupported payload/],
    ['no configured project', configured({ stdout: '(unset)\n' }), ['--configured-project', ...helper().slice(1)], /Configured project lookup failed/],
    ['a failed project lookup', configured(FAILS), ['--configured-project', ...helper().slice(1)], /Configured project lookup failed/],
  ]) {
    const { sandbox, run } = setup(t, routes);
    const { code, stdout, stderr } = await run('run', args);
    assert.deepEqual([code, stdout], [1, ''], what);
    assert.match(stderr, message, what);
    assert.ok(!stderr.includes(PRIVATE), what);
    assert.deepEqual(sandbox.files(), [], `${what}: the command ran`);
  }
});

test('run reports a failing command without its output', async t => {
  const { run } = setup(t, [payload(PRIVATE)]);
  const { code, stdout, stderr } = await run('run', [...helper().slice(0, 4), '--', 'sh', '-c', 'echo "$GCP_SECRET_VALUE" >&2; exit 3']);
  assert.deepEqual([code, stdout, stderr], [1, '', 'Trusted command failed; command output suppressed.\n']);
});

test('invalid arguments exit 2 before gcloud is called', async t => {
  for (const [name, args] of [
    ['list', []], ['list', ['Not_A_Project']], ['list', [PROJECT, 'extra']],
    ['history', [PROJECT]], ['history', [PROJECT, '../other']], ['history', [PROJECT, 'api-key', 'extra']],
    ['run', []], ['run', helper().slice(0, 4)], ['run', [PROJECT, 'api-key', '0', ...helper().slice(3)]],
    ['run', [PROJECT, 'api-key', 'latest', 'LD_PRELOAD', ...CHILD]], ['run', helper('--location=us/../eu')],
    ['run', [...helper().slice(0, 4), '--', '--not-a-command']],
  ]) {
    const { sandbox, run } = setup(t, []);
    const { code, stdout, stderr } = await run(name, args);
    assert.deepEqual([code, stdout], [2, ''], `${name} ${args.join(' ')}`);
    assert.match(stderr, new RegExp(`^Usage: node ${name}\\.js <project-id`));
    assert.deepEqual(sandbox.calls(), []);
  }
});
