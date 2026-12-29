import assert from 'node:assert/strict';
import test from 'node:test';
import { createSandbox } from '../helpers/sandbox.mjs';
import { installCrosswalk } from '../helpers/scf.mjs';

const SCRIPT = 'plugins/personas/engineer/scripts/gap-assessment.js';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[45][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

const pass = control_id => ({ control_framework: 'SCF', control_id, status: 'pass', severity: 'info' });
const fail = (control_id, severity, message = `${control_id} is broken`) => ({ control_framework: 'SCF', control_id, status: 'fail', severity, message });
const inconclusive = (control_id, severity) => ({ control_framework: 'SCF', control_id, status: 'inconclusive', severity, message: 'could not tell' });

function finding(id, evaluations, { run = 'run-1', at = '2026-12-01T00:00:00Z', source = 'github-inspector' } = {}) {
  return { schema_version: '1.0.0', source, source_version: '0.1.0', run_id: run, collected_at: at, resource: { type: 'github_repository', id }, evaluations };
}

function setup(t) {
  const sandbox = createSandbox(t);
  const env = installCrosswalk(sandbox);
  return {
    sandbox,
    cache: (docs, { source = 'github-inspector', file = 'run-1' } = {}) => sandbox.write(`~/.cache/claude-grc/findings/${source}/${file}.json`, docs),
    assess: (...args) => sandbox.run(SCRIPT, args, { env }),
    async json(frameworks = 'SOC2') {
      const result = await sandbox.run(SCRIPT, [frameworks, '--output=json', '--quiet'], { env });
      assert.equal(result.code, 0, result.stderr);
      return JSON.parse(result.stdout);
    },
  };
}

test('a control fixed since an earlier run is reported as passing', async t => {
  const { cache, json } = setup(t);
  cache([finding('acme/api', [fail('CHG-02', 'high')])], { file: 'old' });
  cache([finding('acme/api', [pass('CHG-02')], { run: 'run-2', at: '2026-12-02T00:00:00Z' })], { file: 'new' });

  const { totals, stats } = await json();
  assert.deepEqual({ tier1: totals.tier1, passes: totals.passes }, { tier1: 0, passes: 1 });
  assert.equal(stats[0].failing, 0);
});

test('a later partial scan does not hide repositories only an earlier run saw', async t => {
  const { cache, json } = setup(t);
  cache([finding('acme/api', [fail('CHG-02', 'high')]), finding('acme/web', [fail('CHG-02', 'high')])], { file: 'old' });
  cache([finding('acme/api', [pass('CHG-02')], { run: 'run-2', at: '2026-12-02T00:00:00Z' })], { file: 'new' });

  assert.equal((await json()).totals.tier1, 1);
});

test('a failure is tiered by its own severity, not by that of a check that did not fail', async t => {
  const { cache, json } = setup(t);
  cache([
    finding('acme/api', [fail('MON-01', 'medium')]),
    finding('acme/web', [inconclusive('MON-01', 'critical')]),
  ]);
  const { totals } = await json();
  assert.deepEqual([totals.tier1, totals.tier2], [0, 1]);
});

test('a resource failing two checks under one control counts as one failing resource', async t => {
  const { cache, assess } = setup(t);
  cache([finding('acme/api', [fail('CHG-02', 'medium', 'no reviews'), fail('CHG-02', 'medium', 'no status checks')])]);
  const { stdout } = await assess('SOC2', '--quiet');
  assert.match(stdout, /\*\*CHG-02\*\* .* — 1 failing resource$/m);
});

test('scanning a second account does not hide the failures of the first', async t => {
  const inAccount = (account_id, evaluation, day) => {
    const doc = finding('ebs-us-east-1', [evaluation], { run: `run-${account_id}`, at: `2026-12-0${day}T00:00:00Z` });
    return { ...doc, resource: { ...doc.resource, account_id, region: 'us-east-1' } };
  };
  const { cache, assess, json } = setup(t);
  cache([inAccount('111', fail('CHG-02', 'high'), 1)], { file: 'first' });
  cache([inAccount('222', pass('CHG-02'), 2)], { file: 'second' });
  assert.equal((await json()).totals.tier1, 1);

  cache([inAccount('222', fail('CHG-02', 'high'), 3)], { file: 'third' });
  const { stdout } = await assess('SOC2', '--quiet');
  assert.match(stdout, /ebs-us-east-1 \(account 111, us-east-1\)`/);
  assert.match(stdout, /ebs-us-east-1 \(account 222, us-east-1\)`/);
});

test('coverage counts each framework control once, using its worst status', async t => {
  const { cache, json } = setup(t);
  // CC7.2 is reached through both MON-01 (pass) and CRY-05 (fail).
  cache([finding('acme/api', [pass('MON-01'), fail('CRY-05', 'high')])]);
  const [soc2, nist] = (await json('SOC2,NIST-800-53-r5')).stats;
  assert.deepEqual([soc2.evaluated, soc2.passing, soc2.failing, soc2.total_controls, soc2.coverage_pct], [3, 1, 2, 10, 30]);
  assert.deepEqual([nist.evaluated, nist.failing, nist.coverage_pct], [1, 1, 25]);
});

test('an unknown framework stops the run instead of producing an empty, clean-looking report', async t => {
  const { sandbox, cache, assess } = setup(t);
  cache([finding('acme/api', [pass('CHG-02')])]);
  const result = await assess('SOC2,NOT-A-FRAMEWORK');
  assert.equal(result.code, 7);
  assert.match(result.stderr, /NOT-A-FRAMEWORK/);
  assert.equal(result.stdout, '');
  assert.deepEqual(sandbox.files(), []);
});

test('no cached findings is an error, not a pass', async t => {
  const result = await setup(t).assess('SOC2');
  assert.equal(result.code, 3);
  assert.match(result.stderr, /No cached findings/);
});

test('findings that cannot be read or mapped are listed, and valid ones still count', async t => {
  const { sandbox, cache, json } = setup(t);
  cache([finding('acme/api', [pass('CHG-02')]), { ...finding('acme/bad', [pass('CHG-02')]), evaluations: [] }, finding('acme/x', [pass('NOPE-99')])]);
  sandbox.write('~/.cache/claude-grc/findings/github-inspector/truncated.json', '[{"schema');
  const report = await json();
  assert.equal(report.totals.passes, 1);
  assert.deepEqual(report.load_errors.map(e => e.kind).sort(), ['invalid-json', 'scf-resolution-failed', 'schema-violation']);
});

test('markdown keeps table columns intact when a title holds a pipe', async t => {
  const { cache, assess } = setup(t);
  cache([finding('acme/api', [fail('MON-01', 'critical')])]);
  const { stdout } = await assess('SOC2', '--quiet');
  assert.match(stdout, /\| MON-01 \| Synthetic monitoring \\\| with a pipe \|/);
});

test('HTML and CSV neutralise text that came from a scanned resource', async t => {
  const { cache, assess } = setup(t);
  cache([finding('=cmd|calc', [fail('CHG-02', 'high', '<script>alert(1)</script>')])]);
  const html = (await assess('SOC2', '--output=html', '--quiet')).stdout;
  assert.ok(!html.includes('<script>alert'));
  assert.match(html, /&lt;script&gt;alert/);

  const csv = (await assess('SOC2', '--output=csv', '--quiet')).stdout.trim().split('\r\n');
  assert.equal(csv.length, 2);
  assert.ok(!/(^|,)"[=+@-]/.test(csv[1]), csv[1]);
});

test('OSCAL output uses real UUIDs and carries the fields the model requires', async t => {
  const { cache, assess } = setup(t);
  cache([finding('acme/api', [fail('CHG-02', 'high'), fail('MON-01', 'low'), pass('CRY-05')])]);
  const { stdout } = await assess('SOC2', '--output=oscal-ar', '--quiet');
  const results = JSON.parse(stdout)['assessment-results'];
  const [result] = results.results;
  const ids = [results.uuid, result.uuid, ...result.findings.map(f => f.uuid)];
  for (const id of ids) assert.match(id, UUID);
  assert.equal(new Set(ids).size, ids.length, 'every object has its own UUID');

  const reviewed = result['reviewed-controls']['control-selections'][0]['include-controls'].map(c => c['control-id']);
  assert.deepEqual(reviewed.sort(), ['CHG-02', 'CRY-05', 'MON-01']);
  for (const f of result.findings) assert.ok(!('related-observations' in f), 'an empty array is not valid OSCAL');
});

test('OSCAL output of a clean run leaves findings out, since OSCAL does not allow an empty list', async t => {
  const { cache, assess } = setup(t);
  cache([finding('acme/api', [pass('CHG-02')])]);
  const { stdout } = await assess('SOC2', '--output=oscal-ar', '--quiet');
  assert.ok(!('findings' in JSON.parse(stdout)['assessment-results'].results[0]));
});

test('GitHub issue drafts are a preview and carry a severity label only when the data is clean', async t => {
  const { sandbox, cache, assess } = setup(t);
  cache([finding('acme/api', [fail('CHG-02', 'high')])]);
  const drafts = async () => JSON.parse((await assess('SOC2', '--output=github-issues', '--quiet')).stdout);
  assert.equal((await drafts()).issues[0].label_severity, 'high');

  sandbox.write('~/.cache/claude-grc/findings/github-inspector/broken.json', 'nope');
  const withWarnings = await drafts();
  assert.equal(withWarnings.issues[0].label_severity, null);
  assert.equal(withWarnings.data_quality_warnings.length, 1);
});
