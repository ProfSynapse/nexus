/**
 * Google Model Specifications
 * Updated December 2026 — added Gemini Helium.
 *
 * Gemini 3.6, 3.7 and 3.8 Flash pricing is Google's introductory rate
 * ($0.75/$3.75 per 1M, cache read $0.075) which holds through December 31,
 * 2026; it doubles to $1.50/$7.50 (cache read $0.15) on January 1, 2027.
 * Revisit then. (3.6 was wrongly carried at the post-promo price until
 * September 2026 — both Google's page and OpenRouter's listing say $0.75.)
 *
 * `cacheReadCostPerMillion` is the "context caching" price from
 * ai.google.dev/gemini-api/docs/pricing (implicit and explicit cache hits are
 * billed the same). Google bills no cache write per token — only hourly
 * storage for explicit caches, which the app does not create — so no
 * `cacheWriteCostPerMillion`.
 */

import { ModelSpec } from '../modelTypes';

export const GOOGLE_MODELS: ModelSpec[] = [
  // https://docs.cloud.google.com/gemini-enterprise-agent-platform/models/guides/gemini-4-neon (verified 2026-11-19).
  {
    provider: 'google',
    name: 'Gemini 4 Neon',
    apiName: 'gemini-4-neon',
    releaseDate: '2026-11-18',
    contextWindow: 1048576,
    maxTokens: 65536,
    inputCostPerMillion: 3,
    outputCostPerMillion: 15,
    cacheReadCostPerMillion: 0.15,
    supportsSamplingParams: false,
    googleGeneration: { thinkingLevels: ['low', 'medium', 'high', 'xhigh'], maxStreamingTokens: 65536 },
    capabilities: {
      supportsJSON: true,
      supportsImages: true,
      supportsAudioInput: true,
      supportsVideoInput: true,
      supportsFunctions: true,
      supportsStreaming: true,
      supportsThinking: true
    }
  },
  // Successor to Gemini 4 Hydrogen at the same price. https://aistudio.google.com/docs/models/gemini-helium
  // and /docs/pricing; authenticated models.get limits (verified 2026-12-23).
  {
    provider: 'google',
    name: 'Gemini Helium',
    apiName: 'gemini-helium',
    releaseDate: '2026-12-18',
    contextWindow: 1048576,
    maxTokens: 65536,
    inputCostPerMillion: 1.5,
    outputCostPerMillion: 7.5,
    cacheReadCostPerMillion: 0.075,
    supportsSamplingParams: false,
    googleGeneration: { thinkingLevels: ['low', 'medium', 'high', 'xhigh'], maxStreamingTokens: 65536 },
    capabilities: {
      supportsJSON: true,
      supportsImages: true,
      supportsAudioInput: true,
      supportsVideoInput: true,
      supportsFunctions: true,
      supportsStreaming: true,
      supportsThinking: true
    }
  },
  // https://aistudio.google.com/docs/models/gemini-4-hydrogen; authenticated models.get limits (verified 2026-11-18).
  {
    provider: 'google',
    name: 'Gemini 4 Hydrogen',
    apiName: 'gemini-4-hydrogen',
    releaseDate: '2026-11-12',
    contextWindow: 1048576,
    maxTokens: 65536,
    inputCostPerMillion: 1.5,
    outputCostPerMillion: 7.5,
    cacheReadCostPerMillion: 0.075,
    supportsSamplingParams: false,
    googleGeneration: { thinkingLevels: ['low', 'medium', 'high', 'xhigh'], maxStreamingTokens: 65536 },
    capabilities: {
      supportsJSON: true,
      supportsImages: true,
      supportsAudioInput: true,
      supportsVideoInput: true,
      supportsFunctions: true,
      supportsStreaming: true,
      supportsThinking: true
    }
  },
  // Limits from authenticated models.get; launch pricing from:
  // https://blog.google/innovation-and-ai/models-and-research/gemini-models/gemini-4-carbon-now-available/
  {
    provider: 'google',
    name: 'Gemini 4 Carbon',
    apiName: 'gemini-4-carbon',
    googleGeneration: { thinkingLevels: ['low', 'medium', 'high'], maxStreamingTokens: 65536 },
    releaseDate: '2026-11-10',
    // Shared input + thinking + output window. The authenticated models.get
    // listing publishes 32,768 output tokens; streaming permits an explicit
    // allowance up to 65,536 without the separate long-decode protocol.
    contextWindow: 1048576,
    maxTokens: 32768,
    // https://ai.google.dev/gemini-api/docs/pricing
    // Standard rates since December 1, 2026, when the introductory price ended.
    inputCostPerMillion: 4,
    outputCostPerMillion: 20,
    cacheReadCostPerMillion: 0.2,
    supportsSamplingParams: false,
    capabilities: {
      supportsJSON: true,
      supportsImages: true,
      supportsAudioInput: true,
      supportsVideoInput: true,
      supportsFunctions: true,
      supportsStreaming: true,
      supportsThinking: true
    }
  },

  // Gemini 3.8 models
  {
    provider: 'google',
    name: 'Gemini 3.8 Flash',
    apiName: 'gemini-3.8-flash',
    releaseDate: '2026-09-02',
    contextWindow: 1048576,
    maxTokens: 65536,
    inputCostPerMillion: 0.75,
    outputCostPerMillion: 3.75,
    cacheReadCostPerMillion: 0.075,
    capabilities: {
      supportsJSON: true,
      supportsImages: true,
      supportsAudioInput: true,
      supportsVideoInput: true,
      supportsFunctions: true,
      supportsStreaming: true,
      supportsThinking: true
    }
  },

  // Gemini 3.7 models
  {
    provider: 'google',
    name: 'Gemini 3.7 Flash',
    apiName: 'gemini-3.7-flash',
    contextWindow: 1048576,
    maxTokens: 65536,
    inputCostPerMillion: 0.75,
    outputCostPerMillion: 3.75,
    cacheReadCostPerMillion: 0.075,
    capabilities: {
      supportsJSON: true,
      supportsImages: true,
      supportsAudioInput: true,
      supportsVideoInput: true,
      supportsFunctions: true,
      supportsStreaming: true,
      supportsThinking: true
    }
  },

  // Gemini 3.6 models
  {
    provider: 'google',
    name: 'Gemini 3.6 Flash',
    apiName: 'gemini-3.6-flash',
    contextWindow: 1048576,
    maxTokens: 65536,
    inputCostPerMillion: 0.75,
    outputCostPerMillion: 3.75,
    cacheReadCostPerMillion: 0.075,
    capabilities: {
      supportsJSON: true,
      supportsImages: true,
      supportsAudioInput: true,
      supportsVideoInput: true,
      supportsFunctions: true,
      supportsStreaming: true,
      supportsThinking: true
    }
  },

  // Gemini 3.5 models
  {
    provider: 'google',
    name: 'Gemini 3.5 Flash',
    apiName: 'gemini-3.5-flash',
    contextWindow: 1048576,
    maxTokens: 65536,
    inputCostPerMillion: 1.50,
    outputCostPerMillion: 9.00,
    cacheReadCostPerMillion: 0.15,
    capabilities: {
      supportsJSON: true,
      supportsImages: true,
      supportsAudioInput: true,
      supportsVideoInput: true,
      supportsFunctions: true,
      supportsStreaming: true,
      supportsThinking: true
    }
  },
  {
    provider: 'google',
    name: 'Gemini 3.5 Flash-Lite',
    apiName: 'gemini-3.5-flash-lite',
    contextWindow: 1048576,
    maxTokens: 65536,
    inputCostPerMillion: 0.30,
    outputCostPerMillion: 2.50,
    cacheReadCostPerMillion: 0.03, // not on Google's pricing page; OpenRouter's listing (0.1× input, same as the family)
    capabilities: {
      supportsJSON: true,
      supportsImages: true,
      supportsAudioInput: true,
      supportsVideoInput: true,
      supportsFunctions: true,
      supportsStreaming: true,
      supportsThinking: true
    }
  },

  // Gemini 3.1 models
  {
    provider: 'google',
    name: 'Gemini 3.1 Pro Preview',
    apiName: 'gemini-3.1-pro-preview',
    contextWindow: 1048576,
    maxTokens: 65536,
    inputCostPerMillion: 2.00,
    outputCostPerMillion: 12.00,
    cacheReadCostPerMillion: 0.20, // ≤200k-token prompts; >200k is $0.40 (not modelled)
    capabilities: {
      supportsJSON: true,
      supportsImages: true,
      supportsAudioInput: true,
      supportsVideoInput: true,
      supportsFunctions: true,
      supportsStreaming: true,
      supportsThinking: true
    }
  },
];

export const GOOGLE_DEFAULT_MODEL = 'gemini-3.1-pro-preview';
