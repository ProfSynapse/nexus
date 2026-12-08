import { VideoGenerationService } from '../../src/services/video/VideoGenerationService';
import { __setRequestUrlMock } from '../mocks/obsidian';
import { getRetiredImageModel, normalizeRetiredMediaDefaults } from '../../src/services/llm/types/RetiredMediaModels';
import { getVideoModel, getVideoModelsForProvider, resolveDefaultVideoSelection } from '../../src/services/llm/types/VideoTypes';
import { DEFAULT_LLM_PROVIDER_SETTINGS, type LLMProviderSettings } from '../../src/types/llm/ProviderTypes';
import { OpenRouterVideoAdapter } from '../../src/services/video/adapters/OpenRouterVideoAdapter';
import { buildImageCapabilityProperties } from '../../src/agents/promptManager/tools/generateImage';
import { listImageModelCapabilities } from '../../src/services/llm/imageModelCapabilities';
import type { ResolvedVideoGenerationRequest } from '../../src/services/video/VideoGenerationTypes';

function settings(): LLMProviderSettings {
  const result = JSON.parse(JSON.stringify(DEFAULT_LLM_PROVIDER_SETTINGS)) as LLMProviderSettings;
  result.providers.openrouter = { ...result.providers.openrouter, enabled: true, apiKey: 'or-key' };
  return result;
}

it.each(['openai', 'openrouter'] as const)('migrates saved GPT Image 2 ids on %s to the documented successor', provider => {
  for (const model of ['gpt-image-2', 'gpt-image-2-2026-04-21']) {
    expect(getRetiredImageModel(provider, model)).toEqual({ id: model, replacement: 'gpt-image-2.6-sunburst', shutdown: '2027-02-10' });
    const config = settings();
    config.defaultImageModel = { provider, model };
    expect(normalizeRetiredMediaDefaults(config)).toBe(true);
    expect(config.defaultImageModel?.model).toBe('gpt-image-2.6-sunburst');
  }
  expect(getRetiredImageModel('google', 'gpt-image-2')).toBeUndefined();
});

it('discovers quality and intermediate tiers only from the configured model catalogs', () => {
  const schema = buildImageCapabilityProperties(listImageModelCapabilities(['openrouter'])) as Record<string, { enum?: string[]; description?: string }>;
  expect(schema.quality.enum).toEqual(['low', 'high']);
  expect(schema.quality.description).toContain('flux-3.1-image');
  expect(schema.imageSize.enum).toEqual(['512px', '1K', '1.5K', '2K', '2.5K', '3.5K', '4K']);
  expect(buildImageCapabilityProperties(listImageModelCapabilities(['google']))).not.toHaveProperty('quality');
});

it('removes unroutable Kling, explains explicit selections, and falls back from saved defaults without inventing a successor', async () => {
  const config = settings();
  config.defaultVideoModel = { provider: 'openrouter', model: 'kwaivgi/kling-v3.0-pro', aspectRatio: '16:9', resolution: '720p' };
  expect(getVideoModel('openrouter', config.defaultVideoModel.model)).toBeUndefined();
  expect(resolveDefaultVideoSelection(config, 'openrouter', config.defaultVideoModel.model)).toMatchObject({ status: 'invalid', reason: expect.stringContaining('no longer has an available provider') });
  expect(resolveDefaultVideoSelection(config)).toMatchObject({ model: 'google/veo-3.1-fast', status: 'resolved' });
  const request = jest.fn();
  __setRequestUrlMock(request);
  const adapter = new OpenRouterVideoAdapter({ apiKey: 'or-key', vault: {} as never });
  await expect(adapter.generate({ model: 'kwaivgi/kling-v3.0-pro' } as ResolvedVideoGenerationRequest)).rejects.toThrow('Choose another video model');
  expect(request).not.toHaveBeenCalled();
});

it.each([
  ['google/gemini-omni-1.2-flash', '360p', 3],
  ['bytedance/seedance-2.5-flash', '480p', 4],
  ['alibaba/happywan', '480p', 2],
  ['alibaba/happywan-prime', '480p', 2],
] as const)('keeps %s low-cost generation tiers through live metadata normalization', async (id, resolution, seconds) => {
  const calls: Array<Record<string, unknown>> = [];
  __setRequestUrlMock(async request => {
    if (request.method === 'POST') calls.push(JSON.parse(String(request.body)));
    return {
      status: 200, headers: {}, text: '{}', arrayBuffer: new ArrayBuffer(0),
      json: { data: [{ id, supported_resolutions: [resolution], supported_aspect_ratios: ['16:9'], supported_durations: [seconds] }] }
    };
  });
  const adapter = new OpenRouterVideoAdapter({ apiKey: 'or-key', vault: {} as never });
  const models = await adapter.listModels();
  expect(models.find(model => model.id === id)?.resolutions).toContain(resolution);
  const declaration = getVideoModel('openrouter', id);
  expect(declaration?.resolutions).toContain(resolution);
  expect(declaration?.durations).toContain(seconds);
  expect(declaration?.durations).not.toContain(-1);
  expect(getVideoModelsForProvider('openrouter')[0].id).toBe('google/veo-3.1-fast');
});


it('rejects audio-off for OpenRouter Omni before any provider request', async () => {
  const request = jest.fn();
  __setRequestUrlMock(request);
  const service = new VideoGenerationService({} as never, {} as never, { llmSettings: settings() });
  await expect(service.generate({
    prompt: 'a teapot', outputPath: 'video/test.mp4', provider: 'openrouter',
    model: 'google/gemini-omni-1.2-flash', generateAudio: false
  })).rejects.toThrow('always generates audio');
  expect(request).not.toHaveBeenCalled();
});
