#!/usr/bin/env bash
set -uo pipefail

usage() {
  cat <<'EOF'
Usage: status.sh [-h|--help]

Report crowdstrike-inspector configuration state, Falcon auth validity, and cache freshness.

Options:
  -h, --help  Show this help message and exit
EOF
}

for arg in "$@"; do
  case "$arg" in
    -h|--help) usage; exit 0 ;;
    *) echo "[crowdstrike-inspector:status] unknown flag: $arg" >&2; exit 2 ;;
  esac
done

CONFIG_FILE="${CLAUDE_GRC_CONFIG_DIR:-$HOME/.config/claude-grc}/connectors/crowdstrike-inspector.yaml"
ENV_FILE="${CLAUDE_GRC_CONFIG_DIR:-$HOME/.config/claude-grc}/connectors/crowdstrike-inspector.env"
CACHE_DIR="$HOME/.cache/claude-grc/findings/crowdstrike-inspector"
printf 'crowdstrike-inspector\n'

if [[ ! -f "$CONFIG_FILE" ]]; then
  printf '  status:        not-configured\n'
  exit 2
fi

BASE_URL=$(awk -F'"' '/^base_url:/ {print $2; exit}' "$CONFIG_FILE")
# Exported credentials win over saved ones, as in collect. Saved values are read, not run: a password may hold $ or quotes.
if [[ -f "$ENV_FILE" ]]; then
  while IFS= read -r line; do
    [[ "$line" =~ ^([A-Z0-9_]+)=\"?(.*)$ ]] || continue
    key="${BASH_REMATCH[1]}" value="${BASH_REMATCH[2]%\"}"
    [[ -n "${!key:-}" ]] || printf -v "$key" '%s' "$value"
  done < "$ENV_FILE"
fi
if [[ -z "${FALCON_CLIENT_ID:-}" || -z "${FALCON_CLIENT_SECRET:-}" ]]; then
  printf '  status:        credentials-expired\n'
  exit 2
fi

# Credentials go to node in its environment: command-line arguments are visible to every user in ps.
AUTH_STATUS=$(CLIENT_ID="$FALCON_CLIENT_ID" CLIENT_SECRET="$FALCON_CLIENT_SECRET" node - "$BASE_URL" <<'NODE'
const [baseUrl] = process.argv.slice(2);
const { CLIENT_ID: id, CLIENT_SECRET: secret } = process.env;
const body = new URLSearchParams({ client_id: id, client_secret: secret });
const result = await fetch(`${baseUrl.replace(/\/$/, '')}/oauth2/token`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body }).then(r => r.status).catch(() => 0);
console.log(result);
NODE
)
if [[ "$AUTH_STATUS" != "201" && "$AUTH_STATUS" != "200" ]]; then
  printf '  status:        credentials-expired\n'
  exit 2
fi

LATEST=$(ls -t "$CACHE_DIR"/*.json 2>/dev/null | head -1 || true)
if [[ -z "$LATEST" ]]; then
  printf '  status:        ready\n'
  printf '  base_url:      %s\n' "$BASE_URL"
  printf '  last run:      never\n'
  exit 0
fi
if stat -f%m "$LATEST" >/dev/null 2>&1; then MTIME=$(stat -f%m "$LATEST"); else MTIME=$(stat -c%Y "$LATEST"); fi
AGE_H=$(( ($(date +%s) - MTIME) / 3600 ))
if (( AGE_H < 168 )); then STATUS="ready"; else STATUS="stale"; fi
RES=$(node -e "try{const a=JSON.parse(require('fs').readFileSync(process.argv[1],'utf8'));console.log(Array.isArray(a)?a.length:1)}catch{console.log('?')}" "$LATEST")
printf '  status:        %s\n' "$STATUS"
printf '  base_url:      %s\n' "$BASE_URL"
printf '  last run:      %sh ago (%s)\n' "$AGE_H" "$(basename "$LATEST" .json)"
printf '  cached:        %s resources\n' "$RES"
