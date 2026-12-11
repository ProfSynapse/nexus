/** Mock only the wire/vault seams: real tool, adapter, parser, serializer and job store. */
import type { App, Vault } from 'obsidian';
import { TFile, __setRequestUrlMock } from '../mocks/obsidian';
import { sampleMp4 } from '../fixtures/mp4SampleTable';
import { GenerateVideoTool } from '../../src/agents/promptManager/tools/generateVideo';
import { CheckGeneratedArtifactTool } from '../../src/agents/promptManager/tools/checkGeneratedArtifact';
import { VideoGenerationService } from '../../src/services/video/VideoGenerationService';
import { NEXUS_VIDEO_BODY_BYTES, NEXUS_VIDEO_SOURCE_BYTES, prepareOpenRouterVideo, serializeVideoRequest, validateSourceUrl } from '../../src/services/video/OpenRouterVideoRequest';
import { getVideoModel } from '../../src/services/llm/types/VideoTypes';
import { DEFAULT_LLM_PROVIDER_SETTINGS } from '../../src/types/llm/ProviderTypes';
import * as publicUrl from '../../src/services/video/PublicVideoUrl';
import * as readUrl from '../../src/services/video/ReadVideoUrl';
import * as buildIdentity from '../../src/utils/buildIdentity';

import { ArtifactJobStore } from '../../src/services/artifacts/ArtifactJobStore';
import listing from '../fixtures/openRouterVideoModels20261211.json';
const evidence = { url: listing.url, fetchedAt: listing.fetchedAt, model: listing.data.find(x => x.id === 'google/gemini-omni-1.2-flash') };
const modelReply = () => ({ status: 200, json: listing });
const omni = 'google/gemini-omni-1.2-flash';
function fixture() {
  const bytes = sampleMp4();
  const source = Object.assign(new TFile('source.mp4', 'source.mp4'), { stat: { size: bytes.byteLength } });
  const image = Object.assign(new TFile('style.png', 'style.png'), { stat: { size: 3 } });
  const records = new Map<string, string>();
  const files = new Map<string, unknown>([['source.mp4', source], ['style.png', image]]);
  const vault = {
    getFileByPath: jest.fn((path: string) => files.get(path) ?? null),
    getAbstractFileByPath: jest.fn((path: string) => files.get(path) ?? null),
    readBinary: jest.fn(async (file: TFile) => file.path === 'source.mp4' ? bytes : new Uint8Array([1, 2, 3]).buffer),
    createFolder: jest.fn(async () => {}),
    createBinary: jest.fn(async (path: string) => { files.set(path, { path }); }),
    adapter: {
      exists: jest.fn(async (path: string) => records.has(path)),
      read: jest.fn(async (path: string) => records.get(path) ?? ''),
      append: jest.fn(async (path: string, text: string) => { records.set(path, (records.get(path) ?? '') + text); }),
      mkdir: jest.fn(async () => {}),
    },
  } as unknown as Vault;
  const settings = { ...DEFAULT_LLM_PROVIDER_SETTINGS, providers: { ...DEFAULT_LLM_PROVIDER_SETTINGS.providers, openrouter: { ...DEFAULT_LLM_PROVIDER_SETTINGS.providers.openrouter, enabled: true, apiKey: 'never-real-key', models: {} } } };
  const deps = { app: {} as App, vault, llmSettings: settings };
  const params = { prompt: 'Restyle as watercolor.', provider: 'openrouter' as const, model: omni, sourceVideoPath: 'source.mp4', outputPath: 'result.mp4', seconds: 4 };
  return { bytes, source, vault, records, deps, params };
}

describe('OpenRouter source video', () => {
  beforeEach(() => { __setRequestUrlMock(async () => modelReply()); jest.spyOn(publicUrl, 'resolvePublicVideoUrl').mockResolvedValue({ host: 'example.com', port: 443, address: '8.8.8.8', checkedAt: '2026-12-11T00:00:00Z', resolver: 'mock public DNS' }); });
  afterEach(() => jest.restoreAllMocks());
  it('dry run measures fractional source timing, estimates cost and sends nothing', async () => {
    const f = fixture(); const wire = jest.fn(async (_options: { method?: string }) => modelReply()); __setRequestUrlMock(wire);
    const result = await new GenerateVideoTool(f.deps).execute({ ...f.params, dryRun: true, referenceImages: ['style.png'] });
    expect(result.success).toBe(true);
    expect(result.data).toMatchObject({ status: 'dry_run', pluginBuild: { commit: null, dirty: null }, sourceMetadata: { frameCount: 121, frameRate: 30 }, priceEstimate: { amount: null }, acceptance: 'provider acceptance: NOT VERIFIED for this model and task' });
    const text = JSON.stringify(result);
    expect(text).toContain('sha256'); expect(text).not.toContain('never-real-key'); expect(text).not.toContain('base64,');
    expect(wire.mock.calls.every(([options]) => options.method !== 'POST')).toBe(true); expect(f.vault.createBinary).not.toHaveBeenCalled(); expect(f.vault.adapter.append).not.toHaveBeenCalled();
  });
  it('precomputed UTF-8 size equals the real serialized request and includes unicode', async () => {
    const f = fixture(); const service = new VideoGenerationService(f.deps.app, f.vault, { llmSettings: f.deps.llmSettings });
    const prepared = await prepareOpenRouterVideo(f.vault, service.resolveRequest({ ...f.params, prompt: '雪 🌞', referenceImages: ['style.png'] }), evidence);
    const body = serializeVideoRequest(prepared);
    expect(new TextEncoder().encode(body).byteLength).toBe(prepared.bodyBytes);
    const json = JSON.parse(body);
    expect(json).toMatchObject({ task: 'edit', duration: 4, provider: { data_collection: 'deny' } });
    expect(json.input_references[0].video_url.url).toBe('data:video/mp4;base64,' + Buffer.from(f.bytes).toString('base64'));
    expect(json.input_references[1].image_url.url).toBe('data:image/png;base64,AQID');
  });
  it.each([
    { model: 'alibaba/happywan', error: /public HTTPS.*not publish.*gemini/s },
    { sourceVideoUrl: 'https://example.com/source.mp4', error: /exactly one/ },
    { sourceVideoPath: 'missing.mp4', error: /not found/ },
    { sourceVideoPath: '../source.mp4', error: /vault-relative/ },
    { sourceVideoPath: 'source.mov', error: /container/ },
    { referenceImages: Array(7).fill('style.png'), error: /at most 6/ },
    { task: 'generate' as const, error: /maximum is 3s/ },
    { firstFrameImage: 'style.png', error: /combined/ },
    { model: 'google/veo-3.1-fast', error: /public HTTPS/ },
  ])('rejects invalid input before a wire request: %j', async ({ error, ...change }) => {
    const f = fixture(); const wire = jest.fn(async (_options: { method?: string }) => modelReply()); __setRequestUrlMock(wire);
    const result = await new GenerateVideoTool(f.deps).execute({ ...f.params, ...change });
    expect(result.success).toBe(false); expect(result.error).toMatch(error); expect(wire.mock.calls.every(([options]) => options.method !== 'POST')).toBe(true);
  });
  it('refuses source or envelope overflow before reading or encoding files', async () => {
    const f = fixture(); f.source.stat.size = NEXUS_VIDEO_SOURCE_BYTES + 1;
    const result = await new GenerateVideoTool(f.deps).execute({ ...f.params, dryRun: true });
    expect(result.error).toContain('Nexus limit (the provider publishes none)'); expect(f.vault.readBinary).not.toHaveBeenCalled();
    f.source.stat.size = NEXUS_VIDEO_SOURCE_BYTES;
    const oversized = await new GenerateVideoTool(f.deps).execute({ ...f.params, dryRun: true, prompt: 'x'.repeat(NEXUS_VIDEO_BODY_BYTES) });
    expect(oversized.error).toContain('Nexus limit'); expect(f.vault.readBinary).not.toHaveBeenCalled();
  });
  it('rejects provider-documented input duration before a paid call', async () => {
    const f = fixture(); jest.mocked(f.vault.readBinary).mockResolvedValue(sampleMp4(481, 30));
    const result = await new GenerateVideoTool(f.deps).execute({ ...f.params, dryRun: true });
    expect(result.error).toContain('maximum is 15s');
  });
  it('persists before polling; a fresh tool resumes the edit and measures the output', async () => {
    const submittedBuild = { commit: 'a'.repeat(40), dirty: true, state: 'dirty' as const };
    const identitySpy = jest.spyOn(buildIdentity, 'getBuildIdentity').mockReturnValue(submittedBuild);
    const f = fixture(); let complete = false; let submissions = 0;
    __setRequestUrlMock(async options => {
      if (options.url.endsWith('/models')) return { status: 200, json: { data: [{ id: omni, supported_durations: [3, 4, 5, 6], supported_tasks: ['generate', 'edit', 'extend'], input_modalities: [{ type: 'video' }] }] } };
      if (options.method === 'POST') { submissions++; const body = JSON.parse(String(options.body)); expect(body.task).toBe('edit'); return { status: 202, json: { id: 'edit-1', status: 'pending', polling_url: 'https://openrouter.ai/api/v1/videos/edit-1' } }; }
      expect(f.vault.adapter.append).toHaveBeenCalled();
      if (options.url.includes('/content')) return { status: 200, arrayBuffer: sampleMp4(97, 24) };
      return { status: 200, json: { status: complete ? 'completed' : 'pending', usage: complete ? { cost: 0.31 } : undefined } };
    });
    const initial = await new GenerateVideoTool(f.deps).execute({ ...f.params, timeoutMs: 1, pollIntervalMs: 1 });
    expect(initial.data).toMatchObject({ status: 'in_progress', pluginBuild: submittedBuild, sourceMetadata: { frameCount: 121 } });
    const jobId = (initial.data as { jobId: string }).jobId;
    expect(jobId).toMatch(/^artifact_/);
    expect((await new ArtifactJobStore(f.vault).get(jobId))?.request?.pluginBuild).toEqual(submittedBuild);
    expect(Array.from(f.records.values()).join('')).not.toMatch(/base64,|never-real-key|sourceVideoUrl/);
    complete = true;
    identitySpy.mockReturnValue({ commit: 'b'.repeat(40), dirty: false, state: 'clean' });
    const final = await new CheckGeneratedArtifactTool(f.deps).execute({ jobId });
    expect(final.success).toBe(true);
    expect(final.data).toMatchObject({ pluginBuild: submittedBuild });
    expect(final.data).toMatchObject({ sourceMetadata: { frameCount: 121, frameRate: 30 }, outputMetadata: { frameCount: 97, frameRate: 24 }, durationSeconds: 97 / 24, costUSD: 0.31 });
    expect(JSON.stringify(final.data)).toContain('Frame count differs'); expect(submissions).toBe(1);
    const again = await new CheckGeneratedArtifactTool(f.deps).execute({ jobId });
    expect(again.success).toBe(true); expect(f.vault.createBinary).toHaveBeenCalledTimes(1);
    expect(again.data).toMatchObject({ pluginBuild: submittedBuild });
    expect((await new ArtifactJobStore(f.vault).get(jobId))?.request?.pluginBuild).toEqual(submittedBuild);
  });
  it('persists BYOK fee separately, repairs old completed edit controls and refreshes without media IO', async () => {
    const f = fixture(); let posts = 0, downloads = 0, metadata = 0;
    __setRequestUrlMock(async options => {
      if (options.url.endsWith('/models')) return modelReply();
      if (options.url.includes('/generation?')) {
        metadata++; expect(options.method).toBe('GET'); expect(options.body).toBeUndefined();
        expect([...new URL(options.url).searchParams.keys()]).toEqual(['id']);
        return { status: 200, json: { data: { id: 'charge-job', total_cost: 0, is_byok: true, upstream_inference_cost: 0 } } };
      }
      if (options.url.includes('/content')) { downloads++; return { status: 200, arrayBuffer: sampleMp4(97, 24) }; }
      if (options.method === 'POST') posts++;
      return { status: options.method === 'POST' ? 202 : 200, json: { id: 'charge-job', generation_id: 'charge-job', status: 'completed', usage: { cost: 0, is_byok: true } } };
    });
    const generated = await new GenerateVideoTool(f.deps).execute(f.params);
    expect(generated.success).toBe(true); expect(generated.data).toMatchObject({ cost: 'NOT REPORTED', billing: { openRouterCostUSD: 0, isByok: true, status: 'not_reported' }, outputControls: { aspectRatio: 'not sent for an edit', resolution: 'not sent for an edit' } });
    const id = (generated.data as { jobId: string }).jobId; const store = new ArtifactJobStore(f.vault); const record = (await store.get(id))!;
    expect(record.request?.aspectRatio).toBeUndefined(); expect(record.request?.resolution).toBeUndefined();
    await store.update(id, { request: { ...record.request, aspectRatio: '16:9', resolution: '720p' }, result: { ...record.result, costUSD: 0, aspectRatio: '16:9', resolution: '720p' } });
    const checked = await new CheckGeneratedArtifactTool(f.deps).execute({ jobId: id });
    expect(checked.success).toBe(true); expect(checked.data).toMatchObject({ cost: 'NOT REPORTED' });
    const saved = (await new ArtifactJobStore(f.vault).get(id))!;
    expect(saved.result?.costUSD).toBeUndefined(); expect(saved.result?.aspectRatio).toBeUndefined(); expect(saved.result?.resolution).toBeUndefined();
    expect(saved.request?.aspectRatio).toBeUndefined(); expect(saved.request?.resolution).toBeUndefined();
    expect(saved.result?.billing).toMatchObject({ openRouterCostUSD: 0, isByok: true });
    expect(posts).toBe(1); expect(downloads).toBe(1); expect(metadata).toBe(2); expect(f.vault.createBinary).toHaveBeenCalledTimes(1);
    f.deps.llmSettings.providers.openrouter.enabled = false;
    const offline = await new CheckGeneratedArtifactTool(f.deps).execute({ jobId: id });
    expect(offline.success).toBe(true); expect(offline.data).toMatchObject({ cost: 'NOT REPORTED', billing: { status: 'not_reported', note: expect.stringContaining('not configured') } });
    expect(metadata).toBe(2); expect(posts).toBe(1); expect(downloads).toBe(1);
  });
  it('keeps a completed output and reported video charge if generation billing lookup fails', async () => {
    const f = fixture(); let posts = 0, lookups = 0;
    __setRequestUrlMock(async options => {
      if (options.url.endsWith('/models')) return modelReply();
      if (options.url.includes('/generation?')) { lookups++; return { status: 500, json: { error: { message: 'Metadata not available' } } }; }
      if (options.url.includes('/content')) return { status: 200, arrayBuffer: sampleMp4(97, 24) };
      if (options.method === 'POST') posts++;
      return { status: 200, json: { id: 'charge-job', status: 'completed', usage: { cost: 0.42, is_byok: false } } };
    });
    const result = await new GenerateVideoTool(f.deps).execute(f.params);
    expect(result.success).toBe(true); expect(result.data).toMatchObject({ cost: 0.42, costUSD: 0.42, billing: { source: 'OpenRouter video status: usage.cost' } });
    expect(posts).toBe(1); expect(lookups).toBe(1); expect(f.vault.createBinary).toHaveBeenCalledTimes(1);
  });
  it('handles a provider size refusal with its words and actual sent sizes', async () => {
    const f = fixture(); __setRequestUrlMock(async options => options.url.endsWith('/models') ? { status: 200, json: { data: [{ id: omni, supported_durations: [3, 4, 5, 6], supported_tasks: ['edit'], input_modalities: [{ type: 'video' }] }] } } : { status: 413, json: { error: { message: 'Clip too large for this endpoint' } } });
    const result = await new GenerateVideoTool(f.deps).execute(f.params);
    expect(result.error).toMatch(/Clip too large.*source bytes:.*request UTF-8 bytes:.*not documented.*not billed/s);
  });
  it('records the actual aspect_ratio refusal with its field, keys, count and no automatic retry', async () => {
    const submittedBuild = { commit: 'a'.repeat(40), dirty: true, state: 'dirty' as const };
    const identitySpy = jest.spyOn(buildIdentity, 'getBuildIdentity').mockReturnValue(submittedBuild);
    const f = fixture(); let posts = 0;
    const providerMessage = 'This model does not accept aspect_ratio (or a size that implies one) when task is edit.';
    __setRequestUrlMock(async options => options.url.endsWith('/models') ? modelReply() : (++posts, { status: 400, json: { error: { message: providerMessage } } }));
    const result = await new GenerateVideoTool(f.deps).execute(f.params);
    expect(result.success).toBe(false); expect(result.error).toContain('Provider refused field(s) aspect_ratio, size');
    expect(result.error).toContain(providerMessage); expect(posts).toBe(1);
    expect(result.data).toMatchObject({ status: 'refused', refusalCount: 1, offendingFields: ['aspect_ratio', 'size'] });
    const jobId = (result.data as { jobId: string }).jobId;
    expect(result.data).toMatchObject({ pluginBuild: submittedBuild });
    expect((await new ArtifactJobStore(f.vault).get(jobId))?.request?.pluginBuild).toEqual(submittedBuild);
    const events = Array.from(f.records.values()).join('');
    expect(events).toContain(providerMessage); expect(events).toContain('submittedAt'); expect(events).toContain('requestKeys');
    expect(events).not.toMatch(/Restyle as|source.mp4|style.png|data:video|never-real-key/);
    identitySpy.mockReturnValue({ commit: 'b'.repeat(40), dirty: false, state: 'clean' });
    const checked = await new CheckGeneratedArtifactTool(f.deps).execute({ jobId });
    expect(checked.data).toMatchObject({ pluginBuild: submittedBuild });
    expect(checked.success).toBe(false); expect(checked.error).toBe(providerMessage); expect(posts).toBe(1);
    const preview = await new GenerateVideoTool(f.deps).execute({ ...f.params, dryRun: true });
    expect(preview.data).toMatchObject({ refusalCount: 1, acceptance: 'provider acceptance: NOT VERIFIED for this model and task' });
  });
  it('uses only keys/kinds from a persisted accepted shape after a fresh tool starts', async () => {
    const f = fixture(); let posts = 0;
    __setRequestUrlMock(async options => options.url.endsWith('/models') ? modelReply() : options.method === 'POST'
      ? (++posts, { status: 202, json: { id: 'accepted-shape', status: 'pending' } }) : { status: 200, json: { status: 'pending' } });
    await new GenerateVideoTool(f.deps).execute({ ...f.params, referenceImages: ['style.png'], timeoutMs: 1, pollIntervalMs: 1 });
    const preview = await new GenerateVideoTool(f.deps).execute({ ...f.params, prompt: 'A different private prompt', referenceImages: ['style.png'], dryRun: true });
    expect(preview.success).toBe(true); expect(String((preview.data as { acceptance: string }).acceptance)).toMatch(/matches a shape accepted on .*NOT verified/);
    const otherShape = await new GenerateVideoTool(f.deps).execute({ ...f.params, dryRun: true });
    expect(otherShape.data).toMatchObject({ acceptance: 'provider acceptance: NOT VERIFIED for this model and task' });
    expect(posts).toBe(1); expect(Array.from(f.records.values()).join('')).not.toMatch(/Restyle as|source.mp4|style.png|A different private prompt/);
  });
  it.each([{ aspectRatio: '9:16' as const }, { resolution: '1080p' as const }, { seed: 7 }, { generateAudio: false }])('refuses explicit unsupported Omni edit controls before reading media: %j', async control => {
    const f = fixture(); const result = await new GenerateVideoTool(f.deps).execute({ ...f.params, ...control, dryRun: true });
    expect(result.success).toBe(false); expect(result.error).toMatch(/Explicit .*REFUSED/);
    expect(f.vault.readBinary).not.toHaveBeenCalled(); expect(publicUrl.resolvePublicVideoUrl).not.toHaveBeenCalled();
  });
  it('explains fractional requested seconds accurately and still measures fractional source duration', async () => {
    const f = fixture(); const result = await new GenerateVideoTool(f.deps).execute({ ...f.params, seconds: 5.1, dryRun: true });
    expect(result.error).toMatch(/positive whole number.*fractional durations/);
  });
  it('fails closed when live capabilities no longer include edit', async () => {
    const f = fixture(); const wire = jest.fn(async () => ({ status: 200, json: { data: [{ id: omni, supported_tasks: ['generate'], input_modalities: [{ type: 'video' }] }] } })); __setRequestUrlMock(wire);
    expect((await new GenerateVideoTool(f.deps).execute(f.params)).error).toContain('Live video listing'); expect(wire).toHaveBeenCalledTimes(1);
  });
  it('does not retry a no-training routing refusal with relaxed privacy', async () => {
    const f = fixture();
    const wire = jest.fn(async options => options.url.endsWith('/models') ? { status: 200, json: { data: [{ id: omni, supported_durations: [3, 4, 5, 6], supported_tasks: ['edit'], input_modalities: [{ type: 'video' }] }] } } : { status: 404, json: { error: { message: 'No endpoints found matching your data policy' } } });
    __setRequestUrlMock(wire);
    const result = await new GenerateVideoTool(f.deps).execute(f.params);
    expect(result.error).toMatch(/No endpoints found.*data_collection=deny.*No training-capable fallback/s);
    expect(wire.mock.calls.filter(([options]) => options.method === 'POST')).toHaveLength(1);
    expect(JSON.parse(String(wire.mock.calls.find(([options]) => options.method === 'POST')![0].body)).provider.data_collection).toBe('deny');
  });
  it('returns the provider recovery id even if local job persistence fails', async () => {
    const f = fixture(); jest.mocked(f.vault.adapter.append).mockRejectedValue(new Error('disk full'));
    __setRequestUrlMock(async options => options.url.endsWith('/models') ? { status: 200, json: { data: [{ id: omni, supported_durations: [3, 4, 5, 6], supported_tasks: ['edit'], input_modalities: [{ type: 'video' }] }] } } : { status: 202, json: { id: 'accepted-before-disk-error', status: 'pending', polling_url: 'https://openrouter.ai/api/v1/videos/accepted-before-disk-error' } });
    const result = await new GenerateVideoTool(f.deps).execute(f.params);
    expect(result.data).toMatchObject({ status: 'in_progress', providerJobId: 'accepted-before-disk-error' });
    expect(result.error).toMatch(/storage failed.*do not submit again/s);
  });
  it('warns about the provider 10/15-second conflict and mismatched framing before payment', async () => {
    const f = fixture(); jest.mocked(f.vault.readBinary).mockResolvedValue(sampleMp4(331, 30, { width: 1720, height: 720 }));
    const result = await new GenerateVideoTool(f.deps).execute({ ...f.params, dryRun: true });
    expect(result.success).toBe(true);
    const text = JSON.stringify(result.data);
    expect(text).toContain('10–15s'); expect(text).toContain('24 fps'); expect(text).toContain('Generation-shape caution (not verified for edit/extend)'); expect(text).toContain('does not crop or pad');
  });
  it('checks URL public DNS without fetching the path on dry run, reports unmeasured source', async () => {
    const f = fixture(); const download = jest.spyOn(readUrl, 'readVideoUrl').mockResolvedValue(f.bytes);
    const result = await new GenerateVideoTool(f.deps).execute({ ...f.params, model: 'x-ai/grok-imagine-video', sourceVideoPath: undefined, sourceVideoUrl: 'https://example.com/source.mp4?token=secret', seconds: undefined, dryRun: true });
    expect(result.success).toBe(true); expect(download).not.toHaveBeenCalled(); expect(JSON.stringify(result)).not.toContain('token=secret'); expect(JSON.stringify(result)).toContain('Source measurement NOT RUN');
  });
  it.each(['alibaba/happywan', 'alibaba/happywan-prime'])('previews %s edit with source link and pictures using DNS only', async model => {
    const f=fixture(); const fetch=jest.spyOn(readUrl,'readVideoUrl').mockRejectedValue(Error('Must not fetch source during DNS-only dry run'));
    jest.mocked(publicUrl.resolvePublicVideoUrl).mockResolvedValue({ host:'sample.tailnet.ts.net',port:10000,address:'8.8.8.8',resolver:'public DNS',checkedAt:'2026-12-11T00:00:00Z' });
    const source='https://sample.tailnet.ts.net:10000/0123456789abcdef0123456789abcdef/clip.mp4';
    const result=await new GenerateVideoTool(f.deps).execute({ ...f.params,model,sourceVideoPath:undefined,sourceVideoUrl:source,referenceImages:['style.png'],seconds:undefined,resolution:'720p',dryRun:true });
    expect(result.success).toBe(true); const d=result.data as {request:Record<string,unknown>;sourceUrlCheck:Record<string,unknown>;validationBasis:Record<string, {action:string}>;priceEstimate:{amount:unknown}};
    expect(Object.keys(d.request).sort()).toEqual(['input_references','model','prompt','provider','resolution','task']);
    expect(d.request.resolution).toBe('720p'); expect(JSON.stringify(result)).toContain('costs twice 720p'); expect(JSON.stringify(result)).toContain('source length NOT MEASURED');
    expect(d.sourceUrlCheck).toMatchObject({host:'sample.tailnet.ts.net',port:10000,measurement:expect.stringContaining('NOT RUN')});
    expect(d.validationBasis.sourceMetadata.action).toBe('omitted'); expect(d.validationBasis.sourceLimits.action).toBe('omitted'); expect(d.priceEstimate.amount).toBeNull();
    expect(JSON.stringify(result)).not.toContain('0123456789abcdef'); expect(fetch).not.toHaveBeenCalled();
  });
  it.each(['alibaba/happywan', 'alibaba/happywan-prime'])('refuses explicit duration on %s before any source access', async model => {
    const f = fixture(); const fetch = jest.spyOn(readUrl, 'readVideoUrl').mockRejectedValue(Error('Forbidden source fetch'));
    const result = await new GenerateVideoTool(f.deps).execute({ ...f.params, model, sourceVideoPath: undefined,
      sourceVideoUrl: 'https://example.com/secret.mp4', seconds: 5, resolution: '720p', dryRun: true });
    expect(result.success).toBe(false); expect(result.error).toMatch(/seconds.*REFUSED.*follows the source's length.*Omit --seconds/);
    expect(fetch).not.toHaveBeenCalled(); expect(publicUrl.resolvePublicVideoUrl).not.toHaveBeenCalled(); expect(f.vault.readBinary).not.toHaveBeenCalled();
  });
  it('gates new inputs by configured capability, including disabling all byte-capable models', () => {
    const f = fixture();
    for (const model of [omni, 'google/gemini-omni-1.1-flash']) f.deps.llmSettings.providers.openrouter.models[model] = { enabled: false };
    expect(new GenerateVideoTool(f.deps).getParameterSchema().properties).not.toHaveProperty('sourceVideoPath');
    expect(getVideoModel('openrouter', 'runway/aleph-2')).toBeUndefined();
  });
  it.each(['http://example.com/a.mp4', 'https://127.1/a.mp4', 'https://10.0.0.1/a.mp4', 'https://user:password@example.com/a.mp4', 'https://[::1]/a.mp4'])('rejects a non-public source URL %s', url => {
    expect(() => validateSourceUrl(url)).toThrow();
  });
});
