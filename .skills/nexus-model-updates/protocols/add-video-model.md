# Protocol: add-video-model

Context: video generation models are in neither `<Provider>Models.ts` nor
an image adapter. One static array, `VIDEO_MODELS` in
`src/services/llm/types/VideoTypes.ts`, holds them. It decides what the video
settings offer and what `generateVideo` accepts. A model missing from that
array is rejected, even when the provider's live listing has it. The
`generateVideo` tool schema derives model and parameter enums from this catalog;
regenerate the committed tool catalogs after changing it. The structural model
gate does not see these entries.

## Mission
A catalog entry that sends only aspect ratios, resolutions and durations the
provider accepts, on a transport the adapter already uses.

## Steps

1. **Check the transport first.** `GoogleVideoAdapter` speaks Google's
   Interactions API (`POST /v1beta/interactions` with `background: true`, then
   `GET /v1beta/interactions/{id}`), which is how Gemini Omni Flash is served.
   A Google video model on another surface (Veo's `predictLongRunning`, or a
   Vertex-only id) is new adapter work, not a catalog entry.
   `OpenRouterVideoAdapter` speaks OpenRouter's unified `POST /api/v1/videos`,
   so any model in its video catalog uses the same request shape.

2. **Source the facts.**

   ```bash
   curl -s https://openrouter.ai/api/v1/videos/models | python3 -c '
   import json,sys
   for m in json.load(sys.stdin)["data"]:
       print(m["id"], m.get("supported_resolutions"), m.get("supported_aspect_ratios"),
             m.get("supported_durations"), "audio", m.get("generate_audio"),
             "frames", m.get("supported_frame_images"))'
   ```

   For Google direct, the model's guide (for Omni, ai.google.dev/gemini-api/docs/omni)
   and the `VideoResponseFormat` schema in
   https://ai.google.dev/static/api/interactions.openapi.json are the source,
   and `/docs/deprecations` gives shutdown dates. Omni accepts `16:9`/`9:16`
   only and a `duration` in google-duration format (`"8s"`). Do not infer the
   transport from the keyed model listing: it reports Omni with
   `generateContent`, and it keeps listing preview ids past their shutdown
   date. The guide names the transport; the deprecations page decides removal.

3. **Fit the entry to the unions.** `VideoAspectRatio` and `VideoResolution`
   are narrow, closed unions. Keep the static catalog, tool enum ordering and
   adapter metadata parser in agreement when extending a union. Declare the intersection of the listing and the union. A model with no value in the intersection (for example a `2K`-only
   model) needs a type change and is not a catalog-only addition. OpenRouter's
   resolution enum is case-sensitive (`4K`), and the adapter maps the internal
   `4k` to it. Keep that mapping when you touch `submitJob`.

4. **`supportsReferenceImage` means `input_references`** (reference-to-video)
   on OpenRouter, not a first-frame image. A model whose listing names only
   `supported_frame_images` and whose vendor does not document reference
   images gets `false`.

5. **Source-video inputs.** Read the current video API reference URL table as well as the model listing. A video input modality does not imply inline bytes, a public URL, editing, or every task/reference combination. Keep transport and task limits in the declaration, name the source of provider-specific limits, and label undocumented values honestly. Compare the static catalog with the unauthenticated live listing using `node scripts/check-video-model-capabilities.mjs`; it reports intentional subsets and excluded models as well as drift. Never use a paid smoke call to discover a limit without authorization.

6. **Defaults.** `resolveDefaultVideoSelection` falls back to the first entry of
   the first configured provider in `VIDEO_PROVIDER_PRIORITY`, and the shipped
   `defaultVideoModel` in `src/types/llm/ProviderTypes.ts` is an independent
   value. Keep each provider's first entry stable unless you mean to move the
   fallback. When the shipped default moves, the `shipped video default` test in
   `tests/unit/VideoGenerationService.test.ts` must still pass.

7. **Live call.** `tests/debug/video-generation-live-smoke.test.ts` drives the
   real adapters (OpenRouter by default; add `VIDEO_SMOKE_GOOGLE=1` and a
   `GEMINI_API_KEY` for Gemini Omni Flash — see the file header). Video generation is billed per second, so run it only with
   the owner's go-ahead. Without that run, report the entry as unverified.

8. **Retiring a model.** Remove its entry and add it to
   `src/services/llm/types/RetiredMediaModels.ts` with the provider-documented
   successor. Saved defaults, conversations and tool calls that still name it
   are mapped there at load and call time; the catalog alone would turn them
   into "not available" errors.

## Guidelines
- Pattern: the `generateVideo` schema and description are built from
  `VIDEO_MODELS` per configured provider, so a wrong declaration is what agents
  read. Set `audioAlwaysOn` and `negativePrompt` deliberately. On OpenRouter,
  `negativePrompt: 'native'` follows the listing's
  `allowed_passthrough_parameters`; leaving it unset makes a request naming one
  fail before it is billed. Never name a model in the tool.

## Next
`verify-model.md` steps 1–3, then `self-refine.md`.

Task controls must also be checked against the provider's primary task schema.
A model-wide duration enum does not override an edit-specific automatic-duration
rule; a documented edit resolution must not be lost to a blanket geometry ban.
Record provider defaults separately from generation settings, and intersect
documented permission with the live value enum. Refuse unsupported explicit
controls instead of silently omitting them.
