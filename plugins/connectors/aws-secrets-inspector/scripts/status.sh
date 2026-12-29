#!/usr/bin/env bash
set -uo pipefail

usage() {
  cat <<'EOF'
Usage: status.sh [-h|--help]

Report aws-secrets-inspector configuration state, AWS credential validity, and cache freshness.

Options:
  -h, --help  Show this help message and exit
EOF
}

for arg in "$@"; do
  case "$arg" in
    -h|--help) usage; exit 0 ;;
    *) echo "[aws-secrets-inspector:status] unknown flag: $arg" >&2; exit 2 ;;
  esac
done

CONFIG_FILE="${CLAUDE_GRC_CONFIG_DIR:-$HOME/.config/claude-grc}/connectors/aws-secrets-inspector.yaml"
CACHE_DIR="$HOME/.cache/claude-grc/findings/aws-secrets-inspector"
SECRETS_DIR="${CLAUDE_GRC_CONFIG_DIR:-$HOME/.config/claude-grc}/secrets"

printf 'aws-secrets-inspector\n'

if [[ ! -f "$CONFIG_FILE" ]]; then
  printf '  status:        not-configured\n'
  printf '  fix:           run /aws-secrets-inspector:setup\n'
  exit 2
fi

if ! command -v aws >/dev/null 2>&1; then
  printf '  status:        aws-not-installed\n'
  exit 5
fi

AWS_VERSION=$(aws --version 2>&1 | awk '{print $1}' | sed 's|aws-cli/||')
printf '  aws:           %s %s\n' "$(command -v aws)" "$AWS_VERSION"

PROFILE=$(awk -F'"' '/^profile:/ {print $2; exit}' "$CONFIG_FILE" 2>/dev/null || true)
AWSENV=()
[[ -n "${PROFILE:-}" ]] && AWSENV+=("AWS_PROFILE=$PROFILE")

aws_() {
  if (( ${#AWSENV[@]} > 0 )); then env "${AWSENV[@]}" aws "$@"; else aws "$@"; fi
}

if IDENT_JSON=$(aws_ sts get-caller-identity --output json 2>/dev/null); then
  ACCOUNT=$(echo "$IDENT_JSON" | node -e "let d='';process.stdin.on('data',c=>d+=c);process.stdin.on('end',()=>console.log(JSON.parse(d).Account))")
  ARN=$(echo "$IDENT_JSON" | node -e "let d='';process.stdin.on('data',c=>d+=c);process.stdin.on('end',()=>console.log(JSON.parse(d).Arn))")
  printf '  account:       %s\n' "$ACCOUNT"
  printf '  caller:        %s\n' "$ARN"
else
  printf '  status:        credentials-expired\n'
  printf '  fix:           aws sso login (or aws configure)\n'
  exit 2
fi

REGION=$(awk -F'"' '/^default_region:/ {print $2; exit}' "$CONFIG_FILE")
printf '  default region: %s\n' "$REGION"
printf '  profile:       %s\n' "${PROFILE:-<default>}"
printf '  config:        %s\n' "$CONFIG_FILE"
printf '  secrets dir:   %s (mode %s)\n' "$SECRETS_DIR" "$(stat -c%a "$SECRETS_DIR" 2>/dev/null || stat -f%Lp "$SECRETS_DIR" 2>/dev/null || echo '?')"

if LIST_OUT=$(aws_ secretsmanager list-secrets --max-results 1 --output json 2>/tmp/aws-status.err); then
  COUNT=$(echo "$LIST_OUT" | node -e "let d='';process.stdin.on('data',c=>d+=c);process.stdin.on('end',()=>{try{console.log((JSON.parse(d).SecretList||[]).length)}catch{console.log('?')}})")
  printf '  list-secrets:  ok (sample %s secret(s) visible)\n' "$COUNT"
else
  printf '  list-secrets:  denied — inspector mode requires secretsmanager:ListSecrets\n'
  printf '  note:          retrieve mode (--retrieve=) may still work if the role has GetSecretValue\n'
fi

LATEST=$(find "$CACHE_DIR" -maxdepth 1 -name '*.json' -type f -printf '%T@ %p\n' 2>/dev/null | sort -rn | head -1 | cut -d' ' -f2-)
if [[ -z "$LATEST" ]]; then
  printf '  status:        ready (no runs yet)\n'
  printf '  last run:      never\n'
  exit 0
fi

if stat -f%m "$LATEST" >/dev/null 2>&1; then
  MTIME=$(stat -f%m "$LATEST")
else
  MTIME=$(stat -c%Y "$LATEST")
fi
AGE_SEC=$(( $(date +%s) - MTIME ))
AGE_H=$(( AGE_SEC / 3600 ))
if (( AGE_H < 24 )); then AGE="${AGE_H}h ago"; STATUS="ready"
elif (( AGE_H < 168 )); then AGE="$((AGE_H/24))d ago"; STATUS="ready"
else AGE="$((AGE_H/24))d ago"; STATUS="stale"
fi

RES=$(node -e "try{const a=JSON.parse(require('fs').readFileSync(process.argv[1],'utf8'));console.log(Array.isArray(a)?a.length:1)}catch{console.log('?')}" "$LATEST")
EVS=$(node -e "try{const a=JSON.parse(require('fs').readFileSync(process.argv[1],'utf8'));const arr=Array.isArray(a)?a:[a];let n=0;for(const d of arr)n+=(d.evaluations||[]).length;console.log(n)}catch{console.log('?')}" "$LATEST")

printf '  status:        %s\n' "$STATUS"
printf '  last run:      %s (%s)\n' "$AGE" "$(basename "$LATEST" .json)"
printf '  cached:        %s resources, %s evaluations\n' "$RES" "$EVS"