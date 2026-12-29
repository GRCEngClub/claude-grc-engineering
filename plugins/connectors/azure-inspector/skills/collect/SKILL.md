---
name: collect
description: Query Azure for compliance-relevant configuration across Entra ID, Storage, Key Vault, Monitor, and Defender for Cloud; emit findings conforming to the v1 contract.
---

# /azure-inspector:collect

Scans an Azure subscription for compliance-relevant resources and configurations.

## How to run

```bash
node "${CLAUDE_PLUGIN_ROOT}/scripts/collect.js" [options]
```

## Arguments

- `--subscription=<id>` - override the configured subscription
- `--tenant=<id>` - override the configured tenant
- `--services=<csv>` - subset of `entra,storage,keyvault,monitor,defender` (default: all)
- `--output=<fmt>` - `silent` | `summary` (default) | `json`
- `--quiet` - no stderr progress

## What it evaluates

**Entra ID**:

| SCF | Check | Severity |
|---|---|---|
| IAC-06 | An enabled Conditional Access policy requires MFA for all users and all apps | high if no policy is enabled and security defaults are off |

Enabled policies that ask for MFA only for some users, apps, locations or risk levels make IAC-06 `inconclusive`: together they may cover every sign-in, which the connector cannot tell. A policy for all users and apps with exclusions is `inconclusive` too, because the connector cannot tell an emergency access account from any other. The same goes for security defaults, which ask administrators for MFA at every sign-in but other users only when Microsoft sees a risk.

**Storage accounts**:

| SCF | Check | Severity |
|---|---|---|
| CRY-05 | Blob/file service encryption enabled | high if disabled |
| IAC-20 | Blob public access disabled | critical if allowed |
| CRY-03 | Minimum TLS version is TLS 1.2 or later | medium |

**Key Vault**:

| SCF | Check | Severity |
|---|---|---|
| BCD-11 | Soft delete and purge protection | high/medium if disabled |
| IAC-08 | Azure RBAC authorization preferred over access policies | medium |

Each vault is read with `az keyvault show`; a vault that cannot be read is `inconclusive` for both controls.

**Monitor + Defender for Cloud**:

| SCF | Check | Severity |
|---|---|---|
| MON-02 | A subscription diagnostic setting exports the Administrative activity log | high |
| MON-01.2 | Defender for Cloud plans are Standard | high if none is |

MON-01.2 passes when every plan is Standard and is `inconclusive`, naming the Free ones, when only some are. Deprecated plans and the free Foundational CSPM and Discovery plans do not count.

## Output

- `~/.cache/claude-grc/findings/azure-inspector/<run_id>.json` - array of Findings
- `~/.cache/claude-grc/runs.log` - run manifest appended
- stdout summary unless `--output=silent`:

  ```
  azure-inspector: 18 resources, 64 evaluations, 7 failing (1 critical, 3 high, 3 medium), 3 inconclusive.
  ```

## Exit codes

- `0` success
- `2` credentials invalid or subscription inaccessible
- `3` rate-limited (Azure quota exhausted)
- `4` partial (some services inaccessible; report still written)
- `5` config missing - run setup

## Minimum Azure role/API access

```
Reader on the subscription
Security Reader for Defender for Cloud posture
Microsoft Graph Policy.Read.All for Conditional Access reads
```

Managed identity works when the identity has equivalent role assignments.

## Examples

```bash
# Current subscription, all services
/azure-inspector:collect

# Multiple subscriptions
for s in sub-prod sub-stage; do
  /azure-inspector:collect --subscription=$s
done

# Storage only
/azure-inspector:collect --services=storage
```

## CI/CD usage

These paths assume the job has checked out `GRCEngClub/claude-grc-engineering` and runs from its root.

```bash
az login --identity
node plugins/connectors/azure-inspector/scripts/collect.js --quiet
node plugins/personas/engineer/scripts/gap-assessment.js FedRAMP-Moderate --sources=azure-inspector --output=sarif --quiet > azure-gap.sarif
```
