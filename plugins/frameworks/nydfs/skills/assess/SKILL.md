---
name: assess
description: Decide whether 23 NYCRR Part 500 applies, which exemption or company class an entity falls under, and assess its readiness section by section
---

# NYDFS Assessment

Works out which parts of 23 NYCRR Part 500 apply to an entity, then checks readiness for them. The text followed is the regulation as amended on November 1, 2023. Every transitional period of that amendment ended by November 1, 2025, so all of it is now in force.

## Usage

```bash
/nydfs:assess [class-a|standard|limited-exemption] [full|gap-analysis|annual-certification] [--sources=<connector-list>]
```

Delegates the control part to:

```bash
/engineer:gap-assessment "NYDFS" [--sources=<connector-list>]
```

## Arguments

- **Entity type** (optional, first argument). Leave it out to work through the scope questions below. `covered-entity` and `full-scope`, used by earlier versions, mean `standard`.
- **Type** (optional, second argument):
  - `full` (default): scope, every applicable section, and the filing
  - `gap-analysis`: only what is missing, by section
  - `annual-certification`: whether the evidence supports a certification for the calendar year, see `/nydfs:certification`
- `--sources=<connector-list>` (optional): uses the cached findings of these connectors only. Defaults to all connectors with cached findings. It does not collect anything, so run `/<connector>:collect` first when current evidence is needed.

## Step 1: is it a covered entity?

A covered entity is any person, individual or organization, that operates under a license, registration, charter, certificate, permit, accreditation or similar authorization under New York's Banking Law, Insurance Law or Financial Services Law, or that is required to (500.1(e)). It does not matter whether another agency also regulates it.

This includes state-chartered banks, licensed branches of foreign banks, insurers, individual insurance agents and brokers, mortgage bankers, brokers and servicers, money transmitters and virtual currency licensees. DFS also counts health maintenance organizations and continuing care retirement communities.

A vendor to a covered entity is not covered for that reason alone. The covered entity must hold it to a security policy (500.11).

## Step 2: does an exemption apply?

| Exemption | Who | Effect | Notice of Exemption | Annual filing |
|---|---|---|---|---|
| 500.19(a) | **Any one** of: fewer than 20 employees and independent contractors, counting affiliates everywhere; less than \$7.5 million gross annual revenue in each of the last three fiscal years (all of the entity's own business plus the New York business of its affiliates); less than \$15 million year-end total assets, counting affiliates | Limited | Yes | Yes |
| 500.19(b) | Employee, agent, representative, designee or wholly owned subsidiary that is fully covered by another covered entity's program | Full | Yes | No |
| 500.19(c) | Does not, directly or indirectly, operate, maintain, use or control any information systems, **and** does not, and is not required to, directly or indirectly control, own, access, generate, receive or possess nonpublic information | Limited | Yes | Yes |
| 500.19(d) | Captive insurer under article 70 of the Insurance Law that does not, and is not required to, directly or indirectly control, own, access, generate, receive or possess nonpublic information, except about its corporate parent or affiliates | Limited | Yes | Yes |
| 500.19(e) | Individual insurance broker who qualifies under (c) and has done no brokerage for at least a year | Full | Yes | No |
| 500.19(g) | Listed license types, such as inactive individual insurance agents and certain reinsurers | Full | No | No |

- The notice is due within 30 days of deciding that the exemption applies. It stays valid while the entity qualifies.
- An entity that stops qualifying has 180 days to comply with everything that then applies (500.19(h)).
- A second DFS license can cancel a full exemption. Check every license the entity holds.

### What a 500.19(a) entity still has to do

| Still applies | Does not apply |
|---|---|
| Program 500.2(a), (b), (d), (e) | Independent audit 500.2(c) |
| Policy 500.3 | Governance and CISO 500.4 |
| Access privileges 500.7(a), (b) | Vulnerability management, including penetration tests 500.5 |
| Risk assessment 500.9 | Audit trail 500.6 |
| Third-party policy 500.11 | Class A access controls 500.7(c) |
| **MFA 500.12**, for remote access, third-party applications with nonpublic information, and privileged accounts | Application security 500.8 |
| Asset inventory and disposal 500.13 | Cybersecurity personnel 500.10 |
| Awareness training 500.14(a)(3) | Monitoring and malicious code controls 500.14(a)(1), (a)(2), (b) |
| Notices and annual filing 500.17 | Encryption 500.15, incident response and continuity plans 500.16 |

The exemption is from this regulation only. Other laws and contracts can still require an incident plan or encryption.

A 500.19(c) or (d) entity has less to do: risk assessment (500.9), third-party policy (500.11), asset inventory and disposal (500.13) and notices (500.17).

## Step 3: is it a Class A company?

Class A means at least \$20 million gross annual revenue in each of the last two fiscal years (all of the entity's own business plus the New York business of its affiliates), **and** either:

- more than 2,000 employees on average over the last two fiscal years, or
- more than \$1 billion gross annual revenue in each of the last two fiscal years.

The last two tests count affiliates anywhere in the world. In every figure, include only affiliates that share information systems, cybersecurity resources or part of the cybersecurity program with the entity (500.1(d)).

Class A companies have extra duties: independent audits (500.2(c)), privileged access management and blocking of common passwords (500.7(c)), and endpoint detection with centralized logging (500.14(b)). There is no "Class B": everyone else is a covered entity with the standard duties.

## Step 4: check each section

| Section | What to check |
|---|---|
| 500.2 Program | Based on the risk assessment; covers identify, protect, detect, respond, recover and report. An affiliate's program may be adopted if it meets the regulation |
| 500.3 Policy | Covers the 15 listed areas as applicable; approved **at least annually** by a senior officer or the senior governing body; procedures exist and are used |
| 500.4 Governance | CISO designated; written report to the senior governing body at least annually; material issues reported promptly; the governing body exercises oversight |
| 500.5 Vulnerability management | Penetration tests from inside and outside at least annually; automated scans at a frequency set by the risk assessment and promptly after material changes; manual review of what scans miss; fixes by risk |
| 500.6 Audit trail | Material financial transactions can be reconstructed; logs support detection and response; transaction records kept five years, audit trails three |
| 500.7 Access | Least privilege; few privileged accounts, used only when needed; review at least annually; access ended promptly on departure; remote-control protocols disabled or secured; password policy |
| 500.8 Application security | Secure development procedures; evaluation of external applications; reviewed at least annually |
| 500.9 Risk assessment | Documented; follows written criteria; updated at least annually and on material change |
| 500.10 Personnel | Qualified staff, trained and kept current |
| 500.11 Third parties | Written policy; due diligence, contract terms, periodic assessment |
| 500.12 MFA | **Every individual accessing any information system**, unless the CISO approved reasonably equivalent or more secure compensating controls in writing and they were **reviewed** within the last year |
| 500.13 Assets and data | Complete inventory with owner, location, classification, support expiry and recovery time objective; periodic secure disposal of personal and health information that is no longer needed |
| 500.14 Monitoring and training | User activity monitored; web and email filtering; training at least annually, including social engineering |
| 500.15 Encryption | Written policy; in transit over external networks and at rest. The CISO can approve compensating controls **only for data at rest**, and reviews the feasibility of encryption and the effectiveness of the controls at least annually |
| 500.16 Incident response and continuity | Incident response plan **and** business continuity and disaster recovery plan; both tested at least annually; restore from backups tested at least annually; backups protected |
| 500.17 Notices | 72-hour incident notice, 24-hour extortion payment notice, annual filing by April 15 |

500.18 (confidentiality), 500.20 (enforcement) and 500.21 to 500.24 set no controls to assess.

## Weaknesses DFS has reported

DFS published guidance on risk assessments on [September 10, 2026](https://www.dfs.ny.gov/industry_guidance/industry_letters/il20260910-cyber-risk-assessment). It lists gaps found in examinations and investigations. Test for these first:

1. **Incomplete scope**: outdated asset inventory, unknown location of nonpublic information, missing cloud services and vendors
2. **Inconsistent method**: control effectiveness not evaluated, inherent and residual risk not separated
3. **Changing and connected risks ignored**: new technology, concentration on one provider, single points of failure
4. **No ownership**: no risk owners, undocumented risk decisions, no update after a material change
5. **No link to the program**: controls and spending that cannot be traced to an identified risk

DFS does not prescribe a framework. The letter names the NIST Cybersecurity Framework 2.0, the Cyber Risk Institute Profile and ISO/IEC 27005 as common choices.

## Output

1. **Scope**: licenses held, entity type, exemption with the figures behind it, Class A test, and notices filed
2. **Section results**: evidenced, partly evidenced, no evidence, or not applicable with the reason
3. **Gaps in priority order**, with the section and the owner
4. **Filing position**: what the evidence would support for the calendar year. The signatories decide, see `/nydfs:certification`
5. **Open questions** for the CISO or counsel

Do not give a compliance percentage. The regulation has no score, and one serious gap can be material on its own.

## Examples

```bash
/nydfs:assess
/nydfs:assess class-a full --sources=aws-inspector,okta-inspector
/nydfs:assess limited-exemption gap-analysis
/nydfs:assess standard annual-certification
```
