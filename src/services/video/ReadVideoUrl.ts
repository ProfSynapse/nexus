import { isDesktop } from '../../utils/platform';
import { desktopRequire } from '../../utils/desktopRequire';

import { isPublicVideoAddress, parsePublicVideoUrl, resolvePublicVideoUrl, type PublicVideoEndpoint } from './PublicVideoUrl';
export { isPublicVideoAddress } from './PublicVideoUrl';

/**
 * A source URL must be measured before payment. requestUrl buffers arbitrarily
 * large responses and follows redirects, so it cannot enforce this boundary.
 * Desktop HTTPS stream pins a checked DNS address, rejects redirects and aborts
 * before reading beyond maxBytes. No auth header, vault content, or upload.
 */
export async function readVideoUrl(url: string, maxBytes: number, approved?: PublicVideoEndpoint): Promise<ArrayBuffer> {
  if (!isDesktop()) throw new Error('Measuring caller-supplied video URLs requires desktop. On mobile choose a model accepting sourceVideoPath (vault bytes).');
  const https = desktopRequire<typeof import('node:https')>('node:https');
  const parsed = parsePublicVideoUrl(url);
  const endpoint = approved ?? await resolvePublicVideoUrl(url);
  if (endpoint.host !== parsed.hostname.replace(/\.$/, '') || endpoint.port !== Number(parsed.port || 443) || !isPublicVideoAddress(endpoint.address)) throw new Error('Public source address validation mismatch.');
  const address = endpoint.address;
  return new Promise((resolve, reject) => {
    const req = https.get(url, {
      // Match the single checked address returned by lookup. This also disables
      // Node's dual-stack lookup mode, whose callback expects an address array.
      family: 4,
      // Literal checked address prevents DNS rebinding between validation and GET.
      lookup: (_hostname, _options, callback) => callback(null, address, 4),
      headers: { Accept: 'video/mp4' },
    }, res => {
      if (res.statusCode !== 200) {
        res.destroy(); reject(new Error('Source URL must return 200 directly; redirects are refused.')); return;
      }
      const declared = Number(res.headers['content-length']);
      if (Number.isFinite(declared) && declared > maxBytes) {
        res.destroy(); reject(new Error(`Source exceeds Nexus download limit of ${maxBytes} bytes.`)); return;
      }
      const chunks: Uint8Array[] = [];
      let size = 0;
      res.on('data', (chunk: Uint8Array) => {
        size += chunk.byteLength;
        if (size > maxBytes) { res.destroy(new Error(`Source exceeds Nexus download limit of ${maxBytes} bytes.`)); return; }
        chunks.push(chunk);
      });
      res.on('error', reject);
      res.on('end', () => {
        const bytes = new Uint8Array(size);
        let at = 0;
        for (const chunk of chunks) { bytes.set(chunk, at); at += chunk.byteLength; }
        resolve(bytes.buffer);
      });
    });
    const timer = window.setTimeout(() => req.destroy(new Error('Source URL read timed out after 60 seconds.')), 60_000);
    req.once('close', () => window.clearTimeout(timer));
    req.on('error', () => reject(new Error('Source URL read failed after public-address pinning. The source path is redacted.')));
  });
}
