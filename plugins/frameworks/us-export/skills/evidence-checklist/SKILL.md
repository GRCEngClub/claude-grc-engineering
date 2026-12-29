---
name: evidence-checklist
description: Evidence checklist for ITAR and EAR programs, grouped by jurisdiction, registration, people, data, screening, licenses and records, with the five-year retention rules
---

# US Export Controls Evidence Checklist

Lists what to collect to show that an export control program works, for ITAR, EAR or both. The record categories and periods come from 22 CFR part 122 and 15 CFR part 762.

> **Engineering guidance only. Not legal advice.** Confirm with export-control counsel which records your transactions need.

## Usage

```bash
/us-export:evidence-checklist [scope] [--area=<name>]
```

## Arguments

- **Scope** (optional): `itar`, `ear` or `both`. Defaults to `both`. If jurisdiction is still open, run `/us-export:jurisdiction` first.
- `--area` (optional): `jurisdiction`, `registration`, `people`, `data`, `screening`, `licenses`, `records` or `program`. Defaults to all.

## Output

A Markdown checklist grouped by area. For each item: the evidence, which rule it belongs to, the usual owner, and whether a connector can collect it.

Do not copy technical data, controlled technology or identity documents into the checklist. Refer to where they are kept.

## Jurisdiction and classification

- **Determination per item**: USML category and paragraph, or ECCN, or EAR99, with the reasoning, the date and who made it. Include the "specially designed" analysis where it decided the result
- **Commodity jurisdiction determinations** from DDTC (form DS-4076 and the reply)
- **BIS classifications** (CCATS) and any advisory opinions
- **Change trigger**: how a design change leads to a new review
- **Inventory** of systems, repositories and shared drives that hold controlled data, with the classification of each

## Registration and reporting

**ITAR**

- Registration statement (DS-2032) and the current registration letter with its expiry date (22 CFR 122.1, 122.2)
- Proof that the renewal was submitted 30 to 60 days before expiry
- Notices of changes sent within 5 days, and 60 days ahead of a sale or transfer to a foreign person (22 CFR 122.4)
- Broker registration and annual report, if you act as a broker (22 CFR part 129)

**EAR, for products with encryption** (15 CFR 740.17)

- Which License Exception ENC paragraph applies to each product, and why
- Classification requests: date registered, any time on hold, BIS's answer, and the date of first export
- Self-classification reports, due February 1
- Semiannual reports, due August 1 and February 1, where required
- Notifications for published source code with non-standard cryptography (15 CFR 742.15(b))

## People

- **ITAR**: how US-person status is verified under 22 CFR 120.62, and the result per person with access. Keep the result, not more personal data than needed
- **EAR**: deemed export review for each foreign person who can reach controlled technology or source code, by most recent citizenship or permanent residency (15 CFR 734.13)
- **Access list** for each controlled system, matched to the verified list
- **Access review** results and removals when a role or status changes
- **Visitors and contractors**: escort rules, badge records, and contract terms
- **Technology control plan**, where a license or a facility needs one
- **Hiring rule** reviewed by employment counsel, so that verification does not turn into discrimination by citizenship

## Data and systems

- **Location** of storage, backups, replicas and content delivery, see `/us-export:data-residency`
- **Encryption design**, if you rely on 22 CFR 120.54(a)(5) or 15 CFR 734.18(a)(5):
  - Proof that the data is unclassified and encrypted from sender to recipient
  - Who holds the keys, and proof that no third party can decrypt, the cloud provider included
  - Validation certificate of each cryptographic module, with its status on the day you checked, if you rely on FIPS. Otherwise proof that the means used are at least as strong as AES-128 (ITAR) or equally or more effective (EAR)
  - Key management and implementation procedures, and the NIST guidance they follow
  - ITAR: that each intended recipient is the originator, a US person in the United States or otherwise authorized (22 CFR 120.54(b)(2))
  - Proof that storage locations are outside the countries in 22 CFR 126.1 (ITAR) or Country Group D:5 (EAR)
  - Counsel's written confirmation
- **Provider terms**: support access, staff screening, and subcontractors
- **Access logs** for controlled repositories and storage
- **Marking**: tags on resources, and headers on documents where a contract requires them
- **Physical and network separation** of controlled environments, if your plan calls for it

## Screening and end use

- **Screening records** for customers, consignees, end users, suppliers and visitors: name, date, list version, result and reviewer
- **Cleared matches**, with the reason
- **Ownership check**: who owns the party, how a listed owner was resolved, and the status of the BIS 50 percent rule on that day. It is suspended through January 10, 2027 ([2026-22793](https://www.federalregister.gov/d/2026-22793))
- **Re-screening** when lists change
- **End-use statements** and Unverified List statements (15 CFR 744.15)
- **Destination controls**: how orders, downloads and logins from sanctioned destinations are stopped
- **Red flags** that were raised, and how they were settled

## Licenses, exemptions and shipments

- **Licenses and agreements**, with their conditions, the people responsible, and the value or quantity used so far
- **Exemption or exception** relied on for each transaction, with proof that each condition was met
- **Shipping documents**: commercial invoice with the destination control statement (22 CFR 123.9(b), 15 CFR 758.6), airway bill or bill of lading, and Electronic Export Information filing
- **Intangible transfers**: a log of technical data or technology sent abroad or released to foreign persons
- **Reexport and retransfer approvals** (22 CFR 123.9)
- **Fees, commissions and political contributions** (22 CFR part 130)

## Records

| Rule | What | How long |
|---|---|---|
| [22 CFR 122.5](https://www.ecfr.gov/current/title-22/section-122.5) | Manufacture, acquisition and disposition of defense articles, technical data, defense services, brokering, and part 130 payments | Five years from the expiry of the license or other approval, or from the transaction |
| [15 CFR part 762](https://www.ecfr.gov/current/title-15/part-762) | Export control documents, memoranda, notes, correspondence, contracts, invitations to bid, books of account, financial records, boycott requests, BIS notifications | Five years from the latest of the export, a known reexport, transfer or diversion, or the end of the transaction |

Collect:

- **Retention schedule** that names these records and the event that starts the five years
- **Settings** of the archive that enforce it, and a sample record from about four years ago that can still be found
- **System description** for electronic records: legible paper copies on request, and every change recorded with who made it and when
- **Hold rule**: nothing an agency has asked for is destroyed without its written permission, even after five years (15 CFR 762.6)

Not every log is an export record. Keep the ones that show an export, a release or an access decision, and set the others by your own policy.

## Program

- **Compliance manual** with management commitment and the name of the empowered official (22 CFR 120.67) or export compliance officer
- **Training** records by role, with dates
- **Audits**, findings and corrective actions
- **Voluntary disclosures** and their outcome (22 CFR 127.12, 15 CFR 764.5). Involve counsel before collecting these, because they may be privileged

## What connectors can collect

- `aws-inspector`, `azure-inspector`, `gcp-inspector`: encryption, whether logging is configured, public access to storage. They name a region for some resources only, so use `/us-export:data-residency` for location
- `okta-inspector`: MFA, administrators, inactive accounts
- `github-inspector`: repository visibility, branch protection, access settings

Everything else is documentary. List it for an owner instead of marking it as failed.
