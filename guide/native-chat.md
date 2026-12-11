# Native Chat

Nexus includes a full chat interface inside Obsidian — no need to switch to an external app.

---

## Getting Started

1. Configure a provider in **Settings &rarr; Nexus &rarr; Providers**
2. Open chat via the ribbon icon or command palette (**Nexus: Open Nexus Chat**)
3. Start typing — responses stream in real time

For voice and generated-media defaults, also review **Settings &rarr; Nexus &rarr; Defaults**.

The conversation-list, live-voice and chat-settings controls share the rounded
shape of the dictate/send button, with larger touch targets on mobile.

---

## Suggesters

Type special characters to trigger context-aware suggestions:

| Trigger | What It Does |
|---------|--------------|
| `/` | Tool hints — browse and insert available tools |
| `@` | Custom prompts — invoke saved prompts |
| `[[` | Note links — reference vault notes inline |
| `#` | Workspace data — pull in workspace context |

---

## Tool Calls

![The launch plan opened by Nexus beside the actual follow-up request in sidebar chat](../media/screenshots/agent-opened-plan.png)

This released Nexus 5.21.1 capture uses fictional meeting notes and a real
Anthropic response. [Watch the full 36-second workflow](../media/demos/nexus-chat-workflow.mp4)
to see the source note, prompt and streamed reply, then follow-up chat requests
that open the saved plan, open the board and complete QA. Typing is accelerated
and waits are shortened. [Capture and verification details](visual-tour.md).

When the AI uses tools during a conversation, you see them as collapsible panels with live streaming results. Each tool call shows the agent, tool name, parameters, and output.

If a model sends malformed tool arguments, Nexus returns an error that lets it correct that call and continue. Calls that already succeeded are not repeated.

After 25 tool calls, Nexus pauses and offers **Continue** or **Stop**. Continue allows the run to carry on; Stop ends it while keeping the work completed so far.

## Thinking and model selection

Reasoning shared by the model appears in one collapsible accordion per reply, including reasoning between tool calls. The header types rotating words with a pulsing icon and silver sweep while the response is being generated, including during tool use. When the response finishes, it becomes **Reasoning** with a brain icon. Tool activity stays in the status bar.

In chat settings or **Settings &rarr; Nexus &rarr; Defaults**, the **Thinking** dropdown appears when the model supports thinking. It offers **Off** plus the levels that model distinguishes, from **Low**, **Medium**, **High**, **Extra high** and **Max**. Nexus maps these choices to the effort levels the provider accepts; some models support only one enabled level. **Creativity** (temperature) is disabled for models that set their own.

Model lists put models with newer published dates first. Your saved model and provider defaults stay selected. Custom or undated models retain their existing order.

Thinking shares the provider's output allowance with the visible answer. Nexus uses the model allowance where the API requires a limit, and leaves optional limits unset unless you supply one. Provider limits still apply.

The accordion starts collapsed. Click its header to expand it; your choice stays in place through updates and completion. Scrolling upward inside the reasoning pauses automatic following. Return to the bottom or press the circular down-arrow to catch up.

If a response finishes but cannot be saved, Nexus keeps it available in memory and offers **Retry save**. This retries storage without repeating the model response or its tools. Save the response before continuing that conversation or closing Obsidian.

Nexus also saves progress while a reply streams, with later checkpoints at most every two seconds. If Obsidian closes mid-reply, the saved progress is recovered as interrupted rather than treated as a finished answer. Tool calls that did not finish are removed from the recovered reply before it is sent back to a model.

Tool results larger than 256 KiB are shortened when saved and included in later conversation history, keeping their first and last 64 KiB. The active continuation receives the full result. Keep important large outputs in vault files when you need the complete content in future turns.

The **Context window** slider sets the budget Nexus uses to track and compact conversation context. It snaps to preset sizes (32K, 64K, 128K, 200K, 350K, 750K and 1M) below the model's maximum, plus the maximum itself. In Defaults, each provider/model pair remembers its own limit, and the default is the model's advertised window. In chat settings, the limit applies to that conversation only. Nexus checks the estimated prompt size before sending and compacts near the selected budget. This does not change the model's thinking effort or output allowance.

Compaction drafts a saved state from the active conversation, including tool arguments, results and failures, together with any previous compaction state. Its starting output allowance is 10% of the selected context window, capped by the model's known output limit and the space needed for instructions, recent turns and a reply. For example, a 32K window starts at about 3.2K tokens; a 4K local window starts at about 400. A smaller selected or runtime-allocated window takes precedence over the model's advertised maximum.

Nexus saves that checkpoint through `memory create-state` before advancing the context boundary. The checkpoint's restoration context, active task, file paths and next steps are included in the next system prompt and survive reopening the chat. The latest two complete exchanges normally remain in the message history; automatic compaction can include them in the checkpoint when an oversized exchange would otherwise prevent sending. The full transcript remains saved. If checkpoint generation, storage or prompt sizing fails, the old context boundary stays in place.

The compacted context also includes a recent timeline of original goal/memory entries from the conversation’s workspace and session, including native-chat tool-call contexts when no separate MCP trace was written. Up to 12 entries appear oldest to newest, with timestamps, tool names and recorded outcomes. This timeline uses at most 5% of the selected context window after reserving the saved state and recent turns; smaller windows receive fewer entries or marked previews. Goals describe intended actions, while outcomes report recorded status. An unavailable lookup is marked and can retain the last matching snapshot.

The AI is explicitly told to search earlier conversation when a detail is missing or uncertain. The `search memory` schema is prioritized after the saved state, even if it was never used before. Recovery instructions narrow to conversation results in the current session and request surrounding turns. Small windows can receive the current catalog’s recovery arguments (query, memory types, session, window and limit); additional options require discovery. Conversation search depends on the conversation index, and an empty or unavailable search must be reported rather than treated as recovered evidence.

Previously used tools are resolved against the current tool catalog. Their full schemas are preloaded in order of recent use when they fit after the state and recent turns. Remaining tools are listed for discovery when needed. This does not change tool permissions. Small local models use plain JSON to draft the checkpoint, so checkpoint creation does not require native function calling.

Switching to a smaller model applies its budget to the next send. If necessary, Nexus summarizes older context and retains the latest exchanges; the full transcript stays saved. If the prompt still exceeds the budget afterward, the send stops and your draft is restored. Switching back to a larger model does not automatically put compacted messages back into the prompt.

## Provider errors and retries

Provider failures name the service and explain whether to check your key, choose another model, wait for quota, or retry. If a provider reports overload before any reply output arrives, Nexus retries up to four times with increasing waits and shows the retry count. Stop cancels the wait. Once reply output has arrived, a failure is shown without replaying that request.

## Web search and costs

Enable **Web search** in chat settings to let supported Anthropic, OpenAI, OpenRouter, or Gemini 3+ models search when needed. Sources appear with the reply. Older direct Gemini models do not expose this option because native chat also uses Nexus tools.

The money counter updates as providers report usage during the reply, including between tool calls. Anthropic cache reads and writes use their separate rates, and Gemini's billed thinking tokens count toward output cost. OpenRouter's reported cost takes precedence when available; other charges are estimates from model pricing. Reported Anthropic and OpenAI search calls are included in the estimate. Google grounding charges and account-specific discounts are not estimated. Very small charges display with extra precision instead of rounding to zero.

---

## Voice And Media Defaults

Open **Settings &rarr; Nexus &rarr; Defaults** to configure the built-in voice and media surfaces:

- **Voice input** sets the transcription provider/model used for chat microphone input and audio ingestion
- **Read aloud** sets the speech provider/model/voice used when Nexus reads a note or selection aloud
- **Live voice** sets the realtime provider/model/voice used by the chat composer voice session
- **Video** sets the default provider/model, aspect ratio, and resolution used by `generateVideo`

The exact options depend on which providers and apps you have enabled.

---

## Live Voice

Use the live voice button in the chat composer to start a realtime voice session inside the current conversation.

- You must already have a conversation selected or created
- User and assistant transcripts are appended back into the chat thread, so the voice exchange becomes part of the conversation history
- The session uses the provider/model/voice selected under **Settings &rarr; Nexus &rarr; Defaults &rarr; Voice &rarr; Live voice**

Live voice comes in two shapes, and the model you pick decides which one you get:

| Shape | Models | How it works |
|-------|--------|--------------|
| **Native agent** | OpenAI GPT Realtime 2.1 / 2.1 mini (WebRTC), Gemini 3.8 Live, Gemini 3.8 Live Extended Thinking, Gemini 3.1 Flash Live (WebSocket) | The voice provider owns the whole conversation — it listens, thinks, and speaks |
| **Composed pipeline** | OpenAI GPT Live Transcribe, AssemblyAI Universal 3.5 Pro / 3.6 Pro / 3.6 Realtime | The provider only transcribes. Your reply comes from your normal Nexus chat model and tools, then the configured speech model speaks it |

Composed pipelines are the option to pick when you want live voice to use your actual chat model rather than whatever the voice provider hosts. For those models the voice dropdown reads *"Uses speech default"* and is disabled, since the voice comes from your speech model. Talking over a reply interrupts it — the answer you spoke over is discarded rather than spoken.

If a selected provider is not enabled and configured, Nexus shows an availability error instead of starting the session.

Saved OpenAI Realtime selections from older model families resolve to GPT
Realtime 2.1 or 2.1 mini, including the older dated and preview IDs Nexus
recognizes. You can review or change the current selection in Live voice defaults.

---

## Read Aloud

Nexus can read either the active note or the current selection aloud.

You can start it from:

- The command palette: **Read note aloud**, **Read selection aloud**, **Stop read aloud**
- The editor context menu for selected text
- The file context menu for Markdown notes

When the prompt offers **Save & read**, Nexus plays the audio and also writes a single audio file under your configured storage root and audio subfolder, then inserts a `![[...]]` embed back into the note. Whole-note embeds go at the top of the note body; selection embeds are inserted immediately after the selected text.

OpenAI read aloud uses `gpt-realtime-2.1-mini` over the Realtime API and saves WAV audio. Existing OpenAI TTS selections migrate automatically; Fable, Nova, and Onyx voices become Ballad, Marin, and Cedar. Stopping playback also cancels remaining speech generation unless you chose to save the audio.

Use **Settings &rarr; Nexus &rarr; Defaults &rarr; Voice &rarr; Read aloud** to choose the speech provider/model/voice, and **Saved audio subfolder** to choose where the generated files land.

---

## Generated Media

Native chat also exposes built-in prompt tools for media generation when compatible backends are configured:

- `generateImage` generates or edits an image and saves it in your vault. Its model list and options follow your configured providers.
- `listVoices` shows the voices a speech model takes and which is your default.
- `generateAudio` saves speech, music, or sound effects directly in your vault. Choose `type` (`speech`, `music`, or `sfx`); speech uses your Voice defaults or an explicit provider/model/voice. The available types and models depend on your configured providers.
- `generateVideo` creates MP4 files in your vault using Google or OpenRouter video models
- `checkGeneratedArtifact` resumes a timed-out media job and saves the completed output to the requested vault path

`generateVideo` can return an in-progress result when the provider keeps rendering after the tool timeout. In that case, call `checkGeneratedArtifact` with the returned job ID instead of starting over.

OpenRouter video editing accepts either a vault-relative `sourceVideoPath` on a
model supporting inline video bytes, or your own public HTTPS `sourceVideoUrl`.
Nexus never hosts your files. URL sources require desktop for a bounded, public
address download used to measure the clip; vault-file sources also work on mobile.
Use `dryRun: true` first to inspect sizes, hashes, estimated price, source timing
and framing. It makes no paid submission and writes no output; URL-only dry runs do public DNS preflight without fetching the source path. `task` defaults to `edit` with a source; `extend` adds a segment.
Optional style `referenceImages`, frame images and seeds depend on the model.
Frame anchors cannot be combined with source videos or style references.

Media submissions default to `provider.data_collection: deny` and fail if no
eligible provider accepts that policy. `allowTraining: true` explicitly relaxes
it; neither mode promises zero retention. Source and output measurements report
MP4 sample counts, measured timing and dimensions. Providers can change cadence,
duration and composition; Nexus never crops, pads, trims or resamples the result.
Local media is capped at 12 MiB per file and the JSON request at 20 MiB — Nexus
limits, because provider byte limits are not documented. Source containers must
be non-fragmented MP4; variable timing and edit lists produce explicit warnings.

### Images, masks and layers

Choose an image provider and model in your chat settings or ask for one explicitly. Reference images and masks use paths inside your vault; choose a destination for the output.

Google-direct Nano Banana 3 supports up to 8K, transparent backgrounds, SVG output, upscaling, masked edits and layer decomposition. These advanced options are offered on the Google route; the OpenRouter Nano Banana 3 route currently offers 1K, 2K and 4K generation with reference images.

- For a masked edit, supply one opaque PNG reference and an opaque grayscale PNG mask of the same dimensions. White pixels are editable; black pixels are preserved from the original. The canvas stays fixed, with a maximum of 2048×2048 pixels. Omit other tasks, background changes, SVG output and aspect-ratio changes.
- For layers, supply one reference and request decomposition into 3–6 PNG layers. Nexus saves the background first, followed by transparent foreground layers, and returns every saved path. Layers share a canvas for stacking.
- For upscaling, supply one reference and choose 2K, 4K or 8K. Its composition stays fixed; omit an aspect-ratio override.

On OpenRouter, FLUX 3.1 Image offers low/high rendering quality and six resolution tiers from 1K to 4K. Seedream 5.5 supports auto, opaque or transparent backgrounds; MAI-Image 2.7 and Flash support opaque or transparent backgrounds. Nexus reports OpenRouter's returned charge when available. These routes expose their verified generation controls; FLUX masks and Seedream layer decomposition are not yet offered.

### Video generation

OpenRouter Gemini Omni 1.2 Flash supports 360p through 4K and always generates audio. Seedance 2.5 Flash supports 480p/720p, while HappyWan and Prime support 480p/720p/1080p; these models let you turn audio off. Choose from the model's listed clip durations. The new routes expose generation; first/last-frame controls, video/audio reference inputs, and edit/extend tasks are not yet offered.

See [Provider setup](provider-setup.md) for which providers unlock these tools.

---

## Conversation Branching

Branch any conversation to explore alternative directions without losing the original thread. Branches are stored as linked conversations with parent metadata.

---

## Providers

Configure providers in **Settings &rarr; Nexus &rarr; Providers**. All configured models appear in the chat model selector.

| Provider | Auth | Notes |
|----------|------|-------|
| Anthropic | API key | `sk-ant-...` |
| OpenAI | API key | `sk-proj-...` |
| Google AI | API key | `AIza...` |
| Mistral | API key | `msak_...` |
| Groq | API key | `gsk_...` |
| OpenRouter | API key or OAuth | `sk-or-...` or sign in |
| Requesty | API key | `req_...` |
| Perplexity | API key | `pplx-...` |
| Ollama | None | Local, requires Ollama running |
| LM Studio | None | Local, requires LM Studio running |
| OpenAI-compatible | Optional API key | Any server with an OpenAI Chat Completions API; add one or more endpoints by URL |
| **Claude Code** | Local CLI | Must be installed and signed in on your computer first; no API key needed |
| **Antigravity CLI** | Local CLI | Run `agy acp --login` to sign in with Google. Streaming and Nexus MCP tools on macOS and Linux. Text completions on Windows. |
| **GitHub Copilot** | OAuth device flow | Requires active Copilot subscription; sign in via code in modal |
| **Codex (ChatGPT)** | OAuth | Requires ChatGPT Plus/Pro; sign in via browser redirect |

See [Provider setup](provider-setup.md) for connection instructions for API key, local, CLI, and OAuth-backed providers.

---

## Model Selection

Switch between any configured provider and model mid-conversation.

When a new model or a lower **Context window** setting cannot fit the current conversation, Nexus prepares a summary with the previous model before applying the change. It reserves room for the system prompt, tools, and the next response, and keeps recent complete exchanges when they fit. The full transcript stays available in chat history.

In chat settings, the slider previews its value while you drag; **Save** applies the model and budget together. If preparation fails or you cancel it, the previous model and budget remain active. A pending message waits for preparation and stays in the composer if the change fails. Increasing the budget does not restore previously summarized messages to the model's active context.

Each chat saves its committed context budget. Changing Defaults does not alter chats that are already open; new chats use them. The previous provider must be available to generate a handoff summary.

---

## Subagents

The chat can spawn subagent conversations — branched LLM calls that handle tool continuations autonomously, then report results back to the main thread. Their transcripts are saved as part of your Nexus conversation history.

Subagents and `executePrompt` runs use the model, thinking, **Creativity** and **Context window** in the **Subagents** section: set them in **Settings &rarr; Nexus &rarr; Defaults**, or for one conversation in chat settings. Without a subagent model, they use the chat model when it is a cloud model, or the first cloud provider with a default model when the chat model is local. The context window also limits how much workspace data and context files a subagent receives; items that do not fit are left out and listed in its prompt.

An **external CLI or MCP agent** can also start a saved API job with `prompt sub`.
That route requires an explicit direct OpenAI or Anthropic provider/model instead
of inheriting whichever chat is open. It runs without an open chat tab and offers
separate status and cancellation commands. See [Subagents and saved API jobs](subagents.md)
for the complete start/check/cancel flow, saved chats, tool-call limits and API billing.

### Remote Agents

A subagent can also be a **remote agent**: a Hermes or OpenClaw agent running on your own server, with its own tools and environment. Add one in **Settings -> Nexus -> Remote agents** with **Add remote agent**, then pick the **Agent type**, give it a **Name**, enter the **Server URL** (Hermes, including `/v1`) or **Gateway URL** (OpenClaw, `wss://` or `ws://` for localhost), add an **API key** if the server needs one, and click **Test connection**. An optional **Description** helps the model decide when to use it.

Connected, available agents are listed in the native chat system prompt, and the model delegates with `prompt sub --target <agent id>`. Leaving out `--target` in native chat runs a normal local subagent. You can keep chatting while the remote agent works; its final answer is delivered into the chat that started it. Check on or stop a running job from the agents status menu. The external API route described above does not accept remote targets.

A remote agent does not get access to your vault or Nexus tools. It receives only the task and the context the model includes with it, so that context has to be self-contained. Jobs are saved before they are sent and are recovered after a plugin reload; if you change an agent's address or key while a job is running, the job asks for attention instead of moving to the new server.

Video dry runs report per-field evidence and **provider acceptance: NOT VERIFIED
for this model and task** until a local record matches a previously accepted
request shape (keys and value kinds only). A matching shape does not verify new
values, content, routing, successful output or timing. Edit/extend omit generation
geometry, audio and seed controls without task-specific evidence; settings do not
fill them in. Omni uploaded-video edits/extensions still require positive whole
`seconds` per OpenRouter's editing guide. Published generation ratios are not
verified for edits; keep the source padded for the first test. Unknown output
resolution means the edit price estimate can be unknown. Provider refusals leave
a failed artifact audit record (message, model/task, time and request keys) and
are never automatically retried. CLI tool previews use `--dry-run=true` after
`--`; an outer `--dry-run` only previews the CLI envelope.

Completed OpenRouter video jobs refresh billing using read-only video and generation metadata. Answers and artifact records include billing provenance, currency and BYOK status. A BYOK OpenRouter fee is separate from the direct provider bill: if the full charge is unavailable, `cost` is `NOT REPORTED` and `costUSD` is absent. A zero fee does not prove a free video. Checking an already saved completed job refreshes billing and repairs controls from its recorded request keys without downloading or submitting media again. Edit controls that were omitted are marked not sent; generation defaults are never used to fill them.

URL-source dry runs now check public DNS only (Cloudflare receives the hostname, never the path/query) and label source measurement NOT RUN. They do not fetch the clip or establish reachability, timing, size limits or provider acceptance. A real job still measures the MP4 through a bounded HTTPS read pinned to a checked public IPv4 address before payment; redirects, private addresses and tailnet IP literals remain refused. Dry runs and job metadata show host/port with path/query redacted. Public Funnel port10000 is allowed; Nexus never enables hosting or Funnel.
