# ismap: Japan's government cloud security program

Reference-depth framework plugin for the Information System Security Management and Assessment Program (ISMAP). Install and run:

```bash
/plugin install ismap@grc-engineering-suite
/ismap:registration          # the process, who decides, and the deadlines
/ismap:evidence-checklist    # application documents and evidence by chapter
/ismap:assess                # readiness assessment through the SCF crosswalk
/ismap:iso-mapping           # what an ISO/IEC 27001 or 27017 implementation already covers
/ismap:data-residency        # data locations and foreign law disclosures
```

## Status: Reference

The gap assessment uses the SCF crosswalk (249 SCF controls to 1,312 ISMAP items). The registration facts come from the April 2022 revision of the registration rules. Confirm forms and time limits on the [ISMAP portal](https://www.ismap.go.jp/).

### Level up to Full

Full depth adds framework-native workflow commands, for example a draft of the statement and its annex, or a check of reasons for controls that are left out. If you have taken a service through ISMAP, see the [Framework Plugin Guide](../../../docs/FRAMEWORK-PLUGIN-GUIDE.md).

## Metadata

| Key | Value |
|---|---|
| SCF framework ID | `apac-jpn-ismap` |
| Region | APAC |
| Country | JP |
| SCF controls mapped | 249 |
| Framework controls mapped | 1,312 |
| Depth | Reference |
| Decision body | ISMAP Steering Committee |

## References

- [ISMAP portal](https://www.ismap.go.jp/)
- [Secure Controls Framework](https://securecontrolsframework.com), crosswalk source (CC BY-ND 4.0)
