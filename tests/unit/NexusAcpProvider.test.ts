/**
 * If the bridge returns before the saved Nexus job terminates, loses its real
 * branch on follow-up/restart, or serializes cancel behind prompt, these tests
 * fail. The peer controls Nexus state, not ACP replies: a real child process
 * speaks the production stdio protocol and production MCP socket client.
 * This proves the bridge lifecycle, not real provider execution in Obsidian.
 */
import { spawn, ChildProcessWithoutNullStreams } from 'node:child_process';
import { createServer, Server, Socket } from 'node:net';
import { mkdtempSync, readFileSync, rmSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { buildSync } from 'esbuild';
import { tokenizeWithMeta } from '../../src/agents/toolManager/services/ToolCliNormalizer';
import { parsePrompt } from '../../cli/acp';

type Json = Record<string, unknown>;
interface RpcMessage { id?: number; method?: string; result?: Json; error?: { code: number; message: string; data?: Json }; params?: Json; }
interface Call { command: string; flags: Record<string, string>; envelope: Json; }
interface Job { status: string; result: string; error?: string; messages: Array<{ role: string; content: string }>; }
const delay = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
async function until(predicate: () => boolean, description: string): Promise<void> {
    const deadline = Date.now() + 4_000;
    while (!predicate()) {
        if (Date.now() > deadline) throw new Error(`Timed out: ${description}`);
        await delay(5);
    }
}

let bundleDir: string;
let bundle: string;
beforeAll(() => {
    bundleDir = mkdtempSync(join(tmpdir(), 'nexus-acp-bundle-'));
    bundle = join(bundleDir, 'provider.cjs');
    buildSync({ entryPoints: [resolve('cli/acp/index.ts')], outfile: bundle, bundle: true, platform: 'node', target: 'node18', format: 'cjs', logLevel: 'silent' });
});
afterAll(() => rmSync(bundleDir, { recursive: true, force: true }));

class Peer {
    readonly dir = mkdtempSync(join(tmpdir(), 'nacp-'));
    readonly socketPath = join(this.dir, 'm.sock');
    readonly registryDir = join(this.dir, 'registry');
    readonly sockets = new Set<Socket>();
    readonly calls: Call[] = [];
    readonly jobs = new Map<string, Job>();
    readonly staged: Array<{ path: string; content: string }> = [];
    readonly children: Client[] = [];
    server: Server;
    holdAcceptance = false;
    acceptQueue: Array<() => void> = [];
    statusFailure = false;
    dropNextStatus = false;
    indeterminateReceipt = false;
    starts = 0;
    dropAcceptance = false;
    rejectPreflight = false;
    readonly receipts = new Map<string, { command: string; data: Json }>();
    canonical = { sessionId: 'canonical-server-session', workspaceId: 'canonical-server-workspace' };
    constructor() {
        this.server = createServer(socket => {
            this.sockets.add(socket); socket.on('close', () => this.sockets.delete(socket));
            let input = '';
            socket.on('data', chunk => {
                input += chunk.toString('utf8');
                let end: number;
                while ((end = input.indexOf('\n')) >= 0) {
                    const line = input.slice(0, end); input = input.slice(end + 1);
                    if (!line) continue;
                    const request = JSON.parse(line) as { id?: number; method: string; params: { arguments: Json } };
                    if (request.id === undefined) continue;
                    const respond = (result: unknown) => { if (!socket.destroyed) socket.write(JSON.stringify({ jsonrpc: '2.0', id: request.id, result }) + '\n'); };
                    if (request.method !== 'tools/call') { respond({}); continue; }
                    const envelope = request.params.arguments;
                    const tokens = tokenizeWithMeta(String(envelope.tool)).map(token => token.value);
                    const command = tokens.slice(0, 2).join(' ');
                    const flags: Record<string, string> = {};
                    for (let i = 2; i < tokens.length; i += 2) flags[tokens[i].slice(2)] = tokens[i + 1];
                    this.calls.push({ command, flags, envelope });
                    const reply = (data: Json) => respond({ content: [{ type: 'text', text: JSON.stringify({ success: true, agent: 'promptManager', tool: command, ...this.canonical, ...data }) }] });
                    if (command === 'storage create-folder') { reply({}); continue; }
                    if (command === 'content write') { this.staged.push({ path: flags.path, content: flags.content }); reply({}); continue; }
                    if (command === 'prompt sub' || command === 'prompt sub-continue') {
                        if (this.rejectPreflight) {
                            respond({ content: [{ type: 'text', text: '❌ Error: Invalid model\n\n🔍 Full Error Details:\n' + JSON.stringify({ success: false, error: 'Invalid exact model', notStarted: true }) }] });
                            continue;
                        }
                        if (this.indeterminateReceipt) {
                            respond({ content: [{ type: 'text', text: JSON.stringify({ success: false, error: 'Recorded operation outcome is indeterminate; replay refused' }) }] });
                            continue;
                        }
                        const operationId = String(envelope.operationId || '');
                        const receipt = this.receipts.get(operationId);
                        if (receipt) {
                            if (receipt.command !== envelope.tool) throw new Error('Receipt replay changed exact command');
                            reply(receipt.data); continue;
                        }

                        const branchId = command === 'prompt sub' ? `saved-branch-${++this.starts}` : flags['branch-id'];
                        let job = this.jobs.get(branchId);
                        if (!job) { job = { status: 'running', result: '', messages: [] }; this.jobs.set(branchId, job); }
                        job.status = 'running'; job.result = ''; job.messages.push({ role: 'user', content: flags.task });
                        const data = { branchId, parentConversationId: 'saved-parent', status: command.endsWith('continue') ? 'continued' : 'started' };
                        this.receipts.set(operationId, { command: String(envelope.tool), data });
                        const accept = () => reply(data);
                        if (this.dropAcceptance) { this.dropAcceptance = false; socket.destroy(); continue; }

                        if (this.holdAcceptance) this.acceptQueue.push(accept); else accept();
                    } else if (command === 'prompt sub-status') {
                        if (this.dropNextStatus) { this.dropNextStatus = false; socket.destroy(); continue; }
                        if (this.statusFailure) { respond({ content: [{ type: 'text', text: JSON.stringify({ success: false, error: 'temporary status outage' }) }] }); continue; }
                        const job = this.jobs.get(flags['branch-id']);
                        reply({ ...job, provider: 'openai', model: 'exact-model', branchId: flags['branch-id'],
                            ...(flags['include-messages'] === 'true' ? { messages: job?.messages } : { messages: undefined }) });
                    } else if (command === 'prompt sub-cancel') {
                        const job = this.jobs.get(flags['branch-id']);
                        if (job) job.status = 'cancelled';
                        reply({ status: 'cancelled', branchId: flags['branch-id'] });
                    } else respond({ content: [{ type: 'text', text: JSON.stringify({ success: false, error: `Unexpected command ${command}` }) }] });
                }
            });
        });
    }
    async listen(): Promise<void> { await new Promise<void>(resolve => this.server.listen(this.socketPath, resolve)); }
    client(overrides: Json = {}): Client {
        const client = new Client({ socketPath: this.socketPath, registryDir: this.registryDir, vault: 'Test vault', workspace: 'Workspace alias',
            provider: 'openai', model: 'exact-model', pollIntervalMs: 5, maxPollIntervalMs: 10, statusTimeoutMs: 40, shutdownTimeoutMs: 300, toolCallTimeoutMs: 300, ...overrides });
        this.children.push(client); return client;
    }
    terminal(branch: string, status = 'complete', result = 'Saved Nexus answer'): void {
        const job = this.jobs.get(branch)!; job.status = status; job.result = result;
        job.messages.push({ role: 'assistant', content: result });
    }
    async close(): Promise<void> {
        await Promise.all(this.children.map(child => child.close()));
        for (const socket of this.sockets) socket.destroy();
        await new Promise<void>(resolve => this.server.close(() => resolve()));
        rmSync(this.dir, { recursive: true, force: true });
    }
}
class Client {
    readonly child: ChildProcessWithoutNullStreams;
    readonly messages: RpcMessage[] = [];
    stderr = '';
    private next = 1;
    private input = '';
    exited = false;
    constructor(options: Json) {
        this.child = spawn(process.execPath, ['-e', 'require(process.argv[1]).runAcpProvider(JSON.parse(process.argv[2])).catch(e=>{process.stderr.write(e.stack+"\\n");process.exitCode=1})', bundle, JSON.stringify(options)]);
        this.child.stdout.on('data', chunk => {
            this.input += chunk.toString('utf8');
            let end: number;
            while ((end = this.input.indexOf('\n')) >= 0) {
                const line = this.input.slice(0, end); this.input = this.input.slice(end + 1);
                this.messages.push(JSON.parse(line) as RpcMessage);
            }
        });
        this.child.stderr.on('data', chunk => { this.stderr += chunk.toString('utf8'); });
        this.child.on('exit', () => { this.exited = true; });
    }
    send(method: string, params: Json, notification = false): number {
        const id = this.next++;
        this.child.stdin.write(JSON.stringify({ jsonrpc: '2.0', ...(notification ? {} : { id }), method, params }) + '\n');
        return id;
    }
    async reply(id: number): Promise<RpcMessage> {
        await until(() => this.messages.some(message => message.id === id) || this.exited, `ACP reply ${id}; stderr ${this.stderr}`);
        const response = this.messages.find(message => message.id === id);
        if (!response) throw new Error(`Provider exited without reply ${id}: ${this.stderr}`);
        return response;
    }
    async request(method: string, params: Json): Promise<RpcMessage> { return this.reply(this.send(method, params)); }
    async initialize(): Promise<RpcMessage> { return this.request('initialize', { protocolVersion: 2, info: { name: 'T3' }, clientInfo: { name: 'T3', version: '1' }, clientCapabilities: {} }); }
    async session(): Promise<string> {
        await this.initialize();
        const reply = await this.request('session/new', { cwd: '/client/project', mcpServers: [{ name: 'T3 runtime', command: '/must/not/run', args: [], env: [] }] });
        if (reply.error) throw new Error(reply.error.message);
        return String(reply.result!.sessionId);
    }
    async close(): Promise<void> {
        if (this.exited) return;
        this.child.stdin.end();
        try { await until(() => this.exited, 'provider shutdown'); }
        finally { if (!this.exited) this.child.kill('SIGKILL'); }
    }
}

let peer: Peer;
beforeEach(async () => { peer = new Peer(); await peer.listen(); });
afterEach(async () => { await peer.close(); });

it('negotiates honest v1 capabilities and creates a persistent session without connecting to Nexus', async () => {
    const client = peer.client();
    const initialized = await client.initialize();
    expect(initialized.result).toMatchObject({ protocolVersion: 1, agentCapabilities: { loadSession: true, promptCapabilities: { embeddedContext: true } } });
    expect(initialized.result).not.toHaveProperty('info');
    expect((initialized.result!.agentCapabilities as Json).promptCapabilities).not.toHaveProperty('image');
    const created = await client.request('session/new', { cwd: '/client/project', mcpServers: [{ command: '/must/not/execute' }] });
    expect(created.result!.sessionId).toMatch(/^nexus-/);
    expect(peer.calls).toHaveLength(0);
    expect(client.stderr).toContain('have not been imported');
    expect(readdirSync(peer.registryDir).some(name => name.endsWith('.json'))).toBe(true);
    const sessionId = created.result!.sessionId;
    expect((await client.request('session/set_mode', { sessionId, modeId: 'plan' })).error?.message).toContain('cannot restrict');
    expect((await client.request('session/set_model', { sessionId, modelId: 'fallback-model' })).error?.message).toContain('no model fallback');
    expect((await client.request('session/prompt', { sessionId, prompt: [{ type: 'image', data: 'abc', mimeType: 'image/png' }] })).error?.code).toBe(-32602);
    expect(peer.calls).toHaveLength(0);
});

it('keeps prompt pending, buffers revised drafts, and follows up on the same branch', async () => {
    const client = peer.client({ webSearch: true, maxIterations: 7, thinkingEffort: 'high' });
    const sessionId = await client.session();
    const prompt = client.send('session/prompt', { sessionId, prompt: [{ type: 'text', text: 'First task with "quotes"\nand C:\\source.' }] });
    await until(() => peer.calls.some(call => call.command === 'prompt sub-status'), 'first status');
    expect(client.messages.some(message => message.id === prompt)).toBe(false);
    const second = await client.request('session/prompt', { sessionId, prompt: [{ type: 'text', text: 'overlap' }] });
    expect(second.error?.message).toContain('already running');
    peer.jobs.get('saved-branch-1')!.result = 'Partial';
    await delay(25);
    expect(client.messages.some(message => message.method === 'session/update')).toBe(false);
    expect(client.messages.some(message => message.id === prompt)).toBe(false);
    peer.jobs.get('saved-branch-1')!.result = 'Rewritten draft';
    await delay(25);
    peer.terminal('saved-branch-1', 'complete', 'Authoritative revised final answer');
    expect((await client.reply(prompt)).result).toEqual({ stopReason: 'end_turn' });
    const updates = client.messages.filter(message => message.method === 'session/update');
    expect(updates.map(message => ((message.params!.update as Json).content as Json).text)).toEqual(['Authoritative revised final answer']);
    const start = peer.calls.find(call => call.command === 'prompt sub')!;
    expect(start.flags).toMatchObject({ provider: 'openai', model: 'exact-model', 'web-search': 'true', 'max-iterations': '7', 'thinking-enabled': 'true', 'thinking-effort': 'high', task: 'First task with "quotes"\nand C:\\source.' });
    const followup = client.send('session/prompt', { sessionId, prompt: [{ type: 'text', text: 'Continue this chat' }] });
    await until(() => peer.calls.some(call => call.command === 'prompt sub-continue'), 'saved continuation');
    const continued = peer.calls.find(call => call.command === 'prompt sub-continue')!;
    expect(continued.flags['branch-id']).toBe('saved-branch-1');
    expect(continued.flags).toMatchObject({ 'thinking-enabled': 'true', 'thinking-effort': 'high' });
    expect(continued.envelope).toMatchObject(peer.canonical);
    expect(peer.starts).toBe(1);
    peer.terminal('saved-branch-1');
    expect((await client.reply(followup)).result).toEqual({ stopReason: 'end_turn' });
});

it('persists a fixed thinking override and rejects loading it with a different or omitted effort', async () => {
    const original = peer.client({ thinkingEffort: 'high' });
    const sessionId = await original.session();
    expect(JSON.parse(readFileSync(join(peer.registryDir, `${sessionId}.json`), 'utf8'))).toMatchObject({ thinkingEffort: 'high' });
    await original.close();
    for (const override of [{ thinkingEffort: 'low' }, {}]) {
        const changed = peer.client(override); await changed.initialize();
        expect((await changed.request('session/load', { sessionId, cwd: '/client/project', mcpServers: [] })).error?.message).toContain('belongs to thinkingEffort');
        await changed.close();
    }
    const matching = peer.client({ thinkingEffort: 'high' }); await matching.initialize();
    expect((await matching.request('session/load', { sessionId, cwd: '/client/project', mcpServers: [] })).error).toBeUndefined();
    expect(peer.calls).toHaveLength(0);
});

it('handles cancel while acceptance is pending and only finishes after Nexus saves cancelled state', async () => {
    peer.holdAcceptance = true;
    const client = peer.client(); const sessionId = await client.session();
    const prompt = client.send('session/prompt', { sessionId, prompt: [{ type: 'text', text: 'slow acceptance' }] });
    await until(() => peer.acceptQueue.length === 1, 'held acceptance');
    client.send('session/cancel', { sessionId }, true);
    await delay(20);
    expect(peer.calls.some(call => call.command === 'prompt sub-cancel')).toBe(false);
    expect(client.messages.some(message => message.id === prompt)).toBe(false);
    peer.acceptQueue.shift()!();
    expect((await client.reply(prompt)).result).toEqual({ stopReason: 'cancelled' });
    expect(peer.calls.filter(call => call.command === 'prompt sub-cancel')).toHaveLength(1);
    expect(peer.calls.find(call => call.command === 'prompt sub-cancel')!.envelope).toMatchObject(peer.canonical);
    const file = readdirSync(peer.registryDir).find(name => name.endsWith('.json'))!;
    expect(JSON.parse(readFileSync(join(peer.registryDir, file), 'utf8'))).toMatchObject({ branchId: 'saved-branch-1', acceptancePending: false });
});

it.each(['failed', 'interrupted', 'max_iterations'])('maps saved %s honestly and preserves partial output', async status => {
    const client = peer.client(); const sessionId = await client.session();
    const prompt = client.send('session/prompt', { sessionId, prompt: [{ type: 'text', text: 'work' }] });
    await until(() => peer.calls.some(call => call.command === 'prompt sub-status'), 'status polling');
    peer.terminal('saved-branch-1', status, 'Saved partial output');
    peer.jobs.get('saved-branch-1')!.error = 'Provider stopped';
    const response = await client.reply(prompt);
    if (status === 'max_iterations') expect(response.result).toEqual({ stopReason: 'max_turn_requests' });
    else expect(response.error).toMatchObject({ code: -32001, message: expect.stringContaining('Provider stopped'), data: { partialOutput: 'Saved partial output', status, branchId: 'saved-branch-1' } });
});

it('loads authoritative Nexus transcript after restart and continues the actual saved branch', async () => {
    const first = peer.client(); const sessionId = await first.session();
    const prompt = first.send('session/prompt', { sessionId, prompt: [{ type: 'text', text: 'original task' }] });
    await until(() => peer.jobs.size === 1, 'saved branch'); peer.terminal('saved-branch-1');
    await first.reply(prompt); await first.close();
    peer.jobs.get('saved-branch-1')!.messages = [{ role: 'user', content: 'Authoritative saved question' }, { role: 'assistant', content: 'Authoritative saved answer' }];
    const resumed = peer.client(); await resumed.initialize();
    const loaded = await resumed.request('session/load', { sessionId, cwd: '/client/project', mcpServers: [] });
    expect(loaded.error).toBeUndefined();
    const replay = resumed.messages.filter(message => message.method === 'session/update');
    expect(replay.map(message => ((message.params!.update as Json).content as Json).text)).toEqual(['Authoritative saved question', 'Authoritative saved answer']);
    expect(peer.calls.filter(call => call.command === 'prompt sub')).toHaveLength(1);
    const next = resumed.send('session/prompt', { sessionId, prompt: [{ type: 'text', text: 'followup after restart' }] });
    await until(() => peer.calls.some(call => call.command === 'prompt sub-continue'), 'restart continuation');
    expect(peer.calls.find(call => call.command === 'prompt sub-continue')!.flags['branch-id']).toBe('saved-branch-1');
    peer.terminal('saved-branch-1'); await resumed.reply(next);
    await resumed.close();
    const wrongVault = peer.client({ vault: 'Other vault' }); await wrongVault.initialize();
    expect((await wrongVault.request('session/load', { sessionId, cwd: '/client/project', mcpServers: [] })).error?.message).toContain('belongs to vault');
});

it('stages embedded text and provenance through Nexus tools without importing host files', async () => {
    const client = peer.client(); const sessionId = await client.session();
    const text = '---\nowner: "Mira"\n---\n\n# Notes\nLiteral `$(secret)` and \\n.';
    const prompt = client.send('session/prompt', { sessionId, prompt: [
        { type: 'text', text: 'Analyze attached material' },
        { type: 'resource', resource: { uri: 'file:///client/private/source.md', mimeType: 'text/markdown', text } },
        { type: 'resource_link', uri: 'https://example.test/article', name: 'Article' },
    ] });
    await until(() => peer.jobs.size === 1, 'resource job');
    expect(peer.staged).toHaveLength(2);
    expect(peer.staged[0].content).toContain(text);
    expect(peer.staged[0].content).toContain('file:///client/private/source.md');
    expect(peer.staged[1].content).toContain('https://example.test/article');
    const start = peer.calls.find(call => call.command === 'prompt sub')!;
    expect(JSON.parse(start.flags['context-files'])).toEqual(peer.staged.map(file => file.path));
    peer.terminal('saved-branch-1'); await client.reply(prompt);
    expect(() => parsePrompt([{ type: 'resource', resource: { uri: 'file:///x', blob: 'abc' } }])).toThrow('Unsupported');
});

it('does not resubmit on status outage and preserves the branch for later load', async () => {
    const client = peer.client(); const sessionId = await client.session();
    const prompt = client.send('session/prompt', { sessionId, prompt: [{ type: 'text', text: 'work' }] });
    await until(() => peer.calls.some(call => call.command === 'prompt sub-status'), 'status');
    peer.statusFailure = true;
    const response = await client.reply(prompt);
    expect(response.error?.message).toContain('Do not resubmit');
    expect(peer.calls.filter(call => call.command === 'prompt sub')).toHaveLength(1);
    peer.statusFailure = false; peer.terminal('saved-branch-1');
    await client.close();
    const resumed = peer.client(); await resumed.initialize();
    expect((await resumed.request('session/load', { sessionId, cwd: '/client/project', mcpServers: [] })).error).toBeUndefined();
    expect(peer.starts).toBe(1);
});

it('cancels task-owned work when stdin closes and excludes another process from the same session', async () => {
    const client = peer.client(); const sessionId = await client.session();
    const other = peer.client(); await other.initialize();
    expect((await other.request('session/load', { sessionId, cwd: '/client/project', mcpServers: [] })).error?.message).toContain('another provider process');
    client.send('session/prompt', { sessionId, prompt: [{ type: 'text', text: 'work until disconnected' }] });
    await until(() => peer.calls.some(call => call.command === 'prompt sub-status'), 'running job');
    await client.close();
    expect(peer.jobs.get('saved-branch-1')!.status).toBe('cancelled');
    expect(peer.calls.filter(call => call.command === 'prompt sub-cancel')).toHaveLength(1);
});

it('recovers a dropped acceptance by replaying only its durable operation receipt', async () => {
    peer.dropAcceptance = true;
    const client = peer.client(); const sessionId = await client.session();
    const prompt = client.send('session/prompt', { sessionId, prompt: [{ type: 'text', text: 'exact receipt task' }] });
    await until(() => peer.calls.some(call => call.command === 'prompt sub-status'), 'reconnected receipt status');
    const attempts = peer.calls.filter(call => call.command === 'prompt sub');
    expect(attempts).toHaveLength(2);
    expect(attempts[0].envelope.operationId).toMatch(/^acp-/);
    expect(attempts[1].envelope.operationId).toBe(attempts[0].envelope.operationId);
    expect(attempts[1].envelope.tool).toBe(attempts[0].envelope.tool);
    expect(peer.starts).toBe(1);
    peer.terminal('saved-branch-1');
    expect((await client.reply(prompt)).result).toEqual({ stopReason: 'end_turn' });
});

it('recovers and cancels accepted work after EOF while its original response is delayed', async () => {
    peer.holdAcceptance = true;
    const client = peer.client({ toolCallTimeoutMs: 60, shutdownTimeoutMs: 500 }); const sessionId = await client.session();
    client.send('session/prompt', { sessionId, prompt: [{ type: 'text', text: 'delayed acceptance' }] });
    await until(() => peer.acceptQueue.length === 1, 'delayed original response');
    await client.close();
    expect(peer.starts).toBe(1);
    expect(peer.jobs.get('saved-branch-1')!.status).toBe('cancelled');
    const attempts = peer.calls.filter(call => call.command === 'prompt sub');
    expect(attempts).toHaveLength(2);
    expect(attempts[1].envelope.operationId).toBe(attempts[0].envelope.operationId);
});

it('clears acceptance uncertainty only for a typed guaranteed no-start rejection', async () => {
    peer.rejectPreflight = true;
    const client = peer.client(); const sessionId = await client.session();
    const rejected = await client.request('session/prompt', { sessionId, prompt: [{ type: 'text', text: 'invalid configured model' }] });
    expect(rejected.error?.message).toContain('Invalid exact model');
    const path = join(peer.registryDir, readdirSync(peer.registryDir).find(name => name.endsWith('.json'))!);
    expect(JSON.parse(readFileSync(path, 'utf8'))).toMatchObject({ acceptancePending: false });
    peer.rejectPreflight = false;
    const retried = client.send('session/prompt', { sessionId, prompt: [{ type: 'text', text: 'now valid' }] });
    await until(() => peer.jobs.size === 1, 'start after proven rejection');
    peer.terminal('saved-branch-1');
    expect((await client.reply(retried)).result).toEqual({ stopReason: 'end_turn' });
});

it('reconnects saved-status polling after a socket disconnect in the same provider process', async () => {
    const client = peer.client(); const sessionId = await client.session();
    const prompt = client.send('session/prompt', { sessionId, prompt: [{ type: 'text', text: 'survive status transport loss' }] });
    await until(() => peer.calls.some(call => call.command === 'prompt sub-status'), 'initial status');
    const before = peer.calls.filter(call => call.command === 'prompt sub-status').length;
    peer.dropNextStatus = true;
    await until(() => !peer.dropNextStatus && peer.calls.filter(call => call.command === 'prompt sub-status').length > before + 1, 'reconnected status');
    peer.terminal('saved-branch-1');
    expect((await client.reply(prompt)).result).toEqual({ stopReason: 'end_turn' });
    expect(peer.starts).toBe(1);
});

it('recovers the exact pending acceptance receipt after hard process restart and stale-lock reclaim', async () => {
    peer.holdAcceptance = true;
    const original = peer.client(); const sessionId = await original.session();
    original.send('session/prompt', { sessionId, prompt: [{ type: 'text', text: 'survive process crash' }] });
    await until(() => peer.acceptQueue.length === 1, 'acceptance before crash');
    original.child.kill('SIGKILL');
    await until(() => original.exited, 'crashed process exited');
    const resumed = peer.client(); await resumed.initialize();
    const loaded = await resumed.request('session/load', { sessionId, cwd: '/client/project', mcpServers: [] });
    expect(loaded.error).toBeUndefined();
    expect(peer.starts).toBe(1);
    const attempts = peer.calls.filter(call => call.command === 'prompt sub');
    expect(attempts).toHaveLength(2);
    expect(attempts[1].envelope.operationId).toBe(attempts[0].envelope.operationId);
    expect(attempts[1].flags.task).toBe('survive process crash');
    await resumed.request('session/cancel', { sessionId });
    expect(peer.jobs.get('saved-branch-1')!.status).toBe('cancelled');
});

it('keeps indeterminate acceptance blocked and never substitutes a new task or operation key', async () => {
    peer.indeterminateReceipt = true;
    const client = peer.client(); const sessionId = await client.session();
    const first = await client.request('session/prompt', { sessionId, prompt: [{ type: 'text', text: 'original uncertain task' }] });
    expect(first.error?.data?.acceptanceUnknown).toBe(true);
    const second = await client.request('session/prompt', { sessionId, prompt: [{ type: 'text', text: 'must not replace original' }] });
    expect(second.error?.data?.acceptanceUnknown).toBe(true);
    const attempts = peer.calls.filter(call => call.command === 'prompt sub');
    expect(attempts).toHaveLength(2);
    expect(attempts[1].envelope.operationId).toBe(attempts[0].envelope.operationId);
    expect(attempts[1].flags.task).toBe('original uncertain task');
    expect(peer.starts).toBe(0);
});
