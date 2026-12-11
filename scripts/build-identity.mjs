import { execFileSync } from 'node:child_process';
import { realpathSync } from 'node:fs';

/** Build-time only. Do not import Node/Git into the mobile plugin runtime. */
export function readBuildIdentity(cwd = process.cwd()) {
  try {
    const git = args => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    // An unpacked source archive inside some other repository is not that
    // ancestor's source commit, even if Git describes the ancestor as clean.
    if (realpathSync(cwd) !== realpathSync(git(['rev-parse', '--show-toplevel']))) throw new Error('Not the source repository root');
    const commit = git(['rev-parse', 'HEAD']);
    if (!/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(commit)) throw new Error('Invalid Git commit');
    const dirty = git(['status', '--porcelain', '--untracked-files=normal']).length > 0;
    return { commit, dirty };
  } catch {
    return { commit: null, dirty: null };
  }
}

export function describeBuildIdentity(identity) {
  return `Nexus source commit: ${identity.commit ?? 'UNKNOWN'}; working tree: ${identity.dirty === null ? 'UNKNOWN' : identity.dirty ? 'DIRTY' : 'clean'}`;
}
