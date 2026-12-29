#!/usr/bin/env node

import { generatePolicy } from '../src/policy-generator.js';
import { generateExplicitPolicyDraft } from '../src/explicit-policy-draft.js';
import fs from 'fs/promises';
import path from 'path';

const USAGE = [
  'Usage:',
  '  node scripts/generate-policy.js "<requirement>" [format]',
  '  node scripts/generate-policy.js --spec <spec.json>',
  '',
  'Examples:',
  '  node scripts/generate-policy.js "Ensure no S3 buckets are public" rego',
  '  node scripts/generate-policy.js "All EC2 instances must have encryption enabled" rego',
  '  node scripts/generate-policy.js --spec spec.json',
  '',
  'Supported formats: rego, sentinel, aws-config (template availability varies).',
  'Outputs are drafts, not enforceable policies; independently review and test them.',
  '',
  'Options:',
  '  --spec <spec.json>   Generate an explicit policy draft from a JSON specification',
  '  -h, --help           Show this help text'
].join('\n');

async function main() {
  const args = process.argv.slice(2);
  if (args.includes('--help') || args.includes('-h')) {
    console.log(USAGE);
    return;
  }

  const requirement = args[0];
  const format = args[1] || 'rego';

  if (!requirement) {
    console.error(USAGE);
    process.exit(1);
  }

  try {
    const explicit = requirement === '--spec';
    if (explicit && (!args[1] || args.length !== 2)) {
      throw new Error('Usage: generate-policy.js --spec <spec.json>');
    }
    const policy = explicit
      ? generateExplicitPolicyDraft(JSON.parse(await fs.readFile(process.argv[3], 'utf8')))
      : generatePolicy(requirement, format);
    const outputFormat = policy.format;
    
    const extensions = {
      rego: '.rego',
      sentinel: '.sentinel',
      'aws-config': '.py'
    };
    
    const ext = extensions[outputFormat] || '.txt';
    const filename = `policy_${Date.now()}${ext}`;
    
    await fs.writeFile(filename, policy.code, 'utf-8');
    console.log(`Policy generated: ${filename}`);
    console.log('');
    console.log('---');
    console.log(policy.code);
    console.log('---');
    
    if (policy.testCode) {
      const testFile = filename.replace(ext, '.test.rego');
      await fs.writeFile(testFile, policy.testCode, 'utf-8');
      console.log(`Starter tests saved: ${testFile}`);
      console.log(`Run: opa test ${filename} ${testFile}`);
    }

    if (policy.documentation) {
      const docFile = filename.replace(ext, '.md');
      await fs.writeFile(docFile, policy.documentation, 'utf-8');
      console.log(`\nDocumentation saved: ${docFile}`);
    }
    
    if (!explicit) console.log(`\nRequirement: ${requirement}`);
    console.log(`Format: ${outputFormat}`);
    if (policy.metadata.generated) console.log(`Generated: ${policy.metadata.generated}`);
    
  } catch (error) {
    console.error(`Error: ${error.message}`);
    process.exit(1);
  }
}

main().catch(console.error);

