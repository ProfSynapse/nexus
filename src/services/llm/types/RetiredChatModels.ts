/** Chat models removed from the catalogs with a documented successor. */
import type { LLMProviderSettings } from '../../../types/llm/ProviderTypes';
import type { RetiredModel } from './RetiredMediaModels';

// Every successor below is in the shipped catalog for the same provider, so a
// saved selection lands on a model the picker can show.
//
// Sources (read 2026-12-04):
// - Google: https://ai.google.dev/gemini-api/docs/deprecations. Argon stops
//   serving on December 15, 2026 and redirects to Carbon.
// - OpenAI: https://developers.openai.com/api/docs/deprecations and the
//   `shutdown_date` field on GET /v1/models. The "pro" successors are
//   gpt-6.2-sol with `reasoning.mode: pro`; Nexus does not send that mode, so
//   they run as plain gpt-6.2-sol.
// - OpenRouter: `expiration_date` on https://openrouter.ai/api/v1/models. Only
//   the ids OpenRouter itself marks as expiring are listed; it has not dated
//   GPT-4o or GPT-4.1.
// - Requesty: the `retires` field on https://router.requesty.ai/v1/models,
//   which follows OpenAI's dates for both groups.
// - Anthropic: https://platform.claude.com/docs/en/about-claude/model-deprecations
// - Mistral: https://docs.mistral.ai/models, "Deprecated & retired models".
//   Magistral Medium retired on July 31, 2026 with Mistral Medium 3.5 as the
//   named alternative.
const OPENAI_DEC_11 = '2026-12-11';
const OPENAI_JAN_14 = '2027-01-14';

const RETIRED_CHAT_MODELS: Readonly<Record<string, Readonly<Record<string, Omit<RetiredModel, 'id'>>>>> = {
  google: {
    'gemini-4-argon': { replacement: 'gemini-4-carbon', shutdown: '2026-12-15' }
  },
  openai: {
    'gpt-5': { replacement: 'gpt-6.2-sol', shutdown: OPENAI_DEC_11 },
    'gpt-5-2025-08-07': { replacement: 'gpt-6.2-sol', shutdown: OPENAI_DEC_11 },
    'gpt-5-mini': { replacement: 'gpt-6.1-terra', shutdown: OPENAI_DEC_11 },
    'gpt-5-mini-2025-08-07': { replacement: 'gpt-6.1-terra', shutdown: OPENAI_DEC_11 },
    'gpt-5-nano': { replacement: 'gpt-6-luna', shutdown: OPENAI_DEC_11 },
    'gpt-5-nano-2025-08-07': { replacement: 'gpt-6-luna', shutdown: OPENAI_DEC_11 },
    'gpt-5-pro': { replacement: 'gpt-6.2-sol', shutdown: OPENAI_DEC_11 },
    'gpt-5-pro-2025-10-06': { replacement: 'gpt-6.2-sol', shutdown: OPENAI_DEC_11 },
    'o3': { replacement: 'gpt-6.2-sol', shutdown: OPENAI_DEC_11 },
    'o3-2025-04-16': { replacement: 'gpt-6.2-sol', shutdown: OPENAI_DEC_11 },
    'o3-pro': { replacement: 'gpt-6.2-sol', shutdown: OPENAI_DEC_11 },
    'o3-pro-2025-06-10': { replacement: 'gpt-6.2-sol', shutdown: OPENAI_DEC_11 },
    'gpt-4o': { replacement: 'gpt-6-luna', shutdown: OPENAI_JAN_14 },
    'gpt-4o-2024-08-06': { replacement: 'gpt-6-luna', shutdown: OPENAI_JAN_14 },
    'gpt-4o-2024-11-20': { replacement: 'gpt-6-luna', shutdown: OPENAI_JAN_14 },
    'gpt-4o-mini': { replacement: 'gpt-6-luna', shutdown: OPENAI_JAN_14 },
    'gpt-4o-mini-2024-07-18': { replacement: 'gpt-6-luna', shutdown: OPENAI_JAN_14 },
    'gpt-4.1': { replacement: 'gpt-6-luna', shutdown: OPENAI_JAN_14 },
    'gpt-4.1-2025-04-14': { replacement: 'gpt-6-luna', shutdown: OPENAI_JAN_14 },
    'gpt-4.1-mini': { replacement: 'gpt-6-luna', shutdown: OPENAI_JAN_14 },
    'gpt-4.1-mini-2025-04-14': { replacement: 'gpt-6-luna', shutdown: OPENAI_JAN_14 }
  },
  // https://api-docs.deepseek.com/updates: V4 Flash retired on 2026-09-10. Its id
  // is "temporarily routed" to the current Flash with no end date given.
  deepseek: {
    'deepseek-v4-flash': { replacement: 'deepseek-flash', shutdown: '2026-09-10' },
    'deepseek-v4-flash-thinking': { replacement: 'deepseek-flash-thinking', shutdown: '2026-09-10' }
  },
  openrouter: {
    // `expiration_date` read 2026-12-23. Google names 3.8 Flash as the successor
    // to 3.7; it names none for 3.6, so the same-priced current Flash stands in.
    'google/gemini-3.7-flash': { replacement: 'google/gemini-3.8-flash', shutdown: '2027-01-28' },
    'google/gemini-3.6-flash': { replacement: 'google/gemini-3.8-flash', shutdown: '2027-01-28' },
    'google/gemini-4-argon': { replacement: 'google/gemini-4-carbon', shutdown: '2026-12-15' },
    'openai/gpt-5': { replacement: 'openai/gpt-6.2-sol', shutdown: OPENAI_DEC_11 },
    'openai/gpt-5-2025-08-07': { replacement: 'openai/gpt-6.2-sol', shutdown: OPENAI_DEC_11 },
    'openai/gpt-5-mini': { replacement: 'openai/gpt-6.1-terra', shutdown: OPENAI_DEC_11 },
    'openai/gpt-5-mini-2025-08-07': { replacement: 'openai/gpt-6.1-terra', shutdown: OPENAI_DEC_11 },
    'openai/gpt-5-nano': { replacement: 'openai/gpt-6-luna', shutdown: OPENAI_DEC_11 },
    'openai/gpt-5-nano-2025-08-07': { replacement: 'openai/gpt-6-luna', shutdown: OPENAI_DEC_11 },
    'openai/gpt-5-pro': { replacement: 'openai/gpt-6.2-sol', shutdown: OPENAI_DEC_11 },
    'openai/gpt-5-pro-2025-10-06': { replacement: 'openai/gpt-6.2-sol', shutdown: OPENAI_DEC_11 },
    'openai/o3': { replacement: 'openai/gpt-6.2-sol', shutdown: OPENAI_DEC_11 },
    'openai/o3-2025-04-16': { replacement: 'openai/gpt-6.2-sol', shutdown: OPENAI_DEC_11 },
    'openai/o3-pro': { replacement: 'openai/gpt-6.2-sol', shutdown: OPENAI_DEC_11 },
    'openai/o3-pro-2025-06-10': { replacement: 'openai/gpt-6.2-sol', shutdown: OPENAI_DEC_11 }
  },
  requesty: {
    'openai/gpt-5': { replacement: 'openai/gpt-6.2-sol', shutdown: OPENAI_DEC_11 },
    'openai/gpt-5-2025-08-07': { replacement: 'openai/gpt-6.2-sol', shutdown: OPENAI_DEC_11 },
    'openai/gpt-5-mini': { replacement: 'openai/gpt-6.1-terra', shutdown: OPENAI_DEC_11 },
    'openai/gpt-5-mini-2025-08-07': { replacement: 'openai/gpt-6.1-terra', shutdown: OPENAI_DEC_11 },
    'openai/gpt-5-nano': { replacement: 'openai/gpt-6-luna', shutdown: OPENAI_DEC_11 },
    'openai/gpt-5-nano-2025-08-07': { replacement: 'openai/gpt-6-luna', shutdown: OPENAI_DEC_11 },
    'openai/gpt-5-pro': { replacement: 'openai/gpt-6.2-sol', shutdown: OPENAI_DEC_11 },
    'openai/gpt-5-pro-2025-10-06': { replacement: 'openai/gpt-6.2-sol', shutdown: OPENAI_DEC_11 },
    'openai/o3': { replacement: 'openai/gpt-6.2-sol', shutdown: OPENAI_DEC_11 },
    'openai/o3-2025-04-16': { replacement: 'openai/gpt-6.2-sol', shutdown: OPENAI_DEC_11 },
    'openai/o3-pro': { replacement: 'openai/gpt-6.2-sol', shutdown: OPENAI_DEC_11 },
    'openai/o3-pro-2025-06-10': { replacement: 'openai/gpt-6.2-sol', shutdown: OPENAI_DEC_11 },
    'openai/gpt-4o': { replacement: 'openai/gpt-6-luna', shutdown: OPENAI_JAN_14 },
    'openai/gpt-4o-2024-08-06': { replacement: 'openai/gpt-6-luna', shutdown: OPENAI_JAN_14 },
    'openai/gpt-4o-2024-11-20': { replacement: 'openai/gpt-6-luna', shutdown: OPENAI_JAN_14 },
    'openai/gpt-4o-mini': { replacement: 'openai/gpt-6-luna', shutdown: OPENAI_JAN_14 },
    'openai/gpt-4o-mini-2024-07-18': { replacement: 'openai/gpt-6-luna', shutdown: OPENAI_JAN_14 },
    'openai/gpt-4.1': { replacement: 'openai/gpt-6-luna', shutdown: OPENAI_JAN_14 },
    'openai/gpt-4.1-2025-04-14': { replacement: 'openai/gpt-6-luna', shutdown: OPENAI_JAN_14 },
    'openai/gpt-4.1-mini': { replacement: 'openai/gpt-6-luna', shutdown: OPENAI_JAN_14 },
    'openai/gpt-4.1-mini-2025-04-14': { replacement: 'openai/gpt-6-luna', shutdown: OPENAI_JAN_14 }
  },
  anthropic: {
    'claude-opus-4-5-20251101': { replacement: 'claude-opus-5-5', shutdown: '2027-01-22' }
  },
  mistral: {
    'magistral-medium-latest': { replacement: 'mistral-medium-latest', shutdown: '2026-07-31' }
  }
};

export function getRetiredChatModel(provider: string | null | undefined, model: string | null | undefined): RetiredModel | undefined {
  if (!provider || !model || !Object.prototype.hasOwnProperty.call(RETIRED_CHAT_MODELS, provider)) return undefined;
  const models = RETIRED_CHAT_MODELS[provider];
  return Object.prototype.hasOwnProperty.call(models, model) ? { id: model, ...models[model] } : undefined;
}

/** Every retired chat id with its provider, for tests and diagnostics. */
export function listRetiredChatModels(): Array<RetiredModel & { provider: string }> {
  return Object.entries(RETIRED_CHAT_MODELS).flatMap(([provider, models]) =>
    Object.entries(models).map(([id, entry]) => ({ id, provider, ...entry }))
  );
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
