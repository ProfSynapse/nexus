# Refinement log

- 2026-10-07 | Direct requests to an installed Ollama model verified the proposed generic text/tool contract before adapter implementation. | No guidance change; local-providers already calls for direct endpoint verification first. | Files: refinement-log.md.

- 2026-09-30 | A rejected Codex refresh token raised an auth error while Settings still showed Connected because the adapter never updated persisted OAuth state. | Added the symptom, mechanism, and source entry points to the lookup. | Files: `references/symptoms.md`.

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

- 2026-08-21 | The terminal validator recipe combined a stale `/tmp`
  skill-crafter location with the removed `.claude/skills` project mirror. |
  Made installed skill-crafter resolution explicit and pointed validation at
  `.codex/skills/nexus-llm-adapters`. | Files: `protocols/self-refine.md`,
  `refinement-log.md`.

- 2026-08-21 | Full-tree review found that Google and Ollama synthesize
  response-local tool-call ids which were reused directly as durable operation
  ids, causing later calls at the same function/index to conflict or replay stale
  output. | Documented the response-local ID boundary, required turn/response
  scoping before receipts, and added the user-visible symptom. | Files:
  `references/streaming-contract.md`, `references/symptoms.md`,
  `refinement-log.md`.

- 2026-08-21 | The new provider driver/instance boundary made the adapter
  protocol's generic "trace wiring" step underspecify the now-mandatory
  lifecycle seam. | Updated the add-adapter procedure to require driver
  registration, compatibility-first dynamic imports, config validation,
  default-instance identity, and instance-owned cleanup. | Files:
  `protocols/add-adapter.md`, `refinement-log.md`.

- 2026-08-21 | The adapter procedures correctly separated provider response
  parsing from chat turn orchestration; the 13-adapter error-wiring audit found
  no gap, and no user correction was available. | No skill change. | Files:
  `refinement-log.md` only.

- 2026-08-21 | Anthropic response extraction was correct, but newer registered
  models used a request shape that was deprecated or rejected and some defaulted
  to omitted summaries. | Added the missing/empty-thinking symptom and a request-
  controls audit covering model-generation boundaries, visible summaries,
  incompatible sampling controls, and opaque continuation state. | Files:
  `references/symptoms.md`, `references/reasoning-rendering.md`.

- 2026-08-21 | LM Studio returned normal answer text while Nexus showed no
  Thinking block because the adapter recognized only `reasoning_content`, not
  the provider's newer `reasoning` alias. | Added the missing-thinking symptom
  and documented that reasoning field names vary across provider versions and
  models. | Files: `references/symptoms.md`, `references/reasoning-rendering.md`.

- 2026-08-15 | Researching adaptive Ollama context exposed a missing diagnostic:
  local model metadata can report a native/fallback window instead of the runtime
  allocation, causing both the context badge and compaction gate to fail; tuning
  variables may also belong to a shared server rather than the request. | Added a
  symptom row and a runtime-context/source-of-truth plus server-ownership section.
  | Files: `references/symptoms.md`, `references/local-providers.md`.

- 2026-08-14 | improve-skill pass. The skill was a single prose file: correct
  content, but nothing to execute, no progressive disclosure, and no check. |
  Restructured into a router plus four protocols and six references; added
  `scripts/check_stream_error_wiring.py` and wired it into the verify and debug
  protocols; re-verified every factual claim against the source tree and dropped
  or rephrased the ones that no longer held. | Files: the whole skill.

- 2026-08-27 | Grading Groq models exposed that GroqAdapter built requests from
  `prompt + systemPrompt` only and never read `options.conversationHistory` —
  every tool continuation was sent with no history, so any tool-using chat on
  Groq went silently blank after the first call (eval: 5% pass). Also
  `listModels()` hard-forced supportsThinking:false over the registry, and
  `getCapabilities()` claimed a stale 128k window. | Added `resolveMessages()`
  (OpenRouter's pattern: prefer conversationHistory, re-add the stripped system
  prompt) to both paths, dropped the thinking override, corrected capabilities;
  post-fix eval 97% (gpt-oss-120b) / 100% (qwen3.6-27b). Added the symptom row
  to `references/symptoms.md`. | Files: `src/services/llm/adapters/groq/GroqAdapter.ts`,
  `references/symptoms.md`.

- 2026-09-08 | A new reasoning model rejected normal sampling settings; request-body regression tests and live completion, streaming tool calls, and rejected-model checks exercised the documented workflow. Subscription live verification was blocked by stale credentials. | No procedure change.

- 2026-09-08 | Live generation and multipart reference-image edits passed for both new image models. | No procedure change.

- 2026-10-07 | Implemented a generic Chat Completions driver and exercised buffered generation, streaming, errors, cancellation, and tool-result continuation against Ollama plus the real Nexus loop in Obsidian. Existing verification protocol covered the failure classes found; no procedure change.

- 2026-10-08 | Malformed tool JSON recovery could not establish why the provider stopped because streaming collapsed its stop reason and the shared processor discarded normalized finish reasons. | Added response-diagnostic guidance and a symptom row: retain raw metadata, normalized completion reasons, each tool-round boundary, and received metadata before a later stream error. Live Anthropic verification was unavailable without credentials. | Files: `references/symptoms.md`, `references/streaming-contract.md`.

- 2026-10-08 | User feedback identified output and manual-thinking defaults that could truncate high-effort responses despite the selected model's larger allowance. | Documented inspecting both limits: required output caps should use the model allowance, optional caps should stay omitted, and elevated manual budgets should fit the effective cap. | File: `references/streaming-contract.md`.
- 2026-10-08 | Adding a model with typed thinking/text content exposed that parsing reasoning alone is insufficient: stored history and tool continuation must replay the full assistant content, and model-specific gateway builders need the model passed at every factory call. | Existing routing and preservation guidance covered the fix; no procedure change. | Files: Mistral and Requesty adapters, context builder/factory, provider message builder and tool continuation service; regression tests cover actual continuation and stored-history replay.
- 2026-10-08 | Independent release review found a reasoning toggle that relied on omission despite the provider enabling reasoning by default, cached responses that ignored effective reasoning settings, and stored tool history that inferred response boundaries from identical content. | Fixed explicit disable/request-cache behavior and recorded response boundaries for accurate replay. Existing guidance covered these contracts; no procedure change. | Files: Anthropic/Mistral/Requesty adapters, runtime reducer, context builder and regressions.

- 2026-10-09 | Thinking disclosure jitter after combining tool-round reasoning came from per-response auto-collapse and redraws inferring a different state; queued native toggle events also let tokens overwrite manual clicks. | Updated reasoning-rendering and symptom guidance to distinguish turn completion, reuse the disclosure, and capture reader choice before updates. | Files: references/reasoning-rendering.md, references/symptoms.md.

- 2026-10-09 | The cost counter only settled at turn completion and reused a single response usage snapshot; usage classes and native search fees exposed additional gaps. | Added streaming-contract guidance for cumulative snapshots versus response sums, separate context occupancy, and provider-specific token classes. Tests cover interim usage and usage surviving a later error. Live hosted-provider checks are unavailable without credentials.

- 2026-10-09 | Native web search requires server tool events to stay separate from client tool calls, citations to survive streaming, and full Anthropic response blocks to survive continuation and stored history. | Recorded explicit response boundaries rather than inferring them from visible text; bypassed local answer caching for search-enabled requests. Regression tests exercise the provider request and continuation paths. Existing preservation guidance applies; no protocol change.

## 2026-10-09 — Context handoff boundaries
- Observation: full compaction needs to exclude the old transcript while admitting future messages; retry slicing can remove its marker and restore oversized history.
- Change: documented prepare/commit and real-budget/boundary regression coverage in references/chat-plumbing.md.

## 2026-10-09 — Adversarial handoff follow-up
- Observation: green first-compaction tests missed boundary loss on frontier merge, backwards compaction after a handoff, and stale provider replay metadata during cross-provider retry.
- Change: added repeated-compaction and replay-replacement checks to references/chat-plumbing.md; regressions exercise actual metadata, filtering, and provider message construction.

- 2026-10-10 | Investigated an iOS Anthropic 401: the buffered transport forwards the configured API-key header, and secure key storage is opt-in and device-local. Credential origin and the full device error remain unconfirmed. | No procedure change; do not record a suspected credential problem as a confirmed adapter defect.

- 2026-10-10 | Follow-up iOS report ruled out relying on a synced key: a newly entered key was rejected while desktop worked. Investigation found validation trims the key but outer autosave could restore raw input, and closing the provider dialog could drop pending edits. | Trace credentials through validation and the final getConfig/save boundary; the exact on-device cause still requires a retest.

- 2026-10-10 | User confirmed authentication works after replacing the key correctly; tiny mobile input likely contributed to appending credentials. | No Anthropic transport change. Independent, reproduced modal-save and failed-turn UI defects were fixed at their owning layers.

- 2026-10-13 | Anthropic argument deltas overwrote provider IDs with synthetic IDs, while native response replay retained the originals; tool continuations then paired different IDs. An old characterization test explicitly pinned the defect. | Added symptom guidance; regressions cross real SSE parsing, orchestration and request construction with web search on/off. Live Opus 5.5 then exposed the original user prompt moving between recursive rounds, orphaning delayed native web-search results. Appending to the actual prior request fixed both live tool-loop variants.

- 2026-10-13: An Anthropic continuation failed with an empty Node connection AggregateError after successful generation. Added the separate transport symptom and conservative retry boundary to `references/symptoms.md`; real loopback coverage proves two connection attempts deliver one POST, with abort and post-connect exclusions covered separately.

- 2026-10-13 follow-up | Cross-provider audit reproduced the recursive prompt-order bug in stateless continuation branches: the legacy accumulator excludes the current user turn. Preserve the actual request prefix before appending each tool round. Regression checks cover Google signatures, Codex flat call/output pairs, typed Mistral content and local formats; Google and OpenRouter live sequential-tool checks passed. Numeric enum values are rejected by Gemini tool schemas, so the synthetic smoke tool uses an integer field with a description.

- 2026-10-13: Live tool smoke exposed JSON Schema keywords sent through Google's restricted parameters field. Existing live-path verification caught it; no skill change needed.

- 2026-10-24 | Compaction sent stored message id/timestamp/conversationId fields directly to Anthropic, causing HTTP 400. Added the symptom and envelope allowlist guidance; regression preserves native content blocks. Real API checks cover non-streaming, metadata-bearing streaming and a rejected stream request.

- 2026-10-24 follow-up | User requested live cross-provider verification. Real ContextPreservationService → StreamingOrchestrator → adapter comparisons succeeded for direct OpenAI/Gemini, corrected Anthropic and OpenRouter Claude/GPT/Gemini routes. Restoring the old envelope reproduced Anthropic HTTP 400. The repository OpenRouter key returned 401 while the saved plugin key worked; do not infer schema rejection from authentication failures or assume repo and app credentials match. No additional production fix was justified by this evidence.


## 2026-10-24 — Conversation-derived compaction continuity

- Observation: a native createState call is unnecessary for drafting and excludes models without function calling. Restoring a static model also dropped its known output allowance because the static and runtime field names differ.
- Change: documented plain-JSON drafting followed by one host state write, state-first schema budgeting, repeated/replay checks, and the two output-limit field names in references/chat-plumbing.md.


## 2026-10-24 — User requested original goal/memory lead-up

- Observation: a generated saved state did not satisfy the user's desire to see the sequence of prior goal/memory entries.
- Change: documented a separate bounded session timeline, state-first budget ordering, nested command status, and handoff/reload preservation in references/chat-plumbing.md.


## 2026-10-24 — Explicit conversation recovery after compaction

- User requested an instruction to search earlier conversation and a preloaded recovery tool. Recovery search now takes priority over optional trace/schema extras after the saved state and recent turns. Small contexts can receive catalog-derived essential recovery arguments; do not invent tool signatures or claim an unindexed/empty search recovered evidence.

## 2026-10-30 — Blank red error panel with Gemini on iOS (#429)

- Observation: the symptom table had no row for a visible-but-empty error. The provider error was surfaced correctly, but `.chat-error` painted `--text-error` on `--background-modifier-error`, which Obsidian defines as the same red. The skill's "blank = swallowed stream" framing pointed at the adapter first, when the fault was in CSS.
- Change: added a symptoms.md row for the red-on-red error box, the shared overload retry, and where the readable vs technical error text lives.
- Lesson: rewording `message` for people silently broke LM Studio's draft-model fallback, which regex-matched `err.message`; only a status-coded fixture exposed it. The symptoms row now says to match on `technicalMessage`.

- 2026-11-05 | A key missing a scope reported `Request failed, status 401`: bare `requestUrl` throws on non-2xx and drops the body, while Jest's mock returns the failure, so every `status !== 200` branch looked covered and never ran. | Added `ProviderHttpClient.requestOk`, permission detection in `ProviderErrorMessages.ts`, a symptom row, and a test failing on a bare call in the guarded paths. | Files: `references/symptoms.md`, this log.

- 2026-11-10 | Gemini 4 sibling required extending exact-model request guards; existing model-update routing protocol identified every guard. No adapter skill procedure change.

- 2026-11-18: A newly listed Google family member would fall through exact model-id checks to an invalid legacy thinking budget. Encoded its contract in ModelSpec and tested both request paths; existing skill protocols already direct this check, no procedure change.

- 2026-11-20: The speech adapter wrapped an already formatted WAV in a second header. Added the response-format check and regression approach to `references/symptoms.md`.

## 2026-11-23 — Antigravity ACP tool isolation

Probed the official Linux CLI 1.5.15 in a disposable profile with a local Gemini-compatible fixture. Session-supplied MCP yielded callable `getTools` and `useTools`, but the attempted `_meta.agy` tool filters left file, shell, web, and subagent tools in the model declarations. A custom agent with `excludeDefaultComponents: true`, `inheritCustomizations: false` and `inheritMcp: false`, launched with `--include-default-customizations=false` and the loopback IDE MCP bridge, completed both fixture calls and advertised no external tools beyond those two. `list_resources`, `read_resource`, and `manage_task` remained. Added the comparison and tool-declaration check to `references/cli-providers.md`.

- 2026-12-08: Image model update exercised the existing procedure. No procedure change; image-specific live findings recorded in nexus-model-updates.

- 2026-12-08 follow-up: Verified image Interactions transport and every ordered image output through the real public image tool. Image-specific findings recorded in nexus-model-updates; no text-stream procedure change.

- 2026-12-11: OpenRouter source-video edit work. Existing procedure was sufficient; no procedural change. Paid calls remain excluded. The owner later authorized one-vault synthetic in-app verification; mocked checks alone do not establish provider or in-app behavior.

- 2026-12-11: Owner-reported source-edit rejection showed a dry-run pass was being read as provider acceptance. Added recorded-discovery task-control/body tests, refusal auditing and accepted keys/kinds evidence. Testing mock-honesty reference now distinguishes discovery, validation and acceptance. No paid/live model verification authorized; in-app dry runs remain local.
