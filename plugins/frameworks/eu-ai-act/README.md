# eu-ai-act — EU Artificial Intelligence Act (AI Act) (2024)

Stub-depth framework plugin scaffolded from the SCF crosswalk. Install and use it to run a gap assessment against **EU Artificial Intelligence Act (AI Act) (2024)**:

This plugin delegates to `/engineer:gap-assessment`, so install `engineer` too, and collect findings with at least one connector first:

```bash
/plugin install engineer@grc-engineering-suite
/plugin install eu-ai-act@grc-engineering-suite
/eu-ai-act:assess --sources=aws-inspector,github-inspector
```

## Status: Stub

This plugin is at **Stub depth** — it routes to `/engineer:gap-assessment` via the SCF crosswalk (119 SCF controls → 279 EU Artificial Intelligence Act (AI Act) (2024) controls) without any framework-specific workflow commands yet.

### Level up to Reference

Reference-depth adds an evidence checklist and framework-specific context. If you have domain expertise for EU Artificial Intelligence Act (AI Act) (2024), see the [Framework Plugin Guide](../../../docs/FRAMEWORK-PLUGIN-GUIDE.md) and open a PR.

### Level up to Full

Full depth adds framework-native workflow commands tied to the audit ritual (e.g. `/fedramp-20x:vdr-assess`, `/soc2:service-auditor-prep`). See the existing Full-depth plugins (`soc2`, `fedramp-20x`, `pci-dss`, `nist-800-53`) for reference.

## Metadata

| | |
|---|---|
| SCF framework ID | `emea-eu-ai-act-2024` |
| Region | EMEA |
| Country | — (supranational EU instrument) |
| SCF controls mapped | 119 |
| Framework controls mapped | 279 |
| Depth | Stub |

## References

- [Secure Controls Framework](https://securecontrolsframework.com) — crosswalk source (CC BY-ND 4.0)
- [SCF API entry](https://grcengclub.github.io/scf-api/api/crosswalks/emea-eu-ai-act-2024.json)
