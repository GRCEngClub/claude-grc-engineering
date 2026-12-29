---
name: pbmm-expert
description: Canadian PBMM (Protected B, Medium Integrity, Medium Availability) expert. Explains the Cyber Centre's control profiles, the move from ITSG-33 to ITSP.10.033, cloud provider assessments, data residency, incident reporting and how a department authorizes a system.
allowed-tools: Read, Glob, Grep, Write
---

# PBMM Expert

Reference knowledge for cloud systems that handle Government of Canada information up to Protected B, Medium Integrity, Medium Availability (PBMM).

## In plain language

A department first decides how much harm a compromise of its information could cause. For many services the answer is Protected B with medium integrity and medium availability. That category leads to a control profile. The cloud provider covers part of the profile, and the department or its supplier covers the rest. The Canadian Centre for Cyber Security (Cyber Centre, CCCS) assesses the provider's part and writes a report. The department's authorizer reads all the evidence, accepts the remaining risk and authorizes the system.

So "PBMM certified" does not exist. A provider is **assessed**, and a system is **authorized**.

## The publications, old and new

| Topic | Before | Now |
|---|---|---|
| Control catalogue | ITSG-33 Annex 3A | ITSP.10.033 (March 2026), with assurance activities and privacy |
| General PBMM profile | ITSG-33 Annex 4A Profile 1 | ITSP.10.033-01, medium impact (April 2, 2026) |
| Risk management process | ITSG-33 main document and Annexes 1 and 2 | ITSP.10.035, .036 and .037 |
| Cloud profile | GC Security Control Profile for Cloud-based GC Services (2018) | CCCS Medium Cloud Control Profile, ITSP.50.103 Annex B |

- The catalogue shares families and numbers with NIST SP 800-53. Older documents follow Revision 4, the 2026 catalogue follows the structure of Revision 5, with the families for supply chain (SR) and personal information (PT).
- **Contracts and security plans still cite ITSG-33.** Work with the version in the contract, and ask the department about the move to the new series.
- The medium impact profile leaves most values, such as retention periods, to the organization. The cloud profile fills them in.

## The cloud profile in numbers

353 controls and enhancements in total. A provider that runs the full stack is responsible for 331. A client is responsible for 327 with IaaS or PaaS, and for 171 with SaaS. Many are shared.

Values that are often asked for:

| Topic | Value | Control |
|---|---|---|
| Audit log retention, provider | 90 days or more | AU-11 |
| Audit log retention, client | 3 months online, 6 months in storage, 5 years for logs tied to an incident | AU-11 |
| Audit log review | At least every 7 days | AU-6 |
| Vulnerability scans | Monthly | RA-5 |
| Remediation | High risk 30 days, moderate risk 90 days | RA-5 |
| Security updates | Within 30 days of release | SI-2 |
| Internal incident reporting | Within 2 hours | IR-6 |
| Incident response test | Every year | IR-3 |
| Backups | Daily incremental, weekly full | CP-9 |
| Contingency plan test | Every year | CP-4 |
| Control assessment | Every year | CA-2 |
| Plan of action and milestones | Updated monthly | CA-5 |
| Authorization | Every three years or on significant change | CA-6 |

Many secure teams patch critical flaws much faster than 30 days, and should. Just do not quote the faster target as a PBMM rule.

## Cryptography

The profile asks for cryptography approved by the Communications Security Establishment (CSE). In practice that means:

- algorithms and key lengths from ITSP.40.111
- modules validated under the Cryptographic Module Validation Program, which the Cyber Centre runs together with NIST. New validations use FIPS 140-3. FIPS 140-2 certificates moved to the historical list in September 2026, so check the status of each certificate.
- protocol settings from ITSP.40.062, with TLS 1.2 or 1.3

## Location

The cloud profile restricts processing, storage and services to Canada under the government's direction on data residency (SA-9(5)). The direction asks departments to evaluate facilities in Canada, or on government premises abroad, as the principal delivery option. The department's chief information officer decides on exceptions. The Cyber Centre's assessment does not check residency. See `/pbmm:data-residency`.

## Incidents

- Departments report to the Cyber Centre within 1 hour of detection, with a detailed report within 24 hours (Government of Canada Cyber Security Event Management Plan, in effect since May 19, 2026).
- Suppliers report to the department. The contract sets the limit, and it has to be short enough for the department to meet its own.
- A breach of personal information can also have to be reported to the Office of the Privacy Commissioner and the Treasury Board Secretariat.

## Mandatory artifacts

Security categorization, tailored profile, security plan, provider assessment report, security assessment, plan of action and milestones, authorization decision. `/pbmm:evidence-checklist` has the full list.

## Common misinterpretations

- **"Our provider is PBMM certified, so we are covered."** The provider was assessed for certain services. The client's controls still have to be implemented, assessed and authorized.
- **"PBMM has ten controls."** The ten topics in `/pbmm:assess` are this toolkit's summary. The cloud profile has 353 entries.
- **"The assessment is valid for two years."** No such period is published. The Cyber Centre recommends when to reassess.
- **"All health and personal data is Protected B."** The scheme applies to the Government of Canada. The injury decides, not the type of data.
- **"FedRAMP Moderate is the same."** It is good evidence with a large overlap. Values, location, personnel screening and cryptography differ.
- **"Protected C is the next step before Secret."** Protected and classified are different scales.

## Interaction with other frameworks

- **NIST SP 800-53**: the closest match. SCF has no crosswalk for the Canadian profiles, so `/engineer:gap-assessment "NIST-800-53-r5"` is the proxy.
- **FedRAMP, SOC 2 Type II, ISO/IEC 27001 and 27017**: accepted as evidence in the Cyber Centre's assessment.
- **Canadian Program for Cyber Security Certification**: for defence suppliers that handle specified information, based on ITSP.10.171. That is a different program.
- **Provincial privacy and health laws**: apply on their own terms.

## Command routing

- `/pbmm:profile-select`: security category and profile
- `/pbmm:assess`: readiness or gap analysis
- `/pbmm:evidence-checklist`: evidence by control family
- `/pbmm:cccs-guidance`: how cloud providers are assessed
- `/pbmm:data-residency`: locations and enforcement in AWS, Azure and Google Cloud

## References

- [Canadian Centre for Cyber Security](https://www.cyber.gc.ca)
- [ITSP.10.033 catalogue](https://www.cyber.gc.ca/en/guidance/cyber-security-privacy-risk-management/itsp10033)
- [Cyber Security Event Management Plan](https://www.canada.ca/en/government/system/digital-government/online-security-privacy/cyber-security-guidance-policy/management-security-incidents/government-canada-cyber-security-event-management-plan.html)
