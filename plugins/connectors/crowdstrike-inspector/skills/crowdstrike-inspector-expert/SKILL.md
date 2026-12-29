---
name: crowdstrike-inspector-expert
description: Interpret CrowdStrike Falcon findings for sensor coverage, policy visibility, and host group scoping.
license: MIT
---

# CrowdStrike Inspector Expert

Use this skill when reviewing `crowdstrike-inspector` output.

Findings are written to `~/.cache/claude-grc/findings/crowdstrike-inspector/<run_id>.json`.

Key SCF mappings:

- `END-04`: endpoint sensor coverage
- `CFG-02`: prevention policies, always `inconclusive`
- `MON-01.2`: detections, always `inconclusive`
- `AST-02`: host groups, always `inconclusive`

`inconclusive` is not a pass: the API could not be read, or the setting needs a person to look at it. The message says which.
