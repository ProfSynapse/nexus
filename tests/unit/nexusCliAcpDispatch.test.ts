/**
 * If the CLI drops NEXUS_CLI_TOOL_TIMEOUT_MS before starting ACP, a slow vault
 * still hits the bridge's 20-second acceptance limit despite its configured
 * override. Run the real CLI entry point and record the ACP boundary options.
 * The boundary recorder does not parse or supply the timeout being asserted.
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { build } from 'esbuild';

let bundleDir: string;
let bundle: string;

beforeAll(async () => {
    bundleDir = mkdtempSync(join(tmpdir(), 'nexus-acp-dispatch-'));
    bundle = join(bundleDir, 'nexus-cli.cjs');
    await build({
        entryPoints: [resolve('cli/nexus-cli.ts')], outfile: bundle,
        bundle: true, platform: 'node', target: 'node18', format: 'cjs', logLevel: 'silent',
        plugins: [{
            name: 'record-acp-boundary',
            setup(builder) {
                builder.onResolve({ filter: /^\.\/acp$/ }, () => ({ path: 'acp-boundary', namespace: 'test' }));
                builder.onLoad({ filter: /^acp-boundary$/, namespace: 'test' }, () => ({
                    contents: 'export async function runAcpProvider(options) { process.stdout.write(JSON.stringify(options)); }',
                    loader: 'js',
                }));
            },
        }],
    });
});
afterAll(() => rmSync(bundleDir, { recursive: true, force: true }));

function dispatch(timeout: string | undefined, extra: string[] = []): Record<string, unknown> {
    const env = { ...process.env };
    if (timeout === undefined) delete env.NEXUS_CLI_TOOL_TIMEOUT_MS;
    else env.NEXUS_CLI_TOOL_TIMEOUT_MS = timeout;
    const output = execFileSync(process.execPath, [bundle, 'acp',
        '--vault', 'timeout-dispatch-test', '--workspace', 'test-workspace',
        '--provider', 'openai', '--model', 'exact-test-model', ...extra], { env, encoding: 'utf8' });
    return JSON.parse(output) as Record<string, unknown>;
}

it('passes the configured tool-call timeout through the production ACP CLI dispatch', () => {
    expect(dispatch('120000')).toMatchObject({
        vault: 'timeout-dispatch-test', workspace: 'test-workspace',
        provider: 'openai', model: 'exact-test-model', toolCallTimeoutMs: 120000,
    });
});

it('uses the shared timeout parser rather than passing a raw environment string', () => {
    expect(dispatch('1234.9').toolCallTimeoutMs).toBe(1234);
});

it('passes explicit thinking effort through the real CLI parser and ACP dispatch', () => {
    expect(dispatch(undefined, ['--thinking-effort', 'high']).thinkingEffort).toBe('high');
    expect(dispatch(undefined)).not.toHaveProperty('thinkingEffort');
});

it.each([undefined, '', '0', '-1', 'invalid'])('leaves the ACP default intact for timeout %p', value => {
    expect(dispatch(value)).not.toHaveProperty('toolCallTimeoutMs');
});
