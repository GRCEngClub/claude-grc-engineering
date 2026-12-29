import assert from 'node:assert/strict';
import test from 'node:test';
import { createSandbox } from '../helpers/sandbox.mjs';

const script = name => `plugins/connectors/onepassword-connector/scripts/${name}.js`;
const VAULT = 'a'.repeat(26);
const ITEM = 'b'.repeat(26);
const REFERENCE = `op://${VAULT}/${ITEM}/credential`;
// Stands for anything that must not be repeated: a secret, or what the 1Password CLI says on failure.
const PRIVATE = 'private-canary-7f3a';
const FAILS = { code: 1, stdout: PRIVATE, stderr: `[ERROR] ${PRIVATE}` };

function setup(t, routes) {
  const sandbox = createSandbox(t);
  sandbox.stubCommand('op', routes);
  return { sandbox, run: (name, args, env) => sandbox.run(script(name), args, { env }) };
}

// field.js and document.js do the same job for two kinds of item.
const HELPERS = [
  { name: 'field', target: [REFERENCE], command: ['read', '--no-newline', REFERENCE] },
  { name: 'document', target: [VAULT, ITEM], command: ['document', 'get', ITEM, '--vault', VAULT] },
];
// The trusted command: saves its input, environment and arguments, and talks on both streams.
const CHILD = ['--', 'sh', '-c', 'cat > received; env > environment; printf %s "$*" > arguments; cat received; cat received >&2', 'collector', '--as typed; $HOME'];

test('field and document pipe the exact value into the command and show it nowhere', async t => {
  for (const { name, target, command } of HELPERS) {
    for (const value of [PRIVATE, ` ${PRIVATE} "$HOME"\n\n`, 'pässwörd\0after a NUL byte']) {
      const { sandbox, run } = setup(t, [{ args: command, stdout: value }]);
      const { code, stdout, stderr } = await run(name, [...target, ...CHILD]);
      assert.deepEqual([code, stdout, stderr], [0, '', ''], name);
      assert.equal(sandbox.read('received'), value);
      assert.ok(!sandbox.read('environment').includes(PRIVATE));
      assert.equal(sandbox.read('arguments'), '--as typed; $HOME');
      assert.deepEqual(sandbox.calls().map(call => call.args), [command]);
    }
  }
});

test('the command does not inherit the 1Password credentials', async t => {
  for (const { name, target, command } of HELPERS) {
    const { sandbox, run } = setup(t, [{ args: command, stdout: 'value' }]);
    await run(name, [...target, ...CHILD], { OP_SERVICE_ACCOUNT_TOKEN: PRIVATE, OP_SESSION_example: PRIVATE, REGION: 'eu' });
    const environment = sandbox.read('environment');
    assert.doesNotMatch(environment, /^OP_/m);
    assert.match(environment, /^REGION=eu$/m);
  }
});

test('the command does not start when 1Password fails, even if it printed something', async t => {
  for (const { name, target, command } of HELPERS) {
    const { sandbox, run } = setup(t, [{ args: command, ...FAILS }]);
    const { code, stdout, stderr } = await run(name, [...target, ...CHILD]);
    assert.deepEqual([code, stdout, stderr], [1, '', `1Password ${name} retrieval failed; provider output suppressed.\n`]);
    assert.deepEqual(sandbox.files(), []);
  }
});

test('a failing command is reported without its output', async t => {
  for (const { name, target, command } of HELPERS) {
    const { run } = setup(t, [{ args: command, stdout: PRIVATE }]);
    const { code, stdout, stderr } = await run(name, [...target, '--', 'sh', '-c', 'cat >&2; exit 3']);
    assert.deepEqual([code, stdout, stderr], [1, '', 'Trusted command failed; command output suppressed.\n']);
  }
});

test('names, options and incomplete commands are refused before 1Password is called', async t => {
  for (const [name, args] of [
    ['field', []], ['field', [REFERENCE]], ['field', [REFERENCE, 'sh']], ['field', [REFERENCE, '--', '--account=other']],
    ['field', ['op://MyVault/MyItem/credential', ...CHILD]], ['field', [`${REFERENCE}?attribute=otp`, ...CHILD]],
    ['document', []], ['document', [VAULT, ITEM]], ['document', ['MyVault', 'MyDocument', ...CHILD]], ['document', [VAULT, '--account=other', ...CHILD]],
  ]) {
    const { sandbox, run } = setup(t, []);
    const { code, stdout, stderr } = await run(name, args);
    assert.deepEqual([code, stdout], [2, ''], `${name} ${args.join(' ')}`);
    assert.match(stderr, new RegExp(`^Usage: node ${name}\\.js`));
    assert.deepEqual([sandbox.calls(), sandbox.files()], [[], []]);
  }
});

test('field accepts a section in the reference', async t => {
  const reference = `op://${VAULT}/${ITEM}/Service account/API key`;
  const { sandbox, run } = setup(t, [{ args: ['read', '--no-newline', reference], stdout: 'value' }]);
  assert.equal((await run('field', [reference, ...CHILD])).code, 0);
  assert.equal(sandbox.read('received'), 'value');
});

test('run leaves resolving to `op run`, with the command passed on as typed', async t => {
  for (const name of ['CONNECTOR_TOKEN', 'TOKEN', 'API_TOKEN', 'API_KEY', 'ACCESS_TOKEN', 'PASSWORD']) {
    const { sandbox, run } = setup(t, [{ args: ['run'], stdout: PRIVATE, stderr: PRIVATE }]);
    const { code, stdout, stderr } = await run('run', ['--', 'collector', '--option', 'a b; $HOME'], { [name]: 'op://MyVault/MyItem/credential' });
    assert.deepEqual([code, stdout, stderr], [0, '', ''], name);
    assert.deepEqual(sandbox.calls().map(call => call.args), [['run', '--', 'collector', '--option', 'a b; $HOME']]);
  }
});

test('run refuses references that `op run` would resolve into anything but a supported variable', async t => {
  const reference = 'op://MyVault/MyItem/credential';
  for (const [env, message] of [
    [{}, /Set a supported secret variable/],
    [{ TOKEN: 'a-literal-value' }, /Set a supported secret variable/],
    [{ TOKEN: reference, NODE_OPTIONS_EXTRA: reference }, /allowed only as complete values in supported secret variables/],
    [{ TOKEN: `Bearer ${reference}` }, /allowed only as complete values in supported secret variables/],
  ]) {
    const { sandbox, run } = setup(t, []);
    const { code, stdout, stderr } = await run('run', ['--', 'collector'], env);
    assert.deepEqual([code, stdout], [2, '']);
    assert.match(stderr, message);
    assert.deepEqual(sandbox.calls(), []);
  }
});

test('run reports a failure without repeating what was printed', async t => {
  const { run } = setup(t, [{ args: ['run'], ...FAILS }]);
  const env = { TOKEN: 'op://MyVault/MyItem/credential' };
  const failed = await run('run', ['--', 'collector'], env);
  assert.deepEqual([failed.code, failed.stdout, failed.stderr], [1, '', '1Password run failed; provider and command output suppressed.\n']);
  const usage = await run('run', ['collector'], env);
  assert.equal(usage.code, 2);
  assert.match(usage.stderr, /^Usage: node run\.js -- /);
});
