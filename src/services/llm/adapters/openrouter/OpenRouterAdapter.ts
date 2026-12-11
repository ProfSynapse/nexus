/**
 * OpenRouter Adapter - Clean implementation with centralized SSE streaming
 * Supports 400+ models through OpenRouter's unified API
 * Uses BaseAdapter's processSSEStream for reliable streaming
 */

import { withMedia } from '../shared/MediaMessages';
import { BaseAdapter } from '../BaseAdapter';
import {
  GenerateOptions,
  StreamChunk,
  LLMResponse,
  ModelInfo,
  ProviderCapabilities,
  ModelPricing,
  SearchResult,
  TokenUsage,
  CostDetails,
  Tool,
  ToolCall
} from '../types';
import { ModelRegistry } from '../ModelRegistry';
import { ReasoningPreserver } from '../shared/ReasoningPreserver';
import { WebSearchUtils } from '../../utils/WebSearchUtils';
import { BRAND_NAME } from '../../../../constants/branding';
import { MCPToolExecution } from '../shared/ToolExecutionUtils';
import { SSEToolCall } from '../../streaming/SSEStreamProcessor';
import { extractStreamErrorMessage } from '../../streaming/streamErrorFrames';
import { getRegistryModelPricing } from '../shared/StaticModelHelpers';

type JsonObject = Record<string, unknown>;

interface OpenRouterTool extends JsonObject {
  type?: string;
  function?: {
    name?: string;
    description?: string;
    parameters?: JsonObject;
    input_schema?: JsonObject;
  };
}

interface OpenRouterReasoningEntry {
  type?: string;
  text?: string;
  summary?: string;
  data?: string;
  id?: string;
  [key: string]: unknown;
}

interface OpenRouterAnnotation {
  type?: string;
  url?: string;
  title?: string;
  url_citation?: {
    title?: string;
    text?: string;
    url?: string;
    date?: string;
    timestamp?: string;
  };
}

interface OpenRouterToolCall extends SSEToolCall {
  id?: string;
  name?: string;
  function?: {
    name?: string;
    arguments?: string;
  };
  parameters?: Record<string, unknown>;
  reason?: string;
  reasoning_details?: OpenRouterReasoningEntry[];
  thought_signature?: string;
  thoughtSignature?: string;
  extra_content?: {
    google?: {
      thought_signature?: string;
    };
  };
}

interface OpenRouterChoice extends JsonObject {
  finish_reason?: string;
  text?: string;
  delta?: {
    content?: string;
    annotations?: OpenRouterAnnotation[];
    text?: string;
    reasoning?: string;
    reasoning_content?: string;
    tool_calls?: OpenRouterToolCall[];
    toolCalls?: OpenRouterToolCall[];
    reasoning_details?: OpenRouterReasoningEntry[];
    extra_content?: {
      google?: {
        thought_signature?: string;
      };
    };
    thought_signature?: string;
    thoughtSignature?: string;
  };
  message?: {
    content?: string;
    reasoning?: string;
    reasoning_content?: string;
    reasoning_details?: OpenRouterReasoningEntry[];
    annotations?: OpenRouterAnnotation[];
    extra_content?: {
      google?: {
        thought_signature?: string;
      };
    };
    thought_signature?: string;
    thoughtSignature?: string;
  };
  reasoning_details?: OpenRouterReasoningEntry[];
  reasoning?: string;
  reasoning_content?: string;
  thought_signature?: string;
  thoughtSignature?: string;
  extra_content?: {
    google?: {
      thought_signature?: string;
    };
  };
}

interface OpenRouterResponse extends JsonObject {
  id?: string;
  choices?: OpenRouterChoice[];
  reasoning_details?: OpenRouterReasoningEntry[];
  extra_content?: {
    google?: {
      thought_signature?: string;
    };
  };
  usage?: {
    prompt_tokens?: number;
    completion_tokens?: number;
    total_tokens?: number;
    /** USD, present on the final stream chunk when `usage: { include: true }` was requested. 0 on BYOK. */
    cost?: number;
    /** True when billed to the user's own upstream key; the real price is then in cost_details. */
    is_byok?: boolean;
    cost_details?: { upstream_inference_cost?: number };
    prompt_tokens_details?: { cached_tokens?: number; cache_write_tokens?: number };
    completion_tokens_details?: { reasoning_tokens?: number };
  };
  data?: {
    native_tokens_prompt?: number;
    tokens_prompt?: number;
    native_tokens_completion?: number;
    tokens_completion?: number;
    native_tokens_cached?: number;
    native_tokens_reasoning?: number;
    total_cost?: number;
    currency?: string;
  };
  thoughtSignature?: string;
  message?: {
    annotations?: OpenRouterAnnotation[];
    content?: string;
  };
}

export class OpenRouterAdapter extends BaseAdapter {
  readonly name = 'openrouter';
  readonly baseUrl = 'https://openrouter.ai/api/v1';

  private httpReferer: string;
  private xTitle: string;

  constructor(
    apiKey: string,
    options?: { httpReferer?: string; xTitle?: string }
  ) {
    super(apiKey, 'openai/gpt-5.6-sol');
    this.httpReferer = options?.httpReferer?.trim() || 'https://synapticlabs.ai';
    this.xTitle = options?.xTitle?.trim() || BRAND_NAME;
    this.initializeCache();
  }

  /**
   * Generate response without caching
   */
  async generateUncached(prompt: string, options?: GenerateOptions): Promise<LLMResponse> {
    try {
      // Validate web search support
      if (options?.webSearch) {
        WebSearchUtils.validateWebSearchRequest('openrouter', options.webSearch);
      }

      const baseModel = options?.model || this.currentModel;

      const model = options?.webSearch ? baseModel.replace(/:online$/, '') : baseModel;

      // Handle post-stream tool execution: if detectedToolCalls are provided, execute only tools
      if (options?.detectedToolCalls && options.detectedToolCalls.length > 0) {
        return await this.executeDetectedToolCalls(options.detectedToolCalls, model, prompt, options);
      }

      // Tool execution requires streaming - use generateStreamAsync instead
      if (options?.tools && options.tools.length > 0) {
        throw new Error('Tool execution requires streaming. Use generateStreamAsync() instead.');
      }

      const requestBody = {
        model,
        messages: this.applyPromptCaching(withMedia(this.buildMessages(prompt, options?.systemPrompt), options?.media, 'chat'), baseModel),
        temperature: options?.temperature,
        max_tokens: options?.maxTokens,
        top_p: options?.topP,
        frequency_penalty: options?.frequencyPenalty,
        presence_penalty: options?.presencePenalty,
        response_format: options?.jsonMode ? { type: 'json_object' } : undefined,
        stop: options?.stopSequences,
        tools: this.buildRequestTools(options),
        usage: { include: true }, // Enable token usage and cost tracking
        ...this.getReasoningRequestParams(baseModel, options, false)
      };

      const response = await this.request<OpenRouterResponse>({
        url: `${this.baseUrl}/chat/completions`,
        operation: 'generation',
        method: 'POST',
        headers: {
          ...this.buildHeaders(),
          'Authorization': `Bearer ${this.apiKey}`,
          'HTTP-Referer': this.httpReferer,
          'X-Title': this.xTitle
        },
        body: JSON.stringify(requestBody),
        signal: options?.abortSignal,
        timeoutMs: 60_000
      });

      this.assertOk(response, `OpenRouter generation failed: HTTP ${response.status}`);

      const data = response.json;
      if (!data?.choices?.length) {
        throw new Error('OpenRouter generation returned an empty response');
      }

      const text = data.choices[0]?.message?.content || '';
      const usage = this.extractUsage(data);
      const finishReason = data.choices[0]?.finish_reason || 'stop';

      // Extract web search results if web search was enabled
      const webSearchResults = options?.webSearch
        ? this.extractOpenRouterSources(data)
        : undefined;

      return this.buildLLMResponse(
        text,
        baseModel,
        usage,
        {
          webSearchResults,
          thinking: this.extractReasoningText(data.choices[0]) || undefined
        },
        finishReason as 'stop' | 'length' | 'tool_calls' | 'content_filter'
      );
    } catch (error) {
      this.handleError(error, 'generation');
    }
  }

  /**
   * Generate streaming response using unified stream processing
   * Uses processStream which automatically handles SSE parsing and tool call accumulation
   */
  async* generateStreamAsync(prompt: string, options?: GenerateOptions): AsyncGenerator<StreamChunk, void, unknown> {
    try {
      // Validate web search support
      if (options?.webSearch) {
        WebSearchUtils.validateWebSearchRequest('openrouter', options.webSearch);
      }

      const baseModel = options?.model || this.currentModel;

      const model = options?.webSearch ? baseModel.replace(/:online$/, '') : baseModel;

      let messages = options?.conversationHistory || this.buildMessages(prompt, options?.systemPrompt);

      // Ensure system prompt is included when using conversationHistory
      // (buildToolContinuation strips system messages, expecting the adapter to re-add them)
      if (options?.conversationHistory && options?.systemPrompt) {
        const hasSystem = (messages as Array<{ role: string }>).some(m => m.role === 'system');
        if (!hasSystem) {
          messages = [{ role: 'system', content: options.systemPrompt }, ...messages];
        }
      }

      messages = this.applyPromptCaching(withMedia(messages, options?.media, 'chat'), baseModel);

      // Check if this model requires reasoning preservation (Gemini via OpenRouter)
      const needsReasoning = ReasoningPreserver.requiresReasoningPreservation(baseModel, 'openrouter');
      const hasTools = options?.tools && options.tools.length > 0;

      const requestBody = {
        model,
        messages,
        temperature: options?.temperature,
        max_tokens: options?.maxTokens,
        top_p: options?.topP,
        frequency_penalty: options?.frequencyPenalty,
        presence_penalty: options?.presencePenalty,
        response_format: options?.jsonMode ? { type: 'json_object' } : undefined,
        stop: options?.stopSequences,
        tools: this.buildRequestTools(options),
        stream: true,
        // Enable reasoning for Gemini models to capture thought signatures
        ...this.getReasoningRequestParams(baseModel, options, hasTools || false)
      };

      const nodeStream = await this.requestStream({
        url: `${this.baseUrl}/chat/completions`,
        operation: 'streaming generation',
        method: 'POST',
        headers: {
          ...this.buildHeaders(),
          'Authorization': `Bearer ${this.apiKey}`,
          'HTTP-Referer': this.httpReferer,
          'X-Title': this.xTitle
        },
        body: JSON.stringify(requestBody),
        signal: options?.abortSignal,
        timeoutMs: 120_000
      });

      // Track generation ID for async usage retrieval
      let generationId: string | null = null;
      let hasInlineUsage = false;
      // Track reasoning data for models that need preservation (Gemini via OpenRouter)
      // Gemini requires TWO different fields for tool continuations:
      // - reasoning_details: array of reasoning objects from OpenRouter
      // - thought_signature: string signature required by Google for function call continuations
      let capturedReasoning: OpenRouterReasoningEntry[] | undefined = undefined;
      let capturedThoughtSignature: string | undefined = undefined;

      const webSources = new Map<string, SearchResult>();
      yield* this.processNodeStream(nodeStream, {
        debugLabel: 'OpenRouter',
        yieldMetadataUpdates: true,
        extractMetadata: (parsed) => {
          if (!options?.webSearch) return null;
          const response = parsed as OpenRouterResponse;
          for (const source of this.extractOpenRouterSources(response)) webSources.set(source.url, source);
          return webSources.size > 0 ? { webSearchResults: Array.from(webSources.values()) } : null;
        },
        // `usage: { include: true }` puts the usage frame (tokens, cached_tokens,
        // cost) after the finish_reason frame; complete on [DONE] so it is on the
        // completion chunk rather than only on the async generation fetch.
        usageArrivesAfterFinish: true,

        extractContent: (parsed) => {
          const response = parsed as OpenRouterResponse;
          // Capture generation ID from first chunk
          if (!generationId && response.id) {
            generationId = response.id;
          }

          // Capture reasoning_details for Gemini models (required for tool continuations)
          if (needsReasoning && !capturedReasoning) {
            capturedReasoning =
              response.reasoning_details ||
              response.choices?.[0]?.message?.reasoning_details ||
              response.choices?.[0]?.delta?.reasoning_details ||
              response.choices?.[0]?.reasoning_details ||
              (ReasoningPreserver.extractFromStreamChunk(response) as OpenRouterReasoningEntry[] | undefined);

          }

          // Capture thought_signature for Gemini models (OpenAI compatibility format)
          // Per Google docs, this can be in: extra_content.google.thought_signature
          // or directly on the delta/message
          if (needsReasoning && !capturedThoughtSignature) {
            const delta = response.choices?.[0]?.delta;
            const message = response.choices?.[0]?.message;

            capturedThoughtSignature =
              // OpenAI compatibility format per Google docs
              this.toOptionalString(delta?.extra_content?.google?.thought_signature) ||
              this.toOptionalString(message?.extra_content?.google?.thought_signature) ||
              this.toOptionalString(response.extra_content?.google?.thought_signature) ||
              // Direct formats
              this.toOptionalString(delta?.thought_signature) ||
              this.toOptionalString(delta?.thoughtSignature) ||
              this.toOptionalString(message?.thought_signature) ||
              this.toOptionalString(message?.thoughtSignature) ||
              this.toOptionalString(response.thought_signature) ||
              this.toOptionalString(response.thoughtSignature);

          }

          // Process all available choices - reasoning models may use multiple choices
          for (const choice of response.choices || []) {
            const delta = choice?.delta;
            const content = delta?.content || delta?.text || choice?.text;
            if (content) {
              return content;
            }
          }
          return null;
        },

        extractToolCalls: (parsed) => {
          const response = parsed as OpenRouterResponse;
          // Extract tool calls from any choice that has them
          for (const choice of response.choices || []) {
            let toolCalls = choice?.delta?.tool_calls || choice?.delta?.toolCalls;
            if (toolCalls) {
              // Extract reasoning_details from this chunk (it may contain encrypted thought signatures)
              const chunkReasoningDetails = choice?.delta?.reasoning_details;
              if (chunkReasoningDetails && Array.isArray(chunkReasoningDetails)) {
                // Look for reasoning.encrypted entries - these contain the thought_signature
                for (const entry of chunkReasoningDetails) {
                  if (!entry || typeof entry !== 'object') {
                    continue;
                  }
                  const reasoningEntry = entry;
                  if (reasoningEntry.type === 'reasoning.encrypted' && reasoningEntry.data && reasoningEntry.id) {
                    // Match encrypted entry to tool call by id
                    for (const tc of toolCalls) {
                      if (tc.id === reasoningEntry.id || tc.id?.startsWith(reasoningEntry.id?.split('_').slice(0, -1).join('_'))) {
                        tc.thought_signature = reasoningEntry.data;
                      }
                    }
                    // Also store as fallback
                    if (!capturedThoughtSignature) {
                      capturedThoughtSignature = reasoningEntry.data;
                    }
                  }
                }
                // Update capturedReasoning to include all entries (both text and encrypted)
                if (!capturedReasoning) {
                  capturedReasoning = chunkReasoningDetails;
                } else if (Array.isArray(capturedReasoning)) {
                  // Merge in new entries
                  capturedReasoning = [...capturedReasoning, ...chunkReasoningDetails];
                }
              }

              // Also check direct thought_signature fields (fallback)
              for (const tc of toolCalls) {
                const tcThoughtSig =
                  tc.thought_signature ||
                  tc.thoughtSignature ||
                  tc.extra_content?.google?.thought_signature;
                if (tcThoughtSig && !tc.thought_signature) {
                  tc.thought_signature = tcThoughtSig;
                }
              }

              // Attach reasoning data (both reasoning_details AND thought_signature)
              const hasReasoning = capturedReasoning || capturedThoughtSignature;
              if (hasReasoning) {
                toolCalls = ReasoningPreserver.attachToToolCalls(
                  toolCalls as unknown as Array<Record<string, unknown>>,
                  {
                    reasoning_details: capturedReasoning,
                    thought_signature: capturedThoughtSignature
                  }
                ) as unknown as OpenRouterToolCall[];
              }
              return toolCalls;
            }
          }
          return null;
        },

        // OpenRouter documents mid-stream failures as an {"error":{"code":..,
        // "message":..}} frame delivered over an already-200 response (the upstream
        // provider failed after routing succeeded).
        extractError: (parsed) => extractStreamErrorMessage(parsed, 'OpenRouter streaming error'),

        extractFinishReason: (parsed) => {
          const response = parsed as OpenRouterResponse;
          // Extract finish reason from any choice
          for (const choice of response.choices || []) {
            if (choice?.finish_reason) {
              // Last chance to capture thought_signature from final chunk
              if (needsReasoning && !capturedThoughtSignature) {
                const delta = choice?.delta;
                const message = choice?.message;
                capturedThoughtSignature =
                  this.toOptionalString(delta?.extra_content?.google?.thought_signature) ||
                  this.toOptionalString(message?.extra_content?.google?.thought_signature) ||
                  this.toOptionalString(response.extra_content?.google?.thought_signature) ||
                  this.toOptionalString(delta?.thought_signature) ||
                  this.toOptionalString(message?.thought_signature) ||
                  this.toOptionalString(response.thought_signature) ||
                  this.toOptionalString(choice?.thought_signature);

              }

              return choice.finish_reason;
            }
          }
          return null;
        },

        extractUsage: (parsed) => {
          // With `usage: { include: true }` OpenRouter appends a final chunk
          // carrying usage (tokens, cached_tokens, cost). It arrives after the
          // finish_reason chunk; wait for [DONE] and prefer this inline report.
          // A separate generation fetch is only a fallback when it is absent.
          const inlineUsage = (parsed as OpenRouterResponse).usage;
          if (inlineUsage && (typeof inlineUsage.prompt_tokens === 'number'
            || typeof inlineUsage.completion_tokens === 'number')) hasInlineUsage = true;
          return inlineUsage;
        },

        // Extract reasoning from reasoning_details array (OpenRouter unified format)
        extractReasoning: (parsed) => {
          const response = parsed as OpenRouterResponse;
          const directReasoning =
            response.choices?.[0]?.delta?.reasoning ||
            response.choices?.[0]?.delta?.reasoning_content ||
            response.choices?.[0]?.message?.reasoning ||
            response.choices?.[0]?.message?.reasoning_content;
          if (directReasoning) {
            return { text: directReasoning, complete: false };
          }

          // Check for reasoning_details in delta or message
          const reasoningDetails =
            response.choices?.[0]?.delta?.reasoning_details ||
            response.choices?.[0]?.message?.reasoning_details ||
            response.reasoning_details;

          if (reasoningDetails && Array.isArray(reasoningDetails)) {
            // Find reasoning.text entries (these contain the actual reasoning text)
            const textEntries = reasoningDetails.filter((r): r is OpenRouterReasoningEntry => !!r && typeof r === 'object' && (r).type === 'reasoning.text');
            if (textEntries.length > 0) {
              const reasoningText = textEntries.map((r) => r.text || '').join('');
              if (reasoningText) {
                return {
                  text: reasoningText,
                  complete: false  // We can't know if reasoning is complete from streaming
                };
              }
            }

            // Also check for reasoning.summary entries
            const summaryEntries = reasoningDetails.filter((r): r is OpenRouterReasoningEntry => !!r && typeof r === 'object' && (r).type === 'reasoning.summary');
            if (summaryEntries.length > 0) {
              const summaryText = summaryEntries.map((r) => r.text || r.summary || '').join('');
              if (summaryText) {
                return {
                  text: summaryText,
                  complete: false
                };
              }
            }
          }
          return null;
        },
        accumulateToolCalls: true,
        toolCallThrottling: {
          initialYield: true,
          progressInterval: 50
        }
      });

      // The final inline usage frame arrives after finish_reason. Only fetch
      // separately when that frame was absent; the callback otherwise replaces
      // the aggregate cost for a multi-response turn.
      if (!hasInlineUsage && generationId && options?.onUsageAvailable) {
        this.fetchAndNotifyUsage(generationId, baseModel, options.onUsageAvailable).catch(() => undefined);
      }

    } catch (error) {
      this.handleError(error, 'streaming generation');
    }
  }

  private getReasoningRequestParams(
    model: string,
    options: GenerateOptions | undefined,
    hasTools: boolean
  ): Record<string, unknown> {
    // This model supports a binary high/none reasoning setting, even though
    // the router's unified schema permits additional effort levels.
    if (model.replace(/:online$/, '') === 'mistralai/mistral-large-4-0') {
      if (options?.enableThinking === undefined) return {};
      return { reasoning: { effort: options.enableThinking ? 'high' : 'none', exclude: false } };
    }
    if (options?.enableThinking) {
      return {
        reasoning: {
          effort: options.thinkingEffort || 'medium',
          exclude: false
        }
      };
    }

    return ReasoningPreserver.getReasoningRequestParams(model, 'openrouter', hasTools);
  }

  private extractReasoningText(choice: OpenRouterChoice | undefined): string {
    if (!choice) {
      return '';
    }

    const direct = choice.message?.reasoning || choice.message?.reasoning_content;
    if (direct) {
      return direct;
    }

    const details = choice.message?.reasoning_details || choice.reasoning_details || [];
    return details
      .map(entry => entry.type === 'reasoning.summary' ? entry.summary || entry.text || '' : entry.text || '')
      .join('');
  }

  /**
   * Fetch usage data and notify via callback - runs asynchronously after streaming completes
   */
  /**
   * Anthropic models only cache a prompt prefix at an explicit breakpoint.
   * OpenRouter forwards `cache_control` from a content-part array, so mark the
   * system message as the breakpoint: upstream prefix order is tools → system
   * → messages, so this one marker caches the tool catalog too. Other models
   * (OpenAI, Gemini, DeepSeek, …) cache automatically and ignore the marker;
   * it is only added for `anthropic/*` so no other upstream sees an
   * unexpected content shape.
   */
  private applyPromptCaching<T extends Record<string, unknown>>(messages: T[], baseModel: string): T[] {
    if (!baseModel.startsWith('anthropic/')) {
      return messages;
    }
    return messages.map(message => {
      if (message.role !== 'system' || typeof message.content !== 'string' || !message.content) {
        return message;
      }
      return {
        ...message,
        content: [{ type: 'text', text: message.content, cache_control: { type: 'ephemeral' } }]
      };
    });
  }

  private async fetchAndNotifyUsage(
    generationId: string,
    model: string,
    onUsageAvailable: (usage: TokenUsage, cost?: CostDetails) => void
  ): Promise<void> {
    const stats = await this.fetchGenerationStats(generationId);

    if (!stats) {
      return;
    }

    const usage: TokenUsage = {
      promptTokens: stats.promptTokens,
      completionTokens: stats.completionTokens,
      totalTokens: stats.totalTokens
    };
    if (stats.cachedTokens) {
      usage.cacheReadTokens = stats.cachedTokens;
      usage.cachedTokens = stats.cachedTokens;
    }
    if (stats.reasoningTokens) {
      usage.reasoningTokens = stats.reasoningTokens;
    }
    // The provider's own price wins; LLMCostCalculator honours providerCost.
    if (stats.totalCost !== undefined) {
      usage.providerCost = { totalCost: stats.totalCost, currency: stats.currency || 'USD' };
    }

    const cost = await this.calculateCost(usage, model) ?? undefined;

    // Notify via callback
    onUsageAvailable(usage, cost);
  }

  /**
   * Fetch generation statistics from OpenRouter using generation ID with exponential backoff
   * This is the proper way to get token usage and cost for streaming requests
   */
  private async fetchGenerationStats(generationId: string): Promise<{
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
    cachedTokens?: number;
    reasoningTokens?: number;
    totalCost?: number;
    currency?: string;
  } | null> {
    // OpenRouter stats can lag ~3-6s; extend retries to reduce 404 noise
    const maxRetries = 12;
    const baseDelay = 900; // Start near 1s
    const incrementDelay = 500; // Grow more aggressively
    for (let attempt = 0; attempt < maxRetries; attempt++) {
      try {
        // Linear backoff: 800ms, 1000ms, 1200ms, 1400ms, 1600ms
        if (attempt > 0) {
          const delay = baseDelay + (incrementDelay * attempt);
          await new Promise(resolve => window.setTimeout(resolve, delay));
        }

        const response = await this.request<OpenRouterResponse>({
          url: `${this.baseUrl}/generation?id=${generationId}`,
          operation: 'fetch generation stats',
          method: 'GET',
          headers: {
            'Authorization': `Bearer ${this.apiKey}`,
            'HTTP-Referer': this.httpReferer,
            'X-Title': this.xTitle
          },
          timeoutMs: 30_000
        });

        if (response.status === 404) {
          // Stats not ready yet, retry
          continue;
        }

        if (!response.ok) {
          return null;
        }

        const data = response.json;
        if (!data?.data) {
          return null;
        }

        // Extract token counts from response
        // OpenRouter returns: tokens_prompt, tokens_completion, native_tokens_prompt, native_tokens_completion
        const promptTokens = data.data.native_tokens_prompt || data.data.tokens_prompt || 0;
        const completionTokens = data.data.native_tokens_completion || data.data.tokens_completion || 0;
        const cachedTokens = data.data.native_tokens_cached || undefined;
        const reasoningTokens = data.data.native_tokens_reasoning || undefined;
        const totalCost = data.data.total_cost ?? undefined;
        const currency = 'USD';

        if (promptTokens > 0 || completionTokens > 0) {
          return {
            promptTokens,
            completionTokens,
            totalTokens: promptTokens + completionTokens,
            cachedTokens,
            reasoningTokens,
            totalCost,
            currency
          };
        }

        // Data returned but no tokens - might not be ready yet
      } catch {
        if (attempt === maxRetries - 1) {
          return null;
        }
      }
    }

    return null;
  }

  /**
   * List available models
   */
  listModels(): Promise<ModelInfo[]> {
    try {
      // Use centralized model registry
      const openrouterModels = ModelRegistry.getProviderModels('openrouter');
      return Promise.resolve(openrouterModels.map(model => ModelRegistry.toModelInfo(model)));
    } catch (error) {
      this.handleError(error, 'listing models');
      return Promise.resolve([]);
    }
  }

  /**
   * Get provider capabilities
   */
  getCapabilities(): ProviderCapabilities {
    const baseCapabilities = {
      supportsStreaming: true,
      streamingMode: 'streaming' as const,
      supportsJSON: true,
      supportsImages: true,
      supportsFunctions: true,
      supportsThinking: false,
      maxContextWindow: 2000000, // Varies by model
      supportedFeatures: [
        'streaming',
        'json_mode',
        'function_calling',
        'image_input',
        '400+ models'
      ]
    };

    return baseCapabilities;
  }

  /**
   * Execute detected tool calls from streaming and get AI response
   * Used for post-stream tool execution - implements pingpong pattern
   */
  private async executeDetectedToolCalls(detectedToolCalls: ToolCall[], model: string, prompt: string, options?: GenerateOptions): Promise<LLMResponse> {

    try {
      // Convert to MCP format
      const mcpToolCalls: ToolCall[] = detectedToolCalls.map((tc) => ({
        id: tc.id,
        type: 'function',
        function: {
          name: tc.function?.name || tc.name || 'function_call',
          arguments: tc.function?.arguments || JSON.stringify(tc.parameters || {})
        }
      }));

      // Execute tool calls directly using MCPToolExecution
      // Note: This path is deprecated - tool execution now happens in StreamingOrchestrator
      // Passing null will return error results for all tools
      const toolResults = await MCPToolExecution.executeToolCalls(
        null, // No toolExecutor available in adapter context
        mcpToolCalls,
        'openrouter',
        options?.onToolEvent
      );


      // Now do the "pingpong" - send the conversation with tool results back to the LLM
      const messages: Array<Record<string, unknown>> = this.buildMessages(prompt, options?.systemPrompt);

      // Build assistant message with reasoning preserved using centralized utility
      const assistantMessage = ReasoningPreserver.buildAssistantMessageWithReasoning(
        detectedToolCalls as unknown as Array<Record<string, unknown>>,
        '' // Empty content since this was a tool call
      );

      messages.push(assistantMessage);

      // Add tool result messages
      const toolMessages = MCPToolExecution.buildToolMessages(toolResults, 'openrouter');
      messages.push(...toolMessages);


      // Make API call to get AI's response to the tool results
      const requestBody = {
        model,
        messages,
        temperature: options?.temperature,
        max_tokens: options?.maxTokens,
        top_p: options?.topP,
        frequency_penalty: options?.frequencyPenalty,
        presence_penalty: options?.presencePenalty,
        response_format: options?.jsonMode ? { type: 'json_object' } : undefined,
        stop: options?.stopSequences,
        usage: { include: true } // Enable token usage and cost tracking
      };
      
      const response = await this.request<OpenRouterResponse>({
        url: `${this.baseUrl}/chat/completions`,
        operation: 'post-stream tool execution',
        method: 'POST',
        headers: {
          ...this.buildHeaders(),
          'Authorization': `Bearer ${this.apiKey}`,
          'HTTP-Referer': this.httpReferer,
          'X-Title': this.xTitle
        },
        body: JSON.stringify(requestBody),
        timeoutMs: 60_000
      });

      this.assertOk(response, `OpenRouter tool execution failed: HTTP ${response.status}`);

      const rawData: unknown = response.json;
      const data = toOpenRouterResponse(rawData);
      if (!data?.choices?.length) {
        throw new Error('OpenRouter tool execution returned an empty response');
      }
      const choice = data.choices[0];
      const finalContent = choice?.message?.content || 'No response from AI after tool execution';
      const usage = this.extractUsage(data);


      // Combine original tool calls with their execution results
      const completeToolCalls: ToolCall[] = detectedToolCalls.map(originalCall => {
        const result = toolResults.find(r => r.id === originalCall.id);
        return {
          id: originalCall.id,
          type: 'function',
          name: originalCall.function?.name || originalCall.name || 'function_call',
          function: {
            name: originalCall.function?.name || originalCall.name || 'function_call',
            arguments: originalCall.function?.arguments || '{}'
          },
          parameters: parseToolArguments(originalCall.function?.arguments),
          result: result?.result,
          success: result?.success || false,
          error: result?.error,
          executionTime: result?.executionTime
        };
      });

      // Return LLMResponse with AI's natural language response to tool results
      return this.buildLLMResponse(
        finalContent,
        model,
        usage,
        { toolMetadata: MCPToolExecution.buildToolMetadata(toolResults) },
        (choice?.finish_reason === 'stop' ||
          choice?.finish_reason === 'length' ||
          choice?.finish_reason === 'tool_calls' ||
          choice?.finish_reason === 'content_filter')
          ? choice.finish_reason
          : 'stop',
        completeToolCalls
      );

    } catch (error) {
      console.error('OpenRouter adapter post-stream tool execution failed:', error);
      this.handleError(error, 'post-stream tool execution');
    }
  }

  /**
   * Extract search results from OpenRouter response annotations
   */
  private extractOpenRouterSources(response: OpenRouterResponse): SearchResult[] {
    try {
      const annotations = response.choices?.flatMap(choice => [
        ...(choice.message?.annotations || []),
        ...(choice.delta?.annotations || [])
      ]) || [];
      const sources = annotations
        .filter((ann): ann is OpenRouterAnnotation & { type: 'url_citation'; url_citation: NonNullable<OpenRouterAnnotation['url_citation']> } => ann.type === 'url_citation')
        .map((ann) => {
          const citation = ann.url_citation;
          return WebSearchUtils.validateSearchResult({
            title: citation?.title || citation?.text || 'Unknown Source',
            url: citation?.url,
            date: citation?.date || citation?.timestamp
          });
        })
        .filter((result: SearchResult | null): result is SearchResult => result !== null);

      return sources;
    } catch {
      return [];
    }
  }

  private buildRequestTools(options?: GenerateOptions): Array<OpenRouterTool | { type: 'openrouter:web_search' }> | undefined {
    const tools: Array<OpenRouterTool | { type: 'openrouter:web_search' }> = options?.tools
      ? this.convertTools(options.tools)
      : [];
    if (options?.webSearch) tools.push({ type: 'openrouter:web_search' });
    return tools.length > 0 ? tools : undefined;
  }

  /**
   * Get model pricing
   */
  getModelPricing(modelId: string): Promise<ModelPricing | null> {
    return Promise.resolve(getRegistryModelPricing('openrouter', modelId));
  }

  private convertTools(tools: Tool[]): OpenRouterTool[] {
    return tools.flatMap(tool => {
      if (tool.type !== 'function' || !tool.function) {
        return [];
      }

      const toolDef = tool.function;
      return [{
        type: 'function',
        function: {
          name: toolDef.name,
          description: toolDef.description,
          parameters: toolDef.parameters
        }
      }];
    });
  }

  private toOptionalString(value: unknown): string | undefined {
    return typeof value === 'string' ? value : undefined;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function toOpenRouterResponse(value: unknown): OpenRouterResponse {
  if (!isRecord(value)) {
    return {};
  }

  return value;
}

function parseToolArguments(value: unknown): Record<string, unknown> {
  if (typeof value !== 'string' || value.trim() === '') {
    return {};
  }

  try {
    const parsed: unknown = JSON.parse(value);
    return isRecord(parsed) ? parsed : {};
  } catch {
    return {};
  }
}
