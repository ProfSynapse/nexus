/**
 * Tool Execution Utilities
 *
 * Clean architecture: Tool execution is decoupled from LLM adapters.
 * Adapters handle LLM communication, this utility handles tool execution.
 *
 * The toolExecutor is passed explicitly - no reaching into adapter internals.
 * This enables tools to work on ALL platforms (desktop + mobile).
 */

import type { ToolRuntimeContext } from '../../../../types/tools/ToolRuntimeContext';
import { SupportedProvider } from '../types';
import type { ToolExecutionOrigin } from '../../../../types/tools/ToolOperationTypes';

export interface ToolCall {
  id: string;
  function: {
    name: string;
    arguments: string;
  };
}

export interface ToolResult {
  id: string;
  name?: string;
  success: boolean;
  result?: unknown;
  error?: string;
  executionTime?: number;
}

export type ToolMessage =
  | {
      role: 'user';
      content: Array<{
        type: 'tool_result';
        tool_use_id: string;
        content: string;
      }>;
    }
  | {
      role: 'user';
      parts: Array<{
        functionResponse: {
          name?: string;
          response: unknown;
        };
      }>;
    }
  | {
      role: 'tool';
      tool_call_id: string;
      content: string;
    };

export interface ToolMetadata {
  toolCallCount: number;
  toolCalls?: Array<{
    id: string;
    name?: string;
    result?: unknown;
    success: boolean;
    error?: string;
    executionTime?: number;
  }>;
}

export interface ToolExecutionContext {
  mediaAttachment?: ToolRuntimeContext['mediaAttachment'];
  sessionId?: string;
  workspaceId?: string;
  imageProvider?: 'google' | 'openrouter' | 'openai';
  imageModel?: string;
  transcriptionProvider?: string;
  transcriptionModel?: string;
  operationOrigin?: ToolExecutionOrigin;
  operationScopeId?: string;
  /** Zero-based provider response index within one logical assistant turn. */
  operationSequence?: number;
  conversationId?: string;
  messageId?: string;
  turnId?: string;
}

/**
 * Interface for tool executors
 * DirectToolExecutor implements this interface
 */
export interface IToolExecutor {
  executeToolCalls(
    toolCalls: ToolCall[],
    context?: ToolExecutionContext,
    onToolEvent?: (event: 'started' | 'completed', data: unknown) => void
  ): Promise<ToolResult[]>;
}

/**
 * Static utility class for tool execution
 * Decoupled from adapters - receives toolExecutor explicitly
 */
export class ToolExecutionUtils {

  /**
   * Execute tool calls using the provided executor
   * Clean interface - no adapter dependency
   */
  static async executeToolCalls(
    toolExecutor: IToolExecutor | null | undefined,
    toolCalls: ToolCall[],
    provider: SupportedProvider,
    onToolEvent?: (event: 'started' | 'completed', data: unknown) => void,
    context?: ToolExecutionContext
  ): Promise<ToolResult[]> {
    if (!toolExecutor) {
      return toolCalls.map(tc => ({
        id: tc.id,
        name: tc.function.name,
        success: false,
        error: 'Tool execution not available - no executor configured'
      }));
    }

    try {
      return await toolExecutor.executeToolCalls(toolCalls, context, onToolEvent);
    } catch (error) {
      console.error(`[ToolExecutionUtils] Tool execution failed:`, error);
      throw error;
    }
  }

  /**
   * Build tool messages for continuation
   * Formats differently for Anthropic, Google, vs other providers
   */
  static buildToolMessages(
    toolResults: ToolResult[],
    provider: SupportedProvider
  ): ToolMessage[] {
    if (provider === 'anthropic') {
      // Anthropic format: role='user', content array with tool_result objects
      return toolResults.map(result => ({
        role: 'user' as const,
        content: [
          {
            type: 'tool_result',
            tool_use_id: result.id,
            content: result.success
              ? JSON.stringify(result.result)
              : `Error: ${result.error}`
          }
        ]
      }));
    } else if (provider === 'google') {
      // Google Gemini format: functionResponse parts in a 'user' turn (the
      // legacy 'function' role is rejected by gemini-3.7-flash and 3.5-flash-lite)
      return toolResults.map(result => ({
        role: 'user' as const,
        parts: [
          {
            functionResponse: {
              name: result.name,
              response: result.success
                ? result.result
                : { error: result.error }
            }
          }
        ]
      }));
    } else {
      // OpenAI format (used by OpenAI, OpenRouter, Groq, Mistral, etc.)
      return toolResults.map(result => ({
        role: 'tool' as const,
        tool_call_id: result.id,
        content: result.success
          ? JSON.stringify(result.result)
          : `Error: ${result.error}`
      }));
    }
  }

  /**
   * Build tool metadata for response
   */
  static buildToolMetadata(toolResults: ToolResult[]): ToolMetadata {
    return {
      toolCallCount: toolResults.length,
      toolCalls: toolResults.length > 0 ? toolResults.map(result => ({
        id: result.id,
        name: result.name,
        result: result.result,
        success: result.success,
        error: result.error,
        executionTime: result.executionTime
      })) : undefined
    };
  }
}

// Re-export with old names for backward compatibility during migration
export type { ToolCall as MCPToolCall, ToolResult as MCPToolResult };
export { ToolExecutionUtils as MCPToolExecution };
