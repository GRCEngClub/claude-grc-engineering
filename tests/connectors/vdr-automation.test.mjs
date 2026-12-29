import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { createSandbox, statuses } from '../helpers/sandbox.mjs';

const script = name => `plugins/connectors/vdr-automation/scripts/${name}.sh`;
const CONFIG = '~/.config/claude-grc/connectors/vdr-automation.yaml';
const CACHE = '~/.cache/claude-grc/findings/vdr-automation';
const EVIDENCE = '~/.cache/claude-grc/evidence/vdr-automation';
const TOOL = '~/.local/share/claude-grc/tools/vdr-automation';

// Field names and values as grc_tool.py writes them. An empty workbook cell becomes null.
const active = (over = {}) => ({
  tracking_id: 'V-0001', internet_reachability: 'IRV', likely_exploitability: 'LEV', cisa_kev: false, epss_score: '',
  adverse_impact: 'N3', cve: 'CVE-2030-0001', weakness_name: 'Outdated OpenSSL', asset_identifier: 'web-01',
  supplementary_risk: 'Upgrade OpenSSL.', disposition: 'Active', ...over,
});
const accepted = (over = {}) => ({ ...active(), acceptance_rationale: 'False Positive — not installed', ...over });
const ONLINE = 'Fetching CISA KEV catalog...\n  Loaded 1,200 known exploited vulnerabilities.';
const OFFLINE = 'Fetching CISA KEV catalog...\n  CISA KEV unavailable (offline) — LEV classification will use severity fallback.';

// A stand-in for the upstream grc_tool.py: it logs how it was called, prints `output`,
// and writes `report` next to the workbook it was asked for, unless `code` says it failed.
function setup(t, { report = { active_vulnerabilities: [active()] }, output = ONLINE, code = 0, config = '' } = {}) {
  const sandbox = createSandbox(t);
  const answer = path.join(sandbox.stubs, 'tool.json');
  const log = path.join(sandbox.stubs, 'tool.log');
  fs.writeFileSync(answer, JSON.stringify({ report, output, code }));
  const tool = sandbox.write(`${TOOL}/grc_tool.py`, `import json, os, sys
args = sys.argv[1:]
option = lambda name: args[args.index(name) + 1]
with open(${JSON.stringify(log)}, "w") as f:
    json.dump({"command": args[0], "baseline": option("--baseline"), "workbook_found": os.path.isfile(option("--poam"))}, f)
with open(${JSON.stringify(answer)}) as f:
    answer = json.load(f)
print(answer["output"])
if answer["code"]:
    sys.exit(answer["code"])
open(option("--output"), "w").close()
if answer["report"] is not None:
    with open(option("--output").replace(".xlsx", ".json"), "w") as f:
        json.dump(answer["report"], f)
`);
  sandbox.write(CONFIG, `tool_path: "${tool}"\n${config}`);
  sandbox.write('findings.xlsx', 'workbook');
  return {
    sandbox,
    toolCall: () => JSON.parse(fs.readFileSync(log, 'utf8')),
    collect: (...args) => sandbox.run(script('collect'), args.length ? args : ['--poam', sandbox.path('findings.xlsx')]),
  };
}

test('open vulnerabilities fail SI-2 with the severity of their N-rating, and accepted ones are skipped', async t => {
  const severities = { N5: 'critical', N4: 'high', N3: 'medium', N2: 'low', N1: 'info', N0: 'info' };
  const { sandbox, collect } = setup(t, { report: {
    active_vulnerabilities: Object.keys(severities).map(n => active({ adverse_impact: n, asset_identifier: n })),
    accepted_vulnerabilities: [accepted({ asset_identifier: 'accepted' })],
  } });
  const { code, stdout } = await collect();
  assert.equal(code, 0);
  assert.match(stdout, /Findings written: 7/);
  const docs = sandbox.findings('vdr-automation');
  for (const [n, severity] of Object.entries(severities)) {
    const [{ control_id: id, status, severity: actual, message }] = docs.find(d => d.resource.id === n).evaluations;
    assert.deepEqual([id, status, actual, message], ['SI-2', 'fail', severity, 'Outdated OpenSSL — CVE: CVE-2030-0001']);
  }
  assert.deepEqual(statuses(docs, 'accepted'), { 'SI-2': 'skipped' });
  assert.match(docs.at(-1).evaluations[0].message, /False Positive — not installed/);
});

test('KEV and EPSS results reach the finding', async t => {
  const { sandbox, collect } = setup(t, { report: { active_vulnerabilities: [active({ cisa_kev: true, epss_score: 0.42 })] } });
  const { stderr } = await collect();
  assert.equal(stderr, '');
  const [doc] = sandbox.findings('vdr-automation');
  assert.equal(doc.evaluations[0].remediation.summary, 'EPSS: 0.42. [CISA KEV] Upgrade OpenSSL.');
  assert.match(doc.findings[0].description, /CISA KEV: True\. EPSS: 0\.42\./);
});

test('a KEV catalog that could not be read is not reported as "not in KEV"', async t => {
  const { sandbox, collect } = setup(t, { output: OFFLINE });
  const { code, stderr } = await collect();
  assert.equal(code, 0);
  assert.match(stderr, /WARNING: the CISA KEV catalog was not read.*severities may be too low/);
  const [doc] = sandbox.findings('vdr-automation');
  assert.match(doc.findings[0].description, /CISA KEV: not checked\. EPSS: not available\./);
  assert.doesNotMatch(doc.evaluations[0].remediation.summary, /KEV/);
});

test('empty workbook cells still give valid findings', async t => {
  const empty = { tracking_id: null, cve: null, weakness_name: null, asset_identifier: null, supplementary_risk: null, epss_score: null };
  const { sandbox, collect } = setup(t, { report: {
    active_vulnerabilities: [active(empty)], accepted_vulnerabilities: [accepted({ ...empty, acceptance_rationale: null })],
  } });
  assert.equal((await collect()).code, 0);
  const [open, skipped] = sandbox.findings('vdr-automation');
  assert.deepEqual([open.resource.id, open.evaluations[0].message], ['unknown', 'Unnamed vulnerability']);
  assert.deepEqual([skipped.resource.id, skipped.evaluations[0].message], ['unknown', 'Accepted vulnerability.']);
});

test('a workbook path relative to the working directory is found', async t => {
  const { collect, toolCall } = setup(t);
  assert.equal((await collect('--poam=findings.xlsx')).code, 0);
  assert.deepEqual(toolCall(), { command: 'vdr', baseline: 'moderate', workbook_found: true });
});

test('the baseline comes from the option, then the config, then moderate', async t => {
  for (const [args, config, expected] of [
    [['--baseline', 'low'], 'default_baseline: high\n', 'low'],
    [['--baseline=low'], '', 'low'],
    [[], 'default_baseline: high\n', 'high'],
    [[], '', 'moderate'],
  ]) {
    const { collect, toolCall } = setup(t, { config });
    const { code, stdout } = await collect('--poam=findings.xlsx', ...args);
    assert.deepEqual([code, toolCall().baseline], [0, expected]);
    assert.match(stdout, new RegExp(`Baseline: ${expected}`));
  }
});

test('the findings cache holds only findings; the upstream report is kept as evidence', async t => {
  const { sandbox, collect } = setup(t);
  // Left behind by earlier versions of this connector.
  sandbox.write(`${CACHE}/vdr_run.json`, { active_vulnerabilities: [] });
  sandbox.write(`${CACHE}/vdr_run.xlsx`, 'old workbook');
  assert.equal((await collect()).code, 0);
  const [file, ...others] = sandbox.files(CACHE);
  assert.match(file, /^vdr-automation-\d+\.json$/);
  assert.deepEqual(others, []);
  assert.deepEqual(sandbox.files(EVIDENCE), [`before-${file}`, `before-${file.replace('.json', '.xlsx')}`, file, file.replace('.json', '.xlsx')]);
  assert.equal(sandbox.read(`${EVIDENCE}/before-${file.replace('.json', '.xlsx')}`), 'old workbook');
  assert.deepEqual(sandbox.files(), ['findings.xlsx']);
});

test('when the upstream tool fails, its reason is shown and nothing is written', async t => {
  for (const [options, expectedCode, message] of [
    [{ code: 1, output: "ERROR: Sheet 'Open POA&M Items' not found" }, 1, /Sheet 'Open POA&M Items' not found\n.*no findings were written/],
    [{ report: null }, 2, /VDR JSON not generated/],
  ]) {
    const { sandbox, collect } = setup(t, options);
    const { code, stderr } = await collect();
    assert.equal(code, expectedCode);
    assert.match(stderr, message);
    assert.deepEqual(sandbox.files(CACHE), []);
  }
});

test('incomplete commands exit 2 and say what is missing', async t => {
  for (const [args, message] of [
    [['--baseline=low'], /Usage: collect\.sh --poam/],
    [['--poam'], /Usage: collect\.sh --poam/],
    [['--poam=findings.xlsx', '--baseline'], /Usage: collect\.sh --poam/],
    [['--poam=findings.xlsx', '--basline=low'], /Usage: collect\.sh --poam/],
    [['--poam=missing.xlsx'], /findings workbook not found: missing\.xlsx/],
  ]) {
    const { code, stderr } = await setup(t).collect(...args);
    assert.equal(code, 2, args.join(' '));
    assert.match(stderr, message);
  }
  const { sandbox, collect } = setup(t);
  fs.rmSync(sandbox.path(CONFIG));
  const { code, stderr } = await collect();
  assert.equal(code, 2);
  assert.match(stderr, /Not configured\. Run setup\.sh first/);
});

// git and the virtualenv's python, so that setup neither clones nor installs anything.
function setupInstall(t) {
  const sandbox = createSandbox(t);
  sandbox.stubCommand('venv-python', [{ args: ['-m', 'pip', 'install'] }]);
  fs.writeFileSync(path.join(sandbox.bin, 'git'), `#!/bin/sh
echo "$@" >> "${sandbox.stubs}/git.log"
if [ "$1" = clone ]; then
  for dir; do :; done
  mkdir -p "$dir/.git" "$dir/.venv/bin" && touch "$dir/grc_tool.py" && cp "${sandbox.bin}/venv-python" "$dir/.venv/bin/python"
fi
`, { mode: 0o755 });
  return { sandbox, gitCalls: () => fs.readFileSync(path.join(sandbox.stubs, 'git.log'), 'utf8').trim().split('\n') };
}

test('setup installs the tool with the packages its lookups need, and updates it the next time', async t => {
  const { sandbox, gitCalls } = setupInstall(t);
  const first = await sandbox.run(script('setup'));
  assert.equal(first.code, 0, first.stderr);
  const dir = sandbox.path(TOOL);
  assert.equal(sandbox.read(CONFIG), `tool_path: "${dir}/grc_tool.py"\npython: "${dir}/.venv/bin/python"\ndefault_baseline: moderate\n`);
  // Without requests the upstream tool skips CISA KEV and EPSS and does not fail.
  const installed = sandbox.calls('venv-python').flatMap(call => call.args);
  assert.ok(installed.includes('openpyxl') && installed.includes('requests'), installed.join(' '));

  assert.equal((await sandbox.run(script('setup'))).code, 0);
  assert.deepEqual(gitCalls().map(line => /\b(clone|fetch|reset)\b/.exec(line)[1]), ['clone', 'fetch', 'reset']);
});

test('setup moves findings of the old connector name out of the cache without deleting them', async t => {
  const { sandbox } = setupInstall(t);
  sandbox.write('~/.cache/claude-grc/findings/poam-automation/old.json', []);
  assert.equal((await sandbox.run(script('setup'))).code, 0);
  assert.deepEqual(sandbox.files('~/.cache/claude-grc/findings'), []);
  assert.match(sandbox.files('~/.cache/claude-grc/retired').join(), /^poam-automation-\d+\/old\.json$/);
});

test('status checks the packages where setup installed them and reports the newest run', async t => {
  const status = async (missing, prepare = () => {}) => {
    const { sandbox } = setup(t, { config: 'default_baseline: high\n' });
    const python = sandbox.write('~/venv/python', `#!/bin/sh\ncase "$*" in *"import ${missing}"*) exit 1;; "-c import "*) exit 0;; esac\nexec python3 "$@"\n`);
    fs.chmodSync(python, 0o755);
    fs.appendFileSync(sandbox.path(CONFIG), `python: "${python}"\n`);
    prepare(sandbox);
    return sandbox.run(script('status'));
  };
  const fresh = await status('nothing');
  assert.deepEqual([fresh.code, fresh.stderr], [0, '']);
  assert.match(fresh.stdout, /baseline: high\n[^]*no findings yet/);

  const collected = await status('nothing', sandbox => sandbox.write(`${CACHE}/vdr-automation-1.json`, [{}, {}]));
  assert.match(collected.stdout, /cache: +ready — 2 findings \(0h ago\)/);

  const old = await status('nothing', sandbox => fs.utimesSync(sandbox.write(`${CACHE}/vdr-automation-1.json`, [{}]), 0, new Date(Date.now() - 8 * 86_400_000)));
  assert.match(old.stdout, /cache: +stale — 1 findings \(8d ago\)/);

  const offline = await status('requests');
  assert.equal(offline.code, 0);
  assert.match(offline.stderr, /requests: MISSING, so CISA KEV and EPSS are not checked/);

  const broken = await status('openpyxl');
  assert.equal(broken.code, 2);
  assert.match(broken.stderr, /openpyxl: MISSING \(run setup\.sh\)/);

  const { sandbox } = setup(t);
  fs.rmSync(sandbox.path(CONFIG));
  const unconfigured = await sandbox.run(script('status'));
  assert.equal(unconfigured.code, 2);
  assert.match(unconfigured.stderr, /NOT CONFIGURED \(run setup\.sh\)/);
});
