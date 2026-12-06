#!/usr/bin/env node
import { spawnSync } from 'node:child_process';

const rawArgs = process.argv.slice(2);
const sepIndex = rawArgs.indexOf('--');
const beforeSep = sepIndex === -1 ? rawArgs : rawArgs.slice(0, sepIndex);
if (beforeSep.includes('--help') || beforeSep.includes('-h')) {
  console.log('Usage: node document.js <vault-id> <document-id> -- <trusted-command> [args...]\n\nRetrieves one 1Password Document item via `op document get` into a trusted command\'s stdin with suppressed output.');
  process.exit(0);
}
const args = rawArgs;
const id = /^[A-Za-z0-9]{26}$/;
if (args.length < 4 || !id.test(args[0]) || !id.test(args[1]) ||
    args[2] !== '--' || !args[3] || args[3].startsWith('-')) {
  console.error('Usage: node document.js <vault-id> <document-id> -- <trusted-command> [args...]');
  process.exit(2);
}
const document = spawnSync('op', ['document', 'get', args[1], '--vault', args[0]], {
  shell: false, stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 10 * 1024 * 1024,
  timeout: 120_000, killSignal: 'SIGKILL',
});
if (document.error || document.signal || document.status !== 0) {
  console.error('1Password document retrieval failed; provider output suppressed.');
  process.exit(1);
}
const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('OP_')));
const result = spawnSync(args[3], args.slice(4), {
  shell: false, input: document.stdout, stdio: ['pipe', 'ignore', 'ignore'], env,
  timeout: 300_000, killSignal: 'SIGKILL',
});
if (result.error || result.signal || result.status !== 0) {
  console.error('Trusted command failed; command output suppressed.');
  process.exit(1);
}
