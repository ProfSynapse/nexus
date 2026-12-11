---
name: prompt
intent: Run a prompt (text or image) over your notes — inline or from your saved library — and optionally write the result back
tools: [prompt execute, prompt list, prompt get, prompt create, prompt list-models, prompt check-generated-artifact, content read, content write, memory list-workspaces, memory create-state]
---

# Playbook: prompt

Run an LLM (or image model) over vault content with `prompt execute`. Use it to
summarize/rewrite/extract across notes, draft new notes, or generate an image —
driving the prompt **inline** (one you write) or from a **saved prompt** in the
vault's prompt library, with **notes attached as context**, and optionally
**writing the result straight back** into a note.

For a tool-using autonomous task with a saved Nexus chat, use
`nexus playbook subagent` instead. `prompt execute` returns prompt results; it
does not create the same persistent subagent job. Check each item in `results`:
the batch's overall success can coexist with a failed individual request.

## The `prompt execute` shape

`prompt execute` takes **`--prompts`, a JSON array** of one or more request
objects (it's a batch tool). The fields that matter:

| Field | Purpose |
|-------|---------|
| `type` | `"text"` (LLM) or `"image"` (image model). **Required.** |
| `prompt` | the prompt text — **an inline prompt you write.** Required. (For a saved prompt, still give a `prompt`, or a short instruction; `customPrompt` supplies the template.) |
| `customPrompt` | **name or ID of a saved prompt** (from `prompt list`) to use as the template. |
| `contextFiles` | array of **vault-relative note paths to attach as context** (text requests). |
| `workspace` | workspace name — gather its context automatically (text requests). |
| `provider` / `model` | pick the model (see `prompt list-models`); defaults to your configured agent model. |
| `action` | write the result back: `{type: create\|append\|prepend\|replace\|findReplace, targetPath, start, end, …}`. |
| `savePath` / `aspectRatio` / `referenceImages` | image requests only. |
| `sequence` / `parallelGroup` / `includePreviousResults` / `contextFromSteps` | chain multiple requests. |

Full live schema: `nexus tools prompt execute`. Saved prompts: `prompt list`
(names/IDs) → `prompt get --id <name>` to inspect one; `prompt create` to add one.

## Protocol

1. **Name the session and load a workspace** (see the spine above) — once; later
   calls inherit both.
2. **Pick the driver**: write an **inline** `prompt`, or find a **saved** one with
   `prompt list` and pass its name as `customPrompt`.
3. **Attach the notes** the prompt should see via `contextFiles` (read them first
   if you need to confirm paths).
4. **Choose where the result goes**: omit `action` to get it on stdout (use
   `--json`), or set `action` to write it into a note.
5. **Run** `prompt execute --prompts '[ … ]'`. For images/audio/video it returns a
   job — poll `prompt check-generated-artifact`.
6. **Checkpoint** with `memory create-state`.

## Video editing through OpenRouter

Use `prompt generate-video` with `outputPath`, a style prompt, and exactly one
source: `sourceVideoPath` (vault-relative MP4, only models accepting video data
URLs) or a caller-supplied `sourceVideoUrl` (public HTTPS, desktop measurement).
Nexus never hosts files or creates links. Set `dryRun: true` first: inspect source
sample counts/timing, aspect ratio, encoded size, hashes, privacy routing and price.
Then submit the same request with `dryRun: false`. Media goes to OpenRouter and
the selected provider; `allowTraining` defaults to false (`data_collection: deny`).
This excludes training-capable routes; it does not prevent retention.

`task` defaults to `edit` with a source; `extend` adds a segment. Model rules,
`referenceImages`, first/last frames and seeds follow the configured declarations.
Never assume frame preservation: compare `sourceMetadata` and `outputMetadata`.
Frame counts come from MP4 sample tables, not duration multiplied by a guessed fps.
Nexus does not crop, pad, resample, or trim footage. Non-fragmented MP4 only.
Local bytes are capped at 12 MiB per file and the complete JSON at 20 MiB:
**Nexus limit (the provider publishes none)**. A provider can still refuse less.
Use the saved artifact job ID after a timeout or download error; never submit a
second paid job to recover the first.

## Quoting the JSON

The `--prompts` value is JSON, so it carries literal double-quotes. Put it after
the structured `--` delimiter as one argument:

- Bash/zsh: single-quote the compact JSON normally: `'[{"type":"text",…}]'`.
- Windows PowerShell: native argument marshalling needs each literal JSON quote
  tripled inside the single-quoted value: `'[{"""type""":"""text""",…}]'`.

Use top-level `--dry-run` to inspect the reconstructed `tool` string without
connecting or executing. If quoting fights you, use a saved `customPrompt` so
the inline JSON stays small.

## Worked examples

All three examples share one session. Example A is the first call, so it names
the session and the workspace once; B and C omit both and inherit them.

**A — inline prompt, one note as context, result to stdout:**

```
nexus use \
  --json --session prompt-run --workspace research \
  --memory "summarizing the auth flow note" --goal "get a 3-bullet summary" \
  -- prompt execute --prompts '[{"type":"text","prompt":"Summarize this note in 3 bullets","contextFiles":["Projects/Auth/flow.md"]}]'
```

**B — saved prompt + note context, write the result back into a note:**

`customPrompt` supplies the **system** prompt; `prompt` is still required and is
the **user** message. They are different roles, not alternatives — a request with
`customPrompt` and no `prompt` sends the model no instruction to act on.

```
# find the saved prompt's name (session + workspace inherited from A)
nexus use \
  --memory "looking for my weekly-review prompt" --goal "list saved prompts" \
  -- prompt list

# run it over this week's notes and append the output to the review note
nexus use \
  --memory "have the daily notes; running weekly-review" --goal "append a weekly review" \
  -- prompt execute --prompts '[{"type":"text","customPrompt":"weekly-review","prompt":"Write the weekly review from the attached daily notes.","contextFiles":["Daily/2026-07-14.md","Daily/2026-07-15.md"],"action":{"type":"append","targetPath":"Reviews/2026-W29.md"}}]'
```

**C — image, saved to the vault:**

```
nexus use \
  --memory "need a logo asset" --goal "generate a logo image" \
  -- prompt execute --prompts '[{"type":"image","prompt":"a minimalist logo, teal on white","savePath":"Assets/logo.png","aspectRatio":"1:1"}]'
# then poll:
nexus use \
  --memory "waiting on the logo" --goal "check image generation status" \
  -- prompt check-generated-artifact "<job-id>"
```

## Pitfalls

- **Forgetting `type`/`prompt`** — both are required on every item.
- **JSON quoting** — use ordinary compact JSON in Bash/zsh; triple each literal
  `"` for Windows PowerShell as shown above. Confirm with `--dry-run`; prefer
  `customPrompt` for anything reusable.
- **`contextFiles` are vault-relative** — the same confinement as everywhere;
  no `..`/absolute.
- **A bad `model`/`provider`** — check `prompt list-models` first.
- **Media is async** — `type: image`/`generate-*` returns a job; poll
  `prompt check-generated-artifact`, don't expect the bytes inline.
- **`action` overwrites** — `replace` needs anchor text (`start`/`end`); `create`
  refuses to clobber; append/prepend are safe additive writes.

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
