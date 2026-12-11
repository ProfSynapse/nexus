/**
 * OpenAI Model Specifications
 * Updated September 2026 — added GPT-6 Sol and GPT-6 Luna
 *
 * Pricing Notes:
 * - GPT-5 family supports 90% caching discount (cached tokens: $0.125/M vs $1.25/M fresh)
 * - Caching discounts are applied automatically when prompt_tokens_details.cached_tokens > 0
 * - Pricing shown here is for Standard tier; Batch API offers 50% off, Priority costs more
 *
 * Reference: https://openai.com/api/pricing/
 * - Most entries use a 0.1 × input cache-read rate; GPT-6.1 Sol uses 0.05 × input.
 */

import { ModelSpec } from '../modelTypes';

export const OPENAI_MODELS: ModelSpec[] = [
  // https://developers.openai.com/api/docs/models/gpt-6.3-astra (verified 2026-12-11).
  {
    provider: 'openai',
    name: 'GPT-6.3 Astra',
    apiName: 'gpt-6.3-astra',
    releaseDate: '2026-12-11',
    contextWindow: 1050000,
    maxTokens: 128000,
    inputCostPerMillion: 8,
    outputCostPerMillion: 40,
    cacheReadCostPerMillion: 0.4,
    cacheWriteCostPerMillion: 10,
    promptPricingTiers: [{
      minPromptTokens: 272001,
      inputCostPerMillion: 16,
      outputCostPerMillion: 60,
      cacheReadCostPerMillion: 0.8,
      cacheWriteCostPerMillion: 20
    }],
    supportsSamplingParams: false,
    capabilities: {
      supportsJSON: true,
      supportsAudioInput: true,
      supportsVideoInput: true,
      supportsImages: true,
      supportsFunctions: true,
      supportsStreaming: true,
      supportsThinking: true
    }
  },
  // https://developers.openai.com/api/docs/models/ (verified 2026-11-18).
  {
    provider: 'openai',
    name: 'GPT-6.2 Sol',
    apiName: 'gpt-6.2-sol',
    releaseDate: '2026-11-17',
    contextWindow: 1050000,
    maxTokens: 128000,
    inputCostPerMillion: 2,
    outputCostPerMillion: 10,
    cacheReadCostPerMillion: 0.1,
    cacheWriteCostPerMillion: 2.5,
    promptPricingTiers: [{
      minPromptTokens: 272001,
      inputCostPerMillion: 4,
      outputCostPerMillion: 15,
      cacheReadCostPerMillion: 0.2,
      cacheWriteCostPerMillion: 5.0
    }],
    supportsSamplingParams: false,
    capabilities: {
      supportsJSON: true,
      supportsImages: true,
      supportsFunctions: true,
      supportsStreaming: true,
      supportsThinking: true
    }
  },
  // https://developers.openai.com/api/docs/models/ (verified 2026-11-18).
  {
    provider: 'openai',
    name: 'GPT-6.2 Astra',
    apiName: 'gpt-6.2-astra',
    releaseDate: '2026-11-17',
    contextWindow: 1050000,
    maxTokens: 128000,
    inputCostPerMillion: 8,
    outputCostPerMillion: 40,
    cacheReadCostPerMillion: 0.4,
    cacheWriteCostPerMillion: 10,
    promptPricingTiers: [{
      minPromptTokens: 272001,
      inputCostPerMillion: 16,
      outputCostPerMillion: 60,
      cacheReadCostPerMillion: 0.8,
      cacheWriteCostPerMillion: 20
    }],
    supportsSamplingParams: false,
    capabilities: {
      supportsJSON: true,
      supportsImages: true,
      supportsFunctions: true,
      supportsStreaming: true,
      supportsThinking: true
    }
  },
  // https://developers.openai.com/api/docs/models/gpt-6.1-sol
  // Standard short-context rates; prompts over 272K input tokens have higher rates.
  {
    provider: 'openai',
    name: 'GPT-6.1 Sol',
    apiName: 'gpt-6.1-sol',
    releaseDate: '2026-09-29',
    contextWindow: 1050000,
    maxTokens: 128000,
    inputCostPerMillion: 2.00,
    outputCostPerMillion: 10.00,
    cacheReadCostPerMillion: 0.10,
    cacheWriteCostPerMillion: 2.50,
    supportsSamplingParams: false,
    capabilities: {
      supportsJSON: true,
      supportsImages: true,
      supportsFunctions: true,
      supportsStreaming: true,
      supportsThinking: true
    }
  },
  // https://developers.openai.com/api/docs/models/gpt-6.1-terra
  {
    provider: 'openai',
    name: 'GPT-6.1 Terra',
    apiName: 'gpt-6.1-terra',
    releaseDate: '2026-10-13',
    contextWindow: 1050000,
    maxTokens: 128000,
    inputCostPerMillion: 1.00,
    outputCostPerMillion: 5.00,
    cacheReadCostPerMillion: 0.05,
    cacheWriteCostPerMillion: 1.25,
    supportsSamplingParams: false,
    capabilities: {
      supportsJSON: true,
      supportsImages: true,
      supportsFunctions: true,
      supportsStreaming: true,
      supportsThinking: true
    }
  },
  // https://developers.openai.com/api/docs/models/gpt-6-astra
  {
    provider: 'openai',
    name: 'GPT-6 Astra',
    apiName: 'gpt-6-astra',
    contextWindow: 1050000,
    maxTokens: 128000,
    inputCostPerMillion: 10.00,
    outputCostPerMillion: 50.00,
    cacheReadCostPerMillion: 1,
    supportsSamplingParams: false,
    capabilities: {
      supportsJSON: true,
      supportsImages: true,
      supportsFunctions: true,
      supportsStreaming: true,
      supportsThinking: true
    }
  },
  // https://developers.openai.com/api/docs/models/gpt-6-sol
  {
    provider: 'openai',
    name: 'GPT-6 Sol',
    apiName: 'gpt-6-sol',
    contextWindow: 1050000,
    maxTokens: 128000,
    inputCostPerMillion: 2.00,
    outputCostPerMillion: 10.00,
    cacheReadCostPerMillion: 0.2,
    supportsSamplingParams: false,
    capabilities: {
      supportsJSON: true,
      supportsImages: true,
      supportsFunctions: true,
      supportsStreaming: true,
      supportsThinking: true
    }
  },
  // https://developers.openai.com/api/docs/models/gpt-6-luna
  {
    provider: 'openai',
    name: 'GPT-6 Luna',
    apiName: 'gpt-6-luna',
    contextWindow: 1050000,
    maxTokens: 128000,
    inputCostPerMillion: 0.10,
    outputCostPerMillion: 0.50,
    cacheReadCostPerMillion: 0.01,
    supportsSamplingParams: false,
    capabilities: {
      supportsJSON: true,
      supportsImages: true,
      supportsFunctions: true,
      supportsStreaming: true,
      supportsThinking: true
    }
  },
  // GPT-5.6 family
  {
    provider: 'openai',
    name: 'GPT-5.6 Sol',
    apiName: 'gpt-5.6-sol',
    contextWindow: 1050000,
    maxTokens: 128000,
    inputCostPerMillion: 4.00,
    outputCostPerMillion: 20.00,
    cacheReadCostPerMillion: 0.4,
    supportsSamplingParams: false,
    capabilities: {
      supportsJSON: true,
      supportsImages: true,
      supportsFunctions: true,
      supportsStreaming: true,
      supportsThinking: true
    }
  },
  {
    provider: 'openai',
    name: 'GPT-5.6 Terra',
    apiName: 'gpt-5.6-terra',
    contextWindow: 1050000,
    maxTokens: 128000,
    inputCostPerMillion: 2.00,
    outputCostPerMillion: 12.00,
    cacheReadCostPerMillion: 0.2,
    supportsSamplingParams: false,
    capabilities: {
      supportsJSON: true,
      supportsImages: true,
      supportsFunctions: true,
      supportsStreaming: true,
      supportsThinking: true
    }
  },
  {
    provider: 'openai',
    name: 'GPT-5.6 Luna',
    apiName: 'gpt-5.6-luna',
    contextWindow: 1050000,
    maxTokens: 128000,
    inputCostPerMillion: 0.20,
    outputCostPerMillion: 1.20,
    cacheReadCostPerMillion: 0.02,
    supportsSamplingParams: false,
    capabilities: {
      supportsJSON: true,
      supportsImages: true,
      supportsFunctions: true,
      supportsStreaming: true,
      supportsThinking: true
    }
  },

  // GPT-5.5 family
  {
    provider: 'openai',
    name: 'GPT-5.5',
    apiName: 'gpt-5.5',
    contextWindow: 1050000,
    maxTokens: 128000,
    inputCostPerMillion: 5.00,
    outputCostPerMillion: 30.00,
    cacheReadCostPerMillion: 0.5,
    supportsSamplingParams: false,
    capabilities: {
      supportsJSON: true,
      supportsImages: true,
      supportsFunctions: true,
      supportsStreaming: true,
      supportsThinking: true
    }
  },
  {
    provider: 'openai',
    name: 'GPT-5.5 Pro',
    apiName: 'gpt-5.5-pro',
    contextWindow: 1050000,
    maxTokens: 128000,
    inputCostPerMillion: 30.00,
    outputCostPerMillion: 180.00,
    cacheReadCostPerMillion: 3,
    supportsSamplingParams: false,
    capabilities: {
      supportsJSON: true,
      supportsImages: true,
      supportsFunctions: true,
      supportsStreaming: false,
      supportsThinking: true
    }
  },

  // GPT-5.4 family
  {
    provider: 'openai',
    name: 'GPT-5.4',
    apiName: 'gpt-5.4',
    contextWindow: 1050000,
    maxTokens: 128000,
    inputCostPerMillion: 2.50,
    outputCostPerMillion: 15.00,
    cacheReadCostPerMillion: 0.25,
    capabilities: {
      supportsJSON: true,
      supportsImages: true,
      supportsFunctions: true,
      supportsStreaming: true,
      supportsThinking: true
    }
  },
  {
    provider: 'openai',
    name: 'GPT-5.4 Mini',
    apiName: 'gpt-5.4-mini',
    contextWindow: 400000,
    maxTokens: 128000,
    inputCostPerMillion: 0.75,
    outputCostPerMillion: 4.50,
    cacheReadCostPerMillion: 0.075,
    capabilities: {
      supportsJSON: true,
      supportsImages: true,
      supportsFunctions: true,
      supportsStreaming: true,
      supportsThinking: true
    }
  },
  {
    provider: 'openai',
    name: 'GPT-5.4 Nano',
    apiName: 'gpt-5.4-nano',
    contextWindow: 400000,
    maxTokens: 128000,
    inputCostPerMillion: 0.20,
    outputCostPerMillion: 1.25,
    cacheReadCostPerMillion: 0.02,
    capabilities: {
      supportsJSON: true,
      supportsImages: true,
      supportsFunctions: true,
      supportsStreaming: true,
      supportsThinking: true
    }
  },
  {
    provider: 'openai',
    name: 'GPT-5.4 Pro',
    apiName: 'gpt-5.4-pro',
    contextWindow: 1050000,
    maxTokens: 128000,
    inputCostPerMillion: 30.00,
    outputCostPerMillion: 180.00,
    cacheReadCostPerMillion: 3,
    supportsSamplingParams: false,
    capabilities: {
      supportsJSON: false,
      supportsImages: true,
      supportsFunctions: true,
      supportsStreaming: true,
      supportsThinking: true
    }
  },

  // GPT-5.3 family
  {
    provider: 'openai',
    name: 'GPT-5.3 Codex',
    apiName: 'gpt-5.3-codex',
    contextWindow: 128000,
    maxTokens: 16384,
    inputCostPerMillion: 1.75,
    outputCostPerMillion: 14.00,
    cacheReadCostPerMillion: 0.175,
    capabilities: {
      supportsJSON: true,
      supportsImages: true,
      supportsFunctions: true,
      supportsStreaming: true,
      supportsThinking: true
    }
  },

  // GPT-5.2 family
  {
    provider: 'openai',
    name: 'GPT-5.2',
    apiName: 'gpt-5.2',
    contextWindow: 400000,
    maxTokens: 128000,
    inputCostPerMillion: 1.75,
    outputCostPerMillion: 14.00,
    cacheReadCostPerMillion: 0.175,
    capabilities: {
      supportsJSON: true,
      supportsImages: true,
      supportsFunctions: true,
      supportsStreaming: true,
      supportsThinking: true
    }
  },
  {
    provider: 'openai',
    name: 'GPT-5.2 Pro',
    apiName: 'gpt-5.2-pro',
    contextWindow: 400000,
    maxTokens: 128000,
    inputCostPerMillion: 21.00,
    outputCostPerMillion: 168.00,
    cacheReadCostPerMillion: 2.1,
    supportsSamplingParams: false,
    capabilities: {
      supportsJSON: true,
      supportsImages: true,
      supportsFunctions: true,
      supportsStreaming: true,
      supportsThinking: true
    }
  }

  // Note: o3/o4 reasoning models removed due to incompatible API (requires max_completion_tokens)
  // These models use a different parameter structure and would need special handling
];

export const OPENAI_DEFAULT_MODEL = 'gpt-5.6-sol';
