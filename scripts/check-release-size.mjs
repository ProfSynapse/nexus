/** Enforce the raw per-file budget used by the build and release workflow. */
import { readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const repoRoot = fileURLToPath(new URL('..', import.meta.url));
export const releaseSizeBudget = JSON.parse(
  readFileSync(new URL('./release-size-budget.json', import.meta.url), 'utf8'),
);

export function checkReleaseSize(root = repoRoot) {
  const { maxBytes, assets } = releaseSizeBudget;
  if (!Number.isSafeInteger(maxBytes) || maxBytes <= 0 ||
      !Array.isArray(assets) || assets.length === 0 ||
      assets.some(asset => typeof asset !== 'string' || path.basename(asset) !== asset)) {
    throw new Error('Invalid release size budget.');
  }
  return assets.map(asset => {
    try {
      const stat = statSync(path.join(root, asset));
      if (!stat.isFile()) return { asset, error: 'is not a regular file' };
      if (stat.size === 0) return { asset, error: 'is empty; build the release first' };
      if (stat.size > maxBytes) {
        return { asset, bytes: stat.size, error: `${stat.size} bytes exceeds the ${maxBytes}-byte limit` };
      }
      return { asset, bytes: stat.size };
    } catch (error) {
      return { asset, error: `cannot read built asset: ${error.message}` };
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  if (process.argv.length > 3) {
    console.error('Usage: node scripts/check-release-size.mjs [artifact-directory]');
    process.exitCode = 2;
  } else {
    try {
      const results = checkReleaseSize(process.argv[2] ? path.resolve(process.argv[2]) : repoRoot);
      for (const result of results) {
        const message = result.error ?? `${result.bytes} / ${releaseSizeBudget.maxBytes} bytes`;
        (result.error ? console.error : console.log)(`[release-size] ${result.asset}: ${message}`);
      }
      process.exitCode = results.some(result => result.error) ? 1 : 0;
    } catch (error) {
      console.error(`[release-size] ${error.message}`);
      process.exitCode = 1;
    }
  }
}
