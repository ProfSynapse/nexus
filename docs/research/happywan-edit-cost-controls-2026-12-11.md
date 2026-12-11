# HappyWan edit controls and cost exposure

Read 2026-12-11. No generation, source fetch, upload or Funnel was performed.

| Primary source | Read / scope |
| --- | --- |
| https://openrouter.ai/api/v1/videos/models | Free GET 2026-12-11T14:56:38.522Z; current two model declarations and USD pricing SKUs |
| https://www.alibabacloud.com/help/en/model-studio/happywan-video-generation-api-reference | Read 2026-12-11; page updated Dec 11; request schema covers both happywan and happywan-prime |
| https://openrouter.ai/docs/guides/overview/multimodal/video-generation#editing-and-extending-videos | Read 2026-12-11; unified task mapping and provider defaults |

OpenRouter declares `supported_tasks: ["generate", "edit", "extend"]` for both
models, resolution enums 480p/720p/1080p, and durations 2 through 45. These are
model-wide; it publishes no per-task parameter matrix. `supported_sizes` is null.

Alibaba's task rule says: “`ratio` must be `adaptive`, and `duration` must be `-1`.”
Its edit example includes resolution 720P. Resolution can be chosen at all three
tiers; omission defaults to 1080P. Editing follows source length, potentially
about 0.2 seconds shorter. Nexus therefore omits duration/aspect ratio and rejects
explicit fixed seconds or aspect ratio; it sends an explicit resolution only
when primary task permission and the live enum agree. Gateway acceptance of
this changed request shape remains **NOT VERIFIED**. No new sentinel or
provider passthrough is guessed from the direct API example.

| Model | Tier | Input USD/second | Output USD/second |
| --- | --- | ---: | ---: |
| alibaba/happywan | 480p | 0.05 | 0.05 |
| alibaba/happywan | 720p | 0.10 | 0.10 |
| alibaba/happywan | 1080p | 0.20 | 0.20 |
| alibaba/happywan-prime | 480p | 0.0408 | 0.068 |
| alibaba/happywan-prime | 720p | 0.084 | 0.14 |
| alibaba/happywan-prime | 1080p | 0.168 | 0.28 |

These rates are from OpenRouter's live SKUs, not Alibaba's direct bill. At either
model's default, input and output rates are twice the 720p rates. Other routed
endpoints may differ. No provider spend cap is sent or guaranteed.

## The fault and correction

`VideoRequestEvidence.ts` previously used
`const permitted = sourceTask ? taskDocumented && declares : declares;`.
`taskDocumented` recognized required Omni duration and a documented extension
only. All other controls, including caller-requested ones, became omitted.
`resolveRequest` also replaced an explicit edit resolution with a model default.

The resolver now preserves caller values and carries explicit-field intent.
Optional controls require both documented task permission and matching live
discovery. Every explicit output control is sent or refused with a named error;
implicit generation defaults stay omitted. Both HappyWan declarations carry
primary-provider task permissions and a separate provider edit default. No
other model gains new task permissions from this change.

With `--task edit --resolution 720p` and a URL source plus style images, BOTH
models preview these exact body keys:
`input_references, model, prompt, provider, resolution, task`.
`resolution` is `720p`; `provider.data_collection` is `deny` by default.
Adding `--seconds 5` refuses the request before source access and produces no
submission body: edit follows source length; omit `--seconds`.

## Exposure, not an enforced budget

For measured source seconds S, dry runs show:

- Expected under documented editing: S × input rate + S × output rate at the
  requested resolution, or the 1080p provider default when no tier was sent.
- The same calculation at 1080p, with a warning that default billing is twice
  720p. This is shown even when 720p was requested, for comparison.
- Listing maximum: S × dearest input rate + 45 × dearest output rate. This is a
  model-wide listing ceiling documented edit behaviour should never reach,
  **not** a prediction, task-specific guarantee or enforced spend cap.

DNS-only previews label source length **NOT MEASURED**, print S and live
per-second rates in the formulas, and report numeric totals **NOT REPORTED**.
Missing price metadata never becomes zero. Real submissions still measure the
source before payment; this round performs none.

For a hypothetical 5.1-second source (relayed trial length, not measured in this
round), expected 720p totals are USD 1.02 / 1.1424; defaults are 2.04 / 2.2848;
listing ceilings are 10.02 / 13.4568 (HappyWan / Prime). These examples are not
provider quotes, predictions or authorization for another paid job.

## Proof and limits

Tests exercise the production request builder using recorded free discovery,
all model/task/control combinations, unknown metadata and rates, actual MP4
sample-table timing, both HappyWan variants, explicit resolution and pre-fetch
duration refusal. Disabling the explicit-refusal guard makes the invariant go
red. Full-suite/build/install evidence is retained with the Rose-only backup.

The owner decides the paid retry. Live acceptance, actual output dimensions,
duration and charge at an explicitly selected edit tier are not verified here.
The installed development build will be replaced by the next ordinary plugin
update unless the draft PR is merged first.
