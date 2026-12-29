#!/usr/bin/env node

import { realpathSync } from 'node:fs';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import yaml from '../vendor/js-yaml.cjs';
import {
  appendResource,
  blockAttributeValues,
  companionCoverage,
  hasBlock,
  nestedBlocks,
  resourceAttribute,
  setTopLevelAttribute,
  terraformResources
} from '../src/terraform-blocks.js';
import {
  IAM_POLICY_RESOURCES,
  NETWORK_RESOURCES,
  WORKLOAD_KINDS,
  iamPolicyIssues,
  plaintextSecretIssues,
  workloadHardeningIssues
} from '../src/iac-checks.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const SEVERITIES = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'];

// The framework families the rules below carry control IDs for. A label outside
// these has no checks behind it and must never be scored.
const FRAMEWORK_FAMILIES = [
  ['SOC2', /^SOC[\s_-]?2\b/],
  ['PCI-DSS', /^PCI\b/],
  ['NIST', /^NIST(?:$|[\s_-]?(?:SP[\s_-]?)?800[\s_-]53)/],
  ['ISO', /^ISO(?:$|[\s_/-]?(?:IEC[\s_-]?)?2700[12])/],
  ['GDPR', /^GDPR\b/]
];

// S3 companion resources are read as part of the bucket they protect.
const COMPANION_RESOURCES = [
  'aws_s3_bucket_server_side_encryption_configuration',
  'aws_s3_bucket_versioning',
  'aws_s3_bucket_public_access_block'
];

class IaCScanner {
  constructor(directory, frameworks, options = {}) {
    this.directory = directory;
    this.frameworks = frameworks.map(f => f.toUpperCase());
    this.options = options;
    this.violations = [];
    this.pendingFixes = [];
    this.terraformByDir = new Map();
    this.recommendations = [];
    this.filesScanned = 0;
    this.evaluatedRules = new Set();
    this.resourcesChecked = 0;
    this.unchecked = new Map();
    this.skippedFiles = [];

    const crosswalkPath = path.join(__dirname, '../config/control-crosswalk.yaml');
    this.crosswalk = yaml.load(fs.readFileSync(crosswalkPath, 'utf8'));

    this.rules = this.buildRulesDatabase();
  }

  buildRulesDatabase() {
    const rules = {
      encryption_at_rest: {
        name: 'Encryption at Rest',
        frameworks: ['SOC2 CC6.7', 'PCI-DSS 3.5.1', 'NIST SC-28', 'ISO A.8.24'],
        checks: [
          {
            type: 'terraform',
            resources: ['aws_s3_bucket', 'aws_ebs_volume', 'aws_rds_cluster', 'aws_rds_instance'],
            validator: this.checkEncryption.bind(this)
          },
          {
            type: 'kubernetes',
            resources: ['PersistentVolume', 'PersistentVolumeClaim'],
            validator: this.checkK8sEncryption.bind(this)
          }
        ]
      },

      logging_and_monitoring: {
        name: 'Security Logging and Monitoring',
        frameworks: ['SOC2 CC7.2', 'PCI-DSS 10.2.1', 'NIST AU-2', 'ISO A.8.15'],
        checks: [
          {
            type: 'terraform',
            resources: ['aws_cloudtrail'],
            validator: this.checkLogging.bind(this)
          }
        ]
      },

      network_security: {
        name: 'Network Security and Segmentation',
        frameworks: ['PCI-DSS 1.3.1', 'NIST SC-7', 'SOC2 CC6.6', 'ISO A.8.20'],
        checks: [
          {
            type: 'terraform',
            resources: Object.keys(NETWORK_RESOURCES),
            validator: this.checkNetworkSecurity.bind(this)
          }
        ]
      },

      access_control: {
        name: 'Access Control',
        frameworks: ['NIST AC-2', 'ISO A.5.18', 'SOC2 CC6.1', 'PCI-DSS 8.2.1'],
        checks: [
          {
            type: 'terraform',
            resources: IAM_POLICY_RESOURCES,
            validator: this.checkAccessControl.bind(this)
          }
        ]
      },

      data_protection: {
        name: 'Data Protection',
        frameworks: ['PCI-DSS 3.2.1', 'SOC2 CC6.7', 'GDPR Art.32'],
        checks: [
          {
            type: 'terraform',
            resources: ['aws_s3_bucket'],
            validator: this.checkDataProtection.bind(this)
          }
        ]
      },

      workload_hardening: {
        name: 'Workload Hardening',
        frameworks: ['SOC2 CC6.8', 'PCI-DSS 2.2.1', 'NIST CM-6', 'NIST AC-6', 'ISO A.8.9'],
        checks: [
          {
            type: 'kubernetes',
            resources: WORKLOAD_KINDS,
            validator: (kind, name, body, file, line, doc) => workloadHardeningIssues(doc)
          }
        ]
      },

      secrets_management: {
        name: 'Secrets Management',
        frameworks: ['SOC2 CC6.1', 'PCI-DSS 8.6.2', 'NIST IA-5', 'ISO A.5.17'],
        checks: [
          {
            type: 'kubernetes',
            resources: WORKLOAD_KINDS,
            validator: (kind, name, body, file, line, doc) => plaintextSecretIssues(doc)
          }
        ]
      }
    };

    return rules;
  }

  async scan() {
    // Progress goes to stderr so `json` and `sarif` output on stdout stays parseable.
    console.error(`Scanning: ${this.directory}`);
    console.error(`Frameworks: ${this.frameworks.join(', ')}\n`);

    const files = this.findIaCFiles(this.directory);

    for (const file of files) {
      await this.scanFile(file);
    }

    return this.generateReport();
  }

  // An --exclude entry covers a path relative to the scanned directory, or any
  // file or folder of that name.
  isExcluded(fullPath) {
    const relative = path.relative(this.directory, fullPath).split(path.sep).join('/');
    return (this.options.exclude ?? []).map(e => e.replace(/^\.\//, '').replace(/\/+$/, '')).filter(Boolean)
      .some(e => relative === e || relative.startsWith(`${e}/`) || relative.split('/').includes(e));
  }

  findIaCFiles(dir) {
    const files = [];

    const walk = (currentPath) => {
      const entries = fs.readdirSync(currentPath, { withFileTypes: true });

      for (const entry of entries) {
        const fullPath = path.join(currentPath, entry.name);
        if (this.isExcluded(fullPath)) continue;

        if (entry.isDirectory()) {
          if (!['node_modules', '.git', '.terraform', 'dist', 'build'].includes(entry.name)) {
            walk(fullPath);
          }
        } else if (entry.isFile()) {
          const ext = path.extname(entry.name).toLowerCase();

          if (['.tf', '.yaml', '.yml', '.json'].includes(ext)) {
            files.push(fullPath);
          }
        }
      }
    };

    walk(dir);
    return files;
  }

  async scanFile(filePath) {
    this.filesScanned++;

    const ext = path.extname(filePath).toLowerCase();
    const content = fs.readFileSync(filePath, 'utf8');

    if (ext === '.tf') {
      this.scanTerraform(filePath, content);
    } else if (['.yaml', '.yml'].includes(ext)) {
      this.scanYaml(filePath, content);
    } else if (ext === '.json') {
      this.scanJson(filePath, content);
    }
  }

  scanTerraform(filePath, content) {
    const moduleContent = [content, ...this.siblingTerraform(filePath)].join('\n');
    for (const resource of terraformResources(content)) {
      const own = {
        attribute: attribute => resourceAttribute(content, resource, attribute),
        hasBlock: blockName => hasBlock(content, resource, blockName),
        blocks: blockName => nestedBlocks(content, resource, blockName)
      };
      if (COMPANION_RESOURCES.includes(resource.type)) continue;
      this.checkResource('terraform', resource.type, resource.name, filePath, resource.line,
        validator => validator(resource.type, resource.name, resource.body, filePath, resource.line, moduleContent, own));
    }
  }

  // Runs every check registered for a resource and records what happened. A rule
  // counts as evaluated only when a check really ran, so a resource nothing looks
  // at can never raise the score.
  checkResource(type, resourceType, resourceName, filePath, line, run) {
    let matched = false;
    let ran = false;
    for (const [controlId, rule] of Object.entries(this.rules)) {
      for (const check of rule.checks) {
        if (check.type !== type || !check.resources.includes(resourceType)) continue;
        matched = true;
        const issues = run(check.validator);
        if (issues === null) continue;
        ran = true;
        this.evaluatedRules.add(controlId);
        this.recordFinding(controlId, rule, issues, filePath, line, resourceType, resourceName);
      }
    }
    if (ran) this.resourcesChecked++;
    else this.noteUnchecked(resourceType, filePath, matched ? 'its settings are defined somewhere this scanner cannot read' : 'no check covers this resource type');
  }

  noteUnchecked(resourceType, filePath, reason) {
    const key = `${resourceType}|${reason}`;
    const entry = this.unchecked.get(key) ?? { type: resourceType, reason, count: 0, files: new Set() };
    entry.count++;
    entry.files.add(filePath);
    this.unchecked.set(key, entry);
  }

  skipFile(filePath, reason) {
    this.skippedFiles.push({ file: filePath, reason });
  }

  siblingTerraform(filePath) {
    const dir = path.dirname(filePath);
    if (!this.terraformByDir.has(dir)) {
      this.terraformByDir.set(dir, terraformFilesIn(dir, file => !this.isExcluded(file)));
    }
    return this.terraformByDir.get(dir).filter(f => f.file !== filePath).map(f => f.content);
  }

  scanYaml(filePath, content) {
    if (/^Pulumi(\..+)?\.ya?ml$/.test(path.basename(filePath))) {
      this.skipFile(filePath, 'Pulumi stacks are not supported');
      return;
    }

    let docs;
    try {
      docs = yaml.loadAll(content, null, { schema: YAML_WITH_CUSTOM_TAGS });
    } catch (err) {
      this.skipFile(filePath, `not valid YAML (${String(err.reason || err.message).split('\n')[0]})`);
      return;
    }

    const resources = docs.flatMap(kubernetesObjects);
    if (docs.some(isCloudFormation)) this.skipFile(filePath, 'CloudFormation templates are not supported');
    else if (resources.length === 0) this.skipFile(filePath, 'not recognised as infrastructure code');
    for (const doc of resources) this.scanKubernetesResource(doc, filePath);
  }

  scanKubernetesResource(doc, filePath) {
    const name = doc.metadata?.name || doc.metadata?.generateName || 'unnamed';
    const body = yaml.dump(doc);
    this.checkResource('kubernetes', doc.kind, name, filePath, 1,
      validator => validator(doc.kind, name, body, filePath, 1, doc));
  }

  scanJson(filePath, content) {
    let doc;
    try {
      doc = JSON.parse(content);
    } catch {
      this.skipFile(filePath, 'not valid JSON');
      return;
    }

    if (isCloudFormation(doc)) {
      this.skipFile(filePath, 'CloudFormation templates are not supported');
    } else if (typeof doc?.$schema === 'string' && /deploymentTemplate/i.test(doc.$schema)) {
      this.skipFile(filePath, 'Azure ARM templates are not supported');
    } else {
      const resources = kubernetesObjects(doc);
      if (resources.length === 0) this.skipFile(filePath, 'not recognised as infrastructure code');
      for (const resource of resources) this.scanKubernetesResource(resource, filePath);
    }
  }

  checkEncryption(resourceType, resourceName, resourceBody, filePath, lineNumber, fileContent = '', own = UNPARSED_RESOURCE) {
    const issues = [];

    if (resourceType === 'aws_s3_bucket' && !own.hasBlock('server_side_encryption_configuration')) {
      const issue = s3ProtectionIssue(fileContent, 'aws_s3_bucket_server_side_encryption_configuration', resourceName);
      if (issue) issues.push(issue);
    }

    if (resourceType === 'aws_ebs_volume') {
      const issue = booleanSettingIssue(own.attribute, 'encrypted', {
        severity: 'HIGH',
        issue: 'EBS volume is not encrypted',
        remediation: 'Set encrypted = true and optionally specify kms_key_id'
      });
      if (issue) issues.push(issue);
    }

    if (resourceType === 'aws_rds_cluster' || resourceType === 'aws_rds_instance') {
      const issue = booleanSettingIssue(own.attribute, 'storage_encrypted', {
        severity: 'HIGH',
        issue: 'RDS database storage is not encrypted',
        remediation: 'Set storage_encrypted = true and specify kms_key_id'
      });
      if (issue) issues.push(issue);
    }

    return issues;
  }

  checkK8sEncryption(resourceType, resourceName, resourceBody, filePath, lineNumber) {
    const issues = [];
    const declaresEncryption =
      /encrypted\s*[:=]\s*["']?true\b/i.test(resourceBody)
      || /encryption\s*:\s*["']?(true|enabled|aes256|aws:kms)\b/i.test(resourceBody)
      || /[\w.-]*kms[\w.-]*key[\w.-]*\s*:\s*\S+/i.test(resourceBody);
    const referencesStorageClass = /storageClassName\s*:\s*\S/i.test(resourceBody);

    if (!declaresEncryption) {
      if (referencesStorageClass) {
        issues.push({
          check: 'storage-class-unresolved',
          severity: 'MEDIUM',
          issue: `${resourceType} '${resourceName}' references a StorageClass this scanner cannot resolve; encryption at rest is unverified`,
          remediation: 'Confirm the referenced StorageClass provisions encrypted volumes (e.g. EBS/PD parameters with encrypted: "true"), or add an explicit encryption indicator to the manifest.',
          autoFixable: false
        });
      } else {
        issues.push({
          check: 'storage-class-unencrypted',
          severity: 'MEDIUM',
          issue: `${resourceType} '${resourceName}' does not reference an encrypted StorageClass`,
          remediation: 'Set storageClassName to a StorageClass whose provisioner enables encryption at rest (e.g. an EBS/PD class with encrypted: "true").',
          autoFixable: false
        });
      }
    }

    return issues;
  }

  checkLogging(resourceType, resourceName, resourceBody, filePath, lineNumber, fileContent = '', own = UNPARSED_RESOURCE) {
    const issues = [];

    if (resourceType === 'aws_cloudtrail') {
      const settings = [
        booleanSettingIssue(own.attribute, 'is_multi_region_trail', {
          severity: 'MEDIUM',
          issue: 'CloudTrail is not configured for all regions',
          remediation: 'Set is_multi_region_trail = true'
        }),
        booleanSettingIssue(own.attribute, 'enable_log_file_validation', {
          severity: 'MEDIUM',
          issue: 'CloudTrail log file validation is not enabled',
          remediation: 'Set enable_log_file_validation = true'
        })
      ];
      issues.push(...settings.filter(Boolean));

      issues.push({
        check: 'cloudtrail-retention',
        severity: 'INFO',
        issue: 'Verify CloudTrail logs are retained for 1 year (PCI-DSS 10.5.1)',
        remediation: 'Check S3 bucket lifecycle configuration for 365-day retention',
        autoFixable: false
      });
    }

    return issues;
  }

  checkNetworkSecurity(resourceType, resourceName, resourceBody, filePath, lineNumber, fileContent, own) {
    return NETWORK_RESOURCES[resourceType](own);
  }

  checkAccessControl(resourceType, resourceName, resourceBody) {
    return iamPolicyIssues(resourceBody);
  }

  checkDataProtection(resourceType, resourceName, resourceBody, filePath, lineNumber, fileContent = '', own = UNPARSED_RESOURCE) {
    const issues = [];

    if (resourceType === 'aws_s3_bucket') {
      const protections = [
        own.hasBlock('versioning') ? null : s3ProtectionIssue(fileContent, 'aws_s3_bucket_versioning', resourceName),
        s3ProtectionIssue(fileContent, 'aws_s3_bucket_public_access_block', resourceName)
      ];
      issues.push(...protections.filter(Boolean));
    }

    return issues;
  }

  recordFinding(controlId, rule, issues, filePath, lineNumber, resourceType, resourceName) {
    for (const issue of issues) {
      const finding = {
        controlId,
        check: issue.check,
        help: issue.help,
        controlName: rule.name,
        frameworks: rule.frameworks.filter(f =>
          this.frameworks.some(selected => mapsTo(f, selected))
        ),
        severity: issue.severity,
        file: filePath,
        line: lineNumber,
        resource: `${resourceType}.${resourceName}`,
        issue: issue.issue,
        remediation: issue.remediation,
        autoFixable: issue.autoFixable
      };

      if (issue.fix) {
        this.pendingFixes.push({ file: filePath, resourceType, resourceName, severity: issue.severity, ...issue.fix });
      }

      if (issue.severity === 'INFO') {
        this.recommendations.push(finding);
      } else {
        this.violations.push(finding);
      }
    }
  }

  isShown(severity) {
    return SEVERITIES.indexOf(severity) >= SEVERITIES.indexOf((this.options.severity ?? 'LOW').toUpperCase());
  }

  generateReport() {
    // Scored by (rule, framework) pair: one finding mapped to three frameworks
    // fails three pairs, and ten findings against one rule fail it once each.
    // A pair is scored only if the rule maps to the framework and a check ran.
    const failedRules = new Set(this.violations.map(v => v.controlId));
    const pairs = this.frameworks.flatMap(framework => Object.entries(this.rules)
      .map(([controlId, rule]) => ({ framework, controlId, rule, controls: rule.frameworks.filter(f => mapsTo(f, framework)) }))
      .filter(pair => pair.controls.length > 0)
      .map(pair => ({
        ...pair,
        status: !this.evaluatedRules.has(pair.controlId) ? 'notEvaluated' : failedRules.has(pair.controlId) ? 'failed' : 'satisfied'
      })));
    const count = (status, list = pairs) => list.filter(p => p.status === status).length;
    const evaluated = list => count('satisfied', list) + count('failed', list);
    const ratio = list => (evaluated(list) ? count('satisfied', list) / evaluated(list) : null);

    const shown = this.violations.filter(v => this.isShown(v.severity));
    const score = ratio(pairs);

    return {
      timestamp: new Date().toISOString(),
      directory: this.directory,
      frameworks: this.frameworks,
      filesScanned: this.filesScanned,
      resourcesChecked: this.resourcesChecked,
      summary: {
        totalControls: pairs.length,
        evaluated: evaluated(pairs),
        satisfied: count('satisfied'),
        failed: count('failed'),
        notEvaluated: count('notEvaluated'),
        violations: shown.length,
        hiddenBySeverity: this.violations.length - shown.length,
        // Share of evaluated controls that are satisfied; null when none were.
        compliancePercentage: score === null ? null : Math.round(score * 100)
      },
      violations: shown.sort((a, b) => SEVERITIES.indexOf(b.severity) - SEVERITIES.indexOf(a.severity)),
      recommendations: this.recommendations,
      notEvaluated: Object.entries(this.rules)
        .filter(([controlId]) => pairs.some(p => p.controlId === controlId && p.status === 'notEvaluated'))
        .map(([controlId, rule]) => ({
          controlId,
          controlName: rule.name,
          frameworks: rule.frameworks.filter(f => this.frameworks.some(selected => mapsTo(f, selected)))
        })),
      uncheckedResources: [...this.unchecked.values()]
        .map(entry => ({ ...entry, files: [...entry.files] }))
        .sort((a, b) => b.count - a.count || a.type.localeCompare(b.type)),
      skippedFiles: this.skippedFiles,
      unmappedFrameworks: this.frameworks.filter(f => familyOf(f) === null),
      complianceByFramework: Object.fromEntries(this.frameworks.map(framework =>
        [framework, ratio(pairs.filter(p => p.framework === framework))]))
    };
  }

  // SARIF 2.1.0 for GitHub code scanning and other SARIF consumers.
  // Only violations become results; INFO recommendations are left out.
  toSarif(report) {
    const levelFor = { CRITICAL: 'error', HIGH: 'error', MEDIUM: 'warning', LOW: 'note' };
    const securitySeverity = { CRITICAL: '9.5', HIGH: '7.5', MEDIUM: '5.0', LOW: '2.0' };
    const rules = new Map();

    const results = report.violations.map(v => {
      // One SARIF rule per distinct check, so each rule's help and score fit every
      // result filed under it (versioning and public access are different checks
      // under the same data_protection control).
      const ruleId = v.check ? `${v.controlId}/${v.check}` : v.controlId;
      if (!rules.has(ruleId)) {
        rules.set(ruleId, {
          id: ruleId,
          name: v.controlName,
          shortDescription: { text: v.check ? `${v.controlName} (${v.check})` : v.controlName },
          help: { text: v.help || v.remediation || v.controlName },
          properties: {
            tags: ['compliance', ...v.frameworks],
            'security-severity': securitySeverity[v.severity] || '5.0'
          }
        });
      }
      // Repo-relative URIs let GitHub map results onto files; anything outside
      // the working directory falls back to an absolute file:// URI.
      const absolute = path.resolve(v.file);
      const relative = path.relative(process.cwd(), absolute);
      const uri = !relative || relative.startsWith('..') || path.isAbsolute(relative)
        ? pathToFileURL(absolute).href
        : relative.split(path.sep).map(segment => encodeURIComponent(segment)).join('/');
      return {
        ruleId,
        level: levelFor[v.severity] || 'warning',
        message: { text: `${v.resource}: ${v.issue}` },
        locations: [{
          physicalLocation: {
            artifactLocation: { uri },
            region: { startLine: Math.max(1, Number(v.line) || 1) }
          }
        }],
        properties: { severity: v.severity, frameworks: v.frameworks, autoFixable: Boolean(v.autoFixable) }
      };
    });

    return {
      $schema: 'https://json.schemastore.org/sarif-2.1.0.json',
      version: '2.1.0',
      runs: [{
        tool: {
          driver: {
            name: 'engineer scan-iac',
            informationUri: 'https://github.com/GRCEngClub/claude-grc-engineering',
            rules: [...rules.values()]
          }
        },
        results
      }]
    };
  }

  // Repairs what the report shows. A finding hidden by --severity is not touched.
  async applyFixes() {
    const fixesByFile = new Map();
    for (const fix of this.pendingFixes.filter(f => this.isShown(f.severity))) {
      fixesByFile.set(fix.file, [...(fixesByFile.get(fix.file) ?? []), fix]);
    }
    let fixCount = 0;

    for (const [file, fixes] of fixesByFile) {
      const original = fs.readFileSync(file, 'utf8');
      let content = original;

      // Excluded files count here: Terraform still loads them, so what they define must not be added twice.
      const siblings = terraformFilesIn(path.dirname(file)).filter(f => f.file !== file).map(f => f.content);

      for (const fix of fixes) {
        const fixed = applyTerraformFix(content, fix, siblings);
        if (fixed !== content) fixCount++;
        content = fixed;
      }

      if (content !== original) {
        const backupPath = `${file}.backup`;
        if (!fs.existsSync(backupPath)) {
          fs.writeFileSync(backupPath, original);
        }
        fs.writeFileSync(file, content);
      }
    }

    return fixCount;
  }
}

function familyOf(label) {
  return FRAMEWORK_FAMILIES.find(([, pattern]) => pattern.test(label))?.[0] ?? null;
}

function mapsTo(control, frameworkLabel) {
  const family = familyOf(frameworkLabel);
  return family !== null && control.startsWith(`${family} `);
}

// CloudFormation's short tags (!Ref, !Sub) are not standard YAML. The value under
// a tag is kept as it is, so the rest of the file can still be read.
const YAML_WITH_CUSTOM_TAGS = yaml.DEFAULT_SCHEMA.extend(
  ['scalar', 'sequence', 'mapping'].map(kind => new yaml.Type('!', { kind, multi: true, construct: value => value })),
);

const isCloudFormation = doc => Boolean(doc?.AWSTemplateFormatVersion)
  || Object.values(doc?.Resources ?? {}).some(r => /^AWS::/.test(r?.Type ?? ''));

function kubernetesObjects(doc) {
  if (!doc || typeof doc !== 'object' || typeof doc.kind !== 'string') return [];
  return doc.kind === 'List' && Array.isArray(doc.items) ? doc.items.flatMap(kubernetesObjects) : [doc];
}

function applyTerraformFix(content, fix, siblings) {
  if (fix.attribute) {
    return setTopLevelAttribute(content, fix.resourceType, fix.resourceName, fix.attribute, fix.value);
  }
  const moduleContent = [content, ...siblings].join('\n');
  const coverage = companionCoverage(moduleContent, fix.companion, fix.resourceName);
  if (coverage.resources.length > 0 || coverage.unresolved.length > 0) return content;
  const bucket = terraformResources(content).find(r => r.type === 'aws_s3_bucket' && r.name === fix.resourceName);
  if (!bucket) return content;

  const taken = new Set(terraformResources(moduleContent).filter(r => r.type === fix.companion).map(r => r.name));
  const block = [
    `resource "${fix.companion}" "${unusedLabel(fix.resourceName, taken)}" {`,
    ...bucketReference(content, bucket),
    '',
    ...S3_COMPANION_SETTINGS[fix.companion],
    '}'
  ].join('\n');
  return appendResource(content, block);
}

function bucketReference(content, bucket) {
  if (resourceAttribute(content, bucket, 'for_each') !== null) {
    return [`  for_each = aws_s3_bucket.${bucket.name}`, '  bucket   = each.value.id'];
  }
  if (resourceAttribute(content, bucket, 'count') !== null) {
    return [`  count  = length(aws_s3_bucket.${bucket.name})`, `  bucket = aws_s3_bucket.${bucket.name}[count.index].id`];
  }
  return [`  bucket = aws_s3_bucket.${bucket.name}.id`];
}

function unusedLabel(preferred, taken) {
  if (!taken.has(preferred)) return preferred;
  let suffix = 2;
  while (taken.has(`${preferred}_${suffix}`)) suffix++;
  return `${preferred}_${suffix}`;
}

function terraformFilesIn(dir, include = () => true) {
  return fs.readdirSync(dir)
    .filter(name => name.endsWith('.tf'))
    .map(name => path.join(dir, name))
    .filter(file => include(file) && fs.statSync(file).isFile())
    .map(file => ({ file, content: fs.readFileSync(file, 'utf8') }));
}

function addresses(resources) {
  return resources.map(r => `${r.type}.${r.name}`).join(', ');
}

function booleanSettingIssue(attributeOf, attribute, { severity, issue, remediation }) {
  const value = withoutWrappingParentheses(attributeOf(attribute));
  if (value === 'true') return null;
  if (value === null || value === 'false') {
    return { check: attribute, severity, issue, remediation, autoFixable: true, fix: { attribute, value: 'true' } };
  }
  return {
    check: `${attribute}-unresolved`,
    severity,
    issue: `${issue}: ${attribute} is set by an expression this scanner cannot resolve`,
    remediation: `Confirm ${attribute} evaluates to true`,
    autoFixable: false
  };
}

function withoutWrappingParentheses(value) {
  let inner = value;
  while (inner !== null && /^\([^()]*\)$/.test(inner)) {
    inner = inner.slice(1, -1).trim();
  }
  return inner;
}

function s3ProtectionIssue(moduleContent, companionType, bucketName) {
  const protection = S3_PROTECTIONS[companionType];
  const { resources, unresolved } = companionCoverage(moduleContent, companionType, bucketName);

  if (resources.some(resource => protection.enabled(moduleContent, resource))) return null;
  const check = companionType.replace(/^aws_s3_bucket_/, '');
  if (resources.length > 0) {
    return {
      check: `${check}-disabled`,
      help: protection.disabledRemediation,
      severity: protection.severity,
      issue: protection.disabledIssue,
      remediation: `${protection.disabledRemediation} in ${addresses(resources)}`,
      autoFixable: false
    };
  }
  if (unresolved.length > 0) {
    return {
      check: `${check}-unresolved`,
      help: 'Confirm the companion resource targets this bucket, or reference the bucket directly',
      severity: protection.severity,
      issue: `${protection.missingIssue}: ${addresses(unresolved)} refers to this bucket through an expression this scanner cannot resolve`,
      remediation: `Confirm ${addresses(unresolved)} targets this bucket, or reference it directly`,
      autoFixable: false
    };
  }
  return {
    check: `${check}-missing`,
    severity: protection.severity,
    issue: protection.missingIssue,
    remediation: protection.missingRemediation,
    autoFixable: true,
    fix: { companion: companionType }
  };
}

const UNPARSED_RESOURCE = { attribute: () => null, hasBlock: () => false, blocks: () => [] };

const PUBLIC_ACCESS_FLAGS = ['block_public_acls', 'block_public_policy', 'ignore_public_acls', 'restrict_public_buckets'];

const S3_PROTECTIONS = {
  aws_s3_bucket_server_side_encryption_configuration: {
    severity: 'HIGH',
    missingIssue: 'S3 bucket does not have server-side encryption enabled',
    missingRemediation: 'Add an aws_s3_bucket_server_side_encryption_configuration resource with AES256 or aws:kms algorithm',
    disabledIssue: 'S3 bucket encryption configuration does not set a recognised sse_algorithm; encryption is unverified',
    disabledRemediation: 'Set sse_algorithm to AES256 or aws:kms',
    enabled: (content, resource) => blockAttributeValues(content, resource, ['rule', 'apply_server_side_encryption_by_default'], 'sse_algorithm')
      .some(value => ['"AES256"', '"aws:kms"', '"aws:kms:dsse"'].includes(value))
  },
  aws_s3_bucket_versioning: {
    severity: 'MEDIUM',
    missingIssue: 'S3 bucket versioning is not enabled',
    missingRemediation: 'Add an aws_s3_bucket_versioning resource for data protection and recovery',
    disabledIssue: 'S3 bucket versioning is configured but its status is not "Enabled"',
    disabledRemediation: 'Set status = "Enabled"',
    enabled: (content, resource) => blockAttributeValues(content, resource, ['versioning_configuration'], 'status')
      .some(value => value === '"Enabled"')
  },
  aws_s3_bucket_public_access_block: {
    severity: 'HIGH',
    missingIssue: 'S3 bucket does not have public access blocks configured',
    missingRemediation: 'Add aws_s3_bucket_public_access_block resource',
    disabledIssue: 'S3 bucket public access block does not set all four flags to true',
    disabledRemediation: `Set ${PUBLIC_ACCESS_FLAGS.join(', ')} to true`,
    enabled: (content, resource) => PUBLIC_ACCESS_FLAGS.every(flag => resourceAttribute(content, resource, flag) === 'true')
  }
};

const S3_COMPANION_SETTINGS = {
  aws_s3_bucket_server_side_encryption_configuration: [
    '  rule {',
    '    apply_server_side_encryption_by_default {',
    '      sse_algorithm = "AES256"',
    '    }',
    '  }'
  ],
  aws_s3_bucket_versioning: [
    '  versioning_configuration {',
    '    status = "Enabled"',
    '  }'
  ],
  aws_s3_bucket_public_access_block: [
    '  block_public_acls       = true',
    '  block_public_policy     = true',
    '  ignore_public_acls      = true',
    '  restrict_public_buckets = true'
  ]
};

function complianceLine(report) {
  const { compliancePercentage, satisfied, evaluated } = report.summary;
  if (report.unmappedFrameworks.length === report.frameworks.length) {
    return 'Compliance: not evaluated. This scanner has no checks mapped to the frameworks you asked for.';
  }
  return compliancePercentage === null
    ? 'Compliance: not evaluated. No check applied to anything in this directory, so there is no score.'
    : `Compliance: ${compliancePercentage}% (${satisfied}/${evaluated} evaluated controls)`;
}

function violationCount(report) {
  const { violations, hiddenBySeverity } = report.summary;
  return hiddenBySeverity ? `${violations} (${hiddenBySeverity} more below the --severity level)` : `${violations}`;
}

// What the scan did not look at, so a reader can tell "clean" from "skipped".
function coverageLines(report) {
  const lines = [];
  const capped = (items, render) => {
    items.slice(0, 10).forEach(item => lines.push(`  - ${render(item)}`));
    if (items.length > 10) lines.push(`  - and ${items.length - 10} more (use json output for the full list)`);
  };
  if (report.unmappedFrameworks.length) {
    lines.push(`Frameworks this scanner has no checks for: ${report.unmappedFrameworks.join(', ')}`);
  }
  if (report.notEvaluated.length) {
    lines.push('Controls not evaluated, because no scanned resource applies to them:');
    capped(report.notEvaluated, c => `${c.controlName} (${c.frameworks.join(', ')})`);
  }
  if (report.uncheckedResources.length) {
    lines.push('Resources found but not checked:');
    capped(report.uncheckedResources, r => `${r.type} x${r.count}: ${r.reason}`);
  }
  if (report.skippedFiles.length) {
    lines.push('Files skipped:');
    capped(report.skippedFiles, f => `${f.file}: ${f.reason}`);
  }
  return lines;
}

// The CLI entry point sits at the bottom of the module so every constant above it
// (S3_PROTECTIONS and friends) is initialized before a scan runs.
// `process.argv[1]` is undefined under `node --eval` and some embedders, where
// pathToFileURL would throw; treat those as non-CLI rather than crashing on import.
if (process.argv[1] !== undefined && import.meta.url === (() => { try { return pathToFileURL(realpathSync(process.argv[1])).href; } catch { return null; } })()) {
  const args = process.argv.slice(2);
  const usage = [
    'Usage: node scan-iac.js <directory> <frameworks> [output-format] [options]',
    '',
    'Output formats: detailed (default), summary, json, sarif',
    '',
    'Options:',
    '  --fix                Apply safe auto-fixes to Terraform files',
    '  --severity=<level>   Show only findings of this severity or higher',
    '  --exclude=<paths>    Skip these files and folders, comma-separated',
    '  -h, --help           Show this help text',
    '',
    'Example: node scan-iac.js ./terraform SOC2,PCI-DSS,NIST detailed'
  ].join('\n');

  if (args.includes('--help') || args.includes('-h')) {
    console.log(usage);
    process.exit(0);
  }

  if (args.length < 2) {
    console.log(usage);
    process.exit(1);
  }

  const reject = message => {
    console.error(`Error: ${message}`);
    process.exit(1);
  };
  const flag = name => args.find(a => a.startsWith(`--${name}=`))?.slice(name.length + 3);
  const [directory, frameworkList, outputFormat = 'detailed'] = args.filter(a => !a.startsWith('--'));
  const frameworks = (frameworkList ?? '').split(',').map(f => f.trim()).filter(Boolean);
  const options = {
    fix: args.includes('--fix'),
    severity: flag('severity'),
    exclude: flag('exclude')?.split(',').map(e => e.trim()).filter(Boolean)
  };

  if (!frameworks.length) reject('name at least one framework, for example SOC2,PCI-DSS,NIST');
  if (!['detailed', 'summary', 'json', 'sarif'].includes(outputFormat)) reject(`unknown output format "${outputFormat}". Use detailed, summary, json or sarif`);
  if (options.severity !== undefined && !SEVERITIES.includes(options.severity.toUpperCase())) reject(`unknown severity "${options.severity}". Use ${SEVERITIES.join(', ').toLowerCase()}`);
  if (!fs.statSync(directory, { throwIfNoEntry: false })?.isDirectory()) reject(`${directory} is not a directory. scan-iac scans a directory; /engineer:map-control reads one file`);

  const scanner = new IaCScanner(directory, frameworks, options);

  scanner.scan().then(report => {
    if (outputFormat === 'json') {
      console.log(JSON.stringify(report, null, 2));
    } else if (outputFormat === 'sarif') {
      console.log(JSON.stringify(scanner.toSarif(report), null, 2));
    } else if (outputFormat === 'summary') {
      console.log(`\n${complianceLine(report)}`);
      console.log(`\nViolations: ${violationCount(report)}`);
      console.log(`Files scanned: ${report.filesScanned}`);
      coverageLines(report).forEach(line => console.log(line));
    } else {
      console.log('\n' + '='.repeat(60));
      console.log('IaC COMPLIANCE SCAN RESULTS');
      console.log('='.repeat(60));
      console.log(`\nDirectory: ${report.directory}`);
      console.log(`Frameworks: ${report.frameworks.join(', ')}`);
      console.log(`Files scanned: ${report.filesScanned}`);
      console.log(`\n${complianceLine(report)}`);
      console.log(`Violations: ${violationCount(report)}`);
      console.log(`Satisfied: ${report.summary.satisfied}`);
      console.log(`Not evaluated: ${report.summary.notEvaluated}`);

      if (report.violations.length > 0) {
        console.log('\n' + '='.repeat(60));
        console.log('VIOLATIONS');
        console.log('='.repeat(60));

        report.violations.forEach((v, i) => {
          console.log(`\n[${i + 1}] ${v.severity} - ${v.controlName}`);
          console.log(`    Frameworks: ${v.frameworks.join(', ')}`);
          console.log(`    File: ${v.file}:${v.line}`);
          console.log(`    Resource: ${v.resource}`);
          console.log(`    Issue: ${v.issue}`);
          console.log(`    Remediation: ${v.remediation}`);
          if (v.autoFixable) {
            console.log(`    Auto-fix: Available (run with --fix)`);
          }
        });
      }

      const coverage = coverageLines(report);
      if (coverage.length > 0) {
        console.log('\n' + '='.repeat(60));
        console.log('NOT CHECKED');
        console.log('='.repeat(60) + '\n');
        coverage.forEach(line => console.log(line));
      }
    }

    const hiddenFixes = scanner.pendingFixes.filter(fix => !scanner.isShown(fix.severity)).length;
    if (options.fix && hiddenFixes) {
      console.error(`\nNot fixed: ${hiddenFixes} auto-fixable ${hiddenFixes === 1 ? 'finding' : 'findings'} below the --severity level.`);
    }
    if (options.fix && report.violations.some(v => v.autoFixable)) {
      // stderr keeps machine-readable stdout clean when --fix is combined with json/sarif.
      console.error('\nApplying auto-fixes...');
      scanner.applyFixes().then(count => {
        console.error(`Applied ${count} fixes. Re-run scan to verify.`);
      });
    }
  });
}

export default IaCScanner;
