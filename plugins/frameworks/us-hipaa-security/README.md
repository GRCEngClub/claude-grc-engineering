# us-hipaa-security: HIPAA Security Rule

Reference-depth framework plugin for the HIPAA Security Rule (45 CFR Part 164, Subpart C). Install and run:

```bash
/plugin install us-hipaa-security@grc-engineering-suite
/us-hipaa-security:scope                 # covered entity, business associate or neither, and which systems
/us-hipaa-security:evidence-checklist    # what to collect, by safeguard category
/us-hipaa-security:assess                # gap assessment through the SCF crosswalk
```

## Status: Reference

The plugin has scope determination, an evidence checklist that marks each specification as Required or Addressable, and a gap assessment backed by the SCF crosswalk (136 SCF controls to 87 HIPAA items).

### Level up to Full

Full depth adds framework-native workflow commands, for example a risk analysis review, a record of decisions on addressable specifications, or a business associate agreement check. See the [Framework Plugin Guide](../../../docs/FRAMEWORK-PLUGIN-GUIDE.md).

## Metadata

| Key | Value |
|---|---|
| SCF framework ID | `usa-federal-law-hipaa-security-rule-2013` |
| Region | Americas |
| Country | US |
| SCF controls mapped | 136 |
| Framework controls mapped | 87 |
| Depth | Reference |
| Regulator | HHS Office for Civil Rights (OCR) |

## References

- [45 CFR Part 164, Subpart C](https://www.ecfr.gov/current/title-45/subtitle-A/subchapter-C/part-164/subpart-C)
- [HHS: the Security Rule](https://www.hhs.gov/hipaa/for-professionals/security/index.html)
- [NIST SP 800-66 Rev. 2](https://csrc.nist.gov/pubs/sp/800/66/r2/final)
- [Secure Controls Framework](https://securecontrolsframework.com), crosswalk source (CC BY-ND 4.0)
