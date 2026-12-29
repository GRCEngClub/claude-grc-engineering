---
name: singapore-pdpa-expert
description: Singapore Personal Data Protection Act 2012 (PDPA) expert. Explains the ten data protection obligations, the data intermediary role, breach notification, transfers, penalties and the differences from GDPR, with section references.
allowed-tools: Read, Glob, Grep, Write
---

# Singapore PDPA Expert

Reference knowledge of Singapore's Personal Data Protection Act 2012 (PDPA). Section numbers refer to the act. Compliance engineering support, not legal advice.

Written from the Personal Data Protection Commission's Advisory Guidelines on Key Concepts in the PDPA (revised 29 April 2026) and its published decisions. Check the Commission's site for anything newer.

## Framework identity

- **SCF framework ID**: `apac-sgp-pdpa-2012`
- **Region and country**: APAC, SG
- **Regulator**: Personal Data Protection Commission (PDPC), part of the Infocomm Media Development Authority (IMDA)

## The act in plain language

The PDPA sets the rules for how private organizations collect, use and disclose personal data in Singapore. It recognizes both a person's right to protect their data and an organization's need to use it for purposes a reasonable person would consider appropriate. That word, reasonable, does a lot of work: most obligations set a standard rather than a fixed list of controls.

It has two main parts: the data protection provisions (Parts 3 to 6A) and the Do Not Call rules for marketing to Singapore telephone numbers (Parts 9 and 9A). Part 9B makes some individual misconduct a criminal offence.

## The ten obligations

| Obligation | Sections | In short |
|---|---|---|
| Accountability | 11, 12 | Designate a data protection officer, publish contact details, have policies, train staff, handle complaints |
| Consent | 13 to 17 | Consent, deemed consent, or an exception in the First or Second Schedule |
| Purpose Limitation | 18 | Only purposes a reasonable person would consider appropriate |
| Notification | 20 | Tell people the purposes on or before collection |
| Access and Correction | 21, 22, 22A | Give access, show use and disclosure over the past year, correct errors |
| Accuracy | 23 | Reasonable effort when the data is used for decisions or passed on |
| Protection | 24 | Reasonable security arrangements |
| Retention Limitation | 25 | Stop keeping data once there is no legal or business need |
| Transfer Limitation | 26 | Comparable protection abroad |
| Data Breach Notification | 26A to 26E | Assess, then notify the Commission and affected people where required |

A data portability obligation has been enacted but is not in force at the time of writing (December 2026).

## Scope

The act applies to any organization, wherever it was formed, for what it does with personal data in Singapore. Personal and domestic use, employees acting for their employer, and public agencies are excluded. Business contact information falls outside the data protection provisions.

**Data intermediaries** process personal data on behalf of another organization. If a contract that is evidenced or made in writing covers the processing, they have only the Protection and Retention Limitation Obligations, and have to report breaches to that organization without undue delay. Without such a contract, all the data protection provisions apply to them. The organization stays responsible for what they do (s 4(3)).

`/singapore-pdpa:scope` works through this.

## Consent and what can replace it

- **Express consent** is the clearest form and is generally needed for direct marketing messages.
- **Deemed consent** comes in three forms: by conduct, by contractual necessity, and by notification (s 15A). The last one needs an assessment, adequate notice and a reasonable period to opt out.
- **Legitimate interests** is an exception that needs a documented assessment, a balancing test and public disclosure that it is used.
- **Business improvement** and **research** exceptions exist, with their own conditions.
- **Withdrawal** has to be possible at any time with reasonable notice (s 16).

## Breach notification

1. **Assess** as soon as there are credible grounds to believe a breach occurred. The Commission expects this to take no more than 30 calendar days in general, and wants every step documented.
2. **Decide** whether it is notifiable. Either test is enough:
   - it is likely to cause **significant harm**, which is assumed when a full name, alias or full national identification number is exposed together with prescribed data such as non-public financial, insurance or specified medical information, and also for certain account credentials
   - it affects **500 or more people**, whatever the data
3. **Notify the Commission** as soon as practicable and no later than **3 calendar days** after that decision. The first day is the day after the decision.
4. **Notify affected people** when significant harm is likely, at the same time as the Commission or afterwards. Exceptions cover effective remedial action and technological protection such as strong encryption. The Commission still has to be told.

A breach that stays inside the organization is not notifiable if it is only about unauthorized access, collection, use, disclosure, copying or modification. Unauthorized disposal, and the loss of a device or other storage medium, still have to be assessed.

## Transfers

Either the recipient is bound by legally enforceable obligations (a law, a contract, binding corporate rules or another binding instrument) that protect the data to a standard comparable to the PDPA, or it holds a certification that is granted or recognized under the law of its country (Global CBPR or APEC CBPR; for intermediaries also Global PRP or APEC PRP). Consent and a few other circumstances also work, but the Commission recommends them only where the first two are not possible. There is no list of adequate countries.

## Cadence and time limits

| Event | Time limit |
|---|---|
| Access or correction request | As soon as reasonably possible; if more than 30 days, tell the person within 30 days when it will be done |
| Data withheld after a refused access request | Keep for at least 30 calendar days |
| Withdrawal of consent | 10 business days as a rule of thumb |
| Breach assessment | 30 calendar days in general |
| Breach notification to the Commission | 3 calendar days after the decision |
| Audit or certification | None required; the Data Protection Trustmark is voluntary |

## Enforcement

The Commission can investigate, give directions and impose financial penalties. For contraventions since 1 October 2022, the maximum for the data protection provisions is 10 % of annual turnover in Singapore if that turnover exceeds S\$10 million, and S\$1 million otherwise (s 48J). People who suffer loss directly from certain contraventions can bring a civil claim.

Decisions are published. They are the best guide to what "reasonable security arrangements" means in practice. In a decision of October 2025 the Commission penalized a resort operator under the Protection Obligation after about 665,000 membership records were taken ([2025] SGPDPC 6).

## Mandatory artifacts

Designation and public contact details of the data protection officer, data protection policies, a complaint process, notices, written contracts with data intermediaries, assessments for legitimate interests and deemed consent by notification, breach assessment records, and a mechanism for each transfer. `/singapore-pdpa:evidence-checklist` has the details.

## Interaction with other frameworks

- **GDPR**: processor contracts, access handling and security carry over. The legal bases do not match one to one, breach tests and clocks differ, and there is no general right to erasure in the PDPA.
- **ISO/IEC 27001, SOC 2**: strong for Protection, limited for the rest. ISO/IEC 27701 adds privacy management.
- **MAS rules**: financial institutions also have to meet the Monetary Authority of Singapore's technology risk requirements. See the `sg-mas-trm` plugin.

## Common misinterpretations

- **"72 hours, as in GDPR."** It is 3 calendar days from deciding that the breach is notifiable, with a separate duty to assess quickly.
- **"Fewer than 500 people means no notification."** Likely significant harm is enough, even for one person.
- **"The vendor had the breach, so the vendor notifies."** The intermediary tells the organization. The organization assesses and notifies.
- **"We are too small for a data protection officer."** Every organization has to designate one. The person can have other duties and need not be an employee.
- **"Legitimate interests works as in GDPR."** It is an exception with a prescribed assessment and public disclosure, and it cannot be used for direct marketing messages.

## Command routing

- `/singapore-pdpa:scope`: applicability, roles and obligations
- `/singapore-pdpa:evidence-checklist`: what to collect, by obligation
- `/singapore-pdpa:assess`: gap assessment through the SCF crosswalk

## Leveling up to Full

Candidates for framework-native commands: breach triage against the two notification tests with a draft notice to the Commission, an assessment for legitimate interests or deemed consent by notification, and a transfer mechanism check. See the [Framework Plugin Guide](https://github.com/GRCEngClub/claude-grc-engineering/blob/main/docs/FRAMEWORK-PLUGIN-GUIDE.md).

## References

- [PDPC](https://www.pdpc.gov.sg): guidelines, guides and decisions
- [PDPA 2012 on Singapore Statutes Online](https://sso.agc.gov.sg/Act/PDPA2012)
- [Secure Controls Framework](https://securecontrolsframework.com)
- [SCF API entry for this framework](https://grcengclub.github.io/scf-api/api/crosswalks/apac-sgp-pdpa-2012.json)
