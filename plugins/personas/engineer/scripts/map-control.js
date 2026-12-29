#!/usr/bin/env node

import { EVIDENCE, VIOLATION, mapControl } from '../src/control-mapper.js';
import fs from 'fs/promises';
import path from 'path';

function usageText() {
  return [
    'Usage: node scripts/map-control.js <iac-file> [framework]',
    '',
    'Examples:',
    '  node scripts/map-control.js main.tf soc2',
    '  node scripts/map-control.js k8s/deployment.yaml iso27001',
    '',
    'Supported frameworks: soc2, iso27001, nist800-53',
    '',
    'Options:',
    '  -h, --help   Show this help text'
  ].join('\n');
}

async function main() {
  const args = process.argv.slice(2);
  if (args.includes('--help') || args.includes('-h')) {
    console.log(usageText());
    return;
  }

  const [iacFile, framework = 'soc2'] = args;

  if (!iacFile) {
    console.error(usageText());
    process.exit(1);
  }

  let stat;
  try {
    stat = await fs.stat(iacFile);
  } catch {
    console.error(`Error: File not found: ${iacFile}`);
    process.exit(1);
  }
  if (stat.isDirectory()) {
    console.error(`Error: ${iacFile} is a directory. map-control reads one file; use /engineer:scan-iac for a directory.`);
    process.exit(1);
  }

  try {
    const result = await mapControl(iacFile, framework);
    
    console.log(result.report);
    
    const reportFile = path.join(
      path.dirname(iacFile),
      `${path.basename(iacFile, path.extname(iacFile))}_compliance_report.md`
    );
    
    await fs.writeFile(reportFile, result.report, 'utf-8');
    console.log(`\nReport saved to: ${reportFile}`);
    
    console.log(`\n---\n`);
    console.log(`Summary:`);
    console.log(`  Framework: ${result.framework}`);
    console.log(`  Mappings found: ${result.mappings.length}`);
    console.log(`  Evidence to review: ${result.mappings.filter(m => m.status === EVIDENCE).length}`);
    console.log(`  Violations: ${result.mappings.filter(m => m.status === VIOLATION).length}`);
    
  } catch (error) {
    console.error(`Error: ${error.message}`);
    process.exit(1);
  }
}

main().catch(console.error);
