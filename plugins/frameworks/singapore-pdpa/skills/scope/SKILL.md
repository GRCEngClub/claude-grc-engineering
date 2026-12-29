---
name: scope
description: Determine whether Singapore's Personal Data Protection Act applies, in which role, and which obligations follow
---

# Singapore PDPA Scope

Decides whether the data protection provisions of Singapore's Personal Data Protection Act 2012 (PDPA) apply to an organization, whether it acts as an organization or as a data intermediary for each activity, and which obligations follow. Section numbers refer to the PDPA. This is compliance engineering support, not legal advice.

## Usage

```bash
/singapore-pdpa:scope
```

## What this produces

- **Applicability verdict**: in scope, out of scope, or in scope for named activities, with the reason
- **Role per activity**: organization (what other laws call a controller) or data intermediary (a processor)
- **Obligations that apply** to each role
- **Data left out**: categories of data the act does not cover, or covers only in part
- **Do Not Call check**: whether the separate marketing rules also apply
- **Next steps**: `/singapore-pdpa:evidence-checklist`, then `/singapore-pdpa:assess`

## Step 1: is the organization covered?

An "organisation" is any individual, company, association or body of persons, whether or not it was formed under Singapore law or has an office there. What matters is whether it **collects, uses or discloses personal data in Singapore**. There is no threshold for turnover, headcount or number of records.

Excluded from the data protection provisions:

- individuals acting in a personal or domestic capacity
- employees (including volunteers) acting in the course of their employment; the employer stays responsible
- public agencies, which follow their own government rules

A company that works **for** a public agency is not excluded. It has its own obligations, or a data intermediary's.

Data collected abroad and then brought into Singapore is covered for what happens to it in Singapore.

## Step 2: is the data covered?

| Data | Treatment |
|---|---|
| Information about an identifiable individual, true or not | Covered |
| Business contact information, such as a name, job title, work email or work phone number not given solely for personal purposes | Outside the data protection provisions |
| Person who died more than 10 years ago | Not covered |
| Person who died 10 years ago or less | Only the rules on disclosure and protection apply |
| Records that have existed for at least 100 years | Not covered |
| Anonymized data | Not personal data, as long as nobody can reasonably be re-identified. Unauthorized re-identification can be an offence. |

## Step 3: organization or data intermediary?

Decide this per activity, not per company. A hosting provider is a data intermediary for customer data and an organization for its own staff and customer accounts.

| | Organization | Data intermediary |
|---|---|---|
| Test | Decides what the data is used for | Processes personal data on behalf of another organization, and is not its employee |
| Obligations | All of them | Under a contract that is evidenced or made in writing: Protection (s 24), Retention Limitation (s 25), and telling the organization about a breach without undue delay (s 26C(3)(a)). Without one: all of them |
| Responsibility | Also liable for what its intermediaries do, as if it had processed the data itself (s 4(3)) | For its own direct obligations |

A written contract does not decide who is an intermediary, only whether the reduced set of obligations applies. Finding out that a contract is missing is itself a scoping result.

## Step 4: do other parts apply?

- **Transfers**: does personal data leave Singapore, including to a group company or a cloud provider that takes over control of it? Then the Transfer Limitation Obligation applies (s 26). Data in transit through Singapore has its own rule.
- **Do Not Call**: does the organization send marketing messages to Singapore telephone numbers by call, text or fax? Then Parts 9 and 9A apply as well, even for numbers that are not personal data.
- **Sector rules**: banking, insurance, health care, telecommunications and other sectors have their own requirements. The PDPA does not override obligations under other laws.
- **Data portability**: enacted, but not in force at the time of writing (December 2026). Check the Commission's site before relying on this.

## Questions to ask

1. What personal data does the organization collect, use or disclose in Singapore, and about whom?
2. For which activities does it decide on the purpose, and for which does it act on a customer's instructions?
3. Is there a written contract for each activity it performs for others, and with each vendor that processes data for it?
4. Which countries does the data go to, and does the recipient take over possession or control?
5. Does it rely on deemed consent by notification, legitimate interests or business improvement instead of consent? Those need an assessment or conditions of their own.
6. Does it send marketing messages to Singapore numbers?
7. Who is the designated data protection officer, and are the business contact details public?
8. Is annual turnover in Singapore above S\$10 million? It does not change scope, but it changes the maximum penalty.

Return the verdict, the roles, the obligations and the next command. Do not ask the user to read the act.
