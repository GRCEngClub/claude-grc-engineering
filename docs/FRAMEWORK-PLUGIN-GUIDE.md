# Framework Plugin Guide

This guide is for anyone authoring or reviewing a framework plugin in `plugins/frameworks/`. It defines what "done" looks like at three depth tiers and how to move a plugin between them.

The Club's goal is a dedicated plugin for every framework in the Secure Controls Framework crosswalk — 249 frameworks. Every framework has its own audit ritual, terminology, and regulator. Plugin depth scales with how much of that the contributor can encode in the moment.

## TL;DR

| Depth | You ship | Ship criterion |
|---|---|---|
| **Stub** | Scaffolded plugin that delegates to `/engineer:gap-assessment` via the SCF crosswalk. 4 files. | Passes CI. Framework identity is correct. Any GRC engineer with no prior knowledge of this framework can install the plugin and get a meaningful gap report. |
| **Reference** | Stub plus scope determination, evidence checklist, and framework-specific context in the SKILL. 6 files, no `TODO:` markers left in the SKILL body. | A practitioner who's never seen this framework before can assess, scope, and prepare evidence with only the plugin as a guide. No copying from the standard itself required. |
| **Full** | Reference plus framework-specific workflow commands tied to the audit ritual. 8+ files. | The plugin handles the *native* assessment artifacts for this framework — Security Decision Record entries for FedRAMP, ROC walkthroughs for PCI DSS, TSC matrices for SOC 2, etc. — not just generic gap-assessment output. |

You can ship at any depth. A Stub is genuinely useful. Contributors should pick the depth that matches their current expertise and ship there.

## How plugins progress

```
┌─────────────────┐   add SKILL + commands   ┌──────────────────┐   add workflow commands   ┌──────────────┐
│      Stub       │ ───────────────────────► │    Reference     │ ────────────────────────► │     Full     │
│ (scaffolded)    │                          │ (authored)       │                           │ (authored)   │
└─────────────────┘                          └──────────────────┘                           └──────────────┘
```

Level-ups are separate PRs. Don't try to go Stub → Full in one PR — the intermediate Reference state is a valuable milestone and gives reviewers a reasonable unit to check.

## Minimum viable plugin structure

Every plugin, regardless of depth, ships this skeleton:

```
plugins/frameworks/<slug>/
├── .claude-plugin/
│   └── plugin.json               # name + metadata.framework
├── skills/
│   ├── assess/
│   │   └── SKILL.md              # always present; routes to gap-assessment
│   └── <slug>-expert/
│       └── SKILL.md              # framework identity + tier-dependent detail
└── README.md                     # install + depth + metadata
```

`plugin.json` must include a `metadata.framework` block:

```json
{
  "name": "<slug>",
  "description": "...",
  "version": "<marketplace version>",
  "author": {"name": "GRC Engineering Club Contributors"},
  "repository": "https://github.com/GRCEngClub/claude-grc-engineering",
  "license": "MIT",
  "metadata": {
    "framework": {
      "scf_framework_id": "<SCF framework_id>",
      "display_name": "<human-readable name>",
      "region": "Americas|APAC|EMEA|Global",
      "country": "<ISO-3166-1 alpha-2 or TBD>",
      "depth": "stub|reference|full",
      "scf_controls_mapped": <integer>,
      "framework_controls_mapped": <integer>,
      "industry": [],
      "regulator": ""
    }
  }
}
```

Claude Code ignores unknown top-level keys in `plugin.json` and `claude plugin validate` warns about them, so repo-specific data lives under the free-form `metadata` key. The `metadata.framework` block drives `/engineer:frameworks` — the discovery command that lists all 249 SCF frameworks and shows which have plugins. Missing metadata means the plugin shows up as "no SCF mapping recorded."

## Stub depth

**When to ship Stub**: you want a dedicated namespace (`/<slug>:assess`) for a framework that's crosswalk-supported today but has no domain-expertise-authored plugin. Any GRC engineer can scaffold and ship this tier.

**Ship criterion**: the scaffold output is valid as-is, `metadata.framework` is accurate, and no `TODO:` in `plugin.json` (placeholders in the SKILL are expected).

**How to build it**:

```bash
node tools/scaffold-framework.js <scf-framework-id>
```

That's it. The scaffold generates valid files, registers in marketplace.json, and prints what to do next. Commit, open PR, merge. **Do not hand-author a Stub** — use the scaffold command every time.

**Files shipped** (4): `plugin.json`, `skills/assess/SKILL.md`, `skills/<slug>-expert/SKILL.md`, `README.md`.

**What's acceptable to leave as TODO**: the SKILL.md's "Scope and posture" section. That's what a Reference-depth contributor fills in.

**What's NOT acceptable**: a Stub with the wrong SCF framework_id, wrong region, wrong control counts, or a typo in the plugin slug. These become painful to fix after the plugin has users.

## Reference depth

**When to ship Reference**: you have practitioner-level knowledge of this framework — you've used it in an assessment or implementation, you know the scope rules, you know what evidence auditors actually ask for.

**Ship criterion**: every `TODO:` in the SKILL body is replaced with real content. Scope and evidence checklist commands are present and framework-specific.

**How to build it**:

```bash
node tools/scaffold-framework.js <scf-framework-id> --depth=reference
```

Then fill in the scaffolded TODOs. At Reference depth, expect to write 300-800 lines of framework-specific Markdown.

**Files shipped** (6): Stub's 4 files plus `skills/scope/SKILL.md` and `skills/evidence-checklist/SKILL.md`.

**What counts as scope determination**: a new plugin ships `skills/scope`, which the scaffold creates. Some frameworks have their own first decision with its own name, and a skill for that decision counts too:

| Decision | Examples |
|---|---|
| Level, baseline or profile | `/cmmc:level-select`, `/nist-800-53:select-baseline`, `/pbmm:profile-select`, `/essential8:maturity-level`, `/govramp:impact-select` |
| Implementation group or assessment type | `/cis-controls:ig-select`, `/pci-dss:saq-select`, `/hitrust:scope-select` |
| Which law applies | `/us-export:jurisdiction` |

Older plugins such as `gdpr` and `dora` explain who is covered in their expert or `assess` skill. That is enough to stay at Reference; a separate `scope` skill is a welcome improvement.

### Level-up checklist (Stub → Reference)

A Stub levels up to Reference when all of these land in one PR:

- [ ] `plugin.json` `metadata.framework.depth` changes to `"reference"`
- [ ] `skills/scope/SKILL.md` or a framework-native equivalent present — framework-specific applicability determination (not generic)
- [ ] `skills/evidence-checklist/SKILL.md` present — evidence patterns organized by the framework's own control families
- [ ] `skills/<slug>-expert/SKILL.md` has substantive content in every section; no `TODO:` markers in the body
- [ ] Framework identity data filled in: regulator name, industry tags if applicable
- [ ] `README.md` updated to reflect Reference depth + install/usage flow
- [ ] No verbatim standard text (see Anti-patterns below)

## Full depth

**When to ship Full**: you're a subject-matter expert for this framework. You've done the audit ritual enough times to know where teams get stuck. You can write commands that reflect how the framework is *actually* consumed — not just its control catalog.

**Ship criterion**: framework-native workflow commands exist that don't fit any generic gap-assessment output. These commands produce the real artifacts auditors and practitioners handle every day.

**Commands that set the bar** (a Reference plugin can have some of these already; it moves to Full when it meets the whole checklist below):

| Plugin | Framework-native commands |
|---|---|
| `soc2` | `/soc2:service-auditor-prep`, `/soc2:generate-tsc-matrix`, `/soc2:type-ii-planner` |
| `fedramp-20x` | `/fedramp-20x:ksi-check`, `/fedramp-20x:vdr-assess`, `/fedramp-20x:mas-review` |
| `pci-dss` | `/pci-dss:roc-guidance`, `/pci-dss:saq-select`, `/pci-dss:requirement` |
| `cmmc` | `/cmmc:assessment-plan`, `/cmmc:cmmc-assessment-objectives`, `/cmmc:practice-check` |

**Files shipped** (8+): Reference's 6 files plus 2–6 framework-specific workflow commands.

### Level-up checklist (Reference → Full)

- [ ] `plugin.json` `metadata.framework.depth` changes to `"full"`
- [ ] At least 2 framework-specific commands beyond `assess` / `scope` / `evidence-checklist` — commands that wouldn't make sense for a different framework
- [ ] Each workflow command has inputs, outputs, and failure modes documented
- [ ] SKILL.md's "Levelling up to Full" section is removed (it's now Full)
- [ ] `README.md` depth updated; advertises the workflow commands in the install example

## Anti-patterns — what not to ship

Reviewers will reject PRs that do any of the following.

### 1. Verbatim copyrighted standard text

Do not paste normative control text from:

- ISO/IEC 27001, 27002, 27701 (ISO)
- PCI DSS (PCI SSC)
- HITRUST CSF (HITRUST)
- SOC 2 TSC (AICPA)
- ISA/IEC 62443 (IEC)

These standards are copyrighted. Paraphrase control intent, reference by control ID, link users to their licensed copy. *"CC6.1 — access control"* is fine; copying the 200-word TSC description of CC6.1 is not.

This applies to quotes too, not just bulk pastes. If you find yourself copy-pasting more than a control ID and a one-phrase summary, paraphrase.

### 2. Hand-maintained crosswalks

SCF is the canonical vocabulary. Do not add your own framework-to-SCF mapping table inside your plugin. If SCF doesn't have a mapping you need, [open an issue](https://github.com/GRCEngClub/claude-grc-engineering/issues/new) and file upstream at [securecontrolsframework.com](https://securecontrolsframework.com).

### 3. Vendor-specific guidance as a hard requirement

Implementation guidance for AWS/GCP/Azure/K8s is welcome, but plugins must not *require* a specific vendor. A FedRAMP plugin that only works if you're on AWS is a FedRAMP-on-AWS plugin, not a FedRAMP plugin. Write cloud-agnostic guidance first; cloud-specific examples are optional.

### 4. Credentials, tokens, or org-specific context

Plugins ship in public. Never commit API tokens, org IDs, internal URLs, sample PII, or sample evidence that contains real names. Evidence collection happens at runtime against the user's own environment.

### 5. Speculative scope

Don't ship a Full plugin that claims workflows you haven't actually executed. If you've never prepped a SOC 2 auditor engagement, don't invent `/soc2:service-auditor-prep` — or ship it as Reference and let someone who has done it add the Full-depth command.

## Review bar

Reviewers look for, in order:

1. **Accuracy of framework identity** — correct SCF framework_id, correct region/country, correct regulator. This is checked first because errors here propagate.
2. **Copyright compliance** — no verbatim text from proprietary standards.
3. **SCF crosswalk alignment** — evaluations that reference framework-native control IDs should resolve via the crosswalk. If they don't, something is off.
4. **Cloud-agnostic baseline** — implementation guidance is vendor-neutral before it's vendor-specific.
5. **Depth appropriateness** — the shipped depth matches what's actually in the files. A plugin labeled Full that only routes to `gap-assessment` is actually a Stub.
6. **Prose quality** — framework content is paraphrased clearly, with citations to the source regulation by article/section number.

Style issues (markdown lint, heading hierarchy) are enforced by CI. Substantive review focuses on the list above.

## Worked examples

- **Stub**: run `node tools/scaffold-framework.js <scf-framework-id>` and read what it writes. The marketplace has no Stub to point to at the moment, because each one has been brought up to Reference.
- **Reference**: [`plugins/frameworks/singapore-pdpa/`](../plugins/frameworks/singapore-pdpa/), which started as a scaffolded Stub, and [`plugins/frameworks/nist-ai-rmf/`](../plugins/frameworks/nist-ai-rmf/). Both have scope determination, evidence grouped the way the framework is organized, and an assessment that reports in the framework's own terms.
- **Full**: [`plugins/frameworks/fedramp-20x/`](../plugins/frameworks/fedramp-20x/), whose commands write and check the artifacts FedRAMP asks for, such as Security Decision Record entries and vulnerability reports. It differs from the checklist above in two ways: it has no README, and `/fedramp-20x:sdr` takes the place of an `evidence-checklist` skill, because it lists the evidence for each rule and indicator. Do not copy these two exceptions into a new plugin.

## Getting started

1. Pick a framework. Use `/engineer:frameworks --not-installed` to see what's available.
2. Pick a depth. If you've never touched the framework before → Stub. If you've used it in practice → Reference. If you've done multiple audits of it → Full.
3. Scaffold: `node tools/scaffold-framework.js <scf-framework-id> --depth=<stub|reference>`.
4. Fill in `TODO:` markers if applicable.
5. Open a draft PR. Tag it with the `framework` label. Leadership-team review routes via CODEOWNERS.

Questions: [Discussions → Q&A](https://github.com/GRCEngClub/claude-grc-engineering/discussions/categories/q-a).
