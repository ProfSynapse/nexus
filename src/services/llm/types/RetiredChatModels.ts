/** Chat models removed from the catalogs with a documented successor. */
import type { LLMProviderSettings } from '../../../types/llm/ProviderTypes';
import type { RetiredModel } from './RetiredMediaModels';

// Google's retirement notice: Argon stops serving on December 15, 2026 and
// redirects to Carbon. Both successors already exist in the shipped catalogs.
const RETIRED_CHAT_MODELS: Readonly<Record<string, Readonly<Record<string, Omit<RetiredModel, 'id'>>>>> = {
  google: {
    'gemini-4-argon': { replacement: 'gemini-4-carbon', shutdown: '2026-12-15' }
  },
  openrouter: {
    'google/gemini-4-argon': { replacement: 'google/gemini-4-carbon', shutdown: '2026-12-15' }
  }
};

export function getRetiredChatModel(provider: string | null | undefined, model: string | null | undefined): RetiredModel | undefined {
  if (!provider || !model || !Object.prototype.hasOwnProperty.call(RETIRED_CHAT_MODELS, provider)) return undefined;
  const models = RETIRED_CHAT_MODELS[provider];
  return Object.prototype.hasOwnProperty.call(models, model) ? { id: model, ...models[model] } : undefined;
}

/** Like media defaults, normalize in memory; loading must not rewrite synced data.json. */
export function normalizeRetiredChatDefaults(settings: LLMProviderSettings | undefined): boolean {
  if (!settings) return false;
  let changed = false;
  for (const key of ['defaultModel', 'agentModel'] as const) {
    const selection = settings[key];
    const retired = getRetiredChatModel(selection?.provider, selection?.model);
    if (selection && retired) {
      settings[key] = { ...selection, model: retired.replacement };
      changed = true;
    }
  }
  return changed;
}
