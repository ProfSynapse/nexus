/** CLI calls must use their persisted scope, never the active chat context. */
import { SubagentTool } from '../../src/agents/promptManager/tools/subagent';
import { SubagentContinueTool } from '../../src/agents/promptManager/tools/subagentContinue';
import { SubagentJobTool } from '../../src/agents/promptManager/tools/subagentJob';
import type { ExternalSubagentService } from '../../src/services/chat/ExternalSubagentService';

const externalContext = {
  source: 'mcp' as const, conversationId: '', messageId: '',
  workspaceId: 'workspace-A', sessionId: 'session-A', isSubagentBranch: false,
};

function setup() {
  const service = {
    start: jest.fn(async () => ({ subagentId: 'agent-1', branchId: 'branch-1', status: 'started' as const })),
    continue: jest.fn(async () => ({ subagentId: 'agent-2', branchId: 'branch-1', status: 'continued' as const })),
    status: jest.fn(async () => ({ status: 'complete', result: 'saved result' })),
    cancel: jest.fn(async () => ({ status: 'cancelled' })),
  };
  return { service, getService: async () => service as unknown as ExternalSubagentService };
}

describe('external subagent tools', () => {
  it('starts without a UI executor and ignores an unrelated open chat', async () => {
    const { service, getService } = setup();
    const tool = new SubagentTool();
    tool.setExternalSubagentService(getService);
    tool.setContextProvider(() => { throw new Error('Must not read the open chat'); });
    const result = await tool.execute({ task: 'Read a fixture', provider: 'anthropic', model: 'exact-model', thinkingEnabled: true, thinkingEffort: 'high' }, externalContext);
    expect(result.success).toBe(true);
    expect(service.start).toHaveBeenCalledWith(
      expect.objectContaining({ task: 'Read a fixture', provider: 'anthropic', model: 'exact-model', thinkingEnabled: true, thinkingEffort: 'high' }),
      { workspaceId: 'workspace-A', sessionId: 'session-A' },
    );
  });

  it('requires an explicit API target and rejects unsupported continuation before starting', async () => {
    const { service, getService } = setup();
    const tool = new SubagentTool();
    tool.setExternalSubagentService(getService);
    expect((await tool.execute({ task: 'Do work' }, externalContext)).success).toBe(false);
    expect((await tool.execute({ task: 'Do work', provider: 'openai', model: 'exact', continueBranchId: 'old' }, externalContext)).success).toBe(false);
    expect(service.start).not.toHaveBeenCalled();
  });

  it('forwards authoritative scope to saved status and cancellation', async () => {
    const { service, getService } = setup();
    expect((await new SubagentJobTool('status', getService).execute({ branchId: 'branch-1' }, externalContext)).data).toEqual({ status: 'complete', result: 'saved result' });
    await new SubagentJobTool('cancel', getService).execute({ branchId: 'branch-1' }, externalContext);
    expect(service.status).toHaveBeenCalledWith('branch-1', { workspaceId: 'workspace-A', sessionId: 'session-A' }, false);
    expect(service.cancel).toHaveBeenCalledWith('branch-1', { workspaceId: 'workspace-A', sessionId: 'session-A' });
  });

  it('forwards explicit continuation and transcript selection with authoritative scope', async () => {
    const { service, getService } = setup();
    const params = { branchId: 'branch-1', task: 'Follow up', provider: 'openai', model: 'exact', webSearch: true, thinkingEffort: 'high' as const };
    expect((await new SubagentContinueTool(getService).execute(params, externalContext)).success).toBe(true);
    expect(service.continue).toHaveBeenCalledWith('branch-1', params, { workspaceId: 'workspace-A', sessionId: 'session-A' });
    await new SubagentJobTool('status', getService).execute({ branchId: 'branch-1', includeMessages: true }, externalContext);
    expect(service.status).toHaveBeenLastCalledWith('branch-1', { workspaceId: 'workspace-A', sessionId: 'session-A' }, true);
    const recursive = { ...externalContext, isSubagentBranch: true };
    expect((await new SubagentContinueTool(getService).execute(params, recursive)).success).toBe(false);
    const spawn = new SubagentTool();
    spawn.setExternalSubagentService(getService);
    expect((await spawn.execute(params, recursive)).success).toBe(false);
    expect(service.start).not.toHaveBeenCalled();
    expect(service.continue).toHaveBeenCalledTimes(1);
  });

  it('blocks recursive job management' , async () => {
    const { service, getService } = setup();
    const result = await new SubagentJobTool('cancel', getService).execute({ branchId: 'branch-1' }, { ...externalContext, source: 'internal', isSubagentBranch: true });
    expect(result.success).toBe(false);
    expect(service.cancel).not.toHaveBeenCalled();
  });
});
