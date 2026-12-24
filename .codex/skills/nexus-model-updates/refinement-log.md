# Refinement log

- 2026-09-30 | GPT-6.1 Sol was verified on the API, Codex, OpenRouter, and Requesty. The Codex credential failure followed the existing twin-verification guidance. | No skill procedure change. | Files: none.

Append-only record of changes made by `protocols/self-refine.md`. Newest on top.

<!-- YYYY-MM-DD | observation | change made | file(s) touched -->

- 2026-09-28 | Sonnet 5.5 was listed by Anthropic, OpenRouter, and Requesty. The first Claude Code probe failed on an expired login; after reauthentication it returned text. This credential failure is already covered by the existing twin-verification guidance. | No skill procedure change. | Files: none.

- 2026-08-14 | Dogfooded the skill fixing the four defects its own validator
  found. Four gaps surfaced. (a) `change-default.md` assumed the job was always
  "move a provider default"; repairing one drifted declaration would have been
  led into changing the registry export, which was already correct. (b) It said
  to update every test mentioning the old id — in practice most hits were
  fixtures that merely used the id and rewriting them would have been pure churn.
  (c) Nothing said a *fallback* registry's display names must describe the slug
  they carry, which was the actual shape of the Copilot rot: current names over
  old slugs. (d) A half-wired existing provider had no entry point; only the
  validator warning pointed anywhere. Separately, the first pass at the Copilot
  default fixed the dangling reference by picking an even older id — the skill
  had no guidance that "resolves" and "current" are two defects. | Added a "Which
  steps apply" branch and a "Choosing the incoming model" section to
  `change-default.md`, split step 6's grep results into assertions vs fixtures,
  added the name-must-match-slug rule to the fallback section of
  `registry-anatomy.md`, and widened `add-provider-registry.md` to cover
  repairing a half-wired provider. | Files: `protocols/change-default.md`,
  `protocols/add-provider-registry.md`, `references/registry-anatomy.md`.

- 2026-08-14 | improve-skill pass. The skill was one prose file with no
  progressive disclosure and no check, and — worst for a skill whose subject is a
  list of models — it carried model ids, prices, context windows, a YAML config
  to copy and a table of pass-rate baselines, all of which had already rotted.
  Its stated smoke-test token budget was wrong, its provider coverage was
  incomplete, and it hardcoded one machine's filesystem path. | Rewrote as a
  router plus four procedure protocols and three references; added
  `scripts/check_model_registry.py`, which discovers every provider, registry and
  id from the tree and checks entry shape, provider/directory agreement,
  unreachable duplicate ids, defaults pointing at nothing, adapter literals that
  drifted from the registry, half-wired aggregators and the shipped settings
  default; deleted every model id, price and baseline; re-verified every
  remaining claim against source and handed eval-harness content to
  `nexus-model-eval`. | Files: the whole skill.

- 2026-08-27 | Adding `z-ai/glm-5.3-flash` and `qwen/qwen3.8-flash` to the
  OpenRouter registry, the Qwen smoke run failed with an opaque
  `generation failed: Provider returned error` that looked like a bad id but was
  a 429 from Alibaba's saturated shared pool (the model had launched the day
  before); a direct curl exposed the error body and a retry with backoff
  passed. | Added a third impostor — upstream saturation on a just-launched
  gateway model, diagnose via direct curl, retry with backoff — and reworded
  verify-model's anti-pattern to not hardcode the impostor count. | Files:
  `references/smoke-harness.md`, `protocols/verify-model.md`.

- 2026-08-27 | Commenting out the Qwen3.8 Flash entry (held back for upstream
  reliability, per the user) made the gate report a phantom entry missing every
  field: the brace walker counted braces inside `//` comments. | Added
  `mask_line_comments()` in `check_model_registry.py` — blanks line comments
  (outside quotes) with spaces before parsing, preserving offsets so line
  numbers stay true. Commented-out entries are now a legitimate registry
  state. | Files: `scripts/check_model_registry.py`.
- 2026-08-27 | The anthropic API registry gained the Claude 5 family while the
  anthropic-claude-code twin sat at Sonnet 4.6 — nothing in the protocol pairs
  the two registries, so an API-side update leaves the CLI twin stale until a
  user notices missing models in the picker. Same exposure for
  openai / openai-codex. | Added step 6 ("Update the CLI twin registry") to
  add-model.md: a pairing table (API registry ↔ CLI twin ↔ the twin's own
  verification command) and the rule that touching either side means deciding,
  per model, whether the other side gets it too — verified through the twin's
  transport, cost 0 on the CLI side. | Files: `protocols/add-model.md`.
- 2026-09-02 | Adding Claude Fable 5.1: both gateway catalogs were
  egress-blocked from the remote session, and the Requesty registry's own
  header ("dashed upstream slugs") plus every Claude sibling pointed at
  `claude-fable-5-1`, while Requesty's listing (supplied by the user as a
  screenshot) publishes `anthropic/claude-fable-5.1`. A sibling's separator
  would have produced a confidently spelled 404. | Added two lookup rows to
  registry-anatomy: a sibling's separator is not evidence, and an unreachable
  catalog means asking the user for the listing page rather than stopping. |
  Files: `references/registry-anatomy.md`.
- 2026-09-02 | OpenRouter had split image generation onto a dedicated Image API
  ten weeks earlier and three of seven shipped image models were dead (the
  default's preview id retired; FLUX 404 on chat completions). Nothing in this
  skill covered image models: they live in adapter-local catalogs the gate
  cannot see, their enum is embedded in the committed tool catalogs, and the
  provider's own listing was wrong twice (a resolution advertised then rejected;
  a listed id with an empty endpoints array). | Added `protocols/add-image-model.md`
  — transport choice, the two catalog commands, copy-the-endpoint-parameters
  rule, catalog regeneration, and a mandatory live call with a mundane prompt —
  and a workflow row pointing at it. | Files: `protocols/add-image-model.md`,
  `SKILL.md`.
- 2026-09-02 | Live calls through the rewritten Gemini and OpenAI adapters found
  two silent overcharges the docs never state: Google accepts `imageSize:
  "512px"` and renders a 1K image (the enum is `"512"`), and OpenAI with no
  `size` chose 1536x1024 at `high` for gpt-image-1-mini, five times list.
  gpt-image-2 also rejects any dimension not divisible by 16. | Added three
  guideline bullets to `protocols/add-image-model.md`: read the wire enum and
  compare token counts across spellings, never let a token-priced provider pick
  size/quality, and the divisible-by-16 rule. | Files:
  `protocols/add-image-model.md`.

- 2026-09-08 | The paired subscription registry was described as CLI-backed, but its adapter uses OAuth HTTP; an old CLI rejected the requested model while the adapter independently failed on expired credentials. | Clarified transport-specific twin verification in protocols/add-model.md.

- 2026-09-08 | Live generation and reference-image edits returned distinct text and image input token counts. | Added modality-specific input pricing guidance to protocols/add-image-model.md; measured output-token prices for the new catalog entries. The full provider-wiring suite also caught first-entry fallback drift; documented preserving catalog order when defaults are unchanged.

- 2026-09-17 | Gemini 3.8 Live shipped as a `bidiGenerateContent`-only id: `generateContent` returns HTTP 400, so it cannot live in `GoogleModels.ts` or pass the smoke lane. Realtime voice models have their own catalog (`src/services/llm/types/RealtimeVoiceTypes.ts`, WebSocket session in `src/services/realtimeVoice/`) that this skill never mentioned, and the Extended Thinking variant closes the socket (1007) unless `thinkingConfig.thinkingLevel` (low/medium/high, not minimal) is in `setup`, while the base model closes it if the field is present. | Added `protocols/add-realtime-voice-model.md` (catalog location and ordering, the 1007-at-setup failure mode, `thinkingLevelFloor`, and the shipped-session smoke lane `tests/debug/realtime-voice-google-live-smoke.test.ts`) plus a workflow row in SKILL.md. | Files: `protocols/add-realtime-voice-model.md`, `SKILL.md`.

- 2026-09-18 | Told the user Gemini 3.8 Flash did not exist because the registry topped out at 3.7 — the registry is a snapshot and the protocol already says to source from the provider, but nothing said what to run. Google's `/v1beta/models` listing showed `gemini-3.8-flash` immediately (plus context window and max output); OpenRouter's `api/v1/models` gave the gateway price including `input_cache_read`. | Added `references/provider-listings.md` with the two listing commands and what each field maps to, and a step-1 bullet in `protocols/add-model.md` that the registry's absence is not evidence of the provider's absence. | Files: `protocols/add-model.md`, `references/provider-listings.md`.

- 2026-09-22 | Added Claude Opus 5.5 to the Anthropic registry and the Claude Code twin, and skipped OpenRouter because the OpenRouter registry here did not carry Opus 5. The user pointed out OpenRouter already served `anthropic/claude-opus-5.5`, and its listing confirmed the $0.20 cache-read rate, which departs from the 0.1× structure. Same failure as the 2026-09-18 entry, with the registry-as-snapshot mistake applied to gateways instead of the vendor. | Added a step-1 bullet in `protocols/add-model.md`: run the gateway listing on every vendor release, whatever the gateway registry holds for the predecessor. | Files: `protocols/add-model.md`.

- 2026-09-22 | Adding GPT-6 Sol and Luna: the OpenAI and Codex adapters dropped `temperature`/`top_p` for `model !== 'gpt-6-astra'` only, and a live probe showed Sol and Luna reject both with a 400 too. Step 5's routing grep only matched `includes`/`startsWith`, so it could not have found an exact-id guard, and it used `rg`, which is not installed on every dev machine. | Widened the step-5 pattern to exact-id equality and regex tests and switched it to `grep -E`. At the user's request the guard became a typed `ModelSpec.supportsSamplingParams` flag rather than a family predicate. Probing every registry model live showed 11 OpenAI and 6 Anthropic models reject sampling, including the OpenAI default `gpt-5.6-sol`, and none of them had been caught because the smoke lane never sent a temperature. The smoke lane now sends one by default. | Documented the field in `references/registry-anatomy.md` and in step 5 of `protocols/add-model.md`. | Files: `protocols/add-model.md`, `references/registry-anatomy.md`.

- 2026-09-25 | A working-tree entry for OpenRouter's
  `~deepseek/deepseek-flash-latest` recorded $0.10/$0.50 per 1M from a
  2026-09-23 snapshot of the listing; re-reading the listing at verification
  time on 2026-09-25 showed $0.04/$0.49. No skill gap: the protocol already
  makes the listing the authority, so the fix was the protocol working. Logged
  as evidence that a snapshot read in an earlier session must be re-read when
  the entry is actually written, not reused. | No skill-file change; corrected
  the registry entry and its unit expectation. | Files:
  `src/services/llm/adapters/openrouter/OpenRouterModels.ts`,
  `tests/unit/ModelRegistry.test.ts`.

- 2026-10-07 | Reviewing the DeepSeek alias PR found its listing prices had changed and its refinement entry existed only in a generated mirror. Re-read the live gateway listing, refreshed both aliases and test expectations, and moved the original log entry into the canonical skill source before syncing mirrors. Existing procedures covered both issues; no protocol change. | Files: `src/services/llm/adapters/openrouter/OpenRouterModels.ts`, `tests/unit/ModelRegistry.test.ts`, this refinement log and generated mirrors.

- 2026-10-08 | Adding Claude Haiku 5.5 required separate checks of catalog metadata, adaptive-thinking routing, effort-level mapping, and sampling restrictions. The model's 1M context and 128K output fit the registry, but its prompt-length price tiers cannot be represented by the current single-rate `ModelSpec`; the entry records the published rate for prompts up to 100K. The local Claude Code CLI was logged out and no API keys were available, so live smoke remains unverified. | No protocol change: `add-model.md` already calls for checking adapter routing and the subscription twin separately. | Files: `src/services/llm/adapters/anthropic/AnthropicModels.ts`, `src/services/llm/adapters/anthropic-claude-code/AnthropicClaudeCodeModels.ts`, `src/services/llm/adapters/openrouter/OpenRouterModels.ts`, `tests/unit/ModelRegistry.test.ts`.
- 2026-10-08 | A new preview model's direct and gateway catalogs did not publish a separate output ceiling. Required `ModelSpec.maxTokens` encouraged copying another gateway's ceiling or guessing a cap. | Made the field optional and documented omission with a source comment; registry gates permit unknown output limits. Confirmed model listings and current promotional prices, but authenticated smoke was unavailable without keys. | Files: `src/services/llm/adapters/modelTypes.ts`, `src/services/StaticModelsService.ts`, `protocols/add-model.md`, `references/registry-anatomy.md`, `scripts/check_model_registry.py`.
- 2026-10-08 | Independent release review reproduced fivefold undercounting above a newly added model's prompt-length threshold. | Added generic `promptPricingTiers` metadata and calculator selection using gross prompt tokens, including cache reads/writes; documented the field and boundary-test requirement. The earlier base-rate-only limitation is now resolved for the direct provider. | Files: `references/registry-anatomy.md`, model types, provider catalog and cost calculators.
- 2026-10-08 | User requested recent models at the top of every picker. Catalog order was alphabetical for one gateway and also fed first-model defaults, so reordering the catalog could silently change selections. | Added provider-sourced `releaseDate` metadata and documented immutable sorting at UI boundaries, with stable undated fallbacks. | Files: `references/registry-anatomy.md`, `protocols/add-model.md`, model catalogs, shared picker sorting and regressions.

- 2026-10-09 | Cost audit found a model cache-read rate still using the usual discount ratio despite a published exception. | Corrected the existing model price from the provider table and updated the regression expectation; no workflow change. | Files: AnthropicModels.ts, LLMCostCalculator.cacheRates.test.ts.

- 2026-10-13: Authenticated model metadata can expose a lower output ceiling than streaming documentation. Used the keyed listing and kept transport-specific caps separate; no protocol change needed.

- 2026-10-14 | Updating the image and video catalogs, the skill had no route for video models: they live in a single static `VIDEO_MODELS` array in `src/services/llm/types/VideoTypes.ts` that the gate does not see. Several problems in that file were only visible in the provider's listing: Veo routes declared `1:1`, which no Veo route accepts; the OpenRouter adapter sent `4k` to a case-sensitive `4K` enum; and Google's Veo 3.1 previews shut down on 2026-10-22 with an Interactions-API-only successor. Gemini image docs now show only Interactions samples while the adapter calls `generateContent`, and there was no Google key available to check `supportedGenerationMethods`. | Added `protocols/add-video-model.md` and a SKILL.md workflow row, plus a guideline in `add-image-model.md` to confirm `generateContent` before adding a Gemini image id. | Files: `SKILL.md`, `protocols/add-video-model.md`, `protocols/add-image-model.md`.

- 2026-10-14 | Replacing the Google Veo 3.1 previews with Gemini Omni Flash and removing shut-down image ids. The keyed Google listing reported `gemini-omni-1.1-flash` with `generateContent` although it is served by the Interactions API, and still listed the Veo and Nano Banana preview ids past or near their shutdown dates, so neither the listing's methods nor its presence settles transport or retirement. Removing ids also needed somewhere to send saved settings and tool calls that still name them. A paid run (one 3 s 360p Omni clip, one OpenAI and one Gemini image) passed through the shipped adapters. | Rewrote `add-video-model.md` step 1 for the Interactions transport, added the listing caveat, and a "retiring a model" step to both media protocols pointing at `RetiredMediaModels.ts`. | Files: `protocols/add-video-model.md`, `protocols/add-image-model.md`, this log.

- 2026-11-05 | Adding a two-model image release with same-rate pricing, new request fields and non-raster output. Per-image tokens had tripled despite identical rates; the guide's frame limit and the API reference's disagreed and only the endpoint's 400 settled it; a 400 listed fewer quality values than the endpoint accepts; and a real SVG run outlasted `BaseImageAdapter`'s fixed deadline, which the adapter's request timeout does not control. The gateway key was rejected with a 401, so gateway entries stayed unverified, and a throwaway live test that only logs results reported "passed" for those failed calls. | Added three patterns to `protocols/add-image-model.md`; made the deadline overridable with `getGenerationTimeoutMs`. | Files: `protocols/add-image-model.md`, this log.

- 2026-11-05 | The owner asked how a model learns these quirks. Tracing it showed the discovery line came from a second static description on the lazy registration, so a sentence added to the tool never reached an agent, every setup read rules for providers it had no key for, and a settings change removed `generateImage` for OpenAI-only setups. | Moved capabilities onto the catalogs behind `imageModelCapabilities.ts`, built the description and schema per configured provider, and added a pattern to `protocols/add-image-model.md`. | Files: `protocols/add-image-model.md`, this log.

- 2026-11-05 | Finishing the media schemas: every shared ratio list was wrong for some model (Gemini 3 Pro and all GPT image models reject live what the tool offered), `numberOfImages` promised images no adapter made, and video text named models regardless of keys. | Per-model `aspectRatios`, generated `generateVideo` and `executePrompts` schemas, and catalog fields for audio and negative-prompt behaviour; documented in both media protocols. | Files: `protocols/add-image-model.md`, `protocols/add-video-model.md`, this log.

- 2026-11-05 | Making `generateAudio` follow configured providers exposed a catalog error that nothing had caught: `tts-1` and `tts-1-hd` declared four voices their API rejects, found only by sending every declared voice. A wrong output extension also failed after synthesis was paid for, and ElevenLabs keys changing in Apps fired no event. | Corrected the voices, added a pre-synthesis check and an Apps change event, and added a speech note to `references/consumers.md`. | Files: `references/consumers.md`, this log.

- 2026-11-05 | An all-provider audit found models shipped past or near shutdown, one expiring the same day, and ElevenLabs music and SFX sending no `model_id` and so running on deprecated API defaults. Nothing pointed at OpenRouter's `expiration_date`, and a source regex wrongly reported a shipped model as missing. OpenAI's TTS retirement could not be a removal because its replacement is a different API. | Added "Checking for shutdowns" to `references/provider-listings.md`; extended `RetiredMediaModels.ts` to speech and realtime. | Files: `references/provider-listings.md`, this log.

- 2026-11-05 | Adding Hailuo 3 hit the case `add-video-model.md` step 3 predicted: a 2K-only model needs a union change. The protocol held up; the change was `'2k'` in `VideoResolution` plus the adapter's case mapping. The video smoke test hardcodes its model, so proving three new ids meant generating temporary copies of the file. | No protocol change. A model override for that test would be the next useful improvement. | Files: this log.

- 2026-11-05 | Generic music and SFX on `generateAudio`. Live runs corrected three assumptions that mocks accepted: a schema promising exact lengths (Eleven music asked for 4s made 6, Lyria 3.5 asked for 25s made 61), Lyria section markers reported as lyrics, and an intermittent 200 with no audio from OpenRouter. Also found that OpenRouter refuses audio without `stream: true`. | Documented the catalog and its measuring rule in `references/consumers.md`. | Files: `references/consumers.md`, this log.

- 2026-11-10 | Provider listing succeeded while generation was blocked by depleted prepaid credits; subscription verification hit a weekly usage limit. Added guidance to separate listing evidence from billing/entitlement-blocked live calls. Files: references/smoke-harness.md.

- 2026-11-18: Speech model catalogs are outside the chat registry checker. Clarified the unscoped structural gate and dedicated speech/session proof in protocols/verify-model.md; no chat registry should be fabricated for transcription.

- 2026-11-18: Added registry-anatomy guidance for googleGeneration so new models declare supported thinking levels and separate buffered/streaming foreground limits.

- 2026-11-19: Added a provider-listed model using the existing generation declaration and request-contract tests; no skill procedure change needed.

- 2026-11-20: Verified the published Gemini audio shutdown dates and exercised the saved-selection migration. The existing billing guidance covered the rejected provider probes. No procedure change.

- 2026-12-04 | Retirement sweep through January 2027. Every OpenAI chat id retiring was already gone from the catalogs, so a catalog-only search found nothing while saved settings would still fail; `git log -S` on the adapters found the shipped ids. Requesty's listing carries a `retires` field and OpenAI's `/v1/models` a `shutdown_date`, neither of which this skill named. OpenAI's TTS successor is a Realtime model, so the speech entries were marked `deprecated` rather than mapped. | Added both listing fields, the history check and the different-API rule to `references/provider-listings.md`. | Files: `references/provider-listings.md`, this log.

- 2026-12-04 | OpenAI TTS follow-up. The `deprecated` stopgap was unnecessary: live voice already minted Realtime client secrets and opened the WebSocket, so a read-aloud adapter on gpt-realtime-2.1-mini reused it and the old ids were mapped. The Realtime voice list lacks fable, nova and onyx. | Rewrote the different-API rule in `references/provider-listings.md` to look for an existing path first and to map missing voices. | Files: `references/provider-listings.md`, this log.

- 2026-12-07 — Retirement/read-aloud release validation used the existing locked pnpm, schema, structural, full-test and Electron verification guidance. No procedural change needed.

- 2026-12-08: Live image calls exposed image-only upsampling requirements and SVG responses without previews or image-token usage. Added request and parsing guidance to protocols/add-image-model.md; withheld masked editing after generic live rejections.

- 2026-12-08 follow-up: Opaque PNG mask probes succeeded while genuinely transparent bases reproduced the generic rejection. Provider output also shifted unmasked pixels, requiring client compositing verified with an independent decoder. Raster decomposition returned three images in one interaction. Added opaque-input, exact-preservation and ordered-output guidance; supersedes the earlier deferred-mask checkpoint.

- 2026-12-08: OpenRouter refresh exposed per-model background subsets, quality-dependent prices, and a video parser that dropped a supported low-resolution tier. Clarified checking accepted modes, using returned usage.cost for the bill, tracing resolution unions through schema and parser, and regenerating dynamic video schemas; updated the extracted image catalog location. Files: protocols/add-image-model.md, protocols/add-video-model.md.

- 2026-12-10: Realtime retirement audit confirmed the GA transport and read-aloud migration were already shipped, while saved voice selections and a hardcoded input-transcription sidecar still needed updates. Checked current provider deprecation and session schemas, proved the migration/request tests failed before the fix, then passed the touched catalog, session and restore suites. The shipped session's client-secret body was accepted by the real API using the configured provider, after a fake-key rejection check; no microphone or full audio turn was used. Existing procedure was sufficient; no protocol change.

- 2026-12-11 | The model index lagged the provider's individual model page. Confirmed the ID in the authenticated listing and checked each gateway. Existing provider-listings procedure was sufficient. No procedure change.

- 2026-12-23 | Catalog sweep. The shipped Live lane exposed an unclamped `xhigh` that closed Gemini 3.8 Live Extended Thinking with 1007; the lane's default sweep stops at `high`, so only a pinned run found it. GPT-Live and Gemini duplex ids passed token/listing checks but were refused on the socket. The chat smoke lane's 64-token cap can be used up by thinking on Gemini Helium and look like an empty reply; `MODEL_SMOKE_MAX_TOKENS=2000` separates the two. `claude -p` uses ANTHROPIC_API_KEY when it is set, so unset it to prove subscription access. | Added the Live ceiling, the optional-thinking case and the token-is-not-proof rule to `protocols/add-realtime-voice-model.md`; smoke-lane and CLI notes to `references/smoke-harness.md`. | Files: those two, this log.

- 2026-12-23 follow-up | Moved the Anthropic, Claude Code and Google Live defaults. Mock tool-use grades were level for old and new Haiku. Every multi-exchange scenario failed on direct Anthropic for both, because `tests/eval/EvalRunner.ts` replays earlier tool turns with the OpenAI `tool` role; the turn-history lane covers the app's own path. | No procedure change; the harness fix belongs to `nexus-eval-harness`. | Files: this log.
