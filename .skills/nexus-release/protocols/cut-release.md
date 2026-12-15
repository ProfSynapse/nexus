# Protocol: cut-release

Context: the end-to-end procedure for shipping a Nexus version. The tag is the
only thing you publish; `<repo>/.github/workflows/release.yml` does the rest from
the tagged commit. Read `../references/release-machinery.md` if any step's
reasoning is unclear — this protocol states what to do, that reference states why.

## Mission
Produce a correct commit on `main` and a bare `X.Y.Z` tag on it, such that the
release workflow runs green and publishes the plugin plus schema assets with
attestation.

## Steps

### 1. Establish the starting state
Release only from `main`. Confirm, and stop if any of these is not true:

```bash
git branch --show-current      # must be main
git pull --ff-only origin main # must succeed
git status --porcelain         # must be empty, or only changes you intend to ship
```

Do not release from a feature branch, and do not carry unrelated working-tree
changes into the version commit.

### 2. Decide the bump
Ask the user if they did not say. Patch for fixes and small improvements, minor
for new non-breaking features, major for breaking changes. Do not infer the level
from the commit count.

### 3. Bring user-facing docs in line
Run `doc-review.md`, then return here. A release that ships a feature nobody
documented is the most common defect this protocol prevents, and reading prose
does not catch renamed tools — that protocol ends in a mechanical check.

### 4. Write or verify the changelog entry
`<repo>/docs/changelog.md` needs an entry for the new version before the tag.
Conventions and voice: `../references/changelog-format.md`. If the entry already
exists, verify it against what actually merged rather than assuming.

### 5. Bump the version with the repo's own machinery
```bash
npm version <patch|minor|major> --no-git-tag-version
```
This bumps `package.json` and `package-lock.json`, then runs the repo's `version`
lifecycle script (`version-bump.mjs`), which writes the new version into
`manifest.json` and appends the `version -> minAppVersion` entry to
`versions.json`, then regenerates the release's CLI and MCP schema catalogs.

Expect `manifest.json` to come back reindented from tabs to two spaces — the
bump script rewrites it that way. The whole-file diff is cosmetic and harmless;
do not hand-revert it, or the next bump churns it again.

- `--no-git-tag-version` is REQUIRED. Without it npm creates its own tag, and
  npm's default `tag-version-prefix` is `v` — a `v5.9.1` tag does not match the
  workflow's tag filter and the release silently never runs.
- Do NOT hand-edit `manifest.json` or `versions.json`. Hand-editing is how the
  lockfile version drifted from `package.json` in this repo, and how a
  `versions.json` entry gets forgotten — which the workflow guard rejects.
- If the machine policy requires pnpm, use its version command with
  `--no-git-tag-version` (and `--no-git-checks` for reviewed documentation
  changes). Verify that the repository version lifecycle ran. In pnpm 12,
  this updates the manifest and catalogs but leaves the npm lockfile's root
  versions unchanged: align only `package-lock.json`'s top-level `version`
  and `packages[""].version`, and inspect the diff for dependency drift.
  Temporary pnpm lock/workspace files used to install from the npm lockfile
  are local tooling, not a package-manager migration. Record the installation
  method and any difference from the release workflow's Node/npm environment.
  Confirm transitive build imports resolve before building: `node -e "require.resolve('globals'); require.resolve('tslib')"`. An existing isolated pnpm install can remain isolated after requesting hoisting; missing `globals` breaks ESLint and missing `tslib` breaks TypeScript. Expose the already-locked packages locally or recreate the hoisted layout; do not add or upgrade dependencies solely to repair local module visibility.
- Only raise `minAppVersion` in `manifest.json` if the release genuinely requires
  a newer Obsidian. Bump it *before* this step so the new `versions.json` entry
  picks up the right value.
- If the lifecycle script fails, inspect the version files before retrying:
  npm may already have changed them. Resolve the failure, then rerun the exact
  intended version with `npm version X.Y.Z --no-git-tag-version --allow-same-version`
  rather than applying `patch` or `minor` again.

### 6. Rebuild
```bash
npm ci
npm run build
```
`npm ci` first, because the workflow runs `npm ci` — a local `node_modules` that
has drifted from `package-lock.json` can build green here and still fail on the
tagged commit (it broke the 5.16.0 tag). `npm run build` is then the same command
the workflow runs, so it is your CI parity check — and
it is what refreshes the generated sources. It lints, builds the CLI, regenerates
`src/utils/cliAssets.ts`, type-checks, bundles, compiles the connector and
regenerates `src/utils/connectorContent.ts`. A failure here is a failure that
would otherwise take down the release *after* the tag exists.

CI pins an exact Node version, which may not be the one you have locally:

```bash
grep -A4 'setup-node' .github/workflows/release.yml
```

If yours differs, treat a green local build as necessary but not sufficient.

The production build must pass `npm run size:check`. The shared policy in
`<repo>/scripts/release-size-budget.json` limits each plugin asset to **5,000,000
raw bytes** for Obsidian Sync compatibility. Gzip size is irrelevant. The hosted
release workflow repeats this check before creating a release, and the readiness
script rejects missing, empty, or oversized built assets. Do not raise the limit
to make a release pass; reduce the bundle first.

Run `npm run test:release-size` when changing the budget or its enforcement.

When machine policy requires pnpm, import the committed npm lockfile into a
temporary pnpm lockfile and use a temporary workspace with `nodeLinker: hoisted`.
Strict pnpm isolation cannot resolve npm-hoisted transitive imports such as the
ESLint config's `globals`. Approve only the install scripts already declared by
the repo. Keep these temporary files out of the release commit; do not reuse a
different checkout's installed dependencies as proof of a locked build.

### 7. Stage everything the build regenerated
```bash
git status
```
`git status` is the authority — stage what it lists, do not work from a
memorised file list. The one that changes what ships is
`src/utils/connectorContent.ts`: it is regenerated *after* the bundle is built,
so the bundle embeds whatever was committed. Leave it stale and the release ships
the previous connector. See `../references/release-machinery.md` for why
`src/utils/cliAssets.ts` behaves differently.

### 8. Run the tests that gate the release
The release workflow runs the size-budget regression tests. It does not run
Jest, so run the application tests before publishing a tag.

```bash
npx jest tests/unit/shippedGuidanceCommands.test.ts   # always
npm test                                              # for anything non-trivial
```

Use a current Node LTS for Jest, separately from the older Node pinned by the
release build. The full suite uses global `WebSocket` and `node:sqlite`
`DatabaseSync`, which the build runtime may not provide. If you switched PATH
for step 6, switch back for the test command. Keep the production build on the
workflow's pinned version; a test-runtime mismatch is not a plugin failure.
The testing skill's [lane guide](../../nexus-testing/references/lanes.md) documents the runtime probes.

For features that promise saved, continuable content, also reopen it through
the normal user navigation and verify the continuation controls and restored
model selection. Opening a conversation directly through an internal service
proves storage, but can conceal a missing path in the UI.

Then verify the built artifact **in a running Obsidian**, which no Jest lane can
do — every lane resolves `obsidian` to a hand-written mock, so a green suite says
nothing about whether the plugin still loads in the app:

```bash
NEXUS_OBSIDIAN_CLI=obsidian-cli npm run verify:obsidian -- --skip-build --vault <your test vault>
```

With pnpm, use `pnpm run verify:obsidian --skip-build --vault <your test vault>`.
Do not forward npm's standalone `--`: pnpm 12 passes it to this script, which
rejects it as an unknown option.

Set `NEXUS_OBSIDIAN_CLI=obsidian-cli` on macOS. The script probes `obsidian`
first, and on a case-insensitive filesystem that name resolves to the Electron
GUI binary, which half-answers and intermittently returns empty output — a
false `SKIPPED` or a hang, not a verification.

On Windows, also look for `Obsidian.com` beside `Obsidian.exe` when the CLI is
missing from PATH. Run its `help` command first: if it reports that the CLI is
disabled, enable **Settings → General → Advanced → Command line interface**.
Point `NEXUS_OBSIDIAN_CLI` at the `.com` binary. A verified example for this
script's Windows shell wrapper is `C:/PROGRA~1/Obsidian/Obsidian.com`; check that
the short path exists on the current machine rather than assuming it does.

`--skip-build` reuses the bundle step 6 just produced. It reloads the plugin,
fails on a non-empty `dev:errors`, and drops a screenshot in `test-artifacts/`.

Read its last line before moving on. It exits **0 in two different situations**,
and they are not the same result:

| Output | Meaning |
|---|---|
| `VERIFIED in the running app` | the plugin loaded and `dev:errors` was clean |
| `SKIPPED — …` | no Obsidian here (or too old, or not running). **Nothing was verified.** |

A `SKIPPED` is not a blocker — releasing from a machine without Obsidian is
still fine, which is why this step cannot fail for you — but it does mean this
class of defect is unguarded for that release, and a startup defect is exactly
what has shipped past a green suite before. If you have Obsidian, make it say
VERIFIED.

The vault it reloads is whatever build is installed in that vault's plugin
folder — Obsidian identifies the plugin by the manifest id `nexus`, not by the
folder name. When this checkout sits inside the vault's `.obsidian/plugins/`
(the usual dev layout: `Code/.obsidian/plugins/claudesidian-mcp`, vault `Code`),
step 6 wrote `main.js` in place and there is nothing to deploy; confirm with
`ls <vault>/.obsidian/plugins/*/manifest.json`. Otherwise, copy the bundle in
first or you have verified an older bundle — `npm run deploy` is a
Windows-only PowerShell script and does not help on macOS.

After copying a candidate into a vault, compare its bundle hash and installed
manifest with the build, then inspect the **running** plugin's manifest version
using an in-band vault assertion. On macOS Obsidian 1.14.4, the CLI reported
`Reloaded: nexus` while the running instance still reported the previous version.
A vault-asserted plugin-manager disable, manifest refresh from the installed
folder, and enable loaded the candidate. Recheck readiness and fresh errors after
that operation; a successful CLI acknowledgement alone does not prove replacement.

When a Linux CLI wrapper supplies a terminal, get the installed version with
`obsidian version` and pass that measured value as `NEXUS_OBSIDIAN_VERSION`
to the verifier. Its fallback `--version` probe can leave a launched GUI client
after the probe times out. Keep the wrapper vault-first for every app command.

When refreshing an `app.plugins.manifests` entry from the installed manifest,
preserve its runtime `dir` field. The JSON file does not contain that directory;
replacing the entry with raw JSON caused `Failed to enable: nexus` on Linux
Obsidian 1.15.1. Restoring the verified plugin directory before enabling fixed it.

### 9. Commit and push
```bash
git add <the files from step 7>
git commit -m "chore: bump version to X.Y.Z"
git push origin main
```
The build outputs themselves (`main.js`, `connector.js`, `nexus-cli.js`, the
WASM binary) are gitignored and are never committed — CI rebuilds them. What you
are committing is the version bump, the docs and the generated `src/utils/`
sources. Confirm the push landed before tagging. The workflow builds the tagged commit
from the remote; a tag on an unpushed commit cannot be resolved.

### 10. Run the readiness check — it MUST exit clean
Repeat the media gates from `doc-review.md` against the actual previous release
tag after committing the final source/docs changes:

```bash
python3 scripts/media.py check
python3 scripts/media.py review --base <previous-release-tag> --head HEAD
```

Resolve every pending visual review before tagging. Review new feature coverage
manually as well; dependency matches alone cannot find missing demonstrations.

```bash
python3 .claude/skills/nexus-release/scripts/check_release_ready.py --tag X.Y.Z
```
Errors reproduce the workflow's own guard: a non-zero exit here is the workflow
failing, minutes earlier and for free. Warnings are drift the workflow tolerates
(lockfile version, `minAppVersion` mismatch, missing changelog entry) — read them
and decide, do not skip them.

### 11. Tag and push the tag
```bash
git tag X.Y.Z
git push origin X.Y.Z
```
Bare `X.Y.Z`. No `v`, no suffix. The workflow's tag filter matches nothing else,
and a non-matching tag produces no error anywhere — just silence.

### 12. Verify the published release
Watch the run, then check the release page:

```bash
gh run watch --exit-status   # or: gh run list --workflow=release.yml
gh release view X.Y.Z
```

Confirm: the release name is exactly `X.Y.Z` (the workflow sets it from the tag —
never rename it); assets are `main.js`, `manifest.json`, `styles.css`,
`cli-tools.json`, and `mcp-tools.json` (still no `connector.js`); notes were
auto-generated; the attestation step succeeded.

Anything wrong → `recover.md`.

## Guidelines
- Pattern: everything that must be in the release goes in *before* step 11. The
  tag is a snapshot, not a pointer that follows `main`.
- Pattern: prefer the repo's own scripts over hand edits. They exist, they are
  current, and they touch every file a hand edit forgets.
- Anti-pattern: `npm version` without `--no-git-tag-version`, then wondering why
  no workflow ran.
- Anti-pattern: building the assets locally and uploading them to a
  hand-made release. That skips provenance attestation and is not recoverable
  by editing the release afterwards.
- Anti-pattern: treating a green `npm run build` as proof the suite passes. The
  build does not run Jest and neither does the workflow.
- Anti-pattern: reading only the exit code of `npm run verify:obsidian`. It exits
  0 both when it verified the app and when it found no Obsidian to verify
  against; only the last line distinguishes them.

## Next
Release verified → `self-refine.md`. Release broken → `recover.md`.
