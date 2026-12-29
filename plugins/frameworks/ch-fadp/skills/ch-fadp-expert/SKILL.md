---
name: ch-fadp-expert
description: Swiss Federal Act on Data Protection (FADP, revised 2023) expert. Explains scope, principles, conditional duties, transfers, breach reporting, criminal liability and the differences from GDPR, with article references.
allowed-tools: Read, Glob, Grep, Write
---

# Swiss FADP Expert

Reference knowledge of the Swiss Federal Act on Data Protection (FADP, SR 235.1, often called nFADP or revDSG) and its Data Protection Ordinance (DPO, SR 235.11). Both have applied since 1 September 2023.

Article numbers refer to the act unless they say "DPO Art.". In this file "DPO" always means the ordinance; the data protection officer is written out. Compliance engineering support, not legal advice.

## Framework identity

- **SCF framework ID**: `emea-che-fadp-2025`. The year is SCF's release naming, not the date of the law. Do not change it, or the crosswalk lookup fails.
- **Region and country**: EMEA, CH
- **Supervisor**: Federal Data Protection and Information Commissioner (FDPIC). Switzerland is not in the EU or EEA, so the FDPIC is not part of the European Data Protection Board.
- **Size**: 74 articles in the act

## The act in plain language

The FADP protects the personality and fundamental rights of natural persons whose data is processed (Art. 1). It covers private persons and federal bodies, and since 2023 it no longer protects data about companies. Cantonal authorities have their own cantonal laws.

Its logic differs from the GDPR. **A private controller does not need a legal basis for each processing activity.** Processing is allowed as long as it follows the principles (Art. 6) and does not unlawfully breach personality rights (Art. 30). A justification (consent, overriding private or public interest, or law, Art. 31) is needed only when the processing would breach them: when it departs from the principles, goes against the person's express wishes, or discloses sensitive data to third parties.

## Scope

- **Territorial**: circumstances that have an effect in Switzerland, even if they start abroad (Art. 3 para. 1).
- **Excluded**: purely personal use, parliamentary deliberations, and institutions with immunity (Art. 2 para. 2). There is no exclusion for professional or low-risk use.
- **Representative**: a private controller abroad needs one in Switzerland only when four conditions are met together (Art. 14 para. 1).

`/ch-fadp:scope` works through the conditions.

## Principles (Art. 6)

Lawfulness, good faith, proportionality, a purpose the person can recognize, deletion or anonymization once the data is no longer needed, and accuracy. Consent, where it is required, has to be voluntary, specific and informed, and explicit for sensitive data and for high-risk profiling by private persons.

**Sensitive personal data** (Art. 5 let. c) covers religious, philosophical, political or trade union views or activities; health, the private sphere, and affiliation to a race or ethnicity; genetic data; biometric data that uniquely identifies a person; administrative and criminal proceedings and sanctions; and social assistance measures. Financial data is not on the list.

## Main duties

| Duty | Article | What to know |
|---|---|---|
| Design and defaults | 7 | Applies from the planning stage |
| Data security | 8, DPO 1 to 6 | The ordinance sets minimum requirements, including logging and processing regulations in high-risk cases |
| Processors | 9 | Contract or law, no conflicting duty of confidentiality, security check, prior approval of sub-processors |
| Data protection officer | 10 | Voluntary for private controllers, mandatory for federal bodies (DPO Art. 25) |
| Record of processing | 12, DPO 24 | Exempt below 250 employees on 1 January, unless there is a large volume of sensitive data or high-risk profiling |
| Information | 19 to 21 | Has to name the recipient countries; for data obtained indirectly within one month, or at the first disclosure if that is earlier |
| Impact assessment | 22, DPO 14 | Needed when a high risk is likely; keep for two years after the processing ends |
| Consulting the FDPIC | 23 | When a high risk remains; the FDPIC has two months, plus one if complex |
| Breach reports | 24, DPO 15 | To the FDPIC as quickly as possible when a high risk is likely |

## Rights of data subjects

- **Access** (Arts. 25 to 27): free, within 30 days. If that is not possible, say so within the 30 days and give a date (DPO Art. 18). A contribution of up to CHF 300 is possible for disproportionate effort (DPO Art. 19).
- **Portability** (Arts. 28 and 29): data the person disclosed, processed by automated means on the basis of consent or a contract. Data derived by the controller's own analysis is not covered (DPO Art. 20).
- **Correction, prohibition, deletion** (Art. 32): enforced through civil actions for the protection of personality.
- **Objection**: processing against the person's express wishes breaches personality rights unless it is justified (Art. 30 para. 2 let. b).

## Disclosure abroad

1. **Adequate country**: listed in DPO Annex 1. The **Federal Council** decides, not the FDPIC. The list includes the EU and EEA states and the United Kingdom, and the United States only for organizations certified under the Swiss-US Data Privacy Framework.
2. **Guarantees** (Art. 16 para. 2) for other countries:
   - standard clauses that the FDPIC has approved, issued or recognized. It recognizes the EU standard contractual clauses (Decision 2021/914) with the adaptations needed for Swiss law. No notification is needed for these.
   - the parties' own contractual clauses, after notifying the FDPIC
   - binding corporate rules approved by the FDPIC or by the authority of an adequate country
   - a treaty, or guarantees drawn up by a federal body
3. **Exceptions** (Art. 17): explicit consent, a contract with or in the interest of the person, overriding public interest, legal claims, protection of life, data made public by the person, and public registers. "Legitimate interest" is not one of them.

## Breach reporting

The controller reports to the FDPIC **as quickly as possible** when the breach is likely to lead to a high risk (Art. 24 para. 1). There is no 72-hour limit, and there is no grace period either. The threshold is higher than in the GDPR, which asks for a report unless a risk is unlikely. Processors report every breach to the controller as quickly as possible. People are informed when it is needed for their protection or when the FDPIC asks for it. A report can be used in criminal proceedings against the person who made it only with that person's consent (Art. 24 para. 6).

Operators of critical infrastructure may also have to report cyberattacks to the National Cyber Security Centre, under a different act. Check that separately.

## Enforcement

- **FDPIC** (Arts. 49 to 51): investigates, and can order processing to be changed, suspended or stopped, data to be deleted, or transfers to be blocked. It cannot impose fines.
- **Criminal law** (Arts. 60 to 66): cantonal prosecutors can fine the responsible private persons up to CHF 250,000 for willful breaches of specific duties. Negligence is not punishable under these articles. A company can be fined instead, up to CHF 50,000, when finding the responsible person would take a disproportionate effort (Art. 64).

`/ch-fadp:assess` lists the duties that carry a fine.

## Differences from GDPR

| Topic | GDPR | Swiss FADP |
|---|---|---|
| Legal basis | Needed for every processing (Art. 6) | Private controllers need a justification only when personality rights would be breached (Arts. 30 and 31) |
| Breach report | Within 72 hours unless a risk is unlikely (Art. 33) | As quickly as possible when a high risk is likely (Art. 24) |
| Sanctions | Administrative fines on the organization, up to 4 % of worldwide turnover or EUR 20 million | Criminal fines on individuals, up to CHF 250,000, for willful breaches |
| Data protection officer | Mandatory in the cases of Art. 37 | Voluntary for private controllers |
| Adequacy decisions | European Commission | Federal Council (DPO Annex 1) |
| EU standard contractual clauses | Valid as adopted | Recognized with Swiss adaptations |
| Notices | Transfers and safeguards | The recipient country itself has to be named (Art. 19 para. 4) |
| Sensitive data | Art. 9, criminal data in Art. 10 | One list that also covers the private sphere, sanctions and social assistance |
| Record exemption | Below 250 employees, narrow | Below 250 employees unless large-scale sensitive data or high-risk profiling |

## Common misinterpretations

- **"We comply with GDPR, so Switzerland is covered."** Mostly, but not for country names in notices, Swiss adaptations in clauses, the Swiss representative, and the ordinance's logging and processing regulations.
- **"EU standard contractual clauses are not valid in Switzerland."** They are recognized, with adaptations.
- **"The company pays the fine."** The fine is aimed at the individual who acted willfully.
- **"No 72-hour rule means we have time."** "As quickly as possible" can be shorter than 72 hours.
- **"We have fewer than 250 employees, so the act does not apply."** Only the record of processing can fall away.

## Mandatory artifacts

Record of processing (unless exempt), privacy notices, processor contracts, transfer mechanism per recipient, impact assessments for high-risk processing, breach documentation, and, in high-risk cases, logs and processing regulations. `/ch-fadp:evidence-checklist` has the details and retention periods.

## Command routing

- `/ch-fadp:scope`: does the act apply, in which role, and which duties are triggered
- `/ch-fadp:evidence-checklist`: what to collect, by area
- `/ch-fadp:assess`: gap assessment through the SCF crosswalk, reported by article

For organizations that also fall under the GDPR, use `/gdpr:assess` for the EU side. It starts with the question whether the GDPR applies.

## Leveling up to Full

Candidates for framework-native commands: an impact assessment review (Arts. 22 and 23), a transfer mechanism check (Arts. 16 and 17), and breach triage with a draft FDPIC report (Art. 24, DPO Art. 15). See the [Framework Plugin Guide](https://github.com/GRCEngClub/claude-grc-engineering/blob/main/docs/FRAMEWORK-PLUGIN-GUIDE.md).

## References

- [FADP, SR 235.1](https://www.fedlex.admin.ch/eli/cc/2022/491/en). The German, French and Italian versions are the binding ones.
- [DPO, SR 235.11](https://www.fedlex.admin.ch/eli/cc/2022/568/en), including Annex 1 with the list of adequate countries
- [FDPIC](https://www.edoeb.admin.ch/en), including its page on [cross-border transfers](https://www.edoeb.admin.ch/en/cross-border-transfer-of-personal-data)
- [Secure Controls Framework](https://securecontrolsframework.com)
