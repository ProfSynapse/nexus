/** Private machine-local routing metadata. The vault remains the transcript source. */
import { constants } from 'node:fs';
import * as fs from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import type { ThinkingEffort } from '../../src/types/llm/ProviderTypes';
import { THINKING_EFFORTS } from '../../src/services/llm/utils/thinkingLevels';

export interface SavedSession {
    id: string;
    vault: string;
    workspace: string;
    provider: string;
    model: string;
    thinkingEffort?: ThinkingEffort;
    nexusSession: string;
    nexusWorkspace: string;
    cwd: string;
    branchId?: string;
    parentConversationId?: string;
    /** An acceptance timeout is ambiguous: never silently start another branch. */
    acceptancePending?: boolean;
    pendingOperation?: { id: string; command: string[]; goal: string };
    createdAt: string;
}

export function defaultRegistryDir(): string {
    if (process.platform === 'win32') return join(process.env.LOCALAPPDATA || join(homedir(), 'AppData', 'Local'), 'nexus', 'acp');
    return join(process.env.XDG_STATE_HOME || join(homedir(), '.local', 'state'), 'nexus', 'acp');
}

function validId(id: string): boolean { return /^nexus-[0-9a-f-]{36}$/.test(id); }
function dead(pid: unknown): boolean {
    if (typeof pid !== 'number' || !Number.isSafeInteger(pid) || pid < 1) return false;
    try { process.kill(pid, 0); return false; }
    catch (error) { return (error as NodeJS.ErrnoException).code === 'ESRCH'; }
}

export class SessionRegistry {
    constructor(readonly directory: string) {}
    async prepare(): Promise<void> {
        await fs.mkdir(this.directory, { recursive: true, mode: 0o700 });
        const stat = await fs.lstat(this.directory);
        if (!stat.isDirectory() || stat.isSymbolicLink() || (process.getuid && stat.uid !== process.getuid())) {
            throw new Error(`ACP registry must be a user-owned directory, without a symlink: ${this.directory}`);
        }
        if (process.platform !== 'win32' && (stat.mode & 0o077)) await fs.chmod(this.directory, 0o700);
    }
    private path(id: string, suffix = '.json'): string {
        if (!validId(id)) throw new Error('Invalid Nexus ACP session ID');
        return join(this.directory, id + suffix);
    }
    async read(id: string): Promise<SavedSession> {
        const file = await fs.open(this.path(id), constants.O_RDONLY | (constants.O_NOFOLLOW || 0));
        try {
            const stat = await file.stat();
            if (!stat.isFile() || (process.getuid && stat.uid !== process.getuid())) throw new Error('Unsafe ACP session metadata file');
            const value: unknown = JSON.parse(await file.readFile('utf8'));
            if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Malformed ACP session metadata');
            const record = value as Record<string, unknown>;
            for (const key of ['id', 'vault', 'workspace', 'provider', 'model', 'nexusSession', 'nexusWorkspace', 'cwd', 'createdAt']) {
                if (typeof record[key] !== 'string') throw new Error(`Malformed ACP session metadata: ${key}`);
            }
            if (record.id !== id || (record.branchId !== undefined && typeof record.branchId !== 'string')) throw new Error('Malformed ACP branch mapping');
            if (record.thinkingEffort !== undefined && !THINKING_EFFORTS.some(effort => effort === record.thinkingEffort)) throw new Error('Malformed ACP thinking configuration');
            if (record.pendingOperation !== undefined) {
                const operation = record.pendingOperation as { id?: unknown; command?: unknown; goal?: unknown };
                if (!operation || typeof operation.id !== 'string' || typeof operation.goal !== 'string' || !Array.isArray(operation.command) || !operation.command.every(value => typeof value === 'string')) throw new Error('Malformed ACP acceptance operation');
            }
            return record as unknown as SavedSession;
        } finally { await file.close(); }
    }
    async save(session: SavedSession): Promise<void> {
        const target = this.path(session.id);
        const temporary = target + '.' + randomUUID() + '.tmp';
        const file = await fs.open(temporary, 'wx', 0o600);
        try { await file.writeFile(JSON.stringify(session) + '\n'); await file.sync(); }
        finally { await file.close(); }
        try { await fs.rename(temporary, target); }
        finally { await fs.unlink(temporary).catch(() => undefined); }
    }
    /** Exclusive across processes, including a guarded reclaim after a dead owner. */
    async acquire(id: string): Promise<() => Promise<void>> {
        const lock = this.path(id, '.lock');
        const reaper = this.path(id, '.reaping');
        const token = randomUUID();
        const create = async () => {
            const file = await fs.open(lock, 'wx', 0o600);
            try { await file.writeFile(JSON.stringify({ pid: process.pid, token })); }
            finally { await file.close(); }
        };
        try {
            await fs.lstat(reaper).then(() => { throw new Error('ACP session lock is being recovered; retry shortly'); }, (error: NodeJS.ErrnoException) => { if (error.code !== 'ENOENT') throw error; });
            await create();
        } catch (error) {
            if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
            let owner: { pid?: unknown };
            try { owner = JSON.parse(await fs.readFile(lock, 'utf8')) as { pid?: unknown }; }
            catch { throw new Error(`ACP session is locked. Inspect ${lock} before recovery.`); }
            if (!dead(owner.pid)) throw new Error(`ACP session is already open in another provider process (PID ${String(owner.pid)}).`);
            try { await fs.mkdir(reaper, { mode: 0o700 }); }
            catch { throw new Error(`ACP session lock recovery in progress. Inspect ${reaper} if its owner stopped.`); }
            try {
                const current = JSON.parse(await fs.readFile(lock, 'utf8')) as { pid?: unknown };
                if (!dead(current.pid)) throw new Error('ACP session is already open in another provider process');
                await fs.unlink(lock);
                await create();
            } finally { await fs.rmdir(reaper); }
        }
        return async () => {
            const owner = JSON.parse(await fs.readFile(lock, 'utf8')) as { token?: string };
            if (owner.token === token) await fs.unlink(lock);
        };
    }
}
