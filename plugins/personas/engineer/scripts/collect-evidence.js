#!/usr/bin/env node

import { generateFrameworkEvidence, generateTopicEvidence, getAvailableProviders } from '../src/evidence-collector.js';
import fs from 'fs/promises';

function usageText(providersText = 'aws, azure, gcp, kubernetes') {
  return [
    'Usage: node scripts/collect-evidence.js "<control>" [provider]',
    '',
    'The control is one of:',
    '  a NIST 800-53 control            AC-2, "IA-2(1)"',
    '  a FedRAMP 20x KSI                KSI-IAM-APM',
    '  a FedRAMP Rev5 control list      fedramp-low, fedramp-moderate, fedramp-high',
    '  another framework, or a control  itar, ear, irap, ismap, pbmm, EAR-3',
    '  a description of what to check   "MFA for all root users"',
    '',
    'Examples:',
    '  node scripts/collect-evidence.js AC-2 aws',
    '  node scripts/collect-evidence.js fedramp-moderate azure',
    '  node scripts/collect-evidence.js "MFA for all root users" aws',
    '  node scripts/collect-evidence.js "Storage accounts encrypted" azure',
    '  node scripts/collect-evidence.js "Service account keys" gcp',
    '  node scripts/collect-evidence.js "RBAC roles configured" kubernetes',
    '',
    `Supported providers: ${providersText}`,
    'The result is a bash script that calls the CLI of the provider.',
    '',
    'Options:',
    '  -h, --help   Show this help text'
  ].join('\n');
}

async function writeEvidence(control, result) {
  const filename = `evidence_${Date.now()}.sh`;
  await fs.writeFile(filename, result.script, { encoding: 'utf-8', mode: 0o755 });

  const { metadata, settings, provider, byHand = [] } = result;
  console.log(`Evidence script generated: ${filename}`);
  console.log(`\nControl: ${result.controlId ? `${result.controlId} ${result.controlTitle}` : control}`);
  if (result.topic) console.log(`Topic: ${result.topic}`);
  console.log(`Provider: ${provider}`);
  console.log(`Checks: ${metadata.checks}`);
  if (metadata.totalControls) {
    console.log(`Controls with commands: ${metadata.automatedControls} of ${metadata.totalControls}. The script lists the others.`);
  }
  if (Object.keys(settings).length) {
    console.log('\nChecks that need one of these variables are skipped until you set it:');
    for (const [name, description] of Object.entries(settings)) console.log(`  ${name}: ${description}`);
  }
  if (byHand.length) {
    console.log('\nNo command can read this evidence, so collect it by hand:');
    for (const instructions of byHand) console.log(`  ${instructions}`);
  }
  console.log('\nNext steps:');
  console.log('  1. Review the generated script');
  console.log(`  2. Sign in to ${provider} with a read-only identity`);
  console.log(`  3. Run: bash ${filename} > evidence_report.txt`);
  console.log('  4. Fix any check that the report marks INCOMPLETE, and run the script again');
}

async function main() {
  const args = process.argv.slice(2);
  if (args.includes('--help') || args.includes('-h')) {
    console.log(usageText());
    return;
  }

  const [control, provider = 'aws', format] = args;

  if (!control) {
    const providers = await getAvailableProviders();
    console.error(usageText(providers.join(', ')));
    process.exit(1);
  }

  try {
    if (format && format.toLowerCase() !== 'bash') {
      throw new Error(`Evidence for ${control} is only available as a bash script, not ${format}`);
    }
    await writeEvidence(control, await (generateFrameworkEvidence(control, provider) ?? generateTopicEvidence(control, provider)));
  } catch (error) {
    console.error(`Error: ${error.message}`);
    process.exit(1);
  }
}

main();
