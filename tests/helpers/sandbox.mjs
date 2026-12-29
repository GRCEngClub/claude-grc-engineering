// Runs a plugin script the way a user does: a real process with its own empty
// HOME and working directory, and no way to reach the network or a real cloud
// CLI. Tests say what the outside world answers, then look at what the script
// printed, wrote and asked for.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const REPO = fileURLToPath(new URL('../../', import.meta.url));
export const repoPath = (...parts) => path.join(REPO, ...parts);

const HELPERS = fileURLToPath(new URL('./', import.meta.url));
const require = createRequire(import.meta.url);

export function createSandbox(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'grc-test-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const dirs = Object.fromEntries(['home', 'work', 'bin', 'stubs'].map(name => [name, path.join(root, name)]));
  for (const dir of Object.values(dirs)) fs.mkdirSync(dir);
  const callsFile = path.join(dirs.stubs, 'calls.jsonl');
  let usesFetch = false;

  const sandbox = {
    ...dirs,

    // Files under the working directory, or under HOME for paths starting with ~/.
    path: file => (file.startsWith('~/') ? path.join(dirs.home, file.slice(2)) : path.join(dirs.work, file)),
    write(file, content) {
      const target = sandbox.path(file);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, typeof content === 'string' ? content : JSON.stringify(content, null, 2));
      return target;
    },
    read: file => fs.readFileSync(sandbox.path(file), 'utf8'),
    readJson: file => JSON.parse(sandbox.read(file)),
    exists: file => fs.existsSync(sandbox.path(file)),
    mode: file => fs.statSync(sandbox.path(file)).mode & 0o777,
    // Every file below a directory, relative to it. Shows stray output.
    files(dir = '.') {
      const base = sandbox.path(dir);
      if (!fs.existsSync(base)) return [];
      return fs.readdirSync(base, { recursive: true, withFileTypes: true })
        .filter(entry => entry.isFile())
        .map(entry => path.relative(base, path.join(entry.parentPath, entry.name)).split(path.sep).join('/'))
        .sort();
    },

    // Puts a fake command on PATH. The first route whose `args` match answers:
    // an array matches a run of consecutive arguments, a RegExp the joined
    // command line. A route may give `responses`, used in turn (the last one
    // repeats). A call nothing matches fails, and `unexpectedCalls` lists it.
    stubCommand(name, routes) {
      const file = path.join(dirs.stubs, `${name}.json`);
      fs.writeFileSync(file, JSON.stringify(routes.map(serialiseRoute('args'))));
      const target = path.join(dirs.bin, name);
      fs.writeFileSync(target, `#!${process.execPath}\nrequire(${JSON.stringify(path.join(HELPERS, 'fake-command.cjs'))}).answer(${JSON.stringify({ name, file, callsFile })});\n`, { mode: 0o755 });
    },

    // Replaces fetch in the script's process. Routes match on `url` (a prefix,
    // or a RegExp) and optionally `method`, and answer with `status`, `json` or
    // `body`, and `headers`; or `error` to fail like a dropped connection.
    stubFetch(routes) {
      usesFetch = true;
      fs.writeFileSync(path.join(dirs.stubs, 'fetch.json'), JSON.stringify(routes.map(serialiseRoute('url'))));
    },

    calls: name => (fs.existsSync(callsFile) ? fs.readFileSync(callsFile, 'utf8').trim().split('\n').filter(Boolean).map(line => JSON.parse(line)) : [])
      .filter(call => !name || call.name === name),
    unexpectedCalls: () => sandbox.calls().filter(call => call.unexpected).map(call => call.line),

    // Resolves to { code, stdout, stderr }. `script` is relative to the repository.
    run(script, args = [], { env = {}, input = '', timeout = 20_000 } = {}) {
      const file = path.isAbsolute(script) ? script : repoPath(script);
      const preload = ['--import', pathToFileURL(path.join(HELPERS, 'fake-fetch.mjs')).href];
      const [command, prefix] = file.endsWith('.sh') ? ['bash', []]
        : file.endsWith('.py') ? ['python3', []]
          : [process.execPath, preload];
      const child = spawn(command, [...prefix, file, ...args], {
        cwd: dirs.work,
        timeout,
        env: {
          PATH: [dirs.bin, path.dirname(process.execPath), '/usr/bin', '/bin'].join(path.delimiter),
          HOME: dirs.home,
          USERPROFILE: dirs.home,
          TMPDIR: os.tmpdir(),
          TZ: 'UTC',
          LANG: 'C.UTF-8',
          PYTHONDONTWRITEBYTECODE: '1',
          GRC_TEST_CALLS: callsFile,
          ...(usesFetch ? { GRC_TEST_FETCH: path.join(dirs.stubs, 'fetch.json') } : {}),
          // Setup and status scripts call the vendor API from `node -`.
          ...(prefix.length ? {} : { NODE_OPTIONS: preload.join(' ') }),
          ...env,
        },
      });
      child.stdin.on('error', () => {});
      child.stdin.end(input);
      let stdout = '';
      let stderr = '';
      child.stdout.on('data', chunk => { stdout += chunk; });
      child.stderr.on('data', chunk => { stderr += chunk; });
      return new Promise((resolve, reject) => {
        child.on('error', reject);
        child.on('close', (code, signal) => (signal
          ? reject(new Error(`${script} was killed by ${signal} after ${timeout} ms\n${stderr}`))
          : resolve({ code, stdout, stderr })));
      });
    },

    // The Findings a connector cached for `source`, each checked against the schema.
    findings(source) {
      const dir = `~/.cache/claude-grc/findings/${source}`;
      const docs = sandbox.files(dir).filter(f => f.endsWith('.json')).flatMap(f => sandbox.readJson(`${dir}/${f}`));
      for (const doc of docs) assertValidFinding(doc);
      return docs;
    },
    lastRun: () => JSON.parse(sandbox.read('~/.cache/claude-grc/runs.log').trim().split('\n').at(-1)),
  };
  return sandbox;
}

const serialiseRoute = key => route => {
  const matcher = route[key];
  return { ...route, [key]: matcher instanceof RegExp ? { pattern: matcher.source, flags: matcher.flags } : matcher };
};

let validateFinding;
export function assertValidFinding(doc) {
  if (!validateFinding) {
    const Ajv = require('ajv/dist/2020').default;
    const ajv = new Ajv({ allErrors: true, strictRequired: false });
    require('ajv-formats')(ajv);
    validateFinding = ajv.compile(JSON.parse(fs.readFileSync(repoPath('schemas/finding.schema.json'), 'utf8')));
  }
  assert.ok(validateFinding(doc), `not a valid Finding: ${JSON.stringify(validateFinding.errors)}\n${JSON.stringify(doc, null, 2)}`);
}

// { 'CRY-05': 'fail', ... } for the findings about one resource. Throws when a
// control has two different answers, which a plain lookup would hide.
export function statuses(findings, resourceId) {
  const matching = findings.filter(d => resourceId === undefined || d.resource.id === resourceId);
  assert.ok(matching.length, `no finding for ${resourceId}; have ${findings.map(d => d.resource.id).join(', ')}`);
  const out = {};
  for (const { control_id: id, status } of matching.flatMap(d => d.evaluations)) {
    assert.ok(!(id in out) || out[id] === status, `${id} is both ${out[id]} and ${status}`);
    out[id] = status;
  }
  return out;
}

export function evaluation(findings, resourceId, controlId) {
  const found = findings.filter(d => d.resource.id === resourceId).flatMap(d => d.evaluations).find(e => e.control_id === controlId);
  assert.ok(found, `no ${controlId} evaluation for ${resourceId}`);
  return found;
}
