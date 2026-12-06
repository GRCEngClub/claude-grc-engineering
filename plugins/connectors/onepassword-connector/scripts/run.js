#!/usr/bin/env node
import { spawnSync } from 'node:child_process';

const rawArgs = process.argv.slice(2);
const sepIndex = rawArgs.indexOf('--');
const beforeSep = sepIndex === -1 ? rawArgs : rawArgs.slice(0, sepIndex);
if (beforeSep.includes('--help') || beforeSep.includes('-h')) {
  console.log('Usage: node run.js -- <trusted-command> [args...]\n\nRuns a trusted local command via `op run` with op:// references from allowed environment variables and suppressed output.');
  process.exit(0);
}
const args = rawArgs;
if (args[0] !== '--' || !args[1] || args[1].startsWith('-')) {
  console.error('Usage: node run.js -- <trusted-command> [args...]');
  process.exit(2);
}
const allowed = new Set(['CONNECTOR_TOKEN', 'TOKEN', 'API_TOKEN', 'API_KEY', 'ACCESS_TOKEN', 'PASSWORD']);
let hasReference = false;
for (const [name, value] of Object.entries(process.env)) {
  if (!value.includes('op://')) continue;
  if (!allowed.has(name) || !value.startsWith('op://')) {
    console.error('References are allowed only as complete values in supported secret variables.');
    process.exit(2);
  }
  hasReference = true;
}
if (!hasReference) {
  console.error('Set a supported secret variable to an op:// reference.');
  process.exit(2);
}
const result = spawnSync('op', ['run', '--', ...args.slice(1)], {
  shell: false,
  stdio: 'ignore',
  env: process.env,
});
if (result.error || result.signal || result.status !== 0) {
  console.error('1Password run failed; provider and command output suppressed.');
  process.exit(1);
}
