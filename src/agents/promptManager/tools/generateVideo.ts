import { App, Vault } from 'obsidian';
import { BaseTool } from '../../baseTool';
import { CommonParameters, CommonResult } from '../../../types';
import { JSONSchema } from '../../../types/schema/JSONSchemaTypes';
import { labelNamed, verbs } from '../../utils/toolStatusLabels';
import type { ToolStatusTense } from '../../interfaces/ITool';
import type { LLMProviderSettings } from '../../../types/llm/ProviderTypes';
import type { VideoAspectRatio, VideoModelDeclaration, VideoProvider, VideoResolution } from '../../../services/llm/types/VideoTypes';
import { listConfiguredVideoModels } from '../../../services/llm/types/VideoTypes';
import { describeModelsByProvider, groupModels } from '../../../services/llm/mediaModelText';
import { VideoGenerationService } from '../../../services/video/VideoGenerationService';
import { redactVideoUrlError } from '../../../services/video/PublicVideoUrl';
import { VideoSubmissionError } from '../../../services/video/VideoRequestEvidence';
import { getBuildIdentity } from '../../../utils/buildIdentity';
import { VideoGenerationTimeoutError } from '../../../services/video/VideoGenerationTypes';
import type { VideoEditInputs } from '../../../services/video/VideoGenerationTypes';
import { ArtifactJobStore, type ArtifactJobRecord } from '../../../services/artifacts/ArtifactJobStore';

export interface GenerateVideoParams extends CommonParameters, VideoEditInputs {
  dryRun?: boolean;
  prompt: string;
  provider?: VideoProvider;
  model?: string;
  outputPath: string;
  overwrite?: boolean;
  aspectRatio?: VideoAspectRatio;
  resolution?: VideoResolution;
  seconds?: number;
  referenceImage?: string;
  generateAudio?: boolean;
  negativePrompt?: string;
  pollIntervalMs?: number;
  timeoutMs?: number;
}

const ASPECT_RATIO_ORDER: VideoAspectRatio[] = ['16:9', '9:16', '1:1'];
const RESOLUTION_ORDER: VideoResolution[] = ['360p', '480p', '720p', '1080p', '2k', '4k'];

/** "3-10" for a run of whole seconds, otherwise "4, 6, 8". */
function formatDurations(durations: number[]): string {
  const sorted = [...durations].sort((a, b) => a - b);
  const first = sorted[0];
  const last = sorted[sorted.length - 1];
  return sorted.length > 2 && last - first === sorted.length - 1 ? `${first}-${last}` : sorted.join(', ');
}

/**
 * The one-line description an agent sees before it asks for the full schema.
 * Written only from the models a provider with a key can serve.
 */
export function buildGenerateVideoDescription(settings: LLMProviderSettings | null | undefined): string {
  const models = listConfiguredVideoModels(settings);
  const direct = models.filter(model => model.provider === 'google').map(model => `Google ${model.name}`);
  const sources = [...direct, ...(models.some(model => model.provider === 'openrouter') ? ['OpenRouter video models'] : [])];
  const reference = models.some(model => model.supportsReferenceImage) ? ', optionally guided by a reference image,' : '';
  const using = sources.length > 0 ? ` using ${sources.join(' or ')}` : '';
  const editing = models.some(model => model.sourceVideo) ? ' Edit or extend a source video; dryRun previews validation evidence, unverified provider acceptance, sizes, hashes, timing warnings and estimated cost without a paid submission. Vault sources require data-URL support; caller HTTPS sources are never hosted by Nexus.' : '';
  return `Generate MP4 video files in the vault from a text prompt${reference}${using}.${editing}`;
}

export class GenerateVideoTool extends BaseTool<GenerateVideoParams, CommonResult> {
  private videoService: VideoGenerationService;
  private readonly llmSettings: LLMProviderSettings | null;
  private jobStore: ArtifactJobStore;

  constructor(dependencies: {
    app: App;
    vault: Vault;
    llmSettings: LLMProviderSettings | null;
    artifactJobsPath?: string;
  }) {
    super(
      'generateVideo',
      'Generate Video',
      buildGenerateVideoDescription(dependencies.llmSettings),
      '1.0.0'
    );

    this.llmSettings = dependencies.llmSettings;
    this.videoService = new VideoGenerationService(dependencies.app, dependencies.vault, {
      llmSettings: dependencies.llmSettings,
      artifactJobsPath: dependencies.artifactJobsPath,
    });
    this.jobStore = new ArtifactJobStore(dependencies.vault, dependencies.artifactJobsPath);
  }

  async execute(params: GenerateVideoParams): Promise<CommonResult> {
    let acceptedId: string | undefined;
    const pluginBuild = getBuildIdentity();
    try {
      if (params.dryRun) return this.prepareResult(true, await this.videoService.dryRun(params));
      const result = await this.videoService.generate({
        ...params,
        onJobAccepted: async accepted => {
          const job = await this.jobStore.create({ ...accepted, kind: 'video', request: { ...accepted.request, pluginBuild } });
          acceptedId = job.id;
        },
        prompt: params.prompt,
        provider: params.provider,
        model: params.model,
        outputPath: params.outputPath,
        overwrite: params.overwrite,
        aspectRatio: params.aspectRatio,
        resolution: params.resolution,
        seconds: params.seconds,
        referenceImage: params.referenceImage,
        generateAudio: params.generateAudio,
        negativePrompt: params.negativePrompt,
        pollIntervalMs: params.pollIntervalMs,
        timeoutMs: params.timeoutMs,
      });

      if (acceptedId) await this.jobStore.update(acceptedId, { status: 'completed', result: { ...result } });
      return this.prepareResult(true, { ...result, ...(acceptedId ? { jobId: acceptedId } : {}) });
    } catch (error) {
      if (error instanceof Error) error.message = redactVideoUrlError(error.message, params.sourceVideoUrl);
      if (error instanceof VideoSubmissionError) {
        const refused = error.details.httpStatus >= 400 && error.details.httpStatus < 500;
        try {
          const record = await this.jobStore.create({ kind: 'video', provider: 'openrouter', model: error.details.model,
            providerJobId: '', status: 'failed', outputPath: params.outputPath, error: error.details.providerMessage,
            request: { ...error.details, pluginBuild, submissionOutcome: refused ? 'refused' : 'unknown' },
          });
          const refusalCount = (await this.jobStore.list()).filter(job => job.model === error.details.model && job.request?.task === error.details.task && job.request?.submissionOutcome === 'refused').length;
          return this.prepareResult(false, { pluginBuild, status: refused ? 'refused' : 'unknown', jobId: record.id, refusalCount, offendingFields: error.details.offendingFields, requestKeys: error.details.requestKeys }, error.message);
        } catch (storeError) {
          return this.prepareResult(false, { pluginBuild, status: refused ? 'refused' : 'unknown', requestKeys: error.details.requestKeys }, error.message + ' Audit record could not be saved: ' + String(storeError));
        }
      }
      if (error instanceof VideoGenerationTimeoutError) {
        const outputPath = error.details.outputPath || params.outputPath;
        let job: ArtifactJobRecord | null = null;
        let persistenceWarning = '';
        try {
          job = acceptedId ? await this.jobStore.get(acceptedId) : error.details.providerJobId
          ? await this.jobStore.create({
            kind: 'video',
            provider: error.details.provider,
            model: error.details.model || params.model,
            providerJobId: error.details.providerJobId,
            pollingUrl: error.details.pollingUrl,
            outputPath,
            overwrite: params.overwrite === true,
            promptPreview: redactVideoUrlError(params.prompt.slice(0, 240), params.sourceVideoUrl),
            request: { ...error.details.request, pluginBuild },
          })
          : null;
        } catch (storeError) {
          persistenceWarning = ' Local job storage failed: ' + (storeError instanceof Error ? storeError.message : String(storeError)) + '. Keep the providerJobId and pollingUrl; do not submit again.';
        }

        return this.prepareResult(
          false,
          {
            status: 'in_progress',
            pluginBuild,
            jobId: job?.id,
            path: outputPath,
            provider: error.details.provider,
            model: error.details.model || params.model,
            providerJobId: error.details.providerJobId,
            pollingUrl: error.details.pollingUrl,
            timeoutMs: error.details.timeoutMs,
            sourceMetadata: error.details.request?.sourceMetadata,
            warnings: error.details.request?.warnings,
            note: job
              ? `Video generation is still running. The requested output path is ${outputPath}; call checkGeneratedArtifact with jobId ${job.id} to save the completed media there.`
              : `Video generation is still running. The requested output path is ${outputPath}; keep the provider job details so a follow-up status check can save the completed media there.`,
          },
          `Video generation is still running: ${error.message}${persistenceWarning}`
        );
      }

      if (acceptedId) {
        try { await this.jobStore.update(acceptedId, { error: error instanceof Error ? error.message : String(error) }); } catch { /* The accepted id remains usable; report it below. */ }
      }
      return this.prepareResult(
        false,
        acceptedId ? { pluginBuild, jobId: acceptedId, status: 'in_progress', note: 'Accepted job recorded; use check-generated-artifact. Do not submit again.' } : { pluginBuild },
        `Video generation failed: ${error instanceof Error ? error.message : String(error)}`
      );
    }
  }

  getStatusLabel(params: Record<string, unknown> | undefined, tense: ToolStatusTense): string | undefined {
    return labelNamed(verbs('Generating video', 'Generated video', 'Failed to generate video'), params, tense, ['prompt']);
  }

  /** Options that vary by model, each shown only when a configured model takes it. */
  private buildCapabilityProperties(models: VideoModelDeclaration[]): Record<string, unknown> {
    const properties: Record<string, unknown> = {};
    if (models.length === 0) return properties;

    properties.aspectRatio = {
      type: 'string',
      enum: ASPECT_RATIO_ORDER.filter(ratio => models.some(model => model.aspectRatios.includes(ratio))),
      description: `Optional generation output aspect ratio. Edit/extend omit undeclared output controls, including settings defaults. Supported per model: ${groupModels(models, model => model.aspectRatios.join(', '))}`,
    };
    properties.resolution = {
      type: 'string',
      enum: RESOLUTION_ORDER.filter(resolution => models.some(model => model.resolutions.includes(resolution))),
      description: `Optional generation output resolution. Edit/extend omit undeclared output controls, including settings defaults. Supported per model: ${groupModels(models, model => model.resolutions.join(', '))}`,
    };

    const withDurations = models.filter(model => model.durations?.length);
    properties.seconds = {
      type: 'number',
      description: `Positive whole seconds only.${models.some(model => model.sourceVideo) ? ' Omni uploaded-source edit/extend requires seconds per OpenRouter task guide; edit source length preservation is not verified.' : ''} Supported per model: ${groupModels(withDurations, model => `${formatDurations(model.durations ?? [])}s`)}`,
    };

    const withReference = models.filter(model => model.supportsReferenceImage);
    if (withReference.length > 0) {
      properties.referenceImage = {
        type: 'string',
        description: `Optional vault-relative image path to guide image-to-video or reference-to-video generation. Only on ${describeModelsByProvider(withReference)}`,
      };
    }

    const withAudio = models.filter(model => model.supportsAudioPrompting && !model.audioAlwaysOn);
    const alwaysAudio = models.filter(model => model.audioAlwaysOn);
    if (withAudio.length > 0 || alwaysAudio.length > 0) {
      const notes = [
        ...(withAudio.length > 0 ? [`Can be set on ${describeModelsByProvider(withAudio)}.`] : []),
        ...(alwaysAudio.length > 0 ? [`Generation audio is always on; false is rejected for generation on ${describeModelsByProvider(alwaysAudio)}.`] : []),
      ];
      properties.generateAudio = {
        type: 'boolean',
        description: `Whether to ask the provider to generate audio. An explicit value is refused without documented task support; omission leaves the provider default and does not promise silence. ${notes.join(' ')}`,
      };
    }

    const nativeNegative = models.filter(model => model.negativePrompt === 'native');
    const appendedNegative = models.filter(model => model.negativePrompt === 'appended');
    if (nativeNegative.length > 0 || appendedNegative.length > 0) {
      const notes = [
        ...(nativeNegative.length > 0 ? [`Sent to ${describeModelsByProvider(nativeNegative)}.`] : []),
        ...(appendedNegative.length > 0 ? [`Added to the prompt as "Do not include: ..." on ${describeModelsByProvider(appendedNegative)}.`] : []),
      ];
      properties.negativePrompt = {
        type: 'string',
        description: `Optional things to leave out. Other models reject it. ${notes.join(' ')}`,
      };
    }

    const editing = models.filter(model => model.sourceVideo);
    if (editing.length) {
      const vaultModels = editing.filter(model => model.sourceVideo?.transports.includes('data-url'));
      if (vaultModels.length) properties.sourceVideoPath = { type: 'string', description: 'Vault-relative non-fragmented MP4. Sends bytes externally. Only ' + describeModelsByProvider(vaultModels) + '. Exclusive with sourceVideoUrl. Nexus limit (the provider publishes none): 12 MiB source, 20 MiB JSON body.' };
      properties.sourceVideoUrl = { type: 'string', description: 'Caller-supplied public HTTPS direct MP4 URL. CLI: use --source-video-url-file <local-path> to read a private URL file, or --source-video-url-stdin for stdin; these are CLI transports for this argument, not additional tool parameters. Public DNS via Cloudflare receives hostname only. URL-only dry runs do DNS checks without fetching the path; source measurement NOT RUN. Paid preflight uses a pinned public IPv4 bounded download (desktop only). Host/port shown; path/query redacted. Nexus never publishes files or creates links. Exclusive with sourceVideoPath.' };
      properties.task = { type: 'string', enum: ['generate', 'edit', 'extend'].filter(task => editing.some(m => m.sourceVideo?.tasks.includes(task as 'generate' | 'edit' | 'extend'))), description: 'Default edit with a source; generate otherwise. Capabilities: ' + groupModels(editing, m => m.sourceVideo!.tasks.join(', ')) + '. Frame preservation is not guaranteed. Duration rules: ' + groupModels(editing, m => m.sourceVideo!.editDuration === 'omit' ? 'omit seconds for edit' : m.sourceVideo!.editDuration === 'required' ? 'source edit/extend requires seconds' : 'seconds optional') };
      if (editing.some(m => m.sourceVideo!.maxReferenceImages > 0)) properties.referenceImages = { type: 'array', items: { type: 'string' }, description: 'Vault-relative style images; exclusive with referenceImage. Limits: ' + groupModels(editing, m => String(m.sourceVideo!.maxReferenceImages)) + '. Cannot combine with frame anchors. Source+images rejected on ' + describeModelsByProvider(editing.filter(m => m.sourceVideo!.followsSource)) };
      for (const [key, role] of [['firstFrameImage', 'first_frame'], ['lastFrameImage', 'last_frame']] as const) {
        const supported = editing.filter(m => m.sourceVideo?.frameImages.includes(role));
        if (supported.length) properties[key] = { type: 'string', description: 'Vault-relative frame image. Use without source video or style references. Only ' + describeModelsByProvider(supported) };
      }
      const seeded = editing.filter(m => m.sourceVideo?.seed);
      if (seeded.length) properties.seed = { type: 'integer', description: 'Optional seed (determinism not guaranteed). Only ' + describeModelsByProvider(seeded) };
    }
    if (models.some(model => model.provider === 'openrouter')) {
      properties.dryRun = { type: 'boolean', description: 'OpenRouter only. Preview includes pluginBuild.commit and dirty state (null means unknown), exact sent controls with per-field evidence and explicit provider acceptance status (no key, signed URL or media bytes), sizes/hashes, source timing and cost exposure. An explicit unsupported control is REFUSED, never silently dropped. Source-following edits accept explicitly requested documented controls only; omit seconds where length follows source. Cost exposure shows live rates, provider defaults and listing maxima. No paid call/upload/output write; URL-only dry runs check public DNS, not source content; source length NOT MEASURED and exposure uses formulas with live rates.' };
      properties.allowTraining = { type: 'boolean', description: 'OpenRouter only. Default false sends provider.data_collection=deny, excluding providers that train. Does not prevent retention; video has no ZDR route. True explicitly allows training-capable providers subject to account policy.' };
    }
    return properties;
  }

  getParameterSchema(): JSONSchema {
    const models = listConfiguredVideoModels(this.llmSettings);
    const providers = Array.from(new Set(models.map(model => model.provider)));

    return this.getMergedSchema({
      type: 'object',
      properties: {
        prompt: {
          type: 'string',
          description: 'Text description of the video to generate.',
        },
        provider: {
          type: 'string',
          ...(providers.length > 0 ? { enum: providers } : {}),
          description: 'Optional video provider. Defaults to Video generation settings.',
        },
        model: {
          type: 'string',
          ...(models.length > 0 ? { enum: Array.from(new Set(models.map(model => model.id))) } : {}),
          description: `Optional video model ID. Defaults to Video generation settings or the first available model for the provider. Available: ${describeModelsByProvider(models)}`,
        },
        outputPath: {
          type: 'string',
          description: 'Vault-relative output path for the generated MP4 file, ending in .mp4.',
        },
        overwrite: {
          type: 'boolean',
          description: 'If true, replace an existing file at outputPath. Default: false.',
        },
        ...this.buildCapabilityProperties(models),
        pollIntervalMs: {
          type: 'number',
          description: 'Optional polling interval for asynchronous jobs. Default: 10000.',
        },
        timeoutMs: {
          type: 'number',
          description: 'Optional timeout for asynchronous jobs. Default: 600000.',
        },
      },
      required: ['prompt', 'outputPath'],
    });
  }
}
