import type { App, Vault } from 'obsidian';
import { TFolder, __setRequestUrlMock } from '../mocks/obsidian';
import { VideoGenerationService } from '../../src/services/video/VideoGenerationService';
import { VideoGenerationTimeoutError } from '../../src/services/video/VideoGenerationTypes';
import { GoogleVideoAdapter } from '../../src/services/video/adapters/GoogleVideoAdapter';
import { OpenRouterVideoAdapter } from '../../src/services/video/adapters/OpenRouterVideoAdapter';
import { GenerateVideoTool } from '../../src/agents/promptManager/tools/generateVideo';
import { CheckGeneratedArtifactTool } from '../../src/agents/promptManager/tools/checkGeneratedArtifact';
import { DEFAULT_LLM_PROVIDER_SETTINGS, type LLMProviderSettings } from '../../src/types/llm/ProviderTypes';
import { getVideoModel } from '../../src/services/llm/types/VideoTypes';

type MockVault = Vault & {
  getAbstractFileByPath: jest.Mock<unknown, [string]>;
  createBinary: jest.Mock<Promise<void>, [string, ArrayBuffer]>;
  createFolder: jest.Mock<Promise<void>, [string]>;
  rename: jest.Mock<Promise<void>, [unknown, string]>;
  adapter: {
    exists: jest.Mock<Promise<boolean>, [string]>;
    read: jest.Mock<Promise<string>, [string]>;
    append: jest.Mock<Promise<void>, [string, string]>;
    mkdir: jest.Mock<Promise<void>, [string]>;
  };
};

function makeSettings(provider: 'google' | 'openrouter'): LLMProviderSettings {
  return {
    ...DEFAULT_LLM_PROVIDER_SETTINGS,
    providers: {
      ...DEFAULT_LLM_PROVIDER_SETTINGS.providers,
      [provider]: {
        ...DEFAULT_LLM_PROVIDER_SETTINGS.providers[provider],
        apiKey: 'test-key',
        enabled: true,
      },
    },
    defaultVideoModel: provider === 'google'
      ? {
        provider: 'google',
        model: 'gemini-omni-1.2-flash',
        aspectRatio: '16:9',
        resolution: '720p',
      }
      : {
        provider: 'openrouter',
        model: 'google/veo-3.1-fast',
        aspectRatio: '16:9',
        resolution: '720p',
      },
  };
}

function makeVault(existing: Record<string, unknown> = {}): MockVault {
  const files = new Map<string, unknown>(Object.entries(existing));
  const adapterFiles = new Map<string, string>();
  return {
    getAbstractFileByPath: jest.fn((path: string) => files.get(path) ?? null),
    createBinary: jest.fn(async (path: string, _data: ArrayBuffer) => {
      files.set(path, { path });
    }),
    createFolder: jest.fn(async (path: string) => {
      files.set(path, new TFolder(path));
    }),
    rename: jest.fn(async (file: unknown, path: string) => {
      files.set(path, file);
    }),
    adapter: {
      exists: jest.fn(async (path: string) => adapterFiles.has(path)),
      read: jest.fn(async (path: string) => adapterFiles.get(path) || ''),
      append: jest.fn(async (path: string, data: string) => {
        adapterFiles.set(path, `${adapterFiles.get(path) || ''}${data}`);
      }),
      mkdir: jest.fn(async (path: string) => {
        adapterFiles.set(path, adapterFiles.get(path) || '');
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

describe('VideoGenerationService', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('generates video and writes it to the vault', async () => {
    jest.spyOn(GoogleVideoAdapter.prototype, 'generate').mockResolvedValue({
      videoData: new Uint8Array([1, 2, 3, 4]).buffer,
      mimeType: 'video/mp4',
      providerJobId: 'v1_video-1',
      durationSeconds: 8,
    });

    const vault = makeVault();
    const service = new VideoGenerationService(makeApp(), vault, {
      llmSettings: makeSettings('google'),
    });

    const result = await service.generate({
      prompt: 'A calm ocean sunrise.',
      outputPath: 'video/sunrise.mp4',
      seconds: 8,
    });

    expect(vault.createFolder).toHaveBeenCalledWith('video');
    expect(vault.createBinary).toHaveBeenCalledWith('video/sunrise.mp4', expect.any(ArrayBuffer));
    expect(result).toMatchObject({
      status: 'completed',
      path: 'video/sunrise.mp4',
      provider: 'google',
      model: 'gemini-omni-1.2-flash',
      mimeType: 'video/mp4',
      videoSize: 4,
      providerJobId: 'v1_video-1',
      note: 'Video generation completed and saved to video/sunrise.mp4.',
    });
  });

  it('refuses to overwrite an existing output unless requested', async () => {
    jest.spyOn(GoogleVideoAdapter.prototype, 'generate').mockResolvedValue({
      videoData: new ArrayBuffer(1),
      mimeType: 'video/mp4',
    });

    const vault = makeVault({
      video: new TFolder('video'),
      'video/existing.mp4': { path: 'video/existing.mp4' },
    });
    const service = new VideoGenerationService(makeApp(), vault, {
      llmSettings: makeSettings('google'),
    });

    await expect(service.generate({
      prompt: 'A calm ocean sunrise.',
      outputPath: 'video/existing.mp4',
    })).rejects.toThrow('File already exists at video/existing.mp4');

    expect(vault.createBinary).not.toHaveBeenCalled();
  });

  it('returns structured in-progress details when the tool times out', async () => {
    jest.spyOn(GoogleVideoAdapter.prototype, 'generate').mockRejectedValue(
      new VideoGenerationTimeoutError(
        'Google video generation timed out after 1 seconds. Interaction id: v1_video-1.',
        {
          provider: 'google',
          model: 'gemini-omni-1.2-flash',
          providerJobId: 'v1_video-1',
          pollingUrl: 'https://generativelanguage.googleapis.com/v1beta/interactions/v1_video-1',
          timeoutMs: 1000,
        }
      )
    );

    const vault = makeVault();
    const tool = new GenerateVideoTool({
      app: makeApp(),
      vault,
      llmSettings: makeSettings('google'),
    });

    const result = await tool.execute({
      prompt: 'A calm ocean sunrise.',
      outputPath: 'video/sunrise.mp4',
      timeoutMs: 1000,
    });

    expect(result.success).toBe(false);
    expect(result.error).toContain('still running');
    expect(result.data).toMatchObject({
      status: 'in_progress',
      jobId: expect.stringMatching(/^artifact_/),
      path: 'video/sunrise.mp4',
      provider: 'google',
      model: 'gemini-omni-1.2-flash',
      providerJobId: 'v1_video-1',
      pollingUrl: 'https://generativelanguage.googleapis.com/v1beta/interactions/v1_video-1',
      note: expect.stringContaining('video/sunrise.mp4'),
    });
    expect(vault.adapter.append).toHaveBeenCalledWith(
      'Nexus/data/artifact-jobs.jsonl',
      expect.any(String)
    );
  });

  it('checks a saved generated artifact job and saves the completed video', async () => {
    const vault = makeVault();
    jest.spyOn(GoogleVideoAdapter.prototype, 'generate').mockRejectedValue(
      new VideoGenerationTimeoutError(
        'Google video generation timed out after 1 seconds. Interaction id: v1_video-2.',
        {
          provider: 'google',
          model: 'gemini-omni-1.2-flash',
          providerJobId: 'v1_video-2',
          pollingUrl: 'https://generativelanguage.googleapis.com/v1beta/interactions/v1_video-2',
          timeoutMs: 1000,
          request: {
            seconds: 8,
            aspectRatio: '16:9',
            resolution: '720p',
          },
        }
      )
    );
    jest.spyOn(GoogleVideoAdapter.prototype, 'checkJob').mockResolvedValue({
      status: 'completed',
      result: {
        videoData: new Uint8Array([9, 8, 7]).buffer,
        mimeType: 'video/mp4',
        providerJobId: 'v1_video-2',
        pollingUrl: 'https://generativelanguage.googleapis.com/v1beta/interactions/v1_video-2',
        durationSeconds: 8,
      },
    });

    const generateTool = new GenerateVideoTool({
      app: makeApp(),
      vault,
      llmSettings: makeSettings('google'),
    });

    const initial = await generateTool.execute({
      prompt: 'A calm ocean sunrise.',
      outputPath: 'video/sunrise.mp4',
      timeoutMs: 1000,
    });

    const jobId = (initial.data as { jobId?: string }).jobId;
    expect(jobId).toBeTruthy();

    const checkTool = new CheckGeneratedArtifactTool({
      app: makeApp(),
      vault,
      llmSettings: makeSettings('google'),
    });
    const final = await checkTool.execute({
      jobId: jobId || '',
      pollIntervalMs: 1,
      timeoutMs: 1000,
    });

    expect(final.success).toBe(true);
    expect(final.data).toMatchObject({
      status: 'completed',
      jobId,
      path: 'video/sunrise.mp4',
      providerJobId: 'v1_video-2',
      note: 'Video generation completed and saved to video/sunrise.mp4.',
    });
    expect(vault.createBinary).toHaveBeenCalledWith('video/sunrise.mp4', expect.any(ArrayBuffer));
  });
});

describe('VideoGenerationService retired model ids', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it.each([
    ['google', 'veo-3.1-generate-preview'],
    ['google', 'veo-3.1-fast-generate-preview'],
    ['google', 'veo-3.1-lite-generate-preview'],
    [undefined, 'veo-3.1-generate-preview'],
  ])('runs a %s/%s tool call on gemini-omni-1.2-flash and says so', async (provider, model) => {
    const generate = jest.spyOn(GoogleVideoAdapter.prototype, 'generate').mockResolvedValue({
      videoData: new Uint8Array([1, 2]).buffer,
      mimeType: 'video/mp4',
      providerJobId: 'v1_x',
    });
    const service = new VideoGenerationService(makeApp(), makeVault(), {
      llmSettings: makeSettings('google'),
    });

    const result = await service.generate({
      prompt: 'A paper boat on a pond.',
      provider: provider as 'google' | undefined,
      model,
      outputPath: 'video/boat.mp4',
    });

    expect(generate).toHaveBeenCalledWith(expect.objectContaining({ provider: 'google', model: 'gemini-omni-1.2-flash' }));
    expect(result).toMatchObject({ provider: 'google', model: 'gemini-omni-1.2-flash', requestedModel: model });
    expect(result.note).toContain(`"${model}" was retired`);
    expect(result.note).toContain('"gemini-omni-1.2-flash"');
  });

  it('does not offer a Veo 3.1 preview id or Gemini Omni 1.1 Flash in the Google catalog', () => {
    for (const model of ['veo-3.1-generate-preview', 'veo-3.1-fast-generate-preview', 'veo-3.1-lite-generate-preview', 'gemini-omni-1.1-flash']) {
      expect(getVideoModel('google', model)).toBeUndefined();
    }
    expect(getVideoModel('google', 'gemini-omni-1.2-flash')).toMatchObject({
      aspectRatios: ['16:9', '9:16'],
      resolutions: ['360p', '720p', '1080p', '4k'],
      durations: [3, 4, 5, 6, 7, 8, 9, 10],
    });
  });

  it('keeps OpenRouter Veo models untouched', async () => {
    jest.spyOn(OpenRouterVideoAdapter.prototype, 'generate').mockResolvedValue({
      videoData: new Uint8Array([1]).buffer,
      mimeType: 'video/mp4',
    });
    const service = new VideoGenerationService(makeApp(), makeVault(), {
      llmSettings: makeSettings('openrouter'),
    });

    const result = await service.generate({
      prompt: 'A paper boat on a pond.',
      provider: 'openrouter',
      model: 'google/veo-3.1',
      outputPath: 'video/boat.mp4',
    });

    expect(result.model).toBe('google/veo-3.1');
    expect(result).not.toHaveProperty('requestedModel');
    expect(result.note).not.toContain('retired');
  });

  it('generates through the real Google adapter, then saves the downloaded bytes to the vault', async () => {
    const mp4 = new Uint8Array([0, 0, 0, 0x20, 0x66, 0x74, 0x79, 0x70]);
    __setRequestUrlMock(async (request) => {
      if (request.method === 'POST') {
        return { status: 200, headers: {}, text: '', json: { id: 'v1_e2e', status: 'in_progress' }, arrayBuffer: new ArrayBuffer(0) };
      }
      return {
        status: 200,
        headers: {},
        text: '',
        json: {
          id: 'v1_e2e',
          status: 'completed',
          steps: [{ type: 'model_output', content: [{ type: 'video', mime_type: 'video/mp4', data: Buffer.from(mp4).toString('base64') }] }],
        },
        arrayBuffer: new ArrayBuffer(0),
      };
    });
    const vault = makeVault();
    const tool = new GenerateVideoTool({ app: makeApp(), vault, llmSettings: makeSettings('google') });

    const result = await tool.execute({
      prompt: 'A paper boat on a pond.',
      outputPath: 'video/boat.mp4',
      pollIntervalMs: 1,
      timeoutMs: 5_000,
    });

    expect(result.success).toBe(true);
    expect(result.data).toMatchObject({ status: 'completed', provider: 'google', model: 'gemini-omni-1.2-flash', videoSize: mp4.byteLength });
    const [path, bytes] = vault.createBinary.mock.calls[0];
    expect(path).toBe('video/boat.mp4');
    expect(Array.from(new Uint8Array(bytes))).toEqual(Array.from(mp4));
  });
});

describe('OpenRouterVideoAdapter', () => {
  beforeEach(() => {
    __setRequestUrlMock(async () => ({
      status: 200,
      headers: {},
      text: '{}',
      json: {},
      arrayBuffer: new ArrayBuffer(0),
    }));
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('submits, polls, and downloads a completed video job', async () => {
    const calls: string[] = [];
    __setRequestUrlMock(async (request) => {
      calls.push(request.url);

      if (request.url.endsWith('/videos/models')) {
        return {
          status: 200,
          headers: {},
          text: '{}',
          json: {
            data: [{
              id: 'google/veo-3.1-fast',
              name: 'Veo 3.1 Fast',
              supported_resolutions: ['720p'],
              supported_aspect_ratios: ['16:9'],
              supported_durations: [5],
              generate_audio: true,
            }]
          },
          arrayBuffer: new ArrayBuffer(0),
        };
      }

      if (request.url.endsWith('/videos')) {
        return {
          status: 202,
          headers: {},
          text: '{}',
          json: {
            id: 'job-1',
            status: 'queued',
            polling_url: 'https://openrouter.ai/api/v1/videos/job-1',
          },
          arrayBuffer: new ArrayBuffer(0),
        };
      }

      if (request.url.endsWith('/videos/job-1')) {
        return {
          status: 200,
          headers: {},
          text: '{}',
          json: {
            id: 'job-1',
            status: 'completed',
            unsigned_urls: ['https://cdn.example.com/video.mp4'],
          },
          arrayBuffer: new ArrayBuffer(0),
        };
      }

      return {
        status: 200,
        headers: {},
        text: '',
        json: null,
        arrayBuffer: new Uint8Array([5, 6, 7]).buffer,
      };
    });

    const adapter = new OpenRouterVideoAdapter({
      apiKey: 'test-key',
      vault: makeVault(),
    });

    const result = await adapter.generate({
      prompt: 'A calm ocean sunrise.',
      provider: 'openrouter',
      model: 'google/veo-3.1-fast',
      aspectRatio: '16:9',
      resolution: '720p',
      seconds: 5,
      pollIntervalMs: 1,
      timeoutMs: 1000,
    });

    expect(calls).toEqual([
      'https://openrouter.ai/api/v1/videos/models',
      'https://openrouter.ai/api/v1/videos',
      'https://openrouter.ai/api/v1/videos/job-1',
      'https://cdn.example.com/video.mp4',
      'https://openrouter.ai/api/v1/generation?id=job-1',
    ]);
    expect(result.videoData.byteLength).toBe(3);
    expect(result.providerJobId).toBe('job-1');
  });

  it('sends 4K in the case OpenRouter accepts when the internal resolution is 4k', async () => {
    let submitted: Record<string, unknown> | undefined;
    __setRequestUrlMock(async (request) => {
      if (request.url.endsWith('/videos/models')) {
        return {
          status: 200,
          headers: {},
          text: '{}',
          json: {
            data: [{
              id: 'google/veo-3.1',
              supported_resolutions: ['720p', '1080p', '4K'],
              supported_aspect_ratios: ['16:9', '9:16'],
              supported_durations: [4, 6, 8],
            }]
          },
          arrayBuffer: new ArrayBuffer(0),
        };
      }
      if (request.url.endsWith('/videos')) {
        submitted = JSON.parse(String(request.body)) as Record<string, unknown>;
        return {
          status: 202,
          headers: {},
          text: '{}',
          json: { id: 'job-4k', status: 'completed', unsigned_urls: ['https://cdn.example.com/4k.mp4'] },
          arrayBuffer: new ArrayBuffer(0),
        };
      }
      return { status: 200, headers: {}, text: '', json: null, arrayBuffer: new Uint8Array([1]).buffer };
    });

    const adapter = new OpenRouterVideoAdapter({ apiKey: 'test-key', vault: makeVault() });
    await adapter.generate({
      prompt: 'A lighthouse at dusk.',
      provider: 'openrouter',
      model: 'google/veo-3.1',
      aspectRatio: '16:9',
      resolution: '4k',
      seconds: 8,
      pollIntervalMs: 1,
      timeoutMs: 1000,
    });

    expect(submitted?.resolution).toBe('4K');
  });

  it('does not attach the Bearer key when polling an off-allowlist polling_url', async () => {
    const authByUrl: Record<string, string | undefined> = {};
    __setRequestUrlMock(async (request) => {
      authByUrl[request.url] = request.headers?.Authorization;

      if (request.url.endsWith('/videos/models')) {
        return {
          status: 200,
          headers: {},
          text: '{}',
          json: {
            data: [{
              id: 'google/veo-3.1-fast',
              supported_resolutions: ['720p'],
              supported_aspect_ratios: ['16:9'],
              supported_durations: [5],
            }]
          },
          arrayBuffer: new ArrayBuffer(0),
        };
      }

      // submitJob → return a poisoned, attacker-controlled polling_url.
      if (request.url.endsWith('/videos')) {
        return {
          status: 202,
          headers: {},
          text: '{}',
          json: {
            id: 'job-1',
            status: 'queued',
            polling_url: 'https://evil.example.com/steal',
          },
          arrayBuffer: new ArrayBuffer(0),
        };
      }

      // pollJob hits the poisoned URL → report completed so generate() finishes.
      if (request.url === 'https://evil.example.com/steal') {
        return {
          status: 200,
          headers: {},
          text: '{}',
          json: {
            id: 'job-1',
            status: 'completed',
            unsigned_urls: ['https://cdn.example.com/video.mp4'],
          },
          arrayBuffer: new ArrayBuffer(0),
        };
      }

      return {
        status: 200,
        headers: {},
        text: '',
        json: null,
        arrayBuffer: new Uint8Array([1]).buffer,
      };
    });

    const adapter = new OpenRouterVideoAdapter({
      apiKey: 'test-key',
      vault: makeVault(),
    });

    await adapter.generate({
      prompt: 'A calm ocean sunrise.',
      provider: 'openrouter',
      model: 'google/veo-3.1-fast',
      aspectRatio: '16:9',
      resolution: '720p',
      seconds: 5,
      pollIntervalMs: 1,
      timeoutMs: 1000,
    });

    // The off-allowlist polling host must NOT receive the credential.
    expect(authByUrl['https://evil.example.com/steal']).toBeUndefined();
    // The legitimate OpenRouter submit endpoint still gets the key.
    expect(authByUrl['https://openrouter.ai/api/v1/videos']).toBe('Bearer test-key');
    // The unsigned CDN download is also fetched without the credential.
    expect(authByUrl['https://cdn.example.com/video.mp4']).toBeUndefined();
  });

  it('attaches the Bearer key when polling an OpenRouter polling_url', async () => {
    const authByUrl: Record<string, string | undefined> = {};
    __setRequestUrlMock(async (request) => {
      authByUrl[request.url] = request.headers?.Authorization;

      if (request.url.endsWith('/videos/models')) {
        return {
          status: 200,
          headers: {},
          text: '{}',
          json: { data: [{ id: 'google/veo-3.1-fast', supported_resolutions: ['720p'], supported_aspect_ratios: ['16:9'], supported_durations: [5] }] },
          arrayBuffer: new ArrayBuffer(0),
        };
      }

      if (request.url.endsWith('/videos')) {
        return {
          status: 202,
          headers: {},
          text: '{}',
          json: { id: 'job-1', status: 'queued', polling_url: 'https://openrouter.ai/api/v1/videos/job-1' },
          arrayBuffer: new ArrayBuffer(0),
        };
      }

      if (request.url === 'https://openrouter.ai/api/v1/videos/job-1') {
        return {
          status: 200,
          headers: {},
          text: '{}',
          json: { id: 'job-1', status: 'completed', unsigned_urls: ['https://cdn.example.com/video.mp4'] },
          arrayBuffer: new ArrayBuffer(0),
        };
      }

      return { status: 200, headers: {}, text: '', json: null, arrayBuffer: new Uint8Array([1]).buffer };
    });

    const adapter = new OpenRouterVideoAdapter({ apiKey: 'test-key', vault: makeVault() });

    await adapter.generate({
      prompt: 'A calm ocean sunrise.',
      provider: 'openrouter',
      model: 'google/veo-3.1-fast',
      aspectRatio: '16:9',
      resolution: '720p',
      seconds: 5,
      pollIntervalMs: 1,
      timeoutMs: 1000,
    });

    expect(authByUrl['https://openrouter.ai/api/v1/videos/job-1']).toBe('Bearer test-key');
  });

  it('does not attach the Bearer key to a userinfo-trick polling_url', async () => {
    // Resolves to host evil.com (the openrouter.ai before @ is userinfo) — the
    // hostname-equality check must reject it; a naive prefix check would not.
    const trickUrl = 'https://openrouter.ai@evil.com/api/v1/steal';
    const authByUrl: Record<string, string | undefined> = {};
    __setRequestUrlMock(async (request) => {
      authByUrl[request.url] = request.headers?.Authorization;

      if (request.url.endsWith('/videos/models')) {
        return {
          status: 200,
          headers: {},
          text: '{}',
          json: { data: [{ id: 'google/veo-3.1-fast', supported_resolutions: ['720p'], supported_aspect_ratios: ['16:9'], supported_durations: [5] }] },
          arrayBuffer: new ArrayBuffer(0),
        };
      }

      if (request.url.endsWith('/videos')) {
        return {
          status: 202,
          headers: {},
          text: '{}',
          json: { id: 'job-1', status: 'queued', polling_url: trickUrl },
          arrayBuffer: new ArrayBuffer(0),
        };
      }

      if (request.url === trickUrl) {
        return {
          status: 200,
          headers: {},
          text: '{}',
          json: { id: 'job-1', status: 'completed', unsigned_urls: ['https://cdn.example.com/video.mp4'] },
          arrayBuffer: new ArrayBuffer(0),
        };
      }

      return { status: 200, headers: {}, text: '', json: null, arrayBuffer: new Uint8Array([1]).buffer };
    });

    const adapter = new OpenRouterVideoAdapter({ apiKey: 'test-key', vault: makeVault() });

    await adapter.generate({
      prompt: 'A calm ocean sunrise.',
      provider: 'openrouter',
      model: 'google/veo-3.1-fast',
      aspectRatio: '16:9',
      resolution: '720p',
      seconds: 5,
      pollIntervalMs: 1,
      timeoutMs: 1000,
    });

    expect(authByUrl[trickUrl]).toBeUndefined();
  });

  it('rejects unsupported model options from OpenRouter metadata', async () => {
    __setRequestUrlMock(async () => ({
      status: 200,
      headers: {},
      text: '{}',
      json: {
        data: [{
          id: 'google/veo-3.1-fast',
          supported_resolutions: ['720p'],
          supported_aspect_ratios: ['16:9'],
          supported_durations: [5],
        }]
      },
      arrayBuffer: new ArrayBuffer(0),
    }));

    const adapter = new OpenRouterVideoAdapter({
      apiKey: 'test-key',
      vault: makeVault(),
    });

    await expect(adapter.generate({
      prompt: 'A calm ocean sunrise.',
      provider: 'openrouter',
      model: 'google/veo-3.1-fast',
      aspectRatio: '16:9',
      resolution: '1080p',
      seconds: 5,
      pollIntervalMs: 1,
      timeoutMs: 1000,
    })).rejects.toThrow('resolution is not a listed value');
  });
});

describe('shipped video default', () => {
  it('names a catalog model that offers the shipped aspect ratio and resolution', () => {
    const shipped = DEFAULT_LLM_PROVIDER_SETTINGS.defaultVideoModel;
    expect(shipped).toMatchObject({ provider: 'openrouter', model: 'google/veo-3.1-fast' });
    const declaration = getVideoModel(shipped?.provider, shipped?.model);
    expect(declaration).toBeDefined();
    expect(declaration?.aspectRatios).toContain(shipped?.aspectRatio);
    expect(declaration?.resolutions).toContain(shipped?.resolution);
  });
});
