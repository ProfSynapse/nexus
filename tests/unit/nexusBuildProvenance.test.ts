import { ResourceReadStrategy } from '../../src/handlers/strategies/ResourceReadStrategy';
import type { IRequestHandlerDependencies } from '../../src/handlers/interfaces/IRequestHandlerServices';
import * as identity from '../../src/utils/buildIdentity';
import { parsePluginBuildSnapshot, formatPluginBuildSnapshot, NEXUS_BUILD_RESOURCE_URI } from '../../cli/version';
import { parseOuterArgs, VERBS } from '../../cli/commandLine';
import { correctVideoJobSummary } from '../../src/services/video/VideoJobSummary';

afterEach(() => jest.restoreAllMocks());

test('plain version reads the selected plugin resource, including explicit clean, dirty and unknown labels', async () => {
  const fileRead = jest.fn();
  const dependencies = { resourceReadService: { readResource: fileRead } } as unknown as IRequestHandlerDependencies;
  const strategy = new ResourceReadStrategy(dependencies, {} as never, { vaultName: 'Rose N Thorn' });
  for (const raw of [{ commit: 'a'.repeat(40), dirty: false }, { commit: 'b'.repeat(40), dirty: true }, { commit: null, dirty: null }]) {
    const build = identity.parseBuildIdentity(raw);
    jest.spyOn(identity, 'getBuildIdentity').mockReturnValue(build);
    const reply = await strategy.handle({ method: 'resources/read', params: { uri: NEXUS_BUILD_RESOURCE_URI } });
    const parsed = parsePluginBuildSnapshot(reply);
    expect(parsed).toEqual({ vault: 'Rose N Thorn', pluginBuild: build });
    const text = formatPluginBuildSnapshot(parsed);
    expect(text).toContain(raw.commit ?? 'UNKNOWN'); expect(text).toContain(build.state.toUpperCase());
  }
  expect(fileRead).not.toHaveBeenCalled(); // No vault notes, media or provider lookup.
  expect(VERBS).toContain('version');
  expect(parseOuterArgs(['--version', '--vault', 'Rose N Thorn']).flags).toEqual({ version: true, vault: 'Rose N Thorn' });
});

test('legacy jobs remain unknown instead of acquiring the current checking build', () => {
  jest.spyOn(identity, 'getBuildIdentity').mockReturnValue({ commit: 'c'.repeat(40), dirty: false, state: 'clean' });
  expect(correctVideoJobSummary({}).pluginBuild).toEqual({ commit: null, dirty: null, state: 'unknown' });
  expect(() => parsePluginBuildSnapshot({ contents: [] })).toThrow(/UNKNOWN/);
  expect(identity.parseBuildIdentity({ commit: 'bad', dirty: false, state: 'clean' }).state).toBe('unknown');
});
