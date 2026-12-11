# Refinement log

Append-only record of changes to this skill. Newest on top.

<!-- YYYY-MM-DD | observation | change made | file(s) touched -->

2026-08-19 | The skill treated one repo-root CLI file as authoritative, but releases now generate versioned CLI and MCP catalogs with compatibility aliases. | Updated refresh and consumer guidance around `schemas:release`, `schemas:check`, the manifest, both surfaces, and scratch exports. | `protocols/refresh-catalog.md`, `references/consumers.md`, `references/exporter-internals.md`.

## 2026-08-14 | improve-skill pass

**Observation.** The skill documented the exporter's default output path as the
answer, when that path is a gitignored scratch file no consumer reads; the file
the repo's tests validate against only gets written when `--output` names the
repo-root catalog. One example selector named an agent and a tool that both fail
to resolve (`web-tools capture-to-markdown`; the CLI alias strips the trailing
`Tools`, and the tool is `capture-markdown`). The sync advice pointed the wrong
way down the mirror. Nothing verified any of it.

**Change.** Rebuilt as a router over two protocols split on the only decision
that matters — scratch export vs. refreshing the committed catalog — with the
output path made explicit in the consequential one. Added
`references/consumers.md` (who reads which file, and why a stale catalog is
worse than a missing one) and `references/exporter-internals.md` (headless
boot, what it needs, failure messages). Added two checks:
`scripts/check_catalog.py` for the artifact and
`scripts/check_exporter_coverage.py` for the exporter's hand-written agent
roster.

**Found while writing the checks**, both pre-existing and reported rather than
fixed: `prompt sub` advertises two arguments whose flag kebab-cases to a bare
`--`, and two registered app agents are missing from the exporter's roster, so
their tools appear in no export.

**Files.** SKILL.md, protocols/, references/, scripts/, this log.

- 2026-09-08 | Image model additions appeared in the regenerated CLI enum and the release bundle checks passed. | No procedure change.

- 2026-10-03: No change. Release regeneration, exporter coverage and alias/catalog validation followed the existing protocol.

- 2026-10-07 | Rebase overlapped generated catalogs from instruction-library and remote-delegation changes. Regenerating the combined live registry resolved conflicts and catalog/consumer checks passed. | No procedure change; refresh-catalog already forbids hand-patching generated JSON.

- 2026-10-13 | Patch-release lifecycle regenerated both versioned exports and compatibility aliases; catalog validation and full-suite guidance/drift tests passed without tool-payload changes. | No protocol change.

- 2026-10-13 | Release preparation regenerated the versioned CLI/MCP bundle through the version lifecycle; compatibility aliases and schema validation stayed consistent. | No protocol change needed.

- 2026-10-24 | The repository version lifecycle generated and validated the next release’s CLI/MCP catalogs and compatibility aliases without tool-contract drift. The catalog validator’s placement message for an explicitly named versioned catalog is a heuristic; schemas/manifest.json identifies the release artifacts. No schema or procedure change.


## 2026-10-24 — Compaction recovery signature

Exported the search memory subset through the live normalizer and validated the scratch artifact. The prompt uses the current catalog schema; its small-window recovery subset retains original argument definitions and labels omitted advanced options. No catalog or parameter schema changed. No protocol change.

- 2026-11-10 | Version lifecycle generated the CLI and MCP release bundle; catalog and exporter-coverage gates pass. No procedure change.

- 2026-11-19: Release lifecycle regenerated versioned catalogs and compatibility aliases; no procedure change.

- 2026-12-01: Regenerated the patch release catalogs through the version lifecycle and validated the repo-root alias. No protocol change.

- 2026-12-07 — Retirement/read-aloud release validation used the existing locked pnpm, schema, structural, full-test and Electron verification guidance. No procedural change needed.

- 2026-12-08: Image model update exercised the existing procedure. No procedure change; image-specific live findings recorded in nexus-model-updates.

- 2026-12-08 follow-up: Raster-layer result paths now flow through generate-image and batch results; refreshed schemas cover both new request options and result fields. No procedure change.

- 2026-12-10: `npm run schemas:tools` regenerated the current release bundle and aliases for external subagent flags and status/cancel tools. Schema, CLI drift, and shipped-guidance checks passed. No procedure change.

- 2026-12-11: OpenRouter source-video edit work. Existing procedure was sufficient; no procedural change. Paid calls remain excluded. The owner later authorized one-vault synthetic in-app verification; mocked checks alone do not establish provider or in-app behavior.

- 2026-12-11: Owner-reported source-edit rejection showed a dry-run pass was being read as provider acceptance. Added recorded-discovery task-control/body tests, refusal auditing and accepted keys/kinds evidence. Testing mock-honesty reference now distinguishes discovery, validation and acceptance. No paid/live model verification authorized; in-app dry runs remain local.

- 2026-12-11: Video billing read found a zero BYOK platform fee with no direct provider charge. Added source-aware billing and cached completed-job regression tests. Testing mock-honesty now distinguishes platform fees from a full job cost. No generation submission or upload authorized.

- 2026-12-11: Split DNS on a Funnel host falsely refused a public source. URL measurement is a real SSRF boundary: public DNS, checked-address pinning, redirect refusal and limits remain. DNS-only dry runs explicitly mark source measurement NOT RUN. Tests cover secret-path redaction and private/public resolution separately. No source URL fetch, upload or paid call authorized during live verification.

- 2026-12-11 | Video help printed only the base URL flag and a caller inferred the private file transport had disappeared. | Clarified CLI-owned transport descriptions versus tool arguments in `references/consumers.md`; generated video help now names file/stdin forms, with parser/trace and installed-CLI tests.
