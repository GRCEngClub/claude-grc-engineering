---
name: assess
description: Swiss Federal Act on Data Protection gap assessment via the SCF crosswalk, reported by FADP article
---

# Swiss FADP Assessment

Runs a gap assessment against the **Swiss Federal Act on Data Protection (FADP)** by delegating to `/engineer:gap-assessment` with the framework's SCF identifier, then reports the results by FADP article and adds the Swiss requirements that the crosswalk cannot test.

Run `/ch-fadp:scope` first. Several duties are conditional, and reporting a missing record of processing for a company that is exempt from it is a false finding.

## Usage

```bash
/ch-fadp:assess [--area=<area>] [--sources=<connector-list>]
```

Delegates to:

```bash
/engineer:gap-assessment "emea-che-fadp-2025" [--sources=<connector-list>]
```

## Arguments

- `--area=<area>` (optional): limit the report to `governance` (Arts. 6, 7, 10, 12, 14, 22, 23), `transparency` (Arts. 19 to 21), `security` (Art. 8, DPO Arts. 1 to 6), `processors` (Art. 9), `transfers` (Arts. 16 to 18), `breach` (Art. 24) or `rights` (Arts. 25 to 29 and 32).
- `--sources=<connector-list>` (optional), for example `aws-inspector,github-inspector,okta-inspector`: uses the cached findings of these connectors only. Defaults to all connectors with cached findings. It does not collect anything, so run `/<connector>:collect` first when current evidence is needed.

## Output

1. **Scope summary**: role, triggered duties, and duties that are not triggered, with the reason.
2. **Results by article**: evidenced, partly evidenced, no evidence, or not applicable, with the evidence and the SCF controls behind it.
3. **Criminal exposure list**: open gaps in the duties whose willful breach is punishable (see below). Put these first.
4. **Document gaps**: items that no connector can test, each with an owner.
5. **Remediation plan** ordered by risk to the people concerned, then by effort.

## How to rank the gaps

The FADP has no administrative fines. The Federal Data Protection and Information Commissioner (FDPIC) can order processing to be changed, suspended or stopped and data to be deleted (Art. 51). Separately, cantonal prosecutors can fine **individuals** up to CHF 250,000 for willful breaches. Those duties deserve attention first:

- information, automated decisions and access: false or incomplete information, or failing to inform (Art. 60 para. 1)
- cooperating with an FDPIC investigation (Art. 60 para. 2)
- disclosure abroad without a valid mechanism (Art. 61 let. a)
- using a processor without meeting Art. 9 paras. 1 and 2 (Art. 61 let. b)
- the minimum data security requirements of the ordinance (Art. 61 let. c)
- professional confidentiality (Art. 62) and FDPIC rulings that refer to the penalty (Art. 63)

Failing to keep a record of processing, to carry out an impact assessment or to report a breach is not itself on that list, but the FDPIC can order each of them.

## Notes for the assessor

- **An existing GDPR program covers most of this, not all of it.** Check the Swiss differences: naming the recipient countries in notices, the wider definition of sensitive data, Swiss adaptations in standard contractual clauses, a Swiss representative, and the ordinance's logging and processing regulations.
- **The crosswalk tests security well and law poorly.** Connector findings support Art. 8 and DPO Art. 3. They say nothing about notices, contracts or transfer mechanisms.
- **There is no certificate or periodic audit.** Certification under Art. 13 is voluntary. Reassess when processing, recipients or countries change, and recheck the 250-employee exemption every 1 January.
- **The SCF identifier ends in 2025** because of SCF's release naming. The act has applied since 1 September 2023. Do not change the identifier.

Say "evidenced" and "no evidence" rather than "compliant". This is not legal advice.

## Further reading

- [FADP, SR 235.1](https://www.fedlex.admin.ch/eli/cc/2022/491/en) and [DPO, SR 235.11](https://www.fedlex.admin.ch/eli/cc/2022/568/en), official English translations without legal force
- [FDPIC](https://www.edoeb.admin.ch/en)
- [SCF API entry for this framework](https://grcengclub.github.io/scf-api/api/crosswalks/emea-che-fadp-2025.json)
