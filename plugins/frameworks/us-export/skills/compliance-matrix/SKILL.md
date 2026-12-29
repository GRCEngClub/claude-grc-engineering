---
name: compliance-matrix
description: ITAR vs EAR compliance requirements crosswalk
---

# ITAR vs EAR Compliance Matrix

> **Engineering guidance only. Not legal advice.** The matrix below is a simplified planning aid; DDTC and BIS make the actual determinations. The country lists, retention requirements, and residency postures shown here are starting points to discuss with export-control counsel. Sanctions rules in particular shift fast; verify against the [BIS country guidance](https://www.bis.doc.gov/index.php/policy-guidance/country-guidance) before acting on the country-list rows.

Side-by-side comparison of ITAR and EAR requirements to understand overlaps, differences, and compliance strategies.

## Arguments

- Argument 1 - Focus area (optional: overview, controls, cloud, licensing) - defaults to "overview"

## Framework Overview

| Aspect | ITAR | EAR |
|--------|------|-----|
| **Authority** | State Department (DDTC) | Commerce Department (BIS) |
| **Scope** | Defense articles, services, technical data (USML) | Dual-use commercial items (CCL) |
| **Item List** | US Munitions List (USML) - 21 categories | Commerce Control List (CCL) - 10 categories |
| **Personnel** | US persons per 22 CFR 120.62 (citizens, LPRs, "protected individuals" under 8 USC 1324b(a)(3), US entities) | No blanket rule. Release of technology or source code to a foreign person in the US is a deemed export (15 CFR 734.13) |
| **Geography** | US-located data by default; 22 CFR 120.54 carves out end-to-end-encrypted technical data | BIS-driven (15 CFR 734.6). Sanctions rules in 15 CFR 746 cover comprehensive embargoes (CU, IR, KP), Russia/Belarus (746.8), Crimea/DNR/LNR (746.6), and shift; check current BIS country guidance |
| **Registration** | DDTC registration required, \$3,000 a year or more (22 CFR 122.3) | None. Some encryption items need a classification request or a report |
| **Licensing** | License required for most exports | Depends on ECCN, destination, end user and end use; exceptions available |
| **Records** | Five years (22 CFR 122.5) | Five years (15 CFR 762.6) |

## Control Comparison

| Control Area | ITAR | EAR | Overlap |
|--------------|------|-----|---------|
| **Access Control** | US persons only verification | Deemed export licensing; party screening (Entity List, DPL, UVL, MEU, SDN) | ⚠️ Different mechanisms |
| **Data Residency** | US-located regions by default (encryption carve-out per 22 CFR 120.54) | Driven by ECCN-specific licensing and current 15 CFR 746 sanctions (encryption carve-out per 15 CFR 734.18) | ⚠️ Different posture |
| **Encryption** | No general duty; a condition of the 22 CFR 120.54 carve-out | No general duty; a condition of the 15 CFR 734.18 carve-out | ✅ Nearly the same terms |
| **Records** | 5-year retention for records within 22 CFR 122.5 scope (not all logs) | 5-year retention for records within 15 CFR part 762 scope (not all logs) | ✅ Same period, different records |
| **Network Isolation** | Dedicated VPCs for ITAR (practice, not a rule) | No specific requirement | ⚠️ ITAR only |
| **Marking** | ITAR classification on all data | ECCN classification on items | ⚠️ Different schemes |
| **Third-Party Access** | Restricted CSP access | Normal CSP access | ⚠️ ITAR more restrictive |

## Detailed Control Mapping

### 1. Personnel and Access

**ITAR-1: US Person Verification**

- **Requirement**: Access limited to "US persons" per [22 CFR 120.62](https://www.ecfr.gov/current/title-22/chapter-I/subchapter-M/part-120/subpart-C/section-120.62). That covers citizens, lawful permanent residents, "protected individuals" under 8 USC 1324b(a)(3), and US-incorporated entities. Don't collapse it to "citizens or LPRs only."
- **Cloud Impact**: Verify US-person status per 120.62 category, tag IAM users with the resulting status
- **Verification**: Personnel files documenting which 120.62 category applies, reviewed with HR and counsel

**EAR-2: End-User Screening**

- **Requirement**: Screen against BIS denied parties lists
- **Cloud Impact**: Automated screening on provisioning
- **Verification**: Entity List, DPL, UVL, SDN checks

**Overlap**: ❌ No overlap - different mechanisms

- ITAR asks whether the person is a US person
- EAR asks who the party is, and for technology and source code, which nationality

**Compliance Strategy**: Implement both

- US-person verification for ITAR systems
- Denied party screening for all systems (including ITAR)

### 2. Data Residency

**ITAR-2: Data-Residency Posture**

- **Default**: ITAR technical data stored in US-located systems
- **Carve-out**: 22 CFR 120.54 means properly-encrypted technical data isn't automatically released; deployment patterns vary if counsel blesses them
- **Common safe choice**: us-gov-*, us-east-*, us-west-* in commercial regions (with controls), or GovCloud equivalents

**EAR-4: Geographic Access Controls**

- **Authority**: BIS, not this toolkit (15 CFR 734.6)
- **Comprehensive embargoes**: Cuba (CU), Iran (IR), North Korea (KP) under 15 CFR 746
- **Other current rules**: Russia and Belarus under 15 CFR 746.8; Crimea / so-called DNR / LNR regions of Ukraine under 746.6; sectoral and item-specific rules elsewhere in 746
- **Don't**: treat the three-country list above as complete. The BIS country guidance is the live source.

**Overlap**: ✅ Partial overlap

- US-located ITAR regions tend to satisfy comprehensive embargo blocking by default
- EAR access controls for items not subject to 15 CFR 746 may permit non-US regions; ECCN-specific licensing applies

**Compliance Strategy**:

- **ITAR workloads**: Default to GovCloud or US-located regions; counsel before relying on the encryption carve-out for non-US storage
- **EAR workloads**: Region choice depends on your ECCN, applicable licensing under 15 CFR 740 (license exceptions), and current 15 CFR 746 sanctions. Geo-block per BIS country guidance, not the three-country shorthand.
- **Mixed**: Segregate systems by framework

### 3. Encryption

**ITAR-3: Encryption**

- **Rule**: No general duty to encrypt. 22 CFR 120.54(a)(5) takes unclassified, end-to-end-encrypted technical data out of the export definition
- **Conditions**: No third party holds the means of decryption; FIPS 140-2 compliant modules or successors, or at least AES-128 strength; not sent to, stored in or sent from a 22 CFR 126.1 country

**EAR-3: Encryption Items and FIPS**

- **Products with encryption**: Classification (5A002, 5D002, 5E002) and the conditions and reports of License Exception ENC. FIPS validation is not required
- **Stored technology**: 15 CFR 734.18(a)(5) has the same kind of carve-out. The excluded storage countries are Country Group D:5

**Overlap**: ✅ The two carve-outs

**Compliance Strategy**: One design can serve both

- FIPS 140-3 validated modules (140-2 certificates are historical since September 22, 2026)
- Client-side encryption or an external key store, so the provider cannot decrypt
- Storage regions outside both country lists

### 4. Audit and Logging

**ITAR-4: Access Logging and Audit**

- **22 CFR 122.5 scope**: Manufacture, acquisition and disposition of defense articles, technical data, defense services, brokering, and political contributions and fees, for registrants, kept for 5 years
- **Not in 122.5**: General CloudTrail/admin audit logs unless they carry 122.5-scope records

**EAR recordkeeping**

- **15 CFR 762.2 scope**: Export control documents, correspondence, contracts, invitations to bid, financial records, boycott requests and more, for every transaction subject to the EAR
- **Period**: 5 years from the latest of the export, a known reexport, transfer or diversion, or the end of the transaction (762.6). A record an agency has asked for may not be destroyed without its written permission
- **Not in part 762**: General audit logs, unless they are the record of an export or a release

**Overlap**: ✅ Same period, and both set rules for electronic record systems (legible paper copies, every change recorded)

**Compliance Strategy**:

- Identify which systems and logs hold export records under each rule, and retain those for 5 years
- Set the retention of other logs by your own policy and other applicable frameworks (FedRAMP, SOC 2, etc.)

### 5. Classification and Marking

**ITAR-6: Export Control Marking**

- **Requirement**: Mark all ITAR data with export control notices
- **Tagging**: "ITAR Controlled" on all resources
- **Notices**: Export warnings on documents

**EAR-1: Export Control Classification**

- **Requirement**: Classify with ECCN or EAR99
- **Tagging**: ECCN codes (5D002, 3A001, etc.)
- **Documentation**: Classification rationale

**Overlap**: ⚠️ Different classification schemes

- ITAR uses "ITAR Controlled" binary marking
- EAR uses granular ECCN codes

**Compliance Strategy**: Use both tags

```
AWS Tags:
  ExportControl: "ITAR"
  ECCN: "5D002"  (if also subject to EAR)
```

## Cloud Platform Recommendations

| Use Case | ITAR | EAR | Recommended Platform |
|----------|------|-----|---------------------|
| **Defense contractor** | ✅ Primary | ⚠️ Maybe | AWS GovCloud, Azure Government |
| **Encryption software** | ❌ Rarely | ✅ Primary | Any commercial cloud with screening before download |
| **Semiconductor manufacturer** | ❌ No | ✅ Primary | AWS/Azure/GCP Commercial with Entity List screening |
| **Aerospace dual-use** | ✅ Primary | ✅ Secondary | Segregated: GovCloud for ITAR, Commercial for EAR |
| **Cloud service provider** | ⚠️ Support customers | ⚠️ Support customers | Offer GovCloud + Commercial options |

## Licensing and Registration

| Requirement | ITAR | EAR |
|-------------|------|-----|
| **Registration** | DDTC registration required, renewed every year | None |
| **License for Export** | Required for most USML items | Depends on ECCN, destination, end user and end use |
| **License Exceptions** | None by that name; the ITAR has exemptions (for example 22 CFR 125.4, 126.4 to 126.7) | ENC, TSU, BAG, TMP available |
| **Self-Classification** | Allowed; a CJ request settles doubt | Allowed; BIS classification required for some encryption items |
| **Reporting** | Registration renewal and changes, license reports | Under ENC: yearly self-classification report, or twice a year for some items |

## Compliance Decision Matrix

| Scenario | ITAR | EAR | Action |
|----------|------|-----|--------|
| Item on USML | ✅ Yes | ❌ No | Use `/us-export:itar-assess` |
| Item on CCL with ECCN | ❌ No | ✅ Yes | Use `/us-export:ear-assess` |
| Item seems to fit both lists | ✅ Yes | ❌ No | An item is under one rule. Start with the USML (22 CFR 120.11) |
| Item on neither list (EAR99) | ❌ No | ✅ Yes | No license for most destinations, but destination (15 CFR 746), end-user (Entity List / DPL / SDN), and end-use (15 CFR 744) rules still apply. Screen under the "knowledge" standard. |
| Uncertain jurisdiction | ❓ Unknown | ❓ Unknown | Submit Commodity Jurisdiction (CJ) request |

## Overlapping Controls (Implement Once)

These controls satisfy both ITAR and EAR:

✅ **End-to-End Encryption**

- Meets the conditions of both carve-outs when no third party can decrypt
- Check the storage country against 22 CFR 126.1 and Country Group D:5

✅ **Party Screening**

- Satisfies EAR-2. ITAR exporters also check debarred parties (22 CFR 127.7) and proscribed countries (22 CFR 126.1)
- The [Consolidated Screening List](https://www.trade.gov/consolidated-screening-list) covers both

✅ **Export Records**

- One 5-year archive can hold the records named in 22 CFR 122.5 and in 15 CFR part 762
- CloudTrail or equivalent supports it; not every log belongs in it

## Framework-Specific Controls

### ITAR-Only Controls

These apply only to ITAR, not EAR:

🔒 **US Person Verification** (ITAR-1)

- The EAR has no blanket rule, but releasing controlled technology or source code to a foreign person needs a deemed export check
- Critical for ITAR compliance

🔒 **US-Located Data Residency by Default** (ITAR-2)

- ITAR practice defaults to US-located storage; the 22 CFR 120.54 encryption carve-out is the documented exception
- EAR residency depends on ECCN and current 15 CFR 746 sanctions, not a uniform "embargo countries only" rule

🔒 **Network Isolation** (ITAR-5)

- Not required for EAR
- Recommended for ITAR

### EAR-Only Controls

These apply only to EAR, not ITAR:

📋 **ECCN Classification** (EAR-1)

- Not applicable to ITAR (uses USML categories)
- Required for EAR

📋 **License Exceptions** (EAR-7)

- The ITAR has exemptions instead, each with its own conditions
- ENC, TSU and others available for EAR

## Cost Drivers

| Cost Item | ITAR | EAR |
|-----------|------|-----|
| **Registration fee** | \$3,000 (tier 1), \$4,000 (tier 2), or \$4,000 plus \$1,100 per favorable determination over five (tier 3), each year | None |
| **Cloud** | Government regions cost more than commercial ones; compare the provider's price lists | Commercial pricing |
| **People** | US persons for anyone with access to technical data | Licensing effort for foreign persons who need controlled technology |
| **Tools** | Screening, export records, marking | Screening, export records, classification |

## Migration Strategy

### Moving from ITAR to EAR

**If** jurisdiction changes (e.g., product moved from USML to CCL):

1. ✅ **Keep**: End-to-end encryption (the EAR has its own carve-out)
2. ✅ **Keep**: Export records, old ones included. Their five years keep running
3. ⚠️ **Modify**: Region scope shifts from US-located default to ECCN-driven; add geo-blocking aligned with current 15 CFR 746 sanctions, not the three-country shorthand
4. ⚠️ **Modify**: Add ECCN classification
5. ⚠️ **Add**: Denied party screening
6. ⚠️ **Modify**: Replace the US-person rule with a deemed export check for each foreign person (15 CFR 734.13)

### Dual Compliance (Both ITAR and EAR)

**For organizations subject to both**:

1. **Segregate Systems**:
   - ITAR workloads → GovCloud/Government regions
   - EAR workloads → Commercial regions

2. **Apply Most Restrictive Controls**:
   - ITAR controls automatically satisfy overlapping EAR requirements
   - Add EAR-specific controls (ECCN, screening)

3. **Tag All Resources**:

   ```
   ExportControl: "ITAR" | "EAR"
   ECCN: "5D002" (for EAR items)
   Classification: "CUI" | "ITAR-Controlled"
   ```

## Examples

```bash
# View overview comparison
/us-export:compliance-matrix overview

# Focus on control mappings
/us-export:compliance-matrix controls

# Cloud platform recommendations
/us-export:compliance-matrix cloud

# Licensing and registration comparison
/us-export:compliance-matrix licensing
```

## Quick Reference

**When ITAR applies**: Default to strictest controls (US-person access, US-located regions). 22 CFR 120.54 encryption carve-out is available with counsel sign-off.
**When EAR applies**: Apply ECCN-specific controls, party screening with ownership, deemed export checks, and current 15 CFR 746 sanctions.
**When both apply**: Segregate systems or apply ITAR defaults + EAR additions.
**When uncertain**: Submit a Commodity Jurisdiction request to DDTC and an ECCN classification to BIS via counsel.
