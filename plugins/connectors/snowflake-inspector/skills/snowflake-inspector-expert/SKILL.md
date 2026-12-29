---
name: snowflake-inspector-expert
description: Interpret Snowflake account usage findings for MFA, network policies, masking/row access policies, session timeout, and retention.
license: MIT
---

# Snowflake Inspector Expert

Use this skill when reviewing `snowflake-inspector` output.

Findings are written to `~/.cache/claude-grc/findings/snowflake-inspector/<run_id>.json`.

Key mappings: `IAC-06` MFA, `NET-04` network policies, `DCH-03.2` masking, `IAC-20.1` row access, `IAC-25` session timeout, `BCD-11` retention.

`DCH-03.2`, `IAC-20.1` and `IAC-25` are always `inconclusive`: the message says what a person has to check.
