# Public Funnel source URLs

The check is an SSRF defence: Nexus itself reads URL-source video bytes to
measure MP4 samples before payment. It does not merely forward the link. A local
split-DNS answer can be a tailnet address even when public DNS advertises a
Funnel endpoint, so using the system resolver incorrectly rejects a public URL.

The source hostname now resolves through Cloudflare DNS JSON at the fixed public
resolver address https://1.1.1.1/dns-query. Only hostname and query type A are
sent: never source path/query/port, media, prompt, key or cookie. No local-DNS
fallback. All returned A addresses must pass the conservative public IPv4
check. Literal private, loopback, link-local, CGNAT/tailnet and unsupported IPv6
addresses remain refused. Port10000 is allowed. The actual read pins a checked
address, preserves original hostname/TLS/port, refuses redirects and enforces
stream size/time limits. No hosting, Funnel start/stop or upload code is added.

URL-only dry runs now perform public-DNS validation without requesting the
source path. They explicitly say **source measurement NOT RUN**. They do not
establish content existence/reachability, frame count, timing, dimensions, size
limits, price or provider acceptance. A real submission still fetches/measures
before payment. Local vault source dry runs retain their measured behavior.

Dry-run output and saved sourceUrlCheck show host/port and a redacted path/query.
Provider errors and capture copies of tool traces also redact source URLs,
including CLI flag and value-transport forms. Execution inputs and retry hashes
are not mutated. Existing historical user content is not rewritten.

The scoped models are alibaba/happywan and alibaba/happywan-prime, task edit,
with caller HTTPS source and reference images. Both live declarations list
edit. Source-input modality alone does not declare an edit: Seedance and other
Wan variants with supported_tasks:null remain excluded. Per-task output options
are not published in the inspected listing, so both edit bodies omit duration,
resolution, aspect_ratio, size, fps, audio and seed. Body keys for each are:
model,prompt,task,input_references,provider. Dry-run validation is not an accepted
provider job.

Sources read2026-12-11:
- https://developers.cloudflare.com/1.1.1.1/encryption/dns-over-https/make-api-requests/dns-json/
- https://tailscale.com/kb/1223/funnel
- https://openrouter.ai/api/v1/videos/models

Tests use mocked DNS and HTTPS. They check public pinning despite split DNS,
no local fallback, private/mixed DNS refusal, literal tailnet/loopback/link-local
refusal, port10000, redirects, bounded reads and redaction in real trace writes.
Both model dry runs include a style image, show no source metadata or numeric
estimate, and never invoke the source reader. Live verification is limited to a
made-up path on the real hostname with DNS-only dry runs. Funnel stays off; no
source URL fetch, paid submission or media upload is authorized here.
