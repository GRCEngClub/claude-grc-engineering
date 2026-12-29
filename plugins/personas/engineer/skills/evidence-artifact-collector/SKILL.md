---
name: evidence-artifact-collector
description: Generates scripts that collect point-in-time evidence for audit controls from AWS, Azure, Google Cloud and Kubernetes with their command line tools.
allowed-tools: Bash, Read, Glob, Write, Edit
---

# Evidence Artifact Collector

Generates a bash script that collects audit evidence from a cloud account or a cluster. The commands only read. The user reviews the script, signs in with a read-only identity and runs it.

## Quick Commands

Pass a control ID, a framework or a description, and then the provider (`aws`, `azure`, `gcp` or `kubernetes`):

```bash
node "${CLAUDE_PLUGIN_ROOT}/scripts/collect-evidence.js" AC-2 aws
node "${CLAUDE_PLUGIN_ROOT}/scripts/collect-evidence.js" fedramp-moderate azure
node "${CLAUDE_PLUGIN_ROOT}/scripts/collect-evidence.js" "MFA for all root users" aws
node "${CLAUDE_PLUGIN_ROOT}/scripts/collect-evidence.js" "All storage accounts encrypted" azure
node "${CLAUDE_PLUGIN_ROOT}/scripts/collect-evidence.js" "IAM bindings audit" gcp
```

The script is written to the current directory. `--help` lists what the first argument can be.

## Example Descriptions

A description picks the closest built-in topic, and the output names it. When none fits, the error lists the topics.

- "MFA for all root users"
- "All S3 buckets encrypted"
- "CloudTrail logging enabled"
- "Security groups restrict access"
- "IAM policies follow least privilege"
- "Database encryption at rest"
- "Network ACLs configured"

## Reading the Report

The script does not decide whether a control is met. Each check shows what the provider returned, or one of these states: `NONE FOUND`, `NOT CONFIGURED`, `INCOMPLETE` or `SKIPPED`. `INCOMPLETE` is not evidence: fix the cause and run the script again. A line that starts with `BY HAND` says where to get evidence that no command can read. The `/engineer:collect-evidence` skill explains the states and what one run covers.
