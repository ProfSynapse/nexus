/** Real PNG bytes exercise preflight and exact pixel preservation; HTTP mocks
 * supply provider outputs but do not decide which pixels or files survive. */
import { __setRequestUrlMock, TFile } from '../mocks/obsidian';
import { GeminiImageAdapter } from '../../src/services/llm/adapters/google/GeminiImageAdapter';
import { GenerateImageTool, buildImageCapabilityProperties } from '../../src/agents/promptManager/tools/generateImage';
import { DEFAULT_LLM_PROVIDER_SETTINGS } from '../../src/types/llm/ProviderTypes';
import { ImageGenerationParams } from '../../src/services/llm/types/ImageTypes';
import { listImageModelCapabilities } from '../../src/services/llm/imageModelCapabilities';
import { decodeMaskPng, encodeMaskPng, loadMaskPair, preserveUnmaskedPixels } from '../../src/services/llm/adapters/shared/maskedPng';
import { jsonResponse, CapturedRequest } from './helpers/llmAdapterTestHarness';
import { ResultProcessor } from '../../src/agents/promptManager/tools/executePrompts/services/ResultProcessor';
import { ActionExecutor } from '../../src/agents/promptManager/tools/executePrompts/services/ActionExecutor';
import { ImagePromptConfig } from '../../src/agents/promptManager/tools/executePrompts/types';

jest.mock('../../src/utils/platform', () => ({ ...jest.requireActual('../../src/utils/platform'), hasNodeRuntime: () => false }));
const model = 'gemini-nano-banana-3';
const params = (more: Partial<ImageGenerationParams> = {}): ImageGenerationParams => ({ prompt: 'Beige background, blue tile, soft shadow', provider: 'google', model, savePath: 'images/tile.png', referenceImages: ['base.png'], ...more });
const raw = (rgba: number[], width = 8, height = 8) => ({ width, height, pixels: Uint8Array.from(Array.from({ length: width * height }, () => rgba).flat()) });
function settings() { const s = structuredClone(DEFAULT_LLM_PROVIDER_SETTINGS); s.providers.google = { ...s.providers.google, apiKey: 'test', enabled: true }; return s; }
let base: Buffer, mask: Buffer, generated: Buffer;
let requests: CapturedRequest[];
const output = (images: Buffer[]) => jsonResponse(200, { steps: [
  { type: 'thought', content: [{ type: 'image', mime_type: 'image/png', data: 'ignore' }] },
  { type: 'model_output', content: images.map(bytes => ({ type: 'image', mime_type: 'image/png', data: bytes.toString('base64') })) }
], usage: { total_input_tokens: 10, total_output_tokens: 3360, total_thought_tokens: 5, output_tokens_by_modality: [{ modality: 'image', tokens: 3360 }] } });
function vaultFor(extra: Record<string, Buffer> = {}) {
  const data: Record<string, Buffer> = { 'base.png': base, 'mask.png': mask, ...extra };
  const saved: Array<{path: string; bytes: Buffer}> = [];
  const vault = {
    getAbstractFileByPath: jest.fn((path: string) => data[path] ? Object.assign(new TFile(), { path }) : null),
    readBinary: jest.fn(async (f: TFile) => Uint8Array.from(data[f.path]).buffer),
    createFolder: async () => undefined,
    createBinary: jest.fn(async (path: string, bytes: ArrayBuffer) => { saved.push({ path, bytes: Buffer.from(bytes) }); return { path }; })
  };
  return { vault, saved };
}
beforeAll(async () => {
  base = await encodeMaskPng(raw([30, 80, 200, 255]));
  const stencil = raw([0, 0, 0, 255]); stencil.pixels.set([255, 255, 255, 255], 4);
  mask = await encodeMaskPng(stencil);
  generated = await encodeMaskPng(raw([0, 180, 0, 255]));
});
beforeEach(() => { requests = []; __setRequestUrlMock(async r => { requests.push(r); return output([generated]); }); });
afterEach(() => jest.restoreAllMocks());

test('PNG round trip and mask composition preserve every unmasked channel exactly', async () => {
  const pair = await loadMaskPair(base, mask);
  const edited = await decodeMaskPng(await preserveUnmaskedPixels(pair, generated));
  for (let i = 0; i < edited.pixels.length; i += 4) {
    expect(Array.from(edited.pixels.slice(i, i + 4))).toEqual(i === 4 ? [0, 180, 0, 255] : [30, 80, 200, 255]);
  }
});

test('mask preflight rejects transparent bases, mismatched dimensions, empty or colored masks', async () => {
  await expect(loadMaskPair(await encodeMaskPng(raw([0, 0, 0, 0])), mask)).rejects.toThrow(/opaque base/);
  await expect(loadMaskPair(base, await encodeMaskPng(raw([255, 255, 255, 255], 4, 4)))).rejects.toThrow(/dimensions/);
  await expect(loadMaskPair(base, await encodeMaskPng(raw([0, 0, 0, 255])))).rejects.toThrow(/white/);
  await expect(loadMaskPair(base, await encodeMaskPng(raw([255, 0, 0, 255])))).rejects.toThrow(/grayscale/);
});

test('rejects oversized PNG canvases before decompression', async () => {
  const bytes = Buffer.from(base); bytes.writeUInt32BE(8192, 16); bytes.writeUInt32BE(8192, 20);
  await expect(decodeMaskPng(bytes)).rejects.toThrow(/4 megapixels/);
});

test('rejects a changed output canvas instead of returning an incorrectly masked image', async () => {
  const pair = await loadMaskPair(base, mask);
  await expect(preserveUnmaskedPixels(pair, await encodeMaskPng(raw([0, 0, 0, 255], 4, 4)))).rejects.toThrow(/canvas changed/);
});

test('masked request uses image roles and saves exact unmasked pixels through the public tool', async () => {
  const { vault, saved } = vaultFor();
  const tool = new GenerateImageTool({ vault: vault as never, llmSettings: settings() });
  const result = await tool.execute(params({ maskImage: 'mask.png' }) as never);
  expect(result.success).toBe(true); expect(requests).toHaveLength(1); expect(saved).toHaveLength(1);
  expect(requests[0].url).toMatch(/v1beta\/interactions$/);
  expect(requests[0].headers?.['Api-Revision']).toBe('2026-05-20');
  const body = JSON.parse(requests[0].body!);
  expect(body.input[0].annotations[0].reference_type).toBe('base_image');
  expect(body.input[1].annotations[0].reference_type).toBe('mask');
  expect(body.response_format.mime_type).toBe('image/png');
  const pixels = (await decodeMaskPng(saved[0].bytes)).pixels;
  expect(Array.from(pixels.slice(0, 4))).toEqual([30, 80, 200, 255]);
  expect(Array.from(pixels.slice(4, 8))).toEqual([0, 180, 0, 255]);
});

test('invalid or escaping masks fail before the HTTP request and before file writes', async () => {
  const { vault, saved } = vaultFor({ 'bad.png': await encodeMaskPng(raw([255, 255, 255, 0])) });
  jest.spyOn(console, 'error').mockImplementation(() => undefined);
  const adapter = new GeminiImageAdapter({ apiKey: 'test', vault: vault as never });
  await expect(adapter.generateImage(params({ maskImage: '../mask.png' }))).rejects.toThrow();
  await expect(adapter.generateImage(params({ maskImage: 'bad.png' }))).rejects.toThrow(/opaque grayscale/);
  expect(requests).toHaveLength(0); expect(saved).toHaveLength(0);
});

test('decomposition makes one request, saves every layer in order and bills the whole response once', async () => {
  const layers = [base, generated, await encodeMaskPng(raw([0, 0, 0, 0]))];
  __setRequestUrlMock(async r => { requests.push(r); return output(layers); });
  const { vault, saved } = vaultFor();
  const tool = new GenerateImageTool({ vault: vault as never, llmSettings: settings() });
  const result = await tool.execute(params({ imageTask: 'decompose', layerCount: 3 }) as never);
  expect(result.success).toBe(true); expect(requests).toHaveLength(1);
  expect(result.data?.imagePaths).toEqual(['images/tile-1.png', 'images/tile-2.png', 'images/tile-3.png']);
  expect(result.data?.imagePath).toBe('images/tile-1.png');
  expect(saved.map(s => s.bytes)).toEqual(layers);
  const body = JSON.parse(requests[0].body!);
  expect(body.generation_config.thinking_level).toBe('high');
  expect(body.input[1].text).toContain('3 separate full-canvas');
  expect(body.response_format).not.toHaveProperty('background');
});

test('partial save failure lists surviving layers without issuing another generation', async () => {
  __setRequestUrlMock(async r => { requests.push(r); return output([base, generated, base]); });
  const { vault } = vaultFor();
  vault.createBinary.mockRejectedValueOnce(new Error('disk full'));
  const result = await new GenerateImageTool({ vault: vault as never, llmSettings: settings() }).execute(params({ imageTask: 'decompose' }) as never);
  expect(result.success).toBe(false); expect(result.error).toContain('Saved files: images/tile-2.png, images/tile-3.png');
  expect(requests).toHaveLength(1);
});

test.each([{ imageTask: 'decompose', background: 'transparent' }, { imageTask: 'decompose', layerCount: 7 }, { maskImage: 'mask.png', imageTask: 'upscale' }, { maskImage: 'mask.png', background: 'opaque' }])('rejects invalid combinations %j', more => {
  expect(new GeminiImageAdapter({ apiKey: 'test' }).validateImageParams(params(more as Partial<ImageGenerationParams>)).isValid).toBe(false);
});

test('schemas expose masks and layers only for capable providers', () => {
  const google = buildImageCapabilityProperties(listImageModelCapabilities(['google']));
  expect(google.imageTask).toMatchObject({ enum: ['upscale', 'decompose'] });
  expect(google).toHaveProperty('maskImage'); expect(google).toHaveProperty('layerCount');
  const router = buildImageCapabilityProperties(listImageModelCapabilities(['openrouter']));
  expect(router).not.toHaveProperty('maskImage'); expect(router).not.toHaveProperty('layerCount');
});

test('batch execution carries layer paths through to lean and merged results', async () => {
  const paths = ['a-1.png', 'a-2.png', 'a-3.png'];
  const executeAgentTool = jest.fn(async () => ({ success: true, data: { imagePath: paths[0], imagePaths: paths } }));
  const executor = new ActionExecutor({ executeAgentTool } as never);
  const result = await executor.executeImageGenerationAction(params({ imageTask: 'decompose', layerCount: 3 }) as ImagePromptConfig);
  expect(result.imagePaths).toEqual(paths);
  expect(executeAgentTool).toHaveBeenCalledWith('promptManager', 'generateImage', expect.objectContaining({ imageTask: 'decompose', layerCount: 3 }));
  const processor = new ResultProcessor();
  const internal = { ...result, type: 'image' as const, prompt: 'layers' };
  expect(processor.processResults([internal], false, 1, 1).results?.[0].imagePaths).toEqual(paths);
  const merged = processor.processResults([internal], true, 1, 1);
  for (const path of paths) expect(merged.merged).toContain(path);
  expect(merged.merged).toContain('[Image: a-1.png]\n[Image: a-2.png]\n[Image: a-3.png]');
});

test('decodes an independently encoded 1-bit indexed PNG, including its packed rows', async () => {
  const bytes = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACAQMAAABIeJ9nAAAABlBMVEX/AAAA/wDSh+9xAAAADElEQVR4nGNwYGgAAAFEAME6ehxWAAAAAElFTkSuQmCC', 'base64');
  const result = await decodeMaskPng(bytes);
  expect(result.width).toBe(2); expect(result.height).toBe(2);
  expect(Array.from(result.pixels)).toEqual([255, 0, 0, 255, 0, 255, 0, 255, 0, 255, 0, 255, 255, 0, 0, 255]);
});
