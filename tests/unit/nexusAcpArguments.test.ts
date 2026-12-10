import { parseAcpInvocation } from '../../cli/acpArguments';

describe('Nexus ACP invocation', () => {
    const flags = ['--vault', 'practice', '--workspace', 'Agent Operations', '--provider', 'anthropic', '--model', 'exact-model'];

    it('requires an explicit route and accepts literal workspace/model values', () => {
        expect(parseAcpInvocation(['acp', ...flags, '--web-search', '--max-iterations', '5'])).toEqual({ options: {
            vault: 'practice', workspace: 'Agent Operations', provider: 'anthropic', model: 'exact-model',
            webSearch: true, maxIterations: 5, registryDir: undefined,
        } });
        expect(() => parseAcpInvocation(['acp', ...flags.slice(0, -2)])).toThrow('requires --model');
        expect(() => parseAcpInvocation(['acp', ...flags, '--max-iterations', '51'])).toThrow('1 to 50');
    });

    it('does not mistake normal CLI command data or flag values for the ACP verb', () => {
        expect(parseAcpInvocation(['use', '--memory', 'acp', '--goal', 'test', '--', 'content', 'write'])).toBeNull();
        expect(parseAcpInvocation(['--vault', 'acp', 'tools'])).toBeNull();
        expect(parseAcpInvocation(['--vault', 'practice', 'acp', ...flags.slice(2)])).toMatchObject({ options: { vault: 'practice' } });
    });

    it('offers offline help and rejects typo, duplicate and unsupported flags', () => {
        expect(parseAcpInvocation(['acp', '--help'])).toEqual({ help: true });
        expect(() => parseAcpInvocation(['acp', ...flags, '--web-seach'])).toThrow('Unknown ACP');
        expect(() => parseAcpInvocation(['acp', ...flags, '--vault', 'other'])).toThrow('Duplicate');
        expect(() => parseAcpInvocation(['acp', ...flags, '--model'])).toThrow('Duplicate');
        expect(() => parseAcpInvocation(['acp', ...flags, 'extra'])).toThrow('Unknown ACP');
    });
});
