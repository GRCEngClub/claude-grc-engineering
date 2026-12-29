---
name: collect
description: "Query Snowflake ACCOUNT_USAGE and write Finding documents to the shared findings cache"
---

# /snowflake-inspector:collect

Query Snowflake `ACCOUNT_USAGE` and write Finding documents to:

```text
~/.cache/claude-grc/findings/snowflake-inspector/<run_id>.json
```

| Control | Passes when | Otherwise |
|---|---|---|
| `IAC-06` | every active user who can enroll in MFA has done so (service users cannot) | fails |
| `NET-04` | a network policy is active for the whole account | `inconclusive` |
| `BCD-11` | every database of the account keeps changed or deleted data for `min_retention_days` (connector config, default 1) | fails |
| `DCH-03.2`, `IAC-20.1` | never: masking and row access policies are counted, but the connector cannot know what they should cover | `inconclusive` |
| `IAC-25` | never: session policies are not read | `inconclusive` |

A query the role may not run is `inconclusive` too. The message always says what to check. `ACCOUNT_USAGE` can lag behind the account by a few hours.

Options: `--output=summary|json|silent` (default `summary`).

Exit codes: `0` complete, `2` bad flag or sign-in failed, `4` a query failed, `5` not set up or `snowsql` not installed.
