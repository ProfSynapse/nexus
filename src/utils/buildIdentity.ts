export interface BuildIdentity {
  commit: string | null;
  dirty: boolean | null;
}

// Replaced by esbuild with build-time Git metadata. No Node dependency or
// runtime Git/file access; unbundled tests and source archives stay explicit.
declare const __NEXUS_BUILD_IDENTITY__: BuildIdentity;

export function getBuildIdentity(): Readonly<BuildIdentity> {
  return typeof __NEXUS_BUILD_IDENTITY__ === 'undefined'
    ? { commit: null, dirty: null }
    : { ...__NEXUS_BUILD_IDENTITY__ };
}
