/**
 * Google Gemini Image Generation Adapter
 *
 * Nano Banana family through the Gemini generateContent REST API with
 * responseModalities ['TEXT', 'IMAGE'] and generationConfig.imageConfig.
 *
 * Model facts (ids, sizes, reference limits, prices) come from
 * https://ai.google.dev/gemini-api/docs/image-generation and
 * https://ai.google.dev/gemini-api/docs/pricing, checked against a live call.
 * The imageSize enum spans "512" through "8K": Google accepts "512px"
 * without complaint and then renders and bills a 1K image, so the internal
 * '512px' value is mapped before sending.
 */

import { TFile, Vault } from 'obsidian';
import { BaseImageAdapter } from '../BaseImageAdapter';
import {
  ImageGenerationParams,
  ImageGenerationResponse,
  ImageValidationResult,
  ImageModel,
  ImageUsage,
  AspectRatio,
  NanoBananaImageSize,
  ImageModelFeatures
} from '../../types/ImageTypes';
import {
  ProviderConfig,
  ProviderCapabilities,
  ModelInfo,
  CostDetails,
  GenerateOptions,
  StreamChunk
} from '../types';
import { readImageDimensions, readSvgDimensions, sniffImageFormat } from '../shared/imageDimensions';
import { DEFAULT_IMAGE_MODEL } from '../../types/ImageTypes';

import { resolveVaultPath } from '../../../../core/vaultPath';
import { GEMINI_IMAGE_MODEL_SPECS, GeminiImageModelSpec, GeminiImageSize } from './GeminiImageModels';
export { GEMINI_IMAGE_MODEL_SPECS } from './GeminiImageModels';
import { ImageInteractionResponse, imageInteractionContent } from './GeminiImageInteractions';
import { loadMaskPair, preserveUnmaskedPixels } from '../shared/maskedPng';
type OutputFormat = 'png' | 'jpeg' | 'webp' | 'svg';

// Type definitions for Google GenAI response structure
interface InlineData {
  mimeType: string;
  data: string;
}

interface ResponseContentPart {
  inlineData?: InlineData;
  text?: string;
  thought?: boolean;
}

interface Content {
  parts?: ResponseContentPart[];
}

interface Candidate {
  content?: Content;
}

interface GenerateContentResponseType {
  candidates?: Candidate[];
  modelVersion?: string;
  usageMetadata?: {
    promptTokenCount?: number;
    candidatesTokenCount?: number;
    totalTokenCount?: number;
    thoughtsTokenCount?: number;
    candidatesTokensDetails?: Array<{ modality?: string; tokenCount?: number }>;
  };
}

interface RequestInlineData {
  mime_type: string;
  data: string;
}

interface RequestPart {
  inline_data?: RequestInlineData;
  text?: string;
}

interface RequestContent {
  parts: RequestPart[];
}

interface GenerationConfig {
  responseModalities: string[];
  thinkingConfig?: { thinkingLevel: string };
  imageConfig?: {
    aspectRatio?: string;
    imageSize?: GeminiImageSize;
    background?: string;
    task?: 'UPSCALE' | 'SVG_LAYERING';
  };
}

const IMAGE_SIZE_TO_GEMINI: Partial<Record<NanoBananaImageSize, GeminiImageSize>> = {
  '512px': '512',
  '1K': '1K',
  '2K': '2K',
  '4K': '4K',
  '8K': '8K'
};

// Typical pixel dimensions per aspect ratio at 1K. Used only when the image
// header cannot be read — the real dimensions come from the bytes.
const ASPECT_RATIO_TO_DIMENSIONS: Record<string, [number, number]> = {
  '1:1': [1024, 1024],
  '2:3': [832, 1248],
  '3:2': [1248, 832],
  '3:4': [864, 1184],
  '4:3': [1184, 864],
  '4:5': [896, 1152],
  '5:4': [1152, 896],
  '9:16': [768, 1344],
  '16:9': [1344, 768],
  '21:9': [1536, 672],
  '1:4': [256, 1024],
  '4:1': [1024, 256],
  '1:8': [128, 1024],
  '8:1': [1024, 128]
};

export class GeminiImageAdapter extends BaseImageAdapter {

  // Image adapters don't support streaming in the same way as text
  async* generateStreamAsync(_prompt: string, _options?: GenerateOptions): AsyncGenerator<StreamChunk, void, unknown> {
    await Promise.resolve();
    yield* [] as StreamChunk[];
    throw new Error('Image generation does not support streaming');
  }

  readonly name = 'gemini-image';
  readonly baseUrl = 'https://generativelanguage.googleapis.com/v1beta';

  private readonly modelSpecs = GEMINI_IMAGE_MODEL_SPECS;

  readonly supportedModels: ImageModel[] = Object.keys(this.modelSpecs) as ImageModel[];
  readonly supportedSizes: string[] = ['1024x1024', '1536x1024', '1024x1536', '1792x1024', '1024x1792'];
  readonly supportedFormats: string[] = ['png', 'jpeg', 'webp', 'svg'];

  private vault: Vault | null = null;
  private readonly defaultModel = DEFAULT_IMAGE_MODEL;

  constructor(config?: ProviderConfig & { vault?: Vault }) {
    const apiKey = config?.apiKey || '';
    super(apiKey, DEFAULT_IMAGE_MODEL, config?.baseUrl);

    if (config?.vault) {
      this.vault = config.vault;
    }

    this.initializeCache();
  }

  /**
   * Set vault for reading reference images
   */
  setVault(vault: Vault): void {
    this.vault = vault;
  }

  /**
   * Generate one image through models/<id>:generateContent.
   */
  async generateImage(params: ImageGenerationParams): Promise<ImageGenerationResponse> {
    try {
      this.validateConfiguration();
      const validation = this.validateImageParams(params);
      if (!validation.isValid) throw new Error(validation.errors.join(', '));

      const model = params.model || this.defaultModel;
      const spec = this.modelSpecs[model];
      if (!spec) {
        throw new Error(`Unknown Gemini image model: ${model}. Supported models: ${this.supportedModels.join(', ')}`);
      }

      if (params.maskImage || params.imageTask === 'decompose') {
        return await this.generateInteractionImage(params, model, spec);
      }

      // Raw REST requests use contents[].parts[] rather than a flat contents[] array.
      const parts: RequestPart[] = params.imageTask === 'upscale' ? [] : [{ text: params.prompt }];

      if (params.referenceImages && params.referenceImages.length > 0) {
        parts.push(...await this.loadReferenceImages(params.referenceImages));
      }

      const generationConfig: GenerationConfig = {
        responseModalities: params.imageTask === 'upscale' ? ['IMAGE'] : ['TEXT', 'IMAGE']
      };

      const imageConfig: GenerationConfig['imageConfig'] = {};
      if (params.aspectRatio) {
        imageConfig.aspectRatio = params.aspectRatio;
      }
      // The wire value for '512px' is '512' — the '512px' spelling is
      // silently rendered at 1K.
      if (params.imageSize) {
        imageConfig.imageSize = IMAGE_SIZE_TO_GEMINI[params.imageSize];
      }
      if (params.background) imageConfig.background = params.background.toUpperCase();
      if (params.imageTask === 'upscale') imageConfig.task = 'UPSCALE';
      if (params.outputFormat === 'svg') imageConfig.task = 'SVG_LAYERING';
      if (params.complexity && spec.features?.complexity && params.imageTask !== 'upscale') {
        generationConfig.thinkingConfig = { thinkingLevel: params.complexity === 'low' ? 'MINIMAL' : params.complexity.toUpperCase() };
      }
      if (Object.keys(imageConfig).length > 0) {
        generationConfig.imageConfig = imageConfig;
      }

      // Retries cover 408/409/429/5xx only; a 4xx rejection is final.
      const result = await this.request<GenerateContentResponseType>({
        url: `${this.baseUrl}/models/${encodeURIComponent(model)}:generateContent`,
        operation: 'image generation',
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': this.apiKey
        },
        body: JSON.stringify({
          contents: [{ parts }] satisfies RequestContent[],
          generationConfig
        }),
        timeoutMs: this.getGenerationTimeoutMs(params),
        retries: 2
      });

      this.assertOk(result, `Google image generation failed: HTTP ${result.status}`);

      if (!result.json) {
        throw new Error('No response returned from Google image generation');
      }

      return this.buildImageResponse(result.json, params, model, spec);
    } catch (error) {
      this.handleImageError(error, 'image generation', params);
    }
  }

  /**
   * Load reference images from vault and convert to base64
   */
  private async loadReferenceImages(paths: string[]): Promise<RequestPart[]> {
    if (!this.vault) {
      throw new Error('Vault not configured - cannot load reference images');
    }

    const parts: RequestPart[] = [];

    for (const path of paths) {
      try {
        const file = this.vault.getAbstractFileByPath(resolveVaultPath(path));
        if (!file) {
          throw new Error(`Reference image not found: ${path}`);
        }

        // Type guard: ensure file is a TFile (not a TFolder)
        if (!(file instanceof TFile)) {
          throw new Error(`Reference path is not a file: ${path}`);
        }

        const arrayBuffer = await this.vault.readBinary(file);
        const base64 = Buffer.from(arrayBuffer).toString('base64');
        const mimeType = this.getMimeType(path);

        parts.push({
          inline_data: {
            mime_type: mimeType,
            data: base64
          }
        });
      } catch (error) {
        throw new Error(`Failed to load reference image ${path}: ${error instanceof Error ? error.message : 'Unknown error'}`);
      }
    }

    return parts;
  }

  private async generateInteractionImage(params: ImageGenerationParams, model: string, spec: GeminiImageModelSpec): Promise<ImageGenerationResponse> {
    const references = await this.loadReferenceImages(params.referenceImages ?? []);
    const base = references[0]?.inline_data;
    if (!base) throw new Error('A reference image is required');
    let maskPair: Awaited<ReturnType<typeof loadMaskPair>> | undefined;
    const input: Array<{ type: string; mime_type?: string; data?: string; text?: string; annotations?: Array<{ type: string; reference_type: string }> }> = [
      { type: 'image', mime_type: base.mime_type, data: base.data }
    ];
    if (params.maskImage) {
      const mask = (await this.loadReferenceImages([params.maskImage]))[0]?.inline_data;
      if (!mask) throw new Error('Missing mask image data');
      maskPair = await loadMaskPair(Buffer.from(base.data, 'base64'), Buffer.from(mask.data, 'base64'));
      input[0].annotations = [{ type: 'image_metadata', reference_type: 'base_image' }];
      input.push({ type: 'image', mime_type: 'image/png', data: mask.data, annotations: [{ type: 'image_metadata', reference_type: 'mask' }] });
    }
    const layered = params.imageTask === 'decompose';
    input.push({ type: 'text', text: layered
      ? 'Decompose the reference into ' + (params.layerCount ?? 3) + ' separate full-canvas registered PNG layers, background first, followed by transparent foreground layers. Keep exact original pixel coordinates and scale; do not crop or recenter. Return each layer as a separate image. Layer instructions: ' + params.prompt
      : params.prompt });
    const result = await this.request<ImageInteractionResponse>({
      url: this.baseUrl + '/interactions', method: 'POST', operation: 'image generation',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': this.apiKey, 'Api-Revision': '2026-05-20' },
      body: JSON.stringify({ model, input, response_modalities: ['text', 'image'],
        generation_config: { thinking_level: params.complexity === 'low' ? 'minimal' : params.complexity ?? (layered ? 'high' : 'medium') },
        response_format: { type: 'image', mime_type: 'image/png', image_size: params.imageSize ?? '1K', ...(params.aspectRatio ? { aspect_ratio: params.aspectRatio } : {}) } }),
      timeoutMs: this.getGenerationTimeoutMs(params), retries: 2
    });
    this.assertOk(result, 'Google image interaction failed: HTTP ' + result.status);
    if (!result.json) throw new Error('No response returned from Google');
    const content = imageInteractionContent(result.json);
    const parts = content.candidates[0].content.parts;
    if (!layered && parts.length !== 1) throw new Error('Google returned multiple images for a masked edit');
    const response = this.buildImageResponse(content, params, model, spec);
    if (maskPair) response.imageData = await preserveUnmaskedPixels(maskPair, response.imageData);
    if (layered) {
      if (parts.length < 3 || parts.length > 6) throw new Error('Expected 3 to 6 raster layers, received ' + parts.length);
      const images = parts.map(part => this.buildImageResponse({ candidates: [{ content: { parts: [part] } }] }, params, model, spec));
      if (images.some(image => image.format !== 'png' || image.dimensions.width !== response.dimensions.width || image.dimensions.height !== response.dimensions.height)) throw new Error('Google returned inconsistent layer canvases or formats');
      response.additionalImages = images.slice(1);
      response.metadata.layerCount = images.length;
      if (response.usage) response.usage.imagesGenerated = images.length;
    }
    return response;
  }

  /**
   * Get MIME type from file extension
   */
  private getMimeType(path: string): string {
    const ext = path.toLowerCase().split('.').pop() || '';
    const mimeTypes: Record<string, string> = {
      'png': 'image/png',
      'jpg': 'image/jpeg',
      'jpeg': 'image/jpeg',
      'gif': 'image/gif',
      'webp': 'image/webp',
      'bmp': 'image/bmp'
    };
    return mimeTypes[ext] || 'image/png';
  }

  protected getImageModelFeatures(model: string): ImageModelFeatures {
    return this.modelSpecs[model]?.features ?? {};
  }

  protected getGenerationTimeoutMs(params: ImageGenerationParams): number {
    return params.outputFormat === 'svg' || params.imageSize === '8K' || params.maskImage || params.imageTask === 'decompose' ? 300_000 : 120_000;
  }

  protected getModelAspectRatios(model: string): readonly string[] | null {
    return this.modelSpecs[model]?.aspectRatios ?? null;
  }

  /**
   * Validate Nano Banana-specific image generation parameters
   */
  validateImageParams(params: ImageGenerationParams): ImageValidationResult {
    const baseValidation = this.validateCommonParams(params);
    if (!baseValidation.isValid) {
      return baseValidation;
    }

    const errors: string[] = [...baseValidation.errors];
    const warnings: string[] = [...(baseValidation.warnings || [])];
    const adjustedParams: Partial<ImageGenerationParams> = {};

    const model = params.model || this.defaultModel;
    const spec = this.modelSpecs[model];
    if (!spec) {
      errors.push(`Invalid model. Supported models: ${this.supportedModels.join(', ')}`);
      return { isValid: false, errors, warnings, adjustedParams };
    }

    if (params.imageSize) {
      const wireValue = IMAGE_SIZE_TO_GEMINI[params.imageSize];
      if (!wireValue) {
        errors.push('imageSize must be "512px", "1K", "2K", "4K", or "8K"');
      } else if (!spec.imageSizes.includes(wireValue)) {
        const supported = spec.imageSizes.map(s => (s === '512' ? '512px' : s)).join(', ');
        errors.push(`imageSize ${params.imageSize} is not available for ${model}. Supported: ${supported}`);
      }
    }

    if (params.referenceImages && params.referenceImages.length > 0) {
      if (params.referenceImages.length > spec.maxReferenceImages) {
        errors.push(`Too many reference images. ${model} supports max ${spec.maxReferenceImages} reference images`);
      }

      const validExtensions = ['.png', '.jpg', '.jpeg', '.gif', '.webp', '.bmp'];
      for (const path of params.referenceImages) {
        const ext = '.' + (path.toLowerCase().split('.').pop() || '');
        if (!validExtensions.includes(ext)) {
          errors.push(`Invalid reference image format: ${path}. Supported formats: ${validExtensions.join(', ')}`);
        }
      }
    }

    if (!params.model) {
      adjustedParams.model = this.defaultModel;
    }

    return {
      isValid: errors.length === 0,
      errors,
      warnings,
      adjustedParams
    };
  }

  /**
   * Get Nano Banana capabilities
   */
  getImageCapabilities(): ProviderCapabilities {
    return {
      supportsStreaming: false,
      supportsJSON: false,
      supportsImages: true, // Supports reference images
      supportsFunctions: false,
      supportsThinking: false,
      supportsImageGeneration: true,
      maxContextWindow: 32000,
      supportedFeatures: [
        'text_to_image',
        'image_to_image',
        'multi_reference_images',
        'aspect_ratio_control',
        'high_quality_output',
        'enhanced_text_rendering',
        '4k_resolution'
      ]
    };
  }

  /**
   * Get supported aspect ratios
   */
  getSupportedAspectRatios(): AspectRatio[] {
    return [
      AspectRatio.SQUARE,
      AspectRatio.PORTRAIT_2_3,
      AspectRatio.LANDSCAPE_3_2,
      AspectRatio.PORTRAIT_3_4,
      AspectRatio.LANDSCAPE_4_3,
      AspectRatio.PORTRAIT_4_5,
      AspectRatio.LANDSCAPE_5_4,
      AspectRatio.PORTRAIT_9_16,
      AspectRatio.LANDSCAPE_16_9,
      AspectRatio.ULTRAWIDE_21_9,
      AspectRatio.NARROW_1_4,
      AspectRatio.WIDE_4_1,
      AspectRatio.ULTRA_NARROW_1_8,
      AspectRatio.ULTRA_WIDE_8_1
    ];
  }

  /**
   * Get supported image sizes
   */
  getSupportedImageSizes(): string[] {
    return [...this.supportedSizes];
  }

  /**
   * List price for one 1K image. The actual charge is computed from the
   * response's token counts and recorded as `metadata.reportedCostUsd`.
   */
  getImageModelPricing(model: string = DEFAULT_IMAGE_MODEL): Promise<CostDetails> {
    const basePrice = this.modelSpecs[model]?.costPerImage ?? 0.039;

    return Promise.resolve({
      inputCost: 0,
      outputCost: basePrice,
      totalCost: basePrice,
      currency: 'USD',
      rateInputPerMillion: 0,
      rateOutputPerMillion: basePrice * 1_000_000
    });
  }

  /**
   * List available Nano Banana image models
   */
  listModels(): Promise<ModelInfo[]> {
    return Promise.resolve(
      Object.entries(this.modelSpecs).map(([id, spec]) => ({
        id,
        name: spec.displayName,
        contextWindow: spec.contextWindow,
        maxOutputTokens: 0,
        supportsJSON: false,
        supportsImages: true,
        supportsFunctions: false,
        supportsStreaming: false,
        supportsThinking: !!spec.features?.complexity,
        supportsImageGeneration: true,
        pricing: {
          inputPerMillion: 0,
          outputPerMillion: 0,
          imageGeneration: spec.costPerImage,
          currency: 'USD',
          lastUpdated: spec.lastUpdated
        }
      }))
    );
  }

  // Private helper methods

  private buildImageResponse(
    response: GenerateContentResponseType,
    params: ImageGenerationParams,
    model: string,
    spec: GeminiImageModelSpec
  ): ImageGenerationResponse {
    if (!response.candidates || response.candidates.length === 0) {
      throw new Error('No response candidates received from Google');
    }

    const candidate = response.candidates[0];
    if (!candidate.content || !candidate.content.parts) {
      throw new Error('No content parts in Google response');
    }

    const expectedMime = params.outputFormat === 'svg' ? 'image/svg+xml' : undefined;
    const imagePart = candidate.content.parts.find((part: ResponseContentPart) =>
      !part.thought && part.inlineData && (expectedMime ? part.inlineData.mimeType === expectedMime : part.inlineData.mimeType !== 'image/svg+xml'));
    if (!imagePart || !imagePart.inlineData) {
      throw new Error('No image data found in Google response');
    }

    const buffer = Buffer.from(imagePart.inlineData.data, 'base64');
    const format = this.resolveFormat(imagePart.inlineData.mimeType, buffer);

    const aspectRatio: AspectRatio = params.aspectRatio || AspectRatio.SQUARE;
    const preview = candidate.content.parts.find(part => !part.thought && part.inlineData && part.inlineData.mimeType !== 'image/svg+xml');
    const dimensions = readImageDimensions(buffer) || (format === 'svg' ? readSvgDimensions(buffer) : null) || (preview?.inlineData && readImageDimensions(Buffer.from(preview.inlineData.data, 'base64'))) || this.dimensionsForAspectRatio(aspectRatio);

    const usage: ImageUsage = this.buildImageUsage(1, `${dimensions.width}x${dimensions.height}`, model);

    const imageTokens = response.usageMetadata?.candidatesTokensDetails
      ?.find(detail => detail.modality === 'IMAGE')?.tokenCount;
    const billedImageTokens = imageTokens ?? (params.outputFormat === 'svg' && spec.textTokenPricePerMillion && response.usageMetadata?.candidatesTokenCount !== undefined ? 0 : undefined);
    const reportedCostUsd = billedImageTokens !== undefined
      ? (billedImageTokens * spec.imageTokenPricePerMillion +
        (response.usageMetadata?.promptTokenCount ?? 0) * (spec.inputTokenPricePerMillion ?? 0) +
        (Math.max(0, (response.usageMetadata?.candidatesTokenCount ?? billedImageTokens) - billedImageTokens) +
          (response.usageMetadata?.thoughtsTokenCount ?? 0)) * (spec.textTokenPricePerMillion ?? 0)) / 1_000_000
      : undefined;

    return {
      imageData: buffer,
      format,
      dimensions,
      metadata: {
        aspectRatio,
        imageSize: params.imageSize,
        background: params.background,
        imageTask: params.imageTask,
        model,
        modelVersion: response.modelVersion,
        provider: this.name,
        generatedAt: new Date().toISOString(),
        originalPrompt: params.prompt,
        referenceImagesCount: params.referenceImages?.length || 0,
        mimeType: imagePart.inlineData.mimeType,
        imageTokens,
        reportedCostUsd,
        synthidWatermarking: true // Nano Banana adds SynthID watermarking
      },
      usage
    };
  }

  private resolveFormat(mimeType: string | undefined, buffer: Buffer): OutputFormat {
    if (mimeType === 'image/svg+xml') return 'svg';
    const fromMime = mimeType?.toLowerCase().split('/')[1];
    if (fromMime === 'png' || fromMime === 'jpeg' || fromMime === 'webp') {
      return fromMime;
    }
    if (fromMime === 'jpg') {
      return 'jpeg';
    }
    return sniffImageFormat(buffer) || 'png';
  }

  private dimensionsForAspectRatio(aspectRatio: string): { width: number; height: number } {
    const [width, height] = ASPECT_RATIO_TO_DIMENSIONS[aspectRatio] || [1024, 1024];
    return { width, height };
  }
}
