# us-export: ITAR and EAR

Reference-depth framework plugin for US export controls: the International Traffic in Arms Regulations (22 CFR parts 120 to 130) and the Export Administration Regulations (15 CFR parts 730 to 774). Engineering guidance, not legal advice. Install and run:

```bash
/plugin install us-export@grc-engineering-suite
/us-export:jurisdiction "<item>"     # which rule an item falls under; start here
/us-export:evidence-checklist        # what to collect, by area
/us-export:assess                    # gap assessment for ITAR, EAR or both
```

| Command | Use it for |
|---|---|
| `/us-export:jurisdiction` | Scope: USML, CCL or EAR99, item by item |
| `/us-export:assess` | Combined assessment |
| `/us-export:itar-assess` | ITAR in detail, with registration and fees |
| `/us-export:ear-assess` | EAR in detail, with encryption items and reports |
| `/us-export:data-residency` | Regions, geo-blocking and the two encryption carve-outs |
| `/us-export:compliance-matrix` | ITAR and EAR side by side |
| `/us-export:evidence-checklist` | Evidence and record retention |

## Status: Reference

The plugin has scope determination, an evidence checklist and gap assessments. The Secure Controls Framework has no crosswalk for the ITAR or the EAR, so the assessments use the plugin's own control lists (ITAR-1 to ITAR-7, EAR-1 to EAR-7).

### Level up to Full

Full depth adds workflow commands for the audit ritual, for example a License Exception ENC decision and report builder, a technology control plan, or a voluntary disclosure timeline. See the [Framework Plugin Guide](../../../docs/FRAMEWORK-PLUGIN-GUIDE.md).

## Metadata

| Key | Value |
|---|---|
| SCF framework ID | None |
| Region | Americas |
| Country | US |
| Depth | Reference |
| Regulators | Directorate of Defense Trade Controls (DDTC), Bureau of Industry and Security (BIS) |

## Keeping it current

Section references were checked against the eCFR as of 23 December 2026. Sanctions, list rules and penalty amounts change several times a year, so check the linked section before you act.

## References

- [ITAR, 22 CFR parts 120 to 130](https://www.ecfr.gov/current/title-22/chapter-I/subchapter-M)
- [EAR, 15 CFR parts 730 to 774](https://www.ecfr.gov/current/title-15/subtitle-B/chapter-VII/subchapter-C)
- [DDTC](https://www.pmddtc.state.gov) and [BIS](https://www.bis.gov)
- [Consolidated Screening List](https://www.trade.gov/consolidated-screening-list)
