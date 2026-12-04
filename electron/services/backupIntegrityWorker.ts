import fs from 'fs';
import path from 'path';
import { parentPort, workerData } from 'worker_threads';
import initSqlJs, { Database as SqlJsDatabase } from 'sql.js';

const REQUIRED_TABLES = [
  'songbooks',
  'songs',
  'bible_verses',
  'app_settings',
  'output_settings',
  'obs_settings',
];

async function validateFile(filePath: string): Promise<{ ok: boolean; error?: string }> {
  let testDb: SqlJsDatabase | null = null;
  try {
    const data = await fs.promises.readFile(filePath);
    const SQL = await initSqlJs({
      locateFile: (file: string) => {
        const devPath = path.join(process.cwd(), 'node_modules', 'sql.js', 'dist', file);
        if (fs.existsSync(devPath)) return devPath;
        return path.join(__dirname, '../../node_modules/sql.js/dist', file);
      },
    });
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
        // ignore
      }
    }
  }
}

(async () => {
  const { filePath } = workerData as { filePath: string };
  const result = await validateFile(filePath);
  parentPort?.postMessage(result);
})();
