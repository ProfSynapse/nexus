import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compareVideoCatalog } from './check-video-model-capabilities.mjs';
test('compares capability removals and price changes, ignoring object key order', () => {
  const local = [{ id: 'test/model', resolutions: ['720p'], aspectRatios: ['16:9'], durations: [4], sourceVideo: { tasks: ['edit'], frameImages: [], seed: false, pricing: { a: '1', b: '2' } } }];
  const live = [{ id: 'test/model', supported_resolutions: ['720p'], supported_aspect_ratios: ['16:9'], supported_durations: [4], supported_tasks: ['edit'], input_modalities: [{ type: 'video' }], supported_frame_images: [], seed: false, pricing_skus: { b: '2', a: '1' } }];
  assert.deepEqual(compareVideoCatalog(local, live), []);
  live[0].supported_tasks = ['generate']; live[0].pricing_skus.a = '3';
  assert.deepEqual(compareVideoCatalog(local, live).map(d => d.field), ['supported_tasks', 'pricing_skus']);
  assert.equal(compareVideoCatalog(local, [])[0].field, 'availability');
});
