---
name: assess
description: Singapore PDPA gap assessment via the SCF crosswalk, reported by the obligations in the act
---

# Singapore PDPA Assessment

Runs a gap assessment against Singapore's **Personal Data Protection Act 2012 (PDPA)** by delegating to `/engineer:gap-assessment` with the framework's SCF identifier, then reports the results by PDPA obligation.

Run `/singapore-pdpa:scope` first, so that each activity has a role. A data intermediary with a written contract is assessed against three obligations, not ten.

## Usage

```bash
/singapore-pdpa:assess [--obligation=<name>] [--sources=<connector-list>]
```

Delegates to:

```bash
/engineer:gap-assessment "apac-sgp-pdpa-2012" [--sources=<connector-list>]
```

## Arguments

- `--obligation=<name>` (optional): limit the report to `consent` (ss 13 to 17), `purpose` (s 18), `notification` (s 20), `access` (ss 21, 22 and 22A), `accuracy` (s 23), `protection` (s 24), `retention` (s 25), `transfer` (s 26), `breach` (ss 26A to 26E) or `accountability` (ss 11 and 12).
- `--sources=<connector-list>` (optional): uses the cached findings of these connectors only. Defaults to all connectors with cached findings. It does not collect anything, so run `/<connector>:collect` first when current evidence is needed.

## Output

1. **Scope summary**: activities, roles, and obligations that do not apply.
2. **Results by obligation**: evidenced, partly evidenced, no evidence, or not applicable, with the evidence and the SCF controls behind it.
3. **Document gaps**: items that no connector can test, each with an owner.
4. **Remediation plan**, with the Protection Obligation and breach readiness first.

## How to rank the gaps

- **Protection (s 24)** comes first. It is the obligation at stake when a breach is investigated, and good policies do not make up for weak security.
- **Breach readiness** comes next, because the time limits are short: a reasonable and quick assessment, then 3 calendar days to tell the Commission.
- **Accountability** gaps are cheap to close and visible from outside. A missing data protection officer contact can be found by anyone who looks at the website.
- **The maximum financial penalty** for the data protection provisions is 10 % of annual turnover in Singapore for organizations whose turnover there exceeds S\$10 million, and S\$1 million for all others (s 48J, for contraventions since 1 October 2022). The Commission can also give directions, and people who suffer loss can sue.

## Notes for the assessor

- **The crosswalk is coarse.** 30 SCF controls map to 14 PDPA items, so a green result says little about consent, notices or transfers. Use `/singapore-pdpa:evidence-checklist` for those.
- **There is no mandatory certificate or audit cycle.** The Data Protection Trustmark is voluntary. Reassess when purposes, vendors or countries change.
- **Overlap with GDPR**: security, access, processor contracts and breach handling carry over. Consent and its exceptions, the breach test of 500 people, the 3 calendar days counted from the assessment, and the Do Not Call rules do not.
- **Overlap with ISO/IEC 27001 and SOC 2**: strong evidence for Protection, little for the rest.

Say "evidenced" and "no evidence" rather than "compliant". This is not legal advice.

## Further reading

- [PDPC](https://www.pdpc.gov.sg), including the Advisory Guidelines on Key Concepts in the PDPA (revised 29 April 2026)
- [PDPA 2012 on Singapore Statutes Online](https://sso.agc.gov.sg/Act/PDPA2012)
- [SCF API entry for this framework](https://grcengclub.github.io/scf-api/api/crosswalks/apac-sgp-pdpa-2012.json)
