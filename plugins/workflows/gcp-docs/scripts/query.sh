#!/usr/bin/env bash
set -euo pipefail

for arg in "$@"; do
  case "$arg" in
    -h|--help)
      cat <<'EOF'
Usage: query.sh [options] <question>

Ask a grounded Google documentation question.

Options:
  --output=<summary|json>   Output format (default: summary)
  --api-key=<key>           Override GOOGLE_DEVELOPER_KNOWLEDGE_API_KEY
  --base-url=<url>          Override Developer Knowledge API base URL
  -h, --help                Show this help
EOF
      exit 0
      ;;
  esac
done

exec node "$(dirname "$0")/gcp-docs.js" query "$@"
