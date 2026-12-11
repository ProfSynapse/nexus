import { formatBuildIdentity, NEXUS_BUILD_RESOURCE_URI, parseBuildIdentity } from '../src/utils/buildIdentity';
import type { BuildIdentity } from '../src/utils/buildIdentity';

export { NEXUS_BUILD_RESOURCE_URI };

export function parsePluginBuildSnapshot(result: unknown): { vault: string | null; pluginBuild: BuildIdentity } {
  const response = result as { contents?: Array<{ uri?: string; text?: string }> } | null;
  const text = response?.contents?.find(c => c.uri === NEXUS_BUILD_RESOURCE_URI)?.text;
  if (typeof text !== 'string') throw new Error('Plugin build UNKNOWN: this plugin did not return build metadata.');
  const value: unknown = JSON.parse(text);
  if (!value || typeof value !== 'object' || !('pluginBuild' in value)) throw new Error('Plugin build UNKNOWN: this plugin does not expose build metadata.');
  const raw = value as Record<string, unknown>;
  return { vault: typeof raw.vault === 'string' ? raw.vault : null, pluginBuild: parseBuildIdentity(raw.pluginBuild) };
}

export function formatPluginBuildSnapshot(snapshot: ReturnType<typeof parsePluginBuildSnapshot>): string {
  return `Nexus plugin (${snapshot.vault ?? 'vault UNKNOWN'}): ${formatBuildIdentity(snapshot.pluginBuild)}\n`;
}
