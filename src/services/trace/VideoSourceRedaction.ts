import { displayVideoUrl, redactVideoUrlError } from '../video/PublicVideoUrl';

/** Redact capture copies only; never mutate execution inputs or retry hashes. */
export function redactVideoSourceCapture(params: unknown, response: unknown): { params: unknown; response: unknown } {
  const sources = new Set<string>();
  const collect = (value: unknown) => {
    if (Array.isArray(value)) { value.forEach(collect); return; }
    if (!value || typeof value !== 'object') return;
    const object = value as Record<string, unknown>;
    for (const [key, item] of Object.entries(object)) {
      if ((key === 'sourceVideoUrl' || key === 'source-video-url') && typeof item === 'string') sources.add(item);
      if (key === 'tool' && typeof item === 'string') {
        const pattern = /--source-video-url(?:=|\s+)(?:"([^"]*)"|'([^']*)'|([^\s;]+))/g;
        for (const match of item.matchAll(pattern)) {
          let url = match[1] ?? match[2] ?? match[3];
          if (url.startsWith('@') && object.values && typeof object.values === 'object') {
            const candidate = (object.values as Record<string, unknown>)[url.slice(1)];
            if (typeof candidate === 'string') url = candidate;
          }
          if (url.startsWith('https://')) sources.add(url);
        }
      }
      collect(item);
    }
  };
  collect(params);
  const copy = (value: unknown): unknown => {
    if (typeof value === 'string') { let text = value; for (const source of sources) text = redactVideoUrlError(text, source); return text; }
    if (Array.isArray(value)) return value.map(copy);
    if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, item]) => {
      if ((key === 'sourceVideoUrl' || key === 'source-video-url') && typeof item === 'string') {
        const d = displayVideoUrl(item); return [key, `https://${d.host}:${d.port}/[redacted]`];
      }
      return [key, copy(item)];
    }));
    return value;
  };
  return { params: copy(params), response: copy(response) };
}
