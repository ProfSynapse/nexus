jest.mock('obsidian', () => ({ Notice: jest.fn() }));

import { Notice, type App } from 'obsidian';
import { cachePersistenceFailed, cachePersistenceStatus, cachePersistenceSucceeded } from '../../src/database/storage/CachePersistenceHealth';
import { ResourceReadStrategy } from '../../src/handlers/strategies/ResourceReadStrategy';
import type { IRequestHandlerDependencies } from '../../src/handlers/interfaces/IRequestHandlerServices';

test('one notice per failure episode, with independent health for each vault', () => {
  const vault = {} as App;
  const otherVault = {} as App;
  expect(cachePersistenceStatus(vault)).toBe('unknown');
  cachePersistenceFailed(vault);
  cachePersistenceFailed(vault);
  expect(Notice).toHaveBeenCalledTimes(1);
  expect(cachePersistenceStatus(vault)).toBe('failed');
  expect(cachePersistenceStatus(otherVault)).toBe('unknown');
  cachePersistenceSucceeded(vault);
  expect(cachePersistenceStatus(vault)).toBe('ok');
  cachePersistenceFailed(vault);
  expect(Notice).toHaveBeenCalledTimes(2);
});

test('doctor can read a failed cache status through the MCP resource', async () => {
  const app = {} as App;
  const strategy = new ResourceReadStrategy({} as IRequestHandlerDependencies, app);
  cachePersistenceFailed(app);
  const reply = await strategy.handle({ method: 'resources/read', params: { uri: 'nexus://cache-health' } });
  expect(JSON.parse(reply.contents[0].text)).toEqual({ persistence: 'failed' });
});
