import assert from 'node:assert/strict';
import test from 'node:test';
import { buildIndex, refreshBaseline, refreshKsiConfig } from '../../tools/build-fedramp-index.mjs';

const ksi = (name, force, extra = {}) => ({ name, statement: `${name} happens.`, controls: ['ac-2', 'ac-2.13'], updated: [{ date: '2026-06-24' }, { date: '2026-12-01' }], ...(typeof force === 'string' ? { force } : { varies_by_class: Object.fromEntries(Object.entries(force).map(([c, f]) => [c, { force: f }])) }), ...extra });
const ruleset = (name, classes, data, extra = {}) => ({
  info: { name, status: 'stable', tag: 't', effective: { is: 'required', date: {} }, subsets: Object.fromEntries(Object.values(data).flatMap(Object.keys).map(subset => [subset, { applicability: { types: ['20x', 'Rev5'], classes, affects: ['Providers'] } }])), ...extra },
  data,
});

// The rules the builder reads by name, and one of each way a class can vary.
function dataset() {
  const explanation = 'Explanation of how the rule is implemented, or not.';
  return {
    info: { version: '40', last_updated: '2027-02-03', meta: { baseline: 'CR26', profiles: { '20x': ['a', 'b', 'c'], rev5: ['b', 'c', 'd'] } } },
    KSI: {
      IAM: { name: 'Identity', status: 'stable', indicators: {
        'KSI-IAM-AAA': ksi('First', 'MUST'),
        'KSI-IAM-BBB': ksi('Second', { a: 'MAY', b: 'MAY', c: 'MUST', d: 'MUST' }),
      } },
    },
    FRR: {
      FRC: ruleset('Certification', ['A', 'B', 'C', 'D'], {
        all: { CLA: { 'FRC-CLA-KSI': { name: 'Class A KSIs', force: 'MUST', statement: 'Providers MUST address the 1 required Key Security Indicators along with any 1 optional Key Security Indicators of their choice.' } } },
        '20x': { CSX: { 'FRC-CSX-VVK': { name: 'Automation', varies_by_class: {
          a: { applicable: false },
          b: { force: 'SHOULD', statement: 'at least 1 automated method for each' },
          c: { force: 'MUST', statement: 'at least 2 automated methods for each' },
          d: { force: 'MUST', statement: 'at least 4 automated methods for each' },
        } } } },
        rev5: { CSF: { 'FRC-CSF-BSL': { name: 'Baselines', force: 'MUST', varies_by_class: { a: { applicable: false }, b: { rev5_controls_list: { AC: ['AC-01', 'AC-02 (01)'] } }, c: {}, d: {} } } } },
      }),
      SDR: ruleset('Decision record', ['A', 'B', 'C', 'D'], { all: { CSO: { 'SDR-CSO-FRR': { name: 'Rules', force: 'MUST', statement: 'x', varies_by_class: {
        a: { following_information: [explanation] },
        ...Object.fromEntries(['b', 'c', 'd'].map(c => [c, { following_information: [explanation, 'Validation that it works.', 'Independent validation.'] }])),
      } } } } }),
      VDR: ruleset('Detection', ['A', 'B', 'C', 'D'], { all: { TFR: {
        'VDR-TFR-PSD': { name: 'Samples', force: 'SHOULD', timeframe_type: 'days', varies_by_class: { a: { timeframe_num: 14 }, b: { timeframe_num: 7 }, c: { timeframe_num: 3 }, d: { timeframe_num: 1 } } },
        'VDR-TFR-PVR': { name: 'Mitigate', force: 'SHOULD', varies_by_class: { a: { statement: 'appropriate timeframes' }, b: { pain_timeframes: { 1: {}, 5: { irv_lev: { timeframe_num: 4, timeframe_type: 'days' } } } }, c: { pain_timeframes: {} }, d: { pain_timeframes: {} } } },
      } } }),
      VER: ruleset('Evaluation', ['B', 'C', 'D'], { all: { TFR: {
        'VER-TFR-EVU': { name: 'Evaluate', force: 'SHOULD', timeframe_type: 'days', varies_by_class: { b: { timeframe_num: 7 }, c: { timeframe_num: 5 }, d: { timeframe_num: 2 } } },
        'VER-TFR-MRH': { name: 'History', force: 'SHOULD', varies_by_class: { b: { timeframe_num: 1, timeframe_type: 'months' }, c: { timeframe_num: 14, timeframe_type: 'days', force: 'MUST' }, d: {} } },
        'VER-TFR-MAV': { name: 'Accept', force: 'MUST', timeframe_num: 192, timeframe_type: 'days' },
        'VER-TFR-MHR': { name: 'Report', force: 'MUST', timeframe_num: 1, timeframe_type: 'months', varies_by_class: { a: { applicable: true } } },
      } } }),
    },
  };
}
const changed = change => { const data = dataset(); change(data); return data; };
const ruleIn = (index, id) => index.rulesets.flatMap(s => s.rules).find(r => r.id === id);

test('a class adds to or leaves its subset, and inherits what it does not say', () => {
  const index = buildIndex(dataset());
  assert.equal(index.version, 'CR26.v40');
  assert.deepEqual(ruleIn(index, 'FRC-CSX-VVK').classes, ['b', 'c', 'd']);
  assert.deepEqual(ruleIn(index, 'FRC-CSX-VVK').force, { b: 'SHOULD', c: 'MUST', d: 'MUST' });
  assert.deepEqual(ruleIn(index, 'FRC-CSX-VVK').types, ['20x']);
  assert.deepEqual(ruleIn(index, 'VER-TFR-MHR').classes, ['a', 'b', 'c', 'd']);
  assert.deepEqual(ruleIn(index, 'VER-TFR-EVU').classes, ['b', 'c', 'd']);
  assert.equal(ruleIn(index, 'VER-TFR-EVU').force, 'SHOULD');
  assert.deepEqual(ruleIn(index, 'VER-TFR-MRH').force, { b: 'SHOULD', c: 'MUST', d: 'SHOULD' });
});

test('timeframes are kept only for the classes FedRAMP gives one', () => {
  const { timeframes } = buildIndex(dataset());
  assert.deepEqual(timeframes.evaluation_from_detection.by_class, { b: { force: 'SHOULD', num: 7, type: 'days' }, c: { force: 'SHOULD', num: 5, type: 'days' }, d: { force: 'SHOULD', num: 2, type: 'days' } });
  assert.deepEqual(Object.keys(timeframes.mitigation_from_evaluation.by_class), ['b', 'c', 'd']);
  assert.deepEqual(timeframes.mitigation_from_evaluation.by_class.b, { 1: {}, 5: { irv_lev: { num: 4, type: 'days' } } });
  assert.deepEqual(Object.keys(timeframes.machine_readable_history.by_class), ['b', 'c']);
  assert.deepEqual(timeframes.accepted_after, { rule: 'VER-TFR-MAV', num: 192, type: 'days', classes: ['b', 'c', 'd'] });
  assert.equal(timeframes.detection[0].by_class.a.num, 14);
  assert.equal(timeframes.automated_ksi_validation.by_class.c.methods_per_ksi, 2);
});

test('MUST and MAY become required and optional, for published 20x classes only', () => {
  const index = buildIndex(dataset());
  const [first, second] = index.themes[0].indicators;
  assert.deepEqual([first.class_a, first.class_b, first.class_c, first.class_d], ['required', 'required', 'required', undefined]);
  assert.deepEqual([second.class_a, second.class_b, second.class_c], ['optional', 'optional', 'required']);
  assert.deepEqual(index.class_a_ksis, { rule: 'FRC-CLA-KSI', required: 1, choose: 1 });
  assert.deepEqual(index.decision_record.by_class.a, ['implementation']);
  assert.deepEqual(index.decision_record.by_class.c, ['implementation', 'validation', 'assessment']);
});

for (const [name, change, message] of [
  ['another baseline', d => { d.info.meta.baseline = 'CR28'; }, /baseline is "CR28"/],
  ['no baseline', d => { delete d.info.meta; }, /baseline is undefined/],
  ['a missing rule', d => { delete d.FRR.VER.data.all.TFR['VER-TFR-MAV']; }, /VER-TFR-MAV is missing/],
  ['an unknown rule force', d => { d.FRR.VER.data.all.TFR['VER-TFR-EVU'].force = 'OUGHT'; }, /VER-TFR-EVU has force "OUGHT"/],
  ['an unknown KSI force', d => { d.KSI.IAM.indicators['KSI-IAM-AAA'].force = 'SHOULD'; }, /KSI-IAM-AAA has force "SHOULD"/],
  ['a Class A count that does not add up', d => { d.KSI.IAM.indicators['KSI-IAM-BBB'] = ksi('Second', 'MUST'); }, /does not match the 2 KSIs marked MUST/],
  ['a deadline that starts to vary by class', d => { const r = d.FRR.VER.data.all.TFR['VER-TFR-MAV']; delete r.timeframe_num; r.varies_by_class = { b: { timeframe_num: 192 } }; }, /no longer has one timeframe/],
  ['a reworded decision record item', d => { d.FRR.SDR.data.all.CSO['SDR-CSO-FRR'].varies_by_class.c.following_information[1] = 'Proof that it works.'; }, /worded differently.*Proof that it works/],
  ['one class with its own deadline', d => { d.FRR.VER.data.all.TFR['VER-TFR-MAV'].varies_by_class = { d: { timeframe_num: 90 } }; }, /VER-TFR-MAV no longer has one timeframe/],
  ['one class with its own unit', d => { d.FRR.VER.data.all.TFR['VER-TFR-MHR'].varies_by_class.a.timeframe_type = 'weeks'; }, /VER-TFR-MHR no longer has one timeframe/],
]) {
  test(`the builder stops at ${name}`, () => assert.throws(() => buildIndex(changed(change)), message));
}

const KSI_FILE = `# dataset version CR26.v39, last updated 2027-01-01:
version: "CR26.v39"
last_updated: "2027-01-01"
reference:
  dataset: https://raw.githubusercontent.com/FedRAMP/rules/CR26.v39/fedramp-consolidated-rules.json

class_summary:
  a: { required: 9, optional: 9 }

description: >
  9 themes and 99 indicators. Ours.

categories:
  IAM:
    id: KSI-IAM
    name: "Old theme"
    description: "Indicators: Old name; Second"
    indicator_count: 9
    status: draft

controls:
  KSI-IAM-AAA:
    title: "Old name"
    description: "Old statement."
    category: IAM
    nist_mapping: [AC-1]
    classes: { a: optional, b: optional, c: optional }
    updated: "2026-01-01"
    cloud_tests:
      aws:
        commands:
          - cmd: "aws iam list-users"
            title: "ours"

        evidence_script: |
          echo "$1 $&"

  KSI-IAM-BBB:
    title: "Second"
    description: "Second happens."
    category: IAM
    nist_mapping: [AC-1]
    classes: { a: optional, b: optional, c: required }
    updated: "2026-01-01"
`;

test('refreshing the engineer KSI file changes FedRAMP\'s fields and nothing else', () => {
  const data = changed(d => { d.KSI.IAM.indicators['KSI-IAM-AAA'].name = 'Costs $1 "now"'; });
  const out = refreshKsiConfig(KSI_FILE, data, buildIndex(data));
  const [before, after] = [KSI_FILE.split('\n'), out.split('\n')];
  assert.deepEqual(after.filter(line => !before.includes(line)), [
    '# dataset version CR26.v40, last updated 2027-02-03:',
    'version: "CR26.v40"',
    'last_updated: "2027-02-03"',
    '  dataset: https://raw.githubusercontent.com/FedRAMP/rules/CR26.v40/fedramp-consolidated-rules.json',
    '  a: { required: 1, optional: 1, choose: 1, source_rule: FRC-CLA-KSI }',
    '  b: { required: 1, optional: 1 }',
    '  c: { required: 2, optional: 0 }',
    '  1 themes and 2 indicators. Ours.',
    '    name: "Identity"',
    '    description: "Indicators: Costs $1 \\"now\\"; Second"',
    '    indicator_count: 2',
    '    status: stable',
    '    title: "Costs $1 \\"now\\""',
    '    description: "First happens."',
    '    nist_mapping: [AC-2, AC-2(13)]',
    '    classes: { a: required, b: required, c: required }',
    '    updated: "2026-12-01"',
    '    nist_mapping: [AC-2, AC-2(13)]',
    '    updated: "2026-12-01"',
  ]);
  assert.ok(out.includes('            title: "ours"\n\n        evidence_script: |\n          echo "$1 $&"\n'));
  assert.equal(refreshKsiConfig(out, data, buildIndex(data)), out);
});

test('a KSI that FedRAMP adds or drops is reported for a person to edit', () => {
  const data = changed(d => { d.KSI.IAM.indicators['KSI-IAM-CCC'] = ksi('Third', { a: 'MAY', b: 'MUST', c: 'MUST' }); delete d.KSI.IAM.indicators['KSI-IAM-BBB']; });
  assert.throws(() => refreshKsiConfig(KSI_FILE, data, buildIndex(data)), /KSIs to add: KSI-IAM-CCC\. To remove: KSI-IAM-BBB\./);
});

test('a changed Rev5 control list is reported, whichever way FedRAMP writes the IDs', () => {
  const data = dataset();
  const index = buildIndex(data);
  const file = controls => `# (CR26), dataset version CR26.v39, rule FRC-CSF-BSL\ndataset_version: "CR26.v39"\ncontrols:\n${controls.map(id => `  ${id}: { required: true }\n`).join('')}`;
  const options = { file: 'fedramp-low.yaml', klass: 'b' };
  assert.equal(refreshBaseline(file(['AC-1', 'AC-2(1)']), data, index, options), file(['AC-1', 'AC-2(1)']).replaceAll('v39', 'v40'));
  assert.throws(() => refreshBaseline(file(['AC-1', 'AC-3']), data, index, options), /fedramp-low\.yaml first\. Controls to add: AC-2\(1\)\. To remove: AC-3\./);
});
