---
name: collect
description: Query Okta for authentication policies, MFA, password policy, session settings, and admin accounts. Emits schema-conformant findings.
---

# /okta-inspector:collect

Scans an Okta org and emits Findings evaluating identity-related SCF controls.

## How to run

```bash
node "${CLAUDE_PLUGIN_ROOT}/scripts/collect.js" [options]
```

## Arguments

- `--services=<csv>` — subset of `policies,users,factors` (default: all)
- `--output=<fmt>` — `silent` | `summary` (default) | `json`
- `--include-deactivated` — include deactivated users in the scan (default: no)
- `--inactive-threshold-days=<n>` — flag users inactive beyond this many days (default: 90)
- `--quiet` — no stderr progress

## What it evaluates

**Authentication policies**:

| SCF | Check | Severity |
|---|---|---|
| IAC-06 | At least one active enrollment policy requires a factor other than a password, security question or email | high |
| IAC-10.1 | Password policy meets baseline (length ≥14, complexity, age ≤90d, history ≥24) | high |
| IAC-14 | Session maximum duration ≤ 12 hours | medium |
| IAC-25 | Session idle timeout ≤ 15 minutes | medium |

**Super admins**:

| SCF | Check | Severity |
|---|---|---|
| IAC-16 | At most 5 super admins | medium |
| IAC-06 | Every super admin has an MFA factor other than a security question or email | critical |
| IAC-10 | Every super admin has at least 2 such factors (a backup) | high |

**Users**:

| SCF | Check | Severity |
|---|---|---|
| IAC-15.3 | No users inactive > N days (default 90) still active | medium |

Whatever the token may not read, or Okta returns empty, is `inconclusive` for the controls above, never a pass.

## Output

- `~/.cache/claude-grc/findings/okta-inspector/<run_id>.json`
- Summary to stdout unless `--quiet`:

  ```
  okta-inspector: 12 resources, 38 evaluations, 4 failing (0 critical, 2 high, 2 medium), 3 inconclusive.
  ```

## Exit codes

- `0` success
- `2` bad flag, or token missing or rejected
- `3` rate-limited (Okta has tight per-token limits — the connector waits up to 90 seconds for the limit to reset, then retries once)
- `4` partial: something could not be read
- `5` config missing — run setup

## Token permissions

A **Read-only** API token created in Okta admin is sufficient. The connector never calls write endpoints. Required scopes (all covered by Read-only):

- Users: read, admin roles: read (without it the super admin checks are `inconclusive`)
- Policies: read
- Groups: read (optional, enhances admin scope analysis)

## Example output narrative

When policies miss the baseline, findings include specific remediation:

```
IAC-10.1 — Password policy
  fail (high): Okta default password policy 'Default Policy' has minLength=8 (<14),
               no history (<24), maxAgeDays=0 (unset).
  remediation: Tighten the policy for /api/v1/policies/{id} with {settings.password: {...}}.
```

## Examples

```bash
# All checks
export OKTA_API_TOKEN=00abc...
/okta-inspector:collect

# Just authentication policies (fast)
/okta-inspector:collect --services=policies

# Strict inactivity threshold (for example a 30-day window in your security documentation)
/okta-inspector:collect --inactive-threshold-days=30
```
