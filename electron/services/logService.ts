import AdmZip from 'adm-zip';
import { app } from 'electron';
import fs from 'fs';
import os from 'os';
import path from 'path';

export const DEFAULT_MAX_LOG_BYTES = 1024 * 1024; // 1 MB
export const MAX_ROTATED_LOGS = 3;

const SENSITIVE_KEY_RE = /password|token|secret|room|authorization/i;

export function getLogsDir(): string {
  const dir = path.join(app.getPath('userData'), 'logs');
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return dir;
}

export function getLogFilePath(): string {
  return path.join(getLogsDir(), 'jsview.log');
}

export function redactSecrets(input: string, extraSecrets: string[] = []): string {
  let out = input
    .replace(/(Bearer\s+)[^\s"',;]+/gi, '$1[REDACTED]')
    .replace(/([?&](?:token|room|password|auth)=)[^&\s"']+/gi, '$1[REDACTED]')
    .replace(/("[a-zA-Z0-9_]*(?:password|token|secret|room|authorization)[a-zA-Z0-9_]*"\s*:\s*")([^"]*)(")/gi, '$1[REDACTED]$3');

  for (const secret of extraSecrets) {
    if (secret && secret.length >= 3) {
      out = out.split(secret).join('[REDACTED]');
    }
  }
  return out;
}

export function redactObject(value: unknown, extraSecrets: string[] = []): unknown {
  if (value === null || value === undefined) return value;
  if (typeof value === 'string') return redactSecrets(value, extraSecrets);
  if (Array.isArray(value)) return value.map((item) => redactObject(item, extraSecrets));
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_KEY_RE.test(k)) {
        out[k] = v ? '[REDACTED]' : '';
      } else {
        out[k] = redactObject(v, extraSecrets);
      }
    }
    return out;
  }
  return value;
}

export function rotateLogIfNeeded(logPath: string, maxBytes = DEFAULT_MAX_LOG_BYTES): void {
  if (!fs.existsSync(logPath)) return;
  try {
    const stat = fs.statSync(logPath);
    if (stat.size < maxBytes) return;

    for (let i = MAX_ROTATED_LOGS; i >= 1; i--) {
      const src = i === 1 ? logPath : `${logPath}.${i - 1}`;
      const dst = `${logPath}.${i}`;
      if (fs.existsSync(src)) {
        if (i === MAX_ROTATED_LOGS && fs.existsSync(dst)) {
          fs.unlinkSync(dst);
        }
        fs.renameSync(src, dst);
      }
    }
  } catch {
    // never crash on log rotation failure
  }
}

export function logLine(
  level: 'INFO' | 'WARN' | 'ERROR',
  source: string,
  message: string,
  detail?: unknown,
  maxBytes = DEFAULT_MAX_LOG_BYTES
): void {
  try {
    const logPath = getLogFilePath();
    rotateLogIfNeeded(logPath, maxBytes);
    const detailStr =
      detail === undefined
        ? ''
        : detail instanceof Error
        ? ` | ${detail.stack || detail.message}`
        : ` | ${typeof detail === 'string' ? detail : JSON.stringify(redactObject(detail))}`;
    const line = `[${new Date().toISOString()}] [${level}] [${source}] ${redactSecrets(message + detailStr)}\n`;
    fs.appendFileSync(logPath, line, 'utf-8');
  } catch {
    // never throw from logger
  }
}

let handlersInstalled = false;
export function installProcessErrorHandlers(): void {
  if (handlersInstalled) return;
  handlersInstalled = true;

  process.on('uncaughtException', (err) => {
    logLine('ERROR', 'main:uncaughtException', err.message || 'Uncaught exception', err);
  });

  process.on('unhandledRejection', (reason) => {
    const msg = reason instanceof Error ? reason.message : String(reason);
    logLine('ERROR', 'main:unhandledRejection', msg, reason);
  });
}

export interface DiagnosticsInput {
  appVersion: string;
  electronVersion?: string;
  displays?: unknown[];
  settings?: unknown;
  obsConfig?: unknown;
  extraSecrets?: string[];
}

export function exportDiagnosticsZip(
  destZipPath: string,
  input: DiagnosticsInput
): { ok: boolean; path?: string; sizeBytes?: number; error?: string } {
  const tmpPath = `${destZipPath}.tmp`;
  try {
    const extraSecrets = (input.extraSecrets || []).filter(Boolean);
    const zip = new AdmZip();

    const systemInfo = {
      exportedAt: new Date().toISOString(),
      appVersion: input.appVersion,
      electronVersion: input.electronVersion || process.versions.electron || 'unknown',
      nodeVersion: process.versions.node,
      os: {
        platform: process.platform,
        release: os.release(),
        arch: os.arch(),
      },
      displays: redactObject(input.displays || [], extraSecrets),
      settings: redactObject(input.settings || {}, extraSecrets),
      obsConfig: redactObject(input.obsConfig || {}, extraSecrets),
    };

    zip.addFile('system-info.json', Buffer.from(JSON.stringify(systemInfo, null, 2), 'utf-8'));

    const logsDir = getLogsDir();
    if (fs.existsSync(logsDir)) {
      for (const name of fs.readdirSync(logsDir)) {
        if (!name.startsWith('jsview.log')) continue;
        const fullPath = path.join(logsDir, name);
        if (!fs.statSync(fullPath).isFile()) continue;
        const content = fs.readFileSync(fullPath, 'utf-8');
        zip.addFile(`logs/${name}`, Buffer.from(redactSecrets(content, extraSecrets), 'utf-8'));
      }
    }

    zip.writeZip(tmpPath);
    fs.renameSync(tmpPath, destZipPath);
    const stat = fs.statSync(destZipPath);
    return { ok: true, path: destZipPath, sizeBytes: stat.size };
  } catch (err: unknown) {
    if (fs.existsSync(tmpPath)) {
      try {
        fs.unlinkSync(tmpPath);
      } catch {
        // ignore
      }
    }
    return { ok: false, error: err instanceof Error ? err.message : 'Diagnostics export failed' };
  }
}
