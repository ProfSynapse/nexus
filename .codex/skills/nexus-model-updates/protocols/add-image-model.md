# Protocol: add-image-model

Context: image generation models do not live in `<Provider>Models.ts` and the
structural gate does not see them. Each image adapter carries its own catalog —
`src/services/llm/adapters/openrouter/OpenRouterImageModels.ts` (re-exported by the adapter),
`src/services/llm/adapters/google/GeminiImageAdapter.ts` and
`src/services/llm/adapters/openai/OpenAIImageAdapter.ts` — and the internal
ids are also enumerated in the `ImageModel` union in
`src/services/llm/types/ImageTypes.ts`. The `generateImage` tool builds its model
enum at runtime from the adapters, but the committed tool catalogs embed that
enum, so a model addition without a catalog regeneration fails `schemas:check`.

## Mission
An image model entry whose transport parameters are the ones the provider's
endpoint actually accepts, proven by one live generation through the adapter.

## Steps

1. **Pick the transport before the entry.** OpenRouter serves image models on
   a dedicated Image API (`POST /api/v1/images`) and adds new image models there
   only. The chat-completions route (`modalities: ['image','text']`) serves
   Google/OpenAI text+image models and 404s for every image-only model. The
   OpenRouter image adapter speaks the Image API; a model in its catalog is a
   one-entry addition. Google direct goes through `generateContent`; only Gemini
   image models belong there.

2. **Source the facts from the provider's own catalog, not from another entry.**

   ```bash
   # everything OpenRouter serves as an image model
   curl -s https://openrouter.ai/api/v1/images/models | python3 -c \
     "import json,sys; [print(m['id']) for m in json.load(sys.stdin)['data']]"
   # one model's accepted parameters and per-image pricing
   curl -s https://openrouter.ai/api/v1/images/models/<vendor>/<model>/endpoints
   ```

   Copy `resolution` values, `input_references.max` and the pricing unit exactly
   into the entry. Check per-model quality/background enums as well: a shared
   parameter can have different accepted values on different models. Prefer the
   returned `usage.cost` when reporting the bill; a default per-image estimate
   cannot price every quality, resolution and reference combination. On this API an unsupported parameter is a hard 400 naming the
   parameter, not a silent ignore, so `resolutions: null` means "never send
   one". Gemini endpoints bill per output token; a 1K image is 1120 tokens, so
   the per-image figure is 1120 × the `output_image` token price. FLUX bills per
   megapixel. Never send `n` unless the endpoint lists it.

3. **Write the entry and the union member.** Keep the existing first catalog
   entry unless deliberately changing the fallback: tool defaults can select
   the first returned model independently of the adapter's default field. The `ImageModel` union in
   `ImageTypes.ts` must list the internal id or `supportedModels` will not
   compile. Internal ids are provider-neutral (`gemini-2.5-flash-image` is one
   id across Google direct and OpenRouter) — reuse an existing internal id when
   the same model already exists on another provider.

4. **Regenerate the committed tool catalogs.**

   ```bash
   npm run schemas:tools && npm run schemas:check
   ```

   Inspect the diff: catalog additions change model enums and any capability-derived
   parameter descriptions or enums, plus the generation stamp.

5. **Unit lane.** `tests/unit/OpenRouterImageAdapter.test.ts` pins the request
   shape per model family and the catalog/`supportedModels` agreement;
   `tests/unit/ImageGenerationService.test.ts` pins one provider call per
   generation. Add a validation case whenever step 6 exposes a listing error.

6. **Live call — mandatory, and the listing is not a substitute.** Route the
   real adapter through `fetch` with a throwaway Jest file (the obsidian mock's
   `__setRequestUrlMock` is the seam; see the harness in
   `tests/unit/helpers/llmAdapterTestHarness.ts`), generate one image per new
   model, read `metadata.reportedCostUsd`, and delete the file. Provider
   listings have been wrong in both directions — a resolution advertised and
   then rejected with a pixel-count minimum, and a preview id still listed
   whose `/endpoints` array is empty. A 200 from `/endpoints` with no endpoints
   is a dead id. Use a mundane object prompt for smoke tests: some vendors'
   moderation flags abstract prompts ("a red circle on white") as violence, and
   the resulting 400 looks like a broken model.

7. **Retiring a model.** Remove the catalog entry and the `ImageModel` union
   member, and add the id to `src/services/llm/types/RetiredMediaModels.ts`
   with the provider's documented successor and every provider that served
   it. Saved defaults, conversation settings and `generateImage` calls that
   still name it are mapped there. If the removed entry was a catalog's first,
   put the adapter default first instead: the tool and the chat picker fall
   back to the first entry.

## Guidelines
- Pattern: Google's image docs show only Interactions API samples, but
  `GeminiImageAdapter` calls `generateContent`. Before you add a Gemini image
  id, check that `supportedGenerationMethods` in the keyed Google listing
  (`references/provider-listings.md`) includes `generateContent`. Without a
  key, record the entry as unverified.
- Pattern: prove masked editing with an opaque base image and a lossless grayscale
  PNG mask. Transparent bases can fail with a generic INVALID_ARGUMENT even when
  the same request works with opaque pixels. A successful response can still
  shift unmasked pixel values; copy those pixels from the original when promising
  exact preservation, and verify with an independent decoder.
- Pattern: raster decomposition returns an ordered set of model_output image
  blocks. A convenience output_image field retains only the last one. Save every
  layer from the same paid response, return every path through batch results,
  and report surviving paths if saving only part of the set succeeds.
- Pattern: direct upsampling is an image-only request. Send only the reference
  image with IMAGE response modality; prompt text and thinking configuration can
  produce an otherwise unexplained INVALID_ARGUMENT. Require exactly one input
  while the Nexus result contract returns one file.
- Pattern: skip response parts marked as thoughts when selecting the final image.
  SVG responses can omit the flattened preview and image-token breakdown; read
  dimensions from the SVG canvas and account for text/thinking tokens.
- Pattern: take the output format from the response's `media_type`, not from
  what was requested — Gemini returns JPEG regardless.
- Pattern: read the wire enum, not the UI enum. Google's `imageConfig.imageSize`
  takes `"512"`; it accepts `"512px"` without an error and then renders and
  bills a 1K image. Compare `usageMetadata.candidatesTokensDetails` image
  tokens across two spellings when a value looks ambiguous — a real 512 image
  is a visibly smaller token count.
- Pattern: never let a token-priced provider pick size and quality for you.
  OpenAI's Images API with no `size`/`quality` resolved to 1536x1024 at `high`
  for gpt-image-1-mini — $0.05 against an $0.011 list price. Send an explicit
  size. gpt-image-2 arbitrary sizes must have both dimensions divisible by 16
  (`1820x1024` is a hard 400; `1792x1008` is an exact 16:9).
- Pattern: price text and image input tokens separately when the provider returns
  a modality breakdown. An edit includes both; one blended input rate silently
  overcharges prompts or undercharges reference images.
- Pattern: prices in the catalog are list prices at the default resolution; the
  actual charge is in the response and is what to report.
- Pattern: declare what a model can do on its catalog entry (`features`,
  `resolutions`, `aspectRatios`, `maxReferenceImages`) and let
  `imageModelCapabilities.ts` carry it. Take `aspectRatios` from the endpoint's
  `aspect_ratio` values; adapters validate against it. The `generateImage` and
  `executePrompts` schemas are built from it per configured provider, so a
  parameter appears only when a keyed provider has a model that takes it. Never name a model in the tool, and do not add a static description
  to the lazy registration in `promptManager.ts`: `getTools` reads that copy
  first. The committed catalog is exported with every key set, so it shows the
  superset rather than what any one setup sees.
- Pattern: a new version at the same token rates is not the same price. Token
  use per image can change several-fold between versions, so measure
  `usage.output_tokens` at the catalog's reference size and quality rather than
  copying the predecessor's `costPerImage`.
- Pattern: when the provider's guide and API reference disagree on a limit, ask
  the endpoint. A deliberately invalid value is usually rejected before any
  generation, so the 400 names the real range for free. Do not trust a 400's
  list of enum values as complete, though: send a real value before ruling one
  out.
- Pattern: `BaseImageAdapter` races each generation against its own deadline, so
  raising an adapter's request `timeoutMs` alone changes nothing. A slower output
  type must override `getGenerationTimeoutMs`, or the caller gets a timeout for
  an image that was still billed.
- Anti-pattern: adding a model because it appears in `/api/v1/models`. That is
  the chat catalog; use `/api/v1/images/models` for image models.
- Anti-pattern: leaving the `-preview` twin of a GA id as the only entry.
  Providers retire previews without notice and the default breaks silently.

## Next
`verify-model.md` step 4 does not cover image adapters; the live call in step 6
here is its equivalent. Then `self-refine.md`.
