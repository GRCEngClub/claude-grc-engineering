---
name: registration
description: ISMAP registration process for cloud services, from the statement and audit to registration, upkeep and renewal
---

# ISMAP Registration

Walks a cloud service provider through registration on the ISMAP Cloud Service List, which Japanese government bodies use in principle when they buy cloud services.

ISO certification is **not** a step in this process. An ISO/IEC 27001 certificate helps with preparation and can reduce some audit work, but ISMAP has its own control criteria, its own auditors and its own decision.

> **Check the rules before you rely on a deadline.** Section numbers and time limits below come from the ISMAP Cloud Service Registration Rules in their April 2022 revision. The rules have been revised since. The current text and forms are on the [ISMAP portal](https://www.ismap.go.jp/).

## Usage

```bash
/ismap:registration
```

## Who does what

| Body | Role |
|---|---|
| ISMAP Steering Committee | Decides on registration, renewal and removal |
| ISMAP operations support body (Information-technology Promotion Agency, IPA) | Receives applications, reviews them, keeps the list |
| Registered audit institution | Audits the provider against the ISMAP criteria. Only firms on the ISMAP list of audit institutions qualify. |
| National Cybersecurity Office, Digital Agency, Ministry of Internal Affairs and Communications, Ministry of Economy, Trade and Industry | Run the program together |

## Steps

1. **Choose the track.** ISMAP covers IaaS, PaaS and SaaS. ISMAP-LIU is a separate track for SaaS used for low-risk work. If it fits, read "The ISMAP-LIU track" below first: steps 2 to 9 describe standard ISMAP.
2. **Set the scope.** Name the service, its components, locations and any cloud service it is built on.
3. **Write the statement and the management confirmation** (Form 1 and Form 2, section 3.1). The statement lists the controls that apply, and gives reasons for control objectives that do not.
4. **Operate the controls for the audit period**, then have a registered audit institution audit them. The audit report must be dated within 3 months after the end of the audit period (3.2).
5. **Fix the findings.** Any finding needs an improvement plan (3.3). Findings on the governance or management criteria block registration. Findings on control criteria must be minor and corrected within 2 months of the audit report (6.1).
6. **Collect the extra information** (3.4): capital ties and officers, the risk that non-Japanese law leads to access or processing the customer did not intend, governing law and jurisdiction, and whether penetration tests and vulnerability assessments are accepted.
7. **Apply** with Form 3 and its attachments within 1 month of the audit report (4.1, 4.2). Documents are in Japanese; the annex to the statement may be in English (3.9).
8. **Answer questions.** The intake check takes about 2 weeks. The decision comes in principle within 6 months after the application is accepted.
9. **Listing.** The service appears on the public list.

### The ISMAP-LIU track

ISMAP-LIU has its own registration rules, and differs in these points:

1. **Impact assessment and prior application come first.** Assess the work and the information the service will be used for with the program's impact assessment guidance, and apply through the operations support body. Start the audits after the service was accepted as low risk.
2. **The internal audit is reported.** Its report is part of the application. Internal audits have to cover every control objective of the control criteria at least once in three years.
3. **The external audit is smaller.** All governance and management criteria are audited every year. Of the control criteria, mainly the important controls are, spread over several years.

Do not use the section numbers, forms and time limits on this page for ISMAP-LIU. Take them from the ISMAP-LIU Cloud Service Registration Rules and the application guide on the portal. The [Digital Agency](https://www.digital.go.jp/policies/security/ismap-liu) has an overview in Japanese.

### Time to plan

Plan for more than a year from a standing start: gap assessment and remediation, the audit period, the audit and the review.

## After registration

- **Renewal**: registration ends 1 year and 4 months after the day following the end of the audit period. Audit periods have to follow each other without a gap (3.13), so plan the next audit before the first registration is granted.
- **Security incidents** with a serious effect on users: report without delay (Form 7, chapter 9). Later versions of the rules set fixed time limits, so check the current text.
- **Major changes to controls**: notify (Form 8, chapter 10). A new audit may be required.
- **Changes to the listed information**: notify (Form 9).
- **Monitoring**: the operations support body can ask for information, and can start a new audit or removal from the list.

## What this produces

A dated plan with an owner for each step, the list of missing documents, and the points to confirm with the operations support body or an audit institution. For the documents, run `/ismap:evidence-checklist`.
