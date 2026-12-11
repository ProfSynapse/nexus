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
      seconds: model.sourceVideo?.editDuration === 'required' || task === 'generate' ? model.durations?.includes(4) ? 4 : model.durations?.[0] : undefined, pollIntervalMs: 1, timeoutMs: 1 };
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
  it.each(cases)('$model.id $task: every explicit control is sent or refused, NEVER silently dropped', ({ model, task }) => {
    const controls = { resolution: model.defaultResolution, aspect_ratio: model.defaultAspectRatio,
      duration: model.durations?.includes(4) ? 4 : model.durations?.[0] ?? 4, generate_audio: false, seed: 7 };
    for (const [field, value] of Object.entries(controls)) {
      const request: ResolvedVideoGenerationRequest = { provider: 'openrouter', model: model.id, task, prompt: 'fixture',
        aspectRatio: model.defaultAspectRatio, resolution: model.defaultResolution, seconds: model.sourceVideo?.editDuration === 'required' ? 4 : undefined,
        pollIntervalMs: 1, timeoutMs: 1, explicitControls: { [field]: true } };
      const names = { resolution: 'resolution', aspect_ratio: 'aspectRatio', duration: 'seconds', generate_audio: 'generateAudio', seed: 'seed' } as const;
      Object.assign(request, { [names[field as keyof typeof names]]: value });
      let result: ReturnType<typeof taskOutputControls> | undefined, refusal: unknown;
      try { result = taskOutputControls(request, model, { url: listing.url, fetchedAt: listing.fetchedAt, model: listing.data.find(item => item.id === model.id) }); }
      catch (error) { refusal = error; }
      if (refusal) {
        expect(refusal).toBeInstanceOf(Error);
        expect((refusal as Error).message).toContain(field);
        expect((refusal as Error).message).toMatch(/REFUSED|not a listed value|does not declare/);
      } else {
        expect(result!.fields).toHaveProperty(field, field === 'resolution' && /^(2k|4k)$/.test(String(value)) ? String(value).toUpperCase() : value);
        expect(result!.basis[field].action).toBe('sent');
      }
    }
  });
  it('missing or newly advertised global fields do not authorize an edit parameter', () => {
    const model = getVideoModelsForProvider('openrouter').find(m => m.id === 'alibaba/happywan')!;
    const request: ResolvedVideoGenerationRequest = { provider: 'openrouter', model: model.id, task: 'edit', prompt: 'fixture',
      aspectRatio: '16:9', resolution: '720p', explicitControls: { resolution: true }, pollIntervalMs: 1, timeoutMs: 1 };
    for (const metadata of [undefined, { future_task_schema: { edit: { resolution: true } } }]) {
      expect(() => taskOutputControls(request, model, { url: listing.url, fetchedAt: listing.fetchedAt, model: metadata })).toThrow(/Explicit resolution.*REFUSED/);
    }
    const undeclared = { ...model, sourceVideo: { ...model.sourceVideo!, taskOutputControls: undefined } };
    expect(() => taskOutputControls(request, undeclared, { url: listing.url, fetchedAt: listing.fetchedAt, model: listing.data.find(x => x.id === model.id) })).toThrow(/Explicit resolution.*REFUSED/);
  });
  it('shape contains only keys and value kinds, with stable key order', () => {
    expect(videoRequestShape({ prompt: 'private', input_references: [{ type: 'video_url', video_url: { url: 'data:secret' } }], task: 'edit' }))
      .toEqual(videoRequestShape({ task: 'edit', input_references: [{ video_url: { url: 'https://private' }, type: 'video_url' }], prompt: 'different' }));
    expect(JSON.stringify(videoRequestShape({ prompt: 'private', source: 'secret.mp4' }))).not.toMatch(/private|secret/);
  });
});
