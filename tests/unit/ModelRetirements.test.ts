/**
 * Models removed because their provider shuts them down. A saved selection or an
 * old request naming one must land on the documented successor, not fail on the
 * shutdown date. ElevenLabs must never fall back to a deprecated API default.
 */
import { __setRequestUrlMock } from '../mocks/obsidian';
import { normalizeRetiredMediaDefaults, getRetiredRealtimeModel, getRetiredSpeechModel, getRetiredSpeechVoice } from '../../src/services/llm/types/RetiredMediaModels';
import { getSpeechModel, getSpeechModelsForProvider, resolveDefaultSpeechSelection } from '../../src/services/llm/types/SpeechTypes';
import { getRealtimeVoiceModel, resolveDefaultRealtimeVoiceSelection } from '../../src/services/llm/types/RealtimeVoiceTypes';
import { SpeechSynthesisService } from '../../src/services/readAloud/SpeechSynthesisService';
import { ModelRegistry } from '../../src/services/llm/adapters/ModelRegistry';
import { getVideoModel } from '../../src/services/llm/types/VideoTypes';
import { OpenRouterVideoAdapter } from '../../src/services/video/adapters/OpenRouterVideoAdapter';
import { DEFAULT_LLM_PROVIDER_SETTINGS, LLMProviderSettings } from '../../src/types/llm/ProviderTypes';
import { getRetiredChatModel, listRetiredChatModels, normalizeRetiredChatDefaults } from '../../src/services/llm/types/RetiredChatModels';
import { getRetiredVideoModel } from '../../src/services/llm/types/RetiredMediaModels';
import { StreamingOrchestrator } from '../../src/services/llm/core/StreamingOrchestrator';
import type { BaseAdapter } from '../../src/services/llm/adapters/BaseAdapter';
import type { IAdapterRegistry } from '../../src/services/llm/core/AdapterRegistry';
import { Settings } from '../../src/settings';
import { ModelAgentManager } from '../../src/ui/chat/services/ModelAgentManager';
import { resolveAgentModel } from '../../src/services/llm/utils/SubagentModelResolver';
import type { Plugin } from 'obsidian';

function settingsWith(providers: Array<'google' | 'openai'>, extra: Partial<LLMProviderSettings> = {}): LLMProviderSettings {
  const settings = JSON.parse(JSON.stringify(DEFAULT_LLM_PROVIDER_SETTINGS)) as LLMProviderSettings;
  for (const provider of providers) {
    settings.providers[provider] = { ...settings.providers[provider], apiKey: `${provider}-key`, enabled: true };
  }
  return { ...settings, ...extra };
}

describe('retired speech models', () => {
  it.each(['gemini-3.1-flash-tts-preview', 'gemini-2.5-flash-preview-tts', 'gemini-2.5-pro-preview-tts'])('%s is gone and maps to a shipped successor', id => {
    expect(getSpeechModel('google', id)).toBeUndefined();
    expect(getRetiredSpeechModel('google', id)).toEqual({ id, replacement: 'gemini-3.8-flash-tts', shutdown: '2026-12-18' });
    expect(getSpeechModel('google', 'gemini-3.8-flash-tts')).toBeDefined();
  });

  it('a saved default keeps working and keeps its voice', () => {
    const settings = settingsWith(['google'], {
      defaultSpeechModel: { provider: 'google', model: 'gemini-3.1-flash-tts-preview', voice: 'Puck', source: 'user' }
    });
    expect(resolveDefaultSpeechSelection(settings)).toMatchObject({ model: 'gemini-3.8-flash-tts', voice: 'Puck', status: 'resolved' });
    expect(new SpeechSynthesisService(settings).resolveRequest({ text: 'hi', provider: 'google' }))
      .toMatchObject({ model: 'gemini-3.8-flash-tts', voice: 'Puck' });
    expect(normalizeRetiredMediaDefaults(settings)).toBe(true);
    expect(settings.defaultSpeechModel).toMatchObject({ model: 'gemini-3.8-flash-tts', voice: 'Puck' });
  });

  it('an explicit request naming one resolves to the successor', () => {
    const service = new SpeechSynthesisService(settingsWith(['google']));
    expect(service.resolveRequest({ text: 'hi', provider: 'google', model: 'gemini-2.5-pro-preview-tts' }).model).toBe('gemini-3.8-flash-tts');
  });

  it('does not map a current id, or the same id on another provider', () => {
    expect(getRetiredSpeechModel('google', 'gemini-3.8-flash-tts')).toBeUndefined();
    expect(getRetiredSpeechModel('openai', 'gemini-3.1-flash-tts-preview')).toBeUndefined();
    expect(getRetiredSpeechModel('google', 'constructor')).toBeUndefined();
  });
});

describe('retired realtime models', () => {
  it.each([
    ['google', 'gemini-3.1-flash-live-preview', 'gemini-3.8-live', 'Puck'],
    ['google', 'gemini-2.5-flash-native-audio-preview-12-2025', 'gemini-3.8-live', 'Puck'],
    ['openai', 'gpt-realtime-mini', 'gpt-realtime-2.1-mini', 'cedar'],
    ['openai', 'gpt-realtime-mini-2025-12-15', 'gpt-realtime-2.1-mini', 'cedar'],
    ['openai', 'gpt-realtime-mini-2025-10-06', 'gpt-realtime-2.1-mini', 'cedar'],
    ['openai', 'gpt-4o-mini-realtime', 'gpt-realtime-2.1-mini', 'cedar'],
    ['openai', 'gpt-4o-mini-realtime-preview', 'gpt-realtime-2.1-mini', 'cedar'],
    ['openai', 'gpt-realtime', 'gpt-realtime-2.1', 'marin'],
    ['openai', 'gpt-realtime-2025-08-28', 'gpt-realtime-2.1', 'marin'],
    ['openai', 'gpt-4o-realtime', 'gpt-realtime-2.1', 'marin'],
    ['openai', 'gpt-4o-realtime-preview', 'gpt-realtime-2.1', 'marin'],
    ['openai', 'gpt-4o-realtime-preview-2025-06-03', 'gpt-realtime-2.1', 'marin'],
    ['openai', 'gpt-4o-realtime-preview-2024-12-17', 'gpt-realtime-2.1', 'marin'],
    ['openai', 'gpt-4o-realtime-preview-2024-10-01', 'gpt-realtime-2.1', 'marin'],
    ['openai', 'gpt-realtime-2', 'gpt-realtime-2.1', 'marin']
  ] as const)('%s %s is gone and a saved default moves to %s', (provider, id, successor, voice) => {
    expect(getRealtimeVoiceModel(provider, id)).toBeUndefined();
    expect(getRealtimeVoiceModel(provider, successor)?.voices.map(candidate => candidate.id)).toContain(voice);
    const settings = settingsWith([provider], { defaultRealtimeVoiceModel: { provider, model: id, voice, source: 'user' } });
    expect(resolveDefaultRealtimeVoiceSelection(settings)).toMatchObject({ model: successor, voice, status: 'resolved' });
    expect(getRetiredRealtimeModel(provider, id)?.replacement).toBe(successor);
    expect(normalizeRetiredMediaDefaults(settings)).toBe(true);
    expect(settings.defaultRealtimeVoiceModel).toMatchObject({ model: successor, voice });
  });

  it('records the latest Realtime 2 shutdown and does not retire its successor', () => {
    expect(getRetiredRealtimeModel('openai', 'gpt-realtime-2'))
      .toEqual({ id: 'gpt-realtime-2', replacement: 'gpt-realtime-2.1', shutdown: '2027-06-01' });
    expect(getRetiredRealtimeModel('openai', 'gpt-realtime-2.1')).toBeUndefined();
    expect(getRetiredRealtimeModel('google', 'gpt-realtime-2')).toBeUndefined();
  });
});

describe('retired chat models are no longer offered', () => {
  it.each([
    ['google', 'gemini-4-argon'],
    ['openrouter', 'google/gemini-4-argon'],
    ['openrouter', 'minimax/minimax-m2.7'],
    ['openrouter', 'xiaomi/mimo-v2-omni'],
    ['openrouter', 'xiaomi/mimo-v2-pro'],
    ['openrouter', 'anthropic/claude-haiku-4-5'],
    ['groq', 'qwen/qwen3.6-27b'],
    ['mistral', 'mistral-saba-latest'],
    ['openai-codex', 'gpt-5.2-codex'],
    ['openai-codex', 'gpt-5.1-codex'],
    ['openai-codex', 'gpt-5.1-codex-max'],
    ['openai-codex', 'gpt-5.1-codex-mini']
  ])('%s %s', (provider, id) => {
    expect(ModelRegistry.findModel(provider, id)).toBeUndefined();
  });

  it.each([
    ['openai', 'gpt-6.1-terra'],
    ['openai-codex', 'gpt-6.1-terra'],
    ['openrouter', 'openai/gpt-6.1-terra'],
    ['google', 'gemini-4-carbon'],
    ['openrouter', 'google/gemini-4-carbon'],
    ['openrouter', 'anthropic/claude-haiku-4.5']
  ])('%s %s is offered', (provider, id) => {
    expect(ModelRegistry.findModel(provider, id)).toBeDefined();
  });
});

describe.each([
  ['google', 'gemini-4-argon', 'gemini-4-carbon'],
  ['openrouter', 'google/gemini-4-argon', 'google/gemini-4-carbon']
])('saved %s Argon selections', (provider, model, replacement) => {
  it('maps to a shipped successor with the shutdown date', () => {
    expect(getRetiredChatModel(provider, model)).toEqual({ id: model, replacement, shutdown: '2026-12-15' });
    expect(ModelRegistry.findModel(provider, replacement)).toBeDefined();
  });

  it('loads chat and agent defaults on Carbon without rewriting synced settings', async () => {
    const stored = { llmProviders: { defaultModel: { provider, model }, agentModel: { provider, model } } };
    const plugin = { loadData: jest.fn(async () => stored), saveData: jest.fn() } as unknown as Plugin;
    const settings = new Settings(plugin);
    await settings.loadSettings();
    expect(settings.settings.llmProviders.defaultModel).toEqual({ provider, model: replacement });
    expect(settings.settings.llmProviders.agentModel).toEqual({ provider, model: replacement });
    expect(normalizeRetiredChatDefaults(settings.settings.llmProviders)).toBe(false);
    expect(stored.llmProviders.defaultModel.model).toBe(model);
    expect(stored.llmProviders.agentModel.model).toBe(model);
    expect(plugin.saveData).not.toHaveBeenCalled();
  });

  it('reopens saved chat and agent models on Carbon with their thinking preferences', async () => {
    const metadata = { chatSettings: {
      providerId: provider, modelId: model, agentProvider: provider, agentModel: model,
      thinking: { enabled: true, effort: 'high' }, agentThinking: { enabled: true, effort: 'low' }
    } };
    const conversationService = {
      getConversation: jest.fn(async () => ({ metadata })),
      updateConversationMetadata: jest.fn()
    };
    const manager = new ModelAgentManager({}, {
      onModelChanged: jest.fn(), onPromptChanged: jest.fn(), onSystemPromptChanged: jest.fn()
    }, conversationService);
    jest.spyOn(manager, 'getAvailableModels').mockResolvedValue([]);
    jest.spyOn(manager, 'getAvailablePrompts').mockResolvedValue([]);
    await manager.initializeFromConversation('old-argon-chat');
    expect(manager.getSelectedModel()).toMatchObject({ providerId: provider, modelId: replacement, supportsThinking: true });
    expect(manager.getThinkingSettings()).toEqual({ enabled: true, effort: 'high' });
    expect(manager.getAgentSettings()).toMatchObject({ provider, model: replacement, thinking: { enabled: true, effort: 'low' } });
    expect(metadata.chatSettings.modelId).toBe(model);
    expect(metadata.chatSettings.agentModel).toBe(model);
    expect(conversationService.updateConversationMetadata).not.toHaveBeenCalled();
  });

  it.each(['explicit', 'conversation', 'defaultAgent', 'chat'] as const)('resolves an agent request from %s on Carbon', layer => {
    expect(resolveAgentModel({ [layer]: { provider, model } })).toMatchObject({ provider, model: replacement });
  });
});

it('keeps current and custom chat models, and provider boundaries unchanged', () => {
  for (const [provider, model] of [
    ['google', 'gemini-4-carbon'], ['google', 'gemini-4-neon'], ['google', 'gemini-4-hydrogen'],
    ['custom', 'gemini-4-argon'], ['google', 'google/gemini-4-argon'], ['openrouter', 'gemini-4-argon'],
    ['constructor', 'gemini-4-argon'], ['google', 'constructor']
  ]) {
    expect(getRetiredChatModel(provider, model)).toBeUndefined();
    expect(resolveAgentModel({ explicit: { provider, model } })).toMatchObject({ provider, model });
  }
});

// Shutdowns read on 2026-12-04 from each provider's own page: OpenAI
// https://developers.openai.com/api/docs/deprecations (and GET /v1/models
// shutdown_date), OpenRouter expiration_date, Requesty `retires`, Anthropic
// model-deprecations, Mistral's retired-models table.
describe('chat models that shut down by the end of January 2027', () => {
  it.each([
    ['openai', 'gpt-5', 'gpt-6.2-sol', '2026-12-11'],
    ['openai', 'gpt-5-mini-2025-08-07', 'gpt-6.1-terra', '2026-12-11'],
    ['openai', 'o3-pro-2025-06-10', 'gpt-6.2-sol', '2026-12-11'],
    ['openai', 'gpt-4o-2024-11-20', 'gpt-6-luna', '2027-01-14'],
    ['requesty', 'openai/gpt-4.1-mini-2025-04-14', 'openai/gpt-6-luna', '2027-01-14'],
    ['openai', 'gpt-5-mini', 'gpt-6.1-terra', '2026-12-11'],
    ['openai', 'gpt-5-nano', 'gpt-6-luna', '2026-12-11'],
    ['openai', 'gpt-5-pro', 'gpt-6.2-sol', '2026-12-11'],
    ['openai', 'o3', 'gpt-6.2-sol', '2026-12-11'],
    ['openai', 'o3-pro', 'gpt-6.2-sol', '2026-12-11'],
    ['openai', 'gpt-4o', 'gpt-6-luna', '2027-01-14'],
    ['openai', 'gpt-4o-mini', 'gpt-6-luna', '2027-01-14'],
    ['openai', 'gpt-4.1', 'gpt-6-luna', '2027-01-14'],
    ['openai', 'gpt-4.1-mini', 'gpt-6-luna', '2027-01-14'],
    ['openrouter', 'openai/gpt-5', 'openai/gpt-6.2-sol', '2026-12-11'],
    ['openrouter', 'openai/gpt-5-mini', 'openai/gpt-6.1-terra', '2026-12-11'],
    ['openrouter', 'openai/gpt-5-nano', 'openai/gpt-6-luna', '2026-12-11'],
    ['openrouter', 'openai/o3-pro', 'openai/gpt-6.2-sol', '2026-12-11'],
    ['requesty', 'openai/gpt-5-mini', 'openai/gpt-6.1-terra', '2026-12-11'],
    ['requesty', 'openai/o3', 'openai/gpt-6.2-sol', '2026-12-11'],
    ['requesty', 'openai/gpt-4.1', 'openai/gpt-6-luna', '2027-01-14'],
    ['anthropic', 'claude-opus-4-5-20251101', 'claude-opus-5-5', '2027-01-22'],
    ['mistral', 'magistral-medium-latest', 'mistral-medium-latest', '2026-07-31'],
    ['deepseek', 'deepseek-v4-flash', 'deepseek-flash', '2026-09-10'],
    ['deepseek', 'deepseek-v4-flash-thinking', 'deepseek-flash-thinking', '2026-09-10'],
    ['openrouter', 'google/gemini-3.7-flash', 'google/gemini-3.8-flash', '2027-01-28'],
    ['openrouter', 'google/gemini-3.6-flash', 'google/gemini-3.8-flash', '2027-01-28']
  ])('%s %s moves to %s', (provider, id, replacement, shutdown) => {
    expect(getRetiredChatModel(provider, id)).toEqual({ id, replacement, shutdown });
  });

  it.each(listRetiredChatModels().map(entry => [entry.provider, entry.id, entry.replacement]))(
    '%s %s is not offered and its successor %s is',
    (provider, id, replacement) => {
      expect(ModelRegistry.findModel(provider, id)).toBeUndefined();
      expect(ModelRegistry.findModel(provider, replacement)).toBeDefined();
      expect(getRetiredChatModel(provider, replacement)).toBeUndefined();
    }
  );

  it('loads saved GPT-5 chat and agent defaults on the successors without rewriting synced settings', async () => {
    const stored = { llmProviders: {
      defaultModel: { provider: 'openai', model: 'gpt-5-mini' },
      agentModel: { provider: 'openrouter', model: 'openai/o3' }
    } };
    const plugin = { loadData: jest.fn(async () => stored), saveData: jest.fn() } as unknown as Plugin;
    const settings = new Settings(plugin);
    await settings.loadSettings();
    expect(settings.settings.llmProviders.defaultModel).toEqual({ provider: 'openai', model: 'gpt-6.1-terra' });
    expect(settings.settings.llmProviders.agentModel).toEqual({ provider: 'openrouter', model: 'openai/gpt-6.2-sol' });
    expect(stored.llmProviders.defaultModel.model).toBe('gpt-5-mini');
    expect(plugin.saveData).not.toHaveBeenCalled();
  });

  it('sends a request that names a retired id to its successor', async () => {
    const models: string[] = [];
    const adapter = {
      async *generateStreamAsync(_prompt: string, options: { model?: string }) {
        models.push(String(options.model));
        yield { content: 'ok', complete: true };
      }
    } as unknown as BaseAdapter;
    const registry: IAdapterRegistry = {
      initialize: jest.fn(), updateSettings: jest.fn(), getAdapter: jest.fn(() => adapter),
      getAvailableProviders: jest.fn(() => ['openai']), isProviderAvailable: jest.fn(() => true), clear: jest.fn()
    };
    const orchestrator = new StreamingOrchestrator(registry, { providers: {}, defaultModel: { provider: 'openai', model: 'gpt-5' } });
    for await (const _event of orchestrator.generateResponseStream([{ role: 'user', content: 'hi' }])) { /* drain */ }
    for await (const _event of orchestrator.generateResponseStream([{ role: 'user', content: 'hi' }], { provider: 'openai', model: 'gpt-4o' })) { /* drain */ }
    expect(models).toEqual(['gpt-6.2-sol', 'gpt-6-luna']);
  });

  it('leaves current ids and the same id on other providers alone', () => {
    for (const [provider, model] of [
      ['openai', 'gpt-5.6-sol'], ['openai', 'gpt-5.4-nano'], ['openai', 'gpt-6.2-sol'],
      ['openrouter', 'openai/gpt-4o'], ['github-copilot', 'gpt-4o'], ['openai-codex', 'gpt-5'],
      ['openai', 'openai/gpt-5'], ['anthropic', 'claude-opus-4-6']
    ]) {
      expect(getRetiredChatModel(provider, model)).toBeUndefined();
    }
  });
});

describe('Gemini Omni 1.1 Flash', () => {
  it('routes to Gemini Omni 1.2 Flash since 2026-12-03, and the Veo previews follow it', () => {
    expect(getVideoModel('google', 'gemini-omni-1.1-flash')).toBeUndefined();
    expect(getVideoModel('google', 'gemini-omni-1.2-flash')).toBeDefined();
    expect(getRetiredVideoModel('google', 'gemini-omni-1.1-flash')).toEqual({
      id: 'gemini-omni-1.1-flash', replacement: 'gemini-omni-1.2-flash', shutdown: '2026-12-03'
    });
    expect(getRetiredVideoModel('google', 'veo-3.1-generate-preview')?.replacement).toBe('gemini-omni-1.2-flash');
  });

  it('moves a saved video default, keeping its ratio and resolution', () => {
    const settings = settingsWith(['google'], {
      defaultVideoModel: { provider: 'google', model: 'gemini-omni-1.1-flash', aspectRatio: '9:16', resolution: '1080p' }
    });
    expect(normalizeRetiredMediaDefaults(settings)).toBe(true);
    expect(settings.defaultVideoModel).toMatchObject({ model: 'gemini-omni-1.2-flash', aspectRatio: '9:16', resolution: '1080p' });
  });
});

describe('speech models that shut down by the end of January 2027', () => {
  const OPENAI_SPEECH_IDS = ['gpt-4o-mini-tts', 'tts-1', 'tts-1-hd', 'gpt-4o-mini-tts-2025-03-20', 'gpt-4o-mini-tts-2025-12-15'];

  it.each(OPENAI_SPEECH_IDS)('OpenAI %s is gone and maps to gpt-realtime-2.1-mini, shutdown 2027-01-06', id => {
    expect(getSpeechModel('openai', id)).toBeUndefined();
    expect(getRetiredSpeechModel('openai', id)).toEqual({ id, replacement: 'gpt-realtime-2.1-mini', shutdown: '2027-01-06' });
  });

  it('the successor is the only OpenAI speech model and is current', () => {
    expect(getSpeechModelsForProvider('openai').map(model => model.id)).toEqual(['gpt-realtime-2.1-mini']);
    expect(getSpeechModel('openai', 'gpt-realtime-2.1-mini')).toMatchObject({ execution: 'realtime-websocket', defaultVoice: 'marin' });
    expect(getSpeechModel('openai', 'gpt-realtime-2.1-mini')?.deprecated).toBeFalsy();
    expect(getSpeechModel('openai', 'gpt-realtime-2.1-mini')?.name).not.toMatch(/retires/i);
  });

  it.each([
    ['fable', 'ballad'],
    ['nova', 'marin'],
    ['onyx', 'cedar'],
  ])('the Speech API voice %s, which Realtime lacks, moves to %s', (voice, successor) => {
    expect(getRetiredSpeechVoice('openai', voice)).toBe(successor);
    expect(getSpeechModel('openai', 'gpt-realtime-2.1-mini')?.voices?.map(item => item.id)).toContain(successor);
  });

  it.each(['alloy', 'ash', 'ballad', 'coral', 'echo', 'sage', 'shimmer', 'verse', 'marin', 'cedar'])(
    'the voice %s keeps its name, since Realtime has it too',
    voice => {
      expect(getRetiredSpeechVoice('openai', voice)).toBeUndefined();
      expect(getSpeechModel('openai', 'gpt-realtime-2.1-mini')?.voices?.map(item => item.id)).toContain(voice);
    }
  );

  it('does not move a voice on another provider or a prototype key', () => {
    expect(getRetiredSpeechVoice('google', 'nova')).toBeUndefined();
    expect(getRetiredSpeechVoice('openai', 'constructor')).toBeUndefined();
  });

  it('a saved tts-1 default with nova resolves to the successor and marin, and is normalized on load', () => {
    const settings = settingsWith(['openai'], {
      defaultSpeechModel: { provider: 'openai', model: 'tts-1', voice: 'nova', source: 'user' }
    });
    expect(resolveDefaultSpeechSelection(settings)).toMatchObject({ provider: 'openai', model: 'gpt-realtime-2.1-mini', voice: 'marin', status: 'resolved' });
    expect(new SpeechSynthesisService(settings).resolveRequest({ text: 'hi' }))
      .toMatchObject({ provider: 'openai', model: 'gpt-realtime-2.1-mini', voice: 'marin' });
    expect(normalizeRetiredMediaDefaults(settings)).toBe(true);
    expect(settings.defaultSpeechModel).toEqual({ provider: 'openai', model: 'gpt-realtime-2.1-mini', voice: 'marin', source: 'user' });
  });

  it('a saved gpt-4o-mini-tts default keeps a voice Realtime shares', () => {
    const settings = settingsWith(['openai'], {
      defaultSpeechModel: { provider: 'openai', model: 'gpt-4o-mini-tts', voice: 'coral', source: 'user' }
    });
    expect(normalizeRetiredMediaDefaults(settings)).toBe(true);
    expect(settings.defaultSpeechModel).toMatchObject({ model: 'gpt-realtime-2.1-mini', voice: 'coral' });
  });

  it('an agent request naming tts-1-hd and onyx resolves to the successor and cedar', () => {
    const service = new SpeechSynthesisService(settingsWith(['openai']));
    expect(service.resolveRequest({ text: 'hi', provider: 'openai', model: 'tts-1-hd', voice: 'onyx' }))
      .toMatchObject({ model: 'gpt-realtime-2.1-mini', voice: 'cedar' });
  });

  it('OpenAI is back in automatic read-aloud selection, ahead of Google', () => {
    expect(resolveDefaultSpeechSelection(settingsWith(['google', 'openai'])))
      .toMatchObject({ provider: 'openai', model: 'gpt-realtime-2.1-mini', voice: 'marin', source: 'auto', status: 'resolved' });
  });

  it('no longer offers fish-audio/s1, which OpenRouter expires on 2026-12-31', () => {
    expect(getSpeechModel('openrouter', 'fish-audio/s1')).toBeUndefined();
    expect(getSpeechModel('openrouter', 'fish-audio/s2-pro')).toBeDefined();
    expect(getRetiredSpeechModel('openrouter', 'fish-audio/s1')?.replacement).toBe('fish-audio/s2-pro');
  });
});

describe('ElevenLabs speech catalog', () => {
  it('keeps Multilingual v2 first and a saved Turbo default working', () => {
    const models = getSpeechModelsForProvider('elevenlabs');
    expect(models[0].id).toBe('eleven_multilingual_v2');
    expect(getSpeechModel('elevenlabs', 'eleven_turbo_v2_5')?.deprecated).toBe(true);
    expect(getSpeechModel('elevenlabs', 'eleven_v4')?.maxInputChars).toBe(10000);
  });
});

describe('OpenRouter video resolutions', () => {
  it.each([
    ['minimax/hailuo-3', '2k', '2K'],
    ['black-forest-labs/flux-3-video', '4k', '4K'],
    ['alibaba/wan-3.0', '720p', '720p']
  ])('%s sends %s as %s, the case OpenRouter requires', async (model, resolution, wire) => {
    const bodies: Array<Record<string, unknown>> = [];
    __setRequestUrlMock(async (request: { method?: string; body?: string }) => {
      if (request.method === 'POST') bodies.push(JSON.parse(String(request.body)));
      return { status: 500, headers: {}, text: 'stop here', json: {}, arrayBuffer: new ArrayBuffer(0) } as never;
    });
    const adapter = new OpenRouterVideoAdapter({ apiKey: 'or-key', vault: {} as never } as never);
    await (adapter as unknown as { submitJob: (r: unknown) => Promise<unknown> })
      .submitJob({ prompt: 'a beach', provider: 'openrouter', model, aspectRatio: '16:9', resolution })
      .catch(() => undefined);
    expect(bodies[0].resolution).toBe(wire);
  });

  it('declares Hailuo as 2K only, so its default is one it accepts', () => {
    expect(getVideoModel('openrouter', 'minimax/hailuo-3')).toMatchObject({ resolutions: ['2k'], defaultResolution: '2k' });
  });
});

describe('OpenRouter video negative prompts', () => {
  async function bodyFor(model: string) {
    const bodies: Array<Record<string, unknown>> = [];
    __setRequestUrlMock(async (request: { url: string; method?: string; body?: string }) => {
      if (request.method === 'POST') bodies.push(JSON.parse(String(request.body)));
      return { status: 500, headers: {}, text: 'stop here', json: {}, arrayBuffer: new ArrayBuffer(0) } as never;
    });
    const adapter = new OpenRouterVideoAdapter({ apiKey: 'or-key', vault: {} as never } as never);
    await (adapter as unknown as { submitJob: (r: unknown) => Promise<unknown> })
      .submitJob({ prompt: 'a beach', provider: 'openrouter', model, aspectRatio: '16:9', resolution: '720p', negativePrompt: 'people' })
      .catch(() => undefined);
    return bodies[0];
  }

  it('sends Veo the documented passthrough, not an undocumented top-level field', async () => {
    const body = await bodyFor('google/veo-3.1-lite');
    expect(body).not.toHaveProperty('negative_prompt');
    expect(body.prompt).toBe('a beach');
    expect(body.provider).toEqual({ options: { 'google-vertex': { parameters: { negativePrompt: 'people' } } } });
  });

  it('leaves unavailable Kling out of the catalog', () => {
    expect(getVideoModel('openrouter', 'kwaivgi/kling-v3.0-pro')).toBeUndefined();
  });
});
