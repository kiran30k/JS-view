import { getStore } from '@netlify/blobs';

const memoryFallback = new Map<string, string>();
const MAX_BODY_BYTES = 64 * 1024;

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export default async (req: Request) => {
  const url = new URL(req.url);
  // Room IDs must be explicitly provided and should be long, random unguessable strings.
  const room = (url.searchParams.get('room') || '').replace(/[^a-zA-Z0-9_-]/g, '');

  const headers = {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Cache-Control': 'no-store, max-age=0',
  };

  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers });
  }

  if (!room) {
    return new Response(
      JSON.stringify({ ok: false, error: 'Missing room parameter. Configure a long, random room ID.' }),
      { status: 400, headers }
    );
  }

  let store: ReturnType<typeof getStore> | null = null;
  try {
    store = getStore('jsview-obs-sync');
  } catch {
    store = null;
  }

  if (req.method === 'POST') {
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

    try {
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

      if (store) {
        await store.set(room, body);
      } else {
        memoryFallback.set(room, body);
      }
      return new Response(JSON.stringify({ ok: true, room }), { status: 200, headers });
    } catch (err: unknown) {
      return new Response(
        JSON.stringify({ ok: false, error: err instanceof Error ? err.message : 'Failed to save state' }),
        { status: 500, headers }
      );
    }
  }

  if (req.method === 'GET') {
    try {
      let data: string | null = null;
      if (store) {
        data = await store.get(room, { type: 'text' });
      } else {
        data = memoryFallback.get(room) || null;
      }
      return new Response(data || JSON.stringify({ empty: true }), { status: 200, headers });
    } catch {
      return new Response(JSON.stringify({ empty: true }), { status: 200, headers });
    }
  }

  return new Response(JSON.stringify({ error: 'Method not allowed' }), { status: 405, headers });
};
