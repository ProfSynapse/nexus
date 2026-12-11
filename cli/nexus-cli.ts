#!/usr/bin/env node
/**
 * nexus — local CLI bridge to a running Nexus (Obsidian) vault, no MCP client config.
 *
 * Discover:  nexus tools [selector]
 * Execute:   nexus use --memory "…" --goal "…" -- <agent action --flags>
 * Inspect:   nexus context | nexus vaults | nexus doctor
 *
 * It connects to the same unix socket connector.js uses (/tmp/nexus_mcp_<vault>.sock),
 * speaks the two-tool protocol (toolManager_getTools / toolManager_useTools), prints the
 * result, and exits. Spike scope per docs/plans/local-cli-agent-bridge-plan.md §9 step 1:
 * self-contained (node builtins only), macOS/Linux sockets only.
 *
 * The CLI holds no state and fills no defaults (#214): `--workspace` and `--session`
 * are sent only when given, and the server remembers them per vault — pass each once.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { McpLineClient, McpToolResult, parseTimeoutEnv } from './mcpLineClient';
import { playbooksDir, parseFrontmatter, listPlaybooks } from './playbooks';
import { buildPlaybookEnvelope, buildToolsEnvelope, buildUseEnvelope } from './envelope';
import { NEXUS_CONTEXT_RESOURCE_URI, formatContextSnapshot, parseContextSnapshot } from './context';
import { NEXUS_BUILD_RESOURCE_URI, parsePluginBuildSnapshot, formatPluginBuildSnapshot } from './version';
import { parseBuildIdentity } from '../src/utils/buildIdentity';
import {
    hydrateToolContentArgv,
    parseOuterArgs,
    partitionUseArgv,
    resolveUseCommand,
    suggestVerb,
    VERBS,
} from './commandLine';
import {
    listVaultSockets,
    NAME_PREFIX,
    UNIX_SOCK_DIR,
    UNIX_SUFFIX,
    WIN_PIPE_DIR,
    VaultSocket,
    formatAvailableVaults,
    isOwnUnixSocket,
    readVaultNotes,
    resolveVaultByCwd,
    toRealPath,
} from './vaultDiscovery';

// Transport endpoints mirror connector.ts exactly:
//   macOS/Linux: unix domain socket  /tmp/nexus_mcp_<vault>.sock
//   Windows:     named pipe          \\.\pipe\nexus_mcp_<vault>
const IS_WIN = process.platform === 'win32';
/** Mirror of connector.ts sanitizeVaultName — MUST stay identical. */
function sanitizeVaultName(name: string): string {
    if (!name) return '';
    return name
        .toLowerCase()
        .replace(/[^\w\s-]/g, '')
        .replace(/\s+/g, '-')
        .replace(/-+/g, '-');
}

/** Build the transport path for an already-sanitized vault name. */
function vaultSocketPath(sanitized: string): string {
    return IS_WIN
        ? `${WIN_PIPE_DIR}${NAME_PREFIX}${sanitized}`
        : `${UNIX_SOCK_DIR}/${NAME_PREFIX}${sanitized}${UNIX_SUFFIX}`;
}

function resolveVault(requested?: string): VaultSocket {
    const want = requested ?? process.env.NEXUS_VAULT ?? undefined;
    if (want) {
        // Explicit selection: build the path directly and attempt to connect. This works
        // even where enumeration is unreliable (e.g. the Windows pipe namespace); a dead
        // endpoint surfaces a clear connect error from the client.
        const s = sanitizeVaultName(want);
        const p = vaultSocketPath(s);
        if (!IS_WIN && existsSync(p) && !isOwnUnixSocket(p)) {
            throw new Error(`Refusing to connect: ${p} is not owned by the current user.`);
        }
        return { name: s, path: p };
    }
    const sockets = listVaultSockets();
    if (sockets.length === 0) {
        throw new Error('No open Nexus vaults found. Is Obsidian running with Nexus? Or pass --vault <name>.');
    }
    // Running from inside a vault's folder selects that vault. Each plugin publishes its
    // folder beside its socket; the innermost containing folder wins when vaults nest.
    const byCwd = resolveVaultByCwd(toRealPath(process.cwd()), readVaultNotes(sockets));
    if (byCwd) return byCwd;
    if (sockets.length === 1) return sockets[0];
    throw new Error(
        `Multiple vaults open: ${sockets.map((x) => x.name).join(', ')}. ` +
        'Run from inside a vault folder to select it, or pass --vault <name>.'
    );
}

function printToolResult(result: McpToolResult, asJson: boolean): number {
    if (asJson) {
        process.stdout.write(JSON.stringify(result, null, 2) + '\n');
        return result.isError ? 1 : 0;
    }
    const text = (result.content ?? [])
        .filter((c) => c.type === 'text' && typeof c.text === 'string')
        .map((c) => c.text)
        .join('\n');
    const out = text || JSON.stringify(result, null, 2);
    if (result.isError) {
        process.stderr.write(out + '\n');
        return 1;
    }
    process.stdout.write(out + '\n');
    return 0;
}

// `nexus --help` is the AUTHORITATIVE, always-current operating manual: it ships
// with the binary, works offline (no socket), and is regenerated on every rebuild —
// so SKILL.md can stay thin and defer here instead of duplicating volatile reference.
// The live per-vault tool catalog lives in `nexus tools`; task recipes in `nexus playbook`.
function buildUsage(): string {
    // Playbook list is generated from what's installed, so it never goes stale.
    let playbookLines: string;
    try {
        const books = listPlaybooks(playbooksDir());
        playbookLines = books.length
            ? books.map((b) => `    ${b.name.padEnd(11)}${b.intent}`).join('\n')
            : '    (none installed — re-run the Nexus CLI installer)';
    } catch {
        playbookLines = '    (run `nexus playbook` to list)';
    }

    // Help remains useful without a running vault, but when discovery is available it
    // should answer the immediate follow-up question: which value can I pass to --vault?
    let availableVaultLines: string;
    try {
        availableVaultLines = formatAvailableVaults(readVaultNotes(listVaultSockets()));
    } catch (error) {
        availableVaultLines = `  (could not enumerate: ${(error as Error).message})`;
    }

    return `nexus — drive a running Nexus (Obsidian) vault from the shell (no MCP config)

Plugin build: UNKNOWN in offline help. Read the selected vault's live source
commit and CLEAN / DIRTY / UNKNOWN state with nexus version --vault <name>.

Two verbs: DISCOVER what you can do, then EXECUTE. Discovery returns schemas, never
vault content — don't loop it hunting for data. Search/list return LOCATIONS; read
before you act. You cannot escape the vault (no ../~/absolute paths).

COMMANDS
  nexus tools [selector...]          DISCOVER — tool schemas (getTools). Drill down:
                                       nexus tools                   all agents (catalog)
                                       nexus tools storage           one agent's tools
                                       nexus tools storage list      one tool, full arg schema
                                       nexus tools "storage list, content read"   several
  nexus use [context] -- <command>    EXECUTE a tool (useTools). See CONTEXT below.
  nexus playbook [name]              Task primer: recipe + your workspaces + preloaded
                                     tools, in one call. \`nexus playbook\` lists them.
  nexus context [--json]             What this vault remembers for the CLI: current
                                     session and its workspace (read-only)
  nexus vaults                       List open Nexus vaults (live sockets + vault folder)
  nexus doctor [--vault <name>]      Check connectivity and SQLite cache persistence
  nexus version [--vault <name>]     Read the running plugin's source build (alias: --version)
  nexus --help                       This manual

AVAILABLE VAULTS  (live; refreshed whenever help runs)
${availableVaultLines}

CONTEXT (flags on \`use\`; \`tools\` accepts them too. \`playbook\` reads only
         --workspace/--session/--vault and fills memory/goal for you)
  --memory "<text>"       REQUIRED — rolling summary of what you've done/learned
  --goal "<text>"         REQUIRED — this call's objective, one sentence
                          (empty or placeholder like "N/A" is REJECTED with a steer)
  --workspace <name|id>   PASS ONCE — the vault remembers it per session. A fresh
                          session must choose: pass --workspace once, or run
                          \`memory load-workspace <name>\`; every later call in that
                          session inherits it. Nothing defaults silently: an unbound
                          session's \`use\` fails with a steer (only \`memory
                          list-workspaces\` / \`load-workspace\` / \`create-workspace\`
                          run unbound).
  --session <name>        PASS ONCE — the vault remembers the CLI's current session.
                          Omit it and the CLI continues where it left off (or runs as
                          "nexus-cli" if it never chose). Pass a different name once
                          to switch. \`nexus context\` shows both.
  --constraints "<text>"  optional guardrails
  --operation-id <id>     optional stable retry identity; reuse only for the exact same command
  --vault <name>          target a vault (else: $NEXUS_VAULT; else the open vault whose
                          folder contains the current directory; else the single open one)
                          (a tool call may run up to 10 minutes — image edits and
                          slow models take a while; $NEXUS_CLI_TOOL_TIMEOUT_MS overrides)
  --json                  print the raw JSON result
  --dry-run               print the reconstructed request; do not connect or execute

WORKSPACE WORKFLOWS
  Workspace discovery lists workflows you can preload. Choose one explicitly:
    nexus use --memory "preparing this workspace" --goal "load its selected setup" -- memory load-workspace "<workspace>" --workflow "<name-or-id>"
  The optional --workflow tool flag loads instructions, skill resource locations,
  and full schemas for their required tools. Loading does not execute the workflow.
  A workspace-only load clears the workflow selection; there is no default workflow.
  Use \`memory run\` to execute. Preloaded full schemas satisfy discovery for those
  tools; discover additional signatures with \`nexus tools\` as needed.
  Skills are core tools. Settings -> Nexus -> Instructions manages prompts and
  skill packages; provider import and sync-back preferences are separate.

CONTENT INPUT (CLI-only flags after the \`--\` delimiter; work for ANY tool flag)
  --<flag>-stdin          read that flag's value from standard input, e.g.
                          --content-stdin, --conversation-context-stdin
  --<flag>-file <path>    read that flag's value from a local file, e.g.
                          --content-file note.md, --description-file body.md
                          (one -stdin per command; several -file are fine; don't
                          also pass the flag directly)

CLI SYNTAX
  • Canonical form: context flags first, then \`--\`, then one tool command as normal
    shell arguments. Commands are kebab-case (content set-property, memory load-workspace).
    Multiword values need only one shell quote layer: --workspace "NeuroAI Mapping".
  • Everything AFTER \`--\` belongs to the tool; everything BEFORE it is context.
  • A tool's REQUIRED argument is positional — just write the value:
    \`memory load-workspace "NeuroAI Mapping"\`, not \`--workspace "NeuroAI Mapping"\`.
    Positional never collides with a context flag of the same name, so prefer it.
    (\`--workspace\` after \`--\` still parses identically; it is just easy to confuse
    with the \`--workspace\` context flag, which scopes the call instead.)
  • Context flags may go before or after the verb — \`nexus --vault V use ...\` and
    \`nexus use --vault V ...\` are equivalent.
  • The legacy one-string form remains supported. On Windows PowerShell, nested double
    quotes can be consumed before Node receives them; prefer the canonical \`--\` form.
  • For multiline Markdown or text containing embedded quotes, keep the payload out of
    shell argv with a transport flag — works for ANY tool flag, not just --content:
    \`Get-Content -Raw note.md | nexus use ... -- content write --path X.md --content-stdin\`,
    \`nexus use ... -- memory create-state --name "X" --conversation-context-file ctx.md …\`.
    Multiline argv still parses if you must inline it; quotes around the value are enough.
  • Paths are vault-relative. "..", "~", absolute paths are rejected; a leading "/" is
    stripped. You cannot read or write outside the vault.
  • Arrays: --tags "[work, urgent]". Wikilinks keep brackets: --links "[[[A]], [[B]]]".
  • content replace is pattern-anchored {path, start, end, content} — start/end are
    exact ANCHOR TEXT from the note, not line numbers. Read the note first. (insert
    handles append/prepend.)

GOTCHAS
  • \`nexus tools\` returns schemas, not data — never loop it for content.
  • Search/list return locations (path + score) — follow every hit with \`content read\`.
  • \`content read\` requires a start line: content read --path X --start-line 1 (1 = top).
  • ALL flags are kebab-case — camelCase (e.g. --newPath, --activeTask) is rejected as
    an unknown flag; use --new-path, --active-task. Get exact flags from \`nexus tools <tool>\`.
  • Context fields (--memory/--goal/--session/--constraints/--operation-id/--vault) go before \`--\`.
    Putting one after it is rejected with a steer. \`--workspace\` is the one exception
    (it is also a real tool flag) — so pass tool values positionally and it can never
    be misread as context.
  • Unknown or camelCase context flags are rejected, not ignored: --workspaceId,
    --dryRun, and typos like --vualt fail with a suggestion instead of silently
    doing nothing. Tool flags are only recognized after \`--\`.
  • --memory/--goal are enforced — send real values or the call is rejected.
  • "This session has no workspace yet" means choose once: \`--workspace <name>\` on
    this call, or \`memory load-workspace <name>\` in its own call (not batched with
    other commands; if none fits, \`memory create-workspace\` first, then load it).
    Then drop --workspace; the session inherits it. Repeating
    --workspace on every call is harmless but unnecessary. \`--workspace default\`
    is the global workspace — pass it deliberately, never as a placeholder.
  • --session works the same way: choose once, then omit. Two different --session
    names are two different sessions with their own remembered workspace.
    \`nexus context\` shows what the current vault remembers; a plugin reload
    keeps it.
  • Media generation is async — \`prompt generate-image\` / \`generate-audio\` /
    \`generate-video\` return a job; poll \`prompt check-generated-artifact "<job-id>"\`.
  • API subagents: \`nexus playbook subagent\` covers explicit OpenAI/Anthropic
    jobs with saved chats. Keep the returned branch ID and original scope for
    \`prompt sub-status\` / \`prompt sub-cancel\`; a CLI timeout does not stop a job.
  • States: the AI gets archive (reversible), not delete.
  • A \`.base\` is a saved query, not a note: \`base read\`/\`base write\`/\`base update\`
    handle the file (write creates, update modifies, both validate and reject with the
    list of errors before touching disk); \`base analyze\` runs it and returns the rows
    a user would see.
  • No open vault → the socket is absent; open Obsidian with Nexus. Multiple open →
    run from inside a vault's folder (cwd selects it) or pass --vault <name>.

TOOL CATALOG
  Core agents (always on): content, storage, search, canvas, task, memory, prompt, ingest, skills.
  Vault-gated: base — reads and writes \`.base\` files (Obsidian Bases) and runs them.
  Present only when Bases is enabled in that vault, so confirm with \`nexus tools\`
  before offering it; enabling it takes a plugin reload.
  Apps (opt-in, per vault): composer, data, elevenlabs, web — appear only when
  enabled. The live, authoritative catalog for THIS vault is always: nexus tools

PLAYBOOKS  (nexus playbook <name>)
${playbookLines}

EXAMPLES
  nexus tools "content read, search content"
  # first call of a fresh session: choose the session and workspace ONCE...
  nexus use --session daily-audit --workspace "My Notes" --memory "auditing notes" --goal "read today's daily" -- content read --path Daily/2026-07-17.md --start-line 1
  # ...then omit both; this call runs in daily-audit / "My Notes"
  nexus use --memory "read today's daily; checking the root" --goal "list vault root" -- storage list
  nexus use --vault "My Notes" --dry-run --memory "resuming research" --goal "load workspace" -- memory load-workspace "NeuroAI Mapping" --limit 1
  nexus use --memory "reviewing saved views" --goal "see what the Tasks base returns" -- base analyze "Bases/Tasks.base" --limit 20
  nexus context
  nexus playbook vault-work
`;
}

async function withClient<T>(vaultName: string | undefined, fn: (c: McpLineClient) => Promise<T>): Promise<T> {
    const vault = resolveVault(vaultName);
    const client = new McpLineClient(vault.path, {
        toolCallTimeoutMs: parseTimeoutEnv(process.env.NEXUS_CLI_TOOL_TIMEOUT_MS)
    });
    await client.connect();
    try {
        await client.initialize();
        return await fn(client);
    } finally {
        client.close();
    }
}

async function main(): Promise<number> {
    const argv = process.argv.slice(2);
    const { outerArgv, toolArgv } = partitionUseArgv(argv);

    // Help must survive a malformed command line — a caller that mistyped a flag
    // needs the manual more than it needs the error. Checked against outerArgv so
    // a `--help` inside the tool command isn't mistaken for a request for it.
    if (outerArgv.length === 0 || outerArgv.includes('--help') || outerArgv.includes('help')) {
        process.stdout.write(buildUsage());
        return 0;
    }

    // Context parsing is strict: every rejection below replaces a former silent
    // misparse that reached the vault as a different call than the one intended.
    let positionals: string[];
    let flags: Record<string, string | boolean>;
    try {
        ({ positionals, flags } = parseOuterArgs(outerArgv));
    } catch (error) {
        process.stderr.write(`Error: ${(error as Error).message}\n\nRun \`nexus --help\` for the manual.\n`);
        return 2;
    }

    if (flags.version === true && positionals.length && positionals[0] !== 'version') {
        process.stderr.write('Use nexus --version without another command.\n');
        return 2;
    }
    const cmd = flags.version === true ? 'version' : positionals[0];
    const asJson = flags.json === true;
    const vaultFlag = typeof flags.vault === 'string' ? flags.vault : undefined;

    if (cmd === 'version') {
        try {
            return await withClient(vaultFlag, async client => {
                const snapshot = parsePluginBuildSnapshot(await client.readResource(NEXUS_BUILD_RESOURCE_URI));
                process.stdout.write(asJson ? JSON.stringify(snapshot, null, 2) + '\n' : formatPluginBuildSnapshot(snapshot));
                return 0;
            });
        } catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            process.stdout.write(asJson ? JSON.stringify({ vault: vaultFlag ?? null, pluginBuild: parseBuildIdentity(undefined), error: message }, null, 2) + '\n' : 'Nexus plugin build: UNKNOWN; ' + message + '\n');
            return 1;
        }
    }

    if (!cmd) {
        process.stdout.write(buildUsage());
        return 0;
    }

    if (cmd === 'vaults') {
        const sockets = listVaultSockets();
        if (sockets.length === 0) {
            process.stdout.write('No open Nexus vaults. Is Obsidian running with Nexus enabled?\n');
            return 0;
        }
        for (const s of readVaultNotes(sockets)) {
            process.stdout.write(`${s.name}\t${s.path}${s.basePath ? `\t${s.basePath}` : ''}\n`);
        }
        return 0;
    }

    if (cmd === 'doctor') {
        return withClient(vaultFlag, async (client) => {
            const tools = await client.listTools();
            process.stdout.write('OK — connected, handshaked, tools/list responded.\n');
            const health = await readCacheHealth(client);
            process.stdout.write(`SQLite cache persistence: ${health}\n`);
            process.stdout.write(JSON.stringify(tools, null, 2) + '\n');
            return health === 'failed' ? 1 : 0;
        });
    }

    if (cmd === 'tools') {
        // Join all positionals so unquoted drill-down works:
        //   nexus tools storage           -> "storage"        (whole agent, compact)
        //   nexus tools storage list      -> "storage list"   (one tool, full arg schema)
        //   nexus tools storage move, content read -> multiple tools, full schemas each
        const selector = positionals.slice(1).join(' ') || '--help';
        return withClient(vaultFlag, async (client) => {
            const result = await client.callTool('toolManager_getTools', buildToolsEnvelope(flags, selector));
            return printToolResult(result, asJson);
        });
    }

    if (cmd === 'context') {
        // Read-only: what THIS vault remembers for the CLI (current session and
        // its workspace). Answered by the server over a standard resources/read.
        return withClient(vaultFlag, async (client) => {
            const snapshot = parseContextSnapshot(await client.readResource(NEXUS_CONTEXT_RESOURCE_URI));
            process.stdout.write(asJson ? JSON.stringify(snapshot, null, 2) + '\n' : formatContextSnapshot(snapshot));
            return 0;
        });
    }

    if (cmd === 'playbook') {
        const dir = playbooksDir();
        const name = positionals[1];

        // No name → list installed playbooks (no socket needed).
        if (!name) {
            const books = listPlaybooks(dir);
            if (books.length === 0) {
                process.stderr.write(`No playbooks installed (looked in ${dir}). Re-run the Nexus CLI installer, or set NEXUS_PLAYBOOKS_DIR.\n`);
                return 1;
            }
            process.stdout.write('Nexus playbooks — task primers. Run `nexus playbook <name>`:\n\n');
            const pad = Math.max(...books.map((b) => b.name.length));
            for (const b of books) process.stdout.write(`  ${b.name.padEnd(pad)}  ${b.intent}\n`);
            process.stdout.write('\nEach emits: the shared spine, your workspaces, the recipe, and the tools it needs (preloaded).\n');
            return 0;
        }

        // Named → compose the primer. Static parts need no socket; workspaces + tool
        // schemas do. Print the static spine first, then try the live parts.
        // Guard the name: it becomes a filename, so reject path separators / traversal
        // before the join (validate-in-code, matching the vault-path confinement rule).
        if (name.includes('/') || name.includes('\\') || name.includes('..') || name.startsWith('.')) {
            process.stderr.write(`Invalid playbook name "${name}". Use a plain name — run \`nexus playbook\` to list.\n`);
            return 2;
        }
        const file = join(dir, `${name}.md`);
        if (!existsSync(file)) {
            const books = listPlaybooks(dir);
            const names = books.map((b) => b.name).join(', ') || '(none installed)';
            process.stderr.write(`Unknown playbook "${name}". Available: ${names}. Run \`nexus playbook\` to list.\n`);
            return 2;
        }
        const { meta, body } = parseFrontmatter(readFileSync(file, 'utf8'));
        const preamblePath = join(dir, '_preamble.md');
        const preamble = existsSync(preamblePath) ? readFileSync(preamblePath, 'utf8').trim() : '';
        if (preamble) process.stdout.write(preamble + '\n\n');

        // `memory list-workspaces` is one of the three commands the server runs
        // for a session that has not chosen a workspace yet, so this works on a
        // fresh session with no --workspace.
        const ctx = buildPlaybookEnvelope(flags, name);
        try {
            // Fetch live parts BEFORE printing them, so a mid-stream failure falls back
            // cleanly instead of duplicating half-printed sections.
            const { workspaces, tools } = await withClient(vaultFlag, async (client) => {
                const ws = await client.callTool('toolManager_useTools', { ...ctx, tool: 'memory list-workspaces' });
                let tl: McpToolResult | null = null;
                if (meta.tools.length) {
                    tl = await client.callTool('toolManager_getTools', { ...ctx, tool: meta.tools.join(', ') });
                }
                return { workspaces: ws, tools: tl };
            });
            process.stdout.write('## Your workspaces\n\nPick one to load as step 1 (or create a new one):\n\n');
            printToolResult(workspaces, false);
            process.stdout.write('\n---\n\n' + body.trim() + '\n');
            if (tools) {
                process.stdout.write('\n## Preloaded tool schemas\n\n');
                printToolResult(tools, false);
            }
        } catch (err) {
            // No reachable vault → still give the recipe; point at the live commands.
            process.stdout.write(`## Your workspaces\n\n_(no reachable vault: ${(err as Error).message} — run \`nexus vaults\`, then load one as step 1.)_\n\n`);
            process.stdout.write('---\n\n' + body.trim() + '\n');
            if (meta.tools.length) {
                process.stdout.write(`\n## Tools for this task\n\nOnce a vault is open, preload them with:\n  nexus tools "${meta.tools.join(', ')}"\n`);
            }
        }
        return 0;
    }

    if (cmd === 'use') {
        let command: string;
        try {
            const hydratedToolArgv = toolArgv === null
                ? null
                : hydrateToolContentArgv(toolArgv, {
                    readStdin: () => {
                        if (process.stdin.isTTY) {
                            throw new Error('A --<flag>-stdin transport requires piped or redirected standard input.');
                        }
                        return readFileSync(0, 'utf8');
                    },
                    readFile: (path) => readFileSync(path, 'utf8'),
                });
            command = resolveUseCommand(positionals, hydratedToolArgv);
        } catch (error) {
            process.stderr.write(`Error: ${(error as Error).message}\n\nRun \`nexus --help\` for the manual.\n`);
            return 2;
        }
        const memory = typeof flags.memory === 'string' ? flags.memory : '';
        const goal = typeof flags.goal === 'string' ? flags.goal : '';
        const missing = [!memory && '--memory', !goal && '--goal'].filter(Boolean) as string[];
        if (missing.length) {
            process.stderr.write(
                `Error: ${missing.join(' and ')} ${missing.length > 1 ? 'are' : 'is'} REQUIRED (Nexus context contract). ` +
                'Pass a genuine running summary and objective — placeholders like "N/A" are rejected by the server.\n' +
                `Write: nexus use --memory "<what you've done so far>" --goal "<this call's objective>" -- ${command}\n`
            );
            return 2;
        }
        const args = buildUseEnvelope(flags, command, memory, goal);
        if (flags['dry-run'] === true) {
            process.stdout.write('DRY RUN — no vault connection and no tool execution.\n');
            process.stdout.write(JSON.stringify(args, null, 2) + '\n');
            return 0;
        }
        return withClient(vaultFlag, async (client) => {
            const result = await client.callTool('toolManager_useTools', args);
            return printToolResult(result, asJson);
        });
    }

    const verbSuggestion = suggestVerb(cmd);
    process.stderr.write(
        `Unknown command "${cmd}".` +
        (verbSuggestion ? ` Did you mean \`nexus ${verbSuggestion}\`?` : '') +
        ` Commands: ${VERBS.join(', ')}. Run \`nexus --help\`.\n`
    );
    return 2;
}

main()
    .then((code) => process.exit(code))
    .catch((err: Error) => {
        process.stderr.write(`nexus: ${err.message}\n`);
        process.exit(1);
    });

async function readCacheHealth(client: { readResource(uri: string): Promise<unknown> }): Promise<string> {
    try {
        const result = await client.readResource('nexus://cache-health') as { contents?: Array<{ text: string }> };
        const health = JSON.parse(result.contents?.[0]?.text ?? '{}') as { persistence?: string };
        if (health.persistence && ['failed', 'ok', 'unknown'].includes(health.persistence)) return health.persistence;
    } catch { /* Older servers do not expose cache health. */ }
    return 'unavailable';
}
