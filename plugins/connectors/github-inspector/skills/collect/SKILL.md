---
name: collect
description: Query GitHub for compliance-relevant configuration and emit findings conforming to the v1 contract.
---

# /github-inspector:collect

Scans GitHub repositories in the configured scope and emits one Finding document per repository.

## How to run

```bash
node "${CLAUDE_PLUGIN_ROOT}/scripts/collect.js" [options]
```

## Arguments

- `--scope=<value>` — repository scope. Overrides the config default.
  - `@me` — all repos you own
  - `org:<name>` — all repos in an org you're a member of
  - `repo:<owner>/<name>` — single repo
- `--refresh` — ignore cache; always re-query GitHub
- `--output=<fmt>` — `silent` | `summary` (one-line summary, default) | `json`
- `--limit=<n>` — cap the number of repos scanned (useful for testing)
- `--concurrency=<n>` — parallel API calls (default 4, max 8 to respect rate limits)
- `--include-archived`, `--include-forks` — also scan archived repos and forks, which are skipped by default
- `--quiet` — no stderr progress

## What it evaluates

For each repository in scope, the connector emits evaluations against SCF controls:

| SCF ID | Check | Typical severity |
|---|---|---|
| `CHG-02` — Configuration Change Control | Default branch requires an approving review, through a protection rule or a ruleset | high if the branch has neither, medium if they require no review |
| `CHG-02.2` — Test, Validate & Document Changes | Required status checks configured | medium |
| `IAO-04` — Secure Coding | CodeQL / code scanning enabled | medium |
| `MON-01` — Continuous Monitoring | Secret scanning enabled | high |
| `VPM-06` — Vulnerability Scanning | Dependabot alerts enabled | medium |

GitHub shows classic branch protection, secret scanning and Dependabot settings to repository admins only. Without admin access those checks are `inconclusive`, unless a ruleset already meets them.

## Output

- Writes `~/.cache/claude-grc/findings/github-inspector/<run_id>.json` — one JSON file per run containing an array of Findings (one per repository).
- Appends a run manifest to `~/.cache/claude-grc/runs.log`.
- Prints a one-line summary to stdout unless `--output=silent` or `--output=json`:

  ```
  github-inspector: 127 resources, 512 evaluations, 38 failing (6 high, 15 medium, 17 low), 3 inconclusive.
  ```

## Exit codes

- `0` — success, cache written
- `2` — auth failure (re-run `/github-inspector:setup`), unknown flag, or an org or repo that does not exist or that your token cannot see
- `3` — rate-limited (retry later). No report is written
- `4` — partial result (nothing could be read about some repos; a report is still written)
- `5` — config missing (run `/github-inspector:setup` first)

## Rate limits

GitHub's REST API gives you 5,000 requests/hour authenticated. The connector makes about 6 requests per repo and records what is left as `rate_limit_remaining` in `runs.log` and in the `--output=json` summary.

## Examples

```bash
# Personal account
/github-inspector:collect --scope=@me

# Whole org
/github-inspector:collect --scope=org:acme --concurrency=6

# Single repo for testing
/github-inspector:collect --scope=repo:acme/prod-api
```

## CI/CD usage

These paths assume the job has checked out `GRCEngClub/claude-grc-engineering` and runs from its root.

```bash
gh auth login --with-token < $GH_TOKEN_FILE
node plugins/connectors/github-inspector/scripts/collect.js --scope=org:acme --quiet
node plugins/personas/engineer/scripts/gap-assessment.js SOC2 --sources=github-inspector --output=sarif --quiet > gap.sarif
```
