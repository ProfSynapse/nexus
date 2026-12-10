## Nexus vault access

This machine runs Nexus (Obsidian). To read, search, or edit the user's vault —
notes, folders, canvas, bases, tasks, memory/workspaces, saved prompts — use the
`nexus` CLI. No MCP connection is needed.

**Run `nexus --help` first.** It's the authoritative, always-current manual
(commands, the required context contract, CLI syntax, gotchas, tool catalog) —
offline and instant, so read it before your first command instead of guessing.

- **Discover:** `nexus tools [selector]` returns tool schemas (not vault data).
  Drill down: `nexus tools storage list` = one tool's full arg schema.
- **Execute:** `nexus use --memory "<what you're doing>" --goal "<objective>" -- <agent command --flags>`.
  `--memory`/`--goal` are **required** on every `use`.
- **Context is remembered:** add `--session <name> --workspace <name>` to the
  **first** `use` of a task (or run `memory load-workspace <name>`), then omit
  both — later calls continue that session and inherit its workspace. A session
  that never chose a workspace fails with "This session has no workspace yet";
  choose once, never pass `default` as a placeholder. `nexus context` shows what
  the vault remembers.
- **Multiline content:** keep Markdown/YAML and embedded quotes out of shell
  argv. After `--`, swap any value-taking flag for its transport form:
  `--<flag>-stdin` (piped input) or `--<flag>-file <local-path>` — e.g.
  `--content-stdin`, `--conversation-context-file ctx.md`. Never flatten
  multiline content to one line to work around quoting.
- **Task recipes:** `nexus playbook <name>` emits a ready-to-run recipe plus your
  workspaces and preloaded tools in one call (`nexus playbook` lists them).
- **API subagents:** when the user requests a Nexus API job, load
  `nexus playbook subagent`. External `prompt sub` requires an explicit direct
  OpenAI/Anthropic provider and exact model; it uses the vault's configured key.
  Save its branch ID, use `prompt sub-status` to retrieve the saved result, and
  `prompt sub-cancel` to stop it, under the same vault/workspace/session.
  A timeout does not cancel or prove failure to start. Inspect the job state;
  do not resubmit a running task. Chats remain saved in Nexus. Tool preloads
  are not permission restrictions, and the tool-call cap is not a dollar cap.
- Search/list results are **locations, not contents** — follow a hit with
  `content read --path <path> --start-line 1` (read requires a start line).
  `nexus tools` returns schemas, never data.
- One open vault is used automatically; if several are open, run `nexus vaults`
  and pass `--vault <name>` (or set `NEXUS_VAULT`). If Windows policy blocks
  named-pipe enumeration, direct `--vault <name>` connections still work.

This applies to the user's Obsidian vault, not files in the current code
repository — use normal file tools for those.
