/** Real settings + agent: startup key hydration must publish to an early subscriber. */
import type { App, Plugin, Vault } from 'obsidian';
import { Settings } from '../../src/settings';
import { PromptManagerAgent } from '../../src/agents/promptManager/promptManager';
import { ToolCliNormalizer } from '../../src/agents/toolManager/services/ToolCliNormalizer';
import { __setRequestUrlMock } from '../mocks/obsidian';

it.each(['agent-first', 'settings-first'])('media discovery survives %s startup order without a timer or settings write', async order => {
  const wire = jest.fn(); __setRequestUrlMock(wire);
  let release!: (value: unknown) => void;
  const pending = new Promise<unknown>(resolve => { release = resolve; });
  const vault = { getName: () => 'synthetic-vault', configDir: '.obsidian' } as Vault;
  const app = { vault, secretStorage: {
    getSecret: (id: string) => id === 'nexus-llm-openrouter-apikey' ? 'synthetic-key' : null,
    setSecret: jest.fn(), listSecrets: () => ['nexus-llm-openrouter-apikey'],
  } } as unknown as App;
  const plugin = { app, loadData: jest.fn(() => pending), saveData: jest.fn() } as unknown as Plugin;
  const settings = new Settings(plugin);
  const makeAgent = () => new PromptManagerAgent(settings, { getLLMService: () => ({}), getSettings: () => settings.settings.llmProviders } as never, {} as never, {} as never, app, vault, null);
  let agent: PromptManagerAgent | undefined = order === 'agent-first' ? makeAgent() : undefined;
  if (agent) expect(agent.hasTool('generateVideo')).toBe(false);
  const loading = settings.loadSettings();
  release({ secureApiKeyStorage: true, llmProviders: { providers: { openrouter: { enabled: true, apiKey: '' } } } });
  await loading;
  agent ??= makeAgent();
  try {
    expect(agent.getTools().map(t => t.slug)).toEqual(expect.arrayContaining(['generateImage', 'generateVideo', 'checkGeneratedArtifact', 'generateAudio', 'listVoices']));
    const normalizer = new ToolCliNormalizer(new Map([['promptManager', agent]]));
    const schema = normalizer.buildCliSchema('promptManager', agent.getTool('generateVideo')!);
    expect(schema.arguments?.map(a => a.flag)).toContain('--source-video-path');
    expect(plugin.saveData).not.toHaveBeenCalled(); expect(wire).not.toHaveBeenCalled();
  } finally { agent.onunload(); }
});
