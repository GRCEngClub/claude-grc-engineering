# ch-fadp: Swiss Federal Act on Data Protection (FADP)

Reference-depth framework plugin for the revised Swiss Federal Act on Data Protection and its ordinance, in force since 1 September 2023. Install and run:

```bash
/plugin install ch-fadp@grc-engineering-suite
/ch-fadp:scope                    # does the act apply, and which duties are triggered
/ch-fadp:evidence-checklist       # what to collect, by area
/ch-fadp:assess                   # gap assessment, reported by article
```

## Status: Reference

The plugin has scope determination, an evidence checklist with the ordinance's retention periods, and a gap assessment backed by the SCF crosswalk (35 SCF controls to 90 FADP items).

### Level up to Full

Full depth adds framework-native workflow commands, for example an impact assessment review, a transfer mechanism check or breach triage. If you practice Swiss data protection law, see the [Framework Plugin Guide](../../../docs/FRAMEWORK-PLUGIN-GUIDE.md).

## Metadata

| Key | Value |
|---|---|
| SCF framework ID | `emea-che-fadp-2025` |
| Region | EMEA |
| Country | CH |
| SCF controls mapped | 35 |
| Framework controls mapped | 90 |
| Depth | Reference |
| Regulator | Federal Data Protection and Information Commissioner (FDPIC) |

## Main differences from GDPR

| Topic | Swiss FADP |
|---|---|
| Legal basis | Private controllers need a justification only when personality rights would be breached |
| Breach notification | To the FDPIC as quickly as possible when a high risk is likely, without a fixed number of hours |
| Enforcement | Criminal fines on individuals of up to CHF 250,000 for willful breaches; the FDPIC issues orders, not fines |
| Data protection officer | Voluntary for private controllers |
| Transfers | The Federal Council lists adequate countries; EU standard contractual clauses are recognized with Swiss adaptations |
| Protected persons | Natural persons only |

## References

- [FADP, SR 235.1](https://www.fedlex.admin.ch/eli/cc/2022/491/en)
- [Data Protection Ordinance, SR 235.11](https://www.fedlex.admin.ch/eli/cc/2022/568/en)
- [FDPIC](https://www.edoeb.admin.ch/en)
- [Secure Controls Framework](https://securecontrolsframework.com), crosswalk source (CC BY-ND 4.0)
