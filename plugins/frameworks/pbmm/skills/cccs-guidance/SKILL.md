---
name: cccs-guidance
description: Explains how the Canadian Centre for Cyber Security assesses cloud providers, what the assessment leaves out, and how a department uses the result
---

# Cyber Centre Assessment Guidance

Explains the Cloud Service Provider (CSP) Information Technology Security Assessment Program of the Canadian Centre for Cyber Security (Cyber Centre, CCCS), and how it fits into a department's authorization.

## Usage

```bash
/pbmm:cccs-guidance [process|providers|requirements]
```

## Arguments

- **Topic** (optional): `process` (default), `providers` or `requirements`

## What the program is

The Cyber Centre assesses public cloud services against the government's profile for information up to Protected B, Medium Integrity, Medium Availability. The result is a **report with findings and recommendations** for departments. It is not a certificate, and the Cyber Centre does not issue an authority to operate. Each department authorizes its own system and accepts the remaining risk.

The process is described in ITSM.50.100 (October 2018). The Cyber Centre publishes no assessment tiers, fees or fixed validity period for it. It recommends to the client how often a service should be reassessed.

## Process

Before the start:

- a non-disclosure agreement between the provider and the Cyber Centre
- confirmation of the client's security category and control profile
- current reports for the service

| Phase | What happens | Result |
|---|---|---|
| 1. Confirm attestations | Check whether the provider's reports cover the required controls | Short summary with missing items |
| 2. Detailed evidence review | Examine evidence for each control and enhancement, and the separation of tenants and of the provider's corporate network | Questions to the provider |
| 3. Initial report | Share findings with the provider and the client; provider adds evidence or proposes fixes | Initial report |
| 4. Final report | Findings and recommendations, once all parties are ready to move on | Final report |

**Evidence that is reused**: FedRAMP system security plans, SOC 2 Type II reports, ISO/IEC 27001 and ISO/IEC 27017 reports. More evidence is requested where these do not cover a control.

## What the assessment leaves out

- physical security of data centers in Canada
- security screening of the provider's personnel
- privacy requirements beyond confidentiality, integrity and availability
- data residency

These are evaluated separately. Providers now describe the full program as three parts: physical and personnel security, supply chain integrity, and the technical assessment.

## Requirements for a provider

- A public cloud service that government clients want to use. The program works from a client need.
- The provider's controls in the CCCS Medium Cloud Control Profile: 331 of the 353 controls and enhancements for a provider that runs the full stack
- Independent third-party reports that are current
- A clear statement of what clients have to configure themselves

## Requirements for a client

- The client is responsible for 327 controls and enhancements when it uses IaaS or PaaS, and for 171 when it uses SaaS. Many are shared with the provider.
- Read the final report and act on its recommendations.
- Assess and authorize the client's own part. An assessed provider does not make the system on top of it authorized.

## Assessed providers

Amazon Web Services, Microsoft (Azure, Dynamics 365, Microsoft 365) and Google (Google Cloud and Google Workspace) state that they have been assessed against the medium cloud profile. **Assessment is per service, not per provider.** Check the current service list, and get the report from the provider or the Cyber Centre:

- [AWS](https://aws.amazon.com/compliance/cccs/)
- [Microsoft](https://learn.microsoft.com/en-us/compliance/regulatory/offering-cccs-medium)
- [Google Cloud](https://cloud.google.com/security/compliance/protected-b)

## After authorization

- Monthly operating system, database and web application scans as part of continuous monitoring (CA-7)
- Plan of action and milestones updated every month (CA-5)
- Controls assessed at least once a year (CA-2)
- Authorization reviewed at least every three years, or after a significant change (CA-6)

## Incident reporting

- **Departments** follow the Government of Canada Cyber Security Event Management Plan (version in effect since May 19, 2026): a first report to the Cyber Centre as soon as possible and within 1 hour of detection, and a detailed report within 24 hours.
- **Suppliers and providers** report to the client department as the contract says.

## Publications

| Publication | Content |
|---|---|
| [ITSM.50.100](https://www.cyber.gc.ca/en/guidance/cloud-service-provider-information-technology-security-assessment-process-itsm50100) | The assessment process |
| ITSP.50.103 | Security categorization of cloud services; Annex B has the medium cloud profile |
| [ITSP.10.033](https://www.cyber.gc.ca/en/guidance/cyber-security-privacy-risk-management/itsp10033) | Catalogue of controls and assurance activities (March 2026). Replaces ITSG-33 Annex 3A |
| [ITSP.10.033-01](https://www.cyber.gc.ca/en/guidance/cyber-security-privacy-risk-management/suggested-organizational-security-privacy-control-activity-profile-medium-impact-itsp10033-01) | Medium impact profile (April 2026). Replaces ITSG-33 Annex 4A Profile 1 |
| ITSP.40.111, ITSP.40.062 | Approved cryptographic algorithms, and secure network protocols |

Contact: `contact@cyber.gc.ca` or 1-833-CYBER-88.

## Common questions

**How long does an assessment take?** The Cyber Centre publishes no duration. It depends on the evidence that already exists. Do not quote a date before the provider and the Cyber Centre have agreed on one.

**Is an assessed provider mandatory?** Departments have to assess the cloud service they use. An existing Cyber Centre report is the usual way. Provinces, health bodies and companies outside the federal government set their own rules, and often ask for the same report.

**Does a FedRAMP authorization count?** It is evidence that can be reused, not a replacement.
