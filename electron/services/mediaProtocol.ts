import fs from 'fs';
import path from 'path';
import { Readable } from 'stream';
import { getDb } from '../db/database';

const MIME_TYPES: Record<string, string> = {
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
  '.mkv': 'video/x-matroska',
  '.avi': 'video/x-msvideo',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.m4a': 'audio/mp4',
  '.aac': 'audio/aac',
  '.flac': 'audio/flac',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.bmp': 'image/bmp',
  '.svg': 'image/svg+xml',
};

function normalizeForCompare(p: string): string {
  const resolved = path.resolve(p);
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved;
}

function isWithinDir(filePath: string, dirPath: string): boolean {
  const rel = path.relative(normalizeForCompare(dirPath), normalizeForCompare(filePath));
  return rel !== '' && !rel.startsWith('..') && !path.isAbsolute(rel);
}

function getAllowedAssetDirs(): string[] {
  const dirs = [
    path.join(process.cwd(), 'assets'),
    path.join(__dirname, '../../dist/assets'),
  ];
  if (process.resourcesPath) {
    dirs.push(path.join(process.resourcesPath, 'assets'));
  }
  return dirs.filter((d) => fs.existsSync(d));
}

export function isAllowedMediaPath(resolvedPath: string): boolean {
  for (const dir of getAllowedAssetDirs()) {
    if (isWithinDir(resolvedPath, dir)) return true;
  }

  const target = normalizeForCompare(resolvedPath);
  const db = getDb();

  const mediaRows = db.prepare('SELECT file_path FROM media_files').all() as { file_path: string }[];
  for (const row of mediaRows) {
    if (row.file_path && normalizeForCompare(row.file_path) === target) return true;
  }

  const bgRows = db.prepare('SELECT value FROM backgrounds').all() as { value: string }[];
  for (const row of bgRows) {
    if (
      row.value &&
      !row.value.startsWith('#') &&
      !row.value.startsWith('linear-gradient') &&
      !row.value.startsWith('radial-gradient') &&
      !row.value.startsWith('http') &&
      row.value !== 'transparent' &&
      normalizeForCompare(row.value) === target
    ) {
      return true;
    }
  }

  const annRows = db.prepare("SELECT image_path FROM announcements WHERE image_path != ''").all() as {
    image_path: string;
  }[];
  for (const row of annRows) {
    if (row.image_path && normalizeForCompare(row.image_path) === target) return true;
  }

  return false;
}

export function resolveMediaRequestPath(requestUrl: string): string | null {
  let url: URL;
  try {
    url = new URL(requestUrl);
  } catch {
    return null;
  }
  if (url.protocol !== 'jsview-media:' || url.hostname !== 'local') {
    return null;
  }

  let decoded: string;
  try {
    decoded = decodeURIComponent(url.pathname);
  } catch {
    return null;
  }

  if (!decoded || decoded.includes('\0')) return null;

  // Reject path traversal segments before normalization
  const segments = decoded.split(/[\\/]+/).filter(Boolean);
  if (segments.includes('..') || segments.includes('.')) {
    return null;
  }

  let filePath = decoded;
  if (process.platform === 'win32' && /^\/[A-Za-z]:/.test(filePath)) {
    filePath = filePath.slice(1);
  }

  // Reject UNC paths
  if (filePath.startsWith('\\\\') || filePath.startsWith('//')) {
    return null;
  }

  const resolved = path.resolve(filePath);
  if (resolved.startsWith('\\\\')) {
    return null;
  }
  return resolved;
}

export function handleMediaRequest(request: Request): Response {
  const resolved = resolveMediaRequestPath(request.url);
  if (!resolved) {
    return new Response('Forbidden', { status: 403 });
  }

  if (!isAllowedMediaPath(resolved)) {
    return new Response('Forbidden', { status: 403 });
  }

  if (!fs.existsSync(resolved)) {
    return new Response('Not Found', { status: 404 });
  }

  const stat = fs.statSync(resolved);
  if (!stat.isFile()) {
    return new Response('Not Found', { status: 404 });
  }

  const ext = path.extname(resolved).toLowerCase();
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';
  const totalSize = stat.size;
  const rangeHeader = request.headers.get('range');

  if (rangeHeader) {
    const match = rangeHeader.match(/^bytes=(\d*)-(\d*)$/i);
    if (!match) {
      return new Response('Range Not Satisfiable', {
        status: 416,
        headers: { 'Content-Range': `bytes */${totalSize}` },
      });
    }
    const start = match[1] ? Number(match[1]) : 0;
    const end = match[2] ? Math.min(Number(match[2]), totalSize - 1) : totalSize - 1;

    if (Number.isNaN(start) || Number.isNaN(end) || start > end || start >= totalSize) {
      return new Response('Range Not Satisfiable', {
        status: 416,
        headers: { 'Content-Range': `bytes */${totalSize}` },
      });
    }

    const chunkSize = end - start + 1;
    const stream = fs.createReadStream(resolved, { start, end });
    return new Response(Readable.toWeb(stream) as ReadableStream, {
      status: 206,
      headers: {
        'Content-Type': contentType,
        'Content-Range': `bytes ${start}-${end}/${totalSize}`,
        'Accept-Ranges': 'bytes',
        'Content-Length': String(chunkSize),
      },
    });
  }

  const stream = fs.createReadStream(resolved);
  return new Response(Readable.toWeb(stream) as ReadableStream, {
    status: 200,
    headers: {
      'Content-Type': contentType,
      'Accept-Ranges': 'bytes',
      'Content-Length': String(totalSize),
    },
  });
}
