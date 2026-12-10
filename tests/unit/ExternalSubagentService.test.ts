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
    createConversation, addMessage, getConversation, updateConversation, updateMessage, createBranchConversation,
  } as unknown as ConversationService;
  const generateResponseStream = jest.fn((_messages: unknown, options: StreamingOptions) => stream
    ? stream(options)
    : (async function* (): AsyncGenerator<ChatRuntimeEvent> {
      yield { type: 'response.resolved', provider: params.provider, model: params.model };
      yield { type: 'assistant.delta', text: 'Synthetic result: reviewed.' };
      yield { type: 'turn.completed' };
    })());
  const deps = {
    conversationService,
    llmService: {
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
