import type { ConversationService, IndividualConversation } from '../ConversationService';
import type { LLMService } from '../llm/core/LLMService';
import type { StreamingOptions } from '../llm/core/ProviderMessageBuilder';
import type { Tool } from '../llm/adapters/types';
import { getRetiredChatModel } from '../llm/types/RetiredChatModels';
import { resolveAgentRunSettings } from '../llm/utils/SubagentModelResolver';
import type { DirectToolExecutor } from './DirectToolExecutor';
import { BranchService } from './BranchService';
import { MessageQueueService } from './MessageQueueService';
import { SubagentExecutor, type SubagentExecutorDependencies } from './SubagentExecutor';
import type { SubagentResult, ToolSchemaInfo } from '../../types/branch/BranchTypes';

export interface ExternalSubagentScope {
  workspaceId: string;
  sessionId: string;
}

export interface ExternalSubagentParams {
  task: string;
  taskContext?: string;
  persona?: string;
  toolset?: Record<string, string[]>;
  contextFiles?: string[];
  maxIterations?: number;
  provider: string;
  model: string;
}

export interface ExternalSubagentStatus {
  subagentId: string;
  branchId: string;
  conversationId: string;
  parentConversationId: string;
  status: 'running' | 'complete' | 'cancelled' | 'max_iterations' | 'failed' | 'interrupted';
  iterations: number;
  provider: string;
  model: string;
  result?: string;
  error?: string;
}

export interface ExternalSubagentDependencies {
  conversationService: ConversationService;
  llmService: LLMService;
  directToolExecutor: DirectToolExecutor;
}

interface ActiveRun {
  executor: SubagentExecutor;
  subagentId: string;
  limitReached: boolean;
  cancelRequested?: boolean;
  terminalWrite?: Promise<void>;
  initialWrite?: Promise<void>;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isTool(value: unknown): value is Tool {
  return isRecord(value) && value.type === 'function' && isRecord(value.function)
    && typeof value.function.name === 'string';
}

/** API-backed subagents owned by the plugin, independent of any open chat view. */
export class ExternalSubagentService {
  private readonly branches: BranchService;
  private readonly runs = new Map<string, ActiveRun>();
  private disposed = false;

  constructor(private readonly deps: ExternalSubagentDependencies) {
    this.branches = new BranchService({ conversationService: deps.conversationService });
  }

  async start(params: ExternalSubagentParams, scope: ExternalSubagentScope): Promise<{
    subagentId: string; branchId: string; conversationId: string; parentConversationId: string; status: 'started';
  }> {
    if (this.disposed) throw new Error('External subagent service is closed');
    this.validateScope(scope);
    if (typeof params.task !== 'string' || !params.task.trim()) throw new Error('Task is required');
    if (params.provider !== 'openai' && params.provider !== 'anthropic') {
      throw new Error('External subagents require the direct openai or anthropic API provider');
    }
    if (typeof params.model !== 'string' || !params.model.trim()) throw new Error('An explicit model is required');
    const maxIterations = params.maxIterations ?? 10;
    if (!Number.isInteger(maxIterations) || maxIterations < 1 || maxIterations > 50) {
      throw new Error('maxIterations must be an integer from 1 to 50');
    }
    const adapter = this.deps.llmService.getAdapter(params.provider);
    if (!adapter) throw new Error(`Provider not available: ${params.provider}`);
    const models = await adapter.listModels();
    if (!models.some(model => model.id === params.model) || getRetiredChatModel(params.provider, params.model)) {
      throw new Error(`Model '${params.model}' is not available for provider '${params.provider}'. Use an exact current model ID; no fallback is allowed.`);
    }
    if (this.disposed) throw new Error('External subagent service is closed');

    const parent = await this.deps.conversationService.createConversation({
      title: `External task: ${params.task.slice(0, 70)}`,
      metadata: {
        runTrigger: 'manual',
        chatSettings: {
          workspaceId: scope.workspaceId, sessionId: scope.sessionId,
          providerId: params.provider, modelId: params.model,
        },
      },
    });
    const message = await this.deps.conversationService.addMessage({
      conversationId: parent.id, role: 'user', content: params.task,
      metadata: { type: 'external_subagent_request' },
    });
    if (!message.success || !message.messageId) throw new Error(message.error || 'Could not save external task');
    if (this.disposed) throw new Error('External subagent service is closed');

    const queue = new MessageQueueService();
    // Store the completion in the parent without launching a second model turn.
    queue.setProcessor(async queued => {
      if (queued.type !== 'subagent_result') return;
      const payload: unknown = JSON.parse(queued.content);
      if (!isRecord(payload)) return;
      await this.deps.conversationService.addMessage({
        conversationId: parent.id, role: 'assistant',
        content: typeof payload.result === 'string' ? payload.result : '',
        metadata: { type: 'external_subagent_result', branchId: queued.metadata?.branchId },
      });
    });

    let run: ActiveRun | undefined;
    const deps = this.deps;
    const streamingGenerator: SubagentExecutorDependencies['streamingGenerator'] = async function* (messages, options) {
      await run?.initialWrite;
      const tools = (await deps.directToolExecutor.getAvailableTools()).filter(isTool);
      if (!tools.length) throw new Error('Nexus tools are not available for this subagent');
      const streamOptions: StreamingOptions = {
        ...options,
        tools,
        conversationId: options.operationScopeId,
        maxToolCalls: maxIterations,
        onToolLimitReached: () => {
          if (run) run.limitReached = true;
          return Promise.resolve(false);
        },
      };
      for await (const event of deps.llmService.generateResponseStream(messages, streamOptions)) {
        if (event.type === 'response.resolved'
          && (event.provider !== params.provider || event.model !== params.model)) {
          throw new Error('Provider or model changed during external subagent execution');
        }
        yield event;
      }
    };
    const executor = new SubagentExecutor({
      branchService: this.branches,
      messageQueueService: queue,
      directToolExecutor: this.deps.directToolExecutor,
      getToolSchemas: (agent, slugs) => this.fetchToolHints(agent, slugs, scope),
      streamingGenerator,
    });
    executor.setEventHandlers({
      onSubagentStarted: (subagentId, _task, branchId) => {
        run = { executor, subagentId, limitReached: false };
        run.initialWrite = this.deps.conversationService.updateConversation(branchId, {
          metadata: { chatSettings: { ...parent.metadata?.chatSettings } },
        });
        this.runs.set(branchId, run);
      },
      onSubagentComplete: (_subagentId, result) => {
        if (!run) return;
        const state = run.cancelRequested ? 'cancelled' : run.limitReached ? 'max_iterations'
          : result.success ? 'complete' : 'cancelled';
        run.terminalWrite = this.persistTerminal(result.branchId, state, result)
          .then(() => { this.runs.delete(result.branchId); });
        void run.terminalWrite.catch(error => console.error('[External subagent] Could not save completion', error));
      },
      onSubagentError: (subagentId, error) => {
        const entry = [...this.runs].find(([, item]) => item.subagentId === subagentId);
        if (!entry) return;
        const state = entry[1].cancelRequested ? 'cancelled' : entry[1].limitReached ? 'max_iterations' : 'failed';
        entry[1].terminalWrite = this.persistTerminal(entry[0], state, undefined, error)
          .then(() => { this.runs.delete(entry[0]); });
        void entry[1].terminalWrite.catch(saveError => console.error('[External subagent] Could not save failure', saveError));
      },
    });
    const settings = resolveAgentRunSettings({
      provider: params.provider, model: params.model, defaults: this.deps.llmService.getAgentDefaults(),
    });
    const ids = await executor.executeSubagent({
      task: params.task, context: params.taskContext, agent: params.persona,
      tools: params.toolset, contextFiles: params.contextFiles,
      parentConversationId: parent.id, parentMessageId: message.messageId,
      ...scope, provider: params.provider, model: params.model, maxIterations,
      thinkingEnabled: settings.thinking.enabled, thinkingEffort: settings.thinking.effort,
      temperature: settings.temperature, contextWindow: settings.contextWindow,
    });
    await run?.initialWrite;
    return { ...ids, conversationId: ids.branchId, parentConversationId: parent.id, status: 'started' };
  }

  async status(branchId: string, scope: ExternalSubagentScope): Promise<ExternalSubagentStatus> {
    this.validateScope(scope);
    await this.runs.get(branchId)?.terminalWrite;
    const { branch, parent } = await this.getScopedBranch(branchId, scope);
    const metadata: Record<string, unknown> = branch.metadata?.subagent ?? {};
    const subagentId = typeof metadata.subagentId === 'string' ? metadata.subagentId : '';
    const state = typeof metadata.externalStatus === 'string' ? metadata.externalStatus : metadata.state;
    let status: ExternalSubagentStatus['status'];
    if (state === 'complete' || state === 'cancelled' || state === 'max_iterations' || state === 'failed' || state === 'interrupted') {
      status = state;
    } else if (state === 'running' && this.runs.get(branchId)?.executor.isSubagentRunning(subagentId)) {
      status = 'running';
    } else {
      status = 'interrupted';
    }
    const assistant = [...branch.messages].reverse().find(item => item.role === 'assistant');
    return {
      subagentId, branchId,
      conversationId: branchId, parentConversationId: parent.id, status,
      iterations: typeof metadata.iterations === 'number' ? metadata.iterations : 0,
      provider: parent.metadata?.chatSettings?.providerId ?? '',
      model: parent.metadata?.chatSettings?.modelId ?? '',
      result: typeof metadata.externalResult === 'string' ? metadata.externalResult : assistant?.content,
      error: status === 'interrupted' ? 'Subagent execution was interrupted; it was not restarted automatically.'
        : typeof metadata.error === 'string' ? metadata.error : undefined,
    };
  }

  async cancel(branchId: string, scope: ExternalSubagentScope): Promise<ExternalSubagentStatus> {
    await this.getScopedBranch(branchId, scope);
    const current = await this.status(branchId, scope);
    if (current.status === 'running') {
      const run = this.runs.get(branchId);
      if (run) run.cancelRequested = true;
      run?.executor.cancelSubagent(current.subagentId);
      await this.branches.updateBranchMetadata(branchId, {
        state: 'cancelled', externalStatus: 'cancelled', completedAt: Date.now(), error: 'Cancelled by caller',
      });
    }
    return this.status(branchId, scope);
  }

  async dispose(): Promise<void> {
    this.disposed = true;
    await Promise.all([...this.runs].map(async ([branchId, run]) => {
      if (run.executor.isSubagentRunning(run.subagentId)) {
        run.executor.cancelSubagent(run.subagentId);
        await this.branches.updateBranchMetadata(branchId, {
          state: 'cancelled', externalStatus: 'interrupted', completedAt: Date.now(),
          error: 'Subagent execution was interrupted by plugin shutdown.',
        });
      }
      await run.terminalWrite;
    }));
    this.runs.clear();
  }

  cleanup(): Promise<void> { return this.dispose(); }

  private validateScope(scope: ExternalSubagentScope): void {
    if (!scope.workspaceId?.trim() || !scope.sessionId?.trim()) throw new Error('Workspace and session are required');
  }

  private async getScopedBranch(branchId: string, scope: ExternalSubagentScope): Promise<{
    branch: IndividualConversation; parent: IndividualConversation;
  }> {
    this.validateScope(scope);
    const branch = await this.deps.conversationService.getConversation(branchId);
    const parentId = branch?.metadata?.parentConversationId;
    const parent = parentId ? await this.deps.conversationService.getConversation(parentId) : null;
    const settings = parent?.metadata?.chatSettings;
    if (!branch || branch.metadata?.branchType !== 'subagent' || !parent
      || settings?.workspaceId !== scope.workspaceId || settings.sessionId !== scope.sessionId
      || !parent.messages.some(message => message.metadata?.type === 'external_subagent_request')) {
      throw new Error('External subagent not found in this workspace and session');
    }
    return { branch, parent };
  }

  private async persistTerminal(branchId: string, status: 'complete' | 'cancelled' | 'max_iterations' | 'failed', result?: SubagentResult, error?: string): Promise<void> {
    const branch = await this.deps.conversationService.getConversation(branchId);
    const storedAssistant = [...(branch?.messages ?? [])].reverse().find(message => message.role === 'assistant');
    const liveAssistant = [...(this.runs.get(branchId)?.executor.getStreamingBranchMessages(branchId) ?? [])]
      .reverse().find(message => message.role === 'assistant');
    const content = result?.content ?? liveAssistant?.content ?? storedAssistant?.content;
    const terminalStatus = this.disposed ? 'interrupted' : status;
    if (storedAssistant) {
      await this.branches.updateMessageInBranch(branchId, storedAssistant.id, {
        content: content || (error ? `Task failed: ${error}` : ''),
        state: status === 'failed' ? 'invalid' : status === 'cancelled' ? 'aborted' : 'complete',
      });
    }
    await this.branches.updateBranchMetadata(branchId, {
      state: terminalStatus === 'interrupted' ? 'abandoned' : status === 'failed' ? 'cancelled' : status,
      externalStatus: terminalStatus,
      externalResult: content,
      iterations: result?.iterations,
      error: status === 'max_iterations' ? 'Maximum tool calls reached' : error ?? result?.error,
      completedAt: Date.now(),
    });
  }

  private async fetchToolHints(agent: string, slugs: string[], scope: ExternalSubagentScope): Promise<ToolSchemaInfo[]> {
    const result: unknown = await this.deps.directToolExecutor.executeTool('getTools', {
      tool: slugs.map(slug => `${agent} ${slug}`).join(', '),
      memory: 'Preparing explicit subagent tool hints.', goal: 'Inspect the tools supplied with the task.',
    }, { ...scope, operationOrigin: 'subagent' });
    const data = isRecord(result) && isRecord(result.data) ? result.data : undefined;
    return data && Array.isArray(data.tools) ? data.tools.filter(isRecord).map(tool => ({
      agent, name: typeof tool.command === 'string' ? tool.command : agent,
      description: JSON.stringify(tool),
    })) : [];
  }
}
