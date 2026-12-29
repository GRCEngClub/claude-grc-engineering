#!/usr/bin/env bash
set -uo pipefail

for arg in "$@"; do
  case "$arg" in
    -h|--help)
      cat <<'EOF'
Usage: status.sh [-h|--help]

Checks whether Wiz credentials are configured and whether recent cached findings exist.
EOF
      exit 0 ;;
    *)
      echo "[wiz-inspector:status] unknown flag: $arg" >&2
      exit 2 ;;
  esac
done

CONFIG_FILE="${CLAUDE_GRC_CONFIG_DIR:-$HOME/.config/claude-grc}/connectors/wiz-inspector.yaml"
ENV_FILE="${CLAUDE_GRC_CONFIG_DIR:-$HOME/.config/claude-grc}/connectors/wiz-inspector.env"
CACHE_DIR="$HOME/.cache/claude-grc/findings/wiz-inspector"

printf 'wiz-inspector\n'
if [[ ! -f "$CONFIG_FILE" ]]; then
  printf '  status:        not-configured\n'
  exit 2
fi

AUTH_URL=$(awk -F'"' '/^auth_url:/ {print $2; exit}' "$CONFIG_FILE")
API_URL=$(awk -F'"' '/^api_url:/ {print $2; exit}' "$CONFIG_FILE")
CLIENT_ID_ENV=$(awk -F'"' '/^client_id_env:/ {print $2; exit}' "$CONFIG_FILE")
CLIENT_SECRET_ENV=$(awk -F'"' '/^client_secret_env:/ {print $2; exit}' "$CONFIG_FILE")
PROJECT_ID=$(awk -F'"' '/^project_id:/ {print $2; exit}' "$CONFIG_FILE")
CLIENT_ID_ENV="${CLIENT_ID_ENV:-WIZ_CLIENT_ID}"
CLIENT_SECRET_ENV="${CLIENT_SECRET_ENV:-WIZ_CLIENT_SECRET}"
# Exported credentials win over saved ones, as in collect. Saved values are read, not run: a password may hold $ or quotes.
if [[ -f "$ENV_FILE" ]]; then
  while IFS= read -r line; do
    [[ "$line" =~ ^([A-Z0-9_]+)=\"?(.*)$ ]] || continue
    key="${BASH_REMATCH[1]}" value="${BASH_REMATCH[2]%\"}"
    [[ -n "${!key:-}" ]] || printf -v "$key" '%s' "$value"
  done < "$ENV_FILE"
fi
CLIENT_ID="${!CLIENT_ID_ENV:-${WIZ_CLIENT_ID:-}}"
CLIENT_SECRET="${!CLIENT_SECRET_ENV:-${WIZ_CLIENT_SECRET:-}}"
if [[ -z "$CLIENT_ID" || -z "$CLIENT_SECRET" || -z "$API_URL" ]]; then
  printf '  status:        credentials-expired\n'
  printf '  fix:           export %s and %s\n' "$CLIENT_ID_ENV" "$CLIENT_SECRET_ENV"
  exit 2
fi

# Credentials go to node in its environment: command-line arguments are visible to every user in ps.
CODE=$(CLIENT_ID="$CLIENT_ID" CLIENT_SECRET="$CLIENT_SECRET" node - "$AUTH_URL" "$API_URL" <<'NODE'
const [authUrl, apiUrl] = process.argv.slice(2);
const { CLIENT_ID: clientId, CLIENT_SECRET: clientSecret } = process.env;
async function check() {
  const body = new URLSearchParams({ grant_type: 'client_credentials', audience: 'wiz-api', client_id: clientId, client_secret: clientSecret });
  const r = await fetch(authUrl, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body });
  if (!r.ok) return r.status;
  const data = await r.json().catch(() => ({}));
  const q = await fetch(apiUrl, { method: 'POST', headers: { authorization: `Bearer ${data.access_token || ''}`, 'content-type': 'application/json' }, body: JSON.stringify({ query: '{ __typename }' }) });
  return q.status;
}
console.log(await check().catch(() => 0));
NODE
)
if [[ "$CODE" != "200" ]]; then
  printf '  status:        credentials-expired\n'
  exit 2
fi

LATEST=$(ls -t "$CACHE_DIR"/*.json 2>/dev/null | head -1 || true)
if [[ -z "$LATEST" ]]; then
  printf '  status:        ready\n  api_url:       %s\n  scope:         %s\n  credentials:   $%s / $%s\n  last run:      never\n' "$API_URL" "${PROJECT_ID:-tenant-wide}" "$CLIENT_ID_ENV" "$CLIENT_SECRET_ENV"
  exit 0
fi
if stat -f%m "$LATEST" >/dev/null 2>&1; then MTIME=$(stat -f%m "$LATEST"); else MTIME=$(stat -c%Y "$LATEST"); fi
AGE_H=$(( ($(date +%s) - MTIME) / 3600 ))
if (( AGE_H < 168 )); then STATUS=ready; else STATUS=stale; fi
printf '  status:        %s\n  api_url:       %s\n  scope:         %s\n  credentials:   $%s / $%s\n  last run:      %sh ago (%s)\n' "$STATUS" "$API_URL" "${PROJECT_ID:-tenant-wide}" "$CLIENT_ID_ENV" "$CLIENT_SECRET_ENV" "$AGE_H" "$(basename "$LATEST" .json)"
