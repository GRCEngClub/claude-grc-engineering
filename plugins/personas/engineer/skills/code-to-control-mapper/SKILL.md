---
name: code-to-control-mapper
description: Maps one Terraform file or Kubernetes manifest to compliance controls (SOC 2, ISO 27001, NIST 800-53). Lists the lines that are evidence for each control, for a person to review.
allowed-tools: Bash, Read, Glob, Write, Edit
---

# Code-to-Control Mapper

Lists the lines in an infrastructure-as-code (IaC) file that are evidence for framework controls, as a starting point for a control narrative or an evidence request.

It matches text patterns. A match shows that the file configures something relevant to a control, not that the configuration is right: a security group open to the internet matches too. To look for problems, run `/engineer:scan-iac` on the directory.

## Quick Commands

**Map a Terraform file to SOC 2:**

```bash
node "${CLAUDE_PLUGIN_ROOT}/scripts/map-control.js" main.tf SOC2
```

**Map Kubernetes manifests to ISO 27001:**

```bash
node "${CLAUDE_PLUGIN_ROOT}/scripts/map-control.js" k8s/deployment.yaml ISO27001
```

**Map a Terraform file to NIST 800-53:**

```bash
node "${CLAUDE_PLUGIN_ROOT}/scripts/map-control.js" iam.tf NIST80053
```

## Supported Frameworks

- **SOC2** - SOC 2 Trust Services Criteria
- **ISO27001** - ISO/IEC 27001:2022 Annex A
- **NIST80053** - NIST SP 800-53 Rev. 5

Any other name is rejected. For other frameworks, use `/engineer:gap-assessment`.

## Supported IaC Formats

- **Terraform** (.tf, .tfvars)
- **Kubernetes** (.yaml, .yml)

Any other file is rejected.

## Output Format

A Markdown report, printed and saved next to the input file as `<name>_compliance_report.md`. For each control it gives the title, the matching lines, and a status:

- **Evidence found, review needed**: the file configures something relevant to the control.
- **Violation**: the line itself is a problem, such as attaching `AdministratorAccess`.

```markdown
## CC7.2: System Communications

**Status:** 🔎 Evidence found, review needed

**Evidence:**

- `main.tf:3` - storage_encrypted = true
  - Status: 🔎 Evidence found, review needed
```

## Prerequisites

- IaC file to analyze
- Optional: Framework name (defaults to SOC2)
