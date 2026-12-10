import { SubagentTool } from '../../src/agents/promptManager/tools/subagent';
import { SubagentContinueTool } from '../../src/agents/promptManager/tools/subagentContinue';
import { ExternalSubagentService, type ExternalSubagentDependencies } from '../../src/services/chat/ExternalSubagentService';
import type { ConversationService, IndividualConversation } from '../../src/services/ConversationService';
import type { ChatRuntimeEvent } from '../../src/services/llm/runtime/ChatRuntimeEvent';
import type { StreamingOptions } from '../../src/services/llm/core/ProviderMessageBuilder';

const scope = { workspaceId: 'workspace-1', sessionId: 'session-1' };
const params = { task: 'Inspect the synthetic note and report a result', provider: 'anthropic', model: 'claude-haiku-5-5:1m', maxIterations: 3 };
const flush = () => new Promise<void>(resolve => setImmediate(resolve));

function fixture(stream?: (options: StreamingOptions) => AsyncGenerator<ChatRuntimeEvent>) {
  const conversations = new Map<string, IndividualConversation>();
  let next = 0;
  const createConversation = jest.fn(async (data: Partial<IndividualConversation>) => {
    const conversation: IndividualConversation = {
      id: `conv-${++next}`, title: data.title ?? 'Task', created: 1, updated: 1,
      vault_name: 'test', message_count: 0, messages: [], metadata: data.metadata,
    };
    conversations.set(conversation.id, conversation);
    return conversation;
  });
  const addMessage = jest.fn(async (data: { conversationId: string; id?: string; role: 'user' | 'assistant' | 'tool'; content: string; metadata?: Record<string, unknown> }) => {
    const conversation = conversations.get(data.conversationId);
    if (!conversation) return { success: false, error: 'Missing conversation' };
    const id = data.id ?? `msg-${++next}`;
    conversation.messages.push({ id, role: data.role, content: data.content, timestamp: 1, metadata: data.metadata });
    return { success: true, messageId: id };
  });
  const getConversation = jest.fn(async (id: string) => conversations.get(id) ?? null);
  const updateConversation = jest.fn(async (id: string, updates: Partial<IndividualConversation>) => {
    const conversation = conversations.get(id);
    if (!conversation) throw new Error('Missing conversation');
    conversation.metadata = { ...conversation.metadata, ...updates.metadata };
  });
  const updateMessage = jest.fn(async (id: string, messageId: string, updates: Record<string, unknown>) => {
    const message = conversations.get(id)?.messages.find(item => item.id === messageId);
    if (!message) throw new Error('Missing message');
    Object.assign(message, updates);
  });
  const createBranchConversation = jest.fn(async (parentConversationId: string, parentMessageId: string, branchType: 'subagent', title: string, task: string, subagent: NonNullable<IndividualConversation['metadata']>['subagent']) => {
    return createConversation({ title, metadata: { parentConversationId, parentMessageId, branchType, subagentTask: task, subagent, inheritContext: false } });
  });
  const conversationService = {
    createConversation, addMessage, getConversation, updateConversation, updateMessage, updateChatMessage: updateMessage, createBranchConversation,
  } as unknown as ConversationService;
  const generateResponseStream = jest.fn((_messages: unknown, options: StreamingOptions) => stream
    ? stream(options)
    : (async function* (): AsyncGenerator<ChatRuntimeEvent> {
      yield { type: 'response.resolved', provider: options.provider ?? params.provider, model: options.model ?? params.model };
      yield { type: 'assistant.delta', text: 'Synthetic result: reviewed.' };
      yield { type: 'turn.completed' };
    })());
  const deps = {
    conversationService,
    llmService: {
      waitForInit: jest.fn(async () => undefined),
      getAdapter: jest.fn(() => ({ listModels: jest.fn(async () => [{ id: params.model }]) })),
      getAgentDefaults: jest.fn(() => ({})), generateResponseStream,
    },
    directToolExecutor: {
      getAvailableTools: jest.fn(async () => [{ type: 'function', function: { name: 'getTools', parameters: {} } }]),
      executeTool: jest.fn(), executeToolCalls: jest.fn(),
    },
  } as unknown as ExternalSubagentDependencies;
  return { service: new ExternalSubagentService(deps), deps, conversations, createConversation, generateResponseStream, updateConversation };
}

describe('ExternalSubagentService', () => {
  it.each([
    ['anthropic', 'claude-sonnet-5-5:1m'],
    ['anthropic', 'claude-opus-5-5:1m'],
    ['openai', 'gpt-6.1-sol'],
  ])('applies per-job high thinking through the shared resolver and executor for %s/%s without changing defaults', async (provider, model) => {
    const f = fixture();
    const defaults = Object.freeze({ thinking: Object.freeze({ enabled: false, effort: 'medium' as const }) });
    (f.deps.llmService.getAgentDefaults as jest.Mock).mockReturnValue(defaults);
    (f.deps.llmService.getAdapter as jest.Mock).mockReturnValue({ listModels: async () => [{ id: model, supportsThinking: true }] });
    const tool = new SubagentTool();
    tool.setExternalSubagentService(async () => f.service);
    const result = await tool.execute({ ...params, provider, model, thinkingEnabled: true, thinkingEffort: 'high' }, {
      ...scope, source: 'mcp', conversationId: '', messageId: '',
    });
    expect(result.success).toBe(true);
    if (!result.data || !('branchId' in result.data)) throw new Error('Missing accepted branch');
    await flush();
    expect(f.generateResponseStream.mock.calls[0][1]).toMatchObject({ provider, model, enableThinking: true, thinkingEffort: 'high' });
    expect((await f.service.status(result.data.branchId, scope)).thinking).toEqual({ enabled: true, effort: 'high' });
    const recreated = new ExternalSubagentService(f.deps);
    await recreated.continue(result.data.branchId, { ...params, provider, model }, scope);
    await flush();
    expect(f.generateResponseStream.mock.calls.map(call => [call[1].enableThinking, call[1].thinkingEffort])).toEqual([[true, 'high'], [true, 'high']]);
    expect(defaults).toEqual({ thinking: { enabled: false, effort: 'medium' } });
    expect(f.createConversation).toHaveBeenCalledTimes(2);
  });

  it('falls back to current vault defaults for a legacy branch without saved thinking metadata', async () => {
    const f = fixture();
    (f.deps.llmService.getAgentDefaults as jest.Mock).mockReturnValue({ thinking: { enabled: false, effort: 'low' } });
    const started = await f.service.start({ ...params, thinkingEffort: 'high' }, scope);
    await flush();
    const settings = f.conversations.get(started.branchId)?.metadata?.chatSettings;
    if (!settings) throw new Error('Missing saved branch settings');
    delete settings.thinking;
    await new ExternalSubagentService(f.deps).continue(started.branchId, params, scope);
    await flush();
    expect(f.generateResponseStream.mock.calls.map(call => [call[1].enableThinking, call[1].thinkingEffort])).toEqual([[true, 'high'], [false, 'low']]);
  });

  it('retains inherited defaults when thinking overrides are omitted and permits an explicit per-turn disable', async () => {
    const f = fixture();
    const defaults = { thinking: { enabled: true, effort: 'low' } };
    (f.deps.llmService.getAgentDefaults as jest.Mock).mockReturnValue(defaults);
    const started = await f.service.start(params, scope);
    await flush();
    await f.service.continue(started.branchId, { ...params, thinkingEnabled: false }, scope);
    await flush();
    expect(f.generateResponseStream.mock.calls.map(call => [call[1].enableThinking, call[1].thinkingEffort])).toEqual([[true, 'low'], [false, 'low']]);
    expect(defaults).toEqual({ thinking: { enabled: true, effort: 'low' } });
  });

  it.each([
    { thinkingEnabled: 'true', thinkingEffort: undefined },
    { thinkingEnabled: true, thinkingEffort: 'ultra' },
    { thinkingEnabled: false, thinkingEffort: 'high' },
  ])('rejects malformed or contradictory thinking override before creating a chat: %p', async override => {
    const f = fixture();
    const tool = new SubagentTool();
    tool.setExternalSubagentService(async () => f.service);
    const result = await tool.execute({ ...params, ...override } as unknown as Parameters<SubagentTool['execute']>[0], {
      ...scope, source: 'mcp', conversationId: '', messageId: '',
    });
    expect(result).toMatchObject({ success: false, data: { notStarted: true } });
    expect(f.createConversation).not.toHaveBeenCalled();
    expect(f.generateResponseStream).not.toHaveBeenCalled();
  });

  it.each([false, undefined])('rejects explicit reasoning on a model without advertised support (%s) before launch', async supportsThinking => {
    const f = fixture();
    (f.deps.llmService.getAdapter as jest.Mock).mockReturnValue({ listModels: async () => [{ id: 'custom-non-reasoning', supportsThinking }] });
    await expect(f.service.start({ ...params, model: 'custom-non-reasoning', thinkingEffort: 'high' }, scope)).rejects.toMatchObject({ notStarted: true });
    expect(f.createConversation).not.toHaveBeenCalled();
    expect(f.generateResponseStream).not.toHaveBeenCalled();
  });

  it('rejects a model-specific effort that the existing adapter mapping would silently lower', async () => {
    const f = fixture();
    (f.deps.llmService.getAdapter as jest.Mock).mockReturnValue({ listModels: async () => [{ id: 'claude-opus-4-6:1m', supportsThinking: true }] });
    await expect(f.service.start({ ...params, model: 'claude-opus-4-6:1m', thinkingEffort: 'xhigh' }, scope)).rejects.toThrow("effort 'xhigh' is not supported");
    expect(f.createConversation).not.toHaveBeenCalled();
    expect(f.generateResponseStream).not.toHaveBeenCalled();
  });

  it('waits for provider initialization before validating a cold-start adapter', async () => {
    const f = fixture();
    let release!: () => void;
    const ready = new Promise<void>(resolve => { release = resolve; });
    (f.deps.llmService.waitForInit as jest.Mock).mockReturnValue(ready);
    const start = f.service.start(params, scope);
    await flush();
    expect(f.deps.llmService.getAdapter).not.toHaveBeenCalled();
    expect(f.createConversation).not.toHaveBeenCalled();
    release();
    await expect(start).resolves.toMatchObject({ status: 'started' });
  });

  it('persists an inspectable branch and retrieves the completed result after service recreation', async () => {
    const f = fixture();
    const started = await f.service.start(params, scope);
    await flush();
    const status = await f.service.status(started.branchId, scope);
    expect(status).toMatchObject({ status: 'complete', result: 'Synthetic result: reviewed.', provider: params.provider, model: params.model });
    expect(started.conversationId).toBe(started.branchId);
    expect(started.parentConversationId).not.toBe(started.branchId);
    const branch = f.conversations.get(started.branchId);
    expect(branch?.metadata?.chatSettings).toMatchObject({ ...scope, providerId: params.provider, modelId: params.model });
    expect(branch?.metadata).toMatchObject({
      parentConversationId: started.parentConversationId, branchType: 'subagent', inheritContext: false,
      subagent: { subagentId: started.subagentId, task: params.task, state: 'complete' },
    });
    expect(branch?.messages.map(message => message.role)).toEqual(['system', 'user', 'assistant']);
    expect(branch?.messages[2]).toMatchObject({ content: 'Synthetic result: reviewed.', state: 'complete' });
    const recreated = new ExternalSubagentService(f.deps);
    expect(await recreated.status(started.branchId, scope)).toMatchObject(status);
    expect(f.generateResponseStream).toHaveBeenCalledTimes(1);
    expect(f.generateResponseStream).toHaveBeenCalledWith(expect.any(Array), expect.objectContaining({
      provider: params.provider, model: params.model, workspaceId: scope.workspaceId,
      sessionId: scope.sessionId, operationOrigin: 'subagent', conversationId: started.branchId,
      maxToolCalls: 3, abortSignal: expect.any(AbortSignal),
    }));
  });

  it.each([0, -1, 1.5, 51, Number.NaN, Number.POSITIVE_INFINITY])('rejects invalid cap %s before saving or starting', async cap => {
    const f = fixture();
    await expect(f.service.start({ ...params, maxIterations: cap }, scope)).rejects.toThrow('integer from 1 to 50');
    expect(f.createConversation).not.toHaveBeenCalled();
    expect(f.generateResponseStream).not.toHaveBeenCalled();
  });

  // If continuation creates a fresh chat, loses history, duplicates the system prompt, or
  // drops webSearch before LLMService, these assertions fail. Only persistence and the
  // provider stream are fixtures; BranchService and SubagentExecutor execute for real.
  it('continues the same saved branch with prior exchanges, fresh settings and explicit web search', async () => {
    let turn = 0;
    let release: (() => void) | undefined;
    const pending = new Promise<void>(resolve => { release = resolve; });
    const f = fixture(async function* () {
      turn += 1;
      yield { type: 'assistant.delta', text: turn === 1 ? 'First answer.' : 'Second answer.' };
      if (turn === 2) await pending;
      yield { type: 'turn.completed' };
    });
    const started = await f.service.start({ ...params, webSearch: true }, scope);
    expect(started).toMatchObject(scope);
    await flush();
    const before = await f.service.status(started.branchId, scope, true);
    expect(before.messages?.map(message => [message.role, message.content])).toEqual([
      ['user', expect.stringContaining(params.task)], ['assistant', 'First answer.'],
    ]);
    const recreated = new ExternalSubagentService(f.deps);
    const next = await recreated.continue(started.branchId, { ...params, task: 'Follow up on that answer', webSearch: false }, scope);
    expect(next).toMatchObject({ branchId: started.branchId, parentConversationId: started.parentConversationId, status: 'continued', ...scope });
    await flush();
    const live = await recreated.status(started.branchId, scope);
    expect(live).toMatchObject({ status: 'running', result: 'Second answer.', ...scope });
    expect(live.messages).toBeUndefined();
    expect(f.generateResponseStream.mock.calls[1][0]).toEqual([
      expect.objectContaining({ role: 'system' }),
      expect.objectContaining({ role: 'user', content: expect.stringContaining(params.task) }),
      expect.objectContaining({ role: 'assistant', content: 'First answer.' }),
      expect.objectContaining({ role: 'user', content: expect.stringContaining('Follow up on that answer') }),
    ]);
    expect(f.generateResponseStream.mock.calls.map(call => call[1].webSearch)).toEqual([true, false]);
    expect(f.conversations.get(started.branchId)?.metadata?.chatSettings).toMatchObject({ webSearch: false });
    release?.();
    await flush();
    const final = await recreated.status(started.branchId, scope, true);
    expect(final).toMatchObject({ status: 'complete', result: 'Second answer.' });
    expect(final.messages?.map(message => message.role)).toEqual(['user', 'assistant', 'user', 'assistant']);
    expect(f.createConversation).toHaveBeenCalledTimes(2);
    expect(f.conversations.get(started.branchId)?.messages.filter(message => String(message.role) === 'system')).toHaveLength(1);
  });

  it('rejects scope mismatch and overlapping continuation across service owners before mutation', async () => {
    const f = fixture();
    const started = await f.service.start(params, scope);
    await flush();
    const count = f.conversations.get(started.branchId)?.messages.length;
    await expect(f.service.continue(started.branchId, params, { ...scope, sessionId: 'wrong' })).rejects.toThrow('not found');
    expect(f.conversations.get(started.branchId)?.messages).toHaveLength(count ?? 0);
    const other = new ExternalSubagentService(f.deps);
    const first = f.service.continue(started.branchId, params, scope);
    await expect(other.continue(started.branchId, params, scope)).rejects.toThrow('has not settled');
    await first;
    await flush();
    expect(f.generateResponseStream).toHaveBeenCalledTimes(2);
  });

  it('keeps a cancelled generation reserved until its provider stream actually settles', async () => {
    let turn = 0;
    let aborted: (() => void) | undefined;
    let release: (() => void) | undefined;
    const seenAbort = new Promise<void>(resolve => { aborted = resolve; });
    const pending = new Promise<void>(resolve => { release = resolve; });
    const f = fixture(async function* (options) {
      turn += 1;
      if (turn === 1) {
        yield { type: 'assistant.delta', text: 'Cancelled partial.' };
        await new Promise<void>(resolve => options.abortSignal?.addEventListener('abort', () => { aborted?.(); resolve(); }, { once: true }));
        await pending;
        yield { type: 'turn.aborted', reason: 'Cancelled' };
      } else {
        yield { type: 'assistant.delta', text: 'Resumed safely.' };
        yield { type: 'turn.completed' };
      }
    });
    const started = await f.service.start(params, scope);
    await flush();
    await f.service.cancel(started.branchId, scope);
    await seenAbort;
    await expect(f.service.continue(started.branchId, params, scope)).rejects.toThrow('has not settled');
    release?.();
    await flush();
    expect(await f.service.status(started.branchId, scope)).toMatchObject({ status: 'cancelled', result: 'Cancelled partial.' });
    await f.service.continue(started.branchId, { ...params, task: 'Continue safely' }, scope);
    await flush();
    expect(await f.service.status(started.branchId, scope)).toMatchObject({ status: 'complete', result: 'Resumed safely.' });
  });

  it('clears stale result and error metadata before a followup and uses the current branch model', async () => {
    const f = fixture();
    const started = await f.service.start(params, scope);
    await flush();
    const branch = f.conversations.get(started.branchId);
    if (!branch?.metadata?.subagent) throw new Error('Missing test branch');
    Object.assign(branch.metadata.subagent, { error: 'Old error', externalResult: 'Old result' });
    f.deps.llmService.getAdapter = jest.fn(() => ({ listModels: async () => [{ id: 'next-model' }] })) as typeof f.deps.llmService.getAdapter;
    f.generateResponseStream.mockImplementationOnce(() => (async function* () {
      yield { type: 'assistant.delta', text: 'New answer.' } as ChatRuntimeEvent;
      yield { type: 'turn.completed' } as ChatRuntimeEvent;
    })());
    await f.service.continue(started.branchId, { ...params, model: 'next-model', task: 'Next turn' }, scope);
    expect(branch.metadata.subagent.error).toBeUndefined();
    expect(branch.metadata.subagent.externalResult).toBeUndefined();
    await flush();
    expect(await f.service.status(started.branchId, scope)).toMatchObject({ status: 'complete', model: 'next-model', result: 'New answer.' });
  });

  it('treats a missing terminal event as failure and never returns the previous answer', async () => {
    const log = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      const f = fixture();
      const started = await f.service.start(params, scope);
      await flush();
      f.generateResponseStream.mockImplementationOnce(() => (async function* () {
        yield { type: 'assistant.delta', text: 'New incomplete answer.' } as ChatRuntimeEvent;
      })());
      await f.service.continue(started.branchId, { ...params, task: 'Follow up' }, scope);
      await flush();
      expect(await f.service.status(started.branchId, scope)).toMatchObject({
        status: 'failed', result: 'New incomplete answer.', error: expect.stringContaining('without a terminal'),
      });
    } finally { log.mockRestore(); }
  });

  it('rejects an active native chat turn through its shared runtime guard', async () => {
    const f = fixture();
    const started = await f.service.start(params, scope);
    await flush();
    const guard = jest.fn(() => { throw new Error('Native turn is still active'); });
    const guarded = new ExternalSubagentService({ ...f.deps, assertBranchSettled: guard });
    await expect(guarded.continue(started.branchId, params, scope)).rejects.toThrow('Native turn is still active');
    expect(guard).toHaveBeenCalledWith(started.branchId);
    expect(f.generateResponseStream).toHaveBeenCalledTimes(1);
  });

  it.each(['complete', 'cancelled', 'failed'] as const)('persists web citations and accounting for a %s response', async terminal => {
    const sources = [{ title: 'Synthetic source', url: 'https://example.test/source' }];
    const usage = { promptTokens: 20, completionTokens: 5, totalTokens: 25, webSearchRequests: 1, webSearchCost: 0.01 };
    const cost = { totalCost: 0.012, currency: 'USD' };
    const providerContent = [{ type: 'text', text: 'Cited answer.', citations: [{ type: 'web_search_result_location', url: sources[0].url, title: sources[0].title }] }];
    const log = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      const f = fixture(async function* () {
        yield { type: 'response.resolved', provider: params.provider, model: params.model };
        yield { type: 'assistant.delta', text: 'Cited answer.' };
        yield { type: 'response.metadata', metadata: { webSearchResults: sources, anthropicResponseContent: providerContent } };
        yield { type: 'usage.updated', usage };
        yield { type: 'cost.updated', cost };
        yield { type: 'response.completed', finishReason: 'stop' };
        if (terminal === 'failed') yield { type: 'turn.failed', error: { message: 'Provider refused followup' } };
        else if (terminal === 'cancelled') yield { type: 'turn.aborted', reason: 'Provider cancelled' };
        else yield { type: 'turn.completed' };
      });
      const started = await f.service.start({ ...params, webSearch: true }, scope);
      await flush();
      const status = await f.service.status(started.branchId, scope);
      expect(status.status).toBe(terminal);
      const assistant = f.conversations.get(started.branchId)?.messages.find(message => message.role === 'assistant');
      expect(assistant).toMatchObject({
        state: terminal === 'complete' ? 'complete' : terminal === 'cancelled' ? 'aborted' : 'invalid',
        content: 'Cited answer.', provider: params.provider, model: params.model, usage, cost,
        metadata: { webSearchResults: sources, anthropicResponses: [{ content: providerContent, toolCallIds: [], contentEndOffset: 13 }] },
      });
      if (terminal === 'failed') expect(assistant?.metadata?.runtimeError).toMatchObject({ message: 'Provider refused followup' });
    } finally { log.mockRestore(); }
  });

  it('retrieves legacy partial answers without returning them as a new turn result', async () => {
    const f = fixture();
    const started = await f.service.start(params, scope);
    await flush();
    const branch = f.conversations.get(started.branchId);
    const assistant = branch?.messages.find(message => message.role === 'assistant');
    if (!branch?.metadata?.subagent || !assistant) throw new Error('Missing legacy fixture');
    assistant.id = 'msg_123_assistant';
    delete branch.metadata.subagent.externalAssistantMessageId;
    delete branch.metadata.subagent.externalResult;
    delete branch.metadata.subagent.externalStatus;
    branch.metadata.subagent.state = 'running';
    const recreated = new ExternalSubagentService(f.deps);
    expect(await recreated.status(started.branchId, scope)).toMatchObject({ status: 'interrupted', result: 'Synthetic result: reviewed.' });
    branch.metadata.subagent.state = 'complete';
    expect(await recreated.status(started.branchId, scope)).toMatchObject({ status: 'complete', result: 'Synthetic result: reviewed.' });
    let release: (() => void) | undefined;
    const pending = new Promise<void>(resolve => { release = resolve; });
    jest.spyOn(f.deps.directToolExecutor, 'executeToolCalls').mockImplementationOnce(async () => { await pending; return []; });
    await recreated.continue(started.branchId, { ...params, task: 'New turn', contextFiles: ['slow-context.md'] }, scope);
    const running = await recreated.status(started.branchId, scope);
    expect(running.status).toBe('running');
    expect(running.result).toBeUndefined();
    release?.();
    await flush();
    expect((await recreated.status(started.branchId, scope)).status).toBe('complete');
  });

  it('marks definitive invalid-model failures as notStarted through the real tool and service', async () => {
    const f = fixture();
    const tool = new SubagentTool();
    tool.setExternalSubagentService(async () => f.service);
    const context = { ...scope, source: 'mcp' as const, conversationId: '', messageId: '', isSubagentBranch: false };
    const result = await tool.execute({ ...params, model: 'unavailable-model' }, context);
    expect(result).toMatchObject({ success: false, data: { notStarted: true }, error: expect.stringContaining('exact current model ID') });
    expect(f.createConversation).not.toHaveBeenCalled();
    expect(f.generateResponseStream).not.toHaveBeenCalled();
    const started = await f.service.start(params, scope);
    await flush();
    const continuation = await new SubagentContinueTool(async () => f.service).execute({ ...params, branchId: started.branchId, model: 'unavailable-model' }, context);
    expect(continuation).toMatchObject({ success: false, data: { notStarted: true } });
    expect(f.generateResponseStream).toHaveBeenCalledTimes(1);
  });

  it('does not claim notStarted when a branch save fails after launch was attempted', async () => {
    const log = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      const f = fixture();
      f.updateConversation.mockRejectedValueOnce(new Error('Branch metadata write failed'));
      const tool = new SubagentTool();
      tool.setExternalSubagentService(async () => f.service);
      const result = await tool.execute(params, { ...scope, source: 'mcp', conversationId: '', messageId: '', isSubagentBranch: false });
      expect(result.success).toBe(false);
      expect(result.data).not.toEqual({ notStarted: true });
      expect(result.error).toContain('Branch metadata write failed');
      expect(f.createConversation).toHaveBeenCalledTimes(2);
      await flush();
    } finally { log.mockRestore(); }
  });

  it('rejects unavailable exact models and harness providers without fallback', async () => {
    const f = fixture();
    await expect(f.service.start({ ...params, model: 'claude-haiku-5-5' }, scope)).rejects.toThrow('exact current model ID');
    await expect(f.service.start({ ...params, provider: 'anthropic-claude-code' }, scope)).rejects.toThrow('direct openai or anthropic');
    expect(f.createConversation).not.toHaveBeenCalled();
    expect(f.generateResponseStream).not.toHaveBeenCalled();
  });

  it('refuses status and cancellation from a different session or workspace', async () => {
    const f = fixture();
    const started = await f.service.start(params, scope);
    await flush();
    await expect(f.service.status(started.branchId, { ...scope, sessionId: 'other' })).rejects.toThrow('not found');
    await expect(f.service.cancel(started.branchId, { ...scope, workspaceId: 'other' })).rejects.toThrow('not found');
    expect((await f.service.status(started.branchId, scope)).status).toBe('complete');
  });

  it('propagates cancellation to the provider signal and persists cancelled status', async () => {
    let signal: AbortSignal | undefined;
    const f = fixture(async function* (options) {
      signal = options.abortSignal;
      await new Promise<void>(resolve => signal?.addEventListener('abort', () => resolve(), { once: true }));
      yield { type: 'turn.aborted', reason: 'Cancelled by user' };
    });
    const started = await f.service.start(params, scope);
    await flush();
    expect((await f.service.status(started.branchId, scope)).status).toBe('running');
    expect((await f.service.cancel(started.branchId, scope)).status).toBe('cancelled');
    expect(signal?.aborted).toBe(true);
    await flush();
    expect((await new ExternalSubagentService(f.deps).status(started.branchId, scope)).status).toBe('cancelled');
  });

  it('persists paused results when the tool-call limit stops generation', async () => {
    const f = fixture(async function* (options) {
      yield { type: 'assistant.delta', text: 'Partial work remains available.' };
      expect(await options.onToolLimitReached?.(3)).toBe(false);
      yield { type: 'turn.aborted', reason: 'Stopped by user' };
    });
    const started = await f.service.start(params, scope);
    await flush();
    const status = await new ExternalSubagentService(f.deps).status(started.branchId, scope);
    expect(status).toMatchObject({ status: 'max_iterations', result: 'Partial work remains available.', error: 'Maximum tool calls reached' });
    expect(f.conversations.get(started.branchId)?.messages[2]).toMatchObject({ content: status.result, state: 'complete' });
  });

  it('keeps caller cancellation distinct from a provider rejecting with Request aborted', async () => {
    const errorLog = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const f = fixture(async function* (options) {
      yield { type: 'assistant.delta', text: 'Partial result.' };
      await new Promise<void>(resolve => options.abortSignal?.addEventListener('abort', () => resolve(), { once: true }));
      throw new Error('Request aborted');
    });
    try {
      const started = await f.service.start(params, scope);
      await flush();
      await f.service.cancel(started.branchId, scope);
      await flush();
      expect(await new ExternalSubagentService(f.deps).status(started.branchId, scope)).toMatchObject({ status: 'cancelled', result: 'Partial result.' });
    } finally { errorLog.mockRestore(); }
  });

  it('makes provider failures retrievable after recreation instead of leaving a running branch', async () => {
    const errorLog = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const f = fixture(async function* () {
      yield { type: 'turn.failed', error: { message: 'Provider refused request' } };
    });
    try {
      const started = await f.service.start(params, scope);
      await flush();
      expect(await new ExternalSubagentService(f.deps).status(started.branchId, scope)).toMatchObject({ status: 'failed', error: 'Provider refused request' });
      expect(f.conversations.get(started.branchId)?.messages[2]).toMatchObject({ state: 'invalid', content: 'Task failed: Provider refused request' });
    } finally { errorLog.mockRestore(); }
  });

  it('marks stale running branches interrupted without restarting or spending again', async () => {
    const f = fixture();
    const started = await f.service.start(params, scope);
    await flush();
    const branch = f.conversations.get(started.branchId);
    if (!branch?.metadata?.subagent) throw new Error('Missing test branch');
    branch.metadata.subagent.state = 'running';
    delete (branch.metadata.subagent as Record<string, unknown>).externalStatus;
    f.updateConversation.mockClear();
    expect(await new ExternalSubagentService(f.deps).status(started.branchId, scope)).toMatchObject({ status: 'interrupted' });
    expect(f.generateResponseStream).toHaveBeenCalledTimes(1);
    expect(f.updateConversation).not.toHaveBeenCalled();
    await expect(new ExternalSubagentService(f.deps).continue(started.branchId, params, scope)).rejects.toThrow('active or interrupted');
  });

  it('cancels work on teardown and preserves interrupted status', async () => {
    const f = fixture(async function* (options) {
      await new Promise<void>(resolve => options.abortSignal?.addEventListener('abort', () => resolve(), { once: true }));
      yield { type: 'turn.aborted', reason: 'Shutdown' };
    });
    const started = await f.service.start(params, scope);
    await flush();
    await f.service.cleanup();
    await flush();
    expect((await new ExternalSubagentService(f.deps).status(started.branchId, scope)).status).toBe('interrupted');
    await expect(f.service.start(params, scope)).rejects.toThrow('closed');
  });
});
