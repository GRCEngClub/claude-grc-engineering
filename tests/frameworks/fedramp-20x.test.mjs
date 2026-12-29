import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import test from 'node:test';
import { createSandbox, repoPath } from '../helpers/sandbox.mjs';

const require = createRequire(import.meta.url);
const PLUGIN = 'plugins/frameworks/fedramp-20x';
const PUBLISHED = 'https://raw.githubusercontent.com/FedRAMP/rules/main/fedramp-consolidated-rules.json';
const CACHE = '~/.cache/claude-grc/fedramp';
const index = JSON.parse(fs.readFileSync(repoPath(PLUGIN, 'data/cr26-index.json'), 'utf8'));
const bundledKsis = index.themes.flatMap(theme => theme.indicators);
const FIVE = ['KSI-IAM-APM', 'KSI-IAM-JIT', 'KSI-MLA-OSM', 'KSI-RPL-ABO', 'KSI-INR-RIR'];

function setup(t) {
  const sandbox = createSandbox(t);
  const script = name => (...args) => sandbox.run(`${PLUGIN}/scripts/${name}.js`, args);
  return { sandbox, rules: script('rules'), sdr: script('sdr'), ver: script('ver-report') };
}
const json = async run => { const { code, stdout, stderr } = await run; assert.equal(code, 0, stderr); return JSON.parse(stdout); };

let ajv;
function assertMatchesSchema(name, doc) {
  if (!ajv) {
    const Ajv = require('ajv/dist/2020').default;
    ajv = new Ajv({ allErrors: true, strict: false });
    require('ajv-formats')(ajv);
    for (const file of fs.readdirSync(repoPath('tests/fixtures/fedramp/schemas'))) ajv.addSchema(JSON.parse(fs.readFileSync(repoPath('tests/fixtures/fedramp/schemas', file), 'utf8')));
  }
  const validate = ajv.getSchema(`https://fedramp.gov/schemas/fedramp-${name}-schema-2026-06-24.json`);
  assert.ok(validate, `no schema for ${name}`);
  assert.ok(validate(doc), JSON.stringify(validate.errors, null, 1));
}

// ---- rules.js ----------------------------------------------------------------

test('Class A has three required KSIs and may choose among the rest', async t => {
  const { rules } = setup(t);
  const { indicators } = await json(rules('ksi', '--class=A', '--json'));
  assert.equal(indicators.length, 46);
  assert.deepEqual(indicators.filter(k => k.applies === 'required').map(k => k.id), ['KSI-CMT-LMC', 'KSI-CNA-RNT', 'KSI-SVC-SIN']);
  assert.match((await rules('ksi', '--class=A')).stdout, /the 3 required KSIs and any 5 of the optional ones \(FRC-CLA-KSI\)/);
});

test('six KSIs are optional for Class B and none for Class C', async t => {
  const { rules } = setup(t);
  const optional = async klass => (await json(rules('ksi', `--class=${klass}`, '--json'))).indicators.filter(k => k.applies === 'optional').map(k => k.id);
  assert.deepEqual(await optional('B'), ['KSI-CNA-EIS', 'KSI-MLA-ALA', 'KSI-MLA-EVC', 'KSI-SVC-PRR', 'KSI-SVC-RUD', 'KSI-SVC-VCM']);
  assert.deepEqual(await optional('C'), []);
});

test('a rule is listed only for the types and classes FedRAMP applies it to', async t => {
  const { rules } = setup(t);
  const ids = async (...args) => (await json(rules('rules', '--json', ...args))).rules.map(r => r.id);
  // The subset covers B to D; the rule itself adds Class A.
  assert.deepEqual(await ids('--class=A', '--set=MAS'), ['MAS-CSO-IIR']);
  // The subset covers A to D; the rule itself leaves Class A out.
  assert.ok(!(await ids('--class=A', '--set=FRC')).includes('FRC-CSX-VVK'));
  assert.ok((await ids('--class=B', '--set=FRC')).includes('FRC-CSX-VVK'));
  assert.deepEqual(await ids('--class=A', '--set=VER'), []);
  const rev5 = await ids('--class=C', '--type=rev5', '--set=FRC');
  assert.ok(rev5.includes('FRC-CSF-BSL') && !rev5.includes('FRC-CSX-VVK'));
});

test('a rule shows the force it has for the class asked about', async t => {
  const { rules } = setup(t);
  const force = async klass => (await json(rules('rules', '--json', '--set=FRC', `--class=${klass}`))).rules.find(r => r.id === 'FRC-CSX-VVK').force_for_class;
  assert.deepEqual([await force('B'), await force('C')], ['SHOULD', 'MUST']);
});

test('Class D means Rev5, and asking for 20x Class D says it is not published', async t => {
  const { rules } = setup(t);
  assert.equal((await json(rules('rules', '--class=D', '--json'))).type, 'Rev5');
  const { stdout } = await rules('rules', '--class=D', '--type=20x', '--set=MAS');
  assert.match(stdout, /has not published a 20x Class D profile/);
  assert.equal((await rules('ksi', '--class=D')).code, 2);
});

test('timeframes are the published ones for the class', async t => {
  const { rules } = setup(t);
  const c = await json(rules('timeframes', '--class=C', '--json'));
  assert.deepEqual(c.evaluation_from_detection, { force: 'SHOULD', num: 5, type: 'days' });
  assert.deepEqual(c.mitigation_from_evaluation['5'], { irv_lev: { num: 2, type: 'days' }, nirv_lev: { num: 4, type: 'days' }, nlev: { num: 16, type: 'days' } });
  assert.deepEqual(c.accepted_after, { num: 192, type: 'days' });
  assert.deepEqual(c.machine_readable_history, { force: 'SHOULD', num: 14, type: 'days' });
  const sample = report => report.detection.find(d => d.rule === 'VDR-TFR-PSD');
  assert.deepEqual([sample(c).num, sample(c).type], [3, 'days']);
  const d = await json(rules('timeframes', '--class=D', '--json'));
  assert.deepEqual(d.mitigation_from_evaluation['5'].irv_lev, { num: 12, type: 'hours' });
});

test('Class A has detection cadences and no evaluation, mitigation or reporting deadlines', async t => {
  const { rules } = setup(t);
  const a = await json(rules('timeframes', '--class=A', '--json'));
  assert.equal(a.detection.find(d => d.rule === 'VDR-TFR-PSD').num, 14);
  for (const field of ['evaluation_from_detection', 'mitigation_from_evaluation', 'accepted_after', 'human_readable_report', 'machine_readable_history']) assert.equal(a[field], null, field);
  assert.match((await rules('timeframes', '--class=A')).stdout, /VER ruleset does not apply/);
});

const published = version => ({
  info: { version: String(version), last_updated: '2027-01-05', meta: { baseline: 'CR26' } },
  KSI: { IAM: { indicators: {} } },
  FRR: { MAS: { data: { all: { CSO: { 'MAS-CSO-IIR': { statement: 'Providers MUST identify resources.', varies_by_class: { a: { applicable: true } }, note: 'A note.' } } } } }, FRC: { data: { '20x': { CSX: { 'FRC-CSX-VVK': { varies_by_class: { a: { applicable: false }, b: { statement: 'Statement for B.' } } } } } } } },
});

test('status compares releases by name, and works offline', async t => {
  const { sandbox, rules } = setup(t);
  const offline = await json(rules('status', '--offline', '--json'));
  assert.deepEqual([offline.bundled, offline.published, offline.update_available], [index.version, null, null]);

  sandbox.stubFetch([{ url: PUBLISHED, json: published(99) }]);
  const online = await json(rules('status', '--json'));
  assert.deepEqual([online.published, online.update_available], ['CR26.v99', true]);
  assert.deepEqual(sandbox.files('~/'), []);
});

test('sync keeps the published dataset, and show then prints the full rule', async t => {
  const { sandbox, rules } = setup(t);
  assert.match((await rules('show', 'MAS-CSO-IIR')).stdout, /Statement: not bundled/);
  sandbox.stubFetch([{ url: PUBLISHED, json: published(34) }]);
  assert.equal((await rules('sync')).code, 0);
  assert.equal(sandbox.readJson(`${CACHE}/meta.json`).version, 'CR26.v34');

  const { stdout } = await rules('show', 'MAS-CSO-IIR');
  assert.match(stdout, /Statement \(CR26\.v34\): Providers MUST identify resources\.\nNote: A note\./);
  const varied = (await rules('show', 'FRC-CSX-VVK')).stdout;
  assert.match(varied, /Class A: does not apply\n {2}Class B: Statement for B\./);
  assert.doesNotMatch(stdout + varied, /undefined/);
});

for (const [name, answer] of [
  ['the server fails', { status: 503, body: 'unavailable' }],
  ['the connection drops', { error: 'socket hang up' }],
  ['the file is not JSON', { body: '<html>' }],
  ['the file has another shape', { json: { info: { version: '40' } } }],
]) {
  test(`sync leaves the cached dataset alone when ${name}`, async t => {
    const { sandbox, rules } = setup(t);
    sandbox.write(`${CACHE}/fedramp-consolidated-rules.json`, published(33));
    const before = sandbox.read(`${CACHE}/fedramp-consolidated-rules.json`);
    sandbox.stubFetch([{ url: PUBLISHED, ...answer }]);
    const { code, stderr } = await rules('sync');
    assert.equal(code, 1);
    assert.ok(stderr.trim());
    assert.equal(sandbox.read(`${CACHE}/fedramp-consolidated-rules.json`), before);
  });
}

// ---- sdr.js ------------------------------------------------------------------

function fillIn(doc, { assessed = true } = {}) {
  doc.certificationPackageOverviewUri = 'https://trust.example.com/cpo.json';
  doc.metadata = { version: '1.0.0', updateSource: 'compliance team' };
  for (const entry of doc.fedRampRequirements) {
    Object.assign(entry, { frrImplementationStatus: 'Implemented', frrImplementation: ['Done this way.'] });
    if (assessed) Object.assign(entry, { frrValidation: ['Checked monthly.'], frrAssessment: ['Examined.'] });
  }
  for (const entry of doc.keySecurityIndicators) {
    Object.assign(entry, { ksiImplementationStatus: 'Implemented', ksiImplementation: ['Measured.'], ksiValidation: ['Checked.'] });
    if (assessed) Object.assign(entry, { ksiAssessment: ['Examined.'], ksiTests: ['Test one.', 'Test two.'], ksiEvidence: [{ evidenceType: 'Log', evidenceDescription: 'Export', evidenceLocation: 'https://trust.example.com/log', lastUpdated: '2026-12-01' }] });
  }
  return doc;
}

for (const [klass, ksis, args] of [['A', 8, [`--ksis=${FIVE.join()}`]], ['B', 46, []], ['C', 46, []]]) {
  test(`a completed Class ${klass} record has no gaps and matches FedRAMP's schema`, async t => {
    const { sandbox, sdr } = setup(t);
    const started = await sdr('init', `--class=${klass}`, ...args, '--out=working.json');
    assert.equal(started.code, 0, started.stderr);
    const doc = sandbox.readJson('working.json');
    assert.equal(doc.keySecurityIndicators.length, ksis);
    assert.equal(new Set(doc.fedRampRequirements.map(e => e.frrID)).size, doc.fedRampRequirements.length);

    sandbox.write('working.json', fillIn(doc, { assessed: klass !== 'A' }));
    assert.deepEqual(await json(sdr('check', 'working.json', '--json')), { rules_version: index.version, errors: [], gaps: [], notes: [] });

    const built = await sdr('build', 'working.json', '--out=record.json');
    assert.equal(built.code, 0, built.stderr);
    const record = sandbox.readJson('record.json');
    assertMatchesSchema('security-decision-record', record);
    assert.equal(record.fedRampRequirements.length, doc.fedRampRequirements.length);
    assert.doesNotMatch(sandbox.read('record.json'), /"_/);
    assert.equal(sandbox.mode('record.json'), 0o600);
  });
}

test('Class A is asked for five optional KSIs until five are recorded', async t => {
  const { sandbox, sdr } = setup(t);
  const started = await sdr('init', '--class=A', '--ksis=ksi-iam-apm,KSI-SVC-SIN', '--out=working.json');
  assert.match(started.stderr, /1 chosen/);
  const doc = sandbox.readJson('working.json');
  assert.deepEqual(doc.keySecurityIndicators.map(e => e.ksiId).sort(), ['KSI-CMT-LMC', 'KSI-CNA-RNT', 'KSI-IAM-APM', 'KSI-SVC-SIN']);
  const { gaps } = await json(sdr('check', 'working.json', '--json'));
  assert.deepEqual(gaps.filter(g => g.startsWith('FRC-CLA-KSI asks')), ['FRC-CLA-KSI asks Class A for any 5 optional KSIs besides the required ones; 1 recorded.']);
  assert.ok(!gaps.some(g => /KSI-IAM-JIT/.test(g)), 'an optional KSI that was not chosen is not a gap');
});

test('init refuses KSIs that do not exist, a choice outside Class A, and Class D', async t => {
  const { sandbox, sdr } = setup(t);
  for (const args of [['--class=A', '--ksis=KSI-IAM-01'], ['--class=A', '--ksis'], ['--class=B', '--ksis=KSI-IAM-APM'], ['--class=D'], []]) {
    assert.equal((await sdr('init', ...args, '--out=working.json')).code, 2, args.join(' '));
  }
  assert.deepEqual(sandbox.files(), []);
});

test('an unfilled record reports a gap for everything Class C must state', async t => {
  const { sandbox, sdr } = setup(t);
  await sdr('init', '--class=C', '--out=working.json');
  const doc = sandbox.readJson('working.json');
  doc.fedRampRequirements = doc.fedRampRequirements.filter(e => e.frrID !== 'MAS-CSO-IIR');
  sandbox.write('working.json', doc);
  const { gaps } = await json(sdr('check', 'working.json', '--json'));
  const about = id => gaps.filter(g => g.startsWith(`${id}:`) || g.startsWith(`${id} (`)).length;
  assert.equal(about('MAS-CSO-IIR'), 1);
  assert.equal(about('MAS-CSO-FLO'), 4);
  assert.equal(about('KSI-IAM-APM'), 6);
});

test('mistakes in a record stop the build', async t => {
  const { sandbox, sdr } = setup(t);
  await sdr('init', '--class=C', '--out=working.json');
  const doc = fillIn(sandbox.readJson('working.json'));
  doc.fedRampRequirements[0].frrImplementationStatus = 'Done';
  doc.fedRampRequirements.push({ ...doc.fedRampRequirements[1] }, { frrID: 'FRC-CLA-MFR', frrImplementation: ['Gone in CR26.v33.'] });
  doc.keySecurityIndicators[0].ksiEvidence[0].evidenceType = 'Photo';
  sandbox.write('working.json', doc);
  const { code, stderr } = await sdr('build', 'working.json', '--out=record.json');
  assert.equal(code, 1);
  for (const expected of [/must be one of Implemented/, /appears more than once/, /FRC-CLA-MFR is not a rule in FedRAMP rules/, /evidenceType "Photo"/]) assert.match(stderr, expected);
  assert.ok(!sandbox.exists('record.json'));
});

test('a record is never overwritten, and one from an older release says so', async t => {
  const { sandbox, sdr } = setup(t);
  await sdr('init', '--class=C', '--out=working.json');
  const doc = { ...fillIn(sandbox.readJson('working.json')), rulesVersion: '2026.11.02.01' };
  sandbox.write('working.json', doc);
  assert.equal((await sdr('init', '--class=C', '--out=working.json')).code, 1);
  assert.deepEqual(sandbox.readJson('working.json'), doc);
  const { notes } = await json(sdr('check', 'working.json', '--json'));
  assert.match(notes[0], /created against rules 2026\.11\.02\.01; this plugin bundles CR26\.v\d+/);
});

test('the summary counts what the record holds and leaves findings to the assessor', async t => {
  const { sandbox, sdr } = setup(t);
  await sdr('init', '--class=C', '--out=working.json');
  const doc = fillIn(sandbox.readJson('working.json'));
  doc.keySecurityIndicators[0].ksiImplementationStatus = 'Not Implemented';
  sandbox.write('working.json', doc);
  const { stdout } = await sdr('summary', 'working.json');
  assert.match(stdout, /\| Key Security Indicators \| 45 \| 0 \| 1 \| 0 \|/);
  assert.match(stdout, new RegExp(`- ${doc.keySecurityIndicators[0].ksiId} .*: Not Implemented`));
  assert.match(stdout, /Where verification or validation failed: \[assessor to complete/);
});

// ---- ver-report.js -----------------------------------------------------------

const vuln = (id, over = {}) => ({
  providerTrackingId: id,
  detection: { detectedAt: '2026-11-03T00:00:00Z', detectionSource: 'image scan' },
  vulnerabilityDescription: `Description of ${id}`,
  evaluationCompletedAt: '2026-11-05T00:00:00Z',
  isInternetReachable: true,
  isLikelyExploitable: true,
  currentRating: 3,
  ...over,
});
const workingFile = (certificationClass, vulnerabilities) => ({
  certificationClass,
  certificationPackageOverviewUri: 'https://trust.example.com/cpo.json',
  reportPeriod: { from: '2026-11-01T00:00:00Z', to: '2026-11-30T23:59:59Z' },
  vulnerabilities,
});
const checkAt = async ({ sandbox, ver }, doc, asOf) => {
  sandbox.write('ver.json', doc);
  const { stdout } = await ver('check', 'ver.json', `--as-of=${asOf}`, '--json');
  return JSON.parse(stdout);
};

// Class, N-rating, reachable, exploitable, and the date FedRAMP's table gives
// for something evaluated on 2026-11-05.
for (const [klass, rating, reachable, exploitable, due] of [
  ['B', 5, true, true, '2026-11-09T00:00:00.000Z'],
  ['C', 3, true, true, '2026-11-21T00:00:00.000Z'],
  ['C', 3, false, true, '2026-12-07T00:00:00.000Z'],
  ['C', 3, true, false, '2027-03-13T00:00:00.000Z'],
  ['D', 5, true, true, '2026-11-05T12:00:00.000Z'],
  ['C', 1, true, true, null],
  ['A', 5, true, true, null],
]) {
  test(`Class ${klass} N${rating}, ${reachable ? '' : 'not '}reachable, ${exploitable ? '' : 'not '}exploitable: next reduction ${due ?? 'has no date'}`, async t => {
    const report = await checkAt(setup(t), workingFile(klass, [vuln('V-1', { currentRating: rating, isInternetReachable: reachable, isLikelyExploitable: exploitable })]), '2026-11-05T00:00:00Z');
    assert.deepEqual(report.errors, []);
    assert.equal(report.vulnerabilities[0].nextReductionDue, due);
  });
}

test('an item is overdue after its due time, not at it', async t => {
  const env = setup(t);
  const doc = workingFile('C', [vuln('V-1')]);
  assert.equal((await checkAt(env, doc, '2026-11-21T00:00:00Z')).vulnerabilities[0].overdue, false);
  const [late] = (await checkAt(env, doc, '2026-11-21T00:00:01Z')).vulnerabilities;
  assert.equal(late.overdue, true);
  assert.match(late.reasons[0], /within 16 days of evaluation \(VDR-TFR-PVR, Class C, N3, internet-reachable and likely exploitable\), by 2026-11-21/);
});

test('an item waiting for evaluation is due by class', async t => {
  const env = setup(t);
  const waiting = [vuln('V-1', { evaluationCompletedAt: undefined, currentRating: undefined, isLikelyExploitable: undefined, isInternetReachable: undefined })];
  for (const [klass, due] of [['B', '2026-11-10'], ['C', '2026-11-08'], ['D', '2026-11-05']]) {
    const [row] = (await checkAt(env, workingFile(klass, waiting), '2026-11-20')).vulnerabilities;
    assert.deepEqual([row.evaluationDue.slice(0, 10), row.overdue], [due, true], klass);
  }
});

test('192 days after evaluation an open item has to be accepted, with a reason', async t => {
  const env = setup(t);
  const open = extra => workingFile('C', [vuln('V-1', { currentRating: 1, ...extra })]);
  assert.equal((await checkAt(env, open(), '2027-05-16T00:00:00Z')).vulnerabilities[0].state, 'active');
  const late = await checkAt(env, open(), '2027-05-16T00:00:01Z');
  assert.equal(late.vulnerabilities[0].state, 'accepted');
  assert.match(late.errors[0], /VER-TFR-MAV\)\. Add acceptanceRationale/);
  assert.deepEqual((await checkAt(env, open({ acceptanceRationale: 'No fix exists.' }), '2027-06-01')).errors, []);
});

test('nothing is ever due or forced into acceptance for Class A', async t => {
  const env = setup(t);
  const report = await checkAt(env, workingFile('A', [
    vuln('V-1', { currentRating: 5 }),
    vuln('V-2', { evaluationCompletedAt: undefined, currentRating: undefined, isLikelyExploitable: undefined, isInternetReachable: undefined }),
  ]), '2028-01-01');
  assert.deepEqual(report.errors, []);
  for (const row of report.vulnerabilities) assert.deepEqual([row.state, row.overdue, row.evaluationDue, row.nextReductionDue, row.acceptedAfter], ['active', false, null, null, null]);
  assert.match(report.note, /VER ruleset does not apply/);
  await env.ver('build', 'ver.json', '--out-dir=out', '--as-of=2028-01-01');
  assert.match(env.sandbox.read('out/vulnerability-activity-report.md'), /VER ruleset does not apply/);
});

test('the reports match FedRAMP\'s schemas and put each item where it belongs', async t => {
  const { sandbox, ver } = setup(t);
  sandbox.write('ver.json', workingFile('C', [
    vuln('OPEN', { potentialAgencyImpact: 'Exposure.', painReductionEvents: [{ reducedAt: '2026-11-10T00:00:00Z', rating: 3 }], projectedNextReduction: { estimatedAt: '2026-12-01T00:00:00Z', targetRating: 1 }, _note: 'mine' }),
    vuln('ACCEPTED', { accepted: true, acceptanceRationale: 'No | fix.' }),
    vuln('CLOSED', { finalDisposition: 'Remediated', closedAt: '2026-11-20T00:00:00Z' }),
    vuln('CLOSED-EARLIER', { detection: { detectedAt: '2026-09-01T00:00:00Z', detectionSource: 'scan' }, evaluationCompletedAt: '2026-09-02T00:00:00Z', finalDisposition: 'Remediated', closedAt: '2026-10-01T00:00:00Z' }),
  ]));
  const { code, stderr } = await ver('build', 'ver.json', '--out-dir=out', '--as-of=2026-11-30T00:00:00Z');
  assert.equal(code, 0, stderr);
  const [detail, accepted, history] = ['vulnerability-detail-report', 'accepted-vulnerability-info', 'historical-ver-activity'].map(name => {
    const doc = sandbox.readJson(`out/${name}.json`);
    assertMatchesSchema(name, doc);
    assert.equal(sandbox.mode(`out/${name}.json`), 0o600);
    return doc;
  });
  const ids = list => list.map(v => (v.vulnerabilityDetail || v).providerTrackingId);
  assert.deepEqual(ids(detail.vulnerabilities), ['OPEN', 'CLOSED']);
  assert.deepEqual(ids(accepted.acceptedVulnerabilities), ['ACCEPTED']);
  assert.deepEqual([ids(history.activeVulnerabilities), ids(history.acceptedVulnerabilities)], [['OPEN'], ['ACCEPTED']]);
  assert.equal(detail.vulnerabilities[0].overdueStatus.isOverdue, true);
  const markdown = sandbox.read('out/vulnerability-activity-report.md');
  assert.match(markdown, /No \\\| fix\./);
  assert.doesNotMatch(markdown, /Description of/);
});

test('last month\'s reports are kept unless --force is given', async t => {
  const { sandbox, ver } = setup(t);
  sandbox.write('ver.json', workingFile('C', [vuln('V-1')]));
  sandbox.write('out/historical-ver-activity.json', 'last month');
  const build = (...args) => ver('build', 'ver.json', '--out-dir=out', '--as-of=2026-11-30', ...args);
  assert.equal((await build()).code, 1);
  assert.deepEqual(sandbox.files('out'), ['historical-ver-activity.json']);
  assert.equal(sandbox.read('out/historical-ver-activity.json'), 'last month');
  assert.equal((await build('--force')).code, 0);
  assert.equal(sandbox.files('out').length, 4);
});

test('a working file with mistakes builds nothing', async t => {
  const { sandbox, ver } = setup(t);
  sandbox.write('ver.json', workingFile('C', [
    vuln('V-1', { currentRating: 7 }), vuln('V-1'), vuln('V-2', { finalDisposition: 'Remediated' }), vuln('V-3', { evaluationCompletedAt: '2027-01-01T00:00:00Z' }),
  ]));
  const { code, stderr } = await ver('build', 'ver.json', '--out-dir=out', '--as-of=2026-11-30');
  assert.equal(code, 1);
  for (const expected of [/V-1: currentRating must be a whole number/, /V-1: providerTrackingId is used more than once/, /V-2: closedAt .* is required/, /V-3: has an event dated 2027-01-01, after the evaluation date/]) assert.match(stderr, expected);
  assert.deepEqual(sandbox.files('out'), []);
});

test('the example working file checks clean', async t => {
  const { sandbox, ver } = setup(t);
  assert.equal((await ver('init', '--out=ver.json')).code, 0);
  assert.equal((await ver('check', 'ver.json', '--as-of=2026-11-06')).code, 0);
  assert.deepEqual(sandbox.files(), ['ver.json']);
});

// ---- the facts written down elsewhere ----------------------------------------

test('the skills state the release, counts and optional KSIs the plugin bundles', () => {
  const skill = name => fs.readFileSync(repoPath(PLUGIN, 'skills', name, 'SKILL.md'), 'utf8');
  const { counts, class_a_ksis: classA } = index;
  const providerRules = c => index.rulesets.flatMap(s => s.rules).filter(r => r.affects.includes('Providers') && r.types.includes('20x') && r.classes.includes(c)).length;
  const ids = (field, value) => bundledKsis.filter(k => k[field] === value).map(k => `\`${k.id}\``);
  const inWords = list => `${list.slice(0, -1).join(', ')} and ${list.at(-1)}`;

  assert.ok(skill('fedramp-20x-expert').includes(`\`${index.version}\``));
  assert.ok(skill('fedramp-20x-expert').includes(`${counts.rulesets} rulesets, ${counts.rules} rules, ${counts.indicators} Key Security Indicators`));
  assert.ok(skill('fedramp-20x-expert').includes(`${classA.required} required ones and any ${classA.choose} others`));
  assert.ok(skill('ksi-check').includes(`of which ${ids('class_b', 'optional').length} are optional: ${ids('class_b', 'optional').join(', ')}.`));
  assert.ok(skill('ksi-check').includes(`${classA.required} required KSIs, ${inWords(ids('class_a', 'required'))}, and any`));
  assert.equal(providerRules('b'), providerRules('c'));
  assert.ok(skill('sdr').includes(`${providerRules('c')} rules and ${counts.indicators} KSIs for Class B or C, and ${providerRules('a')} rules and the ${classA.required} required KSIs for Class A`));
});

test('the engineer plugin carries the same KSIs and release', async () => {
  const { loadFedRAMP20xKSI, getKSIsByClass } = await import(repoPath('plugins/personas/engineer/src/config-loader.js'));
  const config = await loadFedRAMP20xKSI();
  const control = id => id.toUpperCase().replace(/\.(\d+)$/, '($1)');
  assert.equal(config.version, index.version);
  assert.deepEqual(
    Object.entries(config.controls).map(([id, k]) => [id, k.title, k.description, k.classes, k.nist_mapping]).sort(),
    bundledKsis.map(k => [k.id, k.name, k.statement, { a: k.class_a, b: k.class_b, c: k.class_c }, k.controls.map(control)]).sort(),
  );
  assert.equal((await getKSIsByClass('A')).filter(k => !k.optional).length, index.class_a_ksis.required);
  for (const name of ['low', 'moderate', 'high']) {
    const text = fs.readFileSync(repoPath(`plugins/personas/engineer/config/frameworks/fedramp/fedramp-${name}.yaml`), 'utf8');
    assert.ok(text.includes(`dataset_version: "${index.version}"`), name);
  }
});
