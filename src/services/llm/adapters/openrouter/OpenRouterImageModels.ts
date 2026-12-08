import type { ImageModelFeatures } from '../../types/ImageTypes';
import { ALL_ASPECT_RATIOS, CORE_ASPECT_RATIOS, STANDARD_ASPECT_RATIOS } from '../../types/ImageTypes';

export type OpenRouterResolution = '512' | '1K' | '1.5K' | '2K' | '2.5K' | '3.5K' | '4K' | '8K';

/**
 * Everything the adapter needs to know about one model, sourced from
 * /api/v1/images/models/<id>/endpoints. `resolutions` is null when the
 * endpoint has no `resolution` parameter — sending one is a hard 400.
 */
export interface OpenRouterImageModelSpec {
  openRouterId: string;
  displayName: string;
  /** USD for one image at the default resolution (1K / 1 megapixel). */
  costPerImage: number;
  pricingNote: string;
  maxReferenceImages: number;
  resolutions: OpenRouterResolution[] | null;
  /** The endpoint's aspect_ratio values that the tool's enum can express. */
  aspectRatios: readonly string[];
  contextWindow: number;
  defaultQuality?: 'medium' | 'high';
  backgroundModes?: ReadonlyArray<'auto' | 'opaque' | 'transparent'>;
  features?: ImageModelFeatures;
  lastUpdated: string;
}


/** What MAI-Image-2.6 and Grok Imagine Image 2.0 list: CORE without 21:9. */
const CORE_WITHOUT_ULTRAWIDE: readonly string[] = CORE_ASPECT_RATIOS.filter(ratio => ratio !== '21:9');

/**
 * Model catalog. Every value comes from the model's own
 * /api/v1/images/models/<id>/endpoints entry. Gemini bills per output token
 * (a 1K image is 1120 tokens); FLUX bills per megapixel; OpenAI bills per
 * output token at the provider's default (high) quality.
 */
export const OPENROUTER_IMAGE_MODEL_SPECS: Readonly<Record<string, OpenRouterImageModelSpec>> = {
  // First on purpose: the generateImage tool and the chat image picker fall
  // back to a provider's first catalog entry, and this is the default (DEFAULT_IMAGE_MODEL).
  // Added 2026-10-14 from /api/v1/images/models/<id>/endpoints.
  'gemini-nano-banana-2.1': {
    openRouterId: 'google/gemini-nano-banana-2.1',
    displayName: 'Nano Banana 2.1 (via OpenRouter)',
    costPerImage: 0.0336,
    pricingNote: '1120 output tokens at $30/M for 1K; 2K and 4K use more tokens; no 512',
    maxReferenceImages: 14,
    resolutions: ['1K', '2K', '4K'],
    aspectRatios: ALL_ASPECT_RATIOS,
    contextWindow: 65536,
    lastUpdated: '2026-10-14'
  },
  // Live /images/models/.../endpoints on 2026-12-08: no 8K or advanced options yet.
  'gemini-nano-banana-3': {
    openRouterId: 'google/gemini-nano-banana-3',
    displayName: 'Nano Banana 3 (via OpenRouter)',
    costPerImage: 0.0336,
    pricingNote: '1120 output image tokens at $30/M for 1K; 2K and 4K use more tokens',
    maxReferenceImages: 14,
    resolutions: ['1K', '2K', '4K'],
    aspectRatios: ALL_ASPECT_RATIOS,
    contextWindow: 131072,
    lastUpdated: '2026-12-08'
  },
  'gemini-3.1-flash-image': {
    openRouterId: 'google/gemini-3.1-flash-image',
    displayName: 'Nano Banana 2 (via OpenRouter)',
    costPerImage: 0.067,
    pricingNote: '1120 output tokens at $60/M for 1K or 2K; 4K is double',
    maxReferenceImages: 14,
    resolutions: ['512', '1K', '2K', '4K'],
    aspectRatios: ALL_ASPECT_RATIOS,
    contextWindow: 65536,
    lastUpdated: '2026-09-02'
  },
  'gpt-5.4-image-2': {
    openRouterId: 'openai/gpt-5.4-image-2',
    displayName: 'GPT-5.4 Image 2 (via OpenRouter)',
    costPerImage: 0.125,
    pricingNote: '4160 output tokens at $30/M at the default high quality',
    maxReferenceImages: 16,
    resolutions: null,
    aspectRatios: CORE_ASPECT_RATIOS,
    contextWindow: 272000,
    lastUpdated: '2026-09-02'
  },
  'flux-2-pro': {
    openRouterId: 'black-forest-labs/flux.2-pro',
    displayName: 'FLUX.2 Pro (via OpenRouter)',
    costPerImage: 0.03,
    pricingNote: '$0.03 per output megapixel',
    maxReferenceImages: 8,
    resolutions: null,
    aspectRatios: CORE_ASPECT_RATIOS,
    contextWindow: 4096,
    lastUpdated: '2026-09-02'
  },
  'flux-2-flex': {
    openRouterId: 'black-forest-labs/flux.2-flex',
    displayName: 'FLUX.2 Flex (via OpenRouter)',
    costPerImage: 0.06,
    pricingNote: '$0.06 per output megapixel, plus $0.06 per input megapixel',
    maxReferenceImages: 8,
    resolutions: null,
    aspectRatios: CORE_ASPECT_RATIOS,
    contextWindow: 4096,
    lastUpdated: '2026-09-02'
  },
  'flux-2-klein-4b': {
    openRouterId: 'black-forest-labs/flux.2-klein-4b',
    displayName: 'FLUX.2 Klein 4B (via OpenRouter)',
    costPerImage: 0.014,
    pricingNote: '$0.014 per output megapixel; exactly one image per request',
    maxReferenceImages: 4,
    resolutions: null,
    aspectRatios: CORE_ASPECT_RATIOS,
    contextWindow: 4096,
    lastUpdated: '2026-09-02'
  },
  'gemini-3.1-flash-lite-image': {
    openRouterId: 'google/gemini-3.1-flash-lite-image',
    displayName: 'Nano Banana 2 Lite (via OpenRouter)',
    costPerImage: 0.034,
    pricingNote: '1120 output tokens at $30/M; 1K only',
    maxReferenceImages: 14,
    resolutions: ['1K'],
    aspectRatios: ALL_ASPECT_RATIOS,
    contextWindow: 65536,
    lastUpdated: '2026-09-02'
  },
  'gemini-3-pro-image': {
    openRouterId: 'google/gemini-3-pro-image',
    displayName: 'Nano Banana Pro (via OpenRouter)',
    costPerImage: 0.134,
    pricingNote: '1120 output tokens at $120/M for 1K or 2K; 4K is double',
    maxReferenceImages: 14,
    resolutions: ['1K', '2K', '4K'],
    aspectRatios: STANDARD_ASPECT_RATIOS,
    contextWindow: 65536,
    lastUpdated: '2026-09-02'
  },
  'seedream-4.5': {
    openRouterId: 'bytedance-seed/seedream-4.5',
    displayName: 'Seedream 4.5 (via OpenRouter)',
    costPerImage: 0.04,
    pricingNote: '$0.04 per image at any resolution',
    maxReferenceImages: 14,
    // The endpoint lists 1K, but OpenRouter rejects it: the model needs at
    // least 3,686,400 output pixels, so 2K is the real minimum.
    resolutions: ['2K', '4K'],
    aspectRatios: STANDARD_ASPECT_RATIOS,
    contextWindow: 32000,
    lastUpdated: '2026-09-02'
  },
  'seedream-5-lite': {
    openRouterId: 'bytedance-seed/seedream-5-0-lite',
    displayName: 'Seedream 5.0 Lite (via OpenRouter)',
    costPerImage: 0.035,
    pricingNote: '$0.035 per image; 2K and 4K only',
    maxReferenceImages: 14,
    resolutions: ['2K', '4K'],
    aspectRatios: STANDARD_ASPECT_RATIOS,
    contextWindow: 32000,
    lastUpdated: '2026-09-02'
  },
  'gpt-image-2.5-sunburst': {
    openRouterId: 'openai/gpt-image-2.5-sunburst',
    displayName: 'GPT Image 2.5 Sunburst (via OpenRouter)',
    costPerImage: 0.0132,
    pricingNote: '$30/M output image tokens, $8/M image and $5/M text input; quality is left at auto, so a 1024x1024 image is ~439 tokens at medium and more at higher qualities',
    maxReferenceImages: 16,
    resolutions: null,
    aspectRatios: CORE_ASPECT_RATIOS,
    contextWindow: 32000,
    lastUpdated: '2026-10-14'
  },
  'gpt-image-2.5-flare': {
    openRouterId: 'openai/gpt-image-2.5-flare',
    displayName: 'GPT Image 2.5 Flare (via OpenRouter)',
    costPerImage: 0.0132,
    pricingNote: '$30/M output image tokens, $8/M image and $5/M text input; quality is left at auto, so a 1024x1024 image is ~439 tokens at medium and more at higher qualities',
    maxReferenceImages: 16,
    resolutions: null,
    aspectRatios: CORE_ASPECT_RATIOS,
    contextWindow: 32000,
    lastUpdated: '2026-10-14'
  },
  // Added 2026-11-05 from /api/v1/images/models/<id>/endpoints. The listing also
  // offers quality xhigh and max; svg and gif output and markup are not offered
  // here, only on OpenAI direct. Medium is explicit because auto picks the spend.
  'gpt-image-2.6-sunburst': {
    openRouterId: 'openai/gpt-image-2.6-sunburst',
    displayName: 'GPT Image 2.6 Sunburst (via OpenRouter)',
    costPerImage: 0.0435,
    pricingNote: '$30/M output image tokens, $8/M image and $5/M text input; a 1024x1024 medium image was 1449 tokens on OpenAI direct',
    maxReferenceImages: 16,
    resolutions: null,
    aspectRatios: CORE_ASPECT_RATIOS,
    contextWindow: 32000,
    defaultQuality: 'medium',
    features: { complexity: true },
    lastUpdated: '2026-11-05'
  },
  'gpt-image-2.6-flare': {
    openRouterId: 'openai/gpt-image-2.6-flare',
    displayName: 'GPT Image 2.6 Flare (via OpenRouter)',
    costPerImage: 0.0435,
    pricingNote: '$30/M output image tokens, $8/M image and $5/M text input; a 1024x1024 medium image was 1449 tokens on OpenAI direct',
    maxReferenceImages: 16,
    resolutions: null,
    aspectRatios: CORE_ASPECT_RATIOS,
    contextWindow: 32000,
    defaultQuality: 'medium',
    features: { complexity: true },
    lastUpdated: '2026-11-05'
  },
  'flux-3-image': {
    openRouterId: 'black-forest-labs/flux-3-image',
    displayName: 'FLUX.3 Image (via OpenRouter)',
    costPerImage: 0.048,
    // The endpoint also lists 768 and 1.5K tiers, which imageSize cannot express.
    pricingNote: 'Per image by resolution tier: 1K $0.048, 2K $0.10, 4K $0.607',
    maxReferenceImages: 10,
    resolutions: ['1K', '2K', '4K'],
    aspectRatios: STANDARD_ASPECT_RATIOS,
    contextWindow: 4096,
    lastUpdated: '2026-10-14'
  },
  // BytePlus documents a 921,600-pixel minimum for Seedream 5.0 Pro and Flash,
  // so 1K is real here, unlike Seedream 4.5 and 5.0 Lite.
  'seedream-5-pro': {
    openRouterId: 'bytedance-seed/seedream-5-0-pro',
    displayName: 'Seedream 5.0 Pro (via OpenRouter)',
    costPerImage: 0.045,
    pricingNote: '$0.045 per image, $0.09 at high resolution; $0.003 per reference image',
    maxReferenceImages: 14,
    resolutions: ['1K', '2K'],
    aspectRatios: STANDARD_ASPECT_RATIOS,
    contextWindow: 32000,
    lastUpdated: '2026-10-14'
  },
  'seedream-5-flash': {
    openRouterId: 'bytedance-seed/seedream-5-0-flash',
    displayName: 'Seedream 5.0 Flash (via OpenRouter)',
    costPerImage: 0.018,
    pricingNote: '$0.018 per image; reference images free',
    maxReferenceImages: 14,
    resolutions: ['1K', '2K'],
    aspectRatios: STANDARD_ASPECT_RATIOS,
    contextWindow: 32000,
    lastUpdated: '2026-10-14'
  },
  // Added 2026-11-05 from /api/v1/images/models/<id>/endpoints. The listings
  // publish no context length; 32000 matches the other image-only entries.
  'mai-image-2.6': {
    openRouterId: 'microsoft/mai-image-2.6',
    displayName: 'MAI-Image-2.6 (via OpenRouter)',
    costPerImage: 0.039,
    pricingNote: 'Measured 1024 output tokens at $38/M for 1024x1024; $8/M image and $5/M text input billed separately',
    maxReferenceImages: 5,
    resolutions: null,
    aspectRatios: CORE_WITHOUT_ULTRAWIDE,
    contextWindow: 32000,
    lastUpdated: '2026-11-05'
  },
  'grok-imagine-image-2.0': {
    openRouterId: 'x-ai/grok-imagine-image-2.0',
    displayName: 'Grok Imagine Image 2.0 (via OpenRouter)',
    costPerImage: 0.06,
    pricingNote: 'Per image: medium 1K $0.06, medium 2K $0.08, low 1K $0.04, low 2K $0.06; $0.01 per reference image',
    maxReferenceImages: 3,
    resolutions: ['1K', '2K'],
    aspectRatios: CORE_WITHOUT_ULTRAWIDE,
    contextWindow: 32000,
    lastUpdated: '2026-11-05'
  },
  'qwen-image-3': {
    openRouterId: 'qwen/qwen-image-3',
    displayName: 'Qwen Image 3 (via OpenRouter)',
    costPerImage: 0.03,
    pricingNote: '$0.03 per image at 1K or 2K; $0.003 per reference image',
    maxReferenceImages: 3,
    resolutions: ['1K', '2K'],
    // The listing's 1:1, 2:3, 3:2, 3:4, 4:3, 4:5, 5:4, 9:16, 16:9, 1:4 and 4:1,
    // which is every ratio except 21:9 and the 1:8 and 8:1 extremes.
    aspectRatios: ALL_ASPECT_RATIOS.filter(ratio => !['21:9', '1:8', '8:1'].includes(ratio)),
    contextWindow: 32000,
    lastUpdated: '2026-11-05'
  },
  // Verified against each /images/models/<id>/endpoints on 2026-12-08.
  'flux-3.1-image': {
    openRouterId: 'black-forest-labs/flux-3-1-image',
    displayName: 'FLUX 3.1 Image (via OpenRouter)',
    costPerImage: 0.015,
    pricingNote: 'High 1K $0.015; low 1K $0.0075. Flat price varies by quality and resolution, up to high 4K $0.14',
    maxReferenceImages: 10,
    resolutions: ['1K', '1.5K', '2K', '2.5K', '3.5K', '4K'],
    aspectRatios: STANDARD_ASPECT_RATIOS,
    contextWindow: 47000,
    defaultQuality: 'high',
    features: { quality: true },
    lastUpdated: '2026-12-08'
  },
  'seedream-5.5': {
    openRouterId: 'bytedance-seed/seedream-5-5',
    displayName: 'Seedream 5.5 (via OpenRouter)',
    costPerImage: 0.02,
    pricingNote: '$0.02 base output, $0.035 high resolution; $0.008 per reference image',
    maxReferenceImages: 10,
    resolutions: ['1K', '1.5K', '2K'],
    aspectRatios: STANDARD_ASPECT_RATIOS,
    contextWindow: 32000,
    backgroundModes: ['auto', 'opaque', 'transparent'],
    features: { background: true },
    lastUpdated: '2026-12-08'
  },
  'mai-image-2.7': {
    openRouterId: 'microsoft/mai-image-2.7',
    displayName: 'MAI-Image 2.7 (via OpenRouter)',
    costPerImage: 0.034816,
    pricingNote: '$34/M output image tokens, $5/M text input, $8/M image input; measured 1024 output image tokens for 1024x1024, plus input',
    maxReferenceImages: 5,
    resolutions: null,
    aspectRatios: CORE_WITHOUT_ULTRAWIDE,
    contextWindow: 32000,
    backgroundModes: ['opaque', 'transparent'],
    features: { background: true },
    lastUpdated: '2026-12-08'
  },
  'mai-image-2.7-flash': {
    openRouterId: 'microsoft/mai-image-2.7-flash',
    displayName: 'MAI-Image 2.7 Flash (via OpenRouter)',
    costPerImage: 0.01024,
    pricingNote: '$10/M output image tokens, $1.75/M text input, $2.5/M image input; measured 1024 output image tokens for 1024x1024, plus input',
    maxReferenceImages: 5,
    resolutions: null,
    aspectRatios: CORE_WITHOUT_ULTRAWIDE,
    contextWindow: 32000,
    backgroundModes: ['opaque', 'transparent'],
    features: { background: true },
    lastUpdated: '2026-12-08'
  },
};
