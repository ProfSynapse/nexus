/** A release one byte above the raw 5 MB limit must fail, even if it compresses well. */
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync, truncateSync, mkdirSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { checkReleaseSize } from './check-release-size.mjs';

const checker = fileURLToPath(new URL('./check-release-size.mjs', import.meta.url));

function fixture(run) {
  const root = mkdtempSync(path.join(os.tmpdir(), 'nexus-release-size-'));
  try {
    for (const asset of ['main.js', 'manifest.json', 'styles.css']) {
      writeFileSync(path.join(root, asset), 'fixture');
    }
    run(root);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

for (const bytes of [4_999_999, 5_000_000]) {
  test(`accepts ${bytes} raw bytes`, () => fixture(root => {
    truncateSync(path.join(root, 'main.js'), bytes);
    assert.equal(checkReleaseSize(root).some(result => result.error), false);
    assert.equal(spawnSync(process.execPath, [checker, root]).status, 0);
  }));
}

test('rejects a highly compressible bundle one byte over 5 MB', () => fixture(root => {
  truncateSync(path.join(root, 'main.js'), 5_000_001);
  const result = spawnSync(process.execPath, [checker, root], { encoding: 'utf8' });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /5000001 bytes exceeds the 5000000-byte limit/);
}));

test('checks styles as well as the JavaScript bundle', () => fixture(root => {
  truncateSync(path.join(root, 'styles.css'), 5_000_001);
  assert.equal(spawnSync(process.execPath, [checker, root]).status, 1);
}));

test('rejects missing, empty, and non-file artifacts', () => fixture(root => {
  const file = path.join(root, 'main.js');
  rmSync(file);
  assert.equal(spawnSync(process.execPath, [checker, root]).status, 1);
  writeFileSync(file, '');
  assert.equal(spawnSync(process.execPath, [checker, root]).status, 1);
  rmSync(file);
  mkdirSync(file);
  assert.equal(spawnSync(process.execPath, [checker, root]).status, 1);
}));
