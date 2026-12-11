/** A dropped 720p control doubled a real HappyWan bill. Exercise production
 * math with recorded discovery, not a mocked estimate, and never fetch media. */
import listing from '../fixtures/openRouterVideoModels20261211.json';
import { getVideoModel } from '../../src/services/llm/types/VideoTypes';
import { editCostExposure } from '../../src/services/video/VideoEditCostExposure';
import { readMp4Metadata } from '../../src/services/video/Mp4Metadata';
import { sampleMp4 } from '../fixtures/mp4SampleTable';

describe('HappyWan edit exposure from live rates and actual sent controls', () => {
  it.each([
    ['alibaba/happywan', 0.1, 0.1, 0.2, 0.2, 10.02],
    ['alibaba/happywan-prime', 0.084, 0.14, 0.168, 0.28, 13.4568],
  ] as const)('%s shows expected, default and listing maximum, and unmeasured formulas', (id, input, output, defaultInput, defaultOutput, maximum) => {
    const model = getVideoModel('openrouter', id)!;
    const evidence = { url: listing.url, fetchedAt: listing.fetchedAt, model: listing.data.find(x => x.id === id) };
    const source = readMp4Metadata(sampleMp4(153, 30));
    const exposure = editCostExposure(model, { task: 'edit', resolution: '720p' }, evidence, source)!;
    expect(exposure.sourceLength).toBe(5.1);
    expect(exposure.expected.amount).toBeCloseTo(5.1 * (input + output));
    expect(exposure.providerDefault.amount).toBeCloseTo(5.1 * (defaultInput + defaultOutput));
    expect(exposure.listingMaximum.amount).toBeCloseTo(maximum);
    expect(exposure.warning).toContain('costs twice 720p');
    const unmeasured = editCostExposure(model, { task: 'edit', resolution: '720p' }, evidence)!;
    for (const line of [unmeasured.expected, unmeasured.providerDefault, unmeasured.listingMaximum]) {
      expect(line.amount).toBe('NOT REPORTED'); expect(line.formula).toContain('source length NOT MEASURED');
    }
    expect(unmeasured.expected.formula).toContain(`USD ${input}/input-second`);
    expect(unmeasured.expected.formula).toContain(`USD ${output}/output-second`);
    expect(unmeasured.listingMaximum.formula).toContain('45 output seconds');
    const defaults = editCostExposure(model, { task: 'edit' }, evidence, source)!;
    expect(defaults.applicableResolution).toBe('1080p');
    expect(defaults.expected.amount).toBeCloseTo(exposure.providerDefault.amount as number);
    expect(defaults.warning).toContain('No resolution was requested or sent');
    for (const broken of [undefined, { ...evidence.model, pricing_skus: {} }, { ...evidence.model, pricing_skus: { duration_seconds_720p: '' } }]) {
      const unknown = editCostExposure(model, { task: 'edit', resolution: '720p' }, { ...evidence, model: broken }, source)!;
      expect(unknown.expected.amount).toBe('NOT REPORTED'); expect(unknown.expected.formula).toContain('rate NOT REPORTED');
      expect(unknown.listingMaximum.amount).toBe('NOT REPORTED');
    }
  });
});
