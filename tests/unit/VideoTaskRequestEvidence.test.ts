/** A model-wide discovery enum used as edit support caused a real 400.
 * These tests use a recorded FREE GET, never a generated acceptance fixture.
 * If the builder restores generation defaults on source tasks, they go red.
 */
import listing from '../fixtures/openRouterVideoModels20261211.json';
import { getVideoModelsForProvider } from '../../src/services/llm/types/VideoTypes';
import type { Vault } from 'obsidian';
import { sampleMp4 } from '../fixtures/mp4SampleTable';
import * as publicUrl from '../../src/services/video/PublicVideoUrl';
import * as sourceUrl from '../../src/services/video/ReadVideoUrl';
import { prepareOpenRouterVideo } from '../../src/services/video/OpenRouterVideoRequest';
import { taskOutputControls, videoRequestShape } from '../../src/services/video/VideoRequestEvidence';
import type { ResolvedVideoGenerationRequest } from '../../src/services/video/VideoGenerationTypes';

const cases = getVideoModelsForProvider('openrouter').flatMap(model =>
  (model.sourceVideo?.tasks ?? ['generate'] as const).map(task => ({ model, task })));

describe('task controls from recorded provider discovery', () => {
  it.each(cases)('$model.id $task never treats global discovery as task scope', ({ model, task }) => {
    const request: ResolvedVideoGenerationRequest = { provider: 'openrouter', model: model.id, task,
      prompt: 'fixture', aspectRatio: model.defaultAspectRatio, resolution: model.defaultResolution,
      seconds: model.durations?.includes(4) ? 4 : model.durations?.[0], generateAudio: true, seed: 1, pollIntervalMs: 1, timeoutMs: 1 };
    const metadata = listing.data.find(item => item.id === model.id);
    const result = taskOutputControls(request, model, { url: listing.url, fetchedAt: listing.fetchedAt, model: metadata });
    if (task !== 'generate') {
      for (const key of ['aspect_ratio', 'resolution', 'size', 'generate_audio', 'fps', 'seed']) expect(result.fields).not.toHaveProperty(key);
      expect(result.basis.aspect_ratio).toMatchObject({ action: 'omitted', scope: task });
      if (model.sourceVideo?.editDuration === 'required') expect(result.fields.duration).toBe(request.seconds);
      else if (task !== 'extend' || !model.sourceVideo?.followsSource) expect(result.fields).not.toHaveProperty('duration');
    }
    expect(result.basis.aspect_ratio.basis).toContain(listing.fetchedAt);
  });
  it.each(cases)('$model.id $task serialized body omits undeclared task controls', async ({ model, task }) => {
    const source = task === 'generate' ? undefined : 'https://example.com/synthetic.mp4';
    const dnsSpy = jest.spyOn(publicUrl, 'resolvePublicVideoUrl').mockResolvedValue({ host: 'example.com', port: 443, address: '8.8.8.8', checkedAt: listing.fetchedAt, resolver: 'mock public DNS' });
    const spy = jest.spyOn(sourceUrl, 'readVideoUrl').mockResolvedValue(sampleMp4(120, 30));
    try {
      const seconds = task === 'generate' ? model.durations?.includes(4) ? 4 : model.durations?.[0]
        : model.sourceVideo?.editDuration === 'required' || task === 'extend' && model.sourceVideo?.followsSource ? 4 : undefined;
      const prepared = await prepareOpenRouterVideo({} as Vault, { provider: 'openrouter', model: model.id, task, prompt: 'fixture', sourceVideoUrl: source,
        aspectRatio: model.defaultAspectRatio, resolution: model.defaultResolution, seconds, pollIntervalMs: 1, timeoutMs: 1 },
        { url: listing.url, fetchedAt: listing.fetchedAt, model: listing.data.find(item => item.id === model.id) });
      if (task !== 'generate') for (const key of ['aspect_ratio', 'resolution', 'size', 'generate_audio', 'fps', 'seed']) expect(prepared.body).not.toHaveProperty(key);
      if (task === 'edit' && model.sourceVideo?.editDuration === 'omit') expect(prepared.body).not.toHaveProperty('duration');
    } finally { spy.mockRestore(); dnsSpy.mockRestore(); }
  });
  it('missing or newly advertised global fields do not authorize an edit parameter', () => {
    const model = getVideoModelsForProvider('openrouter').find(m => m.id === 'alibaba/happywan')!;
    const request: ResolvedVideoGenerationRequest = { provider: 'openrouter', model: model.id, task: 'edit', prompt: 'fixture', seconds: 5,
      aspectRatio: '16:9', resolution: '720p', seed: 7, generateAudio: false, pollIntervalMs: 1, timeoutMs: 1 };
    for (const metadata of [undefined, { supported_durations: [5], supported_aspect_ratios: ['16:9'], supported_resolutions: ['720p'], seed: true, generate_audio: true, future_task_schema: { edit: { aspect_ratio: true } } }]) {
      const result = taskOutputControls(request, model, { url: listing.url, fetchedAt: listing.fetchedAt, model: metadata });
      expect(result.fields).not.toHaveProperty('aspect_ratio'); expect(result.fields).not.toHaveProperty('seed');
      expect(result.fields).not.toHaveProperty('generate_audio'); expect(result.basis.seed.action).toBe('omitted');
    }
  });
  it('shape contains only keys and value kinds, with stable key order', () => {
    expect(videoRequestShape({ prompt: 'private', input_references: [{ type: 'video_url', video_url: { url: 'data:secret' } }], task: 'edit' }))
      .toEqual(videoRequestShape({ task: 'edit', input_references: [{ video_url: { url: 'https://private' }, type: 'video_url' }], prompt: 'different' }));
    expect(JSON.stringify(videoRequestShape({ prompt: 'private', source: 'secret.mp4' }))).not.toMatch(/private|secret/);
  });
});
