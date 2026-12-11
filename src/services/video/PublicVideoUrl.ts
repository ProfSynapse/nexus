import { requestUrl } from 'obsidian';

export const PUBLIC_VIDEO_DNS = 'https://1.1.1.1/dns-query';
export interface PublicVideoEndpoint { host: string; port: number; address: string; checkedAt: string; resolver: string }

/** Conservative IPv4-only egress. Includes CGNAT/tailnet and reserved ranges. */
export function isPublicVideoAddress(address: string): boolean {
  if (!/^\d+\.\d+\.\d+\.\d+$/.test(address)) return false;
  const p = address.split('.').map(Number);
  if (p.some(n => !Number.isInteger(n) || n < 0 || n > 255)) return false;
  const [a,b,c] = p;
  return !(a === 0 || a === 10 || a === 127 || a >= 224 ||
    a === 100 && b >= 64 && b <= 127 || a === 169 && b === 254 ||
    a === 172 && b >= 16 && b <= 31 || a === 192 && (b === 168 || b === 0 || b === 88 && c === 99) ||
    a === 198 && (b === 18 || b === 19 || b === 51 && c === 100) || a === 203 && b === 0 && c === 113);
}

export function parsePublicVideoUrl(value: string): URL {
  let url: URL;
  try { url = new URL(value); } catch { throw new Error('sourceVideoUrl must be a public HTTPS URL.'); }
  const host = url.hostname.toLowerCase().replace(/\.$/, '');
  if (url.protocol !== 'https:' || url.username || url.password || url.hash || !host.includes('.') ||
      host === 'localhost' || /\.(localhost|local|internal|home|lan)$/.test(host) || host.includes(':') ||
      /^\d+\.\d+\.\d+\.\d+$/.test(host) && !isPublicVideoAddress(host)) {
    throw new Error('sourceVideoUrl must be public HTTPS, without credentials, fragments, private, loopback, link-local or tailnet addresses.');
  }
  return url;
}

/** Fixed public resolver IP avoids local split DNS for both the source and resolver.
 * Cloudflare DNS JSON, read 2026-12-11. Only hostname is disclosed: no source
 * path/query/port, prompt, key, cookie or vault content. No local-DNS fallback.
 */
export async function resolvePublicVideoUrl(value: string): Promise<PublicVideoEndpoint> {
  const url = parsePublicVideoUrl(value), host = url.hostname.replace(/\.$/, '');
  if (/^\d+\.\d+\.\d+\.\d+$/.test(host)) return { host, port: Number(url.port || 443), address: host, checkedAt: new Date().toISOString(), resolver: 'public literal (no DNS)' };
  let json: unknown;
  try {
    const response = await requestUrl({ url: PUBLIC_VIDEO_DNS + '?name=' + encodeURIComponent(host) + '&type=A', method: 'GET', headers: { Accept: 'application/dns-json' } });
    if (response.status !== 200) throw new Error('DNS status');
    json = response.json;
  } catch { throw new Error('Public DNS lookup failed. No source URL was fetched; no local/tailnet DNS fallback is used.'); }
  if (!json || typeof json !== 'object' || !('Status' in json) || json.Status !== 0 || !('Answer' in json) || !Array.isArray(json.Answer)) throw new Error('Public DNS did not return usable source addresses.');
  const addresses: string[] = [];
  for (const item of json.Answer as unknown[]) {
    if (item && typeof item === 'object' && 'type' in item && item.type === 1 && 'data' in item && typeof item.data === 'string') addresses.push(item.data);
  }
  if (!addresses.length || addresses.some(a => !isPublicVideoAddress(a))) throw new Error('Source hostname resolves privately or to unsupported addresses in public DNS. No source URL was fetched.');
  return { host, port: Number(url.port || 443), address: addresses[0], checkedAt: new Date().toISOString(), resolver: PUBLIC_VIDEO_DNS };
}

export function displayVideoUrl(value: string): { host: string; port: number; path: string; query: string } {
  try { const u = new URL(value); return { host: u.hostname, port: Number(u.port || 443), path: '[redacted]', query: '[redacted]' }; }
  catch { return { host: '[invalid URL]', port: 0, path: '[redacted]', query: '[redacted]' }; }
}

export function redactVideoUrlError(message: string, source?: string): string {
  let result = message.replace(/https:\/\/[^\s"'<>)]*/g, value => { const d=displayVideoUrl(value); return `https://${d.host}:${d.port}/[redacted]`; });
  result = result.replace(/\/[a-f0-9]{32}\/[^\s"'<>)]*/gi, '/[redacted]');
  if (!source) return result;
  const u = displayVideoUrl(source); result = result.split(source).join(`https://${u.host}:${u.port}/[redacted]`);
  try { const p = new URL(source); if (p.pathname.length > 4) result = result.split(p.pathname).join('/[redacted]'); if (p.search.length > 1) result = result.split(p.search).join('?[redacted]'); } catch { /* invalid values must not be echoed */ }
  return result;
}
