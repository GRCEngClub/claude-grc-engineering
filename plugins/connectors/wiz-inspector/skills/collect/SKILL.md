---
name: collect
description: "Query Wiz GraphQL resources and write Finding documents to the shared findings cache"
---

# /wiz-inspector:collect

Query Wiz GraphQL resources and write Finding documents to:

```text
~/.cache/claude-grc/findings/wiz-inspector/<run_id>.json
```

Coverage:

- Configuration findings (`CFG-01`), issues (`RSK-01`) and vulnerabilities (`VPM-02`): each one that is not resolved fails, under the control its framework tags point to. A list with nothing open passes, but only when Wiz also returned cloud resources for the same scope.
- Cloud resource inventory (`AST-01`): always `inconclusive`. Wiz can only list what is connected to it; check that every cloud account in scope is.

The collector uses cursor pagination for each Wiz GraphQL resource, preserves project/cloud account/region metadata, and emits partial `inconclusive` Findings when one query fails but other resource types can still be collected.

```bash
node "${CLAUDE_PLUGIN_ROOT}/scripts/collect.js" --project-id="<project-id>" --output=json
```

Exit codes: `0` complete, `2` bad flag, or credentials missing or rejected, `4` a query failed or was cut short, `5` not set up.

For fixture-backed validation, set `WIZ_FIXTURE_DIR` or pass `--fixture-dir=<path>` to read redacted Wiz GraphQL response samples instead of calling the live API.
