# OpenRouter source-video editing: evidence and review

**Correction after the first provider refusal:** see [task-specific request evidence](openrouter-video-task-fix-2026-12-11.md). Generation ratios do not establish edit geometry. The corrected Omni edit omits aspect_ratio/resolution/size/audio/seed and retains documented required duration. Dry-run validation is not provider acceptance.

Read **2026-12-11**. Public metadata and documentation only; no live generation,
upload, user media, installed-plugin edit, Obsidian reload, release or merge.

## Capability snapshot

| OpenRouter model ID | Listed tasks | Source transport | Images / frame anchors | Input limits found | Output timing / geometry |
| --- | --- | --- | --- | --- | --- |
| `google/gemini-omni-1.2-flash` | generate, edit, extend | HTTPS or video data URL | Up to 6 images (Google); first/last without source | Edit source ≤15s (Google guide); byte/resolution/input-fps caps not documented | Generation: Google advertises 24 fps, 3–15s, 360p/720p/1080p/4K, 16:9 or 9:16. Edit geometry not verified; do not send generation defaults |
| `google/gemini-omni-1.1-flash` | generate, edit, extend | HTTPS or video data URL | Same conservative provider controls | Current Google guide maps 1.1 to 1.2; source limits from that guide, gateway behavior unverified | Listing output 3–10s; Google current family page 24 fps, two aspect ratios; legacy gateway timing unverified |
| `alibaba/happywan` | generate, edit, extend | Public HTTPS only | Advertises up to 50 images, first/last; source+anchors rejected locally | Input bytes/seconds/resolution/fps not documented | 24 fps; generation 2–45s, 480p/720p/1080p; input frame count not promised |
| `alibaba/happywan-prime` | generate, edit, extend | Public HTTPS only | Same as HappyWan | Not documented | Same advertised capabilities as HappyWan |
| `x-ai/grok-imagine-video` | generate, edit, extend | Public HTTPS only | First frame for generation; images/anchors rejected for edit/extend | Edit source ≤8.7s; extend source 2–15s and segment 2–10s; byte/input-fps caps not documented | 24 fps advertised; edit follows source length/ratio, resolution capped at 720p; omit duration for edit |
| `black-forest-labs/flux-video-edit` | edit only; video and text required | Public HTTPS only | No image modality or frame anchors listed | Source ≤15s, ≤50 MiB; input-fps cap not documented | Source duration/ratio/audio retained per model page, above 720p downscaled; output fps/frame count not documented |
| `runway/aleph-2` | **null in live `supported_tasks`**; video required | Public HTTPS only | Image modality, seed and provider keyframes listed | Not documented in inspected OpenRouter pages | Edit model description, but explicit `task: edit` is not advertised. **Excluded** pending a documented compatible request shape |

Source: [live video listing](https://openrouter.ai/api/v1/videos/models), saved
verbatim for these seven models in
[the dated snapshot](openrouter-video-models-2026-12-11.json).
The plugin's closed aspect-ratio union offers a subset of larger provider lists.
FLUX Edit retains source geometry rather than sending the default output controls.

### Reference URL table

Verified against [OpenRouter reference URLs](https://openrouter.ai/docs/api_reference/videos#reference-urls)
on **2026-12-11**:

| Reference | Public HTTPS | Base64 data URL |
| --- | --- | --- |
| Image / first or last frame | Models accepting that modality/role | Same models |
| Video | Models accepting video | Only the two Gemini Omni routes above |
| Audio | Models accepting audio | Selected HeyGen routes; audio inputs are outside this PR |

No local-file URL, private address, Tailscale URL, bucket, signed-link creation or
upload service is added. The caller chooses and supplies any externally hosted URL.

## Five design answers

1. **Transport and limits.** Exactly one source input. `sourceVideoPath` reads a
   confined vault MP4 through `Vault.readBinary`; `sourceVideoUrl` takes the
   caller's HTTPS URL. URL sources are read on desktop with a bounded HTTPS stream,
   checked/pinned public IPv4 DNS, no credentials and no redirect following, then
   the supplied URL is forwarded to OpenRouter. URL measurement is unavailable on
   mobile; choose vault bytes there. Source containers must be non-fragmented MP4
   with one supported video track and complete timing/sample-size tables.

   No Gemini input-byte or `/videos` JSON admission limit was found in the live
   docs. The Google **4 MB** note describes *output delivery*, not input capacity.
   Named constants impose **Nexus limit (the provider publishes none)**:
   12 MiB per local media file and 20 MiB complete UTF-8 JSON; remote measurement
   has a separate 50 MiB download bound. Base64 length is exactly `4*ceil(n/3)`.
   File stat and aggregate size checks precede encoding. The serializer builds
   the body from small aligned chunks without a separate complete data-URL copy.
   Provider 400/413/422 errors retain its explanation plus actual sent sizes.

2. **Timing and framing.** The MP4 reader uses `stsz`/`stz2` sample counts and
   `stts` timing for the video track, including fractional seconds and variable
   timing. It never rounds `duration*fps` to invent frames. `sourceMetadata` and
   `outputMetadata` contain frame count/rate, duration and pixel dimensions;
   variable timing and edit lists carry warnings. If an output cannot be parsed,
   the paid file is still saved and measurements are explicitly unavailable.
   Matching numbers do not prove matching motion/content. Source and requested
   output shape are reported; mismatches warn. No crop, padding, resampling or
   trimming occurs. In particular, a 30 fps source is warned against Omni's 24 fps,
   and an arbitrary cinematic ratio keeps a conservative generation-shape warning labelled not verified for edit. These are not proven edit output constraints.

3. **Additional inputs.** Text prompts, vault style images, first/last images and
   seeds follow declarations and preflight guards. Source+frame anchors and
   frame+style combinations are rejected because provider composition differs.
   Omni source edits accept up to six style pictures; strict `extend` plus style
   pictures is withheld following Google's skill warning. No strength/fidelity
   control is documented in these inspected schemas, so none is invented.
   xAI/FLUX Edit source-following jobs omit geometry controls and edit duration.
   Explicit incompatible controls are refused, not silently ignored.

4. **Cost.** Estimated USD rates come from `pricing_skus`; final `usage.cost` is
   authoritative. At 720p Omni's snapshot rate is $0.069504/output second:
   4s ≈$0.278016, 10s ≈$0.69504. HappyWan has both input and output seconds
   ($0.10 each at 720p); Prime $0.084 input plus $0.14 output at 720p. FLUX Edit
   lists $0.03/output second; Grok lists $0.05/output second at 480p or $0.07 at
   720p plus $0.002/input image where allowed. Aleph's unimplemented route lists
   $0.28/output second with a $0.56 minimum. Source-input accounting beyond named
   SKUs and extension billing on added versus combined duration are not documented
   here; extension estimates return unknown. Holds/minimums/provider settlement
   can differ. Submit 4xx is documented as unbilled; submit 5xx can have an unknown
   paid outcome, so Nexus does not automatically resubmit it. Provider-side failed
   jobs can sometimes still incur charges. [Billing source](https://openrouter.ai/docs/api_reference/videos#billing).

5. **Training and retention.** Every OpenRouter request defaults to
   `provider: { data_collection: "deny" }`; `allowTraining: true` is an explicit
   relaxation. The video guide documents this field and distinguishes training
   from retention. Routing failure remains a failure; no training-capable fallback
   or second submission is attempted. No video ZDR endpoint is documented;
   `zdr: true` would refuse routing, so it is not offered as a working option.
   Account-wide paid/free training preferences are also available in
   [OpenRouter privacy settings](https://openrouter.ai/settings/privacy).

   The public per-model endpoints read for Alibaba, Google AI Studio, xAI,
   Black Forest Labs and Runway did **not** expose per-route training/retention
   flags. Their individual video policy is **not documented in those responses**.
   `/api/v1/providers` publishes their terms/privacy URLs, not an affirmative
   no-training guarantee. Google's own paid/unpaid terms differ; which Google
   tier OpenRouter uses is **not documented** in inspected sources. The request
   filter is therefore required rather than inferring safety from a provider name.
   [Video routing](https://openrouter.ai/docs/guides/overview/multimodal/video-generation#provider-routing),
   [provider logging](https://openrouter.ai/docs/guides/privacy/provider-logging),
   [Google terms](https://aistudio.google.com/docs/terms).

## Conflicting and additional provider evidence

- [Google model page](https://aistudio.google.com/docs/models/gemini-omni-flash)
  and [Omni guide](https://aistudio.google.com/docs/omni) allow a 15s edit input;
  [Google's own skill](https://github.com/google-gemini/gemini-skills/blob/main/skills/gemini-omni-flash-api/SKILL.md)
  says 10s. Preflight rejects above 15s and warns between 10 and 15s. It records
  the provider-page origin, not an OpenRouter-specific guarantee.
- The model page explicitly gives 24 fps, 3–15s output. The guide says uploaded
  edits/extensions are unavailable in the UK, EEA and Switzerland; the skill adds
  some US states. Provider errors pass through. No geography workaround is built.
- The guide demonstrates Google Files API uploads followed by Interactions API
  edits, so a future **Google direct** source-edit route is supported by its
  documentation. It would avoid OpenRouter and inline-body limits, but has its
  own upload limits/policies. **Not implemented in this PR**.
- [HappyWan](https://openrouter.ai/alibaba/happywan),
  [HappyWan Prime](https://openrouter.ai/alibaba/happywan-prime),
  [Grok](https://openrouter.ai/x-ai/grok-imagine-video),
  [FLUX Edit](https://openrouter.ai/black-forest-labs/flux-video-edit),
  [Aleph](https://openrouter.ai/runway/aleph-2): model descriptions supplement the
  live listing. Aleph's description and `supported_tasks: null` disagree.

## Recovery, policy, verification

OpenRouter jobs are appended to `ArtifactJobStore` as soon as accepted and before
polling. Poll/download failures and timeouts return that artifact ID. The stored
request contains measurements/warnings and request controls, not source bytes or
signed URLs. A fresh `checkGeneratedArtifact` instance resumes by ID, saves the
output, measures it, compares timing and returns cached completion on later checks.
The existing policy stays `external-write`, unsafe to replay, no undo; its comment
now explicitly covers external disclosure of vault video. Dry runs retain this
conservative classification because supplied URLs can be read.

Verification uses synthetic MP4 sample tables and mocked documented API shapes.
The end-to-end mocked tool test records 121 input frames at 30 fps, times out,
then resumes with a fresh checker and measures 97 output frames at 24 fps without
a second POST. Separate tests cover overflow before reading/encoding, actual
serialized size, privacy refusal, live capability removal, public DNS pinning,
redirect/stream rejection, one-frame mismatch, compact samples and malformed MP4.
No provider response, video quality, in-app execution, paid behavior, regional
availability, exact motion preservation or hosting workflow is live-verified.

Maintainer discovery check (no key, upload, or paid call):

```sh
node scripts/check-video-model-capabilities.mjs
```

Exit 1 means differences were printed, including deliberate closed-union subsets,
source-following scaffolding and excluded models. Inspect rather than blindly
copying them. Transport/fps/input limits absent from the listing still require
reading the linked documentation. A fixture mode and script test are included.

### Proposed smoke test — not run; owner approval required

Generate a **synthetic** moving pattern, with visible frame numbers, in both 16:9
and 9:16, 4 seconds at 30 fps. Keep each MP4 under 12 MiB. Add one synthetic style
image. Run `dryRun: true` with OpenRouter Omni 1.2, `seconds: 4`, `allowTraining:
false`; inspect 120 source samples, the 24 fps warning, shape and cost. Only after
explicit approval, submit one request, then inspect measured source/output
metadata, per-frame motion and final charge. If it outlives the call, resume the
artifact ID; never re-submit. No owner footage is needed for this first probe.

### Owner installation steps — not performed

1. Check out the reviewed PR branch into a separate directory. Use Node 24 and
   install locked dependencies. This npm-lock repository can be installed with
   `pnpm import` then `pnpm install --frozen-lockfile --shamefully-hoist`; do not
   commit the locally imported pnpm lock. Run `pnpm run build` (preserve the same
   hoisting configuration) and review its checks before installing.
2. In a **test vault**, close/disable its Nexus plugin, and back up its existing
   plugin folder. Do not change a vault another agent is using.
3. Copy only `main.js`, `manifest.json`, `styles.css`,
   `schemas/5.23.0/cli-tools.json` → `cli-tools.json`, and
   `schemas/5.23.0/mcp-tools.json` → `mcp-tools.json` into that test vault's
   configured Nexus plugin directory. Preserve `data.json` and the configured
   event store. The version remains unchanged; this is not a release.
4. Enable/reload Nexus **only in that test vault when ready**. Configure an
   OpenRouter key and Omni 1.2; discover `prompt generate-video`; start with a
   synthetic-file dry run. To revert, disable Nexus and restore the backed-up
   plugin files, then re-enable it. No install or reload was performed here.

## Validation receipt

Production build passed (schema drift, full ESLint, mobile imports, CLI and connector type checks, TypeScript, bundle and size budget). Full Jest run: 7,535 passed, 137 gated tests skipped, 597 suites passed. Final focused recovery/source tests also passed after the final storage-failure guard; source snapshots and networking are mocked. A deliberate sample-count-minus-one mutation failed four MP4 assertions, then was restored. Capability comparison script test passed. Registry validation exited zero with six pre-existing model-variant warnings; catalog and lane gates, streaming wiring and all five touched skill-package structures passed. No paid smoke call was performed.

The owner subsequently authorized installing the committed draft-PR development build into one specified vault, conditional on community-plugin Sync being disabled. This local installation and its evidence are tracked separately from this source review; no broad Obsidian restart, settings edit or release is authorized.

## Separate startup fix discovered during in-app validation

The first live discovery showed configured, enabled providers but no registered
media tools. `Settings.loadSettings()` on existing main hydrates credentials and
reconciles settings without notifying existing subscribers. Restored views can
initialize agents before background settings load; an early PromptManager sees
defaults and never learns that credentials became ready. This is an existing
startup ordering race (also reproduced against main's original settings-load
path), observed live on plugin reload; a whole-app cold start was not performed.
The relevant settings/lifecycle code predates the cache-persistence commits and
this video branch, although timing changes can expose it.

Its own commit publishes hydrated settings through the existing `adoptSettings`
notification path. Early agents update on that event; later agents read the
hydrated settings when constructed. No timer, retry loop, credential/settings
write, or discovery-time workaround. A real Settings + PromptManager test gates
disk load behind a promise and hydrates a synthetic credential; both startup
orders expose image/audio/video tools and the source-video schema without an
HTTP call. The early-agent case fails with main's previous load path.

After the separate startup fix, the full mocked suite passed again: 7,539 tests passed, 137 gated tests skipped, 598 suites passed. The original main hydration path failed the early-agent regression case and passed the settings-first case.
