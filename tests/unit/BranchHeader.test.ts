/** External API branches must not expose controls owned by the native executor. */
import { Component } from 'obsidian';
import { BranchHeader, type BranchViewContext } from '../../src/ui/chat/components/BranchHeader';
import { FakeElement } from '../mocks/obsidian/dom';

describe('BranchHeader external job controls', () => {
  const originalCreateDiv = globalThis.createDiv;
  const originalCreateSpan = globalThis.createSpan;

  beforeEach(() => {
    globalThis.createDiv = (() => new FakeElement('div')) as typeof createDiv;
    globalThis.createSpan = (() => new FakeElement('span')) as typeof createSpan;
  });

  afterEach(() => {
    globalThis.createDiv = originalCreateDiv;
    globalThis.createSpan = originalCreateSpan;
  });

  it.each(['running', 'max_iterations'] as const)('hides unsupported external %s actions while keeping native controls', state => {
    const container = FakeElement.root();
    const component = new Component();
    const callbacks = { onNavigateToParent: jest.fn(), onCancel: jest.fn(), onContinue: jest.fn() };
    const header = new BranchHeader(container as unknown as HTMLElement, callbacks, component);
    const context: BranchViewContext = {
      conversationId: 'parent', branchId: 'branch', parentMessageId: 'request', branchType: 'subagent',
      metadata: { subagentId: 'subagent', task: 'Review synthetic note', state, iterations: 1, maxIterations: 3, startedAt: 1 }
    };
    const actionSelector = state === 'running' ? '.nexus-branch-cancel-btn' : '.nexus-branch-continue-btn';

    header.show({ ...context, managedExternally: true });
    expect(container.querySelector(actionSelector)).toBeNull();
    expect(container.querySelector('.nexus-branch-back')).not.toBeNull();
    expect(container.querySelector('.nexus-branch-status')).not.toBeNull();

    header.show(context);
    expect(container.querySelector(actionSelector)).not.toBeNull();
    header.cleanup();
    component.unload();
  });
});
