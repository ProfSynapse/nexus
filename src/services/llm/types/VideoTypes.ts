import { OPENROUTER_VIDEO_SOURCE_CAPABILITIES } from './VideoSourceCapabilities';
import type { LLMProviderSettings } from '../../../types/llm/ProviderTypes';

export type VideoProvider = 'google' | 'openrouter';
export type VideoExecution = 'long-running-operation';
export type VideoAspectRatio = '16:9' | '9:16' | '1:1';
export type VideoResolution = '360p' | '480p' | '720p' | '1080p' | '2k' | '4k';
export type VideoTask = 'generate' | 'edit' | 'extend';
export type VideoOutputControl = 'resolution' | 'aspect_ratio' | 'duration' | 'generate_audio' | 'seed';

export interface VideoSourceCapabilities {
  tasks: VideoTask[];
  transports: ('https' | 'data-url')[];
  maxBytes?: number;
  maxSeconds?: number;
  maxEditSeconds?: number;
  maxGenerateSourceSeconds?: number;
  warnEditAboveSeconds?: number;
  maxExtendSeconds?: number;
  maxExtendedTotalSeconds?: number;
  sourceImageTasks?: VideoTask[];
  lastFrameRequiresFirst?: boolean;
  maxInterpolationSeconds?: number;
  maxReferenceImages: number;
  frameImages: ('first_frame' | 'last_frame')[];
  advertisedFrameRate?: number;
  seed: boolean;
  /** xAI edit/extend follows source geometry and forbids output/audio controls. */
  followsSource?: boolean;
  editDuration: 'required' | 'omit' | 'optional';
  /** Task rules from primary provider documentation, intersected with live discovery. */
  taskOutputControls?: Partial<Record<'edit' | 'extend', { parameters: VideoOutputControl[]; source: string }>>;
  /** Provider default for edits, independent of the user's generation settings. */
  editDefaultResolution?: VideoResolution;
  limitSource: string;
  pricing: Record<string, string>;
}

export interface VideoModelDeclaration {
  provider: VideoProvider;
  id: string;
  name: string;
  execution: VideoExecution;
  supportsReferenceImage: boolean;
  supportsAudioPrompting: boolean;
  /** Always makes audio, and rejects a request to turn it off. */
  audioAlwaysOn?: boolean;
  /**
   * How a negative prompt reaches the model: `native` is a provider field,
   * `appended` is added to the prompt because the model has no such field. Absent
   * means neither, so a request naming one is rejected.
   */
  negativePrompt?: 'native' | 'appended';
  aspectRatios: VideoAspectRatio[];
  resolutions: VideoResolution[];
  durations?: number[];
  defaultAspectRatio: VideoAspectRatio;
  defaultResolution: VideoResolution;
  sourceVideo?: VideoSourceCapabilities;
}

export interface VideoProviderAvailability {
  provider: VideoProvider;
  enabled: boolean;
  configured: boolean;
  models: VideoModelDeclaration[];
}

export interface ResolvedVideoSelection {
  provider?: VideoProvider;
  model?: string;
  modelDeclaration?: VideoModelDeclaration;
  status: 'resolved' | 'unavailable' | 'invalid';
  reason?: string;
}

/**
 * Video model catalog. Google direct facts come from
 * https://ai.google.dev/gemini-api/docs/omni, /docs/models/gemini-omni-flash
 * and /docs/deprecations; OpenRouter facts from
 * https://openrouter.ai/api/v1/videos/models, which the OpenRouter adapter
 * also re-reads at request time to validate a request.
 *
 * Retired ids (the Google Veo 3.1 previews and Gemini Omni 1.1 Flash) are not listed here; saved
 * settings and tool calls that still name one are mapped to the successor by
 * RetiredMediaModels.
 */
// `negativePrompt: 'native'` follows allowed_passthrough_parameters in that listing.
const VIDEO_MODELS: VideoModelDeclaration[] = [
  {
    // GA 2026-11-05; Google's documented replacement for gemini-omni-1.1-flash
    // (routed to this id since 2026-12-03) and every Veo 3.1 preview id.
    // Served only by the Interactions API (POST /v1beta/interactions).
    // Always generates audio; no negative-prompt or audio-off parameter. Up to
    // two input images (first frame, optional last frame) or reference images.
    // 1080p and 4k are upscaled from the native render. Google accepts 3-15 s,
    // but first/last-frame interpolation stops at 10 s, so the list stays at
    // the range every input shape accepts.
    provider: 'google',
    id: 'gemini-omni-1.2-flash',
    name: 'Gemini Omni Flash',
    execution: 'long-running-operation',
    supportsReferenceImage: true,
    supportsAudioPrompting: true,
    audioAlwaysOn: true,
    negativePrompt: 'appended',
    aspectRatios: ['16:9', '9:16'],
    resolutions: ['360p', '720p', '1080p', '4k'],
    durations: [3, 4, 5, 6, 7, 8, 9, 10],
    defaultAspectRatio: '16:9',
    defaultResolution: '720p',
  },
  {
    provider: 'openrouter',
    id: 'google/veo-3.1-fast',
    name: 'Google: Veo 3.1 Fast via OpenRouter',
    execution: 'long-running-operation',
    supportsReferenceImage: true,
    supportsAudioPrompting: true,
    negativePrompt: 'native',
    aspectRatios: ['16:9', '9:16'],
    resolutions: ['720p', '1080p', '4k'],
    durations: [4, 6, 8],
    defaultAspectRatio: '16:9',
    defaultResolution: '720p',
  },
  {
    provider: 'openrouter',
    id: 'google/veo-3.1-lite',
    name: 'Google: Veo 3.1 Lite via OpenRouter',
    execution: 'long-running-operation',
    supportsReferenceImage: true,
    supportsAudioPrompting: true,
    negativePrompt: 'native',
    aspectRatios: ['16:9', '9:16'],
    resolutions: ['720p', '1080p'],
    durations: [4, 6, 8],
    defaultAspectRatio: '16:9',
    defaultResolution: '720p',
  },
  {
    provider: 'openrouter',
    id: 'google/veo-3.1',
    name: 'Google: Veo 3.1 via OpenRouter',
    execution: 'long-running-operation',
    supportsReferenceImage: true,
    supportsAudioPrompting: true,
    negativePrompt: 'native',
    aspectRatios: ['16:9', '9:16'],
    resolutions: ['720p', '1080p', '4k'],
    durations: [4, 6, 8],
    defaultAspectRatio: '16:9',
    defaultResolution: '720p',
  },
  {
    // Added 2026-10-14 from /api/v1/videos/models. Listing also offers 480p and 4:3/3:4/21:9, outside the internal unions.
    provider: 'openrouter',
    id: 'bytedance/seedance-2.5',
    name: 'ByteDance: Seedance 2.5 via OpenRouter',
    execution: 'long-running-operation',
    supportsReferenceImage: true,
    supportsAudioPrompting: true,
    aspectRatios: ['16:9', '9:16', '1:1'],
    resolutions: ['720p'],
    durations: [4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30],
    defaultAspectRatio: '16:9',
    defaultResolution: '720p',
  },
  {
    // Added 2026-10-14 from /api/v1/videos/models. Starting-frame image only; the listing does not declare generate_audio.
    provider: 'openrouter',
    id: 'x-ai/grok-imagine-video-1.5',
    name: 'xAI: Grok Imagine Video 1.5 via OpenRouter',
    execution: 'long-running-operation',
    supportsReferenceImage: false,
    supportsAudioPrompting: false,
    aspectRatios: ['16:9', '9:16', '1:1'],
    resolutions: ['720p', '1080p'],
    durations: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15],
    defaultAspectRatio: '16:9',
    defaultResolution: '720p',
  },
  {
    // Added 2026-10-14 from /api/v1/videos/models. First-frame image only; no audio.
    provider: 'openrouter',
    id: 'runway/gen-4.5',
    name: 'Runway: Gen-4.5 via OpenRouter',
    execution: 'long-running-operation',
    supportsReferenceImage: false,
    supportsAudioPrompting: false,
    aspectRatios: ['16:9', '9:16'],
    resolutions: ['720p'],
    durations: [2, 3, 4, 5, 6, 7, 8, 9, 10],
    defaultAspectRatio: '16:9',
    defaultResolution: '720p',
  },
  {
    // Added 2026-11-05 from /api/v1/videos/models. Listing also offers 21:9, 4:3 and 3:4, outside the union.
    // Opening and closing keyframes only; no input_references.
    provider: 'openrouter',
    id: 'black-forest-labs/flux-3-video',
    name: 'Black Forest Labs: FLUX.3 Video via OpenRouter',
    execution: 'long-running-operation',
    supportsReferenceImage: false,
    supportsAudioPrompting: true,
    aspectRatios: ['16:9', '9:16', '1:1'],
    resolutions: ['720p', '1080p', '2k', '4k'],
    durations: [5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20],
    defaultAspectRatio: '16:9',
    defaultResolution: '720p',
  },
  {
    // Added 2026-11-05 from /api/v1/videos/models. 2K only; the listing prices reference images.
    provider: 'openrouter',
    id: 'minimax/hailuo-3',
    name: 'MiniMax: Hailuo 3 via OpenRouter',
    execution: 'long-running-operation',
    supportsReferenceImage: true,
    supportsAudioPrompting: true,
    aspectRatios: ['16:9', '9:16', '1:1'],
    resolutions: ['2k'],
    durations: [5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15],
    defaultAspectRatio: '16:9',
    defaultResolution: '2k',
  },
  {
    // Added 2026-11-05 from /api/v1/videos/models. Listing also offers 480p, 4:3 and 3:4,
    // outside the union, and describes reference-guided generation.
    provider: 'openrouter',
    id: 'alibaba/wan-3.0',
    name: 'Alibaba: Wan 3.0 via OpenRouter',
    execution: 'long-running-operation',
    supportsReferenceImage: true,
    supportsAudioPrompting: true,
    aspectRatios: ['16:9', '9:16', '1:1'],
    resolutions: ['720p', '1080p'],
    durations: [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30],
    defaultAspectRatio: '16:9',
    defaultResolution: '720p',
  },
  {
    // Generation route verified from /api/v1/videos/models on 2026-12-08.
    // Request capabilities below are documented separately from generation.
    provider: 'openrouter',
    id: 'google/gemini-omni-1.2-flash',
    name: 'Google: Gemini Omni 1.2 Flash via OpenRouter',
    sourceVideo: OPENROUTER_VIDEO_SOURCE_CAPABILITIES["google/gemini-omni-1.2-flash"],
    execution: 'long-running-operation',
    supportsReferenceImage: true,
    supportsAudioPrompting: true,
    audioAlwaysOn: true,
    aspectRatios: ['16:9', '9:16'],
    resolutions: ['360p', '720p', '1080p', '4k'],
    durations: [3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15],
    defaultAspectRatio: '16:9',
    defaultResolution: '720p',
  },
  {
    // Generation route verified from /api/v1/videos/models on 2026-12-08.
    // Request capabilities below are documented separately from generation.
    provider: 'openrouter',
    id: 'bytedance/seedance-2.5-flash',
    name: 'ByteDance: Seedance 2.5 Flash via OpenRouter',
    execution: 'long-running-operation',
    supportsReferenceImage: true,
    supportsAudioPrompting: true,
    aspectRatios: ['16:9', '9:16', '1:1'],
    resolutions: ['480p', '720p'],
    durations: [4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30],
    defaultAspectRatio: '16:9',
    defaultResolution: '720p',
  },
  {
    // Generation route verified from /api/v1/videos/models on 2026-12-08.
    // Request capabilities below are documented separately from generation.
    provider: 'openrouter',
    id: 'alibaba/happywan',
    name: 'Alibaba: HappyWan via OpenRouter',
    sourceVideo: OPENROUTER_VIDEO_SOURCE_CAPABILITIES["alibaba/happywan"],
    execution: 'long-running-operation',
    supportsReferenceImage: true,
    supportsAudioPrompting: true,
    aspectRatios: ['16:9', '9:16', '1:1'],
    resolutions: ['480p', '720p', '1080p'],
    durations: [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 37, 38, 39, 40, 41, 42, 43, 44, 45],
    defaultAspectRatio: '16:9',
    defaultResolution: '720p',
  },
  {
    // Generation route verified from /api/v1/videos/models on 2026-12-08.
    // Request capabilities below are documented separately from generation.
    provider: 'openrouter',
    id: 'alibaba/happywan-prime',
    name: 'Alibaba: HappyWan Prime via OpenRouter',
    sourceVideo: OPENROUTER_VIDEO_SOURCE_CAPABILITIES["alibaba/happywan-prime"],
    execution: 'long-running-operation',
    supportsReferenceImage: true,
    supportsAudioPrompting: true,
    aspectRatios: ['16:9', '9:16', '1:1'],
    resolutions: ['480p', '720p', '1080p'],
    durations: [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 37, 38, 39, 40, 41, 42, 43, 44, 45],
    defaultAspectRatio: '16:9',
    defaultResolution: '720p',
  },
  {
    "provider": "openrouter",
    "id": "google/gemini-omni-1.1-flash",
    "name": "Google: Gemini Omni 1.1 Flash via OpenRouter",
    "execution": "long-running-operation",
    "supportsReferenceImage": true,
    "supportsAudioPrompting": true,
    "aspectRatios": [
      "16:9",
      "9:16"

    ],
    "resolutions": [
      "360p",
      "720p",
      "1080p",
      "4k"
    ],
    "durations": [
      3,
      4,
      5,
      6,
      7,
      8,
      9,
      10
    ],
    "defaultAspectRatio": "16:9",
    "defaultResolution": "720p",
    "sourceVideo": OPENROUTER_VIDEO_SOURCE_CAPABILITIES["google/gemini-omni-1.1-flash"]
  },
  {
    "provider": "openrouter",
    "id": "x-ai/grok-imagine-video",
    "name": "xAI: Grok Imagine Video via OpenRouter",
    "execution": "long-running-operation",
    "supportsReferenceImage": false,
    "supportsAudioPrompting": true,
    "aspectRatios": [
      "16:9",
      "9:16",
      "1:1"
    ],
    "resolutions": [
      "480p",
      "720p"
    ],
    "durations": [
      1,
      2,
      3,
      4,
      5,
      6,
      7,
      8,
      9,
      10,
      11,
      12,
      13,
      14,
      15
    ],
    "defaultAspectRatio": "16:9",
    "defaultResolution": "720p",
    "sourceVideo": OPENROUTER_VIDEO_SOURCE_CAPABILITIES["x-ai/grok-imagine-video"]
  },
  {
    "provider": "openrouter",
    "id": "black-forest-labs/flux-video-edit",
    "name": "Black Forest Labs: FLUX Video Edit via OpenRouter",
    "execution": "long-running-operation",
    "supportsReferenceImage": false,
    "supportsAudioPrompting": false,
    "aspectRatios": [
      "16:9",
      "9:16",
      "1:1"
    ],
    "resolutions": [
      "720p"
    ],
    "defaultAspectRatio": "16:9",
    "defaultResolution": "720p",
    "sourceVideo": OPENROUTER_VIDEO_SOURCE_CAPABILITIES["black-forest-labs/flux-video-edit"]
  },
];

/** OpenRouter has had no provider for this route since 2026-11-24. No documented successor. */
export function getUnavailableVideoModelReason(provider: string | undefined, model: string | undefined): string | undefined {
  return provider === 'openrouter' && model === 'kwaivgi/kling-v3.0-pro'
    ? 'OpenRouter no longer has an available provider for kwaivgi/kling-v3.0-pro (since 2026-11-24). Choose another video model.'
    : undefined;
}

export const VIDEO_PROVIDER_PRIORITY: VideoProvider[] = ['google', 'openrouter'];

export function getVideoProviders(): VideoProvider[] {
  return Array.from(new Set(VIDEO_MODELS.map(model => model.provider)));
}

export function getVideoModelsForProvider(provider: string): VideoModelDeclaration[] {
  return VIDEO_MODELS.filter(model => model.provider === provider);
}

export function getVideoModel(
  provider: string | undefined,
  modelId: string | undefined
): VideoModelDeclaration | undefined {
  if (!provider || !modelId) {
    return undefined;
  }
  return VIDEO_MODELS.find(model => model.provider === provider && model.id === modelId);
}

export function buildVideoProviderAvailability(settings: LLMProviderSettings | null): VideoProviderAvailability[] {
  return getVideoProviders().map(provider => {
    const providerConfig = settings?.providers?.[provider];
    const modelConfig = providerConfig?.models;
    return {
      provider,
      enabled: providerConfig?.enabled === true,
      configured: !!providerConfig?.apiKey?.trim(),
      models: getVideoModelsForProvider(provider).filter(model => modelConfig?.[model.id]?.enabled !== false),
    };
  });
}

/** Models a request can use right now: the provider has a key and is on, and the model is not disabled. */
export function listConfiguredVideoModels(settings: LLMProviderSettings | null | undefined): VideoModelDeclaration[] {
  return buildVideoProviderAvailability(settings ?? null)
    .filter(provider => provider.enabled && provider.configured)
    .flatMap(provider => provider.models);
}

export function resolveDefaultVideoSelection(
  settings: LLMProviderSettings | null,
  provider?: string,
  model?: string,
  availability: VideoProviderAvailability[] = buildVideoProviderAvailability(settings)
): ResolvedVideoSelection {
  const explicit = resolveSpecificVideoSelection(provider, model, availability);
  if (explicit.status === 'resolved' || provider || model) {
    return explicit;
  }

  const settingsDefault = settings?.defaultVideoModel;
  const configured = resolveSpecificVideoSelection(settingsDefault?.provider, settingsDefault?.model, availability);
  if (configured.status === 'resolved') {
    return configured;
  }

  for (const candidateProvider of VIDEO_PROVIDER_PRIORITY) {
    const providerAvailability = availability.find(item => item.provider === candidateProvider);
    const firstModel = providerAvailability?.models[0];
    if (!providerAvailability?.enabled || !providerAvailability.configured || !firstModel) {
      continue;
    }

    return {
      provider: candidateProvider,
      model: firstModel.id,
      modelDeclaration: firstModel,
      status: 'resolved',
    };
  }

  return {
    status: 'unavailable',
    reason: 'No configured video generation provider is available.',
  };
}

function resolveSpecificVideoSelection(
  provider: string | undefined,
  model: string | undefined,
  availability: VideoProviderAvailability[]
): ResolvedVideoSelection {
  if (!provider && !model) {
    return {
      status: 'unavailable',
      reason: 'No video provider/model selected.',
    };
  }

  if (!provider) {
    return {
      model,
      status: 'invalid',
      reason: 'Video provider is required when a model is specified.',
    };
  }

  if (provider !== 'google' && provider !== 'openrouter') {
    return {
      status: 'invalid',
      reason: `Video provider "${provider}" is not supported.`,
    };
  }

  const providerAvailability = availability.find(item => item.provider === provider);
  if (!providerAvailability?.enabled || !providerAvailability.configured) {
    return {
      provider,
      model,
      status: 'invalid',
      reason: `Video provider "${provider}" is not enabled and configured.`,
    };
  }

  const unavailableReason = getUnavailableVideoModelReason(provider, model);
  if (unavailableReason) return { provider, model, status: 'invalid', reason: unavailableReason };

  const selectedModel = model
    ? providerAvailability.models.find(candidate => candidate.id === model)
    : providerAvailability.models[0];

  if (!selectedModel) {
    return {
      provider,
      model,
      status: 'invalid',
      reason: model
        ? `Video model "${model}" is not available for provider "${provider}".`
        : `No video model is available for provider "${provider}".`,
    };
  }

  return {
    provider,
    model: selectedModel.id,
    modelDeclaration: selectedModel,
    status: 'resolved',
  };
}
