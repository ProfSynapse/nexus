import { BaseTool } from '../../baseTool';
import type { CommonParameters, CommonResult } from '../../../types';
import type { ToolRuntimeContext } from '../../../types/tools/ToolRuntimeContext';
import { ExternalSubagentPreflightError, type ExternalSubagentParams, type ExternalSubagentService } from '../../../services/chat/ExternalSubagentService';
import { SUBAGENT_THINKING_SCHEMA_PROPERTIES } from './subagent';

interface SubagentContinueParams extends CommonParameters, ExternalSubagentParams {
  branchId: string;
}

/** Continue only an external API chat owned by the calling session and workspace. */
export class SubagentContinueTool extends BaseTool<SubagentContinueParams, CommonResult> {
  readonly acceptsToolRuntimeContext = true;

  constructor(private readonly getService: () => Promise<ExternalSubagentService>) {
    super('subContinue', 'Continue Subagent',
      'Append a new task to the same saved external API subagent chat. Supply the branch ID, explicit direct openai or anthropic provider and exact model. Use the same workspace and session. Wait for the previous turn to settle; never retry an uncertain submission. Retrieve the saved transcript with prompt sub-status --include-messages.',
      '1.0.0');
  }

  async execute(params: SubagentContinueParams, context?: ToolRuntimeContext): Promise<CommonResult> {
    try {
      if (!context?.workspaceId || !context.sessionId) throw new ExternalSubagentPreflightError('Workspace and session are required');
      if (context.isSubagentBranch) throw new ExternalSubagentPreflightError('Subagents cannot manage other subagents');
      if (typeof params.branchId !== 'string' || !params.branchId.trim()) throw new ExternalSubagentPreflightError('Branch ID is required');
      const service = await this.getService();
      return this.prepareResult(true, await service.continue(params.branchId, params, {
        workspaceId: context.workspaceId, sessionId: context.sessionId,
      }));
    } catch (error) {
      return this.prepareResult(false, error instanceof ExternalSubagentPreflightError ? { notStarted: true } : undefined, error instanceof Error ? error.message : String(error));
    }
  }

  getParameterSchema(): Record<string, unknown> {
    return this.getMergedSchema({
      type: 'object',
      properties: {
        ...SUBAGENT_THINKING_SCHEMA_PROPERTIES,
        branchId: { type: 'string', description: 'Saved branch ID returned by prompt sub.' },
        task: { type: 'string', description: 'The next task or message to append to the saved chat.' },
        provider: { type: 'string', enum: ['openai', 'anthropic'], description: 'Explicit direct API provider. No fallback.' },
        model: { type: 'string', description: 'Exact current model ID for this turn. No fallback.' },
        taskContext: { type: 'string', description: 'Additional context for this turn.' },
        contextFiles: { type: 'array', items: { type: 'string' }, description: 'Vault files to include as context in this turn.' },
        webSearch: { type: 'boolean', description: 'Enable provider-native web search for this turn (default false).' },
        maxIterations: { type: 'number', description: 'Maximum model-requested tool calls for this turn; integer 1–50, default 10.' },
      },
      required: ['branchId', 'task', 'provider', 'model'],
    });
  }
}
