/**
 * Shared model type definitions
 * Updated June 17, 2025
 */

/** Rates applied to an entire request when its prompt reaches minPromptTokens. */
export interface PromptPricingTier {
  minPromptTokens: number;
  inputCostPerMillion: number;
  outputCostPerMillion: number;
  cacheReadCostPerMillion?: number;
  cacheWriteCostPerMillion?: number;
}

export interface ModelSpec {
  /** Provider name (openai, google, anthropic, etc.) */
  provider: string;
  /** Human-readable model name */
  name: string;
  /** API identifier used in requests */
  apiName: string;
  /** Provider-published model release date in YYYY-MM-DD format. */
  releaseDate?: string;
  /** Context window size in tokens */
  contextWindow: number;
  /** Published maximum output tokens. Omit when the provider does not publish a ceiling. */
  maxTokens?: number;
  /** Input cost per million tokens in USD */
  inputCostPerMillion: number;
  /** Output cost per million tokens in USD */
  outputCostPerMillion: number;
  /** Cache-read (cache hit) input cost per million tokens in USD. Omit if the provider has no discount. */
  cacheReadCostPerMillion?: number;
  /** Cache-write (cache creation) input cost per million tokens in USD. Omit if the provider does not charge one. */
  cacheWriteCostPerMillion?: number;
  /** Optional prompt-length rates; threshold counts fresh, cache-read and cache-write input tokens. */
  promptPricingTiers?: PromptPricingTier[];
  /** Model capabilities */
  capabilities: {
    supportsJSON: boolean;
    supportsAudioInput?: boolean;
    supportsVideoInput?: boolean;
    supportsImages: boolean;
    supportsFunctions: boolean;
    supportsStreaming: boolean;
    supportsThinking: boolean;
  };
  /**
   * Set to false for models that reject `temperature` and `top_p` with a 400.
   * Omitted means the model accepts them. The OpenAI, OpenAI Codex, and
   * Anthropic adapters drop both parameters when this is false; OpenRouter
   * drops unsupported parameters itself, so its entries leave this unset.
   */
  supportsSamplingParams?: boolean;
  /** Google models with thinking levels and bounded foreground generation. */
  googleGeneration?: {
    thinkingLevels: Array<'low' | 'medium' | 'high' | 'xhigh'>;
    maxStreamingTokens: number;
  };
  /** Optional beta headers required for this model (Anthropic only) */
  betaHeaders?: string[];
}
