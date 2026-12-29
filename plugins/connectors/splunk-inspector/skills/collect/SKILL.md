---
name: collect
description: "Collect Splunk security posture and write Finding documents to the shared findings cache"
---

# /splunk-inspector:collect

Collect Splunk security posture and write Finding documents to:

```text
~/.cache/claude-grc/findings/splunk-inspector/<run_id>.json
```

The collector appends a run manifest to:

```text
~/.cache/claude-grc/runs.log
```

## Coverage

| Control | Passes when | Otherwise |
|---|---|---|
| `MON-10` | an index keeps events for at least the minimum number of days | fails |
| `MON-03` | the `_audit` index received events in the last 24 hours | fails when it is missing or disabled; `inconclusive` when it has no recent events |
| `IAC-21` | a role holds no broad admin capability, its own or inherited; no saved search is shared with an app or globally | fails |
| `IAC-02` | no user signs in with a local Splunk password | fails |

What the account may not read, or Splunk returns empty, is `inconclusive`, never a pass.

## Options

- `--output=summary|json|silent` controls stdout. Default: `summary`.
- `--quiet` suppresses progress logs on stderr.
- `--min-retention-days=<n>` minimum acceptable retention for indexes. Default: `30`.

Exit codes: `0` complete, `2` bad flag, or Splunk rejected the credentials or could not be reached, `4` something could not be read, `5` not set up.
