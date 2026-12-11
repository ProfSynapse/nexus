import type { ResolvedVideoGenerationRequest, VideoJobRequestSummary } from './VideoGenerationTypes';
import { getBuildIdentity, parseBuildIdentity } from '../../utils/buildIdentity';

/** Summaries describe the wire body, never inherited settings. requestKeys are
 * also available on older accepted jobs, so a completed read can repair them.
 */
export function correctVideoJobSummary(request: VideoJobRequestSummary): VideoJobRequestSummary {
  const corrected = { ...request, pluginBuild: parseBuildIdentity(request.pluginBuild) };
  if (!request.requestKeys) return corrected; // Older jobs without evidence remain unknown.
  const omitted = 'not sent for ' + (request.task === 'edit' ? 'an edit' : request.task === 'extend' ? 'an extension' : 'this request');
  corrected.outputControls = {
    aspectRatio: request.requestKeys.includes('aspect_ratio') ? 'sent' : omitted,
    resolution: request.requestKeys.includes('resolution') ? 'sent' : omitted,
  };
  if (!request.requestKeys.includes('aspect_ratio')) delete corrected.aspectRatio;
  if (!request.requestKeys.includes('resolution')) delete corrected.resolution;
  if (!request.requestKeys.includes('duration')) delete corrected.seconds;
  return corrected;
}

export function summarizeVideoRequest(request: ResolvedVideoGenerationRequest): VideoJobRequestSummary {
  return correctVideoJobSummary({
    pluginBuild: getBuildIdentity(),
    seconds: request.seconds, aspectRatio: request.aspectRatio, resolution: request.resolution,
    sourceUrlCheck: request.prepared?.sourceUrlCheck ? { ...request.prepared.sourceUrlCheck, path: '[redacted]', query: '[redacted]' } : undefined,
    task: request.task, sourceMetadata: request.prepared?.sourceMetadata, warnings: request.prepared?.warnings,
    ...(request.prepared ? { requestKeys: Object.keys(request.prepared.body).sort() } : {}),
  });
}

export function videoOutputControls(request: VideoJobRequestSummary): Pick<VideoJobRequestSummary, 'aspectRatio' | 'resolution' | 'outputControls'> {
  const corrected = correctVideoJobSummary(request);
  return { aspectRatio: corrected.aspectRatio, resolution: corrected.resolution, outputControls: corrected.outputControls };
}
