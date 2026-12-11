# Provider Setup

![Nexus Providers list; the example providers are not connected](../media/screenshots/providers.png)

*Released Nexus 5.21.1 practice-vault capture. Connect and test your own provider; a provider card does not prove authentication.*

Use this guide if you want to chat with Nexus directly inside Obsidian.

Open **Settings -> Nexus -> Providers**, choose a provider, connect it, then select a model in chat.

---

## Choose a Provider Type

| Type | Best for | Examples |
|------|----------|----------|
| API key | Fastest cloud setup | Anthropic, OpenAI, Google AI, Groq, Mistral, OpenRouter, Perplexity, Requesty |
| Local desktop runtime | Local models on your machine | Ollama, LM Studio |
| OpenAI-compatible endpoint | Your own server or gateway that speaks the OpenAI Chat Completions API | Any endpoint you add by URL |
| Existing subscription or local CLI | Reuse an existing login instead of managing API keys | Claude Code, Antigravity CLI, GitHub Copilot, Codex via ChatGPT |

---

## What Provider Setup Unlocks

- **Standard text chat**: any configured chat provider works in the chat model picker
- **New model options**: Claude Haiku 5.5 is available through Anthropic, Claude Code and OpenRouter. Mistral Large 4 (Le Chonk, public preview) is available through Mistral, OpenRouter and Requesty. Availability through a subscription depends on the account and installed CLI.
- **Image generation and editing**: configure Google AI for Nano Banana 3, including transparent backgrounds, SVG, upscaling, masked edits and raster layers. OpenRouter also offers Nano Banana 3 plus FLUX 3.1 Image, Seedream 5.5 and MAI-Image 2.7/Flash; their options depend on the route. OpenAI offers GPT Image 2.6 Sunburst/Flare and the 2.5 variants. Saved GPT Image 2 choices move to 2.6 Sunburst before its scheduled shutdown. See [Generated media](native-chat.md#generated-media) for controls and limits.
- **Live voice**: configure OpenAI, Google AI, or AssemblyAI, then choose the live voice provider/model in **Settings &rarr; Nexus &rarr; Defaults &rarr; Voice**. See [Native Chat](native-chat.md) for which models run the whole conversation and which only transcribe
- **Read aloud and `generateAudio`**: configure a speech-capable backend such as OpenAI, ElevenLabs, Google AI, Mistral, or OpenRouter, then choose defaults in **Settings &rarr; Nexus &rarr; Defaults &rarr; Voice**. This is a different surface from live voice and is not OpenAI-only
- **`generateVideo`**: configure Google AI or OpenRouter, then choose defaults in **Settings &rarr; Nexus &rarr; Defaults &rarr; Video**. OpenRouter adds Gemini Omni 1.2 Flash, Seedance 2.5 Flash and HappyWan/Prime. The unavailable OpenRouter Kling v3.0 Pro route is removed; an explicit request asks you to choose another model.

Source-video editing currently uses OpenRouter. Gemini Omni accepts vault MP4
bytes; the other supported edit routes require your own public HTTPS source URL.
Run a dry run before submission and read its timing, shape and size warnings.
OpenRouter video requests default to no-training routing; this does not mean zero
retention. Google documents 24 fps output and only 16:9 or 9:16 for Omni, so a
30 fps source or a different crop will not have guaranteed alignment. Nexus does
not reframe the source. Provider input-byte limits are not documented; Nexus caps
inline files and JSON size itself. See [Native chat](native-chat.md) for inputs,
privacy and artifact-job recovery.

If you want ElevenLabs voices, sound effects, or music generation, enable the ElevenLabs app in **Settings &rarr; Nexus &rarr; Apps** and see [Apps](apps.md).

---

## API Key Providers

For Anthropic, OpenAI, Google AI, Groq, Mistral, OpenRouter, Perplexity, and Requesty:

1. Open **Settings -> Nexus -> Providers**
2. Select the provider
3. Paste your API key
4. Wait for automatic key validation to finish
5. Open Nexus chat and select one of that provider's models

Key edits save automatically, including when you close the configuration window. A new connection is enabled after validation succeeds. Validation never depends on a particular model, so a model the provider has retired cannot fail it. Models the provider no longer offers are marked **No longer available** in the model list and cannot be turned on; your saved setting is kept in case the model returns. To replace a key, select the entire existing value before pasting; surrounding whitespace is removed automatically. On mobile, the input fills its own row, with **Get key** below it.

If you want the simplest setup, an API key provider is usually the fastest path.

Google AI includes **Gemini 4 Carbon** in its model picker, with streaming responses, reasoning controls and Nexus tool calling. Select it after configuring your Google AI API key; model availability depends on your provider account. Gemini 4 Argon retires on **December 15, 2026**, when Google redirects it to Carbon. Nexus no longer offers Argon through Google AI or OpenRouter; saved chat defaults, agent defaults and conversation selections use Carbon on the same provider.

### Settings across devices

With Nexus 5.20.3 or later on every device, background workflow checks preserve newer synced settings, and Nexus applies incoming provider settings without a restart. Other settings, such as the storage location, require reloading Nexus. Allow your sync service to finish before expecting another device to use an updated key. Simultaneous edits to the same setting still follow your sync service's conflict rules.

### Secure key storage (optional)

By default, API keys live in the plugin's settings file (`data.json`), which syncs with your vault. To keep keys out of synced files, enable **Store API keys in secure storage** in the Providers tab (requires Obsidian 1.11.4+). Keys (including OAuth tokens and app credentials) move into Obsidian's device-local secure storage and are stripped from `data.json` — you will need to re-enter them once on each device. Turning the toggle off writes keys back into `data.json`.

---

## Local Providers

### Ollama

1. Install [Ollama](https://ollama.com/)
2. Make sure Ollama is running and you have at least one model available locally
3. In Nexus, open **Settings -> Providers -> Ollama**
4. Confirm the local endpoint and choose a model in chat

### LM Studio

1. Install [LM Studio](https://lmstudio.ai/)
2. Start the local server in LM Studio
3. In Nexus, open **Settings -> Providers -> LM Studio**
4. Confirm the local endpoint and choose a model in chat

Both local runtimes support **tool calling**, so a capable local model can drive agentic chats (Ollama also auto-discovers every model you have installed). For reasoning models, reasoning streams into a collapsible accordion in chat and is available in the tool-inspection view. The chat header stays animated through generation and settles to **Reasoning** when the response ends.

---

## OpenAI-compatible Endpoints

Use this to connect any local or hosted server that exposes the OpenAI Chat Completions API. You can add several endpoints; each keeps its own address, key and model list.

1. Open **Settings -> Nexus -> Providers** and choose **OpenAI-compatible**
2. Click **Add endpoint**
3. Enter a **Name** (shown in the model picker) and the **API base URL**, including any path such as `/v1`
4. Enter an **API key** only if your server requires one; it is sent as a Bearer token
5. Click **Connect** to discover the server's models through `/models`, then choose which ones to show in the model picker. If the server returns no list, use **Add a model manually** and enter the exact model ID it expects

Chat and standard tool calling work through these endpoints. The endpoint must be reachable from the device you are using, so a `localhost` address only works on that computer.

For each enabled model, set its **Context window** to the maximum the endpoint supports. **Check** sends a test request to that endpoint to verify the entered limit; it can use provider credits. A server's runtime allocation can be lower than its advertised model maximum, so Nexus keeps the advertised or manually configured limit instead of silently reducing it. When a check reports a lower usable limit, you can apply that result to the model. Chat context budgets can then use the configured limit.

---

## Claude Code

Use this if you already have [Claude Code](https://claude.ai/download) installed and signed in.

1. Install Claude Code and run `claude` in your terminal to sign in
2. In Nexus, go to **Settings -> Providers -> Anthropic**
3. Click **Connect** under **Claude Code**
4. In chat settings, select a model labeled **(Claude Code)**, such as **Claude Sonnet 5.5 (Claude Code)**

Messages route through your local Claude CLI using your existing subscription. Desktop only.

---

## Antigravity CLI (Google)

Run Google's Gemini models locally through the **Antigravity CLI** (`agy`) using your existing Google account — no API key needed. (This replaces the older Gemini CLI runtime; your existing settings carry over.)

1. Install the Antigravity CLI (`agy`). Nexus uses ACP on macOS and Linux with version 1.5.14 or newer.
2. Run `agy acp --login` in your terminal and complete the Google sign-in.
3. In Nexus, go to **Settings -> Providers -> Google AI**
4. Wait for the **Antigravity CLI** section to show **Connected**
5. In chat settings, select an Antigravity (Gemini) model and set the thinking level with the effort slider

On macOS and Linux, Antigravity streams responses and uses the current vault’s Nexus MCP server when chat tools are enabled. Enable the MCP server for the vault first. The session also has Antigravity’s built-in resource and task helpers. Windows uses text completions.

---

## GitHub Copilot

Use this if you have an active [GitHub Copilot](https://github.com/features/copilot) subscription.

1. In Nexus, go to **Settings -> Providers -> GitHub Copilot**
2. Click **Connect**
3. Copy the device code shown in Nexus, then complete the GitHub auth flow in the browser window that opens
4. After authorization, choose one of the fetched Copilot models in chat

Available on desktop and mobile. Experimental.

---

## Codex Via ChatGPT

Use this if you have an active ChatGPT Plus or Pro subscription and want supported OpenAI models through your ChatGPT login. Model access depends on your account and the subscription endpoint.

1. In Nexus, go to **Settings -> Providers -> OpenAI**
2. Click **Connect** under **ChatGPT (Codex)**
3. On desktop, sign in with your ChatGPT account in the browser window that opens. On mobile, copy the device code shown in Nexus and enter it on the sign-in page; enable device-code sign-in in your ChatGPT security settings if requested
4. In chat settings, select a model labeled **(ChatGPT)**

Available on desktop and mobile. Experimental. Closing the provider window cancels pending device-code sign-in for ChatGPT and GitHub Copilot.

ChatGPT and GitHub Copilot sign-in is checked per device. If synced settings show an account connected elsewhere but this device has no token, Nexus offers to reconnect here. Sign in separately on each device.

If ChatGPT rejects a saved refresh token during a Codex request, Nexus shows a notice and changes the provider card to **Reconnect with ChatGPT**. Open the OpenAI provider settings and reconnect to continue. Opening Settings alone does not check the connection.

---

## OpenRouter OAuth

If you prefer OpenRouter browser sign-in instead of an API key:

1. In Nexus, go to **Settings -> Providers -> OpenRouter**
2. Choose the connect or sign-in option
3. Complete the browser auth flow
4. Select an OpenRouter model in chat

If you already have an OpenRouter API key, that is usually the simpler route.

---

## Remote Agents Are Not Providers

**Settings -> Nexus -> Remote agents** connects a separate agent (Hermes or OpenClaw) that runs its own tools and that Nexus can hand tasks to. It does not add models to the model picker. See [Native chat](native-chat.md#remote-agents).

---

## Next Guides

- [Native chat](native-chat.md)
- [Subagents and saved API jobs](subagents.md) — use a direct OpenAI or Anthropic API key for a saved task started by an external agent
- [Recommended system prompt](recommended-system-prompt.md)
- [MCP setup](mcp-setup.md)
