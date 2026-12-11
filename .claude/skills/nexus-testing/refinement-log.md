# Refinement log

- 2026-10-07 | A live OpenAI-compatible protocol spike used actual Ollama responses and a fresh random tool result to verify the round trip. SSE deltas prove framing, not temporal delivery or in-app rendering. | No procedure change; existing mock-honesty guidance applies. | Files: refinement-log.md.

- 2026-09-30 | Focused adapter, banner, and pricing tests plus the production build verified the new model and reconnect state. | No skill procedure change. | Files: none.

Append-only record of changes made by `protocols/self-refine.md`. Newest on top.

<!-- YYYY-MM-DD | observation | change made | file(s) touched -->

2026-09-18 | Ran `headless-obsidian.md` and `live-loop.md` end to end against
Obsidian 1.13.7 on Linux (Electron 43.3.0, Chrome 150), driving a real
measurement harness. Five findings: (1) `vault=` is not validated on Linux at
all, `obsidian-cli eval vault=nope-not-a-vault code="1+1"` ran against the open
vault and returned `=> 2`, so the only safe check is asserting
`app.vault.getName()` in-band, and that name is the directory basename, not the
`obsidian.json` key; (2) `eval` stdout interleaves console output with its own
`=> ` line, so a naive strip of the whole output breaks on a stray console
warning, take the last `^=> ` line instead; (3) the CLI reinstalls its own
console hook on every `eval` connection and silently displaces an earlier
wrapper, a plain `console.error = wrapper` caught 1 line out of about 50,000
and looked exactly like the plugin logging nothing, an accessor-based
save-and-restore hook (the same shape as `SQLiteCacheManager.initialize` and
`SQLitePersistenceService.saveDatabase`) is what held; (4) `enablePluginAndSave`
persists to `community-plugins.json`, so the next launch auto-loads the plugin
and starts background indexing before any harness attaches, the fix is
resetting `community-plugins.json` to `[]` before each launch and polling at
about 10 ms after an explicit enable, `plugin.embeddingManager` appeared at
about 3.3 s; (5) `xvfb-run` leaves its X server running after a SIGKILL, so the
existing `pkill` patterns need `pkill -9 -f Xvfb` too, or servers accumulate
across runs. Also confirmed the `loadManifests()` plus `enablePluginAndSave()`
rescan added earlier the same day was required in this run and worked exactly
as documented. | Added the Linux vault-targeting warning and the
`app.vault.getName()` check to `live-loop.md` step 1, the `eval` output-parsing
and console-hook notes to `live-loop.md` step 5, the persisted-enable and
instrumentation timing to `headless-obsidian.md` step 5 with the rescan
confirmation, the `Xvfb` pkill target and an IndexedDB-wiping warning to
`headless-obsidian.md`'s guidelines. | `protocols/live-loop.md`,
`protocols/headless-obsidian.md`, `refinement-log.md`.

2026-09-18 | Ran `headless-obsidian.md` end to end against Obsidian 1.13.7 on
2026-09-18 while measuring the SQLite save path. The protocol worked as written
(xvfb-run present, obsidian.md still 403 and github.com reachable, the full GPU flag
set still required, `"cli": true` written while not running still took effect), but
step 5 has a silent failure: Obsidian reads `.obsidian/plugins/` once at vault load,
so a plugin folder created after launch is invisible. `enablePlugin()` then resolves
without error and without loading anything, `app.plugins.manifests` lacks the entry,
and `dev:errors` stays empty, so it presents exactly like a plugin that failed to
load. Also, when walking plugin internals with `eval`, a harness plugin parked on
`window` is reachable via `plugin.app.workspace...` and via `secretStore.host.plugins`
and gets mistaken for the plugin under test. | Added the `loadManifests()` +
`enablePluginAndSave()` rescan to step 5 with the symptom described, so the next
reader does not diagnose a working plugin as broken. | `protocols/headless-obsidian.md`,
`refinement-log.md`.
2026-09-18 | `references/lanes.md` told readers that adding a file to the coverage
allowlist without a per-file `coverageThreshold` reds the run, and prescribed "add
both or neither". The prescribed remedy does nothing: `npm run test:coverage` passes
`--coverageThreshold` on the command line, which *replaces* the config object rather
than merging, so none of the ~35 per-file entries in jest.config.js are read by that
command. Verified by running it: only `"global"` threshold failures are reported,
while the four per-file failures a bare `jest --coverage` reports are absent. Also
found that command already red on main at 76.44% statements, so it gates nothing. |
Replaced the Coverage section with a table separating what each command reads, kept
the advice to add the per-file entry (a bare `jest --coverage` does read it) while
removing the false claim that it protects `test:coverage`, and added the two
discovery commands. | `references/lanes.md`, `refinement-log.md`.
2026-08-24 | A 2026-08-21 entry below repointed this skill's validator command at
`.codex/skills` on the premise that the `.claude/skills` mirror had been removed.
The premise was false: `scripts/sync-agent-context.mjs` copies `.skills/` into all
three mirrors byte-for-byte with no path rewriting, so both mirrors exist and a
mirror-local path cannot survive a sync — the edit only produced drift. | Restored
the canonical `.claude/skills` path used by the rest of the skills (63 references
to 0). Edit `.skills/` and run `npm run sync:skills`; never edit a mirror. |
`protocols/self-refine.md`, `refinement-log.md`.

2026-08-19 | The catalog-target guard falsely failed because it compared an intentional scratch subset to the new release alias. | Changed it to validate manifest-selected CLI/MCP artifacts against their root aliases and ignore scratch exports. | `scripts/check_catalog_target.py`, `refinement-log.md`.

2026-08-14 | Restructured from a single prose file via the skill-crafter
improve-skill protocol. Every factual claim re-verified against the tree; the
lane table, gate names and env-var lists were replaced with discovery commands
because they had no way to stay true. The in-app Obsidian CLI loop was added and
is **unrun** — no Obsidian in the authoring container. | Split the router into
protocols/, references/ and scripts/; added `check_live_lane_gates.py` and
`check_catalog_target.py`; installed this log and the self-refine protocol. |
SKILL.md, the protocols, references and scripts folders, and this log.

## 2026-08-14 — the in-app loop was run for the first time

Stood up Obsidian 1.13.7 headless in a Linux container and exercised the loop.
Added `protocols/headless-obsidian.md` so the setup is not rediscovered.

Learned the hard way, each after a failed attempt:

- `obsidian.md` is blocked by the egress proxy (403 CONNECT); `github.com` is
  not, so the AppImage comes from the releases repo's assets.
- Electron needs the full flag set — without `--in-process-gpu` and friends it
  dies with `GPU process isn't usable. Goodbye.`
- `"cli": true` in `~/.config/obsidian/obsidian.json` is the CLI toggle, and it
  must be written while the app is stopped.
- `pkill -f obsidian.asar` matches only helper processes. The main process
  survives and keeps answering with the old config, which reads exactly like the
  setting being ignored.
- A fresh vault opens in Restricted Mode; `community-plugins.json` alone does
  not load a plugin. `app.plugins.setEnable(true)` does.
- `dev:console` is silent until `dev:debug on`.

Payoff on the first run: `dev:errors` surfaced `Database not initialized` from
`NotesIndexBuilder.startInBackground` — a cold-start ordering bug that leaves the
notes index silently empty for the whole session. Reproduced on a normal cold
start, so it was not an artifact of enabling plugins mid-session. No Jest lane
could see it.

## 2026-08-24 — the loop on macOS, and why `eval` looked broken

Ran the loop against Obsidian on macOS to prove a Gemini reasoning fix
(`thinkingConfig.includeThoughts`). Two things cost most of the run, neither of
them the plugin:

- **A shell wrapper can eat the CLI's output.** This machine rewrites bare
  commands through `rtk`, which returned nothing at all for `obsidian eval`.
  Every probe looked like a silent no-op while the app was in fact executing the
  code. Invoke the binary by absolute path
  (`/Applications/Obsidian.app/Contents/MacOS/obsidian`) before concluding a
  command does nothing.
- **`eval`'s stdout is unreliable; its side effects are not.** The same
  `code=` payload printed `=> 12` on one run out of three and nothing on the
  others, which reads exactly like a syntax problem and is not one. Do not
  assert on what `eval` prints. Have the code write its result into a scratch
  folder in the vault and read that file from the shell — and poll for it, since
  the command returns before an async body finishes.

Shape that worked, once the driver was too long to quote inline: write the
driver to `<vault>/_scratch/driver.js` from the shell, then

```
obsidian eval vault=<name> code="app.vault.adapter.read('_scratch/driver.js').then(function(t){return new Function('app',t)(app)}).catch(function(e){return app.vault.adapter.write('_scratch/error.txt',String(e.stack))})"
```

The catch clause matters: without it a failing driver is indistinguishable from
one that never ran.

Also worth the minute it costs: A/B the bundle. Reinstalling the pre-fix
`main.js`, reloading and re-driving turned "reasoning appears" into "reasoning
appears only with the fix" — 0 events before, thought summaries after, same
prompt and same session.

Worktree gotcha: `npm run build` resolves `node_modules/typescript/bin/tsc`
relative to the worktree, so a worktree without its own `node_modules` fails
there while `npx jest` still works (node resolution walks up). Symlink it, or
`npm ci`.

- 2026-09-08 | Request-body assertions caught unsupported sampling parameters; removing the production guards made all new regression cases fail. Skill validation also treated optional machine-private hook paths as broken references. | Clarified the optional local hook without repository links and added the missing Next section in protocols/merge-a-pr.md.

- 2026-09-08 | Quality and dimension guards were tested at the outgoing request boundary; disabling them made the regression cases fail. | No procedure change.

- 2026-09-18 | headless-obsidian step 5 copies only `main.js manifest.json styles.css`, but the build also emits `sqlite3.wasm`. Without it SQLite never initialises and ConversationService silently falls back to the legacy `.conversations/*.json` backend — the plugin loads, `dev:errors` is clean, conversations save and reload, and a storage round-trip test passes against a backend the change never touched. Cost a full round of "proven" results that proved nothing about the hybrid path. | Added `sqlite3.wasm` to the copy list, pointed at `npm run build | grep -i copied` to derive it instead, and added a storage-backend stop condition to step 6 that asserts the schema version. | protocols/headless-obsidian.md

- 2026-10-07 | Generic provider verification in macOS Obsidian 1.14.4: synchronous `eval`, `dev:errors`, and in-band vault checks worked; returned async expressions sometimes printed nothing, and main-window screenshots could not see the separate Settings window. Native app automation exercised discovery/save, and synchronous status polling captured the real LLMService/getTools roundtrip. | Added async polling and separate-window guidance to `protocols/live-loop.md`. No missing commands observed.
- 2026-10-03: Real protocol integration caught context injection and flattened-result binding defects missed by service-only fixtures. Added context-through-real-boundary guidance to references/mock-honesty.md; regression tests use the actual strategy/normalizer/batch/agent path.

### 2026-10-03 — Instruction workflow live verification

- `obsidian-cli eval vault=Code code=<async IIFE>` returned awaited JSON when the last `=> ` line was parsed. In-band vault assertions remained necessary after Code was opened. `plugin:reload id=nexus vault=Code`, `dev:debug on`, `dev:console clear`, `dev:errors`, `dev:console level=error`, and `dev:screenshot path=<absolute>` all resolved. Screenshots captured the main workspace while the settings DOM was in a separate window; assert connected elements and nonzero bounds when judging settings rendering.
- `nexus --vault code use ... -- memory load-workspace <id> --workflow <id>` loaded instructions and full tool signatures. A shared skill-reference object in discovery was replaced with `[Circular Reference]` by the boundary serializer; cloning summary references plus a real serialized-result regression fixed it. CLI tool failures may use stderr with empty stdout: do not classify an empty JSON parse as the feature failure.
- Repeated reload exposed runtime teardown errors that `dev:errors` did not capture but `dev:console level=error` did. Preserve both exit checks from the live-loop protocol.

- 2026-10-07: The gated instruction/workflow lane passed on Obsidian 1.14.4 after `obsidian-cli reload vault=Code` cleared callbacks from previously installed plugin instances. Eval output should be JSON-parsed once even when the result is a string; Nexus `--json` exposes the raw MCP wrapper, while normal output decodes the tool result on the tested CLI. One CLI subprocess ignored its timeout termination signal; `killSignal: 'SIGKILL'` bounds the harness, and fixture existence was checked before retry. Another build later replaced the shared Code runtime, detected by comparing installed hashes; do not overwrite a concurrent build to preserve a verification claim.

- 2026-10-07: PR validation after rebasing preserved concurrent provider changes. Saved live-runtime backups under ignored test-artifacts were still scanned by ESLint; excluded that generated evidence directory in eslint.config.mjs. Real socket suites require execution outside the filesystem sandbox. Merge remains gated on parsed GitHub check buckets.

- 2026-10-07 | Remote-agent app verification used `obsidian eval vault=Code code=<synchronous status expression>`, `obsidian plugin:reload id=nexus vault=Code`, and `obsidian dev:errors vault=Code`; all worked with host access. Async status polling followed existing guidance. The gated app fixture replays only its synthetic conversation cache rows through the actual JSONL applier. A later repeat returned empty CLI output and the Code renderer became blank; the original build was restored, and the repeat is not claimed as passing. | No procedure change; reproducible recipe is tests/debug/remote-agents-app-live.test.ts.

- 2026-10-07 | Follow-up remote-agent app checks caught missing message metadata in both writer/replay and actual schema despite passing mocks. Synchronous eval also briefly returned empty immediately after plugin reload while a later probe succeeded. | Added bounded read-only reload readiness guidance to protocols/live-loop.md; the app lane now asserts real schema, identity replay, stale-snapshot preservation and verified cleanup.

- 2026-10-07 | Remote job/replay assertions passed while `dev:console level=error` exposed old pollers querying closed databases after plugin reload. `dev:errors` alone was clean. | Retained the existing two-log exit gate; added a real-app assertion that the old job runner is stopped, its timer cleared and its abort signal fired across reload. Lifecycle regressions cover lazy service cleanup and deferred startup cancellation.

- 2026-10-07 | Real Hermes/Ollama tests confirmed occasional lost CLI acknowledgements even when an async operation ran. A random output marker also confused transport correctness with small-model transcription accuracy. | Saved scripts/verify-hermes-in-obsidian.py: recover only the unique operation status, never replay a mutating eval; compare the delivered reply to the actual server output and require a real successful tool event.

- 2026-10-07 | Rebased remote-agent app verification preserved concurrent instruction-library work. `obsidian eval vault=Code code=<guarded expression>`, `plugin:reload`, `dev:errors`, and `dev:console level=error` all worked; fixture dispatch/reload/replay/cancellation and cleanup passed. | No protocol change; existing live and merge gates covered this integration.

- 2026-10-07 | Native OpenClaw testing confirmed signed pairing in actual Obsidian; the first lifecycle run passed task delivery and JSONL replay, then lost the acknowledgement while capturing a reload marker. | The gated scripts/verify-openclaw-in-obsidian.py now captures that marker through the same one-shot operation/status recovery as other mutations. Exact test-device approval is scoped to its public identity and read/write roles; no auth bypass. Guarded eval, plugin:reload, dev:errors and dev:console retain their documented syntax. A later recovery completed after the harness deadline because service construction preceded storage hydration; live-loop.md now requires query readiness before persisted-state checks.

- 2026-10-08 | Stop-reason tests exercised real SSE parsing, runtime mapping, reduction and both message-save paths, with mock storage serialization. Removing response-stop recording made the history assertion fail; the production source was restored before broad checks. No Obsidian CLI was available on PATH, so those tests do not establish an in-app storage round-trip. | No protocol change; existing mutation-proof and live-loop guidance covered the verification limits.

- 2026-10-09 | Thinking regressions reproduce response-boundary collapse, redraw state loss, and a token arriving before the native details toggle event. Tests failed against the prior implementation before the fix. | No procedure change; DOM mocks only store browser state and do not decide the disclosure policy. In-app verification remains separate from these tests.
- 2026-10-09 | A compaction test returned false for the recursive hidden continuation, masking repeated compaction when a smaller model still could not fit the prompt. | Added a regression with consecutive over-budget checks and asserted one compaction plus zero sends; automatic compaction now resumes only its pending user send, while manual compaction retains one continuation. Existing mock-honesty guidance applies.

## 2026-10-09 — Real context budgets
- Observation: mocked preparation alone could not establish that a smaller model receives a fitting prompt or that new messages survive full compaction.
- Change: followed mock-honesty with real handoff/budget/manager integration and persistence reload checks. No protocol change needed. In-app verification remains unavailable.

## 2026-10-09 — Repeated compaction regression
- Observation: first-handoff tests passed while the next compaction could resurrect old history.
- Change: added failing-first regressions through real frontier merging, persisted metadata, active-history filtering and provider replay. Existing mock-honesty guidance applies; no protocol change needed.
- 2026-10-09 | Tool-limit tests failed against the original 15-call threshold, then exercised exact 25-call batch boundaries, confirmation/resume, abort, and preservation of completed tool-only progress. Empty-message fixtures needed explicit empty tool history because the helper supplies completed calls by default. No Obsidian CLI was available for UI verification. | No protocol change; the existing mock-honesty and live-loop guidance covered these limits.

- 2026-10-10 | Mobile authentication investigation exposed a validation/save mismatch outside the adapter; a successful validator fixture alone would not prove which credential chat later sends. | Regression coverage must cross the provider modal's final getConfig/autosave boundary and check stale validation completion. Existing mock-honesty guidance applies.

- 2026-10-12 | Windows Obsidian 1.14.4: explicit Obsidian.com CLI path, in-band vault assertion, plugin:reload, dev:errors, eval and dev:screenshot worked. dev:mobile on/off reloads the renderer; an immediate eval can temporarily report command not found. Mobile-emulated key-row measurement confirmed a full-width input and compact button below, without inspecting credentials. Jest's OS-temp transform cache hit EPERM; a workspace --cacheDirectory allowed the suite to run. | Recorded observed commands and limits; no testing protocol change. Release protocol now documents Windows CLI discovery.

## 2026-10-13 — Get started accordion verification

- No protocol change. Focused regressions failed under intentional policy/save mutations, then passed after restoration. Full-suite socket tests needed unsandboxed local socket access.
- `obsidian vaults` and `obsidian eval 'vault=Professor Synapse' code=…` worked outside the sandbox. `eval vault=Code` reached the focused vault instead; the in-band name assertion caught it before mutation.
- Verified the new Accordion against real Obsidian Component/DOM with detached elements and in-memory Settings persistence; no installed bundle or vault data was changed. This is a component check, not a plugin reload/deployment check.
- 2026-10-13 | Corrected an adapter characterization test that explicitly expected provider IDs to be overwritten; a new round-trip regression fails on the original implementation. Obsidian CLI required sandbox escalation; vaults worked, but both Seed Vault and Fernbrook-Demo-Vault targeting returned Professor Synapse, so testing there stopped. After the user selected Professor Synapse for installation, in-band name verification succeeded; an atomic bundle replacement with backup, plugin-manager disable/enable, readiness polling and a synthetic Opus 5.5 tool continuation all passed with no captured errors. | Existing mock-honesty and vault-target checks caught both issues; no protocol change.

- 2026-10-13: Settings-sync verification used actual external modification of a non-secret provider preference while Sync was temporarily paused. Obsidian invoked the native callback and Nexus adopted the value; restoration triggered the callback again. This closes the gap left by directly calling onExternalSettingsChange in a test. Clear historical dev:errors separately from dev:console before judging the reload; earlier Sync server errors otherwise survive and look like new plugin failures.

## 2026-10-13 — thinking disclosure implementation

Exercised the Obsidian CLI against an isolated Linux profile. Synchronous eval acknowledgements plus polling were required, as already documented. Native Enter via dev:cdp required a carriage-return text field on keyDown. The new thinking-disclosure live lane records the working calls. Its real DOM check caught an ancestor move resetting scroll after completion; mocked geometry alone did not. No router change.

### 2026-10-13 — Vault selector ordering during authorized installation

`obsidian eval 'vault=Professor Synapse' ...` routed to the focused business renderer; the in-band vault assertion stopped it. Putting `'vault=Professor Synapse'` before `eval`, `vault` and `plugin:reload` targeted the requested renderer. Reload briefly returned empty evaluation output; a subsequent guarded probe confirmed a new plugin instance and initialized shared runtime. Keep identity guards and poll readiness; command exit alone is insufficient.

### 2026-10-13 — Restore typing without overwriting settled labels

Used the existing loader suite with a fake clock to check production text updates and settling during both letter and dot phases. Both regressions failed against the previous whole-word implementation, then passed after restoring typing and cancelling the active timer on settle. No protocol change needed.

- 2026-10-13: Bounded live checks must not require a thought summary on every simple prompt. Verified requested controls and any returned summary against transport output; no skill change needed.
### 2026-10-13 — Whole-turn header activity

Expanded the actual store/reducer lifecycle test to cover reasoning completion, tool execution and answer streaming before terminal settlement. The existing selector failed the new expectation before the fix. The mock does not decide phases. No protocol change needed.

### 2026-10-14 — Slider readout settled statically (defaults redesign, Phase 1 step 1a)

The plan asked for an in-app `obsidian eval` check of slider markup. It was settled without touching a vault by reading the installed app bundle (`obsidian.asar` → `app.js`, Obsidian 1.14.4): `SliderComponent` creates its own `span.slider-value` before the range input, refreshes it on every `input` event through `updateDisplay()`, and formats it with `setDisplayFormat(fn)` (absent from the 1.12.3 typings). It also fires the change callback from `setValue` when the value changes, so register `onChange` after `setValue`. The duplicate "High 2" / "1,000,000 tokens 1000000" readouts were the plugin's own span next to that native one. `bindSliderReadout` now writes into the native element and adds one span only when none exists. The SliderComponent mock reproduces the native element in FakeElement mode, so a reintroduced second readout fails `SliderReadout.test.ts`. Still worth one in-app glance on 1.11/1.12, where the native element may be missing. No protocol change.

### 2026-10-14 — `plugin:reload … vault=<name>` reloaded the focused vault

Linux, four vaults open. `obsidian plugin:reload id=nexus vault="Nexus Redesign Test"` did not reload the named vault: its plugin instance's `lifecycleManager.getInitializationStatus().startTime` did not move, while the focused Synaptic-Labs vault's did. The first call printed `Reloaded: nexus`, later ones printed nothing; neither output says which vault. What worked and is provably targeted: one guarded `eval` in the named vault that asserts `app.vault.getName()`, then runs `app.plugins.disablePlugin('nexus').then(() => app.plugins.enablePlugin('nexus'))` into a `window` status object, polled separately; confirm the new instance by its startTime. Here `vault=` came after the command, the shape step 3 of `live-loop.md` shows; the 2026-10-13 entry above found that putting it before the command targeted correctly, which was not retried. Never verify a reload by its command output. Prefer that in-band reload whenever more than one vault is open.

### 2026-10-18 — Continuous status carousel

The status-line regression fails against the previous implementation. Geometry fixtures in Jest verify sequencing and duplication; a Chromium run using the bundled production component and stylesheet verifies constant motion, continuity across the lap boundary, resize and tense stability, new-status replacement, and reduced motion. Obsidian CLI was unavailable, so this is browser component evidence rather than in-app verification. No protocol change.

### 2026-10-20 — CLI needs `vault=` first and a TTY; long eval scripts from a file

Bounded-storage work (traces, chat checkpoints) in the "Nexus Redesign Test" vault, Linux, Obsidian 1.14.4, four vaults open.
- `sync:status vault=<name>` reported the focused vault; with `vault=` before the command it reported the named one. `plugin:reload` was only ever run with `vault=` first. It was proven to target the test vault in-band: an unsaved in-memory turn vanished there and the interrupted-turn repair ran.
- Without a TTY the CLI printed nothing (`version` still did); wrapping in `script -qec` fixed every command.
- Multi-line `eval` scripts were loaded from a file with `window.eval(require('fs').readFileSync(...))`.
- Change: protocols/live-loop.md steps 1 and 5. Files: protocols/live-loop.md, refinement-log.md.

### 2026-10-24 — Anthropic compaction request envelope

The new request-body regression failed before the adapter fix. The gated provider smoke now checks Anthropic streaming with Nexus message metadata and an invalid-model rejection in addition to non-streaming generation. Only transport responses are fixtures in the unit test; live checks establish API acceptance. No testing protocol change.

### 2026-10-24 — Provider compaction acceptance comparison

Added gated provider-compaction-live-smoke.test.ts using the real preservation service and streaming orchestrator with a synthetic transcript. Transport variants compare current and metadata-free envelopes and deliberately restore the old Anthropic bug. The report records field names and statuses, never headers/keys. Optional plugin settings supply saved credentials because the repo OpenRouter key failed authentication while its saved plugin credential succeeded. Default gate skip was verified.

### 2026-10-24 — Release candidate in the running test vault

Obsidian 1.14.5 on Linux: a vault-first TTY wrapper worked for version, plugin:reload, dev:errors, dev:console, dev:screenshot and eval. A developer eval immediately after opening the test vault initially returned command-not-found; attaching dev:debug and waiting for readiness resolved it. A read during reload briefly had no plugin instance, so the explicit vault/version/storage readiness assertion remained necessary after verify:obsidian. The installed 5.21.2 candidate completed a synthetic Anthropic preservation summary; its temporary key was memory-only, restored afterward and removed from the transport file. Existing live-loop readiness/TTY guidance covered this; no protocol change.


### 2026-10-24 — Compaction continuity and pnpm verification flags

Controlled mutations that omitted the raw transcript or disabled schema preloads failed the new regressions. The gated state lane exercised plain JSON drafting through real adapters, including an 8B open model with a selected 4K window. In Obsidian 1.14.5, vault-first TTY eval and plugin:reload worked; actual repeated compaction retained an original constraint and a later correction. Rebuild cache was invoked through its command and the confirmation button clicked in the dedicated test vault; subsequent state reads, metadata equality and restored prompt checks passed. Added the pnpm invocation without a standalone separator to protocols/live-loop.md, because pnpm forwards that separator to the verifier.


### 2026-10-24 — Original goal/memory timeline after compaction

The timeline-omission mutation failed the prompt integration regression. In the actual dedicated test vault, inspecting the storage facade before integration caught an incorrect assumed subrepository shape: HybridStorageAdapter exposes getTraces directly, not a traces property. Corrected the source contract and fixtures. Real useTools trace metadata also showed a successful dispatch wrapping a failed content read; timeline outcomes now use batch.results success flags. Session scoping, chronological ordering, legacy fields, cold-cache behavior, budget previews and XML escaping have regressions. Existing in-app guidance covered discovery of these runtime contracts; no protocol change.


### 2026-10-24 — Conversation recovery schema preloading

The actual SearchMemoryTool and ToolCatalogService supply test schemas, including session scoping and surrounding-turn flags. Omitting the recovery-preload branch made the regression fail. Full and bounded recovery schemas, never-previously-used search, duplicate preloads and state-first exhausted budgets are covered. Live marker and natural-language conversation queries in the scratch session returned no matches; no successful transcript retrieval is claimed. Existing test guidance applied; no protocol change.

### 2026-11-02 — Release candidate verification on Linux

Verified the installed 5.21.3 candidate in Nexus Redesign Test with matching artifact hashes, a vault-asserted running-version check and ready hybrid storage. The vault-first TTY wrapper worked for eval, plugin:reload, dev:errors and dev:screenshot; the packaged verifier completed VERIFIED. The CLI `version` command worked; `--version` launched an unhelpful GUI probe before the verifier fell back. Existing live-loop guidance covered the required targeting and version checks; no protocol change.

- 2026-11-05 | Proving a merged media change in the app worked, but cost repeat key requests because a script deleted the key after setup failures, and a stale assumption about an `appManager` service and an `adoptSettings` no-op each looked like a product defect. Eval against a closed vault also silently answered from another open vault. | Added in-memory provider testing, fake-key dry runs and restoring borrowed test vaults to `protocols/live-loop.md`. | Files: `protocols/live-loop.md`, this log.

- 2026-11-10 | Extended existing request-body assertions to a sibling model and reused gated transport smoke with an explicit model override. No skill procedure change.

- 2026-11-10 | Release verification found Settings in a separate window; the CLI screenshot showed the main vault despite successful capture. Added guidance to select the matching test-vault Settings window and inspect the image. Files: protocols/live-loop.md.

- 2026-11-18: AssemblyAI catalog and request regression checks passed; deliberately flipping the clean-transcript flag was detected in both plugins. No testing procedure change needed.

- 2026-11-18: Extended parameterized provider-request assertions and cost-calculator threshold checks for a model release; no testing procedure change needed.

- 2026-11-19: Added a provider-listed model using the existing generation declaration and request-contract tests; no skill procedure change needed.

- 2026-11-19: Confirmed Linux Obsidian1.15.1 needs command-first vault targeting for eval; documented argument order and native settings-window capture in live-loop.md.

- 2026-11-20: Verified the migration and WAV regression tests failed against the previous implementation. Ran the installed Jest binary directly after `pnpm exec` attempted to convert the npm installation. No procedure change.

### 2026-11-23 — Cache export recovery in the test vault

On Linux Obsidian 1.15.1, command-first `eval` reached the focused vault. Vault-first `eval` reached the verified test vault after vault-first `dev:debug on`. The installed candidate passed twice after plugin reload with a disposable 1.2 MB cache and injected export failures. Updated `protocols/live-loop.md` with the debugger and vault verification sequence.

- 2026-11-30 — Plugin-warning review: full Jest/build checks passed and PDF.js text extraction plus OffscreenCanvas rendering were exercised in the running Obsidian renderer without deploying the plugin. No procedure change.

- 2026-12-01: Locked release-engine build and full tests passed. The isolated Obsidian candidate reported the intended running version, ready storage and clean errors through a vault-asserted TTY CLI wrapper. Existing live-loop guidance covered the targeting checks; no procedure change.

- 2026-12-02: Verified the host PDF loader in the real Obsidian renderer using a disposable probe plugin and generated two-page PDF: exact text, page progress, PNG signatures and dimensions passed with the host worker unchanged. Vault-first eval targeted the asserted test vault. Asynchronous eval returned no CLI value; storing its result on the test window and reading it synchronously exposed completion and errors. The retry tests failed after injecting a cached-rejection regression, then passed after restoration. The release build's pinned Node 20 lacks the WebSocket and node:sqlite APIs required by existing voice/cache tests; added runtime preflight commands to references/lanes.md and kept the release build on its pinned version.

- 2026-12-07 — Retirement/read-aloud release validation used the existing locked pnpm, schema, structural, full-test and Electron verification guidance. No procedural change needed.

- 2026-12-08: Image model update exercised the existing procedure. No procedure change; image-specific live findings recorded in nexus-model-updates.

- 2026-12-08 follow-up: Real PNG fixtures and an independent decoder verified mask polarity and exact preservation beyond HTTP mocks. The reversed-polarity mutation failed as intended. No procedure change.

- 2026-12-10: Vault-first `plugin:reload`, guarded `eval`, and window-backed asynchronous probes worked on macOS. Direct CLI API subagents completed on OpenAI and Anthropic; saved branch messages, provider selection and a follow-up survived reload. Real cancellation rejected with `Request aborted`, exposing a false failed state hidden by terminal-event-only fixtures. Added the rejected-stream case and a note in references/mock-honesty.md. Added a gated saved-result retrieval lane; no model calls are made by that lane.

- 2026-12-10: Rounded chat header controls were checked by before/after screenshots and computed styles in the running app; the mobile CSS probe used computed dimensions because adding the mobile body class can hide the desktop layout. Provider-configuration acceptance was checked separately from microphone/audio behavior. No procedure change.

- 2026-12-11: OpenRouter source-video edit work. Existing procedure was sufficient; no procedural change. Paid calls remain excluded. The owner later authorized one-vault synthetic in-app verification; mocked checks alone do not establish provider or in-app behavior.

- 2026-12-11 follow-up: In-app discovery exposed configured providers with missing media tools. A real Settings + PromptManager test reproduced main's missed initial hydration notification only when the agent was constructed first. Publishing through the existing settings-adoption event fixes both orders without timers; the original path fails the new test.

- 2026-12-11: Owner-reported source-edit rejection showed a dry-run pass was being read as provider acceptance. Added recorded-discovery task-control/body tests, refusal auditing and accepted keys/kinds evidence. Testing mock-honesty reference now distinguishes discovery, validation and acceptance. No paid/live model verification authorized; in-app dry runs remain local.

- 2026-12-11: Video billing read found a zero BYOK platform fee with no direct provider charge. Added source-aware billing and cached completed-job regression tests. Testing mock-honesty now distinguishes platform fees from a full job cost. No generation submission or upload authorized.

- 2026-12-11: Split DNS on a Funnel host falsely refused a public source. URL measurement is a real SSRF boundary: public DNS, checked-address pinning, redirect refusal and limits remain. DNS-only dry runs explicitly mark source measurement NOT RUN. Tests cover secret-path redaction and private/public resolution separately. No source URL fetch, upload or paid call authorized during live verification.

- 2026-12-11 | A conservative task filter silently removed an explicit cost control; a real HappyWan edit consequently used the dearer provider default. | Added sent-or-refused coverage for every fixture model/task/control, mutation proof, and live-rate exposure with unmeasured source formulas to `references/mock-honesty.md`.

- 2026-12-11 | The installed development bundle retained the release manifest and showed only copy time, leaving its commit unverifiable to callers; command help also hid an accepted file transport. | Added installed-hash/build-stamp and synthetic CLI transport evidence guidance in `references/mock-honesty.md`. No reload during an active paid lane.

- 2026-12-11 | A dry-run stamp alone cannot attribute a paid job across a later plugin reload. | Added distinct submit/check build evidence and legacy-unknown guidance to `references/mock-honesty.md`; tests cover persisted acceptance, refusal, completion and resumed receipts, plus plain plugin version output.
