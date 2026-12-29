# singapore-pdpa: Singapore Personal Data Protection Act 2012 (PDPA)

Reference-depth framework plugin for Singapore's Personal Data Protection Act 2012. Install and run:

```bash
/plugin install singapore-pdpa@grc-engineering-suite
/singapore-pdpa:scope                    # organization or data intermediary, and which duties apply
/singapore-pdpa:evidence-checklist       # what to collect, by obligation
/singapore-pdpa:assess                   # gap assessment, reported by obligation
```

## Status: Reference

The plugin has scope determination, an evidence checklist by data protection obligation, and a gap assessment backed by the SCF crosswalk (30 SCF controls to 14 PDPA items).

### Level up to Full

Full depth adds framework-native workflow commands, for example breach assessment against the notification thresholds, a legitimate interests assessment, or a transfer check. If you practice Singapore data protection law, see the [Framework Plugin Guide](../../../docs/FRAMEWORK-PLUGIN-GUIDE.md).

## Metadata

| Key | Value |
|---|---|
| SCF framework ID | `apac-sgp-pdpa-2012` |
| Region | APAC |
| Country | SG |
| SCF controls mapped | 30 |
| Framework controls mapped | 14 |
| Depth | Reference |
| Regulator | Personal Data Protection Commission (PDPC) |

## References

- [Personal Data Protection Act 2012](https://sso.agc.gov.sg/Act/PDPA2012)
- [PDPC](https://www.pdpc.gov.sg)
- [Secure Controls Framework](https://securecontrolsframework.com), crosswalk source (CC BY-ND 4.0)
- [SCF API entry](https://grcengclub.github.io/scf-api/api/crosswalks/apac-sgp-pdpa-2012.json)
