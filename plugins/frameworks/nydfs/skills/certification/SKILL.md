---
name: certification
description: Prepare the annual NYDFS compliance filing under 500.17(b), a Certification of Material Compliance or an Acknowledgment of Noncompliance, due April 15
---

# NYDFS Annual Compliance Filing

Prepares the yearly notice that 23 NYCRR 500.17(b) requires. An entity files **one of two** documents by April 15, about the previous calendar year:

| Document | When | Content |
|---|---|---|
| **Certification of Material Compliance** | The entity materially complied with everything that applies to it during the year | A statement of material compliance, based on data and documentation that can demonstrate it |
| **Acknowledgment of Noncompliance** | It did not | Every section not materially complied with, the nature and extent of the noncompliance, and a remediation timeline or confirmation that it is fixed |

An entity that was not materially compliant may not file a certification, even if it has fixed the problem since.

## Usage

```bash
/nydfs:certification [year] [pre-assessment|board-preparation|submission-ready]
```

## Arguments

- **Year** (optional, first argument): the year of filing. `2027` means the filing due April 15, 2027, about calendar year 2026.
- **Stage** (optional, second argument):
  - `pre-assessment`: collect evidence and find gaps
  - `board-preparation`: brief the signatories and the senior governing body
  - `submission-ready`: final check before filing

The filing due April 15, 2027 is the first about a full calendar year with every part of the 2023 amendment in force. MFA for all users (500.12) and the asset inventory (500.13(a)) applied only from November 1, 2025.

## Who files

- Every covered entity, unless it has a **full** exemption under 500.19(b), (e) or (g).
- Entities with a **limited** exemption under 500.19(a), (c) or (d) file too, about the sections that apply to them. See `/nydfs:assess`.

## Who signs

Two people: the **highest-ranking executive** and the **CISO**. Without a CISO, the senior officer responsible for the cybersecurity program signs in the CISO's place.

- A CISO who works for an affiliate or a vendor may sign, if that person really oversees the program.
- An individual licensee signs alone.
- The regulation does not ask the board to sign or approve the filing. The senior governing body has its own duties under 500.4(d), and briefing it is good practice.

## What counts as material

DFS says to judge noncompliance in the context of the entity: industry, size, type and amount of data, and the nature, duration, scope and possible impact of the failure.

| Example from the DFS FAQ | Likely result |
|---|---|
| No risk assessment | Material |
| No procedures for third-party service providers | Material |
| One short, inadvertent lapse with little or no impact | Not material |
| Several small violations together | Can be material |

Write down why each lapse was judged material or not. DFS expects that record.

## Steps

### 1. Pre-assessment (January)

1. Confirm the scope: licenses, exemption, Class A status, and whether any of them changed during the year.
2. For every applicable section, list the evidence **for the whole calendar year** with `/nydfs:evidence-checklist`.
3. List every lapse: section, start and end date, systems and data affected, impact, and fix.
4. Check that yearly duties fell inside the year: policy approval, CISO report, penetration test, access review, risk assessment review, training, plan tests, restore test, and CISO review of compensating controls.

### 2. Briefing (February to March)

1. Assess whether each lapse, and all of them together, are material.
2. Brief the two signatories on the evidence, not only on the conclusion. They sign for it.
3. Report material issues to the senior governing body (500.4(c)).
4. Ask counsel to review the choice between the two documents.

### 3. Filing (by April 15)

1. File between January 1 and April 15 through the [DFS Portal](https://myportal.dfs.ny.gov/). It needs a DFS ID with multi-factor authentication, so set up access early.
2. Do **not** attach evidence. DFS asks only for the form, plus the sections, description and timeline in an acknowledgment.
3. Keep the emailed receipt number. It is the only confirmation, and a license renewal may need it.
4. No email? Write to `CyberRegSupport@dfs.ny.gov`.

DFS publishes step-by-step instructions on its [submissions page](https://www.dfs.ny.gov/cybersecurity/submissions). Use the wording of the DFS form; do not write your own certification text.

### 4. Afterwards

- Keep everything that supports the filing for **five years** (500.17(b)(3)): records, data, areas that needed improvement, and remediation plans with timelines.
- Track the fixes promised in an acknowledgment. Missing them affects the next filing.

## Submission-ready checklist

- [ ] Exemption and Class A status confirmed for the year; Notice of Exemption still correct
- [ ] Evidence for each applicable section, dated within the year
- [ ] Lapses listed, with a written view on materiality
- [ ] Written CISO report delivered to the senior governing body during the year, if 500.4 applies
- [ ] Compensating controls approved in writing by the CISO, and reviewed within the last 12 months where the section requires it: 500.7(c)(2), 500.12(b) and 500.15(b). 500.14(b) sets no yearly review
- [ ] Incidents and extortion payments during the year were notified, or the reason why no notice was due is on file
- [ ] For an acknowledgment: every section, the nature and extent, and a timeline or completion date
- [ ] Both signatories have reviewed the evidence
- [ ] DFS Portal access works
- [ ] Evidence stored for five years

## Common mistakes

- **Certifying because it is fixed now.** The filing is about the whole previous year.
- **Certifying to avoid an acknowledgment.** Providing false or misleading information is one of the factors DFS considers for penalties (500.20(c)).
- **Leaving out limited-exemption entities.** They file every year.
- **Filing a Notice of Exemption every year.** It stays valid until something changes; amend or terminate it then.
- **Mixing up deadlines.** April 15 is for this filing. Incidents have a 72-hour limit and extortion payments a 24-hour limit.

## Enforcement

A single prohibited act or failure to act is a violation, and so is failing to comply materially with any section for 24 hours (500.20(b)). For penalties, DFS considers 16 listed factors, including cooperation, good faith, history, harm to consumers and false information. Leave penalty amounts to counsel; they depend on the law under which the entity is licensed.

## Examples

```bash
/nydfs:certification 2027 pre-assessment
/nydfs:certification 2027 board-preparation
/nydfs:certification 2027 submission-ready
```
