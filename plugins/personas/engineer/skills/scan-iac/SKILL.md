---
name: scan-iac
description: Scan Terraform and Kubernetes files for compliance violations, with control IDs for SOC 2, PCI DSS, NIST 800-53, ISO 27001 and GDPR
---

# Scan IaC

Scans Terraform and Kubernetes files for a fixed set of compliance problems, maps each one to framework controls, and can fix some Terraform findings.

It reads the files as text. It does not run `terraform plan`, resolve modules or variables, or look at what is deployed. A clean result means the checks below found nothing, not that the infrastructure is compliant.

## Usage

```bash
/engineer:scan-iac <directory> <frameworks> [format] [options]
```

## How to run it

```bash
node "${CLAUDE_PLUGIN_ROOT}/scripts/scan-iac.js" $ARGUMENTS
```

When you report the result, include the "NOT CHECKED" section. If the score is "not evaluated", say so; never present it as a pass.

## Arguments

- Argument 1 - Directory to scan (e.g., `./terraform`, `./k8s`). To look at a single file, use `/engineer:map-control`.
- Argument 2 - Comma-separated frameworks: `SOC2`, `PCI-DSS`, `NIST` (800-53), `ISO` (27001 or 27002), `GDPR`. Common spellings such as `NIST 800-53` and `ISO27001` work. Any other framework is reported as having no checks and gets no score.
- Argument 3 - Output format (optional): `detailed`, `summary`, `json`, `sarif` (default: `detailed`)
- Options (optional):
  - `--fix` applies the automatic fixes listed below. Together with `--severity`, it fixes only the findings shown.
  - `--severity=high` shows findings of that severity and above (`low`, `medium`, `high`, `critical`). Hidden findings are counted in the output and still lower the score.
  - `--exclude=test/,modules/legacy` skips paths relative to the scanned directory, and any file or folder with that name. An S3 setting in an excluded file does not count as protection.

`node_modules`, `.git`, `.terraform`, `dist` and `build` are always skipped.

## Supported formats

- **Terraform**: `.tf` files
- **Kubernetes**: manifests in `.yaml`, `.yml` or `.json`, including multi-document files and `kind: List`

CloudFormation, Azure ARM and Pulumi files are recognised but not supported: they are listed under "Files skipped" and do not count towards the score. Files that are not valid YAML or JSON, or are not infrastructure code, are listed there too.

## Checks

| Control | What is checked | Resources |
|---|---|---|
| Encryption at rest | S3 server-side encryption; EBS `encrypted`; RDS `storage_encrypted` | `aws_s3_bucket`, `aws_ebs_volume`, `aws_rds_cluster`, `aws_rds_instance` |
| Encryption at rest | A sign of an encrypted StorageClass | `PersistentVolume`, `PersistentVolumeClaim` |
| Security logging | CloudTrail in all regions; log file validation | `aws_cloudtrail` |
| Network security | SSH, RDP or every port open to the internet | `aws_security_group`, `aws_security_group_rule`, `aws_vpc_security_group_ingress_rule`, `azurerm_network_security_group`, `azurerm_network_security_rule`, `google_compute_firewall` |
| Access control | `"*"` in an Allow statement | `aws_iam_policy`, `aws_iam_role_policy`, `aws_iam_user_policy`, `aws_iam_group_policy` |
| Data protection | S3 versioning; S3 public access block | `aws_s3_bucket` |
| Workload hardening | Privileged containers; shared host namespaces; `runAsUser: 0`; images with `:latest` or no tag | Pods and every workload that creates them |
| Secrets management | Credentials written as plain environment variable values (only the variable's name is printed) | Pods and every workload that creates them |

S3 settings are read from companion resources such as `aws_s3_bucket_versioning` anywhere in the same Terraform folder.

A network rule whose source or direction comes from a variable is listed under "NOT CHECKED", unless its ports are harmless whoever can reach them. A Google Cloud ingress rule that names no source counts as open to the internet, because that is Google's default.

## Examples

```bash
# Scan a Terraform directory for three frameworks
/engineer:scan-iac ./terraform SOC2,PCI-DSS,NIST

# Only the score, the number of violations and what was not checked
/engineer:scan-iac ./infrastructure ISO,GDPR summary

# Fix what can be fixed
/engineer:scan-iac ./terraform PCI-DSS --fix

# High and critical findings only
/engineer:scan-iac ./k8s SOC2,NIST summary --severity=high

# SARIF for GitHub code scanning
/engineer:scan-iac ./terraform SOC2,PCI-DSS sarif
```

## How the score works

The score is the share of evaluated controls that are satisfied. Each pair of control and framework counts once: the control has to map to the framework, and at least one resource it applies to has to have been checked. One finding against a control that maps to three frameworks fails it in all three. Ten findings against the same control fail it once.

A control that nothing in the directory applies to is "not evaluated" and counts neither way. If no control was evaluated, there is no score: the text output says `not evaluated` and the JSON has `null`.

## Output

### Detailed

```text
============================================================
IaC COMPLIANCE SCAN RESULTS
============================================================

Directory: ./infra
Frameworks: SOC2, PCI-DSS, NIST
Files scanned: 3

Compliance: 43% (6/14 evaluated controls)
Violations: 4
Satisfied: 6
Not evaluated: 6

============================================================
VIOLATIONS
============================================================

[1] CRITICAL - Network Security and Segmentation
    Frameworks: PCI-DSS 1.3.1, NIST SC-7, SOC2 CC6.6
    File: infra/main.tf:5
    Resource: aws_security_group.web
    Issue: Security group allows unrestricted SSH access (0.0.0.0/0:22)
    Remediation: Restrict SSH to specific IP ranges or remove rule entirely

[2] HIGH - Encryption at Rest
    Frameworks: SOC2 CC6.7, PCI-DSS 3.5.1, NIST SC-28
    File: infra/main.tf:1
    Resource: aws_s3_bucket.data
    Issue: S3 bucket does not have server-side encryption enabled
    Remediation: Add an aws_s3_bucket_server_side_encryption_configuration resource with AES256 or aws:kms algorithm
    Auto-fix: Available (run with --fix)

(two more)

============================================================
NOT CHECKED
============================================================

Controls not evaluated, because no scanned resource applies to them:
  - Security Logging and Monitoring (SOC2 CC7.2, PCI-DSS 10.2.1, NIST AU-2)
  - Access Control (NIST AC-2, SOC2 CC6.1, PCI-DSS 8.2.1)
Resources found but not checked:
  - aws_lambda_function x1: no check covers this resource type
Files skipped:
  - infra/queue.yaml: CloudFormation templates are not supported
```

### Summary

The score, the number of violations and files, and the same "not checked" lines, without the findings.

### JSON

Progress lines go to stderr, so stdout holds only the report. For the scan above, with the lists shortened:

```json
{
  "timestamp": "2026-12-28T10:30:00.000Z",
  "directory": "./infra",
  "frameworks": ["SOC2", "PCI-DSS", "NIST"],
  "filesScanned": 3,
  "resourcesChecked": 3,
  "summary": {
    "totalControls": 20,
    "evaluated": 14,
    "satisfied": 6,
    "failed": 8,
    "notEvaluated": 6,
    "violations": 4,
    "hiddenBySeverity": 0,
    "compliancePercentage": 43
  },
  "violations": [
    {
      "controlId": "network_security",
      "check": "open-ssh",
      "controlName": "Network Security and Segmentation",
      "frameworks": ["PCI-DSS 1.3.1", "NIST SC-7", "SOC2 CC6.6"],
      "severity": "CRITICAL",
      "file": "infra/main.tf",
      "line": 5,
      "resource": "aws_security_group.web",
      "issue": "Security group allows unrestricted SSH access (0.0.0.0/0:22)",
      "remediation": "Restrict SSH to specific IP ranges or remove rule entirely",
      "autoFixable": false
    }
  ],
  "recommendations": [],
  "notEvaluated": [
    {
      "controlId": "logging_and_monitoring",
      "controlName": "Security Logging and Monitoring",
      "frameworks": ["SOC2 CC7.2", "PCI-DSS 10.2.1", "NIST AU-2"]
    }
  ],
  "uncheckedResources": [
    { "type": "aws_lambda_function", "reason": "no check covers this resource type", "count": 1, "files": ["infra/main.tf"] }
  ],
  "skippedFiles": [
    { "file": "infra/queue.yaml", "reason": "CloudFormation templates are not supported" }
  ],
  "unmappedFrameworks": [],
  "complianceByFramework": { "SOC2": 0.4, "PCI-DSS": 0.4, "NIST": 0.5 }
}
```

`compliancePercentage` and the values in `complianceByFramework` are `null` when nothing was evaluated. Handle that in scripts: `null` is not a pass.

### SARIF (for GitHub code scanning)

Writes SARIF 2.1.0 with one result per violation. CRITICAL and HIGH map to `error`, MEDIUM to `warning`, and LOW to `note`; each distinct check gets its own rule (for example `data_protection/versioning-missing`) with its own help text and a `security-severity` score so GitHub can rank alerts. File paths are relative to the directory you run the scan from, so run it from the repository root.

```bash
/engineer:scan-iac ./terraform SOC2,PCI-DSS sarif > results.sarif
```

## Auto-Fix Mode

```bash
/engineer:scan-iac ./terraform SOC2,PCI-DSS detailed --fix
```

**Auto-fixes:**

- ✓ Add missing S3 bucket encryption
- ✓ Add missing S3 versioning
- ✓ Add missing S3 public access blocks
- ✓ Enable EBS volume encryption
- ✓ Enable RDS storage encryption
- ✓ Enable CloudTrail multi-region and log file validation
- ✗ Cannot auto-fix: S3 protection that exists but is switched off, such as suspended versioning (requires manual review)
- ✗ Cannot auto-fix: Settings given as expressions rather than literals, such as `encrypted = var.encrypt` (requires manual review)
- ✗ Cannot auto-fix: Security group rules (requires manual review)
- ✗ Cannot auto-fix: IAM policies (security sensitive)

Auto-fix applies to Terraform only. Generated S3 resources follow the bucket's `count` or `for_each`.

**Backup:** Creates `.tf.backup` files before modifications

## CI/CD Integration

### GitHub Actions

Slash commands only run inside Claude Code, so CI calls the scanner script directly from a checkout of this repository:

```yaml
name: IaC Compliance Scan

on: [pull_request]

permissions:
  actions: read           # upload-sarif needs this in private repositories
  contents: read
  security-events: write  # required by upload-sarif

jobs:
  compliance:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4

      - uses: actions/checkout@v4
        with:
          repository: GRCEngClub/claude-grc-engineering
          path: .grc

      - uses: actions/setup-node@v4
        with:
          node-version: 22

      - name: Scan Infrastructure
        run: |
          node .grc/plugins/personas/engineer/scripts/scan-iac.js ./terraform SOC2,PCI-DSS,NIST sarif > results.sarif
          node .grc/plugins/personas/engineer/scripts/scan-iac.js ./terraform SOC2,PCI-DSS,NIST json > scan-results.json

      - name: Upload Results
        uses: github/codeql-action/upload-sarif@v4
        with:
          sarif_file: results.sarif

      - name: Check Compliance Threshold
        # A missing score (nothing was evaluated) counts as 0, so it fails too
        run: jq -e '(.summary.compliancePercentage // 0) >= 90' scan-results.json
```

### GitLab CI

GitLab's SAST report format is not SARIF, so keep the JSON report as a plain artifact and gate on its score. In JavaScript `null < 90` is true, so a scan that evaluated nothing fails the job as well:

```yaml
compliance_scan:
  stage: test
  image: node:22
  script:
    - git clone --depth 1 https://github.com/GRCEngClub/claude-grc-engineering.git .grc
    - node .grc/plugins/personas/engineer/scripts/scan-iac.js ./terraform SOC2,PCI-DSS,NIST json > scan-results.json
    - |
      node -e 'const r=require("./scan-results.json"); if (r.summary.compliancePercentage < 90) { console.error(`Compliance below 90%: ${r.summary.compliancePercentage}%`); process.exit(1); }'
  artifacts:
    when: always
    paths:
      - scan-results.json
```

## Severity levels

- **CRITICAL**: open to the internet, or full control of the host
- **HIGH**: a missing safeguard or an exposed credential
- **MEDIUM**: a weaker setting, or one the scanner could not resolve
- **LOW**: a best-practice improvement
- **INFO**: something to confirm by hand; listed as a recommendation and never lowers the score

## Related Commands

- `/engineer:generate-implementation` - Generate compliant IaC
- `/engineer:map-controls-unified` - Understand framework requirements
- `/engineer:find-conflicts` - Identify conflicting requirements
- `/engineer:collect-evidence` - Collect compliance evidence
