import { build } from 'esbuild';
import { gzipSync } from 'node:zlib';
import { readFile } from 'node:fs/promises';
import { dirname } from 'node:path';

// sqlite3-vec 0.0.19's SAH pool always reports a reserved writer lock.
// That makes SQLite skip hot-journal playback after a worker dies. Our pool
// has one connection and an exclusive Web Lock, so the handle's actual lock
// level accounts for every possible writer. Apply only to this worker and
// require an explicit review if the bundled implementation changes.
const recoverHotJournals = {
  name: 'sqlite-sahpool-reserved-lock',
  setup(builder) {
    builder.onLoad({ filter: /[/\\]sqlite3-bundler-friendly\.mjs$/ }, async ({ path }) => {
      const source = await readFile(path, 'utf8');
      const reservedLock = /(pool\.log\('xCheckReservedLock'\);\s*pool\.storeErr\(\);\s*)wasm\.poke32\(pOut, 1\);/g;
      if ([...source.matchAll(reservedLock)].length !== 1) {
        throw new Error('Review the sqlite3 SAH pool reserved lock implementation and run the cache crash test.');
      }
      return {
        contents: source.replace(reservedLock,
          '$1wasm.poke32(pOut, Number(pool.getOFileForS3File(pFile).lockType >= capi.SQLITE_LOCK_RESERVED));'),
        loader: 'js', resolveDir: dirname(path),
      };
    });
  },
};

// Rebuild the embedded worker when any of its inputs changes in dev mode.
export const sqliteWorkerPlugin = {
  name: 'sqlite-worker-source',
  setup(builder) {
    builder.onLoad({ filter: /[/\\]DesktopCacheClient\.ts$/ }, async ({ path }) => {
      const result = await build({
        entryPoints: ['src/database/storage/DesktopCacheWorker.ts'],
        bundle: true, platform: 'browser', format: 'iife', target: 'es2020',
        // Electron exposes a Node process inside Obsidian's Web Workers.
        // The shipped WASM supports browser and worker hosts only.
        define: { process: 'undefined' },
        minify: true, write: false, metafile: true, logLevel: 'silent', plugins: [recoverHotJournals],
      });
      const source = await readFile(path, 'utf8');
      return {
        contents: source.replace('declare const NEXUS_SQLITE_WORKER_GZIP: string;',
          'const NEXUS_SQLITE_WORKER_GZIP = ' + JSON.stringify(gzipSync(result.outputFiles[0].contents).toString('base64')) + ';'),
        loader: 'ts', watchFiles: [path, ...Object.keys(result.metafile.inputs)],
        resolveDir: dirname(path),
      };
    });
  },
};
