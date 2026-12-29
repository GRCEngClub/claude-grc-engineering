import fs from 'fs/promises';
import { loadEvidenceInputs } from './config-loader.js';

const RUNTIME_FILE = new URL('./evidence-runtime.sh', import.meta.url);
const PROVIDER_NAMES = { aws: 'AWS', azure: 'Azure', gcp: 'Google Cloud', kubernetes: 'Kubernetes' };
const PROVIDER_CLIS = { aws: 'aws', azure: 'az', gcp: 'gcloud', kubernetes: 'kubectl' };

export const EVIDENCE_PROVIDERS = Object.keys(PROVIDER_CLIS);

const quote = value => `'${String(value).replace(/'/g, "'\\''")}'`;
// How many results a command stops after, e.g. "5, 20", or '' when it reads everything.
const resultLimit = cmd => [...new Set([...cmd.matchAll(/(?:--(?:first|limit|max|max-events|max-items|max-results|max_results|num-results|show-occurrences-from|tail|top)[= ]|\bhead -(?:n ?)?|\bobject_tags \S+ )([1-9]\d*)/g)].map(m => Number(m[1])))]
  .sort((a, b) => a - b).join(', ');
const oneLine = value => String(value).replace(/\s+/g, ' ').trim();

/**
 * Build a bash script that runs the evidence commands of one or more controls.
 *
 * A command with `for_each` runs once for every resource the script finds. A
 * command with `needs` is skipped until the user sets the named variables. See
 * config/evidence-inputs.yaml for both, and src/evidence-runtime.sh for the
 * states the script reports.
 * @param {Object} options
 * @param {string} options.title - What the evidence is for, e.g. "NIST 800-53 AC-2"
 * @param {string} options.provider - aws, azure, gcp or kubernetes
 * @param {Object[]} options.controls - Controls with `id`, `title`, and `commands`, `evidence_script` or both.
 *   One that no command can answer has `manual` instead, the text that says how to get the evidence
 * @param {string[]} [options.manual] - IDs of controls in scope that have no commands for the provider
 * @param {string} [options.generated] - Timestamp for the header
 * @returns {Promise<{script: string, checks: number, settings: Object}>} The script, how many checks
 *   it runs, and the variables the user can set with their descriptions
 */
export async function buildEvidenceScript({ title, provider, controls, manual = [], generated = new Date().toISOString() }) {
  const { settings: allSettings, [provider]: inputs } = await loadEvidenceInputs();
  const settings = {};
  const lists = new Map();
  const body = [];
  let checks = 0;

  const addCheck = ({ cmd, description, pass_criteria: lookFor, for_each: inputName, needs = [] }) => {
    const input = inputName ? inputs[inputName] : { label: '', variables: [] };
    if (!input) throw new Error(`Unknown evidence input for ${provider}: ${inputName}`);
    const names = [...new Set([...needs, ...(input.needs || [])])];
    for (const name of names) {
      if (!allSettings[name]) throw new Error(`Unknown evidence setting: ${name}`);
      settings[name] = allSettings[name];
    }
    if (inputName) lists.set(inputName, input.list.trimEnd());

    const heading = lookFor ? `${oneLine(description)}\n   Look for: ${oneLine(lookFor)}` : oneLine(description);
    const args = [quote(heading), quote(resultLimit(cmd)), quote(names.join(' ')), quote(inputName || ''), quote(input.label), ...input.variables];
    body.push(`check() {\n${cmd.trimEnd()}\n}`, `run_check ${args.join(' ')}`, '');
    checks++;
  };

  for (const control of controls) {
    const heading = oneLine(`${control.id}: ${control.title || control.id}`);
    body.push('# ============================================', `# ${heading}`, '# ============================================', `echo ${quote(`=== ${heading} ===`)}`, '');
    if (control.evidence_script) addCheck({ cmd: control.evidence_script.replace(/^#!.*\n/, ''), description: `Overview for ${control.id}` });
    for (const command of control.commands || []) addCheck(command);
    if (control.manual) body.push(`echo ${quote(`BY HAND: ${oneLine(control.manual)}`)}`, 'echo ""', '');
  }

  const programs = [PROVIDER_CLIS[provider]];
  if (/(^|[|(]\s*)jq\s|\b(graph_list|resource_graph|object_tags|metadata_items)\b/m.test([...body, ...lists.values()].join('\n'))) programs.push('jq');
  const names = Object.keys(settings);

  const script = [
    '#!/bin/bash',
    `# ${oneLine(title)} evidence collection`,
    `# Provider: ${PROVIDER_NAMES[provider]}`,
    `# Generated: ${generated}`,
    '#',
    '# The commands do not change your resources. The report says what each check found,',
    '# and marks a check INCOMPLETE when a command failed. Exit status: 0 when every',
    '# check that ran is complete, 1 when one is not, 2 when the script could not start.',
    ...(names.length ? [
      '#',
      '# These values cannot be looked up. Checks that need one are skipped until you set it:',
      ...names.map(name => `#   ${name}: ${oneLine(settings[name])}`),
    ] : []),
    '',
    (await fs.readFile(RUNTIME_FILE, 'utf-8')).trimEnd(),
    '',
    ...[...lists].flatMap(([name, list]) => [`list_${name}() {`, list, '}', '']),
    'echo "============================================"',
    `echo ${quote(`${oneLine(title)} evidence collection`)}`,
    'echo "Date: $(date -u +%Y-%m-%dT%H:%M:%SZ)"',
    `require_programs ${programs.join(' ')}`,
    `show_scope ${provider}`,
    'echo "============================================"',
    'echo ""',
    '',
    ...body,
    ...(manual.length ? [
      `echo ${quote(`No ${PROVIDER_NAMES[provider]} commands for these ${manual.length} controls, so collect their evidence another way:`)}`,
      `echo ${quote(manual.join(', '))} | fold -s -w 100`,
      'echo ""',
    ] : []),
    'finish',
    '',
  ].join('\n');

  return { script, checks, settings };
}
