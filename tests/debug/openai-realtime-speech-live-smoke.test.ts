/**
 * Live smoke for OpenAI read aloud on gpt-realtime-2.1-mini.
 *
 * Drives the shipped path — SpeechSynthesisService → OpenAIRealtimeSpeechAdapter
 * — against the real API: a real client-secret request and a real WebSocket
 * (Node's global WebSocket). The socket is wrapped only to time it and record
 * the transcript of what the model read, so the test can check it read the
 * text rather than answering it.
 *
 * Skipped unless enabled. Reads OPENAI_API_KEY from the environment or the
 * repo's .env. One short sentence per run.
 *
 *   RUN_LIVE_OPENAI_SPEECH_SMOKE=1 npx jest tests/debug/openai-realtime-speech-live-smoke.test.ts --runInBand --no-coverage --forceExit
 *
 * Also time the retiring Speech API models on the same sentence (they work
 * until 2027-01-06):
 *   OPENAI_SPEECH_SMOKE_COMPARE=1
 *
 * Also read a ~1,450-character passage, which the adapter splits into two
 * responses on one session, and check the transcript matches the text:
 *   OPENAI_SPEECH_SMOKE_LONG=1
 */

import * as fs from 'node:fs';
import * as https from 'node:https';
import * as path from 'node:path';
import { __setRequestUrlMock } from '../mocks/obsidian';
import { OpenAIRealtimeSpeechAdapter, type RealtimeSpeechSocket } from '../../src/services/readAloud/OpenAIRealtimeSpeechAdapter';
import { SpeechSynthesisService } from '../../src/services/readAloud/SpeechSynthesisService';
import { DEFAULT_LLM_PROVIDER_SETTINGS, type LLMProviderSettings } from '../../src/types/llm/ProviderTypes';

jest.setTimeout(120_000);

const RUN_LIVE = process.env.RUN_LIVE_OPENAI_SPEECH_SMOKE === '1';
const COMPARE = process.env.OPENAI_SPEECH_SMOKE_COMPARE === '1';
const LONG = process.env.OPENAI_SPEECH_SMOKE_LONG === '1';
const describeLive = RUN_LIVE ? describe : describe.skip;

const SENTENCE = 'Nexus can read your notes aloud. One, two, three.';

function getEnv(name: string): string | undefined {
  if (process.env[name]) return process.env[name];
  const envPath = path.join(process.cwd(), '.env');
  if (!fs.existsSync(envPath)) return undefined;
  const line = fs.readFileSync(envPath, 'utf8').split(/\r?\n/).find(candidate => candidate.startsWith(`${name}=`));
  return line?.slice(name.length + 1).replace(/^['"]|['"]$/g, '');
}

function post(url: string, headers: Record<string, string>, body: string): Promise<{ status: number; headers: Record<string, string>; buffer: Buffer }> {
  return new Promise((resolve, reject) => {
    // No keep-alive, so Jest can exit when the run ends.
    const req = https.request(url, { method: 'POST', headers, agent: false }, (res) => {
      const chunks: Buffer[] = [];
      res.on('data', chunk => chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)));
      res.on('end', () => resolve({
        status: res.statusCode || 0,
        headers: Object.fromEntries(Object.entries(res.headers).map(([key, value]) => [key, String(value ?? '')])),
        buffer: Buffer.concat(chunks),
      }));
    });
    req.on('error', reject);
    req.setTimeout(60_000, () => req.destroy(new Error('request timeout')));
    req.write(body);
    req.end();
  });
}

/** Route requestUrl to the network. Never logs headers. */
function useRealRequestUrl(): void {
  __setRequestUrlMock(async (request: { url: string; method?: string; headers?: Record<string, string>; body?: string }) => {
    const response = await post(request.url, request.headers ?? {}, String(request.body ?? ''));
    const text = response.buffer.toString('utf8');
    let json: unknown = null;
    try { json = JSON.parse(text); } catch { /* not JSON */ }
    return {
      status: response.status,
      headers: response.headers,
      text,
      json,
      arrayBuffer: response.buffer.buffer.slice(response.buffer.byteOffset, response.buffer.byteOffset + response.buffer.byteLength),
    } as never;
  });
}

interface SocketTrace {
  openedAt?: number;
  firstAudioAt?: number;
  events: string[];
  transcript: string;
  usage: unknown[];
}

/** A real WebSocket whose incoming frames are also recorded. */
function tracingSocketFactory(trace: SocketTrace) {
  return (url: string, protocols: string[]): RealtimeSpeechSocket => {
    const socket = new WebSocket(url, protocols);
    const wrapper: RealtimeSpeechSocket = {
      get readyState() { return socket.readyState; },
      onopen: null,
      onmessage: null,
      onerror: null,
      onclose: null,
      send: data => socket.send(data),
      close: (code, reason) => socket.close(code, reason),
    };
    socket.onopen = (event) => { trace.openedAt = Date.now(); wrapper.onopen?.(event); };
    socket.onerror = (event) => wrapper.onerror?.(event);
    socket.onclose = (event) => wrapper.onclose?.({ code: event.code, reason: event.reason });
    socket.onmessage = (event) => {
      if (typeof event.data === 'string') {
        const parsed = JSON.parse(event.data) as { type?: string; transcript?: string; error?: unknown; response?: { usage?: unknown } };
        trace.events.push(parsed.type ?? '?');
        if (parsed.type === 'response.output_audio.delta' && !trace.firstAudioAt) trace.firstAudioAt = Date.now();
        if (parsed.type === 'response.output_audio_transcript.done' && parsed.transcript) trace.transcript += `${parsed.transcript} `;
        if (parsed.type === 'response.done' && parsed.response?.usage) trace.usage.push(parsed.response.usage);
        if (parsed.type === 'error') console.log('server error event', JSON.stringify(parsed.error));
      }
      wrapper.onmessage?.({ data: event.data });
    };
    return wrapper;
  };
}

/** Root-mean-square of 16-bit PCM after a 44-byte WAV header, 0..1. Silence is ~0. */
function wavRms(audio: Uint8Array): number {
  const view = new DataView(audio.buffer, audio.byteOffset + 44, audio.byteLength - 44);
  let sum = 0;
  const samples = Math.floor(view.byteLength / 2);
  for (let index = 0; index < samples; index += 1) {
    const value = view.getInt16(index * 2, true) / 32768;
    sum += value * value;
  }
  return samples ? Math.sqrt(sum / samples) : 0;
}

function normalizeWords(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
}

describeLive('OpenAI read aloud on gpt-realtime-2.1-mini (live)', () => {
  const apiKey = getEnv('OPENAI_API_KEY') ?? '';

  beforeAll(() => {
    if (!apiKey) throw new Error('OPENAI_API_KEY is not set in the environment or .env');
    useRealRequestUrl();
  });

  it('reads a short sentence through SpeechSynthesisService and returns WAV audio', async () => {
    const trace: SocketTrace = { events: [], transcript: '', usage: [] };
    const settings = JSON.parse(JSON.stringify(DEFAULT_LLM_PROVIDER_SETTINGS)) as LLMProviderSettings;
    settings.providers.openai = { ...settings.providers.openai, apiKey, enabled: true };
    // A saved pre-retirement selection, to exercise the migration on the way.
    settings.defaultSpeechModel = { provider: 'openai', model: 'gpt-4o-mini-tts', voice: 'nova', source: 'user' };

    const service = new SpeechSynthesisService(settings);
    const adapter = new OpenAIRealtimeSpeechAdapter({ apiKey, createSocket: tracingSocketFactory(trace) });
    (service as unknown as { adapters: Map<string, unknown> }).adapters.set('openai', adapter);

    const started = Date.now();
    const result = await service.synthesize({ text: SENTENCE });
    const finished = Date.now();

    const audio = new Uint8Array(result.audioData);
    const pcmBytes = audio.byteLength - 44;
    const seconds = pcmBytes / 2 / 24000;
    console.log(JSON.stringify({
      model: result.model,
      voice: result.voice,
      mimeType: result.mimeType,
      wavBytes: audio.byteLength,
      audioSeconds: Number(seconds.toFixed(2)),
      rms: Number(wavRms(audio).toFixed(4)),
      msToSocketOpen: trace.openedAt ? trace.openedAt - started : null,
      msToFirstAudio: trace.firstAudioAt ? trace.firstAudioAt - started : null,
      msTotal: finished - started,
      transcript: trace.transcript.trim(),
      usage: trace.usage,
      events: Array.from(new Set(trace.events)),
    }, null, 2));

    expect(result).toMatchObject({ provider: 'openai', model: 'gpt-realtime-2.1-mini', voice: 'marin', mimeType: 'audio/wav' });
    expect(String.fromCharCode(...audio.subarray(0, 4))).toBe('RIFF');
    expect(seconds).toBeGreaterThan(1);
    expect(wavRms(audio)).toBeGreaterThan(0.005);
    expect(normalizeWords(trace.transcript)).toContain('read your notes aloud');
  });

  (LONG ? it : it.skip)('reads a passage longer than one response word for word, in order', async () => {
    const trace: SocketTrace = { events: [], transcript: '', usage: [] };
    const passage = [
      'The garden behind the old library was planted in the spring of nineteen twelve.',
      'Its first gardener kept a notebook of every seed she sowed, the date, the weather and the result.',
      'Most entries are short: beans did well, the lettuce bolted, the frost came early.',
      'A few run for pages, describing a rose she grafted from a cutting her mother had carried across the ocean.',
      'The rose still grows by the north wall, and every June it opens pale pink flowers that smell faintly of cloves.',
      'Visitors often ask whether the notebook survived. It did, and it sits in a glass case in the reading room.',
      'Library staff turn one page each week, so that over a year a patient reader can follow a whole season of her work.',
      'Some of her advice still holds. Water in the morning, not at night. Mulch before the heat arrives.',
      'Never plant mint where you cannot contain it, because it will take the whole bed by August.',
      'The last entry is dated October, nineteen forty, and says only that the garden is ready for winter.',
      'Nobody knows why she stopped writing, but the garden has been tended without a break ever since.',
      'Each new gardener adds a single line to a fresh notebook on their first day, and the tradition continues.',
      'This year the line reads: the mint is still contained.',
      'Next spring the library plans to open the garden on Sunday mornings, with tours led by volunteers.',
      'Anyone who brings a cutting from their own garden may plant it in the bed set aside by the gate.',
    ].join(' ');
    const adapter = new OpenAIRealtimeSpeechAdapter({ apiKey, createSocket: tracingSocketFactory(trace) });
    const started = Date.now();
    const result = await adapter.synthesize({ text: passage, provider: 'openai', model: 'gpt-realtime-2.1-mini', voice: 'cedar' });
    const audio = new Uint8Array(result.audioData);
    const seconds = (audio.byteLength - 44) / 2 / 24000;
    const expected = normalizeWords(passage).split(' ');
    const heard = new Set(normalizeWords(trace.transcript).split(' '));
    const coverage = expected.filter(word => heard.has(word)).length / expected.length;
    console.log(JSON.stringify({
      chars: passage.length,
      responses: trace.events.filter(type => type === 'response.done').length,
      audioSeconds: Number(seconds.toFixed(2)),
      rms: Number(wavRms(audio).toFixed(4)),
      msToFirstAudio: trace.firstAudioAt ? trace.firstAudioAt - started : null,
      msTotal: Date.now() - started,
      wordCoverage: Number(coverage.toFixed(3)),
      transcript: trace.transcript.trim(),
    }, null, 2));
    // Over 1,200 characters plus the preprocessor's 240-character trailing allowance.
    expect(passage.length).toBeGreaterThan(1440);
    expect(trace.events.filter(type => type === 'response.done').length).toBe(2);
    expect(coverage).toBeGreaterThan(0.95);
  });

  (COMPARE ? it : it.skip)('times the retiring Speech API models on the same sentence', async () => {
    for (const model of ['gpt-4o-mini-tts', 'tts-1']) {
      const started = Date.now();
      const response = await post('https://api.openai.com/v1/audio/speech', {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      }, JSON.stringify({ model, input: SENTENCE, voice: 'alloy', response_format: 'wav' }));
      const pcmBytes = response.buffer.byteLength - 44;
      console.log(JSON.stringify({ model, status: response.status, msTotal: Date.now() - started, audioSeconds: Number((pcmBytes / 2 / 24000).toFixed(2)) }));
      expect(response.status).toBe(200);
    }
  });
});
