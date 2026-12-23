import {
  CURRENT_SCHEMA_VERSION,
  MIGRATIONS,
  SchemaMigrator,
  type MigratableDatabase
} from '../../src/database/schema/SchemaMigrator';
import { SCHEMA_SQL } from '../../src/database/schema/schema';

interface ExecCall {
  sql: string;
  values: unknown[][];
}

interface RunCall {
  sql: string;
  params: unknown[] | undefined;
}

class FakeDatabase implements MigratableDatabase {
  readonly execCalls: ExecCall[] = [];
  readonly runCalls: RunCall[] = [];

  /** Map of normalized SQL prefix -> rows to return from exec(). */
  readonly execResponders: Array<{ match: RegExp; rows: unknown[][] }> = [];

  exec(sql: string): { values: unknown[][] }[] {
    const responder = this.execResponders.find(r => r.match.test(sql));
    const values = responder ? responder.rows : [];
    this.execCalls.push({ sql, values });
    return values.length > 0 ? [{ values }] : [{ values: [] }];
  }

  run(sql: string, params?: unknown[]): void {
    this.runCalls.push({ sql, params });
  }
}

describe('SchemaMigrator v11 -> v12 shard_cursors migration', () => {
  it('declares CURRENT_SCHEMA_VERSION as 19', () => {
    expect(CURRENT_SCHEMA_VERSION).toBe(19);
  });

  it('includes a v12 migration with the shard_cursors DDL', () => {
    const v12 = MIGRATIONS.find(m => m.version === 12);
    expect(v12).toBeDefined();
    expect(v12!.description.toLowerCase()).toContain('shard_cursors');

    const joined = v12!.sql.join('\n');
    expect(joined).toContain('CREATE TABLE IF NOT EXISTS shard_cursors');
    expect(joined).toContain('PRIMARY KEY (deviceId, shardPath)');
    expect(joined).toContain('CREATE INDEX IF NOT EXISTS idx_shard_cursors_path');
    expect(joined).toContain('CREATE INDEX IF NOT EXISTS idx_shard_cursors_kind');
  });

  it('uses additive-only DDL for v12 (no DROP / no RENAME / IF NOT EXISTS)', () => {
    const v12 = MIGRATIONS.find(m => m.version === 12)!;
    for (const sql of v12.sql) {
      const upper = sql.toUpperCase();
      expect(upper).not.toContain('DROP TABLE');
      expect(upper).not.toContain('DROP INDEX');
      expect(upper).not.toContain('ALTER TABLE');
      expect(upper).not.toContain('RENAME');
      expect(upper).toContain('IF NOT EXISTS');
    }
  });

  it('runs the v12 through v19 migrations when starting at v11', async () => {
    const db = new FakeDatabase();

    // Pretend schema_version table exists and currently reports v11.
    db.execResponders.push(
      { match: /sqlite_master.*schema_version/i, rows: [['schema_version']] },
      { match: /MAX\(version\)/i, rows: [[11]] }
    );

    const migrator = new SchemaMigrator(db);
    const result = await migrator.migrate();

    expect(result.fromVersion).toBe(11);
    expect(result.toVersion).toBe(19);
    expect(result.applied).toBe(8);

    const ddlRun = db.runCalls.map(c => c.sql).filter(s => /shard_cursors/.test(s));
    expect(ddlRun.some(s => /CREATE TABLE IF NOT EXISTS shard_cursors/.test(s))).toBe(true);
    expect(ddlRun.some(s => /CREATE INDEX IF NOT EXISTS idx_shard_cursors_path/.test(s))).toBe(true);
    expect(ddlRun.some(s => /CREATE INDEX IF NOT EXISTS idx_shard_cursors_kind/.test(s))).toBe(true);

    // Each applied version is stamped (setVersion runs per migration).
    for (const v of [12, 13, 14, 15, 16, 17, 18, 19]) {
      const versionStamp = db.runCalls.find(
        c => /INSERT OR REPLACE INTO schema_version/.test(c.sql) &&
             Array.isArray(c.params) && c.params[0] === v
      );
      expect(versionStamp).toBeDefined();
    }
  });

  it('is a no-op when current version already equals CURRENT_SCHEMA_VERSION', async () => {
    const db = new FakeDatabase();
    db.execResponders.push(
      { match: /sqlite_master.*schema_version/i, rows: [['schema_version']] },
      { match: /MAX\(version\)/i, rows: [[19]] }
    );

    const migrator = new SchemaMigrator(db);
    const result = await migrator.migrate();

    expect(result.applied).toBe(0);
    expect(result.fromVersion).toBe(19);
    expect(result.toVersion).toBe(19);
    expect(db.runCalls.find(c => /CREATE TABLE.*shard_cursors/.test(c.sql))).toBeUndefined();
  });
});

describe('SchemaMigrator v12 -> v13 skills migration', () => {
  it('includes a v13 migration with the skills DDL', () => {
    const v13 = MIGRATIONS.find(m => m.version === 13);
    expect(v13).toBeDefined();
    expect(v13!.description.toLowerCase()).toContain('skills');

    const joined = v13!.sql.join('\n');
    expect(joined).toContain('CREATE TABLE IF NOT EXISTS skills');
    expect(joined).toContain('UNIQUE(provider, name)');
    expect(joined).toContain('CREATE INDEX IF NOT EXISTS idx_skills_name');
  });

  it('uses additive-only DDL for v13 (no DROP / no RENAME / IF NOT EXISTS)', () => {
    const v13 = MIGRATIONS.find(m => m.version === 13)!;
    for (const sql of v13.sql) {
      const upper = sql.toUpperCase();
      expect(upper).not.toContain('DROP TABLE');
      expect(upper).not.toContain('DROP INDEX');
      expect(upper).not.toContain('ALTER TABLE');
      expect(upper).not.toContain('RENAME');
      expect(upper).toContain('IF NOT EXISTS');
    }
  });

  it('runs the v13 migration and later migrations when starting at v12', async () => {
    const db = new FakeDatabase();
    db.execResponders.push(
      { match: /sqlite_master.*schema_version/i, rows: [['schema_version']] },
      { match: /MAX\(version\)/i, rows: [[12]] }
    );

    const migrator = new SchemaMigrator(db);
    const result = await migrator.migrate();

    expect(result.fromVersion).toBe(12);
    expect(result.toVersion).toBe(19);
    expect(result.applied).toBe(7);

    const ddlRun = db.runCalls.map(c => c.sql).filter(s => /skills/.test(s));
    expect(ddlRun.some(s => /CREATE TABLE IF NOT EXISTS skills/.test(s))).toBe(true);
    expect(ddlRun.some(s => /CREATE INDEX IF NOT EXISTS idx_skills_name/.test(s))).toBe(true);
    // The earlier shard_cursors migration must NOT run when starting at v12.
    expect(db.runCalls.find(c => /CREATE TABLE.*shard_cursors/.test(c.sql))).toBeUndefined();

    const versionStamp = db.runCalls.find(
      c => /INSERT OR REPLACE INTO schema_version/.test(c.sql) &&
           Array.isArray(c.params) && c.params[0] === 13
    );
    expect(versionStamp).toBeDefined();
  });
});

describe('SchemaMigrator v13 -> v14 notes query index migration', () => {
  it('includes a v14 migration with the notes + note_properties DDL', () => {
    const v14 = MIGRATIONS.find(m => m.version === 14);
    expect(v14).toBeDefined();
    expect(v14!.description.toLowerCase()).toContain('notes');

    const joined = v14!.sql.join('\n');
    expect(joined).toContain('CREATE TABLE IF NOT EXISTS notes');
    expect(joined).toContain('CREATE TABLE IF NOT EXISTS note_properties');
    expect(joined).toContain('path TEXT NOT NULL UNIQUE');
    expect(joined).toContain('CREATE INDEX IF NOT EXISTS idx_notes_folder');
    expect(joined).toContain('CREATE INDEX IF NOT EXISTS idx_notes_mtime');
    expect(joined).toContain('CREATE INDEX IF NOT EXISTS idx_np_key_text');
    expect(joined).toContain('CREATE INDEX IF NOT EXISTS idx_np_key_num');
    expect(joined).toContain('CREATE INDEX IF NOT EXISTS idx_np_note');
  });

  it('uses additive-only DDL for v14 (no DROP / no RENAME / IF NOT EXISTS)', () => {
    const v14 = MIGRATIONS.find(m => m.version === 14)!;
    for (const sql of v14.sql) {
      const upper = sql.toUpperCase();
      expect(upper).not.toContain('DROP TABLE');
      expect(upper).not.toContain('DROP INDEX');
      expect(upper).not.toContain('ALTER TABLE');
      expect(upper).not.toContain('RENAME');
      expect(upper).toContain('IF NOT EXISTS');
    }
  });

  it('runs the v14 through v19 migrations when starting at v13', async () => {
    const db = new FakeDatabase();
    db.execResponders.push(
      { match: /sqlite_master.*schema_version/i, rows: [['schema_version']] },
      { match: /MAX\(version\)/i, rows: [[13]] }
    );

    const migrator = new SchemaMigrator(db);
    const result = await migrator.migrate();

    expect(result.fromVersion).toBe(13);
    expect(result.toVersion).toBe(19);
    expect(result.applied).toBe(6);

    const ddlRun = db.runCalls.map(c => c.sql);
    expect(ddlRun.some(s => /CREATE TABLE IF NOT EXISTS notes\b/.test(s))).toBe(true);
    expect(ddlRun.some(s => /CREATE TABLE IF NOT EXISTS note_properties/.test(s))).toBe(true);
    expect(ddlRun.some(s => /ALTER TABLE states ADD COLUMN isArchived/.test(s))).toBe(true);
    // Earlier migrations must NOT re-run when starting at v13.
    expect(db.runCalls.find(c => /CREATE TABLE.*shard_cursors/.test(c.sql))).toBeUndefined();
    expect(db.runCalls.find(c => /CREATE TABLE IF NOT EXISTS skills/.test(c.sql))).toBeUndefined();
  });
});

describe('SchemaMigrator v14 -> v15 durable operation receipts migration', () => {
  it('includes additive receipt table and index DDL', () => {
    const v15 = MIGRATIONS.find(m => m.version === 15);
    expect(v15).toBeDefined();
    expect(v15!.description.toLowerCase()).toContain('operation receipts');

    const joined = v15!.sql.join('\n');
    expect(joined).toContain('CREATE TABLE IF NOT EXISTS tool_operation_receipts');
    expect(joined).toContain('operationId TEXT PRIMARY KEY');
    expect(joined).toContain('signature TEXT NOT NULL');
    expect(joined).toContain('CREATE INDEX IF NOT EXISTS idx_tool_operation_workspace');
    expect(joined).toContain('CREATE INDEX IF NOT EXISTS idx_tool_operation_status');

    for (const sql of v15!.sql) {
      const upper = sql.toUpperCase();
      expect(upper).not.toContain('DROP TABLE');
      expect(upper).not.toContain('DROP INDEX');
      expect(upper).not.toContain('ALTER TABLE');
      expect(upper).not.toContain('RENAME');
      expect(upper).toContain('IF NOT EXISTS');
    }
  });

  it('runs v15 through v19 when starting at v14', async () => {
    const db = new FakeDatabase();
    db.execResponders.push(
      { match: /sqlite_master.*schema_version/i, rows: [['schema_version']] },
      { match: /MAX\(version\)/i, rows: [[14]] }
    );

    const result = await new SchemaMigrator(db).migrate();

    expect(result).toMatchObject({ fromVersion: 14, toVersion: 19, applied: 5 });
    expect(db.runCalls.some(call => /CREATE TABLE IF NOT EXISTS tool_operation_receipts/.test(call.sql))).toBe(true);
    expect(db.runCalls.some(call => /CREATE TABLE IF NOT EXISTS notes\b/.test(call.sql))).toBe(false);
  });
});

describe('SchemaMigrator v15 -> v16 state archive flag migration', () => {
  it('includes a v16 migration that adds states.isArchived and its index', () => {
    const v16 = MIGRATIONS.find(m => m.version === 16);
    expect(v16).toBeDefined();
    expect(v16!.description.toLowerCase()).toContain('isarchived');

    const joined = v16!.sql.join('\n');
    expect(joined).toContain('ALTER TABLE states ADD COLUMN isArchived INTEGER');
    expect(joined).toContain('CREATE INDEX IF NOT EXISTS idx_states_archived');
  });

  it('adds the column WITHOUT a default so migrated rows stay unknown, not "not archived"', () => {
    // A `DEFAULT 0` would tell every already-archived state it is visible
    // again — the archive-visibility regression #218 fixed. NULL means
    // "unknown, read the content", which the read path still honours.
    const v16 = MIGRATIONS.find(m => m.version === 16)!;
    const alter = v16.sql.find(s => /ALTER TABLE states ADD COLUMN isArchived/i.test(s))!;
    expect(alter.toUpperCase()).not.toContain('DEFAULT');
  });

  it('uses additive-only DDL for v16 (ADD COLUMN / IF NOT EXISTS, no DROP or RENAME)', () => {
    const v16 = MIGRATIONS.find(m => m.version === 16)!;
    for (const sql of v16.sql) {
      const upper = sql.toUpperCase();
      expect(upper).not.toContain('DROP TABLE');
      expect(upper).not.toContain('DROP INDEX');
      expect(upper).not.toContain('RENAME');
      expect(/ADD COLUMN|IF NOT EXISTS/.test(upper)).toBe(true);
    }
  });

  it('runs the v16 through v19 migrations when starting at v15', async () => {
    const db = new FakeDatabase();
    db.execResponders.push(
      { match: /sqlite_master.*schema_version/i, rows: [['schema_version']] },
      { match: /MAX\(version\)/i, rows: [[15]] }
    );

    const migrator = new SchemaMigrator(db);
    const result = await migrator.migrate();

    expect(result.fromVersion).toBe(15);
    expect(result.toVersion).toBe(19);
    expect(result.applied).toBe(4);

    const ddlRun = db.runCalls.map(c => c.sql);
    expect(ddlRun.some(s => /ALTER TABLE states ADD COLUMN isArchived/.test(s))).toBe(true);
    expect(ddlRun.some(s => /CREATE INDEX IF NOT EXISTS idx_states_archived/.test(s))).toBe(true);
    // Earlier migrations must NOT re-run.
    expect(db.runCalls.find(c => /CREATE TABLE IF NOT EXISTS notes\b/.test(c.sql))).toBeUndefined();
    expect(db.runCalls.find(c => /CREATE TABLE.*shard_cursors/.test(c.sql))).toBeUndefined();
    expect(db.runCalls.find(c => /tool_operation_receipts/.test(c.sql))).toBeUndefined();
  });

  it('backfills isArchived and the description fallback from cached stateJson', async () => {
    const db = new FakeDatabase();
    db.execResponders.push(
      { match: /sqlite_master.*schema_version/i, rows: [['schema_version']] },
      { match: /MAX\(version\)/i, rows: [[15]] },
      {
        match: /SELECT id, description, stateJson FROM states/i,
        rows: [
          // archived, no explicit description -> description comes from activeTask
          ['s-archived', null, JSON.stringify({
            context: { activeTask: 'Ship the migration' },
            state: { metadata: { isArchived: true } }
          })],
          // not archived, explicit description wins over activeTask
          ['s-live', 'Explicit description', JSON.stringify({
            context: { activeTask: 'Something else' },
            state: { metadata: { isArchived: false } }
          })],
          // unparseable content is skipped entirely (row stays unknown)
          ['s-broken', null, '{not json']
        ]
      }
    );

    const migrator = new SchemaMigrator(db);
    await migrator.migrate();

    const backfills = db.runCalls.filter(c => /UPDATE states SET isArchived/.test(c.sql));
    expect(backfills).toHaveLength(2);
    expect(backfills[0].params).toEqual([1, 'Ship the migration', 's-archived']);
    expect(backfills[1].params).toEqual([0, 'Explicit description', 's-live']);
    expect(backfills.find(c => Array.isArray(c.params) && c.params[2] === 's-broken')).toBeUndefined();
  });
});

describe('SchemaMigrator v16 -> v17 reasoning segments migration', () => {
  it('includes a v17 migration that adds messages.reasoningSegmentsJson', () => {
    const v17 = MIGRATIONS.find(m => m.version === 17);
    expect(v17).toBeDefined();
    expect(v17!.description.toLowerCase()).toContain('reasoningsegments');
    expect(v17!.sql.join('\n')).toContain('ALTER TABLE messages ADD COLUMN reasoningSegmentsJson TEXT');
  });

  it('uses additive-only DDL for v17 (ADD COLUMN, no DROP or RENAME)', () => {
    const v17 = MIGRATIONS.find(m => m.version === 17)!;
    for (const sql of v17.sql) {
      const upper = sql.toUpperCase();
      expect(upper).not.toContain('DROP TABLE');
      expect(upper).not.toContain('DROP INDEX');
      expect(upper).not.toContain('RENAME');
      expect(upper).toContain('ADD COLUMN');
    }
  });

  it('leaves the column nullable with no default so pre-v17 rows stay unknown', () => {
    // A DEFAULT here would claim every existing message has zero thinking runs.
    // NULL means "no segments recorded" and renders from flat reasoningContent.
    const v17 = MIGRATIONS.find(m => m.version === 17)!;
    const alter = v17.sql.find(s => /ALTER TABLE messages ADD COLUMN reasoningSegmentsJson/i.test(s))!;
    expect(alter).not.toMatch(/DEFAULT/i);
    expect(alter).not.toMatch(/NOT NULL/i);
  });

  it('runs the v17 through v19 migrations when starting at v16', async () => {
    const db = new FakeDatabase();
    db.execResponders.push(
      { match: /sqlite_master.*schema_version/i, rows: [['schema_version']] },
      { match: /MAX\(version\)/i, rows: [[16]] }
    );

    const result = await new SchemaMigrator(db).migrate();

    expect(result).toMatchObject({ fromVersion: 16, toVersion: 19, applied: 3 });
    expect(db.runCalls.some(c => /ALTER TABLE messages ADD COLUMN reasoningSegmentsJson/.test(c.sql))).toBe(true);
    // Earlier migrations must NOT re-run.
    expect(db.runCalls.find(c => /ALTER TABLE states ADD COLUMN isArchived/.test(c.sql))).toBeUndefined();
    expect(db.runCalls.find(c => /CREATE TABLE.*shard_cursors/.test(c.sql))).toBeUndefined();
  });
});

describe('SchemaMigrator needsRebuild', () => {
  it('is false when no migration ran', async () => {
    const db = new FakeDatabase();
    db.execResponders.push(
      { match: /sqlite_master.*schema_version/i, rows: [['schema_version']] },
      { match: /MAX\(version\)/i, rows: [[CURRENT_SCHEMA_VERSION]] }
    );

    const result = await new SchemaMigrator(db).migrate();

    expect(result.applied).toBe(0);
    expect(result.needsRebuild).toBe(false);
  });

  it('is false for migrations that fix existing rows in place', async () => {
    // Upgrading from the very first versioned schema runs every migration we
    // ship. None of them currently needs a replay -- they are additive DDL, or
    // they backfill in-DB -- so an ordinary plugin update must NOT cost a user
    // a full re-read of their vault plus an FTS reindex.
    const db = new FakeDatabase();
    db.execResponders.push(
      { match: /sqlite_master.*schema_version/i, rows: [['schema_version']] },
      { match: /MAX\(version\)/i, rows: [[11]] }
    );

    const result = await new SchemaMigrator(db).migrate();

    expect(result.applied).toBeGreaterThan(0);
    expect(result.needsRebuild).toBe(false);
  });

  it('reports the flag of the migration that ran, not merely that one ran', () => {
    // The signal is per-migration on purpose. If this ever reads `applied > 0`
    // again, every schema bump replays the whole vault.
    const source: string = require('fs').readFileSync(
      'src/database/schema/SchemaMigrator.ts',
      'utf8'
    );
    expect(source).toContain('migration.requiresRebuild === true');
    expect(source).not.toMatch(/needsRebuild:\s*appliedCount\s*>\s*0/);
  });

  it('every migration that declares requiresRebuild says why in its description or comment', () => {
    for (const migration of MIGRATIONS) {
      if (migration.requiresRebuild === true) {
        // A rebuild is expensive enough that it should never be set silently.
        expect(migration.description.length).toBeGreaterThan(0);
      }
    }
  });
});

describe('SchemaMigrator v17 -> v18 message metadata migration', () => {
  it('adds nullable message metadata using additive-only DDL', () => {
    const migration = MIGRATIONS.find(entry => entry.version === 18);
    expect(migration).toBeDefined();
    expect(migration?.sql).toEqual(['ALTER TABLE messages ADD COLUMN metadataJson TEXT']);
    expect(migration?.requiresRebuild).toBe(false);
  });

  it('runs v18 and v19 from an installed v17 cache and stamps the upgrade without a rebuild', async () => {
    const db = new FakeDatabase();
    db.execResponders.push(
      { match: /sqlite_master.*schema_version/i, rows: [['schema_version']] },
      { match: /MAX\(version\)/i, rows: [[17]] },
      { match: /PRAGMA table_info\(messages\)/i, rows: [[0, 'id', 'TEXT']] }
    );
    expect(await new SchemaMigrator(db).migrate()).toEqual({
      fromVersion: 17, toVersion: 19, applied: 2, needsRebuild: false
    });
    expect(db.runCalls.filter(call => /ALTER TABLE/i.test(call.sql))).toEqual([
      { sql: 'ALTER TABLE messages ADD COLUMN metadataJson TEXT', params: undefined }
    ]);
    expect(db.runCalls).toContainEqual({
      sql: 'INSERT OR REPLACE INTO schema_version (version, appliedAt) VALUES (?, ?)',
      params: [18, expect.any(Number)]
    });
  });

  it('skips an already present metadata column when retrying a partially applied v18 migration', async () => {
    const db = new FakeDatabase();
    db.execResponders.push(
      { match: /sqlite_master.*schema_version/i, rows: [['schema_version']] },
      { match: /MAX\(version\)/i, rows: [[17]] },
      { match: /PRAGMA table_info\(messages\)/i, rows: [[0, 'metadataJson', 'TEXT']] }
    );
    expect(await new SchemaMigrator(db).migrate()).toEqual({
      fromVersion: 17, toVersion: 19, applied: 2, needsRebuild: false
    });
    expect(db.runCalls.some(call => /ADD COLUMN metadataJson/i.test(call.sql))).toBe(false);
  });

  it('declares nullable metadata on messages in the independently stamped fresh-install schema', () => {
    const messages = /CREATE TABLE IF NOT EXISTS messages\s*\(([\s\S]*?)\n\);/.exec(SCHEMA_SQL)?.[1];
    expect(messages).toBeDefined();
    expect(messages).toMatch(/^\s*metadataJson TEXT\s*,?\s*$/m);
    expect(SCHEMA_SQL).toContain('INSERT OR IGNORE INTO schema_version VALUES (19,');
  });
});

describe('SchemaMigrator v18 -> v19 cursor reset', () => {
  it('only empties shard_cursors, and does not ask for a rebuild', async () => {
    const db = new FakeDatabase();
    db.execResponders.push(
      { match: /sqlite_master.*schema_version/i, rows: [['schema_version']] },
      { match: /MAX\(version\)/i, rows: [[18]] }
    );
    expect(await new SchemaMigrator(db).migrate()).toEqual({
      fromVersion: 18, toVersion: 19, applied: 1, needsRebuild: false
    });
    const statements = db.runCalls.map(call => call.sql).filter(sql => !/schema_version/i.test(sql));
    expect(statements).toEqual(['DELETE FROM shard_cursors']);
  });
});
