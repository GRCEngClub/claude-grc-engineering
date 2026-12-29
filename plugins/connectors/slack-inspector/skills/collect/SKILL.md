---
name: collect
description: "Collect Slack workspace posture and write Finding documents to the shared findings cache"
---

# /slack-inspector:collect

Collect Slack workspace posture and write Finding documents to the shared cache:

```text
~/.cache/claude-grc/findings/slack-inspector/<run_id>.json
```

The collector appends a run manifest to:

```text
~/.cache/claude-grc/runs.log
```

## Coverage

Slack's API can prove one of these. The rest are always `inconclusive`: the finding says what Slack returned and what a person should check.

| Control | Result |
|---|---|
| `IAC-02` | passes when the account the token belongs to has 2FA on, fails when it has not. It covers that account only, not the workspace |
| `IAC-04` | SSO and session duration: not available from the API |
| `DCH-07` | retention: one channel's own policy, when `retention_channel_id` is set under `defaults:` in the connector config |
| `TPM-03` | number of approved apps |
| `DLP-01` | whether the token may use the Discovery API |
| `GOV-03` | not available from the API |

Slack exposes several of these only to Enterprise plans or admin-scoped tokens. The message names the missing scope.

## Options

- `--output=summary|json|silent` controls stdout. Default: `summary`; `silent` suppresses stdout summary.
- `--quiet` suppresses progress logs on stderr.

## Example

```bash
node "${CLAUDE_PLUGIN_ROOT}/scripts/collect.js" --output=json
```

Exit codes: `0` complete, `2` bad flag, or token missing or rejected, `4` workspace details could not be read, `5` not set up.
