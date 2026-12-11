import type { MediaInput } from '../../core/MediaInput';
import { buildMultipartFormData } from '../../utils/MultipartFormDataBuilder';
import { ProviderHttpClient } from '../shared/ProviderHttpClient';

// https://developers.openai.com/api/docs/guides/tools-video-understanding
export async function uploadOpenAIVideo(
  apiKey: string, bytes: ArrayBuffer, signal?: AbortSignal
): Promise<Extract<MediaInput, { kind: 'video' }>> {
  const url = 'https://api.openai.com/v1/files';
  const headers = { Authorization: `Bearer ${apiKey}` };
  const { body, contentType } = buildMultipartFormData([
    { name: 'purpose', value: 'user_data' },
    // Expiry bounds retention if the client disappears before cleanup.
    { name: 'expires_after[anchor]', value: 'created_at' },
    { name: 'expires_after[seconds]', value: '3600' },
    { name: 'file', filename: 'video.mp4', contentType: 'video/mp4', value: bytes }
  ]);
  const response = await ProviderHttpClient.requestOk<{ id: string }>({
    provider: 'openai', operation: 'video upload', method: 'POST', url,
    headers: { ...headers, 'Content-Type': contentType }, body, signal, timeoutMs: 180_000
  });
  const fileId = response.json?.id;
  if (!fileId) throw new Error('OpenAI returned no file ID for the video.');
  return {
    kind: 'video', fileId,
    async dispose() {
      try {
        await ProviderHttpClient.requestOk({
          provider: 'openai', operation: 'video cleanup', method: 'DELETE',
          url: `${url}/${encodeURIComponent(fileId)}`, headers, timeoutMs: 10_000
        });
      } catch {
        console.error('Could not delete temporary OpenAI video. The upload expires after one hour.');
      }
    }
  };
}
