# Refinement log

Append-only record of changes made by `protocols/self-refine.md`. Newest on top.

<!-- YYYY-MM-DD | observation | change made | file(s) touched -->

2026-08-24 | A 2026-08-21 entry below repointed this skill's validator command at
`.codex/skills` on the premise that the `.claude/skills` mirror had been removed.
The premise was false: `scripts/sync-agent-context.mjs` copies `.skills/` into all
three mirrors byte-for-byte with no path rewriting, so both mirrors exist and a
mirror-local path cannot survive a sync — the edit only produced drift. | Restored
the canonical `.claude/skills` path used by the rest of the skills (63 references
to 0). Edit `.skills/` and run `npm run sync:skills`; never edit a mirror. |
`protocols/self-refine.md`, `refinement-log.md`.

2026-08-21 | The mobile reachability gate correctly accepted Web Crypto,
TextEncoder, Obsidian/DataAdapter-backed receipt persistence, and the existing
dynamically reached package exception; no false result or stale instruction was
found. | No change. | `refinement-log.md` only.

2026-08-21 | The reachability checker correctly traced the PR 5 policy additions from `src/main.ts`, reported the current browser-safe startup package, and found no Node built-in regression. | No change. | `refinement-log.md`.

2026-08-21 | The terminal validator command named the removed `.claude/skills`
mirror even though the mobile skill now lives under `.codex/skills`. | Corrected
the validation target; the mobile reachability command itself remained current. |
`protocols/self-refine.md`, `refinement-log.md`.

2026-08-21 | The reachability checker correctly attributed the startup increase
from 399 to 402 to the three new local provider-SPI modules, while validation
identified historical references to an intentionally deleted checker as live
dependencies. | Kept the historical facts but described the deleted Python
checker as prose so validation no longer treats it as a dangling file. |
`refinement-log.md` only.

2026-08-21 | The reachability checker correctly reported the one-module local
increase, no package increase, and no reachable Node builtin; no false positive,
miss, or user correction was available. | No skill change. |
`refinement-log.md` only.

2026-08-15 | Obsidian's community scorecard failed 5.17.0 with "Build verification
failed while running the build script", and the captured output was our own
`[check-mobile-imports] no Python 3 interpreter found`. Their builder is a clean
container with Node and no Python, so #221's `build -> lint -> lint:mobile` chain
exited 1 before anything compiled — which also suppressed the malware, vulnerable-
dependency, obfuscation and network scans, since those only run on a build that
completed. #221's message claimed "the Node port so the build needs no Python",
but only the launcher was ported; the walker stayed Python and the launcher's own
header said so. The lesson is narrower than "prefer Node": **a gate wired into the
build may only depend on what the build already needs.** Python was a prerequisite
nobody had declared, and it held on every machine we tested on. | Ported the
349-line walker to Node as the single implementation in
`scripts/check-mobile-imports.mjs`, deleted the Python script, and repointed every
protocol at the Node command. Verified byte-identical output to the Python original
across all five modes (default, `--packages`, `--json`, `--trace` on- and off-path),
still exit 1 on an injected `node:fs` in `src/main.ts`, and clean under
`env -i PATH=<node only>`. | `scripts/check-mobile-imports.mjs` (repo), the
deleted Python checker, `SKILL.md`, all five `protocols/`,
`references/init-order.md`.

2026-08-15 | Vetted `node-llama-cpp@3.19.1` for a research-only local-model
architecture comparison. The published package is Node-only, has no browser
entry, and upstream explicitly forbids Electron renderer use; the existing
dependency-vetting and desktop-isolation protocols routed the investigation
correctly. | No skill change. | refinement-log.md only.

2026-08-14 | The checker existed but nothing in the repo ran it, so the skill
told readers it was "the only guard" while a violation could still ship — an
unfinished artifact, not a gate. Also found that a Node built-in import in a
settings UI primitive was only an ESLint *warning* (`obsidianmd/no-nodejs-modules`
is warn), so it did not fail lint. | Wired the checker into `npm run lint`
(`lint:mobile`, via `scripts/check-mobile-imports.mjs`, a Python-3 launcher —
not a second implementation) and pointed `npm run build` at `npm run lint`;
added an erroring `@typescript-eslint/no-restricted-imports` blocklist for
`src/settings/components/**` (issue #221 acceptance). Proved red-then-green with
a temporary `import { EventEmitter } from 'events'` in
`src/core/PluginLifecycleManager.ts`. | SKILL.md,
protocols/verify-mobile-safety.md (skill); package.json, eslint.config.mjs,
scripts/check-mobile-imports.mjs (repo).

2026-08-14 | Restructured from a single prose document under the skill-crafter
improve-skill protocol. The reachability rule was stated as a hazard with no way
to check it (issue #221). | Split into protocols/references and added the
original Python reachability checker (since deleted), which walked the static
import graph from `src/main.ts` and failed on a reachable Node built-in. | whole
skill.

- 2026-10-07 | Generic provider startup graph passed the mobile import checker; transport reuses Obsidian requestUrl for buffered mobile responses, with unit coverage for abort/late-result suppression. No physical-phone test was available. | No procedure change.
- 2026-10-03: No change. Core migration introduced no production Node imports; the reachability check remained clean.

- 2026-10-07 | Remote-agent implementation added no Node dependency to the mobile runtime; static reachability check passed. | No procedure change; physical-device behavior remains unverified.

- 2026-10-07 | New OpenClaw transport uses native WebSocket, WebCrypto and IndexedDB with no Node imports or npm dependency. Reachability check is clean; actual Obsidian signed pairing passes, physical mobile remains unverified. | No change to procedure.

- 2026-10-10 | An iOS chat request reached HTTP 401, so the plugin loaded and this was a runtime authentication investigation. The mobile reachability gate passed; this does not validate device credentials or the native request bridge. | No procedure change.

- 2026-10-10 | User resolved the iOS 401 after replacing the key; the key input was compressed beside a full-width Get key button and may have appended to the existing value. | Scoped the existing API-key setting with a mobile full-width input and compact button below it; no transport workaround needed. On-device layout retest remains separate.

## 2026-10-13 — Setup detection

- No change: desktop config detection reused lazy desktopRequire calls behind capability guards. The production build passed the mobile import reachability check.

## 2026-10-13 — thinking disclosure implementation

Runtime store and disclosure introduce no packages or Node imports. Production build reachability gate passed. No protocol correction; no change.

## 2026-10-20 — bounded-storage work

The new modules (trace compactor, tool-result trimming, turn checkpoints) add no packages or Node imports. Hashing uses Web Crypto with an FNV-1a fallback. The reachability check passed. One observation, not acted on: `src/utils/platform.ts:7` says iOS lacks regex lookbehind, yet `src/utils/pathUtils.ts:246` uses `(?<!\.)` and the bundle contains three lookbehinds. The new code avoids them. Whether current minimum iOS versions accept them was not verified. No protocol change.

- 2026-11-30 — Plugin-warning review: dependency entry points were vetted, the standalone CLI was confirmed unreachable from mobile init, and production build/mobile checks passed with the same startup surface. No protocol change.

- 2026-12-08: Image model update exercised the existing procedure. No procedure change; image-specific live findings recorded in nexus-model-updates.

- 2026-12-08 follow-up: Mask PNG processing uses bounded Web Compression Streams, with no new dependencies, canvas color conversion, or Node imports. Existing graph and store checks apply; no procedure change.

- 2026-12-11: OpenRouter source-video edit work. Existing procedure was sufficient; no procedural change. Paid calls remain excluded. The owner later authorized one-vault synthetic in-app verification; mocked checks alone do not establish provider or in-app behavior.

- 2026-12-11: Owner-reported source-edit rejection showed a dry-run pass was being read as provider acceptance. Added recorded-discovery task-control/body tests, refusal auditing and accepted keys/kinds evidence. Testing mock-honesty reference now distinguishes discovery, validation and acceptance. No paid/live model verification authorized; in-app dry runs remain local.

- 2026-12-11: Split DNS on a Funnel host falsely refused a public source. URL measurement is a real SSRF boundary: public DNS, checked-address pinning, redirect refusal and limits remain. DNS-only dry runs explicitly mark source measurement NOT RUN. Tests cover secret-path redaction and private/public resolution separately. No source URL fetch, upload or paid call authorized during live verification.
