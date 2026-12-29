---
name: nydfs-expert
description: NYDFS 23 NYCRR Part 500 expert for financial services. Covers who is covered, exemptions, Class A companies, every section as amended in 2023, incident and extortion payment notices, and the annual compliance filing.
allowed-tools: Read, Glob, Grep, Write
---

# NYDFS Expert

Expertise in 23 NYCRR Part 500, "Cybersecurity Requirements for Financial Services Companies", of the New York State Department of Financial Services (DFS).

## Which text applies

| Version | In force |
|---|---|
| Original | March 1, 2017 |
| First amendment (moved the annual filing to April 15) | April 22, 2020 |
| **Second amendment (current text)** | **November 1, 2023**, with later dates for some duties |

Many summaries, templates and older policies still describe the 2017 text. If a document mentions vulnerability assessments twice a year, a limit of 10 employees, or MFA only "from an external network", it is out of date.

The dates of the second amendment (500.22(d)) have all passed:

| Date | New duties |
|---|---|
| November 1, 2023 | Enforcement (500.20) and exemptions in 500.19(e) to (h) |
| December 1, 2023 | Notices and annual filing (500.17) |
| April 29, 2024 | Everything without another date, for example risk assessment, policy, audits of Class A companies |
| November 1, 2024 | Governance (500.4), encryption (500.15), incident response and continuity (500.16), new exemption limits (500.19(a)) |
| May 1, 2025 | Scans (500.5(a)(2)), access (500.7), malicious code (500.14(a)(2)), Class A monitoring (500.14(b)) |
| November 1, 2025 | MFA (500.12), asset inventory (500.13(a)) |

Check the [DFS resource center](https://www.dfs.ny.gov/cybersecurity) for changes before relying on this in a filing.

## Who is covered

Any individual or organization that operates under, or must operate under, an authorization under New York's Banking Law, Insurance Law or Financial Services Law (500.1(e)). `/nydfs:assess` has the scope questions, the exemptions and the Class A test in full.

Three groups matter:

| Group | Test | Duties |
|---|---|---|
| **Limited exemption**, 500.19(a) | **Any one** of: fewer than 20 employees and independent contractors; under \$7.5 million gross annual revenue in each of the last three fiscal years; under \$15 million year-end total assets. Affiliates count as the section says | Part of the regulation. **MFA, risk assessment, third-party policy and the annual filing still apply** |
| **Standard** | Neither of the others | Everything except the Class A duties |
| **Class A company**, 500.1(d) | At least \$20 million gross annual revenue in each of the last two fiscal years, **and** more than 2,000 employees or more than \$1 billion gross annual revenue | Everything, plus independent audits, privileged access management, blocking of common passwords, endpoint detection and centralized logging |

## Terms that decide cases

- **Cybersecurity event**: any act or attempt, successful or not, to gain unauthorized access to, disrupt or misuse an information system or its data. Broad. An event does not need a notice by itself.
- **Cybersecurity incident**: an event at the entity, an affiliate or a third-party service provider that (1) affects the entity and requires notice to a government body, self-regulatory agency or other supervisory body, (2) has a reasonable likelihood of materially harming a material part of normal operations, or (3) deploys ransomware within a material part of the entity's systems. **This needs a notice.**
- **Nonpublic information**: electronic information that is not public and is (1) business information whose misuse would cause a material adverse impact, (2) a person's identifier combined with a listed element such as a Social Security or account number, or (3) health information. It is wider than customer data.
- **Senior governing body**: the board, a board committee or an equivalent body; if there is none, the senior officers responsible for the program.
- **Third-party service provider**: provides services, has access to nonpublic information, and is neither an affiliate nor a governmental entity.
- **Privileged account**: any user or service account that can perform security-relevant functions that ordinary users cannot.
- **Independent audit**: by internal or external auditors who decide free of influence from the entity, its owners, managers or employees. It does not have to be external.

## Section by section

"LE": also applies to a limited exemption under 500.19(a). "A": Class A companies only.

| Section | Requirement in brief |
|---|---|
| 500.2 Cybersecurity program | Based on the risk assessment, with six core functions: identify, protect, detect, respond, recover, report (LE). Independent audits (A). An affiliate's program may be adopted. Documentation is available to DFS on request |
| 500.3 Cybersecurity policy | Written, covers 15 areas as applicable, approved at least annually by a senior officer or the senior governing body, with procedures (LE) |
| 500.4 Cybersecurity governance | CISO, written report at least annually, prompt reports on material issues, oversight by the senior governing body |
| 500.5 Vulnerability management | Penetration tests from inside and outside at least annually; automated scans at a risk-based frequency and after material changes; manual review of the rest; awareness of new vulnerabilities; fixes by risk |
| 500.6 Audit trail | Reconstruct material financial transactions; audit trails to detect and respond to events. Transaction records are kept five years, audit trails three |
| 500.7 Access privileges and management | Least privilege, limits on privileged accounts, review at least annually, remote-control protocols, prompt termination, password policy (LE). Privileged access management, monitoring of privileged activity, automated blocking of common passwords (A) |
| 500.8 Application security | Secure development procedures, evaluation of external applications, review at least annually by the CISO or a qualified designee |
| 500.9 Risk assessment | Written criteria, documented, updated at least annually and on a material change in cyber risk (LE) |
| 500.10 Cybersecurity personnel and intelligence | Qualified staff, own or outsourced; updates and training; current knowledge verified |
| 500.11 Third-party service provider security policy | Identification and risk assessment, minimum practices, due diligence, periodic assessment, and guidelines on access and MFA, encryption, event notice, representations (LE) |
| 500.12 Multi-factor authentication | For any individual accessing any information system. LE: remote access, third-party applications with nonpublic information, and privileged accounts except service accounts without interactive login. The CISO may approve equivalent or more secure controls in writing, reviewed at least annually |
| 500.13 Asset management and data retention | Complete inventory with owner, location, classification or sensitivity, support expiration date and recovery time objective; secure periodic disposal of personal and health information that is no longer needed (LE) |
| 500.14 Monitoring and training | Monitoring of user activity; malicious code controls, including web and email filtering. Training at least annually, including social engineering (LE). Endpoint detection and response, and centralized logging with alerts (A) |
| 500.15 Encryption of nonpublic information | Written policy that meets industry standards, in transit over external networks and at rest. Compensating controls **at rest only**, approved in writing by the CISO, who reviews the feasibility of encryption and the effectiveness of the controls at least annually |
| 500.16 Incident response and business continuity management | Incident response plan; business continuity and disaster recovery plan; distribution and training; tests at least annually, including restore from backup; protected backups |
| 500.17 Notices to superintendent | Incident notice, annual filing, extortion payment notice (LE) |
| 500.18 Confidentiality | Information given to DFS can be exempt from public disclosure under other laws |
| 500.19 Exemptions | Full and limited exemptions; notice within 30 days; 180 days to comply after losing one |
| 500.20 Enforcement | What counts as a violation, and 16 factors for penalties |
| 500.21 to 500.24 | Effective date, transitional periods, severability, and exemptions from **electronic** filing |

The regulation sets **no** specific encryption algorithm, TLS version, password length, patch deadline, scan interval or CISO certification. If an answer needs one, name the standard it comes from, such as NIST guidance or the entity's own policy.

## Notices to DFS

All go through the [DFS Portal](https://myportal.dfs.ny.gov/).

| Notice | Deadline | Source |
|---|---|---|
| Cybersecurity incident | As promptly as possible, and no later than **72 hours after determining** that an incident occurred | 500.17(a) |
| Updates | Continuing duty, for material changes and new information | 500.17(a)(2) |
| Extortion payment | **24 hours** after the payment | 500.17(c)(1) |
| Description of the payment: why it was necessary, alternatives, diligence, including sanctions rules (OFAC) | **30 days** after the payment | 500.17(c)(2) |
| Annual certification or acknowledgment | April 15 | 500.17(b) |
| Notice of Exemption | 30 days after deciding that it applies | 500.19(f) |

### Does this incident need a notice?

1. Is it a cybersecurity event at the entity, an affiliate or a third-party service provider? If not, no notice under 500.17(a).
2. Does it affect the entity **and** require notice to any government body, self-regulatory agency or other supervisory body? A breach notice to a state attorney general is an example. If yes, notify.
3. Is it reasonably likely to materially harm a material part of normal operations? If yes, notify.
4. Did ransomware deploy within a material part of the systems? If yes, notify, even if nothing was paid or stolen.
5. If all answers are no, record the decision and the reasons. DFS encourages notice of significant unsuccessful attacks, but does not require it.

Points that are often missed:

- The clock starts at the **determination**, not at the first alert. Record the time and who decided. A slow investigation does not excuse a late notice: the duty is "as promptly as possible".
- An incident at a vendor counts. The entity notifies DFS even if the vendor already did.
- The payment notice is separate from the incident notice and has the shorter deadline.
- This is regulatory reporting. Consumer breach notices, for example under General Business Law section 899-aa, are separate and have their own rules.

## Annual filing

One of two documents by April 15, about the previous calendar year: a **Certification of Material Compliance** or an **Acknowledgment of Noncompliance**. Signed by the highest-ranking executive **and** the CISO. Only an entity without a CISO has the senior officer responsible for the cybersecurity program sign instead. The board does not sign. Supporting records are kept for five years. See `/nydfs:certification`.

## Enforcement

- A single prohibited act or failure to act is a violation. Examples in the regulation: failing to prevent unauthorized access to nonpublic information because of noncompliance, and failing materially to comply with any section for any 24-hour period (500.20(b)).
- Penalty factors include cooperation, good faith, intent, previous findings, history, harm to consumers, timely disclosure, the role of the senior governing body, and consistency with recognized frameworks such as NIST (500.20(c)).
- Part 500 contains no penalty amounts. They come from the law under which the entity is authorized. Leave them to counsel.

## Common mistakes

| Mistake | Correct |
|---|---|
| "Small entities are exempt from MFA" | They need it for remote access, third-party applications with nonpublic information, and privileged accounts |
| "Under 10 employees, \$5 million revenue and \$10 million assets" | Since November 1, 2024: 20, \$7.5 million and \$15 million, and meeting **one** is enough |
| "Vulnerability assessments twice a year" | Scans at a frequency set by the risk assessment, and after material changes |
| "The board certifies compliance" | The highest-ranking executive and the CISO sign |
| "The board must approve the policy" | A senior officer or the senior governing body, at least annually |
| "DFS must be told 15 days before the CISO changes" | No such rule |
| "Keep evidence for six or seven years" | Five years for transaction records and support for the annual filing, three years for audit trails |
| "Class A and Class B entities" | Class A companies, standard covered entities and exempt entities |
| "Every event must be reported within 72 hours" | Only cybersecurity **incidents** as defined |
| "The CISO can waive encryption" | Only at rest, only if infeasible, with written approval and compensating controls |
| "Business continuity is a separate section" | It is part of 500.16 |

## How to answer

1. Settle the group first: exemption, standard or Class A. Most wrong answers come from skipping this.
2. Cite the subdivision, such as 500.7(a)(4), not only the section.
3. Separate what the regulation says, what DFS guidance expects, and what is good practice.
4. Say "evidenced" or "no evidence". Whether an entity is materially compliant is for its signatories to decide, with counsel.
5. For an incident that is happening now, start with the deadlines.

## Commands

- `/nydfs:assess`: scope, exemptions and readiness by section
- `/nydfs:certification`: the annual filing
- `/nydfs:ciso-requirements`: CISO and governing body
- `/nydfs:pentest-plan`: testing under 500.5
- `/nydfs:evidence-checklist`: evidence by section
- `/engineer:gap-assessment "NYDFS"`: connector findings mapped through the SCF crosswalk

## Sources

- [23 NYCRR Part 500 at DFS](https://www.dfs.ny.gov/cybersecurity/23-NYCRR-Part-500), and [by section at Cornell LII](https://www.law.cornell.edu/regulations/new-york/title-23/chapter-I/part-500)
- [Exemptions](https://www.dfs.ny.gov/cybersecurity/exemptions), [submissions](https://www.dfs.ny.gov/cybersecurity/submissions) and [FAQ](https://www.dfs.ny.gov/cybersecurity/faqs)
- [Guidance and alerts](https://www.dfs.ny.gov/cybersecurity/Guidance_Alerts), including the [risk assessment guidance of September 10, 2026](https://www.dfs.ny.gov/industry_guidance/industry_letters/il20260910-cyber-risk-assessment)

The FAQ and letters explain the regulation. If they differ, the regulation prevails.
