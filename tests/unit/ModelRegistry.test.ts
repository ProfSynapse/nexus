import { ModelRegistry, DEFAULT_MODELS } from '../../src/services/llm/adapters/ModelRegistry';

describe('ModelRegistry Claude Haiku 5.5', () => {
  const capabilities = {
    supportsJSON: true,
    supportsImages: true,
    supportsFunctions: true,
    supportsStreaming: true,
    supportsThinking: true
  };

  it('uses Anthropic’s published limits and short-prompt pricing for the direct API', () => {
    expect(ModelRegistry.findModel('anthropic', 'claude-haiku-5-5')).toEqual(expect.objectContaining({
      name: 'Claude Haiku 5.5',
      contextWindow: 1000000,
      maxTokens: 128000,
      inputCostPerMillion: 0.10,
      outputCostPerMillion: 0.50,
      cacheReadCostPerMillion: 0.01,
      cacheWriteCostPerMillion: 0.125,
      supportsSamplingParams: false,
      capabilities
    }));
  });

  it('uses the listed OpenRouter slug and subscription pricing for Claude Code', () => {
    expect(ModelRegistry.findModel('openrouter', 'anthropic/claude-haiku-5.5')).toEqual(expect.objectContaining({
      name: 'Claude Haiku 5.5',
      contextWindow: 1000000,
      maxTokens: 128000,
      inputCostPerMillion: 0.10,
      outputCostPerMillion: 0.50,
      capabilities
    }));
    expect(ModelRegistry.findModel('anthropic-claude-code', 'claude-haiku-5-5')).toEqual(expect.objectContaining({
      name: 'Claude Haiku 5.5',
      inputCostPerMillion: 0,
      outputCostPerMillion: 0,
      capabilities
    }));
  });

  it('keeps the existing provider defaults', () => {
    expect(DEFAULT_MODELS.anthropic).toBe('claude-haiku-4-5-20251001');
    expect(DEFAULT_MODELS['anthropic-claude-code']).toBe('claude-sonnet-5');
    expect(DEFAULT_MODELS.openrouter).toBe('openai/gpt-5.6-sol');
  });
});

describe('ModelRegistry Claude Opus 4.8 models', () => {
  it('registers Claude Opus 4.8 for Anthropic', () => {
    expect(ModelRegistry.findModel('anthropic', 'claude-opus-4-8')).toEqual(expect.objectContaining({
      name: 'Claude Opus 4.8',
      contextWindow: 1000000,
      maxTokens: 128000,
      inputCostPerMillion: 5,
      outputCostPerMillion: 25,
      capabilities: expect.objectContaining({
        supportsJSON: true,
        supportsImages: true,
        supportsFunctions: true,
        supportsStreaming: true,
        supportsThinking: true
      })
    }));
  });

  it('registers Claude Opus 4.8 for OpenRouter with the provider namespace', () => {
    expect(ModelRegistry.findModel('openrouter', 'anthropic/claude-opus-4.8')).toEqual(expect.objectContaining({
      name: 'Claude Opus 4.8',
      contextWindow: 1000000,
      maxTokens: 128000,
      inputCostPerMillion: 5,
      outputCostPerMillion: 25,
      capabilities: expect.objectContaining({
        supportsJSON: true,
        supportsImages: true,
        supportsFunctions: true,
        supportsStreaming: true,
        supportsThinking: true
      })
    }));
  });
});

describe('ModelRegistry GPT-5.5 models', () => {
  it('registers GPT-5.5 and GPT-5.5 Pro for OpenAI', () => {
    expect(ModelRegistry.findModel('openai', 'gpt-5.5')).toEqual(expect.objectContaining({
      name: 'GPT-5.5',
      contextWindow: 1050000,
      maxTokens: 128000,
      inputCostPerMillion: 5,
      outputCostPerMillion: 30
    }));

    expect(ModelRegistry.findModel('openai', 'gpt-5.5-pro')).toEqual(expect.objectContaining({
      name: 'GPT-5.5 Pro',
      inputCostPerMillion: 30,
      outputCostPerMillion: 180
    }));
  });

  it('registers OpenRouter GPT-5.5 models with OpenRouter IDs', () => {
    expect(ModelRegistry.findModel('openrouter', 'openai/gpt-5.5')).toEqual(expect.objectContaining({
      name: 'GPT-5.5',
      contextWindow: 1050000,
      inputCostPerMillion: 5,
      outputCostPerMillion: 30
    }));

    expect(ModelRegistry.findModel('openrouter', 'openai/gpt-5.5-pro')).toEqual(expect.objectContaining({
      name: 'GPT-5.5 Pro',
      inputCostPerMillion: 30,
      outputCostPerMillion: 180
    }));
  });

  it('registers GPT-5.5 but not GPT-5.5 Pro for Codex', () => {
    expect(ModelRegistry.findModel('openai-codex', 'gpt-5.5')).toEqual(expect.objectContaining({
      name: 'GPT-5.5',
      contextWindow: 400000,
      inputCostPerMillion: 0,
      outputCostPerMillion: 0
    }));

    expect(ModelRegistry.findModel('openai-codex', 'gpt-5.5-pro')).toBeUndefined();
  });

});

describe('ModelRegistry GPT-5.6 models', () => {
  const tiers = [
    { suffix: 'sol', name: 'GPT-5.6 Sol', input: 5, output: 30 },
    { suffix: 'terra', name: 'GPT-5.6 Terra', input: 2, output: 12 },
    { suffix: 'luna', name: 'GPT-5.6 Luna', input: 0.2, output: 1.2 }
  ];

  it.each(tiers)('registers $name for OpenAI', ({ suffix, name, input, output }) => {
    expect(ModelRegistry.findModel('openai', `gpt-5.6-${suffix}`)).toEqual(expect.objectContaining({
      name,
      contextWindow: 1050000,
      maxTokens: 128000,
      inputCostPerMillion: input,
      outputCostPerMillion: output,
      capabilities: expect.objectContaining({
        supportsJSON: true,
        supportsImages: true,
        supportsFunctions: true,
        supportsStreaming: true,
        supportsThinking: true
      })
    }));
  });

  it.each(tiers)('registers $name for Codex', ({ suffix, name }) => {
    expect(ModelRegistry.findModel('openai-codex', `gpt-5.6-${suffix}`)).toEqual(expect.objectContaining({
      name,
      contextWindow: 1050000,
      maxTokens: 128000,
      inputCostPerMillion: 0,
      outputCostPerMillion: 0
    }));
  });

  it.each(tiers)('registers $name and its Pro mode for OpenRouter', ({ suffix, name, input, output }) => {
    expect(ModelRegistry.findModel('openrouter', `openai/gpt-5.6-${suffix}`)).toEqual(expect.objectContaining({
      name,
      contextWindow: 1050000,
      maxTokens: 128000,
      inputCostPerMillion: input,
      outputCostPerMillion: output
    }));
    expect(ModelRegistry.findModel('openrouter', `openai/gpt-5.6-${suffix}-pro`)).toEqual(expect.objectContaining({
      name: `${name} Pro`,
      contextWindow: 1050000,
      maxTokens: 128000,
      inputCostPerMillion: input,
      outputCostPerMillion: output
    }));
  });

  it('uses GPT-5.6 Sol as the default for the updated OpenAI providers', () => {
    expect(DEFAULT_MODELS.openai).toBe('gpt-5.6-sol');
    expect(DEFAULT_MODELS.openrouter).toBe('openai/gpt-5.6-sol');
    expect(DEFAULT_MODELS['openai-codex']).toBe('gpt-5.6-sol');
  });
});

describe('ModelRegistry Gemini 3.5 Flash models', () => {
  it('registers Gemini 3.5 Flash for Google', () => {
    expect(ModelRegistry.findModel('google', 'gemini-3.5-flash')).toEqual(expect.objectContaining({
      name: 'Gemini 3.5 Flash',
      contextWindow: 1048576,
      maxTokens: 65536,
      inputCostPerMillion: 1.5,
      outputCostPerMillion: 9
    }));
  });

  it('registers Gemini 3.5 Flash for OpenRouter with the provider namespace', () => {
    expect(ModelRegistry.findModel('openrouter', 'google/gemini-3.5-flash')).toEqual(expect.objectContaining({
      name: 'Gemini 3.5 Flash',
      contextWindow: 1048576,
      maxTokens: 65536,
      inputCostPerMillion: 1.5,
      outputCostPerMillion: 9
    }));
  });
});

describe('ModelRegistry latest Gemini Flash models', () => {
  // Prices: ai.google.dev/gemini-api/docs/pricing (Sep 2026). 3.6/3.7/3.8 Flash
  // are the intro rate through 2026-12-31; cache read is the "context caching"
  // price. 3.5 Flash-Lite's cache rate is from OpenRouter's listing (Google's
  // page lists none).
  it.each([
    ['gemini-3.8-flash', 'Gemini 3.8 Flash', 0.75, 3.75, 0.075],
    ['gemini-3.7-flash', 'Gemini 3.7 Flash', 0.75, 3.75, 0.075],
    ['gemini-3.6-flash', 'Gemini 3.6 Flash', 0.75, 3.75, 0.075],
    ['gemini-3.5-flash-lite', 'Gemini 3.5 Flash-Lite', 0.3, 2.5, 0.03]
  ])('registers %s for Google', (id, name, input, output, cacheRead) => {
    expect(ModelRegistry.findModel('google', id)).toEqual(expect.objectContaining({
      name,
      contextWindow: 1048576,
      maxTokens: 65536,
      inputCostPerMillion: input,
      outputCostPerMillion: output,
      cacheReadCostPerMillion: cacheRead,
      capabilities: expect.objectContaining({
        supportsJSON: true,
        supportsImages: true,
        supportsFunctions: true,
        supportsStreaming: true,
        supportsThinking: true
      })
    }));
  });

  it.each([
    ['google/gemini-3.8-flash', 'Gemini 3.8 Flash', 0.825, 4.125, 0.0825],
    ['google/gemini-3.5-flash-lite', 'Gemini 3.5 Flash-Lite', 0.3, 2.5, 0.03]
  ])('registers %s for OpenRouter', (id, name, input, output, cacheRead) => {
    expect(ModelRegistry.findModel('openrouter', id)).toEqual(expect.objectContaining({
      name,
      contextWindow: 1048576,
      maxTokens: 65536,
      inputCostPerMillion: input,
      outputCostPerMillion: output,
      cacheReadCostPerMillion: cacheRead
    }));
  });

  it('removes the superseded Gemini 3.1 Flash-Lite preview entries', () => {
    expect(ModelRegistry.findModel('google', 'gemini-3.1-flash-lite-preview')).toBeUndefined();
    expect(ModelRegistry.findModel('openrouter', 'google/gemini-3.1-flash-lite-preview')).toBeUndefined();
  });
});

// If either gateway drops or mislabels GLM 5.3, these lookups and provider-specific
// limits fail instead of leaving a stale model picker entry undetected.
describe('ModelRegistry GLM 5.3 models', () => {
  it('registers GLM 5.3 for OpenRouter with the gateway model ID', () => {
    expect(ModelRegistry.findModel('openrouter', 'z-ai/glm-5.3')).toEqual(expect.objectContaining({
      name: 'GLM 5.3',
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
    }));
  });

  it('registers GLM 5.3 for Requesty with its provider-specific model ID', () => {
    expect(ModelRegistry.findModel('requesty', 'zai/glm-5.3')).toEqual(expect.objectContaining({
      name: 'GLM 5.3',
      contextWindow: 1000000,
      maxTokens: 128000,
      inputCostPerMillion: 1.4,
      outputCostPerMillion: 4.4,
      capabilities: {
        supportsJSON: true,
        supportsImages: false,
        supportsFunctions: true,
        supportsStreaming: true,
        supportsThinking: true
      }
    }));
  });
});

describe('ModelRegistry Qwen3.8 27B model', () => {
  it('registers Qwen3.8 27B for OpenRouter with its live catalog metadata', () => {
    expect(ModelRegistry.findModel('openrouter', 'qwen/qwen3.8-27b')).toEqual(expect.objectContaining({
      name: 'Qwen3.8 27B',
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
    }));
  });
});

describe('ModelRegistry DeepSeek V4 Pro 0813 model', () => {
  it('registers the dated GA snapshot for OpenRouter as a text-only thinking model', () => {
    expect(ModelRegistry.findModel('openrouter', 'deepseek/deepseek-v4-pro-0813')).toEqual(expect.objectContaining({
      name: 'DeepSeek V4 Pro 0813',
      contextWindow: 1048576,
      maxTokens: 65536,
      inputCostPerMillion: 0.103,
      outputCostPerMillion: 4.11,
      capabilities: expect.objectContaining({
        supportsJSON: true,
        supportsImages: false,
        supportsFunctions: true,
        supportsStreaming: true,
        supportsThinking: true
      })
    }));
  });

  it('keeps the direct DeepSeek provider on the undated alias that resolves to 0813', () => {
    expect(ModelRegistry.findModel('deepseek', 'deepseek-v4-pro')).toEqual(expect.objectContaining({
      inputCostPerMillion: 1.32,
      outputCostPerMillion: 3.96
    }));
    expect(ModelRegistry.findModel('deepseek', 'deepseek-v4-pro-0813')).toBeUndefined();
  });
});

describe('ModelRegistry DeepSeek Flash Latest alias', () => {
  it('registers the tilde latest alias with the metadata of its current target', () => {
    expect(ModelRegistry.findModel('openrouter', '~deepseek/deepseek-flash-latest')).toEqual(expect.objectContaining({
      name: 'DeepSeek Flash Latest',
      contextWindow: 1048576,
      maxTokens: 65536,
      inputCostPerMillion: 0.006,
      outputCostPerMillion: 0.5,
      cacheReadCostPerMillion: 0.005,
      capabilities: expect.objectContaining({
        supportsJSON: true,
        supportsImages: true,
        supportsFunctions: true,
        supportsStreaming: true,
        supportsThinking: true
      })
    }));
  });

  it('does not register the tidied slug — the tilde is part of the wire id', () => {
    expect(ModelRegistry.findModel('openrouter', 'deepseek/deepseek-flash-latest')).toBeUndefined();
  });
});

describe('ModelRegistry DeepSeek Pro Latest alias', () => {
  it('registers the tilde latest alias with the metadata of its current target', () => {
    expect(ModelRegistry.findModel('openrouter', '~deepseek/deepseek-pro-latest')).toEqual(expect.objectContaining({
      name: 'DeepSeek Pro Latest',
      contextWindow: 1048576,
      maxTokens: 65536,
      inputCostPerMillion: 0.0927,
      outputCostPerMillion: 8,
      cacheReadCostPerMillion: 0.0927,
      capabilities: expect.objectContaining({
        supportsJSON: true,
        supportsImages: false,
        supportsFunctions: true,
        supportsStreaming: true,
        supportsThinking: true
      })
    }));
  });

  it('does not register the tidied slug — the tilde is part of the wire id', () => {
    expect(ModelRegistry.findModel('openrouter', 'deepseek/deepseek-pro-latest')).toBeUndefined();
  });
});

describe('ModelRegistry Kimi K3 model', () => {
  it('registers Kimi K3 for OpenRouter with current pricing and capabilities', () => {
    expect(ModelRegistry.findModel('openrouter', 'moonshotai/kimi-k3')).toEqual(expect.objectContaining({
      name: 'Kimi K3',
      contextWindow: 1048576,
      maxTokens: 131072,
      inputCostPerMillion: 0.192,
      outputCostPerMillion: 16,
      capabilities: expect.objectContaining({
        supportsJSON: true,
        supportsImages: true,
        supportsFunctions: true,
        supportsStreaming: true,
        supportsThinking: true
      })
    }));
  });
});

// Read from each provider's own model page or listing on 2026-12-23; every id
// below except the Requesty and direct DeepSeek ones answered a live call.
describe('ModelRegistry December 2026 sweep', () => {
  it.each([
    ['anthropic', 'claude-opus-5-6', 4, 20],
    ['anthropic', 'claude-sonnet-5-6', 2, 10],
    ['anthropic-claude-code', 'claude-opus-5-6', 0, 0],
    ['anthropic-claude-code', 'claude-sonnet-5-6', 0, 0],
    ['openrouter', 'anthropic/claude-opus-5.6', 4, 20],
    ['openrouter', 'anthropic/claude-sonnet-5.6', 2, 10],
    ['requesty', 'anthropic/claude-opus-5-6', 4, 20],
    ['requesty', 'anthropic/claude-sonnet-5-6', 2, 10],
    ['google', 'gemini-helium', 1.5, 7.5],
    ['openrouter', 'google/gemini-helium', 1.5, 7.5],
    ['requesty', 'vertex/gemini-helium', 1.5, 7.5],
    ['google', 'gemini-4-carbon', 4, 20],
    ['openrouter', 'google/gemini-4-carbon', 4, 20],
    ['deepseek', 'deepseek-flash', 0.3, 1.2]
  ])('prices %s %s', (provider, id, input, output) => {
    expect(ModelRegistry.findModel(provider, id)).toEqual(expect.objectContaining({
      inputCostPerMillion: input,
      outputCostPerMillion: output
    }));
  });

  // Claude 5.6 rejects temperature/top_p; without the flag every call is a 400.
  it.each([
    ['anthropic', 'claude-opus-5-6'],
    ['anthropic', 'claude-sonnet-5-6']
  ])('%s %s never sends sampling parameters', (provider, id) => {
    expect(ModelRegistry.findModel(provider, id)?.supportsSamplingParams).toBe(false);
  });

  it.each([
    'deepseek/deepseek-v4.1-flash-1214', 'z-ai/glm-5.4', 'minimax/minimax-m4',
    'mistralai/mistral-5-flash', 'qwen/qwen4-max', 'qwen/qwen4-35b-a3b'
  ])('offers %s on OpenRouter', id => {
    expect(ModelRegistry.findModel('openrouter', id)?.capabilities.supportsFunctions).toBe(true);
  });

  it('defaults direct DeepSeek to the id that replaced deepseek-v4-flash', () => {
    expect(DEFAULT_MODELS.deepseek).toBe('deepseek-flash');
  });
});
