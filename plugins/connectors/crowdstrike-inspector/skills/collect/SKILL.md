---
name: collect
description: "Collect CrowdStrike Falcon endpoint posture and write Finding documents to the shared findings cache"
---

# /crowdstrike-inspector:collect

Collect CrowdStrike Falcon endpoint posture and write Finding documents to:

```text
~/.cache/claude-grc/findings/crowdstrike-inspector/<run_id>.json
```

Coverage:

- `END-04`: hosts whose sensor is offline or has not reported for 7 days fail. Hosts beyond `--limit`, and a tenant without hosts, are `inconclusive`.
- `CFG-02`, `AST-02`: how many prevention policies and host groups exist. Always `inconclusive`: a person has to check that they are set up well.
- `MON-01.2`: always `inconclusive`. The connector does not read detection settings; check them in the Falcon console.

Options:

- `--output=summary|json|silent`
- `--quiet`
- `--limit=<n>` host cap, at most `5000`. Default: `100`

Exit codes: `0` complete, `2` bad flag or rejected credentials, `4` something could not be read (see the `inconclusive` findings), `5` not set up.
