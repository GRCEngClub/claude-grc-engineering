---
name: evidence-checklist
description: ISMAP evidence checklist for the registration documents, the governance, management and control criteria, and the duties after registration
---

# ISMAP Evidence Checklist

Lists what a cloud service provider needs for an ISMAP audit and application: the application documents, the evidence behind each group of criteria, and the records to keep after registration.

Section numbers refer to the ISMAP Cloud Service Registration Rules in their April 2022 revision. Confirm forms and time limits on the [ISMAP portal](https://www.ismap.go.jp/).

## Usage

```bash
/ismap:evidence-checklist [--part=<part>]
```

## Arguments

- `--part` (optional): `application`, `governance`, `management`, `controls` or `upkeep`. Defaults to all.

## Output

A Markdown checklist grouped by part. For each item: the reference, the evidence, the period it has to cover, and whether a connector can collect it or an owner has to supply it.

## Application documents

- **Statement** (Form 1) with its annex: the service, its scope, and the controls that apply. A reason for every control objective left out and for **every** detailed control not selected, one by one, not per group. Controls marked `.B` or `.PB` apply in principle, so leaving one out needs the strongest reason (3.1).
- **Management confirmation** (Form 2), signed by the responsible executive (3.1).
- **Audit report** from a registered audit institution, dated within 3 months after the end of the audit period (3.2).
- **Improvement plan** for every finding, and proof of correction (3.3).
- **Extra information** (3.4): capital ties and officers, foreign law risk, governing law and jurisdiction, acceptance of penetration tests and vulnerability assessments.
- **Sworn declaration** (3.5).
- **Application form** (Form 3) with the company registry certificate or corporate number (4.1).
- **Japanese versions.** The annex to the statement may be in English (3.9).

## Governance criteria

All of them must be implemented.

- Security strategy or policy approved by the governing body
- Minutes that show the governing body directs, monitors and evaluates information security
- Reports to the governing body, and the decisions that followed
- Independent reviews of security governance

## Management criteria

All of them must be implemented. They follow the management system clauses of ISO/IEC 27001, so documents from a certified management system can be reused if they cover the service in scope.

- Scope, context and interested parties, with government customers among them
- Risk assessment method, risk register, risk treatment plan and acceptance by risk owners
- Objectives, resources, competence and awareness records
- Internal audit program and reports, management review records
- Nonconformities and corrective actions

## Control criteria

Every control objective applies unless there is a reasonable explanation why it cannot. Collect evidence that a control **worked throughout the audit period**, not one screenshot from the end of it.

| Chapter | Evidence |
|---|---|
| 5 Policies | Approved policies, review dates |
| 6 Organization | Roles, segregation of duties, contacts with authorities, division of responsibility with cloud customers |
| 7 People | Screening, terms of employment, training records, incident drills |
| 8 Assets | Inventory, classification, media handling, erasure of customer data including cryptographic erasure |
| 9 Access control | Joiner, mover and leaver records, privileged access, MFA, access reviews, separation of tenants |
| 10 Cryptography | Encryption at rest and in transit, key management, information for customers about the cryptography used |
| 11 Physical | Data center controls, or the provider's report if a cloud service is used underneath |
| 12 Operations | Change records, capacity, malware protection, backups and restore tests, logs, clock synchronization, patches |
| 13 Communications | Network separation, protection against external attacks, sender authentication for email |
| 14 Development | Secure development rules, tests, separation of environments |
| 15 Suppliers | Supplier contracts, reviews, the underlying cloud service |
| 16 Incidents | Incident records, notices to customers, checks whether other systems have the same problem |
| 17 Continuity | Continuity plans, tests, redundancy |
| 18 Compliance | Legal register, protection of records and personal data, independent reviews |

## After registration

- Calendar with audit periods that follow each other without a gap (3.13)
- Incident reports (Form 7), and the criteria for deciding that an incident has to be reported
- Notices of major control changes (Form 8) and changes to the listed information (Form 9)
- Answers to monitoring requests

## What connectors can collect

- Accounts, MFA, privileged access: `okta-inspector`, `aws-inspector`, `azure-inspector`, `gcp-inspector` (chapter 9)
- Encryption, whether logging is configured, and public access to storage: the cloud inspectors (chapters 10, 12 and 13). They do not check backups, log retention or network rules
- Settings for required reviews, status checks, code scanning, secret scanning and vulnerability alerts: `github-inspector` (chapters 12 and 14). It shows that these are switched on. The reviews and alerts themselves come from an owner, as records for the audit period

Run them regularly through the audit period, because a single run shows one moment. The rest is documentary: list it for an owner instead of marking it as failed.
