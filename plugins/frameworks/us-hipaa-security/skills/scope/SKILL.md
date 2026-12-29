---
name: scope
description: Determine whether the HIPAA Security Rule applies, as a covered entity, business associate or hybrid entity, and which systems are in scope
---

# HIPAA Security Rule Scope

Decides whether the HIPAA Security Rule (45 CFR Part 164, Subpart C) applies to an organization, in which role, and which systems and data are in scope. This is compliance engineering support, not legal advice.

## Usage

```bash
/us-hipaa-security:scope
```

## What this produces

- **Applicability verdict**: covered entity, business associate, both, or outside HIPAA, with the definition that decides it
- **Entity structure**: single entity, hybrid entity or affiliated covered entities
- **ePHI inventory outline**: the systems that create, receive, maintain or transmit electronic protected health information (ePHI)
- **Contract map**: which business associate agreements are needed, up and down the chain
- **Next steps**: `/us-hipaa-security:evidence-checklist`, then `/us-hipaa-security:assess`

## Step 1: covered entity?

There are three kinds (45 CFR 160.103):

| Kind | Notes |
|---|---|
| Health plan | Insurers, HMOs, Medicare, Medicaid, and most employer group health plans. A plan with fewer than 50 participants that the employer administers itself is excluded. |
| Health care clearinghouse | Converts health information between nonstandard and standard formats for others |
| Health care provider | **Only** if it transmits health information electronically in connection with a HIPAA standard transaction, such as claims, eligibility checks or payment advice, directly or through a billing service |

A provider that takes only cash and sends no standard transactions is not a covered entity, however sensitive its records are. An employer is not one in its role as employer.

## Step 2: business associate?

A person or company, outside the covered entity's workforce, that creates, receives, maintains or transmits protected health information (PHI) on behalf of a covered entity, or provides certain services that involve disclosure of PHI, such as legal, accounting, consulting or management services.

This expressly includes:

- **subcontractors** that handle PHI for a business associate, all the way down the chain
- health information organizations, e-prescribing gateways, and data transmission services that need routine access to PHI
- companies that offer a personal health record **on behalf of** a covered entity

A cloud provider that stores ePHI is a business associate even if the data is encrypted and it holds no key ([HHS cloud computing guidance](https://www.hhs.gov/hipaa/for-professionals/special-topics/health-information-technology/cloud-computing/index.html)). A mere conduit, such as a postal service or an internet provider that only transports data, is not.

These are not business associates:

- a provider that receives PHI to treat the patient
- a plan sponsor that receives PHI under the group health plan rules
- a government agency that determines eligibility for another agency's public health plan
- a covered entity working for an organized health care arrangement it takes part in

Business associates are **directly** liable under the Security Rule, whether or not a contract was signed.

## Step 3: structure

- **Hybrid entity**: a covered entity with other business too, such as a university with a clinic. It may designate its health care components, and then most of the rule applies to those only. The designation must include any part that would be a covered entity or business associate if it were separate. Without a designation, the whole legal entity is covered.
- **Affiliated covered entities**: separate covered entities under common ownership or control may designate themselves as one.
- Keep either designation in writing for 6 years (§164.105(c)).

## Step 4: which data and systems?

| Information | Security Rule |
|---|---|
| Individually identifiable health information, in electronic form | In scope (ePHI) |
| Paper records and spoken information | Outside the Security Rule. The Privacy Rule still applies. |
| Paper fax and voice calls that were not in electronic form just before being sent | Not an electronic transmission |
| Data de-identified under §164.514 | Not PHI |
| Information about a person who died more than 50 years ago | Not PHI |
| Employment records held as an employer, and student records covered by FERPA | Not PHI |
| Health data collected by a consumer app that does not act for a covered entity | Outside HIPAA. FTC rules and state laws may apply. |

Then list every system that creates, receives, maintains or transmits ePHI. Include the places that are often missed: backups, logs, test databases, email, ticket attachments, shared drives, copier disks, mobile devices, medical devices and analytics exports.

## Questions to ask

1. Is the organization a plan, a clearinghouse or a provider? If a provider, does it, or a billing service for it, send standard transactions electronically?
2. Does it handle PHI for someone else? For whom, and is there a signed agreement?
3. Is it one legal entity with both health care and other business? Is there a written designation?
4. Which systems hold or move ePHI, and who runs them?
5. Which vendors and subcontractors can reach ePHI, and is there an agreement with each?
6. When was the last risk analysis, and did it cover all of those systems?

## After scoping

For a covered entity or a business associate, a missing risk analysis is a finding on its own (§164.308(a)(1)(ii)(A)). So is a missing agreement, but only where Step 2 shows that one is required. Outside HIPAA, neither is a finding. Record it and go on.

HHS proposed a substantial revision of the Security Rule on 6 January 2025 (90 FR 898). It would remove the difference between required and addressable specifications, among other changes. We found no final rule at the time of writing (December 2026), so the current text applies. Check the Federal Register before planning around either version.

Return the verdict, the structure, the systems, the contract gaps and the next command. Do not ask the user to read the regulation.
