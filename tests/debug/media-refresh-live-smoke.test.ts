/**
 * Paid provider smoke: mocked HTTP cannot prove new model ids or native transparency.
 * RUN_MEDIA_REFRESH_SMOKE=1 RUN_PAID_VIDEO_SMOKE=1 node node_modules/jest/bin/jest.js \
 *   tests/debug/media-refresh-live-smoke.test.ts --runInBand --no-coverage
 * Omit RUN_PAID_VIDEO_SMOKE to run images only. Keys come from env or .env.
 * Uses real shipped services with a file-backed fake vault under test-artifacts/media-refresh.
 * Artifacts are deliberately kept for inspection; remove that dedicated directory after review.
 */

import * as fs from 'fs';
import * as https from 'https';
import * as path from 'path';
import type { App, Vault } from 'obsidian';
import { TFolder, __setRequestUrlMock } from '../mocks/obsidian';
import { ImageGenerationService } from '../../src/services/llm/ImageGenerationService';
import { AspectRatio } from '../../src/services/llm/types/ImageTypes';
import { GenerateVideoTool } from '../../src/agents/promptManager/tools/generateVideo';
import { DEFAULT_LLM_PROVIDER_SETTINGS, type LLMProviderSettings } from '../../src/types/llm/ProviderTypes';

const RUN_LIVE = process.env.RUN_MEDIA_REFRESH_SMOKE === '1';
const RUN_PAID = process.env.RUN_PAID_VIDEO_SMOKE === '1';

const describeLive = RUN_LIVE ? describe : describe.skip;
const scratchRoot = path.join(process.cwd(), 'test-artifacts', 'media-refresh');

type MockVault = Vault & {
  getAbstractFileByPath: jest.Mock<unknown, [string]>;
  createBinary: jest.Mock<Promise<void>, [string, ArrayBuffer]>;
  createFolder: jest.Mock<Promise<void>, [string]>;
  rename: jest.Mock<Promise<void>, [unknown, string]>;
  readBinary: jest.Mock<Promise<ArrayBuffer>, [unknown]>;
  adapter: {
    exists: jest.Mock<Promise<boolean>, [string]>;
    read: jest.Mock<Promise<string>, [string]>;
    append: jest.Mock<Promise<void>, [string, string]>;
    mkdir: jest.Mock<Promise<void>, [string]>;
  };
};

function getEnv(name: string): string | undefined {
  if (process.env[name]) {
    return process.env[name];
  }

  const envPath = path.join(process.cwd(), '.env');
  if (!fs.existsSync(envPath)) {
    return undefined;
  }

  const line = fs.readFileSync(envPath, 'utf8')
    .split(/\r?\n/)
    .find(candidate => candidate.startsWith(`${name}=`));
  return line?.slice(name.length + 1).replace(/^['"]|['"]$/g, '');
}

function makeSettings(): LLMProviderSettings {
  return {
    ...DEFAULT_LLM_PROVIDER_SETTINGS,
    providers: {
      ...DEFAULT_LLM_PROVIDER_SETTINGS.providers,
      openrouter: {
        ...DEFAULT_LLM_PROVIDER_SETTINGS.providers.openrouter,
        apiKey: getEnv('OPENROUTER_API_KEY') || '',
        enabled: true,
      },
    },
    defaultVideoModel: {
      provider: 'openrouter',
      model: 'google/veo-3.1-lite',
      aspectRatio: '16:9',
      resolution: '720p',
    },
  };
}

function makeFileBackedVault(root: string): MockVault {
  const entries = new Map<string, unknown>();

  return {
    getAbstractFileByPath: jest.fn((vaultPath: string) => entries.get(vaultPath) ?? null),
    createFolder: jest.fn(async (vaultPath: string) => {
      fs.mkdirSync(path.join(root, vaultPath), { recursive: true });
      entries.set(vaultPath, new TFolder(vaultPath));
    }),
    createBinary: jest.fn(async (vaultPath: string, data: ArrayBuffer) => {
      const outputPath = path.join(root, vaultPath);
      fs.mkdirSync(path.dirname(outputPath), { recursive: true });
      fs.writeFileSync(outputPath, Buffer.from(data));
      entries.set(vaultPath, { path: vaultPath });
    }),
    rename: jest.fn(async (file: unknown, vaultPath: string) => {
      entries.set(vaultPath, file);
    }),
    readBinary: jest.fn(async () => new ArrayBuffer(0)),
    adapter: {
      exists: jest.fn(async (vaultPath: string) => fs.existsSync(path.join(root, vaultPath))),
      read: jest.fn(async (vaultPath: string) => fs.existsSync(path.join(root, vaultPath)) ? fs.readFileSync(path.join(root, vaultPath), 'utf8') : ''),
      append: jest.fn(async (vaultPath: string, data: string) => {
        const outputPath = path.join(root, vaultPath);
        fs.mkdirSync(path.dirname(outputPath), { recursive: true });
        fs.appendFileSync(outputPath, data);
      }),
      mkdir: jest.fn(async (vaultPath: string) => {
        fs.mkdirSync(path.join(root, vaultPath), { recursive: true });
      }),
    },
  } as unknown as MockVault;
}

function makeApp(): App {
  return {
    fileManager: {
      trashFile: jest.fn().mockResolvedValue(undefined),
    }
  } as unknown as App;
}

/** Route requestUrl to the network. `trace` receives "METHOD url status" lines, never headers. */
function setRealRequestUrl(trace?: string[]): void {
  __setRequestUrlMock(async (request) => {
    const headers = request.headers as Record<string, string> | undefined;
    const body = typeof request.body === 'string' ? request.body : undefined;
    const response = await requestRaw(request.url, request.method || 'GET', headers, body);
    trace?.push(`${request.method || 'GET'} ${request.url.replace(/\?.*$/, '')} ${response.status}`);
    const text = response.buffer.toString('utf8');
    const contentType = response.headers['content-type'] || '';
    const json = contentType.includes('application/json') || text.trim().startsWith('{')
      ? safeJson(text)
      : null;
    return {
      status: response.status,
      headers: Object.fromEntries(Object.entries(response.headers).map(([key, value]) => [key, Array.isArray(value) ? value.join(', ') : String(value ?? '')])),
      text,
      json,
      arrayBuffer: response.buffer.buffer.slice(response.buffer.byteOffset, response.buffer.byteOffset + response.buffer.byteLength),
    };
  });
}

function requestRaw(
  url: string,
  method: string,
  headers: Record<string, string> | undefined,
  body: string | undefined
): Promise<{ status: number; headers: https.IncomingHttpHeaders; buffer: Buffer }> {
  return new Promise((resolve, reject) => {
    const req = https.request(url, { method, headers }, (res) => {
      const chunks: Buffer[] = [];
      res.on('data', chunk => chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)));
      res.on('end', () => {
        resolve({
          status: res.statusCode || 0,
          headers: res.headers,
          buffer: Buffer.concat(chunks),
        });
      });
    });
    req.on('error', reject);
    req.setTimeout(60_000, () => req.destroy(new Error('request timeout')));
    if (body) {
      req.write(body);
    }
    req.end();
  });
}

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}


describeLive('OpenRouter media refresh live smoke', () => {
  jest.setTimeout(12 * 60_000);
  beforeEach(() => {
    if (!getEnv('OPENROUTER_API_KEY')) throw new Error('OPENROUTER_API_KEY required');
    fs.mkdirSync(scratchRoot, { recursive: true });
    setRealRequestUrl();
  });
  it.each([
    ['flux-3.1-image', '1.5K', undefined, 'low'],
    ['seedream-5.5', '1K', 'transparent', undefined],
    ['mai-image-2.7', undefined, 'transparent', undefined],
    ['mai-image-2.7-flash', undefined, 'transparent', undefined],
  ] as const)('generates and saves %s through ImageGenerationService', async (model, imageSize, background, quality) => {
    const vault = makeFileBackedVault(scratchRoot);
    const service = new ImageGenerationService(vault, makeSettings());
    const result = await service.generateImage({
      provider: 'openrouter', model, imageSize, background, quality,
      aspectRatio: AspectRatio.SQUARE,
      prompt: 'A single red ceramic teapot, isolated product illustration. Transparent background when supported, no text.',
      savePath: 'images/' + model + '.png',
    });
    fs.writeFileSync(path.join(scratchRoot, model + '.json'), JSON.stringify(result, null, 2));
    expect(result.success).toBe(true);
    if (!result.success || !result.data) throw new Error(result.error);
    const bytes = fs.readFileSync(path.join(scratchRoot, result.data.imagePath));
    expect(bytes.length).toBeGreaterThan(1000);
    console.log(model, JSON.stringify({ path: result.data.imagePath, dimensions: result.data.dimensions, metadata: result.data.metadata, cost: result.data.cost }));
  });
  (RUN_PAID ? it.each : it.skip.each)([
    ['google/gemini-omni-1.2-flash', '360p', 3, true],
    ['bytedance/seedance-2.5-flash', '480p', 4, false],
    ['alibaba/happywan', '480p', 2, false],
    ['alibaba/happywan-prime', '480p', 2, false],
  ] as const)('generates and saves %s through GenerateVideoTool', async (model, resolution, seconds, generateAudio) => {
    const trace: string[] = [];
    setRealRequestUrl(trace);
    const tool = new GenerateVideoTool({ app: makeApp(), vault: makeFileBackedVault(scratchRoot), llmSettings: makeSettings() });
    const name = model.split('/')[1];
    const result = await tool.execute({
      provider: 'openrouter', model, resolution, seconds, generateAudio,
      prompt: 'A red ceramic teapot on a wooden desk in soft morning light. A wisp of steam rises. Static camera, no text.',
      aspectRatio: '16:9', outputPath: 'video/' + name + '.mp4', pollIntervalMs: 5000, timeoutMs: 9 * 60_000,
    });
    fs.writeFileSync(path.join(scratchRoot, name + '.json'), JSON.stringify({result,trace}, null, 2));
    if (!result.success) throw new Error(result.error);
    const bytes = fs.readFileSync(path.join(scratchRoot, 'video/' + name + '.mp4'));
    expect(bytes.length).toBeGreaterThan(1000);
    expect(bytes.subarray(4,8).toString('latin1')).toBe('ftyp');
    console.log(model, JSON.stringify(result));
  });
});
