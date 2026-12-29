---
name: collect
description: Query GCP for compliance-relevant configuration across IAM, Cloud Storage, audit logs, KMS, and Compute; emit findings conforming to the v1 contract.
---

# /gcp-inspector:collect

Scans a GCP project for compliance-relevant resources and configurations.

## How to run

```bash
node "${CLAUDE_PLUGIN_ROOT}/scripts/collect.js" [options]
```

## Arguments

- `--project=<id>` — override the configured project
- `--services=<csv>` — subset of `iam,storage,logging,kms,compute,secret-manager` (default: first five only). Secret Manager must be explicitly selected on the command line, not just in config. Duplicate services (including in config defaults) and repeated `--services` flags are usage errors before collection or run artifacts.
- `--output=<fmt>` — `silent` | `summary` (default) | `json`
- `--refresh` — ignore any cached data; re-query GCP
- `--quiet` — no stderr progress

## What it evaluates

**Project-level (IAM)**:

| SCF | Check | Severity |
|---|---|---|
| IAC-07.2 | No user accounts with primitive roles (`roles/owner`, `roles/editor`) | high |
| IAC-15.1 | User-managed service account keys are at most 90 days old | medium |

IAC-15.1 is `inconclusive`, naming the accounts, when the keys of some accounts could not be listed and no old key was found in the others.

**Storage (Cloud Storage)**:

| SCF | Check | Severity |
|---|---|---|
| CRY-05 | Bucket encryption (default or CMEK) | always passes: Google encrypts every bucket. The message suggests CMEK when there is none |
| IAC-10 | Uniform bucket-level access enabled | medium |
| DCH-01.2 | Public access prevention enforced on the bucket | critical if not. Prevention set only by an organization policy also fails, because the bucket reports `inherited` |
| MON-01.2 | Bucket logging enabled | low |

**Audit logs (Logging)**:

| SCF | Check | Severity |
|---|---|---|
| MON-02 | A log sink of the project exports audit logs | high if the project has no sink of its own |
| MON-02.1 | Log sink destination is not publicly accessible | always `inconclusive`: the message lists the destinations to check |

The built-in `_Default` and `_Required` sinks do not count, because every project has them. A sink counts when it has no exclusions and either no filter or one that only picks logs by name, `cloudaudit.googleapis.com` among them; with only other sinks MON-02 is `inconclusive`. Sinks on a folder or the organization are not visible to a project scan.

**KMS**:

| SCF | Check | Severity |
|---|---|---|
| CRY-09 | All CMEK keys have rotation period ≤ 90 days | medium |

Key rings are looked up in `global`, `us`, `us-central1`, `us-east1`, `us-west1`, `europe`, `europe-west1` and `asia`; keys in other locations are not seen. Locations that cannot be read are `inconclusive`.

**Compute**:

| SCF | Check | Severity |
|---|---|---|
| IAC-02 | OS Login enabled at project level | medium |

KMS and Compute checks are `not_applicable` when their API is not enabled in the project.

## Output

- `~/.cache/claude-grc/findings/gcp-inspector/<run_id>.json` — array of Findings
- `~/.cache/claude-grc/runs.log` — run manifest appended
- With explicit `--services=secret-manager`, `~/.cache/claude-grc/evidence/gcp-inspector/<run_id>.json` contains a separate metadata-only inventory and version history. JSON output and the run log include `secret_manager_evidence_path`. This is not a Finding or compliance evaluation; a rotation schedule is not proof a rotation occurred. Names and timestamps can be sensitive; protect and retain the evidence accordingly. New files are mode 0600.
- stdout summary unless `--output=silent` or `--output=json`:

  ```
  gcp-inspector: 18 resources, 64 evaluations, 7 failing (1 critical, 3 high, 3 medium), 3 inconclusive.
  ```

## Exit codes

- `0` success
- `2` usage error or credentials invalid
- `3` rate-limited (GCP quota exhausted). No report is written
- `4` partial (a whole service was inaccessible; report still written)
- `5` config missing — run setup

## Minimum IAM role

```
roles/iam.securityReviewer        # IAM policies, service accounts
roles/cloudkms.viewer             # KMS keys + rotation
roles/logging.viewer              # log sinks
roles/compute.viewer              # instance + metadata
roles/storage.bucketViewer        # bucket settings
roles/resourcemanager.folderViewer  # (optional; multi-project)
```

Alternatively, `roles/viewer` covers the basics.

For opt-in Secret Manager evidence, the required metadata-only helpers are bundled with this plugin; no separate plugin installation is needed. Grant `secretmanager.secrets.list`, `secretmanager.secrets.get`, and `secretmanager.versions.list` on the selected project/resources. Numeric resource names also require permission to describe the selected project to bind its project number to its ID. The collector calls only metadata list/describe commands, never version access. It uses gcloud's automatic pagination without a limit; successful collection reflects what the caller can list, not proof of broader visibility or an atomic snapshot. Permission, malformed-response, project mismatch, or helper errors cause a partial exit (4) and no Secret Manager evidence file. Review other services' results separately.

Secret Manager collection rejects inventories over 100 secrets rather than producing incomplete evidence. It has a five-minute time budget checked before and after each sequential helper; a helper already running can extend the elapsed time beyond five minutes, and is subject to its own 120-second timeout. These limits apply only to Secret Manager collection, not the whole multi-service run. Exceeding either limit causes exit 4 with no Secret Manager evidence; findings and a run manifest may still be written for the run.

Evidence is written to an exclusively created mode-0600 temporary file in the same directory, closed, then published with an atomic hard link that cannot overwrite an existing destination. A filesystem that does not support hard links causes publication to fail with exit 4; there is no unsafe copy or overwrite fallback. Write, close, or publication failures do not publish a partial final file. Cleanup is best effort: interruption or cleanup failure may leave a hidden `.tmp` file containing sensitive metadata, even after successful publication; protect and remove orphaned temporary files before retrying. This is an atomic visibility guarantee, not a power-loss durability guarantee (no fsync).

## Examples

```bash
# Current project, all services
/gcp-inspector:collect

# Multi-project scan
for p in prod-01 prod-02 stage-01; do
  /gcp-inspector:collect --project=$p
done

# Storage only
/gcp-inspector:collect --services=storage

# Metadata-only Secret Manager inventory and version history
/gcp-inspector:collect --project=example-project --services=secret-manager --output=json
```

## CI/CD usage

These paths assume the job has checked out `GRCEngClub/claude-grc-engineering` and runs from its root.

Set `CLAUDE_PLUGIN_ROOT` to the installed gcp-inspector plugin directory when
running outside Claude Code. The gap-assessment command below assumes a
marketplace checkout as its working directory.

```bash
gcloud auth activate-service-account --key-file=sa.json
node plugins/connectors/gcp-inspector/scripts/collect.js --quiet
node plugins/personas/engineer/scripts/gap-assessment.js FedRAMP-Moderate --sources=gcp-inspector --output=sarif --quiet > gcp-gap.sarif
```
