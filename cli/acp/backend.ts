import { McpLineClient, McpToolResult } from '../mcpLineClient';
import { serializeToolArgv } from '../commandLine';
import { SavedSession } from './registry';

export function record(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export class NexusToolError extends Error {
    constructor(message: string, readonly notStarted: boolean) { super(message); }
}

function toolFailure(result: Record<string, unknown>, fallback: string): NexusToolError {
    return new NexusToolError(String(result.error || fallback), result.notStarted === true || record(result.data) && result.data.notStarted === true);
}

/** Normal Nexus responses flatten the tool data inside an MCP text block. */
export function unpack(result: McpToolResult): Record<string, unknown> {
    if (record(result.structuredContent)) {
        if (result.structuredContent.success === false || result.isError) throw toolFailure(result.structuredContent, 'Nexus tool failed');
        return result.structuredContent;
    }
    const text = (result.content || []).filter(block => block.type === 'text').map(block => block.text || '').join('\n');
    let parsed: unknown;
    try { parsed = JSON.parse(text); }
    catch {
        // A session rename notice may precede the normal JSON envelope.
        const detail = text.indexOf('Full Error Details:\n');
        const start = detail >= 0 ? text.indexOf('{', detail) - 2 : text.indexOf('\n\n{');
        try { parsed = start >= 0 ? JSON.parse(text.slice(start + 2)) : undefined; }
        catch { parsed = undefined; }
    }
    if (!record(parsed)) throw new Error(text || 'Nexus returned no structured tool result');
    if (result.isError || parsed.success === false) throw toolFailure(parsed, text);
    return parsed;
}

export class NexusBackend {
    private connection?: Promise<void>;
    private closed = false;
    constructor(readonly client: McpLineClient) {}
    private connect(): Promise<void> {
        if (this.closed) return Promise.reject(new Error('Nexus MCP connection is closed'));
        if (!this.connection) this.connection = this.client.connect().then(async () => { await this.client.initialize(); }).catch(error => {
            this.client.close(); this.connection = undefined; throw error;
        });
        return this.connection;
    }
    async call(session: SavedSession, command: string[], goal: string, operationId?: string): Promise<Record<string, unknown>> {
        await this.connect();
        let response: McpToolResult;
        try { response = await this.client.callTool('toolManager_useTools', {
            workspaceId: session.nexusWorkspace,
            sessionId: session.nexusSession,
            memory: `This ACP session connects a T3 conversation to a saved Nexus chat. Session ${session.id}${session.branchId ? `, branch ${session.branchId}` : ''}.`,
            goal,
            tool: serializeToolArgv(command),
            ...(operationId ? { operationId } : {}),
        }); } catch (error) {
            // A later status read may reconnect; never retry this call implicitly.
            this.client.close(); this.connection = undefined; throw error;
        }
        const result = unpack(response);
        const context = record(result.context) ? result.context : result;
        if (typeof context.sessionId === 'string') session.nexusSession = context.sessionId;
        if (typeof context.workspaceId === 'string') session.nexusWorkspace = context.workspaceId;
        return result;
    }
    close(): void { this.closed = true; this.client.close(); this.connection = undefined; }
}
