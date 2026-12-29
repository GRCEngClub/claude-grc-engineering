---
name: collect
description: "Run curated drata-cli workflows and write Finding documents to the shared findings cache"
---

# /drata-inspector:collect

Run curated `drata-cli` workflows and write Finding documents to:

```text
~/.cache/claude-grc/findings/drata-inspector/<run_id>.json
```

The collector appends a run manifest to:

```text
~/.cache/claude-grc/runs.log
```

## Workflow Source

This connector adapts `drata-cli` workflow commands:

- `drata summary --json --compact`
- `drata controls failing --json --compact`
- `drata monitors failing --json --compact`
- `drata connections list --json --compact`
- `drata personnel issues --json --compact`
- `drata evidence expiring --json --compact`

A workflow that fails, is cut short by `--limit`, or has nothing to report on (an empty tenant, no monitors, no connections) gives an `inconclusive` finding, not a pass. Personnel findings carry the Drata ID, not the name or email address.

## Options

- `--output=summary|json|silent` controls stdout. Default: `summary`.
- `--quiet` suppresses progress logs on stderr.
- `--limit=<n>` caps how many items each workflow lists. Default: `50`.
- `--max-pages=<n>` bounds Drata API pagination. Default: `20`.
- `--evidence-days=<n>` marks evidence older than this as expiring/stale. Default: `60`.

## Exit codes

`0` complete, `2` bad flag, or API key missing or rejected, `4` a workflow did not complete, `5` not set up or `drata` not installed.

## Notes

The connector prefers SCF IDs where there is a stable GRC meaning. Drata-native control codes are preserved in metadata and messages so downstream reviewers can trace findings back to Drata.
