/**
 * OpenRouter Image Generation Adapter
 *
 * Speaks OpenRouter's dedicated Image API (POST /api/v1/images), the only
 * transport that serves every image model on the platform. The older
 * chat-completions route (`modalities: ['image', 'text']`) still works for
 * Google and OpenAI text+image models but returns 404 for image-only models
 * such as FLUX, and OpenRouter adds new image models to the Image API only.
 *
 * Catalog: https://openrouter.ai/api/v1/images/models
 * Per-model parameters and pricing: /api/v1/images/models/<id>/endpoints
 */

import { Vault } from 'obsidian';
import { BaseImageAdapter } from '../BaseImageAdapter';
import {
  ImageGenerationParams,
  ImageGenerationResponse,
  ImageValidationResult,
  ImageModel,
  ImageModelFeatures,
  ImageUsage,
  ImageCostDetails,
  AspectRatio,
  NanoBananaImageSize
} from '../../types/ImageTypes';
import {
  ProviderConfig,
  ProviderCapabilities,
  ModelInfo,
  CostDetails,
  GenerateOptions,
  StreamChunk
} from '../types';
import { BRAND_NAME } from '../../../../constants/branding';
import { readImageDimensions, sniffImageFormat } from '../shared/imageDimensions';
import { DEFAULT_IMAGE_MODEL } from '../../types/ImageTypes';

import { OPENROUTER_IMAGE_MODEL_SPECS, type OpenRouterImageModelSpec, type OpenRouterResolution } from './OpenRouterImageModels';
export { OPENROUTER_IMAGE_MODEL_SPECS } from './OpenRouterImageModels';

type OutputFormat = 'png' | 'jpeg' | 'webp';

interface OpenRouterImageReference {
  type: 'image_url';
  image_url: { url: string };
}

interface OpenRouterImagesRequestBody {
  model: string;
  prompt: string;
  aspect_ratio?: AspectRatio;
  resolution?: OpenRouterResolution;
  input_references?: OpenRouterImageReference[];
  quality?: 'low' | 'medium' | 'high';
  background?: 'auto' | 'opaque' | 'transparent';
  /** Provider passthrough, keyed by provider slug. See the endpoint's allowed_passthrough_parameters. */
  provider?: { options: { openai: { complexity: string } } };
}

interface OpenRouterImagesResponse {
  created?: number;
  data?: Array<{
    b64_json?: string;
    media_type?: string;
  }>;
  usage?: {
    prompt_tokens?: number;
    completion_tokens?: number;
    total_tokens?: number;
    cost?: number;
    completion_tokens_details?: {
      image_tokens?: number;
    };
  };
}

const IMAGE_SIZE_TO_RESOLUTION: Record<NanoBananaImageSize, OpenRouterResolution> = {
  '512px': '512',
  '1K': '1K',
  '1.5K': '1.5K',
  '2K': '2K',
  '2.5K': '2.5K',
  '3.5K': '3.5K',
  '4K': '4K',
  '8K': '8K'
};

const MEDIA_TYPE_TO_FORMAT: Record<string, OutputFormat> = {
  'image/png': 'png',
  'image/jpeg': 'jpeg',
  'image/jpg': 'jpeg',
  'image/webp': 'webp'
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


export class OpenRouterImageAdapter extends BaseImageAdapter {

  async* generateStreamAsync(_prompt: string, _options?: GenerateOptions): AsyncGenerator<StreamChunk, void, unknown> {
    await Promise.resolve();
    yield* [] as StreamChunk[];
    throw new Error('Image generation does not support streaming');
  }

  readonly name = 'openrouter-image';
  readonly baseUrl = 'https://openrouter.ai/api/v1';

  private readonly modelSpecs = OPENROUTER_IMAGE_MODEL_SPECS;

  readonly supportedModels: ImageModel[] = Object.keys(this.modelSpecs) as ImageModel[];
  readonly supportedSizes: string[] = ['1024x1024', '1536x1024', '1024x1536', '1792x1024', '1024x1792'];
  readonly supportedFormats: string[] = ['png', 'jpeg', 'webp'];

  private vault: Vault | null = null;
  private httpReferer: string;
  private xTitle: string;

  private readonly defaultModel = DEFAULT_IMAGE_MODEL;

  constructor(config?: ProviderConfig & { vault?: Vault; httpReferer?: string; xTitle?: string }) {
    const apiKey = config?.apiKey || '';
    super(apiKey, DEFAULT_IMAGE_MODEL, config?.baseUrl);

    if (config?.vault) {
      this.vault = config.vault;
    }

    this.httpReferer = config?.httpReferer?.trim() || 'https://synapticlabs.ai';
    this.xTitle = config?.xTitle?.trim() || BRAND_NAME;

    this.initializeCache();
  }

  /**
   * Set vault for reading reference images
   */
  setVault(vault: Vault): void {
    this.vault = vault;
  }

  protected getImageModelFeatures(model: string): ImageModelFeatures {
    return this.modelSpecs[model]?.features ?? {};
  }

  protected getModelAspectRatios(model: string): readonly string[] | null {
    return this.modelSpecs[model]?.aspectRatios ?? null;
  }

  /**
   * Generate one image through POST /api/v1/images.
   */
  async generateImage(params: ImageGenerationParams): Promise<ImageGenerationResponse> {
    try {
      this.validateConfiguration();

      const model = params.model || this.defaultModel;
      const spec = this.modelSpecs[model];
      if (!spec) {
        throw new Error(`Unknown OpenRouter image model: ${model}. Supported models: ${this.supportedModels.join(', ')}`);
      }

      const requestBody: OpenRouterImagesRequestBody = {
        model: spec.openRouterId,
        prompt: params.prompt
      };

      if (params.aspectRatio) {
        requestBody.aspect_ratio = params.aspectRatio;
      }

      // Only endpoints that declare a `resolution` parameter accept one.
      if (params.imageSize && spec.resolutions) {
        requestBody.resolution = IMAGE_SIZE_TO_RESOLUTION[params.imageSize];
      }

      if (params.referenceImages && params.referenceImages.length > 0) {
        requestBody.input_references = await this.loadReferenceImages(params.referenceImages);
      }

      if (params.quality || spec.defaultQuality) {
        requestBody.quality = params.quality ?? spec.defaultQuality;
      }
      if (params.background) requestBody.background = params.background;
      if (params.complexity && spec.features?.complexity) {
        requestBody.provider = { options: { openai: { complexity: params.complexity } } };
      }

      // Retries cover 408/409/429/5xx only; a 4xx parameter rejection or a
      // moderation block is final and must not be paid for twice.
      const result = await this.request<OpenRouterImagesResponse>({
        url: `${this.baseUrl}/images`,
        operation: 'image generation',
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${this.apiKey}`,
          'HTTP-Referer': this.httpReferer,
          'X-Title': this.xTitle
        },
        body: JSON.stringify(requestBody),
        timeoutMs: 120_000,
        retries: 2
      });

      this.assertOk(result, `OpenRouter image generation failed: HTTP ${result.status}`);

      if (!result.json) {
        throw new Error('No response returned from OpenRouter image generation');
      }

      return this.buildImageResponse(result.json, params, spec);
    } catch (error) {
      this.handleImageError(error, 'image generation', params);
    }
  }

  /**
   * Load reference images from the vault as data-URL `input_references`.
   */
  private async loadReferenceImages(paths: string[]): Promise<OpenRouterImageReference[]> {
    if (!this.vault) {
      throw new Error('Vault not configured - cannot load reference images');
    }

    const references: OpenRouterImageReference[] = [];

    for (const path of paths) {
      try {
        const file = this.vault.getAbstractFileByPath(path);
        if (!file) {
          throw new Error(`Reference image not found: ${path}`);
        }

        const arrayBuffer = await this.vault.readBinary(file as import('obsidian').TFile);
        const base64 = Buffer.from(arrayBuffer).toString('base64');
        const mimeType = this.getMimeType(path);

        references.push({
          type: 'image_url',
          image_url: { url: `data:${mimeType};base64,${base64}` }
        });
      } catch (error) {
        throw new Error(`Failed to load reference image ${path}: ${error instanceof Error ? error.message : 'Unknown error'}`);
      }
    }

    return references;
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

  /**
   * Validate OpenRouter-specific image generation parameters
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
      errors.push(`Unknown model ${model}. Supported models: ${this.supportedModels.join(', ')}`);
      return { isValid: false, errors, warnings, adjustedParams };
    }

    if (params.background && spec.backgroundModes && !spec.backgroundModes.includes(params.background)) {
      errors.push(model + ' supports background ' + spec.backgroundModes.join(', '));
    }

    if (params.imageSize) {
      if (!spec.resolutions) {
        warnings.push(`${model} does not take a resolution; imageSize ${params.imageSize} ignored`);
        adjustedParams.imageSize = undefined;
      } else if (!spec.resolutions.includes(IMAGE_SIZE_TO_RESOLUTION[params.imageSize])) {
        const supported = spec.resolutions.map(r => (r === '512' ? '512px' : r)).join(', ');
        errors.push(`imageSize ${params.imageSize} is not available for ${model}. Supported: ${supported}`);
      }
    }

    if (params.referenceImages && params.referenceImages.length > 0) {
      if (params.referenceImages.length > spec.maxReferenceImages) {
        errors.push(`Too many reference images for ${model}. Maximum is ${spec.maxReferenceImages}`);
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
   * Get OpenRouter image capabilities
   */
  getImageCapabilities(): ProviderCapabilities {
    return {
      supportsStreaming: false,
      supportsJSON: false,
      supportsImages: true,
      supportsFunctions: false,
      supportsThinking: false,
      supportsImageGeneration: true,
      maxContextWindow: 32000,
      supportedFeatures: [
        'text_to_image',
        'image_to_image',
        'multi_reference_images',
        'aspect_ratio_control',
        'multiple_model_choice'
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
   * Per-image list price at the default resolution. The actual charge is in
   * the response's `usage.cost` and is recorded as `metadata.reportedCostUsd`.
   */
  getImageModelPricing(model: string = DEFAULT_IMAGE_MODEL): Promise<CostDetails> {
    const basePrice = this.modelSpecs[model]?.costPerImage ?? 0.05;

    return Promise.resolve({
      inputCost: 0,
      outputCost: basePrice,
      totalCost: basePrice,
      currency: 'USD',
      rateInputPerMillion: 0,
      rateOutputPerMillion: basePrice * 1_000_000
    });
  }

  protected async calculateImageCost(response: ImageGenerationResponse, model: string): Promise<ImageCostDetails | null> {
    const cost = response.metadata.reportedCostUsd;
    if (typeof cost !== 'number' || !Number.isFinite(cost) || cost < 0 || !response.usage) {
      return super.calculateImageCost(response, model);
    }
    return {
      inputCost: 0, outputCost: cost, totalCost: cost, currency: 'USD',
      ratePerImage: cost / response.usage.imagesGenerated,
      resolution: response.usage.resolution, imagesGenerated: response.usage.imagesGenerated
    };
  }

  /**
   * List available OpenRouter image models
   */
  listModels(): Promise<ModelInfo[]> {
    return Promise.resolve(
      Object.entries(this.modelSpecs).map(([id, spec]) => ({
        id,
        name: spec.displayName,
        contextWindow: spec.contextWindow,
        maxOutputTokens: 0,
        supportsJSON: false,
        supportsImages: spec.maxReferenceImages > 0,
        supportsFunctions: false,
        supportsStreaming: false,
        supportsThinking: false,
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
    response: OpenRouterImagesResponse,
    params: ImageGenerationParams,
    spec: OpenRouterImageModelSpec
  ): ImageGenerationResponse {
    const item = response.data?.[0];
    if (!item?.b64_json) {
      throw new Error('No image data in OpenRouter response');
    }

    const buffer = Buffer.from(item.b64_json, 'base64');
    const format = this.resolveFormat(item.media_type, buffer);

    const aspectRatio: AspectRatio = params.aspectRatio || AspectRatio.SQUARE;
    const dimensions = readImageDimensions(buffer) || this.dimensionsForAspectRatio(aspectRatio);

    const model = params.model || this.defaultModel;
    const usage: ImageUsage = this.buildImageUsage(1, `${dimensions.width}x${dimensions.height}`, model);

    return {
      imageData: buffer,
      format,
      dimensions,
      metadata: {
        aspectRatio,
        imageSize: params.imageSize,
        quality: params.quality ?? spec.defaultQuality,
        background: params.background,
        model,
        provider: this.name,
        generatedAt: new Date().toISOString(),
        originalPrompt: params.prompt,
        referenceImagesCount: params.referenceImages?.length || 0,
        openRouterModel: spec.openRouterId,
        mediaType: item.media_type,
        reportedCostUsd: response.usage?.cost,
        imageTokens: response.usage?.completion_tokens_details?.image_tokens
      },
      usage
    };
  }

  private resolveFormat(mediaType: string | undefined, buffer: Buffer): OutputFormat {
    const fromHeader = mediaType ? MEDIA_TYPE_TO_FORMAT[mediaType.toLowerCase()] : undefined;
    if (fromHeader) {
      return fromHeader;
    }

    const sniffed = sniffImageFormat(buffer);
    if (sniffed) {
      return sniffed;
    }

    throw new Error(`Unsupported image format from OpenRouter: ${mediaType || 'unknown media type'}`);
  }

  private dimensionsForAspectRatio(aspectRatio: string): { width: number; height: number } {
    const [width, height] = ASPECT_RATIO_TO_DIMENSIONS[aspectRatio] || [1024, 1024];
    return { width, height };
  }
}
