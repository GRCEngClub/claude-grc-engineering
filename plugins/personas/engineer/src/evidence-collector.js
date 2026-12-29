import {
  loadProvider,
  listProviders,
  findEvidenceTopics,
  loadNISTFamily,
  getAllCloudCommands,
  getControlsByFedRAMPBaseline,
  describeFedRAMPBaseline,
  FEDRAMP_REV5_CLASSES,
  loadFedRAMP20xKSI,
  NIST_CONTROL_FAMILIES,
  loadExportControlFramework,
  getExportControlCommands
} from './config-loader.js';
import { buildEvidenceScript, EVIDENCE_PROVIDERS } from './evidence-script.js';

/**
 * List available providers
 * @returns {Promise<string[]>} Array of provider names
 */
export async function getAvailableProviders() {
  return listProviders();
}

function normalizeProvider(provider) {
  const normalized = String(provider).toLowerCase();
  if (!EVIDENCE_PROVIDERS.includes(normalized)) {
    throw new Error(`Unknown cloud provider: ${provider}. Must be one of: ${EVIDENCE_PROVIDERS.join(', ')}`);
  }
  return normalized;
}

const hasCommands = tests => Boolean(tests && (tests.evidence_script || (tests.commands && tests.commands.length)));

async function generateControlEvidence({ id, control, framework, provider }) {
  const generated = new Date().toISOString();
  const normalizedProvider = normalizeProvider(provider);
  const tests = control.cloud_tests || {};

  if (!hasCommands(tests[normalizedProvider])) {
    const others = EVIDENCE_PROVIDERS.filter(name => hasCommands(tests[name]));
    throw new Error(others.length
      ? `${id} has no evidence commands for ${normalizedProvider}. It has them for: ${others.join(', ')}`
      : `${id} has no evidence commands, so collect its evidence by hand`);
  }

  const { commands = [], evidence_script } = tests[normalizedProvider];
  const { script, checks, settings } = await buildEvidenceScript({
    title: `${framework} ${id}`,
    provider: normalizedProvider,
    controls: [{ id, title: control.title, commands, evidence_script }],
    generated
  });

  return {
    controlId: id,
    controlTitle: control.title,
    controlDescription: control.description,
    provider: normalizedProvider,
    commands,
    settings,
    script,
    metadata: { generated, framework, checks }
  };
}

/**
 * Generate an evidence collection script for one NIST 800-53 control
 * @param {string} controlId - NIST control ID (e.g., "AC-2", "IA-2(1)")
 * @param {string} provider - Cloud provider (aws, azure, gcp, kubernetes)
 * @returns {Promise<Object>} Control information, script, and the settings the script can use
 */
export async function generateNISTControlEvidence(controlId, provider = 'aws') {
  const id = controlId.toUpperCase();
  const { controls } = await loadNISTFamily(id.split('-')[0]);
  if (!controls[id]) {
    throw new Error(`This toolkit has no commands for NIST 800-53 ${id}. Check the ID, or collect its evidence by hand`);
  }
  return generateControlEvidence({ id, control: controls[id], framework: 'NIST 800-53', provider });
}

/**
 * Generate an evidence collection script for one FedRAMP 20x Key Security Indicator.
 * FedRAMP defines no commands for KSIs; these are this toolkit's starting points.
 * @param {string} ksiId - KSI ID (e.g., "KSI-IAM-APM")
 * @param {string} provider - Cloud provider (aws, azure, gcp, kubernetes)
 * @returns {Promise<Object>} KSI information, script, and the settings the script can use
 */
export async function generateKSIEvidence(ksiId, provider = 'aws') {
  const id = ksiId.toUpperCase();
  const { controls } = await loadFedRAMP20xKSI();
  if (!controls[id]) throw new Error(`KSI not found: ${ksiId}`);
  return generateControlEvidence({ id, control: controls[id], framework: 'FedRAMP 20x', provider });
}

/**
 * Generate an evidence collection script for one control of an export control or
 * government cloud framework
 * @param {string} controlId - Control ID that starts with the framework name (e.g., "EAR-3", "IRAP-ISM-2")
 * @param {string} provider - Cloud provider (aws, azure, gcp)
 * @returns {Promise<Object>} Control information, script, and the settings the script can use
 */
export async function generateExportControlItemEvidence(controlId, provider = 'aws') {
  const id = controlId.toUpperCase();
  const framework = id.split('-')[0];
  const { controls } = await loadExportControlFramework(framework);
  if (!controls[id]) {
    throw new Error(`Control not found: ${controlId}. ${framework} has: ${Object.keys(controls).join(', ')}`);
  }
  return generateControlEvidence({ id, control: controls[id], framework, provider });
}

/**
 * Generate an evidence collection script for a description, such as "MFA for all root users"
 * @param {string} description - What to check
 * @param {string} provider - Cloud provider (aws, azure, gcp, kubernetes)
 * @returns {Promise<Object>} The topics that fit best, and their script
 */
export async function generateTopicEvidence(description, provider = 'aws') {
  const generated = new Date().toISOString();
  const normalizedProvider = normalizeProvider(provider);
  const { topics } = await loadProvider(normalizedProvider);
  const found = findEvidenceTopics(description, topics);
  if (!found.length) {
    throw new Error(`No ${normalizedProvider} commands fit "${description}". Use a control ID such as AC-2, or name one of these topics: ${Object.values(topics).map(({ name }) => name).join(', ')}`);
  }
  if (!found.some(topic => topic.commands)) throw new Error(found.map(topic => topic.manual).join(' '));

  const { script, checks, settings } = await buildEvidenceScript({
    title: description,
    provider: normalizedProvider,
    controls: found.map(({ name, commands, manual }) => ({ id: 'Topic', title: name, commands, manual })),
    generated
  });
  return {
    topic: found.map(({ name }) => name).join(', '),
    provider: normalizedProvider,
    byHand: found.filter(topic => topic.manual).map(({ name, manual }) => `${name}: ${manual}`),
    settings,
    script,
    metadata: { generated, checks }
  };
}

/**
 * Generate evidence collection for all providers for a NIST control
 * @param {string} controlId - NIST control ID
 * @returns {Promise<Object>} Commands organized by provider
 */
export async function generateNISTControlEvidenceAllProviders(controlId) {
  const timestamp = new Date().toISOString();
  const allCommands = await getAllCloudCommands(controlId);

  const result = {
    controlId: allCommands.controlId,
    controlTitle: allCommands.controlTitle,
    controlDescription: allCommands.controlDescription,
    metadata: {
      generated: timestamp,
      framework: 'NIST 800-53'
    },
    providers: {}
  };

  for (const [provider, providerData] of Object.entries(allCommands.providers)) {
    result.providers[provider] = {
      commands: providerData.commands || [],
      evidence_script: providerData.evidence_script || null
    };
  }

  return result;
}

/**
 * Generate a complete evidence collection script for a FedRAMP Rev5 control list.
 *
 * The total is the official control count for the class (rule FRC-CSF-BSL).
 * "Automated" counts the controls this toolkit has a cloud check for; that is a
 * measure of the toolkit's coverage, not of a provider's implementation.
 * @param {string} baseline - Baseline name: low (Rev5 Class B), moderate (Class C), high (Class D)
 * @param {string} provider - Cloud provider
 * @returns {Promise<Object>} Full evidence collection script and metadata
 */
export async function generateFedRAMPBaselineEvidence(baseline, provider = 'aws') {
  const timestamp = new Date().toISOString();
  const normalizedBaseline = baseline.toLowerCase();
  const normalizedProvider = normalizeProvider(provider);

  const controls = await getControlsByFedRAMPBaseline(normalizedBaseline);
  const isAutomated = control => hasCommands(control.cloud_tests && control.cloud_tests[normalizedProvider]);
  const automated = controls.filter(isAutomated);
  const manual = controls.filter(control => !isAutomated(control)).map(control => control.id);

  const { script, checks, settings } = await buildEvidenceScript({
    title: `FedRAMP ${describeFedRAMPBaseline(normalizedBaseline)}`,
    provider: normalizedProvider,
    controls: automated.map(({ id, title, cloud_tests: tests }) => ({ id, title, ...tests[normalizedProvider] })),
    manual,
    generated: timestamp
  });

  return {
    baseline: normalizedBaseline,
    certificationType: 'Rev5',
    certificationClass: FEDRAMP_REV5_CLASSES[normalizedBaseline],
    provider: normalizedProvider,
    settings,
    script,
    metadata: {
      generated: timestamp,
      checks,
      totalControls: controls.length,
      automatedControls: automated.length,
      manualControls: manual.length,
      coveragePercent: controls.length > 0 ? Math.round((automated.length / controls.length) * 100) : 0
    },
    controlSummary: controls.map(c => ({
      id: c.id,
      title: c.title,
      family: c.family,
      hasAutomatedEvidence: isAutomated(c)
    }))
  };
}

/**
 * Get a summary of a FedRAMP Rev5 control list with evidence availability
 * @param {string} baseline - Baseline name: low (Rev5 Class B), moderate (Class C), high (Class D)
 * @param {string} provider - Cloud provider
 * @returns {Promise<Object>} Summary of controls and evidence availability
 */
export async function getFedRAMPBaselineSummary(baseline, provider = 'aws') {
  const normalizedBaseline = baseline.toLowerCase();
  const normalizedProvider = provider.toLowerCase();

  const controls = await getControlsByFedRAMPBaseline(normalizedBaseline);

  const byFamily = {};
  for (const control of controls) {
    const family = control.family || 'Unknown';
    if (!byFamily[family]) {
      byFamily[family] = {
        familyName: control.familyName,
        total: 0,
        automated: 0,
        controls: []
      };
    }

    byFamily[family].total++;
    const hasAutomated = !!(control.cloud_tests && control.cloud_tests[normalizedProvider]);
    if (hasAutomated) {
      byFamily[family].automated++;
    }

    byFamily[family].controls.push({
      id: control.id,
      title: control.title,
      hasAutomatedEvidence: hasAutomated
    });
  }

  return {
    baseline: normalizedBaseline,
    certificationType: 'Rev5',
    certificationClass: FEDRAMP_REV5_CLASSES[normalizedBaseline],
    provider: normalizedProvider,
    totalControls: controls.length,
    families: byFamily
  };
}

/**
 * Generate an evidence collection script for a whole export control or government cloud framework
 * @param {string} framework - Framework name (itar, ear, irap, ismap, pbmm)
 * @param {string} provider - Cloud provider (aws, azure, gcp)
 * @returns {Promise<Object>} Evidence collection script, its controls, and the settings it can use
 */
export async function generateExportControlEvidence(framework, provider = 'aws') {
  const timestamp = new Date().toISOString();
  const normalizedProvider = normalizeProvider(provider);
  const { framework: name, version, controls, manual } = await getExportControlCommands(framework, normalizedProvider);
  if (!controls.length) throw new Error(`${framework.toUpperCase()} has no evidence commands for ${normalizedProvider}`);

  const { script, checks, settings } = await buildEvidenceScript({
    title: name,
    provider: normalizedProvider,
    controls,
    manual,
    generated: timestamp
  });

  return {
    framework: name,
    version,
    provider: normalizedProvider,
    settings,
    script,
    controls,
    metadata: {
      generated: timestamp,
      checks,
      totalControls: controls.length + manual.length,
      automatedControls: controls.length
    }
  };
}

/**
 * Generate the evidence collection script for a control ID, a FedRAMP control list
 * or a framework that this toolkit has commands for
 * @param {string} target - e.g. "AC-2", "KSI-IAM-APM", "EAR-3", "fedramp-moderate", "itar"
 * @param {string} provider - Cloud provider (aws, azure, gcp, kubernetes)
 * @returns {Promise<Object>|null} The generated evidence, or null when the text names none of these
 */
export function generateFrameworkEvidence(target, provider = 'aws') {
  const name = target.trim().toUpperCase();
  const baseline = /^FEDRAMP-(LOW|MODERATE|HIGH)$/.exec(name);
  if (baseline) return generateFedRAMPBaselineEvidence(baseline[1], provider);
  if (/^KSI(-[A-Z0-9]+)+$/.test(name)) return generateKSIEvidence(name, provider);
  if (/^(ITAR|EAR|IRAP|ISMAP|PBMM)$/.test(name)) return generateExportControlEvidence(name, provider);
  if (/^(ITAR|EAR|IRAP|ISMAP|PBMM)(-[A-Z0-9]+)+$/.test(name)) return generateExportControlItemEvidence(name, provider);
  const control = /^([A-Z]{2})-\d+(\(\d+\))?$/.exec(name);
  if (control && NIST_CONTROL_FAMILIES[control[1]]) return generateNISTControlEvidence(name, provider);
  return null;
}
