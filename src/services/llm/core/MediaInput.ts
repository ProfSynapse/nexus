import { arrayBufferToBase64, normalizePath, type Vault } from 'obsidian';
import type { BaseAdapter } from '../adapters/BaseAdapter';
import type { Tool } from '../adapters/types';
import { ModelRegistry } from '../adapters/ModelRegistry';

const audioFormats = new Map([
  ['mp3', 'audio/mpeg'], ['wav', 'audio/wav'], ['m4a', 'audio/mp4'],
  ['ogg', 'audio/ogg'], ['webm', 'audio/webm']
]);
const googleAudioFormats = new Map([...audioFormats, ['m4a', 'audio/m4a'], ['flac', 'audio/flac'],
  ['aac', 'audio/aac'], ['opus', 'audio/opus']]);
const MiB = 1024 * 1024;

export type MediaInput =
  | { kind: 'audio'; format: string; mime: string; data: string }
  | { kind: 'inlineVideo'; mime: 'video/mp4'; data: string }
  | { kind: 'video'; fileId: string; dispose: () => Promise<void> };

function extension(path: string): string {
  return path.slice(path.lastIndexOf('.') + 1).toLowerCase();
}

export function isSupportedMediaPath(path: string): boolean {
  return extension(path) === 'mp4' || googleAudioFormats.has(extension(path));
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

/** Describe the command only to models that can receive the attachment. */
export function withRecordingGuidance(tools: Tool[], video: boolean): Tool[] {
  const formats = video ? 'audio or MP4 video' : 'audio only';
  const guidance = ' For user-requested recording analysis (' + formats + '), use storage list to locate the file if needed, then use prompt attach-media "Recordings/example.mp3" with the exact vault path. Ask if ambiguous. The user approves sharing. Inspect the attachment directly. Do not retry a declined attachment.';
  return tools.map(tool => tool.function?.name === 'useTools'
    ? { ...tool, function: { ...tool.function, description: tool.function.description + guidance } }
    : tool);
}

export interface MediaBudget {
  paths: Set<string>;
  declined: Set<string>;
  totalBytes: number;
  inlineBytes: number;
}

/** Media lives only for this turn, including tool continuations. Never save bytes or remote IDs in chat. */
export async function prepareMedia(
  vault: Vault | undefined, adapter: BaseAdapter, provider: string, model: string,
  paths: string[], signal?: AbortSignal, budget?: MediaBudget, confirm?: () => Promise<boolean>
): Promise<MediaInput[]> {
  if (!vault) throw new Error('A vault is required for audio and video input.');
  if (adapter.name !== provider) throw new Error('Connect the selected provider before sending media.');
  const capabilities = ModelRegistry.findModel(provider, model)?.capabilities;
  let totalBytes = budget?.totalBytes ?? 0;
  let inlineBytes = budget?.inlineBytes ?? 0;
  const unique = new Set(budget?.paths);
  const files = paths.flatMap(path => {
    if (/^(?:[\\/]|[a-z]+:)|(?:^|[\\/])\.\.(?:[\\/]|$)/i.test(path)) {
      throw new Error('Media must use a vault-relative path.');
    }
    const normalized = normalizePath(path);
    if (budget?.declined.has(normalized)) throw new Error('Recording declined. Do not retry.');
    if (unique.has(normalized)) return [];
    unique.add(normalized);
    const format = extension(normalized);
    const mime = (provider === 'google' ? googleAudioFormats : audioFormats).get(format);
    if (format === 'mp4') {
      if (!capabilities?.supportsVideoInput || (provider !== 'google' && !adapter.uploadVideo)) {
        throw new Error('MP4 analysis requires a supported Gemini model on Google or GPT-6.3 Astra with the direct OpenAI API.');
      }
    } else {
      if (!mime) throw new Error('Use MP3, WAV, M4A, OGG, audio WebM or MP4 video. Google also accepts FLAC, AAC and Opus.');
      if (!capabilities?.supportsAudioInput) {
        throw new Error('Audio analysis requires a supported Gemini model on Google or GPT-6.3 Astra on OpenAI, ChatGPT or OpenRouter.');
      }
    }
    const file = vault.getFileByPath(normalized);
    if (!file) throw new Error(`Media file not found. Use its full vault path: ${path}`);
    totalBytes += file.stat.size;
    if (mime || provider === 'google') inlineBytes += 4 * Math.ceil(file.stat.size / 3) + 32;
    return [{ file, format, mime, size: file.stat.size }];
  });
  // Bound whole-buffer reads on mobile as well as the inline Responses payload.
  if (totalBytes > 100 * MiB) throw new Error('Attach up to 100 MiB of media per turn.');
  if (provider === 'google' && inlineBytes > 95 * MiB) throw new Error('Gemini media exceeds 95 MiB after encoding. Use a shorter clip.');
  if (provider !== 'google' && inlineBytes > 50 * MiB) throw new Error('Inline audio exceeds 50 MiB after encoding. Use a shorter clip.');
  if (!files.length) return [];
  signal?.throwIfAborted();
  if (confirm && !await confirm()) {
    for (const { file } of files) budget?.declined.add(file.path);
    throw new Error('Recording declined. Do not retry or send it another way.');
  }
  const inputs: MediaInput[] = [];
  try {
    for (const { file, format, mime, size } of files) {
      signal?.throwIfAborted();
      if (file.stat.size !== size) throw new Error(`Media changed: ${file.path}`);
      const bytes = await vault.readBinary(file);
      signal?.throwIfAborted();
      if (!bytes.byteLength || bytes.byteLength !== size) {
        throw new Error(`Empty or changed media file: ${file.path}`);
      }
      if (mime) {
        inputs.push({ kind: 'audio', format, mime, data: arrayBufferToBase64(bytes) });
      } else if (provider === 'google') {
        inputs.push({ kind: 'inlineVideo', mime: 'video/mp4', data: arrayBufferToBase64(bytes) });
      } else if (adapter.uploadVideo) {
        inputs.push(await adapter.uploadVideo(bytes, signal));
      }
    }
    if (budget) Object.assign(budget, { paths: unique, totalBytes, inlineBytes });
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
