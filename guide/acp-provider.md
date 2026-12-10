# Use Nexus as an ACP provider

This integration requires a Nexus build that includes `nexus acp` and
`prompt sub-continue`. Nexus 5.23.0 includes API subagent start/status/cancel;
it does not include the ACP provider.

The ACP provider lets T3 Code run a Nexus vault agent as a provider. Nexus
owns the model request, vault tools and saved chat; T3 owns its thread and
delegated-task lifecycle. API keys stay in Nexus's provider settings.

## Configure the provider

1. Open the intended vault in Obsidian and enable Nexus. Install or refresh
   the local `nexus` command through Nexus's Command line setup.
2. Configure a direct OpenAI or Anthropic API provider. Discover its exact
   executable model ID with `prompt list-models`; do not copy a display name.
3. Choose an existing workspace. Prefer its stable ID when configuring a
   long-lived provider instance.
4. In T3 Code, open **Settings → Providers → Add provider → Show more →
   Local ACP command**. Use the absolute path to the installed `nexus`
   executable and add each argument as a separate literal argument row.

For example, the equivalent shell invocation is:

```sh
nexus acp --vault synaptic-labs --workspace 'Agent Operations' \
  --provider anthropic --model 'claude-haiku-5-5:1m' \
  --web-search --max-iterations 10
```

The vault, workspace and model above are examples. Use values discovered in
your own vault. The command requires an explicit vault, workspace, provider
and model. `nexus acp --help` works without a running vault.

Add `--thinking-effort high` to enable a per-turn thinking override for a
model that supports it. Accepted effort names are `low`, `medium`, `high`,
`xhigh` and `max`; the selected model must support the exact level. Unsupported
explicit requests fail before generation rather than silently lowering effort.
Without this flag, the vault's existing agent defaults apply. The override
travels on both the first turn and follow-ups and does not change those defaults.
It is part of the saved ACP configuration: reopening a chat requires the same
override, while older sessions without one still load without the flag. Create
a separate provider instance when adding an override to an existing setup.

T3 supports local ACP commands through its existing
[ACP provider integration](https://github.com/pingdotgg/t3code/blob/main/docs/user/providers-acp.md).
No T3 source patch or separate copy of your API keys is required.

For a large or slow vault, set `NEXUS_CLI_TOOL_TIMEOUT_MS` in the provider's
environment, for example `120000` for two minutes. ACP defaults to 20 seconds
per Nexus tool call; the override accepts positive milliseconds and does not
change the model's task limit. Graceful shutdown waits up to twice that tool
timeout plus five seconds for acceptance recovery and cancellation. A timeout
still preserves the original operation ID for recovery; do not resubmit the
task as a new request.

## Web research and source material

`--web-search` explicitly enables the selected API provider's native web
search. This does not require Nexus's optional Web app. Without that flag,
the bridge does not enable native web search. Standard provider usage and
search billing apply.

Use the agent for vault research, synthesis, drafting and authorized note/task
updates. Supply text or embedded text resources when handing it a transcript
or captured webpage. The bridge stages supplied text through Nexus tools in
`Nexus/Agent Jobs/<session-id>/`; source material retains its supplied URI.
A URI by itself is a reference, not proof that its contents were imported.
Ask the agent to save the sources it actually uses, with URLs and capture
dates, when the result needs a reproducible research trail.

The provider does not read arbitrary files in T3's checkout. Extract and
explicitly supply text for PDFs, images or audio; a local path in a prompt
does not give the Nexus agent access to that path. Existing vault-relative
notes can be read with Nexus tools.

## Saved chats, follow-ups and completion

The first prompt starts a saved API subagent chat. Follow-up prompts continue
the same saved branch and include its existing conversation history. You can
also open the `External task:` parent in Nexus history and use its task
message's branch arrow to open the full chat.

An ACP prompt stays pending until Nexus reports a saved terminal state. The
initial bridge delivers the authoritative answer when the turn finishes;
it does not stream draft tokens. This
lets T3 handle delegated completion through its normal provider lifecycle.
There is no need for the calling model to repeatedly ask whether the job is
done. T3 cancellation is forwarded to the actual Nexus job.

The bridge keeps private machine-local session-to-chat mappings so T3 can
reload the session after its provider process restarts. Nexus remains the
transcript source. A request timeout does not mean a task failed to start:
an ambiguous acceptance retains its exact operation ID and command so the
bridge can recover the existing operation receipt without starting a new job.
An indeterminate receipt requires inspecting the saved chat before retrying.
Plugin shutdown interrupts active execution; it does not restart jobs.
Normal client cancellation and graceful provider shutdown forward cancellation.
A hard process kill or unavailable backend cannot guarantee immediate
cancellation; inspect the saved job before submitting more work.

Wait for a turn to settle before continuing it from the other client. The ACP
bridge rejects overlapping prompts and existing native responses, but it does
not impose a shared edit lock on every Obsidian chat input.

## Tool access and limits

Nexus vault tools act under the configured vault/workspace/session. **T3's
workspace filesystem sandbox and approval modes do not restrict those
internal Nexus tools.** Use the provider only for work whose permitted vault
effects you have authorized and describe those effects in the task brief.

The bridge does not import client MCP servers or use the client's terminal or
filesystem. T3 may supply its own MCP connection during session setup; Nexus
ignores it and continues using its own tools.

The initial provider has one explicitly configured model and one Nexus mode.
It does not promise model switching, shell operations, native forks/rewinds,
or binary attachments. `--max-iterations` limits model-requested tool calls
from 1 to 50; it does not cap dollars or output tokens. See
[Subagents and saved API jobs](subagents.md) for status meanings and billing.
