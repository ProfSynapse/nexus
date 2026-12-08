/** Google image catalog. Sources: Gemini model pages and pricing, verified 2026-12-08. */
import { ALL_ASPECT_RATIOS, STANDARD_ASPECT_RATIOS, ImageModelFeatures } from '../../types/ImageTypes';
export type GeminiImageSize = '512' | '1K' | '2K' | '4K' | '8K';

export interface GeminiImageModelSpec {
  displayName: string;
  /** USD for one 1K image (1120 output image tokens). */
  costPerImage: number;
  pricingNote: string;
  imageTokenPricePerMillion: number;
  inputTokenPricePerMillion?: number;
  textTokenPricePerMillion?: number;
  maxReferenceImages: number;
  /** imageConfig.imageSize values the model accepts. */
  imageSizes: GeminiImageSize[];
  aspectRatios: readonly string[];
  contextWindow: number;
  lastUpdated: string;
  features?: ImageModelFeatures;
}

export const GEMINI_IMAGE_MODEL_SPECS: Readonly<Record<string, GeminiImageModelSpec>> = {
  // First on purpose: the generateImage tool and the chat image picker fall
  // back to a provider's first catalog entry, and this is the default (DEFAULT_IMAGE_MODEL).
  // GA 2026-10-06; Google's recommended successor to gemini-3.1-flash-image.
  // Half the image-token price of Nano Banana 2 and no 512 size. The Gemini
  // docs now show only Interactions API samples; the model page lists Batch
  // API support, which is a generateContent-only feature.
  // https://ai.google.dev/gemini-api/docs/models/gemini-nano-banana-2.1
  'gemini-nano-banana-2.1': {
    displayName: 'Nano Banana 2.1',
    costPerImage: 0.0336,
    pricingNote: '1120 image tokens at $30/M for 1K; 2K is $0.0504 (1680 tokens), 4K $0.113 (3780 tokens)',
    imageTokenPricePerMillion: 30,
    maxReferenceImages: 14,
    imageSizes: ['1K', '2K', '4K'],
    aspectRatios: ALL_ASPECT_RATIOS,
    contextWindow: 131072,
    lastUpdated: '2026-10-14'
  },
  // Google model page + keyed generateContent listing verified 2026-12-08.
  'gemini-nano-banana-3': {
    displayName: 'Nano Banana 3',
    inputTokenPricePerMillion: 1.5,
    textTokenPricePerMillion: 7.5,
    costPerImage: 0.0336,
    pricingNote: '1120 image tokens at $30/M for 1K; 2K $0.0504, 4K $0.1134, 8K $0.3402; text/thinking and input billed separately',
    imageTokenPricePerMillion: 30,
    maxReferenceImages: 14,
    imageSizes: ['1K', '2K', '4K', '8K'],
    aspectRatios: ALL_ASPECT_RATIOS,
    contextWindow: 131072,
    lastUpdated: '2026-12-08',
    features: { complexity: true, svg: true, background: true, upscale: true, mask: true, layers: true }
  },
  'gemini-3.1-flash-lite-image': {
    displayName: 'Nano Banana 2 Lite',
    costPerImage: 0.0336,
    pricingNote: '1120 image tokens at $30/M; 1K only',
    imageTokenPricePerMillion: 30,
    maxReferenceImages: 14,
    imageSizes: ['1K'],
    aspectRatios: ALL_ASPECT_RATIOS,
    contextWindow: 65536,
    lastUpdated: '2026-09-02'
  },
  'gemini-3.1-flash-image': {
    displayName: 'Nano Banana 2',
    costPerImage: 0.067,
    pricingNote: '1120 image tokens at $60/M for 1K; 512 is $0.045, 2K $0.101, 4K $0.151',
    imageTokenPricePerMillion: 60,
    maxReferenceImages: 14,
    imageSizes: ['512', '1K', '2K', '4K'],
    aspectRatios: ALL_ASPECT_RATIOS,
    contextWindow: 65536,
    lastUpdated: '2026-09-02'
  },
  'gemini-3-pro-image': {
    displayName: 'Nano Banana Pro',
    costPerImage: 0.134,
    pricingNote: '1120 image tokens at $120/M for 1K or 2K; 4K is $0.24',
    imageTokenPricePerMillion: 120,
    maxReferenceImages: 14,
    imageSizes: ['1K', '2K', '4K'],
    // Rejects 1:4, 4:1, 1:8 and 8:1 with a 400 (live, 2026-11-05).
    aspectRatios: STANDARD_ASPECT_RATIOS,
    contextWindow: 131072,
    lastUpdated: '2026-09-02'
  },
};

