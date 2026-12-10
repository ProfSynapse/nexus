// Runs inside an isolated Chromium profile started by run.mjs.
import { DesktopCacheClient } from '../../../src/database/storage/DesktopCacheClient';
import { SQLiteCacheManager } from '../../../src/database/storage/SQLiteCacheManager';
import { SQLiteWasmBridge } from '../../../src/database/storage/SQLiteWasmBridge';
import { IndexedDBCacheBlobStore } from '../../../src/database/storage/IndexedDBCacheBlobStore';
import { SCHEMA_SQL } from '../../../src/database/schema/schema';
import type { App } from 'obsidian';

function check(value: unknown, message: string): asserts value {
  if (!value) throw new Error(message);
}

async function exercise() {
  // Match Obsidian's Electron worker host. Vanilla Chromium otherwise
  // misses the WASM glue selecting an unsupported Node environment.
  const createObjectURL = URL.createObjectURL.bind(URL);
  URL.createObjectURL = blob => createObjectURL(blob instanceof Blob && blob.type === 'text/javascript'
    ? new Blob(["self.process = { versions: { node: '22' }, type: 'worker' };\n", blob], { type: blob.type })
    : blob);
  const full = location.search === '?scale';
  const wasm = await (await fetch('/sqlite3.wasm')).arrayBuffer();
  const app = { vault: { configDir: '.test', adapter: {
    exists: async () => true, readBinary: async () => wasm.slice(0),
  } } } as unknown as App;
  const store = new IndexedDBCacheBlobStore({ idbKey: 'generated-fixture' });
  const manager = () => new SQLiteCacheManager({ app, blobStore: store, wasmPath: 'sqlite3.wasm', dbPath: 'synthetic/cache.db' });

  // Seed the exact previous desktop format, including a cache-only vec0 row.
  const bridge = new SQLiteWasmBridge();
  const module = await bridge.initializeModule(wasm);
  const old = bridge.createMemoryDatabase(module);
  old.exec(SCHEMA_SQL);
  old.exec("INSERT INTO workspaces(id,name,rootFolder,created,lastAccessed) VALUES ('ws','Fixture','/',0,0)");
  old.exec('INSERT INTO note_embeddings(rowid,embedding) VALUES (42,zeroblob(1536))');
  await store.write(bridge.exportDatabase(module, old));
  old.close();

  let cache = manager();
  await cache.initialize();
  check((await store.readRecord())?.backend === 'opfs', 'Migration did not publish the file');
  check((await cache.queryOne<{ n: number }>('SELECT count(*) n FROM note_embeddings WHERE rowid=42'))?.n === 1, 'Legacy vector lost');
  const contender = manager();
  try { await contender.initialize(); throw new Error('Concurrent open succeeded'); }
  catch (error) { check(String(error).includes('Another window'), String(error)); }

  // Terminate a worker with a hot journal and a tiny page cache so dirty
  // pages have spilled. The next opener must recover the last commit.
  if (!full) {
    await cache.close();
    const interrupted = await DesktopCacheClient.create(() => {});
    await interrupted.call({ op: 'open', key: store.idbKey, wasm });
    await interrupted.call({ op: 'exec', sql: "PRAGMA cache_size=8; BEGIN; UPDATE workspaces SET name='uncommitted'; CREATE TABLE spill(data BLOB); INSERT INTO spill VALUES (zeroblob(8000000))" });
    interrupted.terminate();
    await cache.initialize();
    const row = await cache.queryOne<{ name: string }>("SELECT name FROM workspaces WHERE id='ws'");
    check(row?.name === 'Fixture', 'Crash recovery lost the committed workspace');
    check(!(await cache.queryOne("SELECT 1 FROM sqlite_schema WHERE name='spill'")), 'Recovered uncommitted schema');
  }
  const counts = full ? { traces: 114199, sessions: 6799, states: 4955, tasks: 2579 }
    : { traces: 11, sessions: 7, states: 5, tasks: 3 };
  function series(count: number) {
    return `WITH RECURSIVE r(i) AS (VALUES(1) UNION ALL SELECT i+1 FROM r WHERE i<${count}) `;
  }
  await cache.exec(series(counts.sessions) + "INSERT INTO sessions(id,workspaceId,name) SELECT 's'||i,'ws','session'||i FROM r");
  await cache.exec("INSERT INTO projects(id,workspaceId,name,created,updated) VALUES('p','ws','Project',0,0)");
  await cache.exec(series(counts.tasks) + "INSERT INTO tasks(id,workspaceId,projectId,title,created,updated) SELECT 't'||i,'ws','p','task'||i,0,0 FROM r");
  // Fixed-width, generated text, with a different suffix on every row. The
  // stress case deliberately exceeds the incident's allocation as a DB image.
  await cache.exec(series(counts.states) + "INSERT INTO states(id,sessionId,workspaceId,name,created,stateJson) SELECT 'st'||i,'s1','ws','state'||i,0,json_object('value',printf('%098304d',i)) FROM r");
  for (let start = 0; start < counts.traces; start += 1024) {
    const batch = Math.min(1024, counts.traces-start);
    await cache.exec(series(batch) + `INSERT INTO memory_traces(id,workspaceId,sessionId,timestamp,content,metadataJson)
      SELECT 'tr'||(i+${start}),'ws','s'||(1+(i+${start})%${counts.sessions}),i+${start},'trace'||(i+${start}),
        json_object('value',printf('%015800d',i+${start})) FROM r`);
    await cache.exec(series(batch) + `INSERT INTO trace_embeddings(rowid,embedding) SELECT i+${start},zeroblob(1536) FROM r`);
  }
  await cache.beginTransaction();
  await cache.exec("DELETE FROM tasks");
  await cache.rollback();
  await cache.save();
  const size = cache.getLastSavedBytes();
  check(size && (!full || size >= 2340000000), 'Fixture below target size: ' + size);
  await cache.close();
  cache = manager();
  await cache.initialize();
  const actual = await cache.queryOne<Record<string, number>>(`SELECT
    (SELECT count(*) FROM tasks) tasks, (SELECT count(*) FROM states) states,
    (SELECT count(*) FROM sessions) sessions, (SELECT count(*) FROM trace_embeddings) vectors,
    count(*) traces, sum(length(metadataJson)) metadataBytes,
    sum(CASE WHEN CAST(substr(json_extract(metadataJson,'$.value'),-6) AS INT)=timestamp THEN 1 ELSE 0 END) valid
    FROM memory_traces`);
  check(actual && actual.valid === counts.traces && actual.vectors === counts.traces &&
    Object.entries(counts).every(([key, count]) => actual[key] === count), 'Reload mismatch: ' + JSON.stringify(actual));
  const objects = (await cache.getObjectPageUsage())?.slice(0, 6);
  check(objects?.length, 'Page accounting unavailable');
  await cache.close({ discardUnsavedChanges: true });
  await store.remove();
  await cache.initialize();
  check((await cache.queryOne<{ n: number }>('SELECT count(*) n FROM memory_traces'))?.n === 0, 'Rebuild resurrected the previous file');
  await cache.close();
  return { size, actual, objects };
}

exercise().then(result => fetch('/result', { method: 'POST', body: JSON.stringify(result) }))
  .catch(error => fetch('/result', { method: 'POST', body: JSON.stringify({ error: String(error), stack: error.stack }) }));
