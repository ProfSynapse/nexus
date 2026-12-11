/**
 * OpenAI Codex Model Specifications
 * Location: src/services/llm/adapters/openai-codex/OpenAICodexModels.ts
 *
 * Defines models available through the Codex endpoint (ChatGPT subscription).
 * All costs are $0 since these models are included in the user's ChatGPT
 * subscription — no per-token API billing.
 *
 * Used by: ModelRegistry (AI_MODELS), OpenAICodexAdapter, ProviderManager
 */

import { ModelSpec } from '../modelTypes';

export const OPENAI_CODEX_MODELS: ModelSpec[] = [
  // Codex model catalog (default context, ChatGPT subscription) (verified 2026-12-11).
  {
    provider: 'openai-codex',
    name: 'GPT-6.3 Astra',
    apiName: 'gpt-6.3-astra',
    releaseDate: '2026-12-11',
    contextWindow: 272000,
    maxTokens: 128000,
    inputCostPerMillion: 0,
    outputCostPerMillion: 0,
    cacheReadCostPerMillion: 0,
    supportsSamplingParams: false,
    capabilities: {
      supportsJSON: true,
      supportsAudioInput: true,
      supportsImages: true,
      supportsFunctions: true,
      supportsStreaming: true,
      supportsThinking: true
    }
  },
  // https://learn.chatgpt.com/docs/whats-new/gpt-62-astra-sol (verified 2026-11-18).
  {
    provider: 'openai-codex',
    name: 'GPT-6.2 Sol',
    apiName: 'gpt-6.2-sol',
    releaseDate: '2026-11-17',
    contextWindow: 1050000,
    maxTokens: 128000,
    inputCostPerMillion: 0,
    outputCostPerMillion: 0,
    cacheReadCostPerMillion: 0,
    supportsSamplingParams: false,
    capabilities: {
      supportsJSON: true,
      supportsImages: true,
      supportsFunctions: true,
      supportsStreaming: true,
      supportsThinking: true
    }
  },
  // https://learn.chatgpt.com/docs/whats-new/gpt-62-astra-sol (verified 2026-11-18).
  {
    provider: 'openai-codex',
    name: 'GPT-6.2 Astra',
    apiName: 'gpt-6.2-astra',
    releaseDate: '2026-11-17',
    contextWindow: 1050000,
    maxTokens: 128000,
    inputCostPerMillion: 0,
    outputCostPerMillion: 0,
    cacheReadCostPerMillion: 0,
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
    provider: 'openai-codex',
    name: 'GPT-6.1 Sol',
    apiName: 'gpt-6.1-sol',
    releaseDate: '2026-09-29',
    contextWindow: 1050000,
    maxTokens: 128000,
    inputCostPerMillion: 0,
    outputCostPerMillion: 0,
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
    provider: 'openai-codex',
    name: 'GPT-6.1 Terra',
    apiName: 'gpt-6.1-terra',
    releaseDate: '2026-10-13',
    contextWindow: 1050000,
    maxTokens: 128000,
    inputCostPerMillion: 0,
    outputCostPerMillion: 0,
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
    provider: 'openai-codex',
    name: 'GPT-6 Astra',
    apiName: 'gpt-6-astra',
    contextWindow: 1050000,
    maxTokens: 128000,
    inputCostPerMillion: 0,
    outputCostPerMillion: 0,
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
    provider: 'openai-codex',
    name: 'GPT-6 Sol',
    apiName: 'gpt-6-sol',
    contextWindow: 1050000,
    maxTokens: 128000,
    inputCostPerMillion: 0,
    outputCostPerMillion: 0,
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
    provider: 'openai-codex',
    name: 'GPT-6 Luna',
    apiName: 'gpt-6-luna',
    contextWindow: 1050000,
    maxTokens: 128000,
    inputCostPerMillion: 0,
    outputCostPerMillion: 0,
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
    provider: 'openai-codex',
    name: 'GPT-5.6 Sol',
    apiName: 'gpt-5.6-sol',
    contextWindow: 1050000,
    maxTokens: 128000,
    inputCostPerMillion: 0,
    outputCostPerMillion: 0,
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
    provider: 'openai-codex',
    name: 'GPT-5.6 Terra',
    apiName: 'gpt-5.6-terra',
    contextWindow: 1050000,
    maxTokens: 128000,
    inputCostPerMillion: 0,
    outputCostPerMillion: 0,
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
    provider: 'openai-codex',
    name: 'GPT-5.6 Luna',
    apiName: 'gpt-5.6-luna',
    contextWindow: 1050000,
    maxTokens: 128000,
    inputCostPerMillion: 0,
    outputCostPerMillion: 0,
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
    provider: 'openai-codex',
    name: 'GPT-5.5',
    apiName: 'gpt-5.5',
    contextWindow: 400000,
    maxTokens: 128000,
    inputCostPerMillion: 0,
    outputCostPerMillion: 0,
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
    provider: 'openai-codex',
    name: 'GPT-5.4',
    apiName: 'gpt-5.4',
    contextWindow: 1050000,
    maxTokens: 128000,
    inputCostPerMillion: 0,
    outputCostPerMillion: 0,
    capabilities: {
      supportsJSON: true,
      supportsImages: true,
      supportsFunctions: true,
      supportsStreaming: true,
      supportsThinking: true
    }
  },
  {
    provider: 'openai-codex',
    name: 'GPT-5.3 Codex',
    apiName: 'gpt-5.3-codex',
    contextWindow: 400000,
    maxTokens: 128000,
    inputCostPerMillion: 0,
    outputCostPerMillion: 0,
    capabilities: {
      supportsJSON: true,
      supportsImages: true,
      supportsFunctions: true,
      supportsStreaming: true,
      supportsThinking: false
    }
  },
  {
    provider: 'openai-codex',
    name: 'GPT-5.2',
    apiName: 'gpt-5.2',
    contextWindow: 400000,
    maxTokens: 128000,
    inputCostPerMillion: 0,
    outputCostPerMillion: 0,
    capabilities: {
      supportsJSON: true,
      supportsImages: true,
      supportsFunctions: true,
      supportsStreaming: true,
      supportsThinking: false
    }
  },
];

export const OPENAI_CODEX_DEFAULT_MODEL = 'gpt-5.6-sol';
