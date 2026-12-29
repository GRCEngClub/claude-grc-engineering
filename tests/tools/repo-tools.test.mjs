import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { createSandbox, repoPath } from '../helpers/sandbox.mjs';
import { installCrosswalk } from '../helpers/scf.mjs';

const MARKETPLACE = '.claude-plugin/marketplace.json';

// The repo tools edit the clone they live in, so each test gives them their own.
function clone(t) {
  const sandbox = createSandbox(t);
  for (const part of ['tools', '.claude-plugin', 'plugins/personas/engineer', 'plugins/frameworks/soc2']) {
    fs.cpSync(repoPath(part), sandbox.path(part), { recursive: true, filter: source => !source.includes('readme-video') });
  }
  const env = installCrosswalk(sandbox);
  return { sandbox, tool: (name, ...args) => sandbox.run(sandbox.path(`tools/${name}`), args, { env }) };
}

test('scaffolding a framework only adds lines to marketplace.json', async t => {
  const { sandbox, tool } = clone(t);
  const before = sandbox.read(MARKETPLACE);
  const { code, stderr } = await tool('scaffold-framework.js', 'general-aicpa-tsc-2017', '--slug=new-framework');
  assert.equal(code, 0, stderr);

  const after = sandbox.read(MARKETPLACE);
  const kept = after.split('\n');
  for (const line of before.trimEnd().split('\n').slice(0, -3)) assert.equal(kept.shift(), line);
  const added = JSON.parse(after).plugins;
  assert.equal(added.length, JSON.parse(before).plugins.length + 1);
  assert.deepEqual([added.at(-1).name, added.at(-1).source], ['new-framework', './plugins/frameworks/new-framework']);
  assert.match(after, /\n {2}\]\n\}\n$/);
});

for (const depth of ['stub', 'reference']) {
  test(`a ${depth} plugin is complete: valid manifest, current version, no unfilled placeholders`, async t => {
    const { sandbox, tool } = clone(t);
    await tool('scaffold-framework.js', 'general-aicpa-tsc-2017', '--slug=new-framework', `--depth=${depth}`);
    const root = 'plugins/frameworks/new-framework';
    const manifest = sandbox.readJson(`${root}/.claude-plugin/plugin.json`);
    assert.equal(manifest.version, sandbox.readJson(MARKETPLACE).metadata.version);
    assert.deepEqual([manifest.metadata.framework.scf_framework_id, manifest.metadata.framework.depth], ['general-aicpa-tsc-2017', depth]);

    const skills = sandbox.files(root).filter(f => f.endsWith('SKILL.md'));
    assert.ok(skills.length >= (depth === 'stub' ? 2 : 4), skills.join());
    for (const file of sandbox.files(root)) assert.doesNotMatch(sandbox.read(`${root}/${file}`), /\{\{\w+\}\}/, file);
    for (const skill of skills) {
      assert.match(sandbox.read(`${root}/${skill}`), new RegExp(`^name: ${path.basename(path.dirname(skill))}$`, 'm'));
    }
  });
}

test('scaffolding refuses to replace a plugin, and --force does not register it twice', async t => {
  const { sandbox, tool } = clone(t);
  const before = sandbox.files('plugins/frameworks');
  assert.equal((await tool('scaffold-framework.js', 'general-aicpa-tsc-2017', '--slug=soc2')).code, 3);
  assert.deepEqual(sandbox.files('plugins/frameworks'), before);

  const marketplace = sandbox.read(MARKETPLACE);
  assert.equal((await tool('scaffold-framework.js', 'general-aicpa-tsc-2017', '--slug=soc2', '--force')).code, 0);
  assert.equal(sandbox.read(MARKETPLACE), marketplace);
});

test('--dry-run and an unknown framework write nothing', async t => {
  const { sandbox, tool } = clone(t);
  const before = [sandbox.files('plugins/frameworks'), sandbox.read(MARKETPLACE)];
  const dry = await tool('scaffold-framework.js', 'general-aicpa-tsc-2017', '--slug=new-framework', '--dry-run');
  assert.equal(dry.code, 0);
  assert.match(dry.stdout, /new-framework/);
  const unknown = await tool('scaffold-framework.js', 'synthetic-iso');
  assert.equal(unknown.code, 2);
  assert.match(unknown.stderr, /Closest matches:[^]*general-aicpa-tsc-2017/);
  assert.deepEqual([sandbox.files('plugins/frameworks'), sandbox.read(MARKETPLACE)], before);
});

test('bump-version sets one version everywhere, the scaffold templates included', async t => {
  const { sandbox, tool } = clone(t);
  const sources = sandbox.readJson(MARKETPLACE).plugins.map(p => p.source).filter(source => typeof source === 'string');
  for (const source of sources) fs.cpSync(repoPath(source, '.claude-plugin'), sandbox.path(`${source}/.claude-plugin`), { recursive: true });
  const { code, stderr } = await tool('bump-version.mjs', '9.8.7');
  assert.equal(code, 0, stderr);
  assert.equal(sandbox.readJson(MARKETPLACE).metadata.version, '9.8.7');
  const manifests = [...sandbox.files('plugins').map(f => `plugins/${f}`), ...sandbox.files('tools').map(f => `tools/${f}`)]
    .filter(f => /plugin\.json(\.tmpl)?$/.test(f));
  assert.equal(manifests.length, sources.length + 2);
  for (const file of manifests) assert.match(sandbox.read(file), /"version":\s*"9\.8\.7"/, file);
});

test('bump-version rejects a version that is not x.y.z', async t => {
  const { sandbox, tool } = clone(t);
  const before = sandbox.read(MARKETPLACE);
  for (const version of ['1.2', 'v1.2.3', '']) assert.notEqual((await tool('bump-version.mjs', version)).code, 0, version);
  assert.equal(sandbox.read(MARKETPLACE), before);
});
