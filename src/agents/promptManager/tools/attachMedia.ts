import type { App } from 'obsidian';
import { BaseTool } from '../../baseTool';
import { ToolParamValidator } from '../../validation/ToolParamValidator';
import { ConfirmModal } from '../../../settings/components/ConfirmModal';
import type { CommonParameters, CommonResult } from '../../../types';
import type { ToolRuntimeContext } from '../../../types/tools/ToolRuntimeContext';
import type { ToolStatusTense } from '../../interfaces/ITool';
import { verbs } from '../../utils/toolStatusLabels';

interface AttachMediaParams extends CommonParameters {
  path: string;
}

export class AttachMediaTool extends BaseTool<AttachMediaParams, CommonResult> {
  readonly acceptsToolRuntimeContext = true;

  constructor(private readonly app: App) {
    super('attachMedia', 'Attach recording',
      'Native chat only. Attach one vault recording to the current model for user-requested analysis. Find its exact path with storage list. Ask if ambiguous. The user approves sharing before the file is read.',
      '1.0.0');
  }

  async execute(params: AttachMediaParams, context?: ToolRuntimeContext): Promise<CommonResult> {
    try {
      const path = ToolParamValidator.requireString(params.path, 'path');
      const attachment = context?.mediaAttachment;
      if (!attachment || context.source !== 'internal' || context.isSubagentBranch) {
        throw new Error('Use a media-capable model in Nexus chat. External callers can use prompt execute with contextFiles.');
      }
      await attachment.attach(path, () => ConfirmModal.confirm(this.app, {
        variant: 'continue',
        title: 'Share recording?',
        body: `Send “${path}” to ${attachment.model} via ${attachment.provider} for this chat turn?`,
        ctaLabel: 'Send recording',
        abortSignal: attachment.signal
      }));
      return this.prepareResult(true, { path, attached: true });
    } catch (error) {
      return this.prepareResult(false, undefined, error instanceof Error ? error.message : String(error));
    }
  }

  getParameterSchema(): Record<string, unknown> {
    return this.getMergedSchema({
      type: 'object',
      properties: { path: { type: 'string', description: 'Full vault-relative recording path, including the extension.' } },
      required: ['path']
    });
  }

  getStatusLabel(_params: Record<string, unknown> | undefined, tense: ToolStatusTense): string {
    return verbs('Attaching recording', 'Attached recording', 'Could not attach recording')[tense];
  }
}
