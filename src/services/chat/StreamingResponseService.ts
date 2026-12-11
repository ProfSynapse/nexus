import { mediaEmbeds } from '../llm/core/MediaInput';
import { ChatTurnStore } from './ChatTurnStore';
/**
 * StreamingResponseService - Manages streaming response generation
 *
 * Responsibilities:
 * - Coordinate LLM streaming with tool execution
 * - Handle progressive tool call detection
 * - Integrate cost tracking during streaming
 * - Persist messages and usage data
 * - Build LLM context with conversation history
 * - Manage streaming lifecycle (start, chunk, complete, abort)
 *
 * This is the core streaming coordination layer that brings together:
 * - ToolCallService (tool detection/events)
 * - CostTrackingService (usage/cost calculation)
 * - LLMService (actual streaming)
 * - ConversationService (persistence)
 *
 * Follows Single Responsibility Principle - only handles streaming coordination.
 */

import { ConversationData, ConversationMessage, MessageCost } from '../../types/chat/ChatTypes';
import type { ConversationMessage as LLMConversationMessage } from '../llm/core/ProviderMessageBuilder';
import { ConversationContextBuilder } from './ConversationContextBuilder';
import { ToolCallService } from './ToolCallService';
import { CostTrackingService } from './CostTrackingService';
import type { MessageQueueService } from './MessageQueueService';
import { ContextBudgetService, type NormalizedTokenUsage } from './ContextBudgetService';
import { shouldPassToolSchemasToProvider } from '../llm/utils/ToolSchemaSupport';
import { ContextCompactionService } from './ContextCompactionService';
import type {
  ChatRuntimeEnvelope,
  ChatRuntimeEvent,
} from '../llm/runtime/ChatRuntimeEvent';
import {
  type ChatTurnState,
} from '../llm/runtime/ChatTurnReducer';
import type { ToolExecutionOrigin } from '../../types/tools/ToolOperationTypes';
import {
  TURN_CHECKPOINT_METADATA_KEY,
  TurnCheckpointer,
  type TurnCheckpointMarker
} from './TurnCheckpoint';

/** Runtime events that change what a checkpoint would save. */
const CHECKPOINTED_EVENTS = new Set<ChatRuntimeEvent['type']>([
  'assistant.delta',
  'reasoning.delta',
  'reasoning.completed',
  'tool.snapshot',
  'tool.execution.started',
  'tool.execution.completed'
]);

function addUsage(previous: NormalizedTokenUsage | undefined, current: NormalizedTokenUsage): NormalizedTokenUsage {
  if (!previous) return { ...current };
  const sum = (key: keyof NormalizedTokenUsage): number =>
    ((previous[key] as number | undefined) ?? 0) + ((current[key] as number | undefined) ?? 0);
  return {
    promptTokens: sum('promptTokens'),
    completionTokens: sum('completionTokens'),
    totalTokens: sum('totalTokens'),
    ...(previous.cacheReadTokens || current.cacheReadTokens ? { cacheReadTokens: sum('cacheReadTokens'), cachedTokens: sum('cacheReadTokens') } : {}),
    ...(previous.cacheWriteTokens || current.cacheWriteTokens ? { cacheWriteTokens: sum('cacheWriteTokens') } : {}),
    ...(previous.reasoningTokens || current.reasoningTokens ? { reasoningTokens: sum('reasoningTokens') } : {}),
    ...(previous.audioTokens || current.audioTokens ? { audioTokens: sum('audioTokens') } : {}),
    ...(previous.webSearchRequests !== undefined || current.webSearchRequests !== undefined
      ? { webSearchRequests: sum('webSearchRequests') } : {}),
    ...(previous.webSearchCost !== undefined || current.webSearchCost !== undefined
      ? { webSearchCost: sum('webSearchCost') } : {}),
  };
}

export interface StreamingOptions {
  provider?: string;
  model?: string;
  systemPrompt?: string;
  workspaceId?: string;
  sessionId?: string;
  messageId?: string;
  operationOrigin?: ToolExecutionOrigin;
  operationScopeId?: string;
  abortSignal?: AbortSignal;
  onToolLimitReached?: (completedIterations: number, abortSignal?: AbortSignal) => Promise<boolean>;
  excludeFromMessageId?: string; // Exclude this message and everything after from context (for retry)
  enableThinking?: boolean;
  thinkingEffort?: 'low' | 'medium' | 'high' | 'xhigh' | 'max';
  temperature?: number; // 0.0-1.0, controls randomness
  webSearch?: boolean;
  imageProvider?: 'google' | 'openrouter' | 'openai';
  imageModel?: string;
  transcriptionProvider?: string;
  transcriptionModel?: string;
}

export type StreamingChunk = ChatRuntimeEnvelope;

interface LLMDefaultModel {
  provider: string;
  model: string;
}

interface LLMServiceLike {
  getDefaultModel(): LLMDefaultModel;
  // Post-Phase-3: the signature matches LLMService.generateResponseStream exactly.
  // Previously narrowed to `{role, content}[]`, which hid type errors at the
  // boundary — notably, buildLLMMessages produced richer objects than the
  // duck type admitted, masking the vestigial remap we just removed.
  generateResponseStream(messages: LLMConversationMessage[], options: Record<string, unknown>): AsyncGenerator<ChatRuntimeEvent, void, unknown>;
}

interface ConversationServiceLike {
  updateChatMessage?: (conversationId: string, messageId: string, updates: Partial<import('../../types/chat/ChatTypes').ConversationMessage>) => Promise<void>;
  getDeviceId?: () => string | undefined;
  getConversation(conversationId: string): Promise<ConversationData | null>;
  addMessage(params: { conversationId: string; role: string; content: string; id: string }): Promise<void>;
  updateConversation(conversationId: string, update: { messages?: ConversationMessage[]; metadata?: ConversationData['metadata'] }): Promise<void>;
}

export interface StreamingDependencies {
  llmService: LLMServiceLike;
  conversationService: ConversationServiceLike;
  toolCallService: ToolCallService;
  costTrackingService: CostTrackingService;
  messageQueueService?: MessageQueueService; // Optional: for subagent result queueing
}

export class StreamingResponseService {
  private currentProvider?: string;
  readonly turnStore = new ChatTurnStore();
  private pendingSaves = new Map<string, () => Promise<void>>();
  private saveAttempts = new Map<string, Promise<void>>();

  async retrySave(generationId: string): Promise<void> {
    const running = this.saveAttempts.get(generationId);
    if (running) return running;
    const save = this.pendingSaves.get(generationId);
    if (!save) return;
    const attempt = save().finally(() => this.saveAttempts.delete(generationId));
    this.saveAttempts.set(generationId, attempt);
    return attempt;
  }

  constructor(
    private dependencies: StreamingDependencies
  ) {}

  /**
   * Generate streaming response with full coordination
   *
   * Always loads conversation from storage to ensure fresh data with tool calls
   */
  async* generateResponse(
    conversationId: string,
    userMessage: string,
    options?: StreamingOptions
  ): AsyncGenerator<StreamingChunk, void, unknown> {
    // Notify queue service that generation is starting (pauses processing)

    const messageId = options?.messageId || `msg_${Date.now()}_ai`;
    let snapshot = this.turnStore.begin(conversationId, messageId);
    this.dependencies.messageQueueService?.onGenerationStart?.(snapshot.generationId);
    let turnState = snapshot.state;
    const dispatch = (event: ChatRuntimeEvent): void => {
      snapshot = this.turnStore.dispatch(snapshot, event);
      turnState = snapshot.state;
    };
    const envelope = (event: ChatRuntimeEvent): StreamingChunk => ({ messageId, event, snapshot });
    let releaseSave: () => void = () => undefined;
    const saveFinished = new Promise<void>(resolve => { releaseSave = resolve; });
    // Progress is saved while the turn runs, so a crash or reload keeps it.
    // Closed before the final save, which therefore always lands last.
    const deviceId = this.dependencies.conversationService.getDeviceId?.();
    const checkpoints = new TurnCheckpointer(() => this.persistCheckpoint(conversationId, messageId, turnState, deviceId));
    const saveTerminal = async (): Promise<void> => {
      await checkpoints.close();
      const generationId = snapshot.generationId;
      this.pendingSaves.set(generationId, async () => {
        snapshot = this.turnStore.setSaveState(snapshot, 'saving');
        // Two bounded attempts at storage; never re-run the provider or tools.
        let failure: unknown;
        for (let attempt = 0; attempt < 2; attempt++) {
          try {
            await this.persistTerminalMessage(conversationId, messageId, turnState, persistedProvider, persistedModel);
            snapshot = this.turnStore.setSaveState(snapshot, 'saved');
            releaseSave();
            this.pendingSaves.delete(generationId);
            return;
          } catch (error) { failure = error; }
        }
        snapshot = this.turnStore.setSaveState(snapshot, 'failed', failure instanceof Error ? failure.message : String(failure));
        throw failure;
      });
      try { await this.retrySave(generationId); } catch { /* keep failed save separate from execution outcome */ }

    };
    let persistedProvider = options?.provider ?? 'unknown';
    let persistedModel = options?.model ?? 'unknown';
    let releaseGeneration: () => void = () => undefined;
    const generationFinished = new Promise<void>(resolve => { releaseGeneration = resolve; });

    try {
      // Get defaults from LLMService if user didn't select provider/model
      const defaultModel = this.dependencies.llmService.getDefaultModel();

      // Check if message already exists (retry case)
      const existingConv = await this.dependencies.conversationService.getConversation(conversationId);
      const messageExists = existingConv?.messages.some((m) => m.id === messageId);

      // Only create placeholder if message doesn't exist (prevents duplicate during retry)
      if (!messageExists) {
        await this.dependencies.conversationService.addMessage({
          conversationId,
          role: 'assistant',
          content: '', // Will be updated as streaming progresses
          id: messageId
        });
      }

      // Get provider for context building
      const provider = options?.provider || defaultModel.provider;
      persistedProvider = provider;
      this.currentProvider = provider; // Store for context building

      // ALWAYS load conversation from storage to get complete history including tool calls
      const conversation = await this.dependencies.conversationService.getConversation(conversationId);

      // Filter conversation for retry: exclude message being retried and everything after
      let filteredConversation = conversation;
      if (conversation && options?.excludeFromMessageId) {
        const excludeIndex = conversation.messages.findIndex((m) => m.id === options.excludeFromMessageId);
        if (excludeIndex >= 0) {
          const compaction = conversation.metadata?.compaction as {
            frontier?: Array<{ boundaryMessageId?: string }>
          } | undefined;
          const frontier = compaction?.frontier;
          const boundaryId = frontier?.[frontier.length - 1]?.boundaryMessageId;
          const boundaryIndex = boundaryId
            ? conversation.messages.findIndex(message => message.id === boundaryId) : -1;
          // Retrying a summarized turn would remove the boundary marker from
          // this slice. The normal boundary filter would then send the old full
          // transcript beside its summary, potentially exceeding the new model.
          if (boundaryIndex >= 0 && excludeIndex <= boundaryIndex) {
            throw new Error('This message was summarized during context compaction and cannot be retried');
          }
          filteredConversation = {
            ...conversation,
            messages: conversation.messages.slice(0, excludeIndex)
          };
        }
      }

      // Build conversation context for LLM with provider-specific formatting
      // NOTE: buildLLMMessages includes ALL messages from storage, including the user message
      // that was just saved by sendMessage(), so we DON'T add it again here
      const messages = filteredConversation ?
        this.buildLLMMessages(filteredConversation, provider, options?.systemPrompt, options?.model || defaultModel.model) : [];

      // Add system prompt if provided and not already added by buildLLMMessages
      if (options?.systemPrompt && !messages.some(m => m.role === 'system')) {
        messages.unshift({ role: 'system', content: options.systemPrompt });
      }

      // Only add user message if it's NOT already in the filtered conversation
      // (happens on first message when conversation is empty, or during retry)
      if (!filteredConversation || !filteredConversation.messages.some((m) => m.content === userMessage && m.role === 'user')) {
        messages.push(provider === 'google'
          ? { role: 'user', content: '', parts: [{ text: userMessage }] }
          : { role: 'user', content: userMessage });
      }

      // Get tools from ToolCallService in OpenAI format
      // NOTE: WebLLM/Nexus models are fine-tuned with tool knowledge baked in
      // They don't need tool schemas passed - they generate [TOOL_CALLS] naturally
      const openAITools = shouldPassToolSchemasToProvider(provider)
        ? this.dependencies.toolCallService.getAvailableTools()
        : [];

      // Prepare LLM options with converted tools
      // NOTE: systemPrompt is already in the messages array from buildLLMMessages()
      // Do NOT pass it again here - this caused duplicate system prompts
      const llmOptions: Record<string, unknown> = {
        provider: options?.provider || defaultModel.provider,
        model: options?.model || defaultModel.model,
        mediaPaths: !options?.operationOrigin || options.operationOrigin === 'native-chat'
          ? mediaEmbeds(userMessage) : undefined,
        // systemPrompt intentionally omitted - already in messages array
        tools: openAITools,
        toolChoice: openAITools.length > 0 ? 'auto' : undefined,
        abortSignal: options?.abortSignal,
        sessionId: options?.sessionId,
        workspaceId: options?.workspaceId,
        conversationId, // CRITICAL: Required for OpenAI Responses API response ID tracking
        messageId,
        turnId: messageId,
        operationOrigin: options?.operationOrigin ?? 'native-chat',
        operationScopeId: options?.operationScopeId,
        onToolLimitReached: options?.onToolLimitReached,
        enableThinking: options?.enableThinking,
        thinkingEffort: options?.thinkingEffort,
        temperature: options?.temperature,
        webSearch: options?.webSearch,
        imageProvider: options?.imageProvider,
        imageModel: options?.imageModel,
        transcriptionProvider: options?.transcriptionProvider,
        transcriptionModel: options?.transcriptionModel,
        // Responses API (OpenAI/LM Studio): Load persisted ID for conversation continuity
        responsesApiId: filteredConversation?.metadata?.responsesApiId
      };

      // Add tool event callback for live UI updates (delegates to ToolCallService)
      llmOptions.onToolEvent = (event: 'started' | 'completed', data: unknown) => {
        if (!this.turnStore.isCurrent(snapshot)) return;
        this.dependencies.toolCallService.fireToolEvent(messageId, event, data as Parameters<ToolCallService['fireToolEvent']>[2]);
      };

      // Add usage callback for async cost calculation (e.g., OpenRouter streaming)
      const onFallbackUsage = this.dependencies.costTrackingService.createUsageCallback(conversationId, messageId);
      llmOptions.onUsageAvailable = async (usage: Parameters<typeof onFallbackUsage>[0], cost: Parameters<typeof onFallbackUsage>[1]) => {
        await generationFinished;
        await saveFinished;
        if (this.turnStore.isCurrent(snapshot)) await onFallbackUsage(usage, cost);
      };

      // Responses API: Persist ID when first captured (for conversation continuity across restarts)
      llmOptions.onResponsesApiId = async (id: string) => {
        try {
          const conv = await this.dependencies.conversationService.getConversation(conversationId);
          if (conv && this.turnStore.isCurrent(snapshot)) {
            await this.dependencies.conversationService.updateConversation(conversationId, {
              metadata: { ...conv.metadata, responsesApiId: id }
            });
          }
        } catch (err) {
          console.error('[StreamingResponseService] Failed to persist responsesApiId:', err);
        }
      };

      // Stream the response from LLM service with MCP tools
      this.dependencies.toolCallService.resetDetectedTools(); // Reset tool detection state for new message

      // Track usage and cost for conversation tracking
      let completedUsage: NormalizedTokenUsage | undefined;
      let currentResponseUsage: NormalizedTokenUsage | undefined;
      let completedCost = 0;
      let finalCost: MessageCost | undefined;
      const selectedModel = typeof llmOptions.model === 'string' ? llmOptions.model : defaultModel.model;
      persistedModel = selectedModel;

      for await (const event of this.dependencies.llmService.generateResponseStream(messages, llmOptions)) {
        // Check if aborted FIRST before processing chunk
        if (options?.abortSignal?.aborted) {
          throw new DOMException('Generation aborted by user', 'AbortError');
        }

        if (event.type === 'usage.updated') {
          const normalizedUsage = ContextBudgetService.normalizeUsage(event.usage);
          if (normalizedUsage) {
            // Provider updates within a response are cumulative snapshots.
            // The next response starts a new snapshot after response.completed.
            currentResponseUsage = normalizedUsage;
            // Billing usage below accumulates every provider call. Context
            // occupancy needs only the latest call's input and output.
            const contextUsageEvent: ChatRuntimeEvent = {
              type: 'response.metadata',
              metadata: { latestResponseUsage: { ...normalizedUsage } },
            };
            dispatch(contextUsageEvent);
            yield envelope(contextUsageEvent);
            const aggregateUsage = addUsage(completedUsage, normalizedUsage);
            const usageEvent: ChatRuntimeEvent = { type: 'usage.updated', usage: aggregateUsage };
            dispatch(usageEvent);
            yield envelope(usageEvent);

            const responseCost = this.dependencies.costTrackingService.calculateCost(
              turnState.provider || provider,
              turnState.model || selectedModel,
              normalizedUsage
            );
            if (responseCost) {
              finalCost = { totalCost: completedCost + responseCost.totalCost, currency: responseCost.currency };
              await this.dependencies.costTrackingService.updateMessageCost(
                conversationId, messageId, aggregateUsage, finalCost
              );
              const costEvent: ChatRuntimeEvent = { type: 'cost.updated', cost: finalCost };
              dispatch(costEvent);
              yield envelope(costEvent);
            }
          }
          continue;
        }

        // Extract tool calls when available and handle progressive display
        if (event.type === 'tool.snapshot') {
          const toolCalls = event.calls;
          const hasMeaningfulArgs = toolCalls.some((tc) => {
            const args = tc.function.arguments;
            return args.trim().length > 0;
          });
          if (hasMeaningfulArgs) {
            this.dependencies.toolCallService.handleToolCallDetection(
              messageId,
              toolCalls,
              event.ready,
              conversationId
            );
          }
        }

        if (event.type === 'response.completed' && currentResponseUsage) {
          const responseCost = this.dependencies.costTrackingService.calculateCost(
            turnState.provider || provider,
            turnState.model || selectedModel,
            currentResponseUsage
          );
          if (responseCost) completedCost += responseCost.totalCost;
          completedUsage = addUsage(completedUsage, currentResponseUsage);
          currentResponseUsage = undefined;
        }

        dispatch(event);
        if (CHECKPOINTED_EVENTS.has(event.type)) {
          checkpoints.request();
        }

        // Persist every terminal state before exposing it to consumers. This
        // prevents failed/aborted turns from surviving as draft placeholders.
        if (event.type === 'turn.completed' || event.type === 'turn.aborted' || event.type === 'turn.failed') {
          await saveTerminal();
        }

        yield envelope(event);

        if (event.type === 'turn.completed' || event.type === 'turn.aborted' || event.type === 'turn.failed') {
          return;
        }
      }

      throw new Error('LLM runtime stream ended without a terminal turn event.');

    } catch (error) {
      const terminalEvent: ChatRuntimeEvent = error instanceof Error && error.name === 'AbortError'
        ? { type: 'turn.aborted', reason: error.message }
        : {
            type: 'turn.failed',
            error: { message: error instanceof Error ? error.message : String(error) },
          };

      if (!turnState.terminalEvent) {
        dispatch(terminalEvent);
      }
      await saveTerminal();
      yield envelope(terminalEvent);

      const response = error instanceof Error && 'response' in error
        ? (error as Error & { response?: { data?: unknown; json?: unknown; text?: unknown } }).response
        : undefined;
      const extra = response?.data ?? response?.json ?? response?.text;
      console.error('Error in generateResponse:', error, extra ? JSON.stringify(extra) : '');
      throw error;
    } finally {
      if (!turnState.terminalEvent) {
        dispatch({ type: 'turn.aborted', reason: 'Stream consumer disconnected' });
        await saveTerminal();
      }
      releaseGeneration();
      // Notify queue service that generation is complete (resumes processing)
      void this.dependencies.messageQueueService?.onGenerationComplete?.(snapshot.generationId);
    }
  }

  /**
   * Save the turn so far: text, reasoning and tool calls, with state
   * `streaming` and a checkpoint marker. The repository writes only what
   * changed and each tool call once, so frequent checkpoints stay small.
   */
  private async persistCheckpoint(
    conversationId: string,
    messageId: string,
    turnState: ChatTurnState,
    deviceId: string | undefined
  ): Promise<void> {
    const update = this.dependencies.conversationService.updateChatMessage;
    if (!update) return;
    const marker: TurnCheckpointMarker = { at: Date.now(), deviceId };
    await update.call(this.dependencies.conversationService, conversationId, messageId, {
      content: turnState.content,
      state: 'streaming',
      toolCalls: turnState.toolCalls,
      reasoning: turnState.reasoning.text || '',
      reasoningSegments: turnState.reasoning.segments,
      metadata: { [TURN_CHECKPOINT_METADATA_KEY]: marker }
    });
  }

  private async persistTerminalMessage(
    conversationId: string,
    messageId: string,
    turnState: ChatTurnState,
    provider: string,
    model: string
  ): Promise<void> {
    const conv = await this.dependencies.conversationService.getConversation(conversationId);
    const msg = conv?.messages.find(candidate => candidate.id === messageId);
    if (!conv || !msg) throw new Error('The response could not be saved because its conversation or message no longer exists.');

    msg.content = turnState.content;
    msg.state = turnState.phase === 'complete'
      ? 'complete'
      : turnState.phase === 'aborted'
        ? 'aborted'
        : 'invalid';
    msg.isLoading = false;
    msg.toolCalls = turnState.toolCalls.length > 0 ? turnState.toolCalls : undefined;
    const metadata = turnState.error
      ? { ...turnState.metadata, runtimeError: turnState.error }
      : turnState.metadata;
    msg.metadata = Object.keys(metadata).length > 0 ? metadata : undefined;
    msg.cost = turnState.cost;
    msg.usage = turnState.usage;
    msg.reasoning = turnState.reasoning.text || undefined;
    msg.reasoningSegments = turnState.reasoning.segments.length > 0
      ? turnState.reasoning.segments
      : undefined;
    msg.provider = turnState.provider || provider;
    msg.model = turnState.model || model;

    if (this.dependencies.conversationService.updateChatMessage) {
      await this.dependencies.conversationService.updateChatMessage(conversationId, messageId, {
        content: msg.content, state: msg.state, toolCalls: msg.toolCalls ?? [],
        reasoning: msg.reasoning ?? '', reasoningSegments: msg.reasoningSegments ?? [],
        metadata: msg.metadata, replaceMetadata: true,
        provider: msg.provider, model: msg.model, usage: msg.usage, cost: msg.cost,
      });
    } else {
      // Compatibility for older injected repositories; production supplies targeted writes.
      await this.dependencies.conversationService.updateConversation(conversationId, { messages: conv.messages, metadata: conv.metadata });
    }
  }

  /**
   * Build message history for LLM context using provider-specific formatting
   *
   * Returns exactly what the provider's context builder produced. Anthropic
   * turns carry tool_use / tool_result / thinking as a content-block array,
   * Google turns carry parts, OpenAI-style turns carry tool_calls and
   * tool_call_id. Nothing here may project a message to {role, content: string}:
   * that projection silently emptied every Anthropic tool turn and, together
   * with ProviderMessageBuilder's old text transcript, is why history used to
   * reach the model as prose in the system prompt instead of as turns.
   */
  private buildLLMMessages(conversation: ConversationData, provider?: string, systemPrompt?: string, model?: string): LLMConversationMessage[] {
    const currentProvider = provider || this.getCurrentProvider();

    // Apply compaction boundary: only send messages at or after the boundary to the LLM.
    // The compaction summary is injected via the system prompt (compaction frontier).
    const filteredConversation = this.applyCompactionBoundary(conversation);

    return ConversationContextBuilder.buildContextForProvider(
      filteredConversation,
      currentProvider,
      systemPrompt,
      model
    ) as LLMConversationMessage[];
  }

  /**
   * Apply compaction boundary filter: return a conversation view with only
   * messages at or after the latest compaction boundary. Messages before
   * the boundary are summarized in the compaction frontier (system prompt).
   */
  private applyCompactionBoundary(conversation: ConversationData): ConversationData {
    const filtered = ContextCompactionService.getMessagesAfterBoundary(
      conversation.messages,
      conversation.metadata
    );

    if (filtered === conversation.messages) {
      return conversation;
    }

    return {
      ...conversation,
      messages: filtered,
    };
  }

  /**
   * Get current provider for context building
   */
  private getCurrentProvider(): string {
    return this.currentProvider || this.dependencies.llmService.getDefaultModel().provider;
  }

  /**
   * Set current provider (for context building)
   */
  setProvider(provider: string): void {
    this.currentProvider = provider;
  }
}
