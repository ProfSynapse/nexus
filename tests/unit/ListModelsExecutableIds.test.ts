/** Discovery must return IDs accepted by the executable adapter, including :1m. */
import { ListModelsTool } from '../../src/agents/promptManager/tools/listModels';
import { AnthropicAdapter } from '../../src/services/llm/adapters/anthropic/AnthropicAdapter';
import { StaticModelsService } from '../../src/services/StaticModelsService';
import type { LLMProviderManager } from '../../src/services/llm/providers/ProviderManager';

it('lists the Anthropic adapter IDs rather than ambiguous static API names', async () => {
  const adapter = new AnthropicAdapter('unused-test-key');
  const executable = await adapter.listModels();
  const manager = {
    getAvailableModels: async () => StaticModelsService.getInstance().getModelsForProvider('anthropic'),
    getLLMService: () => ({ getAvailableModels: async () => executable.map(model => ({ ...model, provider: 'anthropic' })) }),
    getSettings: () => ({ defaultModel: { provider: 'anthropic', model: 'claude-opus-5-5' } }),
  } as unknown as LLMProviderManager;
  const result = await new ListModelsTool(manager).execute({});
  expect(result.success).toBe(true);
  const ids = result.data.providers.find(provider => provider.provider === 'anthropic')?.models;
  expect(ids).toEqual(executable.map(model => model.id));
  expect(ids).toContain('claude-haiku-5-5:1m');
});
