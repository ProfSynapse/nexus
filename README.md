[![MCP Toplist](https://mcptoplist.com/badge/glama%2FProfSynapse%2Fnexus.svg)](https://mcptoplist.com/server/glama%2FProfSynapse%2Fnexus)

![Nexus Obsidian Banner](https://picoshare-production-7223.up.railway.app/-vXLL7jFB53/nexus%20obsidian.png)

[![Release](https://img.shields.io/github/v/release/ProfSynapse/claudesidian-mcp?label=release)](https://github.com/ProfSynapse/claudesidian-mcp/releases)
[![License](https://img.shields.io/badge/license-MIT-green.svg)](LICENSE)
[![Obsidian](https://img.shields.io/badge/Obsidian-1.11%2B-6f42c1)](https://obsidian.md/plugins?id=nexus)
[![Node](https://img.shields.io/badge/node-%3E%3D18-43853d)](package.json)

# Nexus MCP for Obsidian

Nexus gives AI agents and built-in chat access to your Obsidian vault so you can read, write, search, organize, and automate notes in natural language while keeping storage local to the vault.

Install **[Nexus from Obsidian’s Community plugins](https://obsidian.md/plugins?id=nexus)**.

Nexus can be used in two ways:
- Inside Obsidian with native chat (hook up to your favorite provider or agentic platform!)
- From external agents like Claude Desktop, Claude Code, Codex CLI, Antigravity, Cursor, Cline, and other MCP clients

> Nexus is the successor to Claudesidian. Legacy installs in `.obsidian/plugins/claudesidian-mcp/` still work.

![Ask Nexus to open a saved plan, open its task board, and move the QA task to Done through chat](media/demos/chat-open-and-update.gif)

*Ask Nexus to open your notes, bring up your board, and mark a task done while chat stays in the sidebar. [Watch the full 36-second workflow](media/demos/nexus-chat-workflow.mp4), from source meeting to saved plan and completed QA. Real Anthropic chat with fictional data. [Visual tour and verification](guide/visual-tour.md).*

Want a guided path? **[Your AI Second Brain](https://www.synapticlabs.ai/learn/your-ai-second-brain)** is Synaptic Labs' course on building an Obsidian knowledge system with AI agents, Nexus, skills and workflows, with a practice Seed Vault and step-by-step lessons.

## Setup

1. In Obsidian, open **Settings → Community plugins → Browse**. Enable community plugins if prompted.
2. Search for **Nexus**, select it, then choose **Install** and **Enable**.

Then choose how you want to use Nexus:

- Native chat in Obsidian: [Provider setup](guide/provider-setup.md) and [Native chat guide](guide/native-chat.md) for chat, live voice, read-aloud, recording analysis, and built-in audio/video generation
- External agent over MCP: use **Nexus settings -> Get started -> Connect an external agent** to connect Claude Desktop, Claude Code, Codex or Antigravity in one click, or follow its **Other agents** steps for any other MCP client, then see [MCP setup guide](guide/mcp-setup.md) and [Recommended system prompt](guide/recommended-system-prompt.md)
- External agent over CLI (no MCP config): install the `nexus` command from **Get started -> Connect an external agent -> Command line** so shell agents (Claude Code, Cursor, Codex) can drive your vault directly — see the [Nexus CLI guide](guide/nexus-cli.md). Installation is user-triggered, writes only outside the vault, and on Windows adds the Nexus directory to the current user's PATH without administrator rights; uninstall removes only entries Nexus recorded as its own.
- API subagents from an external agent: configure a direct OpenAI or Anthropic API key in Nexus, then start a bounded job through the CLI or MCP. Nexus runs its tool calls and saves a chat you can reopen and continue — see [Subagents and saved API jobs](guide/subagents.md).
- Optional desktop features: [Semantic search](guide/semantic-search.md), [Adaptive search](guide/adaptive-search.md), and [Apps and integrations](guide/apps.md)

Native chat works on desktop and mobile. MCP clients, local desktop providers, and semantic search are desktop-only.

<details>
<summary>Manual installation (optional)</summary>

Download `manifest.json`, `styles.css`, and `main.js` from [GitHub Releases](https://github.com/ProfSynapse/nexus/releases), put them in your vault’s `.obsidian/plugins/nexus/` folder, then enable **Nexus** in Obsidian.

</details>

## Mobile Support (Experimental)

Native chat works on mobile (iOS and Android). Desktop-only features gracefully skip loading on mobile -- they will not appear or cause errors.

| Feature | Mobile | Desktop |
|---------|--------|---------|
| Native chat | Yes | Yes |
| ChatGPT and GitHub Copilot sign-in | Yes | Yes |
| Workspace memory and tasks | Yes | Yes |
| Skills (author and load) | Yes | Yes |
| MCP clients (Claude Desktop, Cursor, etc.) | No | Yes |
| Local CLI bridge (`nexus` command) | No | Yes |
| Semantic search (local embeddings) | No | Yes |
| Ingestion (PDF, audio, DOCX) | No | Yes |
| Web capture to Markdown (`web capture-markdown`) | Yes | Yes |
| Composer and the rest of Web Tools | No | Yes |
| Data Analysis (Python over CSV/Excel) | No | Yes |

Mobile support is new and may have bugs. Please [report issues on GitHub](https://github.com/ProfSynapse/nexus/issues).

## Network Use

**Nexus does not call out on its own.** Nothing is sent when the plugin loads unless you have enabled a remote agent (see below), and there is no telemetry, analytics, crash reporting, or usage tracking of any kind. Your notes stay in your vault unless you do something that sends them somewhere. Every request below is listed with the action that causes it.

**AI provider APIs.** Entering or replacing an API key starts an automatic validation request after you stop typing. Opening a provider's settings asks that provider for its current model list, so models it no longer offers can be marked; OpenRouter's list is public and is fetched without your key. Using a provider then sends your prompt — and whatever vault content the agent decides to include — to that provider. Your key is only ever sent to the provider it belongs to.

An API subagent starts only when you or an external agent request one. It sends its task, attached context and tool results to the explicitly selected OpenAI or Anthropic API using the key configured in Nexus. It can continue after the calling CLI disconnects while Obsidian and Nexus remain running; its tool actions can also make the app requests described below. Starting Nexus does not restart interrupted API jobs or launch a model request for them. See [Subagents and saved API jobs](guide/subagents.md) for scope, cancellation and billing.

| | |
|---|---|
| Chat and models | `openrouter.ai`, `api.openai.com`, `api.anthropic.com`, `generativelanguage.googleapis.com`, `api.mistral.ai`, `api.groq.com`, `api.deepseek.com`, `api.perplexity.ai`, `router.requesty.ai`, `api.githubcopilot.com` |
| Voice and transcription | `api.openai.com` (HTTPS session setup and Realtime WebSocket for OpenAI read aloud/live voice), `api.elevenlabs.io`, `api.deepgram.com`, `api.assemblyai.com`, `streaming.assemblyai.com` |
| Sign-in flows | `auth.openai.com` and `chatgpt.com` (OpenAI Codex), `github.com` and `api.github.com` (GitHub Copilot) |

**Recording analysis.** Sending a recording embed shares that file with the selected provider. You can also ask a supported model to find a recording by vault path. Nexus shows the path, model and provider for approval before reading a model-selected file. Astra through the OpenAI API and Gemini through Google accept audio and MP4 video. Astra through ChatGPT or OpenRouter accepts audio. OpenAI MP4 analysis uploads a temporary file, requests deletion when the turn ends and sets a one-hour expiry. See [Recording analysis](guide/native-chat.md#ask-about-audio-or-video) for connection and size limits.

**Generated media.** Requesting image or video generation sends your prompt and any selected reference or mask images to Google AI, OpenAI or OpenRouter. Video generation polls the selected provider for completion and downloads the result from its returned media URL; the API key is attached only to that provider's own API origin. Resuming a timed-out job continues that status check and download.

Sign-in requests begin when you choose Connect. ChatGPT on mobile and GitHub Copilot poll for approval while the provider window remains open; closing it cancels polling.

Ollama and LM Studio talk to your own machine and leave it entirely.

**Local CLI providers.** Chat through Claude Code or Antigravity starts the installed CLI, which manages its own provider connections using your existing account. Your prompt and the vault context included in that chat go through that CLI. On macOS and Linux, Antigravity's ACP session can use this vault's Nexus MCP server and its built-in resource/task helpers; filesystem, terminal, delegation and other MCP servers are disabled in that session. Windows uses text completions.

**Addresses you add yourself.** An OpenAI-compatible endpoint (Providers) is contacted only at the URL you enter, and only when you connect to discover models, check a model's context window, or chat with one of its models. A Hermes or OpenClaw remote agent (Remote agents) is contacted only at the URL you enter; while a connection is enabled, Nexus also checks its availability once on startup and every 30 seconds after that, without sending any vault content. A task delegated to a remote agent sends that agent the task text and whatever context the model attaches to it. Turn the connection off to stop all of these requests.

**Downloads for optional desktop features.** A few features fetch their engine the first time you enable them, rather than shipping inside `main.js` — the download is cached and does not repeat. Never enabling the feature means never making the request.

| Feature | Downloads from |
|---|---|
| Semantic search | `cdn.jsdelivr.net` (transformers.js), `huggingface.co` (embedding model) |
| Vector cache | `cdn.jsdelivr.net` or `unpkg.com` (`sqlite3.wasm`) |
| Data analysis | `cdn.jsdelivr.net` (Pyodide), `files.pythonhosted.org` (openpyxl) |
| PDF ingestion | Uses Obsidian's installed PDF engine and worker; no separate PDF.js download |
| In-browser local models | `cdn.jsdelivr.net`, `esm.run`, `huggingface.co`, `raw.githubusercontent.com` (model weights) |

**Housekeeping.** Opening Nexus settings checks for a newer version (`api.github.com`, `raw.githubusercontent.com`). Asking an agent to load the built-in guides workspace fetches the current guides (`raw.githubusercontent.com`).

**Not requests.** Two things look like external hosts but aren't. Calls to OpenRouter and Requesty carry `HTTP-Referer: https://synapticlabs.ai` and `X-Title: Nexus` — the app-attribution headers those routers show in their dashboards. They are header *values*; nothing is fetched from that address. And buttons like *Download Node.js* or *Get an API key* open `nodejs.org`, `ollama.com`, `lmstudio.ai`, `claude.ai`, `github.com`, or the provider's own console (`platform.openai.com`, `console.anthropic.com`, `aistudio.google.com`, and so on) **in your browser** — the plugin never retrieves them.

## Use Cases

| If you want to... | Start here |
|---|---|
| Connect Claude Desktop, Codex CLI, Antigravity, Cursor, Cline, or another MCP client | [MCP setup](guide/mcp-setup.md) |
| Drive your vault from the shell with Claude Code, Cursor, or Codex — no MCP config | [Nexus CLI](guide/nexus-cli.md) |
| Run an OpenAI or Anthropic API subagent from another agent, then reopen its saved Nexus chat | [Subagents and saved API jobs](guide/subagents.md) |
| Configure built-in chat providers inside Obsidian | [Provider setup](guide/provider-setup.md) |
| Use live voice, read notes aloud, or save spoken audio back into your notes | [Native chat](guide/native-chat.md) |
| Generate or edit images, split raster layers, or save audio and video directly into your vault | [Native chat](guide/native-chat.md) |
| Give your agent better instructions for using Nexus | [Recommended system prompt](guide/recommended-system-prompt.md) |
| Manage long-running work with persistent workspace context | [Workspace memory](guide/workspace-memory.md) |
| Track projects, tasks, blockers, and dependencies | [Task management](guide/task-management.md) |
| Search notes and past conversations by meaning | [Semantic search](guide/semantic-search.md) |
| Have search learn from the notes you actually open, fully on-device | [Adaptive search](guide/adaptive-search.md) |
| Edit selected text directly in notes | [Inline editing](guide/inline-editing.md) |
| Open webpages in Obsidian and save them as Markdown, PNG, or PDF *(experimental)* | [Apps](guide/apps.md) |
| Convert PDFs and audio files to Markdown notes — right-click in vault or auto on add *(experimental)* | [Apps](guide/apps.md) |
| Merge PDFs, concat markdown, or mix audio tracks into one file *(experimental)* | [Apps](guide/apps.md) |
| Author and load reusable agent Skills straight from your vault | [Apps](guide/apps.md) |
| Run Python/pandas analysis over your vault's CSV and Excel data *(experimental, desktop)* | [Apps](guide/apps.md) |
| Create recurring routines and reusable workflows | [Workflow examples](guide/workflow-examples.md) |
| Understand the MCP design and available tools | [Two-tool architecture](guide/two-tool-architecture.md) |
| Extend Nexus with optional apps | [Apps](guide/apps.md) |

## Prompt For Your Agent

If you want another agent to walk you through setup, paste this:

```text
Help me set up Nexus for Obsidian and guide me step by step.

Use these docs as the source of truth:
- README: https://github.com/ProfSynapse/claudesidian-mcp/blob/main/README.md
- Provider setup: https://github.com/ProfSynapse/claudesidian-mcp/blob/main/guide/provider-setup.md
- MCP setup: https://github.com/ProfSynapse/claudesidian-mcp/blob/main/guide/mcp-setup.md
- Recommended system prompt: https://github.com/ProfSynapse/claudesidian-mcp/blob/main/guide/recommended-system-prompt.md
- Native chat guide: https://github.com/ProfSynapse/claudesidian-mcp/blob/main/guide/native-chat.md

Start by figuring out whether I want native chat inside Obsidian, an external MCP agent, or both. Ask for my OS and the agent I want to use if that matters. Then walk me through the exact setup path, one step at a time.

When a config file needs to be edited, show the exact snippet with my vault path inserted. Do not invent config formats or skip restart/reload steps. If multiple setup paths are possible, recommend the simplest one first.
```

## More Guides

- [Workspace memory](guide/workspace-memory.md)
- [Task management](guide/task-management.md)
- [Semantic search](guide/semantic-search.md)
- [Adaptive search](guide/adaptive-search.md)
- [Native chat](guide/native-chat.md)
- [Subagents and saved API jobs](guide/subagents.md)
- [Inline editing](guide/inline-editing.md)
- [Apps](guide/apps.md)
- [Workflow examples](guide/workflow-examples.md)
- [Two-tool architecture](guide/two-tool-architecture.md)
- [Nexus CLI](guide/nexus-cli.md)

## Development

```bash
npm install
npm run dev
npm run build
npm run test
npm run lint
```

## License

MIT. See [LICENSE](LICENSE).
