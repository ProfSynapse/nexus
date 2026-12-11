import { isDesktop } from '../../utils/platform';
import { desktopRequire } from '../../utils/desktopRequire';

/** Public IPv4 only. Reject IPv6/mapped addresses rather than risk a local fetch. */
export function isPublicVideoAddress(address: string): boolean {
  const parts = address.split('.').map(Number);
  if (parts.length !== 4 || parts.some(n => !Number.isInteger(n) || n < 0 || n > 255)) return false;
  const [a, b] = parts;
  return !(a === 0 || a === 10 || a === 127 || a >= 224 ||
    (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) || (a === 192 && [0, 168].includes(b)) ||
    (a === 198 && [18, 19].includes(b)));
}

/**
 * A source URL must be measured before payment. requestUrl buffers arbitrarily
 * large responses and follows redirects, so it cannot enforce this boundary.
 * Desktop HTTPS stream pins a checked DNS address, rejects redirects and aborts
 * before reading beyond maxBytes. No auth header, vault content, or upload.
 */
export async function readVideoUrl(url: string, maxBytes: number): Promise<ArrayBuffer> {
  if (!isDesktop()) throw new Error('Measuring caller-supplied video URLs requires desktop. On mobile choose a model accepting sourceVideoPath (vault bytes).');
  const dns = desktopRequire<typeof import('node:dns')>('node:dns');
  const https = desktopRequire<typeof import('node:https')>('node:https');
  const parsed = new URL(url);
  const addresses = await dns.promises.lookup(parsed.hostname, { all: true, family: 4 });
  if (!addresses.length || addresses.some(item => !isPublicVideoAddress(item.address))) throw new Error('Source URL resolves to a private or unsupported address. Use a direct public HTTPS MP4 URL.');
  const address = addresses[0].address;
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
    req.on('error', reject);
  });
}
