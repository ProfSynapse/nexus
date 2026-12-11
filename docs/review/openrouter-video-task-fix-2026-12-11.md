# Correction: generation defaults were sent on Omni edits

An Omni edit now sends `model`, `prompt`, `task`, `duration`,
`input_references` (one source plus caller style images), and
`provider.data_collection=deny`. **Provider acceptance is NOT VERIFIED** for this
corrected shape. No paid generation or upload was performed for this correction.

Correction to the earlier handoff: **16:9 / 9:16 are published generation shapes;
they do not establish an edit output requirement.** The source-shape warning is
retained and explicitly says “not verified for edit.” Keep the existing padded
16:9 source for the first real test. No crop/pad/resample operation is added.

## Evidence, with scope

- **Looked at:** unauthenticated `GET https://openrouter.ai/api/v1/videos/models`,
  completed **2026-12-11T13:19:41.512Z**. Recorded verbatim response (plus URL and
  timestamp): `tests/fixtures/openRouterVideoModels20261211.json`.
  Omni lists generate/edit/extend, text/image/video input, global output enums,
  and a global seed capability. **There is no per-task parameter matrix.** The
  typed video output descriptor does not contain `generate_audio`; its flat
  `generate_audio` flag is true. Neither establishes an audio toggle on edit.
- **Looked at:** [OpenRouter editing guide](https://openrouter.ai/docs/guides/overview/multimodal/video-generation#editing-and-extending-videos),
  2026-12-11. It explicitly requires `duration` for Omni uploaded-source edits
  and extensions. Thus duration remains required even though source length
  preservation has not been measured. It describes edits as keeping source
  length; required duration and actual output behavior are distinct questions.
- **Looked at:** [OpenRouter API reference](https://openrouter.ai/docs/api_reference/videos),
  2026-12-11: discovery hints are not acceptance guarantees. Source video data
  URLs remain supported only on the documented Omni routes.
- **Looked at:** [Google Omni guide](https://aistudio.google.com/docs/omni) and
  [Google skill](https://raw.githubusercontent.com/google-gemini/gemini-skills/main/skills/gemini-omni-flash-api/SKILL.md),
  2026-12-11. Up to six reference images and image-guided edits are documented.
  Gateway composition is not verified. Existing conservative source limits and
  the 10s/15s discrepancy warning remain.
- **Measured locally:** the old `~/.local/share/nexus-video-test/dryrun-a.json`
  contains aspect_ratio=16:9, resolution=720p, duration=5. It contains no
  generate_audio key. Old code rejected audio=false for Omni but did not inject
  audio=true into that captured request. The provider default may still create
  audio; omission never promises silence.
- **Relayed:** the cinema test agent received a 4xx refusal at 13:15:19Z for
  `aspect_ratio` (or a size implying one). The new test reproduces those words;
  we did not submit the refused or corrected request ourselves.

## Every field on the Omni edit path

| Field | Before | Now | Basis |
|---|---|---|---|
| model | Sent | Sent | Live model identity; timestamp above |
| prompt / negative prompt | Sent; negatives appended when supported | Sent; same prompt composition | API guide; local nonempty check; no extra negative_prompt wire key |
| task | edit | edit | Live supported_tasks includes edit; no task-specific output schema |
| aspect_ratio | Settings/model default, even when omitted | Omitted, including explicit values | No task-scoped declaration; actual refusal relayed |
| resolution | Settings/model default | Omitted, including explicit values | No task-scoped declaration; whether provider would refuse it is unverified |
| size | Never sent | Omitted | No tool input; no task-scoped declaration |
| duration (`seconds`) | Explicit whole seconds required | Explicit positive whole seconds required | OpenRouter editing guide, read 2026-12-11, plus live supported_durations value check |
| generate_audio | Sent only if supplied; false rejected locally | Omitted on edit; false no longer rejected by generation-only rule | Global flat flag differs from typed output descriptor; no task toggle evidence |
| fps / strength / fidelity | Never sent | Omitted | No implemented controls or task declaration; no inference |
| seed | Sent if caller supplied | Omitted on edit | Global seed support is not edit support |
| input_references video | Source video URL/data URL | Same | Live video modality + OpenRouter reference URL table; exactly one source locally enforced |
| input_references images/count | Caller styles; local max six | Same; count cap explicitly attributed to Google docs | Live image modality, Google image-guided edit guide/skill; composition unverified on gateway |
| frame_images | Refused with a source | Still refused with source | Conservative local composition rule, not a claim of provider rejection |
| provider.data_collection | deny unless explicit opt-out | Same | OpenRouter video routing policy; fail closed, no fallback retry |
| provider.options | Native negatives only on other declared models | Not sent for Omni | Omni negatives use prompt composition; no guessed passthrough |
| previous_job_id / callback_url / session_id / user | Never sent | Still absent | Not implemented on this tool path |
| local paths, timeout, overwrite, dryRun | Not wire fields | Still local | Tool/service code; never sent as request keys |

Every dry run now includes field-by-field validationBasis, the free-listing URL
and actual fetchedAt, omitted controls, and an acceptance summary. No recognized
task-specific schema is invented. New unknown discovery fields stay closed.
For edit/extend the only output control currently allowed is duration where the
OpenRouter task guide explicitly documents it (required Omni duration; xAI added
segment duration). Generation uses model-wide discovery. If a required duration
value declaration cannot be read, submission fails before payment.

Unknown edit output resolution means a numeric Omni price estimate is withheld;
no 720p price is presented as a guarantee. Provider usage.cost remains the final
reported charge when available.

## Acceptance and refusals

A local accepted artifact record stores model/task, acceptedAt, sorted request
keys and recursive value kinds. No prompt, path, URL or media bytes are part of
that shape. Fresh tool instances consult the same configured ArtifactJobStore.
Matching shapes say “matches a shape accepted on <date>”; new contents/values,
routing, successful completion and timing are explicitly still unverified.
Older jobs without this evidence do not establish acceptance retroactively.

Submission HTTP errors create a failed artifact audit record even without a
provider id. It records submittedAt, model/task, provider's message, request keys
and kinds, HTTP status and offending fields. 4xx records count as refusals; 5xx
remain unknown outcomes. The tool returns the local audit id and refusal count.
Checking an audit-only record does not poll a nonexistent provider job. A
provider refusal never triggers automatic resubmission. The original refusal is
not backfilled as if this build had observed it.

`seconds=5.1` now explains positive whole seconds and fractional-duration
rejection. A measured source duration may still be fractional. Keep seconds=5
for the existing 5.1s source test because Omni's documented request duration
requires an integer; whether output follows the 5.1s source is unverified.

## Validation boundary

Recorded-listing tests enumerate every locally supported model/task and inspect
both the control policy and full request body. Source tasks cannot inherit
aspect_ratio/resolution/size/audio/fps/seed. Missing and newly advertised global
fields do not become task support. Regression fixtures exercise the actual
refusal words, persisted audit counts, fresh-instance accepted-shape reads,
different image-count shapes, and timeout resumption. An intentional mutation
restoring generation controls made the new tests fail, then was restored.
These are local mocked checks, not accepted provider jobs.
