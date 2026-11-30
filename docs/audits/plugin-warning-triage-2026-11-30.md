# Plugin warning review — 2026-11-30

The timer and CSS warnings are fixed. All twelve reported production dependency
packages have been updated to versions outside the current advisory ranges.
The CLI import and `umask` findings describe situations this code does not have.
Settings search remains a separate migration; the low-level MCP API is intentional.

## Source findings

| Finding | Resolution |
| --- | --- |
| `cli/vaultDiscovery.ts`: static `node:child_process` import | Valid in this standalone Node executable. `scripts/build-cli.mjs` bundles it with `platform: 'node'`; it is not imported by the plugin. The mobile reachability checker confirms it is unreachable from `src/main.ts`. Importing Obsidian's `Platform` here would break the standalone CLI. Added an explanation at the import site. |
| `ConversationStateBuilder.ts`: two `globalThis` references | Replaced with `window.setTimeout` / `window.clearTimeout`, using the same window to create and clear the timer. |
| `SettingsView.ts`: missing `getSettingDefinitions()` | Valid usability warning: settings are absent from global settings search. Do not add an empty method to silence it. Nonempty declarative definitions cause Obsidian 1.13+ to bypass `display()`, so a migration must preserve the router, provider setup, workspaces, and service lifecycle, with a fallback for the current minimum Obsidian version. No settings renderer changed in this patch. |
| Low-level `MCPSDKServer` deprecations | Keep the low-level `Server` for this advanced use. `RequestHandlerFactory` forwards raw tools/resources/prompts requests to Nexus's dynamic registry, preprocesses tool arguments, and supplies client identity. `McpServer` registration is not a drop-in replacement for that contract. Added rationale beside the server class; no warning suppression added. |
| `IPCTransportManager.ts`: deprecated `umask` | The advisory is about calling `process.umask()` without an argument. This implementation calls `process.umask(0o177)` and restores with `process.umask(priorUmask)`. Removing the restrictive mask would reopen the socket-permission window it prevents. Left behavior unchanged. |
| Two CSS `:has(.nexus-code)` selectors | Replaced with `.setting-item.nexus-code-row` selectors. All three rows that create a code preview now receive the class directly. |

Obsidian documents the renderer behavior and dual-version migration in its
[declarative settings migration guide](https://docs.obsidian.md/plugins/guides/migrate-declarative-settings).

## Dependency updates

These are the versions in the repository's npm lockfile. The repository keeps its
existing lockfile format; the temporary pnpm lockfile used for local installation
and auditing is not a deliverable.

| Package | Updated lockfile version(s) |
| --- | --- |
| `@hono/node-server` | 2.1.11 |
| `@modelcontextprotocol/sdk` | 1.32.2 |
| `@xmldom/xmldom` | 0.8.15 and 0.9.12 |
| `body-parser` | 2.4.0 |
| `fast-uri` | 3.1.9 |
| `fast-xml-parser` | 5.12.1 |
| `hono` | 4.13.23 |
| `ip-address` | 10.7.7 |
| `pdfjs-dist` | 6.5.438 |
| `proxy-addr` | 2.0.8 |
| `qs` | 6.17.1 |
| `zod` | 4.6.7 |

Direct dependency floors were raised for the SDK, XML parser, and PDF.js.
Compatible transitive updates also remove several development-tool advisories.
No forced major-version overrides were added. PDF.js required a major upgrade:
the upstream [PDF.js advisory](https://github.com/mozilla/pdf.js/security/advisories/GHSA-hq66-cqwq-w95j)
identifies 6.2.108 as the first patched release. Its legacy entry remains deferred,
and its worker URL remains pinned to the library's own version.

The SDK stays on its supported 1.x API. Upstream's
[experimental-task advisory](https://github.com/modelcontextprotocol/typescript-sdk/security/advisories/GHSA-22jm-h49p-29qw)
requires 1.32.0 or later; Nexus does not enable the shared HTTP task store that
advisory describes. Other HTTP middleware advisories likewise have limited
exposure in Nexus's IPC-only server, but their packages were updated anyway.

Production audit: zero advisories. The full lockfile audit still reports two
moderate development-only findings:

- `minimatch` 8/9/10: the published fix requires 11.0.1 or later, beyond some
  toolchain dependencies' declared ranges. Update those parent tools separately.
- `moment` 2.29.4: pinned by the locked `obsidian` 1.12.3 typings package. Updating
  to current Obsidian typings exposes unrelated minimum-version lint errors;
  handle that compatibility work separately. Obsidian supplies its own runtime
  `moment` module; this development dependency is not bundled by this change.

## Verification

- Full production build passed: schema check, ESLint, mobile import check, CLI
  type-check/bundle, plugin type-check/bundle, and connector generation.
- Mobile startup surface remains 460 modules; only `eventsource-parser` is an
  eagerly imported npm package. No Node built-in is reachable from startup.
- Focused regression run: 7 suites, 96 tests passed (CLI discovery, IPC/stdio
  lifecycle, external-agent settings, PDF/PPTX extraction, and compaction).
- Full Jest run: 580 suites and 7,236 tests passed; 21 gated suites and 125 tests
  skipped. Live-lane and schema-catalog validators passed.
- Real PDF.js 6.5.438 smoke in Obsidian's Electron renderer: generated a one-page
  fixture, extracted its expected text, and rendered a 600 × 360 PNG (12,460
  bytes) using OffscreenCanvas and print intent. The pinned CDN worker loaded;
  the loading task was destroyed afterward. This tests the new library and
  production loader without deploying or reloading the installed plugin.
- Minified plugin bundle: 5,249,621 bytes, up 78,260 bytes (about 76 KiB) from the
  existing 5,171,361-byte bundle.

This is not proof on a physical phone or a full installed-plugin reload.
