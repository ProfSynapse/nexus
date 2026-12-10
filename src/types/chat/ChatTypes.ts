/**
 * Chat Types - Minimal type definitions for native chatbot
 * Pure JSON-based chat
 */

import type { ConversationBranch } from '../branch/BranchTypes';
import type { AnthropicThinkingBlock } from '../llm/ProviderTypes';

/** Token usage data for a message */
export interface MessageUsage {
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  /** Input tokens served from the provider's prompt cache. */
  cacheReadTokens?: number;
  /** Input tokens written to the provider's prompt cache. */
  cacheWriteTokens?: number;
  /** Alias of cacheReadTokens; prefer cacheReadTokens. */
  cachedTokens?: number;
  reasoningTokens?: number;
  audioTokens?: number;
  /** Price the provider reported for this response, when it did. */
  providerCost?: { totalCost: number; currency: string };
  webSearchRequests?: number;
  webSearchCost?: number;
}

/** Cost data for a message */
export interface MessageCost {
  totalCost: number;
  currency: string;
}

/**
 * One contiguous run of model reasoning, anchored to the point in the visible
 * answer where the model produced it. A turn that thinks, writes, thinks again
 * and writes again yields two segments, so the UI can render each block of
 * thinking above the text it preceded instead of piling all of it on top.
 */
export interface ReasoningSegment {
  /** Thinking text for this run. */
  text: string;
  /**
   * Length of the assistant content already streamed when this run opened.
   * Renderers slice `content` on these offsets to interleave thinking and text.
   */
  contentOffset: number;
  /** Provider block id, when the provider labels its thinking blocks. */
  blockId?: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant' | 'system' | 'tool';
  content: string;
  timestamp: number;
  conversationId: string;
  state?: 'draft' | 'streaming' | 'complete' | 'aborted' | 'invalid'; // Message lifecycle state
  toolCalls?: ToolCall[];
  tokens?: number;
  isLoading?: boolean;
  metadata?: Record<string, unknown>;
  /** Transient instruction to persist a regenerated message's metadata as a full replacement. */
  replaceMetadata?: boolean;
  // Reasoning/thinking content from LLMs that support it (Claude, GPT-5, Gemini)
  reasoning?: string;
  /**
   * The same reasoning split into the runs the model actually emitted, each
   * anchored to a `content` offset. Optional: messages stored before this
   * existed (and providers that never split) fall back to `reasoning`.
   */
  reasoningSegments?: ReasoningSegment[];

  // Provider/model that generated this message
  provider?: string;
  model?: string;

  // Token usage and cost tracking
  usage?: MessageUsage;
  cost?: MessageCost;

  /**
   * Conversation branches from this message point.
   * Replaces the old alternatives[] system with unified branching.
   * - Human branches: inheritContext=true (includes parent context)
   * - Subagent branches: inheritContext=false (fresh start)
   */
  branches?: ConversationBranch[];

  /** Inline message alternatives for human regeneration (retry/regenerate) */
  alternatives?: ChatMessage[];

  /** Which alternative is active: 0 = original, 1+ = alternative index + 1 */
  activeAlternativeIndex?: number;
}

/** Format the model used to output tool calls */
export type ToolCallFormat = 'bracket' | 'xml' | 'native';

export interface ToolCall {
  id: string;
  type: 'function';
  name?: string;
  displayName?: string;
  technicalName?: string;
  function: {
    name: string;
    arguments: string;
  };
  result?: unknown;
  success?: boolean;
  error?: string;
  parameters?: Record<string, unknown>;
  executionTime?: number;
  providerExecuted?: boolean;
  /** Exact Anthropic thinking state; never derive this from the visible reasoning summary. */
  anthropic_thinking_blocks?: AnthropicThinkingBlock[];
  /** Complete Claude assistant blocks for exact server-tool replay in a client-tool continuation. */
  anthropic_response_content?: Array<Record<string, unknown>>;
  /** Mistral Large 4 assistant chunks (including ThinkChunk) for exact continuation replay. */
  mistral_assistant_content?: Array<Record<string, unknown>>;
  /**
   * Google Gemini thought signature captured with the functionCall. Gemini 3+
   * rejects a replayed functionCall without it (HTTP 400), so it must survive
   * storage and be echoed when the turn is rebuilt for a later request.
   */
  thought_signature?: string;
  /** OpenRouter reasoning entries captured with the call (Gemini-via-OpenRouter needs them replayed). */
  reasoning_details?: Array<Record<string, unknown>>;
  /** Format the model used: 'bracket' = [TOOL_CALLS], 'xml' = <tool_call>, 'native' = OpenAI tool_calls */
  sourceFormat?: ToolCallFormat;
}

export interface Conversation {
  id: string;
  title: string;
  messages: ChatMessage[];
  created: number;
  updated: number;
  cost?: {
    totalCost: number;
    currency: string;
  };
  metadata?: {
    previousResponseId?: string; // OpenAI Responses API: Track last response ID for continuations
    responsesApiId?: string; // Alternative name for OpenAI Responses API
    cost?: {
      totalCost: number;
      currency: string;
    };
    totalCost?: number;
    currency?: string;
    // Branch support: when set, this conversation is a branch of another
    parentConversationId?: string;  // The parent conversation this branched from
    parentMessageId?: string;       // The specific message this branched from
    branchType?: 'subagent' | 'alternative';  // Type of branch
    subagentTask?: string;          // For subagent branches: the task description
    // Chat settings
    chatSettings?: {
      providerId?: string;
      modelId?: string;
      /** Budget committed together with this chat's model and compaction boundary. */
      effectiveContextWindow?: number;
      /** The model's whole window when that budget was committed. */
      modelContextWindow?: number;
      systemPrompt?: string;
      workspaceId?: string;
      sessionId?: string;
      promptId?: string;
      contextNotes?: string[];
      webSearch?: boolean;
      thinking?: {
        enabled: boolean;
        effort: 'low' | 'medium' | 'high' | 'xhigh' | 'max';
      };
      temperature?: number;
      agentProvider?: string;
      agentModel?: string;
      agentThinking?: {
        enabled: boolean;
        effort: 'low' | 'medium' | 'high' | 'xhigh' | 'max';
      };
      /** Subagent Creativity for this chat (0-1). Absent: the defaults apply. */
      agentTemperature?: number;
      /** Subagent context budget for this chat. Absent or null: the subagent model's default. */
      agentContextWindow?: number | null;
    };
    promptId?: string;
    workflowId?: string;
    workflowName?: string;
    runTrigger?: 'manual' | 'scheduled' | 'catch_up';
    scheduledFor?: number;
    runKey?: string;
    [key: string]: unknown;
  };
}

export interface ChatContext {
  conversationId: string;
  currentMessage?: ChatMessage;
  previousMessages: ChatMessage[];
  tokens: {
    input: number;
    output: number;
    total: number;
  };
}

// Legacy type aliases for compatibility
export type ConversationData = Conversation;
export type ConversationMessage = ChatMessage;

// Branch helper functions
export function isBranchConversation(conversation: Conversation): boolean {
  return !!conversation.metadata?.parentConversationId;
}

export function getBranchParent(conversation: Conversation): { parentConversationId: string; parentMessageId: string } | null {
  if (!conversation.metadata?.parentConversationId) {
    return null;
  }
  return {
    parentConversationId: conversation.metadata.parentConversationId,
    parentMessageId: conversation.metadata.parentMessageId || '',
  };
}

export interface ConversationDocument {
  id: string;
  data: Conversation;
}

export interface ConversationSearchOptions {
  query?: string;
  limit?: number;
  offset?: number;
}

export interface ConversationSearchResult {
  conversations: Conversation[];
  total: number;
}

export interface CreateConversationParams {
  title?: string;
  initialMessage?: string;
  provider?: string;
  model?: string;
  systemPrompt?: string;
  workspaceId?: string;
  sessionId?: string;
  promptId?: string;
  workflowId?: string;
  workflowName?: string;
  runTrigger?: 'manual' | 'scheduled' | 'catch_up';
  scheduledFor?: number;
  runKey?: string;
}

export interface AddMessageParams {
  conversationId: string;
  role: 'user' | 'assistant' | 'system' | 'tool';
  content: string;
  toolCalls?: ToolCall[];
  metadata?: Record<string, unknown>;
}

export interface UpdateConversationParams {
  id: string;
  title?: string;
  metadata?: Record<string, unknown>;
}

export function documentToConversationData(doc: ConversationDocument): Conversation {
  return doc.data;
}
