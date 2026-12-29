---
name: evidence-checklist
description: Evidence checklist for Singapore's Personal Data Protection Act, organized by the obligations in the act
---

# Singapore PDPA Evidence Checklist

Lists the evidence that shows an organization meets the data protection obligations of Singapore's Personal Data Protection Act 2012 (PDPA). The SCF crosswalk maps 30 SCF controls to 14 PDPA items, which is coarse. This checklist adds the documents that the Personal Data Protection Commission (PDPC) describes in its guidelines.

The burden is on the organization: it has to be able to show that it complied when the Commission investigates.

## Usage

```bash
/singapore-pdpa:evidence-checklist [--obligation=<name>] [--role=organization|intermediary]
```

## Arguments

- `--obligation` (optional): `accountability`, `consent`, `notification`, `purpose`, `access`, `accuracy`, `protection`, `retention`, `transfer`, `breach` or `dnc`. Defaults to all.
- `--role` (optional): `organization` (default) or `intermediary`. A data intermediary needs only protection, retention and its part of breach, but only for work under a contract that is evidenced or made in writing (s 4(2)).

## Output

A Markdown checklist grouped by obligation. For each item: the section, the evidence, and whether a connector can collect it or an owner has to supply it.

With `--role=intermediary`, ask for the written contract of each activity before leaving anything out. It is the first item of the shorter checklist. For an activity without one, give the full checklist and list the missing contract as a gap.

## Accountability (ss 11 and 12)

- **Designation of the data protection officer**: at least one named person, with any delegation in writing (s 11(3) and (4)).
- **Public contact information** for that person: easy to find, usable from Singapore, and answered during Singapore business hours (s 11(5)).
- **Data protection policies and practices**, approved and in use (s 12(a)).
- **Complaint process** and complaint log (s 12(b)).
- **Staff communication and training records** (s 12(c)).
- **Information available on request** about the policies and the complaint process (s 12(d)).
- **Personal data inventory** and data flow map. The act does not name one, but the other obligations cannot be shown without it.
- **Data protection impact assessments** for higher-risk systems. Good practice, not a requirement of the act.

## Consent, notification and purpose (ss 13 to 18 and 20)

- **Consent records**: what the person was told, how consent was given, and when. For verbal consent, a written confirmation or note.
- **Notices** stating the purposes on or before collection, and the contact who can answer questions (s 20).
- **Proof that consent is not bundled**: a service must not require consent beyond what is reasonable to provide it (s 14(2)).
- **Withdrawal process** (s 16): how to withdraw, what the consequences are, and proof that processing stopped, including at intermediaries. The Commission treats 10 business days as a reasonable notice period as a rule of thumb.
- **Assessment for deemed consent by notification** (s 15A): no likely adverse effect, adequate notice, and a reasonable period to opt out.
- **Assessment for the legitimate interests exception** (First Schedule, Part 3): the interest, the adverse effects and mitigation, the balancing test, and the public statement that the exception is used. Keep the assessment for as long as the exception is relied on. It cannot be used for direct marketing messages.
- **Purpose review** showing that each use is one a reasonable person would consider appropriate (s 18).

## Access, correction and accuracy (ss 21 to 23)

- **Request log**: received, identity checked, answered, or refused with the reason. Answer as soon as reasonably possible. If that takes more than 30 days, tell the person within 30 days when the answer will come.
- **Use and disclosure information** for the year before the request (s 21(1)(b)).
- **Fee estimate** in writing before charging for access. Correction is free.
- **Preserved copy** of withheld data for at least 30 calendar days after a refusal, and longer if the Commission reviews it (s 22A).
- **Correction notices** to organizations that received the data in the year before the request (s 22(2)(b)).
- **Accuracy checks** for data used in decisions about people, or likely to be passed on (s 23).

## Protection (s 24)

- **Risk assessment** that takes account of the kind and amount of data, who can access it, and the harm a breach could cause.
- **Administrative measures**: confidentiality terms, security policies, training, need-to-know access.
- **Physical measures**: locked storage, visitor control, secure disposal.
- **Technical measures**: access control and MFA, encryption, patching, malware protection, network security, logging and monitoring, backups.
- **Tests and follow-up**: vulnerability scans, penetration tests, access reviews, and proof that findings were fixed.
- **Vendor oversight**: due diligence on data intermediaries, and written contracts that set the scope of the work and the security requirements.

## Retention (s 25)

- **Retention schedule** with a legal or business reason for each period. Keeping data "just in case" is not a reason. The act sets no fixed periods.
- **Disposal or anonymization records**, including for backups, paper and data held by intermediaries.

## Transfer (s 26)

- **Transfer register**: recipient, country, data, and whether the recipient acts as an intermediary.
- **Mechanism for each transfer**: a law, a contract with comparable protection that names the countries, binding corporate rules, or another binding instrument.
- **Certification of the recipient**, if that is the mechanism: Global CBPR or APEC CBPR, and for data intermediaries also Global PRP or APEC PRP. The certification has to be granted or recognized under the law of the destination country. Keep proof of that, and that it is current.
- **Contract terms** by type of recipient. An intermediary needs at least protection, retention and breach notification terms. Another organization also needs purpose, accuracy, policies, access and correction. The ASEAN Model Contractual Clauses are an accepted starting point.
- **Consent to transfer**, if that is used: the written summary of how the data will be protected abroad.

## Breach notification (ss 26A to 26E)

- **Breach plan** with roles, assessment steps and contacts.
- **Assessment record** for every suspected breach, with all the steps taken. The Commission expects the assessment to take no more than 30 calendar days in general.
- **Decision against both tests**: likely significant harm, either because prescribed data is involved or because the assessment shows it; or 500 or more people.
- **Notification to the Commission** as soon as practicable, and no later than 3 calendar days after deciding that the breach is notifiable, with reasons and evidence if it was late.
- **Notification to affected people**, where required, at the same time as the Commission or afterwards; or the exception relied on (remedial action, technological protection, or an instruction or waiver).
- **Intermediary notices**: when the intermediary learned of the breach, and when it told the organization.

## Do Not Call (Parts 9 and 9A)

- **Register checks** before marketing messages to Singapore numbers, or proof of clear and unambiguous consent.
- **Sender identification** in messages, and proof that the calling line identity is not hidden.

## What connectors can collect

Connectors in this repo cover part of the Protection Obligation:

- Access rights, MFA and administrators: `okta-inspector`, `aws-inspector`, `azure-inspector`, `gcp-inspector`.
- Encryption, public access to storage, and whether logging is configured: the cloud inspectors.
- Change control settings, and whether vulnerability alerts are switched on: `github-inspector`.

They do not check backups or lifecycle rules, and they name a region for some resources only. Everything else is documentary. List it for an owner instead of marking it as failed.
