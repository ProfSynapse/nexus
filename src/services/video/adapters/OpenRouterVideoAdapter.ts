import { requestUrl, Vault } from 'obsidian';
import { BRAND_NAME } from '../../../constants/branding';
import {
  getVideoModel,
  getUnavailableVideoModelReason,
  getVideoModelsForProvider,
  type VideoAspectRatio,
  type VideoModelDeclaration,
  type VideoProvider,
  type VideoResolution,
} from '../../llm/types/VideoTypes';
import type {
  PendingVideoGenerationJob,
  ResolvedVideoGenerationRequest,
  VideoGenerationAdapter,
  VideoGenerationAdapterResult,
  VideoGenerationJobCheck,
} from '../VideoGenerationTypes';
import { VideoGenerationTimeoutError } from '../VideoGenerationTypes';
import {
  getNumber,
  getString,
  isRecord,
  sleep,
} from './videoAdapterUtils';
import { ProviderHttpClient, ProviderHttpError } from '../../llm/adapters/shared/ProviderHttpClient';
import { prepareOpenRouterVideo, serializeVideoRequest, type PreparedVideoRequest } from '../OpenRouterVideoRequest';
import { redactVideoUrlError } from '../PublicVideoUrl';
import { resolveVideoBilling, type VideoBilling } from '../VideoBilling';
import { VIDEO_MODELS_URL, VideoSubmissionError, videoRequestShape } from '../VideoRequestEvidence';

export interface OpenRouterVideoAdapterConfig {
  apiKey: string;
  vault: Vault;
  httpReferer?: string;
  xTitle?: string;
}

interface OpenRouterVideoModelMetadata {
  id: string;
  declaration?: Record<string, unknown>;
  name?: string;
  supported_resolutions?: string[];
  supported_aspect_ratios?: string[];
  supported_durations?: number[];
  generate_audio?: boolean;
  supported_tasks?: string[];
  input_modalities?: string[];
  supported_frame_images?: string[];
}

interface OpenRouterVideoJob {
  id?: string;
  status?: string;
  polling_url?: string;
  unsigned_urls?: string[];
  output_url?: string;
  url?: string;
  error?: unknown;
  generationId?: string;
  usage?: unknown;
}

export class OpenRouterVideoAdapter implements VideoGenerationAdapter {
  readonly provider: VideoProvider = 'openrouter';
  private readonly baseUrl = 'https://openrouter.ai/api/v1';
  private readonly httpReferer: string;
  private readonly xTitle: string;
  private modelCache: OpenRouterVideoModelMetadata[] | null = null;
  private modelCacheTimestamp = 0;
  private readonly cacheTtlMs = 10 * 60 * 1000;
  private liveMetadata = false;

  constructor(private config: OpenRouterVideoAdapterConfig) {
    this.httpReferer = config.httpReferer?.trim() || 'https://synapticlabs.ai';
    this.xTitle = config.xTitle?.trim() || BRAND_NAME;
  }

  isAvailable(): boolean {
    return this.config.apiKey.trim().length > 0;
  }

  async generate(request: ResolvedVideoGenerationRequest): Promise<VideoGenerationAdapterResult> {
    if (!this.isAvailable()) {
      throw new Error('OpenRouter video generation is not configured.');
    }

    const unavailable = getUnavailableVideoModelReason('openrouter', request.model);
    if (unavailable) throw new Error(unavailable);
    request.prepared ??= await this.prepareRequest(request);

    const started = Date.now();
    let job = await this.submitJob(request);
    if (!job.id && !job.polling_url) {
      throw new Error('OpenRouter video generation did not return a job ID or polling URL.');
    }

    try {
      await request.onJobAccepted?.({ provider: this.provider, model: request.model, providerJobId: job.id!, pollingUrl: job.polling_url, outputPath: '', request: { task: request.task ?? 'generate', submissionOutcome: 'accepted', acceptedAt: new Date().toISOString(), requestShape: videoRequestShape(request.prepared.body), requestKeys: Object.keys(request.prepared.body).sort() } });
    } catch (error) {
      throw new VideoGenerationTimeoutError('Provider accepted the job but local job persistence failed. Do not resubmit: ' + String(error), {
        provider: this.provider, model: request.model, providerJobId: job.id, pollingUrl: job.polling_url, timeoutMs: request.timeoutMs,
      });
    }
    while (!this.isTerminalStatus(job.status)) {
      if (Date.now() - started > request.timeoutMs) {
        throw new VideoGenerationTimeoutError(
          `OpenRouter video generation timed out after ${Math.round(request.timeoutMs / 1000)} seconds. ` +
          `Job ID: ${job.id || 'unknown'}. Polling URL: ${job.polling_url || 'unknown'}.`,
          {
            provider: this.provider,
            model: request.model,
            providerJobId: job.id,
            pollingUrl: job.polling_url,
            timeoutMs: request.timeoutMs,
            request: {
              seconds: request.seconds,
              aspectRatio: request.aspectRatio,
              resolution: request.resolution,
            },
          }
        );
      }

      await sleep(request.pollIntervalMs);
      try { job = await this.pollJob(job); } catch (error) {
        throw new VideoGenerationTimeoutError('Accepted job cannot be polled now; check it later without submitting again. ' + String(error), {
          provider: this.provider, model: request.model, providerJobId: job.id, pollingUrl: job.polling_url, timeoutMs: request.timeoutMs,
        });
      }
    }

    if (job.status !== 'completed') {
      throw new Error(`OpenRouter video generation failed with status "${job.status || 'unknown'}": ${this.formatJobError(job.error)}`);
    }

    let videoData: ArrayBuffer;
    try { videoData = await this.downloadVideo(job); } catch (error) {
      throw new VideoGenerationTimeoutError('Job completed but download failed; check the saved job to retry download, not generation. ' + String(error), {
        provider: this.provider, model: request.model, providerJobId: job.id, pollingUrl: job.polling_url, timeoutMs: request.timeoutMs,
      });
    }
    return {
      videoData,
      mimeType: 'video/mp4',
      providerJobId: job.id,
      pollingUrl: job.polling_url,
      durationSeconds: request.seconds,
      billing: await this.readGenerationBilling(job),
    };
  }

  async checkJob(job: PendingVideoGenerationJob): Promise<VideoGenerationJobCheck> {
    if (!this.isAvailable()) {
      throw new Error('OpenRouter video generation is not configured.');
    }

    const providerJob: OpenRouterVideoJob = {
      id: job.providerJobId,
      polling_url: job.pollingUrl,
    };
    const current = await this.pollJob(providerJob);

    if (!this.isTerminalStatus(current.status)) {
      return {
        status: 'in_progress',
        providerJobId: current.id || job.providerJobId,
        pollingUrl: current.polling_url || job.pollingUrl,
      };
    }

    if (current.status !== 'completed') {
      return {
        status: 'failed',
        providerJobId: current.id || job.providerJobId,
        pollingUrl: current.polling_url || job.pollingUrl,
        error: `OpenRouter video generation failed with status "${current.status || 'unknown'}": ${this.formatJobError(current.error)}`,
      };
    }

    const videoData = await this.downloadVideo(current);
    return {
      status: 'completed',
      result: {
        videoData,
        mimeType: 'video/mp4',
        providerJobId: current.id || job.providerJobId,
        pollingUrl: current.polling_url || job.pollingUrl,
        durationSeconds: job.request?.seconds,
        billing: await this.readGenerationBilling(current),
      },
    };
  }

  /** Metadata only: no video download, prompt or media resubmission. */
  async lookupBilling(providerJobId: string, pollingUrl?: string): Promise<VideoBilling> {
    try { return await this.readGenerationBilling(await this.pollJob({ id: providerJobId, polling_url: pollingUrl })); }
    catch { return this.readGenerationBilling({ id: providerJobId }); }
  }

  private async readGenerationBilling(job: OpenRouterVideoJob): Promise<VideoBilling> {
    const id = job.generationId ?? job.id;
    if (!id) return resolveVideoBilling(job.usage, undefined, undefined, 'No generation id available');
    try {
      const response = await ProviderHttpClient.requestOk({ provider: 'openrouter', operation: 'video billing metadata',
        url: this.baseUrl + '/generation?id=' + encodeURIComponent(id), method: 'GET',
        headers: { Authorization: 'Bearer ' + this.config.apiKey }, timeoutMs: 10_000, retries: 0 });
      const data = isRecord(response.json) && isRecord(response.json.data) ? response.json.data : undefined;
      if (data?.id !== id) return resolveVideoBilling(job.usage, undefined, id, 'Generation record identity missing or mismatched');
      return resolveVideoBilling(job.usage, response.json, id);
    } catch { return resolveVideoBilling(job.usage, undefined, id, 'Read failed; no submission was retried'); }
  }

  async listModels(): Promise<VideoModelDeclaration[]> {
    const metadata = await this.fetchModelMetadata();
    return metadata.map(model => ({
      provider: 'openrouter',
      id: model.id,
      name: model.name || model.id,
      execution: 'long-running-operation',
      ...getVideoModel('openrouter', model.id),
      supportsReferenceImage: getVideoModel('openrouter', model.id)?.supportsReferenceImage ?? false,
      supportsAudioPrompting: model.generate_audio === true,
      aspectRatios: this.asAspectRatios(model.supported_aspect_ratios),
      resolutions: this.asResolutions(model.supported_resolutions),
      durations: model.supported_durations,
      defaultAspectRatio: this.asAspectRatios(model.supported_aspect_ratios)[0] || '16:9',
      defaultResolution: this.asResolutions(model.supported_resolutions)[0] || '720p',
    }));
  }

  async prepareRequest(request: ResolvedVideoGenerationRequest): Promise<PreparedVideoRequest> {
    request.task ??= request.sourceVideoPath || request.sourceVideoUrl ? 'edit' : 'generate';
    const models = await this.fetchModelMetadata();
    const model = models.find(candidate => candidate.id === request.model);
    if (request.sourceVideoPath || request.sourceVideoUrl || request.task === 'edit' || request.task === 'extend') {
      if (!this.liveMetadata || !model || !model.input_modalities?.includes('video') || !model.supported_tasks?.includes(request.task ?? 'edit')) {
        throw new Error('Live video listing no longer confirms this source/task, or could not be read. No paid call was made. Refresh model declarations before trying again.');
      }
    }
    for (const role of [request.firstFrameImage ? 'first_frame' : undefined, request.lastFrameImage ? 'last_frame' : undefined]) {
      if (role && (!this.liveMetadata || !model?.supported_frame_images?.includes(role))) throw new Error('Live listing no longer advertises the requested frame image. No paid call was made.');
    }
    if ((request.referenceImage || request.referenceImages?.length) && this.liveMetadata && !model?.input_modalities?.includes('image')) throw new Error('Live model listing does not declare image input. No paid call was made.');
    return prepareOpenRouterVideo(this.config.vault, request, {
      url: VIDEO_MODELS_URL,
      fetchedAt: this.liveMetadata ? new Date(this.modelCacheTimestamp).toISOString() : undefined,
      model: this.liveMetadata ? model?.declaration : undefined,
      unavailable: this.liveMetadata ? undefined : 'Live listing could not be read; local fallback is not provider acceptance.',
    });
  }

  private async submitJob(request: ResolvedVideoGenerationRequest): Promise<OpenRouterVideoJob> {
    const prepared = request.prepared ?? await prepareOpenRouterVideo(this.config.vault, request);
    const submittedAt = new Date().toISOString();
    try {
      const response = await ProviderHttpClient.requestOk({
        provider: 'openrouter', operation: 'video submission', timeoutMs: 120_000,
        url: this.baseUrl + '/videos', method: 'POST', headers: this.getHeaders(),
        body: serializeVideoRequest(prepared), retries: 0,
      });
      return this.asJob(response.json);
    } catch (error) {
      if (!(error instanceof ProviderHttpError)) throw error;
      const status = error.response.status;
      let message = redactVideoUrlError(error.technicalMessage, request.sourceVideoUrl);
      const providerMessage = isRecord(error.response.json) && isRecord(error.response.json.error) ? redactVideoUrlError(getString(error.response.json.error.message) ?? message, request.sourceVideoUrl) : message;
      const offendingFields = ['aspect_ratio', 'resolution', 'size', 'duration', 'generate_audio', 'fps', 'seed', 'input_references', 'frame_images'].filter(field => providerMessage.includes(field));
      if (offendingFields.length) message = 'Provider refused field(s) ' + offendingFields.join(', ') + ' for ' + request.model + ' task ' + (request.task ?? 'generate') + ': ' + providerMessage;
      if (status === 404 && request.allowTraining !== true) message += '. No eligible video endpoint satisfied routing (including provider.data_collection=deny). No training-capable fallback was attempted.';
      if ([400, 413, 422].includes(status)) message += '. Sent source bytes: ' + (prepared.sourceBytes ?? 0) + '; request UTF-8 bytes: ' + prepared.bodyBytes + '. Provider input/body limit is not documented. For size refusals reduce media or use caller HTTPS. OpenRouter documents submit 4xx as not billed.';
      if (status >= 500) message += '. Submission outcome is unknown and may be billed. Inspect OpenRouter activity before any new submission.';
      message += ' No automatic resubmission was attempted; the caller decides whether to retry.';
      throw new VideoSubmissionError(message, { model: request.model, task: request.task ?? 'generate', httpStatus: status, providerMessage,
        submittedAt, requestKeys: Object.keys(prepared.body).sort(), requestShape: videoRequestShape(prepared.body), offendingFields });
    }

  }

  private async pollJob(job: OpenRouterVideoJob): Promise<OpenRouterVideoJob> {
    const url = job.polling_url || `${this.baseUrl}/videos/${encodeURIComponent(job.id || '')}`;
    // polling_url is taken verbatim from the provider response body. Only attach
    // the Bearer key when the resolved URL is an OpenRouter API endpoint; any
    // other host is fetched without the credential (SEC-M2). Mirrors the
    // allowlist used by downloadVideo below.
    const shouldAuthorize = this.isOpenRouterUrl(url);
    const response = await ProviderHttpClient.requestOk({
      provider: 'openrouter',
      operation: 'video polling',
      url,
      method: 'GET',
      headers: shouldAuthorize ? this.getHeaders() : undefined,
    });


    const current = this.asJob(response.json);
    return { ...current, id: current.id || job.id, polling_url: current.polling_url || job.polling_url };
  }

  private async downloadVideo(job: OpenRouterVideoJob): Promise<ArrayBuffer> {
    const unsignedUrl = job.unsigned_urls?.find(url => url.trim().length > 0);
    const url = unsignedUrl || job.output_url || job.url || `${this.baseUrl}/videos/${encodeURIComponent(job.id || '')}/content?index=0`;
    // Attach the key only for OpenRouter API endpoints; when no unsigned_url was
    // returned the fallback URL is always OpenRouter-hosted, so authorize it too.
    const shouldAuthorize = !unsignedUrl || this.isOpenRouterUrl(url);
    const response = await ProviderHttpClient.requestOk({
      provider: 'openrouter',
      operation: 'video download',
      timeoutMs: 300_000,
      responseType: 'binary',
      url,
      method: 'GET',
      headers: shouldAuthorize ? this.getHeaders() : undefined,
    });


    return response.arrayBuffer;
  }

  private async fetchModelMetadata(): Promise<OpenRouterVideoModelMetadata[]> {
    const now = Date.now();
    if (this.modelCache && now - this.modelCacheTimestamp < this.cacheTtlMs) {
      return this.modelCache;
    }

    try {
      const response = await requestUrl({
        url: `${this.baseUrl}/videos/models`,
        method: 'GET',
      });

      if (response.status < 200 || response.status >= 300) {
        throw new Error(response.text || `HTTP ${response.status}`);
      }

      const data = isRecord(response.json) && Array.isArray(response.json.data) ? response.json.data : [];
      this.modelCache = data
        .map(item => this.asModelMetadata(item))
        .filter((item): item is OpenRouterVideoModelMetadata => item !== null);
      this.modelCacheTimestamp = now;
      this.liveMetadata = true;
      return this.modelCache;
    } catch {
      this.liveMetadata = false;
      this.modelCache = getVideoModelsForProvider('openrouter').map(model => ({
        id: model.id,
        name: model.name,
        supported_resolutions: model.resolutions,
        supported_aspect_ratios: model.aspectRatios,
        supported_durations: model.durations,
        generate_audio: model.supportsAudioPrompting,
      }));
      this.modelCacheTimestamp = now;
      return this.modelCache;
    }
  }

  private getHeaders(): Record<string, string> {
    return {
      Authorization: `Bearer ${this.config.apiKey}`,
      'Content-Type': 'application/json',
      'HTTP-Referer': this.httpReferer,
      'X-Title': this.xTitle,
    };
  }

  /**
   * Whether `url` is an OpenRouter API endpoint that should receive the Bearer
   * key. Used to gate credential attachment on URLs taken from the provider
   * response body (polling_url, output_url) so the key is never sent to an
   * arbitrary host.
   *
   * Matches by URL ORIGIN (https + exact hostname), not substring, so neither a
   * suffix host (`openrouter.ai.evil.com`) nor a userinfo trick
   * (`https://openrouter.ai/api/v1@evil.com/`) can smuggle the credential to an
   * attacker host. An unparseable URL is treated as off-allowlist.
   */
  private isOpenRouterUrl(url: string): boolean {
    try {
      const parsed = new URL(url);
      return parsed.protocol === 'https:'
        && parsed.hostname === 'openrouter.ai'
        && parsed.pathname.startsWith('/api/');
    } catch {
      return false;
    }
  }

  private asJob(value: unknown): OpenRouterVideoJob {
    if (!isRecord(value)) {
      throw new Error('OpenRouter video generation returned an invalid job response.');
    }

    const unsignedValue = value.unsigned_urls;
    return {
      id: getString(value.id),
      status: getString(value.status),
      polling_url: getString(value.polling_url),
      unsigned_urls: Array.isArray(unsignedValue) ? unsignedValue.filter((item): item is string => typeof item === 'string') : undefined,
      output_url: getString(value.output_url),
      url: getString(value.url),
      error: value.error,
      generationId: getString(value.generation_id),
      usage: value.usage,
    };
  }

  private asModelMetadata(value: unknown): OpenRouterVideoModelMetadata | null {
    if (!isRecord(value)) {
      return null;
    }

    const id = getString(value.id);
    if (!id) {
      return null;
    }

    return {
      id,
      declaration: value,
      name: getString(value.name),
      supported_resolutions: toStringArray(value.supported_resolutions),
      supported_aspect_ratios: toStringArray(value.supported_aspect_ratios),
      supported_durations: toNumberArray(value.supported_durations),
      generate_audio: value.generate_audio === true,
      supported_tasks: toStringArray(value.supported_tasks),
      supported_frame_images: toStringArray(value.supported_frame_images),
      input_modalities: Array.isArray(value.input_modalities) ? value.input_modalities.filter(isRecord).map(item => getString(item.type)).filter((type): type is string => !!type) : undefined,
    };
  }

  private isTerminalStatus(status: string | undefined): boolean {
    return status === 'completed' || status === 'failed' || status === 'cancelled' || status === 'canceled' || status === 'expired';
  }

  private formatJobError(error: unknown): string {
    if (!error) {
      return 'Unknown error';
    }
    if (typeof error === 'string') {
      return redactVideoUrlError(error);
    }
    if (isRecord(error)) {
      return redactVideoUrlError(getString(error.message) || JSON.stringify(error));
    }
    return 'Unknown error';
  }

  private asAspectRatios(values: string[] | undefined): VideoAspectRatio[] {
    const allowed: VideoAspectRatio[] = ['16:9', '9:16', '1:1'];
    return (values ?? []).filter((value): value is VideoAspectRatio => allowed.includes(value as VideoAspectRatio));
  }

  private asResolutions(values: string[] | undefined): VideoResolution[] {
    const allowed: VideoResolution[] = ['360p', '480p', '720p', '1080p', '2k', '4k'];
    return (values ?? [])
      .map(value => value === '4K' ? '4k' : value === '2K' ? '2k' : value)
      .filter((value): value is VideoResolution => allowed.includes(value as VideoResolution));
  }
}

function toStringArray(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) {
    return undefined;
  }
  return value.filter((item): item is string => typeof item === 'string');
}

function toNumberArray(value: unknown): number[] | undefined {
  if (!Array.isArray(value)) {
    return undefined;
  }
  return value.map(getNumber).filter((item): item is number => item !== undefined);
}
