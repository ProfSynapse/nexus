/**
 * DeepSeek Model Specifications
 *
 * DeepSeek provides cost-efficient OpenAI-compatible models with very large
 * (1M token) context windows and a proprietary thinking-mode toggle.
 *
 * Thinking is ON unless a request sends `thinking: { type: 'disabled' }`, with
 * depth set by the top-level `reasoning_effort` body parameter; the API
 * surfaces reasoning text in `delta.reasoning_content` (streaming) or
 * `message.reasoning_content` (non-streaming). For UI/registry purposes we
 * expose a thinking variant for each base model so users can pick one or the
 * other from a single dropdown.
 */

import { ModelSpec } from '../modelTypes';

export const DEEPSEEK_MODELS: ModelSpec[] = [
  // Prices are DeepSeek's peak rates, an upper bound: requests outside
  // 01:00-04:00 and 06:00-10:00 UTC on weekdays cost half as much.
  // https://api-docs.deepseek.com/quick_start/pricing (read 2026-12-23)

  // Flash — cost-optimized, non-thinking default. `deepseek-flash` is the id
  // DeepSeek documents for its current Flash (V4.1-Flash-1214); it replaced
  // `deepseek-v4-flash`, which only survives as a temporary route to it.
  {
    provider: 'deepseek',
    name: 'DeepSeek Flash',
    apiName: 'deepseek-flash',
    contextWindow: 1_000_000,
    maxTokens: 65_536, // API supports up to 384K, capped here for safety with downstream buildLLMResponse
    inputCostPerMillion: 0.3,
    outputCostPerMillion: 1.2,
    cacheReadCostPerMillion: 0.006,
    capabilities: {
      supportsJSON: true,
      supportsImages: false,
      supportsFunctions: true,
      supportsStreaming: true,
      supportsThinking: false
    }
  },
  {
    provider: 'deepseek',
    name: 'DeepSeek Flash (Thinking)',
    apiName: 'deepseek-flash-thinking',
    contextWindow: 1_000_000,
    maxTokens: 65_536,
    inputCostPerMillion: 0.3,
    outputCostPerMillion: 1.2,
    cacheReadCostPerMillion: 0.006,
    capabilities: {
      supportsJSON: true,
      supportsImages: false,
      supportsFunctions: true,
      supportsStreaming: true,
      supportsThinking: true
    }
  },

  // Pro — higher quality. The undated id resolves to the DeepSeek-V4-Pro-0813
  // GA snapshot, so no separate dated entry is needed here.
  {
    provider: 'deepseek',
    name: 'DeepSeek V4 Pro',
    apiName: 'deepseek-v4-pro',
    releaseDate: '2026-08-13',
    contextWindow: 1_000_000,
    maxTokens: 65_536,
    inputCostPerMillion: 1.32,
    outputCostPerMillion: 3.96,
    cacheReadCostPerMillion: 0.044,
    capabilities: {
      supportsJSON: true,
      supportsImages: false,
      supportsFunctions: true,
      supportsStreaming: true,
      supportsThinking: false
    }
  },
  {
    provider: 'deepseek',
    name: 'DeepSeek V4 Pro (Thinking)',
    apiName: 'deepseek-v4-pro-thinking',
    contextWindow: 1_000_000,
    maxTokens: 65_536,
    inputCostPerMillion: 1.32,
    outputCostPerMillion: 3.96,
    cacheReadCostPerMillion: 0.044,
    capabilities: {
      supportsJSON: true,
      supportsImages: false,
      supportsFunctions: true,
      supportsStreaming: true,
      supportsThinking: true
    }
  }
];

export const DEEPSEEK_DEFAULT_MODEL = 'deepseek-flash';

/**
 * Returns true if a DeepSeek model id maps to a thinking-capable variant.
 * Used by the adapter to decide whether to send the `thinking` request param
 * when the user has enabled thinking via settings or selected a *-thinking
 * model directly.
 */
export function isDeepSeekThinkingModel(modelId: string): boolean {
  return modelId.endsWith('-thinking');
}

/**
 * Resolve the underlying API model id. DeepSeek treats
 * `deepseek-flash-thinking` as the same wire model as `deepseek-flash`
 * — the difference is the `thinking` request param. We strip the suffix
 * before sending to the wire.
 */
export function resolveDeepSeekApiModel(modelId: string): string {
  if (modelId.endsWith('-thinking')) {
    return modelId.slice(0, -'-thinking'.length);
  }
  return modelId;
}
