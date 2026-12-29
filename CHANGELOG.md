# Changelog

All notable changes follow the format from [Keep a Changelog](https://keepachangelog.com/en/1.1.0/). This project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- **README video source.** `tools/readme-video/` holds the README video as a web page, a render script and a synthesized soundtrack, so it can be re-rendered when it goes stale. It shows no plugin counts or version numbers, and the plugin output on screen is real output of `scan-iac.js` and `gap-assessment.js`. The rendered MP4 is not committed; GitHub plays a README video only from an uploaded attachment.
- **Scope and evidence skills for six framework plugins** (#314): `/us-hipaa-security:scope`, `/ch-fadp:scope`, and `evidence-checklist` for `ch-fadp`, `ismap`, `pbmm` and `us-export`. `us-hipaa-security`, `ismap`, `pbmm` and `us-export` gain a README.

### Changed

- **BREAKING: `/us-hipaa-security:us-hipaa-security` is now `/us-hipaa-security:us-hipaa-security-expert`**, the name pattern of every other framework plugin (#314).
- **`ch-fadp` moves from Stub to Reference, and `singapore-pdpa` is finished.** Its 14 `TODO` markers are replaced with content from the act and the regulator's guidelines (#314).
- **Framework plugin guide.** It says what counts as scope determination, names only commands that exist, and points to current examples for each depth (#314).

### Fixed

- **`us-export` listed Syria as a comprehensively embargoed country.** BIS moved it out of Country Group E:1 on December 8, 2026. The remaining license requirements are described in its place (#325).
- **`us-export` stated export rules that do not exist or are out of date**, here and in the `engineer` ITAR and EAR mappings. Corrected against the current regulations:
  - the EAR requires five years of records too (15 CFR 762.6), and has its own encryption carve-out (15 CFR 734.18);
  - neither rule requires FIPS-validated encryption in general, and the BIS encryption registration is gone;
  - Entity List restrictions reach affiliates owned 50 percent or more;
  - jurisdiction follows the item, not its use;
  - DDTC registration fees have three tiers, and the penalty amounts are current.
- **`engineer` rejected `ear` as an export control framework** although its mapping ships with the plugin. It now loads.
- **`us-hipaa-security` penalties, citations and safeguard labels.** Required and Addressable marks, the breach notice duty of business associates and the example SCF control IDs now match the rule and the crosswalk (#314).
- **`nydfs` gave wrong advice on 23 NYCRR Part 500.** All six skills are rewritten against the regulation as amended in 2023 and current DFS pages, and the plugin gains a README. The main corrections:
  - small entities are **not** exempt from multi-factor authentication, and the exemption limits are 20 people, \$7.5 million revenue or \$15 million assets, any one of which is enough;
  - the annual filing is a certification **or** an acknowledgment of noncompliance, signed by the highest-ranking executive and the CISO, not by the board;
  - vulnerability scans follow the risk assessment instead of a fixed twice-a-year rule, and penetration tests cover both inside and outside;
  - records are kept five years, not six or seven;
  - the 24-hour extortion payment notice is included;
  - rules that do not exist are gone: a 15-day notice before a CISO change, a section on wireless access, "Class B" entities, and quotations that were not in the regulation;
  - cost and salary figures without a source are gone, and evidence commands that could not run are replaced.

  `--entity-type=class-b` is no longer accepted by `/nydfs:evidence-checklist`; use `standard`.
- **`ismap` and `pbmm` described requirements the programs do not have**, such as fixed log retention, patch deadlines and FIPS levels. Both now follow the published rules, including ITSP.10.033 for PBMM (#314).

## [0.2.0] — 2026-11-27

The first release since 0.0.4. It reorganises the repository, renames plugins, and rewrites the FedRAMP content for the rules FedRAMP published in 2026.

**Upgrading from 0.0.4.** Plugin names lost their `grc-` prefix, so installed plugins must be reinstalled under the new names (for example `/plugin install engineer@grc-engineering-suite`) and the old ones uninstalled. Commands follow the plugin name: `/grc-engineer:gap-assessment` is now `/engineer:gap-assessment`. `compliance-posture-dashboard` is now `dashboard`. `portfolio` moved to [GRCEngClub/grc-portfolio](https://github.com/GRCEngClub/grc-portfolio) and is still installable from this marketplace. Entries below that mention a `grc-` name describe the plugin as it was called when the change was made.

### Added

- **`/fedramp-20x:sdr`.** Builds a FedRAMP Security Decision Record for a 20x certification: one entry per applicable rule and Key Security Indicator, tracing implementation, provider validation, independent assessment, tests and evidence. `init` lists what applies to a class (154 rules and 46 KSIs for Class B or C; 42 and 7 for Class A), `check` reports gaps, `build` writes JSON that validates against FedRAMP's SDR schema, and `summary` prints a traceability table and the facts an assessor's overall summary must cover. It records what people supply and never fills in a result. This is the current form of what #170 and #172 asked for: FedRAMP no longer requires an SRTM or a Security Assessment Report.
- **`/fedramp-20x:ver-report`.** Applies FedRAMP's class-based timeframes to a list of vulnerabilities (evaluation from detection, reduction from evaluation, the 192-day accepted-vulnerability rule) and writes the vulnerability detail report, accepted-vulnerability list and history snapshot as JSON that validates against FedRAMP's schemas, plus the monthly human-readable report. Ratings stay the provider's evaluation. This is the current form of what #171 asked for: FedRAMP has replaced the Risk Exposure Table and provider POA&Ms.
- **`fedramp-20x` rules lookup.** `scripts/rules.js` lists the KSIs and rules that apply to a certification class, prints one rule or KSI, and prints the vulnerability timeframes. The plugin bundles an index of FedRAMP rules release `2026.11.02.01` so this works offline; `tools/build-fedramp-index.mjs` regenerates it.
- **`rippling-inspector` connector.** Read-only checks against the Rippling REST API with a customer's own token: user accounts still active after every worker record is terminated (rehires are not flagged), app accounts of terminated workers that are still provisioned or failed to be removed, device disk encryption, MDM management and stale check-ins, devices still assigned to former workers, active workers without a manager, and activity-log availability. Findings carry opaque IDs only; names, emails, pay and termination reasons are never written. A service the token cannot read yields an `inconclusive` finding naming the scopes it needs. Built from Rippling's documentation and exercised against a local mock; not yet run against a production tenant. Closes #144.
- **`/onepassword-connector:field`.** An operator-only helper that reads one item field with `op read` and passes its exact bytes to a trusted command's standard input, never to the agent, the environment or the command line. It accepts only references built from vault and item IDs.
- **Regional secrets in `/gcp-secret-metadata:run`.** `--location=<location>` before the `--` separator reads a regional Secret Manager secret. A failed regional request never falls back to the global secret. The metadata and inspector commands still cover global secrets only.
- **`/grc-tprm:review-soc2-report` command.** Reviews a vendor's SOC report for report type, opinion, period and coverage gap, trust services categories, system description scope, subservice organizations (carve-out or inclusive), complementary user entity controls, testing exceptions, and the bridge letter. Writes CSVs of CUECs, exceptions, and subservice organizations for follow-up.
- **`nist-ai-rmf` and `nist-ai-600-1` at Reference depth.** Both AI plugins move from Stub to Reference with `scope` and `evidence-checklist` commands and a full expert SKILL. `nist-ai-rmf` covers the AI RMF Core (6 GOVERN, 5 MAP, 4 MEASURE and 4 MANAGE categories; 72 subcategories), the seven trustworthiness characteristics, profiles, and evidence by subcategory ID. `nist-ai-600-1` covers the twelve GAI risks, the four primary considerations (governance, content provenance, pre-deployment testing, incident disclosure), suggested-action IDs such as `GV-1.1-001`, and evidence per risk. Both note that NIST is revising AI RMF 1.0 and that neither is a certification or compliance determination.
- **`/iso27001:evidence-checklist` command.** Generates ISO 27001:2022 Annex A evidence checklists by control or category, with Markdown, JSON, and CSV output guidance and two worked examples.

- **`grc-auditor:risk-report` command.** Drafts a ranked, evidence-cited risk report from a folder of raw evidence: reads every file as-is, clusters findings into risks, rates likelihood × impact from the evidence, and writes the report in the audience's language with a per-risk citation to the exact evidence file plus a run_id traceability block. This is the workflow taught in CGE-AUD Chapter 5.4 (Drafting a Risk Report) — the course references `/grc-auditor:risk-report`, but the plugin shipped without it, leaving `review-evidence` as the closest match. Accepts positional (`<path> <audience>`) and flag-style (`--input=`, `--audience=`) arguments, matching both forms shown in the course. The `examples/sample-evidence/` README now points at it for the Ch 5.4 exercise.
- **NIST AI 600-1 Generative AI Profile framework plugin (stub).** Added `nist-ai-600-1`, scaffolded from the SCF crosswalk (`general-nist-600-1-gen-ai-profile`, 139 SCF controls map to 250 distinct profile items and suggested actions), with marketplace registration and SCF API links. The profile provides voluntary guidance, not mandatory controls.
- **NIST AI RMF framework plugin (stub).** Added `nist-ai-rmf`, the toolkit's first AI-governance framework plugin, scaffolded at Stub depth from the SCF crosswalk (`general-nist-100-1-ai-rmf`, 158 SCF controls → 91 AI RMF subcategories across GOVERN/MAP/MEASURE/MANAGE, counts verified against scf-api v2026.1), with marketplace registration. Reference-depth level-up (scope, evidence checklist, substantive SKILL) planned as a follow-up, along with a Generative AI Profile (AI 600-1) companion plugin. Closes [#195](https://github.com/GRCEngClub/claude-grc-engineering/issues/195).

- **`/nist-800-53:evidence-checklist` command.** Added a baseline-scoped (Low/Moderate/High) evidence collection checklist to the `nist-800-53` plugin, matching the `gdpr`/`hitrust`/`cmmc` evidence-checklist convention. Includes worked examples for AC-2 (Account Management) and AU-6 (Audit Record Review, Analysis, and Reporting), NIST SP 800-53A assessment-method framing, baseline-depth deltas, and a baseline-aware Python collector. Closes [#163](https://github.com/GRCEngClub/claude-grc-engineering/issues/163).

### Changed

- **`engineer` FedRAMP data follows the Consolidated Rules for 2026** (dataset `2026.11.02.01`). `fedramp-20x-ksi` lists the 46 current Key Security Indicators with official IDs and Class A, B and C applicability. `fedramp-low`, `fedramp-moderate` and `fedramp-high` match the official Rev5 Class B, C and D control lists (155, 322 and 409 controls; the old files were missing 36, 72 and 72 controls and carried 10, 28 and 90 that are not on the lists). Derived automation metrics now use those totals, so reported coverage falls from 100% to the share the toolkit has checks for. Numeric KSI IDs such as `KSI-IAM-01` and the `AFR` category no longer resolve.
- **FedRAMP statements across connectors, framework skills and docs updated to the Consolidated Rules for 2026**: FedRAMP Certification and classes A to D, the Certification Package Overview and Security Decision Record in place of the SSP, accepted vulnerabilities in place of provider POA&Ms, the Ongoing Certification Report and monthly vulnerability report in place of monthly ConMon, and "20x" and "Rev5" spelled as FedRAMP spells them. `vdr-automation` now describes VDR and VER as they are, labels the upstream tool's scoring rules as its own heuristics, and maps `--baseline` to classes.
- **BREAKING: `fedramp-20x` rewritten for the Consolidated Rules for 2026.** The plugin described the 2025 pilot and much of it was wrong: eight KSI categories with invented names, numeric KSI IDs, an `AFR` theme, and a sync from a repository FedRAMP retired in June 2026 (every file it requested returned 404). It now covers certification classes A to D, the 46 KSIs in 10 themes with their real IDs, the 17 rulesets, the Certification Package Overview and Security Decision Record, independent assessment and ongoing certification. `/fedramp-20x:sync-docs` is now `/fedramp-20x:sync-rules` and reads `FedRAMP/rules`. `ksi-check`, `mas-review` and `vdr-assess` take a certification class and follow the current rules.
- **BREAKING: `compliance-posture-dashboard` is now `dashboard`.** The plugin lives at `plugins/reporting/dashboard` and its command is `/dashboard:compliance-posture`, the name its docs always used. Reinstall with `/plugin install dashboard@grc-engineering-suite` and uninstall the old name.
- **Root `package.json` is private and carries no version.** It is named `claude-grc-engineering`; plugin versions live only in `plugin.json` and `marketplace.json`. The npm scripts that only wrapped a plugin script (`npm run scan-iac`, `npm run gap-assessment` and similar) are removed; run the script with `node` or use the slash command.
- **Tests grouped by area.** The 60 test files that sat flat in `tests/` now live in `tests/engineer/`, `tests/connectors/`, `tests/frameworks/`, `tests/reporting/`, `tests/tools/` and `tests/repo/`. Fixtures, helpers and the shell validators stay at the top of `tests/`. `npm run test:unit` finds suites one level down.
- **Plugins ship skills only; `commands/` folders are gone.** Claude Code merged commands into skills and prefers `skills/` for plugins. All 254 `commands/<name>.md` files moved to `skills/<name>/SKILL.md` with a `name` matching the folder. Invocation is unchanged: `/soc2:assess`, `/engineer:gap-assessment` and every other command work as before, with the same argument handling (checked on Claude Code 2.1.331 with a throwaway plugin, with and without arguments). In `diagrams`, each thin command that only pointed at a companion skill is folded into that skill, which takes the command's name: `/diagrams:control-map` is now one skill, where it used to be a `control-map` command plus a `grc-control-map-diagram` skill. The dollar-digit escaping rule now covers every `SKILL.md`, so 126 more literals are escaped. The scaffold templates, the tests and the docs follow the new layout, and a test fails if a `commands/` folder reappears.
- **BREAKING: the `grc-` prefix is gone from plugin names.** `grc-engineer`, `grc-auditor`, `grc-internal`, `grc-tprm`, `grc-reporter`, `grc-diagrams`, `grc-loop` and `grc-portfolio` are now `engineer`, `auditor`, `internal`, `tprm`, `reporter`, `diagrams`, `loop` and `portfolio`. Commands follow: `/grc-engineer:gap-assessment` is `/engineer:gap-assessment`. There is no rename map, so an existing install shows as not found in the marketplace: uninstall the old name and install the new one, for example `/plugin install engineer@grc-engineering-suite`. Every plugin moves from 0.1.0 to 0.2.0, because a cached 0.1.0 framework plugin would keep calling `/grc-engineer:...`; update the others with `/plugin update`. The version now lives only in each `plugin.json` and in the marketplace's `metadata.version`, kept equal by a test and set with `npm run bump-version <x.y.z>`. Remediation references in gap reports change from `grc-engineer://...` to `engineer://...`. What does not change: the marketplace name `grc-engineering-suite`, data locations (`~/.cache/claude-grc/`, `~/.config/claude-grc/`, `grc-data/`), the loop state file `.claude/grc-loop.local.md`, and skill names inside the plugins.
- **`grc-portfolio` moved to its own repository and is now `portfolio`.** It is a site builder with a React/Vite template, three CloudFormation stacks and a Lambda, not GRC pipeline tooling, so it now lives at [GRCEngClub/grc-portfolio](https://github.com/GRCEngClub/grc-portfolio) with its history and the example site that was under `demo/`. This marketplace still lists it, through a GitHub source, under its new name: `/plugin install portfolio@grc-engineering-suite`. The marketplace schema now requires every in-repo plugin to sit at `./plugins/<category>/<name>`.
- **Plugins regrouped so every plugin sits one level below a category folder.** `plugins/` used to mix category folders with plugins at the same level. Now: `plugins/personas/` (`engineer`, `auditor`, `internal`, `tprm`), `plugins/frameworks/`, `plugins/connectors/`, `plugins/reporting/` (`reporter`, `diagrams`, `compliance-posture`) and `plugins/workflows/` (`loop`, `teach-me`, `oscal`, `gcp-docs`, `academic-research-companion`). CI jobs that run scripts from a checkout need the new path, for example `plugins/personas/engineer/scripts/scan-iac.js`. `grc-engineer` finds the repo root by walking up to `marketplace.json`, not by counting folders.
- **Repo-maintenance scripts moved to `tools/`.** `scaffold-framework.js`, `generate-coverage.js` and the framework plugin templates left the `grc-engineer` plugin, where they shipped to users who could not run them, and joined the former root `scripts/` folder under `tools/`. `/grc-engineer:scaffold-framework` is replaced by `node tools/scaffold-framework.js`, documented in `docs/SCAFFOLD-FRAMEWORK.md`. Run the scaffold with `node tools/scaffold-framework.js`; `npm run generate-coverage` still works.
- **`CLAUDE.md` cut from 787 lines to about 100.** Claude Code loads the file into every session and warns past 200 lines. It now imports `AGENTS.md` and holds the repo layout, the plugin rules CI enforces, common tasks and the check commands. The long `grc-engineer` feature walkthrough moved, unchanged apart from dropped "(NEW)" labels, to `docs/ENGINEER-WORKFLOWS.md`. The local-testing instruction now points `--plugin-dir` at a plugin folder; the old one pointed at the repo root, which only loaded because of the stray root manifest removed with trust-center.
- **Plugin manifests pass `claude plugin validate --strict`.** The repo-specific `framework_metadata`, `knowledge_source_metadata` and `license_note` keys moved under the free-form `metadata` key (`metadata.framework`, `metadata.knowledge_source`, `metadata.license_note`), because Claude Code ignores unknown top-level keys and its validator warns on them. `frameworks`, `generate-coverage`, `record-automation-metrics`, the scaffold templates and `schemas/plugin.schema.json` read the new location, and the schema rejects the old keys. 39 commands and 2 skills that had no frontmatter now have a `description`. The `fedramp-20x` hook quotes its plugin path. Four plugin READMEs gained an install line. A new CI job installs a pinned Claude Code and runs the validator in strict mode on the marketplace and every plugin (`npm run test:claude-validate`). `docs/CONTRIBUTING.md` lists the plugin rules CI enforces.
- **`grc-internal` rewritten around the grc-data records.** `manage-risk` now scores inherent and residual risk on a defined 5×5 scale, requires a treatment plan or a time-bound acceptance with a named approver, adds `accept` and `review` actions, and proposes risks from Findings without writing until confirmed. `update-policy` adds MAJOR.MINOR versioning rules, review triggers, a testability check, approval recording, and attestation tracking. `track-compliance` reads connector Findings, a new optional `./grc-data/obligations.yaml`, policies, exceptions, and metrics, and reports controls as failing, excepted, stale, inconclusive, passing, or without evidence, plus upcoming due dates. Each maps to ISO/IEC 27001:2022, SOC 2, and NIST CSF 2.0 requirements.
- **`grc-tprm` rewritten around tiering and evidence.** `assess-vendor` tiers vendors by data, access, criticality, and regulated scope, sets evidence requirements per tier, checks SOC report and ISO certificate currency and scope, drafts findings, a recommendation, contract terms, and a `./grc-data/vendors/` record, and sets reassessment cadence by tier. `analyze-questionnaire` covers SIG (2026 release), CAIQ v4.1, HECVAT, and custom sets with completeness, contradiction, and tier-based red flag checks, and writes follow-up questions and evidence requests. `score-risk` replaces weighted points with a tier × control-strength matrix and adds PCI DSS, DORA, and HIPAA profile checks. The vendor-assessor skill now lists the fields a DORA register of information needs. VSAQ was dropped from the supported list because Google archived it.
- **`irap` plugin moved to Reference depth.** Added `/irap:scope`, `/irap:evidence-checklist`, a README, and SCF metadata (`apac-aus-ism-2024-june`, 336 SCF controls mapped to 802 ISM controls), so `/irap:assess` now runs through the crosswalk. Rewrote the skill and the `assess`, `classification`, `essential-8` and `data-residency` commands around:
  - the ISM's risk management framework, and who acts as authorising officer;
  - control applicability markings;
  - the November 2023 Essential Eight maturity model;
  - PSPF Release 2026;
  - the paused Hosting Certification Framework.
  Removed:
  - the "1,400 controls" count;
  - the "PROTECTED must be in Sydney" rule; location requirements come from customer contracts, the PSPF and the HCF, not one ISM rule;
  - the outdated Essential Eight patching and maturity descriptions.
- **`us-finra` plugin moved to Reference depth.** Added `/us-finra:scope` and `/us-finra:evidence-checklist`, and rewrote the skill. FINRA has no single cybersecurity rule; the plugin now covers the obligations FINRA examines:
  - FINRA Rules 3110 and 4370;
  - SEC Regulation S-P, including the 2024 amendments (30-day customer notice, 72-hour service-provider notice, and compliance dates of December 3, 2025 and June 3, 2026);
  - Regulation S-ID;
  - SEA Rules 17a-3 and 17a-4, including the audit-trail alternative and three-year retention of security logs.
  The evidence checklist follows the 12 principles in FINRA's Cybersecurity Effective Practices (August 2026). The skill notes that the SEC withdrew proposed Rule 10 and the Regulation SCI expansion in June 2025.
- **PCI DSS references moved to v4.0.1 numbering.** v3.2.1 was retired in March 2024, but the crosswalk, `scan-iac`, `test-control`, the grc-engineer command docs, the soc2, nist-800-53 and hitrust plugins and several connector skills still cited v3.2.1 requirement numbers. They now use v4.0.1, mapped with PCI SSC's *Summary of Changes from v3.2.1 to v4.0*: 8.1.x became 8.2.x (8.1.4 inactive accounts is now 8.2.6), 3.4 became 3.5.1, 3.5/3.6 key management became 3.6/3.7, 10.1 and 10.2 became 10.2.1, 10.6 became 10.4.1, 10.7 retention became 10.5.1, 6.2 patching became 6.3.3, 8.3 MFA became 8.4, and 9.8 became 9.4.7. The repo also claimed PCI requires quarterly access reviews; v4.0.1 Requirement 7.2.4 requires reviewing user accounts at least once every six months, and the conflict resolutions now say so. hitrust's framework lists cite PCI DSS v4.0.1, which HITRUST CSF maps from v11.8.

- **ISO 27001 references moved to the 2022 Annex A.** ISO/IEC 27001:2013 was withdrawn and its certificate transition period ended on October 31, 2025, but the cross-framework tooling still cited 2013 Annex A IDs (A.9.2.1, A.10.1.1, A.12.4.1 and so on). The control crosswalk, `control-mapper.js`, `pr-reviewer.js`, `scan-iac.js`, the `iso27001.yaml` framework config and the `grc-engineer`, `grc-auditor`, `grc-reporter`, `hitrust`, `nist-800-53`, `essential8` and `dora` docs now use the 2022 IDs from the ISO/IEC 27002:2022 Annex B correspondence table, so crosswalk, mapper, PR-review and scan output report 2022 controls (for example A.5.16, A.5.18, A.8.2, A.8.15, A.8.24). The `ismap` plugin keeps the 2013 structure because ISMAP's control criteria in force still use it, and now notes the pending revision and gives the 2022 equivalents.
- **`stateramp` plugin renamed to `govramp` and rewritten.** StateRAMP has operated as GovRAMP since February 14, 2025 (the legal entity is still StateRAMP, Inc.). To migrate:
  1. Uninstall `stateramp`.
  2. Install `govramp@grc-engineering-suite`.
  3. Use the commands under `/govramp:*`. The command names are unchanged: `assess`, `impact-select`, `evidence-checklist`, `documentation`, `state-specific`.

  The content now follows GovRAMP's current verification ladder: Security Snapshot, Progressing Snapshot, Core, Ready, and Authorized/Provisional. It drops the JAB references and the unsourced claims (three-year validity, cost ranges, a 15-state participant list, fixed state notification windows). GovRAMP-specific statements now link to govramp.org.
- **GovRAMP is now an SCF-backed gap-assessment target.** `/grc-engineer:gap-assessment` used to reject `StateRAMP` as having no SCF crosswalk, but SCF publishes GovRAMP crosswalks. `GovRAMP`, `GovRAMP-Core`, `GovRAMP-Low`, `GovRAMP-Low-Plus`, `GovRAMP-Moderate` and `GovRAMP-High` now resolve to them. `StateRAMP` is still accepted and resolves to GovRAMP Moderate. The `govramp` plugin declares `general-govramp-mod` as its SCF framework.
- **Enterprise deployment model IDs.** `docs/ENTERPRISE-DEPLOYMENT.md` listed Claude Sonnet 4 and Claude 3.5 model IDs. It now uses the inference profile IDs from the Claude Code Bedrock guide, shows the per-tier `ANTHROPIC_DEFAULT_*_MODEL` variables, and adds the inference-profile resource to the IAM example.
- **Kubernetes wording.** `CLAUDE.md` described the Kubernetes target as using PodSecurityPolicy, which Kubernetes removed in 1.25; the templates already use Pod Security Admission labels, and the doc now says so.
- **Azure AD is now Microsoft Entra ID.** Microsoft renamed Azure Active Directory to Microsoft Entra ID in 2023. Thirty files across the framework plugins and `grc-engineer` configs used the old name; they now say Entra ID, with the matching feature names (Entra ID P1, Microsoft Entra Privileged Identity Management, Microsoft Entra Conditional Access, Microsoft Entra access reviews). The `az ad` commands and the `AzureADMyOrg` API value are unchanged because Azure still uses them. `stateramp` is handled in its own change.

- **`poam-automation` connector renamed to `vdr-automation`.** FedRAMP's Consolidated Rules for 2026 replace POA&Ms with a list of Accepted Weaknesses, so the connector is now described by its FedRAMP 20x Vulnerability Detection and Response output. The finding `source`, cache directory (`~/.cache/claude-grc/findings/vdr-automation`) and config file (`connectors/vdr-automation.yaml`) changed with it; re-run `/vdr-automation:setup`, which writes the new config and moves the old `findings/poam-automation` cache to `~/.cache/claude-grc/retired/` so assessments do not read stale findings under the old name. Then run `/vdr-automation:collect` with your workbook to fill the new cache before the next assessment. The upstream tool is unchanged and still uses `--poam` for its workbook.

- **Required CI checks now run on every PR.** Removed the `paths:` filters from the `pull_request` triggers of `validate-plugin-manifests.yml` and `contract-test.yml`. Both jobs are required status checks on `main`, but path-filtered required checks never report on PRs outside their paths (docs-only PRs, bot coverage PRs), leaving those PRs permanently blocked and forcing admin-bypass merges. Both jobs finish in under a minute, so the cost of always running them is negligible.

### Removed

- **The `fedramp-20x` Notification hook.** It called the GitHub API on every notification. The plugin now makes a network request only when `/fedramp-20x:sync-rules` is run.
- **The Rev5-shaped assessment prototype.** `tools/assessment-*.mjs`, `docs/assessment-*.md`, `docs/fedramp-assessment-artifact-research.md`, `schemas/assessment-observations-proposal.schema.json` and their fixture are replaced by `/fedramp-20x:sdr` and `/fedramp-20x:ver-report`.
- **The unit test suites.** All 61 `node:test` and Python test files under `tests/` are removed, with their runner, helpers and API fixtures, ahead of a rewrite. CI still validates every manifest (repo schemas and `claude plugin validate --strict`), the contract fixtures and the diagram skills. The plugin rules those tests enforced (self-contained scripts, `--help` on every script, skills-only layout, shared version) are now checked by hand.
- **`plugins/workflows/gcp-docs/config/cache.yaml`.** Nothing read it; `/gcp-docs:setup` writes the real configuration to `~/.config/claude-grc/knowledge-sources/gcp-docs.yaml`.
- **Stale leftovers.** `.gitignore` no longer lists three plugin folders that never existed in this repo, and `ROADMAP.md` no longer plans a Vanta bridge that was built and then removed.
- **`trust-center` plugin.** The trust center moves to a separate project, `open-ctrl-tools`, so the plugin, its marketplace entry and its docs references are removed. The stray root `.claude-plugin/plugin.json`, a copy of the trust-center manifest that made the repo root look like that plugin, is removed with it. Closes [#148](https://github.com/GRCEngClub/claude-grc-engineering/issues/148).
- **`docs/ARCHITECTURE-V2-RFC.md`.** The April 2026 RFC was accepted and its reporting and dashboard categories have shipped; its description of the repo had gone stale. `ROADMAP.md` now lists the categories still open, and the roadmap drops connectors, frameworks and schemas that already exist.
- **`fedramp-rev5` and `fedramp-ssp` plugins.** FedRAMP stops accepting new Rev5 Certifications on June 11, 2027, and its Consolidated Rules for 2026 replace the System Security Plan with a Certification Package Overview and Security Decision Record and replace POA&Ms with a list of Accepted Weaknesses. `fedramp-rev5` gave SSP, POA&M and JAB-path guidance for the old process, and `fedramp-ssp` only converted Rev5 SSP Word templates to OSCAL. For FedRAMP work use `fedramp-20x`. Nothing in this repo replaces the SSP Word-to-OSCAL conversion; the upstream tool, `ethanolivertroy/frdocx-to-froscal-ssp`, can still be run directly for a Rev5 package already in progress. See [What's Changing in 2026](https://www.fedramp.gov/2026/providers/updating/changes/).
- **`vanta-bridge` plugin removed.** Vanta now ships an official Claude Code plugin (`vanta-mcp-plugin` in `anthropics/claude-plugins-official`) and an official MCP server (`mcp.vanta.com/mcp` and regional variants). The community bridge predated both and added a manual-export step that's now obsolete. Users should install Vanta's official plugin instead — see [GHSA #150](https://github.com/GRCEngClub/claude-grc-engineering/issues/150). Drops the bridge plugin, marketplace registration, test fixtures, and documentation references.

### Fixed

- **`vdr-automation` `--help` and N0.** `setup.sh --help` cloned the upstream repository and wrote the config instead of printing usage; `collect.sh` had no `--help`; and an `N0` rating was reported as `medium` severity instead of `info`.
- **Scripts no longer exit silently when run through a symlinked path.** Thirty scripts decided whether they were run directly by comparing `import.meta.url` with `process.argv[1]`. Node resolves symlinks for the first and not the second, so a script reached through a symlink (for example `/tmp` on macOS) exited 0 without doing anything; a CI scan would have passed with no scan. They now resolve the invoked path first. The install smoke test runs every script through a symlinked folder and compares the result.
- **Command arguments no longer corrupt command text.** Claude Code replaces `$0`, `$1`, ... in a command file with the arguments typed after it, counting from 0, wherever they appear. 120 command files used `$1` as a label for "the first argument" (which is `$0`), or contained literal text such as `$1,000`, `~$0.20/month` and `awk '{print $1}'`. Running `/soc2:gap-to-code CC6.1` turned "Cost Impact: $0/month" into "Cost Impact: CC6.1/month", and each "Arguments" list showed the wrong value against each name. The 206 argument lists now read "Argument 1 - ...", and 720 literal dollar-digit sequences are escaped with a backslash, which Claude Code removes when it loads the command. `tests/command-conventions.test.mjs` fails on any unescaped one.
- **`grc-engineer` scripts now run from an installed plugin.** Claude Code installs a plugin by copying its folder alone, so the repo-root `node_modules` is not there. Nine scripts (`scan-iac`, `map-control`, `monitor-continuous`, `cross-framework-analyzer`, `collect-evidence`, `transform-risk`, `generate-interview-questions`, `record-automation-metrics`, `review-pr`) imported `js-yaml`, `@octokit/rest` or `dotenv` from it and crashed with `ERR_MODULE_NOT_FOUND` for anyone who installed from the marketplace. They now use the vendored `js-yaml`, `fetch` for the GitHub API, and Node's built-in `.env` loader, and the three packages are gone from the root `package.json`. Commands and skills call scripts as `"${CLAUDE_PLUGIN_ROOT}/scripts/..."` instead of `plugins/<name>/scripts/...`, which only resolved inside a clone; CI examples keep checkout-relative paths and say so. `frameworks`, `record-automation-metrics --from-framework-metadata` and `pipeline-status` find sibling plugins in the install cache as well as in a clone. `record-automation-metrics` and the compliance-posture dashboard default to `./grc-data` in the working directory, not a path inside the plugin. `scaffold-framework` and `generate-coverage` say they need a clone. `tests/installed-plugin-smoke.test.mjs` copies each plugin out on its own and starts every script, and fails on imports of npm packages or files outside the plugin.
- **`map-control` listed frameworks it can't map.** The command doc listed 15 frameworks, but the script loads only the SOC 2, ISO 27001 and NIST 800-53 configs and rejects the rest. The doc now lists those three and points other frameworks to `/grc-engineer:gap-assessment`. Its examples passed directories, which crashed with `EISDIR`; the script now says to use `/grc-engineer:scan-iac` for a directory.
- **`scan-iac` CLI crashed on any Terraform S3 bucket.** The command-line entry point ran before the module's S3 constants were initialized, so `node scan-iac.js` threw a `ReferenceError` on the first bucket it checked. Tests import the module and never hit it. The entry point now sits at the end of the file.
- **`scan-iac` `sarif` format did nothing.** The command and docs listed `sarif`, but the script fell back to the text report, so the documented `upload-sarif` step uploaded invalid input. It now writes SARIF 2.1.0 with one result per violation. Progress lines moved to stderr so `json` and `sarif` stdout parse cleanly.
- **`scan-iac` overall score overstated compliance.** The summary subtracted each finding once, so a finding mapped to three frameworks cost one check instead of three, and many findings against one rule could push the score below zero. It now counts each failed (rule, framework) pair, matching the per-framework scores the CI gates sit beside.
- **CI examples for `scan-iac`.** The GitHub Actions example now calls the script directly (slash commands don't run in CI), grants `security-events: write`, uses `upload-sarif@v4`, and reads the real `compliancePercentage` field. The GitLab example no longer passes the JSON report off as a GitLab SAST report.
- **SCF API links moved to the club-canonical host.** Replaced the legacy `hackidle.github.io` SCF API host with `grcengclub.github.io` across all four framework-plugin scaffold templates (the root cause: every new plugin inherited the legacy host) and the five merged plugins still carrying it (`au-apra-cps-234`, `jp-appi`, `sg-mas-trm`, `us-finra`, `us-nerc-cip`). All fourteen swapped links verified returning 200 on the canonical mirror. Follows up the host correction reviewed in [#213](https://github.com/GRCEngClub/claude-grc-engineering/pull/213); historical CHANGELOG entries and LICENSE attribution intentionally untouched.
- **`nist-800-53` `control-tailor` misallocated two AC-2 enhancements in its Moderate baseline example.** AC-2(5) was listed under `Baseline Includes:` with a `✓` but annotated `(not baseline, but common)`, and AC-2(13) sat in the optional list. SP 800-53B allocates both to Moderate and High. Both errors understated the Moderate baseline, so a user tailoring from this output would under-scope their SSP. Dropped the parenthetical from AC-2(5) and moved AC-2(13) into `Baseline Includes:`. AC-2(6)–(9), (11), and (12) are not in the NIST Moderate baseline and stay in the optional list. Closes [#230](https://github.com/GRCEngClub/claude-grc-engineering/issues/230).
- **`gap-assessment` no longer reports a clean pass for frameworks that do not resolve in the crosswalk.** Every requested framework is now resolved against the SCF crosswalk before any report is produced; anything unresolved aborts with new exit code `7` and a per-framework reason (the specific no-public-crosswalk explanation for HITRUST/StateRAMP/PBMM/US-Export, a not-found hint otherwise), instead of rendering a green "Tier 1 blockers (0)" report with exit 0 for a framework that was never evaluated. Dropped `HITRUST-CSF` and `PBMM` from the documented alias list in `commands/gap-assessment.md` and documented the unsupported set. Closes [#215](https://github.com/GRCEngClub/claude-grc-engineering/issues/215).
- **Connector evaluations that reported false compliance verdicts.** Seven connectors returned a confident wrong answer rather than an error. `okta-inspector` discarded `maxSessionLifetimeMinutes`/`maxSessionIdleMinutes` values of `0` via `filter(Boolean)` — `0` is how Okta encodes *unlimited*, so the worst case passed, and `Math.max` also ranked it as the strictest setting; policies declaring no session setting now report `inconclusive` instead of passing on no evidence. `splunk-inspector` fell back to `maxGlobalDataSizeMB` (a size cap) when `frozenTimePeriodInSecs` was absent and divided it by 86400 as though it were seconds. `datadog-inspector` compared the integer `priority` field against the string `'p1'`, which never matched. `tenable-inspector` aged vulnerabilities with unparseable dates as `0` days, counting them as fresh. `tenable-inspector` and `crowdstrike-inspector` shared a flat YAML matcher that only accepted unindented keys, so the nested `defaults:` block written by their own `setup.sh` was silently ignored. `snowflake-inspector` emitted findings with an undefined `resource.id` when `account` was unset, violating the finding schema. `wiz-inspector` paginated without a page cap or cursor-repeat check. Covered by `tests/connector-evaluation-logic.test.mjs`.
- **`node:test` suites now run in CI.** The contract-test and manifest workflows ran the schema validator and the shell validators, but nothing invoked the `node:test` suites, so `tests/wiz-inspector-collect.test.js` had been green-by-default since it landed and any newly contributed test file would be silently skipped. Added `npm run test:unit`, which discovers every `tests/*.test.*` file, and wired it into the contract-test workflow.
- **`scan-iac`, `test-control`, and `cross-framework-analyzer` were unrunnable.** All three were written as CommonJS while the root `package.json` declares `"type": "module"`, so each threw `ReferenceError: require is not defined` before executing a line, taking `npm run scan-iac`, `npm run test-control`, and the documented `/grc-engineer:scan-iac` and `:test-control` workflows down with them. Converting `scan-iac.js` surfaced a second fault behind the first: its rules database bound `this.checkK8sEncryption`, which was never implemented, so the constructor threw on every invocation.
- **Plugin install failures.** Removed non-standard top-level fields (`commands`, `skills`, `hooks`, `namespace`) from `us-hipaa-security`, `grc-loop`, `us-ccpa`, `ch-fadp`, and `nist-csf-20` manifests — Claude Code's install-time validator was rejecting them. Commands and skills are auto-discovered from their directories; hooks were already wired correctly via `hooks/hooks.json`. Closes [#150](https://github.com/GRCEngClub/claude-grc-engineering/issues/150).
- **`plugin.schema.json` tightened.** Explicitly forbids `namespace`, `commands`, `skills`, and `hooks` as top-level keys in `plugin.json` so future PRs catch the same install-time validation drift at CI time rather than at user install.
- **Marketplace install failures.** Removed the non-standard `commands: [strings]` field from the `gcp-docs` and `grc-diagrams` entries in `.claude-plugin/marketplace.json` — same class of bug as the plugin.json cleanup above but at the marketplace-entry level, missed in the previous sweep. `claude plugin marketplace add GRCEngClub/claude-grc-engineering` was failing with `plugins.6.commands: Invalid input, plugins.8.commands: Invalid input`. Commands are auto-discovered from each plugin's `commands/` directory.
- **`marketplace.schema.json` tightened.** Explicitly forbids `namespace`, `commands`, `skills`, and `hooks` on plugin entries in `.claude-plugin/marketplace.json`, mirroring the `plugin.schema.json` tightening above. Completes the sweep from [#156](https://github.com/GRCEngClub/claude-grc-engineering/pull/156) and [#202](https://github.com/GRCEngClub/claude-grc-engineering/pull/202): the marketplace-entry level was the remaining spot where this install-time validation drift could pass CI and break `claude plugin marketplace add` for users.
- **Broken `vanta-mcp-plugin` links.** `ROADMAP.md` and `docs/ARCHITECTURE-V2-RFC.md` pointed at `github.com/VantaInc/vanta-mcp-plugin`, which now returns 404 and was failing the `link-check` workflow on every pull request. Repointed at `anthropics/claude-plugins-official`, where the official Vanta plugin actually ships, as the removal note further down this file already states.
- **Stale inventory claims in `CLAUDE.md` and `docs/ARCHITECTURE.md`.** Both described a repo of 30 plugins, 21 frameworks, and 4 connectors; the marketplace now registers 65 plugins, 35 frameworks, and 15 connectors. Replaced the hand-maintained lists with pointers to `.claude-plugin/marketplace.json` and `docs/FRAMEWORK-COVERAGE.md` so they cannot drift again, corrected the claims that all plugins are MIT (`cis-controls` is `CC-BY-SA-4.0 AND MIT`), that Node scripts live only in persona plugins, and that all framework plugins are prompt-only (`fedramp-20x` ships a script). Dropped a reference to a `fedramp-docs` plugin that does not exist (the OSCAL plugin is `fedramp-ssp`) and to `plugins/grc-engineer/config/crosswalk-overrides.yaml`, which is not in the repo.
- **Broken SCF framework IDs in `us-hipaa-security` and `cyber-essentials-plus`.** Both plugins declared `scf_framework_id` values that do not exist in the SCF crosswalk index (`US-HIPAA-Security` and `emea-gbr-ce-2021`), so `/grc-engineer:gap-assessment` lookups for them failed. Corrected to the canonical `usa-federal-law-hipaa-security-rule-2013` (136 SCF → 87 framework controls) and `emea-gbr-cyber-essentials-requirements-3-3` (26 → 5), including all command/skill/README references. Landed in [#201](https://github.com/GRCEngClub/claude-grc-engineering/pull/201).
- **CSA CCM crosswalk resolution enabled.** `scf-client.js` still refused to resolve `csa-ccm` with a stale "not in the SCF crosswalk index" error, even though SCF 2026.1 publishes the crosswalk as `general-csa-cmm-4-1-0` (the `cmm` spelling is the upstream ID). Removed the refusal and added `csa-ccm`/`ccm` aliases. Landed in [#201](https://github.com/GRCEngClub/claude-grc-engineering/pull/201).

## [0.0.4] — 2026-04-30

### Added

- **Tier-2 connector wave.** Added Azure, Slack, Datadog, Drata, Splunk, CrowdStrike, Tenable, and Snowflake inspector plugins with setup/status/collect commands, expert skills, v1 Finding fixtures, and marketplace registration.
- **Vanta bridge.** Added `vanta-bridge` to normalize Vanta MCP/plugin outputs into v1 Findings, including command metadata and marketplace registration.
- **Google Developer Knowledge API source.** Added `gcp-docs` under `plugins/knowledge-sources/` for API-key-backed Google documentation search, citation lookup, grounded query answers, and local 7-day caching. Closes [#46](https://github.com/GRCEngClub/claude-grc-engineering/issues/46).
- **Socket Basics security workflow.** Added a secret-gated, SHA-pinned Socket Basics workflow for PR/build security scanning. Closes [#76](https://github.com/GRCEngClub/claude-grc-engineering/issues/76).
- **Additional reference framework plugins.** Added Japan APPI, Singapore MAS TRM, APRA CPS 234, and NERC CIP reference plugins with marketplace registration.
- **Assessment and automation workflows.** Added the assessment interview question generator, scheduled automation metrics snapshot workflow, and automation-total derivation from framework metadata.
- **Claude Cowork and AWS Claude Platform docs.** Added compatibility/deployment guidance for Claude Cowork and AWS Claude Platform environments.

### Changed

- **Architecture v2 accepted.** Marked the Architecture v2 RFC accepted, including Amendment A1 decisions for bridges, knowledge sources, and the non-breaking directory-layout recommendation. Closes [#38](https://github.com/GRCEngClub/claude-grc-engineering/issues/38).
- **Quickstart and marketplace expanded.** Registered the new connector, bridge, framework, and knowledge-source plugins in the marketplace and kept the quickstart plugin-selection guidance aligned with the growing toolkit.
- **Lychee stability.** Excluded the PCAOB auditing standards URL that returns scraper-only 522 responses, preventing unrelated PRs from being blocked by an external regulator-site availability issue.

### Closed as not planned

- **FFIEC CAT and K-ISMS framework requests.** Closed [#18](https://github.com/GRCEngClub/claude-grc-engineering/issues/18) and [#22](https://github.com/GRCEngClub/claude-grc-engineering/issues/22) after validating that the requested `US-FFIEC-CAT` and `KR-K-ISMS` SCF framework IDs are not present in the current SCF index.

## [0.0.3] — 2026-04-30

### Added

- **Quickstart plugin decision tree.** `docs/QUICKSTART.md` now includes a "Which plugin do I need?" flowchart covering connectors, framework plugins, persona plugins, learning support, OSCAL/FedRAMP utilities, and the compliance posture dashboard. Closes [#36](https://github.com/GRCEngClub/claude-grc-engineering/issues/36).
- **Reference-depth framework plugins.** Added EU NIS2, NIST CSF 2.0, SOX, and CCPA/CPRA framework plugins with scope, assessment, evidence-checklist commands, expert skills, and marketplace registration. Closes [#14](https://github.com/GRCEngClub/claude-grc-engineering/issues/14), [#15](https://github.com/GRCEngClub/claude-grc-engineering/issues/15), [#16](https://github.com/GRCEngClub/claude-grc-engineering/issues/16), and [#23](https://github.com/GRCEngClub/claude-grc-engineering/issues/23).
- **Compliance posture dashboard plugin.** Added `compliance-posture-dashboard`, a dependency-free localhost dashboard for `/grc-engineer:monitor-continuous` JSON output, with marketplace registration.
- **`teach-me` plugin (v0.1.0).** Socratic primer + drill plugin for new-to-GRC practitioners and career transitioners — the on-ramp the toolkit was missing for people who don't already know the framework. Four commands: `/teach-me:framework <name>` produces a paraphrased primer (purpose, scope, artifacts, cadence, regulator, control families), `/teach-me:control <id>` explains one control across every framework it maps to via the SCF crosswalk, `/teach-me:role <persona>` outputs a first-90-days onboarding for the four GRC personas, and `/teach-me:quiz <framework>` runs a Socratic drill loop (inspired by [`mattpocock/skills/grill-me`](https://github.com/mattpocock/skills/tree/main/skills/productivity/grill-me)) that tracks coverage in-session. Reuses `/grc-engineer:map-controls-unified` and `/grc-engineer:frameworks` rather than duplicating the SCF client. No normative standard text is reproduced. Closes [#61](https://github.com/GRCEngClub/claude-grc-engineering/issues/61).

### Removed

- **`markdown-lint` CI workflow and `markdownlint-cli2` devDependency.** The lint gate was rejecting valid `<picture>`/`<source>` HTML in the README's star-history block (and similar legitimate HTML) faster than it was catching real prose problems. Removed `.github/workflows/markdown-lint.yml`, `.markdownlint-cli2.jsonc`, the `lint:md` package script, and the `markdownlint-cli2` devDependency.

### Changed

- **SCF API source migrated to the Club-owned mirror.** Default `DEFAULT_BASE_URL` in `plugins/grc-engineer/scripts/scf-client.js` switched from `hackidle.github.io/scf-api` to [`grcengclub.github.io/scf-api`](https://grcengclub.github.io/scf-api/) ([repo](https://github.com/GRCEngClub/scf-api)). The new mirror is API-compatible — same SCF v2026.1 workbook, identical endpoint shapes, identical response payloads — so cached data and framework alias tables remain valid. Users who want to pin to the previous origin can still set `CLAUDE_GRC_SCF_BASE_URL=https://hackidle.github.io/scf-api`. Closes [#55](https://github.com/GRCEngClub/claude-grc-engineering/issues/55).

## [0.0.2] — 2026-04-18

This release marks the official handoff of the toolkit to the [GRC Engineering Club](https://grcengclub.com). Content below summarizes the handoff + community scaffolding that landed between 0.0.1 and 0.0.2.

### Added

**Community scaffolding**

- `CODE_OF_CONDUCT.md` (Contributor Covenant v2.1)
- `CONTRIBUTORS.md` seeded via the all-contributors pattern; AJ Yawn and Ethan Troy listed as co-leads
- `GOVERNANCE.md` — co-lead governance model, decision process, path to maintainership
- `MAINTAINERS.md` — leadership team with expertise areas
- `SECURITY.md` — private advisory-first vulnerability reporting
- `ROADMAP.md` — Tier-2 connectors, framework gaps, schema v1.1 candidates
- `.github/ISSUE_TEMPLATE/{bug_report, connector_request, framework_request, plugin_proposal, config}.yml`
- `.github/PULL_REQUEST_TEMPLATE.md`
- `.github/CODEOWNERS` with leadership team ownership and sensitive-file routing

**Continuous integration**

- `.github/workflows/contract-test.yml` — validates every `tests/fixtures/findings/**/*.json` against `schemas/finding.schema.json` v1 on every PR
- `.github/workflows/markdown-lint.yml` — `markdownlint-cli2` with a docs-aware config
- `.github/workflows/link-check.yml` — `lychee` on PR and weekly cron
- `.github/workflows/all-contributors.yml` — contributor-recognition bot wired to PR comments
- `package.json` gains `test:contract` and `lint:md` scripts plus `ajv-cli` / `markdownlint-cli2` devDependencies

**Architecture v2 RFC**

- `docs/ARCHITECTURE-V2-RFC.md` — design proposal for five new plugin categories (reporting, dashboards, transforms, programs, meetings), sibling schemas for metrics/risks/exceptions/vendors/policies, a new `grc-ciso` persona, and a GitOps-first statefulness model. 2-week community comment window tracked in [#38](https://github.com/GRCEngClub/claude-grc-engineering/issues/38).

**Roadmap seeding**

- Public project board at [github.com/orgs/GRCEngClub/projects/1](https://github.com/orgs/GRCEngClub/projects/1) with custom fields (Category, Difficulty, Target release, Plugin depth, Region) and 29 seeded issues covering 15 framework-plugin gaps, 7 Tier-2 connectors, tooling, docs, and the framework-coverage meta tracker.

### Changed

**Ownership transfer to GRC Engineering Club**

- Repository transferred from `ethanolivertroy/claude-grc-engineering` to [`GRCEngClub/claude-grc-engineering`](https://github.com/GRCEngClub/claude-grc-engineering). The toolkit is now the official open-source project of the [GRC Engineering Club](https://grcengclub.com).
- `LICENSE` copyright updated to "GRC Engineering Club contributors" (MIT terms unchanged). Third-party attributions (SCF CC BY-ND 4.0, CIS Controls CC BY-SA 4.0) preserved.
- All 30 `plugin.json` files: `author` and `repository` fields now reflect Club ownership.
- `.claude-plugin/marketplace.json`: `owner` updated to the Club (homepage: grcengclub.com).
- `package.json`: `author`, `repository`, `homepage`, `bugs`, and license URLs migrated.
- `schemas/finding.schema.json`: `$id` updated to the Club-owned URL. Schema contract unchanged — still v1.0.0, no behavioral break.
- Documentation and helper scripts: install commands and issue-tracker URLs point at the Club repo.
- External tool references (e.g., `ethanolivertroy/oscal-cli`, `ethanolivertroy/frdocx-to-froscal-ssp`, `ethanolivertroy/compliance-trestle-skills`, `hackIDLE/*`) remain unchanged. These are independent upstream projects the toolkit wraps; their attribution stays accurate.
- Founding author: Ethan Troy (`@ethanolivertroy`). Co-leads of the Club's leadership team: AJ Yawn (`@ajy0127`) and Ethan Troy. See forthcoming `GOVERNANCE.md` and `MAINTAINERS.md`.

**Migration note for existing users**: If your `/plugin marketplace add` points at the old `ethanolivertroy/claude-grc-engineering` URL, re-add the marketplace using `GRCEngClub/claude-grc-engineering`. GitHub auto-redirects the old URL, but updating avoids future ambiguity.

### Added

**Foundations**

- `schemas/finding.schema.json` v1.0.0. The canonical output contract for connector plugins.
- `LICENSE` at repo root (MIT with third-party attributions for SCF and CIS Controls).
- Secure Controls Framework (SCF) as the canonical crosswalk backbone. 1,468 controls mapped to 249 frameworks, fetched from [`hackidle.github.io/scf-api`](https://hackidle.github.io/scf-api/) and cached locally under CC BY-ND 4.0.
- `docs/ARCHITECTURE.md`, `docs/QUICKSTART.md`, `docs/CONTRIBUTING.md`, `docs/SCF-ATTRIBUTION.md`.

**Orchestration**

- `/grc-engineer:gap-assessment`. Unified cross-framework command that joins connector findings with the SCF crosswalk and emits a tiered gap report (markdown, JSON, SARIF, or OSCAL Assessment Results).
- `/grc-engineer:pipeline-status`. Aggregate connector health: auth validity, cache freshness, resource and evaluation counts.

**Connectors (Tier 1)**

- `aws-inspector`. IAM (root MFA, password policy, access keys), S3 (encryption, public access, versioning), CloudTrail (multi-region, log validation, active logging), EBS (default encryption).
- `github-inspector`. Branch protection, required status checks, secret scanning, Dependabot, code scanning. Tested end-to-end against live GitHub.
- `gcp-inspector`. IAM primitive roles, service-account key age, Cloud Storage (public-access prevention, uniform access, logging, CMEK), log sinks, KMS rotation (≤90d), Compute OS Login.
- `okta-inspector`. Password, MFA enrollment, and sign-on policies. Session lifetime and idle timeouts. Inactive users, super-admin count, per-admin factor enrollment.

**OSCAL / FedRAMP showcase plugins**

- `oscal`. Wraps `ethanolivertroy/oscal-cli` for validate and convert commands across catalogs, profiles, SSPs, SAPs, SARs, POA&Ms, assessment results, and component definitions. Auto-installs from source. Degrades gracefully when the upstream binary isn't available.
- `fedramp-ssp`. Wraps `ethanolivertroy/frdocx-to-froscal-ssp` to convert FedRAMP Rev 5 SSP DOCX templates into OSCAL 1.2.0 SSP JSON (323 implemented-requirements across 18 NIST 800-53 Rev 5 families). Tolerates venv and Homebrew-Python edge cases with clear remediation.

**Licensing and hygiene**

- CIS Controls plugin isolation: `plugins/frameworks/cis-controls/LICENSE-CIS.md` plus CC BY-SA 4.0 attribution headers on every command and SKILL in that directory.
- HITRUST plugin carries a reference-only disclaimer. Paraphrased one CSF-echoing phrase in `evidence-checklist.md`.
- SOC 2 command documentation renamed the fictional example audit firm from "Deloitte" / "Deloitte & Touche LLP" to "Example Audit LLP". These were always illustrative placeholders in command examples. No real auditor engagement or contact was ever in the repo. The new name makes the illustrative intent unambiguous.
- `.gitignore` covering in-progress work (`data/`, `grc-audit-manager/`, `grc-cert-manager/`, `grc-program-manager/`) and runtime artifacts.

### Changed

- README rewritten around capability-first workflows and the data-pipeline model.
- Plugin taxonomy restructured into five categories: engineering hub, persona, framework, connector, OSCAL / FedRAMP showcase.

### Planned (v0.2 roadmap)

- `compliance-trestle` plugin: first-class integration with `ethanolivertroy/compliance-trestle-skills` for OSCAL authoring workflows.
- `fedramp-docs` plugin: MCP server integration with `ethanolivertroy/fedramp-docs-mcp` for live FedRAMP documentation lookup.
- `vanta-bridge` plugin: wraps `ethanolivertroy/vanta-go-export` to pull Vanta evidence and normalize to v1 findings.
- `azure-inspector` connector (Tier 2 promotion).
- Deeper connector coverage: per-user IAM for AWS, shielded-VM + VPC-SC for GCP, factor-type analysis for Okta.
- `/grc-engineer:monitor-continuous` cron-friendly scheduling wrapper with EventBridge and GitHub Actions templates.
