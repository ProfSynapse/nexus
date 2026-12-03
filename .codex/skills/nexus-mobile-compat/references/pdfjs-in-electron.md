# pdfjs-dist inside Obsidian/Electron

The worked example of a dependency whose constraints are shaped by the store
rules rather than by mobile alone. Read this before touching PDF ingestion or
adding any other worker-backed library.

## The bind

PDF.js treats the Electron renderer as a browser and refuses to work without a
configured `workerSrc`. The obvious fixes are both closed:

- **Bundle the worker into `main.js`** — it is a separate script the library
  loads by URL at runtime, not a module it imports.
- **Ship the worker as a release asset** — Obsidian community releases may carry
  only `main.js`, `manifest.json` and `styles.css`.

Use Obsidian's public `loadPdfJs()` API. It returns the engine paired with the
worker already installed by Obsidian, without bundling a second engine or adding
a worker download. The Nexus wrapper memoizes successful loads and clears a
failed promise so a later request can retry.

## The rule

Always load PDF.js through `loadPdfJs()` in
`src/agents/ingestManager/tools/services/PdfJsLoader.ts`. That wrapper delegates
to Obsidian's loader. A type-only `pdfjs-dist` import is acceptable; a runtime
import puts the entire engine back into the single plugin bundle.

Do not import a second engine or overwrite the host's `workerSrc`: its engine
and worker versions must stay paired. Calling the wrapper only when PDF work is
requested keeps the engine off the startup path. Verify text extraction and
page rendering against the real host API; mocks cannot prove that compatibility.

## The generalization

When a library wants a sibling file at runtime — a worker, a wasm binary, an
asset — the three-file release limit decides the design before mobile does. First check whether Obsidian already supplies a suitable engine and assets.
Otherwise consider a pinned remote URL or an inlined data URL, within the plugin
store's rules. Pick deliberately and write down which, because the next person will
otherwise "fix" it by adding a release asset that the store rejects.
