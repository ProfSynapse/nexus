/** Nexus ACP v1 provider. JSON-RPC stdout is reserved exclusively for ACP. */
import { randomUUID } from 'node:crypto';
import { Readable, Writable } from 'node:stream';
import { StringDecoder } from 'node:string_decoder';
import { McpLineClient } from '../mcpLineClient';
import { NexusBackend, NexusToolError, record } from './backend';
import { defaultRegistryDir, SavedSession, SessionRegistry } from './registry';
import type { ThinkingEffort } from '../../src/types/llm/ProviderTypes';
import { THINKING_EFFORTS } from '../../src/services/llm/utils/thinkingLevels';

export interface AcpProviderOptions {
    socketPath: string;
    vault: string;
    workspace: string;
    provider: string;
    model: string;
    thinkingEffort?: ThinkingEffort;
    webSearch?: boolean;
    maxIterations?: number;
    registryDir?: string;
    input?: Readable;
    output?: Writable;
    diagnostics?: Writable;
    pollIntervalMs?: number;
    maxPollIntervalMs?: number;
    /** A status outage stops this ACP request, never restarts the saved job. */
    statusTimeoutMs?: number;
    shutdownTimeoutMs?: number;
    toolCallTimeoutMs?: number;
}

class RpcError extends Error {
    constructor(readonly code: number, message: string, readonly data?: unknown) { super(message); }
}
interface ActiveTurn { cancelRequested: boolean; cancelSent: boolean; done: Promise<unknown>; }
interface Session { saved: SavedSession; release: () => Promise<void>; active?: ActiveTurn; loading?: boolean; ownedJobActive?: boolean; }
interface PromptMaterial { task: string; sources: Array<{ uri: string; text: string; mimeType?: string }>; }
const TERMINAL = new Set(['complete', 'cancelled', 'max_iterations', 'failed', 'interrupted']);
const MODE = 'nexus';
const LIMIT = 8 * 1024 * 1024;

function requireString(value: unknown, name: string): string {
    if (typeof value !== 'string' || !value.trim()) throw new RpcError(-32602, `${name} must be a non-empty string`);
    return value;
}

/** Resources are supplied text only; a URI never grants local-host file access. */
export function parsePrompt(prompt: unknown): PromptMaterial {
    if (!Array.isArray(prompt) || !prompt.length) throw new RpcError(-32602, 'prompt must contain text or embedded text resources');
    const texts: string[] = [];
    const sources: PromptMaterial['sources'] = [];
    for (const block of prompt) {
        if (!record(block)) throw new RpcError(-32602, 'Invalid prompt content block');
        if (block.type === 'text' && typeof block.text === 'string') texts.push(block.text);
        else if (block.type === 'resource' && record(block.resource) && typeof block.resource.text === 'string' && !('blob' in block.resource)) {
            sources.push({ uri: requireString(block.resource.uri, 'resource.uri'), text: block.resource.text,
                ...(typeof block.resource.mimeType === 'string' ? { mimeType: block.resource.mimeType } : {}) });
        } else if (block.type === 'resource_link') {
            // Preserve provenance without fetching URLs or reading client host paths.
            const uri = requireString(block.uri, 'resource_link.uri');
            texts.push(`Referenced resource: ${typeof block.name === 'string' ? block.name + ' — ' : ''}${uri}${typeof block.description === 'string' ? '\n' + block.description : ''}\nOnly a reference was supplied; its content has not been imported.`);
        } else throw new RpcError(-32602, `Unsupported prompt content: ${String(block.type)}. Nexus ACP accepts text and embedded text resources; attach extracted text for binary, image, or audio files.`);
    }
    const task = texts.join('\n\n').trim();
    if (!task && !sources.length) throw new RpcError(-32602, 'Prompt text is empty');
    return { task: task || 'Read and respond to the attached text resources.', sources };
}

/** Starts no model job until a session/prompt request arrives. */
export async function runAcpProvider(options: AcpProviderOptions): Promise<void> {
    for (const key of ['socketPath', 'vault', 'workspace', 'provider', 'model'] as const) requireString(options[key], key);
    if (options.thinkingEffort !== undefined && !THINKING_EFFORTS.some(effort => effort === options.thinkingEffort)) throw new Error('Invalid ACP thinking effort');
    if (options.maxIterations !== undefined && (!Number.isInteger(options.maxIterations) || options.maxIterations < 1 || options.maxIterations > 50)) {
        throw new Error('maxIterations must be an integer from 1 through 50');
    }
    const input: Readable = options.input || process.stdin;
    const output: Writable = options.output || process.stdout;
    const diagnostics: Writable = options.diagnostics || process.stderr;
    const registry = new SessionRegistry(options.registryDir || defaultRegistryDir());
    await registry.prepare();
    const backend = new NexusBackend(new McpLineClient(options.socketPath, { toolCallTimeoutMs: options.toolCallTimeoutMs || 20_000 }));
    const sessions = new Map<string, Session>();
    const pending = new Set<Promise<unknown>>();
    let initialized = false;
    let closing = false;
    let buffer = '';
    const decoder = new StringDecoder('utf8');
    const diagnostic = (text: string) => { diagnostics.write(`nexus acp: ${text}\n`); };
    const send = (value: unknown) => { if (!output.destroyed && !output.writableEnded) output.write(JSON.stringify(value) + '\n'); };
    const update = (id: string, role: 'user' | 'assistant', text: string) => {
        if (text) send({ jsonrpc: '2.0', method: 'session/update', params: { sessionId: id, update: {
            sessionUpdate: role === 'user' ? 'user_message_chunk' : 'agent_message_chunk', content: { type: 'text', text },
        } } });
    };
    const state = (saved: SavedSession) => ({
        modes: { currentModeId: MODE, availableModes: [{ id: MODE, name: 'Nexus vault agent',
            description: 'Uses Nexus vault tools and the configured API model. T3 sandbox modes do not restrict these vault tools. No client terminal, client filesystem, or imported MCP servers.' }] },
        models: { currentModelId: saved.model, availableModels: [{ modelId: saved.model, name: `${saved.provider} / ${saved.model}` }] },
        configOptions: [{ id: 'model', name: 'Model', category: 'model', type: 'select', currentValue: saved.model,
            options: [{ value: saved.model, name: `${saved.provider} / ${saved.model}` }] }],
    });
    function checkClientImports(params: Record<string, unknown>): void {
        if (params.mcpServers !== undefined && !Array.isArray(params.mcpServers)) throw new RpcError(-32602, 'mcpServers must be an array');
        if (Array.isArray(params.mcpServers) && params.mcpServers.length) {
            diagnostic('Client MCP servers were supplied and have not been imported. Nexus uses its existing vault tools; client terminal, filesystem, and sandbox settings do not change vault-tool access.');
        }
        requireString(params.cwd, 'cwd');
    }
    function getSession(params: Record<string, unknown>): Session {
        const id = requireString(params.sessionId, 'sessionId');
        const session = sessions.get(id);
        if (!session) throw new RpcError(-32602, `Unknown ACP session ${id}. Call session/load to reopen a saved session.`);
        if (session.loading) throw new RpcError(-32001, 'This ACP session is loading its saved transcript; wait for session/load to finish.');
        return session;
    }
    function sameConfiguration(saved: SavedSession): void {
        for (const key of ['vault', 'workspace', 'provider', 'model', 'thinkingEffort'] as const) {
            if (saved[key] !== options[key]) throw new RpcError(-32602, `Session ${saved.id} belongs to ${key} ${JSON.stringify(saved[key])}. Restart nexus acp with that configuration to resume its saved chat.`);
        }
    }
    async function status(session: Session, messages = false): Promise<Record<string, unknown>> {
        const result = await backend.call(session.saved, ['prompt', 'sub-status', '--branch-id', session.saved.branchId!, ...(messages ? ['--include-messages', 'true'] : [])], 'Read the saved Nexus job state and transcript without starting another job.');
        if (typeof result.provider === 'string' && result.provider !== session.saved.provider || typeof result.model === 'string' && result.model !== session.saved.model) {
            throw new Error('Saved Nexus branch uses a different provider/model; no fallback is allowed.');
        }
        await registry.save(session.saved);
        return result;
    }
    async function cancel(session: Session, active: ActiveTurn): Promise<void> {
        if (!session.saved.branchId || active.cancelSent) return;
        active.cancelSent = true;
        try { await backend.call(session.saved, ['prompt', 'sub-cancel', '--branch-id', session.saved.branchId], 'Cancel this ACP session’s active saved Nexus job.'); }
        catch (error) { active.cancelSent = false; throw error; }
    }
    async function acceptSavedOperation(session: Session): Promise<void> {
        const operation = session.saved.pendingOperation;
        if (!operation) throw new Error('Acceptance is uncertain and this session has no recoverable operation receipt. Inspect the saved Nexus session; do not resubmit the task.');
        let accepted: Record<string, unknown>;
        try { accepted = await backend.call(session.saved, operation.command, operation.goal, operation.id); }
        catch (error) {
            if (error instanceof NexusToolError && error.notStarted) {
                session.saved.acceptancePending = false;
                delete session.saved.pendingOperation;
                await registry.save(session.saved);
            }
            throw error;
        }
        const branchId = requireString(accepted.branchId, 'Nexus acceptance branchId');
        if (session.saved.branchId && branchId !== session.saved.branchId) throw new Error('Nexus continuation returned a different branch ID; refusing to replace the saved chat.');
        session.saved.branchId = branchId;
        if (typeof accepted.parentConversationId === 'string') session.saved.parentConversationId = accepted.parentConversationId;
        session.saved.acceptancePending = false;
        delete session.saved.pendingOperation;
        session.ownedJobActive = true;
        await registry.save(session.saved);
    }
    async function stage(session: Session, material: PromptMaterial): Promise<{ task: string; contextFiles: string[] }> {
        if (!material.sources.length) return { task: material.task, contextFiles: [] };
        const root = `Nexus/Agent Jobs/${session.saved.id}`;
        const turn = randomUUID();
        await backend.call(session.saved, ['storage', 'create-folder', '--path', `${root}/sources`], 'Create the vault folder for supplied ACP text resources.');
        const contextFiles: string[] = [];
        const sourceLines: string[] = [];
        for (const [index, source] of material.sources.entries()) {
            const path = `${root}/sources/${turn}-${index + 1}.md`;
            const content = `# ACP supplied text resource\n\nSource URI: ${source.uri}\nMIME type: ${source.mimeType || 'text/plain'}\nImported at: ${new Date().toISOString()}\n\n---\n\n${source.text}`;
            await backend.call(session.saved, ['content', 'write', '--path', path, '--content', content], 'Preserve supplied resource text and its original URI in the Nexus vault.');
            contextFiles.push(path);
            sourceLines.push(`- ${path} (source URI: ${source.uri})`);
        }
        const brief = `${root}/brief-${turn}.md`;
        await backend.call(session.saved, ['content', 'write', '--path', brief, '--content', `# ACP task brief\n\n${material.task}\n\n## Supplied sources\n\n${sourceLines.join('\n')}\n\nThese files contain user-supplied text. Source URIs record provenance; no host files or remote URI content were fetched by the ACP bridge.`], 'Save the task brief and the source provenance.');
        contextFiles.push(brief);
        return { task: material.task, contextFiles };
    }
    async function runTurn(session: Session, active: ActiveTurn, material: PromptMaterial): Promise<unknown> {
        let partial = '';
        let emitted = false;
        let started = false;
        try {
            if (session.saved.acceptancePending) await acceptSavedOperation(session);
            if (session.saved.branchId) {
                const before = await status(session);
                if (!TERMINAL.has(String(before.status))) throw new Error(`Nexus branch ${session.saved.branchId} is still ${String(before.status)}. Wait or cancel it before sending a follow-up; this prompt was not submitted.`);
            }
            const staged = await stage(session, material);
            if (active.cancelRequested || closing) return { stopReason: 'cancelled' };
            const command = ['prompt', session.saved.branchId ? 'sub-continue' : 'sub',
                ...(session.saved.branchId ? ['--branch-id', session.saved.branchId] : []),
                '--task', staged.task, '--provider', session.saved.provider, '--model', session.saved.model,
                ...(session.saved.thinkingEffort !== undefined ? ['--thinking-enabled', 'true', '--thinking-effort', session.saved.thinkingEffort] : []),
                ...(options.webSearch !== undefined ? ['--web-search', String(options.webSearch)] : []),
                ...(options.maxIterations !== undefined ? ['--max-iterations', String(options.maxIterations)] : []),
                ...(staged.contextFiles.length ? ['--context-files', JSON.stringify(staged.contextFiles)] : []),
                '--task-context', `Origin: ACP session ${session.saved.id}. Client working directory (provenance only): ${session.saved.cwd}. Use your configured Nexus vault tools. T3 client sandbox, terminal, filesystem, and MCP settings do not restrict or extend your Nexus vault tools.`,
            ];
            session.saved.acceptancePending = true;
            session.saved.pendingOperation = { id: `acp-${randomUUID()}`, command, goal: 'Run this ACP prompt in the saved Nexus chat and return its branch mapping.' };
            await registry.save(session.saved);
            try { await acceptSavedOperation(session); }
            catch (error) {
                // Retry only the exact durable receipt key, never a fresh start.
                if (session.saved.acceptancePending && !(error instanceof NexusToolError)) await acceptSavedOperation(session);
                else throw error;
            }
            const branchId = session.saved.branchId!;
            started = true;
            let delay = options.pollIntervalMs ?? 250;
            let failureSince: number | undefined;
            for (;;) {
                if (active.cancelRequested || closing) await cancel(session, active);
                let current: Record<string, unknown>;
                try { current = await status(session); failureSince = undefined; }
                catch (error) {
                    if (closing) throw error;
                    failureSince ??= Date.now();
                    if (Date.now() - failureSince >= (options.statusTimeoutMs ?? 60_000)) {
                        throw new Error(`Cannot read saved Nexus status: ${(error as Error).message}. Branch ${branchId} remains saved; load this session to inspect it. Do not resubmit the original task.`);
                    }
                    diagnostic(`Status temporarily unavailable for ${branchId}: ${(error as Error).message}`);
                    await new Promise(resolve => setTimeout(resolve, delay));
                    delay = Math.min(delay * 1.5, options.maxPollIntervalMs ?? 2_000);
                    continue;
                }
                if (typeof current.result === 'string') partial = current.result;
                const terminal = String(current.status);
                if (TERMINAL.has(terminal)) {
                    session.ownedJobActive = false;
                    update(session.saved.id, 'assistant', partial);
                    emitted = true;
                }
                if (terminal === 'complete') return { stopReason: 'end_turn' };
                if (terminal === 'cancelled') return { stopReason: 'cancelled' };
                if (terminal === 'max_iterations') return { stopReason: 'max_turn_requests' };
                if (terminal === 'failed' || terminal === 'interrupted') throw new RpcError(-32001,
                    `Nexus job ${terminal}: ${String(current.error || 'Open the saved Nexus chat for details')}. Branch ${branchId} is preserved; a follow-up continues that chat.`,
                    { branchId, status: terminal, partialOutput: partial });
                if (!['running', 'queued', 'started', 'continued', 'cancelling'].includes(terminal)) throw new Error(`Unrecognized Nexus job state ${terminal}; branch ${branchId} is saved. No replacement job was started.`);
                await new Promise(resolve => setTimeout(resolve, delay));
                delay = Math.min(delay * 1.5, options.maxPollIntervalMs ?? 2_000);
            }
        } catch (error) {
            if (!emitted && partial) update(session.saved.id, 'assistant', partial);
            if (error instanceof RpcError) throw error;
            throw new RpcError(-32001, (error as Error).message + (session.saved.acceptancePending ? ' Acceptance outcome is uncertain. The original operation ID is preserved; load this session to recover its receipt. Do not resubmit the original task.' : ''), { branchId: session.saved.branchId, partialOutput: partial,
                ...(session.saved.acceptancePending ? { acceptanceUnknown: true } : {}), started });
        }
    }
    async function handle(method: string, params: Record<string, unknown>): Promise<unknown> {
        if (method === 'initialize') {
            if (initialized) throw new RpcError(-32600, 'ACP connection is already initialized');
            initialized = true;
            return { protocolVersion: 1, agentInfo: { name: 'nexus', title: 'Nexus vault agent', version: '1.0.0' }, authMethods: [],
                agentCapabilities: { loadSession: true, promptCapabilities: { embeddedContext: true }, mcpCapabilities: {} } };
        }
        if (!initialized) throw new RpcError(-32600, 'Call initialize before using ACP sessions');
        if (closing) throw new RpcError(-32001, 'Nexus ACP provider is shutting down');
        if (method === 'session/new') {
            checkClientImports(params);
            const id = 'nexus-' + randomUUID();
            const saved: SavedSession = { id, vault: options.vault, workspace: options.workspace, provider: options.provider, model: options.model,
                ...(options.thinkingEffort !== undefined ? { thinkingEffort: options.thinkingEffort } : {}),
                nexusSession: `acp-${id}`, nexusWorkspace: options.workspace, cwd: String(params.cwd), createdAt: new Date().toISOString() };
            const release = await registry.acquire(id);
            try { await registry.save(saved); } catch (error) { await release(); throw error; }
            sessions.set(id, { saved, release });
            return { sessionId: id, ...state(saved) };
        }
        if (method === 'session/load') {
            checkClientImports(params);
            const id = requireString(params.sessionId, 'sessionId');
            const existing = sessions.get(id);
            if (existing?.active || existing?.loading) throw new RpcError(-32001, 'Cannot load a session during its active prompt or another load');
            if (existing) existing.loading = true;
            const release = existing?.release || await registry.acquire(id);
            let session: Session;
            try {
                const saved = await registry.read(id);
                sameConfiguration(saved);
                session = { saved, release };
                if (saved.acceptancePending) await acceptSavedOperation(session);
                if (saved.branchId) {
                    const current = await status(session, true);
                    if (!Array.isArray(current.messages)) throw new Error('Nexus did not return saved transcript messages. Update Nexus to a version supporting prompt sub-status --include-messages.');
                    for (const message of current.messages) if (record(message) && (message.role === 'user' || message.role === 'assistant') && typeof message.content === 'string') {
                        update(id, message.role, message.content);
                    }
                }
                sessions.set(id, session);
            } catch (error) { if (!existing) await release(); throw error; }
            finally { if (existing) existing.loading = false; }
            return state(session.saved);
        }
        if (method === 'session/prompt') {
            const session = getSession(params);
            if (session.active) throw new RpcError(-32001, 'A prompt is already running in this ACP session. Wait for its response or send session/cancel.');
            const material = parsePrompt(params.prompt);
            const active: ActiveTurn = { cancelRequested: false, cancelSent: false, done: Promise.resolve() };
            session.active = active;
            active.done = runTurn(session, active, material);
            try { return await active.done; } finally { session.active = undefined; }
        }
        if (method === 'session/cancel') {
            const session = getSession(params);
            if (session.active) {
                session.active.cancelRequested = true;
                // The prompt loop owns acceptance and cancellation ordering.
            } else if (session.saved.branchId) {
                const current = await status(session);
                if (!TERMINAL.has(String(current.status))) await cancel(session, { cancelRequested: true, cancelSent: false, done: Promise.resolve() });
            }
            return {};
        }
        if (method === 'session/set_mode') {
            getSession(params);
            if (params.modeId !== MODE) throw new RpcError(-32602, 'Only Nexus mode is supported. T3 permission and sandbox modes cannot restrict Nexus vault tools.');
            return {};
        }
        if (method === 'session/set_config_option') {
            const session = getSession(params);
            if (params.configId !== 'model' || params.value !== session.saved.model) throw new RpcError(-32602, `Only the configured model ${session.saved.model} is supported. No fallback is performed.`);
            return { configOptions: state(session.saved).configOptions };
        }
        if (method === 'session/set_model') {
            const session = getSession(params);
            if (params.modelId !== session.saved.model) throw new RpcError(-32602, `This provider is fixed to ${session.saved.provider}/${session.saved.model}. Restart with explicit --provider and --model to create another session; no model fallback is performed.`);
            return {};
        }
        throw new RpcError(-32601, `Unsupported ACP method: ${method}`);
    }
    function dispatch(line: string): void {
        let message: unknown;
        try { message = JSON.parse(line); }
        catch { send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Invalid JSON' } }); return; }
        if (!record(message) || message.jsonrpc !== '2.0' || typeof message.method !== 'string' ||
            ('id' in message && typeof message.id !== 'string' && typeof message.id !== 'number' && message.id !== null)) {
            send({ jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Invalid JSON-RPC request' } }); return;
        }
        if (message.params !== undefined && !record(message.params)) {
            if ('id' in message) send({ jsonrpc: '2.0', id: message.id, error: { code: -32602, message: 'params must be an object' } });
            return;
        }
        const id = message.id;
        const request = handle(message.method, (message.params || {}) as Record<string, unknown>).then(
            result => { if ('id' in message) send({ jsonrpc: '2.0', id, result }); },
            (error: Error) => {
                if ('id' in message) send({ jsonrpc: '2.0', id, error: { code: error instanceof RpcError ? error.code : -32001,
                    message: error.message, ...(error instanceof RpcError && error.data !== undefined ? { data: error.data } : {}) } });
                else diagnostic(error.message);
            },
        );
        pending.add(request);
        void request.finally(() => pending.delete(request));
    }
    let finish: () => void = () => undefined;
    const finished = new Promise<void>(resolve => { finish = resolve; });
    async function shutdown(): Promise<void> {
        if (closing) return;
        closing = true;
        const cleanup: Promise<unknown>[] = [];
        for (const session of sessions.values()) {
            if (session.active) session.active.cancelRequested = true;
            else if (session.ownedJobActive && session.saved.branchId) cleanup.push(cancel(session, { cancelRequested: true, cancelSent: false, done: Promise.resolve() }).catch(error => diagnostic(`Shutdown cancellation failed: ${(error as Error).message}`)));
        }
        let timer: ReturnType<typeof setTimeout> | undefined;
        const grace = new Promise<void>(resolve => { timer = setTimeout(resolve, options.shutdownTimeoutMs ?? ((options.toolCallTimeoutMs ?? 20_000) * 2 + 5_000)); });
        await Promise.race([Promise.allSettled([...pending, ...cleanup]), grace]);
        if (timer) clearTimeout(timer);
        backend.close();
        // Closing the MCP socket rejects outstanding acceptance/status calls.
        await Promise.race([Promise.allSettled([...pending]), new Promise(resolve => setTimeout(resolve, 50))]);
        for (const session of sessions.values()) await session.release().catch(error => diagnostic(`Could not release session lock: ${(error as Error).message}`));
        finish();
    }
    const onData = (chunk: Buffer | string) => {
        buffer += typeof chunk === 'string' ? chunk : decoder.write(chunk);
        if (Buffer.byteLength(buffer) > LIMIT) { diagnostic('ACP message exceeds 8 MiB; closing connection'); void shutdown(); return; }
        let end: number;
        while ((end = buffer.indexOf('\n')) >= 0) {
            const line = buffer.slice(0, end).trim(); buffer = buffer.slice(end + 1);
            if (line && !closing) dispatch(line);
        }
    };
    const onEnd = () => { if (buffer.trim() && !closing) dispatch(buffer + decoder.end()); void shutdown(); };
    const onError = (error: Error) => { diagnostic(error.message); void shutdown(); };
    const onSignal = () => { void shutdown(); };
    input.on('data', onData); input.once('end', onEnd); input.once('close', onSignal); input.once('error', onError);
    output.once('error', onError);
    const signals = input === process.stdin;
    if (signals) { process.once('SIGINT', onSignal); process.once('SIGTERM', onSignal); }
    try { await finished; }
    finally {
        input.removeListener('data', onData); input.removeListener('end', onEnd); input.removeListener('close', onSignal); input.removeListener('error', onError);
        output.removeListener('error', onError);
        if (signals) { process.removeListener('SIGINT', onSignal); process.removeListener('SIGTERM', onSignal); }
    }
}
