import type { RemoteAgentConnectionRegistry } from '../../../services/remoteAgents/RemoteAgentConnectionRegistry';
/**
 * ModelAgentManager - Handles model and agent selection, loading, and state management
 * Refactored to use extracted utilities following SOLID principles
 */

import { generateSessionId } from '../../../utils/sessionUtils';
import { ModelOption, PromptOption } from '../types/SelectionTypes';
import { WorkspaceContext } from '../../../database/types/workspace/WorkspaceTypes';
import { MessageEnhancement } from '../components/suggesters/base/SuggesterInterfaces';
import { SystemPromptBuilder } from './SystemPromptBuilder';
import { getNexusPlugin } from '../../../utils/pluginLocator';
import type { AgentManager } from '../../../services/AgentManager';
import type { IAgent } from '../../../agents/interfaces/IAgent';
import { ContextNotesManager } from './ContextNotesManager';
import {
  ModelAgentConversationSettingsStore,
  ContextHandoffRecoveryError,
  type ConversationMetadataWithCompaction,
  type ConversationServiceLike,
  type ConversationSettingsMetadata,
} from './ModelAgentConversationSettingsStore';
import { ModelAgentWorkspaceContextService } from './ModelAgentWorkspaceContextService';
import { ModelAgentDefaultsResolver } from './ModelAgentDefaultsResolver';
import { ModelAgentCompactionState } from './ModelAgentCompactionState';
import {
  ModelAgentPromptContextAssembler,
  type ModelAgentMessageOptions,
  type ModelAgentPromptContextSnapshot,
} from './ModelAgentPromptContextAssembler';
import { ModelSelectionUtility } from '../utils/ModelSelectionUtility';
import { followRaisedContextWindow, getContextWindowOverrideKey, resolveContextWindowLimit } from '../utils/ContextWindowSettings';
import { OPENAI_COMPATIBLE_CONTEXT_WINDOW } from '../../../services/llm/adapters/openai-compatible/OpenAICompatibleConfig';
import { PromptConfigurationUtility } from '../utils/PromptConfigurationUtility';
import { WorkspaceIntegrationService } from './WorkspaceIntegrationService';
import { StaticModelsService } from '../../../services/StaticModelsService';
import { getWebLLMLifecycleManager } from '../../../services/llm/adapters/webllm/WebLLMLifecycleManager';
import {
  DefaultRealtimeVoiceModelSettings,
  DefaultSpeechModelSettings,
  LLMProviderSettings,
  ThinkingSettings
} from '../../../types/llm/ProviderTypes';
import { ContextStatus, ContextTokenTracker } from '../../../services/chat/ContextTokenTracker';
import { CompactedContext } from '../../../services/chat/ContextCompactionService';
import {
  CompactionFrontierBudgetPolicy,
  CompactionFrontierRecord,
  CompactionFrontierService
} from '../../../services/chat/CompactionFrontierService';
import { ConversationData } from '../../../types/chat/ChatTypes';
import type { App, Plugin } from 'obsidian';
import {
  DEFAULT_AGENT_TEMPERATURE,
  type ConversationAgentSettings
} from '../../../services/llm/utils/SubagentModelResolver';
import {
  getRetiredImageModel,
  getRetiredRealtimeModel,
  getRetiredSpeechModel,
  getRetiredSpeechVoice
} from '../../../services/llm/types/RetiredMediaModels';
import { getRetiredChatModel } from '../../../services/llm/types/RetiredChatModels';
import { DEFAULT_IMAGE_MODEL } from '../../../services/llm/types/ImageTypes';

/** A positive whole-token budget, or null for "use the model's default". */
function normalizeAgentContextWindow(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.floor(value) : null;
}

interface NexusPluginWithLLMSettings extends Plugin {
  settings?: { settings?: { llmProviders?: LLMProviderSettings } };
}

export interface ModelAgentManagerEvents {
  onModelChanged: (model: ModelOption | null) => void;
  onPromptChanged: (prompt: PromptOption | null) => void;
  onSystemPromptChanged: (systemPrompt: string | null) => void;
}

export interface ContextHandoffTarget {
  providerId: string;
  modelId: string;
  contextWindow: number;
}

export interface ContextHandoffHooks {
  prepare: (request: {
    conversationId: string;
    source: ContextHandoffTarget;
    destination: ContextHandoffTarget;
    signal: AbortSignal;
  }) => Promise<CompactedContext | undefined>;
  onCommitted?: (
    metadata: ConversationMetadataWithCompaction,
    candidate: CompactedContext | undefined,
    conversationId: string
  ) => void;
}

export class ModelAgentManager {
  static readonly COMPACTION_FRONTIER_CAP = CompactionFrontierService.DEFAULT_POLICY.maxRecords;
  private staticModelsService = StaticModelsService.getInstance();
  private selectedModel: ModelOption | null = null;
  private modelSelectionGeneration = 0;
  private committedContextWindow: number | null = null;
  private contextHandoffHooks: ContextHandoffHooks | null = null;
  private contextHandoffAbort: AbortController | null = null;
  private contextHandoffPromise: Promise<boolean> | null = null;
  private contextHandoffCommitting = false;
  private contextHandoffRecovery: { conversationId: string; error: ContextHandoffRecoveryError } | null = null;
  private selectedPrompt: PromptOption | null = null;
  private currentSystemPrompt: string | null = null;
  private selectedWorkspaceId: string | null = null;
  private workspaceContext: WorkspaceContext | null = null;
  private loadedWorkspaceData: Record<string, unknown> | null = null; // Full comprehensive workspace data from LoadWorkspaceTool
  private contextNotesManager: ContextNotesManager;
  private currentConversationId: string | null = null;
  private pendingSessionId = generateSessionId();
  private workspaceLoadGeneration = 0;
  private messageEnhancement: MessageEnhancement | null = null;
  private systemPromptBuilder: SystemPromptBuilder;
  private workspaceIntegration: WorkspaceIntegrationService;
  private conversationSettingsStore: ModelAgentConversationSettingsStore;
  private workspaceContextService: ModelAgentWorkspaceContextService;
  private defaultsResolver: ModelAgentDefaultsResolver;
  private compactionState = new ModelAgentCompactionState();
  private promptContextAssembler: ModelAgentPromptContextAssembler;
  private agentProvider: string | null = null;
  private agentModel: string | null = null;
  private agentThinkingSettings: ThinkingSettings = { enabled: false, effort: 'medium' };
  /** Subagent Creativity for this chat (0-1). */
  private agentTemperature: number = DEFAULT_AGENT_TEMPERATURE;
  /** Subagent context budget for this chat; null uses the subagent model's default. */
  private agentContextWindow: number | null = null;
  private imageProvider: 'google' | 'openrouter' | 'openai' = 'google';
  private imageModel: string = DEFAULT_IMAGE_MODEL;
  private speechProvider: DefaultSpeechModelSettings['provider'] | null = null;
  private speechModel: DefaultSpeechModelSettings['model'] | null = null;
  private speechVoice: DefaultSpeechModelSettings['voice'] | null = null;
  private realtimeVoiceProvider: DefaultRealtimeVoiceModelSettings['provider'] | null = null;
  private realtimeVoiceModel: DefaultRealtimeVoiceModelSettings['model'] | null = null;
  private realtimeVoiceVoice: DefaultRealtimeVoiceModelSettings['voice'] | null = null;
  private transcriptionProvider: string | null = null;
  private transcriptionModel: string | null = null;
  private thinkingSettings: ThinkingSettings = { enabled: false, effort: 'medium' };
  private webSearch = false;
  private temperature = 0.5;
  private contextTokenTracker: ContextTokenTracker | null = null; // For token-limited models
  private compactionFrontier: CompactionFrontierRecord[] = []; // Active bounded compaction frontier
  private compactionFrontierService = new CompactionFrontierService();
  // Settings saved with no conversation open, held for the next new conversation.
  private carriedSelections: { contextWindow: number | null } | null = null;

  constructor(
    private app: App, // Obsidian App
    private events: ModelAgentManagerEvents,
    private conversationService?: ConversationServiceLike, // Optional ConversationService for persistence
    conversationId?: string
  ) {
    this.setCurrentConversationId(conversationId ?? null);

    // Initialize services
    this.contextNotesManager = new ContextNotesManager();
    this.workspaceIntegration = new WorkspaceIntegrationService(app);
    this.conversationSettingsStore = new ModelAgentConversationSettingsStore(conversationService);
    this.workspaceContextService = new ModelAgentWorkspaceContextService(this.workspaceIntegration);
    this.defaultsResolver = new ModelAgentDefaultsResolver({
      app,
      staticModelsService: this.staticModelsService,
      workspaceContextService: this.workspaceContextService,
      getAvailableModels: () => this.getAvailableModels(),
      getAvailablePrompts: () => this.getAvailablePrompts(),
    });
    this.systemPromptBuilder = new SystemPromptBuilder(
      this.workspaceIntegration.readNoteContent.bind(this.workspaceIntegration),
      this.workspaceIntegration.loadWorkspace.bind(this.workspaceIntegration),
      this.workspaceIntegration.getBuiltInDocsWorkspaceInfo.bind(this.workspaceIntegration)
    );
    this.promptContextAssembler = new ModelAgentPromptContextAssembler({
      systemPromptBuilder: this.systemPromptBuilder,
      getSessionId: async () => await this.getCurrentSessionId(),
      restoreWorkflow: sessionId => this.workspaceIntegration.restoreWorkflow(sessionId),
      prepareIndividualSkills: (sessionId, workflow) => this.workspaceIntegration.prepareIndividualSkills(sessionId, workflow),
      getRemoteAgents: () => {
        const plugin = getNexusPlugin(this.app) as { getServiceIfReady?<T>(name: string): T | null } | null;
        return plugin?.getServiceIfReady?.<RemoteAgentConnectionRegistry>('remoteAgentRegistry')
          ?.getAvailable().map(({ id, displayName, description }) => ({ id, displayName, description })) ?? [];
      },
      getToolCatalog: () => {
        try {
          const plugin = getNexusPlugin(this.app) as { getServiceIfReady?<T>(name: string): T | null } | null;
          const agentManager = plugin?.getServiceIfReady?.<AgentManager>('agentManager');
          if (!agentManager) return [];
          return agentManager.getAgents()
            .filter((a: IAgent) => a.name !== 'toolManager')
            .map((a: IAgent) => ({
              agent: a.name,
              tools: a.getTools().map(t => t.slug),
            }));
        } catch {
          return [];
        }
      },
      getToolCatalogService: async () => {
        const plugin = getNexusPlugin(this.app) as {
          getService?<T>(name: string): Promise<T | null>;
        } | null;
        return await plugin?.getService?.<import('../../../services/instructions/types').ToolCatalogPort>('toolCatalogService') ?? null;
      },
    });
  }

  /**
   * Initialize with plugin defaults (model, workspace, agent)
   * Call this when no conversation exists (e.g., welcome state)
   */
  async initializeDefaults(): Promise<void> {
    this.carriedSelections = null;
    this.clearCompactionFrontier();
    await this.initializeDefaultModel();
  }

  /**
   * Keep the current selections for the next new conversation. Used when chat
   * settings are saved while no conversation is open: there is nothing to
   * persist them to yet, so the first conversation created afterwards adopts
   * and stores them instead of starting from the plugin defaults.
   */
  carrySelectionsIntoNextConversation(): void {
    this.carriedSelections = this.currentConversationId === null
      ? { contextWindow: this.committedContextWindow }
      : null;
  }

  /**
   * Set the current conversation ID used for session lookups and persistence.
   */
  setCurrentConversationId(conversationId: string | null): void {
    if (this.currentConversationId !== conversationId) {
      this.workspaceLoadGeneration++;
      this.cancelContextHandoff();
      this.committedContextWindow = null;
    }
    if (this.currentConversationId && this.currentConversationId !== conversationId) this.pendingSessionId = generateSessionId();
    this.currentConversationId = conversationId;
  }

  /**
   * Initialize from conversation metadata (if available), otherwise use plugin default
   */
  async initializeFromConversation(conversationId: string): Promise<void> {
    const carried = this.carriedSelections;
    this.carriedSelections = null;
    try {
      const { conversationMetadata, chatSettings } =
        await this.conversationSettingsStore.load(conversationId);

      if (carried && !this.hasSavedSelections(chatSettings)) {
        // A brand-new conversation adopts the selections saved while none was open.
        this.clearCompactionFrontier();
        this.restoreCompactionFrontierFromMetadata(conversationMetadata);
        if (carried.contextWindow !== null) this.committedContextWindow = carried.contextWindow;
        await this.saveToConversation(conversationId);
        return;
      }

      this.clearCompactionFrontier();
      await this.initializeDefaultModel();
      this.restoreCompactionFrontierFromMetadata(conversationMetadata);

      if (this.hasStoredChatSettings(chatSettings)) {
        await this.restoreFromConversationMetadata(chatSettings);
      }
      if (this.contextHandoffRecovery?.conversationId === conversationId) this.contextHandoffRecovery = null;
    } catch {
      this.clearCompactionFrontier();
      await this.initializeDefaultModel();
    }
  }

  /** True once chat settings were saved to the conversation, not just its creation metadata. */
  private hasSavedSelections(settings: ConversationSettingsMetadata | undefined): boolean {
    return !!settings && ('temperature' in settings || 'thinking' in settings);
  }

  private hasStoredChatSettings(settings: ConversationSettingsMetadata | undefined): boolean {
    if (!settings) {
      return false;
    }

    return Object.keys(settings).length > 0;
  }

  /**
   * Restore settings from conversation metadata
   */
  private async restoreFromConversationMetadata(settings: ConversationSettingsMetadata | undefined): Promise<void> {
    if (!settings) {
      return;
    }
    // Restore model
    if (settings.providerId && settings.modelId) {
      try {
        const model = await this.resolveModelOption(settings.providerId, settings.modelId);

        if (model) {
          this.selectedModel = model;
          this.committedContextWindow = typeof settings.effectiveContextWindow === 'number'
            ? followRaisedContextWindow(
              settings.effectiveContextWindow,
              settings.modelContextWindow ?? this.legacyCommittedMaximum(model.providerId),
              model.contextWindow)
            : this.resolveConfiguredContextWindow(model);
          this.updateCompactionFrontierPolicy(model);
          this.updateContextTokenTracker(model.providerId);
          this.events.onModelChanged(model);
        } else {
          await this.initializeDefaultModel();
        }
      } catch (error) {
        console.error('[ModelAgentManager] Failed to restore chat model:', error);
      }
    }

    // Restore prompt
    if ('promptId' in settings) {
      if (!settings.promptId) {
        this.selectedPrompt = null;
        this.currentSystemPrompt = null;
        this.events.onPromptChanged(null);
        this.events.onSystemPromptChanged(null);
      } else {
        try {
          const availablePrompts = await this.getAvailablePrompts();
          const prompt = availablePrompts.find(p => p.id === settings.promptId || p.name === settings.promptId);
          if (prompt) {
            this.selectedPrompt = prompt;
            this.currentSystemPrompt = prompt.systemPrompt || null;
            this.events.onPromptChanged(prompt);
          }
        } catch (error) {
          console.error('[ModelAgentManager] Failed to restore prompt selection:', error);
        }
      }
    }

    // Restore workspace
    if ('workspaceId' in settings) {
      if (settings.workspaceId) {
        await this.restoreWorkspace(settings.workspaceId, settings.sessionId ?? undefined);
      } else {
        this.selectedWorkspaceId = null;
        this.workspaceContext = null;
        this.loadedWorkspaceData = null;
      }
    }

    // Restore context notes
    if ('contextNotes' in settings) {
      this.contextNotesManager.setNotes(Array.isArray(settings.contextNotes) ? settings.contextNotes : []);
    }

    // Restore agent model
    if ('agentProvider' in settings || 'agentModel' in settings) {
      this.agentProvider = settings.agentProvider || null;
      this.agentModel = getRetiredChatModel(this.agentProvider, settings.agentModel)?.replacement
        ?? (settings.agentModel || null);
    }

    // Restore agent thinking settings
    if ('agentThinking' in settings && settings.agentThinking) {
      this.agentThinkingSettings = {
        enabled: settings.agentThinking.enabled ?? false,
        effort: settings.agentThinking.effort ?? 'medium'
      };
    }

    // Restore subagent Creativity and context budget
    if ('agentTemperature' in settings && typeof settings.agentTemperature === 'number' && Number.isFinite(settings.agentTemperature)) {
      this.agentTemperature = Math.max(0, Math.min(1, settings.agentTemperature));
    }
    if ('agentContextWindow' in settings) {
      this.agentContextWindow = normalizeAgentContextWindow(settings.agentContextWindow);
    }

    // Restore image model
    if ('imageProvider' in settings && settings.imageProvider) {
      this.imageProvider = settings.imageProvider;
    }
    if ('imageModel' in settings && settings.imageModel) {
      // A conversation saved before a model was retired keeps working on the
      // provider's documented successor. The stored metadata is left as is.
      this.imageModel = getRetiredImageModel(this.imageProvider, settings.imageModel)?.replacement
        ?? settings.imageModel;
    }

    // Restore speech model
    if ('speechProvider' in settings || 'speechModel' in settings || 'speechVoice' in settings) {
      // Same as the image model above: a retired speech model, and a voice its
      // successor lacks, resolve to the successor's; the metadata stays as is.
      this.speechProvider = settings.speechProvider || null;
      const speechModel = settings.speechModel || null;
      this.speechModel = (speechModel && getRetiredSpeechModel(this.speechProvider ?? undefined, speechModel)?.replacement)
        || speechModel;
      const speechVoice = settings.speechVoice || null;
      this.speechVoice = (speechVoice && getRetiredSpeechVoice(this.speechProvider ?? undefined, speechVoice))
        || speechVoice;
    }

    // Restore realtime voice model
    if ('realtimeVoiceProvider' in settings || 'realtimeVoiceModel' in settings || 'realtimeVoiceVoice' in settings) {
      this.realtimeVoiceProvider = settings.realtimeVoiceProvider || null;
      const realtimeModel = settings.realtimeVoiceModel || null;
      this.realtimeVoiceModel = (realtimeModel && getRetiredRealtimeModel(this.realtimeVoiceProvider ?? undefined, realtimeModel)?.replacement)
        || realtimeModel;
      this.realtimeVoiceVoice = settings.realtimeVoiceVoice || null;
    }

    // Restore transcription model
    if ('transcriptionProvider' in settings || 'transcriptionModel' in settings) {
      this.transcriptionProvider = settings.transcriptionProvider || null;
      this.transcriptionModel = settings.transcriptionModel || null;
    }

    // Restore thinking settings
    if ('thinking' in settings && settings.thinking) {
      this.thinkingSettings = {
        enabled: settings.thinking.enabled ?? false,
        effort: settings.thinking.effort ?? 'medium'
      };
    }
    this.webSearch = settings.webSearch === true;

    // Restore temperature
    if (typeof settings.temperature === 'number') {
      this.temperature = Math.max(0, Math.min(1, settings.temperature));
    }
  }

  /**
   * Restore workspace from settings - loads full comprehensive data
   */
  private async restoreWorkspace(workspaceId: string, sessionId?: string): Promise<void> {
    const workspaceState = await this.workspaceContextService.restoreWorkspace(workspaceId, sessionId);
    this.selectedWorkspaceId = workspaceState.selectedWorkspaceId;
    this.loadedWorkspaceData = workspaceState.loadedWorkspaceData;
    this.workspaceContext = workspaceState.workspaceContext;
  }

  /**
   * Initialize from plugin settings defaults (model, workspace, prompt, thinking)
   */
  private async initializeDefaultModel(): Promise<void> {
    this.selectedModel = null;
    this.committedContextWindow = null;
    this.compactionState.updateContextTokenTracker('');
    try {
      const defaultState = await this.defaultsResolver.resolveDefaultState();

      this.selectedModel = defaultState.selectedModel;
      this.committedContextWindow = defaultState.selectedModel
        ? this.resolveConfiguredContextWindow(defaultState.selectedModel) : null;
      this.updateCompactionFrontierPolicy(defaultState.selectedModel);
      this.updateContextTokenTracker(defaultState.selectedModel?.providerId || '');
      this.events.onModelChanged(defaultState.selectedModel);

      this.selectedPrompt = defaultState.selectedPrompt;
      this.currentSystemPrompt = defaultState.currentSystemPrompt;
      this.selectedWorkspaceId = defaultState.workspaceState.selectedWorkspaceId;
      this.workspaceContext = defaultState.workspaceState.workspaceContext;
      this.loadedWorkspaceData = defaultState.workspaceState.loadedWorkspaceData;
      this.contextNotesManager.clear();
      this.contextNotesManager.setNotes(defaultState.contextNotes);
      this.thinkingSettings = { ...defaultState.thinkingSettings };
      this.webSearch = false;
      this.agentProvider = defaultState.agentProvider;
      this.agentModel = defaultState.agentModel;
      this.agentThinkingSettings = { ...defaultState.agentThinkingSettings };
      this.agentTemperature = defaultState.agentTemperature ?? DEFAULT_AGENT_TEMPERATURE;
      this.agentContextWindow = normalizeAgentContextWindow(defaultState.agentContextWindow);
      this.imageProvider = defaultState.imageProvider;
      this.imageModel = defaultState.imageModel;
      this.speechProvider = defaultState.speechProvider;
      this.speechModel = defaultState.speechModel;
      this.speechVoice = defaultState.speechVoice;
      this.realtimeVoiceProvider = defaultState.realtimeVoiceProvider;
      this.realtimeVoiceModel = defaultState.realtimeVoiceModel;
      this.realtimeVoiceVoice = defaultState.realtimeVoiceVoice;
      this.transcriptionProvider = defaultState.transcriptionProvider;
      this.transcriptionModel = defaultState.transcriptionModel;
      this.temperature = defaultState.temperature;

      this.events.onPromptChanged(defaultState.selectedPrompt);
      this.events.onSystemPromptChanged(defaultState.currentSystemPrompt);
    } catch {
      // Failed to initialize defaults
    }
  }

  /**
   * Save current selections to conversation metadata
   */
  async saveToConversation(conversationId: string): Promise<void> {
    await this.waitForContextHandoff();
    try {
      await this.conversationSettingsStore.save(
        conversationId,
        this.buildChatSettingsMetadata()
      );
    } catch {
      // Failed to save to conversation
    }
  }

  /**
   * Get current selected model (sync - returns null if none selected)
   */
  getSelectedModel(): ModelOption | null {
    return this.selectedModel;
  }

  /**
   * Get current selected model or default (async - fetches default if none selected)
   */
  async getSelectedModelOrDefault(): Promise<ModelOption | null> {
    return await this.defaultsResolver.getSelectedModelOrDefault(this.selectedModel);
  }

  /**
   * Resolve a provider/model pair to a ModelOption.
   * Falls back to static registry data, then to a minimal placeholder option
   * so per-conversation model settings are not silently lost when discovery is incomplete.
   */
  async resolveModelOption(providerId: string, modelId: string): Promise<ModelOption | null> {
    return await this.defaultsResolver.resolveModelOption(providerId, modelId);
  }

  /**
   * Resolve and apply a provider/model selection.
   */
  async setSelectedModelById(providerId: string, modelId: string): Promise<void> {
    await this.requestContextChange({ providerId, modelId });
  }

  configureContextHandoff(hooks: ContextHandoffHooks | null): void {
    this.contextHandoffHooks = hooks;
  }

  isContextHandoffPending(): boolean {
    return this.contextHandoffPromise !== null;
  }

  async waitForContextHandoff(): Promise<void> {
    this.throwIfContextRecoveryRequired();
    while (this.contextHandoffPromise) {
      const pending = this.contextHandoffPromise;
      let applied: boolean;
      try {
        applied = await pending;
      } catch (error) {
        const next = this.getPendingContextHandoff();
        if (next !== pending && next !== null) continue;
        throw error;
      }
      const next = this.getPendingContextHandoff();
      if (next !== pending && next !== null) continue;
      if (!applied) throw new Error('Context handoff was cancelled');
      this.throwIfContextRecoveryRequired();
      return;
    }
    this.throwIfContextRecoveryRequired();
  }

  private throwIfContextRecoveryRequired(): void {
    if (this.contextHandoffRecovery?.conversationId === this.currentConversationId) {
      throw this.contextHandoffRecovery.error;
    }
  }

  private getPendingContextHandoff(): Promise<boolean> | null {
    return this.contextHandoffPromise;
  }

  cancelContextHandoff(): void {
    if (!this.contextHandoffCommitting) {
      ++this.modelSelectionGeneration;
      this.contextHandoffAbort?.abort();
    }
  }

  async requestContextChange(request: {
    providerId: string;
    modelId: string;
    contextWindowOverride?: number;
  }): Promise<boolean> {
    this.throwIfContextRecoveryRequired();
    if (this.contextHandoffCommitting && this.contextHandoffPromise) {
      await this.contextHandoffPromise;
    } else {
      this.cancelContextHandoff();
    }
    const generation = ++this.modelSelectionGeneration;
    const controller = new AbortController();
    this.contextHandoffAbort = controller;
    const operation = this.performContextChange(request, generation, controller.signal);
    this.contextHandoffPromise = operation;
    try {
      return await operation;
    } finally {
      if (this.contextHandoffPromise === operation) {
        this.contextHandoffPromise = null;
        this.contextHandoffAbort = null;
      }
    }
  }

  private async performContextChange(
    request: { providerId: string; modelId: string; contextWindowOverride?: number },
    generation: number,
    signal: AbortSignal
  ): Promise<boolean> {
    const conversationId = this.currentConversationId;
    const model = await this.resolveModelOption(request.providerId, request.modelId);
    if (signal.aborted || generation !== this.modelSelectionGeneration) return false;
    if (!model) throw new Error(`Model ${request.providerId}/${request.modelId} is unavailable`);
    const sameModel = this.selectedModel?.providerId === model.providerId
      && this.selectedModel?.modelId === model.modelId;
    const window = 'contextWindowOverride' in request
      ? resolveContextWindowLimit(model.contextWindow, request.contextWindowOverride)
      : sameModel ? this.getEffectiveContextWindow() : this.resolveConfiguredContextWindow(model);
    if (sameModel && window === this.getEffectiveContextWindow()) return true;
    const sourceModel = this.selectedModel;
    const source = sourceModel ? {
      providerId: sourceModel.providerId,
      modelId: sourceModel.modelId,
      contextWindow: this.getEffectiveContextWindow(),
      maxOutputTokens: sourceModel.maxOutputTokens
    } : null;
    const destination = { providerId: model.providerId, modelId: model.modelId, contextWindow: window };
    let candidate: CompactedContext | undefined;
    if (conversationId && source) {
      if (!this.contextHandoffHooks) throw new Error('Context handoff is not configured');
      try {
        candidate = await this.contextHandoffHooks.prepare({ conversationId, source, destination, signal });
      } catch (error) {
        if (signal.aborted || generation !== this.modelSelectionGeneration) return false;
        throw error;
      }
    }
    if (signal.aborted || generation !== this.modelSelectionGeneration || conversationId !== this.currentConversationId) return false;
    let metadata: ConversationMetadataWithCompaction | undefined;
    if (conversationId) {
      const frontier = candidate ? [candidate] : this.compactionState.getCompactionFrontier();
      this.contextHandoffCommitting = true;
      try {
        metadata = await this.conversationSettingsStore.commitHandoff(
          conversationId,
          {
            providerId: model.providerId, modelId: model.modelId, effectiveContextWindow: window,
            modelContextWindow: model.contextWindow, sessionId: this.pendingSessionId
          },
          frontier,
          {
            providerId: source?.providerId, modelId: source?.modelId, effectiveContextWindow: source?.contextWindow,
            modelContextWindow: sourceModel?.contextWindow, sessionId: this.pendingSessionId
          }
        );
      } catch (error) {
        if (error instanceof ContextHandoffRecoveryError) {
          this.contextHandoffRecovery = { conversationId, error };
        }
        throw error;
      } finally {
        this.contextHandoffCommitting = false;
      }
    }
    // A durable commit cannot be cancelled halfway through. Apply it to the
    // active conversation only if the user has not navigated away meanwhile.
    if (conversationId !== this.currentConversationId) return false;
    if (candidate && metadata) this.restoreCompactionFrontierFromMetadata(metadata);
    this.handleModelChange(model, window);
    if (metadata && conversationId) {
      try {
        this.contextHandoffHooks?.onCommitted?.(metadata, candidate, conversationId);
      } catch (error) {
        console.error('[ModelAgentManager] Context handoff committed but local metadata refresh failed:', error);
      }
    }
    return true;
  }

  /**
   * Get current selected prompt
   */
  getSelectedPrompt(): PromptOption | null {
    return this.selectedPrompt;
  }

  /**
   * Get current system prompt (includes workspace context if set)
   */
  async getCurrentSystemPrompt(): Promise<string | null> {
    return await this.promptContextAssembler.buildSystemPrompt(this.getPromptContextSnapshot());
  }

  /** System and tool instructions without the active frontier, for handoff sizing. */
  async getHandoffSystemPrompt(toolSelectors?: string[]): Promise<string | null> {
    const snapshot = this.getPromptContextSnapshot();
    return await this.promptContextAssembler.buildSystemPrompt({
      ...snapshot,
      compactionToolSelectors: toolSelectors ?? snapshot.compactionFrontier.flatMap(record => record.toolSelectors ?? []),
      contextTokenTracker: null,
      compactionFrontier: [],
      latestCompactionRecord: null
    });
  }

  getSelectedMaxOutputTokens(): number | undefined {
    return this.selectedModel?.maxOutputTokens;
  }

  async getCompactionCandidatePrompt(record: CompactedContext): Promise<string | null> {
    return await this.promptContextAssembler.buildSystemPrompt({
      ...this.getPromptContextSnapshot(), contextTokenTracker: null,
      compactionFrontier: new CompactionFrontierService().appendRecord(this.compactionState.getCompactionFrontier(), record),
      latestCompactionRecord: record
    });
  }

  /**
   * Get selected workspace ID
   */
  getSelectedWorkspaceId(): string | null {
    return this.selectedWorkspaceId;
  }

  /**
   * Get workspace context
   */
  getWorkspaceContext(): WorkspaceContext | null {
    return this.workspaceContext;
  }

  /**
   * Get full loaded workspace data (sessions, states, files, etc.)
   * This is the comprehensive data used in system prompts
   */
  getLoadedWorkspaceData(): Record<string, unknown> | null {
    return this.loadedWorkspaceData;
  }

  /**
   * Handle model selection change
   */
  handleModelChange(model: ModelOption | null, effectiveWindow?: number): void {
    ++this.modelSelectionGeneration;
    const previousProvider = this.selectedModel?.providerId || '';
    const newProvider = model?.providerId || '';
    if (effectiveWindow !== undefined) {
      this.committedContextWindow = effectiveWindow;
    } else if (this.selectedModel?.providerId !== model?.providerId || this.selectedModel?.modelId !== model?.modelId) {
      this.committedContextWindow = model ? this.resolveConfiguredContextWindow(model) : null;
    }

    this.selectedModel = model;
    if (!this.committedContextWindow || !model) {
      this.committedContextWindow = model ? this.resolveConfiguredContextWindow(model) : null;
    }
    this.updateCompactionFrontierPolicy(model);
    this.events.onModelChanged(model);

    // Initialize or clear context token tracker based on provider
    this.updateContextTokenTracker(newProvider);

    // Notify Nexus lifecycle manager of provider changes
    if (previousProvider !== newProvider) {
      const lifecycleManager = getWebLLMLifecycleManager();
      lifecycleManager.handleProviderChanged(previousProvider, newProvider).catch(() => {
        // Lifecycle manager error handling
      });
    }
  }

  /**
   * Update context token tracker based on provider
   * Only local providers with limited context windows need tracking
   */
  private updateContextTokenTracker(provider: string): void {
    this.compactionState.updateContextTokenTracker(provider, this.getEffectiveContextWindow());
  }

  getEffectiveContextWindow(): number {
    const model = this.selectedModel;
    if (!model) return 0;
    if (this.committedContextWindow !== null) return this.committedContextWindow;
    return this.resolveConfiguredContextWindow(model);
  }

  private resolveConfiguredContextWindow(model: ModelOption): number {
    const overrides = getNexusPlugin<NexusPluginWithLLMSettings>(this.app)
      ?.settings?.settings?.llmProviders?.contextWindowOverrides;
    const override = overrides?.[getContextWindowOverrideKey(model.providerId, model.modelId)];
    return resolveContextWindowLimit(model.contextWindow, override);
  }

  /**
   * Chats saved before the model's whole window was recorded. On an
   * OpenAI-compatible endpoint the only window they could commit was the
   * 4,096 fallback, so that value meant "all of it". Elsewhere it is unknown.
   */
  private legacyCommittedMaximum(providerId: string): number | undefined {
    return providerId.startsWith('openai-compatible-') ? OPENAI_COMPATIBLE_CONTEXT_WINDOW : undefined;
  }

  /**
   * Re-read the selected model after provider settings change. When its window
   * grew and this chat was using all of the old window, the chat follows the
   * new one; a smaller budget the user chose is kept. Nothing is persisted
   * here: the next save records it, and a reload reaches the same answer.
   */
  async followModelWindowChange(): Promise<void> {
    const current = this.selectedModel;
    if (!current || this.contextHandoffPromise) return;
    const generation = this.modelSelectionGeneration;
    const refreshed = await this.resolveModelOption(current.providerId, current.modelId);
    if (!refreshed || this.contextHandoffPromise || generation !== this.modelSelectionGeneration
      || this.selectedModel !== current || refreshed.contextWindow === current.contextWindow) return;
    const budget = this.getEffectiveContextWindow();
    this.selectedModel = refreshed;
    this.committedContextWindow = followRaisedContextWindow(budget, current.contextWindow, refreshed.contextWindow);
    this.updateCompactionFrontierPolicy(refreshed);
    this.updateContextTokenTracker(refreshed.providerId);
    this.events.onModelChanged(refreshed);
  }

  refreshContextWindowLimit(): void {
    // Global settings are defaults for future conversations. An active budget
    // changes only through requestContextChange and its durable handoff.
    this.updateCompactionFrontierPolicy(this.selectedModel);
    this.updateContextTokenTracker(this.selectedModel?.providerId || '');
    this.events.onModelChanged(this.selectedModel);
  }

  /**
   * Handle prompt selection change
   */
  async handlePromptChange(prompt: PromptOption | null): Promise<void> {
    this.selectedPrompt = prompt;
    this.currentSystemPrompt = prompt?.systemPrompt || null;

    this.events.onPromptChanged(prompt);
    await this.refreshSystemPrompt();
  }

  /**
   * Set workspace context - loads full comprehensive data
   * When a workspace is selected in chat settings, load the same rich data
   * as the #workspace suggester (file structure, sessions, states, etc.)
   */
  async setWorkspaceContext(workspaceId: string, workflow?: string): Promise<void> {
    if (workflow && !this.selectedModel) throw new Error('Choose a model before loading a workflow');
    const generation = ++this.workspaceLoadGeneration;
    const sessionId = await this.getCurrentSessionId();
    const baseline = await this.systemPromptBuilder.build({ sessionId, customPrompt: this.currentSystemPrompt, contextNotes: this.contextNotesManager.getNotes(), skipToolsSection: this.selectedModel?.providerId === 'webllm' });
    if (generation !== this.workspaceLoadGeneration) throw new Error('Workspace selection was superseded');
    const used = this.compactionState.getContextTokenTracker()?.getStatus().usedTokens ?? 0;
    const workspaceState = await this.workspaceContextService.loadSelectedWorkspace(workspaceId, sessionId, workflow, { maxTokens: Math.max(0, (this.getEffectiveContextWindow() || 128000) - used - 2048 - Math.ceil((baseline?.length ?? 0) / 4)) }, async (bundle, briefing) => {
      try {
        if (generation !== this.workspaceLoadGeneration || await this.getCurrentSessionId() !== sessionId) return { ok: false, error: { code: 'superseded', message: 'Conversation changed before workspace selection could be activated' } };
        await this.promptContextAssembler.buildSystemPrompt({ ...this.getPromptContextSnapshot(), selectedWorkspaceId: briefing.workspaceContext?.workspaceId ?? workspaceId,
          workspaceContext: null, loadedWorkspaceData: { id: briefing.workspaceContext?.workspaceId ?? workspaceId, ...briefing.data } }, bundle);
        if (generation !== this.workspaceLoadGeneration || await this.getCurrentSessionId() !== sessionId) return { ok: false, error: { code: 'superseded', message: 'Conversation changed while workspace instructions were preparing' } };
        return { ok: true, value: undefined };
      } catch (error) { return { ok: false, error: { code: 'invalid', message: error instanceof Error ? error.message : String(error) } }; }
    });
    if (generation !== this.workspaceLoadGeneration) return;
    this.selectedWorkspaceId = workspaceState.selectedWorkspaceId;
    this.loadedWorkspaceData = workspaceState.loadedWorkspaceData;
    this.workspaceContext = workspaceState.workspaceContext;

    await this.refreshSystemPrompt();
  }

  /**
   * Clear workspace context
   */
  async getSelectedWorkflowId(): Promise<string | null> {
    await this.refreshWorkspaceBinding();
    return this.workspaceIntegration.getSelectedWorkflowId((await this.getCurrentSessionId()));
  }

  async clearWorkspaceContext(): Promise<void> {
    this.workspaceLoadGeneration++;
    await this.workspaceIntegration.clearWorkflowSelection((await this.getCurrentSessionId()));
    const emptyWorkspaceState = this.workspaceContextService.createEmptyState();
    this.selectedWorkspaceId = emptyWorkspaceState.selectedWorkspaceId;
    this.workspaceContext = emptyWorkspaceState.workspaceContext;
    this.loadedWorkspaceData = emptyWorkspaceState.loadedWorkspaceData;
    await this.refreshSystemPrompt();
  }

  /**
   * Get context notes
   */
  getContextNotes(): string[] {
    return this.contextNotesManager.getNotes();
  }

  /**
   * Set context notes
   */
  async setContextNotes(notes: string[]): Promise<void> {
    this.contextNotesManager.setNotes(notes);
    await this.refreshSystemPrompt();
  }

  /**
   * Add context note
   */
  async addContextNote(notePath: string): Promise<void> {
    if (this.contextNotesManager.addNote(notePath)) {
      await this.refreshSystemPrompt();
    }
  }

  /**
   * Remove context note by index
   */
  async removeContextNote(index: number): Promise<void> {
    if (this.contextNotesManager.removeNote(index)) {
      await this.refreshSystemPrompt();
    }
  }

  /**
   * Get thinking settings
   */
  getThinkingSettings(): ThinkingSettings {
    return { ...this.thinkingSettings };
  }

  /**
   * Set thinking settings
   */
  setThinkingSettings(settings: ThinkingSettings): void {
    this.thinkingSettings = { ...settings };
  }

  getWebSearch(): boolean { return this.webSearch; }

  setWebSearch(enabled: boolean): void { this.webSearch = enabled; }

  /**
   * Get agent provider
   */
  getAgentProvider(): string | null {
    return this.agentProvider;
  }

  /**
   * Get agent model
   */
  getAgentModel(): string | null {
    return this.agentModel;
  }

  /**
   * Set agent model (provider and model)
   */
  setAgentModel(provider: string | null, model: string | null): void {
    this.agentProvider = provider;
    this.agentModel = model;
  }

  /**
   * Get agent thinking settings
   */
  getAgentThinkingSettings(): ThinkingSettings {
    return { ...this.agentThinkingSettings };
  }

  /**
   * Set agent thinking settings
   */
  setAgentThinkingSettings(settings: ThinkingSettings): void {
    this.agentThinkingSettings = { ...settings };
  }

  /** Subagent Creativity for this chat (0-1). */
  getAgentTemperature(): number {
    return this.agentTemperature;
  }

  setAgentTemperature(temperature: number): void {
    if (!Number.isFinite(temperature)) return;
    this.agentTemperature = Math.max(0, Math.min(1, temperature));
  }

  /** Subagent context budget for this chat; null uses the subagent model's default. */
  getAgentContextWindow(): number | null {
    return this.agentContextWindow;
  }

  setAgentContextWindow(contextWindow: number | null): void {
    this.agentContextWindow = normalizeAgentContextWindow(contextWindow);
  }

  /** Everything an agent run (subagent, executePrompt) takes from this chat. */
  getAgentSettings(): ConversationAgentSettings {
    return {
      provider: this.agentProvider,
      model: this.agentModel,
      thinking: { ...this.agentThinkingSettings },
      temperature: this.agentTemperature,
      contextWindow: this.agentContextWindow
    };
  }

  /**
   * Get image provider
   */
  getImageProvider(): 'google' | 'openrouter' | 'openai' {
    return this.imageProvider;
  }

  /**
   * Get image model
   */
  getImageModel(): string {
    return this.imageModel;
  }

  /**
   * Set image model (provider and model)
   */
  setImageModel(provider: 'google' | 'openrouter' | 'openai', model: string): void {
    this.imageProvider = provider;
    this.imageModel = model;
  }

  getSpeechProvider(): DefaultSpeechModelSettings['provider'] | null {
    return this.speechProvider;
  }

  getSpeechModel(): DefaultSpeechModelSettings['model'] | null {
    return this.speechModel;
  }

  getSpeechVoice(): DefaultSpeechModelSettings['voice'] | null {
    return this.speechVoice;
  }

  setSpeechSettings(
    provider: DefaultSpeechModelSettings['provider'] | null,
    model: DefaultSpeechModelSettings['model'] | null,
    voice: DefaultSpeechModelSettings['voice'] | null
  ): void {
    this.speechProvider = provider;
    this.speechModel = model;
    this.speechVoice = voice;
  }

  getRealtimeVoiceProvider(): DefaultRealtimeVoiceModelSettings['provider'] | null {
    return this.realtimeVoiceProvider;
  }

  getRealtimeVoiceModel(): DefaultRealtimeVoiceModelSettings['model'] | null {
    return this.realtimeVoiceModel;
  }

  getRealtimeVoiceVoice(): DefaultRealtimeVoiceModelSettings['voice'] | null {
    return this.realtimeVoiceVoice;
  }

  setRealtimeVoiceSettings(
    provider: DefaultRealtimeVoiceModelSettings['provider'] | null,
    model: DefaultRealtimeVoiceModelSettings['model'] | null,
    voice: DefaultRealtimeVoiceModelSettings['voice'] | null
  ): void {
    this.realtimeVoiceProvider = provider;
    this.realtimeVoiceModel = model;
    this.realtimeVoiceVoice = voice;
  }

  applyChatVoiceOverrides(settings: LLMProviderSettings | null): LLMProviderSettings | null {
    if (!settings) {
      return null;
    }

    const nextSettings: LLMProviderSettings = {
      ...settings,
      defaultSpeechModel: settings.defaultSpeechModel ? { ...settings.defaultSpeechModel } : undefined,
      defaultRealtimeVoiceModel: settings.defaultRealtimeVoiceModel ? { ...settings.defaultRealtimeVoiceModel } : undefined,
      defaultTranscriptionModel: settings.defaultTranscriptionModel ? { ...settings.defaultTranscriptionModel } : undefined,
    };

    if (this.speechProvider && this.speechModel) {
      nextSettings.defaultSpeechModel = {
        provider: this.speechProvider,
        model: this.speechModel,
        voice: this.speechVoice || undefined,
        source: 'user'
      };
    }

    if (this.realtimeVoiceProvider && this.realtimeVoiceModel) {
      nextSettings.defaultRealtimeVoiceModel = {
        provider: this.realtimeVoiceProvider,
        model: this.realtimeVoiceModel,
        voice: this.realtimeVoiceVoice || undefined,
        source: 'user'
      };
    }

    if (this.transcriptionProvider && this.transcriptionModel) {
      nextSettings.defaultTranscriptionModel = {
        provider: this.transcriptionProvider,
        model: this.transcriptionModel
      };
    }

    return nextSettings;
  }

  /**
   * Get transcription provider
   */
  getTranscriptionProvider(): string | null {
    return this.transcriptionProvider;
  }

  /**
   * Get transcription model
   */
  getTranscriptionModel(): string | null {
    return this.transcriptionModel;
  }

  /**
   * Set transcription model (provider and model)
   */
  setTranscriptionModel(provider: string | null, model: string | null): void {
    this.transcriptionProvider = provider;
    this.transcriptionModel = model;
  }

  /**
   * Get temperature
   */
  getTemperature(): number {
    return this.temperature;
  }

  /**
   * Set temperature (clamped to 0.0-1.0)
   */
  setTemperature(temperature: number): void {
    this.temperature = Math.max(0, Math.min(1, temperature));
  }

  // ========== Context Token Tracking (status display for WebLLM) ==========

  /**
   * Record token usage from a generation response
   * Call this after streaming completes with actual usage data
   */
  recordTokenUsage(promptTokens: number, completionTokens: number): void {
    this.compactionState.recordTokenUsage(promptTokens, completionTokens);
  }

  /**
   * Get current context status (for UI display or compaction checks)
   */
  getContextStatus(): ContextStatus | null {
    this.syncSelectedContextWindow();
    return this.compactionState.getContextStatus();
  }

  private syncSelectedContextWindow(): void {
    const effectiveWindow = this.getEffectiveContextWindow();
    const tracker = this.compactionState.getContextTokenTracker();
    if (tracker && effectiveWindow && tracker.getStatus().maxTokens !== effectiveWindow) {
      tracker.setMaxTokens(effectiveWindow);
    }
  }

  /**
   * Check if message should trigger compaction before sending
   */
  shouldCompactBeforeSending(
    conversationOrMessage: ConversationData | string,
    message?: string,
    systemPrompt?: string | null,
    providerOverride?: string
  ): boolean {
    this.syncSelectedContextWindow();
    return this.compactionState.shouldCompactBeforeSending(
      conversationOrMessage,
      message,
      systemPrompt,
      providerOverride || this.selectedModel?.providerId || null,
      !providerOverride || providerOverride === this.selectedModel?.providerId
        ? this.getEffectiveContextWindow() : undefined
    );
  }

  /**
   * Reset token tracker (after compaction or new conversation)
   */
  resetTokenTracker(): void {
    this.compactionState.resetTokenTracker();
  }

  /**
   * Check if using a token-limited local model
   */
  isUsingLocalModel(): boolean {
    return this.compactionState.isUsingLocalModel();
  }

  /**
   * Get the context token tracker (for direct access if needed)
   */
  getContextTokenTracker(): ContextTokenTracker | null {
    return this.compactionState.getContextTokenTracker();
  }

  // ========== Compaction Frontier ==========

  /**
   * Append a compaction record to the bounded frontier.
   */
  appendCompactionRecord(context: CompactedContext): void {
    this.compactionState.appendCompactionRecord(context);
  }

  private updateCompactionFrontierPolicy(model: ModelOption | null): void {
    this.compactionState.updatePolicy(model ? this.getEffectiveContextWindow() : undefined);
  }

  getCompactionFrontierBudgetPolicy(): CompactionFrontierBudgetPolicy {
    return this.compactionState.getCompactionFrontierBudgetPolicy(this.getEffectiveContextWindow());
  }

  /**
   * Append a record to metadata-backed frontier and return updated metadata.
   */
  buildMetadataWithCompactionRecord(
    metadata: Record<string, unknown> | undefined,
    compactionRecord: CompactedContext
  ): Record<string, unknown> {
    return this.compactionState.buildMetadataWithCompactionRecord(metadata, compactionRecord);
  }

  buildMetadataWithCompactionFrontier(
    metadata: Record<string, unknown> | undefined,
    frontier: CompactedContext[]
  ): Record<string, unknown> {
    return this.compactionState.buildMetadataWithCompactionFrontier(metadata, frontier);
  }

  /**
   * Get the latest active compaction record.
   */
  getLatestCompactionRecord(): CompactedContext | null {
    return this.compactionState.getLatestCompactionRecord();
  }

  /**
   * Get the current active compaction frontier.
   */
  getCompactionFrontier(): CompactionFrontierRecord[] {
    return this.compactionState.getCompactionFrontier();
  }

  /**
   * Clear compaction frontier (on new conversation or manual clear)
   */
  clearCompactionFrontier(): void {
    this.compactionState.clearCompactionFrontier();
  }

  /**
   * Check if there is compacted context in the frontier.
   */
  hasCompactionFrontier(): boolean {
    return this.compactionState.hasCompactionFrontier();
  }

  private restoreCompactionFrontierFromMetadata(
    metadata: ConversationMetadataWithCompaction | undefined
  ): void {
    this.compactionState.restoreCompactionFrontierFromMetadata(metadata);
  }

  /**
   * Set message enhancement from suggesters
   */
  setMessageEnhancement(enhancement: MessageEnhancement | null): void {
    this.messageEnhancement = enhancement;
  }

  /**
   * Get current message enhancement
   */
  getMessageEnhancement(): MessageEnhancement | null {
    return this.messageEnhancement;
  }

  /**
   * Clear message enhancement (call after message is sent)
   */
  clearMessageEnhancement(): void {
    this.messageEnhancement = null;
  }

  /**
   * Get available models from validated providers
   */
  async getAvailableModels(): Promise<ModelOption[]> {
    const modelSelectionUtility = ModelSelectionUtility as {
      getAvailableModels(app: App): Promise<ModelOption[]>;
    };
    return await modelSelectionUtility.getAvailableModels(this.app);
  }

  /**
   * Get available prompts from prompt manager
   */
  async getAvailablePrompts(): Promise<PromptOption[]> {
    return await PromptConfigurationUtility.getAvailablePrompts(this.app);
  }

  /**
   * Get message options for current selection (includes workspace context)
   */
  async getMessageOptions(): Promise<ModelAgentMessageOptions> {
    await this.refreshWorkspaceBinding();
    return await this.promptContextAssembler.buildMessageOptions(this.getPromptContextSnapshot());
  }

  /**
   * @deprecated Use appendCompactionRecord().
   */
  setPreviousContext(context: CompactedContext): void {
    this.appendCompactionRecord(context);
  }

  /**
   * @deprecated Use buildMetadataWithCompactionRecord().
   */
  buildMetadataWithPreviousContext(
    metadata: Record<string, unknown> | undefined,
    previousContext: CompactedContext
  ): Record<string, unknown> {
    return this.buildMetadataWithCompactionRecord(metadata, previousContext);
  }

  /**
   * @deprecated Use getLatestCompactionRecord().
   */
  getPreviousContext(): CompactedContext | null {
    return this.getLatestCompactionRecord();
  }

  /**
   * @deprecated Use clearCompactionFrontier().
   */
  clearPreviousContext(): void {
    this.clearCompactionFrontier();
  }

  /**
   * @deprecated Use hasCompactionFrontier().
   */
  hasPreviousContext(): boolean {
    return this.hasCompactionFrontier();
  }

  /**
   * Get current session ID from conversation
   */
  private async getCurrentSessionId(): Promise<string> {
    if (!this.currentConversationId) {
      return this.pendingSessionId;
    }

    try {
      return await this.conversationSettingsStore.getSessionId(this.currentConversationId) ?? this.pendingSessionId;
    } catch {
      return this.pendingSessionId;
    }
  }

  private buildChatSettingsMetadata(): ConversationSettingsMetadata {
    return {
      providerId: this.selectedModel?.providerId,
      modelId: this.selectedModel?.modelId,
      effectiveContextWindow: this.getEffectiveContextWindow(),
      modelContextWindow: this.selectedModel?.contextWindow,
      promptId: this.selectedPrompt?.id ?? null,
      workspaceId: this.selectedWorkspaceId,
      sessionId: this.pendingSessionId,
      contextNotes: this.contextNotesManager.getNotes(),
      thinking: this.thinkingSettings,
      webSearch: this.webSearch,
      temperature: this.temperature,
      agentProvider: this.agentProvider,
      agentModel: this.agentModel,
      agentThinking: this.agentThinkingSettings,
      agentTemperature: this.agentTemperature,
      agentContextWindow: this.agentContextWindow,
      imageProvider: this.imageProvider,
      imageModel: this.imageModel,
      speechProvider: this.speechProvider,
      speechModel: this.speechModel,
      speechVoice: this.speechVoice,
      realtimeVoiceProvider: this.realtimeVoiceProvider,
      realtimeVoiceModel: this.realtimeVoiceModel,
      realtimeVoiceVoice: this.realtimeVoiceVoice,
      transcriptionProvider: this.transcriptionProvider,
      transcriptionModel: this.transcriptionModel
    };
  }

  private getPromptContextSnapshot(): ModelAgentPromptContextSnapshot {
    return {
      selectedModel: this.selectedModel,
      selectedWorkspaceId: this.selectedWorkspaceId,
      workspaceContext: this.workspaceContext,
      loadedWorkspaceData: this.loadedWorkspaceData,
      contextNotes: this.contextNotesManager.getNotes(),
      messageEnhancement: this.messageEnhancement,
      currentSystemPrompt: this.currentSystemPrompt,
      thinkingSettings: this.thinkingSettings,
      webSearch: this.webSearch,
      temperature: this.temperature,
      imageProvider: this.imageProvider,
      imageModel: this.imageModel,
      transcriptionProvider: this.transcriptionProvider,
      transcriptionModel: this.transcriptionModel,
      contextTokenTracker: this.compactionState.getContextTokenTracker(),
      compactionFrontier: this.compactionState.getCompactionFrontier(),
      latestCompactionRecord: this.compactionState.getLatestCompactionRecord(),
      effectiveContextWindow: this.getEffectiveContextWindow()
    };
  }

  private async refreshWorkspaceBinding(): Promise<void> {
    const sessionId = await this.getCurrentSessionId();
    const boundWorkspace = sessionId ? await this.workspaceIntegration.getBoundWorkspace(sessionId) : undefined;
    if (boundWorkspace && boundWorkspace !== this.selectedWorkspaceId) {
      if (boundWorkspace === 'default') {
        const empty = this.workspaceContextService.createEmptyState();
        this.selectedWorkspaceId = empty.selectedWorkspaceId; this.loadedWorkspaceData = empty.loadedWorkspaceData; this.workspaceContext = empty.workspaceContext;
      } else await this.restoreWorkspace(boundWorkspace, sessionId);
    }
  }

  private async refreshSystemPrompt(): Promise<void> {
    this.events.onSystemPromptChanged(
      await this.promptContextAssembler.buildSystemPrompt(this.getPromptContextSnapshot())
    );
  }
}
