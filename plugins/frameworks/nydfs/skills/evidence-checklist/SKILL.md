---
name: evidence-checklist
description: Evidence checklist for 23 NYCRR Part 500 by section and entity type, with commands for multi-factor authentication evidence
---

# NYDFS Evidence Checklist

Lists the evidence that supports the annual filing and a DFS examination, by section of 23 NYCRR Part 500.

> **Never commit evidence to source control.** It contains usernames, credential reports and lists of privileged accounts. Add the output folder to your own `.gitignore`, and store evidence encrypted, with restricted access.

## Usage

```bash
/nydfs:evidence-checklist [section] [--entity-type class-a|standard|limited-exemption] [--export markdown|csv|json]
```

## Arguments

- **Section** (optional, first argument): a section such as `500.12`, or a topic such as `MFA` or `risk assessment`. Defaults to all sections that apply.
- `--entity-type` (optional): defaults to `standard`. `/nydfs:assess` explains the types. There is no "Class B".
- `--export` (optional): defaults to `markdown`.

## Output

One row per item: section, evidence, period it must cover, owner, where it is stored, and status (evidenced, partly evidenced, no evidence, not applicable with the reason).

## Retention

| Records | Keep for | Source |
|---|---|---|
| Records that reconstruct material financial transactions | **5 years** | 500.6(a)(1) and (b) |
| Audit trails that detect and respond to cybersecurity events | **3 years** | 500.6(a)(2) and (b) |
| Everything that supports the annual certification or acknowledgment | **5 years** | 500.17(b)(3) |

An audit trail that also supports the annual filing falls under the longer period.

The regulation sets no other retention period for evidence. 500.13(b) works the other way: it requires disposal of personal and health information that is no longer needed. Do not keep customer data as "evidence" longer than necessary.

## Checklist by section

"LE" marks sections that also apply to a limited exemption under 500.19(a). "A" marks duties of Class A companies only.

### Scope

- Licenses held, and the figures behind the entity type: headcount, revenue and assets, with affiliates (LE)
- Notice of Exemption and its receipt number, if exempt (LE)

### 500.2 and 500.3: program and policy

- Program description, mapped to the risk assessment (LE)
- If an affiliate's program is adopted: which parts, and why they meet the regulation (LE)
- Policies for the 15 areas in 500.3 as applicable, with approval by a senior officer or the senior governing body within the last 12 months (LE)
- Procedures that implement each policy (LE)
- Independent audit plan and reports, with the auditor's independence explained (A)

### 500.4: governance

- CISO designation and qualifications
- For an outsourced CISO: contract, and the senior member who oversees the provider
- Annual written CISO report and the minutes that show it was discussed
- Reports on material issues during the year
- Evidence of oversight by the senior governing body, including the decision on resources

### 500.5: vulnerability management

- Penetration test reports, from inside and outside, dated within the year
- Scan schedule with the risk reason, coverage and results
- Manual review of systems that scans miss
- Remediation records. See `/nydfs:pentest-plan`

### 500.6: audit trail

- Proof that material financial transactions can be reconstructed
- Log sources used to detect and respond to events
- Retention settings: five years for the transaction records, three for the audit trails

### 500.7: access

- Access rules by role, and the list of privileged accounts (LE)
- Access review at least annually, with removals (LE)
- Departures against the date access ended (LE)
- Remote-control protocols disabled or secured (LE)
- Password policy that meets industry standards (LE)
- Privileged access management solution, monitoring of privileged activity, and automated blocking of common passwords (A)

### 500.8: application security

- Secure development procedures and proof of use
- Evaluation of externally developed applications
- Annual review by the CISO or a qualified designee

### 500.9: risk assessment

- Written method with criteria (LE)
- Risk assessment reviewed within the last 12 months, and after material changes (LE)
- Risk register that links each risk to a control, a compensating control or an acceptance (LE)

### 500.10 and 500.14(a)(3): people

- Qualifications and training of cybersecurity staff
- Awareness training for all personnel within the last 12 months, including social engineering, based on the risk assessment (LE)

### 500.11: third parties

- Policy with minimum practices, due diligence and periodic assessment (LE)
- Provider list with risk rating and access to nonpublic information (LE)
- Assessments and contract terms on access and MFA, encryption, event notice, and representations (LE)

### 500.12: multi-factor authentication

- MFA coverage: every individual, every information system. For LE: remote access, third-party applications with nonpublic information, and privileged accounts
- Service accounts, with proof that interactive login is not possible (LE)
- Compensating controls: written CISO approval that they are reasonably equivalent to MFA or more secure, and review within the last 12 months
- Methods in use. See the notes under the commands below

### 500.13: assets and data

- Inventory with owner, location, classification or sensitivity, support expiry and recovery time objective, plus how often it is updated and checked (LE)
- Disposal procedure and records (LE)

### 500.14(a)(1), (a)(2) and (b): monitoring

- Monitoring of authorized users' activity
- Malicious code controls, including web and email filtering
- Endpoint detection and response, and centralized logging with alerts, or the CISO's written approval of an alternative (A)

### 500.15: encryption

- Encryption policy that meets industry standards
- Coverage at rest, and in transit over external networks
- Compensating controls at rest: why encryption is infeasible, written CISO approval, and the annual review of both the feasibility of encryption and the effectiveness of the controls

### 500.16: incident response and continuity

- Incident response plan with the nine required topics, including recovery from backups and root cause analysis
- Business continuity and disaster recovery plan with the six required topics
- Distribution to the employees who need the plans, also during an event, and their training
- Tests of both plans within the last 12 months with critical staff and management, and the changes made
- Restore test of critical data and systems within the last 12 months
- Protection of backups against alteration and deletion

### 500.17: notices

- Incident log with the time each incident was **determined**, the decision whether to notify, and the reason (LE)
- Notices sent to DFS, with receipt numbers and later updates (LE)
- Extortion payments: the 24-hour notice and the 30-day description (LE)
- Last filing, its receipt number and the supporting file (LE)

## What connectors can collect

- `okta-inspector`: MFA policy, administrators, inactive accounts
- `aws-inspector`, `azure-inspector`, `gcp-inspector`: account and access settings, encryption, logging, public access to storage
- `tenable-inspector`, `wiz-inspector`: vulnerabilities and scan coverage
- `crowdstrike-inspector`: endpoint detection and response
- `testssl-inspector`: encryption in transit
- `splunk-inspector`, `datadog-inspector`: monitoring

```bash
/okta-inspector:collect
/aws-inspector:collect
/engineer:gap-assessment "NYDFS" --sources=okta-inspector,aws-inspector
```

Everything else is documentary. List it for an owner instead of marking it as failed.

## Worked example: 500.12 evidence

Run these with read-only credentials. An empty file must mean "nothing found", never "the command failed", so failures go to `INCOMPLETE.txt`. If that file has any lines afterwards, fix the cause and run the step again.

### AWS

```bash
umask 077
OUT="evidence/nydfs-500.12/$(date +%Y-%m-%d)"
mkdir -p "$OUT"
: > "$OUT/INCOMPLETE.txt"
incomplete() { echo "INCOMPLETE: $*" | tee -a "$OUT/INCOMPLETE.txt" >&2; }

# IAM users. The report is generated in the background, so wait up to a minute.
state=
for attempt in $(seq 30); do
  state=$(aws iam generate-credential-report --query State --output text) || break
  [ "$state" = COMPLETE ] && break
  sleep 2
done
if [ "$state" = COMPLETE ] && report=$(aws iam get-credential-report --query Content --output text); then
  printf '%s' "$report" | base64 -d > "$OUT/iam-credential-report.csv"
  # Users with a console password and no MFA device
  awk -F, 'NR > 1 && \$4 == "true" && \$8 == "false" {print \$1}' \
    "$OUT/iam-credential-report.csv" > "$OUT/iam-users-without-mfa.txt"
else
  incomplete "IAM credential report"
fi

# Root user: 1 means that MFA is on
if root=$(aws iam get-account-summary --query SummaryMap.AccountMFAEnabled --output text); then
  echo "$root" > "$OUT/root-mfa.txt"
else
  incomplete "root user MFA"
fi

# IAM users who signed in to the console without MFA in the last 90 days, one file per region.
# List every region where people sign in.
for region in us-east-1 us-east-2; do
  if events=$(aws cloudtrail lookup-events --region "$region" \
    --lookup-attributes AttributeKey=EventName,AttributeValue=ConsoleLogin --output json); then
    printf '%s' "$events" | jq -c '.Events[].CloudTrailEvent | fromjson
      | select(.userIdentity.type == "IAMUser")
      | select(.responseElements.ConsoleLogin == "Success" and .additionalEventData.MFAUsed == "No")
      | {time: .eventTime, user: .userIdentity.arn, ip: .sourceIPAddress}' \
      > "$OUT/console-logins-without-mfa-$region.jsonl" || incomplete "console sign-ins in $region"
  else
    incomplete "console sign-ins in $region"
  fi
done
```

- The credential report covers IAM users only. People who sign in through an identity provider need evidence from that provider: CloudTrail does not see its MFA.
- Access keys are not covered by console MFA. List them separately.

### Microsoft Entra ID

```bash
umask 077
OUT="evidence/nydfs-500.12/$(date +%Y-%m-%d)"
mkdir -p "$OUT"

# Registered methods per user. Needs a role that can read reports, and a Premium license.
if details=$(az rest --method get \
  --url 'https://graph.microsoft.com/v1.0/reports/authenticationMethods/userRegistrationDetails'); then
  printf '%s\n' "$details" > "$OUT/entra-mfa-registration.json"
else
  echo "INCOMPLETE: Entra registration details" | tee -a "$OUT/INCOMPLETE.txt" >&2
fi
```

- Large tenants return pages: repeat with the `@odata.nextLink` address until there is none.
- Registration is not enforcement. Also export the Conditional Access policies, with their exclusions, and a sample of sign-in logs.

### Judging the result

- Two factors must come from **different** categories. A password and a PIN are one category.
- DFS does not accept these as a factor by themselves: a "remember this device" cookie, single sign-on without MFA at the identity provider, a device identifier without cryptographic proof of possession, or an exportable software certificate.
- Push approval is allowed. DFS recommends number matching, login details in the prompt, and a limit on retries.
- MFA at the single sign-on login is enough, if nobody can get around it with a direct or legacy login.
- Cloud email and document storage are included.

Source: [DFS FAQ](https://www.dfs.ny.gov/cybersecurity/faqs).

## Examples

```bash
/nydfs:evidence-checklist
/nydfs:evidence-checklist 500.12 --entity-type class-a
/nydfs:evidence-checklist "risk assessment" --entity-type limited-exemption --export csv
```
