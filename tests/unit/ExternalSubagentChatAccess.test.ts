/**
 * A saved external task must expose its API branch through the normal history
 * query, even though history intentionally excludes branch conversations.
 * Use the real repository SQL and conversation hydration; only message storage
 * is a fixture. Removing includeBranches from hydration makes this test fail.
 */
import { ConversationService } from '../../src/services/ConversationService';
import { ConversationQueryService } from '../../src/services/chat/ConversationQueryService';
import { ConversationRepository } from '../../src/database/repositories/ConversationRepository';
import { QueryCache } from '../../src/database/optimizations/QueryCache';
import { SCHEMA_SQL } from '../../src/database/schema/schema';
import type { RepositoryDependencies } from '../../src/database/repositories/base/BaseRepository';
import type { IStorageAdapter } from '../../src/database/interfaces/IStorageAdapter';
import type { MessageData } from '../../src/types/storage/HybridStorageTypes';

interface SqliteDb {
  exec(sql: string): void;
  close(): void;
  prepare(sql: string): {
    run(...params: unknown[]): unknown;
    all(...params: unknown[]): Record<string, unknown>[];
    get(...params: unknown[]): Record<string, unknown> | undefined;
  };
}

function loadSqlite(): (new (path: string) => SqliteDb) | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return (require('node:sqlite') as { DatabaseSync: new (path: string) => SqliteDb }).DatabaseSync;
  } catch {
    return null;
  }
}
const DatabaseSync = loadSqlite();
const describeWithSqlite = DatabaseSync ? describe : describe.skip;

describeWithSqlite('saved external subagent chat access', () => {
  it('lists the task parent and hydrates its user request with the continuable API branch', async () => {
    const db = new DatabaseSync!(':memory:');
    try {
      db.exec(SCHEMA_SQL.replace(
        /CREATE VIRTUAL TABLE IF NOT EXISTS (\w+) USING vec0\([\s\S]*?\);/g,
        'CREATE TABLE IF NOT EXISTS $1 (rowid INTEGER PRIMARY KEY, embedding BLOB);'
      ));
      const chatSettings = { providerId: 'anthropic', modelId: 'claude-haiku-5-5:1m', workspaceId: 'workspace', sessionId: 'session' };
      const insert = db.prepare('INSERT INTO conversations (id, title, created, updated, vaultName, metadataJson) VALUES (?, ?, 1, 1, ?, ?)');
      insert.run('parent', 'External task: Review synthetic note', 'test', JSON.stringify({ chatSettings }));
      insert.run('branch', 'Subagent: Review synthetic note', 'test', JSON.stringify({
        chatSettings, parentConversationId: 'parent', parentMessageId: 'request', branchType: 'subagent', inheritContext: false,
        subagent: { subagentId: 'api-task', task: 'Review synthetic note', state: 'complete', iterations: 1, maxIterations: 3, startedAt: 1 }
      }));
      const sqliteCache = {
        query: async <T>(sql: string, params: unknown[] = []) => db.prepare(sql).all(...params) as T[],
        queryOne: async <T>(sql: string, params: unknown[] = []) => (db.prepare(sql).get(...params) ?? null) as T | null
      };
      const repository = new ConversationRepository({ sqliteCache, queryCache: new QueryCache() } as RepositoryDependencies);
      const storedMessages: Record<string, MessageData[]> = {
        parent: [{ id: 'request', conversationId: 'parent', role: 'user', content: 'Review synthetic note', timestamp: 1, state: 'complete', sequenceNumber: 0, metadata: { type: 'external_subagent_request' } }],
        branch: [{ id: 'answer', conversationId: 'branch', role: 'assistant', content: 'Reviewed.', timestamp: 2, state: 'complete', sequenceNumber: 0 }]
      };
      const adapter = {
        isReady: () => true,
        getConversation: (id: string) => repository.getById(id),
        getConversations: repository.getConversations.bind(repository),
        getMessages: async (id: string) => ({ items: storedMessages[id] ?? [], page: 0, pageSize: 1000, totalItems: storedMessages[id]?.length ?? 0, totalPages: 1, hasNextPage: false, hasPreviousPage: false })
      } as unknown as IStorageAdapter;
      const service = new ConversationService(
        {} as ConstructorParameters<typeof ConversationService>[0],
        {} as ConstructorParameters<typeof ConversationService>[1],
        {} as ConstructorParameters<typeof ConversationService>[2],
        adapter
      );
      const queries = new ConversationQueryService(service);

      const history = await queries.listConversations();
      expect(history.items.map(conversation => conversation.id)).toEqual(['parent']);
      const parent = await queries.getConversation(history.items[0].id);
      expect(parent?.messages[0]).toMatchObject({ role: 'user', branches: [{ id: 'branch', type: 'subagent' }] });
      const branch = await queries.getConversation(parent!.messages[0].branches![0].id);
      expect(branch?.metadata?.chatSettings).toEqual(chatSettings);
      expect(branch?.messages[0].content).toBe('Reviewed.');
    } finally {
      db.close();
    }
  });
});
