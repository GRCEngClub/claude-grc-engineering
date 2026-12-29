#!/usr/bin/env node

import { generateEvidenceScript, generateFrameworkEvidence, getAvailableProviders } from '../src/evidence-collector.js';
import fs from 'fs/promises';

function usageText(providersText = 'aws, azure, gcp, kubernetes') {
  return [
    'Usage: node scripts/collect-evidence.js "<control>" [provider] [format]',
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
    '  node scripts/collect-evidence.js "MFA for all root users" aws python',
    '  node scripts/collect-evidence.js "All S3 buckets encrypted" aws bash',
    '  node scripts/collect-evidence.js "Storage accounts encrypted" azure bash',
    '  node scripts/collect-evidence.js "2-step verification" gcp python',
    '  node scripts/collect-evidence.js "RBAC roles configured" kubernetes bash',
    '',
    `Supported providers: ${providersText}`,
    'Supported formats: python, bash. A control ID or framework gives bash; a description gives python by default.',
    '',
    'Options:',
    '  -h, --help   Show this help text'
  ].join('\n');
}

async function writeFrameworkEvidence(control, result) {
  const filename = `evidence_${Date.now()}.sh`;
  await fs.writeFile(filename, result.script, { encoding: 'utf-8', mode: 0o755 });

  const { metadata, settings, provider } = result;
  console.log(`Evidence script generated: ${filename}`);
  console.log(`\nControl: ${result.controlId ? `${result.controlId} ${result.controlTitle}` : control}`);
  console.log(`Provider: ${provider}`);
  console.log(`Checks: ${metadata.checks}`);
  if (metadata.totalControls) {
    console.log(`Controls with commands: ${metadata.automatedControls} of ${metadata.totalControls}. The script lists the others.`);
  }
  if (Object.keys(settings).length) {
    console.log('\nChecks that need one of these variables are skipped until you set it:');
    for (const [name, description] of Object.entries(settings)) console.log(`  ${name}: ${description}`);
  }
  console.log('\nNext steps:');
  console.log('  1. Review the generated script');
  console.log(`  2. Sign in to ${provider} with a read-only identity`);
  console.log(`  3. Run: bash ${filename} > evidence_report.txt`);
  console.log('  4. Fix any check that the report marks INCOMPLETE, and run the script again');
}

async function writeTemplateEvidence(control, provider, format) {
  const result = await generateEvidenceScript(control, provider, format);

  const ext = format === 'python' ? '.py' : '.sh';
  const filename = `evidence_${Date.now()}${ext}`;

  await fs.writeFile(filename, result.script, 'utf-8');

  if (format === 'bash') {
    await fs.chmod(filename, 0o755);
  }

  console.log(`Evidence script generated: ${filename}`);
  console.log('');
  console.log('---');
  console.log(result.script);
  console.log('---');

  if (result.instructions) {
    const instructionsFile = filename.replace(ext, '_instructions.md');
    await fs.writeFile(instructionsFile, result.instructions, 'utf-8');
    console.log(`\nInstructions saved: ${instructionsFile}`);
  }

  console.log(`\nControl: ${control}`);
  console.log(`Provider: ${provider}`);
  console.log(`Format: ${format}`);
  console.log(`Generated: ${result.metadata.generated}`);
  console.log(`\nNext steps:`);
  console.log(`  1. Review the generated script`);
  console.log(`  2. Configure credentials for ${provider}`);
  console.log(`  3. Run: ${format === 'python' ? `python3 ${filename}` : `./${filename}`}`);
  console.log(`  4. Save output for audit documentation`);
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
    const frameworkEvidence = await generateFrameworkEvidence(control, provider);
    if (!frameworkEvidence) {
      await writeTemplateEvidence(control, provider, format || 'python');
      return;
    }
    if (format && format.toLowerCase() !== 'bash') {
      throw new Error(`Evidence for ${control} is only available as a bash script, not ${format}`);
    }
    await writeFrameworkEvidence(control, frameworkEvidence);
  } catch (error) {
    console.error(`Error: ${error.message}`);
    process.exit(1);
  }
}

main();
