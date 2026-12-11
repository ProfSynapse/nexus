import type { VideoModelDeclaration, VideoOutputControl } from '../llm/types/VideoTypes';
import type { ResolvedVideoGenerationRequest } from './VideoGenerationTypes';

export const VIDEO_MODELS_URL = 'https://openrouter.ai/api/v1/videos/models';
export const VIDEO_TASK_GUIDE = 'https://openrouter.ai/docs/guides/overview/multimodal/video-generation#editing-and-extending-videos';
export const GOOGLE_OMNI_GUIDE = 'https://aistudio.google.com/docs/omni';
export interface VideoModelEvidence {
  url: string;
  fetchedAt?: string;
  model?: Record<string, unknown>;
  unavailable?: string;
}
export interface VideoFieldEvidence { action: 'sent' | 'omitted' | 'validated'; basis: string; scope: string }
export type VideoValidationBasis = Record<string, VideoFieldEvidence>;

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Discovery is model-wide today. Do not infer a task matrix from its flat lists.
 * If the provider publishes a task-scoped schema, add its documented parser here;
 * unrecognized future fields must remain closed until their semantics are known.
 */
export function taskOutputControls(request: ResolvedVideoGenerationRequest, model: VideoModelDeclaration, evidence?: VideoModelEvidence): { fields: Record<string, unknown>; basis: VideoValidationBasis } {
  const task = request.task ?? 'generate';
  const sourceTask = task !== 'generate';
  const live = evidence?.model;
  const basis: VideoValidationBasis = {};
  const fields: Record<string, unknown> = {};
  const values: Record<string, unknown> = {
    resolution: request.resolution === '4k' || request.resolution === '2k' ? request.resolution.toUpperCase() : request.resolution,
    aspect_ratio: request.aspectRatio, duration: request.seconds, generate_audio: request.generateAudio, seed: request.seed,
    size: undefined, fps: undefined,
  };
  const flat: Record<string, string> = { resolution: 'supported_resolutions', aspect_ratio: 'supported_aspect_ratios', duration: 'supported_durations', size: 'supported_sizes' };
  const output: unknown = Array.isArray(live?.output_modalities) ? live.output_modalities.find(item => record(item) && item.type === 'video') : undefined;
  const parameters = record(output) && record(output.supported_parameters) ? output.supported_parameters : {};
  for (const [field, value] of Object.entries(values)) {
    const explicit = request.explicitControls?.[field as VideoOutputControl] ??
      (['duration', 'generate_audio', 'seed'].includes(field) && value !== undefined);
    const descriptor = parameters[field];
    const advertised = record(descriptor) ? descriptor.values : flat[field] ? live?.[flat[field]] : live?.[field];
    const declares = record(descriptor) || Array.isArray(advertised) && advertised.length > 0 || advertised === true;
    // Required uploaded-source duration is explicitly documented by OpenRouter,
    // unlike geometry/audio/seed. This rule is attached to the model declaration.
    const requiredDuration = sourceTask && field === 'duration' && model.sourceVideo?.editDuration === 'required';
    const documentedExtension = task === 'extend' && field === 'duration' && model.sourceVideo?.followsSource && model.sourceVideo.editDuration === 'omit';
    const providerRule = task === 'generate' ? undefined : model.sourceVideo?.taskOutputControls?.[task];
    const documentedOptional = explicit && providerRule?.parameters.includes(field as VideoOutputControl);
    const taskDocumented = requiredDuration || documentedExtension || documentedOptional;
    const permitted = sourceTask ? taskDocumented && declares : declares;
    if (requiredDuration && !declares) throw new Error('Live listing does not declare the required duration values. No paid call was made; refresh discovery before trying. Basis: ' + VIDEO_TASK_GUIDE);
    if (requiredDuration && value === undefined) throw new Error('This model requires whole seconds for an uploaded-source edit/extension. Basis: ' + VIDEO_TASK_GUIDE);
    if (explicit && !permitted) {
      const cli = { duration: 'seconds', aspect_ratio: 'aspectRatio', generate_audio: 'generateAudio' }[field] ?? field;
      throw new Error(`Explicit ${cli} (${field}) cannot be sent for ${model.id} task ${task}: ${sourceTask ? 'no documented task permission and matching live declaration' : 'no matching live declaration'}. It was REFUSED, not silently omitted. Omit this control or choose a model/task that declares it. No source fetch or paid submission was made. Basis: ${providerRule?.source ?? VIDEO_TASK_GUIDE}; ${evidence?.url ?? VIDEO_MODELS_URL}, fetched ${evidence?.fetchedAt ?? 'not available'}.`);
    }
    if (permitted && value !== undefined) {
      if (Array.isArray(advertised) && !advertised.includes(value)) throw new Error(`OpenRouter ${field} is not a listed value for ${model.id}: ${typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean' ? value : 'invalid value kind'}. Supported: ${advertised.join(', ')}. Basis: ${evidence?.url}, fetched ${evidence?.fetchedAt}.`);
      fields[field] = value;
      basis[field] = { action: 'sent', scope: sourceTask ? `${task} documentation plus model-wide value list` : 'model-wide listing', basis: `${taskDocumented ? (documentedOptional ? providerRule?.source : VIDEO_TASK_GUIDE + ' (read 2026-12-11)') + '; ' : ''}${evidence?.url ?? VIDEO_MODELS_URL}, fetched ${evidence?.fetchedAt ?? 'not available'}. Value sent under the stated permission; provider acceptance not established.` };
    } else {
      basis[field] = { action: 'omitted', scope: task, basis: sourceTask ? `No explicit permitted value for ${field}. ${providerRule?.source ?? 'No task-scoped declaration'}. ${evidence?.url ?? VIDEO_MODELS_URL}, fetched ${evidence?.fetchedAt ?? 'not available'}. Generation defaults are not sent; an explicit unsupported control is refused.` : `No supplied value or no recognized live declaration in ${evidence?.url ?? VIDEO_MODELS_URL}, fetched ${evidence?.fetchedAt ?? 'not available'}.` };
    }
  }
  return { fields, basis };
}

/** Only keys and kinds. No prompts, paths, URLs, bytes, hashes or arbitrary values. */
export function videoRequestShape(value: unknown): unknown {
  if (Array.isArray(value)) return { kind: 'array', items: value.map(videoRequestShape) };
  if (record(value)) return Object.fromEntries(Object.keys(value).sort().map(key => [key, videoRequestShape(value[key])]));
  return value === null ? 'null' : typeof value === 'number' && Number.isInteger(value) ? 'integer' : typeof value;
}

export class VideoSubmissionError extends Error {
  constructor(message: string, public readonly details: {
    model: string; task: string; httpStatus: number; providerMessage: string;
    requestKeys: string[]; requestShape: unknown; submittedAt: string; offendingFields: string[];
  }) { super(message); this.name = 'VideoSubmissionError'; }
}
