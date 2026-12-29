#!/usr/bin/env node
// Brings the repository up to date with FedRAMP's machine-readable Consolidated
// Rules. Run it when FedRAMP publishes a release (monthly, usually the first
// week), then review the diff. It writes
//   - plugins/frameworks/fedramp-20x/data/cr26-index.json, and
//   - the FedRAMP fields in plugins/personas/engineer/config/frameworks/fedramp/.
//
//   node tools/build-fedramp-index.mjs [path-or-url] [--check]
//
// The index is what the fedramp-20x plugin ships so it works offline: KSI IDs, names,
// statements and control mappings, every rule's ID, name, force and
// applicability, and the timeframe tables. Rule statements are not bundled;
// /fedramp-20x:sync-rules downloads the full dataset for those.
//
// The builder stops when the dataset has a shape it does not know. A wrong
// index is worse than an old one.

import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CLASSES, RULES_URL, releaseName } from '../plugins/frameworks/fedramp-20x/scripts/lib.js';

const REPO = fileURLToPath(new URL('../', import.meta.url));
const INDEX = 'plugins/frameworks/fedramp-20x/data/cr26-index.json';
const ENGINEER = 'plugins/personas/engineer/config/frameworks/fedramp';
const BASELINE = 'CR26';
const FORCES = ['MUST', 'MUST NOT', 'SHOULD', 'SHOULD NOT', 'MAY'];

// How the items of a Security Decision Record start. An item that starts in
// another way may be a reworded requirement.
const RECORD_ITEMS = /^(Explanation of how the rule is implemented|Any time a supporting document is referenced|Verification that|Validation that|Independent verification|Independent validation|Any responses or clarifications|Rule-specific artifacts)\b/;

const timeframe = node => (node?.timeframe_num !== undefined ? { num: node.timeframe_num, type: node.timeframe_type } : null);

// One entry per rule, with everything that varies by class worked out. A field
// under varies_by_class replaces the rule's own; a field left out there is
// inherited. `applicable` there overrides the classes of the rule's subset.
function readRules(FRR) {
  const rules = new Map();
  for (const [key, set] of Object.entries(FRR)) {
    const subsets = { ...set.info.subsets, ...set.info['20x']?.subsets, ...set.info.rev5?.subsets };
    for (const [bucket, groups] of Object.entries(set.data)) {
      for (const [subset, group] of Object.entries(groups)) {
        const applicability = subsets[subset]?.applicability || {};
        const subsetClasses = (applicability.classes || []).map(c => c.toLowerCase());
        for (const [id, rule] of Object.entries(group)) {
          const { varies_by_class: varies = {}, ...common } = rule;
          const byClass = Object.fromEntries(CLASSES
            .filter(c => varies[c]?.applicable ?? subsetClasses.includes(c))
            .map(c => [c, { ...common, ...varies[c] }]));
          for (const [c, entry] of Object.entries({ ...byClass, any: subsetClasses.length ? null : common })) {
            if (entry && !FORCES.includes(entry.force)) throw new Error(`${id} has force ${JSON.stringify(entry.force)} for class ${c}; the index builder needs updating.`);
          }
          rules.set(id, { id, key, bucket, subset, applicability, common, byClass });
        }
      }
    }
  }
  return rules;
}

function ruleEntry({ id, bucket, subset, applicability, common, byClass }) {
  const forces = Object.fromEntries(Object.entries(byClass).map(([c, entry]) => [c, entry.force]));
  const distinct = new Set(Object.values(forces));
  return {
    id,
    name: common.name,
    subset,
    bucket,
    affects: common.affects || applicability.affects || [],
    force: distinct.size > 1 ? forces : [...distinct][0] ?? common.force,
    types: bucket === '20x' ? ['20x'] : bucket === 'rev5' ? ['Rev5'] : applicability.types || [],
    classes: Object.keys(byClass),
    ...(common.schema?.url ? { schema: common.schema.url } : {}),
  };
}

// FedRAMP says how a KSI applies to a class through its force.
function ksiEntry(id, ksi, classes) {
  const applies = Object.fromEntries(classes.map(c => {
    const force = ksi.varies_by_class?.[c]?.force ?? ksi.force;
    const value = { MUST: 'required', MAY: 'optional' }[force];
    if (!value) throw new Error(`${id} has force ${JSON.stringify(force)} for class ${c}; the index builder needs updating.`);
    return [`class_${c}`, value];
  }));
  if (typeof ksi.statement !== 'string') throw new Error(`${id} has no common statement; the index builder needs updating.`);
  return { id, name: ksi.name, statement: ksi.statement, ...applies, controls: ksi.controls || [] };
}

export function buildIndex(dataset) {
  const { info, FRR, KSI } = dataset;
  if (info?.meta?.baseline !== BASELINE) throw new Error(`The dataset's baseline is ${JSON.stringify(info?.meta?.baseline)}, not ${BASELINE}; the index builder and the plugin's skills need reviewing.`);
  const profiles = info.meta.profiles;
  if (!profiles?.['20x']?.length || !profiles?.rev5?.length) throw new Error('The dataset lists no 20x or Rev5 class profiles; the index builder needs updating.');

  const rules = readRules(FRR);
  const find = id => {
    if (!rules.has(id)) throw new Error(`Rule ${id} is missing from the dataset; the index builder needs updating.`);
    return rules.get(id);
  };
  // { b: pick(entry), c: ... } for the classes a rule applies to and `pick` finds a value in.
  const perClass = (id, pick) => Object.fromEntries(Object.entries(find(id).byClass).map(([c, entry]) => [c, pick(entry)]).filter(([, value]) => value));
  const timeframes = id => perClass(id, entry => (timeframe(entry) ? { force: entry.force, ...timeframe(entry) } : null));
  const single = id => {
    const { common, byClass } = find(id);
    const value = timeframe(common);
    const shared = entry => entry.timeframe_num === value.num && entry.timeframe_type === value.type;
    if (!value || !Object.values(byClass).every(shared)) throw new Error(`Rule ${id} no longer has one timeframe for every class; the index builder needs updating.`);
    return { rule: id, ...value, classes: Object.keys(byClass) };
  };

  const themes = Object.entries(KSI).map(([key, theme]) => ({
    id: key,
    name: theme.name,
    status: theme.status,
    indicators: Object.entries(theme.indicators).map(([id, ksi]) => ksiEntry(id, ksi, profiles['20x'])),
  }));

  const rulesets = Object.entries(FRR).map(([key, set]) => {
    const effective = type => {
      const e = (set.info[type] || set.info).effective;
      return e ? { is: e.is, obtain: e.date?.obtain ?? null, maintain: e.date?.maintain ?? null, grace: e.date?.grace?.default ?? null, grace_until_next_assessment: e.date?.grace?.until_next_assessment === true } : null;
    };
    return {
      key,
      name: set.info.name,
      status: set.info.status,
      tag: set.info.tag,
      effective: { '20x': effective('20x'), rev5: effective('rev5') },
      rules: [...rules.values()].filter(rule => rule.key === key).map(ruleEntry),
    };
  });

  // Class A providers address every required KSI plus a number they choose.
  const classA = find('FRC-CLA-KSI').common.statement;
  const [, required, choose] = /\b(\d+) required Key Security Indicators along with any (\d+) optional\b/.exec(classA) || [];
  const requiredA = themes.flatMap(t => t.indicators).filter(ksi => ksi.class_a === 'required').length;
  if (Number(required) !== requiredA) throw new Error(`FRC-CLA-KSI does not match the ${requiredA} KSIs marked MUST for Class A: ${classA}`);

  const contents = perClass('SDR-CSO-FRR', entry => {
    const items = entry.following_information.join('\n');
    const unknown = entry.following_information.find(item => !RECORD_ITEMS.test(item));
    if (unknown || !/^Explanation of how the rule is implemented/m.test(items)) throw new Error(`SDR-CSO-FRR is worded differently; the index builder needs updating: ${unknown ?? 'no explanation is asked for'}`);
    return ['implementation', ...(/^Validation that/m.test(items) ? ['validation'] : []), ...(/^Independent validation/m.test(items) ? ['assessment'] : [])];
  });

  return {
    note: 'Generated by tools/build-fedramp-index.mjs from FedRAMP\'s Consolidated Rules. Do not edit by hand.',
    source: 'https://github.com/FedRAMP/rules',
    version: releaseName(info),
    last_updated: info.last_updated,
    profiles,
    counts: {
      themes: themes.length,
      indicators: themes.reduce((n, t) => n + t.indicators.length, 0),
      rulesets: rulesets.length,
      rules: rules.size,
    },
    class_a_ksis: { rule: 'FRC-CLA-KSI', required: Number(required), choose: Number(choose) },
    decision_record: { rule: 'SDR-CSO-FRR', by_class: contents },
    themes,
    rulesets,
    timeframes: {
      detection: [...rules.keys()].filter(id => /^VDR-TFR-P[A-Z]D$/.test(id)).map(id => ({ rule: id, name: find(id).common.name, by_class: timeframes(id) })),
      mitigation_from_evaluation: {
        rule: 'VDR-TFR-PVR',
        force: find('VDR-TFR-PVR').common.force,
        by_class: perClass('VDR-TFR-PVR', entry => entry.pain_timeframes && Object.fromEntries(Object.entries(entry.pain_timeframes)
          .map(([rating, cells]) => [rating, Object.fromEntries(Object.entries(cells).map(([cell, value]) => [cell, timeframe(value)]))]))),
      },
      evaluation_from_detection: { rule: 'VER-TFR-EVU', by_class: timeframes('VER-TFR-EVU') },
      accepted_after: single('VER-TFR-MAV'),
      machine_readable_history: { rule: 'VER-TFR-MRH', by_class: timeframes('VER-TFR-MRH') },
      human_readable_report: single('VER-TFR-MHR'),
      automated_ksi_validation: {
        rule: 'FRC-CSX-VVK',
        by_class: perClass('FRC-CSX-VVK', ({ force, statement }) => {
          const match = /at least (\d+) automated method/.exec(statement);
          if (!match) throw new Error(`FRC-CSX-VVK is worded differently: ${statement}`);
          return { force, methods_per_ksi: Number(match[1]) };
        }),
      },
    },
  };
}

// The dataset writes one control as ac-2.1 in some places and AC-02 (01) in others; ours is AC-2(1).
function controlId(id) {
  const [, family, number, enhancement] = /^([a-z]{2})-0*(\d+)(?:\.| ?\()?0*(\d+)?\)?$/i.exec(id) || [];
  if (!family) throw new Error(`Unrecognised control ID ${id}; the index builder needs updating.`);
  return `${family.toUpperCase()}-${number}${enhancement ? `(${enhancement})` : ''}`;
}

function replaceOnce(text, pattern, value, what) {
  if (!pattern.test(text)) throw new Error(`Could not find ${what}; the index builder needs updating.`);
  return text.replace(pattern, () => value);
}

// Rewrites FedRAMP's fields in the engineer plugin's KSI file and leaves the
// toolkit's own cloud_tests as they are.
export function refreshKsiConfig(text, dataset, index) {
  const { version, last_updated: updated, class_a_ksis: classA } = index;
  const indicators = index.themes.flatMap(theme => theme.indicators);
  const present = [...text.matchAll(/^ {2}(KSI-[A-Z]{3}-[A-Z]{3}):$/gm)].map(match => match[1]);
  const [added, removed] = [indicators.map(k => k.id).filter(id => !present.includes(id)), present.filter(id => !indicators.some(k => k.id === id))];
  if (added.length || removed.length) throw new Error(`Edit ${ENGINEER}/fedramp-20x-ksi.yaml first. KSIs to add: ${added.join(', ') || 'none'}. To remove: ${removed.join(', ') || 'none'}.`);

  let out = replaceOnce(text, /dataset version \S+, last updated [\d-]+:/, `dataset version ${version}, last updated ${updated}:`, 'the dataset version comment');
  out = replaceOnce(out, /^version: .*$/m, `version: "${version}"`, 'version');
  out = replaceOnce(out, /^last_updated: .*$/m, `last_updated: "${updated}"`, 'last_updated');
  out = replaceOnce(out, /FedRAMP\/rules\/[^/\s]+\/fedramp-consolidated-rules\.json$/m, `FedRAMP/rules/${version}/fedramp-consolidated-rules.json`, 'the dataset URL');
  const count = (c, value) => indicators.filter(ksi => ksi[`class_${c}`] === value).length;
  const summary = ['a', 'b', 'c'].map(c => `  ${c}: { required: ${count(c, 'required')}, optional: ${count(c, 'optional')}${c === 'a' ? `, choose: ${classA.choose}, source_rule: ${classA.rule}` : ''} }\n`);
  out = replaceOnce(out, /^class_summary:\n(?: {2}.*\n)+/m, `class_summary:\n${summary.join('')}`, 'class_summary');

  out = replaceOnce(out, /^ {2}\d+ themes and \d+ indicators\./m, `  ${index.themes.length} themes and ${indicators.length} indicators.`, 'the number of themes and indicators');
  const categories = index.themes.map(theme => `  ${theme.id}:
    id: KSI-${theme.id}
    name: ${JSON.stringify(theme.name)}
    description: ${JSON.stringify(`Indicators: ${theme.indicators.map(ksi => ksi.name).join('; ')}`)}
    indicator_count: ${theme.indicators.length}
    status: ${theme.status}
`);
  out = replaceOnce(out, /^categories:\n(?: {2}.*\n)+/m, `categories:\n${categories.join('')}`, 'categories');

  for (const ksi of indicators) {
    const source = dataset.KSI[ksi.id.split('-')[1]].indicators[ksi.id];
    const block = new RegExp(`^ {2}${ksi.id}:\\n(?: {4}.*\\n|\\n(?= {4}))+`, 'm');
    const fields = {
      title: JSON.stringify(ksi.name),
      description: JSON.stringify(ksi.statement),
      nist_mapping: `[${ksi.controls.map(controlId).join(', ')}]`,
      classes: `{ a: ${ksi.class_a}, b: ${ksi.class_b}, c: ${ksi.class_c} }`,
      updated: `"${source.updated.map(change => change.date).sort().at(-1)}"`,
    };
    let entry = block.exec(out)?.[0] ?? '';
    for (const [field, value] of Object.entries(fields)) entry = replaceOnce(entry, new RegExp(`^ {4}${field}: .*$`, 'm'), `    ${field}: ${value}`, `${field} of ${ksi.id}`);
    out = out.replace(block, () => entry);
  }
  return out;
}

const listedControls = text => [...text.matchAll(/^ {2}([A-Z]{2}-\d+(?:\(\d+\))?):/gm)].map(match => match[1]);

// The control titles in these files are ours, so a changed list is reported
// for a person to edit. Only the dataset version is rewritten.
export function refreshBaseline(text, dataset, index, { file, klass, inherited = '' }) {
  const rule = dataset.FRR.FRC.data.rev5.CSF['FRC-CSF-BSL'];
  const wanted = Object.values(rule.varies_by_class[klass].rev5_controls_list).flat().map(controlId);
  const have = listedControls(`${inherited}\n${text}`);
  const [added, removed] = [wanted.filter(id => !have.includes(id)), have.filter(id => !wanted.includes(id))];
  if (added.length || removed.length) throw new Error(`Edit ${ENGINEER}/${file} first. Controls to add: ${added.join(', ') || 'none'}. To remove: ${removed.join(', ') || 'none'}.`);
  const out = replaceOnce(text, /dataset version \S+, rule/, `dataset version ${index.version}, rule`, `the dataset version comment in ${file}`);
  return replaceOnce(out, /^dataset_version: .*$/m, `dataset_version: "${index.version}"`, `dataset_version in ${file}`);
}

// Every file this tool maintains, as [path, new text].
export async function refresh(dataset, repo = REPO) {
  const index = buildIndex(dataset);
  const read = name => readFile(path.join(repo, ENGINEER, name), 'utf8');
  const [ksi, low, moderate, high] = await Promise.all(['20x-ksi', 'low', 'moderate', 'high'].map(name => read(`fedramp-${name}.yaml`)));
  return {
    index,
    files: [
      [INDEX, `${JSON.stringify(index, null, 1)}\n`],
      [`${ENGINEER}/fedramp-20x-ksi.yaml`, refreshKsiConfig(ksi, dataset, index)],
      [`${ENGINEER}/fedramp-low.yaml`, refreshBaseline(low, dataset, index, { file: 'fedramp-low.yaml', klass: 'b' })],
      [`${ENGINEER}/fedramp-moderate.yaml`, refreshBaseline(moderate, dataset, index, { file: 'fedramp-moderate.yaml', klass: 'c' })],
      [`${ENGINEER}/fedramp-high.yaml`, refreshBaseline(high, dataset, index, { file: 'fedramp-high.yaml', klass: 'd', inherited: moderate })],
    ],
  };
}

async function load(source) {
  if (/^https:\/\//.test(source)) {
    const res = await fetch(source, { signal: AbortSignal.timeout(60_000) });
    if (!res.ok) throw new Error(`HTTP ${res.status} fetching ${source}`);
    return res.json();
  }
  return JSON.parse(await readFile(source, 'utf8'));
}

const USAGE = `Usage: node tools/build-fedramp-index.mjs [path-or-url] [--check]

Default source: ${RULES_URL}
--check writes nothing and exits 1 when a committed file differs from the source.
`;

async function main(args) {
  if (args.includes('--help') || args.includes('-h')) { process.stdout.write(USAGE); return 0; }
  const { index, files } = await refresh(await load(args.find(a => !a.startsWith('--')) || RULES_URL));
  const stale = [];
  for (const [file, text] of files) if (await readFile(path.join(REPO, file), 'utf8').catch(() => '') !== text) stale.push([file, text]);
  if (!stale.length) { process.stdout.write(`FedRAMP data is current (${index.version}).\n`); return 0; }
  const names = stale.map(([file]) => `  ${file}\n`).join('');
  if (args.includes('--check')) {
    process.stderr.write(`These files differ from FedRAMP rules ${index.version}. Run node tools/build-fedramp-index.mjs\n${names}`);
    return 1;
  }
  for (const [file, text] of stale) await writeFile(path.join(REPO, file), text);
  const { counts } = index;
  process.stdout.write(`FedRAMP rules ${index.version}: ${counts.indicators} KSIs in ${counts.themes} themes, ${counts.rules} rules in ${counts.rulesets} rulesets\nUpdated:\n${names}`);
  return 0;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main(process.argv.slice(2)).then(code => { process.exitCode = code; }, err => { process.stderr.write(`${err.message}\n`); process.exitCode = 1; });
}
