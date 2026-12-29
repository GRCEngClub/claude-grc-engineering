---
name: collect
description: "Collect Tenable vulnerability-management posture and write Finding documents to the shared findings cache"
---

# /tenable-inspector:collect

Collect Tenable vulnerability-management posture and write Finding documents to:

```text
~/.cache/claude-grc/findings/tenable-inspector/<run_id>.json
```

Coverage:

- `VPM-06`: a scan passes when it has a recurring schedule that is switched on and its last run completed. Any other scan is `inconclusive`. An account without scans fails.
- `VPM-06.3`: always `inconclusive`. The scan list does not say whether a scan uses credentials; check the scan's settings.
- `VPM-04`: fails when a vulnerability was first found more than `max_vulnerability_age_days` (connector config, default 30) ago. `inconclusive` when Tenable gives no dates, which is what its documented API does.

Options:

- `--output=summary|json|silent`
- `--quiet`
- `--limit=<n>` scan/vulnerability page cap. Default: `100`

Exit codes: `0` complete, `2` bad flag, or keys missing or rejected, `4` something could not be read, `5` not set up.
