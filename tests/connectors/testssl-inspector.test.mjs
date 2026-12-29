import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { createSandbox } from '../helpers/sandbox.mjs';

const SCAN = 'plugins/connectors/testssl-inspector/scripts/scan.js';
const SETUP = 'plugins/connectors/testssl-inspector/scripts/setup.sh';
const STATUS = 'plugins/connectors/testssl-inspector/scripts/status.sh';
const CONFIG = '~/.config/claude-grc/connectors/testssl-inspector.yaml';
const CACHE = '~/.cache/claude-grc/findings/testssl-inspector';
// What testssl.sh prints for --version: bold, also when piped.
const BANNER = '\n\x1b[1m####\x1b[m\n    \x1b[1mtestssl.sh\x1b[m version \x1b[1m3.2.1\x1b[m from \x1b[1mhttps://testssl.sh/\x1b[m\n';

const entry = (id, severity, finding = `${id} text`, over = {}) => ({ id, severity, finding, ...over });
const report = (...entries) => ({ scanResult: [{ targetHost: 'www.example.com', ip: '192.0.2.1', port: '443', service: 'HTTP', protocols: entries }] });
const UNREACHABLE = { scanResult: [entry('scanProblem', 'FATAL', "Can't connect to '192.0.2.9:443'")] };

// A stand-in for testssl.sh, which reports into a file and exits non-zero when it finds something.
// `reports` maps a target to its report; a string is written as is, and an unknown target writes nothing.
function setup(t, reports = {}) {
  const sandbox = createSandbox(t);
  const data = path.join(sandbox.stubs, 'reports.json');
  const log = path.join(sandbox.stubs, 'testssl.log');
  fs.writeFileSync(data, JSON.stringify(reports));
  fs.writeFileSync(log, '');
  fs.writeFileSync(path.join(sandbox.bin, 'testssl.sh'), `#!${process.execPath}
const fs = require('fs');
const args = process.argv.slice(2);
if (args[0] === '--version') { process.stdout.write(${JSON.stringify(BANNER)}); process.exit(0); }
fs.appendFileSync(${JSON.stringify(log)}, args.join(' ') + '\\n');
const report = JSON.parse(fs.readFileSync(${JSON.stringify(data)}))[args.at(-1)];
if (report !== undefined) fs.writeFileSync(args[args.indexOf('--jsonfile-pretty') + 1], typeof report === 'string' ? report : JSON.stringify(report));
process.exit(1);
`, { mode: 0o755 });
  return {
    sandbox,
    commands: () => fs.readFileSync(log, 'utf8').trim().split('\n'),
    // Without a crosswalk the scan would try the network, so tests that are not about it use --scf-only.
    scan: (...args) => sandbox.run(SCAN, ['--scf-only', '--quiet', ...args]),
  };
}
const scf = (doc, id) => doc.evaluations.filter(e => e.control_id === id).map(e => [e.status, e.severity]);

test('only what testssl judged good passes; what it judged bad fails with the same severity', async t => {
  const { sandbox, scan } = setup(t, { 'www.example.com': report(
    entry('SSLv3', 'OK', 'not offered'), entry('cert_expirationStatus', 'HIGH', 'expires < 15 days (3)'),
    entry('heartbleed', 'CRITICAL', 'VULNERABLE', { cve: 'CVE-2014-0160' }), entry('LUCKY13', 'LOW', 'potentially vulnerable', { cve: 'CVE-2013-0169' }),
    entry('ROBOT', 'OK', 'not vulnerable', { cve: 'CVE-2017-13099' }),
  ) });
  const { code, stdout } = await scan('--target=www.example.com');
  assert.equal(code, 0);
  const [doc] = sandbox.findings('testssl-inspector');
  assert.deepEqual([doc.resource.id, doc.resource.uri], ['www.example.com:443', 'https://www.example.com:443/']);
  assert.match(doc.source_version, /testssl-3\.2\.1$/);
  assert.deepEqual(scf(doc, 'CRY-01'), [['pass', 'info']]);
  assert.deepEqual(scf(doc, 'CRY-08'), [['fail', 'high']]);
  assert.deepEqual(scf(doc, 'VPM-01'), [['fail', 'critical'], ['fail', 'low'], ['pass', 'info']]);
  // The triage list holds problems, not every CVE that was ruled out.
  assert.deepEqual(doc.findings.map(f => f.id), ['testssl-inspector-heartbleed', 'testssl-inspector-LUCKY13']);
  // Issue 327: only failing evaluations are counted by severity.
  assert.match(stdout, /^testssl-inspector: 1 target, 1 resource, 10 evaluations, 5 failing \(2 critical, 1 high, 0 medium, 2 low\)\. →/);
  assert.equal(sandbox.lastRun().failing_severities.info, 0);
});

test('facts testssl does not judge are left out, and tests it could not do are inconclusive', async t => {
  const { sandbox, scan } = setup(t, { 'www.example.com': report(
    entry('cookie_secure', 'INFO', '1/3 at / marked as secure'), entry('HSTS', 'OK', '365 days'),
    entry('BREACH', 'WARN', "couldn't test, no HTTP response"),
  ) });
  await scan('www.example.com');
  const [doc] = sandbox.findings('testssl-inspector');
  assert.deepEqual(scf(doc, 'WEB-03'), [['pass', 'info']]);
  assert.deepEqual(scf(doc, 'VPM-01'), [['inconclusive', 'medium']]);
  assert.ok(!JSON.stringify(doc).includes('marked as secure'));
});

test('an endpoint that cannot be reached is inconclusive with testssl\'s reason, and the exit code says how many failed', async t => {
  const { sandbox, scan } = setup(t, { 'www.example.com': report(entry('SSLv3', 'OK')), 'down.example.com': UNREACHABLE, 'odd.example.com': '{"scanResult": [' });
  const partial = await scan('--target=www.example.com', '--target=down.example.com', '--target=odd.example.com', '--target=silent.example.com');
  assert.equal(partial.code, 4);
  assert.match(partial.stdout, /4 targets.*3 scan errors/);
  const docs = Object.fromEntries(sandbox.findings('testssl-inspector').map(d => [d.resource.id.split('.')[0], d.evaluations]));
  assert.deepEqual(docs.down.map(e => [e.status, e.message]), [['inconclusive', "testssl.sh could not scan this endpoint: Can't connect to '192.0.2.9:443'"]]);
  for (const name of ['odd', 'silent']) assert.deepEqual(docs[name].map(e => e.status), ['inconclusive']);
  // The raw reports, broken ones included, do not stay among the findings.
  assert.deepEqual(sandbox.files(CACHE).filter(f => f.includes('raw')), []);

  assert.equal((await scan('--target=down.example.com')).code, 3);
});

test('an endpoint without any recognised result is inconclusive', async t => {
  const { sandbox, scan } = setup(t, { 'www.example.com': report(entry('something_new', 'OK')) });
  assert.equal((await scan('--target=www.example.com')).code, 0);
  assert.deepEqual(sandbox.findings('testssl-inspector')[0].evaluations.map(e => e.status), ['inconclusive']);
});

const crosswalk = id => ({ url: new RegExp(`/api/crosswalks/${id}`), json: { scf_to_framework: { mappings: { 'CRY-08': ['X-1'] } } } });
const summary = { url: /\/api\/summary\.json/, json: { scf_version: '2026.1' } };
const frameworks = doc => [...new Set(doc.evaluations.map(e => e.control_framework))].sort();
const CERT = { 'www.example.com': report(entry('cert_chain_of_trust', 'OK')) };

test('controls fan out through the SCF crosswalk, which is then reused offline', async t => {
  const { sandbox } = setup(t, CERT);
  sandbox.stubFetch([summary, crosswalk('general-nist'), crosswalk('general-aicpa'), { url: /crosswalks/, status: 503 }]);
  const first = await sandbox.run(SCAN, ['--target=www.example.com', '--quiet']);
  assert.ok(!first.stdout.includes('fallback'));
  assert.deepEqual(frameworks(sandbox.findings('testssl-inspector')[0]), ['NIST-800-53-r5', 'SCF', 'SOC2-TSC-2017']);
  assert.equal(sandbox.lastRun().scf_expansion.scf_version, '2026.1');

  const requests = sandbox.calls('fetch').length;
  await sandbox.run(SCAN, ['--target=www.example.com', '--quiet', '--offline']);
  assert.equal(sandbox.calls('fetch').length, requests);
});

for (const [name, routes] of [
  ['the crosswalk service is down', [{ url: /./, status: 503 }]],
  ['only its summary can be read', [summary, { url: /crosswalks/, status: 503 }]],
]) {
  test(`when ${name}, the built-in table is used and the summary says so`, async t => {
    const { sandbox } = setup(t, CERT);
    sandbox.stubFetch(routes);
    assert.match((await sandbox.run(SCAN, ['--target=www.example.com', '--quiet'])).stdout, /framework fallback used/);
    assert.deepEqual(frameworks(sandbox.findings('testssl-inspector')[0]), ['ISO-27002-2022', 'NIST-800-53-r5', 'PCI-DSS-4.0', 'SCF', 'SOC2-TSC-2017']);
  });
}

test('--scf-only gives SCF controls only, without touching the network', async t => {
  const { sandbox, scan } = setup(t, CERT);
  assert.ok(!(await scan('--target=www.example.com')).stdout.includes('fallback'));
  assert.deepEqual(frameworks(sandbox.findings('testssl-inspector')[0]), ['SCF']);
  assert.deepEqual(sandbox.unexpectedCalls(), []);
});

for (const [args, scanned, uri] of [
  [['--target=mail.example.com', '--starttls=smtp'], 'mail.example.com:25', 'starttls+smtp://mail.example.com:25/'],
  [['--target=mail.example.com:587', '--starttls=smtp'], 'mail.example.com:587', 'starttls+smtp://mail.example.com:587/'],
  [['--target=[2001:db8::1]', '--starttls=imap'], '[2001:db8::1]:143', 'starttls+imap://[2001:db8::1]:143/'],
  [['--target=[2001:db8::1]:8443', '--fast'], '[2001:db8::1]:8443', 'https://[2001:db8::1]:8443/'],
]) {
  test(`${args.join(' ')} scans ${scanned}`, async t => {
    const { sandbox, scan, commands } = setup(t, { [scanned]: report(entry('SSLv3', 'OK')) });
    assert.equal((await scan(...args)).code, 0);
    assert.equal(sandbox.findings('testssl-inspector')[0].resource.uri, uri);
    assert.equal(commands()[0].includes('--starttls'), args.some(a => a.startsWith('--starttls')));
    assert.equal(commands()[0].includes('--fast'), args.includes('--fast'));
  });
}

test('usage errors and a missing setup are told apart', async t => {
  const { sandbox, scan } = setup(t);
  assert.equal((await scan()).code, 5);
  sandbox.write(CONFIG, 'version: 1\ntargets:\n  # add targets as: - host[:port]\n');
  assert.equal((await scan()).code, 2);
  assert.equal((await scan('--targets=x')).code, 2);
  const smtps = await scan('--target=mail.example.com', '--starttls=smtps');
  assert.equal(smtps.code, 2);
  assert.match(smtps.stderr, /implicit TLS.*--target=host:465/);
});

test('without testssl.sh it explains how to install it and exits 3', async t => {
  const { sandbox, scan } = setup(t);
  fs.rmSync(path.join(sandbox.bin, 'testssl.sh'));
  for (const result of [await scan('--target=www.example.com'), await sandbox.run(SETUP)]) {
    assert.equal(result.code, 3);
    assert.match(result.stderr, /brew install testssl/);
  }
  assert.ok(!sandbox.exists(CONFIG));
});

test('setup records the version and targets, scan uses them, and status counts them', async t => {
  const { sandbox, scan } = setup(t, { 'www.example.com': report(entry('SSLv3', 'OK')), 'api.example.com:8443': report(entry('SSLv3', 'OK')) });
  const result = await sandbox.run(SETUP, ['--target=www.example.com', '--target=api.example.com:8443']);
  assert.equal(result.code, 0, result.stderr);
  assert.match(sandbox.read(CONFIG), /testssl_version: "3\.2\.1"/);
  assert.equal((await scan()).code, 0);
  assert.deepEqual(sandbox.findings('testssl-inspector').map(d => d.resource.id), ['www.example.com:443', 'api.example.com:8443']);
  const status = await sandbox.run(STATUS);
  assert.equal(status.code, 0);
  assert.match(status.stdout, /version: 3\.2\.1[^]*targets: +2 configured[^]*scans on disk: +1/);
});

test('setup still works when the version cannot be read', async t => {
  const { sandbox } = setup(t);
  sandbox.stubCommand('testssl.sh', [{ args: ['--version'], stdout: 'nothing familiar' }]);
  assert.equal((await sandbox.run(SETUP)).code, 0);
  assert.match(sandbox.read(CONFIG), /testssl_version: "unknown"/);
});

test('setup and status work with the Docker runner', async t => {
  const { sandbox } = setup(t);
  sandbox.stubCommand('docker', [{ args: ['image', 'inspect'], code: 1 }, { args: ['pull'] }, { args: ['--version'], stdout: BANNER }]);
  const result = await sandbox.run(SETUP, ['--docker']);
  assert.equal(result.code, 0, result.stderr);
  assert.match(sandbox.read(CONFIG), /use_docker: true/);
  const status = await sandbox.run(STATUS);
  assert.equal(status.code, 0);
  assert.match(status.stdout, /runner: +docker\n +testssl version: 3\.2\.1/);
  assert.equal((await createSandbox(t).run(STATUS)).code, 5);
});
