import type { QueryParams } from '../repositories/base/BaseRepository';

export const UNSUPPORTED_FILE_CACHE = 'This runtime lacks the APIs required for the desktop file cache.';

export type DesktopCacheRequest =
  | { op: 'open'; wasm: ArrayBuffer; key: string }
  | { op: 'exec' | 'query' | 'queryOne' | 'run'; sql: string; params?: QueryParams }
  | { op: 'size' | 'close' };

export interface OpenedDesktopCache {
  size: number;
  needsRebuild: boolean;
}
