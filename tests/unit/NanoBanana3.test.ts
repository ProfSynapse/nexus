/** Protects NB3 controls from being dropped, thought previews from being saved,
 * and unsupported provider requests from billing for the wrong artifact. */
import { __setRequestUrlMock, TFile } from '../mocks/obsidian';
import { GeminiImageAdapter } from '../../src/services/llm/adapters/google/GeminiImageAdapter';
import { OpenRouterImageAdapter } from '../../src/services/llm/adapters/openrouter/OpenRouterImageAdapter';
import { ImageGenerationParams } from '../../src/services/llm/types/ImageTypes';
import { DEFAULT_LLM_PROVIDER_SETTINGS } from '../../src/types/llm/ProviderTypes';
import { GenerateImageTool, buildImageCapabilityProperties, buildImageSavePathPattern, buildGenerateImageDescription } from '../../src/agents/promptManager/tools/generateImage';
import { listImageModelCapabilities } from '../../src/services/llm/imageModelCapabilities';
import { readSvgDimensions } from '../../src/services/llm/adapters/shared/imageDimensions';
import { jsonResponse, CapturedRequest } from './helpers/llmAdapterTestHarness';

jest.mock('../../src/utils/platform', () => ({ ...jest.requireActual('../../src/utils/platform'), hasNodeRuntime: () => false }));
const model = 'gemini-nano-banana-3';
const params = (more: Partial<ImageGenerationParams> = {}): ImageGenerationParams => ({ prompt: 'a blue ceramic teacup', provider: 'google', model, savePath: 'cup.png', ...more });
function png(w = 1024, h = 1024): Buffer {
  const b = Buffer.alloc(33);
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]).copy(b);
  b.write('IHDR', 12); b.writeUInt32BE(w, 16); b.writeUInt32BE(h, 20);
  return b;
}
const inline = (bytes: Buffer, mimeType = 'image/png') => ({ inlineData: { mimeType, data: bytes.toString('base64') } });
let requests: CapturedRequest[];
beforeEach(() => {
  requests = [];
  __setRequestUrlMock(async r => {
    requests.push(r);
    return jsonResponse(200, { candidates: [{ content: { parts: [inline(png())] } }] });
  });
});
afterEach(() => jest.restoreAllMocks());

test('sends Google 8K, alpha and thinking controls without changing the existing default', async () => {
  const adapter = new GeminiImageAdapter({ apiKey: 'test' });
  await adapter.generateImage(params({ imageSize: '8K', background: 'transparent', complexity: 'low' }));
  expect(requests[0].url).toContain('/models/' + model + ':generateContent');
  expect(JSON.parse(requests[0].body!)).toMatchObject({ generationConfig: {
    imageConfig: { imageSize: '8K', background: 'TRANSPARENT' }, thinkingConfig: { thinkingLevel: 'MINIMAL' }
  } });
  expect(adapter.validateImageParams(params({ model: undefined })).adjustedParams?.model).toBe('gemini-nano-banana-2.1');
});

test('selects the final image instead of the thought preview', async () => {
  __setRequestUrlMock(async () => jsonResponse(200, { candidates: [{ content: { parts: [
    { ...inline(png(256, 256)), thought: true }, inline(png(2048, 2048))
  ] } }], usageMetadata: { promptTokenCount: 100, candidatesTokenCount: 1685, thoughtsTokenCount: 20,
    candidatesTokensDetails: [{ modality: 'IMAGE', tokenCount: 1680 }] } }));
  const result = await new GeminiImageAdapter({ apiKey: 'test' }).generateImage(params());
  expect(result.dimensions).toEqual({ width: 2048, height: 2048 });
  expect(result.metadata.reportedCostUsd).toBeCloseTo(0.0504 + 0.00015 + 0.0001875, 7);
});

test('returns SVG bytes and preview dimensions rather than silently saving the flattened PNG', async () => {
  const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="2048" height="2048"><text>Tea</text></svg>');
  __setRequestUrlMock(async r => { requests.push(r); return jsonResponse(200, { candidates: [{ content: { parts: [
    inline(png(2048, 2048)), inline(svg, 'image/svg+xml')
  ] } }] }); });
  const response = await new GeminiImageAdapter({ apiKey: 'test' }).generateImage(params({ outputFormat: 'svg', savePath: 'cup.svg' }));
  expect(response.format).toBe('svg'); expect(response.imageData).toEqual(svg);
  expect(response.dimensions).toEqual({ width: 2048, height: 2048 });
  expect(JSON.parse(requests[0].body!).generationConfig.imageConfig.task).toBe('SVG_LAYERING');
});

function withVault(bytes = png()) {
  const file = new TFile();
  const getAbstractFileByPath = jest.fn(() => file);
  const vault = { getAbstractFileByPath, readBinary: jest.fn(async () => Uint8Array.from(bytes).buffer) };
  return { adapter: new GeminiImageAdapter({ apiKey: 'test', vault: vault as never }), vault };
}

test('confines reference paths to the vault', async () => {
  const { adapter, vault } = withVault();
  jest.spyOn(console, 'error').mockImplementation(() => undefined);
  await expect(adapter.generateImage(params({ referenceImages: ['../base.png'] }))).rejects.toThrow();
  expect(vault.getAbstractFileByPath).not.toHaveBeenCalled();
  expect(requests).toHaveLength(0);
});

test('sends UPSCALE for one reference while rejecting combinations that discard outputs', async () => {
  const { adapter } = withVault();
  await adapter.generateImage(params({ referenceImages: ['base.png'], imageTask: 'upscale', imageSize: '2K' }));
  const body = JSON.parse(requests[0].body!);
  expect(body.generationConfig.imageConfig.task).toBe('UPSCALE');
  expect(body.generationConfig.responseModalities).toEqual(['IMAGE']);
  expect(body.contents[0].parts.every((p: {text?:string}) => !p.text)).toBe(true);
  for (const more of [ { referenceImages: [] }, { referenceImages: ['a.png', 'b.png'] }, { imageSize: '1K' as const }, { outputFormat: 'svg' as const } ]) {
    expect(adapter.validateImageParams(params({ referenceImages: ['a.png'], imageTask: 'upscale', imageSize: '2K', ...more })).isValid).toBe(false);
  }
});

test('advertises Google-only controls and SVG without advertising GIF', () => {
  const models = listImageModelCapabilities(['google']);
  const properties = buildImageCapabilityProperties(models);
  expect(properties.imageSize).toMatchObject({ enum: expect.arrayContaining(['8K']) });
  expect(properties.outputFormat).toMatchObject({ enum: ['svg'] });
  expect(properties).toHaveProperty('background'); expect(properties).toHaveProperty('imageTask');
  expect(properties).not.toHaveProperty('frameCount');
  expect(buildImageSavePathPattern(models)).toContain('svg'); expect(buildImageSavePathPattern(models)).not.toContain('gif');
  expect(buildGenerateImageDescription(['google'])).toContain('SVG');
  const or = new OpenRouterImageAdapter({ apiKey: 'test' });
  for (const more of [{ imageSize: '8K' as const }, { background: 'transparent' as const }, { outputFormat: 'svg' as const }]) {
    expect(or.validateImageParams(params({ provider: 'openrouter', ...more })).isValid).toBe(false);
  }
  expect(or.validateImageParams(params({ provider: 'openrouter', imageSize: '4K' })).isValid).toBe(true);
});

test('reads SVG canvas dimensions when no raster preview is returned', () => {
  expect(readSvgDimensions(Buffer.from('<svg viewBox="0 0 4096 2048"><g/></svg>'))).toEqual({ width: 4096, height: 2048 });
  expect(readSvgDimensions(Buffer.from('<svg width="2048px" height="1024"></svg>'))).toEqual({ width: 2048, height: 1024 });
  expect(readSvgDimensions(Buffer.from('<svg width="0" height="0"></svg>'))).toBeNull();
});

test.each(['transparent', 'upscale'])('the public tool carries %s through validation, generation, and saving', async kind => {
  const settings = structuredClone(DEFAULT_LLM_PROVIDER_SETTINGS);
  settings.providers.google = { ...settings.providers.google, apiKey: 'test', enabled: true };
  const file = new TFile();
  const vault = {
    getAbstractFileByPath: (path: string) => path === 'base.png' ? file : null,
    readBinary: async () => Uint8Array.from(png()).buffer,
    createFolder: async () => undefined,
    createBinary: jest.fn(async (path: string) => ({ path }))
  };
  const tool = new GenerateImageTool({ vault: vault as never, llmSettings: settings });
  const option = kind === 'transparent' ? { background: 'transparent' as const } : { imageTask: 'upscale' as const, referenceImages: ['base.png'], imageSize: '2K' as const };
  const result = await tool.execute(params(option) as never);
  expect(result.success).toBe(true);
  expect(requests).toHaveLength(1);
  expect(JSON.parse(requests[0].body!).generationConfig.imageConfig).toMatchObject(kind === 'transparent' ? { background: 'TRANSPARENT' } : { task: 'UPSCALE' });
  expect(vault.createBinary).toHaveBeenCalledTimes(1);
});
