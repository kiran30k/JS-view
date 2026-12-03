import crypto from 'crypto';

export interface ObsSyncStore {
  get(key: string): Promise<string | null>;
  set(key: string, value: string, ttlSeconds: number): Promise<void>;
}

const MAX_BODY_BYTES = 64 * 1024;
const ROOM_TTL_SECONDS = 24 * 60 * 60; // 24 hours
const MIN_ROOM_LENGTH = 16;
const memoryStore = new Map<string, string>();

function constantTimeEqual(a: string, b: string): boolean {
  const digestA = crypto.createHash('sha256').update(a).digest();
  const digestB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(digestA, digestB);
}

function getCorsHeaders(req: Request): Record<string, string> {
  const reqOrigin = req.headers.get('origin') || '';
  let selfOrigin = '';
  try {
    selfOrigin = new URL(req.url).origin;
  } catch {
    selfOrigin = '';
  }

  const configured = (process.env.OBS_SYNC_ALLOWED_ORIGIN || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  const allowLocalOrigins =
    process.env.NODE_ENV !== 'production' || process.env.OBS_SYNC_ALLOW_LOCAL_ORIGINS === '1';

  let allowedOrigin = selfOrigin;
  if (reqOrigin) {
    const isLocalhost = /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/i.test(reqOrigin);
    if (reqOrigin === selfOrigin || configured.includes(reqOrigin) || (allowLocalOrigins && isLocalhost)) {
      allowedOrigin = reqOrigin;
    } else if (configured.length > 0) {
      allowedOrigin = configured[0];
    }
  } else if (configured.length > 0) {
    allowedOrigin = configured[0];
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Cache-Control': 'no-store, max-age=0',
  };
  if (allowedOrigin) {
    headers['Access-Control-Allow-Origin'] = allowedOrigin;
    headers['Vary'] = 'Origin';
  }
  return headers;
}

function getRoom(req: Request): string {
  const url = new URL(req.url);
  return (url.searchParams.get('room') || '').replace(/[^a-zA-Z0-9_-]/g, '');
}

function resolveStore(storeOverride?: ObsSyncStore): ObsSyncStore | null {
  if (storeOverride) return storeOverride;

  const restUrl = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
  const restToken = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;

  if (restUrl && restToken) {
    const endpoint = restUrl.replace(/\/$/, '');
    return {
      async get(key: string): Promise<string | null> {
        const res = await fetch(endpoint, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${restToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(['GET', key]),
        });
        if (!res.ok) throw new Error(`Redis GET failed (${res.status})`);
        const data = (await res.json()) as { result?: string | null };
        return data.result ?? null;
      },
      async set(key: string, value: string, ttlSeconds: number): Promise<void> {
        const res = await fetch(endpoint, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${restToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(['SET', key, value, 'EX', ttlSeconds]),
        });
        if (!res.ok) throw new Error(`Redis SET failed (${res.status})`);
      },
    };
  }

  if (process.env.NODE_ENV !== 'production' || process.env.OBS_SYNC_ALLOW_MEMORY === '1') {
    console.warn('[obs-sync] Redis env vars not set; using in-memory fallback (non-persistent).');
    return {
      async get(key: string) {
        return memoryStore.get(key) ?? null;
      },
      async set(key: string, value: string) {
        memoryStore.set(key, value);
      },
    };
  }

  return null;
}

export function createObsSyncHandler(storeOverride?: ObsSyncStore) {
  return async function handleObsSync(req: Request): Promise<Response> {
    const headers = getCorsHeaders(req);

    if (req.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers });
    }

    if (req.method !== 'GET' && req.method !== 'POST') {
      return new Response(JSON.stringify({ ok: false, error: 'Method not allowed' }), {
        status: 405,
        headers,
      });
    }

    const room = getRoom(req);
    if (!room || room.length < MIN_ROOM_LENGTH) {
      return new Response(
        JSON.stringify({
          ok: false,
          error: `Invalid or missing room parameter. Room ID must be at least ${MIN_ROOM_LENGTH} characters ([a-zA-Z0-9_-]).`,
        }),
        { status: 400, headers }
      );
    }

    const redisKey = `obs-sync:${room}`;

    if (req.method === 'GET') {
      const store = resolveStore(storeOverride);
      if (!store) {
        return new Response(JSON.stringify({ ok: false, error: 'storage not configured' }), {
          status: 503,
          headers,
        });
      }
      try {
        const data = await store.get(redisKey);
        return new Response(data || JSON.stringify({ empty: true }), { status: 200, headers });
      } catch (err: unknown) {
        return new Response(
          JSON.stringify({ ok: false, error: err instanceof Error ? err.message : 'Storage read failed' }),
          { status: 503, headers }
        );
      }
    }

    // POST order: token configured (503) -> token valid (401) -> body size (413) -> JSON (400) -> storage (503) -> write (200)
    const expectedToken = process.env.OBS_SYNC_TOKEN;
    if (!expectedToken) {
      return new Response(
        JSON.stringify({ ok: false, error: 'Server misconfigured: OBS_SYNC_TOKEN is not set' }),
        { status: 503, headers }
      );
    }

    const authHeader = req.headers.get('authorization') || '';
    const match = authHeader.match(/^Bearer\s+(.+)$/i);
    if (!match || !constantTimeEqual(match[1], expectedToken)) {
      return new Response(JSON.stringify({ ok: false, error: 'Unauthorized' }), { status: 401, headers });
    }

    const contentLength = Number(req.headers.get('content-length') || 0);
    if (contentLength > MAX_BODY_BYTES) {
      return new Response(JSON.stringify({ ok: false, error: 'Payload too large (max 64 KB)' }), {
        status: 413,
        headers,
      });
    }

    const body = await req.text();
    if (new TextEncoder().encode(body).length > MAX_BODY_BYTES) {
      return new Response(JSON.stringify({ ok: false, error: 'Payload too large (max 64 KB)' }), {
        status: 413,
        headers,
      });
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(body);
    } catch {
      return new Response(JSON.stringify({ ok: false, error: 'Invalid JSON body' }), { status: 400, headers });
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return new Response(JSON.stringify({ ok: false, error: 'JSON body must be an object' }), {
        status: 400,
        headers,
      });
    }

    const store = resolveStore(storeOverride);
    if (!store) {
      return new Response(JSON.stringify({ ok: false, error: 'storage not configured' }), {
        status: 503,
        headers,
      });
    }

    try {
      await store.set(redisKey, body, ROOM_TTL_SECONDS);
      return new Response(JSON.stringify({ ok: true, room }), { status: 200, headers });
    } catch (err: unknown) {
      return new Response(
        JSON.stringify({ ok: false, error: err instanceof Error ? err.message : 'Storage write failed' }),
        { status: 503, headers }
      );
    }
  };
}

const defaultHandler = createObsSyncHandler();

export function OPTIONS(req: Request) {
  return defaultHandler(req);
}
export function GET(req: Request) {
  return defaultHandler(req);
}
export function POST(req: Request) {
  return defaultHandler(req);
}
export function PUT(req: Request) {
  return defaultHandler(req);
}
export function PATCH(req: Request) {
  return defaultHandler(req);
}
export function DELETE(req: Request) {
  return defaultHandler(req);
}
