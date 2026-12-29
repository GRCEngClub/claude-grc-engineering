---
name: snowflake-inspector-expert
description: Interpret Snowflake account usage findings for MFA, network policies, masking/row access policies, session timeout, and retention.
license: MIT
---

# Snowflake Inspector Expert

Use this skill when reviewing `snowflake-inspector` output.

Findings are written to `~/.cache/claude-grc/findings/snowflake-inspector/<run_id>.json`.

Key mappings: `IAC-02` MFA, `NET-06` network policies, `DCH-06` masking, `DCH-07` row access, `IAC-04` session timeout, `DCH-09` retention.

`DCH-06`, `DCH-07` and `IAC-04` are always `inconclusive`: the message says what a person has to check.
