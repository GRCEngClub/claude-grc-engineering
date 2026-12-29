---
name: collect
description: Query AWS for compliance-relevant configuration across IAM, S3, CloudTrail, EBS, and emit findings conforming to the v1 contract.
---

# /aws-inspector:collect

Scans AWS for compliance-relevant resources and configurations. Emits one Finding document per evaluated resource (account-level, per-bucket, per-trail, etc.).

## How to run

```bash
node "${CLAUDE_PLUGIN_ROOT}/scripts/collect.js" [options]
```

## Arguments

- `--regions=<csv>` — regions to scan (default: the config's `default_region`; IAM + S3 + CloudTrail have global/multi-region considerations)
- `--services=<csv>` — subset of `iam,s3,cloudtrail,ebs` (default: all)
- `--profile=<name>` — override the configured AWS profile. Findings carry the account that profile belongs to
- `--output=<fmt>` — `silent` | `summary` (default) | `json`
- `--refresh` — ignore cache; re-query AWS
- `--quiet` — no stderr progress

## What it evaluates

**Account-level (IAM)**:

| SCF | Check | Typical severity |
|---|---|---|
| IAC-01.1 | Root account has MFA | critical if missing |
| IAC-15.1 | Root account has no access keys | critical if present |
| IAC-02 | Password policy meets baseline | high if missing or weak |

**Storage (S3)**:

| SCF | Check | Severity |
|---|---|---|
| CRY-05 | Bucket default encryption | high if missing |
| DCH-01.2 | Public access block enforced | critical if missing |
| AST-05 | Versioning enabled | medium |

**Audit (CloudTrail)**, for each trail in its home region:

| SCF | Check | Severity |
|---|---|---|
| MON-02 | Trail is multi-region | high if not |
| MON-02.1 | Log file validation enabled | medium |
| MON-02.2 | Trail is actively logging | high if stopped |

A scanned region with no trail of its own passes MON-02 when a multi-region trail from another region covers it, and MON-02.2 then reports whether that trail is logging. It fails MON-02 (high) when nothing covers it.

**Compute (EBS)**:

| SCF | Check | Severity |
|---|---|---|
| CRY-05 | Default EBS encryption enabled per region | high if missing |

A check that could not be read is `inconclusive`, never a pass or a fail.

Future: per-user IAM (key age, unused credentials, inline policies), S3 access logging, RDS (encryption, backup), VPC flow logs, Security Hub findings, Config conformance packs, Guard​Duty enablement, SSM patch compliance, KMS key rotation.

## Output

- Writes `~/.cache/claude-grc/findings/aws-inspector/<run_id>.json` — array of Findings
- Appends a run manifest to `~/.cache/claude-grc/runs.log`
- One-line summary unless `--output=silent` or `--output=json`:

  ```
  aws-inspector: 24 resources, 87 evaluations, 9 failing (2 critical, 4 high, 3 medium), 3 inconclusive.
  ```

## Exit codes

- `0` success
- `2` credentials invalid or expired (checked with `aws sts get-caller-identity` before the scan), or an unknown flag or service
- `3` rate-limited (AWS throttling; retry later). No report is written
- `4` partial (a whole service was inaccessible; report still written). A single bucket or trail that cannot be read is only `inconclusive`
- `5` config missing — run setup

## Permissions

Minimum IAM policy for a read-only scan:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": [
        "iam:GetAccountPasswordPolicy", "iam:GetAccountSummary",
        "s3:ListAllMyBuckets", "s3:GetEncryptionConfiguration", "s3:GetBucketPublicAccessBlock", "s3:GetBucketVersioning",
        "cloudtrail:DescribeTrails", "cloudtrail:GetTrailStatus",
        "ec2:GetEbsEncryptionByDefault"
      ],
      "Resource": "*"
    }
  ]
}
```

The AWS-managed `SecurityAudit` policy is a superset that also works.

## Examples

```bash
# Default region, all services
/aws-inspector:collect

# Multi-region scan
/aws-inspector:collect --regions=us-east-1,us-west-2,eu-west-1

# Just the storage story
/aws-inspector:collect --services=s3

# Alternate profile
/aws-inspector:collect --profile=audit-role
```

## CI/CD usage

These paths assume the job has checked out `GRCEngClub/claude-grc-engineering` and runs from its root.

```bash
aws sso login --profile=audit
AWS_PROFILE=audit node plugins/connectors/aws-inspector/scripts/collect.js --quiet
node plugins/personas/engineer/scripts/gap-assessment.js FedRAMP-Moderate,SOC2 --sources=aws-inspector --output=sarif --quiet > aws-gap.sarif
```
