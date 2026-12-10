/**
 * Location: /src/core/services/ServiceDefinitions.ts
 *
 * Service Definitions - Centralized service registration configuration
 *
 * This module defines all services in a data-driven way, making it easy to add
 * new services without modifying the core PluginLifecycleManager.
 *
 * Simplified architecture for JSON-based storage
 */

import type { App, Plugin, PluginManifest } from 'obsidian';
import { Events, normalizePath, Platform } from 'obsidian';
import type { ServiceManager } from '../ServiceManager';
import type { Settings } from '../../settings';
import type { IStorageAdapter } from '../../database/interfaces/IStorageAdapter';
import type { DirectToolExecutor } from '../../services/chat/DirectToolExecutor';
import type { AgentRegistrationService } from '../../services/agent/AgentRegistrationService';
import type { SessionContextManager } from '../../services/SessionContextManager';
import type { SessionService } from '../../services/session/SessionService';
import type { ChatServiceDependencies } from '../../services/chat/ChatService';
import type NexusPlugin from '../../main';
import type { VaultOperations } from '../VaultOperations';
import type { WorkspaceService } from '../../services/WorkspaceService';
import type { MemoryService } from '../../agents/memoryManager/services/MemoryService';
import type { ChatTraceService } from '../../services/chat/ChatTraceService';
import type { ChatService } from '../../services/chat/ChatService';
import type { CustomPromptStorageService } from '../../agents/promptManager/services/CustomPromptStorageService';
import type { AgentManager } from '../../services/AgentManager';
import type { WorkflowRunService } from '../../services/workflows/WorkflowRunService';

export interface ServiceDefinition {
    name: string;
    dependencies?: string[];
    create: (context: ServiceCreationContext) => Promise<unknown>;
}

export interface ServiceCreationContext {
    plugin: Plugin;
    app: App;
    settings: Settings;
    serviceManager: ServiceManager;
    connector?: ChatServiceDependencies['mcpConnector'];
    manifest: PluginManifest;
}

const defineService = (create: (context: ServiceCreationContext) => Promise<unknown>) => create;

/**
 * Core service definitions in dependency order
 * Note: Events are handled via Obsidian's built-in Events API (plugin.on/trigger)
 */
export const CORE_SERVICE_DEFINITIONS: ServiceDefinition[] = [
    // VaultOperations - centralized vault operations using Obsidian API
    {
        name: 'vaultOperations',
        create: defineService(async (context) => {
            const { VaultOperations } = await import('../VaultOperations');
            const { ObsidianPathManager } = await import('../ObsidianPathManager');
            const { StructuredLogger } = await import('../StructuredLogger');

            const pathManager = new ObsidianPathManager(context.app.vault);
            const logger = new StructuredLogger(context.plugin);
            return new VaultOperations(context.app, context.app.vault, pathManager, logger);
        })
    },

    // Note: ProcessedFilesStateManager and SimpleMemoryService removed in simplify-search-architecture
    // State management is now handled by simplified JSON-based storage

    // Workspace service (centralized storage service)
    {
        name: 'workspaceService',
        dependencies: ['vaultOperations'],
        create: defineService(async (context) => {
            const { WorkspaceService } = await import('../../services/WorkspaceService');
            const { FileSystemService } = await import('../../services/storage/FileSystemService');
            const { IndexManager } = await import('../../services/storage/IndexManager');

            const vaultOperations = await context.serviceManager.getService<VaultOperations>('vaultOperations');
            const fileSystem = new FileSystemService(context.plugin, vaultOperations);
            const indexManager = new IndexManager(fileSystem);

            // Pass a lazy getter so the service re-resolves the adapter on each access.
            // This is critical because the adapter may be null at service creation time
            // (SQLite initializes in background) but becomes available later.
            const adapterGetter = () => context.serviceManager.getServiceIfReady<IStorageAdapter>('hybridStorageAdapter') ?? undefined;

            return new WorkspaceService(context.plugin, fileSystem, indexManager, adapterGetter, {
                vaultOperations,
                getSettings: () => context.settings.settings
            });
        })
    },

    // Workspace folder watcher (keeps workspace root paths synced after folder moves/renames)
    {
        name: 'workspaceFolderWatcher',
        dependencies: ['workspaceService'],
        create: defineService(async (context) => {
            const { WorkspaceFolderWatcher } = await import('../../services/workspace/WorkspaceFolderWatcher');
            const workspaceService = await context.serviceManager.getService<WorkspaceService>('workspaceService');

            const watcher = new WorkspaceFolderWatcher(context.app, workspaceService);
            watcher.startWhenReady();
            return watcher;
        })
    },

    // Default workspace manager (ensures default workspace exists)
    {
        name: 'defaultWorkspaceManager',
        dependencies: ['workspaceService'],
        create: defineService(async (context) => {
            const { DefaultWorkspaceManager } = await import('../../services/workspace/DefaultWorkspaceManager');
            const workspaceService = await context.serviceManager.getService<WorkspaceService>('workspaceService');

            const manager = new DefaultWorkspaceManager(context.app, workspaceService);

            // Initialize in background - don't block service creation
            // Default workspace will be created lazily on first access if needed
            manager.initialize().catch(error => {
                console.error('[DefaultWorkspaceManager] Background init failed:', error);
            });

            return manager;
        })
    },

    // Memory service (agent-specific, delegates to WorkspaceService or SQLite via storageAdapter)
    {
        name: 'memoryService',
        dependencies: ['workspaceService'],
        create: defineService(async (context) => {
            const { MemoryService } = await import('../../agents/memoryManager/services/MemoryService');
            const workspaceService = await context.serviceManager.getService<WorkspaceService>('workspaceService');

            // Pass a lazy getter so the service re-resolves the adapter on each access.
            // This is critical because the adapter may be null at service creation time
            // (SQLite initializes in background) but becomes available later.
            const adapterGetter = () => context.serviceManager.getServiceIfReady<IStorageAdapter>('hybridStorageAdapter') ?? undefined;

            return new MemoryService(context.plugin, workspaceService, adapterGetter);
        })
    },

    // Cache manager for performance
    {
        name: 'cacheManager',
        dependencies: ['workspaceService', 'memoryService'],
        create: defineService(async (context) => {
            const { CacheManager } = await import('../../database/services/cache/CacheManager');

            const workspaceService = await context.serviceManager.getService<WorkspaceService>('workspaceService');
            const memoryService = await context.serviceManager.getService<MemoryService>('memoryService');

            const cacheManager = new CacheManager(
                context.plugin.app,
                workspaceService,
                memoryService,
                {
                    enableEntityCache: true,
                    enableFileIndex: true,
                    enablePrefetch: true
                }
            );

            await cacheManager.initialize();
            return cacheManager;
        })
    },

    // Notes query index — vault notes + frontmatter as queryable SQL rows.
    // In-memory, rebuilt at startup from the vault, kept fresh via metadataCache
    // events; NOT persisted in the cache blob. See
    // docs/plans/notes-query-index-plan.md. Background stage (default) — never
    // blocks boot; nothing depends on it.
    {
        name: 'notesIndex',
        dependencies: ['hybridStorageAdapter'],
        create: defineService(async (context) => {
            const { NotesIndexService } = await import('../../database/services/notesIndex/NotesIndexService');
            const { NotesIndexBuilder } = await import('../../database/services/notesIndex/NotesIndexBuilder');

            const adapter = await context.serviceManager.getService<IStorageAdapter>('hybridStorageAdapter');
            if (!adapter) {
                throw new Error('notesIndex: storage adapter unavailable');
            }

            // Hydration gate. `ensureSchema()` issues SQL on the adapter's shared
            // connection, so it must not run before that connection exists —
            // otherwise SQLiteCacheManager throws "Database not initialized" out
            // of a background promise and the index stays empty all session.
            const readyable = adapter as unknown as {
                waitForQueryReady?: () => Promise<boolean>;
                getInitError?: () => Error | null;
            };
            if (typeof readyable.waitForQueryReady === 'function') {
                // The answer matters: `false` means the adapter never reached a
                // query-ready state (init failed, or hydration failed/stalled).
                const queryReady = await readyable.waitForQueryReady();
                if (!queryReady && !adapter.isReady()) {
                    // Storage itself is unusable — report the real cause instead
                    // of letting the first statement fail with the generic
                    // "Database not initialized".
                    const cause = readyable.getInitError?.()?.message ?? 'storage adapter is not ready';
                    throw new Error(`notesIndex: storage adapter failed to initialize (${cause})`);
                }
                if (!queryReady) {
                    // The connection is open but hydration degraded. The notes
                    // index is derived from the vault, not from hydrated data,
                    // so it can still build correctly — say so rather than
                    // failing silently either way.
                    console.warn('[NotesIndex] storage hydration did not reach query-ready; building the notes index anyway (its data comes from the vault, not the cache).');
                }
            }

            const provider = adapter as unknown as { getSqliteCache?: () => import('../../database/storage/SQLiteCacheManager').SQLiteCacheManager };
            const sqlite = typeof provider.getSqliteCache === 'function' ? provider.getSqliteCache() : undefined;
            if (!sqlite) {
                throw new Error('notesIndex: SQLite cache unavailable');
            }

            const service = new NotesIndexService(sqlite);
            // Lower the degrade cap on mobile (tighter memory) than desktop.
            const builder = new NotesIndexBuilder(context.plugin.app, service, {
                maxNotes: Platform.isMobile ? 50_000 : 250_000,
                // So the vault subscriptions die with the plugin. Without this
                // every reload leaves a builder writing into the SQLite handle
                // the previous unload closed — see NotesIndexBuilder.stop().
                plugin: context.plugin,
            });
            // Awaited (not `void`ed): startInBackground only awaits the schema
            // and event wiring — the vault walk backgrounds itself — so a schema
            // failure surfaces through this service's own rejection path
            // (ServiceRegistrar logs it) instead of as an unhandled rejection.
            await builder.startInBackground();

            // "Nexus: Rebuild cache" closes the connection, deletes the cache
            // blob and reopens an empty database. The JSONL replay restores
            // workspaces/conversations/tasks but knows nothing about the notes
            // index, whose source is the vault — so it has to rebuild itself or
            // it answers "no notes" for the rest of the session.
            const rebuildable = adapter as unknown as { onCacheRebuilt?: (cb: () => void) => unknown };
            if (typeof rebuildable.onCacheRebuilt === 'function') {
                rebuildable.onCacheRebuilt(() => {
                    void builder.rebuildAfterCacheReset();
                });
            }

            return builder;
        })
    },

    // Session service for session persistence
    {
        name: 'sessionService',
        dependencies: ['memoryService'],
        create: defineService(async (context) => {
            const { SessionService } = await import('../../services/session/SessionService');
            type IMemoryService = import('../../services/session/SessionService').IMemoryService;
            const memoryService = await context.serviceManager.getService<IMemoryService>('memoryService');

            const service = new SessionService(memoryService);
            return service;
        })
    },

    // Session context manager
    {
        name: 'sessionContextManager',
        dependencies: ['workspaceService', 'memoryService', 'sessionService'],
        create: defineService(async (context) => {
            const { SessionContextManager } = await import('../../services/SessionContextManager');
            const { VaultSessionBindingsStore, SESSION_BINDINGS_FILE_NAME } = await import('../../services/session/SessionBindingsStore');
            const { resolvePluginStorageRoot } = await import('../../database/storage/PluginStoragePathResolver');
            const sessionService = await context.serviceManager.getService<SessionService>('sessionService');
            const workspaceService = await context.serviceManager.getService<WorkspaceService>('workspaceService');

            const manager = new SessionContextManager();
            manager.setSessionService(sessionService);
            // Canonical ids for binds and handle partitions (#214), the same
            // lookup ToolCallTraceService uses for traces.
            manager.setWorkspaceResolver(workspaceService);
            // Session bindings live in the plugin's own data folder inside the
            // vault — resolved, never a literal root — so a handle's workspace
            // and session survive a plugin reload.
            const { dataRoot } = resolvePluginStorageRoot(context.app, context.plugin);
            manager.setBindingsStore(new VaultSessionBindingsStore(
                context.app.vault.adapter,
                normalizePath(`${dataRoot}/${SESSION_BINDINGS_FILE_NAME}`)
            ));
            return manager;
        })
    },

    // Tool call trace service for capturing tool executions
    {
        name: 'toolCallTraceService',
        dependencies: ['memoryService', 'sessionContextManager', 'workspaceService'],
        create: defineService(async (context) => {
            const { ToolCallTraceService } = await import('../../services/trace/ToolCallTraceService');

            const memoryService = await context.serviceManager.getService<MemoryService>('memoryService');
            const sessionContextManager = await context.serviceManager.getService<SessionContextManager>('sessionContextManager');
            const workspaceService = await context.serviceManager.getService<WorkspaceService>('workspaceService');

            return new ToolCallTraceService(
                memoryService,
                sessionContextManager,
                workspaceService,
                context.plugin
            );
        })
    },

    // LLM services for chat functionality
    // Note: Tool execution is now handled by DirectToolExecutor, not mcpConnector
    {
        name: 'llmService',
        dependencies: ['vaultOperations', 'directToolExecutor'],
        create: defineService(async (context) => {
            const { LLMService } = await import('../../services/llm/core/LLMService');

            const llmProviders = context.settings.settings.llmProviders;
            if (!llmProviders || typeof llmProviders !== 'object' || !('providers' in llmProviders)) {
                throw new Error('Invalid LLM provider settings');
            }

            // Create LLMService without mcpConnector (tool execution handled separately)
            const llmService = new LLMService(llmProviders, context.app.vault);

            // Inject VaultOperations for file reading
            const vaultOperations = await context.serviceManager.getService<VaultOperations>('vaultOperations');
            if (vaultOperations) {
                llmService.setVaultOperations(vaultOperations);
            }

            // Inject DirectToolExecutor for tool execution (works on ALL platforms)
            const directToolExecutor = await context.serviceManager.getService<DirectToolExecutor>('directToolExecutor');
            if (directToolExecutor) {
                llmService.setToolExecutor(directToolExecutor);
            }

            // Wire settings persistence so token refresh is saved to disk immediately
            llmService.setOnSettingsDirty(() => {
                context.settings.saveSettings().catch(() => undefined);
            });

            return llmService;
        })
    },

    // Custom prompt storage service for AgentManager
    {
        name: 'instructionMetadataService',
        dependencies: [],
        create: defineService(async (context) => {
            const { InstructionMetadataService } = await import('../../services/instructions/InstructionMetadataService');
            return new InstructionMetadataService({
                getSettings: () => context.settings.settings.instructionLibrary,
                setSettings: value => { context.settings.settings.instructionLibrary = value; },
                saveSettings: () => context.settings.saveSettings()
            });
        })
    },
    {
        name: 'sessionWorkflowService',
        dependencies: ['sessionContextManager', 'workspaceService', 'workflowPreparationService', 'skillService'],
        create: defineService(async (context) => {
            const { SessionWorkflowService } = await import('../../services/workflows/SessionWorkflowService');
            const sessions = await context.serviceManager.getService<SessionContextManager>('sessionContextManager');
            const workspaces = await context.serviceManager.getService<WorkspaceService>('workspaceService');
            const prepare = await context.serviceManager.getService<import('../../services/workflows/WorkflowPreparationService').WorkflowPreparationService>('workflowPreparationService');
            const skills = await context.serviceManager.getService<import('../../services/skills/SkillService').SkillService>('skillService');
            return new SessionWorkflowService({
                sessions,
                getWorkspace: id => workspaces.getWorkspace(id),
                prepare: (workspace, id) => prepare.prepare(workspace, id),
                recordLoaded: references => skills.recordLoaded(references)
            });
        })
    },
    {
        name: 'toolCatalogService',
        dependencies: ['agentManager'],
        create: defineService(async (context) => {
            const { ToolCatalogService } = await import('../../agents/toolManager/services/ToolCatalogService');
            const agents = await context.serviceManager.getService<AgentManager>('agentManager');
            return new ToolCatalogService(() => new Map(agents.getAgents().map(agent => [agent.name, agent])));
        })
    },
    {
        name: 'workflowPreparationService',
        dependencies: ['instructionLibraryService', 'toolCatalogService'],
        create: defineService(async (context) => {
            const { WorkflowPreparationService } = await import('../../services/workflows/WorkflowPreparationService');
            const instructions = await context.serviceManager.getService<import('../../services/instructions/types').InstructionPreparationPort>('instructionLibraryService');
            const catalog = await context.serviceManager.getService<import('../../services/instructions/types').ToolCatalogPort>('toolCatalogService');
            return new WorkflowPreparationService(instructions, catalog);
        })
    },
    {
        name: 'skillService',
        dependencies: ['instructionMetadataService'],
        create: defineService(async (context) => {
            const { SkillService } = await import('../../services/skills/SkillService');
            const { migrateCoreSkillsSettings } = await import('../../services/skills/migrateCoreSkillsSettings');
            const metadata = await context.serviceManager.getService<import('../../services/instructions/InstructionMetadataService').InstructionMetadataService>('instructionMetadataService');
            const migration = await migrateCoreSkillsSettings({
                get: () => context.settings.settings,
                apply: (skills, apps) => { context.settings.settings.skills = skills; context.settings.settings.apps = apps; },
                save: () => context.settings.saveSettings()
            });
            const service = new SkillService({
                vault: context.app.vault,
                getSettings: () => ({
                    storage: context.settings.settings.storage,
                    // A failed migration cannot authorize provider writes.
                    skills: migration.ok ? context.settings.settings.skills : { version: 1, automaticImport: false, syncBackOnEdit: false }
                }),
                getStorageAdapter: () => context.serviceManager.getService<IStorageAdapter | null>('hybridStorageAdapter'),
                availability: metadata,
                onChanged: () => metadata.invalidate(),
                onRenamed: async (from, to) => {
                    const { updateWorkflowSkillReferences } = await import('../../services/workflows/updateWorkflowSkillReferences');
                    const workspaces = await context.serviceManager.getService<WorkspaceService>('workspaceService');
                    return updateWorkflowSkillReferences(workspaces, from, to);
                }
            });
            service.startAfterLayoutReady(context.app);
            return service;
        })
    },
    {
        name: 'instructionLibraryService',
        dependencies: ['customPromptStorageService', 'skillService', 'instructionMetadataService'],
        create: defineService(async (context) => {
            const { InstructionLibraryService } = await import('../../services/instructions/InstructionLibraryService');
            const prompts = await context.serviceManager.getService<CustomPromptStorageService>('customPromptStorageService');
            const skills = await context.serviceManager.getService<import('../../services/instructions/types').InstructionSkillMutationPort>('skillService');
            const metadata = await context.serviceManager.getService<import('../../services/instructions/InstructionMetadataService').InstructionMetadataService>('instructionMetadataService');
            return new InstructionLibraryService(prompts, skills, metadata, skills);
        })
    },
    {
        name: 'customPromptStorageService',
        dependencies: [],
        create: defineService(async (context) => {
            const { CustomPromptStorageService } = await import('../../agents/promptManager/services/CustomPromptStorageService');

            // Access underlying SQLite database via adapter's cache property
            return new CustomPromptStorageService(null, context.settings);
        })
    },

    // Agent manager for custom AI agents (registry only - no dependencies needed)
    {
        name: 'agentManager',
        dependencies: [],
        create: defineService(async (context) => {
            const { AgentManager } = await import('../../services/AgentManager');
            return new AgentManager(
                context.plugin.app,
                context.plugin as NexusPlugin,
                new Events() // Placeholder Events instance for unused parameter
            );
        })
    },

    // Hybrid storage adapter (SQLite + JSONL) - deferred initialization for fast startup
    {
        name: 'hybridStorageAdapter',
        create: defineService(async (context) => {
            try {
                const { HybridStorageAdapter } = await import('../../database/adapters/HybridStorageAdapter');

                const adapter = new HybridStorageAdapter({
                    app: context.app,
                    plugin: context.plugin,
                    basePath: '.nexus',
                    autoSync: true,
                    cacheTTL: 60000, // 1 minute query cache
                    cacheMaxSize: 500
                });

                // Start initialization in background (non-blocking)
                let pausedSkills: import('../../services/skills/SkillService').SkillService | undefined;
                adapter.setBeforeCacheRebuild(async () => {
                    pausedSkills = await context.serviceManager.getService<import('../../services/skills/SkillService').SkillService>('skillService');
                    const preserved = await pausedSkills.pauseForRebuild();
                    if (!preserved.ok) throw new Error(preserved.error.message);
                });
                adapter.setAfterCacheRebuild(async () => {
                    const skills = pausedSkills;
                    pausedSkills = undefined;
                    if (skills) {
                        const resumed = await skills.resumeAfterRebuild();
                        if (!resumed.ok) throw new Error(`Skills index could not resume after rebuild: ${resumed.error.message}`);
                    }
                });
                // ChatView will show loading indicator until ready
                void adapter.initialize(false);
                return adapter;
            } catch {
                // HybridStorageAdapter creation failed - graceful fallback to legacy storage
                return null;
            }
        })
    },

    // Conversation service for chat storage
    {
        name: 'conversationService',
        dependencies: ['vaultOperations'],
        create: defineService(async (context) => {
            const { ConversationService } = await import('../../services/ConversationService');
            const { FileSystemService } = await import('../../services/storage/FileSystemService');
            const { IndexManager } = await import('../../services/storage/IndexManager');

            const vaultOperations = await context.serviceManager.getService<VaultOperations>('vaultOperations');
            const fileSystem = new FileSystemService(context.plugin, vaultOperations);
            const indexManager = new IndexManager(fileSystem);

            // Pass a lazy getter so the service re-resolves the adapter on each access.
            // This is critical because the adapter may be null at service creation time
            // (SQLite initializes in background) but becomes available later.
            const adapterGetter = () => context.serviceManager.getServiceIfReady<IStorageAdapter>('hybridStorageAdapter') ?? undefined;

            return new ConversationService(context.plugin, fileSystem, indexManager, adapterGetter);
        })
    },

    // Agent registration service - independent of MCP, works on ALL platforms
    // Agents are initialized lazily on first access for fast startup
    {
        name: 'agentRegistrationService',
        dependencies: ['memoryService', 'workspaceService', 'agentManager'],
        create: defineService(async (context) => {
            const { AgentRegistrationService } = await import('../../services/agent/AgentRegistrationService');
            // Plugin type augmentation - NexusPlugin extends Plugin with events property
            const plugin = context.plugin as Plugin & { events?: Events };

            // Get the AgentManager service instance (not create a new one)
            const agentManager = await context.serviceManager.getService<AgentManager>('agentManager');

            // Create agent registration service with the shared AgentManager
            // NOTE: Agents are NOT initialized here - they initialize lazily on first access
            // via getAgent() or getAllAgents() for fast startup
            const agentService = new AgentRegistrationService(
                context.app,
                plugin,
                plugin.events || new Events(),
                context.serviceManager,
                undefined, // customPromptStorage - optional
                agentManager // pass the shared AgentManager
            );

            return agentService;
        })
    },

    // Direct tool executor - enables tool execution on ALL platforms (desktop + mobile)
    // Bypasses MCP protocol for native chat, uses agents directly
    // Uses LazyAgentProvider to avoid triggering agent initialization at construction
    {
        name: 'directToolExecutor',
        dependencies: ['agentRegistrationService', 'sessionContextManager'],
        create: defineService(async (context) => {
            const { DirectToolExecutor } = await import('../../services/chat/DirectToolExecutor');
            const { LazyAgentProvider } = await import('../../services/agent/LazyAgentProvider');

            const agentService = await context.serviceManager.getService<AgentRegistrationService>('agentRegistrationService');
            const sessionContextManager = context.serviceManager.getServiceIfReady<SessionContextManager>('sessionContextManager') ?? undefined;

            // Use LazyAgentProvider to avoid triggering agent initialization at construction
            // Agents will be initialized on first tool access, not at startup
            const agentProvider = new LazyAgentProvider(agentService);

            const executor = new DirectToolExecutor({
                agentProvider,
                sessionContextManager
            });

            return executor;
        })
    },

    // Chat trace service for creating memory traces from conversations
    {
        name: 'chatTraceService',
        dependencies: ['workspaceService'],
        create: defineService(async (context) => {
            const { ChatTraceService } = await import('../../services/chat/ChatTraceService');

            const workspaceService = await context.serviceManager.getService<WorkspaceService>('workspaceService');

            return new ChatTraceService({
                workspaceService
            });
        })
    },

    // Chat service with direct agent integration
    // Uses DirectToolExecutor for tool execution and ChatTraceService for memory traces
    {
        name: 'chatService',
        dependencies: ['conversationService', 'llmService', 'directToolExecutor', 'chatTraceService'],
        create: defineService(async (context) => {
            const { ChatService } = await import('../../services/chat/ChatService');

            const conversationService = await context.serviceManager.getService<ChatServiceDependencies['conversationService']>('conversationService');
            const llmService = await context.serviceManager.getService<ChatServiceDependencies['llmService']>('llmService');
            const directToolExecutor = await context.serviceManager.getService<DirectToolExecutor>('directToolExecutor');
            const chatTraceService = await context.serviceManager.getService<ChatTraceService>('chatTraceService');

            const mcpConnector = context.connector ?? {
                executeTool: () => {
                    throw new Error('MCP connector is unavailable');
                }
            };

            const chatService = new ChatService(
                {
                    conversationService,
                    llmService,
                    vaultName: context.app.vault.getName(),
                    mcpConnector,
                    chatTraceService: chatTraceService || undefined
                },
                {
                    maxToolIterations: 10,
                    toolTimeout: 30000,
                    enableToolChaining: true
                }
            );

            // Set up DirectToolExecutor for tool execution (works on ALL platforms)
            chatService.setDirectToolExecutor(directToolExecutor);

            return chatService;
        })
    },

    {
        name: 'externalSubagentService',
        dependencies: ['conversationService', 'llmService', 'directToolExecutor', 'agentManager', 'chatService'],
        create: defineService(async (context) => {
            const { ExternalSubagentService } = await import('../../services/chat/ExternalSubagentService');
            const conversationService = await context.serviceManager.getService<import('../../services/ConversationService').ConversationService>('conversationService');
            const llmService = await context.serviceManager.getService<ChatServiceDependencies['llmService']>('llmService');
            const directToolExecutor = await context.serviceManager.getService<DirectToolExecutor>('directToolExecutor');
            const agentManager = await context.serviceManager.getService<AgentManager>('agentManager');
            const chatService = await context.serviceManager.getService<ChatService>('chatService');
            const service = new ExternalSubagentService({
                conversationService, llmService, directToolExecutor,
                assertBranchSettled: (branchId) => {
                    if (chatService.turnStore.activeMessageId(branchId)) {
                        throw new Error('This saved chat already has an active response. Wait for it to finish before continuing.');
                    }
                    chatService.turnStore.assertConversationSaved(branchId);
                },
            });
            const promptManager = agentManager.getAgent('promptManager') as import('../../agents/promptManager/promptManager').PromptManagerAgent | undefined;
            promptManager?.setExternalSubagentService(() => Promise.resolve(service));
            return service;
        })
    },

    {
        name: 'remoteAgentRegistry',
        create: defineService(async (context) => {
            const { RemoteAgentConnectionRegistry } = await import('../../services/remoteAgents/RemoteAgentConnectionRegistry');
            return new RemoteAgentConnectionRegistry(() => context.settings.settings.remoteAgents ?? []);
        })
    },

    {
        name: 'remoteAgentJobs',
        dependencies: ['hybridStorageAdapter', 'remoteAgentRegistry', 'agentManager'],
        create: defineService(async (context) => {
            const { RemoteAgentJobService } = await import('../../services/remoteAgents/RemoteAgentJobService');
            const { RemoteAgentJobRepository } = await import('../../database/repositories/RemoteAgentJobRepository');
            const storage = await context.serviceManager.getService<IStorageAdapter>('hybridStorageAdapter');
            const registry = await context.serviceManager.getService<import('../../services/remoteAgents/RemoteAgentConnectionRegistry').RemoteAgentConnectionRegistry>('remoteAgentRegistry');
            const agentManager = await context.serviceManager.getService<AgentManager>('agentManager');
            if (!storage || !registry) throw new Error('Remote agent dependencies are unavailable');
            const service = new RemoteAgentJobService({
                repository: new RemoteAgentJobRepository(storage),
                registry,
                vaultName: context.app.vault.getName(),
                onError: () => console.error('[Remote agents] Job recovery or delivery failed; the saved job will be retried.'),
            });
            const promptManager = agentManager?.getAgent('promptManager') as import('../../agents/promptManager/promptManager').PromptManagerAgent | undefined;
            promptManager?.setRemoteAgentJobs(service);
            return service;
        })
    },

    {
        name: 'workflowRunService',
        dependencies: ['chatService', 'workspaceService', 'customPromptStorageService', 'workflowPreparationService', 'sessionWorkflowService'],
        create: defineService(async (context) => {
            const { WorkflowRunService } = await import('../../services/workflows/WorkflowRunService');
            const chatService = await context.serviceManager.getService<ChatService>('chatService');
            const workspaceService = await context.serviceManager.getService<WorkspaceService>('workspaceService');
            const customPromptStorage = await context.serviceManager.getService<CustomPromptStorageService>('customPromptStorageService');
            const workflowPreparation = await context.serviceManager.getService<import('../../services/workflows/WorkflowPreparationService').WorkflowPreparationService>('workflowPreparationService');
            const sessionWorkflows = await context.serviceManager.getService<import('../../services/instructions/types').SessionWorkflowPort>('sessionWorkflowService');

            return new WorkflowRunService({
                app: context.app,
                plugin: context.plugin,
                chatService,
                workspaceService,
                customPromptStorage,
                workflowPreparation,
                sessionWorkflows
            });
        })
    },

    {
        name: 'workflowScheduleService',
        dependencies: ['workspaceService', 'conversationService', 'workflowRunService'],
        create: defineService(async (context) => {
            const { WorkflowScheduleService } = await import('../../services/workflows/WorkflowScheduleService');
            const workspaceService = await context.serviceManager.getService<WorkspaceService>('workspaceService');
            const conversationService = await context.serviceManager.getService<import('../../services/ConversationService').ConversationService>('conversationService');
            const workflowRunService = await context.serviceManager.getService<WorkflowRunService>('workflowRunService');

            return new WorkflowScheduleService({
                plugin: context.plugin,
                settings: context.settings,
                workspaceService,
                conversationService,
                workflowRunService
            });
        })
    }
];

/**
 * Interface for additional service factories with enhanced dependency injection
 */
export interface AdditionalServiceFactory {
    name: string;
    dependencies: string[];
    factory: (deps: Record<string, unknown>) => Promise<unknown>;
}

/**
 * Additional services for UI and maintenance functionality
 */
export const ADDITIONAL_SERVICE_FACTORIES: AdditionalServiceFactory[] = [
    // Note: ChatDatabaseService removed in simplify-search-architecture
    // Chat data now stored in simplified JSON format
];

/**
 * Services that require special initialization
 */
export const SPECIALIZED_SERVICES = [
    'cacheManager',           // Requires dependency injection
    'sessionContextManager',  // Requires settings configuration
    'chatService'             // Requires MCP client initialization
];
