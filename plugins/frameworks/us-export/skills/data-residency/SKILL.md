---
name: data-residency
description: Verify data residency requirements for ITAR and EAR
---

# Data Residency Verification

> **Engineering guidance only. Not legal advice.** ITAR and EAR residency postures vary by USML category, ECCN, deployment model, encryption posture, and CSP attestations. The defaults below are starting points, not compliance positions. The country lists here can lag the live BIS sanctions text; verify against the [BIS country guidance](https://www.bis.doc.gov/index.php/policy-guidance/country-guidance) and 22 CFR 120.54 (the ITAR encrypted-technical-data carve-out) before acting.

Verifies data residency posture for ITAR (US-located by default) and EAR (BIS-driven sanctions and licensing).

## Arguments

- Argument 1 - Framework (optional: itar, ear, both) - defaults to "both"
- Argument 2 - Cloud provider (optional: aws, azure, gcp, all) - defaults to "all"

## ITAR Data Residency Requirements

### Posture: US-Located Storage by Default

ITAR-controlled technical data is stored in US-located systems by default. [22 CFR 120.54(a)(5)](https://www.ecfr.gov/current/title-22/section-120.54) says that sending or storing unclassified, end-to-end-encrypted technical data is not an export, so storage abroad can be defensible. This is not a free pass: the encryption has to be end-to-end with FIPS-compliant modules plus implementation, key management and other controls that follow NIST guidance (or other means of at least AES-128 strength), no third party may hold the means of decryption, the data may not be sent to, stored in or sent from a [22 CFR 126.1](https://www.ecfr.gov/current/title-22/section-126.1) country, and the recipient must be the sender, a US person in the US, or someone authorized. Get counsel to confirm the posture in writing. When in doubt, default to US-located regions.

### Recommended Cloud Regions

#### AWS GovCloud (Highly Recommended)

**US Government Regions**:

- `us-gov-west-1` (Oregon) - US West (GovCloud)
- `us-gov-east-1` (Virginia) - US East (GovCloud)

**Benefits**:

- FedRAMP High authorized
- US persons-only personnel
- Physical isolation from AWS commercial
- ITAR compliance support

**Verification**:

```bash
aws ec2 describe-regions --region us-gov-west-1
aws s3api list-buckets --region us-gov-west-1
```

#### AWS Commercial (US Regions Only)

**Approved US Regions** (with additional controls):

- `us-east-1` (Virginia)
- `us-east-2` (Ohio)
- `us-west-1` (California)
- `us-west-2` (Oregon)

**Prohibited Regions**:

- Any non-US region (eu-west-1, ap-southeast-1, etc.)
- Global services must be configured for US-only

#### Azure Government (Highly Recommended)

**US Government Regions**:

- `usgovvirginia` - US Gov Virginia
- `usgoviowa` - US Gov Iowa (DoD only)
- `usgovtexas` - US Gov Texas
- `usgovarizona` - US Gov Arizona
- `usdodeast` - US DoD East
- `usdodcentral` - US DoD Central

**Benefits**:

- FedRAMP High authorized
- Screened US personnel
- Dedicated infrastructure

**Verification**:

```bash
az cloud list --query '[?name==`AzureUSGovernment`]'
az account list-locations --query '[?name==`usgovvirginia`]'
```

#### GCP with Assured Workloads

**US Regions**:

- `us-central1` (Iowa)
- `us-east1` (South Carolina)
- `us-east4` (Virginia)
- `us-west1` (Oregon)
- `us-west2` (Los Angeles)
- `us-west3` (Salt Lake City)
- `us-west4` (Las Vegas)

**Assured Workloads Configuration**:

- ITAR compliance controls
- Data residency enforcement
- Personnel access controls

**Verification**:

```bash
gcloud compute regions list --filter='name:us-*'
gcloud assured list --location=us-central1
```

## EAR Data Residency Posture

### BIS-Driven, Not "Any Region Worldwide"

EAR doesn't impose a uniform "store data in US-only regions" rule, but it also isn't "any region worldwide minus the embargoed countries." Storing controlled technology or source code abroad can be an export. [15 CFR 734.18(a)(5)](https://www.ecfr.gov/current/title-15/section-734.18) takes unclassified, end-to-end-encrypted technology and software out of that definition, on nearly the same terms as the ITAR carve-out: FIPS-compliant modules plus implementation, key management and other controls that follow NIST guidance, or equally effective means, and no intentional storage in a Country Group D:5 country. The relevant access controls depend on:

- **Your item's ECCN** (or EAR99 status), per the Commerce Control List
- **Whether a license exception applies** under [15 CFR 740](https://www.ecfr.gov/current/title-15/part-740) (ENC, TSU, etc.)
- **Current sanctions** under [15 CFR 746](https://www.ecfr.gov/current/title-15/part-746), which extend well beyond the "comprehensive embargo" countries

### Sanctions Snapshot (Verify Before Acting)

The list below is a snapshot, not a substitute for the current BIS country guidance. Sanctions move quickly. Before deploying access controls, check the [BIS country guidance page](https://www.bis.doc.gov/index.php/policy-guidance/country-guidance) and the most recent Federal Register entries.

**Comprehensive embargoes** (broad export restrictions, [15 CFR 746](https://www.ecfr.gov/current/title-15/part-746)):

- **Cuba** (CU)
- **Iran** (IR)
- **North Korea** (KP)

Syria is no longer on this list. BIS moved it from Country Group E:1 to B and removed the Syria-wide license requirement of 15 CFR 746.9, effective December 8, 2026 ([rule 2026-25027](https://www.federalregister.gov/d/2026-25027)). It stays in Country Groups D:3 and D:4, so ECCN-based license requirements still apply, and so does screening against the SDN and Entity Lists.

**Region-specific comprehensive sanctions** (15 CFR 746.6):

- **Crimea, so-called Donetsk People's Republic, and Luhansk People's Republic regions of Ukraine**

**Country-specific item-level controls** (verify scope against current BIS text):

- **Russia** (RU) and **Belarus** (BY): broad item-level restrictions under [15 CFR 746.8](https://www.ecfr.gov/current/title-15/section-746.8); not a partial regime
- **Venezuela** (VE): military end uses and end users under [15 CFR 744.21](https://www.ecfr.gov/current/title-15/section-744.21) and 744.22
- **Other countries**: BIS publishes ongoing entity-list and country-specific actions; the BIS country guidance page is authoritative

### Geographic Access Controls

#### AWS WAF Geo-Blocking

```bash
# Create WAF rule to block embargoed countries
aws wafv2 create-web-acl \
  --name EAR-Embargo-Block \
  --scope REGIONAL \
  --default-action Allow={} \
  --rules file://embargo-rule.json

# embargo-rule.json includes:
# GeoMatchStatement blocking: CU, IR, KP
```

#### AWS CloudFront Geo-Restrictions

```bash
# Check CloudFront distribution restrictions
aws cloudfront get-distribution-config --id DISTRIBUTION_ID

# Configure geo-restriction
{
  "GeoRestriction": {
    "RestrictionType": "blacklist",
    "Quantity": 4,
    "Items": ["CU", "IR", "KP", "UA"]
  }
}
```

`UA` blocks all of Ukraine, because CloudFront restricts whole countries only. To block just Crimea and the so-called DNR and LNR regions, match on the [region labels](https://docs.aws.amazon.com/waf/latest/developerguide/waf-rule-statement-type-geo-match.html) that AWS WAF adds to each request.

#### Azure Front Door Geo-Filtering

```bash
# Create Front Door with geo-filtering
az network front-door create \
  --name ear-compliance \
  --resource-group myResourceGroup

# Add geo-filtering rules to block embargoed countries
```

#### GCP Cloud Armor

```bash
# Create Cloud Armor security policy
gcloud compute security-policies create ear-embargo-block \
  --description "Block embargoed countries for EAR compliance"

# Add rule to block countries
gcloud compute security-policies rules create 1000 \
  --security-policy ear-embargo-block \
  --expression "origin.region_code == 'CU' || origin.region_code == 'IR' || origin.region_code == 'KP'" \
  --action "deny-403"
```

## Data Residency Verification Matrix

| Framework | Requirement | Allowed Regions | Blocked Regions |
|-----------|-------------|-----------------|-----------------|
| **ITAR** | US-located by default; 22 CFR 120.54 encryption carve-out available | us-gov-*, us-east-*, us-west-* by default | Non-US regions unless encryption posture is documented and counsel-approved |
| **EAR** | ECCN-driven; sanctions per 15 CFR 746; 15 CFR 734.18 encryption carve-out available | Depends on ECCN, license exceptions, and current sanctions | At minimum: comprehensive embargoes (CU, IR, KP), Crimea/DNR/LNR (746.6), Russia and Belarus item controls (746.8). Verify against current BIS country guidance. |

## Multi-Region Considerations

### ITAR Multi-Region

**Allowed**: Multiple US regions for redundancy

```
Primary: us-gov-west-1
Backup: us-gov-east-1
```

**Not allowed without the carve-out or an authorization**: Cross-border replication

```
us-east-1 → eu-west-1  ❌ NOT BY DEFAULT
us-gov-west-1 → us-gov-east-1  ✅ ALLOWED
```

### EAR Multi-Region

**Permitted regions depend on the ECCN, applicable license exceptions, and current 15 CFR 746 sanctions.** Without those facts, "any region worldwide" is wrong. With those facts, common patterns:

```
Primary: us-east-1
DR: eu-west-1  ✅ Often OK for EAR99 / unrestricted ECCNs with denied-party screening; verify under your ECCN
DR: ap-southeast-1  ✅ Often OK for the same; check that no entity-list parties are in the access path
```

**Always blocked** (comprehensive embargoes plus region-specific sanctions):

```
Any region → Iran, Cuba, North Korea  ❌
Any region → Crimea / DNR / LNR regions of Ukraine  ❌
Item-controlled access → Russia, Belarus  ❌ for items under 15 CFR 746.8
```

## Cloud Provider Support Matrix

"FedRAMP High" below is the wording the providers have used. FedRAMP now lists offerings as FedRAMP Certified with a Certification Class (Class D loosely aligns with High), so check the [FedRAMP Marketplace](https://marketplace.fedramp.gov/) for each provider's current listing.

| Provider | ITAR Support | EAR Support | Notes |
|----------|--------------|-------------|-------|
| **AWS GovCloud** | ✅ Highly Recommended | ✅ Yes | FedRAMP High, US persons |
| **AWS Commercial** | ⚠️ Limited (US regions) | ✅ Yes | Requires additional controls |
| **Azure Government** | ✅ Highly Recommended | ✅ Yes | FedRAMP High |
| **Azure Commercial** | ⚠️ Limited (US regions) | ✅ Yes | Requires additional controls |
| **GCP Assured Workloads** | ✅ Recommended | ✅ Yes | With ITAR configuration |
| **GCP Commercial** | ⚠️ Limited (US regions) | ✅ Yes | Requires configuration |

All of them offer FIPS-validated key management. FIPS 140-2 certificates moved to the historical list on September 22, 2026. NIST supports them in **existing** systems until a FIPS 140-3 module can replace them, but not in new ones. Look up the certificate of the service you use in the [NIST CMVP search](https://csrc.nist.gov/projects/cryptographic-module-validation-program/validated-modules/search).

## Verification Commands

### Check Current Data Locations

**AWS**:

```bash
# S3 bucket locations ("None" means us-east-1)
aws s3api list-buckets | jq -r '.Buckets[].Name' | while read bucket; do
  location=$(aws s3api get-bucket-location --bucket "$bucket" --query 'LocationConstraint' --output text)
  echo "$bucket: $location"
done

# RDS instances
aws rds describe-db-instances --query 'DBInstances[*].{Name:DBInstanceIdentifier,AZ:AvailabilityZone}'

# EC2 instances
aws ec2 describe-instances --query 'Reservations[*].Instances[*].{Id:InstanceId,AZ:Placement.AvailabilityZone}'
```

**Azure**:

```bash
# Resource locations
az resource list --query '[].{Name:name,Location:location}' --output table

# Storage account locations
az storage account list --query '[].{Name:name,Location:location}' --output table
```

**GCP**:

```bash
# Bucket locations
gcloud storage buckets list --format='table(name,location)'

# Compute instances
gcloud compute instances list --format='table(name,zone)'

# Cloud SQL instances
gcloud sql instances list --format='table(name,region)'
```

## Compliance Recommendations

### For ITAR Workloads

1. **Use GovCloud/Government Regions**
   - AWS GovCloud (us-gov-west-1, us-gov-east-1)
   - Azure Government (usgovvirginia, usgovtexas)
   - GCP Assured Workloads (with ITAR config)

2. **Disable Cross-Border Features**
   - No global accelerators
   - No edge caching outside US
   - No replication to non-US regions

3. **Verify US-Only Personnel**
   - CSP support staff with access to unencrypted data are US persons
   - No release of technical data to foreign persons without authorization

### For EAR Workloads

1. **Implement Geo-Blocking**
   - AWS WAF, CloudFront restrictions
   - Azure Front Door filtering
   - GCP Cloud Armor policies

2. **Monitor Access Logs**
   - CloudTrail, Azure Monitor, GCP Logging
   - Alert on access from embargoed countries
   - Block and report denied party access

3. **Screen Users by Geography**
   - IP-based geolocation
   - Account provisioning screening
   - Continuous monitoring

## Examples

```bash
# Verify ITAR data residency (US-only)
/us-export:data-residency itar aws

# Verify EAR embargo screening
/us-export:data-residency ear all

# Comprehensive verification for both frameworks
/us-export:data-residency both all

# Azure-specific ITAR verification
/us-export:data-residency itar azure
```

## Common Violations

### Common ITAR Risk Patterns (Validate Each With Counsel)

⚠ **ITAR technical data in a non-US region without the 22 CFR 120.54 encryption carve-out documented**

```
s3://my-bucket (eu-west-1) holding plaintext or single-key-managed-by-CSP technical data  ← high risk
```

⚠ **Cross-border replication of plaintext technical data**

```
us-east-1 → ap-southeast-1 with no end-to-end encryption layer  ← high risk
```

⚠ **CDN with non-US edge caching ITAR technical data**

```
CloudFront with European edge locations caching ITAR-bearing payloads  ← high risk
```

### Common EAR Risk Patterns (Validate Each With Counsel)

⚠ **Controlled software or technology reachable from embargoed countries**

```
User login from Iran (IR) to a repository with 5D002 source code  ← high risk
```

⚠ **No geo-blocking configured**

```
WAF rules allow all countries  ← no control in place, although the EAR does not prescribe geo-blocking
```

⚠ **Party not screened**

```
Entity List company granted access  ← high risk
Company owned by an Entity List company granted access  ← red flag, resolve first
```
