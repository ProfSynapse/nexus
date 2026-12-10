// CHROME_BIN=/path/to/chromium node tests/perf/desktop-cache/run.mjs [--scale]
// Uses a disposable, disk-backed profile. No Obsidian install or vault required.
import { build } from 'esbuild';
import { spawn, execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { mkdtemp, mkdir, readFile, rm } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { createRequire } from 'node:module';
import { sqliteWorkerPlugin } from '../../../scripts/sqlite-worker-build.mjs';

const chrome = process.env.CHROME_BIN;
if (!chrome) throw new Error('Set CHROME_BIN to a Chromium executable.');
const scale = process.argv.includes('--scale');
const root = resolve('.codex-temp');
await mkdir(root, { recursive: true });
const profile = await mkdtemp(join(root, 'chromium-'));
const wasm = await readFile(createRequire(import.meta.url).resolve('@dao-xyz/sqlite3-vec/sqlite3.wasm'));
const js = await build({
  entryPoints: ['tests/perf/desktop-cache/fixture.ts'], bundle: true, write: false, logLevel: 'silent',
  platform: 'browser', target: 'es2020', plugins: [sqliteWorkerPlugin, {
    name: 'obsidian-host', setup(builder) {
      builder.onResolve({ filter: /^obsidian$/ }, () => ({ path: 'obsidian', namespace: 'fixture' }));
      builder.onLoad({ filter: /.*/, namespace: 'fixture' }, () => ({
        contents: 'export const Platform={isDesktop:true}; export const normalizePath=s=>s; export class Notice {}',
      }));
    },
  }],
});
let finish;
const done = new Promise(resolve => { finish = resolve; });
const server = createServer(async (req, res) => {
  if (req.url === '/result' && req.method === 'POST') {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    res.end('ok'); finish(JSON.parse(Buffer.concat(chunks)));
  } else if (req.url === '/fixture.js') {
    res.setHeader('Content-Type', 'text/javascript'); res.end(js.outputFiles[0].contents);
  } else if (req.url === '/sqlite3.wasm') {
    res.end(wasm);
  } else {
    res.setHeader('Content-Type', 'text/html'); res.end('<script src="/fixture.js"></script>');
  }
});
server.listen(0, '127.0.0.1');
await once(server, 'listening');
const url = 'http://127.0.0.1:' + server.address().port + (scale ? '/?scale' : '/');
const child = spawn(chrome, ['--headless', '--disable-gpu', '--disable-dev-shm-usage', '--no-first-run',
  '--user-data-dir=' + profile, url], { stdio: ['ignore', 'ignore', 'inherit'] });
const exited = once(child, 'exit');
let peakKiB = 0;
// Linux process-tree RSS, including Node and shared pages counted in each process.
const sample = () => {
  const rows = execFileSync('ps', ['-eo', 'pid=,ppid=,rss=']).toString().trim().split('\n')
    .map(line => line.trim().split(/\s+/).map(Number));
  function tree(pid) {
    return (rows.find(r => r[0] === pid)?.[2] ?? 0) +
      rows.filter(r => r[1] === pid).reduce((sum, r) => sum + tree(r[0]), 0);
  }
  peakKiB = Math.max(peakKiB, tree(process.pid));
};
const sampling = setInterval(sample, 250);
let timeout;
try {
  const result = await Promise.race([done, exited.then(([code]) => ({ error: 'Chromium exited: ' + code })),
    new Promise(resolve => { timeout = setTimeout(() => resolve({ error: 'Test timed out' }), 600000); })]);
  sample();
  console.log(JSON.stringify({ ...result, peakProcessTreeRssKiB: peakKiB }, null, 2));
  if (result.error) process.exitCode = 1;
} finally {
  clearTimeout(timeout); clearInterval(sampling);
  if (child.exitCode === null && child.signalCode === null) { child.kill(); await exited; }
  server.closeAllConnections(); server.close();
  await rm(profile, { recursive: true, force: true, maxRetries: 3 });
}
