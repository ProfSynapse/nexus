# Nexus local CLI (`nexus`)

![Nexus Command line setup with agent targets and installation status](../media/screenshots/cli-setup.png)

*Released Nexus 5.21.1 practice-vault capture. This example computer already has the CLI installed; new computers use Install.*

Drive a running Nexus (Obsidian) vault from the shell — for external coding
agents (Claude Code, Codex, Cursor…) — with **no MCP configuration**. The CLI is
a thin client over the same local socket `connector.js` uses; the plugin server
is unchanged.

Design & rationale: [`docs/plans/local-cli-agent-bridge-plan.md`](../docs/plans/local-cli-agent-bridge-plan.md).

## Install

Obsidian → Settings → Nexus → Get started → Connect an external agent →
**Command line** → turn on the agents you want → **Install**. It:

- writes the CLI to a machine-global location and puts `nexus` on your PATH
  (macOS/Linux symlink in `~/.local/bin`; Windows `nexus.cmd` in
  `%LOCALAPPDATA%\nexus` with an automatic per-user PATH entry);
- wires the CLI into the agents you pick: a Claude Code skill
  (`~/.claude/skills/nexus`), a Cursor skill (`~/.cursor/skills/nexus`), and/or
  a Codex `AGENTS.md` pointer — defaults to whatever it detects on your machine;
- is fully reversible via **Uninstall**.

After that explicit installation, plugin updates automatically reconcile the
already-installed Nexus CLI, skill, playbooks, and managed agent copies with the
new plugin build. Reconciliation does nothing when the CLI is not installed and
does not claim or replace foreign commands or unmarked skill directories.

Requires Node.js 18 or newer on the shell's PATH; installation stops with an
actionable error when that runtime is unavailable. Obsidian must be **open** for the target
vault (the CLI bridges to the live process).

## Commands

```
nexus tools [selector...]           Discover tools. Drill down as far as you want:
                                      nexus tools                    all agents
                                      nexus tools storage            one agent (compact)
                                      nexus tools storage list       one tool, full arg schema
                                      nexus tools "storage list, content read"   several at once
nexus use [context] -- <command>    Run a CLI-style tool command
nexus context [--json]              What this vault remembers for the CLI (session, workspace)
nexus vaults                        List open vaults
nexus doctor [--vault <name>]       Connect + MCP handshake + tools/list
nexus --help                        Full usage
```

### `use` context (required)

```
nexus use \
  --memory "reviewing this week's notes" \
  --goal "read today's daily note" \
  -- content read --path Daily/2026-07-17.md --start-line 1
```

`--memory` and `--goal` are **required** — Nexus enforces the context contract
and rejects calls without them. Optional: `--constraints <text>`, `--json` (raw
JSON-RPC result).

### Workspace and session: choose once, it is remembered

`--workspace <name|id>` and `--session <name>` are **pass-once** flags. The
vault remembers them, so you pass each on the first call of a task (or to
switch) and omit it afterwards:

- **Session.** With an explicit `--session`, the vault records that handle as
  the CLI's current session once the call succeeds; every later CLI call with
  no `--session` continues it. A vault where the CLI never chose runs as
  `nexus-cli`. Two different names are two different sessions.
- **Workspace.** A session's workspace is bound by the first successful call
  that names one (`--workspace`) or by a successful `memory load-workspace`,
  and every later call in that session inherits it. Nothing defaults silently:
  a session that has not chosen fails with *"This session has no workspace
  yet"* — pass `--workspace` once, or run `memory load-workspace <name>` in
  its own call. Only `memory list-workspaces`, `memory load-workspace` and
  `memory create-workspace` run before a workspace is chosen (create one when
  none fits, then load it). `--workspace default` is the global workspace;
  pass it deliberately, never as a placeholder.

```
# first call: choose both once
nexus use --session weekly-review --workspace "Research" \
  --memory "starting the weekly review" --goal "list this week's dailies" \
  -- search directory --query "2026-07" --paths "Daily"

# later calls: nothing to repeat
nexus use --memory "have the list; reading Monday" --goal "read Monday's daily" \
  -- content read --path Daily/2026-07-13.md --start-line 1
```

`nexus context` prints what the current vault remembers (vault, current CLI
session, its workspace). The state lives in the plugin's data folder inside
the vault and survives a plugin reload; the CLI itself holds nothing.

The `--` delimiter separates CLI context from the tool command. Values after it
are ordinary shell arguments, so a multiword value needs only one quote layer:

```powershell
nexus use --memory "resuming research" --goal "load the workspace" -- memory load-workspace "NeuroAI Mapping" --limit 1
```

The legacy `nexus use "<command>" ...` form remains supported. If Windows
PowerShell splits a legacy command at nested double quotes, Nexus rejects it
with a structured-form example instead of executing a truncated request.
Use `--dry-run` before the delimiter to print the reconstructed request without
opening a vault connection or executing a tool.

### Preload a workspace workflow

Discovery includes each workspace's available workflows and exact loading commands. Inspect them with `nexus tools memory load-workspace`, `memory list-workspaces`, or `memory search-workspaces`. Select a workflow explicitly after the `--` delimiter:

```sh
nexus use --session evidence-review \
  --memory "starting a review" --goal "prepare the review instructions" \
  -- memory load-workspace "Research" --workflow "Review evidence"
```

Use a workspace and workflow name or ID returned by discovery. The optional `--workflow` flag prepares that workflow's prompt, steps, skill entry points, resource locations, and required tool schemas. It does not start a workflow run. Full preloaded schemas satisfy discovery for those tools; discover any additional signatures normally.

There is no default workflow. A plain `memory load-workspace "Research"` deliberately clears the session's active workflow setup. Later calls inherit the chosen workspace and keep the same session; passive internal refreshes preserve the active selection. Missing or archived dependencies fail preparation and leave the previous selection intact.

To execute a workflow, use `memory run --workflow-name "Review evidence"` in the selected workspace, or use **Run now** or a schedule. Loading and execution are separate actions.

Skills are core tools: discover their signatures with `nexus tools skills`. **Settings -> Nexus -> Instructions** manages both saved prompts and packaged skills, with filters for type, category, and source. Skill loading also returns schemas for declared tool dependencies without executing those tools.

### Multiline content

On Windows, a `.cmd` wrapper cannot reliably forward a multiline argument
through `%*`. Embedded quote layers can also be altered before Node receives
them. For Markdown, YAML frontmatter, wikilinks, or other large text, keep the
content out of shell arguments with a CLI-only transport flag. **Any**
value-taking tool flag has a transport form — `--<flag>-stdin` reads the value
from standard input, `--<flag>-file <local-path>` reads it from a file:

```powershell
Get-Content -Raw .\note.md |
  nexus use --memory "importing a note" --goal "write the note" -- content write --path Notes/Imported.md --content-stdin

nexus use --memory "importing a note" --goal "write the note" -- content write --path Notes/Imported.md --content-file ".\note.md"

nexus use --memory "saving a checkpoint" --goal "save state" -- memory create-state --name "checkpoint" --conversation-context-file .\ctx.md --active-task "refactor" --active-files "a.ts" --next-steps "run tests"
```

Transport flags must appear after the `--` delimiter. They are converted to the
tool's normal flag value inside the CLI. Use at most one `-stdin` transport per
command (standard input can only be read once); several `-file` transports may
coexist; do not also pass the same flag directly. `--<flag>-file` reads a local
filesystem path; the destination passed to the Nexus tool remains
vault-relative.

## Choosing a vault

The vault name lives in the socket name, so selection happens at call time:

1. `--vault <name>` — the human vault name works (`--vault "My Notes"`).
2. `NEXUS_VAULT` env var — pin a vault for a shell/session.
3. the current directory — running from inside an open vault's folder selects
   that vault (the innermost containing vault wins when vaults nest).
4. exactly one vault open → used automatically.
5. multiple open, none matched → error listing them (run `nexus vaults`, which
   also shows each vault's folder).

## Timeouts

The handshake and discovery calls answer from memory and time out after 20
seconds. A tool call (`nexus use …`) may be waiting on a provider — an image
edit or a slow generation model can take a minute or more — so it is allowed
up to **10 minutes**. Set `NEXUS_CLI_TOOL_TIMEOUT_MS` to change that budget for
a shell/session. The plugin keeps running a call the CLI has given up on, so a
timed-out image or file write can still land in the vault afterwards.

## API subagents and saved chats

From Nexus 5.23.0, a CLI caller can start an autonomous job using the vault's
configured direct OpenAI or Anthropic API provider. `prompt sub` requires an
explicit `--provider` and exact `--model`; it returns a branch ID immediately.
Keep the originating session and workspace to retrieve the result with
`prompt sub-status` or stop the job with `prompt sub-cancel`.

The job runs in Nexus, not in the calling coding agent's shell. Its task and
result are saved in an `External task: …` chat, with a saved subagent branch,
so you can reopen the conversation in Obsidian and send follow-ups. A chat tab
does not need to be open while it runs. Closing the CLI does not cancel it;
plugin shutdown interrupts it rather than restarting it automatically.

See [Subagents and saved API jobs](subagents.md) for complete CLI/MCP examples,
status meanings, cancellation, context files, and the distinction between tool
preloading, a tool-call allowance, and API billing. Use `prompt execute` for a
one-shot response or a prompt chain that does not need an autonomous tool loop.

## Platform notes

Development builds with `nexus acp` can also expose Nexus as a custom ACP
provider in T3 Code. See [Nexus ACP provider](acp-provider.md) for configuration,
saved-chat continuation, completion, web search and tool-access boundaries.

| Platform | Transport | Install |
|----------|-----------|---------|
| macOS / Linux | unix socket `/tmp/nexus_mcp_<vault>.sock` | `~/.local/bin/nexus` symlink; `~/.claude/skills/nexus` symlink |
| Windows | named pipe `\\.\pipe\nexus_mcp_<vault>` | `%LOCALAPPDATA%\nexus\nexus.cmd` (user PATH is updated automatically); skill **copied** (no symlink) |

- On macOS, `~/.local/bin` is often not on PATH by default. Nexus checks by asking
  your login shell to resolve `nexus`, so the settings status reflects what your
  terminal will actually do — not what Obsidian happened to inherit. When it can't
  be resolved, settings shows the exact line to add and which profile file it goes
  in (`~/.zshrc`, `~/.bash_profile`, fish's `config.fish`), with a Copy button.
  Nexus never edits your shell profile itself.
- On Windows, the CLI enumerates the local named-pipe namespace through
  PowerShell. If local policy blocks enumeration, pass `--vault <name>` or set
  `NEXUS_VAULT`; direct connections do not require enumeration.
- Nexus never replaces a same-named command that resolves earlier on PATH, or
  an existing unmarked `~/.claude/skills/nexus` / `~/.cursor/skills/nexus`
  directory. The settings status reports command shadowing so the conflict is
  visible without deleting or reordering another tool.

## Troubleshooting

- **"No open Nexus vaults" / connect error** — Obsidian isn't open for that
  vault, or Nexus isn't loaded. Open it, then retry.
- **`nexus: command not found`** — restart the terminal after installing. If it
  still fails, PATH doesn't include the install dir (macOS `~/.local/bin`,
  Windows `%LOCALAPPDATA%\nexus`), or `node` isn't installed. Check **Get started
  -> Connect an external agent -> Command line**: if it says "Not on your PATH",
  **Shell setup** shows the line to paste and where. An account with no shell profile at all is the
  usual cause on macOS — nothing has ever added `~/.local/bin`.
- **"Multiple vaults open"** — run from inside the vault's folder, or run `nexus vaults` and pass `--vault <name>`.
- **Rejected for missing memory/goal** — every `use` needs `--memory` and
  `--goal`.
- **PowerShell split a legacy command** — move context flags before `--` and
  pass the tool normally after it; do not nest a quoted command string.
- **Multiline content is truncated or split** — pipe it with
  `--<flag>-stdin` or pass its local path with `--<flag>-file` (works for any
  value flag: `--content-stdin`, `--conversation-context-file`, …). Do not
  flatten the content to one line.
- **"Unknown context flag"** — the flag before `--` isn't one of `--memory`,
  `--goal`, `--workspace`, `--session`, `--constraints`, `--vault`, `--json`,
  `--dry-run`. Tool flags (`--path`, `--limit`, …) are only recognized *after*
  the `--` delimiter. camelCase spellings are rejected; use kebab-case.
- **"is a context flag, so it belongs BEFORE the `--` delimiter"** — a
  `--memory`/`--goal`/`--vault`/… ended up inside the tool command. Move it left
  of `--`. `--workspace` is exempt from this check because it is also a real flag
  on `memory load-workspace` — which is exactly why you should pass a tool's
  required value **positionally** (`memory load-workspace "NeuroAI Mapping"`).
  Positional values can never be mistaken for context.
- **"needs an agent AND a tool name"** — the command after `--` lost its agent
  name. It must read `<agent> <tool>`, e.g. `storage list`, never bare `list`.

Flag ordering relative to the verb does not matter: `nexus --vault V use …` and
`nexus use --vault V …` are equivalent. Everything after `--` is passed to the
tool untouched, so context flags there are never consumed as context.
