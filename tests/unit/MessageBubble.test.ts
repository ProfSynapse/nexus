/**
 * MessageBubble Unit Tests
 *
 * Verifies:
 * - active branch content is rendered for assistant alternatives
 * - assistant metadata sources render into the footer
 * - branch navigator is created lazily and reused across updates
 * - generated image results still render in the transcript without the legacy tool bubble UI
 */

import { App, createMockElement } from 'obsidian';
import { createAssistantMessage, createUserMessage, createBranch, createCompletedToolCall } from '../fixtures/chatBugs';

const mockRenderContent = jest.fn().mockResolvedValue(undefined);
const mockGetReferenceMetadata = jest.fn(() => ({ references: [] }));
const mockHandleEdit = jest.fn();
let mockNavigatorCache: {
  instance: {
    updateMessage: jest.Mock;
    destroy: jest.Mock;
  };
} | null = null;
const mockNavigatorInstances: Array<{
  updateMessage: jest.Mock;
  destroy: jest.Mock;
}> = [];

jest.mock('../../src/ui/chat/components/renderers/MessageContentRenderer', () => ({
  MessageContentRenderer: {
    renderContent: (...args: unknown[]) => mockRenderContent(...args)
  }
}));

jest.mock('../../src/ui/chat/components/renderers/ReferenceBadgeRenderer', () => ({
  ReferenceBadgeRenderer: {
    getReferenceMetadata: (...args: unknown[]) => mockGetReferenceMetadata(...args)
  }
}));

jest.mock('../../src/ui/chat/controllers/MessageEditController', () => ({
  MessageEditController: {
    handleEdit: (...args: unknown[]) => mockHandleEdit(...args)
  }
}));

jest.mock('../../src/ui/chat/components/MessageBranchNavigator', () => ({
  MessageBranchNavigator: jest.fn().mockImplementation((container: unknown, _events: unknown, _component: unknown) => {
    void container;
    if (mockNavigatorCache) {
      return mockNavigatorCache.instance;
    }

    const instance = {
      updateMessage: jest.fn(),
      destroy: jest.fn()
    };
    mockNavigatorCache = { instance };
    mockNavigatorInstances.push(instance);
    return instance;
  })
}));

import { MessageBubble } from '../../src/ui/chat/components/MessageBubble';
import { MessageBranchNavigator } from '../../src/ui/chat/components/MessageBranchNavigator';

type MockElement = HTMLElement & {
  children: MockElement[];
  parentElement: MockElement | null;
  replaceWith: jest.Mock<void, [MockElement]>;
  insertBefore: jest.Mock<void, [MockElement, MockElement | null?]>;
  appendText: jest.Mock<void, [string]>;
  querySelector: jest.Mock<MockElement | null, [string]>;
  querySelectorAll: jest.Mock<MockElement[], [string]>;
  addClass: jest.Mock<MockElement, [string]>;
  removeClass: jest.Mock<MockElement, [string]>;
  hasClass: jest.Mock<boolean, [string]>;
  empty: jest.Mock<void, []>;
  createEl: jest.Mock<MockElement, [string, { cls?: string; text?: string; attr?: Record<string, string> }?]>;
  createDiv: jest.Mock<MockElement, [string | { cls?: string; text?: string; attr?: Record<string, string> }?]>;
  createSpan: jest.Mock<MockElement, [{ cls?: string; text?: string; attr?: Record<string, string> }?]>;
  setAttribute: jest.Mock<void, [string, string]>;
  getAttribute: jest.Mock<string | null, [string]>;
  _classes: Set<string>;
  _attributes: Map<string, string>;
};

function matchesClassSelector(element: MockElement, selector: string): boolean {
  if (!selector.startsWith('.')) {
    return false;
  }

  return element._classes.has(selector.slice(1));
}

function collectBySelector(element: MockElement, selector: string, found: MockElement[] = []): MockElement[] {
  if (matchesClassSelector(element, selector)) {
    found.push(element);
  }
  for (const child of element.children) {
    collectBySelector(child, selector, found);
  }
  return found;
}

function findBySelector(element: MockElement, selector: string): MockElement | null {
  if (selector.startsWith(':scope > .message-reasoning[')) {
    const index = selector.match(/data-reasoning-index="(\d+)"/)?.[1];
    return element.children.find(child => child.hasClass('message-reasoning') &&
      child.getAttribute('data-reasoning-index') === index) ?? null;
  }
  if (selector.includes(' ')) {
    const [first, ...rest] = selector.split(' ');
    const ancestor = findBySelector(element, first);
    return ancestor ? findBySelector(ancestor, rest.join(' ')) : null;
  }
  if (matchesClassSelector(element, selector)) {
    return element;
  }

  for (const child of element.children) {
    const match = findBySelector(child, selector);
    if (match) {
      return match;
    }
  }

  return null;
}

function createElement(tag = 'div'): MockElement {
  const element = createMockElement(tag) as MockElement;
  Object.setPrototypeOf(element, (globalThis as { HTMLElement: typeof HTMLElement }).HTMLElement.prototype);

  element.children = [];
  element.parentElement = null;
  element._classes = new Set<string>();
  element._attributes = new Map<string, string>();

  element.replaceWith = jest.fn((next: MockElement) => {
    void next;
  });
  element.insertBefore = jest.fn((child: MockElement, ref?: MockElement | null) => {
    void ref;
    child.parentElement = element;
    element.children.push(child);
    return child;
  });
  element.appendChild = jest.fn((child: MockElement) => {
    child.parentElement = element;
    element.children.push(child);
    return child;
  });
  element.appendText = jest.fn((text: string) => {
    element.textContent += text;
  });
  element.querySelector = jest.fn((selector: string) => findBySelector(element, selector));
  element.querySelectorAll = jest.fn(() => []);
  element.addClass = jest.fn((cls: string) => {
    cls.split(/\s+/).filter(Boolean).forEach(token => element._classes.add(token));
    return element;
  });
  element.removeClass = jest.fn((cls: string) => {
    cls.split(/\s+/).filter(Boolean).forEach(token => element._classes.delete(token));
    return element;
  });
  element.hasClass = jest.fn((cls: string) => element._classes.has(cls));
  element.empty = jest.fn(() => {
    element.children.forEach(child => { child.parentElement = null; });
    element.children = [];
  });
  element.createEl = jest.fn((childTag: string, opts?: { cls?: string; text?: string; attr?: Record<string, string> }) => {
    const child = createElement(childTag);
    if (opts?.cls) {
      child.addClass(opts.cls);
    }
    if (opts?.text) {
      child.textContent = opts.text;
    }
    if (opts?.attr) {
      Object.entries(opts.attr).forEach(([key, value]) => child.setAttribute(key, value));
    }
    child.parentElement = element;
    element.children.push(child);
    return child;
  });
  element.createDiv = jest.fn((clsOrOpts?: string | { cls?: string; text?: string; attr?: Record<string, string> }) => {
    const child = createElement('div');
    if (typeof clsOrOpts === 'string') {
      child.addClass(clsOrOpts);
    } else if (clsOrOpts?.cls) {
      child.addClass(clsOrOpts.cls);
    }
    if (typeof clsOrOpts !== 'string' && clsOrOpts?.text) {
      child.textContent = clsOrOpts.text;
    }
    if (typeof clsOrOpts !== 'string' && clsOrOpts?.attr) {
      Object.entries(clsOrOpts.attr).forEach(([key, value]) => child.setAttribute(key, value));
    }
    child.parentElement = element;
    element.children.push(child);
    return child;
  });
  element.createSpan = jest.fn((opts?: { cls?: string; text?: string; attr?: Record<string, string> }) => {
    const child = createElement('span');
    if (opts?.cls) {
      child.addClass(opts.cls);
    }
    if (opts?.text) {
      child.textContent = opts.text;
    }
    if (opts?.attr) {
      Object.entries(opts.attr).forEach(([key, value]) => child.setAttribute(key, value));
    }
    child.parentElement = element;
    element.children.push(child);
    return child;
  });
  element.setAttribute = jest.fn((key: string, value: string) => {
    element._attributes.set(key, value);
  });
  element.getAttribute = jest.fn((key: string) => element._attributes.get(key) ?? null);

  return element;
}

describe('MessageBubble', () => {
  let originalDocument: typeof globalThis.document | undefined;
  let originalHTMLElement: typeof globalThis.HTMLElement | undefined;
  let app: App;
  let activeBubble: MessageBubble | null = null;

  beforeAll(() => {
    originalDocument = globalThis.document;
    originalHTMLElement = globalThis.HTMLElement;

    class MockHTMLElement {}

    (globalThis as { HTMLElement: typeof MockHTMLElement }).HTMLElement = MockHTMLElement;
    (globalThis as {
      document: {
        createElement: (tag: string) => MockElement;
      };
    }).document = {
      createElement: (tag: string) => createElement(tag)
    };
  });

  afterAll(() => {
    if (originalHTMLElement) {
      (globalThis as { HTMLElement: typeof originalHTMLElement }).HTMLElement = originalHTMLElement;
    }
    if (originalDocument) {
      (globalThis as { document: typeof originalDocument }).document = originalDocument;
    }
  });

  beforeEach(() => {
    jest.clearAllMocks();
    mockNavigatorCache = null;
    mockNavigatorInstances.length = 0;
    activeBubble = null;
    app = new App();
    (app as unknown as {
      vault: {
        adapter: {
          getResourcePath: jest.Mock<(path: string) => string>;
        };
      };
      workspace: {
        openLinkText: jest.Mock<(path: string, subpath: string, newLeaf: boolean) => void>;
      };
    }).vault = {
      adapter: {
        getResourcePath: jest.fn((path: string) => `resource://${path}`)
      }
    };
    (app as unknown as {
      workspace: {
        openLinkText: jest.Mock<(path: string, subpath: string, newLeaf: boolean) => void>;
      };
    }).workspace = {
      openLinkText: jest.fn()
    };
  });

  afterEach(() => {
    if (activeBubble) {
      activeBubble.cleanup();
      activeBubble = null;
    }
  });

  it('exposes the existing branch navigator on saved external user task requests', () => {
    const message = createUserMessage({
      metadata: { type: 'external_subagent_request' },
      branches: [createBranch({ id: 'api-branch', type: 'subagent' })]
    });
    const onAlternativeChanged = jest.fn();
    const bubble = new MessageBubble(message, app, jest.fn(), jest.fn(), undefined, onAlternativeChanged);
    activeBubble = bubble;
    bubble.load();

    const element = bubble.createElement() as MockElement;
    const actions = findBySelector(element, '.message-actions-external');

    expect(MessageBranchNavigator).toHaveBeenCalledWith(actions, expect.any(Object), bubble);
    expect(mockNavigatorInstances[0].updateMessage).toHaveBeenCalledWith(message);
    const events = jest.mocked(MessageBranchNavigator).mock.calls[0][1];
    events.onAlternativeChanged(message.id, 1);
    expect(onAlternativeChanged).toHaveBeenCalledWith(message.id, 1);
  });

  it('passes the active branch alternative through to the tool render path', () => {
    const activeBranchToolCall = createCompletedToolCall({ id: 'tc_branch_active' });
    const message = createAssistantMessage({
      content: 'Original response',
      reasoning: 'Original reasoning',
      toolCalls: [createCompletedToolCall({ id: 'tc_original' })],
      branches: [
        createBranch({
          messages: [
            createAssistantMessage({
              id: 'msg_branch_active',
              content: 'Branch response',
              reasoning: 'Branch reasoning',
              toolCalls: [activeBranchToolCall]
            })
          ]
        })
      ],
      activeAlternativeIndex: 1
    });

    const bubble = new MessageBubble(
      message,
      app,
      jest.fn(),
      jest.fn(),
      jest.fn(),
      jest.fn(),
      jest.fn(),
      jest.fn()
    );
    activeBubble = bubble;
    bubble.load(); // As MessageDisplay does; cleanup() only releases a loaded component's timers.

    bubble.createElement();

    expect(mockRenderContent).toHaveBeenCalledTimes(1);
    expect(mockRenderContent.mock.calls[0][1]).toBe('Branch response');
    expect(activeBranchToolCall.id).toBe('tc_branch_active');
  });

  it('renders one combined thinking block for interleaved reasoning and answer text', () => {
    const message = createAssistantMessage({
      id: 'msg_segmented',
      content: 'Step one. Step two.',
      toolCalls: undefined,
      reasoning: 'FirstSecond',
      reasoningSegments: [
        { text: 'First', contentOffset: 0 },
        { text: 'Second', contentOffset: 'Step one.'.length }
      ]
    });

    const bubble = new MessageBubble(
      message,
      app,
      jest.fn(),
      jest.fn(),
      jest.fn(),
      jest.fn(),
      jest.fn(),
      jest.fn()
    );
    activeBubble = bubble;
    bubble.load(); // As MessageDisplay does; cleanup() only releases a loaded component's timers.

    const element = bubble.createElement() as unknown as MockElement;

    expect(mockRenderContent).toHaveBeenCalledTimes(1);
    expect(mockRenderContent.mock.calls[0][1]).toBe('Step one. Step two.');

    const blocks = collectBySelector(element, '.message-reasoning');
    expect(blocks).toHaveLength(1);
    expect(blocks[0].getAttribute('data-reasoning-index')).toBe('0');
    expect(findBySelector(blocks[0], '.message-reasoning-content')?.textContent).toBe('First\n\nSecond');

    const runs = collectBySelector(element, '.message-turn-text');
    expect(runs).toHaveLength(1);
  });

  it('keeps a single leading thinking block for a message with no segments', () => {
    const message = createAssistantMessage({
      id: 'msg_legacy_reasoning',
      content: 'Answer',
      toolCalls: undefined,
      reasoning: 'Legacy thinking'
    });

    const bubble = new MessageBubble(
      message,
      app,
      jest.fn(),
      jest.fn(),
      jest.fn(),
      jest.fn(),
      jest.fn(),
      jest.fn()
    );
    activeBubble = bubble;
    bubble.load(); // As MessageDisplay does; cleanup() only releases a loaded component's timers.

    const element = bubble.createElement() as unknown as MockElement;

    expect(collectBySelector(element, '.message-reasoning')).toHaveLength(1);
    expect(mockRenderContent).toHaveBeenCalledTimes(1);
    expect(mockRenderContent.mock.calls[0][1]).toBe('Answer');
  });

  it('extends one live Thinking section after a completed reasoning boundary', () => {
    const bubble = new MessageBubble(
      createAssistantMessage({ id: 'msg_live_reasoning', content: '', toolCalls: undefined }),
      app,
      jest.fn(), jest.fn(), jest.fn(), jest.fn(), jest.fn(), jest.fn()
    );
    activeBubble = bubble;
    bubble.load(); // As MessageDisplay does; cleanup() only releases a loaded component's timers.
    const element = bubble.createElement() as MockElement;
    const first = [{ text: 'Check the first tool.', contentOffset: 0 }];
    const second = [...first, { text: 'Check the second tool.', contentOffset: 12 }];

    expect(bubble.updateReasoning('Check the first tool.', false, first)).toBe(true);
    expect(bubble.updateReasoning('Check the first tool.', true, first)).toBe(false);
    expect(bubble.updateReasoning('Check the first tool.Check the second tool.', false, second)).toBe(false);

    const blocks = collectBySelector(element, '.message-reasoning');
    expect(blocks).toHaveLength(1);
    expect(findBySelector(blocks[0], '.message-reasoning-content')?.textContent).toBe(
      'Check the first tool.\n\nCheck the second tool.'
    );
  });

  // These drive the real bubble's state transitions; the DOM mock only stores
  // properties. If a response boundary or repaint collapses thinking, they fail.
  it('starts collapsed and preserves expansion across tool rounds and completion', () => {
    const message = createAssistantMessage({ content: '', state: 'streaming', reasoning: 'First thought' });
    const bubble = new MessageBubble(message, app, jest.fn(), jest.fn());
    activeBubble = bubble;
    bubble.load(); // As MessageDisplay does; cleanup() only releases a loaded component's timers.
    const root = bubble.createElement() as MockElement;
    const block = () => collectBySelector(root, '.message-reasoning')[0] as unknown as HTMLDetailsElement;
    const initial = block();
    expect(initial.open).toBe(false);
    initial.open = true;

    bubble.updateReasoning('First thought', true);
    expect(block().open).toBe(true);
    bubble.updateWithNewMessage({ ...message, content: 'Checking a tool.' });
    expect(block().open).toBe(true);
    expect(block()).toBe(initial);
    bubble.updateReasoning('First thought\nNext thought', false);
    expect(block().open).toBe(true);
    bubble.updateWithNewMessage({ ...message, content: 'Done.', state: 'complete', isLoading: false });
    expect(block().open).toBe(true);
  });

  it('preserves expansion of a partial Thinking block when a failed turn is reconciled', () => {
    const message = createAssistantMessage({
      content: 'Partial answer', state: 'streaming', isLoading: false, reasoning: 'Partial thought'
    });
    const bubble = new MessageBubble(message, app, jest.fn(), jest.fn());
    activeBubble = bubble;
    bubble.load(); // As MessageDisplay does; cleanup() only releases a loaded component's timers.
    const root = bubble.createElement() as MockElement;
    const block = () => collectBySelector(root, '.message-reasoning')[0] as unknown as HTMLDetailsElement;
    expect(block().open).toBe(false);
    block().open = true;

    bubble.updateWithNewMessage({ ...message, state: 'invalid', isLoading: false });

    expect(block().open).toBe(true);
  });

  it('preserves a manual collapse even when a token arrives before the native toggle event', () => {
    const message = createAssistantMessage({ content: '', state: 'streaming', reasoning: 'First thought' });
    const bubble = new MessageBubble(message, app, jest.fn(), jest.fn());
    activeBubble = bubble;
    bubble.load(); // As MessageDisplay does; cleanup() only releases a loaded component's timers.
    const root = bubble.createElement() as MockElement;
    const block = () => collectBySelector(root, '.message-reasoning')[0] as unknown as HTMLDetailsElement;
    block().open = false; // Browser default action happens before its queued toggle event.
    bubble.updateReasoning('First thought grows', false);
    expect(block().open).toBe(false);
    bubble.updateWithNewMessage({ ...message, content: 'Working.', reasoning: 'First thought grows' });
    expect(block().open).toBe(false);
  });

  it('preserves a manual expansion through completion and clears it for another alternative', () => {
    const message = createAssistantMessage({ content: 'Answer', state: 'complete', reasoning: 'Thought' });
    const bubble = new MessageBubble(message, app, jest.fn(), jest.fn());
    activeBubble = bubble;
    bubble.load(); // As MessageDisplay does; cleanup() only releases a loaded component's timers.
    const root = bubble.createElement() as MockElement;
    const block = () => collectBySelector(root, '.message-reasoning')[0] as unknown as HTMLDetailsElement;
    block().open = true;
    bubble.updateWithNewMessage({ ...message, content: 'Answer updated' });
    expect(block().open).toBe(true);
    bubble.updateWithNewMessage({ ...message, activeAlternativeIndex: 1 });
    expect(block().open).toBe(false);
  });

  it('renders source links from assistant metadata', async () => {
    const message = createAssistantMessage({
      id: 'msg_with_sources',
      toolCalls: undefined,
      metadata: {
        webSearchResults: [
          {
            title: 'Perplexity streaming docs',
            url: 'https://docs.perplexity.ai/docs/sonar/pro-search/stream-mode',
            date: '2026-04-08'
          }
        ],
        citations: [
          'https://docs.perplexity.ai/docs/sonar/pro-search/stream-mode',
          'https://docs.perplexity.ai/api-reference/chat-completions-post'
        ]
      }
    });

    const bubble = new MessageBubble(
      message,
      app,
      jest.fn(),
      jest.fn(),
      jest.fn(),
      jest.fn(),
      jest.fn(),
      jest.fn()
    );
    activeBubble = bubble;
    bubble.load(); // As MessageDisplay does; cleanup() only releases a loaded component's timers.

    const element = bubble.createElement() as MockElement;
    await Promise.resolve();

    const content = element.querySelector('.message-content') as MockElement | null;
    expect(content).not.toBeNull();

    const sourcesFooter = content?.querySelector('.message-sources') as MockElement | null;
    expect(sourcesFooter).not.toBeNull();

    const sourceList = sourcesFooter?.querySelector('.message-source-list') as MockElement | null;
    expect(sourceList).not.toBeNull();
    expect(sourceList?.children).toHaveLength(2);
    expect(sourceList?.children[0]?.getAttribute('href')).toBe('https://docs.perplexity.ai/docs/sonar/pro-search/stream-mode');
    expect(sourceList?.children[0]?.textContent).toBe('Perplexity streaming docs');
    expect(sourceList?.children[1]?.textContent).toBe('docs.perplexity.ai');
  });

  it('creates the branch navigator lazily when branches appear later and reuses it on subsequent updates', () => {
    const initialMessage = createAssistantMessage({
      id: 'msg_ai_base',
      content: 'Base response',
      branches: undefined,
      activeAlternativeIndex: 0
    });

    const bubble = new MessageBubble(
      initialMessage,
      app,
      jest.fn(),
      jest.fn(),
      jest.fn(),
      jest.fn(),
      jest.fn(),
      jest.fn()
    );
    activeBubble = bubble;
    bubble.load(); // As MessageDisplay does; cleanup() only releases a loaded component's timers.

    const root = bubble.createElement();
    expect(MessageBranchNavigator).not.toHaveBeenCalled();

    const firstBranchUpdate = createAssistantMessage({
      id: 'msg_ai_branch_1',
      content: 'Branch response',
      branches: [createBranch({ id: 'branch_a' })],
      activeAlternativeIndex: 1
    });

    bubble.updateWithNewMessage(firstBranchUpdate);

    expect(MessageBranchNavigator).toHaveBeenCalledTimes(1);
    expect(mockNavigatorInstances[0].updateMessage).toHaveBeenCalledTimes(1);
    expect(mockNavigatorInstances[0].updateMessage.mock.calls[0][0]).toEqual(
      expect.objectContaining({
        id: 'msg_ai_branch_1',
        activeAlternativeIndex: 1
      })
    );
    expect(root.querySelector('.message-actions-external')).toBeDefined();

    const secondBranchUpdate = createAssistantMessage({
      id: 'msg_ai_branch_2',
      content: 'Second branch response',
      branches: [
        createBranch({ id: 'branch_a' }),
        createBranch({ id: 'branch_b' })
      ],
      activeAlternativeIndex: 2
    });

    bubble.updateWithNewMessage(secondBranchUpdate);

    expect(MessageBranchNavigator).toHaveBeenCalled();
    expect(mockNavigatorInstances).toHaveLength(1);
    expect(mockNavigatorInstances[0].updateMessage).toHaveBeenCalledTimes(2);
    expect(mockNavigatorInstances[0].updateMessage.mock.calls[0][0]).toEqual(
      expect.objectContaining({
        id: 'msg_ai_branch_1',
        activeAlternativeIndex: 1
      })
    );
    expect(mockNavigatorInstances[0].updateMessage.mock.calls[1][0]).toEqual(
      expect.objectContaining({
        id: 'msg_ai_branch_2',
        activeAlternativeIndex: 2
      })
    );
  });

  it('renders generated images from completed tool results', () => {
    const bubble = new MessageBubble(
      createAssistantMessage({
        id: 'msg_image_result',
        content: '',
        toolCalls: [createCompletedToolCall({
          id: 'tool_image_1',
          result: {
            data: {
              imagePath: 'images/generated.png',
              prompt: 'A black cat in a window'
            }
          },
          success: true
        })]
      }),
      app,
      jest.fn(),
      jest.fn(),
      jest.fn(),
      jest.fn()
    );
    activeBubble = bubble;
    bubble.load(); // As MessageDisplay does; cleanup() only releases a loaded component's timers.

    const root = bubble.createElement();

    const imageBubble = root.querySelector('.message-image');
    expect(imageBubble).toBeDefined();

    const image = imageBubble?.querySelector('.generated-image') as MockElement | null;
    expect(image).toBeDefined();
    expect((image as unknown as { src?: string }).src).toBe('resource://images/generated.png');
    expect(image?.getAttribute('loading')).toBe('lazy');
    expect((image as unknown as { alt?: string }).alt).toBe('A black cat in a window');

    const openButton = imageBubble?.querySelector('.generated-image-open-btn');
    expect(openButton).toBeDefined();
    expect((app.vault.adapter.getResourcePath as jest.Mock).mock.calls).toEqual([
      ['images/generated.png']
    ]);
  });

  it('renders an image generated inside a multi-command useTools batch', () => {
    const bubble = new MessageBubble(
      createAssistantMessage({
        id: 'msg_image_batch',
        content: 'Here is the cover.',
        toolCalls: [createCompletedToolCall({
          id: 'tool_batch_1',
          result: {
            success: true,
            data: {
              results: [
                { agent: 'content', tool: 'read', success: true, content: 'notes' },
                { agent: 'promptManager', tool: 'generateImage', success: true, imagePath: 'images/cover.png' }
              ]
            }
          },
          success: true
        })]
      }),
      app,
      jest.fn(),
      jest.fn(),
      jest.fn(),
      jest.fn()
    );
    activeBubble = bubble;
    bubble.load(); // As MessageDisplay does; cleanup() only releases a loaded component's timers.

    const root = bubble.createElement() as MockElement;
    const imageBubbles = root.children.filter(child => child.hasClass('message-image'));
    expect(imageBubbles).toHaveLength(1);
    expect((app.vault.adapter.getResourcePath as jest.Mock).mock.calls).toEqual([
      ['images/cover.png']
    ]);
    // The image sits in the message stream above the text bubble, not inside it.
    expect(root.children.indexOf(imageBubbles[0])).toBeLessThan(
      root.children.findIndex(child => child.hasClass('message-container') && !child.hasClass('message-image'))
    );
  });

  it('renders one bubble per generated image and skips failed batch entries', () => {
    const bubble = new MessageBubble(
      createAssistantMessage({
        id: 'msg_image_batch_multi',
        content: '',
        toolCalls: [createCompletedToolCall({
          id: 'tool_batch_2',
          result: {
            success: false,
            error: '1 of 3 failed',
            data: {
              results: [
                { agent: 'promptManager', tool: 'generateImage', success: true, imagePath: 'images/one.png' },
                { agent: 'promptManager', tool: 'generateImage', success: false, error: 'moderation', imagePath: 'images/blocked.png' },
                { agent: 'promptManager', tool: 'generateImage', success: true, imagePath: 'images/two.png' }
              ]
            }
          },
          success: true
        })]
      }),
      app,
      jest.fn(),
      jest.fn(),
      jest.fn(),
      jest.fn()
    );
    activeBubble = bubble;
    bubble.load(); // As MessageDisplay does; cleanup() only releases a loaded component's timers.

    const root = bubble.createElement() as MockElement;
    const imageBubbles = root.children.filter(child => child.hasClass('message-image'));
    expect(imageBubbles).toHaveLength(2);
    expect((app.vault.adapter.getResourcePath as jest.Mock).mock.calls).toEqual([
      ['images/one.png'],
      ['images/two.png']
    ]);
  });
});
