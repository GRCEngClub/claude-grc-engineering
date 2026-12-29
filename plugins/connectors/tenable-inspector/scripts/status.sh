#!/usr/bin/env bash
set -uo pipefail
for arg in "$@"; do
  case "$arg" in
    -h|--help)
      cat <<'EOF'
Usage: status.sh [-h|--help]

Shows Tenable API auth validity and latest cache freshness.
EOF
      exit 0 ;;
    *)
      echo "[tenable-inspector:status] unknown flag: $arg" >&2
      exit 2 ;;
  esac
done
CONFIG_FILE="${CLAUDE_GRC_CONFIG_DIR:-$HOME/.config/claude-grc}/connectors/tenable-inspector.yaml"
ENV_FILE="${CLAUDE_GRC_CONFIG_DIR:-$HOME/.config/claude-grc}/connectors/tenable-inspector.env"
CACHE_DIR="$HOME/.cache/claude-grc/findings/tenable-inspector"
printf 'tenable-inspector\n'
if [[ ! -f "$CONFIG_FILE" ]]; then printf '  status:        not-configured\n'; exit 2; fi
BASE_URL=$(awk -F'"' '/^base_url:/ {print $2; exit}' "$CONFIG_FILE")
# Exported credentials win over saved ones, as in collect. Saved values are read, not run: a password may hold $ or quotes.
if [[ -f "$ENV_FILE" ]]; then
  while IFS= read -r line; do
    [[ "$line" =~ ^([A-Z0-9_]+)=\"?(.*)$ ]] || continue
    key="${BASH_REMATCH[1]}" value="${BASH_REMATCH[2]%\"}"
    [[ -n "${!key:-}" ]] || printf -v "$key" '%s' "$value"
  done < "$ENV_FILE"
fi
if [[ -z "${TENABLE_ACCESS_KEY:-}" || -z "${TENABLE_SECRET_KEY:-}" ]]; then printf '  status:        credentials-expired\n'; exit 2; fi
# Credentials go to node in its environment: command-line arguments are visible to every user in ps.
CODE=$(ACCESS_KEY="$TENABLE_ACCESS_KEY" SECRET_KEY="$TENABLE_SECRET_KEY" node - "$BASE_URL" <<'NODE'
const [baseUrl] = process.argv.slice(2);
const { ACCESS_KEY: access, SECRET_KEY: secret } = process.env;
const r = await fetch(`${baseUrl.replace(/\/$/, '')}/scans?limit=1`, { headers: { 'X-ApiKeys': `accessKey=${access}; secretKey=${secret}` } }).then(r => r.status).catch(() => 0);
console.log(r);
NODE
)
if [[ "$CODE" != "200" ]]; then printf '  status:        credentials-expired\n'; exit 2; fi
LATEST=$(ls -t "$CACHE_DIR"/*.json 2>/dev/null | head -1 || true)
if [[ -z "$LATEST" ]]; then printf '  status:        ready\n  base_url:      %s\n  last run:      never\n' "$BASE_URL"; exit 0; fi
if stat -f%m "$LATEST" >/dev/null 2>&1; then MTIME=$(stat -f%m "$LATEST"); else MTIME=$(stat -c%Y "$LATEST"); fi
AGE_H=$(( ($(date +%s) - MTIME) / 3600 ))
if (( AGE_H < 168 )); then STATUS=ready; else STATUS=stale; fi
printf '  status:        %s\n  base_url:      %s\n  last run:      %sh ago (%s)\n' "$STATUS" "$BASE_URL" "$AGE_H" "$(basename "$LATEST" .json)"
