---
name: tenable-inspector-expert
description: Interpret Tenable vulnerability-management findings for scan coverage, credentialed scans, vulnerability age, and scan access visibility.
license: MIT
---

# Tenable Inspector Expert

Use this skill when reviewing `tenable-inspector` output.

Findings are written to `~/.cache/claude-grc/findings/tenable-inspector/<run_id>.json`.

Key mappings:

- `VPM-06`: recurring vulnerability scans
- `VPM-06.3`: credentialed/authenticated scans, always `inconclusive`
- `VPM-04`: vulnerability remediation timeliness

`inconclusive` is not a pass. The message says what to verify in Tenable.
