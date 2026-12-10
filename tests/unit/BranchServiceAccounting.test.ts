import { BranchService } from '../../src/services/chat/BranchService';
import { ConversationService } from '../../src/services/ConversationService';
import type { ChatMessage } from '../../src/types/chat/ChatTypes';
import type { IStorageAdapter } from '../../src/database/interfaces/IStorageAdapter';
import type { MessageData, ConversationMetadata } from '../../src/types/storage/HybridStorageTypes';

describe('BranchService accounting persistence', () => {
  it('forwards provider accounting with a branch message', async () => {
    const addMessage = jest.fn().mockResolvedValue({ success: true });
    const service = new BranchService({
      conversationService: { addMessage } as unknown as ConversationService
    });
    const message: ChatMessage = {
      id: 'old-answer', role: 'assistant', content: 'Old answer',
      conversationId: 'parent', timestamp: 1,
      metadata: { anthropicResponses: ['provider payload'] },
      usage: { promptTokens: 10, completionTokens: 5, totalTokens: 15 },
      cost: { totalCost: 0.04, currency: 'USD' },
      provider: 'anthropic', model: 'claude-test'
    };

    await service.addMessageToBranch('branch', message);

    expect(addMessage).toHaveBeenCalledWith(expect.objectContaining({
      conversationId: 'branch', id: 'old-answer',
      metadata: message.metadata, usage: message.usage, cost: message.cost,
      provider: 'anthropic', model: 'claude-test'
    }));
  });

  // The real chat writer must encode accounting in metadataJson; a fixture that
  // simply retained top-level usage/cost would hide dropped persisted accounting.
  it('round-trips web citations and accounting through targeted hybrid message storage', async () => {
    const stored: MessageData = {
      id: 'answer', conversationId: 'branch', role: 'assistant', content: '',
      timestamp: 1, state: 'draft', sequenceNumber: 0,
    };
    const metadata: ConversationMetadata = {
      id: 'branch', title: 'Task', created: 1, updated: 1, vaultName: 'test', messageCount: 1,
    };
    const adapter = {
      isReady: () => true,
      getConversation: async () => metadata,
      getMessage: async () => stored,
      getConversations: async () => ({ items: [], page: 0, pageSize: 100, totalItems: 0, totalPages: 0, hasNextPage: false, hasPreviousPage: false }),
      getMessages: async () => ({ items: [stored], page: 0, pageSize: 100, totalItems: 1, totalPages: 1, hasNextPage: false, hasPreviousPage: false }),
      updateMessage: async (_branchId: string, _messageId: string, updates: Partial<MessageData>) => {
        Object.assign(stored, Object.fromEntries(Object.entries(updates).filter(([, value]) => value !== undefined)));
      },
    } as unknown as IStorageAdapter;
    const conversations = new ConversationService(
      {} as ConstructorParameters<typeof ConversationService>[0],
      {} as ConstructorParameters<typeof ConversationService>[1],
      {} as ConstructorParameters<typeof ConversationService>[2], adapter,
    );
    const service = new BranchService({ conversationService: conversations });
    const citations = [{ title: 'Synthetic source', url: 'https://example.test/source' }];
    const usage = { promptTokens: 8, completionTokens: 2, totalTokens: 10, webSearchRequests: 1 };
    const cost = { totalCost: 0.01, currency: 'USD' };
    await service.updateMessageInBranch('branch', 'answer', {
      content: 'Cited answer.', state: 'complete',
      metadata: { webSearchResults: citations }, usage, cost, provider: 'openai', model: 'exact-model',
    });
    // A later state-only write (external job terminal metadata) must retain them.
    await service.updateMessageInBranch('branch', 'answer', { state: 'aborted' });
    expect(stored.metadata?.webSearchResults).toEqual(citations);
    expect(stored.metadata?.nexusMessageAccounting).toMatchObject({ usage, cost, provider: 'openai', model: 'exact-model' });
    const reloaded = await conversations.getConversation('branch');
    expect(reloaded?.messages[0]).toMatchObject({
      content: 'Cited answer.', state: 'aborted', metadata: { webSearchResults: citations }, usage, cost,
      provider: 'openai', model: 'exact-model',
    });
  });

});
