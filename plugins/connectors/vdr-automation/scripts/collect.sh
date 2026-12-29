#!/usr/bin/env bash
set -euo pipefail
# Config, credentials and findings are for this user only.
umask 077

CACHE_DIR="${HOME}/.cache/claude-grc/findings/vdr-automation"
REPORT_DIR="${HOME}/.cache/claude-grc/evidence/vdr-automation"
CONFIG_FILE="${HOME}/.config/claude-grc/connectors/vdr-automation.yaml"
POAM_FILE=""
BASELINE=""

print_usage() {
  cat <<'USAGE'
Usage: collect.sh --poam <path> [--baseline <low|moderate|high>]

  --poam <path>   Findings workbook (the upstream tool calls it a POA&M).
  --baseline <v>  Passed to the upstream tool. Default: moderate.
                  FedRAMP timeframes depend on Certification Class. Use low
                  for Class B, moderate for Class C, high for Class D. There
                  is no value for Class A; low is the closest.
  -h, --help      Show this help and exit.
USAGE
}

usage() {
  print_usage >&2
  exit 2
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --poam=*) POAM_FILE="${1#*=}" ;;
    --poam) [[ $# -ge 2 ]] || usage; POAM_FILE="${2}"; shift ;;
    --baseline=*) BASELINE="${1#*=}" ;;
    --baseline) [[ $# -ge 2 ]] || usage; BASELINE="${2}"; shift ;;
    -h|--help) print_usage; exit 0 ;;
    *) usage ;;
  esac
  shift
done

if [[ -z "${POAM_FILE}" ]]; then
  usage
fi

if [[ ! -f "${POAM_FILE}" ]]; then
  echo "ERROR: findings workbook not found: ${POAM_FILE}" >&2
  exit 2
fi
# The upstream tool runs from its own folder, so a relative path would not resolve there.
[[ "${POAM_FILE}" == /* ]] || POAM_FILE="${PWD}/${POAM_FILE}"

if [[ ! -f "${CONFIG_FILE}" ]]; then
  echo "ERROR: Not configured. Run setup.sh first." >&2
  exit 2
fi

TOOL_PATH=$(grep 'tool_path:' "${CONFIG_FILE}" | sed 's/tool_path: *"//' | sed 's/"//')
TOOL_DIR=$(dirname "${TOOL_PATH}")
TOOL_PYTHON=$(grep '^python:' "${CONFIG_FILE}" | sed 's/python: *"//' | sed 's/"//' || true)
TOOL_PYTHON="${TOOL_PYTHON:-python3}"
DEFAULT_BASELINE=$(grep '^default_baseline:' "${CONFIG_FILE}" | awk '{print $2}' | tr -d '"' || true)
BASELINE="${BASELINE:-${DEFAULT_BASELINE:-moderate}}"

echo "=== vdr-automation collect ==="
echo "  Workbook: ${POAM_FILE}"
echo "  Baseline: ${BASELINE}"

RUN_ID="vdr-automation-$(date +%s)"
COLLECTED_AT=$(date -u +"%Y-%m-%dT%H:%M:%SZ")
OUTPUT_JSON="${CACHE_DIR}/${RUN_ID}.json"

mkdir -p "${CACHE_DIR}" "${REPORT_DIR}"
# Earlier versions left this folder, and what they wrote in it, open to other users.
chmod 700 "${HOME}/.cache/claude-grc"

# Earlier versions left the upstream report among the findings, where it is not a Finding.
for ext in xlsx json; do
  [[ ! -f "${CACHE_DIR}/vdr_run.${ext}" ]] || mv "${CACHE_DIR}/vdr_run.${ext}" "${REPORT_DIR}/before-${RUN_ID}.${ext}"
done

VDR_OUTPUT="${REPORT_DIR}/${RUN_ID}.xlsx"
VDR_JSON="${REPORT_DIR}/${RUN_ID}.json"
cd "${TOOL_DIR}"
if ! TOOL_OUTPUT=$("${TOOL_PYTHON}" grc_tool.py vdr --poam "${POAM_FILE}" --baseline "${BASELINE}" --output "${VDR_OUTPUT}" 2>&1); then
  echo "${TOOL_OUTPUT}" >&2
  echo "ERROR: the upstream tool failed, so no findings were written." >&2
  exit 1
fi
echo "${TOOL_OUTPUT}"

# When a lookup fails, the report still says "not in KEV" and only this output tells the difference.
KEV_CHECKED=1
if [[ "${TOOL_OUTPUT}" == *"CISA KEV unavailable"* ]]; then
  KEV_CHECKED=0
  echo "WARNING: the CISA KEV catalog was not read, so known exploited vulnerabilities are not marked and severities may be too low. Check network access, or run setup.sh again to install the requests package." >&2
fi

if [[ ! -f "${VDR_JSON}" ]]; then
  echo "ERROR: VDR JSON not generated." >&2
  exit 2
fi

"${TOOL_PYTHON}" - <<PYEOF
import json, sys, uuid
from datetime import datetime, timezone

with open("${VDR_JSON}") as f:
    vdr = json.load(f)

findings = []
run_id = "${RUN_ID}"
collected_at = "${COLLECTED_AT}"
kev_checked = "${KEV_CHECKED}" == "1"

n_to_severity = {"N5": "critical", "N4": "high", "N3": "medium", "N2": "low", "N1": "info", "N0": "info"}

# Empty workbook cells arrive as null, which the finding schema does not accept.
def text(v, key, default=""):
    return str(v.get(key) or default)

for v in vdr.get("active_vulnerabilities", []):
    sev = n_to_severity.get(v.get("adverse_impact", "N2"), "medium")
    cve = text(v, "cve")
    name = text(v, "weakness_name", "Unnamed vulnerability")
    kev = v.get("cisa_kev", False) if kev_checked else "not checked"
    epss = v.get("epss_score", "")
    remediation_text = text(v, "supplementary_risk", f"Remediate {name}.")
    if kev is True:
        remediation_text = f"[CISA KEV] {remediation_text}"
    if epss:
        remediation_text = f"EPSS: {epss}. {remediation_text}"

    finding = {
        "schema_version": "1.0.0",
        "source": "vdr-automation",
        "source_version": "1.0.0",
        "run_id": run_id,
        "collected_at": collected_at,
        "resource": {
            "type": "cloud_workload",
            "id": text(v, "asset_identifier", "unknown"),
        },
        "evaluations": [
            {
                "control_framework": "NIST-800-53-r5",
                "control_id": "SI-2",
                "status": "fail",
                "severity": sev,
                "message": f"{name} — CVE: {cve}" if cve else name,
                "remediation": {
                    "summary": remediation_text,
                },
                "assessed_at": collected_at,
            }
        ],
        "findings": [
            {
                "id": text(v, "tracking_id", "untracked"),
                "title": name,
                "severity": sev,
                "description": f"CVE: {cve}. CISA KEV: {kev}. EPSS: {epss or 'not available'}. Adverse Impact: {v.get('adverse_impact')}. IRV: {v.get('internet_reachability')}. LEV: {v.get('likely_exploitability')}.",
                "related_control_ids": ["SI-2", "RA-5"],
                "related_resource_ids": [text(v, "asset_identifier", "unknown")],
            }
        ],
    }
    findings.append(finding)

for v in vdr.get("accepted_vulnerabilities", []):
    sev = n_to_severity.get(v.get("adverse_impact", "N2"), "medium")
    name = text(v, "weakness_name", "Unnamed vulnerability")
    rationale = text(v, "acceptance_rationale", "Accepted vulnerability.")
    finding = {
        "schema_version": "1.0.0",
        "source": "vdr-automation",
        "source_version": "1.0.0",
        "run_id": run_id,
        "collected_at": collected_at,
        "resource": {
            "type": "cloud_workload",
            "id": text(v, "asset_identifier", "unknown"),
        },
        "evaluations": [
            {
                "control_framework": "NIST-800-53-r5",
                "control_id": "SI-2",
                "status": "skipped",
                "severity": sev,
                "message": rationale,
                "assessed_at": collected_at,
            }
        ],
        "findings": [
            {
                "id": text(v, "tracking_id", "untracked"),
                "title": name,
                "severity": sev,
                "description": rationale,
                "related_control_ids": ["SI-2"],
                "related_resource_ids": [text(v, "asset_identifier", "unknown")],
            }
        ],
    }
    findings.append(finding)

with open("${OUTPUT_JSON}", "w") as f:
    json.dump(findings, f, indent=2)

print(f"  Findings written: {len(findings)}")
print(f"  Output: ${OUTPUT_JSON}")
PYEOF

echo ""
echo "Collect complete. Run status.sh to verify."
