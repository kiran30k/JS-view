import AdmZip from 'adm-zip';
import { app } from 'electron';
import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import { Worker } from 'worker_threads';
import type { Database as SqlJsDatabase } from 'sql.js';
import { closeDatabase, flushDatabase, flushDatabaseAsync, getDb, getDbPath, initDatabase, loadSqlJs } from '../db/database';
import { logLine } from './logService';
import type { AutoBackupEntry } from '../types/jsview';

const AUTO_BACKUP_PREFIX = 'jsview-auto-';
const AUTO_BACKUP_RE = /^jsview-auto-.*\.zip$/;
const MAX_DAILY_BACKUPS = 7;
const MAX_EXTRA_24H_BACKUPS = 2;

let activeRestorePath: string | null = null;

// Standard IEEE 802.3 CRC32 table for streaming ZIP generation
const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32Update(crc: number, buf: Buffer): number {
  let c = crc ^ 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC32_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function dosTimeDate(date: Date): { dosTime: number; dosDate: number } {
  const yr = Math.max(1980, date.getFullYear());
  const dosTime =
    ((date.getHours() & 0x1f) << 11) |
    ((date.getMinutes() & 0x3f) << 5) |
    ((date.getSeconds() >> 1) & 0x1f);
  const dosDate =
    (((yr - 1980) & 0x7f) << 9) |
    (((date.getMonth() + 1) & 0x0f) << 5) |
    (date.getDate() & 0x1f);
  return { dosTime, dosDate };
}

function writeAsync(stream: fs.WriteStream, buf: Buffer): Promise<void> {
  return new Promise((resolve, reject) => {
    if (stream.write(buf)) {
      resolve();
    } else {
      stream.once('drain', resolve);
      stream.once('error', reject);
    }
  });
}

async function writeStreamingZip(
  destZipPath: string,
  filePath: string,
  entryName: string,
  manifestJson: string
): Promise<number> {
  const out = fs.createWriteStream(destZipPath);
  const outErr = new Promise<never>((_, reject) => out.once('error', reject));

  try {
    const now = new Date();
    const { dosTime, dosDate } = dosTimeDate(now);
    const centralRecords: Buffer[] = [];
    let offset = 0;

    // Entry 1: streamed & deflated file (using data descriptor flag bit 3 = 0x08)
    const nameBuf1 = Buffer.from(entryName, 'utf-8');
    const localHeader1 = Buffer.alloc(30);
    localHeader1.writeUInt32LE(0x04034b50, 0);
    localHeader1.writeUInt16LE(20, 4); // version needed 2.0
    localHeader1.writeUInt16LE(0x0008, 6); // data descriptor follows compressed data
    localHeader1.writeUInt16LE(8, 8); // deflate
    localHeader1.writeUInt16LE(dosTime, 10);
    localHeader1.writeUInt16LE(dosDate, 12);
    localHeader1.writeUInt32LE(0, 14); // crc in descriptor
    localHeader1.writeUInt32LE(0, 18); // comp size in descriptor
    localHeader1.writeUInt32LE(0, 22); // uncomp size in descriptor
    localHeader1.writeUInt16LE(nameBuf1.length, 26);
    localHeader1.writeUInt16LE(0, 28);

    const entry1Offset = offset;
    await Promise.race([writeAsync(out, localHeader1), outErr]);
    await Promise.race([writeAsync(out, nameBuf1), outErr]);
    offset += localHeader1.length + nameBuf1.length;

    let crc1 = 0;
    let uncompSize1 = 0;
    let compSize1 = 0;

    await new Promise<void>((resolve, reject) => {
      const readStream = fs.createReadStream(filePath, { highWaterMark: 64 * 1024 });
      const deflate = zlib.createDeflateRaw({ level: 6 });

      readStream.on('error', reject);
      deflate.on('error', reject);
      out.once('error', reject);

      readStream.on('data', (chunk: Buffer | string) => {
        const buf = typeof chunk === 'string' ? Buffer.from(chunk) : chunk;
        crc1 = crc32Update(crc1, buf);
        uncompSize1 += buf.length;
      });

      deflate.on('data', (compChunk: Buffer) => {
        compSize1 += compChunk.length;
        if (!out.write(compChunk)) {
          deflate.pause();
          out.once('drain', () => deflate.resume());
        }
      });

      deflate.on('end', resolve);
      readStream.pipe(deflate);
    });

    offset += compSize1;

    // Data descriptor (16 bytes with signature)
    const dd1 = Buffer.alloc(16);
    dd1.writeUInt32LE(0x08074b50, 0);
    dd1.writeUInt32LE(crc1 >>> 0, 4);
    dd1.writeUInt32LE(compSize1 >>> 0, 8);
    dd1.writeUInt32LE(uncompSize1 >>> 0, 12);
    await Promise.race([writeAsync(out, dd1), outErr]);
    offset += dd1.length;

    const cd1 = Buffer.alloc(46 + nameBuf1.length);
    cd1.writeUInt32LE(0x02014b50, 0);
    cd1.writeUInt16LE(20, 4);
    cd1.writeUInt16LE(20, 6);
    cd1.writeUInt16LE(0x0008, 8);
    cd1.writeUInt16LE(8, 10);
    cd1.writeUInt16LE(dosTime, 12);
    cd1.writeUInt16LE(dosDate, 14);
    cd1.writeUInt32LE(crc1 >>> 0, 16);
    cd1.writeUInt32LE(compSize1 >>> 0, 20);
    cd1.writeUInt32LE(uncompSize1 >>> 0, 24);
    cd1.writeUInt16LE(nameBuf1.length, 28);
    cd1.writeUInt16LE(0, 30);
    cd1.writeUInt16LE(0, 32);
    cd1.writeUInt16LE(0, 34);
    cd1.writeUInt16LE(0, 36);
    cd1.writeUInt32LE(0, 38);
    cd1.writeUInt32LE(entry1Offset >>> 0, 42);
    nameBuf1.copy(cd1, 46);
    centralRecords.push(cd1);

    // Entry 2: manifest.json (stored)
    const nameBuf2 = Buffer.from('manifest.json', 'utf-8');
    const dataBuf2 = Buffer.from(manifestJson, 'utf-8');
    const crc2 = crc32Update(0, dataBuf2);
    const localHeader2 = Buffer.alloc(30);
    localHeader2.writeUInt32LE(0x04034b50, 0);
    localHeader2.writeUInt16LE(20, 4);
    localHeader2.writeUInt16LE(0, 6);
    localHeader2.writeUInt16LE(0, 8); // store
    localHeader2.writeUInt16LE(dosTime, 10);
    localHeader2.writeUInt16LE(dosDate, 12);
    localHeader2.writeUInt32LE(crc2 >>> 0, 14);
    localHeader2.writeUInt32LE(dataBuf2.length >>> 0, 18);
    localHeader2.writeUInt32LE(dataBuf2.length >>> 0, 22);
    localHeader2.writeUInt16LE(nameBuf2.length, 26);
    localHeader2.writeUInt16LE(0, 28);

    const entry2Offset = offset;
    await Promise.race([writeAsync(out, localHeader2), outErr]);
    await Promise.race([writeAsync(out, nameBuf2), outErr]);
    await Promise.race([writeAsync(out, dataBuf2), outErr]);
    offset += localHeader2.length + nameBuf2.length + dataBuf2.length;

    const cd2 = Buffer.alloc(46 + nameBuf2.length);
    cd2.writeUInt32LE(0x02014b50, 0);
    cd2.writeUInt16LE(20, 4);
    cd2.writeUInt16LE(20, 6);
    cd2.writeUInt16LE(0, 8);
    cd2.writeUInt16LE(0, 10);
    cd2.writeUInt16LE(dosTime, 12);
    cd2.writeUInt16LE(dosDate, 14);
    cd2.writeUInt32LE(crc2 >>> 0, 16);
    cd2.writeUInt32LE(dataBuf2.length >>> 0, 20);
    cd2.writeUInt32LE(dataBuf2.length >>> 0, 24);
    cd2.writeUInt16LE(nameBuf2.length, 28);
    cd2.writeUInt16LE(0, 30);
    cd2.writeUInt16LE(0, 32);
    cd2.writeUInt16LE(0, 34);
    cd2.writeUInt16LE(0, 36);
    cd2.writeUInt32LE(0, 38);
    cd2.writeUInt32LE(entry2Offset >>> 0, 42);
    nameBuf2.copy(cd2, 46);
    centralRecords.push(cd2);

    // Central Directory + EOCD
    const cdStart = offset;
    let cdSize = 0;
    for (const rec of centralRecords) {
      await Promise.race([writeAsync(out, rec), outErr]);
      cdSize += rec.length;
    }

    const eocd = Buffer.alloc(22);
    eocd.writeUInt32LE(0x06054b50, 0);
    eocd.writeUInt16LE(0, 4);
    eocd.writeUInt16LE(0, 6);
    eocd.writeUInt16LE(centralRecords.length, 8);
    eocd.writeUInt16LE(centralRecords.length, 10);
    eocd.writeUInt32LE(cdSize >>> 0, 12);
    eocd.writeUInt32LE(cdStart >>> 0, 16);
    eocd.writeUInt16LE(0, 20);
    await Promise.race([writeAsync(out, eocd), outErr]);

    await new Promise<void>((resolve, reject) => {
      out.once('error', reject);
      out.end(() => resolve());
    });

    const stat = fs.statSync(destZipPath);
    return stat.size;
  } catch (err) {
    out.destroy();
    throw err;
  }
}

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

let backupQueue: Promise<unknown> = Promise.resolve();
const activeSnapshotTemps = new Set<string>();

export function cleanupStaleBackupTempFiles(): void {
  for (const tmp of Array.from(activeSnapshotTemps)) {
    try {
      if (fs.existsSync(tmp)) fs.unlinkSync(tmp);
    } catch {
      // ignore
    }
    activeSnapshotTemps.delete(tmp);
  }
  try {
    const dir = getAutoBackupsDir();
    if (!fs.existsSync(dir)) return;
    for (const name of fs.readdirSync(dir)) {
      if (!name.endsWith('.tmp')) continue;
      const fullPath = path.join(dir, name);
      try {
        if (path.dirname(path.resolve(fullPath)) === path.resolve(dir) && fs.statSync(fullPath).isFile()) {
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

async function validateBackupFileInWorker(filePath: string): Promise<{ ok: boolean; error?: string }> {
  const workerPath = path.join(__dirname, 'backupIntegrityWorker.js');
  if (!fs.existsSync(workerPath)) {
    const bytes = await fs.promises.readFile(filePath);
    return validateBackupBytes(bytes);
  }
  return new Promise((resolve) => {
    const worker = new Worker(workerPath, { workerData: { filePath } });
    let settled = false;
    worker.once('message', (msg: { ok: boolean; error?: string }) => {
      settled = true;
      resolve(msg);
    });
    worker.once('error', (err) => {
      if (!settled) {
        settled = true;
        resolve({ ok: false, error: err instanceof Error ? err.message : 'Integrity worker failed' });
      }
    });
    worker.once('exit', (code) => {
      if (!settled && code !== 0) {
        settled = true;
        resolve({ ok: false, error: `Integrity worker exited with code ${code}` });
      }
    });
  });
}

async function copyAndValidateSnapshot(dbPath: string, snapshotDbPath: string): Promise<void> {
  for (let attempt = 0; attempt < 2; attempt++) {
    await flushDatabaseAsync();
    let copyErr: unknown;
    let copied = false;
    for (let c = 0; c < 3; c++) {
      try {
        await fs.promises.copyFile(dbPath, snapshotDbPath);
        copied = true;
        break;
      } catch (err: unknown) {
        copyErr = err;
        const code = (err as NodeJS.ErrnoException)?.code;
        if (code !== 'EPERM' && code !== 'EBUSY' && code !== 'ENOENT') throw err;
        await new Promise((r) => setTimeout(r, 25 * (c + 1)));
      }
    }
    if (!copied) throw copyErr;

    const check = await validateBackupFileInWorker(snapshotDbPath);
    if (check.ok) return;

    logLine('WARN', 'backup', `Backup snapshot failed integrity check (attempt ${attempt + 1}): ${check.error}`);
    await new Promise((r) => setTimeout(r, 40));
  }
  throw new Error('Backup snapshot failed integrity check after retry');
}

export function createFullBackupAsync(destZipPath: string): Promise<{ ok: boolean; path: string; sizeBytes: number }> {
  const run = async () => {
    const dbPath = getDbPath();
    const snapshotDbPath = `${destZipPath}.sqlite.tmp`;
    activeSnapshotTemps.add(snapshotDbPath);
    const manifest = JSON.stringify(
      {
        app: 'JS VIEW',
        version: typeof app?.getVersion === 'function' ? app.getVersion() : '1.0.0',
        createdAt: new Date().toISOString(),
      },
      null,
      2
    );
    try {
      // Flush delayed writes and copy to an isolated temp snapshot, retrying & validating integrity before zipping.
      await copyAndValidateSnapshot(dbPath, snapshotDbPath);
      const sizeBytes = await writeStreamingZip(destZipPath, snapshotDbPath, 'jsview.sqlite', manifest);
      return { ok: true, path: destZipPath, sizeBytes };
    } finally {
      activeSnapshotTemps.delete(snapshotDbPath);
      if (fs.existsSync(snapshotDbPath)) {
        try {
          await fs.promises.unlink(snapshotDbPath);
        } catch {
          // ignore cleanup error
        }
      }
    }
  };
  const next = backupQueue.then(run, run);
  backupQueue = next.catch(() => {});
  return next;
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
  activeRestorePath = path.resolve(srcZipPath);
  try {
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

    await flushDatabaseAsync();
    const dbPath = getDbPath();
    const bakPath = createPreRestoreBackup(dbPath);
    closeDatabase();

    const tmpPath = `${dbPath}.tmp`;
    try {
      fs.writeFileSync(tmpPath, data);
      fs.renameSync(tmpPath, dbPath);
      await initDatabase();
      await getDb().flushAsync();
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
  } finally {
    activeRestorePath = null;
  }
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

function extractDayKey(name: string, mtimeMs: number): string {
  const m = name.match(/^jsview-auto-(\d{4}-\d{2}-\d{2})-/);
  if (m) return m[1];
  return new Date(mtimeMs).toISOString().slice(0, 10);
}

async function isValidBackupArchive(zipPath: string): Promise<boolean> {
  try {
    const zip = new AdmZip(zipPath);
    const entry = zip.getEntry('jsview.sqlite');
    if (!entry) return false;
    const validation = await validateBackupBytes(entry.getData());
    return validation.ok;
  } catch {
    return false;
  }
}

export async function rotateAutoBackups(
  dir: string,
  options?: {
    maxDaily?: number;
    maxExtra24h?: number;
    nowMs?: number;
    protectedPath?: string | null;
  }
): Promise<void> {
  const maxDaily = options?.maxDaily ?? MAX_DAILY_BACKUPS;
  const maxExtra24h = options?.maxExtra24h ?? MAX_EXTRA_24H_BACKUPS;
  const nowMs = options?.nowMs ?? Date.now();
  const cutoff24h = nowMs - 24 * 60 * 60 * 1000;
  const protectedResolved =
    activeRestorePath || (options?.protectedPath ? path.resolve(options.protectedPath) : null);

  const files = getSortedAutoBackupFiles(dir);
  const keptDays = new Set<string>();
  let extra24hCount = 0;
  const keepSet = new Set<string>();

  for (const f of files) {
    const resolved = path.resolve(f.fullPath);
    if (protectedResolved && resolved === protectedResolved) {
      keepSet.add(resolved);
      continue;
    }

    const valid = await isValidBackupArchive(f.fullPath);
    if (!valid) {
      // Corrupt or half-written files are never counted as kept backups
      continue;
    }

    const dayKey = extractDayKey(f.name, f.mtimeMs);
    if (!keptDays.has(dayKey)) {
      if (keptDays.size < maxDaily) {
        keptDays.add(dayKey);
        keepSet.add(resolved);
      }
    } else if (f.mtimeMs >= cutoff24h && extra24hCount < maxExtra24h) {
      extra24hCount += 1;
      keepSet.add(resolved);
    }
  }

  for (const f of files) {
    const resolved = path.resolve(f.fullPath);
    if (keepSet.has(resolved)) continue;
    if (protectedResolved && resolved === protectedResolved) continue;
    try {
      // Never delete anything outside the backups folder
      if (path.dirname(resolved) === path.resolve(dir) && AUTO_BACKUP_RE.test(f.name)) {
        fs.unlinkSync(f.fullPath);
      }
    } catch {
      // ignore cleanup error
    }
  }
}

export async function createAutoBackupNow(): Promise<{ ok: boolean; path?: string; error?: string }> {
  let tmpPath: string | null = null;
  try {
    const dir = getAutoBackupsDir();
    const now = new Date();
    const dateTag = now.toISOString().slice(0, 10);
    const filename = `${AUTO_BACKUP_PREFIX}${dateTag}-${now.getTime()}.zip`;
    const destPath = path.join(dir, filename);
    tmpPath = `${destPath}.tmp`;

    await createFullBackupAsync(tmpPath);
    fs.renameSync(tmpPath, destPath);
    tmpPath = null;
    await rotateAutoBackups(dir);
    return { ok: true, path: destPath };
  } catch (err: unknown) {
    if (tmpPath && fs.existsSync(tmpPath)) {
      try {
        fs.unlinkSync(tmpPath);
      } catch {
        // ignore
      }
    }
    const msg = err instanceof Error ? err.message : 'Auto backup failed';
    logLine('ERROR', 'backup', `Automatic backup failed: ${msg}`, err);
    return { ok: false, error: msg };
  }
}

export async function runAutoBackupIfDue(options?: {
  isLive?: () => boolean;
}): Promise<{ ok: boolean; skipped?: boolean; reason?: string; path?: string; error?: string }> {
  if (!isAutoBackupEnabled()) return { ok: true, skipped: true, reason: 'disabled' };
  if (options?.isLive?.()) {
    return { ok: true, skipped: true, reason: 'live-output-active' };
  }
  try {
    const dir = getAutoBackupsDir();
    const todayPrefix = `${AUTO_BACKUP_PREFIX}${new Date().toISOString().slice(0, 10)}-`;
    const existing = getSortedAutoBackupFiles(dir);
    for (const f of existing) {
      if (f.name.startsWith(todayPrefix) && (await isValidBackupArchive(f.fullPath))) {
        return { ok: true, skipped: true, reason: 'already-backed-up-today' };
      }
    }
    return await createAutoBackupNow();
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Daily auto backup check failed';
    logLine('ERROR', 'backup', `Scheduled auto backup check failed: ${msg}`, err);
    return { ok: false, error: msg };
  }
}

export async function runAutoBackupOnQuit(): Promise<{ ok: boolean; skipped?: boolean; path?: string; error?: string }> {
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
