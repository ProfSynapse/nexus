---
name: subagent
intent: Start an explicitly selected API subagent, retrieve its saved result, or cancel its work
tools: [prompt sub, prompt sub-continue, prompt sub-status, prompt sub-cancel, prompt list-models, memory list-workspaces]
---

# Playbook: subagent

Use for a user-authorized autonomous task that needs Nexus tools. A configured
direct OpenAI or Anthropic provider runs it, and Nexus saves a parent chat plus
the subagent conversation. The host agent can keep working while it runs.

## Prepare the task

Choose the vault and an existing workspace. Name a session and bind its
workspace on the first `use`; keep that scope for start, status and cancel.
If other work switches the CLI's remembered context, pass your original
`--session` and `--workspace` explicitly when returning to the job.

List current models with `prompt list-models` under that context. Choose an
exact model ID and direct `openai` or `anthropic` provider. Do not silently
substitute another provider/model, or retrieve the configured API key. Ordinary
API billing applies; keys alone do not prove any promotional credits remain.

Write a brief to a local UTF-8 file. Include the result expected, authorized
source paths and effects, and a stopping condition. Read-only instructions are
task constraints, not a permission sandbox. `--toolset` only preloads schemas.

## Start once, then retain the IDs

Replace the example vault, workspace and model with current values:

```bash
nexus use --vault practice --session api-task --workspace research \
  --memory "Starting the authorized note analysis." --goal "Complete the supplied bounded task" \
  -- prompt sub --task-file ./task.txt \
  --provider openai --model gpt-6.1-sol --max-iterations 5
```

`--task-file` is the CLI's normal file transport for the `task` value; the
file stays local to the caller until its text is sent to Nexus. Optional
`--context-files` are vault-relative note paths that Nexus reads as context.

Save `branchId`, `conversationId` and `parentConversationId`. The branch is
the subagent conversation; `conversationId` equals `branchId`. The parent is
listed in Nexus history as `External task:` and keeps the final reply.

The start result is acceptance, not completion. A disconnected CLI leaves the
job running in the open vault. Do not resubmit after a timeout or while it runs.

## Read or cancel the same job

```bash
nexus use --vault practice --session api-task --workspace research \
  --memory "The job has started; retaining its branch ID." --goal "Read its saved state and result" \
  -- prompt sub-status --branch-id '<returned-branch-id>'

nexus use --vault practice --session api-task --workspace research \
  --memory "This job is no longer needed." --goal "Stop the task-owned API job" \
  -- prompt sub-cancel --branch-id '<returned-branch-id>'
```

The outer `success` says whether status retrieval or cancellation succeeded.
Read the job's `status`, `result` and `error`:

- `running`: wait briefly before checking again; do not busy-poll or restart it.
- `complete`: the final result and transcript are saved.
- `max_iterations`: work stopped at its tool-call cap; partial output is saved.
- `cancelled`: the caller stopped it; completed API usage remains billable.
- `failed`: inspect the saved error before deciding on a new request.
- `interrupted`: execution ended during plugin shutdown or restart; saved
  progress is retained and no automatic rerun occurs.

Open the `External task:` parent in Nexus history, then use the task message's
branch arrow to open the saved subagent chat and continue the conversation.
To append a new turn programmatically, use `prompt sub-continue` with the
branch ID, new task and explicit provider/model under the original scope.
Rejecting an overlapping or interrupted turn is deliberate; inspect its saved
work before deciding what to do next. `prompt sub-status --include-messages true`
returns the saved user/assistant transcript. `--web-search true` on start or
continuation enables native provider web search.

External runs do not support `--continue-branch-id` or remote `--target`.
They cannot spawn or manage other subagents. With `nexus acp`, an ACP client
can manage prompts, cancellation and completion as a provider session.

For an external API turn, `--thinking-effort high` enables that exact reasoning
level without changing vault defaults. Accepted names are low, medium, high,
xhigh and max; the selected model must support the exact level. The same flag
works on `prompt sub-continue`. Alternatively, `--thinking-enabled true` uses
the inherited effort, while false disables thinking for the turn; never combine
false with an effort. Omit both on start to inherit vault agent defaults;
continuation retains saved chat thinking, falling back to defaults for legacy
chats. Unsupported
explicit requests fail before generation; status reports the saved `thinking`.

`--max-iterations` limits individual model-requested tool calls from 1 to 50
(default 10). It does not limit dollars, output tokens, or the work an inner
tool command can perform. Ask the user before materially expanding an
authorized task or its spending scope.
