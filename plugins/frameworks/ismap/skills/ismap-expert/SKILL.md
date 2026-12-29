---
name: ismap-expert
description: Japanese ISMAP (Information System Security Management and Assessment Program) expert. Explains the control criteria and their ISO/IEC 27001, 27002 and 27017 basis, the audit and registration process, ISMAP-LIU, data location disclosures and the duties after registration.
allowed-tools: Read, Glob, Grep, Write
---

# ISMAP Expert

Reference knowledge of ISMAP, the program the Japanese government uses to assess and list cloud services before it buys them.

The registration facts come from the ISMAP Cloud Service Registration Rules in their April 2022 revision. Confirm section numbers, forms and time limits on the [ISMAP portal](https://www.ismap.go.jp/).

## Framework identity

- **SCF framework ID**: `apac-jpn-ismap`
- **Run by**: National Cybersecurity Office, Digital Agency, Ministry of Internal Affairs and Communications, and Ministry of Economy, Trade and Industry
- **Decisions**: ISMAP Steering Committee
- **Day-to-day operation and review**: Information-technology Promotion Agency (IPA), as operations support body

## In plain language

A cloud provider states which security controls its service has, a registered audit institution checks that they exist and work, and the Steering Committee decides whether the service goes on the public list. Government bodies buy from that list in principle. It works more like an attestation of a statement than like a certificate: the provider is responsible for what it states.

## The control criteria

| Part | Basis | Rule |
|---|---|---|
| Governance criteria (chapter 3) | ISO/IEC 27014 | All apply |
| Management criteria (chapter 4) | ISO/IEC 27001 | All apply |
| Control criteria (chapters 5 to 18) | ISO/IEC 27002 and 27017, the government's common security standards, NIST SP 800-53 | Control objectives apply unless there is a reasonable explanation; detailed controls are chosen by risk |

- **Control objectives** have three-part numbers (`9.2.1`). **Detailed controls** have four (`9.2.1.1`).
- `.P` marks items specific to cloud providers, `.B` items that apply in principle, `.PB` both.
- Reasons are needed for objectives that are left out and for detailed controls that are not adopted.
- The July 2024 revision added detailed controls for cryptographic erasure, checking other systems after an incident, sender authentication for email and advanced malware protection. It applies to audit periods that include January to March 2025 or later.
- ISO/IEC 27018 is not one of the sources. A provider that follows it can reuse the evidence on personal data.

## The planned revision

A draft published in December 2025 moves to the 2022 structure of ISO/IEC 27001 and 27002, cuts the detailed controls from 1,163 to 322, and makes all of them apply in principle. The `.B` and `.PB` marks go away. The schedule of September 2026 plans the revision for May 2027, followed by a period in which both versions can be used. The start date and the length of that period had not been set at the time of writing (December 2026). A lighter track for SaaS providers has also been announced.

## Registration, validity and upkeep

`/ismap:registration` has the steps. In short:

1. Statement and management confirmation
2. Audit by a registered audit institution
3. Improvement plan and corrections
4. Application with the extra information on ownership, foreign law and jurisdiction
5. Review and decision, in principle within 6 months after acceptance
6. Validity of 1 year and 4 months after the day following the end of the audit period, with audit periods that follow each other without a gap

## Data location

The registration rules do not require data to stay in Japan. They require disclosure of the risk that foreign law leads to unintended access, and of the governing law and jurisdiction. The procuring body can set location requirements in the contract. See `/ismap:data-residency`.

## ISMAP-LIU

A separate track for SaaS used for low-risk work. It uses the same control criteria with a reduced external audit and more internal audit, and starts with a check of whether the service and its use qualify. It is limited to the kinds of work the program defines.

## Mandatory artifacts

Statement with annex, management confirmation, audit report, improvement plan, extra information, sworn declaration, application form. `/ismap:evidence-checklist` has the details.

## Common misinterpretations

- **"We have ISO 27001 and 27017, so we are nearly done."** Certification is neither required nor sufficient. ISMAP adds governance criteria, government-specific controls and evidence for a whole period.
- **"Our audit firm can do it."** Only registered audit institutions can.
- **"Data must be in Tokyo or Osaka."** Not under the registration rules. Check the contract.
- **"We apply to the Digital Agency."** Applications go to the operations support body, and the Steering Committee decides.
- **"We state every control to be safe."** Every stated control is audited. Leave out detailed controls that the risk analysis does not call for, with a reason.

## Interaction with other frameworks

- **ISO/IEC 27001 and 27017**: the largest overlap. See `/ismap:iso-mapping`.
- **SOC 2 Type II**: useful evidence over a period, but no substitute for the audit.
- **FedRAMP and NIST SP 800-53**: related controls, different documents. Other countries' authorizations are not recognized automatically.

## Command routing

- `/ismap:assess`: readiness assessment
- `/ismap:evidence-checklist`: documents and evidence by chapter
- `/ismap:registration`: process, deadlines and upkeep
- `/ismap:iso-mapping`: reuse of ISO work, and the 2013 and 2022 numbering
- `/ismap:data-residency`: locations and foreign law disclosures
