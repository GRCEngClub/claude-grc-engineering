---
name: collect
description: "Collect Datadog organization posture and write Finding documents to the shared findings cache"
---

# /datadog-inspector:collect

Collect Datadog organization posture and write Finding documents to:

```text
~/.cache/claude-grc/findings/datadog-inspector/<run_id>.json
```

The collector appends a run manifest to:

```text
~/.cache/claude-grc/runs.log
```

## Coverage

| Control | Passes when | Otherwise |
|---|---|---|
| `DCH-07` | every log index keeps logs for at least 7 days | fails |
| `MON-01.2` | at least one monitor has priority 1, or `critical`, `prod` or `production` in its name | fails |
| `LOG-08` | Audit Trail recorded an event in the last 24 hours | `inconclusive` |
| `IAC-04` | SAML strict mode is on, so SAML is the only default login method | fails when SAML is off; `inconclusive` when SAML is on but not required |
| `IAC-07`, `GOV-03` | never: the API cannot show that access or policies are reviewed | `inconclusive`, with what to check |

Anything the keys may not read is `inconclusive`, never a pass. `IAC-04` needs the `org_management` permission and `LOG-08` needs `audit_logs_read`.

## Options

- `--output=summary|json|silent` controls stdout. Default: `summary`; `silent` suppresses stdout summary.
- `--quiet` suppresses progress logs on stderr.

Exit codes: `0` complete, `2` bad flag or rejected credentials, `5` not set up.
