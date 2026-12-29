---
name: jurisdiction
description: Determine ITAR vs EAR jurisdiction applicability
---

# Export Control Jurisdiction

> **Engineering guidance only. Not legal advice.** Jurisdiction determinations are made by DDTC and BIS (Commodity Jurisdiction and Classification Requests), not by this toolkit. Use the decision framework below as a starting point for internal triage; file a Commodity Jurisdiction (CJ) request or an ECCN classification through counsel before relying on any determination.

Helps determine whether ITAR, EAR, or both apply to your products, technology, and services.

## Arguments

- Argument 1 - Product/technology description (required)
- Argument 2 - Industry (optional: defense, commercial, technology, aerospace)

## Decision Framework

### Primary Jurisdiction Question

**Is the item on the US Munitions List (USML)?**

- **YES** → ITAR applies (State Department, DDTC)
- **NO** → Continue to EAR analysis

### USML Categories (ITAR)

The USML contains 21 categories of defense articles:

| Category | Description | Examples |
|----------|-------------|----------|
| I | Firearms | Fully automatic firearms, silencers. Most semi-automatic firearms are on the CCL |
| II | Guns and Armament | Artillery, mortars, large-caliber guns |
| III | Ammunition and Ordnance | Ammunition for Category I and II weapons |
| IV | Launch Vehicles, Missiles, Bombs | Missiles, rockets, torpedoes, bombs, mines |
| V | Explosives | Plastic explosives, detonators |
| VI | Surface Vessels of War | Naval ships |
| VII | Tanks and Military Vehicles | Armored vehicles, tanks |
| VIII | Aircraft | Military aircraft, drones |
| IX | Military Training Equipment | Simulators, training devices |
| X | Protective Personnel Equipment | Body armor, helmets |
| XI | Military Electronics | Radar, jamming equipment |
| XII | Fire Control, Laser, Imaging, Guidance | Targeting systems, night vision |
| XIII | Materials and Miscellaneous | Specialized materials |
| XIV | Toxicological Agents | Chemical agents |
| XV | Spacecraft | Satellites, space vehicles |
| XVI | Nuclear Weapons | (See separate regulations) |
| XVII | Classified Articles | Classified articles and data not listed elsewhere |
| XVIII | Directed Energy Weapons | Lasers, particle beams |
| XIX | Gas Turbine Engines | Military jet engines |
| XX | Submersible Vessels | Submarines |
| XXI | Miscellaneous | Other defense articles |

### Commerce Control List Categories (EAR)

If NOT on USML, check if on CCL:

| Category | Description | Examples |
|----------|-------------|----------|
| 0 | Nuclear | Nuclear materials, equipment |
| 1 | Materials | Special materials, composites |
| 2 | Materials Processing | Machine tools, equipment |
| 3 | Electronics | Semiconductors, chip-making equipment |
| 4 | Computers | Processors, supercomputers |
| 5 | Telecommunications and Information Security | Networking (Part 1), encryption (Part 2) |
| 6 | Sensors and Lasers | Sensors, optical equipment |
| 7 | Navigation and Avionics | GPS, inertial systems |
| 8 | Marine | Marine equipment |
| 9 | Aerospace and Propulsion | Aircraft parts, engines |

## Jurisdiction Scenarios

### Scenario 1: Defense Contractor

**Product**: Technical data for military aircraft avionics
**Analysis**: Military aircraft → USML Category VIII → **ITAR applies**
**Posture (validate with counsel)**: DDTC registration, US-person access, US-located data by default (22 CFR 120.54 encryption carve-out available)
**Recommendation**: Use AWS GovCloud or Azure Government

### Scenario 2: Encryption Software Company

**Product**: Commercial encryption software
**Analysis**: Encryption software → CCL Category 5 Part 2 → **EAR applies**
**ECCN**: Likely 5D002 (encryption software)
**License Exception**: ENC may apply
**Requirements**: Self-classification or a classification request, reports to BIS, party and destination screening
**Recommendation**: Commercial cloud, with geo-blocking and screening before download

### Scenario 3: Semiconductor Manufacturer

**Product**: Advanced microprocessors
**Analysis**: Computer chips → CCL Category 3 or 4 → **EAR applies**
**ECCN**: Varies by specifications (3A001, 4A003, etc.)
**Requirements**: Entity List screening (China restrictions), classification
**Recommendation**: Commercial cloud with denied party screening

### Scenario 4: Aerospace Company

**Product**: Jet engine components for both military and commercial aircraft
**Analysis**: Decide for each part. Jurisdiction follows the item, not the customer:

- Listed in USML Category XIX, or caught by one of its "specially designed" paragraphs → ITAR, even when sold to a commercial customer
- Not on the USML → EAR (CCL Category 9), even when sold to the military. "600 series" ECCNs cover many military parts
- A defense article stays under the ITAR after it is built into something else ([22 CFR 120.11(c)](https://www.ecfr.gov/current/title-22/section-120.11))

**Requirements**: A documented determination per part number, and separate handling for ITAR parts and data
**Recommendation**: Segregated environments (GovCloud for ITAR, commercial for EAR)

### Scenario 5: Cloud Service Provider

**Product**: Infrastructure as a Service (IaaS)
**Analysis**: Providing computing capacity is not in itself an export of an item, according to BIS guidance. Software sent to customers can be subject to the EAR, and sanctions rules still apply to the provider
**Customers** who upload controlled data are normally the exporters
**Requirements**: Offer FIPS-validated encryption, data residency controls and access logs
**Recommendation**: Offer GovCloud/Government regions for ITAR customers

## Gray Areas and Dual Jurisdiction

**Dual-Use Technology**:

- An item is under one regulation, not both. Start with the USML, then the CCL ([22 CFR 120.11](https://www.ecfr.gov/current/title-22/section-120.11), 15 CFR part 774 supplement no. 4)
- "Specially designed" decides many parts and components, and the two rules define it separately (22 CFR 120.41, 15 CFR 772.1)
- A company, a product line or a system can still hold items under both
- A Commodity Jurisdiction (CJ) request settles doubt

**Technical Data**:

- Drawings, blueprints, source code
- ITAR if for defense articles
- EAR if for commercial/dual-use

**Deemed Exports**:

- Applies to both ITAR and EAR
- Foreign nationals accessing controlled data in the US
- ITAR: No foreign national access without authorization
- EAR: Deemed export license may be required

## Commodity Jurisdiction (CJ) Request

If uncertain, submit CJ request to State Department:

**Process**:

1. Submit detailed product description to DDTC
2. DDTC reviews against USML
3. Decision: USML (ITAR) or CCL (EAR jurisdiction)
4. Timeline: preliminary response within 10 working days. After 45 days without a final determination you can ask for expedited processing ([22 CFR 120.12](https://www.ecfr.gov/current/title-22/section-120.12))

**Cost**: No fee
**Form**: DS-4076 Commodity Jurisdiction Request

## Decision Matrix

| Product Type | Likely Jurisdiction | Authority | Key Requirements |
|--------------|-------------------|-----------|------------------|
| Military weapons | ITAR | State DDTC | US persons, US regions, registration |
| Defense technical data | ITAR | State DDTC | US persons, classification, marking |
| Encryption software | EAR | Commerce BIS | ECCN 5D002 or 5D992, ENC conditions and reports, screening |
| Semiconductors | EAR | Commerce BIS | Entity List, classification |
| Dual-use tech | One or the other, item by item | State or Commerce | Order of review, documented per item |
| Cloud services | Usually the customer's duty | Both | Support customer compliance |

## Examples

```bash
# Determine jurisdiction for encryption software
/us-export:jurisdiction "Commercial encryption software with AES-256"

# Aerospace dual-use product
/us-export:jurisdiction "Jet engine components" aerospace

# Technical data for defense
/us-export:jurisdiction "Technical drawings for military radar system" defense

# Cloud infrastructure service
/us-export:jurisdiction "IaaS cloud platform" technology
```

## Compliance Recommendation

**If ITAR applies**:

- Use `/us-export:itar-assess` for detailed requirements
- Consider GovCloud/Government cloud
- Implement US person verification

**If EAR applies**:

- Use `/us-export:ear-assess` for detailed requirements
- Commercial cloud with geo-blocking
- Implement denied party screening

**If both apply**:

- Segregate systems by jurisdiction of the item
- Use `/us-export:assess both` for comprehensive evaluation
- Consider separate environments (GovCloud + commercial)

## Resources

- **USML**: 22 CFR 121 (ITAR)
- **CCL**: 15 CFR 774 Supplement No. 1 (EAR)
- **CJ Process**: https://www.pmddtc.state.gov/ddtc_public/ddtc_public?id=ddtc_public_portal_cj_landing
