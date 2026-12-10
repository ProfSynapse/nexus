/** A model's oversized batch must never execute beyond the API job's cap. */
import type { BaseAdapter } from '../../src/services/llm/adapters/BaseAdapter';
import { DirectToolExecutor } from '../../src/services/chat/DirectToolExecutor';
import { ProviderMessageBuilder } from '../../src/services/llm/core/ProviderMessageBuilder';
import { ToolContinuationService } from '../../src/services/llm/core/ToolContinuationService';
import type { ChatRuntimeEvent } from '../../src/services/llm/runtime/ChatRuntimeEvent';

describe('subagent tool call budget', () => {
  it('executes only the allowed prefix of a model batch', async () => {
    const executor = new DirectToolExecutor({ agentProvider: { getAllAgents: () => [] } as ConstructorParameters<typeof DirectToolExecutor>[0]['agentProvider'] });
    const execute = jest.spyOn(executor, 'executeTool').mockResolvedValue({ success: true });
    const adapter = { generateStreamAsync: jest.fn() } as unknown as BaseAdapter;
    const service = new ToolContinuationService(executor, new ProviderMessageBuilder(new Map()));
    const events: ChatRuntimeEvent[] = [];
    for await (const event of service.executeToolsAndContinue(
      adapter, 'openai',
      Array.from({ length: 5 }, (_, index) => ({ id: `call-${index}`, type: 'function', function: { name: 'contentManager_read', arguments: '{"path":"fixture.md","startLine":1}' } })),
      [], 'Read fixture', { model: 'test' }, { maxToolCalls: 2, sessionId: 's', workspaceId: 'w' },
    )) events.push(event);
    expect(execute).toHaveBeenCalledTimes(2);
    expect(adapter.generateStreamAsync).not.toHaveBeenCalled();
    expect(events).toContainEqual(expect.objectContaining({ type: 'assistant.delta', text: expect.stringContaining('after 2 tool calls') }));
    expect(events.at(-1)).toEqual({ type: 'turn.completed' });
  });
});
