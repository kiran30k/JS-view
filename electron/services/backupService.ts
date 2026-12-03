import AdmZip from 'adm-zip';
import { app } from 'electron';
import fs from 'fs';
import path from 'path';
import type { Database as SqlJsDatabase } from 'sql.js';
import { closeDatabase, flushDatabase, getDb, getDbPath, initDatabase, loadSqlJs } from '../db/database';
import type { AutoBackupEntry } from '../types/jsview';

const AUTO_BACKUP_PREFIX = 'jsview-auto-';
const AUTO_BACKUP_RE = /^jsview-auto-.*\.zip$/;
const MAX_AUTO_BACKUPS = 7;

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

export function getAutoBackupsDir(): string {
  const dir = path.join(app.getPath('userData'), 'backups');
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return dir;
}

export function isAutoBackupEnabled(): boolean {
  try {
    const row = getDb().prepare("SELECT value FROM app_settings WHERE key = 'general'").get() as { value: string } | undefined;
    if (!row) return true;
    const parsed = JSON.parse(row.value) as { autoBackupEnabled?: boolean };
    return parsed.autoBackupEnabled !== false;
  } catch {
    return true;
  }
}

function getSortedAutoBackupFiles(dir: string): { name: string; fullPath: string; mtimeMs: number; size: number }[] {
  if (!fs.existsSync(dir)) return [];
  const entries: { name: string; fullPath: string; mtimeMs: number; size: number }[] = [];
  for (const name of fs.readdirSync(dir)) {
    if (!AUTO_BACKUP_RE.test(name)) continue;
    const fullPath = path.join(dir, name);
    try {
      const stat = fs.statSync(fullPath);
      if (stat.isFile()) {
        entries.push({ name, fullPath, mtimeMs: stat.mtimeMs, size: stat.size });
      }
    } catch {
      // ignore stat errors
    }
  }
  return entries.sort((a, b) => b.mtimeMs - a.mtimeMs || b.name.localeCompare(a.name));
}

export function rotateAutoBackups(dir: string, keep = MAX_AUTO_BACKUPS): void {
  const files = getSortedAutoBackupFiles(dir);
  for (const oldFile of files.slice(keep)) {
    try {
      // Only delete files inside the backups dir matching AUTO_BACKUP_RE
      if (path.dirname(oldFile.fullPath) === dir && AUTO_BACKUP_RE.test(oldFile.name)) {
        fs.unlinkSync(oldFile.fullPath);
      }
    } catch {
      // ignore cleanup error
    }
  }
}

export function createAutoBackupNow(): { ok: boolean; path?: string; error?: string } {
  let tmpPath: string | null = null;
  try {
    const dir = getAutoBackupsDir();
    const now = new Date();
    const dateTag = now.toISOString().slice(0, 10);
    const filename = `${AUTO_BACKUP_PREFIX}${dateTag}-${now.getTime()}.zip`;
    const destPath = path.join(dir, filename);
    tmpPath = `${destPath}.tmp`;

    createFullBackup(tmpPath);
    fs.renameSync(tmpPath, destPath);
    tmpPath = null;
    rotateAutoBackups(dir, MAX_AUTO_BACKUPS);
    return { ok: true, path: destPath };
  } catch (err: unknown) {
    if (tmpPath && fs.existsSync(tmpPath)) {
      try {
        fs.unlinkSync(tmpPath);
      } catch {
        // ignore
      }
    }
    return { ok: false, error: err instanceof Error ? err.message : 'Auto backup failed' };
  }
}

export function runAutoBackupIfDue(): { ok: boolean; skipped?: boolean; path?: string; error?: string } {
  if (!isAutoBackupEnabled()) return { ok: true, skipped: true };
  try {
    const dir = getAutoBackupsDir();
    const todayPrefix = `${AUTO_BACKUP_PREFIX}${new Date().toISOString().slice(0, 10)}-`;
    const existing = getSortedAutoBackupFiles(dir);
    if (existing.some((f) => f.name.startsWith(todayPrefix))) {
      return { ok: true, skipped: true };
    }
    return createAutoBackupNow();
  } catch (err: unknown) {
    return { ok: false, error: err instanceof Error ? err.message : 'Daily auto backup check failed' };
  }
}

export function runAutoBackupOnQuit(): { ok: boolean; skipped?: boolean; path?: string; error?: string } {
  if (!isAutoBackupEnabled()) return { ok: true, skipped: true };
  return createAutoBackupNow();
}

export async function listAutoBackups(): Promise<AutoBackupEntry[]> {
  try {
    const dir = getAutoBackupsDir();
    const files = getSortedAutoBackupFiles(dir);
    const valid: AutoBackupEntry[] = [];
    for (const f of files) {
      try {
        const zip = new AdmZip(f.fullPath);
        const entry = zip.getEntry('jsview.sqlite');
        if (!entry) continue;
        const validation = await validateBackupBytes(entry.getData());
        if (!validation.ok) continue;
        valid.push({
          name: f.name,
          path: f.fullPath,
          sizeBytes: f.size,
          createdAt: new Date(f.mtimeMs).toISOString(),
        });
      } catch {
        // Skip corrupt or half-written archives
      }
    }
    return valid;
  } catch {
    return [];
  }
}
