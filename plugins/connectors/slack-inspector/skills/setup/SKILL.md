---
name: setup
description: "Configure slack-inspector for a Slack workspace"
---

# /slack-inspector:setup

Configure `slack-inspector` for a Slack workspace.

```bash
bash "${CLAUDE_PLUGIN_ROOT}/scripts/setup.sh" --token=xoxp-...
```

The setup command is idempotent. Re-running it validates the active token with `auth.test` and rewrites the same connector config at:

```text
~/.config/claude-grc/connectors/slack-inspector.yaml
```

## Required token

Use a Slack OAuth token with the least privilege scopes available for your plan. Slack shows 2FA status and the `admin.*` data only to a user token (`xoxp-`) of an admin. A bot token (`xoxb-`) works too, but leaves those checks `inconclusive`.

Recommended scopes:

- `team:read`
- `users:read`
- `admin.apps:read`
- `admin.conversations:read`
- `discovery:read`

Enterprise Grid or admin scopes may be required for 2FA, SSO, app approval, retention, and DLP checks.

## Options

- `--token=<xoxb-or-xoxp-token>` Slack OAuth token. If omitted, reads `SLACK_TOKEN`.
- `--workspace=<name>` optional label stored in config.

## Next

```text
/slack-inspector:collect
/slack-inspector:status
```
