---
name: evidence-checklist
description: HIPAA Security Rule evidence checklist organized by safeguard category
---

# HIPAA Security Rule Evidence Checklist

Generate a comprehensive evidence request list for HIPAA Security Rule compliance, organized by safeguard category. Suitable for audits, readiness assessments, or OCR desk audit preparation.

> **Never commit evidence artifacts to source control.** Evidence outputs may include real patient information, access logs, and security configurations that contain or reference ePHI. `.gitignore` covers `evidence/` by default so `git add -A` will not sweep it up, but durable storage is your responsibility. Use an encrypted, access-controlled evidence locker with appropriate safeguards per §164.312(a)(2)(iv).

## Usage

```bash
/us-hipaa-security:evidence-checklist [--category=<cat>] [--format=<fmt>] [--audience=<aud>]
```

## Arguments

- `--category`: Safeguard category to include
  - `admin` - Administrative Safeguards (§164.308)
  - `physical` - Physical Safeguards (§164.310)
  - `technical` - Technical Safeguards (§164.312)
  - `org` - Organizational Requirements (§164.314)
  - `policies` - Policies and Documentation (§164.316)
  - Default: All categories
- `--format`: Output format
  - `table` - Markdown table (default)
  - `markdown` - Detailed Markdown list
  - `csv` - Comma-separated values (for spreadsheets)
- `--audience`: Target audience
  - `auditor` - External auditor or OCR (detailed, with CFR references)
  - `internal` - Internal readiness check (simplified)

## Evidence Checklist

### Administrative Safeguards (§164.308)

| Evidence Item | CFR Reference | Required/Addressable | Common Format | Notes/Gotchas |
|---------------|---------------|---------------------|---------------|---------------|
| **Documented risk analysis covering all ePHI systems** | §164.308(a)(1)(ii)(A) | Required | Risk analysis report, updated within last 12 months | Must be organization-wide, not just certain systems. Most common OCR finding. |
| **Written risk management plan with remediation timelines** | §164.308(a)(1)(ii)(B) | Required | Risk management plan document | Must prioritize high/critical risks and assign owners and due dates |
| **Sanction policy for workforce member security violations** | §164.308(a)(1)(ii)(C) | Required | Written policy signed by management | Must specify sanctions for improper access/disclosure of ePHI |
| **Information system activity review logs and reports** | §164.308(a)(1)(ii)(D) | Required | Audit log review reports, quarterly or more frequent | Must demonstrate regular review of access logs and security events |
| **Assigned security official designation documentation** | §164.308(a)(2) | Required | Organizational chart, job description, delegation of authority | Single point of accountability with authority to implement Security Rule |
| **Workforce clearance procedure records** | §164.308(a)(3)(ii)(B) | Addressable | Background check records, clearance forms | If not implemented, document why it's not reasonable/appropriate |
| **Access authorization policies and approval records** | §164.308(a)(4)(ii)(B) | Addressable | Access authorization form, approval workflow | Formal process for granting/reviewing access to ePHI |
| **Access reviews, changes and removals** | §164.308(a)(4)(ii)(C), (a)(3)(ii)(C) | Addressable | Access review records, termination checklist | Removal on the last working day is a frequent gap |
| **Security awareness training records with completion dates** | §164.308(a)(5)(i) | Required | Training completion report, sign-in sheets | All workforce members with ePHI access must be trained upon hire and periodically thereafter |
| **Malware/phishing awareness training materials** | §164.308(a)(5)(ii)(B) | Addressable | Training presentations, phishing simulation reports | If not implemented, document alternative protection mechanisms |
| **Login monitoring procedures and evidence** | §164.308(a)(5)(ii)(C) | Addressable | Login monitoring policy, anomalous login review logs | May be part of broader SIEM/security monitoring program |
| **Password management policy** | §164.308(a)(5)(ii)(D) | Addressable | Password policy document, MFA configuration evidence | If passwords not used, document alternative authentication method |
| **Security incident response procedure documentation** | §164.308(a)(6)(i) | Required | Incident response plan with roles and responsibilities | Must cover detection, response, reporting, and recovery |
| **Security incident log and documented response records** | §164.308(a)(6)(ii) | Required | Incident log, investigation reports | Log all incidents, even those not requiring breach notification |
| **Contingency and disaster recovery plan** | §164.308(a)(7)(i), (ii)(B) | Required | Disaster recovery plan | Must cover restoring lost data |
| **Contingency plan test and revision records** | §164.308(a)(7)(ii)(D) | Addressable | Test report, updated plan | The rule says "periodic"; once a year is common practice |
| **Applications and data criticality analysis** | §164.308(a)(7)(ii)(E) | Addressable | Business impact analysis, recovery priorities | Sets the order of recovery |
| **Data backup procedures and recent backup test results** | §164.308(a)(7)(ii)(A) | Required | Backup policy, backup verification logs | Backups must be tested periodically to ensure restoration capability |
| **Emergency mode operation plan** | §164.308(a)(7)(ii)(C) | Required | Emergency mode procedures | How critical processes that protect ePHI continue during an emergency |
| **Annual or event-triggered security evaluation report** | §164.308(a)(8) | Required | Security evaluation report, gap analysis | Must evaluate technical and non-technical safeguards |
| **Executed BAAs for all relevant vendors and subcontractors** | §164.308(b)(1) | Required | Signed Business Associate Agreements | Include cloud providers, SaaS vendors, billing companies, IT service providers |

### Physical Safeguards (§164.310)

| Evidence Item | CFR Reference | Required/Addressable | Common Format | Notes/Gotchas |
|---------------|---------------|---------------------|---------------|---------------|
| **Facility access control policy and physical access logs** | §164.310(a)(1) | Required | Access control policy, badge access logs | Must restrict unauthorized physical access to ePHI systems |
| **Contingency operations plan for facility emergencies** | §164.310(a)(2)(i) | Addressable | Emergency access procedures | How to access ePHI during facility emergency (fire, flood, etc.) |
| **Facility security plan** | §164.310(a)(2)(ii) | Addressable | Security plan document, security guard procedures | Must address facility access controls |
| **Access control and validation procedures** | §164.310(a)(2)(iii) | Addressable | Visitor log, badge issuance procedures | Visitors must be escorted and access logged |
| **Maintenance records for physical safeguards** | §164.310(a)(2)(iv) | Addressable | Maintenance logs for security systems | Document maintenance of locks, alarms, badge readers |
| **Workstation use policy specifying acceptable ePHI handling** | §164.310(b) | Required | Workstation use policy, signed acknowledgments | Covers acceptable use, locking screens, no eating/drinking near computers |
| **Physical workstation security controls** | §164.310(c) | Required | Screen locks, cable locks, privacy screens, positioning | A standard without specifications, so it always applies |
| **Media disposal and destruction records for drives containing ePHI** | §164.310(d)(2)(i) | Required | Disposal log, certificate of destruction | NIST SP 800-88 is the usual guide for sanitization |
| **Media re-use and sanitization records before reuse** | §164.310(d)(2)(ii) | Required | Sanitization log, sanitization procedure documentation | Must verify no ePHI remains before reusing media |
| **Hardware and media movement/transfer tracking log** | §164.310(d)(2)(iii) | Addressable | Media transfer log, chain of custody form | Track movement of ePHI-containing media between locations |
| **Data backup and storage documentation** | §164.310(d)(2)(iv) | Addressable | Copy made before equipment was moved | An exact, retrievable copy before equipment is moved, when needed |
| **Hardware/electronics disposal records** | §164.310(d)(2)(i) | Required | Equipment disposal log, destruction certificate | Must ensure ePHI cannot be recovered |

### Technical Safeguards (§164.312)

| Evidence Item | CFR Reference | Required/Addressable | Common Format | Notes/Gotchas |
|---------------|---------------|---------------------|---------------|---------------|
| **Unique user ID assignment policy and provisioning evidence** | §164.312(a)(2)(i) | Required | Account management policy, user provisioning logs | No shared accounts allowed for ePHI access |
| **Emergency access procedure documentation** | §164.312(a)(2)(ii) | Required | Emergency access procedures, access logs | How to access ePHI during emergency when normal authentication unavailable |
| **Automatic logoff configuration evidence (or documented alternative)** | §164.312(a)(2)(iii) | Addressable | Session timeout policy, screen lock settings | If not implemented, document why it's not reasonable (e.g., clinical workflow) |
| **Encryption/decryption of ePHI at rest — implementation evidence or documented rationale** | §164.312(a)(2)(iv) | Addressable | Encryption configuration, or documented alternative | Most common addressable spec. If not encrypted, document compensating controls |
| **Audit log configuration and sample audit logs from ePHI systems** | §164.312(b) | Required | Audit log configuration report, sample logs | Must record accesses, disclosures, modifications, deletions |
| **Audit log review procedures and evidence of regular review** | §164.312(b) | Required | Audit review schedule, review sign-off logs | Logs must be reviewed regularly (quarterly or more frequent) |
| **Policies that protect ePHI from improper alteration or destruction** | §164.312(c)(1) | Required | Integrity policy, change permissions | The standard itself always applies |
| **Mechanism to authenticate ePHI** | §164.312(c)(2) | Addressable | Checksum verification, hash validation, digital signatures | Shows that ePHI was not changed without authorization |
| **Authentication mechanism documentation (MFA evidence preferred)** | §164.312(d) | Required | Authentication policy, MFA configuration | Verify identity of persons/entities accessing ePHI |
| **Encryption in transit for ePHI — TLS configuration evidence or documented alternative** | §164.312(e)(2)(ii) | Addressable | TLS configuration, network encryption evidence | All external ePHI transmissions should be encrypted |
| **Integrity controls for ePHI in transit** | §164.312(e)(2)(i) | Addressable | TLS or message authentication configuration | Changes in transit must be detectable |
| **Transmission security measures** | §164.312(e)(1) | Required | Network diagrams, approved transmission channels | Guard against unauthorized access while ePHI is sent |

### Organizational Requirements (§164.314)

| Evidence Item | CFR Reference | Required/Addressable | Common Format | Notes/Gotchas |
|---------------|---------------|---------------------|---------------|---------------|
| **BAA template with required contractual provisions checklist** | §164.314(a)(1) | Required | BAA template document, provisions checklist | Must include all required provisions per §164.314(a)(2)(i) |
| **Executed BAAs for all Business Associates** | §164.314(a)(1) | Required | Signed BAAs, BAA tracking log | Include subcontractor BAAs |
| **BAA subcontractor agreement evidence** | §164.314(a)(2)(iii) | Required | Subcontractor BAAs, BAA amendment notices | BAs must require subcontractors to comply with same restrictions |
| **Group health plan amendment documentation** | §164.314(b)(1) | Required (if applicable) | Plan document amendment | Required only if organization is a group health plan with plan sponsor |
| **Plan terms on safeguards and separation** | §164.314(b)(2)(i), (ii) | Required (if applicable) | Plan document clauses | The sponsor implements safeguards and supports the separation between plan and sponsor |
| **Plan terms on agents** | §164.314(b)(2)(iii) | Required (if applicable) | Plan document clauses, agent agreements | Agents that receive ePHI agree to protect it |
| **Plan terms on incident reports** | §164.314(b)(2)(iv) | Required (if applicable) | Plan document clauses, incident reports to the plan | The sponsor reports security incidents to the plan |

### Policies, Procedures, and Documentation (§164.316)

| Evidence Item | CFR Reference | Required/Addressable | Common Format | Notes/Gotchas |
|---------------|---------------|---------------------|---------------|---------------|
| **Written policies and procedures for Security Rule compliance** | §164.316(a) | Required | Complete set of security policies and procedures | Must be reasonable and appropriate for organization's size and complexity |
| **Policy version history and review/update dates** | §164.316(b)(2)(iii) | Required | Policy version control, review log, approval signatures | Policies must be reviewed and updated periodically |
| **Documentation retention evidence demonstrating 6-year retention** | §164.316(b)(2)(i) | Required | Document retention schedule, archive access logs | Policies must be retained 6 years from creation or last effective date |
| **Security policy documentation for all required implementation specifications** | §164.316(a) | Required | Policy manual covering all applicable safeguards | Must address each required and implemented addressable specification |
| **Documented decisions on addressable specifications** | §164.306(d)(3), §164.316(b)(1)(ii) | Required | Addressable spec assessment documentation | Must document rationale for each addressable spec decision |

## Evidence Collection by Format

### For Auditors (External/OCR)

Provide organized evidence package with:

1. **Cover Letter**: Organization overview, assessment scope, point of contact
2. **Table of Contents**: Evidence index with CFR references
3. **Executive Summary**: Security Rule compliance status, key gaps, remediation timeline
4. **Detailed Evidence Sections**: Grouped by safeguard category
5. **Gap Analysis**: Findings with CFR section, severity, remediation plan
6. **Attachments**: All supporting documentation

### For Internal Readiness

Simplified checklist format:

- [ ] Risk analysis completed and updated
- [ ] All BAAs signed and current
- [ ] Security training current for all staff
- [ ] Access controls implemented (unique IDs, least privilege)
- [ ] Audit logging enabled and reviewed regularly
- [ ] Contingency plan tested in last 12 months
- [ ] Encryption in place, or the reason why it is not reasonable and appropriate documented, with an equivalent alternative if one is
- [ ] Policies reviewed and updated
- [ ] Incident response procedures documented
- [ ] Physical security controls in place

## Automated Evidence Collection

The examples write to `evidence/`. Create it first with `mkdir -p evidence`.

### Cloud Infrastructure Evidence

**AWS - S3 Bucket Encryption Check**:
```bash
# Record the default encryption of each S3 bucket. New buckets are encrypted with
# SSE-S3 (AES256) by default, so the algorithm and the key matter more than yes or no.
out="evidence/hipaa-s3-encryption-$(date +%Y%m%d).csv"
if buckets=$(aws s3api list-buckets --query 'Buckets[].Name' --output text); then
  echo "bucket,algorithm" > "$out"
  printf '%s\n' "$buckets" | tr '\t' '\n' | while read -r bucket; do
    [ -n "$bucket" ] || continue
    algorithm=$(aws s3api get-bucket-encryption --bucket "$bucket" --output text \
      --query 'ServerSideEncryptionConfiguration.Rules[0].ApplyServerSideEncryptionByDefault.SSEAlgorithm' \
      2>/dev/null) || algorithm="COULD NOT READ"
    echo "$bucket,$algorithm" >> "$out"
  done
else
  echo "Could not list the buckets, so there is no new evidence." >&2
fi
```

**AWS - RDS Encryption Check**:
```bash
# Check if RDS databases containing ePHI are encrypted
aws rds describe-db-instances --query 'DBInstances[].[DBInstanceIdentifier,StorageEncrypted]' \
  --output json > evidence/hipaa-rds-encryption-$(date +%Y%m%d).json
```

**AWS - CloudTrail Logging Check**:
```bash
# List multi-region trails, then check that each one is really logging
aws cloudtrail describe-trails --query 'trailList[?IsMultiRegionTrail==`true`]' \
  --output json > evidence/hipaa-cloudtrail-$(date +%Y%m%d).json
aws cloudtrail get-trail-status --name <trail-arn> --query 'IsLogging'
```

### On-Premises Evidence

**Active Directory - User Account Review**:
```powershell
# Export the members of the group that grants access to ePHI systems
Get-ADGroupMember -Identity "ePHI-Access" -Recursive |
  Where-Object objectClass -eq "user" |
  Get-ADUser -Properties LastLogonDate |
  Select-Object Name,Enabled,LastLogonDate |
  Export-Csv -Path "evidence/hipaa-ad-users-$(Get-Date -Format yyyyMMdd).csv" -NoTypeInformation
```

**SQL Server - Audit Log Export**:
```sql
-- Read SQL Server Audit files for the last 90 days. Replace the path with the audit's own.
SELECT event_time, action_id, succeeded, server_principal_name, database_name, object_name
FROM sys.fn_get_audit_file('D:\Audit\*.sqlaudit', DEFAULT, DEFAULT)
WHERE event_time > DATEADD(day, -90, SYSUTCDATETIME())
ORDER BY event_time DESC;
```

## Evidence Retention Requirements

**6-Year Retention** (§164.316(b)(2)):

- Retain from date of creation OR date last in effect (whichever is later)
- Applies to policies and procedures, and to every action, activity or assessment that the rule requires to be documented
- Includes risk analyses, BAAs, incident records, evaluation reports and decisions on addressable specifications
- Must be accessible for OCR reviews

**Recommended Evidence Archive Structure**:
```text
evidence/
└── hipaa-security/
    ├── administrative/
    │   ├── risk-analysis/
    │   ├── training-records/
    │   ├── incident-logs/
    │   └── policies/
    ├── physical/
    │   ├── facility-access-logs/
    │   ├── workstation-security/
    │   └── media-disposal/
    ├── technical/
    │   ├── access-control/
    │   ├── audit-logs/
    │   └── encryption-evidence/
    ├── organizational/
    │   └── baas/
    └── policies/
        ├── security-policies/
        └── procedures/
```

## Examples

```bash
# Generate full evidence checklist (all categories)
/us-hipaa-security:evidence-checklist

# Generate Administrative Safeguards checklist only
/us-hipaa-security:evidence-checklist --category=admin

# Generate checklist in CSV format for spreadsheet import
/us-hipaa-security:evidence-checklist --format=csv

# Generate simplified internal readiness checklist
/us-hipaa-security:evidence-checklist --audience=internal
```

## Related Commands

- `/us-hipaa-security:scope` - Determine entity type and systems in scope first
- `/us-hipaa-security:assess` - Run gap assessment before collecting evidence
- `/engineer:gap-assessment HIPAA` - Direct SCF crosswalk assessment

---

**Applicability**: Covered Entities and Business Associates
**Citation**: 45 CFR Part 164, Subpart C
**Enforcement**: US HHS Office for Civil Rights (OCR)
**Evidence Retention**: 6 years (§164.316(b)(2))
