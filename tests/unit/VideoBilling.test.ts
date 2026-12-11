/** Actual video + generation metadata both reported zero with is_byok:true.
 * That zero is an OpenRouter fee, not proof of the Google charge. */
import { resolveVideoBilling, videoCostFields } from '../../src/services/video/VideoBilling';
import { correctVideoJobSummary } from '../../src/services/video/VideoJobSummary';

describe('video billing evidence', () => {
  it('does not mistake the observed BYOK zero fee for the full job charge', () => {
    const billing = resolveVideoBilling({ cost: 0, is_byok: true }, { data: { total_cost: 0, usage: 0, is_byok: true, upstream_inference_cost: 0 } }, 'synthetic-job');
    expect(billing).toMatchObject({ status: 'not_reported', currency: 'USD', openRouterCostUSD: 0, isByok: true });
    expect(videoCostFields(billing)).toMatchObject({ cost: 'NOT REPORTED' });
    expect(videoCostFields(billing).costUSD).toBeUndefined(); expect(billing.note).toContain('Direct provider charge NOT REPORTED');
  });
  it.each([undefined, null, {}, { cost: null }, { cost: '0.4' }, { cost: -1 }, { cost: NaN }])('does not turn unavailable or invalid costs into zero: %j', usage => {
    expect(videoCostFields(resolveVideoBilling(usage, undefined))).toMatchObject({ cost: 'NOT REPORTED', costUSD: undefined });
  });
  it('requires explicit non-BYOK evidence before calling a zero a full charge', () => {
    expect(videoCostFields(resolveVideoBilling({ cost: 0 }, undefined)).cost).toBe('NOT REPORTED');
    expect(videoCostFields(resolveVideoBilling({ cost: 0, is_byok: false }, undefined)).cost).toBe(0);
  });
  it('reports a real non-BYOK charge and its source', () => {
    const billing = resolveVideoBilling({ cost: 0.3, is_byok: false }, { data: { total_cost: 0.42, is_byok: false } }, 'synthetic-job');
    expect(videoCostFields(billing)).toMatchObject({ cost: 0.42, costUSD: 0.42 }); expect(billing.source).toContain('data.total_cost');
  });
  it('keeps upstream inference metadata separate from a direct provider billing receipt', () => {
    const billing = resolveVideoBilling({ cost: 0.01, is_byok: true }, { data: { total_cost: 0.01, is_byok: true, upstream_inference_cost: 0.4 } });
    expect(billing).toMatchObject({ status: 'not_reported', upstreamInferenceCostUSD: 0.4, openRouterCostUSD: 0.01 }); expect(billing.totalCostUSD).toBeUndefined();
  });
  it('retains BYOK uncertainty when flags disagree or a direct charge is missing', () => {
    expect(resolveVideoBilling({ cost: 0, is_byok: true }, { data: { is_byok: false, total_cost: 0 } }).totalCostUSD).toBeUndefined();
    expect(resolveVideoBilling({ cost: 0.1, is_byok: true }, undefined).totalCostUSD).toBeUndefined();
  });
  it('uses video usage when generation lookup is unavailable, with provenance', () => {
    const billing = resolveVideoBilling({ cost: 0.27, is_byok: false }, undefined, 'synthetic-job', 'not accessible');
    expect(billing.totalCostUSD).toBe(0.27); expect(billing.source).toContain('video status'); expect(billing.note).toContain('not accessible');
  });
});

describe('wire-evidenced video summaries', () => {
  it('repairs legacy edit defaults using stored requestKeys without guessing source dimensions', () => {
    const result = correctVideoJobSummary({ task: 'edit', seconds: 5, aspectRatio: '16:9', resolution: '720p', requestKeys: ['model', 'prompt', 'duration', 'input_references', 'provider', 'task'] });
    expect(result.aspectRatio).toBeUndefined(); expect(result.resolution).toBeUndefined(); expect(result.seconds).toBe(5);
    expect(result.outputControls).toEqual({ aspectRatio: 'not sent for an edit', resolution: 'not sent for an edit' });
  });
  it('retains actual generation controls and does not fabricate missing duration', () => {
    const result = correctVideoJobSummary({ task: 'generate', seconds: 5, aspectRatio: '9:16', resolution: '1080p', requestKeys: ['aspect_ratio', 'resolution'] });
    expect(result).toMatchObject({ aspectRatio: '9:16', resolution: '1080p', outputControls: { aspectRatio: 'sent', resolution: 'sent' } }); expect(result.seconds).toBeUndefined();
  });
});
