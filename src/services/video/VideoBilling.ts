import { getNumber, isRecord } from './adapters/videoAdapterUtils';

export interface VideoBilling {
  status: 'reported' | 'not_reported';
  currency: 'USD';
  totalCostUSD?: number;
  openRouterCostUSD?: number;
  upstreamInferenceCostUSD?: number;
  isByok?: boolean;
  generationId?: string;
  checkedAt: string;
  source: string;
  note: string;
}

/** BYOK usage.cost/total_cost is OpenRouter's fee, not the direct provider bill.
 * https://openrouter.ai/docs/api_reference/videos#billing, read 2026-12-11.
 * A zero upstream_inference_cost on BYOK is not proof of a free video.
 */
export function resolveVideoBilling(usage: unknown, generation: unknown, generationId?: string, lookupError?: string): VideoBilling {
  const video = isRecord(usage) ? usage : {};
  const data = isRecord(generation) && isRecord(generation.data) ? generation.data : {};
  const nonnegative = (value: unknown) => { const n = getNumber(value); return n !== undefined && n >= 0 ? n : undefined; };
  const fee = nonnegative(data.total_cost) ?? nonnegative(video.cost);
  const byok = data.is_byok === true || video.is_byok === true ? true : data.is_byok === false || video.is_byok === false ? false : undefined;
  const upstream = nonnegative(data.upstream_inference_cost);
  // The generation schema exposes upstream inference metadata, but the inspected
  // video/BYOK docs do not establish it as the user's direct provider bill.
  const total = byok === true || fee === 0 && byok === undefined ? undefined : fee;
  return {
    status: total !== undefined ? 'reported' : 'not_reported', currency: 'USD', totalCostUSD: total,
    openRouterCostUSD: fee, upstreamInferenceCostUSD: upstream, isByok: byok, generationId,
    checkedAt: new Date().toISOString(),
    source: nonnegative(data.total_cost) !== undefined ? 'OpenRouter GET /api/v1/generation: data.total_cost' : 'OpenRouter video status: usage.cost',
    note: (byok === true
      ? 'BYOK: the OpenRouter amount is its fee only. Direct provider charge NOT REPORTED; zero upstream metadata does not prove a free video. Check the provider billing account before treating a spending ceiling as satisfied.'
      : total === undefined ? 'Cost NOT REPORTED by the provider records. Do not interpret missing billing as zero.'
      : 'Reported OpenRouter billing metadata in USD; not an estimate.') + (lookupError ? ' Generation metadata lookup unavailable: ' + lookupError : ''),
  };
}

export function videoCostFields(billing?: VideoBilling, fallbackCostUSD?: number): { cost: number | 'NOT REPORTED'; costUSD?: number; billing?: VideoBilling } {
  const amount = billing ? billing.totalCostUSD : fallbackCostUSD;
  return { cost: amount ?? 'NOT REPORTED', costUSD: amount, ...(billing ? { billing } : {}) };
}
