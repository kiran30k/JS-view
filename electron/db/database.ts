import initSqlJs, { Database as SqlJsDatabase, SqlValue } from 'sql.js';
import path from 'path';
import fs from 'fs';
import { app } from 'electron';
import { SCHEMA_SQL } from './schema';
import { logLine } from '../services/logService';

export interface RunResult {
  changes: number;
  lastInsertRowid: number;
}

const PERSIST_ERROR_MESSAGE =
  'Could not save to disk. Your last change may be lost. Export a backup and check the logs (Settings → Export Diagnostics).';
const PERSIST_NOTICE_COOLDOWN_MS = 60_000;
const STALE_DATA_TMP_RE = /^jsview\.sqlite(?:\.\d+\.\d+)?\.tmp$/;

const persistStatusListeners = new Set<(notice: string | null) => void>();
let lastPersistNoticeAt = 0;
let lastPersistHadError = false;

export function subscribePersistStatus(listener: (notice: string | null) => void): () => void {
  persistStatusListeners.add(listener);
  return () => persistStatusListeners.delete(listener);
}

export function resetPersistNoticeThrottleForTests(): void {
  lastPersistNoticeAt = 0;
  lastPersistHadError = false;
}

function emitPersistSuccess(): void {
  if (!lastPersistHadError) return;
  lastPersistHadError = false;
  for (const listener of persistStatusListeners) {
    listener(null);
  }
}

function emitPersistError(): void {
  lastPersistHadError = true;
  const now = Date.now();
  if (lastPersistNoticeAt !== 0 && now - lastPersistNoticeAt < PERSIST_NOTICE_COOLDOWN_MS) {
    return;
  }
  lastPersistNoticeAt = now;
  for (const listener of persistStatusListeners) {
    listener(PERSIST_ERROR_MESSAGE);
  }
}

export class DbStatement {
  constructor(
    private sqlDb: SqlJsDatabase,
    private sql: string,
    private persistFn: () => void
  ) {}

  get(...params: unknown[]): unknown {
    const stmt = this.sqlDb.prepare(this.sql);
    try {
      if (params.length > 0) stmt.bind(params as SqlValue[]);
      if (stmt.step()) {
        return stmt.getAsObject();
      }
      return undefined;
    } finally {
      stmt.free();
    }
  }

  all(...params: unknown[]): unknown[] {
    const stmt = this.sqlDb.prepare(this.sql);
    const rows: unknown[] = [];
    try {
      if (params.length > 0) stmt.bind(params as SqlValue[]);
      while (stmt.step()) {
        rows.push(stmt.getAsObject());
      }
      return rows;
    } finally {
      stmt.free();
    }
  }

  run(...params: unknown[]): RunResult {
    const stmt = this.sqlDb.prepare(this.sql);
    try {
      if (params.length > 0) stmt.bind(params as SqlValue[]);
      stmt.step();
    } finally {
      stmt.free();
    }
    const changes = this.sqlDb.getRowsModified();
    const idStmt = this.sqlDb.prepare('SELECT last_insert_rowid() as id');
    let lastId = 0;
    if (idStmt.step()) {
      lastId = Number((idStmt.getAsObject() as { id: number }).id || 0);
    }
    idStmt.free();
    this.persistFn();
    return { changes, lastInsertRowid: lastId };
  }
}

export class DbWrapper {
  private inTransaction = false;
  private persistTimer: NodeJS.Timeout | null = null;
  private dirty = false;
  private writeEpoch = 0;
  private writeChain: Promise<void> = Promise.resolve();
  private writeSeq = 0;

  constructor(private sqlDb: SqlJsDatabase, private filePath: string) {}

  private nextTmpPath(): string {
    this.writeSeq += 1;
    return `${this.filePath}.${process.pid}.${this.writeSeq}.tmp`;
  }

  private writeAtomicallySync(): void {
    const epochAtExport = this.writeEpoch;
    const data = this.sqlDb.export();
    const tmpPath = this.nextTmpPath();
    try {
      fs.writeFileSync(tmpPath, Buffer.from(data));
      fs.renameSync(tmpPath, this.filePath);
      if (this.writeEpoch === epochAtExport) {
        this.dirty = false;
      }
      emitPersistSuccess();
    } catch (err) {
      logLine('ERROR', 'database', 'Failed to persist database synchronously', err);
      emitPersistError();
      throw err;
    } finally {
      if (fs.existsSync(tmpPath)) {
        try {
          fs.unlinkSync(tmpPath);
        } catch {
          // ignore
        }
      }
    }
  }

  public async writeAtomicallyAsync(): Promise<void> {
    const run = async () => {
      if (!this.dirty && fs.existsSync(this.filePath)) return;
      const epochAtExport = this.writeEpoch;
      const data = Buffer.from(this.sqlDb.export());
      const tmpPath = this.nextTmpPath();
      await fs.promises.writeFile(tmpPath, data);

      let lastErr: unknown;
      try {
        for (let attempt = 0; attempt < 5; attempt++) {
          try {
            await fs.promises.rename(tmpPath, this.filePath);
            if (this.writeEpoch === epochAtExport) {
              this.dirty = false;
            }
            emitPersistSuccess();
            return;
          } catch (err: unknown) {
            lastErr = err;
            const code = (err as NodeJS.ErrnoException)?.code;
            if (code !== 'EPERM' && code !== 'EBUSY' && code !== 'EACCES') {
              break;
            }
            await new Promise((r) => setTimeout(r, 20 * (attempt + 1)));
          }
        }
      } finally {
        if (fs.existsSync(tmpPath)) {
          try {
            await fs.promises.unlink(tmpPath);
          } catch {
            // ignore
          }
        }
      }
      logLine('ERROR', 'database', 'Failed to persist database after retries', lastErr);
      emitPersistError();
      throw lastErr;
    };

    const next = this.writeChain.then(run, run);
    this.writeChain = next.catch(() => {});
    return next;
  }

  public flush(): void {
    if (this.persistTimer) {
      clearTimeout(this.persistTimer);
      this.persistTimer = null;
    }
    if (this.dirty) {
      this.writeAtomicallySync();
    }
  }

  public async flushAsync(): Promise<void> {
    if (this.persistTimer) {
      clearTimeout(this.persistTimer);
      this.persistTimer = null;
    }
    await this.writeChain;
    while (this.dirty || !fs.existsSync(this.filePath)) {
      this.dirty = true;
      await this.writeAtomicallyAsync();
    }
  }

  public persist(force = false): void {
    if (this.inTransaction && !force) return;
    this.dirty = true;
    this.writeEpoch += 1;
    if (force) {
      if (this.persistTimer) {
        clearTimeout(this.persistTimer);
        this.persistTimer = null;
      }
      void this.writeAtomicallyAsync().catch(() => {});
      return;
    }
    if (this.persistTimer) {
      clearTimeout(this.persistTimer);
    }
    this.persistTimer = setTimeout(() => {
      this.persistTimer = null;
      if (!this.inTransaction && this.dirty) {
        void this.writeAtomicallyAsync().catch(() => {});
      }
    }, 300);
  }

  public exec(sql: string): void {
    this.sqlDb.exec(sql);
    this.persist();
  }

  public prepare(sql: string): DbStatement {
    return new DbStatement(this.sqlDb, sql, () => this.persist());
  }

  public transaction<T>(fn: () => T): () => T {
    return () => {
      if (this.inTransaction) {
        return fn();
      }
      let txActive = false;
      let committed = false;
      let result!: T;
      this.inTransaction = true;
      try {
        this.sqlDb.exec('BEGIN TRANSACTION');
        txActive = true;
        result = fn();
        this.sqlDb.exec('COMMIT');
        txActive = false;
        committed = true;
        this.dirty = true;
        this.writeEpoch += 1;
      } catch (err) {
        if (txActive) {
          try {
            this.sqlDb.exec('ROLLBACK');
          } catch {
            // SQLite may have already rolled back automatically on constraint/abort; preserve original error
          }
        }
        throw err;
      } finally {
        this.inTransaction = false;
      }
      if (committed) {
        this.persist(true);
      }
      return result;
    };
  }

  public close(): void {
    this.flush();
    this.sqlDb.close();
  }
}

let db: DbWrapper | null = null;

export function getDbPath(): string {
  const userDataDir = app.getPath('userData');
  const dbDir = path.join(userDataDir, 'data');
  if (!fs.existsSync(dbDir)) {
    fs.mkdirSync(dbDir, { recursive: true });
  }
  return path.join(dbDir, 'jsview.sqlite');
}

export async function loadSqlJs() {
  return initSqlJs({
    locateFile: (file: string) => {
      const devPath = path.join(process.cwd(), 'node_modules', 'sql.js', 'dist', file);
      if (fs.existsSync(devPath)) return devPath;
      return path.join(__dirname, '../../node_modules/sql.js/dist', file);
    },
  });
}

export function cleanupStaleDataTempFiles(): void {
  try {
    const dbDir = path.dirname(getDbPath());
    if (!fs.existsSync(dbDir)) return;
    const resolvedDir = path.resolve(dbDir);
    for (const name of fs.readdirSync(dbDir)) {
      if (!STALE_DATA_TMP_RE.test(name)) continue;
      const fullPath = path.join(dbDir, name);
      try {
        if (path.dirname(path.resolve(fullPath)) === resolvedDir && fs.statSync(fullPath).isFile()) {
          fs.unlinkSync(fullPath);
        }
      } catch {
        // ignore
      }
    }
  } catch {
    // ignore
  }
}

export async function initDatabase(): Promise<DbWrapper> {
  if (db) return db;
  cleanupStaleDataTempFiles();
  const SQL = await loadSqlJs();

  const dbPath = getDbPath();
  let sqlDb: SqlJsDatabase;
  if (fs.existsSync(dbPath)) {
    const buffer = fs.readFileSync(dbPath);
    sqlDb = new SQL.Database(buffer);
  } else {
    sqlDb = new SQL.Database();
  }

  const candidate = new DbWrapper(sqlDb, dbPath);
  try {
    candidate.exec(SCHEMA_SQL);
    seedInitialData(candidate);
  } catch (err) {
    try {
      sqlDb.close();
    } catch {
      // ignore close errors
    }
    db = null;
    throw err;
  }

  db = candidate;
  return db;
}

export function getDb(): DbWrapper {
  if (!db) {
    throw new Error('Database not initialized. Call initDatabase() first.');
  }
  return db;
}

export function flushDatabase(): void {
  if (db) {
    db.flush();
  }
}

export async function flushDatabaseAsync(): Promise<void> {
  if (db) {
    await db.flushAsync();
  }
}

export function closeDatabase(): void {
  if (db) {
    db.close();
    db = null;
  }
}

function seedInitialData(database: DbWrapper): void {
  const songbookCount = (database.prepare('SELECT COUNT(*) as c FROM songbooks').get() as { c: number }).c;
  if (songbookCount === 0) {
    const insertBook = database.prepare(`
      INSERT INTO songbooks (code, name, language, expected_count, imported_count, authorization_status, source_notes)
      VALUES (?, ?, ?, ?, 0, 'Awaiting Authorization', ?)
    `);
    insertBook.run(
      'WORSHIP_TE',
      'Telugu Worship Songs (తెలుగు ఆరాధన పాటలు)',
      'te',
      null,
      'Church Telugu worship songbook.'
    );
    insertBook.run(
      'WORSHIP_EN',
      'English Worship Songs',
      'en',
      null,
      'Church English worship songbook.'
    );
    insertBook.run(
      'YOUTH_SONGS',
      'Youth Worship Songs',
      'te',
      null,
      'Youth fellowship songbook.'
    );
    insertBook.run(
      'CHOIR_SPECIAL',
      'Choir & Special Songs',
      'en',
      null,
      'Choir and special programme songs.'
    );
  }

  const obsCount = (database.prepare('SELECT COUNT(*) as c FROM obs_settings').get() as { c: number }).c;
  if (obsCount === 0) {
    database
      .prepare('INSERT INTO obs_settings (id, host, port, password, overlay_port, auto_connect) VALUES (1, ?, ?, ?, ?, 0)')
      .run('127.0.0.1', 4455, '', 3948);
  }

  const outCount = (database.prepare('SELECT COUNT(*) as c FROM output_settings').get() as { c: number }).c;
  if (outCount === 0) {
    const defaultProjectorStyle = {
      fontFamily: 'Inter, Noto Sans Telugu, sans-serif',
      fontSize: 48,
      textColor: '#FFFFFF',
      accentColor: '#D4A853',
      backgroundColor: '#0A1020',
      backgroundType: 'gradient',
      backgroundValue: 'linear-gradient(135deg, #090D16 0%, #162447 50%, #1F122B 100%)',
      textAlign: 'center',
      verticalAlign: 'middle',
      lineSpacing: 1.4,
      showReference: true,
      textShadow: true,
      obsPosition: 'center',
      obsBoxBg: 'rgba(0,0,0,0)',
    };
    const defaultObsStyle = {
      ...defaultProjectorStyle,
      fontSize: 38,
      backgroundColor: 'transparent',
      backgroundType: 'transparent',
      backgroundValue: 'transparent',
      verticalAlign: 'bottom',
      obsPosition: 'lower-third',
      obsBoxBg: 'rgba(11, 15, 23, 0.78)',
    };
    const ins = database.prepare('INSERT INTO output_settings (output_id, style_json) VALUES (?, ?)');
    ins.run('projector1', JSON.stringify(defaultProjectorStyle));
    ins.run('projector2', JSON.stringify(defaultProjectorStyle));
    ins.run('obs', JSON.stringify(defaultObsStyle));
  }

  const bgCount = (database.prepare('SELECT COUNT(*) as c FROM backgrounds').get() as { c: number }).c;
  if (bgCount === 0) {
    const insBg = database.prepare('INSERT INTO backgrounds (name, category, value, is_builtin) VALUES (?, ?, ?, 1)');
    insBg.run('Sanctuary Midnight', 'gradient', 'linear-gradient(135deg, #090D16 0%, #162447 55%, #1F122B 100%)');
    insBg.run('Royal Crimson Gold', 'worship', 'linear-gradient(135deg, #2B0909 0%, #6D1D14 55%, #1E0F0B 100%)');
    insBg.run('Bethlehem Dawn', 'bible', 'linear-gradient(160deg, #0F2027 0%, #203A43 50%, #2C5364 100%)');
    insBg.run('Calvary Dusk', 'worship', 'linear-gradient(135deg, #1A1025 0%, #3B1F47 50%, #111827 100%)');
    insBg.run('Emerald Grace', 'bible', 'linear-gradient(135deg, #071E18 0%, #0F3D32 50%, #09151A 100%)');
    insBg.run('Pure Obsidian', 'solid', '#07090E');
    insBg.run('Deep Navy', 'solid', '#0A192F');
    insBg.run('Warm Burgundy', 'solid', '#2D0E0E');
  }

  const setCount = (database.prepare('SELECT COUNT(*) as c FROM app_settings').get() as { c: number }).c;
  if (setCount === 0) {
    const defaultSettings = {
      language: 'en',
      theme: 'dark',
      autoSave: true,
      defaultSyncMode: 'independent',
      teluguFont: 'Noto Sans Telugu',
      englishFont: 'Inter',
      shortcuts: {
        nextSlide: 'Space',
        prevSlide: 'ArrowLeft',
        blackScreen: 'b',
        exitFullscreen: 'Escape',
        search: 'Control+f',
        save: 'Control+s',
      },
    };
    database
      .prepare('INSERT INTO app_settings (key, value) VALUES (?, ?)')
      .run('general', JSON.stringify(defaultSettings));
  }
}
