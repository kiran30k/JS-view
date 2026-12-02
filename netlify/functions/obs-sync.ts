import { getStore } from '@netlify/blobs';

const memoryFallback = new Map<string, string>();

export default async (req: Request) => {
  const url = new URL(req.url);
  const room = (url.searchParams.get('room') || 'jehovah-shammah').replace(/[^a-zA-Z0-9_-]/g, '');

  const headers = {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Cache-Control': 'no-store, max-age=0',
  };

  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers });
  }

  let store: ReturnType<typeof getStore> | null = null;
  try {
    store = getStore('jsview-obs-sync');
  } catch {
    store = null;
  }

  if (req.method === 'POST') {
    try {
      const body = await req.text();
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
