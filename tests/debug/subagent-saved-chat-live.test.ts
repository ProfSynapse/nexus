/**
 * Verify a saved API subagent through a running plugin, including after reload.
 * Mocks cannot prove startup wiring, CLI scope resolution, or persisted results.
 * This lane retrieves an existing synthetic job; it makes no model requests.
 *
 * RUN_SUBAGENT_SMOKE=1 SUBAGENT_SMOKE_VAULT=<vault> \
 * SUBAGENT_SMOKE_WORKSPACE=<workspace> SUBAGENT_SMOKE_SESSION=<session> \
 * SUBAGENT_SMOKE_BRANCH=<branch-id> SUBAGENT_SMOKE_MARKER=<fixture-marker> \
 * npx jest tests/debug/subagent-saved-chat-live.test.ts --runInBand --no-coverage
 */
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);
const describeLive = process.env.RUN_SUBAGENT_SMOKE === '1' ? describe : describe.skip;

describeLive('saved API subagent in the running Nexus plugin', () => {
  jest.setTimeout(30_000);
  it('retrieves the completed branch and fixture marker without starting another job', async () => {
    const vault = process.env.SUBAGENT_SMOKE_VAULT;
    const workspace = process.env.SUBAGENT_SMOKE_WORKSPACE;
    const session = process.env.SUBAGENT_SMOKE_SESSION;
    const branchId = process.env.SUBAGENT_SMOKE_BRANCH;
    const marker = process.env.SUBAGENT_SMOKE_MARKER;
    if (!vault || !workspace || !session || !branchId || !marker) throw new Error('Supply all SUBAGENT_SMOKE_* context and fixture variables from the header');
    await execFileAsync('nexus', ['--help']);
    await execFileAsync('nexus', ['--vault', vault, 'tools', 'prompt sub-status']);
    const { stdout } = await execFileAsync('nexus', [
      'use', '--vault', vault, '--workspace', workspace, '--session', session,
      '--memory', 'Verifying a previously completed synthetic API subagent after plugin reload.',
      '--goal', 'Retrieve the saved chat and result without spending more API credits',
      '--', 'prompt', 'sub-status', '--branch-id', branchId,
    ]);
    const result = JSON.parse(stdout) as Record<string, unknown>;
    expect(result.success).toBe(true);
    expect(result.status).toBe('complete');
    expect(result.branchId).toBe(branchId);
    expect(result.conversationId).toBe(branchId);
    expect(result.parentConversationId).toEqual(expect.any(String));
    expect(result.result).toEqual(expect.stringContaining(marker));
    expect(['openai', 'anthropic']).toContain(result.provider);
  });
});
