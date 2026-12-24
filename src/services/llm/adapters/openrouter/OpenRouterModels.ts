/**
 * OpenRouter Model Specifications
 * OpenRouter provides access to multiple providers through a unified API
 * Updated July 2026 — added the GPT-5.6 family, Kimi K3, Gemini 3.6 Flash,
 * and Gemini 3.5 Flash-Lite; pruned superseded Claude 4.5 Opus/Sonnet,
 * Gemini 2.5 / 3.0 Preview, and GPT-5 / GPT-5.1 entries.
 */

import { ModelSpec } from '../modelTypes';

// OpenRouter provides access to models from other providers.
// Keep this list alphabetized by display name for consistent dropdown ordering.
export const OPENROUTER_MODELS: ModelSpec[] = [
  // https://openrouter.ai/api/v1/models (verified 2026-12-11).
  {
    provider: 'openrouter',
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
      minPromptTokens: 272000,
      inputCostPerMillion: 16,
      outputCostPerMillion: 60,
      cacheReadCostPerMillion: 0.8,
      cacheWriteCostPerMillion: 20
    }],
    capabilities: {
      supportsJSON: true,
      supportsAudioInput: true,
      supportsImages: true,
      supportsFunctions: true,
      supportsStreaming: true,
      supportsThinking: true
    }
  },
  // https://openrouter.ai/api/v1/models (verified 2026-11-19).
  {
    provider: 'openrouter',
    name: 'Gemini 4 Neon',
    apiName: 'google/gemini-4-neon',
    releaseDate: '2026-11-18',
    contextWindow: 1048576,
    maxTokens: 943718,
    inputCostPerMillion: 3,
    outputCostPerMillion: 15,
    cacheReadCostPerMillion: 0.15,
    capabilities: {
      supportsJSON: true,
      supportsImages: true,
      supportsFunctions: true,
      supportsStreaming: true,
      supportsThinking: true
    }
  },
  // https://openrouter.ai/api/v1/models (verified 2026-11-18).
  {
    provider: 'openrouter',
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
    capabilities: {
      supportsJSON: true,
      supportsImages: true,
      supportsFunctions: true,
      supportsStreaming: true,
      supportsThinking: true
    }
  },
  // https://openrouter.ai/api/v1/models (verified 2026-11-18).
  {
    provider: 'openrouter',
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
    capabilities: {
      supportsJSON: true,
      supportsImages: true,
      supportsFunctions: true,
      supportsStreaming: true,
      supportsThinking: true
    }
  },
  // https://openrouter.ai/api/v1/models (verified 2026-12-23).
  {
    provider: 'openrouter',
    name: 'Gemini Helium',
    apiName: 'google/gemini-helium',
    releaseDate: '2026-12-18',
    contextWindow: 1048576,
    maxTokens: 65536,
    inputCostPerMillion: 1.5,
    outputCostPerMillion: 7.5,
    cacheReadCostPerMillion: 0.075,
    capabilities: {
      supportsJSON: true,
      supportsImages: true,
      supportsFunctions: true,
      supportsStreaming: true,
      supportsThinking: true
    }
  },
  // https://openrouter.ai/api/v1/models (verified 2026-11-18).
  {
    provider: 'openrouter',
    name: 'Gemini 4 Hydrogen',
    apiName: 'google/gemini-4-hydrogen',
    releaseDate: '2026-11-12',
    contextWindow: 1048576,
    maxTokens: 943718,
    inputCostPerMillion: 1.5,
    outputCostPerMillion: 7.5,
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
    provider: 'openrouter',
    name: 'Claude 4.5 Haiku',
    apiName: 'anthropic/claude-haiku-4.5',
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
  {
    provider: 'openrouter',
    name: 'Claude Haiku 5.5',
    apiName: 'anthropic/claude-haiku-5.5',
    releaseDate: '2026-10-07',
    contextWindow: 1000000,
    maxTokens: 128000,
    inputCostPerMillion: 0.10,
    outputCostPerMillion: 0.50,
    cacheReadCostPerMillion: 0.01,
    cacheWriteCostPerMillion: 0.125,
    capabilities: {
      supportsJSON: true,
      supportsImages: true,
      supportsFunctions: true,
      supportsStreaming: true,
      supportsThinking: true
    }
  },
  {
    provider: 'openrouter',
    name: 'Claude Opus 4.6',
    apiName: 'anthropic/claude-opus-4.6',
    contextWindow: 200000,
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
  {
    provider: 'openrouter',
    name: 'Claude Opus 4.6 (1M)',
    apiName: 'anthropic/claude-opus-4.6',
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
  {
    provider: 'openrouter',
    name: 'Claude Opus 4.7',
    apiName: 'anthropic/claude-opus-4.7',
    contextWindow: 200000,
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
  {
    provider: 'openrouter',
    name: 'Claude Opus 4.7 (1M)',
    apiName: 'anthropic/claude-opus-4.7',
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
  {
    provider: 'openrouter',
    name: 'Claude Opus 4.8',
    apiName: 'anthropic/claude-opus-4.8',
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
  // https://openrouter.ai/api/v1/models (verified 2026-12-23).
  {
    provider: 'openrouter',
    name: 'Claude Opus 5.6',
    apiName: 'anthropic/claude-opus-5.6',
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
  {
    provider: 'openrouter',
    name: 'Claude Opus 5.5',
    apiName: 'anthropic/claude-opus-5.5',
    releaseDate: '2026-09-22',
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
  // https://openrouter.ai/api/v1/models (verified 2026-11-10)
  {
    provider: 'openrouter',
    name: 'Claude Fable 5.2',
    apiName: 'anthropic/claude-fable-5.2',
    releaseDate: '2026-11-09',
    contextWindow: 1000000,
    maxTokens: 128000,
    inputCostPerMillion: 8.00,
    outputCostPerMillion: 40.00,
    cacheReadCostPerMillion: 0.20,
    cacheWriteCostPerMillion: 10.00,
    capabilities: {
      supportsJSON: true,
      supportsImages: true,
      supportsFunctions: true,
      supportsStreaming: true,
      supportsThinking: true
    }
  },
  {
    provider: 'openrouter',
    name: 'Claude Fable 5.1',
    apiName: 'anthropic/claude-fable-5.1',
    releaseDate: '2026-09-01',
    contextWindow: 1000000,
    maxTokens: 128000,
    inputCostPerMillion: 10.00,
    outputCostPerMillion: 50.00,
    cacheReadCostPerMillion: 0.25,
    cacheWriteCostPerMillion: 12.50,
    capabilities: {
      supportsJSON: true,
      supportsImages: true,
      supportsFunctions: true,
      supportsStreaming: true,
      supportsThinking: true
    }
  },
  {
    provider: 'openrouter',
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
    provider: 'openrouter',
    name: 'Claude Sonnet 4.6',
    apiName: 'anthropic/claude-sonnet-4.6',
    contextWindow: 200000,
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
    provider: 'openrouter',
    name: 'Claude Sonnet 4.6 (1M)',
    apiName: 'anthropic/claude-sonnet-4.6',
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
    provider: 'openrouter',
    name: 'Claude Sonnet 5',
    apiName: 'anthropic/claude-sonnet-5',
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
  // https://openrouter.ai/api/v1/models (verified 2026-12-23).
  {
    provider: 'openrouter',
    name: 'Claude Sonnet 5.6',
    apiName: 'anthropic/claude-sonnet-5.6',
    releaseDate: '2026-12-21',
    contextWindow: 1000000,
    maxTokens: 128000,
    inputCostPerMillion: 2.00,
    outputCostPerMillion: 10.00,
    cacheReadCostPerMillion: 0.1,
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
    provider: 'openrouter',
    name: 'Claude Sonnet 5.5',
    apiName: 'anthropic/claude-sonnet-5.5',
    releaseDate: '2026-09-28',
    contextWindow: 1000000,
    maxTokens: 128000,
    inputCostPerMillion: 2.00,
    outputCostPerMillion: 10.00,
    cacheReadCostPerMillion: 0.1,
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
    // OpenRouter /api/v1/models snapshot, 2026-10-07. The tilde is part
    // of the wire id. This alias follows the latest DeepSeek Flash model;
    // re-check pricing and capabilities when releasing.
    // Keep the 64K output cap used by our other DeepSeek entries;
    // the current gateway completion ceiling is 393216 tokens.
    provider: 'openrouter',
    name: 'DeepSeek Flash Latest',
    apiName: '~deepseek/deepseek-flash-latest',
    contextWindow: 1048576,
    maxTokens: 65536,
    inputCostPerMillion: 0.006,
    outputCostPerMillion: 0.5,
    cacheReadCostPerMillion: 0.005,
    capabilities: {
      supportsJSON: true,
      supportsImages: true,
      supportsFunctions: true,
      supportsStreaming: true,
      supportsThinking: true
    }
  },
  {
    // OpenRouter /api/v1/models snapshot, 2026-10-07. The tilde is part
    // of the wire id. This alias follows the latest DeepSeek Pro model;
    // re-check pricing and capabilities when releasing.
    // Keep the 64K output cap used by our other DeepSeek entries;
    // the current gateway completion ceiling is 393216 tokens.
    provider: 'openrouter',
    name: 'DeepSeek Pro Latest',
    apiName: '~deepseek/deepseek-pro-latest',
    contextWindow: 1048576,
    maxTokens: 65536,
    inputCostPerMillion: 0.0927,
    outputCostPerMillion: 8.0,
    cacheReadCostPerMillion: 0.0927,
    capabilities: {
      supportsJSON: true,
      supportsImages: false,
      supportsFunctions: true,
      supportsStreaming: true,
      supportsThinking: true
    }
  },
  {
    // GA snapshot of DeepSeek V4 Pro (released 2026-08-13). On the direct
    // DeepSeek API the undated `deepseek-v4-pro` alias already resolves to this
    // same snapshot; OpenRouter serves the dated id separately from its own
    // undated `deepseek/deepseek-v4-pro` route, which is priced higher.
    // Text-only — no image input. maxTokens is capped at 64K rather than the
    // API's 384K ceiling, matching the DeepSeek direct entries (downstream
    // buildLLMResponse safety).
    // Pricing note: DeepSeek switches to peak/off-peak billing on 2026-08-16
    // 16:00 UTC, with off-peak at half the peak rate. Revisit then.
    provider: 'openrouter',
    name: 'DeepSeek V4 Pro 0813',
    apiName: 'deepseek/deepseek-v4-pro-0813',
    releaseDate: '2026-08-13',
    contextWindow: 1048576,
    maxTokens: 65536,
    inputCostPerMillion: 0.103,
    outputCostPerMillion: 4.11,
    capabilities: {
      supportsJSON: true,
      supportsImages: false,
      supportsFunctions: true,
      supportsStreaming: true,
      supportsThinking: true
    }
  },
  // https://openrouter.ai/api/v1/models (verified 2026-12-23).
  // Many hosts at different prices; the listing shows the cheapest. Output is capped
  // at 64K like our other DeepSeek entries.
  {
    provider: 'openrouter',
    name: 'DeepSeek V4.1 Flash 1214',
    apiName: 'deepseek/deepseek-v4.1-flash-1214',
    releaseDate: '2026-12-14',
    contextWindow: 1048576,
    maxTokens: 65536,
    inputCostPerMillion: 0.012,
    outputCostPerMillion: 0.12,
    cacheReadCostPerMillion: 0.01,
    capabilities: {
      supportsJSON: true,
      supportsImages: true,
      supportsFunctions: true,
      supportsStreaming: true,
      supportsThinking: true
    }
  },
  {
    provider: 'openrouter',
    name: 'DeepSeek V4.1 Flash',
    apiName: 'deepseek/deepseek-v4.1-flash',
    releaseDate: '2026-09-10',
    contextWindow: 1048576,
    maxTokens: 943718,
    inputCostPerMillion: 0.045,
    outputCostPerMillion: 0.5,
    cacheReadCostPerMillion: 0.018,
    capabilities: {
      supportsJSON: true,
      supportsImages: true,
      supportsFunctions: true,
      supportsStreaming: true,
      supportsThinking: true
    }
  },
  {
    provider: 'openrouter',
    name: 'GLM 5.1',
    apiName: 'z-ai/glm-5.1',
    contextWindow: 204800,
    maxTokens: 65536,
    inputCostPerMillion: 1.4,
    outputCostPerMillion: 4.4,
    capabilities: {
      supportsJSON: true,
      supportsImages: false,
      supportsFunctions: true,
      supportsStreaming: true,
      supportsThinking: true
    }
  },
  {
    provider: 'openrouter',
    name: 'GLM 5.2',
    apiName: 'z-ai/glm-5.2',
    contextWindow: 1048576,
    maxTokens: 128000,
    inputCostPerMillion: 0.006,
    outputCostPerMillion: 6.8,
    capabilities: {
      supportsJSON: true,
      supportsImages: false,
      supportsFunctions: true,
      supportsStreaming: true,
      supportsThinking: true
    }
  },
  // https://openrouter.ai/api/v1/models (verified 2026-12-23).
  {
    provider: 'openrouter',
    name: 'GLM 5.4',
    apiName: 'z-ai/glm-5.4',
    releaseDate: '2026-12-01',
    contextWindow: 1048576,
    maxTokens: 131072,
    inputCostPerMillion: 1.4,
    outputCostPerMillion: 4.4,
    cacheReadCostPerMillion: 0.26,
    capabilities: {
      supportsJSON: true,
      supportsImages: true,
      supportsFunctions: true,
      supportsStreaming: true,
      supportsThinking: true
    }
  },
  {
    provider: 'openrouter',
    name: 'GLM 5.3',
    apiName: 'z-ai/glm-5.3',
    releaseDate: '2026-08-14',
    contextWindow: 1048576,
    maxTokens: 131072,
    inputCostPerMillion: 0.0699,
    outputCostPerMillion: 1.4,
    capabilities: {
      supportsJSON: true,
      supportsImages: false,
      supportsFunctions: true,
      supportsStreaming: true,
      supportsThinking: true
    }
  },
  {
    // OpenRouter's model page advertises a 1.31M window, but the top serving
    // provider caps at 1,048,576 — claim the cap, not the aspiration.
    provider: 'openrouter',
    name: 'GLM 5.3 Flash',
    apiName: 'z-ai/glm-5.3-flash',
    releaseDate: '2026-08-26',
    contextWindow: 1048576,
    maxTokens: 131072,
    inputCostPerMillion: 0.15,
    outputCostPerMillion: 0.5,
    capabilities: {
      supportsJSON: true,
      supportsImages: true,
      supportsFunctions: true,
      supportsStreaming: true,
      supportsThinking: true
    }
  },
  {
    provider: 'openrouter',
    name: 'GLM 5V Turbo',
    apiName: 'z-ai/glm-5v-turbo',
    contextWindow: 202752,
    maxTokens: 65536,
    inputCostPerMillion: 1.20,
    outputCostPerMillion: 4.00,
    capabilities: {
      supportsJSON: true,
      supportsImages: true,
      supportsFunctions: true,
      supportsStreaming: true,
      supportsThinking: true
    }
  },
  {
    provider: 'openrouter',
    name: 'Gemini 3.1 Pro Preview',
    apiName: 'google/gemini-3.1-pro-preview',
    contextWindow: 1048576,
    maxTokens: 65536,
    inputCostPerMillion: 2.00,
    outputCostPerMillion: 12.00,
    cacheReadCostPerMillion: 0.20,
    capabilities: {
      supportsJSON: true,
      supportsImages: true,
      supportsFunctions: true,
      supportsStreaming: true,
      supportsThinking: true
    }
  },
  {
    provider: 'openrouter',
    name: 'Gemini 3.5 Flash',
    apiName: 'google/gemini-3.5-flash',
    contextWindow: 1048576,
    maxTokens: 65536,
    inputCostPerMillion: 1.50,
    outputCostPerMillion: 9.00,
    cacheReadCostPerMillion: 0.15,
    capabilities: {
      supportsJSON: true,
      supportsImages: true,
      supportsFunctions: true,
      supportsStreaming: true,
      supportsThinking: true
    }
  },
  {
    provider: 'openrouter',
    name: 'Gemini 3.5 Flash-Lite',
    apiName: 'google/gemini-3.5-flash-lite',
    contextWindow: 1048576,
    maxTokens: 65536,
    inputCostPerMillion: 0.30,
    outputCostPerMillion: 2.50,
    cacheReadCostPerMillion: 0.03,
    capabilities: {
      supportsJSON: true,
      supportsImages: true,
      supportsFunctions: true,
      supportsStreaming: true,
      supportsThinking: true
    }
  },
  {
    // OpenRouter listing (api/v1/models, Sep 2026): $0.75/$3.75, cache read
    // $0.075 — Google's introductory rate through Dec 31, 2026; doubles on
    // Jan 1, 2027. The usage frame carries OpenRouter's own price anyway
    // (`providerCost` wins over these rates), so promos show up in spend.
    provider: 'openrouter',
    name: 'Gemini 3.8 Flash',
    apiName: 'google/gemini-3.8-flash',
    releaseDate: '2026-09-02',
    contextWindow: 1048576,
    maxTokens: 65536,
    inputCostPerMillion: 0.825,
    outputCostPerMillion: 4.125,
    cacheReadCostPerMillion: 0.0825,
    capabilities: {
      supportsJSON: true,
      supportsImages: true,
      supportsFunctions: true,
      supportsStreaming: true,
      supportsThinking: true
    }
  },
  // https://openrouter.ai/api/v1/models (verified 2026-11-10)
  {
    provider: 'openrouter',
    name: 'Gemini 4 Carbon',
    apiName: 'google/gemini-4-carbon',
    releaseDate: '2026-11-10',
    contextWindow: 1048576,
    maxTokens: 943718,
    inputCostPerMillion: 4.0,
    outputCostPerMillion: 20.0,
    cacheReadCostPerMillion: 0.2,
    capabilities: {
      supportsJSON: true,
      supportsImages: true,
      supportsFunctions: true,
      supportsStreaming: true,
      supportsThinking: true
    }
  },
  {
    provider: 'openrouter',
    name: 'GPT-5.2',
    apiName: 'openai/gpt-5.2',
    contextWindow: 400000,
    maxTokens: 128000,
    inputCostPerMillion: 1.75,
    outputCostPerMillion: 14.00,
    capabilities: {
      supportsJSON: true,
      supportsImages: true,
      supportsFunctions: true,
      supportsStreaming: true,
      supportsThinking: true
    }
  },
  {
    provider: 'openrouter',
    name: 'GPT-5.2 Pro',
    apiName: 'openai/gpt-5.2-pro',
    contextWindow: 400000,
    maxTokens: 128000,
    inputCostPerMillion: 21.00,
    outputCostPerMillion: 168.00,
    capabilities: {
      supportsJSON: true,
      supportsImages: true,
      supportsFunctions: true,
      supportsStreaming: true,
      supportsThinking: true
    }
  },
  {
    provider: 'openrouter',
    name: 'GPT-5.3 Codex',
    apiName: 'openai/gpt-5.3-codex',
    contextWindow: 400000,
    maxTokens: 16384,
    inputCostPerMillion: 1.75,
    outputCostPerMillion: 14.00,
    capabilities: {
      supportsJSON: true,
      supportsImages: true,
      supportsFunctions: true,
      supportsStreaming: true,
      supportsThinking: true
    }
  },
  {
    provider: 'openrouter',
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
    provider: 'openrouter',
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
    provider: 'openrouter',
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
  {
    provider: 'openrouter',
    name: 'GPT-5.4 Pro',
    apiName: 'openai/gpt-5.4-pro',
    contextWindow: 1050000,
    maxTokens: 128000,
    inputCostPerMillion: 30.00,
    outputCostPerMillion: 180.00,
    capabilities: {
      supportsJSON: false,
      supportsImages: true,
      supportsFunctions: true,
      supportsStreaming: true,
      supportsThinking: true
    }
  },
  {
    provider: 'openrouter',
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
    provider: 'openrouter',
    name: 'GPT-5.5 Pro',
    apiName: 'openai/gpt-5.5-pro',
    contextWindow: 1050000,
    maxTokens: 128000,
    inputCostPerMillion: 30.00,
    outputCostPerMillion: 180.00,
    capabilities: {
      supportsJSON: false,
      supportsImages: true,
      supportsFunctions: true,
      supportsStreaming: true,
      supportsThinking: true
    }
  },
  {
    provider: 'openrouter',
    name: 'GPT-5.6 Luna',
    apiName: 'openai/gpt-5.6-luna',
    contextWindow: 1050000,
    maxTokens: 128000,
    inputCostPerMillion: 0.2,
    outputCostPerMillion: 1.2,
    capabilities: {
      supportsJSON: true,
      supportsImages: true,
      supportsFunctions: true,
      supportsStreaming: true,
      supportsThinking: true
    }
  },
  {
    provider: 'openrouter',
    name: 'GPT-5.6 Luna Pro',
    apiName: 'openai/gpt-5.6-luna-pro',
    contextWindow: 1050000,
    maxTokens: 128000,
    inputCostPerMillion: 0.2,
    outputCostPerMillion: 1.2,
    capabilities: {
      supportsJSON: true,
      supportsImages: true,
      supportsFunctions: true,
      supportsStreaming: true,
      supportsThinking: true
    }
  },
  {
    provider: 'openrouter',
    name: 'GPT-5.6 Sol',
    apiName: 'openai/gpt-5.6-sol',
    contextWindow: 1050000,
    maxTokens: 128000,
    inputCostPerMillion: 5.0,
    outputCostPerMillion: 30.0,
    capabilities: {
      supportsJSON: true,
      supportsImages: true,
      supportsFunctions: true,
      supportsStreaming: true,
      supportsThinking: true
    }
  },
  {
    provider: 'openrouter',
    name: 'GPT-5.6 Sol Pro',
    apiName: 'openai/gpt-5.6-sol-pro',
    contextWindow: 1050000,
    maxTokens: 128000,
    inputCostPerMillion: 5.0,
    outputCostPerMillion: 30.0,
    capabilities: {
      supportsJSON: true,
      supportsImages: true,
      supportsFunctions: true,
      supportsStreaming: true,
      supportsThinking: true
    }
  },
  {
    provider: 'openrouter',
    name: 'GPT-5.6 Terra',
    apiName: 'openai/gpt-5.6-terra',
    contextWindow: 1050000,
    maxTokens: 128000,
    inputCostPerMillion: 2.0,
    outputCostPerMillion: 12.0,
    capabilities: {
      supportsJSON: true,
      supportsImages: true,
      supportsFunctions: true,
      supportsStreaming: true,
      supportsThinking: true
    }
  },
  {
    provider: 'openrouter',
    name: 'GPT-5.6 Terra Pro',
    apiName: 'openai/gpt-5.6-terra-pro',
    contextWindow: 1050000,
    maxTokens: 128000,
    inputCostPerMillion: 2.0,
    outputCostPerMillion: 12.0,
    capabilities: {
      supportsJSON: true,
      supportsImages: true,
      supportsFunctions: true,
      supportsStreaming: true,
      supportsThinking: true
    }
  },
  // https://openrouter.ai/openai/gpt-6-astra
  {
    provider: 'openrouter',
    name: 'GPT-6 Astra',
    apiName: 'openai/gpt-6-astra',
    contextWindow: 1050000,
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
  // https://openrouter.ai/openai/gpt-6-luna
  {
    provider: 'openrouter',
    name: 'GPT-6 Luna',
    apiName: 'openai/gpt-6-luna',
    contextWindow: 1050000,
    maxTokens: 128000,
    inputCostPerMillion: 0.10,
    outputCostPerMillion: 0.50,
    cacheReadCostPerMillion: 0.01,
    cacheWriteCostPerMillion: 0.125,
    capabilities: {
      supportsJSON: true,
      supportsImages: true,
      supportsFunctions: true,
      supportsStreaming: true,
      supportsThinking: true
    }
  },
  // https://openrouter.ai/openai/gpt-6-sol
  {
    provider: 'openrouter',
    name: 'GPT-6 Sol',
    apiName: 'openai/gpt-6-sol',
    contextWindow: 1050000,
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
    provider: 'openrouter',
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
  {
    provider: 'openrouter',
    name: 'GPT-6.1 Terra',
    apiName: 'openai/gpt-6.1-terra',
    releaseDate: '2026-10-26',
    contextWindow: 1050000,
    maxTokens: 128000,
    inputCostPerMillion: 1.0,
    outputCostPerMillion: 5.0,
    cacheReadCostPerMillion: 0.05,
    capabilities: {
      supportsJSON: true,
      supportsImages: true,
      supportsFunctions: true,
      supportsStreaming: true,
      supportsThinking: true
    }
  },
  {
    provider: 'openrouter',
    name: 'Kimi K2.7 Code',
    apiName: 'moonshotai/kimi-k2.7-code',
    contextWindow: 262144,
    maxTokens: 16384,
    inputCostPerMillion: 0.6,
    outputCostPerMillion: 3.50,
    capabilities: {
      supportsJSON: true,
      supportsImages: true,
      supportsFunctions: true,
      supportsStreaming: true,
      supportsThinking: true
    }
  },
  {
    provider: 'openrouter',
    name: 'Kimi K3',
    apiName: 'moonshotai/kimi-k3',
    releaseDate: '2026-07-16',
    contextWindow: 1048576,
    maxTokens: 131072,
    inputCostPerMillion: 0.192,
    outputCostPerMillion: 16.0,
    capabilities: {
      supportsJSON: true,
      supportsImages: true,
      supportsFunctions: true,
      supportsStreaming: true,
      supportsThinking: true
    }
  },
  {
    provider: 'openrouter',
    name: 'Kimi K3.1 Pro',
    apiName: 'moonshotai/kimi-k3.1-pro',
    releaseDate: '2026-10-23',
    contextWindow: 1048576,
    maxTokens: 943718,
    inputCostPerMillion: 2.0,
    outputCostPerMillion: 10.0,
    cacheReadCostPerMillion: 0.2,
    capabilities: {
      supportsJSON: true,
      supportsImages: true,
      supportsFunctions: true,
      supportsStreaming: true,
      supportsThinking: true
    }
  },
  {
    provider: 'openrouter',
    name: 'MiMo-V2.6-Flash',
    apiName: 'xiaomi/mimo-v2.6-flash',
    releaseDate: '2026-09-21',
    contextWindow: 1050000,
    maxTokens: 131072,
    inputCostPerMillion: 0.14,
    outputCostPerMillion: 0.28,
    cacheReadCostPerMillion: 0.0028,
    capabilities: {
      supportsJSON: true,
      supportsImages: true,
      supportsFunctions: true,
      supportsStreaming: true,
      supportsThinking: true
    }
  },
  {
    provider: 'openrouter',
    name: 'MiMo-V2.6-Pro',
    apiName: 'xiaomi/mimo-v2.6-pro',
    releaseDate: '2026-09-21',
    contextWindow: 1050000,
    maxTokens: 131072,
    inputCostPerMillion: 0.435,
    outputCostPerMillion: 0.87,
    cacheReadCostPerMillion: 0.0036,
    capabilities: {
      supportsJSON: true,
      supportsImages: true,
      supportsFunctions: true,
      supportsStreaming: true,
      supportsThinking: true
    }
  },
  // https://openrouter.ai/api/v1/models (verified 2026-12-23).
  {
    provider: 'openrouter',
    name: 'MiniMax M4',
    apiName: 'minimax/minimax-m4',
    releaseDate: '2026-12-03',
    contextWindow: 1048576,
    maxTokens: 524288,
    inputCostPerMillion: 0.8,
    outputCostPerMillion: 3.1,
    cacheReadCostPerMillion: 0.05,
    capabilities: {
      supportsJSON: true,
      supportsImages: true,
      supportsFunctions: true,
      supportsStreaming: true,
      supportsThinking: true
    }
  },
  {
    provider: 'openrouter',
    name: 'MiniMax M3.1 Flash',
    apiName: 'minimax/minimax-m3.1-flash',
    releaseDate: '2026-10-18',
    contextWindow: 1048576,
    maxTokens: 524288,
    inputCostPerMillion: 0.15,
    outputCostPerMillion: 0.6,
    cacheReadCostPerMillion: 0.015,
    capabilities: {
      supportsJSON: true,
      supportsImages: true,
      supportsFunctions: true,
      supportsStreaming: true,
      supportsThinking: true
    }
  },
  // https://openrouter.ai/api/v1/models (verified 2026-12-23).
  {
    provider: 'openrouter',
    name: 'Mistral 5 Flash',
    apiName: 'mistralai/mistral-5-flash',
    releaseDate: '2026-12-17',
    contextWindow: 1048576,
    maxTokens: 262144,
    inputCostPerMillion: 0.084,
    outputCostPerMillion: 0.24,
    cacheReadCostPerMillion: 0.01,
    capabilities: {
      supportsJSON: true,
      supportsImages: true,
      supportsFunctions: true,
      supportsStreaming: true,
      supportsThinking: true
    }
  },
  {
    // OpenRouter /api/v1/models, 2026-10-08. Preview promotional pricing;
    // recheck before release: https://openrouter.ai/mistralai/mistral-large-4-0
    provider: 'openrouter',
    name: 'Mistral Large 4',
    apiName: 'mistralai/mistral-large-4-0',
    releaseDate: '2026-10-06',
    contextWindow: 1048576,
    maxTokens: 262144,
    inputCostPerMillion: 0.7,
    outputCostPerMillion: 2.1,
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
    provider: 'openrouter',
    name: 'Qwen3.5-27B',
    apiName: 'qwen/qwen3.5-27b',
    contextWindow: 262144,
    maxTokens: 65536,
    inputCostPerMillion: 0.26,
    outputCostPerMillion: 2.6,
    capabilities: {
      supportsJSON: true,
      supportsImages: true,
      supportsFunctions: true,
      supportsStreaming: true,
      supportsThinking: true
    }
  },
  // https://openrouter.ai/api/v1/models (verified 2026-12-23).
  {
    provider: 'openrouter',
    name: 'Qwen4 Max',
    apiName: 'qwen/qwen4-max',
    releaseDate: '2026-11-15',
    contextWindow: 1000000,
    maxTokens: 131072,
    inputCostPerMillion: 1.425,
    outputCostPerMillion: 4.275,
    cacheReadCostPerMillion: 0.0713,
    cacheWriteCostPerMillion: 1.7812,
    capabilities: {
      supportsJSON: true,
      supportsImages: true,
      supportsFunctions: true,
      supportsStreaming: true,
      supportsThinking: true
    }
  },
  // https://openrouter.ai/api/v1/models (verified 2026-12-23).
  {
    provider: 'openrouter',
    name: 'Qwen4 35B A3B',
    apiName: 'qwen/qwen4-35b-a3b',
    releaseDate: '2026-12-03',
    contextWindow: 1048576,
    maxTokens: 65536,
    inputCostPerMillion: 0.02,
    outputCostPerMillion: 0.15,
    capabilities: {
      supportsJSON: true,
      supportsImages: true,
      supportsFunctions: true,
      supportsStreaming: true,
      supportsThinking: true
    }
  },
  {
    provider: 'openrouter',
    name: 'Qwen3.8 27B',
    apiName: 'qwen/qwen3.8-27b',
    releaseDate: '2026-08-14',
    contextWindow: 1024000,
    maxTokens: 131072,
    inputCostPerMillion: 0.15,
    outputCostPerMillion: 1.875,
    capabilities: {
      supportsJSON: true,
      supportsImages: true,
      supportsFunctions: true,
      supportsStreaming: true,
      supportsThinking: true
    }
  },
  // Qwen3.8 Flash is held back until its upstream capacity stabilizes: on
  // 2026-08-27 (launch week) Alibaba's shared pool 429'd 33 of 37 eval
  // scenarios. The id, metadata and a live smoke pass are verified — re-enable
  // once the endpoint is reliably reachable.
  // {
  //   provider: 'openrouter',
  //   name: 'Qwen3.8 Flash',
  //   apiName: 'qwen/qwen3.8-flash',
  //   contextWindow: 1000000,
  //   maxTokens: 131072,
  //   inputCostPerMillion: 0.15,
  //   outputCostPerMillion: 0.47,
  //   capabilities: {
  //     supportsJSON: true,
  //     supportsImages: true,
  //     supportsFunctions: true,
  //     supportsStreaming: true,
  //     supportsThinking: true
  //   }
  // },
];

export const OPENROUTER_DEFAULT_MODEL = 'openai/gpt-5.6-sol';
