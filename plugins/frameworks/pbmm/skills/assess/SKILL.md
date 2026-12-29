---
name: assess
description: Assess a cloud system's readiness for Canadian Protected B, Medium Integrity, Medium Availability (PBMM) workloads
---

# PBMM Assessment

Evaluates how ready a cloud system is to handle Government of Canada information categorized as Protected B, Medium Integrity, Medium Availability (PBMM).

## Usage

```bash
/pbmm:assess [protected-a|protected-b|protected-c] [readiness|gap-analysis|provider] [--sources=<connector-list>]
```

Delegates the control part to:

```bash
/engineer:gap-assessment "NIST-800-53-r5" [--sources=<connector-list>]
```

SCF publishes no crosswalk for the Canadian profiles, so NIST SP 800-53 is used as a proxy. The Canadian catalogue uses the same family and control numbers, with Canadian additions and its own values.

## Arguments

- **Category** (optional, first argument): defaults to `protected-b`. `/pbmm:profile-select` helps to choose.
- **Type** (optional, second argument):
  - `readiness` (default): the ten topics below
  - `gap-analysis`: every control in the profile, by family
  - `provider`: only what a cloud provider needs before a Cyber Centre assessment, see `/pbmm:cccs-guidance`
- `--sources=<connector-list>` (optional): uses the cached findings of these connectors only. Defaults to all connectors with cached findings. It does not collect anything, so run `/<connector>:collect` first when current evidence is needed.

## Which profile

| Profile | Use |
|---|---|
| CCCS Medium Cloud Control Profile (ITSP.50.103, Annex B) | Cloud services. 353 controls and enhancements, with values filled in, split between provider and client |
| Medium impact profile (ITSP.10.033-01), in effect since April 2, 2026 | Government systems in general. Replaces ITSG-33 Annex 4A Profile 1. Leaves most values to the organization |

Ask the department which one it uses, and which version. ITSG-33 itself has been replaced by the ITSP.10.033 series, but contracts and older security plans still cite it.

## The ten topics

These ten topics are **this toolkit's summary** for a first look at a cloud environment. They are not the profile, and passing them does not mean that the profile is met. The values come from the CCCS Medium Cloud Control Profile.

| Topic | Controls | What to check |
|---|---|---|
| PBMM-DATA-1 Location | SA-9(5) | Processing, storage and services are located in Canada, as the client's direction on data residency requires. See `/pbmm:data-residency` |
| PBMM-AC-1 Access control | AC-1, AC-2, AC-6 | Accounts are approved, reviewed and removed; least privilege |
| PBMM-AC-2 Multi-factor authentication | IA-2(1), IA-2(3), IA-2(11) | MFA for privileged accounts, and for remote access to any account. The 2026 profile selects MFA for non-privileged accounts too (IA-02(02)) |
| PBMM-AU-1 Audit logs | AU-2, AU-3, AU-6, AU-9, AU-11 | Provider: kept at least 90 days. Client: at least 3 months online and 6 months in storage, and 5 years for logs tied to an incident. Reviewed at least every 7 days |
| PBMM-SC-1 Encryption at rest | SC-12, SC-13, SC-28(1) | CSE-approved cryptography. In practice, modules validated under the Cryptographic Module Validation Program with the algorithms in ITSP.40.111 |
| PBMM-SC-2 Encryption in transit | SC-8(1), SC-13 | CSE-approved cryptography; see ITSP.40.062 for protocol settings |
| PBMM-SC-3 Network separation | SC-7 | Managed boundaries, default deny, separated environments |
| PBMM-RA-1 Vulnerabilities and patches | RA-5, SI-2 | Monthly scans. High risks fixed within 30 days and moderate within 90. Security updates installed within 30 days of release |
| PBMM-IR-1 Incidents | IR-3, IR-4, IR-6, IR-8 | Staff report within 2 hours; plan tested every year; reporting path to the department and the Cyber Centre |
| PBMM-CP-1 Backup and recovery | CP-4, CP-9 | Daily incremental and weekly full backups; contingency plan tested every year |

A department can set stricter values. Use those if they are in the contract or the security plan.

## Output

1. **Scope**: category, profile and version, service model, and what the provider covers
2. **Topic or control results**: evidenced, partly evidenced, no evidence, or not applicable, with the value it was checked against and who is responsible (provider or client)
3. **Document gaps** from `/pbmm:evidence-checklist`
4. **Plan of action and milestones**, which the profile requires to be updated every month (CA-5)
5. **Open decisions** for the authorizer

## Who decides

The Canadian Centre for Cyber Security (Cyber Centre) **assesses** cloud providers and writes a report. It does not certify a system or issue an authority to operate. The department's authorizer accepts the risk and authorizes the system (CA-6), and reviews this at least every three years or after a significant change.

Say "evidenced" and "no evidence" rather than "compliant" or "certified".

## Examples

```bash
/pbmm:assess protected-b readiness
/pbmm:assess protected-b gap-analysis --sources=aws-inspector,okta-inspector
/pbmm:assess protected-b provider
```
