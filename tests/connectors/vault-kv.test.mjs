import assert from 'node:assert/strict';
import test from 'node:test';
import { createSandbox } from '../helpers/sandbox.mjs';

const RUN = 'plugins/connectors/vault-kv/scripts/run.js';
// Stands for anything that must not be repeated: a secret, or what Vault says on failure.
const PRIVATE = 'private-canary-7f3a';
const v1 = data => ({ json: { data } });
const v2 = (data, version = 7) => ({ json: { data: { data, metadata: { version, destroyed: false } } } });
// The trusted command: saves the value, its environment and arguments, and talks on both streams.
const CHILD = ['--', 'sh', '-c', 'printf %s "$VAULT_KV_VALUE" > received; env > environment; printf %s "$*" > arguments; cat received; cat received >&2', 'collector', '--as typed; $HOME'];
const TARGET = ['secret', 'evidence/service', 'api_key'];

function setup(t, answer) {
  const sandbox = createSandbox(t);
  sandbox.stubCommand('vault', answer ? [{ args: ['kv', 'get'], ...answer }] : []);
  return { sandbox, run: (args, env) => sandbox.run(RUN, args, { env }) };
}

test('the exact value of one field reaches the command and is shown nowhere', async t => {
  for (const [version, shape] of [['1', v1], ['2', v2]]) {
    for (const value of [PRIVATE, ` ${PRIVATE} "$HOME"\n`, 'pässwörd 🔑']) {
      const { sandbox, run } = setup(t, shape({ api_key: value, other: 'other-field' }));
      const { code, stdout, stderr } = await run([version, ...TARGET, ...CHILD]);
      assert.deepEqual([code, stdout, stderr], [0, '', '']);
      assert.equal(sandbox.read('received'), value);
      assert.ok(!sandbox.read('environment').includes('other-field'));
      assert.equal(sandbox.read('arguments'), '--as typed; $HOME');
      assert.deepEqual(sandbox.calls().map(call => call.args), [['kv', 'get', '-format=json', '-mount=secret', 'evidence/service']]);
    }
  }
});

test('the command does not inherit the Vault token', async t => {
  const { sandbox, run } = setup(t, v2({ api_key: 'value' }));
  await run(['2', ...TARGET, ...CHILD], { VAULT_TOKEN: PRIVATE, REGION: 'eu' });
  const environment = sandbox.read('environment');
  assert.ok(!environment.includes(PRIVATE));
  assert.match(environment, /^REGION=eu$/m);
});

test('a pinned version is requested, and used only if Vault confirms it', async t => {
  const pinned = ['2', ...TARGET, '--version=7', ...CHILD];
  const { sandbox, run } = setup(t, v2({ api_key: 'value' }, 7));
  assert.equal((await run(pinned)).code, 0);
  assert.equal(sandbox.read('received'), 'value');
  assert.ok(sandbox.calls()[0].args.includes('-version=7'));

  // The last one is a number JavaScript would round to 7.
  for (const version of ['8', '"7"', 'null', '7.0000000000000000001']) {
    const answer = { stdout: `{"data":{"data":{"api_key":"${PRIVATE}"},"metadata":{"version":${version}}}}` };
    const other = setup(t, answer);
    const { code, stdout, stderr } = await other.run(pinned);
    assert.deepEqual([code, stdout, stderr], [1, '', 'Vault returned an unsupported payload; provider output suppressed.\n'], version);
    assert.deepEqual(other.sandbox.files(), []);
  }
});

test('the command does not start without a usable value', async t => {
  for (const [what, answer, message, version = '2'] of [
    ['denied', { code: 2, stdout: PRIVATE, stderr: `Code: 403. Errors: ${PRIVATE}` }, /Vault access failed/],
    ['not JSON', { stdout: PRIVATE }, /unsupported payload/],
    ['deleted version', { json: { data: { data: null, metadata: { version: 7, deletion_time: '2026-01-01T00:00:00Z' } } } }, /unsupported payload/],
    ['missing field', v2({ other: PRIVATE }), /unsupported payload/],
    ['empty value', v2({ api_key: '' }), /unsupported payload/],
    ['not a string', v2({ api_key: { nested: PRIVATE } }), /unsupported payload/],
    ['NUL byte', v2({ api_key: `${PRIVATE}\0` }), /unsupported payload/],
    ['half a surrogate pair', { stdout: `{"data":{"data":{"api_key":"${PRIVATE}\\ud800"},"metadata":{"version":7}}}` }, /unsupported payload/],
    ['a KV v1 answer read as v2', v1({ api_key: PRIVATE }), /unsupported payload/],
    ['a KV v2 answer read as v1', v2({ api_key: PRIVATE }), /unsupported payload/, '1'],
  ]) {
    const { sandbox, run } = setup(t, answer);
    const { code, stdout, stderr } = await run([version, ...TARGET, ...CHILD]);
    assert.deepEqual([code, stdout], [1, ''], what);
    assert.match(stderr, message, what);
    assert.ok(!stderr.includes(PRIVATE), what);
    assert.deepEqual(sandbox.files(), [], `${what}: the command ran`);
  }
});

test('a failing command is reported without its output', async t => {
  const { run } = setup(t, v2({ api_key: PRIVATE }));
  const { code, stdout, stderr } = await run(['2', ...TARGET, '--', 'sh', '-c', 'echo "$VAULT_KV_VALUE" >&2; exit 3']);
  assert.deepEqual([code, stdout, stderr], [1, '', 'Trusted command failed; command output suppressed.\n']);
});

test('invalid arguments exit 2 before Vault is called', async t => {
  for (const args of [
    [], ['2', ...TARGET], ['3', ...TARGET, ...CHILD], ['2', 'secret', '../other', 'api_key', ...CHILD], ['2', 'secret', '-address=x', 'api_key', ...CHILD],
    ['2', ...TARGET, '--', '-c'], ['2', ...TARGET, '--version=0', ...CHILD], ['2', ...TARGET, '--version=latest', ...CHILD],
    // KV v1 keeps no versions.
    ['1', ...TARGET, '--version=7', ...CHILD],
  ]) {
    const { sandbox, run } = setup(t);
    const { code, stdout, stderr } = await run(args);
    assert.deepEqual([code, stdout], [2, ''], args.join(' '));
    assert.match(stderr, /^Usage: node run\.js <kv-version/);
    assert.deepEqual([sandbox.calls(), sandbox.files()], [[], []]);
  }
});
