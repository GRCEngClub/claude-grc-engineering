---
name: evidence-checklist
description: Evidence checklist for the Swiss Federal Act on Data Protection, organized by article, with retention periods and what connectors can collect
---

# Swiss FADP Evidence Checklist

Lists the evidence that shows a private controller or processor meets the Swiss Federal Act on Data Protection (FADP) and the Data Protection Ordinance (DPO). The SCF crosswalk maps 35 SCF controls to 90 FADP items. This checklist adds the Swiss artifacts that the crosswalk does not name.

Run `/ch-fadp:scope` first: items marked *conditional* apply only when the scope says they are triggered.

## Usage

```bash
/ch-fadp:evidence-checklist [--area=governance|transparency|security|processors|transfers|breach|rights] [--role=controller|processor]
```

## Arguments

- `--area` (optional): restrict the checklist to one area. Defaults to all.
- `--role` (optional): `controller` (default) or `processor`. For a processor, keep governance, security, processors, transfers and breach, and drop the items marked *controller*.

## Output

A Markdown checklist grouped by area. For each item: the article, the evidence, whether it is conditional, and whether a connector can collect it or an owner has to supply it.

## Governance

- **Record of processing activities** (Art. 12), *conditional below 250 employees*. The controller's record needs the controller's identity, purposes, categories of data subjects and data, categories of recipients, retention period or its criteria where possible, a general description of the security measures where possible, and for disclosure abroad the country and the guarantee. The processor's record names the processor and the controller, the categories of processing, the security measures and the disclosures abroad.
- **Exemption note** when no record is kept: headcount on 1 January, and the finding that there is no large volume of sensitive data and no high-risk profiling (DPO Art. 24).
- **Retention schedule and proof of deletion or anonymization** once data is no longer needed (Art. 6 para. 4).
- **Accuracy procedure**: how wrong or incomplete data is found and corrected (Art. 6 para. 5).
- **Design and default settings review** for systems that process personal data, made at the planning stage (Art. 7). *Controller.*
- **Data protection impact assessments** (Art. 22), *conditional, controller*: description of the processing, assessment of the risks to personality and fundamental rights, and the measures. Keep each one for at least two years after the processing ends (DPO Art. 14).
- **FDPIC opinion**, or the record that the data protection officer was consulted instead (Art. 23), *conditional*.
- **Data protection officer file**, *voluntary for private controllers*. To rely on the exemption from consulting the FDPIC, show independence, no conflicting tasks, expertise, published contact details and the notification to the FDPIC (Art. 10 para. 3).
- **Representative in Switzerland**: the mandate, and the published name and address (Art. 14), *conditional*.
- **Justification register** for processing that would otherwise breach personality rights: consent, overriding private or public interest, or law (Arts. 30 and 31).

## Transparency

- **Privacy notices** covering every collection, including data that comes from third parties (Art. 19): identity and contact details of the controller, purpose, recipients or their categories, categories of data when it was not collected from the person, and for disclosure abroad the country and the guarantee or exception.
- **Timing evidence for data obtained indirectly**: information within one month of receipt, or at the first disclosure if that is earlier (Art. 19 para. 5).
- **Record of any exception used** under Art. 20.
- **Automated decision notices**, and the procedure that lets a person state their view and have a human review the decision (Art. 21), *conditional*.
- **Consent records** where consent is relied on: specific, voluntary, informed, and explicit for sensitive data and high-risk profiling (Art. 6 paras. 6 and 7).

## Security

The ordinance sets minimum requirements, and willfully failing to meet them is a criminal offence (Art. 61 let. c), so keep the reasoning as well as the settings.

- **Protection needs and risk assessment** (DPO Art. 1), reviewed over the whole life of the processing.
- **Confidentiality** (DPO Art. 3 para. 1): access rights by task, physical access control, and protection of systems against unauthorized use.
- **Availability and integrity** (DPO Art. 3 para. 2): media, storage and transport controls, tested restoration, fault reporting, and patching of known critical vulnerabilities.
- **Traceability** (DPO Art. 3 para. 3): who entered or changed what and when, to whom data was disclosed, and detection of and response to breaches.
- **Logs** (DPO Art. 4), *conditional*: access, storage, alteration, disclosure, deletion and destruction, with the person, the type, date and time of processing and any recipient. Keep them for at least one year, separate from the system that processes the data.
- **Processing regulations** (DPO Art. 5), *conditional*: internal organization, processing and control procedures, and security measures, kept up to date.

## Processors

- **Contract or statutory basis** for every processor (Art. 9 para. 1), and the check that no duty of confidentiality forbids the assignment.
- **Due diligence on the processor's security** (Art. 9 para. 2).
- **Approval of sub-processors**: specific or general. With general approval, keep the change notices and the chance to object (DPO Art. 7).

## Transfers

Only the register applies to every transfer. Of the rest, collect what the mechanism of each transfer needs. The other items are not applicable, not missing.

- **Transfer register**: recipient, country, data categories, and the mechanism used (Arts. 16 and 17).
- **Adequacy check**, *if the transfer relies on adequacy*: DPO Annex 1, with the date of the version checked. The Federal Council decides on adequacy. For US recipients, keep proof of an active Swiss-US Data Privacy Framework certification.
- **Standard clauses**, *if used*, that the FDPIC has approved, issued or recognized (Art. 16 para. 2 let. d). The FDPIC recognizes the EU standard contractual clauses (Decision 2021/914) **with the adaptations needed for Swiss law**, so keep the signed Swiss addendum together with the clauses.
- **Own contractual clauses**, *if used*: proof that the FDPIC was notified beforehand (Art. 16 para. 2 let. b), and that they cover the minimum content of DPO Art. 9.
- **Binding corporate rules**, *if used*: the approval by the FDPIC or by the authority of an adequate country (Art. 16 para. 2 let. e).
- **Assessment of the recipient country's law**, *for clauses and corporate rules*, and the measures that make sure the recipient complies (DPO Arts. 9 para. 2 and 10 para. 1).
- **Exceptions** under Art. 17, *if used*, with the facts for each disclosure.

## Breach

- **Breach procedure**: for a controller, the high-risk test, the people who decide, and the reporting route to the FDPIC (Art. 24 para. 1). For a processor, how each breach reaches the controller as quickly as possible (Art. 24 para. 3).
- **Breach register**, *controller*: circumstances, effects and measures for each incident. Keep the documentation of a reported breach for at least two years from the report (DPO Art. 15 para. 4).
- **FDPIC reports**, *controller*: nature, time and duration, categories and approximate amounts of data and people, consequences, measures, and a contact person (DPO Art. 15 para. 1).
- **Decision on informing data subjects**, *controller*, with the reason (Art. 24 paras. 4 and 5).
- **Processor notices** to the controller, *processor*, and the time each was sent (Art. 24 para. 3).

## Rights

- **Access request log**: date received, identity check, date answered. The deadline is 30 days (Art. 25 para. 7, DPO Art. 18). A delay, refusal or restriction has to be communicated within the same 30 days, with the reason (Art. 26 para. 4).
- **Answer template** that covers the minimum content of Art. 25 para. 2.
- **Fee decisions**: free by default. A contribution of at most CHF 300 is possible for disproportionate effort, announced beforehand (DPO Art. 19).
- **Portability requests**: data the person disclosed, in a conventional electronic format (Art. 28).
- **Correction, deletion and objection requests**, and the outcome (Arts. 30 para. 2 let. b and 32).

## What connectors can collect

- Access rights, MFA and administrators: `okta-inspector`, `aws-inspector`, `gcp-inspector`, `azure-inspector`.
- Encryption, public access to storage, and whether logging is configured: the cloud inspectors.
- Change control settings, and whether vulnerability alerts are switched on: `github-inspector`.

The cloud inspectors do **not** check backups, log retention or replication. They name a region for some resources only, for example never for S3 buckets, so they cannot fill the transfer register. Ask an owner for these.

The record of processing, notices, contracts, transfer mechanisms, impact assessments and breach decisions are documents. List them for an owner instead of marking them as failed.
