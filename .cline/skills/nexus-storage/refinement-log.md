# Refinement log

Append-only record of changes made by `protocols/self-refine.md`. Newest on top.

2026-09-18 | Second entry for the same session, added because the knowledge was
already established and deferring it to "a future session that touches storage" would
have lost it. Two rules govern the cache save path that are visible in no single file:
that nothing may reach the blob store after `close()` returns (Rebuild Cache runs
stopAutoSave, close, remove, reopen, so a surviving save writes the removed blob back
and the rebuild silently does nothing), and that no `await` may precede the export
(which is what makes the write generation capture sound). Both had to be reasoned out
from source while implementing the single-flight save. One drafted claim was corrected
against the tree first: `exportDatabase` is not the first statement of `saveDatabase`,
console suppression is, so the invariant is the absence of an `await` before it, not
its position. | Added the section "A save outlives its caller, and must not outlive
the database" to `references/storage-model.md`. | `references/storage-model.md`,
`refinement-log.md`.

2026-09-18 | Adding a data-at-risk ceiling to the embedding save cadence required
knowing whether a resolved `db.save()` is a durability point for the caller's own
writes: if it were not, the success counter would have been measuring fiction and
`markSaveSuccess()` would have needed a different signal. The skill was silent, so
answering it meant reading `saveToFile`, `startSave`, `scheduleFollowUpSave`,
`markDirty` and the write generation pair. The answer is yes, with two silent
exceptions, one of which (a cancelled follow-up resolves without writing) was missed
on the first reading and only found while drafting this entry. | Added the entry
"`await db.save()` returned, so the rows are on disk" to `references/failure-modes.md`,
covering the three branches, the cancelled-follow-up case and why `hasUnsavedChanges()`
can stay true after a successful save. Two weaker candidates were rejected as stale
counts or as facts that belong beside the tunable they describe. |
`references/failure-modes.md`, `refinement-log.md`.
2026-09-18 | A user hit `RangeError: Array buffer allocation failed` during
background indexing on a large vault, reported by the plugin as
`[IndexingQueue] Failed to embed <path>`. Nothing in this skill pointed at
persistence: `failure-modes.md` had no entry for an allocation failure, and
`storage-model.md` described the export path without its cost. The diagnosis
had to be rebuilt from the source, and the misleading log line meant the first
hypothesis was the embedding provider. Separately, `storage-model.md` said the
SQLite cache is rebuildable without saying that embeddings are not in the event
store, which makes a rebuild cost a full re-embed of the vault in provider API
calls. Both gaps invite an expensive wrong move. | Added the allocation-failure
symptom entry to `failure-modes.md` (the stack is the tell, the two aggravators
to check first, which statistics confirm it, and fix at the persistence layer
rather than catching the RangeError at the call site), and a "rebuildable does
not mean cheap" section to `storage-model.md`. Measurements behind both are in
the SQLite cache persistence spike findings under the repository’s docs/plans directory. |
`references/failure-modes.md`, `references/storage-model.md`,
`refinement-log.md`.
<!-- YYYY-MM-DD | observation | change made | file(s) touched -->

2026-08-24 | A 2026-08-21 entry below repointed this skill's validator command at
`.codex/skills` on the premise that the `.claude/skills` mirror had been removed.
The premise was false: `scripts/sync-agent-context.mjs` copies `.skills/` into all
three mirrors byte-for-byte with no path rewriting, so both mirrors exist and a
mirror-local path cannot survive a sync — the edit only produced drift. | Restored
the canonical `.claude/skills` path used by the rest of the skills (63 references
to 0). Edit `.skills/` and run `npm run sync:skills`; never edit a mirror. |
`protocols/self-refine.md`, `refinement-log.md`.

- 2026-08-23 | A failed vault-root migration left SQLite state metadata visible
  to `list-states` while `load-state` could not read the intact `state_saved`
  body in the destination shard. Fresh states worked only from the repository's
  in-memory cache. The symptom map had no entry for this split read policy. |
  Added a failure-mode entry that checks the persisted migration state, proves
  metadata/event/cache behavior separately, forbids shard repair by hand, and
  records the destination-first read invariant for every migration phase. |
  references/failure-modes.md.
- 2026-08-21 | The terminal validation recipe still targeted the removed
  `.claude/skills` mirror, while this repository owns project skills under
  `.codex/skills`; following the stale path cannot validate the skill. | Pointed
  the recipe at the live project skill and made skill-crafter installation
  resolution explicit. | `protocols/self-refine.md`, `refinement-log.md`.

- 2026-08-21 | Receipt review exposed a gap between JSONL-first durability and
  ownership: two service instances can both read a missing receipt, append a
  start, and dispatch when the SQLite `INSERT OR IGNORE` result is discarded. |
  Clarified that write ordering is not mutual exclusion and documented the
  two-owner/barrier proof required for an atomic claim. |
  `references/storage-model.md`, `refinement-log.md`.

- 2026-08-21 | Invoking the Obsidian `nexus:rebuild-cache` command from the CLI
  returned successfully after opening its confirmation modal, so the first live
  receipt test incorrectly treated a pending user decision as a completed
  rebuild until the user pressed the button. | Made confirmation of the in-app
  modal an explicit part of the real replay gate. | protocols/persist-new-data.md.

- 2026-08-14 | The hydration-gate entry said "await `waitForQueryReady()`", and the
  notes-index startup did exactly that and still failed: the background startup
  rebuild never left the `running` phase, so the gate resolved false after its 120s
  idle timeout, and the caller discarded the boolean and ran DDL against a
  connection that (when init had failed) did not exist — surfacing as an
  unattributable "Database not initialized". The guidance covered the call but not
  the two ways it does not help. | Added a symptom entry for the gate that never
  opens / whose answer is discarded, with the cold-start reproduction (delete the
  `nexus-cache-blob-store` IndexedDB database, restart) that a plugin reload cannot
  produce. | references/failure-modes.md.

- 2026-08-14 | Improve-skill pass: the skill was one prose file with no procedure,
  no progressive disclosure and nothing that verified it. Verifying the three-step
  schema claim against the tree turned up a fourth edit nobody had documented —
  `SCHEMA_SQL` stamps `schema_version` at the end of the template, so fresh
  installs skip migrations entirely. | Split into a router plus protocols,
  references and a schema-consistency script that checks the version stamp
  mechanically. | SKILL.md, all of protocols/ and references/, and
  scripts/check_schema_consistency.py.

- 2026-08-14 | A bulk import (301 files) plus a reload produced 12+ uncaught
  "Database not initialized" errors, and `diagnose-storage.md` had no entry for
  storage errors raised *by a dead plugin instance* — its bisection assumes the
  data is missing, not that the writer is a ghost. Two session-costing details
  were absent: `ServiceContainer.clear()` only calls `cleanup()` (a `stop()`
  method is dead code), and an instance-level patch on the cache manager records
  nothing because the failing caller holds the previous instance. | Added the
  symptom entry with both survivor shapes, the listener-count probe, and the
  prototype-patch attribution trick. | references/failure-modes.md.

- 2026-08-15 | Fixing permanent workspace deletion: the "Data reappeared after a
  rebuild" entry pointed at a missing deletion event, but the delete already
  appended one and the data came back anyway. Three facts the skill did not
  carry decided the bug, and each cost a source read: the applier handling the
  tombstone was narrower than the live delete, FK enforcement is off so no
  declared `ON DELETE CASCADE` ever fires (`grep -rn "foreign_keys" src/`
  returns nothing), and a workspace owns two streams — `workspaces/ws_<id>` and
  `tasks/tasks_<id>` — so a tombstone in one says nothing about the other. |
  Sharpened the entry with the three additional conditions and named
  `rebuildCache()` plus a per-table count in the running app as the check.
  | references/failure-modes.md.

- 2026-10-03: No change. Durable settings authority and the real SQLite rebuild test followed the existing persistence/rebuild protocol.
- 2026-10-07 | Remote jobs use existing branch metadata and deterministic message IDs; isolated real-app JSONL replay restored job and delivery state. | No procedure change.

- 2026-10-07 | Live SQLite rejected metadataJson although the TypeScript row interface declared it. Source DDL had no message metadata column. | Added schema v18 and fresh/upgrade/replay checks in implementation; no skill procedure change, since change-schema already requires both actual runtime paths.

- 2026-10-07 | OpenClaw persists a prepared native session and submission marker before network dispatch; ambiguous acknowledgements recover by identity without replay. Same-adapter claims and terminal-state merges have race regressions. | No change to procedure; existing source-of-truth and replay guidance applied.

- 2026-10-09 | Accounting and Anthropic search history use message metadata, but metadata-only updates were omitted by repository dirty checks, update events, and replay. | Added create-versus-update guidance to persist-new-data; implementation now carries metadata changes without a new schema. Repository/applier regressions cover reload and replay with simulated I/O; a real Obsidian cache rebuild was unavailable because the CLI is not installed.

## 2026-10-09 — Conversation context handoff
- Observation: model, effective context window and frontier fit existing conversation metadata and can use one event-backed metadata update.
- Change: no protocol change; followed persist-new-data. Live cache rebuild remains unverified because the Obsidian CLI is unavailable in this environment.

## 2026-10-09 — Retry metadata replacement
- Observation: preserving omitted metadata for accounting patches also retained stale provider replay blocks when regenerating an answer.
- Change: verified omission/patch separately from explicit regeneration replacement, using the existing metadata persistence contract. No protocol change needed.

## 2026-10-13 — Accordion preference

- No change: the persist-new-data protocol correctly routed this UI preference to plugin settings. Existing Settings save/load preserved it; no event-store or schema change was needed.
- 2026-10-13 | A working Anthropic runtime key differed from saved settings with secure storage disabled. Normal save restored equality and HTTP 200, but reload reproduced HTTP 401. Version-only save traces and physical-file watches matched incoming Obsidian Sync downloads; the user confirmed a second computer was open. The workflow scheduler saved its entire stale settings snapshot every minute. | Added settings-specific diagnosis and field-scoped background persistence guidance to failure-modes.md; credentials do not use the JSONL/cache rebuild path.

- 2026-10-13 follow-up: Added native external-settings callback and independent-owner/restart verification guidance. Obsidian forum report https://forum.obsidian.md/t/obsidian-sync-and-plugin-preferences-being-overwritten/46655 describes the same stale-memory overwrite; https://docs.obsidian.md/Reference/Manifest documents the folder/ID requirement for the callback. The patch keeps background checkpoint writes field-scoped and merges only local user edits; it does not claim a cross-device transaction.

## 2026-10-13 — thinking disclosure implementation

Targeted chat message writes continue through the existing adapter/repository event path; no schema or event-type additions. Missing targets fail explicitly. Existing storage guidance applied without a protocol correction; no change.

## 2026-10-14 — Rebuild left stale reads; replay deleted same-name workspaces

- Observation: "Rebuild cache" left `getWorkspace` answering from the QueryCache, and `WorkspaceEventApplier` replayed a same-name, different-id `workspace_created` with INSERT OR REPLACE, deleting the other workspace. Neither symptom was in failure-modes.md, and the "first wins" rule was order-dependent because shards replay in listing order.
- Change: added the "old value is still shown until reload" entry to references/failure-modes.md.
- Files: references/failure-modes.md, refinement-log.md

## 2026-10-20 — New event type, older devices, and replay order

- Observation: adding `message_tool_call_upserted` needed three facts that were in no reference. Older appliers skip an unknown type and mark it applied. `message_updated` merges field by field. Same-millisecond events replay in random-UUID order. Separately, the cache-rebuild cost note ("Rebuildable does not mean cheap") is what kept the planned trace-compaction migration from triggering a rebuild.
- Change: added the "I added an event type" entry to references/failure-modes.md.
- Files: references/failure-modes.md, refinement-log.md


## 2026-10-24 — Compaction state in existing conversation metadata

- No protocol change: the full saved checkpoint, tool references and retained-turn reserve use the existing conversation metadata event path, requiring no schema or new event. The real test vault's confirmed Rebuild cache retained identical checkpoint metadata and the separate createState record; plugin reload restored the state and fresh tool schemas. A regression covers the conversation_updated applier's metadata payload. Replaced ambiguous repo-document references with a repo-root discovery command so generated skill copies remain portable.


## 2026-10-24 — Bounded recent goal/memory snapshot

- Existing conversation metadata carries a bounded snapshot of original goal/memory trace entries and their trace IDs; no event type, table or storage root was added. Reads await query readiness and use the same workspace/session without a workspace-wide fallback. Failed optional lookups retain only a matching prior snapshot and mark it unavailable. The facade's trace reader is getTraces; its nested trace repository is private. Native-chat call arguments also preserve original goal/memory evidence when no separate MCP trace was written; merge that evidence into the bounded snapshot. No protocol change.

## 2026-11-23 — Cache recovery after a failed export (#448)

- Rebuild could fail while saving the snapshot it was about to remove. Updated the close sequence in `references/storage-model.md` to document discarding unsaved changes after draining the active blob write.

## 2026-12-10 — Desktop SQLite cache persistence

Updated the backend layout, save and close rules, and allocation diagnostics after reproducing a whole-image WASM export failure and verifying a file-backed cache above 2 GiB.

The in-app upgrade caught a worker host-detection failure specific to Electron. Added the error and its regression test to `references/failure-modes.md`.

- 2026-12-11: Owner-reported source-edit rejection showed a dry-run pass was being read as provider acceptance. Added recorded-discovery task-control/body tests, refusal auditing and accepted keys/kinds evidence. Testing mock-honesty reference now distinguishes discovery, validation and acceptance. No paid/live model verification authorized; in-app dry runs remain local.

- 2026-12-11: Video billing read found a zero BYOK platform fee with no direct provider charge. Added source-aware billing and cached completed-job regression tests. Testing mock-honesty now distinguishes platform fees from a full job cost. No generation submission or upload authorized.
