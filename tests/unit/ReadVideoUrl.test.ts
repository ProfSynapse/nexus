/** No network: checks public-address pinning, redirect refusal and stream limits. */
import { EventEmitter } from 'node:events';
import { desktopRequire } from '../../src/utils/desktopRequire';
import { isPublicVideoAddress, readVideoUrl } from '../../src/services/video/ReadVideoUrl';
import { __setRequestUrlMock } from '../mocks/obsidian';
import { Platform } from '../mocks/obsidian';
jest.mock('../../src/utils/desktopRequire', () => ({ desktopRequire: jest.fn() }));

function wire(address = '8.8.8.8', status = 200, chunks = [new Uint8Array([1, 2, 3])]) {
  const lookup = jest.fn();
  __setRequestUrlMock(async () => ({ status: 200, json: { Status: 0, Answer: [{ type: 1, data: address }] } }));
  const response = Object.assign(new EventEmitter(), { statusCode: status, headers: {}, destroy: jest.fn((error?: Error) => { if (error) response.emit('error', error); }) });
  const request = Object.assign(new EventEmitter(), { destroy: jest.fn((error?: Error) => { if (error) request.emit('error', error); request.emit('close'); }) });
  const get = jest.fn((_url, options, callback) => {
    expect(options.family).toBe(4);
    options.lookup('example.com', {}, (_error: unknown, pinned: string) => expect(pinned).toBe(address));
    queueMicrotask(() => {
      callback(response);
      if (status === 200) { for (const chunk of chunks) response.emit('data', chunk); response.emit('end'); }
      request.emit('close');
    });
    return request;
  });
  jest.mocked(desktopRequire).mockImplementation(() => ({ get }));
  return { lookup, get, response, request };
}

afterEach(() => { jest.resetAllMocks(); Platform.isMobile = false; });
it('pins the checked DNS address and bounds reads with no credentials', async () => {
  const w = wire(); expect(await readVideoUrl('https://example.com/source.mp4?token=provided', 3)).toEqual(new Uint8Array([1, 2, 3]).buffer);
  expect(w.get.mock.calls[0][1].headers).toEqual({ Accept: 'video/mp4' });
});
it.each(['127.0.0.1', '10.1.2.3', '172.16.0.4', '192.168.1.2', '100.64.0.1', '169.254.169.254', '::ffff:127.0.0.1'])('refuses private DNS %s before HTTP', async address => {
  const w = wire(address); expect(isPublicVideoAddress(address)).toBe(false);
  await expect(readVideoUrl('https://example.com/a', 10)).rejects.toThrow('private'); expect(w.get).not.toHaveBeenCalled();
});
it('refuses a redirect instead of following it to another host', async () => {
  const w = wire('8.8.8.8', 302); await expect(readVideoUrl('https://example.com/a', 10)).rejects.toThrow('redirects'); expect(w.get).toHaveBeenCalledTimes(1);
});
it('aborts when streamed bytes exceed the cap even without Content-Length', async () => {
  const w = wire(); await expect(readVideoUrl('https://example.com/a', 2)).rejects.toThrow('limit'); expect(w.response.destroy).toHaveBeenCalled();
});
it('refuses mobile URL measurement without evaluating Node imports', async () => {
  Platform.isMobile = true; await expect(readVideoUrl('https://example.com/a', 2)).rejects.toThrow('desktop'); expect(desktopRequire).not.toHaveBeenCalled();
});

it('pins public DNS for a Funnel hostname despite local split DNS and preserves port10000', async () => {
  const w = wire('8.8.8.8');
  await readVideoUrl('https://sample.tailnet.ts.net:10000/private-path/clip.mp4', 3);
  expect(w.lookup).not.toHaveBeenCalled(); expect(w.get.mock.calls[0][0]).toContain(':10000/');
});
