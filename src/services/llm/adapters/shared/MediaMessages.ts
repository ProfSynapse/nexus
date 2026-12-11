import type { MediaInput } from '../../core/MediaInput';

/** Rebuild only the latest user item. Stateless retries replay this same turn. */
export function withMedia(
  items: Record<string, unknown>[], media?: MediaInput[], protocol: 'responses' | 'chat' = 'responses'
): Record<string, unknown>[] {
  if (!media?.length) return items;
  let index = items.length - 1;
  while (index >= 0 && items[index].role !== 'user') index--;
  const user = items[index];
  if (typeof user?.content !== 'string') throw new Error('Media requires a user message.');
  const parts = media.map(input => {
    if (input.kind === 'video') {
      return { type: 'input_video_reference', execution: 'server', file_id: input.fileId };
    }
    if (input.kind === 'inlineVideo') throw new Error('Inline video requires Google.');
    return protocol === 'chat'
      ? { type: 'input_audio', input_audio: { data: input.data, format: input.format } }
      : { type: 'input_audio', audio_url: `data:${input.mime};base64,${input.data}` };
  });
  const text = { type: protocol === 'chat' ? 'text' : 'input_text', text: user.content };
  const result = items.slice();
  result[index] = { ...user, content: [...parts, text] };
  return result;
}
