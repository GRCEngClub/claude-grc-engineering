#!/usr/bin/env bash
set -euo pipefail

for arg in "$@"; do
  case "$arg" in
    -h|--help)
      cat <<'EOF'
Usage: status.sh [-h|--help]

Shows vdr-automation configuration, upstream tool path, openpyxl availability, and latest findings cache status.
EOF
      exit 0 ;;
    *)
      echo "ERROR: unknown flag: $arg" >&2
      exit 2 ;;
  esac
done

CACHE_DIR="${HOME}/.cache/claude-grc/findings/vdr-automation"
CONFIG_FILE="${HOME}/.config/claude-grc/connectors/vdr-automation.yaml"

echo "=== vdr-automation status ==="

if [[ ! -f "${CONFIG_FILE}" ]]; then
  echo "  config:   NOT CONFIGURED (run setup.sh)" >&2
  exit 2
fi
echo "  config:   ${CONFIG_FILE}"

TOOL_PATH=$(grep 'tool_path:' "${CONFIG_FILE}" | sed 's/tool_path: *"//' | sed 's/"//')
if [[ ! -f "${TOOL_PATH}" ]]; then
  echo "  tool:     NOT FOUND at ${TOOL_PATH}" >&2
  exit 2
fi
echo "  tool:     ${TOOL_PATH}"

BASELINE=$(grep '^default_baseline:' "${CONFIG_FILE}" | awk '{print $2}' | tr -d '"' || true)
echo "  baseline: ${BASELINE:-moderate}"

# setup.sh installs the packages in the tool's own virtualenv, not for the system python3.
TOOL_PYTHON=$(grep '^python:' "${CONFIG_FILE}" | sed 's/python: *"//' | sed 's/"//' || true)
TOOL_PYTHON="${TOOL_PYTHON:-python3}"
if "${TOOL_PYTHON}" -c "import openpyxl" &>/dev/null; then
  echo "  openpyxl: ok"
else
  echo "  openpyxl: MISSING (run setup.sh)" >&2
  exit 2
fi
if "${TOOL_PYTHON}" -c "import requests" &>/dev/null; then
  echo "  requests: ok"
else
  echo "  requests: MISSING, so CISA KEV and EPSS are not checked (run setup.sh)" >&2
fi

if [[ ! -d "${CACHE_DIR}" ]]; then
  echo "  cache:    no findings yet (run collect.sh)"
  exit 0
fi

LATEST=$(ls -t "${CACHE_DIR}"/*.json 2>/dev/null | head -1 || true)
if [[ -z "${LATEST}" ]]; then
  echo "  cache:    no findings yet (run collect.sh)"
  exit 0
fi

if [[ "$(uname)" == "Darwin" ]]; then
  MTIME=$(stat -f%m "${LATEST}")
else
  MTIME=$(stat -c%Y "${LATEST}")
fi
NOW=$(date +%s)
AGE_HOURS=$(( (NOW - MTIME) / 3600 ))
AGE_DAYS=$(( AGE_HOURS / 24 ))

if [[ ${AGE_HOURS} -lt 24 ]]; then
  AGE_LABEL="${AGE_HOURS}h ago"
else
  AGE_LABEL="${AGE_DAYS}d ago"
fi

FINDING_COUNT=$(python3 -c "import json; d=json.load(open('${LATEST}')); print(len(d))" 2>/dev/null || echo "?")

if [[ ${AGE_DAYS} -lt 7 ]]; then
  CACHE_STATUS="ready"
else
  CACHE_STATUS="stale"
fi

echo "  cache:    ${CACHE_STATUS} — ${FINDING_COUNT} findings (${AGE_LABEL})"
echo "  latest:   ${LATEST}"
