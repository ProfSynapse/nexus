#!/usr/bin/env node
/** Read-only, unauthenticated discovery. Never submits a video or uploads media. */
import { build } from 'esbuild';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

export function compareVideoCatalog(declarations, liveModels) {
  const differences = [];
  const compare = (id, field, declared, live) => {
    const normalize = v => Array.isArray(v) ? [...v].sort() : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a.localeCompare(b)).map(([k, value]) => [k, normalize(value)])) : v ?? null;
    if (JSON.stringify(normalize(declared)) !== JSON.stringify(normalize(live))) differences.push({ id, field, declared: declared ?? null, live: live ?? null });
  };
  for (const declaration of declarations) {
    const live = liveModels.find(m => m.id === declaration.id);
    if (!live) { differences.push({ id: declaration.id, field: 'availability', declared: true, live: false }); continue; }
    for (const [local, remote] of [['resolutions', 'supported_resolutions'], ['aspectRatios', 'supported_aspect_ratios'], ['durations', 'supported_durations']]) {
      const values = remote === 'supported_resolutions' && Array.isArray(live[remote]) ? live[remote].map(r => r === '4K' || r === '2K' ? r.toLowerCase() : r) : live[remote];
      compare(declaration.id, remote, declaration[local], values);
    }
    compare(declaration.id, 'supported_tasks', declaration.sourceVideo?.tasks ?? ['generate'], live.supported_tasks ?? ['generate']);
    compare(declaration.id, 'source_video', !!declaration.sourceVideo, live.input_modalities?.some(i => i.type === 'video') ?? false);
    if (declaration.sourceVideo) {
      compare(declaration.id, 'supported_frame_images', declaration.sourceVideo.frameImages, live.supported_frame_images ?? []);
      compare(declaration.id, 'seed', declaration.sourceVideo.seed, live.seed ?? false);
      compare(declaration.id, 'pricing_skus', declaration.sourceVideo.pricing, live.pricing_skus);
    }
  }
  for (const live of liveModels.filter(m => m.input_modalities?.some(i => i.type === 'video') || m.supported_tasks?.some(task => task !== 'generate'))) {
    if (!declarations.some(m => m.id === live.id)) differences.push({ id: live.id, field: 'source/edit model absent from local catalog', declared: false, live: true });
  }
  return differences;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const compiled = await build({ entryPoints: [path.join(root, 'src/services/llm/types/VideoTypes.ts')], bundle: true, write: false, format: 'esm', platform: 'neutral' });
  const registry = await import('data:text/javascript;base64,' + Buffer.from(compiled.outputFiles[0].contents).toString('base64'));
  const fixtureAt = process.argv.indexOf('--fixture');
  const snapshot = fixtureAt >= 0 ? JSON.parse(await readFile(process.argv[fixtureAt + 1], 'utf8')) : await (await fetch('https://openrouter.ai/api/v1/videos/models')).json();
  if (!Array.isArray(snapshot.data)) throw new Error('Invalid video models listing');
  const differences = compareVideoCatalog(registry.getVideoModelsForProvider('openrouter'), snapshot.data);
  process.stdout.write(JSON.stringify({ readAt: new Date().toISOString(), source: fixtureAt >= 0 ? 'fixture' : 'https://openrouter.ai/api/v1/videos/models', differences,
    note: 'Reports all differences, including intentional union subsets and excluded models. Transport, per-task combinations, frame rate and input limits are not published in this listing; re-read the linked provider documentation. Nothing was submitted.' }, null, 2) + '\n');
  process.exitCode = differences.length ? 1 : 0;
}
