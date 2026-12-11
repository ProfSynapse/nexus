import { App, normalizePath, TFolder, Vault } from 'obsidian';
import type { LLMProviderSettings } from '../../types/llm/ProviderTypes';
import { tryResolveVaultPath } from '../../core/vaultPath';
import { getBuildIdentity, parseBuildIdentity } from '../../utils/buildIdentity';
import {
  buildVideoProviderAvailability,
  resolveDefaultVideoSelection,
  type VideoAspectRatio,
  type VideoModelDeclaration,
  type VideoProvider,
  type VideoResolution,
} from '../llm/types/VideoTypes';
import {
  describeRetiredModelSubstitution,
  findRetiredVideoModelProvider,
  getRetiredVideoModel,
} from '../llm/types/RetiredMediaModels';
import { GoogleVideoAdapter } from './adapters/GoogleVideoAdapter';
import { OpenRouterVideoAdapter } from './adapters/OpenRouterVideoAdapter';
import { sleep } from './adapters/videoAdapterUtils';
import type {
  GenerateVideoRequest,
  GenerateVideoResult,
  PendingVideoGenerationJob,
  ResolvedVideoGenerationRequest,
  VideoGenerationAdapter,
  VideoGenerationAdapterResult,
  VideoGenerationCheckOptions,
  VideoGenerationFinalizeResult,
} from './VideoGenerationTypes';
import { readMp4Metadata, videoTimingWarnings, type VideoMetadata } from './Mp4Metadata';
import { describeVideoRequest } from './OpenRouterVideoRequest';
import { ArtifactJobStore } from '../artifacts/ArtifactJobStore';
import { resolveVideoBilling, videoCostFields } from './VideoBilling';
import { summarizeVideoRequest, videoOutputControls } from './VideoJobSummary';
import { videoRequestShape } from './VideoRequestEvidence';
import { VideoGenerationTimeoutError } from './VideoGenerationTypes';

export interface VideoGenerationServiceOptions {
  llmSettings: LLMProviderSettings | null;
  artifactJobsPath?: string;
}

export class VideoGenerationService {
  private adapters = new Map<VideoProvider, VideoGenerationAdapter>();

  constructor(
    private app: App,
    private vault: Vault,
    private options: VideoGenerationServiceOptions
  ) {
    this.initializeAdapters();
  }

  async dryRun(request: GenerateVideoRequest): Promise<Record<string, unknown>> {
    const resolved = this.resolveRequest(request);
    if (resolved.provider !== 'openrouter') throw new Error('dryRun is currently supported for OpenRouter video requests only.');
    const outputPath = this.normalizeOutputPath(request.outputPath);
    this.validateOutputExtension(outputPath);
    this.assertOutputAvailable(outputPath, request.overwrite);
    const adapter = this.adapters.get('openrouter');
    if (!(adapter instanceof OpenRouterVideoAdapter)) throw new Error('OpenRouter video provider is not configured.');
    resolved.sourceUrlPreflightOnly = true;
    const prepared = await adapter.prepareRequest(resolved);
    const shape = videoRequestShape(prepared.body);
    const records = await new ArtifactJobStore(this.vault, this.options.artifactJobsPath).list();
    const accepted = records.find(job => job.kind === 'video' && job.provider === resolved.provider && job.model === resolved.model && job.request?.task === (resolved.task ?? 'generate') && job.request?.submissionOutcome === 'accepted' && JSON.stringify(job.request.requestShape) === JSON.stringify(shape));
    const acceptance = accepted
      ? 'provider acceptance: matches a shape accepted on ' + (typeof accepted.request?.acceptedAt === 'string' ? accepted.request.acceptedAt : accepted.createdAt) + '. Keys and value kinds only; content, values, provider routing and successful completion are NOT verified.'
      : 'provider acceptance: NOT VERIFIED for this model and task';
    return { status: 'dry_run', pluginBuild: getBuildIdentity(), path: outputPath, provider: resolved.provider, model: resolved.model,
      acceptance, requestShape: shape, validationBasis: prepared.validationBasis, declaration: prepared.declaration,
      refusalCount: records.filter(job => job.model === resolved.model && job.request?.task === (resolved.task ?? 'generate') && job.request?.submissionOutcome === 'refused').length,
      request: await describeVideoRequest(prepared), requestBytes: prepared.bodyBytes,
      sourceUrlCheck: prepared.sourceUrlCheck ? { ...prepared.sourceUrlCheck, path: '[redacted]', query: '[redacted]' } : undefined, sourceMetadata: prepared.sourceMetadata, sourceBytes: prepared.sourceBytes, sourceSha256: prepared.sourceSha256, warnings: prepared.warnings, priceEstimate: prepared.estimate, costExposure: prepared.costExposure,
      note: 'No paid submission, upload or output write. URL-only dry runs check public DNS without fetching the source path; measurement NOT RUN; reference bytes and signed URLs are redacted.' };
  }

  async generate(request: GenerateVideoRequest): Promise<GenerateVideoResult> {
    const resolved = this.resolveRequest(request);
    const adapter = this.adapters.get(resolved.provider);

    if (!adapter || !adapter.isAvailable()) {
      throw new Error(`Video provider "${resolved.provider}" is not configured or not enabled.`);
    }

    const outputPath = this.normalizeOutputPath(request.outputPath);
    this.validateOutputExtension(outputPath);

    this.assertOutputAvailable(outputPath, request.overwrite);
    if (adapter instanceof OpenRouterVideoAdapter) resolved.prepared = await adapter.prepareRequest(resolved);
    const summary = summarizeVideoRequest(resolved);
    resolved.onJobAccepted = request.onJobAccepted ? job => request.onJobAccepted!({ ...job, outputPath, overwrite: request.overwrite, request: { ...summary, ...job.request } }) : undefined;
    let result: VideoGenerationAdapterResult;
    try {
      result = await adapter.generate(resolved);
    } catch (error) {
      if (error instanceof VideoGenerationTimeoutError) {
        throw new VideoGenerationTimeoutError(error.message, { ...error.details, outputPath, request: { ...error.details.request, ...summary } });
      }
      throw error;
    }

    await this.writeVideo(outputPath, result.videoData, request.overwrite === true);

    const measurements = this.measureResult(result.videoData, resolved.prepared?.sourceMetadata, resolved.prepared?.warnings);
    return {
      ...measurements,
      pluginBuild: summary.pluginBuild,
      status: 'completed',
      path: outputPath,
      provider: resolved.provider,
      model: resolved.model,
      mimeType: result.mimeType,
      promptLength: request.prompt.length,
      videoSize: result.videoData.byteLength,
      ...videoCostFields(result.billing, result.costUSD),
      durationSeconds: measurements.outputMetadata?.durationSeconds,
      ...videoOutputControls(summary),
      providerJobId: result.providerJobId,
      pollingUrl: result.pollingUrl,
      ...(resolved.retiredModel ? { requestedModel: resolved.retiredModel.id } : {}),
      note: resolved.retiredModel
        ? `Video generation completed and saved to ${outputPath}. ${describeRetiredModelSubstitution(resolved.retiredModel)}`
        : `Video generation completed and saved to ${outputPath}.`,
    };
  }

  async finalizePendingJob(
    job: PendingVideoGenerationJob,
    options: VideoGenerationCheckOptions = {}
  ): Promise<VideoGenerationFinalizeResult> {
    const adapter = this.adapters.get(job.provider);
    if (!adapter || !adapter.isAvailable()) {
      throw new Error(`Video provider "${job.provider}" is not configured or not enabled.`);
    }

    const outputPath = this.normalizeOutputPath(job.outputPath);
    this.validateOutputExtension(outputPath);

    const started = Date.now();
    const timeoutMs = options.timeoutMs ?? 30_000;
    const pollIntervalMs = options.pollIntervalMs ?? 5_000;
    let latestProviderJobId = job.providerJobId;
    let latestPollingUrl = job.pollingUrl;

    while (Date.now() - started <= timeoutMs) {
      const check = await adapter.checkJob({
        ...job,
        outputPath,
        providerJobId: latestProviderJobId,
        pollingUrl: latestPollingUrl,
      });

      if (check.status === 'completed') {
        await this.writeVideo(outputPath, check.result.videoData, job.overwrite === true);
        const measurements = this.measureResult(check.result.videoData, job.request?.sourceMetadata, job.request?.warnings);
        return {
          ...measurements,
          pluginBuild: parseBuildIdentity(job.request?.pluginBuild),
          status: 'completed',
          path: outputPath,
          provider: job.provider,
          model: job.model || '',
          mimeType: check.result.mimeType,
          promptLength: 0,
          videoSize: check.result.videoData.byteLength,
          ...videoCostFields(check.result.billing, check.result.costUSD),
          durationSeconds: measurements.outputMetadata?.durationSeconds,
          ...videoOutputControls(job.request ?? {}),
          providerJobId: check.result.providerJobId || latestProviderJobId,
          pollingUrl: check.result.pollingUrl || latestPollingUrl,
          note: `Video generation completed and saved to ${outputPath}.`,
        };
      }

      if (check.status === 'failed') {
        return {
          status: 'failed',
          pluginBuild: parseBuildIdentity(job.request?.pluginBuild),
          path: outputPath,
          provider: job.provider,
          model: job.model,
          providerJobId: check.providerJobId || latestProviderJobId,
          pollingUrl: check.pollingUrl || latestPollingUrl,
          error: check.error,
          note: `Video generation failed before it could be saved to ${outputPath}.`,
        };
      }

      latestProviderJobId = check.providerJobId || latestProviderJobId;
      latestPollingUrl = check.pollingUrl || latestPollingUrl;

      if (Date.now() - started + pollIntervalMs > timeoutMs) {
        break;
      }
      await sleep(pollIntervalMs);
    }

    return {
      status: 'in_progress',
      pluginBuild: parseBuildIdentity(job.request?.pluginBuild),
      path: outputPath,
      provider: job.provider,
      model: job.model,
      providerJobId: latestProviderJobId,
      pollingUrl: latestPollingUrl,
      note: `Video generation is still running. The requested output path is ${outputPath}; check this job again later to save the completed media there.`,
    };
  }

  async refreshCompletedBilling(job: PendingVideoGenerationJob, result: Record<string, unknown>): Promise<Record<string, unknown>> {
    const adapter = this.adapters.get(job.provider);
    const billing = adapter instanceof OpenRouterVideoAdapter ? await adapter.lookupBilling(job.providerJobId, job.pollingUrl)
      : job.provider === 'openrouter' ? resolveVideoBilling(undefined, undefined, job.providerJobId, 'OpenRouter billing provider is not configured') : undefined;
    const rest = { ...result };
    delete rest.aspectRatio;
    delete rest.resolution;
    const fallback = typeof result.costUSD === 'number' ? result.costUSD : undefined;
    return { ...rest, pluginBuild: parseBuildIdentity(job.request?.pluginBuild ?? result.pluginBuild), ...videoCostFields(billing, fallback), ...videoOutputControls(job.request ?? {}) };
  }

  hasAvailableProviders(): boolean {
    return this.adapters.size > 0;
  }

  getInitializedProviders(): VideoProvider[] {
    return Array.from(this.adapters.keys());
  }

  getSupportedModelIds(provider: VideoProvider): string[] {
    return buildVideoProviderAvailability(this.options.llmSettings)
      .find(item => item.provider === provider)
      ?.models.map(model => model.id) ?? [];
  }

  async getModelsForProvider(provider: VideoProvider): Promise<VideoModelDeclaration[]> {
    const adapter = this.adapters.get(provider);
    if (provider === 'openrouter' && adapter instanceof OpenRouterVideoAdapter) {
      return adapter.listModels();
    }

    return buildVideoProviderAvailability(this.options.llmSettings)
      .find(item => item.provider === provider)
      ?.models ?? [];
  }

  resolveRequest(request: GenerateVideoRequest): ResolvedVideoGenerationRequest {
    if (!request.prompt.trim()) {
      throw new Error('Prompt is required.');
    }

    // A caller (saved prompt, agent, older workflow) may still name a retired
    // id. Swap it for the provider's documented successor and say so in the
    // result, rather than failing on an id the catalog no longer lists.
    const requestedProvider = request.provider || findRetiredVideoModelProvider(request.model);
    const retiredModel = getRetiredVideoModel(requestedProvider, request.model);
    const availability = buildVideoProviderAvailability(this.options.llmSettings);
    const selection = resolveDefaultVideoSelection(
      this.options.llmSettings,
      retiredModel ? requestedProvider : request.provider,
      retiredModel ? retiredModel.replacement : request.model,
      availability
    );

    if (selection.status !== 'resolved' || !selection.provider || !selection.model || !selection.modelDeclaration) {
      throw new Error(selection.reason ?? 'No video provider/model available. Configure a video provider in default settings.');
    }

    const model = selection.modelDeclaration;
    if (request.task && !['generate', 'edit', 'extend'].includes(request.task)) throw new Error('task must be generate, edit or extend.');
    const hasSource = !!(request.sourceVideoPath || request.sourceVideoUrl);
    if (selection.provider !== 'openrouter' && (hasSource || request.task || request.referenceImages || request.firstFrameImage || request.lastFrameImage || request.seed !== undefined || request.allowTraining !== undefined)) throw new Error('Source video, task, frames, seed and routing controls are currently supported through OpenRouter only.');
    if (request.sourceVideoPath && !model.sourceVideo?.transports.includes('data-url')) {
      const alternatives = availability.filter(p => p.enabled && p.configured).flatMap(p => p.models).filter(m => m.sourceVideo?.transports.includes('data-url')).map(m => m.id);
      throw new Error('This model needs a public HTTPS address. Nexus will not publish the file for you. Configured models that accept vault files: ' + (alternatives.join(', ') || 'none') + '.');
    }
    const sourceGeometry = hasSource && request.task !== 'generate';
    const aspectRatio = sourceGeometry && request.aspectRatio === undefined ? model.defaultAspectRatio : this.resolveAspectRatio(request.aspectRatio, model);
    const resolution = sourceGeometry && request.resolution === undefined ? model.defaultResolution : this.resolveResolution(request.resolution, model);

    if (request.seconds !== undefined && (!Number.isFinite(request.seconds) || !Number.isInteger(request.seconds) || request.seconds <= 0)) {
      throw new Error('seconds must be a positive whole number of seconds; fractional durations (for example 5.1) are not accepted. Omit seconds only where the task documentation allows it.');
    }

    if (request.seconds !== undefined && model.durations && !model.durations.includes(request.seconds)) throw new Error('Unsupported seconds for this model. Supported: ' + model.durations.join(', ') + '.');
    if (!sourceGeometry && model.audioAlwaysOn && request.generateAudio === false) {
      throw new Error('Video model "' + model.id + '" always generates audio and has no option to turn it off. Omit generateAudio, or describe a silent scene in the prompt.');
    }

    if (request.referenceImage && !model.supportsReferenceImage) {
      throw new Error(`Video model "${model.id}" does not support reference images.`);
    }

    if (request.negativePrompt?.trim() && !model.negativePrompt) {
      throw new Error(`Video model "${model.id}" does not support a negative prompt. Describe what you want in the prompt instead.`);
    }

    return {
      sourceVideoPath: request.sourceVideoPath,
      sourceVideoUrl: request.sourceVideoUrl,
      task: request.task ?? (hasSource ? 'edit' : undefined),
      referenceImages: request.referenceImages,
      firstFrameImage: request.firstFrameImage,
      lastFrameImage: request.lastFrameImage,
      seed: request.seed,
      allowTraining: request.allowTraining,
      explicitOutputControls: request.aspectRatio !== undefined || request.resolution !== undefined,
      explicitControls: { resolution: request.resolution !== undefined, aspect_ratio: request.aspectRatio !== undefined,
        duration: request.seconds !== undefined, generate_audio: request.generateAudio !== undefined, seed: request.seed !== undefined },
      prompt: request.prompt,
      provider: selection.provider,
      model: selection.model,
      aspectRatio,
      resolution,
      seconds: request.seconds,
      referenceImage: request.referenceImage,
      generateAudio: request.generateAudio,
      negativePrompt: request.negativePrompt,
      pollIntervalMs: request.pollIntervalMs ?? 10_000,
      timeoutMs: request.timeoutMs ?? 10 * 60_000,
      ...(request.signal ? { signal: request.signal } : {}),
      ...(retiredModel ? { retiredModel } : {}),
    };
  }

  private assertOutputAvailable(path: string, overwrite?: boolean): void {
    if (this.vault.getAbstractFileByPath(path) && !overwrite) throw new Error('File already exists at ' + path + '. Set overwrite: true to replace.');
  }

  private measureResult(bytes: ArrayBuffer, source?: VideoMetadata, warnings: string[] = []): Pick<GenerateVideoResult, 'sourceMetadata' | 'outputMetadata' | 'warnings'> {
    let output: VideoMetadata | undefined;
    const notes = Array.isArray(warnings) ? [...warnings] : [];
    try { output = readMp4Metadata(bytes); } catch (error) {
      notes.push('Output saved, but MP4 measurements unavailable: ' + (error instanceof Error ? error.message : String(error)) + ' Do not assume frame-exact alignment.');
    }
    return { sourceMetadata: source, outputMetadata: output, warnings: [...notes, ...videoTimingWarnings(source, output)] };
  }

  private initializeAdapters(): void {
    const googleConfig = this.options.llmSettings?.providers?.google;
    if (googleConfig?.enabled && googleConfig.apiKey?.trim()) {
      this.adapters.set('google', new GoogleVideoAdapter({
        apiKey: googleConfig.apiKey,
        vault: this.vault,
      }));
    }

    const openRouterConfig = this.options.llmSettings?.providers?.openrouter;
    if (openRouterConfig?.enabled && openRouterConfig.apiKey?.trim()) {
      this.adapters.set('openrouter', new OpenRouterVideoAdapter({
        apiKey: openRouterConfig.apiKey,
        vault: this.vault,
        httpReferer: openRouterConfig.httpReferer,
        xTitle: openRouterConfig.xTitle,
      }));
    }
  }

  private resolveAspectRatio(
    requested: VideoAspectRatio | undefined,
    model: VideoModelDeclaration
  ): VideoAspectRatio {
    const value = requested ?? this.options.llmSettings?.defaultVideoModel?.aspectRatio ?? model.defaultAspectRatio;
    if (!model.aspectRatios.includes(value)) {
      throw new Error(`Video model "${model.id}" does not support aspect ratio "${value}". Supported: ${model.aspectRatios.join(', ')}.`);
    }
    return value;
  }

  private resolveResolution(
    requested: VideoResolution | undefined,
    model: VideoModelDeclaration
  ): VideoResolution {
    const value = requested ?? this.options.llmSettings?.defaultVideoModel?.resolution ?? model.defaultResolution;
    if (!model.resolutions.includes(value)) {
      throw new Error(`Video model "${model.id}" does not support resolution "${value}". Supported: ${model.resolutions.join(', ')}.`);
    }
    return value;
  }

  private normalizeOutputPath(outputPath: string): string {
    if (!outputPath.trim()) {
      throw new Error('outputPath is required.');
    }

    if (!tryResolveVaultPath(outputPath).ok) {
      throw new Error(`Invalid outputPath "${outputPath}". Use a vault-relative path with no ".." or absolute path segments.`);
    }

    return normalizePath(outputPath);
  }

  private validateOutputExtension(outputPath: string): void {
    if (!outputPath.toLowerCase().endsWith('.mp4')) {
      throw new Error('outputPath must end with .mp4.');
    }
  }

  private async writeVideo(outputPath: string, videoData: ArrayBuffer, overwrite: boolean): Promise<void> {
    const existingFile = this.vault.getAbstractFileByPath(outputPath);
    if (existingFile && !overwrite) {
      throw new Error(`File already exists at ${outputPath}. Set overwrite: true to replace.`);
    }

    await this.ensureParentDirectory(outputPath);

    if (!existingFile) {
      await this.vault.createBinary(outputPath, videoData);
      return;
    }

    const tempPath = `${outputPath}.generating`;
    await this.vault.createBinary(tempPath, videoData);
    await this.app.fileManager.trashFile(existingFile);
    const tempFile = this.vault.getAbstractFileByPath(tempPath);
    if (!tempFile) {
      throw new Error(`Failed to find generated temporary file: ${tempPath}`);
    }
    await this.vault.rename(tempFile, outputPath);
  }

  private async ensureParentDirectory(outputPath: string): Promise<void> {
    const dir = outputPath.substring(0, outputPath.lastIndexOf('/'));
    if (!dir || this.vault.getAbstractFileByPath(dir) instanceof TFolder) {
      return;
    }

    try {
      await this.vault.createFolder(dir);
    } catch {
      if (!(this.vault.getAbstractFileByPath(dir) instanceof TFolder)) {
        throw new Error(`Failed to create output directory: ${dir}`);
      }
    }
  }
}
