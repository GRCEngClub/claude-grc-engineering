#!/usr/bin/env bash
set -euo pipefail
# Config, credentials and findings are for this user only.
umask 077
CONFIG_DIR="${CLAUDE_GRC_CONFIG_DIR:-$HOME/.config/claude-grc}/connectors"
CONFIG_FILE="$CONFIG_DIR/tenable-inspector.yaml"
ENV_FILE="$CONFIG_DIR/tenable-inspector.env"
BASE_URL="${TENABLE_BASE_URL:-https://cloud.tenable.com}"
ACCESS_KEY="${TENABLE_ACCESS_KEY:-}"
SECRET_KEY="${TENABLE_SECRET_KEY:-}"
for arg in "$@"; do
  case "$arg" in
    -h|--help)
      cat <<'EOF'
Usage: setup.sh [--access-key=<key>] [--secret-key=<key>] [--base-url=<url>] [-h|--help]

Validates Tenable API keys against /scans?limit=1 and writes connector config under ~/.config/claude-grc/connectors/.
Reads TENABLE_ACCESS_KEY, TENABLE_SECRET_KEY, and TENABLE_BASE_URL as defaults.
EOF
      exit 0 ;;
    --base-url=*) BASE_URL="${arg#*=}" ;;
    --access-key=*) ACCESS_KEY="${arg#*=}" ;;
    --secret-key=*) SECRET_KEY="${arg#*=}" ;;
    *) echo "[tenable-inspector:setup] unknown flag: $arg" >&2; exit 2 ;;
  esac
done
if [[ -z "$ACCESS_KEY" || -z "$SECRET_KEY" ]]; then echo "[tenable-inspector:setup] missing access/secret key." >&2; exit 2; fi
# Credentials go to node in its environment: command-line arguments are visible to every user in ps.
STATUS=$(ACCESS_KEY="$ACCESS_KEY" SECRET_KEY="$SECRET_KEY" node - "$BASE_URL" <<'NODE'
const [baseUrl] = process.argv.slice(2);
const { ACCESS_KEY: access, SECRET_KEY: secret } = process.env;
const r = await fetch(`${baseUrl.replace(/\/$/, '')}/scans?limit=1`, { headers: { Accept: 'application/json', 'X-ApiKeys': `accessKey=${access}; secretKey=${secret}` } }).then(r => r.status).catch(() => 0);
console.log(r);
NODE
)
if [[ "$STATUS" != "200" ]]; then echo "[tenable-inspector:setup] Tenable auth check failed: HTTP $STATUS" >&2; exit 2; fi
mkdir -p "$CONFIG_DIR"
cat > "$CONFIG_FILE" <<EOF
version: 1
source: tenable-inspector
source_version: "0.1.0"
base_url: "$BASE_URL"
defaults:
  limit: 100
  max_vulnerability_age_days: 30
EOF
cat > "$ENV_FILE" <<EOF
TENABLE_ACCESS_KEY="$ACCESS_KEY"
TENABLE_SECRET_KEY="$SECRET_KEY"
EOF
chmod 600 "$ENV_FILE"
mkdir -p "$HOME/.cache/claude-grc/findings/tenable-inspector"
touch "$HOME/.cache/claude-grc/runs.log"
printf 'tenable-inspector:setup ok\n  base_url: %s\n  config:   %s\n' "$BASE_URL" "$CONFIG_FILE"
