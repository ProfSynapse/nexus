import { arrayBufferToBase64, normalizePath, type Vault } from 'obsidian';
import type { BaseAdapter } from '../adapters/BaseAdapter';
import { ModelRegistry } from '../adapters/ModelRegistry';

const audioFormats = new Map([
  ['mp3', 'audio/mpeg'], ['wav', 'audio/wav'], ['m4a', 'audio/mp4'],
  ['ogg', 'audio/ogg'], ['webm', 'audio/webm']
]);
const MiB = 1024 * 1024;

export type MediaInput =
  | { kind: 'audio'; format: string; mime: string; data: string }
  | { kind: 'video'; fileId: string; dispose: () => Promise<void> };

function extension(path: string): string {
  return path.slice(path.lastIndexOf('.') + 1).toLowerCase();
}

export function isSupportedMediaPath(path: string): boolean {
  return extension(path) === 'mp4' || audioFormats.has(extension(path));
}

export function isMediaPath(path: string): boolean {
  return /\.(mp4|mov|mkv|avi|webm|mp3|wav|ogg|m4a|flac|aac|opus|pcm)$/i.test(path);
}

/** Only explicit embeds in the outgoing chat message are attachments. */
export function mediaEmbeds(message: string): string[] {
  const paths = new Set<string>();
  const prose = message.replace(/`{3}[\s\S]*?(?:`{3}|$)|`[^`\n]*`/g, '');
  for (const match of prose.matchAll(/(?<!\\)!\[\[([^\]|#\n]+)(?:[|#][^\]\n]*)?\]\]/g)) {
    if (isMediaPath(match[1])) paths.add(match[1]);
  }
  return [...paths];
}

/** Media lives only for this turn, including tool continuations. Never save bytes or remote IDs in chat. */
export async function prepareMedia(
  vault: Vault | undefined, adapter: BaseAdapter, provider: string, model: string,
  paths: string[], signal?: AbortSignal
): Promise<MediaInput[]> {
  if (!vault) throw new Error('A vault is required for audio and video input.');
  if (adapter.name !== provider) throw new Error('Connect the selected provider before sending media.');
  const capabilities = ModelRegistry.findModel(provider, model)?.capabilities;
  let totalBytes = 0;
  let audioBytes = 0;
  const files = [...new Set(paths)].map(path => {
    if (/^(?:[\\/]|[a-z]+:)|(?:^|[\\/])\.\.(?:[\\/]|$)/i.test(path)) {
      throw new Error('Media must use a vault-relative path.');
    }
    const format = extension(path);
    const mime = audioFormats.get(format);
    if (format === 'mp4') {
      if (!capabilities?.supportsVideoInput || !adapter.uploadVideo) {
        throw new Error('MP4 analysis requires GPT-6.3 Astra with the direct OpenAI API.');
      }
    } else {
      if (!mime) throw new Error('Use MP3, WAV, M4A, OGG, audio WebM or MP4 video.');
      if (!capabilities?.supportsAudioInput) {
        throw new Error('Audio analysis requires GPT-6.3 Astra on OpenAI, ChatGPT or OpenRouter.');
      }
    }
    const file = vault.getFileByPath(normalizePath(path));
    if (!file) throw new Error(`Media file not found. Use its full vault path: ${path}`);
    totalBytes += file.stat.size;
    if (mime) audioBytes += 4 * Math.ceil(file.stat.size / 3) + `data:${mime};base64,`.length;
    return { file, format, mime };
  });
  // Bound whole-buffer reads on mobile as well as the inline Responses payload.
  if (totalBytes > 100 * MiB) throw new Error('Attach up to 100 MiB of media per turn.');
  if (audioBytes > 50 * MiB) throw new Error('Inline audio exceeds 50 MiB after encoding. Use a shorter clip.');
  const inputs: MediaInput[] = [];
  try {
    for (const { file, format, mime } of files) {
      signal?.throwIfAborted();
      const bytes = await vault.readBinary(file);
      signal?.throwIfAborted();
      if (!bytes.byteLength || bytes.byteLength !== file.stat.size) {
        throw new Error(`Empty or changed media file: ${file.path}`);
      }
      if (mime) {
        inputs.push({ kind: 'audio', format, mime, data: arrayBufferToBase64(bytes) });
      } else if (adapter.uploadVideo) {
        inputs.push(await adapter.uploadVideo(bytes, signal));
      }
    }
    return inputs;
  } catch (error) {
    await disposeMedia(inputs);
    throw error;
  }
}

export async function disposeMedia(inputs?: MediaInput[]): Promise<void> {
  for (const input of inputs ?? []) {
    if (input.kind === 'video') await input.dispose();
  }
}
