/** ACP has its own flags and must not consume any text from `nexus use`. */
import type { ThinkingEffort } from '../src/types/llm/ProviderTypes';
import { THINKING_EFFORTS } from '../src/services/llm/utils/thinkingLevels';

export interface AcpArguments {
    vault: string;
    workspace: string;
    provider: 'openai' | 'anthropic';
    model: string;
    webSearch: boolean;
    registryDir?: string;
    maxIterations?: number;
    thinkingEffort?: ThinkingEffort;
}

const VALUES = new Set(['vault', 'workspace', 'provider', 'model', 'registry-dir', 'max-iterations', 'thinking-effort']);
const SWITCHES = new Set(['help', 'web-search']);

export const ACP_USAGE = `nexus acp — expose Nexus as a local ACP provider

Usage:
  nexus acp --vault <vault> --workspace <workspace> --provider <openai|anthropic> --model <exact-id> [--web-search]

Options:
  --vault <vault>          Required explicit open Nexus vault
  --workspace <name|id>    Required existing workspace; use an ID for a stable binding
  --provider <provider>    Required direct openai or anthropic API provider
  --model <exact-id>       Required exact API model; no automatic fallback
  --web-search            Enable the provider's native web search for these sessions
  --max-iterations <1-50>  Optional model-requested tool-call allowance per turn
  --thinking-effort <effort> Enable per-turn thinking: low, medium, high, xhigh, max
  --registry-dir <path>    Optional private local session-registry directory
  --help                  Show this help without connecting to Obsidian

Configure T3: Settings → Providers → Add provider → Show more → Local ACP command.
Use the installed nexus executable and add each argument as a literal argument row.
Nexus owns the saved conversations and API credentials. Obsidian must remain running.
Nexus tools can act throughout the vault; this provider does not implement a T3
workspace filesystem sandbox or import the client's terminal/MCP servers.
Standard output is reserved for ACP JSON-RPC; diagnostics go to standard error.
`;

/** Return null unless the actual verb is ACP; flag values never become verbs. */
export function parseAcpInvocation(argv: string[]): { help: true } | { options: AcpArguments } | null {
    let verbIndex = 0;
    while (verbIndex < argv.length && argv[verbIndex].startsWith('--')) {
        const flag = argv[verbIndex].slice(2);
        if (VALUES.has(flag)) verbIndex += 2;
        else if (SWITCHES.has(flag)) verbIndex += 1;
        else return null;
    }
    if (argv[verbIndex] !== 'acp') return null;
    const tokens = [...argv.slice(0, verbIndex), ...argv.slice(verbIndex + 1)];
    if (tokens.includes('--help')) return { help: true };
    const values: Record<string, string> = {};
    let webSearch = false;
    for (let i = 0; i < tokens.length; i++) {
        const token = tokens[i];
        const flag = token.slice(2);
        if (token === '--web-search') {
            if (webSearch) throw new Error('Duplicate ACP flag --web-search.');
            webSearch = true;
            continue;
        }
        if (!token.startsWith('--') || !VALUES.has(flag)) throw new Error(`Unknown ACP argument: ${token}. Run nexus acp --help.`);
        if (values[flag] !== undefined) throw new Error(`Duplicate ACP flag --${flag}.`);
        const value = tokens[++i];
        if (!value?.trim() || value.startsWith('--')) throw new Error(`ACP --${flag} requires a value.`);
        values[flag] = value;
    }
    for (const flag of ['vault', 'workspace', 'provider', 'model']) {
        if (!values[flag]) throw new Error(`ACP requires --${flag}. Run nexus acp --help.`);
    }
    if (values.provider !== 'openai' && values.provider !== 'anthropic') throw new Error('ACP --provider must be openai or anthropic.');
    const maxIterations = values['max-iterations'] === undefined ? undefined : Number(values['max-iterations']);
    if (maxIterations !== undefined && (!Number.isInteger(maxIterations) || maxIterations < 1 || maxIterations > 50)) {
        throw new Error('ACP --max-iterations must be an integer from 1 to 50.');
    }
    const rawEffort = values['thinking-effort'];
    function isThinkingEffort(value: string): value is ThinkingEffort { return THINKING_EFFORTS.some(effort => effort === value); }
    if (rawEffort !== undefined && !isThinkingEffort(rawEffort)) throw new Error(`ACP --thinking-effort must be one of ${THINKING_EFFORTS.join(', ')}.`);
    return { options: {
        vault: values.vault, workspace: values.workspace, provider: values.provider,
        model: values.model, webSearch, registryDir: values['registry-dir'], maxIterations,
        ...(rawEffort !== undefined ? { thinkingEffort: rawEffort } : {}),
    } };
}
