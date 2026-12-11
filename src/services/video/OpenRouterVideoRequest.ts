import { TFile, Vault } from 'obsidian';
import { taskOutputControls, VIDEO_TASK_GUIDE, type VideoModelEvidence, type VideoValidationBasis } from './VideoRequestEvidence';
import { tryResolveVaultPath } from '../../core/vaultPath';
import { getVideoModel, type VideoModelDeclaration } from '../llm/types/VideoTypes';
import { arrayBufferToBase64, getImageMimeType } from './adapters/videoAdapterUtils';
import { parsePublicVideoUrl, resolvePublicVideoUrl, displayVideoUrl, redactVideoUrlError, type PublicVideoEndpoint } from './PublicVideoUrl';
import { readVideoUrl } from './ReadVideoUrl';
import { readMp4Metadata, videoTimingWarnings, type VideoMetadata } from './Mp4Metadata';
import type { ResolvedVideoGenerationRequest } from './VideoGenerationTypes';
import { editCostExposure, type VideoEditCostExposure } from './VideoEditCostExposure';

// Nexus limits (the provider publishes none). Read 2026-12-11: OpenRouter video
// reference URL table publishes transport, not input/body byte limits. Bound phone
// memory and base64 amplification; these are NOT a claim that the provider accepts it.
export const NEXUS_VIDEO_SOURCE_BYTES = 12 * 1024 * 1024;
export const NEXUS_VIDEO_BODY_BYTES = 20 * 1024 * 1024;
export const NEXUS_REMOTE_VIDEO_BYTES = 50 * 1024 * 1024;

interface Asset { marker: string; bytes: ArrayBuffer; mimeType: string; path: string; sha256: string }
export interface PreparedVideoRequest {
  body: Record<string, unknown>;
  assets: Asset[];
  bodyBytes: number;
  validationBasis: VideoValidationBasis;
  declaration?: VideoModelEvidence;
  sourceMetadata?: VideoMetadata;
  sourceUrlCheck?: PublicVideoEndpoint & { measurement: string };
  sourceBytes?: number;
  sourceSha256?: string;
  warnings: string[];
  estimate: { currency: 'USD'; amount: number | null; basis: string };
  costExposure?: VideoEditCostExposure;
}

export async function sha256(bytes: ArrayBuffer): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
}

export function validateSourceUrl(value: string): string { parsePublicVideoUrl(value); return value; }

async function vaultAsset(vault: Vault, path: string, video: boolean): Promise<ArrayBuffer> {
  if (!tryResolveVaultPath(path).ok) throw new Error('Media paths must be vault-relative without traversal.');
  if (video ? !/\.mp4$/i.test(path) : !/\.(png|jpe?g|webp)$/i.test(path)) {
    throw new Error(video ? 'Source container must be a non-fragmented .mp4. Export the clip as MP4 first.' : 'Reference/frame image must be PNG, JPEG, or WebP.');
  }
  const file = vault.getFileByPath(path);
  if (!(file instanceof TFile)) throw new Error(`Media file not found: ${path}`);
  if (file.stat.size > NEXUS_VIDEO_SOURCE_BYTES) throw new Error(`Media is ${file.stat.size} bytes; Nexus limit (the provider publishes none) is ${NEXUS_VIDEO_SOURCE_BYTES} bytes per local file. Base64 needs ${4 * Math.ceil(file.stat.size / 3)} bytes. Use a smaller file or a caller-supplied HTTPS source.`);
  const bytes = await vault.readBinary(file);
  if (bytes.byteLength > NEXUS_VIDEO_SOURCE_BYTES) throw new Error(`File changed or exceeds Nexus limit (the provider publishes none): ${NEXUS_VIDEO_SOURCE_BYTES} bytes.`);
  return bytes;
}

export async function prepareOpenRouterVideo(vault: Vault, request: ResolvedVideoGenerationRequest, declaration?: VideoModelEvidence): Promise<PreparedVideoRequest> {
  const model = getVideoModel('openrouter', request.model);
  if (!model) throw new Error('Unknown video model.');
  const caps = model.sourceVideo;
  for (const value of [request.sourceVideoPath, request.sourceVideoUrl, request.firstFrameImage, request.lastFrameImage]) {
    if (value !== undefined && (typeof value !== 'string' || !value.trim())) throw new Error('Source/frame inputs must be nonempty strings.');
  }
  if (request.referenceImages !== undefined && (!Array.isArray(request.referenceImages) || request.referenceImages.some(path => typeof path !== 'string' || !path.trim()))) throw new Error('referenceImages must be an array of nonempty vault-relative paths.');
  const hasSource = !!(request.sourceVideoPath || request.sourceVideoUrl);
  const task = request.task ?? (hasSource ? 'edit' : 'generate');
  const images = request.referenceImages ?? (request.referenceImage ? [request.referenceImage] : []);
  if (request.referenceImages && request.referenceImage) throw new Error('Use referenceImage or referenceImages, not both.');
  if (request.sourceVideoPath && request.sourceVideoUrl) throw new Error('Give exactly one source: sourceVideoPath or sourceVideoUrl.');
  if (task !== 'generate' && (!caps?.tasks.includes(task) || !hasSource)) throw new Error(`Model "${model.id}" cannot ${task} without a supported source video. Choose an edit/extend model and provide one source.`);
  if (hasSource && !caps) throw new Error(`Model "${model.id}" does not accept source video. Choose a model that edits videos.`);
  if (caps && !caps.tasks.includes(task)) throw new Error(`Model "${model.id}" does not support task ${task}.`);
  if (request.sourceVideoPath && !caps?.transports.includes('data-url')) throw new Error(`Model "${model.id}" needs a public HTTPS address. Nexus will not publish the file for you. Choose a configured model accepting vault files, or supply sourceVideoUrl.`);
  if (images.length > (caps?.maxReferenceImages ?? (model.supportsReferenceImage ? 1 : 0))) throw new Error(`Model "${model.id}" accepts at most ${caps?.maxReferenceImages ?? 1} reference images.`);
  if (request.firstFrameImage && !caps?.frameImages.includes('first_frame')) throw new Error('This model does not accept firstFrameImage.');
  if (request.lastFrameImage && !caps?.frameImages.includes('last_frame')) throw new Error('This model does not accept lastFrameImage.');
  if (request.lastFrameImage && !request.firstFrameImage && caps?.lastFrameRequiresFirst) throw new Error('This model requires firstFrameImage with lastFrameImage.');
  if (hasSource && images.length && caps?.sourceImageTasks && !caps.sourceImageTasks.includes(task)) throw new Error('Reference images with a source are not supported for this task. Omit images or choose edit/generate.');
  // The API documents these features separately, not their composition. Never
  // guess that a provider honors a source video plus anchors or style pictures.
  if ((request.firstFrameImage || request.lastFrameImage) && (hasSource || images.length)) throw new Error('Frame anchors combined with source videos or reference images are not documented consistently. Use frame images alone, or a source and reference images.');
  if (request.lastFrameImage && request.firstFrameImage && request.seconds && caps?.maxInterpolationSeconds && request.seconds > caps.maxInterpolationSeconds) throw new Error(`First/last interpolation is limited to ${caps.maxInterpolationSeconds} seconds on this route.`);
  if (request.seed !== undefined && (!caps?.seed || !Number.isSafeInteger(request.seed))) throw new Error('This model does not advertise a seed, or seed is not an integer.');
  if (hasSource && task !== 'generate' && caps?.followsSource && (request.explicitOutputControls || request.generateAudio !== undefined || request.seed !== undefined || request.firstFrameImage || request.lastFrameImage || images.length)) throw new Error('This edit/extend route follows the source. Omit resolution, aspectRatio, generateAudio, seed, reference images and frame images.');
  if (hasSource && task === 'edit' && caps?.editDuration === 'omit' && request.seconds !== undefined) throw new Error(`Explicit seconds (duration) REFUSED for ${model.id} edit: an edit follows the source's length; a fixed output duration is not supported. Omit --seconds. No source fetch or paid submission was made. Basis: ${caps.limitSource}`);

  if (task === 'extend' && caps?.followsSource && request.seconds !== undefined && (request.seconds < 2 || request.seconds > 10)) throw new Error('This extension route accepts a 2–10 second added segment.');
  if (task === 'extend' && caps?.maxExtendSeconds && request.seconds !== undefined && request.seconds > caps.maxExtendSeconds) throw new Error(`This model extends by at most ${caps.maxExtendSeconds} seconds per turn.`);

  const negative = request.negativePrompt?.trim();
  const body: Record<string, unknown> = {
    model: request.model,
    prompt: negative && model.negativePrompt === 'appended' ? `${request.prompt}\n\nDo not include: ${negative}` : request.prompt,
  };
  const controls = taskOutputControls({ ...request, task }, model, declaration);
  Object.assign(body, controls.fields);
  if (caps) body.task = task;
  const provider: Record<string, unknown> = { data_collection: request.allowTraining === true ? 'allow' : 'deny' };
  if (negative && model.negativePrompt === 'native') provider.options = { 'google-vertex': { parameters: { negativePrompt: negative } } };
  body.provider = provider;
  const assets: Asset[] = [];
  let encodedBudget = new TextEncoder().encode(JSON.stringify(body)).byteLength;
  const addAsset = async (path: string, video: boolean): Promise<string> => {
    if (!tryResolveVaultPath(path).ok) throw new Error('Media paths must be vault-relative without traversal.');
    const size = vault.getFileByPath(path)?.stat.size;
    if (size !== undefined && encodedBudget + 4 * Math.ceil(size / 3) + 128 > NEXUS_VIDEO_BODY_BYTES) throw new Error('Media would exceed Nexus limit (the provider publishes none): ' + NEXUS_VIDEO_BODY_BYTES + ' JSON bytes. Reduce reference size/count.');
    const bytes = await vaultAsset(vault, path, video);
    encodedBudget += 4 * Math.ceil(bytes.byteLength / 3) + 128;
    const asset: Asset = { marker: `nexus-media-${assets.length}`, bytes, mimeType: video ? 'video/mp4' : getImageMimeType(path), path, sha256: await sha256(bytes) };
    assets.push(asset); return asset.marker;
  };
  const refs: Record<string, unknown>[] = [];
  let sourceMetadata: VideoMetadata | undefined, sourceBytes: number | undefined, sourceSha256: string | undefined;
  let sourceUrlCheck: PreparedVideoRequest['sourceUrlCheck'];
  if (hasSource) {
    const url = request.sourceVideoPath ? await addAsset(request.sourceVideoPath, true) : validateSourceUrl(request.sourceVideoUrl!);
    const endpoint = request.sourceVideoUrl ? await resolvePublicVideoUrl(url) : undefined;
    if (endpoint) sourceUrlCheck = { ...endpoint, measurement: request.sourceUrlPreflightOnly ? 'NOT RUN (DNS-only dry run; no source path fetched)' : 'measured before submission' };
    const bytes = request.sourceUrlPreflightOnly && request.sourceVideoUrl ? undefined : request.sourceVideoPath ? assets[0].bytes : await readVideoUrl(url, NEXUS_REMOTE_VIDEO_BYTES, endpoint);
    if (bytes) {
    sourceBytes = bytes.byteLength;
    sourceSha256 = request.sourceVideoPath ? assets[0].sha256 : await sha256(bytes);
    sourceMetadata = readMp4Metadata(bytes);
    const max = task === 'edit' ? caps?.maxEditSeconds ?? caps?.maxSeconds : task === 'generate' ? caps?.maxGenerateSourceSeconds ?? caps?.maxSeconds : caps?.maxSeconds;
    if (max !== undefined && sourceMetadata.durationSeconds > max) throw new Error(`Source is ${sourceMetadata.durationSeconds}s; model maximum is ${max}s. Trim the source first. Limit source: ${caps?.limitSource}.`);
    if (caps?.maxBytes && sourceBytes > caps.maxBytes) throw new Error(`Source is ${sourceBytes} bytes; this model accepts ${caps.maxBytes} bytes. Compress or trim it.`);
    if (task === 'extend' && caps?.maxExtendedTotalSeconds && sourceMetadata.durationSeconds + (request.seconds ?? 0) > caps.maxExtendedTotalSeconds) throw new Error(`Extended video would exceed ${caps.maxExtendedTotalSeconds} seconds total. Trim the source or shorten the extension.`);
    if (task === 'extend' && caps?.followsSource && (sourceMetadata.durationSeconds < 2 || sourceMetadata.durationSeconds > 15)) throw new Error('This extension route needs a source from 2 to 15 seconds.');
    }
    refs.push({ type: 'video_url', video_url: { url } });
  }
  for (const path of images) refs.push({ type: 'image_url', image_url: { url: await addAsset(path, false) } });
  if (refs.length) body.input_references = refs;
  const frames = [];
  if (request.firstFrameImage) frames.push({ type: 'image_url', image_url: { url: await addAsset(request.firstFrameImage, false) }, frame_type: 'first_frame' });
  if (request.lastFrameImage) frames.push({ type: 'image_url', image_url: { url: await addAsset(request.lastFrameImage, false) }, frame_type: 'last_frame' });
  if (frames.length) body.frame_images = frames;
  const bodyBytes = new TextEncoder().encode(JSON.stringify(body)).byteLength + assets.reduce((n, a) => n + `data:${a.mimeType};base64,`.length + 4 * Math.ceil(a.bytes.byteLength / 3) - a.marker.length, 0);
  if (bodyBytes > NEXUS_VIDEO_BODY_BYTES) throw new Error(`Request needs ${bodyBytes} UTF-8 bytes after base64. Nexus limit (the provider publishes none) is ${NEXUS_VIDEO_BODY_BYTES} bytes. Reduce file sizes or reference count.`);
  const warnings = videoTimingWarnings(sourceMetadata, undefined);
  if (sourceUrlCheck && request.sourceUrlPreflightOnly) warnings.push('Source measurement NOT RUN: public DNS checked only. Source size, duration, frame count/rate, resolution and limits are NOT VERIFIED. A real submission still fetches and measures with pinned public DNS before payment; provider acceptance is not verified.');
  if (hasSource) warnings.push('Frame count, cadence, duration and motion preservation are not guaranteed by the provider. Compare measured source and output.');
  if (sourceMetadata && caps?.advertisedFrameRate && Math.abs(sourceMetadata.frameRate - caps.advertisedFrameRate) > 0.00001) warnings.push(`Source ${sourceMetadata.frameRate} fps, ${sourceMetadata.frameCount} frames; this model advertises ${caps.advertisedFrameRate} fps output.`);
  if (hasSource && !caps?.advertisedFrameRate) warnings.push('Output frame rate is not documented.');
  if (task === 'edit' && sourceMetadata && caps?.warnEditAboveSeconds && sourceMetadata.durationSeconds > caps.warnEditAboveSeconds) warnings.push(`Source is ${sourceMetadata.durationSeconds}s. Google model guide allows 15s, but Google's gemini-omni-flash-api skill says 10s; this 10–15s range may be refused. See the documented discrepancy before submitting.`);
  if (sourceMetadata) {
    if (task !== 'generate') warnings.push('Published generation aspect ratios are not verified for ' + task + '. Keep the source padded to a published generation shape for the first test; Nexus sends only explicitly permitted output controls. ' + VIDEO_TASK_GUIDE);
    const sourceRatio = sourceMetadata.width / sourceMetadata.height;
    const [w, h] = request.aspectRatio.split(':').map(Number);
    const outputShape = task === 'edit' || caps?.followsSource && task !== 'generate' ? `source ${sourceMetadata.width}:${sourceMetadata.height}` : request.aspectRatio;
    warnings.push(`Source shape ${sourceMetadata.width}x${sourceMetadata.height} (${sourceRatio.toFixed(4)}:1). Requested output shape ${outputShape}.`);
    if (Math.abs(sourceRatio - w / h) > 0.001) warnings.push(`Generation-shape caution (not verified for edit/extend): source ${sourceRatio.toFixed(4)}:1, generation setting ${request.aspectRatio}. Nexus does not crop or pad; prepare the source yourself first if framing must match.`);
  }
  if (hasSource) warnings.push(`Source size, resolution and frame-rate provider limits: not documented unless stated in ${caps?.limitSource}. Nexus caps do not guarantee provider acceptance.`);
  if (hasSource && caps?.followsSource && sourceMetadata && Math.min(sourceMetadata.width, sourceMetadata.height) > 720) warnings.push('This model downsizes input above 720p; source resolution will not be preserved.');
  const validationBasis: VideoValidationBasis = {
    ...controls.basis,
    model: { action: 'validated', scope: 'live model identity', basis: declaration?.fetchedAt ? declaration.url + ', fetched ' + declaration.fetchedAt : 'Local declaration only; live listing unavailable' },
    task: { action: 'sent', scope: 'model-wide supported_tasks', basis: declaration?.fetchedAt ? declaration.url + ', fetched ' + declaration.fetchedAt : 'Local declaration only; live listing unavailable' },
    prompt: { action: 'sent', scope: 'API request', basis: VIDEO_TASK_GUIDE + '; read 2026-12-11. Prompt nonempty checked locally.' },
    input_references: { action: refs.length ? 'sent' : 'omitted', scope: 'input modalities + reference transport documentation', basis: (declaration?.url ?? 'Local model declaration') + ', fetched ' + (declaration?.fetchedAt ?? 'not available') + '; https://openrouter.ai/docs/api_reference/videos#reference-urls, read 2026-12-11' },
    referenceImageCount: { action: 'validated', scope: 'Nexus conservative cap, provider documentation', basis: caps?.limitSource ?? 'Local model declaration; model-wide image support only. Task composition not verified.' },
    frame_images: { action: frames.length ? 'sent' : 'omitted', scope: 'model-wide frame roles', basis: 'Local composition restriction; live supported_frame_images. Source plus anchors refused, not assumed supported.' },
    provider: { action: 'sent', scope: 'routing data policy', basis: 'https://openrouter.ai/docs/guides/overview/multimodal/video-generation#provider-routing, read 2026-12-11. data_collection denies training unless caller opts out; not a retention guarantee.' },
    sourceMetadata: { action: sourceMetadata ? 'validated' : 'omitted', scope: sourceMetadata ? 'measured locally' : 'NOT RUN', basis: sourceMetadata ? 'MP4 video sample tables stsz/stz2/stts/stsd, not duration times assumed fps.' : 'Source measurement NOT RUN for URL-only dry runs. No frame count, timing, dimensions or byte hash is claimed.' },
    sourceLimits: { action: sourceMetadata ? 'validated' : 'omitted', scope: sourceMetadata ? 'provider documentation' : 'NOT VERIFIED', basis: sourceMetadata ? caps?.limitSource ?? 'No source limit documented' : 'Source measurement NOT RUN. Real submissions still enforce measured source limits before payment.' },
    bodyBytes: { action: 'validated', scope: 'Nexus safety limits', basis: 'Nexus limit (the provider publishes none): 12 MiB per local file, 20 MiB encoded UTF-8 JSON; exact base64 size before encoding.' },
  };
  const costExposure = editCostExposure(model, body, declaration, sourceMetadata);
  if (costExposure) warnings.push(costExposure.warning);
  return { validationBasis, declaration, sourceUrlCheck, body, assets, bodyBytes, sourceMetadata, sourceBytes, sourceSha256, warnings, costExposure, estimate: costExposure ? { currency: 'USD', amount: typeof costExposure.expected.amount === 'number' ? costExposure.expected.amount : null, basis: costExposure.expected.label + '. ' + costExposure.expected.formula + '. ' + costExposure.basis } : sourceUrlCheck && request.sourceUrlPreflightOnly ? { currency: 'USD', amount: null, basis: 'Source measurement NOT RUN: source length/size and price tier are not verified.' } : estimatePrice(model, request, sourceMetadata, images.length) };
}

function estimatePrice(model: VideoModelDeclaration, request: ResolvedVideoGenerationRequest, source: VideoMetadata | undefined, imageCount: number): PreparedVideoRequest['estimate'] {
  const skus = model.sourceVideo?.pricing;
  const basis = 'Snapshot rates from OpenRouter videos/models, read 2026-12-11. Estimate only; endpoint, minimum billing and input-video billing may differ. Final charge is usage.cost.';
  if (source && request.task === 'edit' && !model.sourceVideo?.followsSource) return { currency: 'USD', amount: null, basis: basis + ' Edit output resolution is not requested or verified; provider price tier is unknown. Source duration is ' + source.durationSeconds + 's.' };
  if (request.task === 'extend') return { currency: 'USD', amount: null, basis: `${basis} Extension billing on added versus combined duration is not documented for this route.` };
  if (!skus) return { currency: 'USD', amount: null, basis: 'Not documented in the local declaration. Read the live video model pricing_skus before submitting.' };
  const resolution = source && model.sourceVideo?.followsSource ? (Math.min(source.width, source.height) > 480 ? '720p' : '480p') : request.resolution;
  const seconds = source && model.sourceVideo?.editDuration === 'omit' ? source.durationSeconds : request.seconds ?? (request.task === 'edit' ? source?.durationSeconds : undefined);
  const rate = Number(skus[`duration_seconds_${resolution}`] ?? skus[`duration_seconds_with_audio_${resolution}`] ?? skus.duration_seconds_with_audio ?? (Number(skus.cents_per_second_output ?? skus[`cents_per_video_output_second_${resolution}`]) / 100));
  if (seconds === undefined || !Number.isFinite(rate)) return { currency: 'USD', amount: null, basis: `${basis} Output duration/rate unknown.` };
  const inputRate = Number(skus[`input_video_seconds_${resolution}`] ?? 0);
  return { currency: 'USD', amount: seconds * rate + (source?.durationSeconds ?? 0) * inputRate + imageCount * Number(skus.cents_per_image_input ?? 0) / 100, basis };
}

/** Serialize without a second complete base64 string or complete encoded body. */
export function serializeVideoRequest(prepared: PreparedVideoRequest): string {
  let template = JSON.stringify(prepared.body);
  const chunks: string[] = [];
  // Replace only complete JSON URL values; prompts can contain marker-like text.
  const pattern = /"url":"nexus-media-(\d+)"/g;
  let match: RegExpExecArray | null, start = 0;
  while ((match = pattern.exec(template))) {
    const asset = prepared.assets[Number(match[1])];
    chunks.push(template.slice(start, match.index), `"url":"data:${asset.mimeType};base64,`);
    const bytes = new Uint8Array(asset.bytes);
    for (let i = 0; i < bytes.length; i += 24576) {
      const block = bytes.slice(i, i + 24576);
      chunks.push(arrayBufferToBase64(block.buffer));
    }
    chunks.push('"'); start = match.index + match[0].length;
  }
  chunks.push(template.slice(start)); template = '';
  return chunks.join('');
}

export async function describeVideoRequest(prepared: PreparedVideoRequest): Promise<Record<string, unknown>> {
  const request = JSON.parse(JSON.stringify(prepared.body)) as Record<string, unknown>;
  // Avoid printing signed URLs (bearer secrets) and never include file bytes.
  const redact = async (value: unknown): Promise<unknown> => {
    if (typeof value === 'string' && /^https:\/\//.test(value)) return { transport: 'https', ...displayVideoUrl(value), sha256: await sha256(new TextEncoder().encode(value).buffer) };
    if (typeof value === 'string') {
      const asset = prepared.assets.find(a => a.marker === value);
      return asset ? { transport: 'data-url', mimeType: asset.mimeType, bytes: asset.bytes.byteLength, base64Bytes: 4 * Math.ceil(asset.bytes.byteLength / 3), sha256: asset.sha256 } : redactVideoUrlError(value);
    }
    if (Array.isArray(value)) return Promise.all(value.map(redact));
    if (value && typeof value === 'object') return Object.fromEntries(await Promise.all(Object.entries(value).map(async ([key, item]) => [key, await redact(item)])));
    return value;
  };
  return await redact(request) as Record<string, unknown>;
}
