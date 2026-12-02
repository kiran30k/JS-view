import AdmZip from 'adm-zip';
import fs from 'fs';
import path from 'path';
import { closeDatabase, flushDatabase, getDb, getDbPath, initDatabase } from '../db/database';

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

export async function restoreFullBackup(srcZipPath: string): Promise<{ ok: boolean; error?: string }> {
  try {
    const zip = new AdmZip(srcZipPath);
    const dbEntry = zip.getEntry('jsview.sqlite');
    if (!dbEntry) {
      return { ok: false, error: 'Invalid backup archive: jsview.sqlite not found.' };
    }

    const dbPath = getDbPath();
    closeDatabase();
    const tmpPath = `${dbPath}.tmp`;
    fs.writeFileSync(tmpPath, dbEntry.getData());
    fs.renameSync(tmpPath, dbPath);
    await initDatabase();
    getDb().persist(true);
    return { ok: true };
  } catch (err: unknown) {
    await initDatabase();
    return { ok: false, error: err instanceof Error ? err.message : 'Restore failed' };
  }
}
