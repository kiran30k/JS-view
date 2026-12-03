import AdmZip from 'adm-zip';
import { app } from 'electron';
import fs from 'fs';
import path from 'path';
import type { Database as SqlJsDatabase } from 'sql.js';
import { closeDatabase, flushDatabase, getDb, getDbPath, initDatabase, loadSqlJs } from '../db/database';

const REQUIRED_TABLES = [
  'songbooks',
  'songs',
  'bible_verses',
  'app_settings',
  'output_settings',
  'obs_settings',
];

export function createFullBackup(destZipPath: string): { ok: boolean; path: string; sizeBytes: number } {
  flushDatabase();
  const dbPath = getDbPath();
  const zip = new AdmZip();
  zip.addLocalFile(dbPath);

  const manifest = {
    app: 'JS VIEW',
    version: '1.0.0',
    createdAt: new Date().toISOString(),
  };
  zip.addFile('manifest.json', Buffer.from(JSON.stringify(manifest, null, 2), 'utf-8'));
  zip.writeZip(destZipPath);

  const stat = fs.statSync(destZipPath);
  return { ok: true, path: destZipPath, sizeBytes: stat.size };
}

async function validateBackupBytes(data: Buffer): Promise<{ ok: boolean; error?: string }> {
  const SQL = await loadSqlJs();
  let testDb: SqlJsDatabase | null = null;
  try {
    testDb = new SQL.Database(data);

    const integrityStmt = testDb.prepare('PRAGMA integrity_check');
    let integrityOk = false;
    if (integrityStmt.step()) {
      const row = integrityStmt.getAsObject() as Record<string, unknown>;
      integrityOk = Object.values(row)[0] === 'ok';
    }
    integrityStmt.free();
    if (!integrityOk) {
      return { ok: false, error: 'Backup database failed integrity check.' };
    }

    const tableStmt = testDb.prepare("SELECT name FROM sqlite_master WHERE type = 'table'");
    const existingTables = new Set<string>();
    while (tableStmt.step()) {
      const row = tableStmt.getAsObject() as { name?: string };
      if (row.name) existingTables.add(row.name);
    }
    tableStmt.free();

    const missing = REQUIRED_TABLES.filter((t) => !existingTables.has(t));
    if (missing.length > 0) {
      return { ok: false, error: `Backup database is missing required tables: ${missing.join(', ')}` };
    }

    return { ok: true };
  } catch (err: unknown) {
    return { ok: false, error: err instanceof Error ? err.message : 'Invalid SQLite database in backup.' };
  } finally {
    if (testDb) {
      try {
        testDb.close();
      } catch {
        // ignore close errors
      }
    }
  }
}

function createPreRestoreBackup(dbPath: string): string | null {
  if (!fs.existsSync(dbPath)) return null;
  const dbDir = path.dirname(dbPath);
  const dbBase = path.basename(dbPath);
  const prefix = `${dbBase}.bak-`;
  const bakPath = path.join(dbDir, `${prefix}${Date.now()}`);
  fs.copyFileSync(dbPath, bakPath);

  const bakFiles = fs
    .readdirSync(dbDir)
    .filter((f) => f.startsWith(prefix))
    .sort((a, b) => Number(b.slice(prefix.length)) - Number(a.slice(prefix.length)));

  for (const oldBak of bakFiles.slice(3)) {
    try {
      fs.unlinkSync(path.join(dbDir, oldBak));
    } catch {
      // ignore cleanup error
    }
  }
  return bakPath;
}

export async function restoreFullBackup(srcZipPath: string): Promise<{ ok: boolean; error?: string }> {
  let data: Buffer;
  try {
    const zip = new AdmZip(srcZipPath);
    const dbEntry = zip.getEntry('jsview.sqlite');
    if (!dbEntry) {
      return { ok: false, error: 'Invalid backup archive: jsview.sqlite not found.' };
    }
    data = dbEntry.getData();
  } catch (err: unknown) {
    return { ok: false, error: err instanceof Error ? err.message : 'Failed to read backup archive.' };
  }

  const validation = await validateBackupBytes(data);
  if (!validation.ok) {
    return validation;
  }

  flushDatabase();
  const dbPath = getDbPath();
  const bakPath = createPreRestoreBackup(dbPath);
  closeDatabase();

  const tmpPath = `${dbPath}.tmp`;
  try {
    fs.writeFileSync(tmpPath, data);
    fs.renameSync(tmpPath, dbPath);
    await initDatabase();
    getDb().persist(true);
  } catch (err: unknown) {
    if (fs.existsSync(tmpPath)) {
      try {
        fs.unlinkSync(tmpPath);
      } catch {
        // ignore
      }
    }
    if (bakPath && fs.existsSync(bakPath)) {
      try {
        fs.renameSync(bakPath, dbPath);
      } catch {
        // ignore
      }
    }
    try {
      await initDatabase();
    } catch {
      // ignore
    }
    return { ok: false, error: err instanceof Error ? err.message : 'Restore failed' };
  }

  if (typeof app?.relaunch === 'function' && typeof app?.exit === 'function') {
    setTimeout(() => {
      app.relaunch();
      app.exit(0);
    }, 250);
  }
  return { ok: true };
}
