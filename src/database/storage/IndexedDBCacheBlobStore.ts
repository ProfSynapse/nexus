import type { CacheBlobMetadata, CacheBlobStore } from './CacheBlobStore';

interface IndexedDBCacheBlobStoreOptions {
  /** Stable per-vault, per-plugin-install key for the blob entry. */
  idbKey: string;
  /** Optional override for tests; defaults to the main window's indexedDB. */
  factory?: IDBFactory;
}

interface CacheBlobRecord {
  blob?: ArrayBuffer;
  backend?: 'opfs' | 'reset';
  size: number;
  mtime: number;
}

/**
 * Desktop legacy SQLite images and the marker for migrated OPFS files. Lives in the Electron renderer's
 * storage area, NOT in any vault folder a third-party sync client (GDrive,
 * iCloud, Dropbox) follows. Structurally cloud-sync-immune.
 *
 * Schema: db `nexus-cache-blob-store` v1 / store `cache-blobs`, out-of-line
 * string keys for legacy images. A compound [idbKey, "file"] key holds the
 * OPFS marker so a late legacy writer cannot supersede a migrated database.
 * Future schemas bump version + add migration in onupgradeneeded.
 */
export class IndexedDBCacheBlobStore implements CacheBlobStore {
  private static readonly DB_NAME = 'nexus-cache-blob-store';
  private static readonly STORE_NAME = 'cache-blobs';
  private static readonly DB_VERSION = 1;

  readonly idbKey: string;
  private readonly factory: IDBFactory;
  private dbPromise: Promise<IDBDatabase> | null = null;
  private currentDb: IDBDatabase | null = null;
  private connectionGeneration = 0;
  private persistRequested = false;

  constructor(opts: IndexedDBCacheBlobStoreOptions) {
    this.idbKey = opts.idbKey;
    // The main window's factory, never activeWindow's. This store lives as
    // long as the plugin, and a factory taken from whichever window had focus
    // at load (a popout, or the Settings window since Obsidian 1.14) stops
    // working when that window closes: open() then returns null and every
    // cache save throws. Same origin, so it is the same database either way.
    const fallback = typeof window === 'undefined' ? self.indexedDB : window.indexedDB;
    const factory = Object.prototype.hasOwnProperty.call(opts, 'factory') ? opts.factory : fallback;
    if (!factory) {
      throw new Error('[IndexedDBCacheBlobStore] indexedDB is not available in this environment');
    }
    this.factory = factory;
  }

  async readRecord(purpose: 'read' | 'metadata' = 'read'): Promise<CacheBlobRecord | null> {
    const tx = await this.startTransaction('readonly');
    return new Promise<CacheBlobRecord | null>((resolve, reject) => {
      tx.onabort = () => reject(tx.error ?? new Error(`IDB ${purpose} transaction aborted`));
      tx.onerror = () => reject(tx.error ?? new Error(`IDB ${purpose} transaction failed`));
      const records = tx.objectStore(IndexedDBCacheBlobStore.STORE_NAME);
      const errorMessage = purpose === 'metadata' ? 'IDB metadata read failed' : 'IDB read failed';
      const marker = records.get([this.idbKey, 'file']);
      marker.onerror = () => reject(marker.error ?? new Error(errorMessage));
      marker.onsuccess = () => {
        if (marker.result) {
          resolve(marker.result as CacheBlobRecord);
          return;
        }
        const image = records.get(this.idbKey);
        image.onsuccess = () => resolve((image.result as CacheBlobRecord | undefined) ?? null);
        image.onerror = () => reject(image.error ?? new Error(errorMessage));
      };
    });
  }

  async read(): Promise<ArrayBuffer | null> {
    const record = await this.readRecord();
    return record?.blob?.byteLength ? record.blob : null;
  }

  write(buffer: ArrayBuffer): Promise<void> {
    return this.put({ blob: buffer, size: buffer.byteLength, mtime: Date.now() });
  }

  markFileSaved(size: number): Promise<void> {
    return this.put({ backend: 'opfs', size, mtime: Date.now() });
  }

  private async put(value: CacheBlobRecord): Promise<void> {
    const tx = await this.startTransaction('readwrite');
    return new Promise<void>((resolve, reject) => {
      const records = tx.objectStore(IndexedDBCacheBlobStore.STORE_NAME);
      if (value.backend) {
        records.put(value, [this.idbKey, 'file']);
        records.delete(this.idbKey);
      } else {
        records.put(value, this.idbKey);
      }
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error ?? new Error('IDB write transaction aborted'));
      tx.onerror = () => reject(tx.error ?? new Error('IDB write failed'));
    });
  }

  async remove(): Promise<void> {
    const tx = await this.startTransaction('readwrite');
    return new Promise<void>((resolve, reject) => {
      const records = tx.objectStore(IndexedDBCacheBlobStore.STORE_NAME);
      const key = [this.idbKey, 'file'];
      const marker = records.getKey(key);
      marker.onsuccess = () => {
        if (marker.result !== undefined) {
          // Only the OPFS lock owner may unlink its files. Leave a durable
          // reset request for it, even if the plugin stops before reopening.
          records.put({ backend: 'reset', size: 0, mtime: Date.now() }, key);
        }
        records.delete(this.idbKey);
      };
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error ?? new Error('IDB delete transaction aborted'));
      tx.onerror = () => reject(tx.error ?? new Error('IDB delete failed'));
    });
  }

  async getMetadata(): Promise<CacheBlobMetadata | null> {
    const value = await this.readRecord('metadata');
    if (!value || value.backend === 'reset') return null;
    return { size: value.size, mtime: value.mtime, ...(value.backend && { backend: value.backend }) };
  }

  /**
   * Test-only seam: drop the cached connection so the next call re-opens.
   * Useful for re-open-after-close coverage without exposing the IDBDatabase.
   */
  closeForTesting(): void {
    const pending = this.dbPromise;
    this.invalidateConnection();
    pending?.then(db => db.close()).catch(() => undefined);
  }

  /** A closed handle may be observed before its onclose event reaches us. */
  private async startTransaction(mode: IDBTransactionMode): Promise<IDBTransaction> {
    for (let attempt = 0; attempt < 2; attempt++) {
      const db = await this.openDb();
      try {
        return db.transaction(IndexedDBCacheBlobStore.STORE_NAME, mode);
      } catch (err) {
        // Only transaction creation is retried. A failed request or an aborted
        // transaction may already have run and must be reported to the caller.
        if (!err || typeof err !== 'object' || !('name' in err) || err.name !== 'InvalidStateError') {
          throw err;
        }
        this.invalidateConnection(db);
        db.close();
        if (attempt !== 0) throw err;
      }
    }
    throw new Error('IDB transaction could not start');
  }

  private invalidateConnection(db?: IDBDatabase): void {
    if (db && this.currentDb !== db) return;
    this.connectionGeneration++;
    this.currentDb = null;
    this.dbPromise = null;
  }

  private openDb(): Promise<IDBDatabase> {
    if (!this.dbPromise) {
      const generation = ++this.connectionGeneration;
      this.dbPromise = this.openDbInternal(generation).catch(err => {
        if (this.connectionGeneration === generation) this.invalidateConnection();
        throw err;
      });
      // Best-effort persistence request; never branch behavior on outcome (C5).
      this.requestPersistOnce();
    }
    return this.dbPromise;
  }

  private openDbInternal(generation: number): Promise<IDBDatabase> {
    return new Promise<IDBDatabase>((resolve, reject) => {
      const req = this.factory.open(
        IndexedDBCacheBlobStore.DB_NAME,
        IndexedDBCacheBlobStore.DB_VERSION
      );
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IndexedDBCacheBlobStore.STORE_NAME)) {
          db.createObjectStore(IndexedDBCacheBlobStore.STORE_NAME);
        }
      };
      req.onsuccess = () => {
        const db = req.result;
        if (this.connectionGeneration !== generation) {
          db.close();
          reject(new Error('IDB open superseded by a newer connection'));
          return;
        }
        this.currentDb = db;
        db.onclose = () => {
          this.invalidateConnection(db);
        };
        db.onversionchange = () => {
          this.invalidateConnection(db);
          db.close();
        };
        resolve(db);
      };
      req.onerror = () => reject(req.error ?? new Error('IDB open failed'));
      req.onblocked = () => reject(new Error('IDB open blocked by another connection'));
    });
  }

  private requestPersistOnce(): void {
    if (this.persistRequested) return;
    this.persistRequested = true;
    const nav = typeof window === 'undefined' ? self.navigator : window.navigator;
    const storage = nav?.storage;
    if (!storage || typeof storage.persist !== 'function') return;
    try {
      storage.persist()
        .then(persisted => {
          if (!persisted) {
            console.warn('[IndexedDBCacheBlobStore] navigator.storage.persist denied');
          }
        })
        .catch(err => {
          console.warn('[IndexedDBCacheBlobStore] navigator.storage.persist failed:', err);
        });
    } catch (err) {
      console.warn('[IndexedDBCacheBlobStore] navigator.storage.persist threw:', err);
    }
  }
}
