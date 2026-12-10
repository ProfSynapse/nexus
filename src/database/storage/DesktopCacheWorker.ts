// Dedicated worker. The shipping sqlite-vec build can use OPFS synchronous
// access handles here, including its native rollback journal and xSync.
import { SQLiteWasmBridge } from './SQLiteWasmBridge';
import type { SQLiteDatabaseHandle, SQLiteWasmModule } from './SQLiteWasmBridge';
import { UNSUPPORTED_FILE_CACHE, type DesktopCacheRequest, type OpenedDesktopCache } from './DesktopCacheProtocol';
import { SchemaMigrator } from '../schema/SchemaMigrator';
import { IndexedDBCacheBlobStore } from './IndexedDBCacheBlobStore';
import { DatabaseAdapter } from './SQLiteMigrationAdapter';
import { SCHEMA_SQL } from '../schema/schema';

interface Pool {
  OpfsSAHPoolDb: new (name: string, mode: string) => SQLiteDatabaseHandle;
  importDb(name: string, bytes: ArrayBuffer): number;
  getFileNames(): string[];
  unlink(name: string): boolean;
  pauseVfs(): void;
}

const bridge = new SQLiteWasmBridge();
const filename = '/cache.db';
let sqlite: SQLiteWasmModule;
let db: SQLiteDatabaseHandle;
let pool: Pool;
let store: IndexedDBCacheBlobStore;
let releaseLock: (() => void) | undefined;

function size(): number {
  return Number(db.selectValue('PRAGMA page_count')) * Number(db.selectValue('PRAGMA page_size'));
}

class CorruptCacheError extends Error {}

function clearFiles(): void {
  for (const name of pool.getFileNames()) {
    if (!pool.unlink(name)) throw new Error('Could not remove the old SQLite cache file.');
  }
}

async function lockDirectory(directory: string): Promise<void> {
  // The pool reserves all its files. Acquire the per-install lock before
  // calling its installer (which performs its own cleanup on open errors).
  await new Promise<void>((resolve, reject) => {
    void navigator.locks.request(directory, { signal: AbortSignal.timeout(15000) }, () =>
      new Promise<void>(release => {
        releaseLock = release;
        resolve();
      })
    ).catch((error: unknown) => {
      if (error instanceof DOMException && error.name === 'TimeoutError') {
        reject(new Error('Another window has this vault cache open.'));
      } else {
        reject(error instanceof Error ? error : new Error(String(error)));
      }
    });
  });
}

async function open(request: Extract<DesktopCacheRequest, { op: 'open' }>): Promise<OpenedDesktopCache> {
  if (!navigator.locks || typeof FileSystemFileHandle === 'undefined' ||
      !('createSyncAccessHandle' in FileSystemFileHandle.prototype)) throw new Error(UNSUPPORTED_FILE_CACHE);
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(request.key));
  const directory = 'nexus-cache-' + Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
  await lockDirectory(directory);
  sqlite = await bridge.initializeModule(request.wasm);
  const module = sqlite as SQLiteWasmModule & {
    installOpfsSAHPoolVfs(options: { directory: string }): Promise<Pool>;
  };
  pool = await module.installOpfsSAHPoolVfs({ directory });
  // IDB publishes the marker only after open, integrity check, and migration
  // succeed. Only a reset marker or a legacy image supersedes an existing file.
  store = new IndexedDBCacheBlobStore({ idbKey: request.key });
  const record = await store.readRecord();
  const migrated = record?.backend === 'opfs';
  if (record?.backend === 'reset' || record?.blob) clearFiles();
  let existing = pool.getFileNames().includes(filename);
  let handle: SQLiteDatabaseHandle | undefined;
  try {
    if (record?.blob?.byteLength) {
      const image = record.blob;
      if (image.byteLength % 512 || new TextDecoder().decode(image.slice(0, 16)) !== 'SQLite format 3\0') {
        throw new CorruptCacheError('Invalid legacy SQLite image.');
      }
      pool.importDb(filename, image);
      existing = true;
    }
    if (existing) {
      handle = new pool.OpfsSAHPoolDb(filename, 'w');
      const check = migrated ? handle.selectValue('PRAGMA quick_check(1)') : bridge.getIntegrityCheckResult(handle);
      if (check !== 'ok') throw new CorruptCacheError('SQLite cache failed its integrity check.');
    }
  } catch (error) {
    handle?.close();
    // Permission, quota and other I/O failures are retryable. Only a
    // confirmed malformed image warrants rebuilding the derived cache.
    const rc = Number((error as { resultCode?: number }).resultCode) & 255;
    if (!(error instanceof CorruptCacheError) && rc !== 11 && rc !== 26) throw error;
    console.warn('[Nexus] Rebuilding the corrupt local cache from JSONL.', error);
    clearFiles();
    handle = undefined;
  }
  db = handle ?? new pool.OpfsSAHPoolDb(filename, 'c');
  db.exec('BEGIN');
  let needsRebuild: boolean;
  try {
    if (!db.selectValue('SELECT 1 FROM sqlite_schema LIMIT 1')) db.exec(SCHEMA_SQL);
    const migration = await new SchemaMigrator(new DatabaseAdapter(bridge, db)).migrate();
    needsRebuild = migration.needsRebuild;
    if (needsRebuild) db.exec('DELETE FROM sync_state');
    db.exec('COMMIT');
  } catch (error) {
    db.close(); // Rolls back schema changes before the import is retried.
    throw error;
  }
  const bytes = size();
  await store.markFileSaved(bytes);
  return { size: bytes, needsRebuild };
}

async function execute(request: DesktopCacheRequest): Promise<unknown> {
  switch (request.op) {
    case 'open': return open(request);
    case 'size': {
      const bytes = size();
      await store.markFileSaved(bytes);
      return bytes;
    }
    case 'exec': return bridge.exec(db, request.sql);
    case 'run': return bridge.run(db, sqlite, request.sql, request.params);
    case 'query': return bridge.query(db, request.sql, request.params);
    case 'queryOne': return bridge.queryOne(db, request.sql, request.params);
    case 'close':
      bridge.close(db);
      pool.pauseVfs();
      releaseLock?.();
      return;
  }
}

self.onmessage = async (event: MessageEvent<{ id: number; request: DesktopCacheRequest }>) => {
  const { id, request } = event.data;
  try {
    self.postMessage({ id, value: await execute(request) });
  } catch (error) {
    self.postMessage({ id, error: error instanceof Error ? error.message : String(error),
      code: (error as { resultCode?: number })?.resultCode });
  }
};
