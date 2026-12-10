import { BaseTool } from '../../baseTool';
import type { CommonParameters, CommonResult } from '../../../types';
import type { ToolRuntimeContext } from '../../../types/tools/ToolRuntimeContext';
import type { ExternalSubagentService } from '../../../services/chat/ExternalSubagentService';

interface SubagentJobParams extends CommonParameters {
  branchId: string;
  includeMessages?: boolean;
}

/** Retrieve or cancel only an external job belonging to the calling session. */
export class SubagentJobTool extends BaseTool<SubagentJobParams, CommonResult> {
  readonly acceptsToolRuntimeContext = true;

  constructor(
    private readonly operation: 'status' | 'cancel',
    private readonly getService: () => Promise<ExternalSubagentService>,
  ) {
    super(
      operation === 'status' ? 'subStatus' : 'subCancel',
      operation === 'status' ? 'Subagent Status' : 'Cancel Subagent',
      operation === 'status'
        ? 'Read the status and saved result of an external API subagent. Supply the branch ID returned by prompt sub, using the same session and workspace. Do not resubmit a running task.'
        : 'Cancel a running external API subagent by branch ID, using the same session and workspace. Cancellation stops further work; completed API usage remains billable.',
      '1.0.0',
    );
  }

  async execute(params: SubagentJobParams, context?: ToolRuntimeContext): Promise<CommonResult> {
    try {
      if (!context?.workspaceId || !context.sessionId) throw new Error('Workspace and session are required');
      if (context.isSubagentBranch) throw new Error('Subagents cannot manage other subagents');
      if (typeof params.branchId !== 'string' || !params.branchId.trim()) throw new Error('Branch ID is required');
      if (params.includeMessages !== undefined && typeof params.includeMessages !== 'boolean') throw new Error('includeMessages must be a boolean');
      const service = await this.getService();
      const scope = { workspaceId: context.workspaceId, sessionId: context.sessionId };
      const data = this.operation === 'status'
        ? await service.status(params.branchId, scope, params.includeMessages ?? false)
        : await service.cancel(params.branchId, scope);
      return this.prepareResult(true, data);
    } catch (error) {
      return this.prepareResult(false, undefined, error instanceof Error ? error.message : String(error));
    }
  }

  getParameterSchema(): Record<string, unknown> {
    return this.getMergedSchema({
      type: 'object',
      properties: {
        branchId: { type: 'string', description: 'Branch ID returned by prompt sub.' },
        ...(this.operation === 'status' ? { includeMessages: { type: 'boolean', description: 'Include saved user and assistant messages from this branch (default false).' } } : {}),
      },
      required: ['branchId'],
    });
  }
}
