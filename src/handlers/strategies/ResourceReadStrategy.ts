import { App } from 'obsidian';
import { McpError, ErrorCode } from '@modelcontextprotocol/sdk/types.js';
import { IRequestStrategy } from './IRequestStrategy';
import { IRequestHandlerDependencies } from '../interfaces/IRequestHandlerServices';
import type { SessionContextManager } from '../../services/SessionContextManager';
import { NEXUS_CONTEXT_RESOURCE_URI, buildCliContextSnapshot } from '../services/CliContextResource';
import { CACHE_HEALTH_URI, cachePersistenceStatus } from '../../database/storage/CachePersistenceHealth';
import { logger } from '../../utils/logger';
import { getBuildIdentity, NEXUS_BUILD_RESOURCE_URI } from '../../utils/buildIdentity';

interface ResourceReadRequest {
    method: string;
    params: {
        uri: string;
        uris?: string[];
    };
}

interface ResourceReadResponse {
    contents: Array<{
        uri: string;
        text: string;
        mimeType: string;
    }>;
}

/** What the strategy needs to answer `nexus://context`; absent in tests and before wiring. */
export interface ResourceReadStrategyContextSources {
    sessionContextManager?: SessionContextManager;
    vaultName?: string;
}

/**
 * Strategy for handling resource read requests
 * Follows Strategy Pattern for clean request handling
 */
export class ResourceReadStrategy implements IRequestStrategy<ResourceReadRequest, ResourceReadResponse> {
    constructor(
        private dependencies: IRequestHandlerDependencies,
        private app: App,
        private contextSources: ResourceReadStrategyContextSources = {}
    ) {}

    canHandle(request: ResourceReadRequest): boolean {
        return request.method === 'resources/read';
    }

    async handle(request: ResourceReadRequest): Promise<ResourceReadResponse> {
        try {
            logger.systemLog('ResourceReadStrategy: Handling resource read request');

            const { uri, uris } = request.params;

            // Validate parameters
            if (!uri && (!uris || uris.length === 0)) {
                throw new McpError(
                    ErrorCode.InvalidParams,
                    'Either uri or uris parameter is required'
                );
            }

            // CLI diagnostics are resources, separate from vault files.
            if (uri === NEXUS_BUILD_RESOURCE_URI && !uris?.length) {
                return { contents: [{ uri, mimeType: 'application/json', text: JSON.stringify({ vault: this.contextSources.vaultName ?? null, pluginBuild: getBuildIdentity() }) }] };
            }
            if (uri === CACHE_HEALTH_URI && !uris?.length) {
                const text = JSON.stringify({ persistence: cachePersistenceStatus(this.app) });
                return { contents: [{ uri, mimeType: 'application/json', text }] };
            }

            if (uri === NEXUS_CONTEXT_RESOURCE_URI && !(uris && uris.length > 0)) {
                return await this.readCliContext();
            }

            // Handle multiple URIs if provided
            if (uris && uris.length > 0) {
                return await this.dependencies.resourceReadService.readMultipleResources(uris);
            }

            // Handle single URI
            if (uri) {
                return await this.dependencies.resourceReadService.readResource(uri);
            }

            throw new McpError(
                ErrorCode.InvalidParams,
                'No valid URI provided for resource read'
            );
        } catch (error) {
            if (error instanceof McpError) {
                throw error;
            }
            logger.systemError(error as Error, 'ResourceReadStrategy');
            throw new McpError(ErrorCode.InternalError, 'Failed to read resource', error);
        }
    }

    private async readCliContext(): Promise<ResourceReadResponse> {
        const snapshot = await buildCliContextSnapshot(
            this.contextSources.sessionContextManager,
            this.contextSources.vaultName
        );
        return {
            contents: [{
                uri: NEXUS_CONTEXT_RESOURCE_URI,
                text: JSON.stringify(snapshot),
                mimeType: 'application/json'
            }]
        };
    }
}
