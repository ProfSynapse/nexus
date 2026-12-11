import type { VideoModelDeclaration } from '../llm/types/VideoTypes';
import type { VideoMetadata } from './Mp4Metadata';
import type { VideoModelEvidence } from './VideoRequestEvidence';

interface ExposureLine {
  label: string;
  amount: number | 'NOT REPORTED';
  formula: string;
}
export interface VideoEditCostExposure {
  currency: 'USD';
  sourceLength: number | 'NOT MEASURED';
  applicableResolution: string;
  expected: ExposureLine;
  providerDefault: ExposureLine;
  listingMaximum: ExposureLine;
  warning: string;
  basis: string;
}

/** Cost exposure, not a spend cap or an assertion that the gateway honors it.
 * Use LIVE rates and the SENT tier, never inherited generation settings.
 * DNS-only previews cannot measure S and must show that unknown explicitly.
 */
export function editCostExposure(model: VideoModelDeclaration, body: Record<string, unknown>, evidence?: VideoModelEvidence, source?: VideoMetadata): VideoEditCostExposure | undefined {
  const caps = model.sourceVideo;
  if (body.task !== 'edit' || !caps?.editDefaultResolution) return;
  const live = evidence?.model;
  const rawSkus = live?.pricing_skus;
  const skus = rawSkus && typeof rawSkus === 'object' && !Array.isArray(rawSkus) ? rawSkus as Record<string, unknown> : {};
  const rate = (key: string): number | undefined => {
    const value = skus[key];
    return (typeof value === 'number' || typeof value === 'string' && value.trim() !== '') && Number.isFinite(Number(value)) && Number(value) >= 0 ? Number(value) : undefined;
  };
  const defaultTier = caps.editDefaultResolution;
  const tier = typeof body.resolution === 'string' ? body.resolution : defaultTier;
  const seconds = source?.durationSeconds;
  const symbol = seconds === undefined ? 'S (source length NOT MEASURED)' : `${seconds}`;
  const rates = (resolution: string) => ({ input: rate(`input_video_seconds_${resolution}`), output: rate(`duration_seconds_${resolution}`) });
  const row = (resolution: string, label: string): ExposureLine => {
    const { input, output } = rates(resolution);
    return { label, amount: seconds !== undefined && input !== undefined && output !== undefined ? seconds * (input + output) : 'NOT REPORTED',
      formula: `${symbol} seconds × ${input === undefined ? 'input rate NOT REPORTED' : `USD ${input}/input-second`} + ${symbol} seconds × ${output === undefined ? 'output rate NOT REPORTED' : `USD ${output}/output-second`} at ${resolution}` };
  };
  const resolutions = Array.isArray(live?.supported_resolutions) ? live.supported_resolutions.filter((v): v is string => typeof v === 'string') : [];
  const durations = Array.isArray(live?.supported_durations) ? live.supported_durations.filter((v): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0) : [];
  const allRates = resolutions.map(rates);
  const completeRates = allRates.length > 0 && allRates.every(r => r.input !== undefined && r.output !== undefined);
  const maximumInput = completeRates ? Math.max(...allRates.map(r => r.input!)) : undefined;
  const maximumOutput = completeRates ? Math.max(...allRates.map(r => r.output!)) : undefined;
  const maximumSeconds = durations.length ? Math.max(...durations) : undefined;
  const listingMaximum: ExposureLine = { label: 'Listing absolute maximum at the dearest tier: ceiling the documented edit behaviour should never reach; NOT a forecast or enforced spend cap',
    amount: seconds !== undefined && maximumSeconds !== undefined && maximumInput !== undefined && maximumOutput !== undefined ? seconds * maximumInput + maximumSeconds * maximumOutput : 'NOT REPORTED',
    formula: `${symbol} seconds × ${maximumInput === undefined ? 'input rate NOT REPORTED' : `USD ${maximumInput}/input-second`} + ${maximumSeconds === undefined ? 'maximum output seconds NOT REPORTED' : maximumSeconds + ' output seconds'} × ${maximumOutput === undefined ? 'output rate NOT REPORTED' : `USD ${maximumOutput}/output-second`}` };
  const lower = rates('720p'), defaults = rates(defaultTier);
  const doubles = lower.input !== undefined && lower.output !== undefined && defaults.input === lower.input * 2 && defaults.output === lower.output * 2;
  return { currency: 'USD', sourceLength: seconds ?? 'NOT MEASURED', applicableResolution: tier,
    expected: row(tier, 'Expected, by the provider\'s documented edit behaviour: source seconds for input AND output; bound under that behaviour, not a forecast or spend cap'),
    providerDefault: row(defaultTier, 'Provider DEFAULT when no resolution is requested'), listingMaximum,
    warning: `Provider default is ${defaultTier}${doubles ? ' and costs twice 720p' : '; compare the live rates below'}. ${body.resolution === undefined ? 'No resolution was requested or sent; the provider default applies.' : `Explicit resolution ${tier} is sent; acceptance and actual billed tier remain NOT VERIFIED.`} Editing follows source length; fixed output seconds are not supported. Source length ${seconds === undefined ? 'NOT MEASURED; S is unknown' : 'measured from the source MP4'}. No enforced price ceiling exists in this request.`,
    basis: `${caps.taskOutputControls?.edit?.source}; rates and model-wide maximum from ${evidence?.url}, fetched ${evidence?.fetchedAt ?? 'NOT AVAILABLE'}. OpenRouter lists no task-specific maximum. Provider behaviour and rates through the routed endpoint are not guaranteed.` };
}
