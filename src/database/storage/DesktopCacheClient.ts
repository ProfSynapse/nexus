import { UNSUPPORTED_FILE_CACHE, type DesktopCacheRequest } from './DesktopCacheProtocol';

// esbuild embeds the worker in main.js, the only JS asset Obsidian installs.
declare const NEXUS_SQLITE_WORKER_GZIP: string;

export class DesktopCacheClient {
  private nextId = 0;
  private pending = new Map<number, { resolve(value: unknown): void; reject(error: Error): void }>();
  private failure?: Error;

  static async create(onFailure: () => void): Promise<DesktopCacheClient> {
    if (typeof Worker === 'undefined' || typeof DecompressionStream === 'undefined' || !navigator.storage?.getDirectory) {
      throw new Error(UNSUPPORTED_FILE_CACHE);
    }
    const bytes = Uint8Array.from(atob(NEXUS_SQLITE_WORKER_GZIP), c => c.charCodeAt(0));
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
    const url = URL.createObjectURL(new Blob([await new Response(stream).arrayBuffer()], { type: 'text/javascript' }));
    try {
      return new DesktopCacheClient(new Worker(url), onFailure);
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  private constructor(private worker: Worker, onFailure: () => void) {
    worker.onmessage = (event: MessageEvent<{ id: number; value?: unknown; error?: string; code?: number }>) => {
      const reply = event.data;
      const caller = this.pending.get(reply.id);
      this.pending.delete(reply.id);
      if (reply.error !== undefined) caller?.reject(Object.assign(new Error(reply.error), { resultCode: reply.code }));
      else caller?.resolve(reply.value);
    };
    const fail = (reason: string) => {
      onFailure();
      this.terminate(new Error(reason));
    };
    worker.onerror = event => fail(event.message || 'SQLite worker failed');
    worker.onmessageerror = () => fail('Unreadable SQLite worker reply');
  }

  call<T>(request: DesktopCacheRequest): Promise<T> {
    if (this.failure) return Promise.reject(this.failure);
    const id = ++this.nextId;
    return new Promise<T>((resolve, reject) => {
      this.pending.set(id, { resolve: value => resolve(value as T), reject });
      try {
        this.worker.postMessage({ id, request });
      } catch (error) {
        this.pending.delete(id);
        reject(error instanceof Error ? error : new Error(String(error)));
      }
    });
  }

  terminate(error = new Error('SQLite worker closed')): void {
    this.failure = error;
    this.worker.terminate();
    for (const caller of this.pending.values()) caller.reject(error);
    this.pending.clear();
  }
}
