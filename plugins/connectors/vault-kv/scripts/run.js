#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { TextDecoder } from 'node:util';

const rawArgs = process.argv.slice(2);
const sepIndex = rawArgs.indexOf('--');
const beforeSep = sepIndex === -1 ? rawArgs : rawArgs.slice(0, sepIndex);
if (beforeSep.includes('--help') || beforeSep.includes('-h')) {
  console.log('Usage: node run.js <kv-version: 1|2> <mount> <path> <field> [--version=N] -- <trusted-command> [args...]\n\nReads one Vault KV field into VAULT_KV_VALUE for a trusted local command with suppressed output.');
  process.exit(0);
}
const [version, mount, path, field, ...rest] = rawArgs;
let pinnedVersion;
if (rest[0]?.startsWith('--version=')) pinnedVersion = rest.shift().slice('--version='.length);
const [separator, command, ...args] = rest;
const safePath = value => typeof value === 'string' && value.length <= 512 &&
  /^[A-Za-z0-9_][A-Za-z0-9_./-]*$/.test(value) &&
  value.split('/').every(part => part && part !== '.' && part !== '..');
if (!['1', '2'].includes(version) || !safePath(mount) || !safePath(path) || !/^[A-Za-z0-9_][A-Za-z0-9_.-]{0,127}$/.test(field || '') ||
    (pinnedVersion !== undefined && (version !== '2' || !/^[1-9][0-9]{0,9}$/.test(pinnedVersion) || Number(pinnedVersion) > 2147483647)) ||
    separator !== '--' || !command || command.startsWith('-')) {
  console.error('Usage: node run.js <kv-version: 1|2> <mount> <path> <field> [--version=N] -- <trusted-command> [args...]');
  process.exit(2);
}
const result = spawnSync('vault', ['kv', 'get', '-format=json', `-mount=${mount}`, ...(pinnedVersion === undefined ? [] : [`-version=${pinnedVersion}`]), path], {
  shell: false, stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 1024 * 1024,
  timeout: 15000, killSignal: 'SIGKILL',
});
if (result.error || result.signal || result.status !== 0) {
  console.error('Vault access failed; provider output suppressed.');
  process.exit(1);
}
let value;
try {
  // Preserve the original metadata token: JSON.parse can round a fractional
  // number to the requested integer. Older runtimes without context.source
  // fail closed for pinned reads rather than trusting a rounded value.
  const sources = new WeakMap();
  const response = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(result.stdout), function (key, value, context) {
    if (key === 'version') sources.set(this, context?.source);
    return value;
  });
  const isObject = x => x !== null && typeof x === 'object' && !Array.isArray(x);
  if (!isObject(response) || !isObject(response.data)) throw new Error();
  const data = version === '2' ? response.data.data : response.data;
  if (version === '2' && (!isObject(response.data.metadata) || !isObject(data))) throw new Error();
  if (pinnedVersion !== undefined && sources.get(response.data.metadata) !== pinnedVersion) throw new Error();
  if (!Object.hasOwn(data, field) || typeof data[field] !== 'string') throw new Error();
  value = data[field];
  // JSON can encode unpaired UTF-16 surrogates, which Node would silently
  // replace with U+FFFD when passing the value through the environment.
  if (!value || value.includes('\0') || Buffer.from(value, 'utf8').toString('utf8') !== value) throw new Error();
} catch {
  console.error('Vault returned an unsupported payload; provider output suppressed.');
  process.exit(1);
} finally {
  result.stdout.fill(0);
}
const env = { ...process.env, VAULT_KV_VALUE: value };
delete env.VAULT_TOKEN;
const child = spawnSync(command, args, { shell: false, stdio: 'ignore', env });
if (child.error || child.signal || child.status !== 0) {
  console.error('Trusted command failed; command output suppressed.');
  process.exit(1);
}
