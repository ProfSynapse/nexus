/**
 * Requesty Model Specifications
 * Requesty provides access to multiple providers through a unified API
 * Updated June 10, 2026 — aligned with OpenRouterModels.ts metadata.
 *
 * Slug conventions (verified live against router.requesty.ai/v1/models,
 * 2026-06-12):
 * - OpenAI slugs match OpenRouter exactly (openai/gpt-5.5).
 * - Google slugs mostly match (google/gemini-3.1-pro-preview), EXCEPT
 *   Gemini 3.5 Flash, which Requesty only serves as vertex/gemini-3.5-flash
 *   (no google/ alias yet — google/gemini-3.5-flash returns "Provider
 *   and/or model not supported").
 * - Anthropic slugs use Anthropic's upstream dashed IDs
 *   (anthropic/claude-opus-4-8), NOT OpenRouter's dotted renames
 *   (anthropic/claude-opus-4.8).
 */

import { ModelSpec } from '../modelTypes';

// Requesty provides access to models from other providers
// Each model has its own specific API name in Requesty
export const REQUESTY_MODELS: ModelSpec[] = [
  // https://router.requesty.ai/v1/models (verified 2026-12-11).
  {
    provider: 'requesty',
    name: 'GPT-6.3 Astra',
    apiName: 'openai/gpt-6.3-astra',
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
      supportsImages: true,
      supportsFunctions: true,
      supportsStreaming: true,
      supportsThinking: true
    }
  },
  // https://router.requesty.ai/v1/models (verified 2026-11-19).
  {
    provider: 'requesty',
    name: 'Gemini 4 Neon',
    apiName: 'vertex/gemini-4-neon',
    releaseDate: '2026-11-18',
    contextWindow: 1048576,
    maxTokens: 65536,
    inputCostPerMillion: 3,
    outputCostPerMillion: 15,
    cacheReadCostPerMillion: 0.15,
    cacheWriteCostPerMillion: 3,
    capabilities: {
      supportsJSON: true,
      supportsImages: true,
      supportsFunctions: true,
      supportsStreaming: true,
      supportsThinking: true
    }
  },
  // https://router.requesty.ai/v1/models (verified 2026-11-18).
  {
    provider: 'requesty',
    name: 'GPT-6.2 Sol',
    apiName: 'openai/gpt-6.2-sol',
    releaseDate: '2026-11-17',
    contextWindow: 1050000,
    maxTokens: 128000,
    inputCostPerMillion: 2,
    outputCostPerMillion: 10,
    cacheReadCostPerMillion: 0.1,
    cacheWriteCostPerMillion: 2.5,
    promptPricingTiers: [{
      minPromptTokens: 272000,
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
  // https://router.requesty.ai/v1/models (verified 2026-11-18).
  {
    provider: 'requesty',
    name: 'GPT-6.2 Astra',
    apiName: 'openai/gpt-6.2-astra',
    releaseDate: '2026-11-17',
    contextWindow: 1050000,
    maxTokens: 128000,
    inputCostPerMillion: 8,
    outputCostPerMillion: 40,
    cacheReadCostPerMillion: 0.4,
    cacheWriteCostPerMillion: 10,
    promptPricingTiers: [{
      minPromptTokens: 272000,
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
  // https://router.requesty.ai/v1/models (listing checked 2026-12-23; no key here to call it).
  {
    provider: 'requesty',
    name: 'Gemini Helium',
    apiName: 'vertex/gemini-helium',
    releaseDate: '2026-12-18',
    contextWindow: 1048576,
    maxTokens: 65536,
    inputCostPerMillion: 1.5,
    outputCostPerMillion: 7.5,
    cacheReadCostPerMillion: 0.075,
    cacheWriteCostPerMillion: 1.5,
    capabilities: {
      supportsJSON: true,
      supportsImages: true,
      supportsFunctions: true,
      supportsStreaming: true,
      supportsThinking: true
    }
  },
  // https://router.requesty.ai/v1/models (verified 2026-11-18).
  {
    provider: 'requesty',
    name: 'Gemini 4 Hydrogen',
    apiName: 'vertex/gemini-4-hydrogen',
    releaseDate: '2026-11-12',
    contextWindow: 1048576,
    maxTokens: 65536,
    inputCostPerMillion: 1.5,
    outputCostPerMillion: 7.5,
    cacheReadCostPerMillion: 0.075,
    cacheWriteCostPerMillion: 1.5,
    capabilities: {
      supportsJSON: true,
      supportsImages: true,
      supportsFunctions: true,
      supportsStreaming: true,
      supportsThinking: true
    }
  },
  // https://router.requesty.ai/v1/models (listing checked 2026-11-10)
  {
    provider: 'requesty',
    name: 'Gemini 4 Carbon',
    apiName: 'vertex/gemini-4-carbon',
    releaseDate: '2026-11-10',
    contextWindow: 1048576,
    maxTokens: 65536,
    inputCostPerMillion: 4,
    outputCostPerMillion: 20,
    cacheReadCostPerMillion: 0.2,
    cacheWriteCostPerMillion: 4,
    capabilities: {
      supportsJSON: true,
      supportsImages: true,
      supportsFunctions: true,
      supportsStreaming: true,
      supportsThinking: true
    }
  },
  // https://router.requesty.ai/v1/models (listing checked 2026-11-10)
  {
    provider: 'requesty',
    name: 'Claude Fable 5.2',
    apiName: 'anthropic/claude-fable-5.2',
    releaseDate: '2026-11-09',
    contextWindow: 1000000,
    maxTokens: 128000,
    inputCostPerMillion: 8,
    outputCostPerMillion: 40,
    cacheReadCostPerMillion: 0.2,
    cacheWriteCostPerMillion: 10,
    capabilities: {
      supportsJSON: true,
      supportsImages: true,
      supportsFunctions: true,
      supportsStreaming: true,
      supportsThinking: true
    }
  },
  // OpenAI models via Requesty
  {
    provider: 'requesty',
    name: 'GPT-6.1 Sol',
    apiName: 'openai/gpt-6.1-sol',
    releaseDate: '2026-09-29',
    contextWindow: 1050000,
    maxTokens: 128000,
    inputCostPerMillion: 2.00,
    outputCostPerMillion: 10.00,
    cacheReadCostPerMillion: 0.10,
    cacheWriteCostPerMillion: 2.50,
    capabilities: {
      supportsJSON: true,
      supportsImages: true,
      supportsFunctions: true,
      supportsStreaming: true,
      supportsThinking: true
    }
  },
  // OpenAI's named successors for GPT-5 mini, GPT-5 nano, GPT-4o and GPT-4.1
  // (https://developers.openai.com/api/docs/deprecations). Prices and limits
  // from router.requesty.ai/v1/models, read 2026-12-04.
  {
    provider: 'requesty',
    name: 'GPT-6.1 Terra',
    apiName: 'openai/gpt-6.1-terra',
    releaseDate: '2026-10-13',
    contextWindow: 1050000,
    maxTokens: 128000,
    inputCostPerMillion: 1.00,
    outputCostPerMillion: 5.00,
    cacheReadCostPerMillion: 0.05,
    cacheWriteCostPerMillion: 1.25,
    promptPricingTiers: [{
      minPromptTokens: 272000,
      inputCostPerMillion: 2.00,
      outputCostPerMillion: 7.50,
      cacheReadCostPerMillion: 0.10,
      cacheWriteCostPerMillion: 2.50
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
  {
    provider: 'requesty',
    name: 'GPT-6 Luna',
    apiName: 'openai/gpt-6-luna',
    contextWindow: 1050000,
    maxTokens: 128000,
    inputCostPerMillion: 0.10,
    outputCostPerMillion: 0.50,
    cacheReadCostPerMillion: 0.01,
    cacheWriteCostPerMillion: 0.125,
    promptPricingTiers: [{
      minPromptTokens: 272000,
      inputCostPerMillion: 0.20,
      outputCostPerMillion: 0.75,
      cacheReadCostPerMillion: 0.02,
      cacheWriteCostPerMillion: 0.25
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
  {
    provider: 'requesty',
    name: 'GPT-5.5',
    apiName: 'openai/gpt-5.5',
    contextWindow: 1050000,
    maxTokens: 128000,
    inputCostPerMillion: 5.00,
    outputCostPerMillion: 30.00,
    capabilities: {
      supportsJSON: true,
      supportsImages: true,
      supportsFunctions: true,
      supportsStreaming: true,
      supportsThinking: true
    }
  },
  {
    provider: 'requesty',
    name: 'GPT-5.4',
    apiName: 'openai/gpt-5.4',
    contextWindow: 1050000,
    maxTokens: 128000,
    inputCostPerMillion: 2.50,
    outputCostPerMillion: 15.00,
    capabilities: {
      supportsJSON: true,
      supportsImages: true,
      supportsFunctions: true,
      supportsStreaming: true,
      supportsThinking: true
    }
  },
  {
    provider: 'requesty',
    name: 'GPT-5.4 Mini',
    apiName: 'openai/gpt-5.4-mini',
    contextWindow: 400000,
    maxTokens: 128000,
    inputCostPerMillion: 0.75,
    outputCostPerMillion: 4.50,
    capabilities: {
      supportsJSON: true,
      supportsImages: true,
      supportsFunctions: true,
      supportsStreaming: true,
      supportsThinking: true
    }
  },
  {
    provider: 'requesty',
    name: 'GPT-5.4 Nano',
    apiName: 'openai/gpt-5.4-nano',
    contextWindow: 400000,
    maxTokens: 128000,
    inputCostPerMillion: 0.20,
    outputCostPerMillion: 1.25,
    capabilities: {
      supportsJSON: true,
      supportsImages: true,
      supportsFunctions: true,
      supportsStreaming: true,
      supportsThinking: true
    }
  },

  // Google models via Requesty
  {
    provider: 'requesty',
    name: 'Gemini 3.5 Flash',
    apiName: 'vertex/gemini-3.5-flash',
    contextWindow: 1048576,
    maxTokens: 65536,
    inputCostPerMillion: 1.50,
    outputCostPerMillion: 9.00,
    capabilities: {
      supportsJSON: true,
      supportsImages: true,
      supportsFunctions: true,
      supportsStreaming: true,
      supportsThinking: true
    }
  },
  {
    provider: 'requesty',
    name: 'Gemini 3.1 Pro Preview',
    apiName: 'google/gemini-3.1-pro-preview',
    contextWindow: 1048576,
    maxTokens: 65536,
    inputCostPerMillion: 2.00,
    outputCostPerMillion: 12.00,
    capabilities: {
      supportsJSON: true,
      supportsImages: true,
      supportsFunctions: true,
      supportsStreaming: true,
      supportsThinking: true
    }
  },

  // Anthropic models via Requesty (dashed upstream slugs)
  // Requesty lists this one with a dotted version, unlike its dashed Claude siblings.
  {
    provider: 'requesty',
    name: 'Claude Fable 5.1',
    apiName: 'anthropic/claude-fable-5.1',
    releaseDate: '2026-09-01',
    contextWindow: 1000000,
    maxTokens: 128000,
    inputCostPerMillion: 10.00,
    outputCostPerMillion: 50.00,
    capabilities: {
      supportsJSON: true,
      supportsImages: true,
      supportsFunctions: true,
      supportsStreaming: true,
      supportsThinking: true
    }
  },
  {
    provider: 'requesty',
    name: 'Claude Fable 5',
    apiName: 'anthropic/claude-fable-5',
    contextWindow: 1000000,
    maxTokens: 128000,
    inputCostPerMillion: 10.00,
    outputCostPerMillion: 50.00,
    capabilities: {
      supportsJSON: true,
      supportsImages: true,
      supportsFunctions: true,
      supportsStreaming: true,
      supportsThinking: true
    }
  },
  {
    provider: 'requesty',
    name: 'Claude Opus 4.8',
    apiName: 'anthropic/claude-opus-4-8',
    contextWindow: 1000000,
    maxTokens: 128000,
    inputCostPerMillion: 5.00,
    outputCostPerMillion: 25.00,
    capabilities: {
      supportsJSON: true,
      supportsImages: true,
      supportsFunctions: true,
      supportsStreaming: true,
      supportsThinking: true
    }
  },
  // https://router.requesty.ai/v1/models (listing checked 2026-12-23; no key here to call it).
  {
    provider: 'requesty',
    name: 'Claude Opus 5.6',
    apiName: 'anthropic/claude-opus-5-6',
    releaseDate: '2026-12-21',
    contextWindow: 1000000,
    maxTokens: 128000,
    inputCostPerMillion: 4.00,
    outputCostPerMillion: 20.00,
    cacheReadCostPerMillion: 0.20,
    cacheWriteCostPerMillion: 5.00,
    capabilities: {
      supportsJSON: true,
      supportsImages: true,
      supportsFunctions: true,
      supportsStreaming: true,
      supportsThinking: true
    }
  },
  // https://router.requesty.ai/v1/models (listing checked 2026-12-23; no key here to call it).
  {
    provider: 'requesty',
    name: 'Claude Sonnet 5.6',
    apiName: 'anthropic/claude-sonnet-5-6',
    releaseDate: '2026-12-21',
    contextWindow: 1000000,
    maxTokens: 128000,
    inputCostPerMillion: 2.00,
    outputCostPerMillion: 10.00,
    cacheReadCostPerMillion: 0.10,
    cacheWriteCostPerMillion: 2.50,
    capabilities: {
      supportsJSON: true,
      supportsImages: true,
      supportsFunctions: true,
      supportsStreaming: true,
      supportsThinking: true
    }
  },
  {
    provider: 'requesty',
    name: 'Claude Sonnet 5.5',
    apiName: 'anthropic/claude-sonnet-5-5',
    releaseDate: '2026-09-28',
    contextWindow: 1000000,
    maxTokens: 128000,
    inputCostPerMillion: 2.00,
    outputCostPerMillion: 10.00,
    cacheReadCostPerMillion: 0.20,
    cacheWriteCostPerMillion: 2.50,
    capabilities: {
      supportsJSON: true,
      supportsImages: true,
      supportsFunctions: true,
      supportsStreaming: true,
      supportsThinking: true
    }
  },
  {
    provider: 'requesty',
    name: 'Claude Sonnet 5',
    apiName: 'anthropic/claude-sonnet-5',
    contextWindow: 1000000,
    maxTokens: 128000,
    inputCostPerMillion: 2.00,
    outputCostPerMillion: 10.00,
    capabilities: {
      supportsJSON: true,
      supportsImages: true,
      supportsFunctions: true,
      supportsStreaming: true,
      supportsThinking: true
    }
  },
  {
    provider: 'requesty',
    name: 'Claude Sonnet 4.6',
    apiName: 'anthropic/claude-sonnet-4-6',
    contextWindow: 1000000,
    maxTokens: 64000,
    inputCostPerMillion: 3.00,
    outputCostPerMillion: 15.00,
    capabilities: {
      supportsJSON: true,
      supportsImages: true,
      supportsFunctions: true,
      supportsStreaming: true,
      supportsThinking: true
    }
  },
  {
    provider: 'requesty',
    name: 'Claude 4.5 Haiku',
    apiName: 'anthropic/claude-haiku-4-5',
    contextWindow: 200000,
    maxTokens: 64000,
    inputCostPerMillion: 1.00,
    outputCostPerMillion: 5.00,
    capabilities: {
      supportsJSON: true,
      supportsImages: true,
      supportsFunctions: true,
      supportsStreaming: true,
      supportsThinking: true
    }
  },

  // Z.ai / Moonshot models via Requesty (first-party provider slugs,
  // verified live against router.requesty.ai/v1/models 2026-06-17)
  {
    provider: 'requesty',
    name: 'GLM 5.2',
    apiName: 'zai/glm-5.2',
    contextWindow: 1000000,
    maxTokens: 128000,
    inputCostPerMillion: 1.40,
    outputCostPerMillion: 4.40,
    capabilities: {
      supportsJSON: true,
      supportsImages: false,
      supportsFunctions: true,
      supportsStreaming: true,
      supportsThinking: true
    }
  },
  {
    provider: 'requesty',
    name: 'GLM 5.3',
    apiName: 'zai/glm-5.3',
    releaseDate: '2026-08-14',
    contextWindow: 1000000,
    maxTokens: 128000,
    inputCostPerMillion: 1.40,
    outputCostPerMillion: 4.40,
    capabilities: {
      supportsJSON: true,
      supportsImages: false,
      supportsFunctions: true,
      supportsStreaming: true,
      supportsThinking: true
    }
  },
  {
    provider: 'requesty',
    name: 'Kimi K2.7 Code',
    apiName: 'moonshot/kimi-k2.7-code',
    contextWindow: 262144,
    maxTokens: 128000,
    inputCostPerMillion: 0.95,
    outputCostPerMillion: 4.00,
    capabilities: {
      supportsJSON: true,
      supportsImages: true,
      supportsFunctions: true,
      supportsStreaming: true,
      supportsThinking: true
    }
  },

  // Mistral models via Requesty
  {
    // Requesty's preview catalog, 2026-10-08, publishes no output ceiling.
    // Prices are promotional upstream rates; Requesty PAYG adds its fee.
    // https://www.requesty.ai/model/mistral/mistral-large-4
    provider: 'requesty',
    name: 'Mistral Large 4',
    apiName: 'mistral/mistral-large-4',
    releaseDate: '2026-10-06',
    contextWindow: 1000000,
    inputCostPerMillion: 0.68,
    outputCostPerMillion: 2.09,
    cacheReadCostPerMillion: 0.07,
    capabilities: {
      supportsJSON: true,
      supportsImages: true,
      supportsFunctions: true,
      supportsStreaming: true,
      supportsThinking: true
    }
  },
  {
    provider: 'requesty',
    name: 'Mistral Large',
    apiName: 'mistral/mistral-large-latest',
    contextWindow: 131000,
    maxTokens: 130000,
    inputCostPerMillion: 0.55,
    outputCostPerMillion: 1.65,
    capabilities: {
      supportsJSON: true,
      supportsImages: true,
      supportsFunctions: true,
      supportsStreaming: true,
      supportsThinking: false
    }
  }
];

export const REQUESTY_DEFAULT_MODEL = 'anthropic/claude-sonnet-4-6';
