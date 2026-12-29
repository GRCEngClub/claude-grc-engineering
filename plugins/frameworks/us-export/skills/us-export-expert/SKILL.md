---
name: us-export-expert
description: US Export Controls expert covering ITAR and EAR. Provides comprehensive guidance on defense articles (USML), dual-use commercial items (CCL), jurisdiction determination, FIPS encryption, denied party screening, and cloud compliance strategies.
allowed-tools: Read, Glob, Grep, Write
---

# US Export Controls Expert

> **Engineering guidance only. Not legal advice.** Export-control determinations come from DDTC (ITAR) and BIS (EAR), not from this toolkit. The claims below are starting points for security engineers working with export-control counsel, not compliance positions to adopt as-is. Citations to read alongside this material: [22 CFR 120.54](https://www.ecfr.gov/current/title-22/chapter-I/subchapter-M/part-120) (the ITAR encrypted-technical-data carve-out: access to properly-keyed, end-to-end-encrypted technical data is not automatically a release), [22 CFR 122.5](https://www.ecfr.gov/current/title-22/chapter-I/subchapter-M/part-122) (ITAR recordkeeping, scoped to specific record categories), [15 CFR 734.6](https://www.ecfr.gov/current/title-15/section-734.6) (BIS is the licensing authority on EAR), [15 CFR 746.8](https://www.ecfr.gov/current/title-15/section-746.8) (Russia and Belarus sanctions). The [BIS country guidance](https://www.bis.doc.gov/index.php/policy-guidance/country-guidance) is the live sanctions list; it moves and this file will lag.

Deep expertise in both ITAR (International Traffic in Arms Regulations) and EAR (Export Administration Regulations) for US export control compliance.

## Expertise Areas

### Dual Framework Overview

**ITAR (International Traffic in Arms Regulations)**:

- **Authority**: US Department of State, Directorate of Defense Trade Controls (DDTC)
- **Scope**: Defense articles, services, and technical data on the US Munitions List (USML)
- **Registration**: Required for manufacturers, exporters, temporary importers and brokers of defense articles. The fee is tiered: \$3,000 a year for new registrants, \$4,000 with up to five favorable license determinations, more above that, [22 CFR 122.3](https://www.ecfr.gov/current/title-22/section-122.3)
- **Key posture (simplified)**: access restricted to US persons; technical data stored in US-located systems by default. The 22 CFR 120.54 encrypted-technical-data carve-out means "US-only storage" isn't an absolute rule for properly-encrypted data, so deployment patterns vary. Validate with counsel for your USML category.

**EAR (Export Administration Regulations)**:

- **Authority**: US Department of Commerce, Bureau of Industry and Security (BIS)
- **Scope**: Dual-use commercial items on the Commerce Control List (CCL)
- **Registration**: Not required. Some encryption items need a classification request or a yearly self-classification report instead
- **Key posture (simplified)**: denied-party screening and sanctions-driven access controls. Under 15 CFR 734.6, BIS (not this toolkit) determines what licensing applies to any given item; specific-country rules live in 15 CFR 746 and shift regularly (Russia and Belarus under 746.8, Crimea/DNR/LNR under 746.6, etc.).

### ITAR Framework (7 Controls)

#### ITAR-1: US Person Verification

**Requirement**: Only "US persons" may access ITAR-controlled technical data. [22 CFR 120.62](https://www.ecfr.gov/current/title-22/chapter-I/subchapter-M/part-120/subpart-C/section-120.62) defines that term broader than "citizens or green-card holders." It covers:

- US citizens (by birth or naturalization)
- Lawful permanent residents (green-card holders)
- "Protected individuals" under [8 USC 1324b(a)(3)](https://www.law.cornell.edu/uscode/text/8/1324b), which adds refugees and asylees. A work or student visa does not make someone a US person
- US-incorporated entities and US governmental agencies (for entity-level access)

Access policies that say "citizens or LPRs only" over-restrict and can create avoidable HR and employment-law exposure. Use the full 120.62 definition; work with HR and counsel on how you verify each category.

**Implementation**:

- Verify US-person status using documentation appropriate to the 120.62 category (I-9 covers employment eligibility, not ITAR 120.62 scope by itself)
- Tag IAM users with US-person status
- Implement RBAC limiting access to US persons
- Re-verify periodically; document the method for each 120.62 category

**Cloud Verification**:

```bash
# AWS: Tag users with the verification result, not with their nationality
aws iam tag-user --user-name john.smith --tags Key=ExportControlAccess,Value=us-person-verified

# List all users for verification
aws iam list-users --query 'Users[*].UserName'
```

**Common Gaps**:

- Foreign nationals with admin access
- Contractors without US-person verification
- Shared accounts without individual attribution

#### ITAR-2: Data-Residency Posture (US-Located by Default)

**Posture summary**: ITAR technical data is stored in US-located systems by default. The regulation does not demand US storage as such: it controls exports and releases to foreign persons. [22 CFR 120.54(a)(5)](https://www.ecfr.gov/current/title-22/section-120.54) says that sending, taking or storing technical data is not an export when the data is all of the following:

- Unclassified
- End-to-end encrypted, with the means of decryption not provided to any third party (a cloud provider that holds the keys is a third party)
- Protected by FIPS 140-2 compliant modules or their successors, together with software implementation, key management and other controls that follow current NIST guidance, or by other means at least as strong as AES-128
- Not intentionally sent to, stored in, or sent from a country in [22 CFR 126.1](https://www.ecfr.gov/current/title-22/section-126.1)
- Meant for a recipient who is the originator, a US person in the United States, or someone otherwise authorized to receive it, for example by a license (120.54(b)(2))

Defaulting to US-located regions is the simplest posture; confirm with counsel before relying on the carve-out or any cloud-provider attestation.

**Approved Regions**:

- **AWS GovCloud**: us-gov-west-1, us-gov-east-1 (highly recommended)
- **AWS Commercial**: us-east-1, us-east-2, us-west-1, us-west-2 (with controls)
- **Azure Government**: usgovvirginia, usgovtexas, usgovarizona (highly recommended)
- **GCP Assured Workloads**: us-central1, us-east4, us-west1 (with ITAR configuration)

**Not allowed without the carve-out or an authorization**:

- Any non-US region (eu-west-1, ap-southeast-1, etc.)
- Cross-border replication or backup
- Edge caching outside US (CloudFront with EU edge)

**Verification**:

```bash
# AWS: Check S3 bucket locations
for bucket in $(aws s3api list-buckets --query 'Buckets[*].Name' --output text); do
  location=$(aws s3api get-bucket-location --bucket "$bucket" --query 'LocationConstraint' --output text)
  echo "$bucket: $location"
done
```

#### ITAR-3: Encryption

**Where the requirement comes from**: the ITAR has no general duty to encrypt. Encryption matters for two reasons:

- It is a condition of the [22 CFR 120.54(a)(5)](https://www.ecfr.gov/current/title-22/section-120.54) carve-out described above.
- Technical data from a Defense Department contract is usually Controlled Unclassified Information, and DFARS 252.204-7012 with NIST SP 800-171 requires FIPS-validated cryptography for it.

**Engineering default**:

- FIPS 140-3 validated modules for new systems. FIPS 140-2 certificates moved to the historical list on September 22, 2026. NIST supports them in **existing** systems until a FIPS 140-3 module can replace them, but not in new ones. Check each module in the [NIST CMVP search](https://csrc.nist.gov/projects/cryptographic-module-validation-program/validated-modules/search).
- Customer-managed keys. For the carve-out, keys the provider cannot use: client-side encryption or an external key store.
- Classified data is outside the carve-out and needs an authorized classified system, not a stronger FIPS level.

**Cloud services**: AWS KMS, Azure Key Vault (Premium or Managed HSM) and Google Cloud HSM publish their current validations. Record the certificate number and its status with the evidence.

**Encryption Coverage**:

- Data at rest: EBS, S3, RDS, databases
- Data in transit: TLS 1.2+ with FIPS cipher suites
- Backups and snapshots

#### ITAR-4: Access Logging and Audit

**Requirement summary**: [22 CFR 122.5](https://www.ecfr.gov/current/title-22/section-122.5) requires registrants to keep records of the manufacture, acquisition and disposition of defense articles, of technical data, of defense services, of brokering, and of political contributions, fees and commissions. They are kept for five years from the expiry of the license or other approval, or from the date of the transaction. This is not a blanket "retain every cloud log for 5 years" mandate. Identify which of your cloud logs carry those records and retain *those* for 5 years. Treat general CloudTrail or admin-audit logs outside that scope as a separate decision, based on your own policy and any other applicable framework.

**Electronic records**: the system must reproduce every record on paper, legibly, and nothing may be altered without recording the change, who made it and when.

**Logging scope that's usually worth capturing (operational + security, not all strictly under 122.5)**:

- Management events (IAM changes, resource creation)
- Data-access events (S3 object access, database queries)
- Authentication and authorization events
- Failed access attempts

**Implementation**:

- **AWS**: CloudTrail with S3 logging. Retain 122.5-scope records for 5 years; set separate retention for general audit logs.
- **Azure**: Activity Log, Monitor. Same scoping principle.
- **GCP**: Cloud Logging with log exports. Same scoping principle.

**Log Protection**:

- Log file validation enabled
- Logs stored in separate security account
- MFA delete protection on log buckets

#### ITAR-5: Network Isolation

**Requirement**: ITAR systems should be isolated from non-ITAR systems

**Implementation**:

- Dedicated VPCs/VNets for ITAR workloads
- No VPC peering to non-ITAR environments
- Separate accounts/subscriptions/projects
- Network segmentation with security groups/NSGs

**Best Practice**:

- Use AWS Organizations or Azure Management Groups
- ITAR workloads in separate organizational unit
- Service Control Policies (SCPs) to enforce isolation

#### ITAR-6: Export Control Marking

**Requirement**: Mark all ITAR data with appropriate export control notices

**Tagging Strategy**:

```
AWS Resource Tags:
  ExportControl: "ITAR"
  Classification: "CUI" | "SECRET"
  Handling: "NOFORN" (No Foreign Nationals)
  Owner: "john.smith@company.com"
```

**Document Marking**:

The ITAR prescribes one text, the destination control statement. It goes on the commercial invoice when a defense article is exported in tangible form ([22 CFR 123.9(b)](https://www.ecfr.gov/current/title-22/section-123.9)); [15 CFR 758.6](https://www.ecfr.gov/current/title-15/section-758.6) has the EAR counterpart:

```
These items are controlled by the U.S. government and authorized for export only to the
country of ultimate destination for use by the ultimate consignee or end-user(s) herein
identified. They may not be resold, transferred, or otherwise disposed of, to any other
country or to any person other than the authorized ultimate consignee or end-user(s),
either in their original form or after being incorporated into other items, without first
obtaining approval from the U.S. government or as otherwise authorized by U.S. law and
regulations.
```

Markings on technical documents come from the contract. Defense Department contracts use the distribution statements and export warning in DoDI 5230.24; copy the current wording from there.

#### ITAR-7: Third-Party Access Control

**Requirement**: Control access by cloud service providers and third parties

**Implementation**:

- Use GovCloud/Government regions (US persons-only CSP staff)
- Enable Customer Lockbox (Azure) for support approval
- Service Control Policies to prevent external role assumption
- Audit all cross-account access

**Commercial Cloud**:

- AWS: US persons for GovCloud support
- Azure: Screened personnel for Government cloud
- GCP: Assured Workloads personnel controls

### EAR Framework (7 Controls)

#### EAR-1: Export Control Classification (ECCN)

**Requirement**: Classify all items with proper ECCN or EAR99

**Classification Process**:

1. Is item on USML? → Use ITAR (not EAR)
2. Is item on CCL? → Assign ECCN
3. Not on CCL? → Likely EAR99

**Common ECCNs**:

| ECCN | Description | License Required |
|------|-------------|-----------------|
| 5D002 | Encryption software | Often License Exception ENC |
| 5A002 | Encryption hardware | Varies by specification |
| 5E002 | Encryption technology | Varies by specification |
| 3A001 | Electronic equipment | Varies by destination |
| 4A003 | Digital computers | Varies by performance |
| EAR99 | Items not on CCL | No license for most destinations, but licenses can still be required based on destination (15 CFR 746), end-user (Entity List / DPL / SDN), or end-use (15 CFR 744 proliferation and military end-use rules) |

**Self-Classification**:

- Review CCL (15 CFR 774 Supplement No. 1)
- Determine applicable category (0-9)
- Assign ECCN based on specifications
- Document classification rationale

#### EAR-2: End-User and End-Use Screening

**Requirement**: The EAR bans or restricts dealings with listed parties and prohibited end uses ([15 CFR part 744](https://www.ecfr.gov/current/title-15/part-744)). It does not say how to screen, but you cannot meet the rule without it.

**Screening Lists**:

| List | Authority | Effect |
|------|-----------|--------|
| **Entity List** | BIS | License required as the entry says, with no license exceptions unless the entry allows them |
| **Denied Persons List (DPL)** | BIS | No dealings that the denial order forbids |
| **Unverified List (UVL)** | BIS | No license exceptions; a UVL statement is needed first |
| **Military End-User (MEU) List** | BIS | License required for listed items. The rule covers military end uses and users in Burma, Cambodia, China, Nicaragua and Venezuela, and in Belarus and Russia for all items. The list is not complete, so an unlisted party still needs a check |
| **Specially Designated Nationals (SDN)** | Treasury OFAC | Property blocked, dealings prohibited |

**Check ownership too.** A name match alone misses companies that a listed party owns.

- BIS has a rule that extends Entity List and Military End-User List restrictions to foreign affiliates owned 50 percent or more, directly or indirectly, by listed parties (15 CFR 744.11(a)(1) and 744.21(a)(3)). It is **suspended through January 10, 2027** ([rule 2026-22793](https://www.federalregister.gov/d/2026-22793)), although the text can still show up in the regulation. Unless BIS extends the suspension, it applies again after that date, so check the Federal Register.
- While it is suspended, ownership by a listed party is a red flag to resolve before you go on, not an automatic license requirement.
- The 50 percent rule of Treasury's OFAC for blocked persons is separate and not suspended.

The [Consolidated Screening List](https://www.trade.gov/consolidated-screening-list) combines the Commerce, State and Treasury lists, with a search page, downloads and an API.

**Screening Process**:

1. Collect the party's legal name, aliases, address, country and owners
2. Screen against the lists with fuzzy matching, and check ownership
3. Hold the transaction while a person reviews a possible match
4. Record the result, the list version, the date and the reviewer
5. On a true match, stop and involve counsel. Blocked property and rejected transactions are reported to OFAC within 10 business days (31 CFR 501.603 and 501.604)

**Frequency** (practice, not regulation):

- Before provisioning new accounts and before each shipment
- When a list changes, against all existing customers

#### EAR-3: Encryption Items and FIPS

**Two separate topics that are often mixed up:**

**1. Your product contains encryption.** It may be classified under ECCN 5A002, 5D002 or 5E002, or 5A992/5D992 for mass-market items. The duties are classification and reporting. The EAR does not require FIPS-validated modules in a product.

| Item, under License Exception ENC ([15 CFR 740.17](https://www.ecfr.gov/current/title-15/section-740.17)) | Before export | Reports |
|---|---|---|
| Most items, 740.17(b)(1) | Self-classify; may ship at once | Self-classification report by February 1 for the previous year, for the items listed in 740.17(e)(3) |
| Network infrastructure, non-public source code, cryptanalytic and similar items, (b)(2) | Classification request, then 30 days (see below) | Twice a year, by August 1 and February 1 |
| Chips, libraries, toolkits, non-standard cryptography, forensics, (b)(3) | Classification request, then 30 days (see below) | Twice a year for (b)(3)(iii) only |

- The 30 days start when a complete request is registered in SNAP-R. Time that BIS holds the request without action does not count. If BIS says within the period that the item is not authorized for ENC, it may not be used (740.17(d)(2)).
- The former encryption registration no longer exists. Do not ask for a registration number.
- ENC is not available for Country Groups E:1 and E:2.
- Publicly available encryption source code is not subject to the EAR. Notify BIS and the ENC Encryption Request Coordinator only if it uses non-standard cryptography ([15 CFR 742.15(b)](https://www.ecfr.gov/current/title-15/section-742.15)). Published object code leaves the EAR only if its source code meets that rule (15 CFR 734.7(b)).

**2. You store or send controlled technology or software.** [15 CFR 734.18(a)(5)](https://www.ecfr.gov/current/title-15/section-734.18) has the same kind of carve-out as the ITAR: sending or storing it is not an export when it is unclassified, end-to-end encrypted with no third party holding the means of decryption, protected by FIPS 140-2 compliant modules or their successors plus implementation, key management and other controls that follow NIST guidance (or by equally or more effective means), and not intentionally stored in a Country Group D:5 country.

#### EAR-4: Geographic Access Controls

**Requirement**: Block access from comprehensively embargoed countries

**Embargoed Countries** (no exports):

- **Cuba** (CU)
- **Iran** (IR)
- **North Korea** (KP)
- **Crimea, so-called DNR and LNR regions of Ukraine**

Syria is no longer on this list. BIS moved it from Country Group E:1 to B and removed the Syria-wide license requirement of 15 CFR 746.9, effective December 8, 2026 ([rule 2026-25027](https://www.federalregister.gov/d/2026-25027)). It stays in Country Groups D:3 and D:4, so ECCN-based license requirements still apply, and so does screening against the SDN and Entity Lists.

**Partially Sanctioned** (check specific restrictions):

- **Russia** (RU) and **Belarus** (BY) - a license is required for every item with an ECCN, and for many EAR99 items (15 CFR 746.8)
- **Venezuela** (VE) - military end uses and end users (15 CFR 744.21 and 744.22), and a policy of denial under the ITAR (22 CFR 126.1)

**Implementation**:

**AWS WAF Geo-Blocking**:

```json
{
  "Name": "EAR-Embargo-Block",
  "Rules": [{
    "GeoMatchStatement": {
      "CountryCodes": ["CU", "IR", "KP"]
    },
    "Action": "Block"
  }]
}
```

**CloudFront Geo-Restrictions**:

```json
{
  "GeoRestriction": {
    "RestrictionType": "blacklist",
    "Quantity": 4,
    "Items": ["CU", "IR", "KP", "UA"]
  }
}
```

`UA` blocks all of Ukraine, because CloudFront restricts whole countries only. To block just Crimea and the so-called DNR and LNR regions, match on the [region labels](https://docs.aws.amazon.com/waf/latest/developerguide/waf-rule-statement-type-geo-match.html) that AWS WAF adds to each request.

#### EAR-5: Technology Transfer Controls

**Requirement**: Control export of technical data and source code

**What is controlled**: the EAR controls "technology", defined in [15 CFR 772.1](https://www.ecfr.gov/current/title-15/section-772.1) as the information needed to develop, produce, use, operate, install, maintain, repair, overhaul or refurbish an item. Blueprints, plans, models, formulae, design files, manuals and what can be seen in a visual inspection all count. ("Technical data" is the ITAR term.) Published information is not subject to the EAR ([15 CFR 734.7](https://www.ecfr.gov/current/title-15/section-734.7)), with exceptions for encryption software under ECCN 5D002 and for certain firearm production files.

**Deemed Exports** ([15 CFR 734.13](https://www.ecfr.gov/current/title-15/section-734.13)):

- Releasing technology or source code (not object code) to a foreign person in the US is an export
- The destination is the person's most recent country of citizenship or permanent residency
- A license may be required, depending on the technology and that country

**Source Code Controls**:

- Classify source code (often ECCN 5D002 for encryption)
- Restrict access by geography and screening
- Control access to code repositories (GitHub, GitLab)
- Watermark or mark source files

#### EAR-6: Cloud Service Provider Attestations

**Requirement**: Verify CSP provides EAR-compliant features

**CSP Compliance Features**:

| Provider | CMEK | Data Residency | Geo-Blocking |
|----------|------|----------------|--------------|
| **AWS** | ✅ KMS | ✅ Regional | ✅ WAF, CloudFront |
| **Azure** | ✅ Key Vault | ✅ Regional | ✅ Front Door, WAF |
| **GCP** | ✅ Cloud KMS | ✅ Regional | ✅ Cloud Armor |

All three offer FIPS-validated key management. Look up the current certificate rather than relying on a table.

**Required Attestations**:

- FIPS 140-3 validation certificates. For a system already in use, a historical FIPS 140-2 certificate with a plan to replace the module
- Customer-managed encryption keys available
- No CSP access to customer data without permission
- Data residency controls and documentation

**BIS Cloud Computing FAQ**:

- BIS has said that providing computing capacity is not in itself an export of an item
- The customer who uploads or shares controlled technology is normally the exporter
- Software the provider sends to the customer can still be subject to the EAR

#### EAR-7: License Exception Applicability

**Requirement**: Determine if License Exception applies (avoiding license requirement)

**License Exception ENC (Encryption)**: see EAR-3 above for the three groups, waiting times and reports.

**License Exception TSU (Technology and Software, Unrestricted)**, [15 CFR 740.13](https://www.ecfr.gov/current/title-15/section-740.13):

- Operation technology and software: the minimum needed to install, run, maintain or repair an item that was lawfully exported
- Sales technology that supports a quotation or bid
- Bug fixes sent to the same consignee
- Mass-market software under the General Software Note, but not encryption software

**Published information needs no exception.** Publicly available technology and software is not subject to the EAR (15 CFR 734.7). The exceptions are published encryption software that does not meet 15 CFR 742.15(b), see EAR-3, and files ready to produce certain firearms, frames or receivers (734.7(c)).

**License Exception BAG (Baggage)**:

**Eligibility**:

- Personal baggage exports
- Tools of trade for business travelers
- Laptops, phones with encryption

**Limits**: Reasonable quantities for personal/professional use

**License Exception TMP (Temporary)**:

**Eligibility**:

- Temporary exports/re-exports for:
  - Testing and evaluation
  - Demonstrations
  - Exhibitions and trade shows

**Duration**: Typically 1 year, renewable

### Jurisdiction Determination

**Decision Tree**:

```
Step 1: Is the item on the US Munitions List (USML)?
├─ YES → ITAR applies (State Department DDTC jurisdiction)
│   └─ End analysis - use ITAR framework
└─ NO → Continue to Step 2

Step 2: Is the item on the Commerce Control List (CCL)?
├─ YES → EAR applies with specific ECCN
│   ├─ High-level ECCN (e.g., 5D002) → May require license
│   ├─ Check License Exceptions (ENC, TSU, BAG, TMP)
│   └─ Prohibited: embargoed countries, denied parties
└─ NO → Continue to Step 3

Step 3: Item not on USML or CCL
└─ Likely EAR99
    ├─ No license required for most destinations to most end-users
    ├─ License still required for exports to comprehensively embargoed destinations (15 CFR 746)
    ├─ License still required when end-user is on the Entity List, DPL, or SDN
    ├─ License still required for prohibited end-uses under 15 CFR 744 (proliferation, military end-use, military-intelligence end-use)
    └─ The "knowledge" standard applies: if you know or have reason to know the item is destined for a prohibited use or user, a license is required even for EAR99
```

**Commodity Jurisdiction (CJ) Request**:

- Submit to DDTC if uncertain USML vs CCL
- Form DS-4076, submitted electronically. Registration with DDTC is not needed first, and there is no fee
- DDTC gives a preliminary response within 10 working days. If there is no final determination after 45 days, you can ask for expedited processing ([22 CFR 120.12](https://www.ecfr.gov/current/title-22/section-120.12))
- The determination can be appealed

### Framework Crosswalk

**Overlapping Controls** (implement once, satisfies both):

✅ **End-to-End Encryption**

- Both rules have a carve-out for unclassified data that is end-to-end encrypted: 22 CFR 120.54(a)(5) and 15 CFR 734.18(a)(5)
- Build once with FIPS-validated modules and keys no third party can use. The excluded countries differ: 22 CFR 126.1 for the ITAR, Country Group D:5 for the EAR

✅ **Records**

- Both rules require the listed export records for five years: 22 CFR 122.5 and [15 CFR part 762](https://www.ecfr.gov/current/title-15/part-762)
- Neither covers every log. CloudTrail or equivalent is evidence; scope the retention to the logs that carry those records

✅ **Release to Foreign Persons**

- Both treat a release inside the US as an export. The ITAR covers all technical data, the EAR covers technology and source code that need a license for that person's country

**Framework-Specific Controls**:

**ITAR-Only**:

- ITAR-1: US Person Verification (the EAR has no blanket rule, only deemed export licensing)
- ITAR-2: US-located residency by default, with the 22 CFR 120.54 encryption carve-out available (EAR geography is driven by sanctions and licensing, not a uniform rule)
- ITAR-5: Network Isolation (engineering practice for ITAR scope, not a rule in either regulation)

**EAR-Only**:

- EAR-1: ECCN Classification (ITAR uses USML categories)
- EAR-2: Denied Party Screening against the BIS lists. ITAR exporters screen too, for debarred parties (22 CFR 127.7) and proscribed countries (22 CFR 126.1)
- EAR-7: License Exceptions (not available for ITAR)

**Compliance Strategy**:

- **If ITAR applies**: Default to strictest controls (US-person access, US-located regions). The 22 CFR 120.54 encryption carve-out gives you some deployment flexibility if counsel blesses it.
- **If EAR applies**: Apply ECCN-specific controls, denied-party screening, and the current 15 CFR 746 sanctions rules.
- **If both apply**: Segregate systems OR apply ITAR defaults plus EAR additions.

### Cloud Platform Recommendations

"FedRAMP High authorized" below is the wording the providers have used. FedRAMP now lists offerings as FedRAMP Certified with a Certification Class (Class D loosely aligns with High), so check the [FedRAMP Marketplace](https://marketplace.fedramp.gov/) for each provider's current listing.

**ITAR Workloads**:

1. **AWS GovCloud** (highly recommended)
   - FedRAMP High authorized
   - US persons-only personnel
   - Physical isolation from commercial

2. **Azure Government** (highly recommended)
   - FedRAMP High authorized
   - Screened US personnel

3. **GCP Assured Workloads** (recommended)
   - ITAR compliance configuration
   - Data residency enforcement

**EAR Workloads**:

1. **AWS Commercial** (with controls)
   - FIPS-validated keys in KMS, if you rely on the 734.18 carve-out
   - WAF for geo-blocking
   - Denied party screening in provisioning

2. **Azure Commercial** (with controls)
   - FIPS-validated keys in Key Vault, if you rely on the carve-out
   - Front Door for geo-filtering

3. **GCP Commercial** (with controls)
   - FIPS-validated keys in Cloud KMS, if you rely on the carve-out
   - Cloud Armor for geo-blocking

### Common Implementation Challenges

1. **US Person Verification** (ITAR)
   - Challenge: Proving US-person status without collecting more than needed
   - Solution: Integrate with HR onboarding, maintain verification database

2. **Denied Party Screening** (EAR)
   - Challenge: Real-time screening at scale
   - Solution: Automated screening APIs (Dow Jones, LexisNexis, OpenSanctions)

3. **Data Residency Compliance** (ITAR)
   - Challenge: Accidental non-US region deployment
   - Solution: Service Control Policies, resource tagging policies

4. **ECCN Classification** (EAR)
   - Challenge: Understanding CCL and determining ECCN
   - Solution: Consult trade compliance counsel, BIS ECCN search tool

5. **License Exception Determination** (EAR)
   - Challenge: Knowing when exceptions apply
   - Solution: Document exception applicability, consult BIS guidance

### Enforcement and Penalties

**ITAR Violations**:

- **Civil Penalties**: Up to \$1,271,078 per violation or twice the transaction value, whichever is greater ([22 CFR 127.10](https://www.ecfr.gov/current/title-22/section-127.10); adjusted yearly)
- **Criminal Penalties**: Up to \$1,000,000 fine and 20 years imprisonment
- **Debarment**: Loss of the ability to take part in ITAR-controlled exports

**EAR Violations**:

- **Civil Penalties**: Up to \$374,474 per violation or twice the transaction value, whichever is greater ([15 CFR 6.3](https://www.ecfr.gov/current/title-15/section-6.3); adjusted yearly)
- **Criminal Penalties**: Up to \$1,000,000 fine and 20 years imprisonment
- **Denial of Export Privileges**: Loss of ability to export

**Voluntary Self-Disclosure**:

- Mitigating factor in enforcement
- Reduced penalties for self-reported violations
- DDTC and BIS encourage self-disclosure ([22 CFR 127.12](https://www.ecfr.gov/current/title-22/section-127.12), [15 CFR 764.5](https://www.ecfr.gov/current/title-15/section-764.5)). Decide with counsel, before anyone deletes or moves records

### Resources

**ITAR Resources**:

- DDTC Website: https://www.pmddtc.state.gov
- ITAR Regulations: 22 CFR 120-130
- USML: 22 CFR 121
- Registration: Form DS-2032

**EAR Resources**:

- BIS Website: https://www.bis.gov
- EAR Regulations: 15 CFR 730-774
- CCL: 15 CFR 774 Supplement No. 1
- Encryption: https://www.bis.doc.gov/index.php/encryption-and-export-administration-regulations-ear
- Denied Parties Lists: https://www.bis.doc.gov/index.php/policy-guidance/lists-of-parties-of-concern

## Capabilities

- ITAR vs EAR jurisdiction determination (USML vs CCL decision tree)
- DDTC registration guidance and annual renewal process
- US person verification strategies for cloud environments
- FIPS-validated and end-to-end encryption across AWS, Azure, and GCP, and the two carve-outs that depend on it
- Denied party screening automation and API integration
- ECCN classification for encryption software and technology
- License Exception applicability (ENC, TSU, BAG, TMP)
- Data residency verification: ITAR defaults to US-located storage (with the 22 CFR 120.54 encryption carve-out where counsel approves); EAR residency depends on ECCN, licensing posture, and current 15 CFR 746 sanctions
- Cloud platform selection (GovCloud vs commercial) based on framework
- Deemed export analysis for foreign national access to technical data
- Crosswalk between ITAR and EAR overlapping and unique controls
- Export control marking and resource tagging strategies
- Audit trail configuration and 5-year retention for records within 22 CFR 122.5 and 15 CFR part 762 scope
- Evidence planning with `/us-export:evidence-checklist`
- Voluntary self-disclosure guidance for potential violations
