import { app } from 'electron';
import fs from 'fs';
import path from 'path';
import { logLine } from './logService';
import type { SessionSnapshot } from '../types/jsview';

export function getSessionFilePath(): string {
  return path.join(app.getPath('userData'), 'last-session.json');
}

export function cleanupStaleSessionTempFiles(): void {
  try {
    const sessionPath = getSessionFilePath();
    const userDataDir = path.dirname(sessionPath);
    if (!fs.existsSync(userDataDir)) return;
    const staleTmp = path.join(userDataDir, 'last-session.json.tmp');
    if (path.dirname(path.resolve(staleTmp)) === path.resolve(userDataDir) && fs.existsSync(staleTmp)) {
      fs.unlinkSync(staleTmp);
    }
  } catch {
    // ignore
  }
}

export function parseLastSessionValue(raw: string | undefined): SessionSnapshot | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as SessionSnapshot;
    if (!parsed || typeof parsed !== 'object' || !parsed.outputs || typeof parsed.outputs !== 'object') {
      logLine('WARN', 'session', 'Ignoring invalid last_session shape');
      return null;
    }
    return parsed;
  } catch (err) {
    logLine('WARN', 'session', 'Ignoring corrupt last_session JSON', err);
    return null;
  }
}

export function readLastSessionFile(): SessionSnapshot | null {
  const sessionPath = getSessionFilePath();
  if (!fs.existsSync(sessionPath)) return null;
  try {
    const raw = fs.readFileSync(sessionPath, 'utf-8');
    return parseLastSessionValue(raw);
  } catch (err) {
    logLine('WARN', 'session', 'Failed to read last-session.json', err);
    return null;
  }
}

let writeChain: Promise<void> = Promise.resolve();

export function saveLastSessionFile(snapshot: unknown): Promise<{ ok: boolean; error?: string }> {
  const sessionPath = getSessionFilePath();
  const tmpPath = `${sessionPath}.tmp`;
  const payload = JSON.stringify(snapshot);

  const run = async () => {
    try {
      const dir = path.dirname(sessionPath);
      if (!fs.existsSync(dir)) {
        await fs.promises.mkdir(dir, { recursive: true });
      }
      await fs.promises.writeFile(tmpPath, payload, 'utf-8');
      await fs.promises.rename(tmpPath, sessionPath);
    } catch (err) {
      if (fs.existsSync(tmpPath)) {
        try {
          await fs.promises.unlink(tmpPath);
        } catch {
          // ignore
        }
      }
      logLine('WARN', 'session', 'Failed to write last-session.json', err);
    }
  };

  writeChain = writeChain.then(run, run);
  return writeChain.then(() => ({ ok: true }));
}

export async function clearLastSessionFile(): Promise<{ ok: boolean }> {
  const sessionPath = getSessionFilePath();
  try {
    if (fs.existsSync(sessionPath)) {
      await fs.promises.unlink(sessionPath);
    }
  } catch (err) {
    logLine('WARN', 'session', 'Failed to clear last-session.json', err);
  }
  return { ok: true };
}
