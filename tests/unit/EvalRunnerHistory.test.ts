/**
 * Between exchanges the harness must replay history the way the app does.
 * It used to hand-write OpenAI `tool` messages for every provider, which direct
 * Anthropic rejects with HTTP 400, and it replaced each result with a stub.
 * These run the real adapters and assert on the request that reaches the wire.
 */
import { __setRequestUrlMock } from 'obsidian';

jest.mock('../../src/utils/platform', () => ({
  ...jest.requireActual('../../src/utils/platform'),
  hasNodeRuntime: () => false,
}));

import { runScenario } from '../eval/EvalRunner';
import { META_TOOLS, NEXUS_TOOLS } from '../eval/fixtures/tools';
import { loadConfig } from '../eval/ConfigLoader';
import { collectLoadedCommands, dropLoadedDiscovery } from '../eval/assertions';
import { sse, sseResponse } from './helpers/llmAdapterTestHarness';
import type { EvalScenario } from '../eval/types';

const COMMAND = 'content read --path a.md --start-line 1';
const ARGS = { memory: 'Reading a note.', goal: 'Read a.md', tool: COMMAND };
const PAYLOAD = 'QUOKKA-7741';

const scenario: EvalScenario = {
  name: 'two-exchange-history', description: 'History replay', toolSet: 'meta',
  turns: [
    { userMessage: 'Read a.md', expectedTools: [{ name: 'useTools' }],
      mockResponses: { useTools: { success: true, result: { content: PAYLOAD } } } },
    { userMessage: 'What did it say?', expectedTools: [] },
  ],
};

interface WireMessage {
  role: string;
  content: unknown;
  tool_calls?: Array<{ id: string; function: { name: string; arguments: string } }>;
  tool_call_id?: string;
}

function config() {
  const value = loadConfig();
  return { ...value, mode: 'mock' as const,
    capture: { ...value.capture, enabled: false },
    defaults: { ...value.defaults, maxRetries: 0 } };
}

/** Serve one scripted SSE reply per request and return the last body sent. */
async function runAndCaptureLastRequest(provider: string, model: string, replies: string[]): Promise<WireMessage[]> {
  const bodies: Array<{ messages: WireMessage[] }> = [];
  __setRequestUrlMock(async request => {
    if (typeof request.body === 'string') bodies.push(JSON.parse(request.body));
    const text = replies[Math.min(bodies.length, replies.length) - 1];
    return sseResponse(text);
  });
  const result = await runScenario(scenario, { id: provider, apiKey: 'not-a-real-key', models: [model] },
    model, META_TOOLS, config(), NEXUS_TOOLS);
  expect(result.turns.flatMap(turn => turn.errors)).toEqual([]);
  expect(result.turns).toHaveLength(2);
  expect(bodies).toHaveLength(3); // tool call, its continuation, second exchange
  return bodies[2].messages;
}

test('replays a tool round to Anthropic as tool_use and tool_result blocks with the real result', async () => {
  const start = { type: 'message_start', message: { id: 'm', usage: { input_tokens: 1, output_tokens: 1 } } };
  const text = (value: string) => sse(
    start,
    { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } },
    { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: value } },
    { type: 'content_block_stop', index: 0 },
    { type: 'message_delta', delta: { stop_reason: 'end_turn' }, usage: { output_tokens: 1 } },
    { type: 'message_stop' }
  );
  const messages = await runAndCaptureLastRequest('anthropic', 'claude-haiku-5-5', [
    sse(
      start,
      { type: 'content_block_start', index: 0, content_block: { type: 'tool_use', id: 'toolu_1', name: 'useTools', input: {} } },
      { type: 'content_block_delta', index: 0, delta: { type: 'input_json_delta', partial_json: JSON.stringify(ARGS) } },
      { type: 'content_block_stop', index: 0 },
      { type: 'message_delta', delta: { stop_reason: 'tool_use' }, usage: { output_tokens: 1 } },
      { type: 'message_stop' }
    ),
    text('The note is read.'),
    text('It said the code.'),
  ]);

  expect(messages.map(message => message.role)).not.toContain('tool');
  const blocks = messages.flatMap(message => Array.isArray(message.content)
    ? message.content as Array<Record<string, unknown>> : []);
  // One call: the command unwrapped from useTools was never a model tool call.
  expect(blocks.filter(block => block.type === 'tool_use')).toEqual([
    expect.objectContaining({ id: 'toolu_1', name: 'useTools', input: ARGS }),
  ]);
  const results = blocks.filter(block => block.type === 'tool_result');
  expect(results).toHaveLength(1);
  expect(results[0].tool_use_id).toBe('toolu_1');
  expect(JSON.stringify(results[0].content)).toContain(PAYLOAD);
  expect(JSON.stringify(messages)).toContain('The note is read.');
});

test('replays a tool round to OpenRouter as paired tool messages with the real result', async () => {
  const chunk = (delta: unknown, finish: string | null = null) =>
    ({ id: 'c', object: 'chat.completion.chunk', choices: [{ index: 0, delta, finish_reason: finish }] });
  const text = (value: string) => sse(chunk({ content: value }), chunk({}, 'stop'), '[DONE]');
  const messages = await runAndCaptureLastRequest('openrouter', 'z-ai/glm-5.3', [
    sse(
      chunk({ tool_calls: [{ index: 0, id: 'call_1', type: 'function',
        function: { name: 'useTools', arguments: JSON.stringify(ARGS) } }] }),
      chunk({}, 'tool_calls'),
      '[DONE]'
    ),
    text('The note is read.'),
    text('It said the code.'),
  ]);

  const calls = messages.flatMap(message => message.tool_calls ?? []);
  expect(calls.map(call => call.function.name)).toEqual(['useTools']);
  expect(JSON.parse(calls[0].function.arguments)).toEqual(ARGS);
  const results = messages.filter(message => message.role === 'tool');
  expect(results).toHaveLength(1);
  expect(results[0].tool_call_id).toBe(calls[0].id);
  expect(JSON.stringify(results[0].content)).toContain(PAYLOAD);
  // The system prompt is sent once, not again by the exchange options.
  expect(messages.filter(message => message.role === 'system')).toHaveLength(1);
});

describe('discovery already done in an earlier exchange', () => {
  const rounds = [
    [{ name: 'getTools', params: { tool: 'content' } }],
    [{ name: 'useTools', params: { tool: 'content read' } }],
  ];
  const discovery = (...commands: string[]) => collectLoadedCommands([{
    id: 'call_1', type: 'function', success: true,
    function: { name: 'getTools', arguments: '{}' },
    result: { tools: commands.map(command => ({ command })) },
  }]);

  it('is not demanded again once the needed command was returned', () => {
    expect(dropLoadedDiscovery(rounds, new Set(discovery('search content', 'content read')))).toEqual([rounds[1]]);
  });

  it.each([
    ['nothing was discovered', []],
    ['only another command of that agent was returned', ['content write']],
    ['only another agent was returned', ['search content']],
  ])('is still demanded when %s', (_case, commands) => {
    expect(dropLoadedDiscovery(rounds, new Set(discovery(...commands)))).toEqual(rounds);
  });
});
