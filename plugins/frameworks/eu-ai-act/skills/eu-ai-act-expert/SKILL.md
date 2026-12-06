---
name: eu-ai-act-expert
description: EU Artificial Intelligence Act (AI Act) (2024) expert. Stub-depth framework plugin that routes to the SCF crosswalk. Level up by adding framework-specific context, assessment workflow, and evidence patterns.
allowed-tools: Read, Glob, Grep
---

# EU Artificial Intelligence Act (AI Act) (2024) Expert

Stub-depth expertise for **EU Artificial Intelligence Act (AI Act) (2024)**. This plugin is scaffolded from the SCF crosswalk (119 SCF controls map to 279 framework controls) and defers to `/engineer:gap-assessment` for the actual compliance check.

## Framework identity

- **SCF framework ID**: `emea-eu-ai-act-2024`
- **Region**: EMEA
- **Country**: — (supranational EU instrument)
- **Canonical source**: the issuing regulator or standards body (see below)

## Scope and posture (placeholder — fill in when leveling up)

TODO: replace with framework-specific overview. Minimum sections for Reference-depth upgrade:

- Territorial scope (who and where the framework applies)
- Controlled-entity obligations (controller, processor, covered entity, etc.)
- Mandatory timelines (breach notification, assessment cadence)
- Regulator and enforcement mechanism
- Interaction with other frameworks (adequacy decisions, mutual recognition)

## Command routing

All commands in this plugin route through `/engineer:gap-assessment` with framework ID `emea-eu-ai-act-2024`. Reference-depth plugins add:

- `evidence-checklist` — framework-native evidence by control family
- `scope` — applicability determination for the organization

Full-depth plugins add framework-specific workflow commands (examples in sibling plugins like `soc2`, `fedramp-20x`, `pci-dss`).

## Levelling up

See the [Framework Plugin Guide](../../../../../docs/FRAMEWORK-PLUGIN-GUIDE.md) for the Stub → Reference → Full progression checklist.
