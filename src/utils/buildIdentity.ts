export interface BuildIdentity {
  commit: string | null;
  dirty: boolean | null;
  state: 'clean' | 'dirty' | 'unknown';
}

// Replaced by esbuild with build-time Git metadata. No Node dependency or
// runtime Git/file access; unbundled tests and source archives stay explicit.
declare const __NEXUS_BUILD_IDENTITY__: Pick<BuildIdentity, 'commit' | 'dirty'>;

export function parseBuildIdentity(value: unknown): BuildIdentity {
  if (!value || typeof value !== 'object') return { commit: null, dirty: null, state: 'unknown' };
  const raw = value as Record<string, unknown>;
  const commit = typeof raw.commit === 'string' && /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(raw.commit) ? raw.commit : null;
  const dirty = typeof raw.dirty === 'boolean' ? raw.dirty : null;
  return { commit, dirty, state: commit === null || dirty === null ? 'unknown' : dirty ? 'dirty' : 'clean' };
}

export const NEXUS_BUILD_RESOURCE_URI = 'nexus://build';

export function formatBuildIdentity(identity: BuildIdentity): string {
  return `source commit: ${identity.commit ?? 'UNKNOWN'}; working tree: ${identity.state.toUpperCase()}`;
}

export function getBuildIdentity(): Readonly<BuildIdentity> {
  return parseBuildIdentity(typeof __NEXUS_BUILD_IDENTITY__ === 'undefined' ? undefined : __NEXUS_BUILD_IDENTITY__);
}
