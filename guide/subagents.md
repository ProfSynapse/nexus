# Subagents and saved API jobs

Give a subagent a bounded task such as comparing notes, extracting action items,
or reviewing a draft. Nexus runs the agent's tool calls and saves its conversation.
Choose the route that matches where you are working:

| Route | Start it from | Model and tools |
|---|---|---|
| Chat subagent | Native Nexus chat | Uses the conversation's Subagents settings, then your configured defaults; works with Nexus tools |
| API subagent | An external CLI or MCP agent | Requires an explicit direct OpenAI or Anthropic provider/model; works with Nexus tools and saves a Nexus chat |
| Connected remote agent | Native Nexus chat with a remote target | Runs on your configured Hermes/OpenClaw server with that server's tools and environment |
| One-shot prompt | `prompt execute` | Returns a model response without an autonomous tool-use loop; supports batches and result forwarding |

The external API route is available in Nexus 5.23.0 and newer. Obsidian must
remain open with Nexus enabled for the target vault. A chat tab does not need
to be open while the job runs.

## Start an API subagent from the CLI

First [install the Nexus CLI](nexus-cli.md) and configure a direct **OpenAI** or
**Anthropic** API key under **Settings → Nexus → Providers**. The external
agent that starts the job does not need to retrieve or copy that key.

Read the installed CLI manual and discover the current commands:

```sh
nexus --help
nexus tools 'prompt list-models, prompt sub, prompt sub-status, prompt sub-cancel'
```

Choose an existing workspace from discovery, then list the models available to
that vault. In these examples, replace `Research` with the workspace you chose.
If several vaults are open, also pass `--vault <vault-name>`.

```sh
nexus use --session research-api --workspace Research \
  --memory 'Preparing a bounded note review.' --goal 'Choose the API model' \
  -- prompt list-models
```

Copy an exact model ID from that provider's list, including any suffix such as
Anthropic's `:1m`. Replace `EXACT_MODEL_ID` below before running the command:

```sh
nexus use --session research-api --workspace Research \
  --memory 'Selected the provider and model.' --goal 'Review the draft note' \
  -- prompt sub \
  --provider openai --model EXACT_MODEL_ID \
  --task 'Read Drafts/Proposal.md only. List three unclear claims and suggested edits. Do not change any files or contact anyone.' \
  --max-iterations 5
```

Use `--provider anthropic` with an exact Anthropic ID for that API instead.
Nexus validates the pair before starting and does not silently switch models.
The signed-in Codex/Claude Code providers and OpenRouter are different routes;
they are not accepted by an external API subagent.

For longer briefs, keep the text in a local UTF-8 file and use
`--task-file /path/to/brief.txt` in place of `--task`. The file transport reads
your local filesystem; `--context-files` attaches vault-relative notes to the
subagent's context. Read and confirm source notes before attaching them.

Write the brief so the agent knows the desired result, which sources to use,
what it may change, and when to stop. A Nexus API subagent gets Nexus tools;
it does not inherit the external coding agent's shell, repository checkout,
or other connected services.

## Check, cancel, and reopen a job

Starting returns immediately with `status: started` and these IDs:

| Field | Meaning |
|---|---|
| `subagentId` | The agent run |
| `branchId` | Its saved conversation branch |
| `conversationId` | The same saved branch conversation ID |
| `parentConversationId` | The saved parent chat titled `External task: …` |

Save the IDs. Check the job under the **same session and workspace** as the
start call; repeating them explicitly avoids relying on another CLI caller's
remembered context.

```sh
nexus use --session research-api --workspace Research \
  --memory 'The API job has started; retaining its branch ID.' --goal 'Read its saved result' \
  -- prompt sub-status --branch-id RETURNED_BRANCH_ID
```

| Job status | Meaning |
|---|---|
| `running` | The agent is still working; check again later without restarting it |
| `complete` | The saved result is available |
| `max_iterations` | The tool-call allowance was reached; saved partial work is available |
| `cancelled` | The caller stopped the job |
| `failed` | Execution failed; read the returned error and any partial result |
| `interrupted` | Execution stopped, for example during plugin shutdown; it was not restarted automatically |

The status command can succeed while reporting a failed or interrupted job.
Check both the tool's `success` and the job's `status`, not just the shell exit
code. A start timeout or disconnected CLI does not prove the job failed to
start. Check saved chat history before submitting it again.

To stop a running job:

```sh
nexus use --session research-api --workspace Research \
  --memory 'The job is no longer needed.' --goal 'Stop this API job' \
  -- prompt sub-cancel --branch-id RETURNED_BRANCH_ID
```

Cancellation stops further work; completed API usage remains billable. Closing
the calling terminal does not cancel the job. Reloading Nexus or closing its
vault interrupts active jobs. Completed chats and saved results survive reload.

In Nexus chat history, open the `External task: …` conversation to read the
task and saved result. Use the branch arrow on the task message to open the
subagent's full saved chat and send a follow-up. Branch navigation restores its
provider/model selection; the transcript and workspace/session settings are
saved too. Keep the returned conversation IDs when coordinating the work from
another agent.

In builds containing the ACP provider, external callers can append a turn to
the same saved branch with `prompt sub-continue`. Supply the branch ID, new
task and explicit provider/model under the original workspace/session:

```sh
nexus use --session research-api --workspace Research \
  --memory 'The saved review is complete; preparing a follow-up.' --goal 'Continue the saved review' \
  -- prompt sub-continue --branch-id RETURNED_BRANCH_ID \
  --task 'Check the proposed edits against the same source note.' \
  --provider openai --model EXACT_MODEL_ID
```

An overlapping or unsettled turn is rejected. `prompt sub-status` with
`--include-messages true` also returns the saved user/assistant transcript.
`--web-search true` on start or continuation enables native provider web search.

For external API jobs, `--thinking-effort high` enables that exact reasoning
level for the turn without changing vault defaults. Supported names are `low`,
`medium`, `high`, `xhigh` and `max`, subject to the selected model's capabilities.
`--thinking-enabled true` enables thinking with the inherited effort;
`--thinking-enabled false` disables it for that turn. Do not combine false with
an effort. Omit both on a new job to inherit vault agent defaults; continuation
retains the saved chat setting, with defaults as the fallback for legacy chats.
Unsupported
explicit requests fail before generation, and `prompt sub-status` reports the
effective saved `thinking` setting. The same flags apply to `prompt sub-continue`.
These additions are not in the original 5.23.0 release.

External jobs do not accept `--target` or the native-chat parameter
`--continue-branch-id`. A subagent cannot spawn or manage other subagents.
For T3-managed completion and session loading, see [Nexus ACP provider](acp-provider.md).

## Use the same route through MCP

No extra MCP server is needed. Use the connected vault's normal two-tool
interface. Discover `prompt sub`, `prompt sub-status`, and `prompt sub-cancel`
through `toolManager_getTools`, then call `toolManager_useTools` with your
stable session, workspace, memory, goal, and a CLI-style `tool` string.

For example, after choosing `Research` from discovery and replacing the model ID:

```json
{
  "workspaceId": "Research",
  "sessionId": "research-api",
  "memory": "Prepared a bounded draft review.",
  "goal": "Review unclear claims in the proposal.",
  "tool": "prompt sub --provider openai --model EXACT_MODEL_ID --task @brief --max-iterations 5",
  "values": {
    "brief": "Read Drafts/Proposal.md only. List three unclear claims and suggested edits. Do not change files or contact anyone."
  }
}
```

Use the returned branch ID in later `prompt sub-status` or `prompt sub-cancel`
commands with the same top-level session/workspace fields. See the
[two-tool architecture](two-tool-architecture.md) for the request contract.

## Tools, limits, and API billing

- `--toolset` preloads tool signatures so the agent can use them without a
  discovery round trip. It is **not a permission allowlist or a read-only
  sandbox**. State permitted actions in the brief.
- `--max-iterations` permits **1–50 model-requested tool calls**, default 10.
  It is not a dollar or token limit. One call can contain several commands or
  perform substantial work, including generation through an enabled app.
- API jobs use the selected provider's configured API key and organization
  balance. An active key does not prove promotional credits were granted or
  remain available. Eligible subscription credits must be claimed into the API
  organization that owns the key; purchased credits may be used after grants
  run out. Check your provider's billing page before sustained use.
- The provider receives the task, included context, and tool results used by
  the job. The agent's tool actions can cause additional requests through
  configured apps, just as they can in native chat.

For subscription-credit eligibility, consult the current
[OpenAI API-credit guidance](https://developers.openai.com/api/docs/guides/chatgpt-api-credits)
and [Claude monthly API-credit guidance](https://support.claude.com/en/articles/17154008-monthly-api-credits-for-max-ultra-and-team-plans).

For chat-driven local and remote delegation, see [Native chat](native-chat.md#subagents).
