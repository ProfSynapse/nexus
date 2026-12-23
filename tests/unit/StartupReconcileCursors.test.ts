/**
 * A start with nothing new must be cheap, and must never hide events (#451).
 *
 * Observed live: about 4,500 traces were missing from a cache while their JSONL
 * was intact. A startup rebuild emptied the entity tables but kept
 * `shard_cursors`, so shards it had not replayed looked already applied. The
 * same vault also spent minutes per start re-listing and rescanning shards that
 * had not changed.
 *
 * Real pieces: node:sqlite with the production schema and migrations,
 * SQLiteMaintenanceService, SQLiteSyncStateStore, VaultEventStore with its shard
 * reader, ReconcilePipeline, SyncCoordinator and the appliers. Only the vault
 * adapter (an in-memory file system) stands in. The regression test this grew
 * from was contributed by Midway65 on the issue.
 */

import type { App } from 'obsidian';
import { SCHEMA_SQL } from '../../src/database/schema/schema';
import { SchemaMigrator } from '../../src/database/schema/SchemaMigrator';
import type { RunResult } from '../../src/database/interfaces/IStorageBackend';
import { SQLiteMaintenanceService } from '../../src/database/storage/SQLiteMaintenanceService';
import { SQLiteSyncStateStore } from '../../src/database/storage/SQLiteSyncStateStore';
import { VaultEventStore } from '../../src/database/storage/vaultRoot/VaultEventStore';
import { ReconcilePipeline } from '../../src/database/sync/ReconcilePipeline';
import { SyncCoordinator } from '../../src/database/sync/SyncCoordinator';
import type { IJSONLWriter, ISQLiteCacheManager } from '../../src/database/sync/SyncCoordinator';
import { createMockApp } from '../helpers/mockVaultAdapter';

interface NodeSqliteDb {
  exec(sql: string): void;
  prepare(sql: string): {
    run(...params: unknown[]): unknown;
    all(...params: unknown[]): Record<string, unknown>[];
    get(...params: unknown[]): Record<string, unknown> | undefined;
  };
}

type NodeSqliteConstructor = new (
  path: string,
  options?: { enableForeignKeyConstraints?: boolean }
) => NodeSqliteDb;

function loadNodeSqlite(): NodeSqliteConstructor | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return (require('node:sqlite') as { DatabaseSync: NodeSqliteConstructor }).DatabaseSync;
  } catch {
    return null;
  }
}

const DatabaseSync = loadNodeSqlite();
const describeWithSqlite = DatabaseSync ? describe : describe.skip;

const DEVICE = 'dev';
const ROOT = 'Nexus/data';

type Event = Record<string, unknown> & { id: string; timestamp: number };

const trace = (id: string, workspaceId: string, timestamp: number, deviceId = DEVICE): Event => ({
  id: `evt-${id}`, type: 'trace_added', deviceId, timestamp,
  workspaceId, sessionId: 's1', data: { id, content: `trace ${id}` }
});
const workspace = (id: string, timestamp = 1): Event => ({
  id: `evt-ws-${id}`, type: 'workspace_created', deviceId: DEVICE, timestamp,
  data: { id, name: `Name of ${id}`, rootFolder: '/', created: timestamp }
});
const session = (id: string, workspaceId: string, timestamp: number): Event => ({
  id: `evt-${id}-${workspaceId}`, type: 'session_created', deviceId: DEVICE, timestamp,
  workspaceId, data: { id, name: `Session ${id}`, startTime: timestamp }
});

const shardPath = (streamId: string, shard = 1) =>
  `${ROOT}/workspaces/${streamId}/shard-${String(shard).padStart(6, '0')}.jsonl`;
const lines = (events: Event[]) => events.map(event => `${JSON.stringify(event)}\n`).join('');

async function setUp(shards: Record<string, Event[]>) {
  const { app, adapter } = createMockApp({
    initialFiles: Object.fromEntries(Object.entries(shards).map(([path, events]) => [path, lines(events)]))
  });
  const eventStore = new VaultEventStore({
    app, resolution: { resolvedPath: 'Nexus', dataPath: ROOT, maxShardBytes: 4_000_000 }
  });
  const writer: IJSONLWriter = {
    getDeviceId: () => DEVICE,
    listFiles: category => eventStore.listFiles(category),
    getFileModTime: file => eventStore.getFileModTime(file),
    readEvents: async <T>(file: string) => (await eventStore.readEvents(file)) as T[],
    getEventsNotFromDevice: async () => []
  };

  // sqlite-wasm leaves foreign keys off by default; node:sqlite turns them on.
  const db = new DatabaseSync!(':memory:', { enableForeignKeyConstraints: false });
  const plainVectors = (sql: string) => sql.replace(
    /CREATE VIRTUAL TABLE IF NOT EXISTS (\w+) USING vec0\([^;]*\)(?=;|$)/g,
    'CREATE TABLE IF NOT EXISTS $1 (rowid INTEGER PRIMARY KEY)'
  );
  db.exec(plainVectors(SCHEMA_SQL));

  const bind = (params: unknown[] = []) => params.map(value => (value === undefined ? null : value));
  /** Trace ids whose INSERT throws, standing in for a failed write. */
  const failing = new Set<string>();
  const query = async <T>(sql: string, params?: unknown[]) => db.prepare(sql).all(...bind(params)) as T[];
  const queryOne = async <T>(sql: string, params?: unknown[]) =>
    (db.prepare(sql).get(...bind(params)) ?? null) as T | null;
  const run = async (sql: string, params?: unknown[]) => {
    if (/INTO memory_traces/.test(sql) && failing.has(String(params?.[0]))) {
      throw new Error('disk I/O error');
    }
    return db.prepare(sql).run(...bind(params)) as RunResult;
  };
  const transaction = async <T>(fn: () => Promise<T>) => fn();

  const syncState = new SQLiteSyncStateStore(query, queryOne, run);
  const maintenance = new SQLiteMaintenanceService({
    app: {} as App, dbPath: ':memory:',
    exec: async sql => { db.exec(plainVectors(sql)); },
    query, queryOne, transaction
  });
  const isEventApplied = jest.fn((id: string) => syncState.isEventApplied(id));
  const cache = {
    run, query, queryOne, transaction, isEventApplied,
    getSyncState: (deviceId: string) => syncState.getSyncState(deviceId),
    updateSyncState: (deviceId: string, timestamp: number, files: Record<string, number>) =>
      syncState.updateSyncState(deviceId, timestamp, files),
    markEventApplied: (id: string) => syncState.markEventApplied(id),
    clearAllData: () => maintenance.clearAllData(),
    rebuildFTSIndexes: async () => undefined,
    save: async () => undefined
  } as unknown as ISQLiteCacheManager;

  const coordinator = new SyncCoordinator(writer, cache);
  const appliers = coordinator.getAppliers();
  const pipeline = new ReconcilePipeline({
    vaultEventStore: eventStore, syncStateStore: syncState, sqliteCache: cache,
    workspaceApplier: appliers.workspace, conversationApplier: appliers.conversation,
    taskApplier: appliers.task, deviceId: DEVICE
  });
  coordinator.setReconcilePipeline(pipeline);

  return {
    db, adapter, coordinator, pipeline, failing, isEventApplied,
    append: (path: string, ...events: Event[]) => adapter.append(path, lines(events)),
    overwrite: (path: string, ...events: Event[]) => adapter.write(path, lines(events)),
    traceIds: () => db.prepare('SELECT id FROM memory_traces ORDER BY id').all().map(row => row.id),
    /** Bring the cache up to date, then report what the next start would do. */
    settledStart: async () => {
      await pipeline.reconcileAll();
      return pipeline.reconcileAll();
    }
  };
}

const LEGACY = 'ws_Research Notes';

describeWithSqlite('full rebuild and shard cursors', () => {
  let warn: jest.SpyInstance;
  beforeEach(() => { warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined); });
  afterEach(() => { warn.mockRestore(); });

  it('replays a stream that has no workspace_created event, without inventing a workspace', async () => {
    const h = await setUp({
      [shardPath(LEGACY)]: [trace('t1', 'Research Notes', 10), trace('t2', 'Research Notes', 20)],
      [shardPath('ws_w1')]: [workspace('w1'), trace('t3', 'w1', 30)]
    });
    await h.coordinator.sync();
    expect(h.traceIds()).toEqual(['t1', 't2', 't3']);

    expect(await h.coordinator.fullRebuild()).toMatchObject({ success: true, errors: [] });
    // Pre-fix: ['t3'], and it stayed that way after every later sync.
    expect(h.traceIds()).toEqual(['t1', 't2', 't3']);
    expect(h.db.prepare('SELECT id FROM workspaces').all()).toEqual([{ id: 'w1' }]);
  });

  it('applies on the next sync an event the rebuild could not', async () => {
    const h = await setUp({ [shardPath('ws_w1')]: [workspace('w1'), trace('t1', 'w1', 10), trace('t2', 'w1', 20)] });
    await h.coordinator.sync();

    h.failing.add('t1');
    await h.coordinator.fullRebuild();
    expect(h.traceIds()).toEqual(['t2']);

    // Pre-fix: the cursor from before the rebuild hid the shard for good.
    h.failing.clear();
    await h.coordinator.sync();
    expect(h.traceIds()).toEqual(['t1', 't2']);
  });

  it('does not look events up one by one on the first start after a rebuild', async () => {
    const many = Array.from({ length: 1200 }, (_, i) => trace(`t${i}`, 'w1', 10 + i));
    const h = await setUp({ [shardPath('ws_w1')]: [workspace('w1'), ...many] });
    await h.coordinator.fullRebuild();

    h.isEventApplied.mockClear();
    const first = await h.pipeline.reconcileAll();
    expect(first).toMatchObject({ success: true, eventsApplied: 0, eventsSkipped: 1201 });
    expect(h.isEventApplied).not.toHaveBeenCalled();
    expect(await h.pipeline.reconcileAll()).toMatchObject({ shardsFastPathed: 1, shardsScanned: 0 });
  });

  // Seen in real vaults: a session declared under a workspace id and again,
  // seconds later, under that workspace's name. Both listing orders matter.
  it.each([['ws_AAA', 'AAA'], ['ws_zzz', 'zzz']])(
    'keeps a session in its real workspace when %s, which has no workspace, declares it too',
    async (legacyStream, legacyId) => {
      const h = await setUp({
        [shardPath('ws_m1')]: [workspace('m1'), session('s1', 'm1', 10)],
        [shardPath(legacyStream)]: [session('s1', legacyId, 20), session('s2', legacyId, 21)]
      });
      const owners = () => h.db.prepare('SELECT id, workspaceId FROM sessions ORDER BY id').all();
      const expected = [{ id: 's1', workspaceId: 'm1' }, { id: 's2', workspaceId: legacyId }];

      await h.coordinator.sync();
      expect(owners()).toEqual(expected);
      await h.coordinator.fullRebuild();
      expect(owners()).toEqual(expected);
    }
  );

  // Also seen in a real vault: the workspace's own workspace_created is dated
  // after its sessions, so it has no row yet when they are replayed.
  it.each([['ws_AAA', 'AAA'], ['ws_zzz', 'zzz']])(
    'keeps a session in a workspace created after it when %s declares it too',
    async (legacyStream, legacyId) => {
      const h = await setUp({
        [shardPath('ws_m1')]: [session('s1', 'm1', 10), workspace('m1', 500)],
        [shardPath(legacyStream)]: [session('s1', legacyId, 20)]
      });
      const owners = () => h.db.prepare('SELECT workspaceId FROM sessions').all();

      await h.coordinator.sync();
      expect(owners()).toEqual([{ workspaceId: 'm1' }]);
      await h.coordinator.fullRebuild();
      expect(owners()).toEqual([{ workspaceId: 'm1' }]);
    }
  );

  it('still moves a session between two real workspaces', async () => {
    const h = await setUp({
      [shardPath('ws_a1')]: [workspace('a1'), session('s1', 'a1', 10)],
      [shardPath('ws_b1')]: [workspace('b1'), session('s1', 'b1', 20)]
    });
    await h.coordinator.sync();
    expect(h.db.prepare('SELECT workspaceId FROM sessions').all()).toEqual([{ workspaceId: 'b1' }]);
  });
});

describeWithSqlite('upgrading a cache whose cursors already hide events', () => {
  it('applies the hidden events on the first sync after the migration', async () => {
    const h = await setUp({
      [shardPath(LEGACY)]: [trace('t1', 'Research Notes', 10), trace('t2', 'Research Notes', 20)],
      [shardPath('ws_w1')]: [workspace('w1'), trace('t3', 'w1', 30)]
    });
    await h.coordinator.sync();
    // The state a 5.23 startup rebuild left behind: rows gone, cursor kept.
    h.db.exec(`
      DELETE FROM memory_traces WHERE id IN ('t1', 't2');
      DELETE FROM applied_events WHERE eventId IN ('evt-t1', 'evt-t2');
      DELETE FROM schema_version;
      INSERT INTO schema_version VALUES (18, 0);
    `);
    await h.coordinator.sync();
    expect(h.traceIds()).toEqual(['t3']);

    const result = await new SchemaMigrator({
      exec: sql => [{ values: h.db.prepare(sql).all().map(row => Object.values(row)) }],
      run: (sql, params = []) => { h.db.prepare(sql).run(...params); }
    }).migrate();
    expect(result).toMatchObject({ fromVersion: 18, needsRebuild: false });

    await h.coordinator.sync();
    expect(h.traceIds()).toEqual(['t1', 't2', 't3']);
  });
});

describeWithSqlite('a start with nothing new', () => {
  const PATH = shardPath('ws_w1');

  it.each([
    ['share a timestamp', [workspace('w1'), trace('tb', 'w1', 10), trace('ta', 'w1', 10)]],
    ['arrive out of clock order', [workspace('w1'), trace('t1', 'w1', 50), trace('t2', 'w1', 20)]]
  ])('skips a shard whose events %s', async (_label, events) => {
    const h = await setUp({ [PATH]: events });
    // Pre-fix: shardsScanned 1, on every start.
    expect(await h.settledStart()).toMatchObject({ shardsFastPathed: 1, shardsScanned: 0 });
  });

  it('still applies an append from a device whose clock lags', async () => {
    const h = await setUp({ [PATH]: [workspace('w1'), trace('t1', 'w1', 1000)] });
    await h.settledStart();
    await h.append(PATH, trace('late', 'w1', 5, 'other-device'));
    expect(await h.pipeline.reconcileAll()).toMatchObject({ eventsApplied: 1 });
    expect(h.traceIds()).toEqual(['late', 't1']);
  });

  it('still applies a line merged in above an unchanged last line', async () => {
    const h = await setUp({ [PATH]: [workspace('w1'), trace('t1', 'w1', 10)] });
    await h.settledStart();
    await h.overwrite(PATH, workspace('w1'), trace('merged', 'w1', 5), trace('t1', 'w1', 10));
    await h.pipeline.reconcileAll();
    expect(h.traceIds()).toEqual(['merged', 't1']);
  });

  it('applies a line that was cut off mid-write once the rest of it arrives', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    const h = await setUp({ [PATH]: [workspace('w1'), trace('t1', 'w1', 10)] });
    const whole = lines([trace('t2', 'w1', 20)]);
    await h.adapter.append(PATH, whole.slice(0, 25));
    await h.settledStart();
    expect(h.traceIds()).toEqual(['t1']);
    await h.adapter.append(PATH, whole.slice(25));
    await h.pipeline.reconcileAll();
    expect(h.traceIds()).toEqual(['t1', 't2']);
    warn.mockRestore();
  });

  it('retries an event that failed to apply, then settles', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    const h = await setUp({ [PATH]: [workspace('w1'), trace('t1', 'w1', 10), trace('t2', 'w1', 20)] });
    h.failing.add('t1');
    expect(await h.pipeline.reconcileAll()).toMatchObject({ success: false, eventsApplied: 2 });
    expect(warn).toHaveBeenCalledWith(expect.stringContaining(PATH));

    h.failing.clear();
    // Pre-fix: the cursor had moved past t1, so it was never tried again.
    expect(await h.pipeline.reconcileAll()).toMatchObject({ success: true, eventsApplied: 1 });
    expect(h.traceIds()).toEqual(['t1', 't2']);
    expect(await h.pipeline.reconcileAll()).toMatchObject({ shardsFastPathed: 1 });
    warn.mockRestore();
  });

  it('applies an event once when the shard holds it twice', async () => {
    const h = await setUp({ [PATH]: [workspace('w1'), trace('t1', 'w1', 10), trace('t1', 'w1', 10)] });
    expect(await h.pipeline.reconcileAll()).toMatchObject({ eventsApplied: 2, eventsSkipped: 1 });
    expect(await h.pipeline.reconcileAll()).toMatchObject({ shardsFastPathed: 1 });
  });

  it('lists each stream once, however many shards it has', async () => {
    const shards = 12;
    const h = await setUp(Object.fromEntries(Array.from({ length: shards }, (_, i) =>
      [shardPath('ws_w1', i + 1), [trace(`t${i}`, 'w1', i + 1)]]
    )));
    await h.pipeline.reconcileAll();
    const streamListings = () => h.adapter.list.mock.calls.filter(([path]) => path.endsWith('/ws_w1')).length;
    // Pre-fix: 13, one listing plus one per shard.
    expect(streamListings()).toBe(1);
    expect(h.traceIds()).toHaveLength(shards);
  });

  it('survives a shard that disappears between the listing and the read', async () => {
    const h = await setUp({
      [shardPath('ws_w1', 1)]: [workspace('w1'), trace('t1', 'w1', 1)],
      [shardPath('ws_w1', 2)]: [trace('t2', 'w1', 2)]
    });
    const stat = h.adapter.stat.getMockImplementation()!;
    h.adapter.stat.mockImplementation(async path => {
      const result = await stat(path);
      if (path === shardPath('ws_w1', 2)) await h.adapter.remove(path).catch(() => undefined);
      return result;
    });
    expect(await h.pipeline.reconcileAll()).toMatchObject({ success: true, eventsApplied: 2 });
    expect(h.traceIds()).toEqual(['t1']);
  });
});
