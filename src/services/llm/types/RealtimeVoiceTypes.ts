/**
 * Realtime voice model declarations and default resolution for live chat.
 *
 * Native voice models own the full audio conversation. Composed models provide
 * realtime turn transcription and use Nexus chat + the configured speech model
 * for the assistant response.
 */

import { getRetiredRealtimeModel } from './RetiredMediaModels';
import type {
  DefaultRealtimeVoiceModelSettings,
  LLMProviderSettings,
  ThinkingEffort,
  VoiceDefaultSelectionSource
} from '../../../types/llm/ProviderTypes';

export type RealtimeVoiceProvider = 'openai' | 'google' | 'assemblyai' | 'elevenlabs';

export type RealtimeVoiceTransport = 'webrtc' | 'websocket';

export interface RealtimeVoiceDeclaration {
  id: string;
  name: string;
  description?: string;
}

export interface RealtimeVoiceModelDeclaration {
  provider: RealtimeVoiceProvider;
  id: string;
  name: string;
  transport: RealtimeVoiceTransport;
  execution: 'native-agent' | 'transcription-pipeline';
  defaultVoice?: string;
  voices?: RealtimeVoiceDeclaration[];
  supportsDynamicVoices?: boolean;
  supportsTools: boolean;
  supportsTranscripts: boolean;
  maxSessionMinutes?: number;
  requiresAgent?: boolean;
  /**
   * The model rejects a session unless a thinking level is sent, and rejects
   * any level below this floor. The session translates the app's unified
   * `ThinkingEffort` the same way the chat adapter does; models without this
   * field must not receive a `thinkingConfig` at all — Google rejects that too.
   */
  thinkingLevelFloor?: ThinkingEffort;
}

export interface RealtimeVoiceProviderAvailability {
  provider: RealtimeVoiceProvider;
  enabled: boolean;
  configured: boolean;
  models?: RealtimeVoiceModelDeclaration[];
  error?: string;
}

export type RealtimeVoiceDefaultStatus = 'resolved' | 'invalid' | 'unavailable';

export interface ResolvedRealtimeVoiceSelection {
  provider?: RealtimeVoiceProvider;
  model?: string;
  voice?: string;
  source: VoiceDefaultSelectionSource;
  status: RealtimeVoiceDefaultStatus;
  reason?: string;
}

export interface RealtimeAppCapabilityState {
  enabled: boolean;
  configured: boolean;
  error?: string;
}

export type RealtimeAppCapabilityStates = Partial<Record<RealtimeVoiceProvider, RealtimeAppCapabilityState>>;

const OPENAI_REALTIME_VOICES: RealtimeVoiceDeclaration[] = [
  { id: 'alloy', name: 'Alloy' },
  { id: 'ash', name: 'Ash' },
  { id: 'ballad', name: 'Ballad' },
  { id: 'coral', name: 'Coral' },
  { id: 'echo', name: 'Echo' },
  { id: 'sage', name: 'Sage' },
  { id: 'shimmer', name: 'Shimmer' },
  { id: 'verse', name: 'Verse' },
  { id: 'marin', name: 'Marin' },
  { id: 'cedar', name: 'Cedar' }
];

const GOOGLE_REALTIME_VOICES: RealtimeVoiceDeclaration[] = [
  { id: 'Zephyr', name: 'Zephyr', description: 'Bright' },
  { id: 'Puck', name: 'Puck', description: 'Upbeat' },
  { id: 'Charon', name: 'Charon', description: 'Informative' },
  { id: 'Kore', name: 'Kore', description: 'Firm' },
  { id: 'Fenrir', name: 'Fenrir', description: 'Excitable' },
  { id: 'Leda', name: 'Leda', description: 'Youthful' },
  { id: 'Orus', name: 'Orus', description: 'Firm' },
  { id: 'Aoede', name: 'Aoede', description: 'Breezy' },
  { id: 'Callirrhoe', name: 'Callirrhoe', description: 'Easy-going' },
  { id: 'Autonoe', name: 'Autonoe', description: 'Bright' },
  { id: 'Enceladus', name: 'Enceladus', description: 'Breathy' },
  { id: 'Iapetus', name: 'Iapetus', description: 'Clear' },
  { id: 'Umbriel', name: 'Umbriel', description: 'Easy-going' },
  { id: 'Algieba', name: 'Algieba', description: 'Smooth' },
  { id: 'Despina', name: 'Despina', description: 'Smooth' },
  { id: 'Erinome', name: 'Erinome', description: 'Clear' },
  { id: 'Algenib', name: 'Algenib', description: 'Gravelly' },
  { id: 'Rasalgethi', name: 'Rasalgethi', description: 'Informative' },
  { id: 'Laomedeia', name: 'Laomedeia', description: 'Upbeat' },
  { id: 'Achernar', name: 'Achernar', description: 'Soft' },
  { id: 'Alnilam', name: 'Alnilam', description: 'Firm' },
  { id: 'Schedar', name: 'Schedar', description: 'Even' },
  { id: 'Gacrux', name: 'Gacrux', description: 'Mature' },
  { id: 'Pulcherrima', name: 'Pulcherrima', description: 'Forward' },
  { id: 'Achird', name: 'Achird', description: 'Friendly' },
  { id: 'Zubenelgenubi', name: 'Zubenelgenubi', description: 'Casual' },
  { id: 'Vindemiatrix', name: 'Vindemiatrix', description: 'Gentle' },
  { id: 'Sadachbia', name: 'Sadachbia', description: 'Lively' },
  { id: 'Sadaltager', name: 'Sadaltager', description: 'Knowledgeable' },
  { id: 'Sulafat', name: 'Sulafat', description: 'Warm' },
];

const REALTIME_VOICE_MODELS: RealtimeVoiceModelDeclaration[] = [
  {
    provider: 'openai',
    id: 'gpt-realtime-2.1',
    name: 'GPT Realtime 2.1',
    transport: 'webrtc',
    execution: 'native-agent',
    defaultVoice: 'marin',
    voices: OPENAI_REALTIME_VOICES,
    supportsTools: true,
    supportsTranscripts: true,
    maxSessionMinutes: 60
  },
  {
    provider: 'openai',
    id: 'gpt-realtime-2.1-mini',
    name: 'GPT Realtime 2.1 mini',
    transport: 'webrtc',
    execution: 'native-agent',
    defaultVoice: 'marin',
    voices: OPENAI_REALTIME_VOICES,
    supportsTools: true,
    supportsTranscripts: true,
    maxSessionMinutes: 60
  },
  // Gemini Live 1 and Gemini 4 Live (December 2026). Both take an optional
  // thinkingLevel, but no floor is declared so neither is sent one: at `high`,
  // Gemini Live 1 sometimes ended its turn on filler ("let me think...") and
  // never gave the answer. Probed over the Live API WebSocket on 2026-12-23.
  // gemini-live-duplex-1 is absent because it refuses this socket ("only
  // supports Interactions API"). OpenAI's gpt-live-1.x are absent for the same
  // reason: /v1/realtime rejects them and /v1/live/sessions needs its own session.
  // Gemini Live 1 is first, so it is Google's default: Google names it as the
  // successor to Gemini 3.8 Live.
  {
    provider: 'google',
    id: 'gemini-live-1',
    name: 'Gemini Live 1',
    transport: 'websocket',
    execution: 'native-agent',
    defaultVoice: 'Kore',
    voices: GOOGLE_REALTIME_VOICES,
    supportsTools: true,
    supportsTranscripts: true
  },
  // Gemini 3.8 Live (GA, September 2026). The base model rejects any
  // thinkingConfig; the Extended Thinking variant refuses to start without one
  // and accepts low/medium/high (minimal is rejected). Both proven over the
  // Live API WebSocket with the session's setup shape on 2026-09-17.
  {
    provider: 'google',
    id: 'gemini-3.8-live',
    name: 'Gemini 3.8 Live',
    transport: 'websocket',
    execution: 'native-agent',
    defaultVoice: 'Kore',
    voices: GOOGLE_REALTIME_VOICES,
    supportsTools: true,
    supportsTranscripts: true
  },
  {
    provider: 'google',
    id: 'gemini-3.8-live-extended-thinking',
    name: 'Gemini 3.8 Live Extended Thinking',
    transport: 'websocket',
    execution: 'native-agent',
    defaultVoice: 'Kore',
    voices: GOOGLE_REALTIME_VOICES,
    supportsTools: true,
    supportsTranscripts: true,
    thinkingLevelFloor: 'low'
  },
  {
    provider: 'google',
    id: 'gemini-4-live',
    name: 'Gemini 4 Live',
    transport: 'websocket',
    execution: 'native-agent',
    defaultVoice: 'Kore',
    voices: GOOGLE_REALTIME_VOICES,
    supportsTools: true,
    supportsTranscripts: true
  },
  {
    provider: 'openai',
    id: 'gpt-live-transcribe',
    name: 'GPT Live Transcribe',
    transport: 'websocket',
    execution: 'transcription-pipeline',
    supportsTools: true,
    supportsTranscripts: true
  },
  {
    provider: 'assemblyai',
    id: 'assemblyai-stt-3-7-realtime-agent',
    name: 'AssemblyAI STT 3.7 Realtime Agent',
    transport: 'websocket',
    execution: 'transcription-pipeline',
    supportsTools: true,
    supportsTranscripts: true
  },
  {
    provider: 'assemblyai',
    id: 'assemblyai-stt-3-7-realtime',
    name: 'AssemblyAI STT 3.7 Realtime',
    transport: 'websocket',
    execution: 'transcription-pipeline',
    supportsTools: true,
    supportsTranscripts: true
  },
  {
    provider: 'assemblyai',
    id: 'universal-3-5-pro',
    name: 'Universal 3.5 Pro Realtime',
    transport: 'websocket',
    execution: 'transcription-pipeline',
    supportsTools: true,
    supportsTranscripts: true
  },
  {
    provider: 'assemblyai',
    id: 'universal-3-6-pro',
    name: 'Universal 3.6 Pro Realtime',
    transport: 'websocket',
    execution: 'transcription-pipeline',
    supportsTools: true,
    supportsTranscripts: true
  },
  {
    provider: 'assemblyai',
    id: 'universal-3-6',
    name: 'Universal 3.6 Realtime',
    transport: 'websocket',
    execution: 'transcription-pipeline',
    supportsTools: true,
    supportsTranscripts: true
  },
  {
    provider: 'elevenlabs',
    id: 'eleven-agents-conversation',
    name: 'ElevenAgents conversation',
    transport: 'websocket',
    execution: 'native-agent',
    supportsDynamicVoices: true,
    supportsTools: true,
    supportsTranscripts: true,
    requiresAgent: true
  }
];

const WIRED_REALTIME_VOICE_PROVIDERS: RealtimeVoiceProvider[] = ['openai', 'google', 'assemblyai'];

export const REALTIME_VOICE_PROVIDER_PRIORITY: RealtimeVoiceProvider[] = [
  'openai',
  'google',
  'assemblyai'
];

export function getRealtimeVoiceProviders(): RealtimeVoiceProvider[] {
  return [...WIRED_REALTIME_VOICE_PROVIDERS];
}

export function getRealtimeVoiceModelsForProvider(provider: string): RealtimeVoiceModelDeclaration[] {
  return REALTIME_VOICE_MODELS.filter(model => model.provider === provider);
}

export function getRealtimeVoiceModel(
  provider: string | undefined,
  modelId: string | undefined
): RealtimeVoiceModelDeclaration | undefined {
  if (!provider || !modelId) {
    return undefined;
  }
  return REALTIME_VOICE_MODELS.find(model => model.provider === provider && model.id === modelId);
}

export function buildRealtimeVoiceProviderAvailability(
  settings: LLMProviderSettings | null,
  _appStates: RealtimeAppCapabilityStates = {}
): RealtimeVoiceProviderAvailability[] {
  return getRealtimeVoiceProviders().map(provider => {
    const models = getEnabledRealtimeModelsForProvider(settings, provider);
    const providerConfig = settings?.providers?.[provider];
    return {
      provider,
      enabled: providerConfig?.enabled === true,
      configured: !!providerConfig?.apiKey?.trim(),
      models
    };
  });
}

export function resolveDefaultRealtimeVoiceSelection(
  settings: LLMProviderSettings | null,
  availability: RealtimeVoiceProviderAvailability[] = buildRealtimeVoiceProviderAvailability(settings)
): ResolvedRealtimeVoiceSelection {
  const configuredDefault = settings?.defaultRealtimeVoiceModel;
  const source = getSelectionSource(configuredDefault);

  if (source === 'user') {
    return resolveUserRealtimeSelection(configuredDefault, availability);
  }

  return resolveAutoRealtimeSelection(availability);
}

function resolveUserRealtimeSelection(
  configuredDefault: DefaultRealtimeVoiceModelSettings | undefined,
  availability: RealtimeVoiceProviderAvailability[]
): ResolvedRealtimeVoiceSelection {
  const provider = configuredDefault?.provider as RealtimeVoiceProvider | undefined;
  const model = getRetiredRealtimeModel(provider, configuredDefault?.model)?.replacement ?? configuredDefault?.model;
  const voice = configuredDefault?.voice;

  if (!provider || !model) {
    return {
      source: 'user',
      status: 'invalid',
      reason: 'No realtime voice provider/model selected.'
    };
  }

  const providerAvailability = availability.find(item => item.provider === provider);
  if (!providerAvailability?.enabled || !providerAvailability.configured) {
    return {
      provider,
      model,
      voice,
      source: 'user',
      status: 'invalid',
      reason: `Realtime voice provider "${provider}" is not enabled and configured.`
    };
  }

  if (!providerAvailability.models?.some(candidate => candidate.id === model)) {
    return {
      provider,
      model,
      voice,
      source: 'user',
      status: 'invalid',
      reason: `Realtime voice model "${model}" is not available for provider "${provider}".`
    };
  }

  return {
    provider,
    model,
    voice: voice || getRealtimeVoiceModel(provider, model)?.defaultVoice,
    source: 'user',
    status: 'resolved'
  };
}

function resolveAutoRealtimeSelection(
  availability: RealtimeVoiceProviderAvailability[]
): ResolvedRealtimeVoiceSelection {
  for (const provider of REALTIME_VOICE_PROVIDER_PRIORITY) {
    const providerAvailability = availability.find(item => item.provider === provider);
    const firstModel = providerAvailability?.models?.[0];
    if (!providerAvailability?.enabled || !providerAvailability.configured || !firstModel) {
      continue;
    }

    return {
      provider,
      model: firstModel.id,
      voice: firstModel.defaultVoice,
      source: 'auto',
      status: 'resolved'
    };
  }

  return {
    source: 'auto',
    status: 'unavailable',
    reason: 'No configured realtime voice provider is available.'
  };
}

function getEnabledRealtimeModelsForProvider(
  settings: LLMProviderSettings | null,
  provider: RealtimeVoiceProvider
): RealtimeVoiceModelDeclaration[] {
  const modelConfig = settings?.providers?.[provider]?.models;
  return getRealtimeVoiceModelsForProvider(provider).filter(model => modelConfig?.[model.id]?.enabled !== false);
}

function getSelectionSource(
  configuredDefault: DefaultRealtimeVoiceModelSettings | undefined
): VoiceDefaultSelectionSource {
  if (configuredDefault?.source === 'auto') {
    return 'auto';
  }

  if (configuredDefault?.source === 'user') {
    return 'user';
  }

  return configuredDefault?.provider || configuredDefault?.model ? 'user' : 'auto';
}
