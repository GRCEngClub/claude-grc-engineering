---
name: evidence-checklist
description: PBMM evidence checklist by control family, with the values in the CCCS Medium Cloud Control Profile and the split between cloud provider and client
---

# PBMM Evidence Checklist

Lists the evidence for authorizing a cloud system that handles Protected B information, by control family. Values come from the CCCS Medium Cloud Control Profile (ITSP.50.103, Annex B). Use the department's own values where they differ.

## Usage

```bash
/pbmm:evidence-checklist [--family=<id>] [--role=client|provider]
```

## Arguments

- `--family` (optional): a control family such as `ac`, `au` or `ir`. Defaults to all.
- `--role` (optional): `client` (default) for the department or its supplier that builds on a cloud service, `provider` for the cloud provider.

## Output

A Markdown checklist grouped by family. For each item: the control, the evidence, the value to meet, who is responsible, and whether a connector can collect it.

## Authorization package

- **Security categorization** of the business activity, with the injury assessment behind it
- **Profile and tailoring**: which profile and version, what was added or removed, and why
- **Provider's assessment report** from the Cyber Centre, requested by the department, with its recommendations and the client's responsibilities
- **Security plan**, reviewed every year (PL-2)
- **Security assessment** of the client's controls, at least once a year (CA-2)
- **Plan of action and milestones**, updated every month (CA-5)
- **Authorization decision** signed by the authorizer, renewed at least every three years or after a significant change (CA-6)
- **Privacy impact assessment**, if personal information is involved. This is a privacy policy requirement, outside the Cyber Centre's assessment.

## Access and identity (AC, IA)

- Account list with owner, approval and last review (AC-2)
- Roles and privileges, separation of duties, least privilege (AC-5, AC-6)
- MFA for privileged accounts, and for remote access to all accounts (IA-2(1), (3) and (11))
- Password and authenticator settings (IA-5)

## Logs (AU)

- Events that are logged, and proof that the logs arrive (AU-2, AU-12)
- Review at least every 7 days, with follow-up (AU-6)
- Retention: provider 90 days; client 3 months online, 6 months in storage, 5 years for logs tied to an incident (AU-11)
- Protection of logs, and a weekly copy on a separate system (AU-9 and AU-9(2))

## Configuration and vulnerabilities (CM, RA, SI)

- Baselines, change approvals and component inventory (CM-2, CM-3, CM-8)
- Monthly scans of operating systems, web applications and databases (RA-5)
- Remediation records: 30 days for high risk, 90 days for moderate (RA-5)
- Security updates installed within 30 days of release (SI-2)
- Malware protection and system monitoring (SI-3, SI-4)

## Contingency (CP)

- Contingency plan, tested every year (CP-2, CP-4)
- Daily incremental and weekly full backups, and restore tests (CP-9)
- Alternate storage and processing sites, in Canada where location is restricted (CP-6, CP-7)

## Incidents (IR)

- Incident response plan and a test every year (IR-3, IR-8)
- Proof that staff know the 2-hour internal reporting limit (IR-6)
- Reporting path. **Departments** report to the Cyber Centre under the Government of Canada Cyber Security Event Management Plan: a first report within 1 hour of detection and a detailed one within 24 hours. **Suppliers** report to the department as the contract says, early enough for it to meet those limits.

## Cryptography and networks (SC)

- Cryptographic modules and algorithms approved by CSE, with validation certificates (SC-12, SC-13)
- Encryption at rest and in transit (SC-8(1), SC-28(1))
- Boundary protection and network diagrams (SC-7)

## People, places and suppliers (PS, PE, SA)

- Security screening at the level the department requires (PS-3)
- Physical security of facilities, or the provider's evidence for it (PE family)
- Location of processing, storage and services (SA-9(5)), see `/pbmm:data-residency`
- Supplier agreements, oversight of external services, and supply chain risk decisions (SA-9)

The Cyber Centre's IT security assessment of a provider leaves out physical security, personnel security and data residency. Ask for separate evidence for these.

## What connectors can collect

- `aws-inspector`, `azure-inspector`, `gcp-inspector`: encryption, whether logging is configured, public access to storage. They do not check backups, log retention or network rules, and they name a region for some resources only. For location use `/pbmm:data-residency`
- `okta-inspector`: MFA, administrators, inactive accounts
- `github-inspector`: change control settings, and whether vulnerability alerts are switched on
- `tenable-inspector`: scan coverage and age of findings

Everything else is documentary. List it for an owner instead of marking it as failed.
