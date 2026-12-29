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
| `IAC-02` | every active user who can enroll in MFA has done so (service users cannot) | fails |
| `NET-06` | a network policy is active for the whole account | `inconclusive` |
| `DCH-09` | every database of the account keeps changed or deleted data for `min_retention_days` (connector config, default 1) | fails |
| `DCH-06`, `DCH-07` | never: masking and row access policies are counted, but the connector cannot know what they should cover | `inconclusive` |
| `IAC-04` | never: session policies are not read | `inconclusive` |

A query the role may not run is `inconclusive` too. The message always says what to check. `ACCOUNT_USAGE` can lag behind the account by a few hours.

Options: `--output=summary|json|silent` (default `summary`).

Exit codes: `0` complete, `2` bad flag or sign-in failed, `4` a query failed, `5` not set up or `snowsql` not installed.
