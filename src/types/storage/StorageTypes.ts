// Location: src/types/storage/StorageTypes.ts
// Type definitions for the split storage architecture
// Used by: FileSystemService, IndexManager, ConversationService, WorkspaceService
// Dependencies: Replaces monolithic data structures with individual file formats

import { WorkspaceContext } from '../../database/types/workspace/WorkspaceTypes';
import { WorkspaceState } from '../../database/types/session/SessionTypes';
import { TraceMetadata } from '../../database/types/memory/MemoryTypes';
import { PaginatedResult } from '../pagination/PaginationTypes';
import type { ConversationBranch } from '../branch/BranchTypes';
import type { MessageUsage } from '../chat/ChatTypes';

/**
 * Individual conversation file structure (conversations/{id}.json)
 */
export interface IndividualConversation {
  id: string;
  title: string;
  created: number;
  updated: number;
  vault_name: string;
  message_count: number;
  messages: ConversationMessage[];
  cost?: {
    totalCost: number;
    currency: string;
  };
  metadata?: {
    chatSettings?: {
      providerId?: string;
      modelId?: string;
      agentId?: string;
      workspaceId?: string;
      contextNotes?: string[];
      sessionId?: string;
      promptId?: string;
      temperature?: number; // 0.0-1.0, per-conversation override
      webSearch?: boolean;
      thinking?: import('../llm/ProviderTypes').ThinkingSettings;
    };
    // Conversation-level cost aggregation (legacy)
    cost?: {
      totalCost: number;
      currency: string;
    };
    totalCost?: number;
    totalTokens?: number;
    currency?: string;
    // Branch support (Dec 2025): when set, this conversation is a branch
    parentConversationId?: string;  // The parent conversation this branched from
    parentMessageId?: string;       // The specific message this branched from
    branchType?: 'subagent' | 'alternative';  // Type of branch
    subagentTask?: string;          // For subagent branches: the task description
    inheritContext?: boolean;       // Whether to include parent context (true for human, false for subagent)
    subagent?: {                    // Subagent-specific metadata
      task?: string;
      subagentId?: string;
      state?: string;
      iterations?: number;
      maxIterations?: number;
      startedAt?: number;
      completedAt?: number;
      externalStatus?: string;
      externalResult?: string;
      externalAssistantMessageId?: string;
      error?: string;
    };
    // Responses API state (OpenAI/LM Studio): persisted for conversation continuity across restarts
    responsesApiId?: string;
    promptId?: string;
    workflowId?: string;
    workflowName?: string;
    runTrigger?: 'manual' | 'scheduled' | 'catch_up';
    scheduledFor?: number;
    runKey?: string;
  };
  // Optional pagination metadata when messages are loaded with pagination
  messagePagination?: PaginatedResult<ConversationMessage>;
}

/**
 * Conversation message structure
 */
export interface ConversationMessage {
  id: string;
  role: 'user' | 'assistant' | 'tool';
  content: string;
  timestamp: number;
  state?: 'draft' | 'streaming' | 'complete' | 'aborted' | 'invalid'; // Message lifecycle state
  toolCalls?: ToolCall[];
  toolName?: string;
  toolParams?: Record<string, unknown>;
  toolResult?: unknown;

  // Tool response context
  toolCallId?: string;

  // Reasoning/thinking content from LLMs (Claude, GPT-5, Gemini)
  reasoning?: string;

  // That reasoning split into the runs the model emitted, anchored to content offsets
  reasoningSegments?: Array<{ text: string; contentOffset: number; blockId?: string }>;

  // Provider-specific message metadata (citations, references, etc.)
  metadata?: Record<string, unknown>;
  // Transient save instruction for regenerated responses. Omitted from stored messages.
  replaceMetadata?: boolean;

  // Message branching support (legacy - being migrated to branches)
  alternatives?: ConversationMessage[];
  activeAlternativeIndex?: number;

  // Unified branch model (replaces alternatives)
  branches?: ConversationBranch[];

  // Cost tracking (primarily for assistant messages)
  usage?: MessageUsage;
  cost?: {
    totalCost: number;
    currency: string;
  };
  provider?: string;
  model?: string;
}

/**
 * Tool call structure
 */
export interface ToolCall {
  id: string;
  type: string;
  name: string;
  function?: {
    name: string;
    arguments: string;
  };
  parameters?: Record<string, unknown>;
  result?: unknown;
  success?: boolean;
  error?: string;
  executionTime?: number;
}

/**
 * Conversation metadata for index (lightweight - NO messages)
 */
export interface ConversationMetadata {
  id: string;
  title: string;
  created: number;
  updated: number;
  vault_name: string;
  message_count: number;
}

/**
 * Full conversation index structure (conversations/index.json)
 */
export interface ConversationIndex {
  conversations: Record<string, ConversationMetadata>;
  byTitle: Record<string, string[]>;
  byContent: Record<string, string[]>;
  byVault: Record<string, string[]>;
  byDateRange: Array<{
    start: number;
    end: number;
    conversationIds: string[];
  }>;
  lastUpdated: number;
}

/**
 * Individual workspace file structure (workspaces/{id}.json)
 */
export interface IndividualWorkspace {
  id: string;
  name: string;
  description?: string;
  rootFolder: string;
  created: number;
  lastAccessed: number;
  isActive?: boolean;
  isArchived?: boolean;
  dedicatedAgentId?: string;
  context?: WorkspaceContext;
  sessions: Record<string, SessionData>;
}

/**
 * Session data nested within workspace
 */
export interface SessionData {
  id: string;
  name?: string;
  description?: string;
  startTime: number;
  endTime?: number;
  isActive: boolean;
  memoryTraces: Record<string, MemoryTrace>;
  states: Record<string, StateData>;
}

/**
 * Memory trace within session
 */
export interface MemoryTrace {
  id: string;
  timestamp: number;
  type: string;
  content: string;
  metadata?: TraceMetadata;
}

/**
 * State data within session
 */
export interface StateData {
  id: string;
  workspaceId?: string;
  sessionId?: string;
  name: string;
  description?: string;
  created: number;
  tags?: string[];
  state: WorkspaceState;
}

/**
 * Workspace metadata for index (lightweight - NO sessions)
 */
export interface WorkspaceMetadata {
  id: string;
  name: string;
  description?: string;
  rootFolder: string;
  created: number;
  lastAccessed: number;
  isActive?: boolean;
  isArchived?: boolean;
  sessionCount: number;
  traceCount: number;
}

/**
 * Full workspace index structure (workspaces/index.json)
 */
export interface WorkspaceIndex {
  workspaces: Record<string, WorkspaceMetadata>;
  byName: Record<string, string[]>;
  byDescription: Record<string, string[]>;
  byFolder: Record<string, string>;
  sessionsByWorkspace: Record<string, string[]>;
  lastUpdated: number;
}
