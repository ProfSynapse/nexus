/**
 * SubagentTool - Spawn an autonomous subagent to work on a task
 *
 * The subagent runs independently in a branch, using tools as needed,
 * until it completes the task (responds without tool calls).
 *
 * Cancellation is handled via UI (AgentStatusModal, BranchHeader buttons).
 *
 * External callers use a plugin-owned runtime independent of chat views.
 */

import { BaseTool } from '../../baseTool';
import { ToolStatusTense } from '../../interfaces/ITool';
import { verbs, labelNamed } from '../../utils/toolStatusLabels';
import { getCommonResultSchema, createResult } from '../../../utils/schemaUtils';
import { CommonParameters, CommonResult } from '../../../types';
import type { RemoteAgentJobService } from '../../../services/remoteAgents/RemoteAgentJobService';
import type { SubagentExecutor } from '../../../services/chat/SubagentExecutor';
import type { ConversationAgentSettings } from '../../../services/llm/utils/SubagentModelResolver';
import { ExternalSubagentPreflightError, type ExternalSubagentService } from '../../../services/chat/ExternalSubagentService';
import type { ThinkingEffort } from '../../../types/llm/ProviderTypes';
import { THINKING_EFFORTS } from '../../../services/llm/utils/thinkingLevels';

/** Shared by external start and continuation so their CLI flags cannot drift. */
export const SUBAGENT_THINKING_SCHEMA_PROPERTIES = {
  thinkingEnabled: {
    type: 'boolean',
    description: 'Optional per-turn thinking override for external API jobs. Omit to inherit saved chat thinking, or vault agent defaults for new/legacy chats. Unsupported explicit requests fail before launch.',
  },
  thinkingEffort: {
    type: 'string', enum: [...THINKING_EFFORTS],
    description: 'Optional external API thinking effort. Implies thinkingEnabled true; the exact effort must be supported by the selected model. Does not change vault defaults.',
  },
};

export interface SubagentToolParams extends CommonParameters {
  /** Clear description of what the subagent should accomplish */
  task: string;
  /** Explicit provider and model for external API runs. */
  provider?: string;
  model?: string;
  /** Enable provider-native web search for an external API turn. */
  webSearch?: boolean;
  thinkingEnabled?: boolean;
  thinkingEffort?: ThinkingEffort;
  /** Connected remote agent ID; omit for a local Nexus subagent. */
  target?: string;
  /** Self-contained context to send with a delegated task. */
  taskContext?: string;
  /**
   * Optional custom agent/persona name to use.
   *
   * Named `persona`, not `agent`: `buildCliSchema` derives a flag with
   * `toKebabCase`, which strips a trailing `Agent`/`Tools`, so `agent` and
   * `tools` both collapsed to the bare flag `--` — a duplicate the flag lookup
   * resolved to whichever came first, and a token the terminal CLI rejects
   * outright as a stray `use` delimiter.
   */
  persona?: string;
  /** Pre-fetched tools: { agentName: [toolSlug1, toolSlug2] }. Named `toolset` for the same reason as `persona`. */
  toolset?: Record<string, string[]>;
  /** File paths to read - content will be included in the subagent's context */
  contextFiles?: string[];
  /** Maximum iterations before pausing (default: 10) */
  maxIterations?: number;
  /** Branch ID to continue from max_iterations state */
  continueBranchId?: string;
}

export interface SubagentToolResult extends CommonResult {
  data: {
    subagentId: string;
    branchId: string;
    status: 'started' | 'continued';
    message: string;
  } | { notStarted: true } | null;
}

/**
 * Context provided by the execution environment
 * Contains ALL settings that should be inherited by the subagent
 */
export interface SubagentToolContext {
  conversationId: string;
  messageId: string;
  workspaceId?: string;
  sessionId?: string;
  source?: 'internal' | 'mcp';
  isSubagentBranch?: boolean;
  // Model for the subagent run, resolved with the agent precedence
  // (this chat's subagent model, the default, then a cloud chat model)
  provider?: string;
  model?: string;
  // Inherited agent settings
  agentPrompt?: string;  // Custom agent's full system prompt
  agentName?: string;    // Custom agent name for reference
  // Inherited workspace settings
  workspaceData?: Record<string, unknown>;   // Full comprehensive workspace data (sessions, states, files, etc.)
  // Inherited context notes (file paths - subagent will read content)
  contextNotes?: string[];
  // Subagent thinking, already gated for the resolved model
  thinkingEnabled?: boolean;
  thinkingEffort?: 'low' | 'medium' | 'high' | 'xhigh' | 'max';
  /** Subagent Creativity; undefined when the model rejects sampling parameters. */
  temperature?: number;
  /** Token budget for the context the subagent inherits (notes, workspace). */
  contextWindow?: number;
  /** This chat's raw subagent settings, for other agent runs such as executePrompt. */
  conversationAgent?: ConversationAgentSettings;
}

export class SubagentTool extends BaseTool<SubagentToolParams, SubagentToolResult> {
  private subagentExecutor: SubagentExecutor | null = null;
  private remoteAgentJobs: RemoteAgentJobService | null = null;
  private contextProvider: (() => SubagentToolContext) | null = null;
  private externalService: (() => Promise<ExternalSubagentService>) | null = null;

  constructor() {
    super(
      'subagent',
      'Spawn Subagent',
      `Spawn an autonomous subagent to work on a task in the background.

The subagent runs independently, using tools as needed, until it completes.
Results are delivered into the originating chat when the subagent finishes.
External CLI/MCP callers must supply provider and model (direct openai or anthropic).
External runs return a branch ID immediately; retrieve results with prompt sub-status
or stop the run with prompt sub-cancel. Keep the same session and workspace.

Use for:
- Deep research tasks requiring multiple searches
- Analysis tasks that need file reading and processing
- Complex operations you want to run in parallel

Local subagents have access to Nexus tools via getTools.
For a connected remote agent, supply its target ID and a self-contained task and context.
Remote agents use their own tools and environment; they do not automatically have access
to Nexus tools, this conversation, or the vault. Do not resubmit a task while it is running.
Remote targets do not accept local persona, toolset, contextFiles, maxIterations, or continueBranchId.

To continue a subagent that hit max iterations, provide continueBranchId.`,
      '2.1.0'
    );
  }

  /**
   * Set the subagent executor (called during agent initialization)
   */
  setSubagentExecutor(executor: SubagentExecutor): void {
    this.subagentExecutor = executor;
  }

  /**
   * Set the context provider (called during agent initialization)
   */
  setContextProvider(provider: () => SubagentToolContext): void {
    this.contextProvider = provider;
  }

  setRemoteAgentJobs(service: RemoteAgentJobService): void {
    this.remoteAgentJobs = service;
  }

  setExternalSubagentService(service: () => Promise<ExternalSubagentService>): void {
    this.externalService = service;
  }

  async execute(params: SubagentToolParams, executionContext?: SubagentToolContext): Promise<SubagentToolResult> {
    // External execution never borrows the active chat's context or executor.
    if (executionContext?.source === 'mcp') {
      try {
        if (executionContext.isSubagentBranch) throw new ExternalSubagentPreflightError('Subagents cannot spawn other subagents');
        if (!this.externalService) throw new ExternalSubagentPreflightError('External subagent service is not ready');
        if (!executionContext.workspaceId || !executionContext.sessionId) throw new ExternalSubagentPreflightError('Workspace and session are required');
        if (params.target || params.continueBranchId) throw new ExternalSubagentPreflightError('External starts require a new local API run; use prompt sub-continue to continue a branch');
        if (!params.provider || !params.model) throw new ExternalSubagentPreflightError('External subagents require explicit provider and model');
        const service = await this.externalService();
        const started = await service.start({ ...params, provider: params.provider, model: params.model }, {
          workspaceId: executionContext.workspaceId,
          sessionId: executionContext.sessionId,
        });
        return createResult<SubagentToolResult>(true, {
          ...started,
          message: `API subagent started. Use prompt sub-status --branch-id ${started.branchId} with the same session and workspace. Do not resubmit this task while it is running.`,
        });
      } catch (error) {
        return createResult<SubagentToolResult>(false, error instanceof ExternalSubagentPreflightError ? { notStarted: true } : null, `Failed to start API subagent: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
    // Validate executor is available
    if (!params.target && !this.subagentExecutor) {
      return createResult<SubagentToolResult>(
        false,
        null,
        'Subagent executor not initialized'
      );
    }

    // Get execution context
    const viewContext = this.contextProvider?.();
    // Runtime identity is authoritative; a user can switch tabs while a tool runs.
    const context = executionContext
      ? { ...(viewContext?.conversationId === executionContext.conversationId ? viewContext : {}), ...executionContext }
      : viewContext;
    if (!context) {
      return createResult<SubagentToolResult>(
        false,
        null,
        'Execution context not available'
      );
    }

    // Block subagents from spawning subagents
    if (context.isSubagentBranch) {
      return createResult<SubagentToolResult>(
        false,
        null,
        'Subagents cannot spawn other subagents. Ask the parent agent to spawn additional subagents.'
      );
    }

    // Validate task is provided
    if (typeof params.task !== 'string' || !params.task.trim()) {
      return createResult<SubagentToolResult>(
        false,
        null,
        'Task is required'
      );
    }

    if (params.target !== undefined && (typeof params.target !== 'string' || !params.target.trim())) {
      return createResult<SubagentToolResult>(false, null, 'Target must be a connected remote agent ID');
    }
    if (params.taskContext !== undefined && typeof params.taskContext !== 'string') {
      return createResult<SubagentToolResult>(false, null, 'Context must be text');
    }

    try {
      if (params.target) {
        if (!this.remoteAgentJobs) throw new Error('Remote agent service is not ready');
        if (params.persona || params.toolset || params.contextFiles || params.maxIterations !== undefined || params.continueBranchId) {
          throw new Error('Remote agents accept task, target and taskContext. Read any needed vault files first and include their relevant contents in taskContext.');
        }
        const result = await this.remoteAgentJobs.executeSubagent({
          target: params.target,
          task: params.task,
          context: params.taskContext,
          parentConversationId: context.conversationId,
          parentMessageId: context.messageId,
          provider: context.provider,
          model: context.model,
          workspaceId: context.workspaceId,
          sessionId: context.sessionId,
          agentPrompt: context.agentPrompt,
          thinkingEnabled: context.thinkingEnabled,
          thinkingEffort: context.thinkingEffort,
        });
        return createResult<SubagentToolResult>(true, {
          ...result, status: 'started',
          message: 'Remote task accepted. Its result will return to this chat. Do not submit it again while it is running.',
        });
      }
      if (!this.subagentExecutor) throw new Error('Subagent executor not initialized');
      // Merge context notes: tool params can add more, but inherit parent's too
      const allContextFiles = [
        ...(context.contextNotes || []),
        ...(params.contextFiles || []),
      ];

      const { subagentId, branchId } = await this.subagentExecutor.executeSubagent({
        task: params.task,
        parentConversationId: context.conversationId,
        parentMessageId: context.messageId,
        agent: params.persona,
        context: params.taskContext,
        tools: params.toolset,
        contextFiles: allContextFiles.length > 0 ? allContextFiles : undefined,
        workspaceId: context.workspaceId,
        sessionId: context.sessionId,
        maxIterations: params.maxIterations,
        continueBranchId: params.continueBranchId,
        // Subagent model settings (resolved by the chat view)
        provider: context.provider,
        model: context.model,
        // Inherit parent's agent settings
        agentPrompt: context.agentPrompt,
        agentName: context.agentName,
        // Inherit parent's workspace data
        workspaceData: context.workspaceData,
        // Context notes already merged above via contextFiles
        // Subagent thinking, Creativity and context budget
        thinkingEnabled: context.thinkingEnabled,
        thinkingEffort: context.thinkingEffort,
        temperature: context.temperature,
        contextWindow: context.contextWindow,
      });

      const isContinuing = !!params.continueBranchId;

      return createResult<SubagentToolResult>(true, {
        subagentId,
        branchId,
        status: isContinuing ? 'continued' : 'started',
        message: isContinuing
          ? `Continuing subagent. Branch: ${branchId}`
          : `Subagent started. Working on: "${params.task}". Results will appear when complete.`,
      });
    } catch (error) {
      return createResult<SubagentToolResult>(
        false,
        null,
        `${params.target ? 'Remote delegation could not be confirmed. Check Agents before retrying' : 'Failed to spawn subagent'}: ${error instanceof Error ? error.message : String(error)}`
      );
    }
  }

  getParameterSchema(): Record<string, unknown> {
    const toolSchema = {
      type: 'object',
      properties: {
        ...SUBAGENT_THINKING_SCHEMA_PROPERTIES,
        provider: {
          type: 'string',
          enum: ['openai', 'anthropic'],
          description: 'Required for external CLI/MCP subagents: direct API provider. Internal chat inherits its settings.',
        },
        webSearch: {
          type: 'boolean',
          description: 'Enable provider-native web search for this external API run (default false).',
        },
        model: {
          type: 'string',
          description: 'Required for external CLI/MCP subagents: exact model ID from the provider registry. No automatic fallback.',
        },
        task: {
          type: 'string',
          description: 'Clear description of what the subagent should accomplish',
        },
        target: {
          type: 'string',
          description: 'Connected remote agent ID from the system prompt. Omit to run a local Nexus subagent.',
        },
        taskContext: {
          type: 'string',
          description: 'Self-contained context for the task. For remote agents, include relevant contents rather than vault paths.',
        },
        persona: {
          type: 'string',
          description: 'Optional custom agent/persona name to use',
        },
        toolset: {
          type: 'object',
          additionalProperties: {
            type: 'array',
            items: { type: 'string' },
          },
          description: 'Preload tool signatures, not a permission allowlist. Format: { "agentName": ["tool1", "tool2"] }. Signatures are supplied in the system prompt so the agent can call useTools without discovering them first.',
        },
        contextFiles: {
          type: 'array',
          items: { type: 'string' },
          description: 'File paths to read - content will be included in the subagent context',
        },
        maxIterations: {
          type: 'number',
          description: 'External runs: maximum model-requested tool calls before pausing (integer 1–50, default 10); this is not a dollar cap.',
        },
        continueBranchId: {
          type: 'string',
          description: 'Branch ID to continue from max_iterations state',
        },
      },
      required: ['task'],
    };

    return this.getMergedSchema(toolSchema);
  }

  getStatusLabel(params: Record<string, unknown> | undefined, tense: ToolStatusTense): string | undefined {
    const v = verbs('Spawning subagent', 'Spawned subagent', 'Failed to spawn subagent');
    return labelNamed(v, params, tense, ['task']);
  }

  getResultSchema(): Record<string, unknown> {
    const commonSchema = getCommonResultSchema();

    return {
      ...commonSchema,
      properties: {
        ...commonSchema.properties,
        data: {
          oneOf: [
            { type: 'null' },
            { type: 'object', properties: { notStarted: { type: 'boolean', enum: [true], description: 'The service confirms that no generation was launched.' } }, required: ['notStarted'] },
            {
              type: 'object',
              properties: {
                subagentId: { type: 'string', description: 'Unique ID for the subagent' },
                branchId: { type: 'string', description: 'Branch ID where subagent runs' },
                conversationId: { type: 'string', description: 'External runs: saved subagent conversation ID, equal to branchId' },
                parentConversationId: { type: 'string', description: 'External runs: saved parent chat in Nexus conversation history' },
                workspaceId: { type: 'string', description: 'External runs: canonical workspace ID authorizing this chat.' },
                sessionId: { type: 'string', description: 'External runs: canonical session ID authorizing this chat.' },
                status: {
                  type: 'string',
                  enum: ['started', 'continued'],
                  description: 'Whether this is a new subagent or continuing existing',
                },
                message: { type: 'string', description: 'Status message' },
              },
              required: ['subagentId', 'branchId', 'status', 'message'],
            },
          ],
        },
      },
    };
  }
}
