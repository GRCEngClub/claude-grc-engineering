---
name: ear-assess
description: EAR-specific compliance assessment for dual-use commercial items
---

# EAR Assessment

> **Engineering guidance only. Not legal advice.** BIS determines EAR applicability, ECCNs, and license requirements, not this toolkit. Under [15 CFR 734.6](https://www.ecfr.gov/current/title-15/section-734.6), BIS is the authority; the country-specific sanctions rules live in [15 CFR 746](https://www.ecfr.gov/current/title-15/part-746) and change regularly (e.g. [Russia and Belarus under 746.8](https://www.ecfr.gov/current/title-15/section-746.8), Crimea/DNR/LNR under 746.6). Check the [BIS country guidance](https://www.bis.doc.gov/index.php/policy-guidance/country-guidance) for current sanctions text. Work with export-control counsel before relying on any posture below.

Deep dive assessment for Export Administration Regulations (EAR) compliance. Focuses on dual-use commercial items, encryption products, and technology under the Commerce Control List (CCL).

## Arguments

- Argument 1 - Item type (optional: encryption, technology, commodities, software) - defaults to "general"

## EAR Control Assessment

### EAR-1: Export Control Classification (ECCN)

**Requirement**: Determine proper ECCN or EAR99 classification for all controlled items.

**Assessment Questions**:

- Are all items classified with proper ECCN or EAR99?
- Is classification documented and tagged on resources?
- Is source code classified (ECCN 5D002 for encryption)?

**Common ECCNs**:

- **5D002**: Encryption software
- **5A002**: Encryption hardware/equipment
- **5E002**: Encryption technology (technical data)
- **3A001**: Electronic equipment
- **4A003**: Digital computers
- **EAR99**: Items not on CCL (no license required for most exports, but destination, end-user, and end-use rules still apply — see 15 CFR 744, 746)

### EAR-2: End-User and End-Use Screening

**Requirement**: Screen all customers and partners against BIS denied parties lists.

**Screening Lists**:

- **Entity List**: license required as the entry says
- **Denied Persons List (DPL)**: export privileges denied
- **Unverified List (UVL)**: end use could not be verified, so no license exceptions
- **Military End-User (MEU) List**: not complete, so unlisted parties still need a check
- **Treasury SDN**: Specially Designated Nationals

The [Consolidated Screening List](https://www.trade.gov/consolidated-screening-list) combines them.

**Check ownership too.** A name match alone misses companies that a listed party owns.

- BIS has a rule that extends Entity List and Military End-User List restrictions to foreign affiliates owned 50 percent or more, directly or indirectly, by listed parties (15 CFR 744.11(a)(1) and 744.21(a)(3)). It is **suspended through January 10, 2027** ([rule 2026-22793](https://www.federalregister.gov/d/2026-22793)), although the text can still show up in the regulation. Unless BIS extends the suspension, it applies again after that date, so check the Federal Register.
- While it is suspended, ownership by a listed party is a red flag to resolve before you go on, not an automatic license requirement.
- The 50 percent rule of Treasury's OFAC for blocked persons is separate and not suspended.

**Screening Frequency** (practice, not regulation):

- Before granting account access
- Quarterly for existing customers
- After any BIS list update

**Assessment Questions**:

- Is screening performed for all new customers?
- Is screening documentation maintained?
- Is a possible match held for review, and a true match stopped and escalated?
- Is ownership by listed parties checked, and is the current status of the BIS 50 percent rule known?

### EAR-3: Encryption Items and FIPS

**Requirement**: Classify products that contain encryption, and meet the conditions of License Exception ENC ([15 CFR 740.17](https://www.ecfr.gov/current/title-15/section-740.17)). The EAR does not require FIPS-validated modules in a product.

**Assessment Questions**:

- Is each product with encryption classified (5A002, 5D002, 5E002, or 5A992/5D992 for mass-market items)?
- Which ENC paragraph applies: (b)(1), (b)(2) or (b)(3)?
- For (b)(2) and (b)(3) items: was a complete classification request registered, did 30 days pass **without counting time on hold**, and did BIS not answer that the item is not authorized for ENC (740.17(d)(2))?
- Are the reports filed on time? See "BIS Reporting Requirements" below.
- Is published source code with non-standard cryptography notified under [15 CFR 742.15(b)](https://www.ecfr.gov/current/title-15/section-742.15)?

**Storage of controlled technology**: [15 CFR 734.18(a)(5)](https://www.ecfr.gov/current/title-15/section-734.18) says that sending or storing unclassified technology or software is not an export when it is end-to-end encrypted, no third party holds the means of decryption, it is secured as described below, and it is not intentionally stored in a Country Group D:5 country. Secured means modules that comply with FIPS 140-2 or its successors, **together with** software implementation, key management and other controls that follow current NIST guidance, or other means that are equally or more effective. Does the design rely on this? If so, who can decrypt, and which NIST guidance do the key procedures follow?

### EAR-4: Geographic Access Controls

**Requirement**: Block access from comprehensively embargoed countries.

**Embargoed Countries** (no exports without license):

- Cuba (CU)
- Iran (IR)
- North Korea (KP)
- Crimea, so-called DNR and LNR regions of Ukraine

Syria is no longer on this list. BIS moved it from Country Group E:1 to B and removed the Syria-wide license requirement of 15 CFR 746.9, effective December 8, 2026 ([rule 2026-25027](https://www.federalregister.gov/d/2026-25027)). It stays in Country Groups D:3 and D:4, so ECCN-based license requirements still apply, and so does screening against the SDN and Entity Lists.

**Partially Sanctioned** (check specific restrictions):

- Russia (RU) and Belarus (BY): license for every item with an ECCN and for many EAR99 items, 15 CFR 746.8
- Venezuela (VE): military end uses and end users, 15 CFR 744.21 and 744.22

**Assessment Questions**:

- Is WAF/Cloud Armor configured to block embargoed countries?
- Are geo-restrictions enabled on content delivery?
- Are access attempts from embargoed countries logged and blocked?

### EAR-5: Technology Transfer Controls

**Requirement**: Control export of technical data and source code.

**Technology** ([15 CFR 772.1](https://www.ecfr.gov/current/title-15/section-772.1)): the information needed to develop, produce, use, operate, install, maintain, repair, overhaul or refurbish an item. Drawings, models, formulae, design files, manuals and source code can all count. Published information is not subject to the EAR, with exceptions for encryption software and for certain firearm files (15 CFR 734.7(b) and (c)). See EAR-7.

**Assessment Questions**:

- Are code repositories access-controlled by geography?
- Is technical data marked with ECCN classification?
- Are deemed exports controlled (foreign nationals accessing data in US)?

### EAR-6: Cloud Service Provider Attestations

**Requirement**: Verify CSP provides EAR-compliant features.

**CSP Requirements**:

- FIPS-validated encryption modules, if you rely on the 734.18 carve-out
- Customer-managed encryption keys (CMEK) available
- Data residency controls
- No CSP access to customer data without permission

**Assessment Questions**:

- Is CMEK configured for all controlled data?
- Does CSP provide FIPS 140 attestations?
- Are data residency options available?

### EAR-7: License Exception Applicability

**Requirement**: Determine if License Exception applies to avoid needing export license.

**Common License Exceptions**:

**ENC (Encryption)**:

- Certain encryption items ECCN 5A002, 5D002
- Yearly self-classification report or a classification request, depending on the item
- Not available for embargoed countries

**TSU (Technology and Software, Unrestricted)**:

- Minimum technology and software to operate a lawfully exported item
- Sales technology for a quotation or bid
- Bug fixes, and mass-market software other than encryption

Publicly available technology and software needs no exception, because it is not subject to the EAR (15 CFR 734.7). Two things stay subject to it although they are published:

- encryption software under ECCN 5D002. Source code leaves the EAR once it is publicly available and any notice for non-standard cryptography was sent (15 CFR 742.15(b)). Object code leaves it only if its source code meets that rule
- files that are ready to produce certain firearms, frames or receivers on a machine (15 CFR 734.7(c))

**BAG (Baggage)**:

- Personal baggage exports
- Tools of trade (laptops with encryption)

**TMP (Temporary)**:

- Temporary exports for testing, demonstrations

**Assessment Questions**:

- Do any License Exceptions apply to your items?
- Is self-classification completed for ENC?
- Is the basis for "published, not subject to the EAR" documented for public software?

## BIS Reporting Requirements

There is no encryption registration any more. What remains under [15 CFR 740.17(e)](https://www.ecfr.gov/current/title-15/section-740.17):

| Report | For | Due |
|---|---|---|
| Self-classification report (CSV, by email to BIS and the ENC Encryption Request Coordinator) | (b)(1) items listed in 740.17(e)(3), exported in the calendar year | February 1 of the next year. If nothing changed, send an email saying so |
| Semiannual sales report | (b)(2) and (b)(3)(iii) items | August 1 for January to June, February 1 for July to December |

## Records

[15 CFR part 762](https://www.ecfr.gov/current/title-15/part-762) requires export records to be kept for five years from the latest of the export, any known reexport, transfer or diversion, or the end of the transaction. Once an agency has asked for a record, it may not be destroyed without that agency's written permission. `/us-export:evidence-checklist ear` lists the records.

## Classification Decision Tree

```
Is the item on the USML (US Munitions List)?
├─ YES → Use ITAR (not EAR)
└─ NO → Continue to EAR

Is the item on the CCL (Commerce Control List)?
├─ YES → Determine ECCN (e.g., 5D002 for encryption)
│   ├─ High-level ECCN → May require BIS license
│   └─ Check License Exceptions (ENC, TSU, etc.)
└─ NO → Likely EAR99 (no license for most exports)
    ├─ Destination rules still apply (15 CFR 746 embargoes + sanctions)
    ├─ End-user rules still apply (Entity List, DPL, SDN screening)
    └─ End-use rules still apply (15 CFR 744 — "knowledge" standard means
       a license can be required if you know or have reason to know the
       item is destined for a prohibited use, user, or destination)
```

## Examples

```bash
# General EAR assessment
/us-export:ear-assess

# Encryption product assessment
/us-export:ear-assess encryption

# Technology/source code assessment
/us-export:ear-assess technology

# Software product assessment
/us-export:ear-assess software
```

## Key Distinctions from ITAR

- **Personnel**: No blanket US-person requirement (EAR) vs. US persons only (ITAR)
- **Geography**: BIS-driven, ECCN-specific, sanctions per 15 CFR 746 (EAR) vs. US-located by default with 22 CFR 120.54 encryption carve-out (ITAR)
- **Authority**: Commerce BIS (EAR) vs. State DDTC (ITAR)
- **License Exceptions**: Available for EAR, not for ITAR
- **Scope**: Dual-use commercial (EAR) vs. Defense articles (ITAR)
