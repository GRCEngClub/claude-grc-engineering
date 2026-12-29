#!/usr/bin/env bash
set -euo pipefail
# Config, credentials and findings are for this user only.
umask 077

CONFIG_DIR="${CLAUDE_GRC_CONFIG_DIR:-$HOME/.config/claude-grc}/connectors"
CONFIG_FILE="$CONFIG_DIR/datadog-inspector.yaml"
ENV_FILE="$CONFIG_DIR/datadog-inspector.env"
SOURCE="datadog-inspector"
SOURCE_VERSION="0.1.0"

API_KEY="${DD_API_KEY:-}"
APP_KEY="${DD_APP_KEY:-}"
SITE="datadoghq.com"

usage() {
  cat <<'EOF'
Usage: setup.sh --api-key=<key> --app-key=<key> [--site=<site>] [-h|--help]

Validate Datadog credentials and write datadog-inspector configuration.

Options:
  --api-key=<key>  Datadog API key (or set DD_API_KEY)
  --app-key=<key>  Datadog application key (or set DD_APP_KEY)
  --site=<site>    Datadog site (default: datadoghq.com)
  -h, --help       Show this help message and exit
EOF
}

for arg in "$@"; do
  case "$arg" in
    -h|--help)   usage; exit 0 ;;
    --api-key=*) API_KEY="${arg#*=}" ;;
    --app-key=*) APP_KEY="${arg#*=}" ;;
    --site=*)    SITE="${arg#*=}" ;;
    *) echo "[$SOURCE:setup] unknown flag: $arg" >&2; exit 2 ;;
  esac
done

if [[ -z "$API_KEY" || -z "$APP_KEY" ]]; then
  echo "[$SOURCE:setup] missing --api-key/--app-key or DD_API_KEY/DD_APP_KEY." >&2
  exit 2
fi

# Credentials go to node in its environment: command-line arguments are visible to every user in ps.
VALIDATE_JSON=$(API_KEY="$API_KEY" APP_KEY="$APP_KEY" node - "$SITE" <<'NODE'
const [site] = process.argv.slice(2);
const { API_KEY: apiKey, APP_KEY: appKey } = process.env;
const url = `https://api.${site}/api/v1/validate`;
const body = await fetch(url, {
  headers: { 'DD-API-KEY': apiKey, 'DD-APPLICATION-KEY': appKey, Accept: 'application/json' }
}).then(r => r.json().then(j => ({ status: r.status, body: j }))).catch(err => ({ status: 0, body: { valid: false, error: err.message } }));
console.log(JSON.stringify(body));
NODE
)

VALID=$(node -e "const d=JSON.parse(process.argv[1]); console.log(d.body?.valid ? 'yes' : 'no')" "$VALIDATE_JSON")
if [[ "$VALID" != "yes" ]]; then
  ERR=$(node -e "const d=JSON.parse(process.argv[1]); console.log(d.body?.errors?.join('; ') || d.body?.error || ('http_' + d.status))" "$VALIDATE_JSON")
  echo "[$SOURCE:setup] Datadog credential validation failed: $ERR" >&2
  exit 2
fi

mkdir -p "$CONFIG_DIR"
cat > "$CONFIG_FILE" <<EOF
version: 1
source: $SOURCE
source_version: "$SOURCE_VERSION"
site: "$SITE"
defaults:
  checks: ["logs", "audit", "monitors", "sso", "rbac"]
EOF

cat > "$ENV_FILE" <<EOF
DD_API_KEY="$API_KEY"
DD_APP_KEY="$APP_KEY"
EOF
chmod 600 "$ENV_FILE"

CACHE_DIR="$HOME/.cache/claude-grc/findings/datadog-inspector"
mkdir -p "$CACHE_DIR"
touch "$HOME/.cache/claude-grc/runs.log"

cat <<EOF
datadog-inspector:setup ok
  site:      $SITE
  config:    $CONFIG_FILE
  secrets:   $ENV_FILE

Next:
  /datadog-inspector:collect
EOF
