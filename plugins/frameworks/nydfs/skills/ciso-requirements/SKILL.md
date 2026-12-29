---
name: ciso-requirements
description: What 23 NYCRR 500.4 and related sections require of the CISO and the senior governing body, including outsourced CISOs and written approvals
---

# NYDFS CISO Requirements

Explains the CISO's role under 23 NYCRR 500.4 and lists every task that other sections give the CISO.

## Usage

```bash
/nydfs:ciso-requirements [employee|affiliate|third-party] [qualifications|responsibilities|reporting]
```

## Arguments

- **Employment** (optional, first argument): who employs the CISO.
- **Focus** (optional, second argument): one topic. Defaults to all.

## Who needs a CISO

Every covered entity that has no exemption from 500.4. Entities with a limited exemption under 500.19(a), (c) or (d) are exempt from it. They still file every year. If such an entity has a CISO anyway, the CISO signs with the highest-ranking executive; if not, the senior officer responsible for the cybersecurity program does (500.17(b)(2)).

## Qualifications

The regulation asks for "a qualified individual" who oversees and implements the program and enforces the policy (500.1(c)). It names **no** degree, certification, number of years or job title. DFS confirms that a person who does this work signs as CISO, whatever the title says.

Keep evidence of why the person is qualified for this entity: experience, training, and enough authority and time. Certifications such as CISSP or CISM can support that but are not required.

## Employee, affiliate or third party

All three are allowed (500.4(a)). If the CISO works for an affiliate or a vendor, the covered entity must:

1. stay responsible for compliance;
2. designate a **senior member of its own personnel** to direct and oversee the provider;
3. require the provider to maintain a cybersecurity program that protects the covered entity as the regulation requires.

For a third-party CISO also check:

- the contract states time, authority, access to the senior governing body, and who prepares the annual filing;
- the provider goes through the third-party process (500.11);
- the person can see enough to sign the annual filing.

## Reporting

| Duty | Frequency | Source |
|---|---|---|
| **Written** report to the senior governing body | At least annually | 500.4(b) |
| Report on material issues, such as significant events or changes to the program, to the senior governing body or senior officers | In good time, when they occur | 500.4(c) |

The written report covers, as applicable: confidentiality of nonpublic information and integrity and security of systems; policies and procedures; material cybersecurity risks; how effective the program is; material events in the period; and plans to fix material inadequacies.

The **senior governing body** is the board, a board committee or an equivalent body. If neither exists, it is the senior officers responsible for the program (500.1(q)). A report to an authorized board committee meets the requirement.

The regulation sets no reporting line, such as to the CIO or CEO, and no quarterly rhythm. These are choices for the entity. Independence from the function under review is a good reason to look at the reporting line.

## What the senior governing body must do

500.4(d) gives it its own duties:

- understand cybersecurity well enough to exercise oversight; advisors are allowed
- require management to develop, implement and maintain the program
- receive and review management reports regularly
- confirm that management has allocated sufficient resources

Evidence: minutes that show questions and decisions, not only that a report was received.

## Tasks other sections give the CISO

| Task | Frequency | Source |
|---|---|---|
| Approve in writing compensating controls that are reasonably equivalent to MFA or more secure | Review at least annually | 500.12(b) |
| Approve in writing effective compensating controls where encryption **at rest** is infeasible | Review the feasibility of encryption **and** the effectiveness of the controls at least annually | 500.15(b) |
| Class A: approve in writing that blocking common passwords is infeasible, and reasonably equivalent or more secure controls instead | At least annually | 500.7(c)(2) |
| Class A: approve in writing reasonably equivalent or more secure controls instead of endpoint detection or centralized logging | No frequency stated; review annually with the others | 500.14(b) |
| Review, assess and update application security procedures (or a qualified designee) | At least annually | 500.8(b) |
| Sign the annual filing with the highest-ranking executive | By April 15 | 500.17(b)(2) |

There is no CISO approval for sending nonpublic information unencrypted over external networks. 500.15(b) covers data at rest only.

## When the CISO changes

The regulation has **no** requirement to notify DFS of a new CISO, and no notice period. Earlier versions of this plugin described one; it does not exist. Do this instead:

- designate the successor or an interim CISO without a gap, in writing
- report the change to the senior governing body if it is material (500.4(c))
- have the new CISO review open compensating controls and approvals
- collect the outgoing CISO's evidence for the year, because the successor signs the filing
- check whether a license condition or an agreement with DFS requires a notice

## Output

1. **Designation**: who, employed by whom, and since when
2. **Evidence of qualification** and authority
3. **Duties** from the tables above, each with the last date done and the next date due
4. **Gaps**, with the section
5. For affiliate and third-party CISOs: the overseeing senior member and the contract terms

## Examples

```bash
/nydfs:ciso-requirements
/nydfs:ciso-requirements third-party
/nydfs:ciso-requirements employee reporting
```
