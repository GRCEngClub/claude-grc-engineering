#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { TextDecoder } from 'node:util';

const args = process.argv.slice(2);
const sepIndex = args.indexOf('--');
const preSeparator = sepIndex === -1 ? args : args.slice(0, sepIndex);
if (preSeparator.includes('--help') || preSeparator.includes('-h')) {
  process.stdout.write(`Usage: node run.js <project-id|--configured-project> <secret-id> <latest|version> GCP_SECRET_VALUE [--location=LOCATION] -- <trusted-command> [args...]

Inject a GCP Secret Manager payload into GCP_SECRET_VALUE for a trusted local command.

Options:
  --configured-project  Use the active gcloud project instead of an explicit project ID
  --location=LOCATION   Read a regional secret instead of a global secret
  -h, --help            Show this help message and exit (must appear before --)
`);
} else {
  const [projectArg, secret, version, variable] = args;
  const locationArg = args[4]?.startsWith('--location=') ? args[4] : undefined;
  const [separator, command, ...commandArgs] = args.slice(locationArg ? 5 : 4);
  const projectPattern = /^[a-z][a-z0-9-]{4,28}[a-z0-9](?![\s\S])/;
  // Restrict the argument to a single location identifier; GCP validates existence.
  const locationPattern = /^--location=[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?(?![\s\S])/;
  if (!(projectArg === '--configured-project' || projectPattern.test(projectArg || '')) || !/^[A-Za-z0-9_-]{1,255}$/.test(secret || '') ||
      !/^(?:latest|[1-9][0-9]*)$/.test(version || '') || variable !== 'GCP_SECRET_VALUE' ||
      (locationArg && !locationPattern.test(locationArg)) || separator !== '--' || !command || command.startsWith('-')) {
    console.error('Usage: node run.js <project-id|--configured-project> <secret-id> <latest|version> GCP_SECRET_VALUE [--location=LOCATION] -- <trusted-command> [args...]');
    process.exit(2);
  }
  let project = projectArg;
  if (projectArg === '--configured-project') {
    const config = spawnSync('gcloud', ['config', 'get', 'project', '--quiet'], {
      encoding: 'utf8', shell: false, stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 4096, timeout: 15000, killSignal: 'SIGKILL',
    });
    const configured = config.stdout?.replace(/\r?\n$/, '');
    if (config.error || config.signal || config.status !== 0 || !projectPattern.test(configured || '')) {
      console.error('Configured project lookup failed or returned an invalid project ID; provider output suppressed.');
      process.exit(1);
    }
    project = configured;
  }
  const result = spawnSync('gcloud', ['secrets', 'versions', 'access', version, `--secret=${secret}`, `--project=${project}`, ...(locationArg ? [locationArg] : []), '--format=get(payload.data)', '--quiet'], {
    encoding: 'utf8', shell: false, stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 1024 * 1024, timeout: 15000, killSignal: 'SIGKILL',
  });
  if (result.error || result.signal || result.status !== 0) {
    console.error('Secret access failed; provider output suppressed.');
    process.exit(1);
  }
  let value;
  try {
    const encoded = result.stdout.trim();
    if (!/^(?:[A-Za-z0-9_-]{2,}|[A-Za-z0-9+/]{2,})={0,2}$/.test(encoded)) throw new Error();
    const normalized = encoded.replace(/-/g, '+').replace(/_/g, '/');
    const bytes = Buffer.from(normalized, 'base64');
    const canonical = bytes.toString('base64');
    if (normalized.includes('=') ? normalized !== canonical : normalized !== canonical.replace(/=+$/, '')) throw new Error();
    // A leading BOM is part of the secret, not a text encoding signature.
    value = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
    bytes.fill(0);
    if (value.includes('\0')) throw new Error();
  } catch {
    console.error('Secret access returned an unsupported payload; provider output suppressed.');
    process.exit(1);
  }
  const child = spawnSync(command, commandArgs, { shell: false, stdio: 'ignore', env: { ...process.env, [variable]: value } });
  if (child.error || child.signal || child.status !== 0) {
    console.error('Trusted command failed; command output suppressed.');
    process.exit(1);
  }
}
