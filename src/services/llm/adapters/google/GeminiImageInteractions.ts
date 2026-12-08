/** Interactions image blocks are ordered outputs; output_image is only the last
 * one. Keep every model_output image for raster layer decomposition. */
export interface ImageInteractionResponse {
  steps?: Array<{ type?: string; content?: Array<{ type?: string; mime_type?: string; data?: string }> }>;
  usage?: {
    total_input_tokens?: number;
    total_output_tokens?: number;
    total_thought_tokens?: number;
    output_tokens_by_modality?: Array<{ modality?: string; tokens?: number }>;
  };
}

export function imageInteractionContent(response: ImageInteractionResponse) {
  const parts = (response.steps ?? []).filter(step => step.type === 'model_output')
    .flatMap(step => step.content ?? [])
    .filter(block => block.type === 'image' && block.mime_type?.startsWith('image/') && block.data)
    .map(block => ({ inlineData: { mimeType: block.mime_type!, data: block.data! } }));
  if (!parts.length) throw new Error('Google returned no image outputs');
  const usage = response.usage;
  return {
    candidates: [{ content: { parts } }],
    usageMetadata: usage ? {
      promptTokenCount: usage.total_input_tokens,
      candidatesTokenCount: usage.total_output_tokens,
      thoughtsTokenCount: usage.total_thought_tokens,
      candidatesTokensDetails: usage.output_tokens_by_modality?.map(detail => ({ modality: detail.modality?.toUpperCase(), tokenCount: detail.tokens }))
    } : undefined
  };
}
