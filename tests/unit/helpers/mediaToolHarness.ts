import { App, TFile, TFolder } from 'obsidian';
import { BaseAgent } from '../../../src/agents/baseAgent';
import { AttachMediaTool } from '../../../src/agents/promptManager/tools/attachMedia';
import { ListTool } from '../../../src/agents/storageManager/tools/list';
import { ToolManagerAgent } from '../../../src/agents/toolManager/toolManager';
import { DirectToolExecutor } from '../../../src/services/chat/DirectToolExecutor';
import type { Tool } from '../../../src/services/llm/adapters/types';

class MediaAgent extends BaseAgent {
  constructor(name: string, tool: AttachMediaTool | ListTool) {
    super(name, name, '1.0.0');
    this.registerTool(tool);
  }
}

export async function mediaToolHarness() {
  const app = new App();
  const folder = new TFolder('Recordings');
  folder.children = ['old.mp3', 'daily meeting.mp3', 'recap.mp4'].map((name, index) =>
    Object.assign(new TFile(name, 'Recordings/' + name), { stat: { size: 3, ctime: index, mtime: index } }));
  app.vault.getAbstractFileByPath = jest.fn(() => folder);
  const prompt = new MediaAgent('promptManager', new AttachMediaTool(app));
  const storage = new MediaAgent('storageManager', new ListTool(app));
  const manager = new ToolManagerAgent(app, new Map([[prompt.name, prompt], [storage.name, storage]]));
  const executor = new DirectToolExecutor({
    agentProvider: { getAllAgents: () => [manager], getAgent: name => name === manager.name ? manager : null }
  });
  const tools = await executor.getAvailableTools() as Tool[];
  return { tools, executor };
}
