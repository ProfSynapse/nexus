import { Notice, type App } from 'obsidian';

export const CACHE_HEALTH_URI = 'nexus://cache-health';
type Status = 'unknown' | 'ok' | 'failed';
const status = new WeakMap<App, Status>();

export function cachePersistenceFailed(app: App): void {
  if (status.get(app) === 'failed') return;
  status.set(app, 'failed');
  new Notice('Nexus could not persist the local SQLite cache. Check available disk space and run the CLI doctor command for this vault.', 12000);
}

export function cachePersistenceSucceeded(app: App): void {
  status.set(app, 'ok');
}

export function cachePersistenceStatus(app: App): Status {
  return status.get(app) ?? 'unknown';
}
