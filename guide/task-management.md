# Task Management

![Ask Nexus to mark QA done and watch the task move from Todo to Done](../media/demos/chat-complete-qa.gif)

*Released Nexus 5.21.1 / Obsidian 1.14.5 with fictional data and real Anthropic chat. The agent opens the board and completes QA through chat; the status change was independently verified. Other task records, owners and deadlines stay unchanged. Board status does not show every dependency; inspect task details or tool results. [Watch the full workflow](visual-tour.md).*

![Task details showing Maya, the checked deadline and the meeting linked as Input](../media/screenshots/task-linked-note.png)

Workspace-scoped project and task management with DAG dependency tracking.

---

## Concepts

- **Projects** belong to a workspace and group related tasks
- **Tasks** belong to a project and can have subtasks, dependencies, priorities, assignees, due dates, and tags
- **Dependencies** form a directed acyclic graph (DAG) — Nexus prevents cycles and can compute next actions, blocked tasks, and topological order
- **Short task refs** give each task a compact human-facing alias like `T-1a2b3c4d` while the full UUID remains the storage key
- **Note linking** connects tasks to vault notes with a typed relationship, and the AI can now *read* those links when it lists or queries tasks

---

## Tools

| Tool | Purpose |
|------|---------|
| `task create-project` | Create a new project in a workspace |
| `task list-projects` | List projects in a workspace |
| `task update-project` | Update project name, description, or status |
| `task archive-project` | Archive a project (restorable) |
| `task create` | Create a task with optional dependencies, subtasks, priority, assignee, due date, and linked notes (with link type) |
| `task list` | List tasks in a project with filtering — returns each task's linked notes |
| `task update` | Update any task field, including adding note links |
| `task move` | Move a task between projects, or re-nest it under a different parent task |
| `task query` | DAG-aware queries on a project's tasks: `nextActions` (ready to start), `blockedTasks` (waiting on dependencies, with blockers), `dependencyTree` (full upstream/downstream graph for one task) |
| `task link-note` | Link a vault note to a task with a relationship type (reference / output / input) |
| `task open` | Open the native Task Board view in Obsidian, optionally preselecting a workspace, project, or search query |

---

## Short Task References

Task read surfaces now include a `taskRef` such as `T-1a2b3c4d`.

- `createTask` returns both the internal `taskId` and the short `taskRef`
- `listTasks` and `queryTasks` include `taskRef` on each returned task
- Prefer `taskRef` over the raw UUID when you call `updateTask`, `moveTask`, `linkNote`, or dependency-related operations

Nexus accepts either the full internal task ID or the short ref in the task operations that target an existing task, so you can keep later tool calls readable.

---

## Linked Notes

A task can point at vault notes, and each link carries a **type** describing the relationship:

| Link type | Meaning |
|-----------|---------|
| `input` | The task **consumes** the note — required source material or a precondition (a data-flow source) |
| `output` | The task **produces** the note — the artifact or result (a data-flow result) |
| `reference` | A related or contextual note the task does **not** consume — association only (the default) |

Set the type when you create a task (`linkedNotes` accepts either a plain path string, which defaults to `reference`, or an object `{ notePath, linkType }`), add or change links later with `linkNote` or `updateTask`, or manage them in the Task detail page's **Linked notes** section. Linked notes surface to the AI through `listTasks`, `queryTasks`, and when a workspace loads — so the model sees not just *which* notes relate to a task but *how*.

---

## Task board

Each column counts the tasks that match your filters and have that status. A parent appears as a heading above its subtasks. If no subtask appears under it in the parent's own column, you can edit or drag the parent there as a separate card. For example, when the last subtask moves to Done, an open parent stays in Todo.

To change an existing note link, edit the task, select **Input**, **Output**, or **Reference** under **Linked notes**, then choose **Save task**. If Nexus reports that only the task fields were saved, reopen the task and check the links before retrying.

---

## Settings UI

There is also a built-in management interface in **Settings &rarr; Nexus &rarr; Workspaces**. See [Workspace Memory](workspace-memory.md#task-management-ui) for details.

---

## Data Storage

Nexus stores task events in [workspace-specific files under your configured storage root](workspace-memory.md#workspace-memory) and uses a local SQLite cache for fast queries. Edits from chat tools and the settings UI operate on the same data.
