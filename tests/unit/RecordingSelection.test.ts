import { __setRequestUrlMock, App, type Vault } from 'obsidian';
import { AttachMediaTool } from '../../src/agents/promptManager/tools/attachMedia';
import { ConfirmModal } from '../../src/settings/components/ConfirmModal';
import { LLMService } from '../../src/services/llm/core/LLMService';
import { GoogleAdapter } from '../../src/services/llm/adapters/google/GoogleAdapter';
import { collect, jsonResponse, sse, sseResponse } from './helpers/llmAdapterTestHarness';
import { mediaToolHarness } from './helpers/mediaToolHarness';

jest.mock('../../src/utils/platform', () => ({
  ...jest.requireActual('../../src/utils/platform'), hasNodeRuntime: () => false
}));

const recording = 'Recordings/daily meeting.mp3';
const attach = 'prompt attach-media "' + recording + '"';
const list = 'storage list --path Recordings';
const args = (tool: string) => ({ tool, workspaceId: 'default', sessionId: 'meeting', memory: 'Audio test', goal: 'Identify sound' });
const readBinary = jest.fn(async () => new Uint8Array([1, 2, 3]).buffer);
const vault = {
  adapter: {},
  getFileByPath: (path: string) => ({ path, stat: { size: 3 } }),
  readBinary
} as unknown as Vault;

function googleCall(tool: string) {
  return { candidates: [{ content: { parts: [{ functionCall: { name: 'useTools', args: args(tool) } }] } }] };
}

function openaiCall(tool: string, round: number) {
  return sseResponse(sse(
    { type: 'response.output_item.done', item: {
      type: 'function_call', call_id: 'call' + round, name: 'useTools', arguments: JSON.stringify(args(tool))
    } },
    { type: 'response.completed', response: { id: 'resp' + round } }
  ));
}

describe('recording selection in native chat', () => {
  let service: LLMService;
  const requests: Record<string, unknown>[] = [];
  beforeEach(async () => {
    requests.length = 0;
    readBinary.mockClear();
    service = new LLMService({
      providers: { google: { apiKey: 'test', enabled: true }, openai: { apiKey: 'test', enabled: true } },
      defaultModel: { provider: 'google', model: 'gemini-4-neon' }
    }, vault);
    await service.waitForInit();
  });
  afterEach(async () => {
    await service.cleanup();
    jest.restoreAllMocks();
  });

  async function run(provider: string) {
    const { executor, tools } = await mediaToolHarness();
    service.setToolExecutor(executor);
    const events = [];
    const model = provider === 'google' ? 'gemini-4-neon' : 'gpt-6.3-astra';
    for await (const event of service.generateResponseStream([{ role: 'user', content: 'Listen to my newest MP3' }], {
      provider, model, tools, operationOrigin: 'native-chat', conversationId: 'chat', maxToolCalls: 4
    })) events.push(event);
    expect(events.at(-1)?.type).toBe('turn.completed');
    expect(JSON.stringify(events)).not.toContain('AQID');
    expect(JSON.stringify(events)).toContain(recording);
    expect(JSON.stringify(tools)).not.toContain('For user-requested recording analysis');
  }

  it('lists, attaches by path and sends only the newly selected audio on a stateful Astra continuation', async () => {
    const approval = jest.spyOn(ConfirmModal, 'confirm').mockResolvedValue(true);
    __setRequestUrlMock(async req => {
      requests.push(JSON.parse(req.body ?? '{}'));
      const tool = [list, attach, attach][requests.length - 1];
      return tool ? openaiCall(tool, requests.length) : sseResponse(sse(
        { type: 'response.output_text.delta', delta: 'Doorbell' },
        { type: 'response.completed', response: { id: 'done' } }
      ));
    });
    await run('openai');
    expect(approval).toHaveBeenCalledTimes(1);
    expect(approval.mock.calls[0][1].body).toContain(recording);
    expect(approval.mock.calls[0][1].body).toContain('gpt-6.3-astra via openai');
    expect(readBinary).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(requests[0].tools)).toContain('prompt attach-media');
    expect(JSON.stringify(requests[1].input)).toContain(recording);
    expect(requests[2].previous_response_id).toBe('resp2');
    expect(requests[2].input).toEqual([
      expect.objectContaining({ type: 'function_call_output', call_id: 'call2' }),
      { role: 'user', content: [ { type: 'input_audio', audio_url: 'data:audio/mpeg;base64,AQID' },
        expect.objectContaining({ type: 'input_text' }) ] }
    ]);
    expect(JSON.stringify(requests[3])).not.toContain('AQID');
  });

  it.each([true, false])('keeps Gemini media on the original user turn only after approval (%s)', async approved => {
    const approval = jest.spyOn(ConfirmModal, 'confirm').mockResolvedValue(approved);
    __setRequestUrlMock(async req => {
      requests.push(JSON.parse(req.body ?? '{}'));
      return sseResponse(sse(requests.length <= 2 ? googleCall(attach) :
        { candidates: [{ content: { parts: [{ text: 'Done' }] }, finishReason: 'STOP' }] }));
    });
    await run('google');
    expect(approval).toHaveBeenCalledTimes(1);
    expect(readBinary).toHaveBeenCalledTimes(approved ? 1 : 0);
    expect(requests).toHaveLength(3);
    for (const request of requests.slice(1)) {
      const contents = request.contents as Array<{ parts: unknown[] }>;
      if (approved) expect(contents[0].parts[0]).toEqual({ inlineData: { mimeType: 'audio/mpeg', data: 'AQID' } });
      else expect(JSON.stringify(contents)).toContain('declined');
      expect(JSON.stringify(contents).match(/AQID/g) ?? []).toHaveLength(approved ? 1 : 0);
    }
  });

  it('sends inline Gemini audio and video for prompt execute without putting bytes in results', async () => {
    __setRequestUrlMock(async req => {
      requests.push(JSON.parse(req.body ?? '{}'));
      return jsonResponse(200, { candidates: [{ content: { parts: [{ text: 'Tennis' }] }, finishReason: 'STOP' }] });
    });
    const paths = ['demo.mp4', 'memo.m4a'];
    const result = await service.executePrompt({ filepaths: paths, userPrompt: 'Compare' });
    expect(result).toMatchObject({ success: true, response: 'Tennis', filesIncluded: paths });
    expect(JSON.stringify(result)).not.toContain('AQID');
    expect(requests[0].contents).toEqual([{ role: 'user', parts: [
      { inlineData: { mimeType: 'video/mp4', data: 'AQID' } },
      { inlineData: { mimeType: 'audio/m4a', data: 'AQID' } }, { text: 'Compare' }
    ] }]);
  });

  it('keeps complete Gemini calls in separate SSE frames distinct', async () => {
    __setRequestUrlMock(async () => sseResponse(sse(googleCall(list), googleCall(attach),
      { candidates: [{ finishReason: 'STOP' }] })));
    const chunks = await collect(new GoogleAdapter('test').generateStreamAsync('Listen', { model: 'gemini-4-neon' }));
    expect(chunks.at(-1)?.toolCalls?.map(call => JSON.parse(call.function.arguments).tool)).toEqual([list, attach]);
  });

  it('rejects invalid and external attachment requests without reading the vault', async () => {
    const tool = new AttachMediaTool(new App());
    expect(await tool.execute({ path: '  ' })).toMatchObject({ success: false, error: expect.stringContaining('path') });
    expect(await tool.execute({ path: recording })).toMatchObject({ success: false, error: expect.stringContaining('contextFiles') });
    expect(readBinary).not.toHaveBeenCalled();
  });
});
