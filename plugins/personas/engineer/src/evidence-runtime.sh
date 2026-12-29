# Shared helpers, copied into every generated evidence script.
#
# Every check ends in one of these states, and the report says which:
#   output            the command ran and returned data
#   NONE FOUND        the command ran and there was nothing to return or to check
#   NOT CONFIGURED    the cloud answered that this setting or feature is absent
#   INCOMPLETE        a command failed or read only part of a list, so the evidence is not reliable
#   SKIPPED           a value only you know was not set
#
# BY HAND marks evidence that no command can read, and says how to get it.

WORK=$(mktemp -d "${TMPDIR:-/tmp}/evidence.XXXXXX") || exit 2
trap 'rm -rf "$WORK"' EXIT
checks=0
incomplete=0
skipped=0

# Answers that mean "this is not set up", not "the command failed".
NOT_CONFIGURED='NoSuch(BucketPolicy|LifecycleConfiguration|PublicAccessBlockConfiguration|TagSet|Entity|RemediationConfigurationException)|(ReplicationConfiguration|ServerSideEncryptionConfiguration|ObjectLockConfiguration)NotFoundError|(ScanNotFound|RepositoryPolicyNotFound|ResourceNotFound)Exception|ManagementPolicyNotFound|Azure Disk Encryption is not enabled|Error from server \(NotFound\)|the server doesn.t have a resource type|of type .Guest Attribute. was not found|\(InvalidDocument\)'

# A list that has more pages names the next one at the top level of its JSON.
NEXT_PAGE='^ {2,4}"(NextToken|nextToken|NextMarker|NextPageToken|continuationToken)": "[^"]'

# record_failures LABEL PROGRAM ARGUMENT...
# Run a program and record a failure even when it happens inside a pipe, a loop
# or a subshell, where the exit status would otherwise be lost.
record_failures() {
  local label=$1 errors status
  shift
  errors=$(mktemp "$WORK/stderr.XXXXXX")
  command "$@" 2> "$errors"
  status=$?
  if [ "$status" -ne 0 ] && grep -Eq "$NOT_CONFIGURED" "$errors"; then
    grep -Eo "$NOT_CONFIGURED" "$errors" | head -n 1 >> "$WORK/not_configured"
  else
    cat "$errors" >&2
    # Exit status 141 and "Broken pipe" mean the reader, such as head, had enough.
    if [ "$status" -ne 0 ] && [ "$status" -ne 141 ] && ! grep -q 'Broken pipe' "$errors"; then
      printf '%s failed with exit status %s: %s\n' "$label" "$status" "$(error_line "$errors")" >> "$WORK/failures"
    fi
  fi
  rm -f "$errors"
  return "$status"
}

error_line() {
  { grep -i -m 1 'error' "$1" || grep -m 1 '[^[:space:]]' "$1" || echo 'no error message'; } | cut -c 1-300
}

cloud_cli() { record_failures "$1 ${2:-} ${3:-}" "$@" < /dev/null; }
aws() { cloud_cli aws "$@"; }
az() { cloud_cli az "$@"; }
gcloud() { cloud_cli gcloud "$@"; }
bq() { cloud_cli bq "$@"; }
kubectl() { cloud_cli kubectl "$@"; }
helm() { cloud_cli helm "$@"; }

# These read the answer of a cloud CLI, so they keep their input.
jq() { record_failures jq jq "$@"; }
base64() { record_failures base64 base64 "$@"; }

# Print the date N days ago as YYYY-MM-DD, with GNU or BSD date.
days_ago() {
  date -u -d "$1 days ago" +%Y-%m-%d 2> /dev/null || date -u -v-"$1"d +%Y-%m-%d
}

# Put the given columns in front of every line read, separated by tabs.
prefix() {
  local columns='' column line
  for column in "$@"; do columns="$columns$column"$'\t'; done
  while IFS= read -r line; do printf '%s%s\n' "$columns" "$line"; done
}

# graph_list URL QUERY
# Print every row of a Microsoft Graph list, one JSON value per line. `az rest`
# reads one page. QUERY is the JMESPath query for a page, such as 'value[].id'.
graph_list() {
  local url=$1 page
  while [ -n "$url" ]; do
    page=$(az rest --method GET --uri "$url" --query "{rows: $2, next: \"@odata.nextLink\"}" --output json) || return
    printf '%s\n' "$page" | jq -c '(.rows // [])[]' || return
    url=$(printf '%s\n' "$page" | jq -r '.next // empty') || return
  done
}

# resource_graph QUERY
# Print every row that an Azure Resource Graph query finds in this subscription,
# one JSON object per line. Azure returns only the first page of a query that
# does not project `id`.
resource_graph() {
  local subscription page token='' rows=0 count total
  subscription=$(az account show --query id --output tsv) || return
  while :; do
    page=$(az graph query -q "$1" --subscriptions "$subscription" --first 1000 ${token:+--skip-token "$token"} --output json) || return
    printf '%s\n' "$page" | jq -c '(.data // [])[]' || return
    page=$(printf '%s\n' "$page" | jq -r '"\(.data // [] | length) \(.total_records // 0) \(.skip_token // "")"') || return
    IFS=' ' read -r count total token <<< "$page"
    rows=$((rows + count))
    [ -n "$token" ] || break
  done
  if [ "$rows" -lt "$total" ]; then
    echo "the query returned $rows of $total rows" >> "$WORK/failures"
  fi
}

# object_tags BUCKET COUNT
# Print the tags of the first COUNT objects in a bucket.
object_tags() {
  local key tags
  aws s3api list-objects-v2 --bucket "$1" --max-items "$2" --query 'Contents[].Key' --output json | jq -r '.[]?' |
    while IFS= read -r key; do
      tags=$(aws s3api get-object-tagging --bucket "$1" --key "$key" --query 'TagSet[].[Key,Value]' --output text) || continue
      if [ -n "$tags" ]; then
        printf '%s\n' "$tags" | prefix "$key"
      else
        printf '%s\tNO TAGS\n' "$key"
      fi
    done
}

# Print the IAM credential report as CSV. AWS builds it in the background.
credential_report() {
  local state tries=0
  while [ "$tries" -lt 30 ]; do
    state=$(aws iam generate-credential-report --query State --output text) || return
    [ "$state" != COMPLETE ] || break
    tries=$((tries + 1))
    sleep 2
  done
  aws iam get-credential-report --query Content --output text | base64 --decode
}

# Print the Compute Engine metadata in the JSON on standard input. Only values
# of settings are shown, because scripts and other values can hold secrets.
metadata_items() {
  jq -c '(.metadata // .commonInstanceMetadata).items[]? | if .key | test("^((enable|disable|block|serial-port|google)-|VmDnsSetting$)") then {key, value} else {key, value: "not shown"} end'
}

# Stop when a program the script calls is not installed.
require_programs() {
  local program missing=''
  for program in "$@"; do
    type -P "$program" > /dev/null || missing="$missing $program"
  done
  if [ -n "$missing" ]; then
    stop "Install these programs first:$missing"
  fi
}

# Say which account the evidence comes from, and stop when the CLI cannot reach it.
show_scope() {
  local account region project
  case $1 in
    aws)
      region=${AWS_REGION:-${AWS_DEFAULT_REGION:-$(command aws configure get region)}}
      # Version 1 of the AWS CLI reads only AWS_DEFAULT_REGION, and version 2 prefers AWS_REGION.
      [ -z "$region" ] || export AWS_REGION="$region" AWS_DEFAULT_REGION="$region"
      account=$(command aws sts get-caller-identity --query '[Account,Arn]' --output text) || stop "Sign in to AWS first, for example with: aws configure sso"
      [ -n "$region" ] || stop "Set AWS_REGION to the Region you want evidence from"
      echo "AWS account and identity: $account"
      echo "Region: $region. Run the script again for each other Region you use."
      ;;
    azure)
      account=$(command az account show --query '[name,id,user.name]' --output tsv) || stop "Sign in to Azure first with: az login"
      echo "Azure subscription and identity: $account" | tr '\n' ' '
      echo ""
      echo "Run the script again for each other subscription you use."
      ;;
    gcp)
      project=$(command gcloud config get-value project 2> /dev/null)
      [ -n "$project" ] || stop "Choose a project first with: gcloud config set project PROJECT_ID"
      account=$(command gcloud projects describe "$project" --format='value(projectId,projectNumber)') || stop "Sign in to Google Cloud first with: gcloud auth login"
      echo "Google Cloud project: $account"
      echo "Identity: $(command gcloud config get-value account 2> /dev/null)"
      echo "Run the script again for each other project you use."
      ;;
    kubernetes)
      command kubectl get --raw /version > /dev/null || stop "Connect kubectl to a cluster first"
      echo "Kubernetes context: $(command kubectl config current-context)"
      ;;
  esac
}

stop() {
  echo "$1" >&2
  exit 2
}

# Run the current `check` function once and print its output and its state.
# Reads `limit` and `needs` of run_check, and sets its `failed`.
run_once() {
  local status
  : > "$WORK/failures"
  : > "$WORK/not_configured"
  ( check ) < /dev/null > "$WORK/output"
  status=$?
  cat "$WORK/output"
  if [ "$status" -eq 126 ] || [ "$status" -eq 127 ]; then
    echo "a program this check needs is missing" >> "$WORK/failures"
  elif [ "$status" -ge 2 ] && [ "$status" -ne 141 ] && [ ! -s "$WORK/failures" ] && [ ! -s "$WORK/not_configured" ]; then
    # grep exits with 1 when nothing matches, so 1 is not a failure.
    echo "the check failed with exit status $status" >> "$WORK/failures"
  fi
  if [ -z "$limit" ] && grep -Eq "$NEXT_PAGE" "$WORK/output"; then
    echo "the list has more pages, which this command does not read" >> "$WORK/failures"
  fi
  if [ -s "$WORK/failures" ]; then
    failed=1
    sed 's/^/INCOMPLETE: /' "$WORK/failures"
  elif [ -s "$WORK/not_configured" ] && [ -n "$needs" ]; then
    # What the user named does not exist, so nothing was checked.
    failed=1
    sort -u "$WORK/not_configured" | sed "s/^/INCOMPLETE: check the value of $needs: /"
  elif [ -s "$WORK/not_configured" ]; then
    sort -u "$WORK/not_configured" | sed 's/^/NOT CONFIGURED: /'
  elif ! grep -q '[^[:space:]]' "$WORK/output"; then
    echo "NONE FOUND: the command returned nothing"
  fi
}

# run_check DESCRIPTION LIMIT NEEDS INPUT LABEL VARIABLE...
#   LIMIT     how many results the command stops after, or ''
#   NEEDS     names of variables the user must set, or ''
#   INPUT     run the check once for every row that list_INPUT prints, or ''
#   LABEL     what those rows are, for the report
#   VARIABLE  the variables that receive the columns of a row
run_check() {
  local description=$1 limit=$2 needs=$3 input=$4 label=$5 name failed=0 rows
  shift 5
  checks=$((checks + 1))
  echo ">> $description"
  [ -z "$limit" ] || echo "   Result limit: $limit. There can be more."
  for name in $needs; do
    if [ -z "${!name:-}" ]; then
      skipped=$((skipped + 1))
      echo "SKIPPED: set $name and run this script again"
      echo ""
      return
    fi
  done

  if [ -z "$input" ]; then
    run_once
  else
    rows="$WORK/rows.$input"
    if [ ! -f "$rows" ]; then
      : > "$WORK/failures"
      # The AWS CLI prints None for a list that is absent from its answer.
      "list_$input" < /dev/null | grep -Ev '^(None)?$' > "$rows"
      cp "$WORK/failures" "$rows.failures"
    fi
    if [ -s "$rows.failures" ]; then
      failed=1
      echo "INCOMPLETE: could not list all $label"
      sed 's/^/INCOMPLETE: /' "$rows.failures"
    elif [ ! -s "$rows" ]; then
      echo "NONE FOUND: there are no $label to check"
    fi
    while IFS=$'\t' read -r "$@" <&3; do
      for name in "$@"; do printf -- '-- %s: %s\n' "$name" "${!name}"; done
      run_once
    done 3< "$rows"
  fi

  incomplete=$((incomplete + failed))
  echo ""
}

# Print the totals. Exit 1 when any evidence is missing because of a failure.
finish() {
  echo "============================================"
  echo "Evidence collection finished: $checks checks, $incomplete incomplete, $skipped skipped"
  echo "============================================"
  if [ "$incomplete" -gt 0 ]; then
    echo "Fix the INCOMPLETE checks and run this script again before you use this as evidence."
    exit 1
  fi
}
