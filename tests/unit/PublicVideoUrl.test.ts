/** No network: public DNS receives the hostname only; private A records fail closed. */
import { __setRequestUrlMock } from '../mocks/obsidian';
import { resolvePublicVideoUrl, parsePublicVideoUrl, displayVideoUrl } from '../../src/services/video/PublicVideoUrl';
import { redactVideoSourceCapture } from '../../src/services/trace/VideoSourceRedaction';

const source = 'https://sample.tailnet.ts.net:10000/0123456789abcdef0123456789abcdef/clip.mp4?token=secret';
it('accepts Funnel port10000 using public DNS without disclosing the path or query', async () => {
  const wire = jest.fn(async options => { expect(options.url).toBe('https://1.1.1.1/dns-query?name=sample.tailnet.ts.net&type=A'); expect(options.headers).toEqual({ Accept: 'application/dns-json' }); return { status: 200, json: { Status: 0, Answer: [{ type: 1, data: '8.8.8.8' }] } }; });
  __setRequestUrlMock(wire);
  expect(await resolvePublicVideoUrl(source)).toMatchObject({ host: 'sample.tailnet.ts.net', port: 10000, address: '8.8.8.8' }); expect(wire).toHaveBeenCalledTimes(1);
  expect(displayVideoUrl(source)).toEqual({ host: 'sample.tailnet.ts.net', port: 10000, path: '[redacted]', query: '[redacted]' });
});
it.each(['https://100.64.0.1:10000/a','https://100.127.255.254/a','https://127.1/a','https://0x7f000001/a','https://localhost:10000/a','https://host.local/a','https://169.254.169.254/a','https://10.1.2.3/a','https://[::1]/a','https://[::ffff:127.0.0.1]/a'])('refuses private/literal inputs before any DNS request: %s', async url => {
  const wire = jest.fn(); __setRequestUrlMock(wire); expect(() => parsePublicVideoUrl(url)).toThrow(); await expect(resolvePublicVideoUrl(url)).rejects.toThrow(); expect(wire).not.toHaveBeenCalled();
});
it.each(['100.64.0.1','127.0.0.1','10.0.0.2','169.254.169.254','192.168.1.2','203.0.113.1'])('refuses a public DNS answer that points privately/unsupported: %s', async ip => {
  __setRequestUrlMock(async () => ({ status: 200, json: { Status: 0, Answer: [{ type: 1, data: '8.8.8.8' }, { type: 1, data: ip }] } }));
  await expect(resolvePublicVideoUrl(source)).rejects.toThrow('privately');
});
it('fails closed on DNS errors with no system-resolver fallback', async () => {
  __setRequestUrlMock(async () => { throw Error('Unavailable'); }); await expect(resolvePublicVideoUrl(source)).rejects.toThrow('no local/tailnet DNS fallback');
});
it('redacts direct, CLI and value-transport trace copies while preserving execution input', () => {
  for (const params of [{ sourceVideoUrl: source }, { tool: 'prompt generate-video --source-video-url "'+source+'"' }, { tool: 'prompt generate-video --source-video-url @clip', values: { clip: source } }]) {
    const original=JSON.stringify(params); const safe=redactVideoSourceCapture(params,{error:'Provider refused '+source});
    expect(JSON.stringify(safe)).not.toContain('0123456789abcdef'); expect(JSON.stringify(safe)).not.toContain('token=secret'); expect(JSON.stringify(safe)).toContain('sample.tailnet.ts.net:10000'); expect(JSON.stringify(params)).toBe(original);
  }
});
