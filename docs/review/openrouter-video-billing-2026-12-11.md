# Video charge provenance and sent controls

A read of the completed video record (2026-12-11T13:53:27.623Z) returned
`usage: {cost: 0, is_byok: true}`. A separate generation metadata read at
13:52:52.188Z returned `total_cost: 0`, `usage: 0`, `is_byok: true` and
`upstream_inference_cost: 0`. Both reads were authenticated GETs carrying only
the existing job identifier, with no prompt/media upload, new generation or
content download. Raw receipts remain private outside the vault/repository;
tests use synthetic job ids and sanitized shapes.

These records establish an **OpenRouter fee of US$0.00**, not the full direct
Google bill. The direct provider charge is **NOT REPORTED**. No second paid job
was authorized here and the caller's total-cost budget cannot be established
from the zero fee.

Sources read 2026-12-11:
- [OpenRouter video billing](https://openrouter.ai/docs/api_reference/videos#billing):
  final video status exposes usage.cost; BYOK bills directly through the provider
  with a separate OpenRouter fee that can be zero.
- [Generation metadata](https://openrouter.ai/docs/api/api-reference/generations/get-generation):
  authenticated GET /api/v1/generation?id=... exposes total_cost, is_byok and
  upstream_inference_cost. The lookup is checked against the requested id.
- [BYOK](https://openrouter.ai/docs/guides/overview/auth/byok): provider-owned
  credentials have separate provider costs and platform fees.

## Behavior

Completed OpenRouter jobs now perform one read-only generation metadata lookup,
then save charge evidence with the tool answer and artifact result. It records
currency, timestamp, source, BYOK status, OpenRouter fee, and separately labelled
upstream inference metadata. Lookup errors never discard a completed output or
trigger a generation retry. A reported video charge remains usable if the
metadata lookup is unavailable.

`cost` is the reported non-BYOK amount, or **NOT REPORTED**; `costUSD` is absent
when the total is unknown. A BYOK fee is never placed in costUSD as the whole
job charge. Upstream inference metadata is retained separately; this change does
not claim to read a direct Google billing account. A zero with no BYOK-status
evidence is also treated as unknown; a clearly reported non-BYOK zero can be
represented as zero.

Checking an already saved completed artifact refreshes only billing metadata.
It neither downloads the video again nor submits new media. This lets callers
refresh delayed charge data without overwriting their saved video.

Request summaries now derive presence from the wire body's requestKeys.
Unsent aspectRatio/resolution values are absent and outputControls labels them
"not sent for an edit". The same keys already exist on the affected job, so
checking it repairs the old defaults in both request and result. No source
pixel dimensions are substituted for request controls. Old records lacking
request-key evidence are not reinterpreted as proven omissions.

## Verification boundary

Tests cover observed BYOK-zero shapes, positive non-BYOK charge, missing/null/
invalid numbers, failed and mismatched metadata reads, completed output retention,
actual request summaries, and fresh-instance completed-job repair with no second
download/submission. An intentional mutation turning the BYOK fee into the full
cost made regression tests fail and was restored. No new paid generation or
media upload is used for validation. The direct provider bill remains unverified.
