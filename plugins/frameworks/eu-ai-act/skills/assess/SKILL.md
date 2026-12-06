---
name: assess
description: EU Artificial Intelligence Act (AI Act) (2024) compliance gap assessment via the SCF crosswalk
---

# EU Artificial Intelligence Act (AI Act) (2024) Assessment

Runs a compliance gap assessment against **EU Artificial Intelligence Act (AI Act) (2024)** by delegating to `/engineer:gap-assessment` with the framework's SCF identifier.

This is a **stub plugin** — the underlying gap assessment is powered by the SCF crosswalk (119 SCF controls mapped to 279 framework controls). To add framework-specific workflow commands, evidence checklists, or implementation guidance, see the [Framework Plugin Guide](../../../../../docs/FRAMEWORK-PLUGIN-GUIDE.md) for the level-up path to Reference or Full depth.

## Usage

```
/eu-ai-act:assess [--sources=<connector-list>]
```

Requires the `engineer` plugin. Delegates to:

```
/engineer:gap-assessment "emea-eu-ai-act-2024" [--sources=<connector-list>]
```

## Arguments

- `--sources=<connector-list>` (optional) — comma-separated list of connector plugins to pull evidence from (e.g. `aws-inspector,github-inspector,okta-inspector`). Defaults to all connectors with cached findings.

## Output

A prioritized gap report listing unmet EU Artificial Intelligence Act (AI Act) (2024) requirements, severity-tagged and grouped by SCF family. The report maps back to the 279 framework-native controls via the SCF crosswalk.

## Further reading

- [Secure Controls Framework](https://securecontrolsframework.com)
- [SCF API entry for this framework](https://grcengclub.github.io/scf-api/api/crosswalks/emea-eu-ai-act-2024.json)
