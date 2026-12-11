/** Assert the actual outgoing request. A text-only prompt can look like a valid answer. */
import { __setRequestUrlMock, type Vault } from 'obsidian';
import { LLMService } from '../../src/services/llm/core/LLMService';
import { mediaEmbeds, prepareMedia } from '../../src/services/llm/core/MediaInput';
import { OpenAIAdapter } from '../../src/services/llm/adapters/openai/OpenAIAdapter';
import { OpenRouterAdapter } from '../../src/services/llm/adapters/openrouter/OpenRouterAdapter';
import { OpenAICodexAdapter } from '../../src/services/llm/adapters/openai-codex/OpenAICodexAdapter';
import { collect, jsonResponse, sse, sseResponse } from './helpers/llmAdapterTestHarness';

jest.mock('../../src/utils/platform', () => ({
  ...jest.requireActual('../../src/utils/platform'), hasNodeRuntime: () => false
}));

const model = 'gpt-6.3-astra';
const audio = { kind: 'audio' as const, format: 'mp3', mime: 'audio/mpeg', data: 'AQID' };
const clip = { type: 'input_audio', audio_url: 'data:audio/mpeg;base64,AQID' };
const readBinary = jest.fn(async () => new Uint8Array([1, 2, 3]).buffer);
const vault = {
  adapter: {},
  getFileByPath: (path: string) => path === 'missing.mp3' ? null : {
    path, stat: { size: path.includes('huge') ? 110 * 1024 ** 2 : 3 }
  },
  readBinary
} as unknown as Vault;
const answer = { output: [{ type: 'message', content: [{ type: 'output_text', text: 'bell' }] }] };

describe('Astra recording input', () => {
  let service: LLMService;

  beforeEach(async () => {
    readBinary.mockClear();
    service = new LLMService({
      providers: { openai: { apiKey: 'test', enabled: true } },
      defaultModel: { provider: 'openai', model }
    }, vault);
    await service.waitForInit();
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  afterEach(async () => {
    await service.cleanup();
    jest.restoreAllMocks();
  });

  it('recognizes adjacent explicit embeds once and leaves links, escapes and code alone', () => {
    const text = '[[plain.wav]] ![[note.md]] ![[folder/a.MP3|alias]]![[v.mp4]] ![[v.mp4]]';
    expect(mediaEmbeds(text)).toEqual(['folder/a.MP3', 'v.mp4']);
    expect(mediaEmbeds('\\![[escape.mp4]] `![[inline.mp3]]` \n```md\n![[code.mp3]]\n```')).toEqual([]);
  });

  it('sends fresh bytes for identical prompts without caching or reading recordings as notes', async () => {
    const requests: unknown[] = [];
    __setRequestUrlMock(async req => {
      requests.push(JSON.parse(req.body ?? '{}').input);
      return jsonResponse(200, answer);
    });
    for (const path of ['one.mp3', 'two.mp3']) {
      const result = await service.executePrompt({ userPrompt: 'Identify', filepaths: [path] });
      expect(result).toMatchObject({ success: true, response: 'bell', filesIncluded: [path] });
    }
    expect(readBinary).toHaveBeenCalledTimes(2);
    expect(requests).toHaveLength(2);
    expect(requests[0]).toEqual([{ role: 'user', content: [clip, { type: 'input_text', text: 'Identify' }] }]);
  });

  it.each([false, true])('keeps hosted video through the stream and cleans up even on failure (%s)', async fail => {
    const calls: string[] = [];
    let input;
    let tools;
    __setRequestUrlMock(async req => {
      calls.push(req.method + ' ' + req.url?.split('/v1/')[1]);
      if (req.method === 'DELETE') return jsonResponse(200, { deleted: true });
      if (req.url?.endsWith('/files')) {
        const form = new TextDecoder().decode(req.body as unknown as ArrayBuffer);
        expect(form).toContain('user_data');
        expect(form).toContain('expires_after[seconds]');
        expect(form).toContain('3600');
        return jsonResponse(200, { id: 'file-temp' });
      }
      ({ input, tools } = JSON.parse(req.body ?? '{}'));
      return sseResponse(fail
        ? sse({ type: 'response.failed', response: { error: { message: 'bad clip' } } })
        : sse({ type: 'response.output_item.done', item: { type: 'video_read_call' } },
          { type: 'response.output_text.delta', delta: 'tennis' },
          { type: 'response.completed', response: { id: 'resp1' } }));
    });
    const messages = [
      { role: 'user' as const, content: 'old ![[prior.mp3]]' },
      { role: 'assistant' as const, content: 'previous' },
      { role: 'user' as const, content: 'Inspect ![[video.mp4]]' }
    ];
    const run = async () => {
      const events = [];
      for await (const event of service.generateResponseStream(messages, {
        mediaPaths: mediaEmbeds(messages[2].content), webSearch: true,
        tools: [{ type: 'function', function: { name: 'getTools', parameters: {} } }]
      })) events.push(event.type);
      return events;
    };
    if (fail) await expect(run()).rejects.toThrow(/bad clip/);
    else expect(await run()).toContain('turn.completed');
    expect(calls).toEqual(['POST files', 'POST responses', 'DELETE files/file-temp']);
    expect(tools).toEqual([expect.objectContaining({ name: 'getTools' }), { type: 'web_search' },
      { type: 'video_read', execution: 'server' }]);
    expect(input).toEqual([...messages.slice(0, 2), { role: 'user', content: [
      { type: 'input_video_reference', execution: 'server', file_id: 'file-temp' },
      { type: 'input_text', text: messages[2].content }
    ] }]);
    expect(readBinary).toHaveBeenCalledTimes(1);
    expect(messages[2].content).toBe('Inspect ![[video.mp4]]');
  });

  it('uses hosted video for one-shot prompts and removes the upload before returning', async () => {
    const calls: string[] = [];
    __setRequestUrlMock(async req => {
      calls.push(req.method ?? '');
      if (req.url?.endsWith('/files')) return jsonResponse(200, { id: 'file-once' });
      if (req.method === 'DELETE') return jsonResponse(200, { deleted: true });
      const request = JSON.parse(req.body ?? '{}');
      expect(request.stream).toBe(false);
      expect(request.input[0].content[0]).toEqual({
        type: 'input_video_reference', execution: 'server', file_id: 'file-once'
      });
      expect(request.tools).toEqual([{ type: 'video_read', execution: 'server' }]);
      return jsonResponse(200, answer);
    });
    const response = await service.executePrompt({ userPrompt: 'Watch', filepaths: ['demo.mp4'] });
    expect(response.success).toBe(true);
    expect(calls).toEqual(['POST', 'POST', 'DELETE']);
  });

  it('removes the upload on early stream return without submitting the recording again', async () => {
    const calls: string[] = [];
    __setRequestUrlMock(async req => {
      calls.push(req.method ?? '');
      return jsonResponse(200, { id: 'file-cancel' });
    });
    const stream = service.generateResponseStream([{ role: 'user', content: 'Watch' }], { mediaPaths: ['demo.mp4'] });
    expect((await stream.next()).value).toMatchObject({ type: 'response.resolved' });
    await stream.return();
    expect(calls).toEqual(['POST', 'DELETE']);
  });

  it('deletes an earlier upload when a subsequent read fails', async () => {
    const calls: string[] = [];
    __setRequestUrlMock(async req => {
      calls.push(req.method ?? '');
      return jsonResponse(200, { id: 'file-temp' });
    });
    readBinary.mockResolvedValueOnce(new ArrayBuffer(3)).mockRejectedValueOnce(new Error('read failed'));
    const result = await service.executePrompt({ userPrompt: 'Inspect', filepaths: ['video.mp4', 'a.wav'] });
    expect(result).toMatchObject({ success: false, error: expect.stringContaining('read failed') });
    expect(calls).toEqual(['POST', 'DELETE']);
  });

  it('validates paths, models and sizes before any read or upload', async () => {
    const api = new OpenAIAdapter('test');
    for (const path of ['../a.wav', 'missing.mp3', 'huge.mp4', 'a.mov']) {
      await expect(prepareMedia(vault, api, 'openai', model, ['video.mp4', path])).rejects.toThrow();
    }
    await expect(prepareMedia(vault, api, 'openai', 'gpt-6.2-astra', ['a.wav'])).rejects.toThrow(/Audio/);
    await expect(prepareMedia(vault, api, 'openai-codex', model, ['a.wav'])).rejects.toThrow(/Connect/);
    await expect(prepareMedia(vault, new OpenRouterAdapter('test'), 'openrouter', 'openai/' + model,
      ['video.mp4'])).rejects.toThrow(/direct OpenAI/);
    expect(readBinary).not.toHaveBeenCalled();
  });

  it('keeps audio in Codex tool replay and uses the OpenRouter chat format', async () => {
    const requests: Record<string, unknown>[] = [];
    __setRequestUrlMock(async req => {
      requests.push(JSON.parse(req.body ?? '{}'));
      return req.url?.includes('openrouter')
        ? jsonResponse(200, { choices: [{ message: { content: 'bell' } }] })
        : sseResponse(sse({ type: 'response.completed', response: { id: 'test' } }));
    });
    const codex = new OpenAICodexAdapter({
      accessToken: 'test', refreshToken: '', accountId: 'account', expiresAt: Date.now() + 3600000
    });
    const tool = { type: 'function_call_output', call_id: 'call', output: 'result' };
    await collect(codex.generateStreamAsync('', {
      model, media: [audio], conversationHistory: [{ role: 'user', content: 'Listen' }, tool]
    }));
    expect(requests[0].input).toEqual([{ role: 'user', content: [clip, { type: 'input_text', text: 'Listen' }] }, tool]);
    await new OpenRouterAdapter('test').generate('Listen', { model: 'openai/' + model, media: [audio] });
    expect(requests[1].messages).toContainEqual({ role: 'user', content: [
      { type: 'input_audio', input_audio: { data: 'AQID', format: 'mp3' } }, { type: 'text', text: 'Listen' }
    ] });
  });
});
