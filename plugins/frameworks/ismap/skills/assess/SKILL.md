---
name: assess
description: Assess a cloud service's readiness for ISMAP, the Japanese government's cloud security assessment program
---

# ISMAP Assessment

Evaluates how ready a cloud service is for an audit and registration under the Information System Security Management and Assessment Program (ISMAP).

## Usage

```bash
/ismap:assess [full|iso-mapping|readiness] [--sources=<connector-list>]
```

Delegates the control part to:

```bash
/engineer:gap-assessment "ISMAP" [--sources=<connector-list>]
```

## Arguments

- **Scope** (optional, first argument):
  - `full` (default): criteria, application documents and data location
  - `iso-mapping`: only what an existing ISO/IEC 27001 or 27017 implementation already covers, using `/ismap:iso-mapping`
  - `readiness`: only the application documents and the timeline, using `/ismap:registration`
- `--sources=<connector-list>` (optional): uses the cached findings of these connectors only. Defaults to all connectors with cached findings. It does not collect anything, so run `/<connector>:collect` first when current evidence is needed.

## What is assessed

| Part | Source | Rule |
|---|---|---|
| Governance criteria | Chapter 3 of the ISMAP control criteria, based on ISO/IEC 27014 | All must be implemented |
| Management criteria | Chapter 4, based on ISO/IEC 27001 | All must be implemented |
| Control criteria | Chapters 5 to 18, based on ISO/IEC 27002 and 27017, the government's common security standards and NIST SP 800-53 | Every control objective applies unless there is a reasonable explanation. Detailed controls are chosen by risk; those marked `.B` or `.PB` apply in principle. |
| Extra information | Registration rules, section 3.4 | Must be disclosed |

The control criteria follow the 2013 structure of ISO/IEC 27001 Annex A. A revision based on the 2022 edition is planned for May 2027. `/ismap:iso-mapping` explains how to prepare for both.

## Output

1. **Verdict**: ready for audit, ready after named corrections, or not ready, with the blocking items first
2. **Results by chapter**: evidenced, partly evidenced, no evidence, or not applicable with the reason
3. **Document gaps** from `/ismap:evidence-checklist`
4. **Location and foreign law** from `/ismap:data-residency`
5. **Plan** with owners and dates, working back from the audit period

## How to rank the gaps

1. Governance and management criteria: a finding here blocks registration.
2. Control objectives with no control at all, and detailed controls left out without a reason, those marked `.B` or `.PB` first.
3. Controls that exist but have no evidence for the whole audit period.
4. Missing application documents.

## Notes for the assessor

- The crosswalk covers 1,312 ISMAP items with 249 SCF controls, so one SCF control stands for many detailed controls. Use it to find weak areas. It does not replace the control-by-control statement.
- An ISO/IEC 27001 certificate is useful evidence, not a pass.
- Only a registered audit institution can perform the ISMAP audit. Say "evidenced" and "no evidence" rather than "compliant".

## Examples

```bash
/ismap:assess
/ismap:assess full --sources=aws-inspector,okta-inspector
/ismap:assess iso-mapping
```
