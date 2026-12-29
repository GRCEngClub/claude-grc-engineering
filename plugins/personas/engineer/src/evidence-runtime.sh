# Shared helpers, copied into every generated evidence script.
#
# Every check ends in one of these states, and the report says which:
#   output            the command ran and returned data
#   NONE FOUND        the command ran and there was nothing to return or to check
#   NOT CONFIGURED    the cloud answered that this setting or feature is absent
#   INCOMPLETE        a cloud command failed, so the evidence is not reliable
#   SKIPPED           a value only you know was not set

WORK=$(mktemp -d "${TMPDIR:-/tmp}/evidence.XXXXXX") || exit 2
trap 'rm -rf "$WORK"' EXIT
checks=0
incomplete=0
skipped=0

# Answers that mean "this is not set up", not "the command failed".
NOT_CONFIGURED='NoSuch(BucketPolicy|LifecycleConfiguration|PublicAccessBlockConfiguration|TagSet|Entity|RemediationConfigurationException)|(ReplicationConfiguration|ServerSideEncryptionConfiguration|ObjectLockConfiguration)NotFoundError|(ScanNotFound|RepositoryPolicyNotFound|ResourceNotFound|UnsupportedOperation)Exception|ManagementPolicyNotFound|Azure Disk Encryption is not enabled|Error from server \(NotFound\)|the server doesn.t have a resource type|\(InvalidDocument\)'

# Run a cloud CLI and record a failure even when it happens inside a pipe,
# a loop or a subshell, where the exit status would otherwise be lost.
cloud_cli() {
  local errors status
  errors=$(mktemp "$WORK/stderr.XXXXXX")
  command "$@" 2> "$errors" < /dev/null
  status=$?
  if [ "$status" -ne 0 ] && grep -Eq "$NOT_CONFIGURED" "$errors"; then
    grep -Eo "$NOT_CONFIGURED" "$errors" | head -n 1 >> "$WORK/not_configured"
  else
    cat "$errors" >&2
    # Exit status 141 and "Broken pipe" mean the reader, such as head, had enough.
    if [ "$status" -ne 0 ] && [ "$status" -ne 141 ] && ! grep -q 'Broken pipe' "$errors"; then
      printf '%s failed with exit status %s: %s\n' "$1 ${2:-} ${3:-}" "$status" "$(error_line "$errors")" >> "$WORK/failures"
    fi
  fi
  rm -f "$errors"
  return "$status"
}

error_line() {
  { grep -i -m 1 'error' "$1" || grep -m 1 '[^[:space:]]' "$1" || echo 'no error message'; } | cut -c 1-300
}

aws() { cloud_cli aws "$@"; }
az() { cloud_cli az "$@"; }
gcloud() { cloud_cli gcloud "$@"; }
bq() { cloud_cli bq "$@"; }
kubectl() { cloud_cli kubectl "$@"; }
helm() { cloud_cli helm "$@"; }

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
      account=$(command aws sts get-caller-identity --query '[Account,Arn]' --output text) || stop "Sign in to AWS first, for example with: aws configure sso"
      region=${AWS_REGION:-${AWS_DEFAULT_REGION:-$(command aws configure get region)}}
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
run_once() {
  local status
  : > "$WORK/failures"
  : > "$WORK/not_configured"
  ( check ) < /dev/null > "$WORK/output"
  status=$?
  cat "$WORK/output"
  if [ "$status" -eq 126 ] || [ "$status" -eq 127 ]; then
    echo "a program this check needs is missing" >> "$WORK/failures"
  fi
  if [ -s "$WORK/failures" ]; then
    failed=1
    sed 's/^/INCOMPLETE: /' "$WORK/failures"
  elif [ -s "$WORK/not_configured" ]; then
    sort -u "$WORK/not_configured" | sed 's/^/NOT CONFIGURED: /'
  elif ! grep -q '[^[:space:]]' "$WORK/output"; then
    echo "NONE FOUND: the command returned nothing"
  fi
}

# run_check DESCRIPTION NEEDS INPUT LABEL VARIABLE...
#   NEEDS     names of variables the user must set, or ''
#   INPUT     run the check once for every row that list_INPUT prints, or ''
#   LABEL     what those rows are, for the report
#   VARIABLE  the variables that receive the columns of a row
run_check() {
  local description=$1 needs=$2 input=$3 label=$4 name failed=0 rows
  shift 4
  checks=$((checks + 1))
  echo ">> $description"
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
