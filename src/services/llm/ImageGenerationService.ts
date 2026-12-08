/**
 * Image Generation Service
 * Central orchestration service for image generation workflow
 * Coordinates between adapters, file management, and cost tracking
 */

import { Vault } from 'obsidian';
import { GeminiImageAdapter } from './adapters/google/GeminiImageAdapter';
import { OpenAIImageAdapter } from './adapters/openai/OpenAIImageAdapter';
import { OpenRouterImageAdapter } from './adapters/openrouter/OpenRouterImageAdapter';
import { ImageFileManager } from './ImageFileManager';
import { 
  ImageGenerationParams, 
  ImageGenerationResult,
  ImageProvider,
  ImageValidationResult,
  ImageGenerationError
} from './types/ImageTypes';
import { BaseImageAdapter } from './adapters/BaseImageAdapter';
import { ModelInfo, ProviderCapabilities } from './adapters/types';
import { LLMProviderSettings } from '../../types/llm/ProviderTypes';

export class ImageGenerationService {
  private adapters: Map<ImageProvider, BaseImageAdapter>;
  private fileManager: ImageFileManager;
  private vault: Vault;
  private llmSettings: LLMProviderSettings | null = null;

  constructor(vault: Vault, llmSettings?: LLMProviderSettings) {
    this.vault = vault;
    this.fileManager = new ImageFileManager(vault);
    this.adapters = new Map();
    this.llmSettings = llmSettings || null;
    
    this.initializeAdapters();
  }

  /**
   * Initialize image generation adapters
   */
  private initializeAdapters(): void {
    try {
      if (!this.llmSettings) {
        return;
      }

      // Initialize OpenAI adapter if API key is available and enabled
      const openaiConfig = this.llmSettings.providers?.openai;
      if (openaiConfig?.apiKey && openaiConfig?.enabled) {
        const openaiAdapter = new OpenAIImageAdapter({
          apiKey: openaiConfig.apiKey,
          vault: this.vault // Reference images go through the edits endpoint
        });
        this.adapters.set('openai', openaiAdapter);
      }

      // Initialize Google adapter if API key is available and enabled
      const googleConfig = this.llmSettings.providers?.google;
      if (googleConfig?.apiKey && googleConfig?.enabled) {
        const googleAdapter = new GeminiImageAdapter({
          apiKey: googleConfig.apiKey,
          vault: this.vault // Pass vault for reference image loading
        });
        this.adapters.set('google', googleAdapter);
      }

      // Initialize OpenRouter adapter if API key is available and enabled
      const openRouterConfig = this.llmSettings.providers?.openrouter;
      if (openRouterConfig?.apiKey && openRouterConfig?.enabled) {
        const openRouterAdapter = new OpenRouterImageAdapter({
          apiKey: openRouterConfig.apiKey,
          vault: this.vault,
          httpReferer: openRouterConfig.httpReferer,
          xTitle: openRouterConfig.xTitle
        });
        this.adapters.set('openrouter', openRouterAdapter);
      }
    } catch (error) {
      console.error('Failed to initialize image generation adapters:', error);
    }
  }

  /**
   * Generate image with full workflow orchestration
   */
  async generateImage(params: ImageGenerationParams): Promise<ImageGenerationResult> {
    try {
      // Validate provider
      const adapter = this.getAdapter(params.provider);
      if (!adapter) {
        return {
          success: false,
          error: `Provider ${params.provider} not available. Please configure the appropriate API key.`
        };
      }

      // Check if adapter is available for image generation
      const isAvailable = adapter.isImageGenerationAvailable();
      if (!isAvailable) {
        return {
          success: false,
          error: `Image generation not available for provider ${params.provider}. Please check API key configuration.`
        };
      }

      // One provider call yields both the result and the bytes to save.
      // (Calling generateImageSafely and then generateImage generated — and
      // billed — every image twice.)
      const { result, response: imageResponse } = await adapter.generateImageWithResponse(params);

      if (!result.success || !result.data || !imageResponse) {
        return result;
      }

      if (imageResponse.additionalImages?.length) {
        const images = [imageResponse, ...imageResponse.additionalImages];
        const saved = await this.fileManager.saveImages(images, params);
        const paths = saved.filter(item => item.success).map(item => item.filePath);
        const failures = saved.filter(item => !item.success);
        if (failures.length) {
          return {
            success: false,
            error: 'Image generation succeeded, but some layers could not be saved: ' +
              failures.map(item => item.error).join('; ') + '. Saved files: ' + paths.join(', ')
          };
        }
        return {
          success: true,
          data: {
            ...result.data,
            imagePath: paths[0],
            imagePaths: paths,
            fileSize: saved.reduce((total, item) => total + item.fileSize, 0)
          }
        };
      }

      // Save the image to vault
      const saveResult = await this.fileManager.saveImage(imageResponse, params);
      
      if (!saveResult.success) {
        return {
          success: false,
          error: `Image generation succeeded but file save failed: ${saveResult.error}`
        };
      }

      // Update the result with the actual saved path
      return {
        success: true,
        data: {
          ...result.data,
          imagePath: saveResult.filePath,
          fileSize: saveResult.fileSize
        }
      };

    } catch (error) {
      console.error('Image generation service error:', error);
      
      if (error instanceof ImageGenerationError) {
        return {
          success: false,
          error: error.message
        };
      }

      return {
        success: false,
        error: `Image generation failed: ${error instanceof Error ? error.message : 'Unknown error'}`
      };
    }
  }

  /**
   * Validate image generation parameters across all providers
   */
  validateParams(params: ImageGenerationParams): ImageValidationResult {
    try {
      const adapter = this.getAdapter(params.provider);
      if (!adapter) {
        return {
          isValid: false,
          errors: [`Provider ${params.provider} not available`]
        };
      }

      return adapter.validateImageParams(params);
    } catch (error) {
      return {
        isValid: false,
        errors: [`Validation failed: ${error instanceof Error ? error.message : 'Unknown error'}`]
      };
    }
  }

  /**
   * Get available providers with their status
   */
  getAvailableProviders(): Array<{
    provider: ImageProvider;
    available: boolean;
    models: string[];
    error?: string;
  }> {
    const providers: Array<{
      provider: ImageProvider;
      available: boolean;
      models: string[];
      error?: string;
    }> = [];

    for (const [providerName, adapter] of this.adapters) {
      try {
        const available = adapter.isImageGenerationAvailable();
        const models = available ? adapter.supportedModels : [];
        
        providers.push({
          provider: providerName,
          available,
          models,
          error: available ? undefined : 'API key not configured or invalid'
        });
      } catch (error) {
        providers.push({
          provider: providerName,
          available: false,
          models: [],
          error: error instanceof Error ? error.message : 'Unknown error'
        });
      }
    }

    // Add unavailable providers if no API keys are configured
    const allProviders: ImageProvider[] = ['openai', 'google', 'openrouter'];
    for (const provider of allProviders) {
      if (!providers.find(p => p.provider === provider)) {
        providers.push({
          provider,
          available: false,
          models: [],
          error: 'API key not configured'
        });
      }
    }

    return providers;
  }

  /**
   * Get supported models for a provider
   */
  getSupportedModels(provider: ImageProvider): string[] {
    const adapter = this.getAdapter(provider);
    if (!adapter) {
      return [];
    }

    try {
      const available = adapter.isImageGenerationAvailable();
      return available ? adapter.supportedModels : [];
    } catch {
      return [];
    }
  }

  /**
   * Get detailed model info for a provider (includes id, name, pricing)
   */
  async getModelsForProvider(provider: ImageProvider): Promise<ModelInfo[]> {
    const adapter = this.getAdapter(provider);
    if (!adapter) {
      return [];
    }

    try {
      return await adapter.listModels();
    } catch {
      return [];
    }
  }

  /**
   * Get supported model IDs for a provider (synchronous — reads adapter property)
   */
  getSupportedModelIds(provider: ImageProvider): string[] {
    const adapter = this.getAdapter(provider);
    return adapter ? [...adapter.supportedModels] : [];
  }

  /**
   * Get supported sizes for a provider
   */
  getSupportedSizes(provider: ImageProvider): string[] {
    const adapter = this.getAdapter(provider);
    return adapter ? adapter.getSupportedImageSizes() : [];
  }

  /**
   * Get provider capabilities
   */
  getProviderCapabilities(provider: ImageProvider): ProviderCapabilities | null {
    const adapter = this.getAdapter(provider);
    if (!adapter) {
      return null;
    }

    try {
      return adapter.getImageCapabilities();
    } catch {
      return null;
    }
  }

  /**
   * Estimate cost for image generation
   */
  async estimateCost(params: ImageGenerationParams): Promise<{
    estimatedCost: number;
    currency: string;
    breakdown: string;
  } | null> {
    const adapter = this.getAdapter(params.provider);
    if (!adapter) {
      return null;
    }

    try {
      const model = params.model || adapter.supportedModels[0];
      const pricing = await adapter.getImageModelPricing(model);
      
      if (!pricing) {
        return null;
      }

      return {
        estimatedCost: pricing.totalCost,
        currency: pricing.currency,
        breakdown: `1 image using ${model}: ${pricing.totalCost} ${pricing.currency}`
      };
    } catch {
      return null;
    }
  }

  /**
   * Check if any image generation providers are available
   */
  hasAvailableProviders(): boolean {
    return this.adapters.size > 0;
  }

  /**
   * Get list of initialized (configured + enabled) provider names
   */
  getInitializedProviders(): ImageProvider[] {
    return Array.from(this.adapters.keys());
  }

  /**
   * Get file manager instance
   */
  getFileManager(): ImageFileManager {
    return this.fileManager;
  }

  /**
   * Update LLM settings and refresh adapters
   */
  updateSettings(llmSettings: LLMProviderSettings): void {
    this.llmSettings = llmSettings;
    this.refreshAdapters();
  }

  /**
   * Refresh adapter configurations (useful after API key changes)
   */
  refreshAdapters(): void {
    this.adapters.clear();
    this.initializeAdapters();
  }

  // Private helper methods

  private getAdapter(provider: ImageProvider): BaseImageAdapter | undefined {
    return this.adapters.get(provider);
  }

  /**
   * Validate common parameters before generation
   */
  private validateCommonParams(params: ImageGenerationParams): string[] {
    const errors: string[] = [];

    if (!params.prompt || params.prompt.trim().length === 0) {
      errors.push('Prompt is required');
    }

    if (!params.savePath || params.savePath.trim().length === 0) {
      errors.push('Save path is required');
    }

    if (!params.provider) {
      errors.push('Provider is required');
    }

    if (params.savePath && (params.savePath.includes('..') || params.savePath.startsWith('/'))) {
      errors.push('Save path must be relative to vault root');
    }

    return errors;
  }
}
