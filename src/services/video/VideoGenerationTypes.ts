import type { VideoBilling } from './VideoBilling';
import type { VideoAspectRatio, VideoProvider, VideoResolution, VideoTask, VideoOutputControl } from '../llm/types/VideoTypes';
import type { RetiredModel } from '../llm/types/RetiredMediaModels';
import type { VideoMetadata } from './Mp4Metadata';
import type { PreparedVideoRequest } from './OpenRouterVideoRequest';
import type { BuildIdentity } from '../../utils/buildIdentity';

export interface VideoEditInputs {
  sourceVideoPath?: string;
  sourceVideoUrl?: string;
  task?: VideoTask;
  referenceImages?: string[];
  firstFrameImage?: string;
  lastFrameImage?: string;
  seed?: number;
  allowTraining?: boolean;
}

export interface VideoJobRequestSummary {
  /** Immutable submitting build; never replaced by the build that polls later. */
  pluginBuild?: BuildIdentity;
  outputControls?: { aspectRatio: string; resolution: string };
  sourceUrlCheck?: { host: string; port: number; path: string; query: string; resolver: string; checkedAt: string; measurement: string };
  submissionOutcome?: 'accepted' | 'refused' | 'unknown';
  acceptedAt?: string;
  requestShape?: unknown;
  requestKeys?: string[];
  seconds?: number;
  aspectRatio?: VideoAspectRatio;
  resolution?: VideoResolution;
  task?: VideoTask;
  sourceMetadata?: VideoMetadata;
  warnings?: string[];
}

export interface GenerateVideoRequest extends VideoEditInputs {
  prompt: string;
  provider?: string;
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
  /** Aborts polling; the adapter asks the provider to cancel the job where it can. */
  signal?: AbortSignal;
  dryRun?: boolean;
  onJobAccepted?: (job: PendingVideoGenerationJob) => Promise<void>;
}

export interface ResolvedVideoGenerationRequest extends VideoEditInputs {
  prompt: string;
  provider: VideoProvider;
  model: string;
  aspectRatio: VideoAspectRatio;
  resolution: VideoResolution;
  seconds?: number;
  referenceImage?: string;
  generateAudio?: boolean;
  negativePrompt?: string;
  pollIntervalMs: number;
  timeoutMs: number;
  signal?: AbortSignal;
  /** Set when the caller named a retired model and it was swapped for its successor. */
  retiredModel?: RetiredModel;
  explicitOutputControls?: boolean;
  /** Original caller intent; resolved generation defaults are never explicit. */
  explicitControls?: Partial<Record<VideoOutputControl, boolean>>;
  prepared?: PreparedVideoRequest;
  /** Internal dry-run flag, never accepted from caller input. */
  sourceUrlPreflightOnly?: boolean;
  onJobAccepted?: (job: PendingVideoGenerationJob) => Promise<void>;
}

export interface VideoGenerationAdapterResult {
  videoData: ArrayBuffer;
  mimeType: 'video/mp4';
  providerJobId?: string;
  pollingUrl?: string;
  durationSeconds?: number;
  costUSD?: number;
  billing?: VideoBilling;
}

export interface GenerateVideoResult {
  pluginBuild?: BuildIdentity;
  status: 'completed';
  path: string;
  provider: VideoProvider;
  model: string;
  mimeType: 'video/mp4';
  promptLength: number;
  videoSize: number;
  costUSD?: number;
  billing?: VideoBilling;
  cost?: number | 'NOT REPORTED';
  durationSeconds?: number;
  aspectRatio?: VideoAspectRatio;
  resolution?: VideoResolution;
  outputControls?: { aspectRatio: string; resolution: string };
  providerJobId?: string;
  pollingUrl?: string;
  /** The retired model id the caller asked for, when it was replaced. */
  requestedModel?: string;
  note: string;
  sourceMetadata?: VideoMetadata;
  outputMetadata?: VideoMetadata;
  warnings?: string[];
}

export interface PendingVideoGenerationJob {
  provider: VideoProvider;
  model?: string;
  outputPath: string;
  providerJobId: string;
  pollingUrl?: string;
  overwrite?: boolean;
  request?: VideoJobRequestSummary;
}

export interface VideoGenerationCheckOptions {
  pollIntervalMs?: number;
  timeoutMs?: number;
}

export interface PendingVideoGenerationResult {
  pluginBuild?: BuildIdentity;
  status: 'in_progress';
  path: string;
  provider: VideoProvider;
  model?: string;
  providerJobId: string;
  pollingUrl?: string;
  note: string;
}

export interface FailedVideoGenerationResult {
  pluginBuild?: BuildIdentity;
  status: 'failed';
  path: string;
  provider: VideoProvider;
  model?: string;
  providerJobId: string;
  pollingUrl?: string;
  error: string;
  note: string;
}

export type VideoGenerationFinalizeResult =
  | GenerateVideoResult
  | PendingVideoGenerationResult
  | FailedVideoGenerationResult;

export type VideoGenerationJobCheck =
  | {
    status: 'completed';
    result: VideoGenerationAdapterResult;
  }
  | {
    status: 'in_progress';
    providerJobId?: string;
    pollingUrl?: string;
  }
  | {
    status: 'failed';
    providerJobId?: string;
    pollingUrl?: string;
    error: string;
  };

export interface VideoGenerationAdapter {
  readonly provider: VideoProvider;
  isAvailable(): boolean;
  generate(request: ResolvedVideoGenerationRequest): Promise<VideoGenerationAdapterResult>;
  checkJob(job: PendingVideoGenerationJob): Promise<VideoGenerationJobCheck>;
}

export class VideoGenerationTimeoutError extends Error {
  constructor(
    message: string,
    public readonly details: {
      provider: VideoProvider;
      model?: string;
      providerJobId?: string;
      pollingUrl?: string;
      timeoutMs: number;
      outputPath?: string;
      request?: VideoJobRequestSummary;
    }
  ) {
    super(message);
    this.name = 'VideoGenerationTimeoutError';
  }

  withOutputPath(outputPath: string): VideoGenerationTimeoutError {
    return new VideoGenerationTimeoutError(this.message, {
      ...this.details,
      outputPath,
    });
  }
}
