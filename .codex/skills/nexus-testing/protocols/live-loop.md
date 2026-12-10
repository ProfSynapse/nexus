# Protocol: the in-app loop (Obsidian CLI)

Context: this is the only procedure in the repo that answers "does this actually
work in Obsidian?" Jest cannot: it runs the plugin's code against
`tests/mocks/obsidian/`, never against a loaded plugin in a real vault. Whole
classes of defect live only past that line — a plugin that fails to initialise
on an installed build, a value that flowed through every layer and never
painted, a view that read its data source before hydration finished.

**Status: run end to end.** First executed 2026-08-14 against Obsidian 1.13.7,
headless in a Linux container (`headless-obsidian.md`), where it immediately
surfaced a cold-start ordering bug no Jest lane could see. Corrections to these
command shapes go in `../refinement-log.md` — several already have.

## The packaged form: `npm run verify:obsidian`

Steps 2, 3, 6 and 8's first exit condition are automated in
`<repo>/scripts/verify-in-obsidian.mjs`: build → `plugin:reload` →
`dev:errors` (fails if non-empty) → `dev:screenshot` into `test-artifacts/`.

```bash
npm run verify:obsidian -- --vault <name>              # full loop
npm run verify:obsidian -- --vault <name> --skip-build # reuse the bundle on disk
```

When using pnpm, pass script flags directly: `pnpm run verify:obsidian
--vault <name> --skip-build --require-obsidian`. A standalone `--` is forwarded by
pnpm and the verifier rejects it as an unknown argument.

Use it as the outer gate — the release protocol does — and use this protocol
for everything it deliberately does not do: driving the change (step 5),
escalating past a reload (step 4), and diagnosing what `dev:errors` reported.

It exits 0 both when it verified and when Obsidian is unavailable, so **read its
last line, not just its exit code**: `VERIFIED in the running app` versus
`SKIPPED — …`. Pass `--require-obsidian` on a machine that is supposed to have
Obsidian (the headless container) to turn a skip into a failure.

## Preconditions

- Obsidian **≥ 1.12.4** (the CLI is generally available from that version) on
  PATH. The binary is `obsidian` on some installs and `obsidian-cli` on others —
  check both before concluding it is missing. Desktop only.
- The `nexus` command, if you intend to drive tools from the shell. It is
  installed from the plugin's own settings: Get started → External agents →
  Local CLI.
- The plugin id is `nexus` — confirm against manifest.json rather than trusting
  this line.
- A test vault. **Do not hardcode a vault name anywhere.** One is available; ask
  for its name at run time or use the default described in step 1.

## Steps

1. **Target a vault, and know which default you are getting.** The two CLIs
   resolve vaults differently and mixing them up is the first thing that will
   bite you:

   | CLI | Syntax | Default when omitted |
   |---|---|---|
   | `obsidian` | `vault=<name>` | the most recently focused vault |
   | `nexus` | `--vault <name>` | `$NEXUS_VAULT`, else the single open vault |

   Because `obsidian`'s default follows window focus, an unattended run MUST
   pass `vault=<name>` explicitly. Immediately verify the target with
   `obsidian vault=<name> vault info=name` before any write. On a multi-window
   macOS install the CLI has been observed silently ignoring a spaced vault name
   and continuing against the focused renderer; a successful command is not
   proof that targeting worked. If the reported name is wrong, stop rather than
   running diagnostics or mutations against the fallback vault. Confine every
   write to one scratch folder in the verified vault and touch nothing else.

   **On Linux 1.13.7, `vault=` is not validated at all, and there is no fallback
   warning to catch it.** `obsidian-cli eval vault=nope-not-a-vault
   code="1+1"` returned `=> 2`, evaluated against the single open vault: a
   nonexistent vault name was silently accepted rather than rejected. Since the
   CLI's own vault-info command cannot be trusted to expose this, the only safe
   check is in-band: assert `app.vault.getName()` at the start of every session
   and throw if it is not the vault you expect, before anything else runs.

   **Put `vault=` before the command, and give the CLI a terminal.** On Linux
   1.14.4 with four vaults open, `obsidian sync:status vault=Synaptic-Labs`
   silently reported the *focused* vault; `obsidian vault=Synaptic-Labs
   sync:status` reported the named one. The same CLI also printed nothing at
   all when stdout was not a TTY, and `version` alone still worked, which reads
   like "no data". From an agent shell, wrap each call:
   `script -qec "obsidian vault=<name> <command>" /dev/null`. Neither fact
   replaces the in-band `getName()` assertion below.

   On Linux Obsidian 1.15.1, a vault-first `eval` can report
   "Command eval not found" until the target vault has a debugger attached.
   Run vault-first `dev:debug on`, then recheck with a vault-first `eval`
   that returns `app.vault.getName()`. A command-first invocation can reach
   the focused vault even when it includes a different vault name.
   Settings may live in a separate native window. Its
   `containerEl.ownerDocument.defaultView.electronWindow.capturePage()` can
   capture that window when `dev:screenshot` captures only the main vault.

   That assertion has its own trap: the value `getName()` returns is the vault's
   directory basename (`test-vault`), not the key Obsidian stores it under in
   `obsidian.json` (`testvault0001` in `headless-obsidian.md` step 3). Asserting
   against the wrong one of the two reads exactly like a targeting failure.

2. **Build before you reload.** Reload only after a build that succeeded in the
   same run, or you will spend the loop diagnosing the previous bundle.

   ```bash
   npm run dev      # fast esbuild pass, for iterating
   npm run build    # lint → CLI → tsc → esbuild → connector; what actually ships
   ```

   Use `npm run build` for the run you intend to trust.

3. **Reload the plugin.**

   ```bash
   obsidian vault=<name> plugin:reload id=nexus
   ```

   The app must be running; this command launches it if it is not.

   When staging a different manifest version, refresh Obsidian's cached
   manifest before reloading: a fresh code instance can otherwise still report
   the previous version. On desktop, the verified targeted `eval` is
   `app.plugins.loadManifest(app.plugins.manifests.nexus.dir)`. Verify both the
   loaded version and the changed behavior afterward. For a manual lifecycle
   reload, await the old instance's shutdown before enabling the new one. Let
   background registration settle and inspect `getServiceIfReady()` rather
   than forcing an external-job factory before its agent is registered.

4. **Escalate when a reload is not enough.** `plugin:reload` re-runs the
   plugin's load path. It does not reset anything that outlives the plugin
   instance — persisted state on disk, the SQLite cache, leaf views Obsidian
   already has open, or a stale bundle Electron is still holding. Climb only as
   far as the symptom requires:

   1. `obsidian vault=<name> plugin:reload id=nexus` — code changes.
   2. Disable then enable the plugin, which runs the full unload path:
      ```bash
      obsidian vault=<name> plugin:disable id=nexus
      obsidian vault=<name> plugin:enable id=nexus
      ```
   3. Quit and relaunch Obsidian — for anything involving startup ordering,
      workspace layout, or a view that is wrong from the first paint.
   4. Reset Nexus's persisted state — cache rebuild, event-store recovery. That
      procedure belongs to the `nexus-storage` skill; follow it there rather
      than deleting files by hand.

   A defect that survives level 1 but not level 3 is a lifecycle bug, and that
   is information — record which level cleared it.

5. **Drive Nexus to exercise the change.** Two handles, and the choice matters:

   - **The `nexus` CLI** for anything reachable through the tool surface.
     Context flags go before `--`, the agent command after it. This is the shape
     `tests/debug/search-ranking-live-smoke.test.ts` builds, so copy it rather
     than inventing one:

     ```bash
     nexus --vault <name> use \
       --memory "Verifying <the change> in a live vault." \
       --goal "<what this run must show>" \
       -- <agent> <command> --<flag> <value>
     ```

     It prints JSON on stdout; `success` must be `true`. The payload contract is
     the `nexus-agents` skill's territory.

   - **`obsidian eval`** for what has no tool surface — rendered state, view
     internals, plugin singletons:

     ```bash
     obsidian vault=<name> eval code="app.plugins.plugins.nexus.<...>"
     ```

     The macOS 1.12.7 CLI does not support top-level `await` (`await is not
     defined`), but it does wait for a Promise returned by the expression. Use a
     Promise chain when the service call is asynchronous:

     ```bash
     obsidian vault=<name> eval code="app.plugins.plugins.nexus.getService('agentManager').then(x => JSON.stringify(x !== null))"
     ```

     On macOS 1.14.4, a returned Promise can instead produce no CLI result.
     Launch the async operation into a uniquely named `window` status object,
     catch rejection into that object, return a synchronous acknowledgement,
     and poll it with separate synchronous `eval` calls and a deadline. An
     empty result is not success. Immediately after plugin reload, even a
     synchronous read may briefly return nothing while the renderer/services
     initialize. Use a bounded, read-only in-band readiness probe before sending
     mutations. For persisted-state checks, also wait for the hybrid storage
     adapter's `isQueryReady()`: a constructed job service can still be waiting
     on startup replay. Give bootstrap its own deadline and progress reporting,
     rather than charging that wait against an unrelated operation's timeout.
     Do not blindly retry a mutating expression whose acknowledgement
     was lost: it may already have executed.

     A multi-line script does not survive shell quoting into `code=`. On
     desktop, keep it in a file outside the vault and run
     `eval code="window.eval(require('fs').readFileSync('/tmp/x.js','utf8'))"`;
     the script sets its `window` status object as above.

     Settings can live in a separate native window. In that case `document`
     and `dev:screenshot` target the main vault window even while the settings
     UI is open. Inspect the setting tab's `containerEl` for DOM assertions or
     use native app automation for the settings window.

     `eval` runs arbitrary JS against a live vault. Never point it at a vault
     whose contents matter, and confine writes to the scratch folder from
     step 1.

     **`eval`'s stdout is not just the result.** The CLI interleaves captured
     renderer console output with its own `=> ` line, so parse the *last* line
     matching `^=> `, never stdout as a whole. A naive `${raw#=> }` strip broke
     in practice on a stray `Heap resize call` warning that landed before the
     real result.

     **The CLI also reinstalls its own console hook on every `eval`
     connection**, silently displacing any console wrapper an earlier `eval`
     installed. A plain `console.error = wrapper` assignment can capture 1 line
     out of roughly 50,000 once a later `eval` connects and reinstalls its own
     hook underneath it, which looks exactly like "the plugin logged nothing"
     and is a very expensive false diagnosis. What holds: redefine
     `error`/`warn`/`log` as accessors whose getter always returns your
     capturing wrapper and whose setter records the assigned value as the new
     downstream, restoring the previous downstream when the wrapper itself is
     the value being reassigned. This is the same save-and-restore shape
     `SQLiteCacheManager.initialize` and `SQLitePersistenceService.saveDatabase`
     already use around `console.warn`/`console.log`: same problem, same fix.

   **Testing provider setups without writing keys to disk.** `plugin.settings.adoptSettings(next)`
   is the path a synced settings file takes, so it fires the real change events
   without saving. Read the keys from outside the vault, then compare `data.json`
   afterward. Two traps: it compares against current settings, and `AppManager`
   shares its config object with `settings.apps`, so an app you just installed
   looks unchanged and no event fires unless you first set `settings.apps` to its
   earlier value. The app manager comes from
   `getService('agentRegistrationService').getAppManager()`; there is no
   `appManager` service.

   Dry-run a paid or keyed script with a fake key first. A 401 from every call
   proves the setup reached the provider, for free. Delete a supplied key only
   after the real run has finished, not when the script stops.

   A vault with its own sync script may belong to another worktree. Back up its
   plugin folder before deploying, and restore it when done.

6. **Observe. Assert on logs and DOM; screenshots are for humans.**

   ```bash
   obsidian vault=<name> dev:debug on                     # enable console capture
   obsidian vault=<name> dev:console clear                # clear before the reload under test
   obsidian vault=<name> dev:errors                       # errors since load
   obsidian vault=<name> dev:console level=error          # console output
   obsidian vault=<name> dev:dom selector="<css>" text    # rendered state
   obsidian vault=<name> dev:screenshot path=test-artifacts/<name>.png
   ```

   Enable and clear console capture before the reload you intend to judge, or
   `dev:console` includes stale failures from earlier runs. Treat unparseable CLI
   output as **unknown**, never as pass. A screenshot is an artifact to show
   someone, not an assertion — diffing them buys flakiness.

7. **Loop.** While *any* exit condition in step 8 is unmet:

   diagnose from `dev:errors` and `dev:console` → fix the source → rebuild
   (step 2) → reload at the lowest level that reproduces (step 4) → re-drive
   (step 5) → re-observe (step 6).

   Change one thing per pass. If two passes in a row produce the same error
   text, the fix is not landing — suspect a stale bundle and go up one
   escalation level before continuing to edit.

8. **Exit condition — all four, or you are not done:**
   - `dev:errors` is empty after a reload.
   - `dev:console level=error` shows nothing attributable to the change.
   - The driving command from step 5 returned the result the change promises
     (`success: true`, or the `dev:dom` text you expected).
   - The result survives one clean re-run from step 3 — proving you fixed the
     defect, not the process state.

9. **Bank it.** A manual loop is worth running once and worth encoding forever.
   Turn whatever you just proved into a gated live lane via
   `run-gated-lanes.md`, and record in `../refinement-log.md` which command
   shapes above turned out to be wrong.

## What this loop does NOT cover

Mobile crashes. `dev:mobile on` emulates the mobile *environment* —
`Platform.isMobile`, touch, layout — but does not remove Node built-ins from
Electron. The failure CLAUDE.md warns about, a top-level `import … from 'fs'`
killing plugin init on a phone, still resolves fine under emulation and will not
reproduce. A clean `dev:mobile` run is not evidence of mobile safety; that is
the `nexus-mobile-compat` skill's job.

## Next

Encode the result at `run-gated-lanes.md`. When the loop is finished and banked,
end the session at `self-refine.md`.

### Settings screenshots in separate windows

Obsidian can open Settings in its own window. A successful `dev:screenshot` then
captures the main vault window while the settings controls live elsewhere.
Inspect the image before treating it as evidence. Enumerate Electron windows
from a vault-asserted diagnostic and capture the window whose title identifies
the intended test vault and Settings; never select an arbitrary window index.
Verify the captured image shows the candidate version and intended settings tab.
