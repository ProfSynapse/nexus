import type { QueryParams } from '../repositories/base/BaseRepository';
import type { SQLiteDatabaseHandle, SQLiteWasmBridge } from './SQLiteWasmBridge';

/**
 * Database adapter that wraps raw WASM SQLite database to provide
 * exec() and run() methods for MigratableDatabase interface.
 */
export class DatabaseAdapter {
  constructor(
    private readonly bridge: SQLiteWasmBridge,
    private readonly rawDb: SQLiteDatabaseHandle
  ) {}

  exec(sql: string): { values: unknown[][] }[] {
    const results = this.bridge.collectValues(this.rawDb, sql);
    return results.length > 0 ? [{ values: results }] : [];
  }

  run(sql: string, params?: QueryParams): void {
    this.bridge.executeStatement(this.rawDb, sql, params);
  }
}
