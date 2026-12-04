/**
 * OpenAI read aloud over the Realtime API, against a scripted socket.
 *
 * The event shapes follow OpenAI's Realtime reference (read 2026-12-04):
 * client_secrets create, response.create with conversation "none",
 * response.output_audio.delta (base64 PCM) and response.done with a status.
 */
import { __setRequestUrlMock } from '../mocks/obsidian';
import {
  OpenAIRealtimeSpeechAdapter,
  type RealtimeSpeechSocket,
} from '../../src/services/readAloud/OpenAIRealtimeSpeechAdapter';
import { SpeechSynthesisService } from '../../src/services/readAloud/SpeechSynthesisService';
import type { ResolvedSpeechSynthesisRequest } from '../../src/services/readAloud/SpeechSynthesisTypes';
import { DEFAULT_LLM_PROVIDER_SETTINGS, type LLMProviderSettings } from '../../src/types/llm/ProviderTypes';

type ServerEvent = Record<string, unknown>;
type ClientEvent = { type: string; response?: Record<string, unknown> };

class FakeSocket implements RealtimeSpeechSocket {
  readyState = 0;
  onopen: ((event: unknown) => void) | null = null;
  onmessage: ((event: { data: unknown }) => void) | null = null;
  onerror: ((event: unknown) => void) | null = null;
  onclose: ((event: { code: number; reason: string }) => void) | null = null;
  sent: ClientEvent[] = [];
  closeCalls: Array<{ code?: number; reason?: string }> = [];
  onClientEvent: (event: ClientEvent) => void = () => undefined;

  constructor(readonly url: string, readonly protocols: string[]) {}

  send(data: string): void {
    const event = JSON.parse(data) as ClientEvent;
    this.sent.push(event);
    this.onClientEvent(event);
  }

  close(code?: number, reason?: string): void {
    this.closeCalls.push({ code, reason });
    this.readyState = 3;
  }

  open(): void {
    this.readyState = 1;
    this.onopen?.({});
  }

  emit(event: ServerEvent, asBlob = false): void {
    const text = JSON.stringify(event);
    this.onmessage?.({ data: asBlob ? new Blob([text]) : text });
  }

  serverClose(code: number, reason = ''): void {
    this.readyState = 3;
    this.onclose?.({ code, reason });
  }
}

const later = (fn: () => void): void => {
  setTimeout(fn, 0);
};
const flush = (): Promise<void> => new Promise(resolve => setTimeout(resolve, 5));

const b64 = (bytes: number[]): string => Buffer.from(bytes).toString('base64');

/** Reads every response.create back as two PCM deltas: [n, 0] and [n, 1], n = piece number. */
function readingServer(socket: FakeSocket): void {
  let piece = 0;
  socket.onClientEvent = (event) => {
    if (event.type !== 'response.create') return;
    piece += 1;
    const n = piece;
    later(() => {
      socket.emit({ type: 'response.created', response: { id: `resp_${n}`, status: 'in_progress' } });
      socket.emit({ type: 'response.output_audio.delta', response_id: `resp_${n}`, delta: b64([n, 0]) });
      socket.emit({ type: 'response.output_audio_transcript.delta', response_id: `resp_${n}`, delta: 'text' });
      socket.emit({ type: 'response.output_audio.delta', response_id: `resp_${n}`, delta: b64([n, 1]) });
      socket.emit({ type: 'response.done', response: { id: `resp_${n}`, status: 'completed', status_details: null } });
    });
  };
}

interface Harness {
  sockets: FakeSocket[];
  requests: Array<{ url: string; headers?: Record<string, string>; body: Record<string, unknown> }>;
  adapter: OpenAIRealtimeSpeechAdapter;
}

function harness(options: {
  server?: (socket: FakeSocket) => void;
  connect?: boolean;
  secretStatus?: number;
  secretJson?: unknown;
  idleTimeoutMs?: number;
  connectTimeoutMs?: number;
} = {}): Harness {
  const sockets: FakeSocket[] = [];
  const requests: Harness['requests'] = [];
  __setRequestUrlMock(async (request: { url: string; body?: string; headers?: Record<string, string> }) => {
    requests.push({ url: request.url, headers: request.headers, body: JSON.parse(String(request.body)) });
    const status = options.secretStatus ?? 200;
    const json = options.secretJson ?? { value: 'ek_test_secret', expires_at: 1 };
    return { status, headers: {}, text: JSON.stringify(json), json, arrayBuffer: new ArrayBuffer(0) } as never;
  });

  const adapter = new OpenAIRealtimeSpeechAdapter({
    apiKey: 'sk-raw-key',
    idleTimeoutMs: options.idleTimeoutMs,
    connectTimeoutMs: options.connectTimeoutMs,
    createSocket: (url, protocols) => {
      const socket = new FakeSocket(url, protocols);
      sockets.push(socket);
      (options.server ?? readingServer)(socket);
      if (options.connect !== false) {
        later(() => {
          socket.open();
          socket.emit({ type: 'session.created', session: { id: 'sess_1' } });
        });
      }
      return socket;
    },
  });

  return { sockets, requests, adapter };
}

function request(overrides: Partial<ResolvedSpeechSynthesisRequest> = {}): ResolvedSpeechSynthesisRequest {
  return { text: 'Hello from Nexus.', provider: 'openai', model: 'gpt-realtime-2.1-mini', voice: 'cedar', ...overrides };
}

function wavParts(audio: ArrayBuffer): { riff: string; wave: string; sampleRate: number; dataBytes: number[] } {
  const view = new DataView(audio);
  const ascii = (offset: number) => String.fromCharCode(...new Uint8Array(audio, offset, 4));
  return {
    riff: ascii(0),
    wave: ascii(8),
    sampleRate: view.getUint32(24, true),
    dataBytes: Array.from(new Uint8Array(audio, 44)),
  };
}

afterEach(() => {
  jest.useRealTimers();
});

describe('OpenAIRealtimeSpeechAdapter: session setup', () => {
  it('mints an ephemeral client secret for an audio-only, mic-less reading session', async () => {
    const { requests, adapter } = harness();
    await adapter.synthesize(request());

    expect(requests).toHaveLength(1);
    expect(requests[0].url).toBe('https://api.openai.com/v1/realtime/client_secrets');
    expect(requests[0].headers?.Authorization).toBe('Bearer sk-raw-key');
    expect(requests[0].body).toMatchObject({
      expires_after: { anchor: 'created_at', seconds: 60 },
      session: {
        type: 'realtime',
        model: 'gpt-realtime-2.1-mini',
        output_modalities: ['audio'],
        audio: {
          input: { turn_detection: null },
          output: { format: { type: 'audio/pcm', rate: 24000 }, voice: 'cedar' },
        },
      },
    });
    const instructions = (requests[0].body.session as { instructions: string }).instructions;
    expect(instructions).toMatch(/exactly as written/);
    expect(instructions).toMatch(/Do not answer it/);
  });

  it('opens the socket with the ephemeral secret, never the raw key', async () => {
    const { sockets, adapter } = harness();
    await adapter.synthesize(request());

    expect(sockets).toHaveLength(1);
    expect(sockets[0].url).toBe('wss://api.openai.com/v1/realtime?model=gpt-realtime-2.1-mini');
    expect(sockets[0].protocols).toEqual(['realtime', 'openai-insecure-api-key.ek_test_secret']);
    expect(sockets[0].protocols.join(' ')).not.toContain('sk-raw-key');
  });

  it('falls back to the model default voice when none is given', async () => {
    const { requests, adapter } = harness();
    const result = await adapter.synthesize(request({ voice: '' }));
    expect((requests[0].body.session as { audio: { output: { voice: string } } }).audio.output.voice).toBe('marin');
    expect(result.voice).toBe('marin');
  });

  it('reports the provider explanation when the client secret is refused, and opens no socket', async () => {
    const { sockets, adapter } = harness({
      secretStatus: 401,
      secretJson: { error: { message: 'Incorrect API key provided: sk-raw***.', type: 'invalid_request_error', code: 'invalid_api_key' } },
    });
    await expect(adapter.synthesize(request())).rejects.toThrow(/OpenAI did not accept the API key.*HTTP 401/);
    expect(sockets).toHaveLength(0);
  });

  it('rejects a client secret response with no token', async () => {
    const { sockets, adapter } = harness({ secretJson: { expires_at: 1 } });
    await expect(adapter.synthesize(request())).rejects.toThrow(/did not include a usable client secret/);
    expect(sockets).toHaveLength(0);
  });

  it('refuses another provider and an unknown model before any request', async () => {
    const { requests, adapter } = harness();
    await expect(adapter.synthesize(request({ provider: 'google' }))).rejects.toThrow(/cannot synthesize provider "google"/);
    await expect(adapter.synthesize(request({ model: 'tts-1' }))).rejects.toThrow(/Unsupported OpenAI speech model "tts-1"/);
    expect(requests).toHaveLength(0);
  });
});

describe('OpenAIRealtimeSpeechAdapter: reading', () => {
  it('sends the text as an out-of-band response and returns the collected PCM as 24 kHz WAV', async () => {
    const { sockets, adapter } = harness();
    const result = await adapter.synthesize(request());

    const creates = sockets[0].sent.filter(event => event.type === 'response.create');
    expect(creates).toEqual([{
      type: 'response.create',
      response: {
        conversation: 'none',
        output_modalities: ['audio'],
        input: [{ type: 'message', role: 'user', content: [{ type: 'input_text', text: 'Hello from Nexus.' }] }],
      },
    }]);
    expect(result).toMatchObject({ provider: 'openai', model: 'gpt-realtime-2.1-mini', voice: 'cedar', mimeType: 'audio/wav' });
    expect(wavParts(result.audioData)).toEqual({ riff: 'RIFF', wave: 'WAVE', sampleRate: 24000, dataBytes: [1, 0, 1, 1] });
  });

  it('closes the socket once the audio is complete', async () => {
    const { sockets, adapter } = harness();
    await adapter.synthesize(request());
    expect(sockets[0].closeCalls).toHaveLength(1);
    expect(sockets[0].onmessage).toBeNull();
  });

  it('reads long text in order on one session, one piece per response, waiting for each to finish', async () => {
    const order: string[] = [];
    const { sockets, adapter } = harness({
      server: socket => {
        readingServer(socket);
        const read = socket.onClientEvent;
        socket.onClientEvent = (event) => {
          if (event.type === 'response.create') {
            order.push(`create ${socket.sent.filter(sent => sent.type === 'response.create').length}`);
          }
          read(event);
        };
        const emit = socket.emit.bind(socket);
        socket.emit = (event: ServerEvent, asBlob?: boolean) => {
          if (event.type === 'response.done') order.push(`done ${(event.response as { id: string }).id}`);
          emit(event, asBlob);
        };
      },
    });
    const sentence = 'This sentence is read aloud by the realtime model. ';
    const text = sentence.repeat(60).trim(); // about 3,000 characters

    const result = await adapter.synthesize(request({ text }));

    expect(sockets).toHaveLength(1);
    const pieces = sockets[0].sent
      .filter(event => event.type === 'response.create')
      .map(event => ((event.response?.input as Array<{ content: Array<{ text: string }> }>)[0].content[0].text));
    expect(pieces.length).toBeGreaterThan(1);
    pieces.forEach(piece => expect(piece.length).toBeLessThanOrEqual(1200 + 240));
    expect(pieces.join(' ')).toBe(text);
    expect(order).toEqual(pieces.flatMap((_piece, index) => [`create ${index + 1}`, `done resp_${index + 1}`]));
    const expected = pieces.flatMap((_piece, index) => [index + 1, 0, index + 1, 1]);
    expect(wavParts(result.audioData).dataBytes).toEqual(expected);
  });

  it('keeps audio in order when frames arrive as Blobs', async () => {
    const { adapter } = harness({
      server: socket => {
        socket.onClientEvent = (event) => {
          if (event.type !== 'response.create') return;
          later(() => {
            socket.emit({ type: 'response.output_audio.delta', delta: b64([1, 2]) }, true);
            socket.emit({ type: 'response.output_audio.delta', delta: b64([3, 4]) });
            socket.emit({ type: 'response.output_audio.delta', delta: b64([5, 6]) }, true);
            socket.emit({ type: 'response.done', response: { status: 'completed' } }, true);
          });
        };
      },
    });
    const result = await adapter.synthesize(request());
    expect(wavParts(result.audioData).dataBytes).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it('rejects text with nothing to read before any request', async () => {
    const { requests, adapter } = harness();
    await expect(adapter.synthesize(request({ text: '   ' }))).rejects.toThrow(/no text to read aloud/);
    expect(requests).toHaveLength(0);
  });
});

describe('OpenAIRealtimeSpeechAdapter: failures close the session', () => {
  it('rejects on a server error event', async () => {
    const { sockets, adapter } = harness({
      server: socket => {
        socket.onClientEvent = (event) => {
          if (event.type === 'response.create') {
            later(() => socket.emit({ type: 'error', error: { type: 'invalid_request_error', code: 'invalid_value', message: "Invalid value: 'nova'." } }));
          }
        };
      },
    });
    await expect(adapter.synthesize(request())).rejects.toThrow("OpenAI realtime speech error: Invalid value: 'nova'. (invalid_value)");
    expect(sockets[0].closeCalls).toHaveLength(1);
  });

  it.each([
    ['failed', { type: 'failed', error: { code: 'server_error', message: 'The server had an error.' } }, /response failed before the text was read: The server had an error\./],
    ['incomplete', { type: 'incomplete', reason: 'max_output_tokens' }, /response incomplete before the text was read: max_output_tokens\./],
    ['cancelled', { type: 'cancelled', reason: 'client_cancelled' }, /response cancelled before the text was read/],
  ])('rejects a response that ends %s', async (status, statusDetails, message) => {
    const { sockets, adapter } = harness({
      server: socket => {
        socket.onClientEvent = (event) => {
          if (event.type !== 'response.create') return;
          later(() => {
            socket.emit({ type: 'response.output_audio.delta', delta: b64([1, 0]) });
            socket.emit({ type: 'response.done', response: { status, status_details: statusDetails } });
          });
        };
      },
    });
    await expect(adapter.synthesize(request())).rejects.toThrow(message);
    expect(sockets[0].closeCalls).toHaveLength(1);
  });

  it('rejects a completed response that carried no audio', async () => {
    const { adapter } = harness({
      server: socket => {
        socket.onClientEvent = (event) => {
          if (event.type === 'response.create') {
            later(() => socket.emit({ type: 'response.done', response: { status: 'completed' } }));
          }
        };
      },
    });
    await expect(adapter.synthesize(request())).rejects.toThrow(/without any audio/);
  });

  it('rejects when the server closes the socket mid-read, with its reason', async () => {
    const { adapter } = harness({
      server: socket => {
        socket.onClientEvent = (event) => {
          if (event.type === 'response.create') later(() => socket.serverClose(1008, 'Invalid ephemeral key'));
        };
      },
    });
    await expect(adapter.synthesize(request())).rejects.toThrow('OpenAI realtime speech connection closed: Invalid ephemeral key');
  });

  it('rejects when the socket errors', async () => {
    const { adapter } = harness({
      connect: false,
      server: socket => later(() => socket.onerror?.({})),
    });
    await expect(adapter.synthesize(request())).rejects.toThrow(/WebSocket failed/);
  });

  it('times out when the session never starts, and closes the socket', async () => {
    const { sockets, adapter } = harness({ connect: false, connectTimeoutMs: 20 });
    await expect(adapter.synthesize(request())).rejects.toThrow('OpenAI realtime speech timed out while connecting.');
    expect(sockets[0].closeCalls).toHaveLength(1);
  });

  it('times out when audio stops arriving mid-response, and closes the socket', async () => {
    const { sockets, adapter } = harness({
      idleTimeoutMs: 20,
      server: socket => {
        socket.onClientEvent = (event) => {
          if (event.type === 'response.create') later(() => socket.emit({ type: 'response.output_audio.delta', delta: b64([1, 0]) }));
        };
      },
    });
    await expect(adapter.synthesize(request())).rejects.toThrow('OpenAI realtime speech timed out waiting for audio.');
    expect(sockets[0].closeCalls).toHaveLength(1);
  });
});

describe('OpenAIRealtimeSpeechAdapter: cancelling', () => {
  it('closes the socket and rejects with AbortError when the signal aborts mid-read', async () => {
    const controller = new AbortController();
    const { sockets, adapter } = harness({
      server: socket => {
        socket.onClientEvent = (event) => {
          if (event.type === 'response.create') {
            later(() => {
              socket.emit({ type: 'response.output_audio.delta', delta: b64([1, 0]) });
              controller.abort();
              socket.emit({ type: 'response.output_audio.delta', delta: b64([2, 0]) });
              socket.emit({ type: 'response.done', response: { status: 'completed' } });
            });
          }
        };
      },
    });
    const longText = 'A sentence to read. '.repeat(200);

    await expect(adapter.synthesize(request({ text: longText, signal: controller.signal }))).rejects.toMatchObject({ name: 'AbortError' });
    await flush();
    expect(sockets[0].closeCalls).toHaveLength(1);
    expect(sockets[0].sent.filter(event => event.type === 'response.create')).toHaveLength(1);
  });

  it('never mints a secret for an already-cancelled request', async () => {
    const controller = new AbortController();
    controller.abort();
    const { requests, sockets, adapter } = harness();
    await expect(adapter.synthesize(request({ signal: controller.signal }))).rejects.toMatchObject({ name: 'AbortError' });
    expect(requests).toHaveLength(0);
    expect(sockets).toHaveLength(0);
  });

  it('opens no socket when cancelled while the secret is being minted', async () => {
    const controller = new AbortController();
    const sockets: FakeSocket[] = [];
    __setRequestUrlMock(async () => {
      controller.abort();
      return { status: 200, headers: {}, text: '', json: { value: 'ek_x' }, arrayBuffer: new ArrayBuffer(0) } as never;
    });
    const adapter = new OpenAIRealtimeSpeechAdapter({
      apiKey: 'sk-raw-key',
      createSocket: (url, protocols) => {
        const socket = new FakeSocket(url, protocols);
        sockets.push(socket);
        return socket;
      },
    });
    await expect(adapter.synthesize(request({ signal: controller.signal }))).rejects.toThrow();
    expect(sockets).toHaveLength(0);
  });
});

describe('read aloud with OpenAI goes through the Realtime adapter', () => {
  const originalWebSocket = (globalThis as { WebSocket?: unknown }).WebSocket;
  afterEach(() => {
    (globalThis as { WebSocket?: unknown }).WebSocket = originalWebSocket;
  });

  it('a saved tts-1 + nova selection reads on gpt-realtime-2.1-mini with marin', async () => {
    const sockets: FakeSocket[] = [];
    class GlobalFakeSocket extends FakeSocket {
      constructor(url: string, protocols: string[]) {
        super(url, protocols);
        sockets.push(this);
        readingServer(this);
        later(() => {
          this.open();
          this.emit({ type: 'session.created' });
        });
      }
    }
    (globalThis as { WebSocket?: unknown }).WebSocket = GlobalFakeSocket;
    const bodies: Array<Record<string, unknown>> = [];
    __setRequestUrlMock(async (req: { body?: string }) => {
      bodies.push(JSON.parse(String(req.body)));
      return { status: 200, headers: {}, text: '', json: { value: 'ek_global' }, arrayBuffer: new ArrayBuffer(0) } as never;
    });

    const settings = JSON.parse(JSON.stringify(DEFAULT_LLM_PROVIDER_SETTINGS)) as LLMProviderSettings;
    settings.providers.openai = { ...settings.providers.openai, apiKey: 'sk-raw-key', enabled: true };
    settings.defaultSpeechModel = { provider: 'openai', model: 'tts-1', voice: 'nova', source: 'user' };

    const result = await new SpeechSynthesisService(settings).synthesize({ text: 'Hello.' });

    expect(result).toMatchObject({ provider: 'openai', model: 'gpt-realtime-2.1-mini', voice: 'marin', mimeType: 'audio/wav' });
    expect(bodies[0]).toMatchObject({ session: { model: 'gpt-realtime-2.1-mini', audio: { output: { voice: 'marin' } } } });
    expect(sockets).toHaveLength(1);
    expect(sockets[0].closeCalls).toHaveLength(1);
  });
});
