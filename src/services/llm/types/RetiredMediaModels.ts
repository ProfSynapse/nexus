/**
 * Media model ids that providers have shut down or scheduled for
 * shutdown, each with the successor the provider documents.
 *
 * The catalogs no longer offer these ids, but saved settings, per-conversation
 * settings, saved prompts and agent tool calls can still name them. Everything
 * that turns a stored or caller-supplied id into a request runs it through the
 * resolvers here, so an old id keeps working on its successor instead of
 * failing on the shutdown date.
 *
 * Sources:
 * - https://ai.google.dev/gemini-api/docs/deprecations
 * - https://developers.openai.com/api/docs/deprecations
 * - OpenRouter's /api/v1/images/models descriptions for gpt-5-image and
 *   gpt-5-image-mini, which name GPT Image 1 and GPT Image 1 Mini as the image
 *   models underneath.
 */

import type { LLMProviderSettings } from '../../../types/llm/ProviderTypes';
import { getVideoModel, type VideoProvider } from './VideoTypes';

export type ImageModelProvider = 'google' | 'openrouter' | 'openai';

export interface RetiredModel {
  /** The id that was retired. */
  id: string;
  /** The provider-documented successor, on the same provider. */
  replacement: string;
  /** Shutdown date (YYYY-MM-DD), past or scheduled. */
  shutdown: string;
}

interface RetiredImageModelEntry {
  replacement: string;
  shutdown: string;
  /** Providers whose catalog offered this id and also offers the replacement. */
  providers: ImageModelProvider[];
}

// Image ids are provider-neutral internal ids, so one entry covers every
// provider that served the id.
const RETIRED_IMAGE_MODELS: Readonly<Record<string, RetiredImageModelEntry>> = {
  'gpt-image-2': { replacement: 'gpt-image-2.6-sunburst', shutdown: '2027-02-10', providers: ['openai', 'openrouter'] },
  'gpt-image-2-2026-04-21': { replacement: 'gpt-image-2.6-sunburst', shutdown: '2027-02-10', providers: ['openai', 'openrouter'] },
  'gpt-image-1': { replacement: 'gpt-image-2.5-sunburst', shutdown: '2026-10-23', providers: ['openai'] },
  'gpt-image-1.5': { replacement: 'gpt-image-2.5-sunburst', shutdown: '2026-12-01', providers: ['openai'] },
  'gpt-image-1-mini': { replacement: 'gpt-image-2.5-flare', shutdown: '2026-12-01', providers: ['openai'] },
  'gemini-2.5-flash-image': { replacement: 'gemini-3.1-flash-lite-image', shutdown: '2027-03-15', providers: ['google', 'openrouter'] },
  'gemini-3.1-flash-image-preview': { replacement: 'gemini-nano-banana-2.1', shutdown: '2026-06-25', providers: ['google', 'openrouter'] },
  'gemini-3-pro-image-preview': { replacement: 'gemini-3-pro-image', shutdown: '2026-06-25', providers: ['google', 'openrouter'] },
  // OpenRouter-only chat image models built on GPT Image 1 / GPT Image 1 Mini.
  'gpt-5-image': { replacement: 'gpt-image-2.5-sunburst', shutdown: '2026-10-23', providers: ['openrouter'] },
  'gpt-5-image-mini': { replacement: 'gpt-image-2.5-flare', shutdown: '2026-12-01', providers: ['openrouter'] },
};

const GEMINI_OMNI = 'gemini-omni-1.2-flash';

// Video ids are provider-scoped. Every Google-direct id below names
// gemini-omni-1.2-flash as its replacement on the deprecations page (read
// 2026-12-04). Google routes gemini-omni-1.1-flash requests to 1.2 from
// 2026-12-03.
const RETIRED_VIDEO_MODELS: Readonly<Partial<Record<VideoProvider, Readonly<Record<string, Omit<RetiredModel, 'id'>>>>>> = {
  google: {
    'gemini-omni-1.1-flash': { replacement: GEMINI_OMNI, shutdown: '2026-12-03' },
    'veo-3.1-generate-preview': { replacement: GEMINI_OMNI, shutdown: '2026-10-22' },
    'veo-3.1-fast-generate-preview': { replacement: GEMINI_OMNI, shutdown: '2026-10-22' },
    'veo-3.1-lite-generate-preview': { replacement: GEMINI_OMNI, shutdown: '2026-10-22' },
    'gemini-omni-flash-preview': { replacement: GEMINI_OMNI, shutdown: '2026-10-22' },
    'veo-3.0-generate-001': { replacement: GEMINI_OMNI, shutdown: '2026-06-30' },
    'veo-3.0-fast-generate-001': { replacement: GEMINI_OMNI, shutdown: '2026-06-30' },
    'veo-2.0-generate-001': { replacement: GEMINI_OMNI, shutdown: '2026-06-30' },
  },
};

const OPENAI_SPEECH_SUCCESSOR = 'gpt-realtime-2.1-mini';

// Speech and realtime ids, by provider. Google's replacements share their
// predecessors' voices. OpenAI's Speech API models all name
// gpt-realtime-2.1-mini as their replacement on the deprecations page (read
// 2026-12-04); it runs on the Realtime API, which has most of their voices
// under the same names. RETIRED_SPEECH_VOICES moves the rest.
const RETIRED_SPEECH_MODELS: Readonly<Record<string, Readonly<Record<string, Omit<RetiredModel, 'id'>>>>> = {
  openrouter: {
    'fish-audio/s1': { replacement: 'fish-audio/s2-pro', shutdown: '2026-12-31' },
  },
  openai: {
    'tts-1': { replacement: OPENAI_SPEECH_SUCCESSOR, shutdown: '2027-01-06' },
    'tts-1-hd': { replacement: OPENAI_SPEECH_SUCCESSOR, shutdown: '2027-01-06' },
    'gpt-4o-mini-tts': { replacement: OPENAI_SPEECH_SUCCESSOR, shutdown: '2027-01-06' },
    'gpt-4o-mini-tts-2025-03-20': { replacement: OPENAI_SPEECH_SUCCESSOR, shutdown: '2027-01-06' },
    'gpt-4o-mini-tts-2025-12-15': { replacement: OPENAI_SPEECH_SUCCESSOR, shutdown: '2027-01-06' },
  },
  google: {
    'gemini-3.1-flash-tts-preview': { replacement: 'gemini-3.8-flash-tts', shutdown: '2026-12-18' },
    'gemini-2.5-flash-preview-tts': { replacement: 'gemini-3.8-flash-tts', shutdown: '2026-12-18' },
    'gemini-2.5-pro-preview-tts': { replacement: 'gemini-3.8-flash-tts', shutdown: '2026-12-18' },
  },
};

// Speech voices a provider no longer offers on any of its speech models, with
// the nearest current voice. The Speech API had fable, nova and onyx; the
// Realtime API voice list (alloy, ash, ballad, coral, echo, sage, shimmer,
// verse, marin, cedar) does not. OpenAI's docs describe none of these voices,
// so the pairs are a judgment call by commonly heard character: fable, the
// storyteller, to ballad; nova, the brighter female voice, to marin; onyx,
// the deep male voice, to cedar. Marin and cedar are the two voices OpenAI
// recommends for quality.
const RETIRED_SPEECH_VOICES: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  openai: { fable: 'ballad', nova: 'marin', onyx: 'cedar' },
};

const RETIRED_REALTIME_MODELS: Readonly<Record<string, Readonly<Record<string, Omit<RetiredModel, 'id'>>>>> = {
  google: {
    'gemini-3.1-flash-live-preview': { replacement: 'gemini-3.8-live', shutdown: '2026-11-17' },
    'gemini-2.5-flash-native-audio-preview-12-2025': { replacement: 'gemini-3.8-live', shutdown: '2027-03-31' },
  },
  openai: {
    'gpt-realtime-mini': { replacement: 'gpt-realtime-2.1-mini', shutdown: '2027-01-20' },
    'gpt-realtime-mini-2025-12-15': { replacement: 'gpt-realtime-2.1-mini', shutdown: '2027-01-20' },
    'gpt-realtime-mini-2025-10-06': { replacement: 'gpt-realtime-2.1-mini', shutdown: '2026-07-23' },
    'gpt-4o-mini-realtime': { replacement: 'gpt-realtime-2.1-mini', shutdown: '2027-01-20' },
    'gpt-realtime': { replacement: 'gpt-realtime-2.1', shutdown: '2027-01-20' },
    'gpt-realtime-2025-08-28': { replacement: 'gpt-realtime-2.1', shutdown: '2027-01-20' },
    'gpt-4o-realtime': { replacement: 'gpt-realtime-2.1', shutdown: '2027-01-20' },
    'gpt-realtime-2': { replacement: 'gpt-realtime-2.1', shutdown: '2027-06-01' },
    // Older previews skip their intermediate successors and resolve to the
    // current catalog's speech-to-speech family. Shutdown dates retain provenance.
    'gpt-4o-realtime-preview': { replacement: 'gpt-realtime-2.1', shutdown: '2026-05-07' },
    'gpt-4o-realtime-preview-2025-06-03': { replacement: 'gpt-realtime-2.1', shutdown: '2026-05-07' },
    'gpt-4o-realtime-preview-2024-12-17': { replacement: 'gpt-realtime-2.1', shutdown: '2026-05-07' },
    'gpt-4o-realtime-preview-2024-10-01': { replacement: 'gpt-realtime-2.1', shutdown: '2025-10-10' },
    'gpt-4o-mini-realtime-preview': { replacement: 'gpt-realtime-2.1-mini', shutdown: '2026-05-07' },
  },
};

function lookUpRetired(
  table: Readonly<Record<string, Readonly<Record<string, Omit<RetiredModel, 'id'>>>>>,
  provider: string | undefined,
  model: string | undefined
): RetiredModel | undefined {
  if (!provider || !model || !Object.prototype.hasOwnProperty.call(table, provider)) return undefined;
  const models = table[provider];
  return Object.prototype.hasOwnProperty.call(models, model) ? { id: model, ...models[model] } : undefined;
}

/** The retirement record for a speech id on a provider, or undefined when the id is current. */
export function getRetiredSpeechModel(provider: string | undefined, model: string | undefined): RetiredModel | undefined {
  return lookUpRetired(RETIRED_SPEECH_MODELS, provider, model);
}

/** The voice that replaces a saved speech voice the provider no longer offers, or undefined when the voice is current. */
export function getRetiredSpeechVoice(provider: string | undefined, voice: string | undefined): string | undefined {
  if (!provider || !voice || !Object.prototype.hasOwnProperty.call(RETIRED_SPEECH_VOICES, provider)) return undefined;
  const voices = RETIRED_SPEECH_VOICES[provider];
  return Object.prototype.hasOwnProperty.call(voices, voice) ? voices[voice] : undefined;
}

/** The retirement record for a realtime voice id on a provider, or undefined when the id is current. */
export function getRetiredRealtimeModel(provider: string | undefined, model: string | undefined): RetiredModel | undefined {
  return lookUpRetired(RETIRED_REALTIME_MODELS, provider, model);
}

/** The retirement record for an image id on a provider, or undefined when the id is current. */
export function getRetiredImageModel(provider: string | undefined, model: string | undefined): RetiredModel | undefined {
  if (!provider || !model) return undefined;
  const entry = Object.prototype.hasOwnProperty.call(RETIRED_IMAGE_MODELS, model) ? RETIRED_IMAGE_MODELS[model] : undefined;
  if (!entry || !entry.providers.includes(provider as ImageModelProvider)) return undefined;
  return { id: model, replacement: entry.replacement, shutdown: entry.shutdown };
}

/** The retirement record for a video id on a provider, or undefined when the id is current. */
export function getRetiredVideoModel(provider: string | undefined, model: string | undefined): RetiredModel | undefined {
  if (!provider || !model) return undefined;
  const table = RETIRED_VIDEO_MODELS[provider as VideoProvider];
  const entry = table && Object.prototype.hasOwnProperty.call(table, model) ? table[model] : undefined;
  return entry ? { id: model, ...entry } : undefined;
}

/** The provider that served a retired video id, for calls that name a model without a provider. */
export function findRetiredVideoModelProvider(model: string | undefined): VideoProvider | undefined {
  if (!model) return undefined;
  for (const [provider, table] of Object.entries(RETIRED_VIDEO_MODELS)) {
    if (table && Object.prototype.hasOwnProperty.call(table, model)) return provider as VideoProvider;
  }
  return undefined;
}

/** The sentence a caller sees when a retired id was swapped for its successor. */
export function describeRetiredModelSubstitution(retired: RetiredModel): string {
  return `Model "${retired.id}" was retired by its provider (shutdown ${retired.shutdown}); used its replacement "${retired.replacement}" instead.`;
}

/** Every retired image id, for tests and diagnostics. */
export function listRetiredImageModels(): Array<RetiredModel & { providers: ImageModelProvider[] }> {
  return Object.entries(RETIRED_IMAGE_MODELS).map(([id, entry]) => ({ id, ...entry, providers: [...entry.providers] }));
}

/** Every retired video id with its provider, for tests and diagnostics. */
export function listRetiredVideoModels(): Array<RetiredModel & { provider: VideoProvider }> {
  return Object.entries(RETIRED_VIDEO_MODELS).flatMap(([provider, table]) =>
    Object.entries(table ?? {}).map(([id, entry]) => ({ id, provider: provider as VideoProvider, ...entry }))
  );
}

/**
 * Point saved image, video, speech and realtime defaults that name a retired id at the
 * documented successor, in place, along with a saved speech voice the
 * successor does not have. Returns whether anything changed.
 *
 * Runs on every settings load, in memory only. It never writes data.json on
 * its own: the stored value is left for the user's next edit of that setting,
 * so a synced device still on an older plugin version keeps reading an id it
 * knows. The video aspect ratio and resolution are kept when the successor
 * supports them and fall back to its defaults otherwise.
 */
export function normalizeRetiredMediaDefaults(llmProviders: LLMProviderSettings | undefined): boolean {
  if (!llmProviders) return false;
  let changed = false;

  const image = llmProviders.defaultImageModel;
  const retiredImage = getRetiredImageModel(image?.provider, image?.model);
  if (image && retiredImage) {
    llmProviders.defaultImageModel = { ...image, model: retiredImage.replacement };
    changed = true;
  }

  const speech = llmProviders.defaultSpeechModel;
  const retiredSpeech = getRetiredSpeechModel(speech?.provider, speech?.model);
  const retiredSpeechVoice = getRetiredSpeechVoice(speech?.provider, speech?.voice);
  if (speech && (retiredSpeech || retiredSpeechVoice)) {
    llmProviders.defaultSpeechModel = {
      ...speech,
      model: retiredSpeech?.replacement ?? speech.model,
      voice: retiredSpeechVoice ?? speech.voice,
    };
    changed = true;
  }

  const realtime = llmProviders.defaultRealtimeVoiceModel;
  const retiredRealtime = getRetiredRealtimeModel(realtime?.provider, realtime?.model);
  if (realtime && retiredRealtime) {
    llmProviders.defaultRealtimeVoiceModel = { ...realtime, model: retiredRealtime.replacement };
    changed = true;
  }

  const video = llmProviders.defaultVideoModel;
  const retiredVideo = getRetiredVideoModel(video?.provider, video?.model);
  if (video && retiredVideo) {
    const successor = getVideoModel(video.provider, retiredVideo.replacement);
    llmProviders.defaultVideoModel = {
      ...video,
      model: retiredVideo.replacement,
      aspectRatio: successor && video.aspectRatio && !successor.aspectRatios.includes(video.aspectRatio)
        ? successor.defaultAspectRatio
        : video.aspectRatio,
      resolution: successor && video.resolution && !successor.resolutions.includes(video.resolution)
        ? successor.defaultResolution
        : video.resolution,
    };
    changed = true;
  }

  return changed;
}
