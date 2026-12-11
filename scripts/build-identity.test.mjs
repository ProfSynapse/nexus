import assert from 'node:assert/strict';
import { test } from 'node:test';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { build } from 'esbuild';
import { readBuildIdentity, describeBuildIdentity } from './build-identity.mjs';

test('real Git clean, tracked-dirty, untracked and unknown builds remain distinguishable', () => {
  const dir = mkdtempSync(join(tmpdir(), 'nexus-build-identity-'));
  const git = args => execFileSync('git', args, { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  try {
    assert.deepEqual(readBuildIdentity(dir), { commit: null, dirty: null });
    git(['init', '--quiet']);
    writeFileSync(join(dir, 'source.txt'), 'committed code');
    git(['add', '.']);
    git(['-c', 'user.name=Nexus build test', '-c', 'user.email=nexus@example.invalid', '-c', 'core.hooksPath=', '-c', 'commit.gpgSign=false', 'commit', '--quiet', '-m', 'fixture']);
    const commit = git(['rev-parse', 'HEAD']);
    assert.deepEqual(readBuildIdentity(dir), { commit, dirty: false });
    const archive = join(dir, 'unpacked-archive');
    mkdirSync(archive);
    assert.deepEqual(readBuildIdentity(archive), { commit: null, dirty: null });
    writeFileSync(join(dir, 'source.txt'), 'changed code');
    assert.deepEqual(readBuildIdentity(dir), { commit, dirty: true });
    writeFileSync(join(dir, 'source.txt'), 'committed code');
    writeFileSync(join(dir, 'untracked.txt'), 'new code');
    assert.deepEqual(readBuildIdentity(dir), { commit, dirty: true });
    assert.match(describeBuildIdentity({ commit, dirty: true }), /DIRTY/);
    assert.match(describeBuildIdentity({ commit: null, dirty: null }), /UNKNOWN/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('actual esbuild definition reaches the browser-safe runtime as the exact source commit', async () => {
  const identity = { commit: 'a'.repeat(40), dirty: false };
  for (const metadata of [identity, { ...identity, dirty: true }, { commit: null, dirty: null }]) {
    const result = await build({ entryPoints: [resolve('src/utils/buildIdentity.ts')], bundle: true, write: false,
      platform: 'browser', format: 'cjs', define: { __NEXUS_BUILD_IDENTITY__: JSON.stringify(metadata) } });
    const exported = { exports: {} };
    new Function('module', result.outputFiles[0].text)(exported);
    assert.deepEqual(exported.exports.getBuildIdentity(), { ...metadata, state: metadata.commit === null || metadata.dirty === null ? 'unknown' : metadata.dirty ? 'dirty' : 'clean' });
  }
});
