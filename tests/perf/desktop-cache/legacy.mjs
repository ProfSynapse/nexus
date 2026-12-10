// Isolated Node reproduction of the original in-memory save. No Obsidian or
// fixture files. Run once with at least 3 GiB available, separately from run.mjs.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { build } from 'esbuild';

const bundle = await build({
  stdin: { contents: [
    "export * from './src/database/storage/SQLitePersistenceService';",
    "export * from './src/database/storage/SQLiteWasmBridge';",
    "export * from './src/database/schema/schema';",
  ].join('\n'), resolveDir: process.cwd() },
  bundle: true, format: 'esm', platform: 'browser', write: false, logLevel: 'silent',
});
const wasm = await readFile(createRequire(import.meta.url).resolve('@dao-xyz/sqlite3-vec/sqlite3.wasm'));
const host = globalThis.process;
globalThis.window = globalThis.self = globalThis;
globalThis.location = new URL('file:///synthetic/');
globalThis.process = undefined; // This pinned glue rejects a Node host at initialization.
const { SQLiteWasmBridge, SQLitePersistenceService, SCHEMA_SQL } = await import(
  'data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'));
const bridge = new SQLiteWasmBridge();
const sqlite = await bridge.initializeModule(wasm);
globalThis.process = host;
const db = bridge.createMemoryDatabase(sqlite);
try {
  db.exec(SCHEMA_SQL);
  db.exec("INSERT INTO workspaces(id,name,rootFolder,created,lastAccessed) VALUES('ws','Fixture','/',0,0)");
  db.exec("INSERT INTO sessions(id,workspaceId,name) VALUES('s','ws','Fixture')");
  const pageSize = db.selectValue('PRAGMA page_size');
  let bytes = 0, count = 0;
  while (bytes < 1170000000) {
    db.exec(`WITH RECURSIVE r(i) AS (VALUES(1) UNION ALL SELECT i+1 FROM r WHERE i<1000)
      INSERT INTO memory_traces(id,workspaceId,sessionId,timestamp,metadataJson)
      SELECT 'tr'||(i+${count}),'ws','s',i,json_object('value',printf('%010000d',i)) FROM r`);
    count += 1000;
    bytes = db.selectValue('PRAGMA page_count') * pageSize;
  }
  let writes = 0;
  const service = new SQLitePersistenceService({ bridge, blobStore: { async write() { writes++; } } });
  await assert.rejects(service.saveDatabase(sqlite, db), /SQLITE_NOMEM|Cannot enlarge memory|allocation/i);
  assert.equal(writes, 0);
  console.log(JSON.stringify({ rows: count, bytes, writes, peakRssKiB: host.resourceUsage().maxRSS }));
} finally {
  db.close();
}
