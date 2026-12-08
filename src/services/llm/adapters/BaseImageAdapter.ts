/**
 * Base Image Generation Adapter
 * Abstract class that image generation adapters extend
 * Provides common functionality for image generation while extending BaseAdapter
 */

import { BaseAdapter } from './BaseAdapter';
import { 
  ImageGenerationParams, 
  ImageGenerationResponse, 
  ImageGenerationResult,
  ImageValidationResult,
  ImageCostDetails,
  ImageGenerationError,
  ImageModel,
  ImageModelFeatures,
  ImageUsage
} from '../types/ImageTypes';
import { ProviderCapabilities, ModelInfo, CostDetails } from './types';

type HttpErrorLike = {
  response?: {
    status?: number;
    data?: {
      error?: {
        message?: string;
      };
    };
  };
  message?: string;
};

export abstract class BaseImageAdapter extends BaseAdapter {
  abstract readonly supportedModels: ImageModel[];
  abstract readonly supportedSizes: string[];
  abstract readonly supportedFormats: string[];

  constructor(
    apiKey: string, 
    defaultModel: string, 
    baseUrl?: string
  ) {
    super(
      apiKey,
      defaultModel,
      baseUrl,
      true // requiresApiKey
    );
  }

  // Abstract methods that each image provider must implement
  abstract generateImage(params: ImageGenerationParams): Promise<ImageGenerationResponse>;
  abstract validateImageParams(params: ImageGenerationParams): ImageValidationResult;
  abstract getImageCapabilities(): ProviderCapabilities;
  abstract getSupportedImageSizes(): string[];
  abstract getImageModelPricing(model: string): Promise<CostDetails | null>;

  /** Optional request features a model accepts. Adapters override this per model. */
  protected getImageModelFeatures(_model: string): ImageModelFeatures {
    return {};
  }

  /** Aspect ratios a model accepts, or null when the adapter does not know. */
  protected getModelAspectRatios(_model: string): readonly string[] | null {
    return null;
  }

  /** How long one generation may take before it is abandoned. */
  protected getGenerationTimeoutMs(_params: ImageGenerationParams): number {
    return 120_000;
  }

  /**
   * Generate image with comprehensive validation and error handling
   */
  async generateImageSafely(params: ImageGenerationParams): Promise<ImageGenerationResult> {
    const { result } = await this.generateImageWithResponse(params);
    return result;
  }

  /**
   * Same as generateImageSafely, but also hands back the raw provider response
   * so the caller can save the bytes without a second paid generation.
   * `response` is present only when `result.success` is true.
   */
  async generateImageWithResponse(params: ImageGenerationParams): Promise<{
    result: ImageGenerationResult;
    response?: ImageGenerationResponse;
  }> {
    const startTime = Date.now();

    try {
      // Validate parameters first
      const validation = this.validateImageParams(params);
      if (!validation.isValid) {
        return {
          result: {
            success: false,
            error: `Parameter validation failed: ${validation.errors.join(', ')}`,
            validationErrors: validation.errors
          }
        };
      }

      // Use adjusted parameters if provided
      const finalParams = { ...params, ...validation.adjustedParams };

      // Generate the image with timeout
      const timeout = this.createTimeout(this.getGenerationTimeoutMs(finalParams));
      let response: ImageGenerationResponse;
      try {
        response = await Promise.race([
          this.generateImage(finalParams),
          timeout.promise
        ]);
      } finally {
        // Without this the timer outlives a finished generation by up to two minutes.
        timeout.cancel();
      }

      const generationTime = Date.now() - startTime;

      // Calculate costs
      const cost = await this.calculateImageCost(response, finalParams.model || this.currentModel);

      return {
        result: {
          success: true,
          data: {
            imagePath: finalParams.savePath,
            prompt: finalParams.prompt,
            revisedPrompt: response.revisedPrompt,
            model: finalParams.model || this.currentModel,
            provider: this.name,
            dimensions: response.dimensions,
            fileSize: response.imageData.length,
            format: response.format,
            cost: cost || undefined,
            usage: response.usage,
            metadata: {
              ...response.metadata,
              generationTimeMs: generationTime
            }
          }
        },
        response
      };
    } catch (error) {
      const generationTime = Date.now() - startTime;
      console.error(`[${this.name}] Image generation failed after ${generationTime}ms:`, error);
      
      if (error instanceof ImageGenerationError) {
        return {
          result: {
            success: false,
            error: error.message
          }
        };
      }

      // Handle timeout specifically
      if (error instanceof Error && error.message === 'Image generation timed out') {
        return {
          result: {
            success: false,
            error: `Image generation timed out after ${Math.round(generationTime / 1000)}s. This can happen with complex prompts or high server load. Please try again with a simpler prompt.`
          }
        };
      }

      return {
        result: {
          success: false,
          error: `Image generation failed: ${error instanceof Error ? error.message : 'Unknown error'}`
        }
      };
    }
  }

  /**
   * Create a promise that rejects after the given milliseconds, and a cancel
   * that clears its timer once the race it guards has settled.
   */
  private createTimeout(timeoutMs: number): { promise: Promise<never>; cancel: () => void } {
    let timer: number | undefined;
    const promise = new Promise<never>((_, reject) => {
      timer = window.setTimeout(() => {
        reject(new Error('Image generation timed out'));
      }, timeoutMs);
    });
    return {
      promise,
      cancel: () => window.clearTimeout(timer)
    };
  }

  /**
   * Check if the adapter is available for image generation
   */
  isImageGenerationAvailable(): boolean {
    if (!this.apiKey) {
      return false;
    }

    try {
      const capabilities = this.getImageCapabilities();
      return capabilities.supportsImageGeneration || false;
    } catch {
      return false;
    }
  }

  /**
   * Get all supported models with their capabilities
   */
  async getImageModels(): Promise<ModelInfo[]> {
    const models = await this.listModels();
    return models.filter(model => model.supportsImageGeneration);
  }

  /**
   * Calculate image generation cost
   */
  protected async calculateImageCost(
    response: ImageGenerationResponse, 
    model: string
  ): Promise<ImageCostDetails | null> {
    try {
      const pricing = await this.getImageModelPricing(model);
      if (!pricing) {
        return null;
      }

      const usage = response.usage;
      if (!usage) {
        return null;
      }

      // For image generation, we typically have a per-image cost
      const totalCost = pricing.totalCost * usage.imagesGenerated;

      return {
        inputCost: 0, // Images don't have input tokens in the traditional sense
        outputCost: totalCost,
        totalCost,
        currency: pricing.currency,
        ratePerImage: pricing.totalCost,
        resolution: usage.resolution,
        imagesGenerated: usage.imagesGenerated
      };
    } catch {
      return null;
    }
  }

  /**
   * Validate common image parameters
   */
  protected validateCommonParams(params: ImageGenerationParams): ImageValidationResult {
    const errors: string[] = [];
    const warnings: string[] = [];

    // Validate prompt
    if (!params.prompt || params.prompt.trim().length === 0) {
      errors.push('Prompt is required');
    }

    // Validate save path
    if (!params.savePath || params.savePath.trim().length === 0) {
      errors.push('Save path is required');
    }

    // Check if path is trying to escape vault
    if (params.savePath?.includes('..') || params.savePath?.startsWith('/')) {
      errors.push('Save path must be relative to vault root');
    }

    // Validate model if specified
    if (params.model && !this.supportedModels.includes(params.model as ImageModel)) {
      errors.push(`Model ${params.model} not supported. Supported models: ${this.supportedModels.join(', ')}`);
    }

    // Validate size if specified
    if (params.size && !this.supportedSizes.includes(params.size)) {
      errors.push(`Size ${params.size} not supported. Supported sizes: ${this.supportedSizes.join(', ')}`);
    }

    // Format validation removed - Google Imagen only outputs PNG

    this.validateModelFeatureParams(params, errors, warnings);

    return {
      isValid: errors.length === 0,
      errors,
      warnings
    };
  }

  /**
   * Reject feature combinations before anything is billed. A model that cannot
   * produce the requested format must fail here: quietly returning a PNG would
   * charge for the wrong thing. Complexity only tunes the result, so a model
   * without it warns and ignores it, like imageSize on a pixel-sized model.
   */
  private validateModelFeatureParams(params: ImageGenerationParams, errors: string[], warnings: string[]): void {
    const model = params.model || this.currentModel;
    const features = this.getImageModelFeatures(model);
    const { outputFormat, frameCount, frameDurationMs, markupImage, referenceImages } = params;
    const hasReferences = !!referenceImages && referenceImages.length > 0;

    const aspectRatios = this.getModelAspectRatios(model);
    if (params.aspectRatio && !params.size && aspectRatios && !aspectRatios.includes(params.aspectRatio)) {
      errors.push(`${model} on ${this.name} does not support aspect ratio ${params.aspectRatio}. Supported: ${aspectRatios.join(', ')}`);
    }

    if (params.numberOfImages && params.numberOfImages > 1) {
      warnings.push(`Each request makes one image; numberOfImages ${params.numberOfImages} ignored. Call once per image`);
    }

    if (params.quality !== undefined) {
      if (!features.quality) errors.push(model + ' does not support quality');
      if (!['low', 'high'].includes(params.quality)) errors.push('quality must be low or high');
    }

    if (params.complexity && !['low', 'medium', 'high'].includes(params.complexity)) {
      errors.push('complexity must be low, medium, or high');
    }
    if (params.background !== undefined) {
      if (!features.background) errors.push(model + ' does not support background');
      if (!['auto', 'opaque', 'transparent'].includes(params.background)) errors.push('background must be auto, opaque, or transparent');
      if (outputFormat) errors.push('background requires raster output');
    }
    if (params.imageTask === 'upscale') {
      if (!features.upscale) errors.push(model + ' does not support this imageTask');
      if (referenceImages?.length !== 1) errors.push('upscale requires exactly one reference image');
      if (!params.imageSize || !['2K', '4K', '8K'].includes(params.imageSize)) errors.push('upscale requires imageSize 2K, 4K, or 8K');
      if (outputFormat || markupImage || params.aspectRatio || params.maskImage) errors.push('upscale cannot use outputFormat, markupImage, maskImage, or aspectRatio; it preserves the input composition');
    }
    if (params.imageTask && !['upscale', 'decompose'].includes(params.imageTask)) errors.push('Unknown imageTask');
    if (params.maskImage !== undefined) {
      if (!features.mask) errors.push(model + ' does not support maskImage');
      if (referenceImages?.length !== 1 || !referenceImages[0].toLowerCase().endsWith('.png')) errors.push('maskImage requires exactly one opaque PNG reference image');
      if (!params.maskImage.toLowerCase().endsWith('.png')) errors.push('maskImage must be an opaque grayscale PNG');
      if (params.imageTask || outputFormat || markupImage || params.background || params.aspectRatio || params.size) errors.push('maskImage cannot use imageTask, outputFormat, markupImage, background, aspectRatio, or size; its canvas stays unchanged');
      if (params.imageSize && !['1K', '2K'].includes(params.imageSize)) errors.push('Masked edits support imageSize 1K or 2K');
    }
    if (params.imageTask === 'decompose') {
      if (!features.layers) errors.push(model + ' does not support layer decomposition');
      if (referenceImages?.length !== 1) errors.push('decompose requires exactly one reference image');
      if (outputFormat || markupImage || params.maskImage || (params.background && params.background !== 'auto')) errors.push('decompose requires raster output and an automatic background; cannot use masks or markup');
    }
    if (params.layerCount !== undefined && (params.imageTask !== 'decompose' || !Number.isInteger(params.layerCount) || params.layerCount < 3 || params.layerCount > 6)) errors.push('layerCount must be a whole number from 3 to 6 and requires imageTask decompose');
    if (params.imageTask === 'upscale' && params.complexity) warnings.push('upscale ignores complexity');

    if (params.complexity && !features.complexity) {
      warnings.push(`${model} has no complexity setting; complexity ${params.complexity} ignored`);
    }

    if (outputFormat && !(features.svgAndGif || (outputFormat === 'svg' && features.svg))) {
      errors.push(`${model} on ${this.name} cannot produce ${outputFormat} output`);
    }
    if (outputFormat && hasReferences && !features.svg) {
      errors.push(`${outputFormat} output cannot use referenceImages: it is generation only`);
    }

    if (outputFormat !== 'gif' && (frameCount !== undefined || frameDurationMs !== undefined)) {
      errors.push('frameCount and frameDurationMs require outputFormat "gif"');
    }
    if (frameCount !== undefined && (!Number.isInteger(frameCount) || frameCount < 2 || frameCount > 16)) {
      errors.push('frameCount must be a whole number from 2 to 16');
    }
    if (frameDurationMs !== undefined && (!Number.isInteger(frameDurationMs) || frameDurationMs < 20)) {
      errors.push('frameDurationMs must be a whole number of at least 20');
    }

    if (markupImage) {
      if (!features.markup) {
        errors.push(`${model} on ${this.name} does not support markupImage`);
      }
      if (!hasReferences) {
        errors.push('markupImage annotates the first reference image, so referenceImages is required');
      }
      if (!markupImage.toLowerCase().endsWith('.png')) {
        errors.push(`markupImage must be a transparent PNG: ${markupImage}`);
      }
      if (outputFormat) {
        errors.push(`markupImage cannot be combined with ${outputFormat} output`);
      }
    }
  }

  /**
   * Build image usage tracking object
   */
  protected buildImageUsage(
    imagesGenerated: number, 
    resolution: string, 
    model: string
  ): ImageUsage {
    return {
      imagesGenerated,
      resolution,
      model,
      provider: this.name
    };
  }

  /**
   * Handle image-specific errors
   */
  protected handleImageError(error: unknown, operation: string, params?: ImageGenerationParams): never {
    if (error instanceof ImageGenerationError) {
      throw error;
    }

    const responseError = error as HttpErrorLike;
    const wrappedError = error instanceof Error
      ? error
      : new Error(responseError.message || 'Unknown error');

    if (responseError.response) {
      const status = responseError.response.status;
      const message = responseError.response.data?.error?.message || responseError.message || 'Unknown error';
      
      let errorCode = 'HTTP_ERROR';
      if (status === 401) errorCode = 'AUTHENTICATION_ERROR';
      if (status === 403) errorCode = 'CONTENT_FILTER_ERROR';
      if (status === 429) errorCode = 'RATE_LIMIT_ERROR';
      if (status === 400) errorCode = 'INVALID_REQUEST';

      throw new ImageGenerationError(
        `${operation} failed: ${message}`,
        this.name,
        errorCode,
        wrappedError,
        params
      );
    }

    throw new ImageGenerationError(
      `${operation} failed: ${responseError.message || 'Unknown error'}`,
      this.name,
      'UNKNOWN_ERROR',
      wrappedError,
      params
    );
  }

  // Required BaseAdapter methods (stub implementations for image-only adapters)
  generateUncached(): Promise<never> {
    return Promise.reject(new Error('Use generateImage() for image generation. This adapter only supports image generation.'));
  }

  generateStream(): Promise<never> {
    return Promise.reject(new Error('Streaming not supported for image generation'));
  }

  getCapabilities(): ProviderCapabilities {
    return this.getImageCapabilities();
  }

  async getModelPricing(modelId: string): Promise<CostDetails | null> {
    return await this.getImageModelPricing(modelId);
  }
}
