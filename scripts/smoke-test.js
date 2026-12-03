const assert = require('assert');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const Module = require('module');
const { WebSocket } = require('ws');
const XLSX = require('xlsx');
const esbuild = require('esbuild');

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jsview-smoke-'));

// Stub electron.app.getPath('userData') so main-process services run headless in Node
const origLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === 'electron') {
    return {
      app: {
        getPath: () => tmpDir,
      },
    };
  }
  return origLoad.apply(this, arguments);
};

const { initDatabase, getDb, closeDatabase } = require('../dist-electron/db/database');
const { seedBuiltinBiblesIfEmpty, searchBible, getBibleStats } = require('../dist-electron/services/bibleService');
const {
  importSongsFromFile,
  parseLyricsIntoStanzas,
  parsePlainTextSongbook,
} = require('../dist-electron/services/songImporter');
const { createFullBackup, restoreFullBackup } = require('../dist-electron/services/backupService');
const { OverlayServer } = require('../dist-electron/services/overlayServer');

const SONG_FIXTURE = `12. Amazing Grace
1. Amazing grace how sweet the sound
That saved a wretch like me

2. Twas grace that taught my heart to fear
And grace my fears relieved

Chorus: Praise the Lord
Praise Him always

13. How Great Thou Art
1. O Lord my God when I in awesome wonder
Consider all the worlds`;

async function testDbAndBibles() {
  await initDatabase();
  seedBuiltinBiblesIfEmpty();
  const stats = getBibleStats();
  const kjv = stats.find((s) => s.translation === 'KJV')?.versesCount;
  const teOv = stats.find((s) => s.translation === 'TE_OV')?.versesCount;
  assert.strictEqual(kjv, 31102, `Expected 31102 KJV verses, got ${kjv}`);
  assert.strictEqual(teOv, 31102, `Expected 31102 TE_OV verses, got ${teOv}`);

  const r1 = searchBible('KJV', 'Matthew 17:8');
  assert.strictEqual(r1.length, 1, 'Expected 1 verse for Matthew 17:8');
  assert.ok(r1[0].text.toLowerCase().includes('jesus only'), 'Unexpected text for Matthew 17:8');

  const r2 = searchBible('KJV', '1 John 4:8');
  assert.strictEqual(r2.length, 1, 'Expected 1 verse for 1 John 4:8');
  assert.ok(r2[0].text.toLowerCase().includes('god is love'), 'Unexpected text for 1 John 4:8');

  const r3 = searchBible('KJV', 'Psalms 23');
  assert.strictEqual(r3.length, 6, `Expected 6 verses for Psalms 23, got ${r3.length}`);

  const r4 = searchBible('TE_OV', 'మత్తయి 17:8');
  assert.strictEqual(r4.length, 1, 'Expected 1 verse for Telugu reference మత్తయి 17:8');
}

async function testSongImports() {
  const parsed = parsePlainTextSongbook(SONG_FIXTURE);
  assert.strictEqual(parsed.length, 2);
  assert.strictEqual(parseLyricsIntoStanzas(parsed[0].lyrics).length, 3);
  assert.strictEqual(parseLyricsIntoStanzas(parsed[1].lyrics).length, 1);

  const book = getDb().prepare('SELECT id FROM songbooks LIMIT 1').get();
  assert.ok(book && book.id);

  const txtPath = path.join(tmpDir, 'fixture.txt');
  fs.writeFileSync(txtPath, SONG_FIXTURE, 'utf-8');
  const first = await importSongsFromFile(txtPath, book.id, 'Smoke TXT');
  assert.strictEqual(first.imported, 2);
  assert.strictEqual(first.skipped, 0);

  const second = await importSongsFromFile(txtPath, book.id, 'Smoke TXT');
  assert.strictEqual(second.imported, 0);
  assert.strictEqual(second.skipped, 2);
  assert.strictEqual(second.duplicatesSkipped, 2);

  const csvPath = path.join(tmpDir, 'smoke.csv');
  fs.writeFileSync(csvPath, 'song_number,title,lyrics\n301,CSV Song,"Line 1\nLine 2"\n', 'utf-8');
  const csvRes = await importSongsFromFile(csvPath, book.id, 'Smoke CSV');
  assert.strictEqual(csvRes.imported, 1);

  const jsonPath = path.join(tmpDir, 'smoke.json');
  fs.writeFileSync(
    jsonPath,
    JSON.stringify([{ song_number: '302', title: 'JSON Song', lyrics: 'JSON Line 1' }]),
    'utf-8'
  );
  const jsonRes = await importSongsFromFile(jsonPath, book.id, 'Smoke JSON');
  assert.strictEqual(jsonRes.imported, 1);

  const xlsxPath = path.join(tmpDir, 'smoke.xlsx');
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.json_to_sheet([{ song_number: '303', title: 'XLSX Song', lyrics: 'XLSX Line 1' }]);
  XLSX.utils.book_append_sheet(wb, ws, 'Songs');
  XLSX.writeFile(wb, xlsxPath);
  const xlsxRes = await importSongsFromFile(xlsxPath, book.id, 'Smoke XLSX');
  assert.strictEqual(xlsxRes.imported, 1);
}

async function testBackupRestore() {
  const beforeSongs = getDb().prepare('SELECT COUNT(*) as c FROM songs').get().c;
  assert.ok(beforeSongs >= 5);
  const zipPath = path.join(tmpDir, 'smoke-backup.zip');
  const bkp = createFullBackup(zipPath);
  assert.ok(bkp.ok && bkp.sizeBytes > 0);

  getDb().prepare('DELETE FROM songs').run();
  assert.strictEqual(getDb().prepare('SELECT COUNT(*) as c FROM songs').get().c, 0);

  const rst = await restoreFullBackup(zipPath);
  assert.ok(rst.ok, rst.error);
  const afterSongs = getDb().prepare('SELECT COUNT(*) as c FROM songs').get().c;
  assert.strictEqual(afterSongs, beforeSongs);
}

async function testOverlayServer() {
  const s1 = new OverlayServer(14948);
  const s2 = new OverlayServer(14948);
  await s1.start();

  let errCode = null;
  try {
    await s2.start();
    throw new Error('Expected EADDRINUSE');
  } catch (e) {
    errCode = e.code;
  }
  assert.strictEqual(errCode, 'EADDRINUSE');

  const ws = new WebSocket('ws://127.0.0.1:14948/ws');
  await new Promise((res, rej) => {
    ws.on('open', res);
    ws.on('error', rej);
  });

  const t0 = Date.now();
  const newPort = await s1.restart(14949);
  const elapsed = Date.now() - t0;
  assert.strictEqual(newPort, 14949);
  assert.ok(elapsed < 1000, `Restart took ${elapsed}ms (>= 1000ms)`);

  const status = await new Promise((res, rej) => {
    http.get('http://127.0.0.1:14949/overlay/obs', (r) => {
      r.resume();
      res(r.statusCode);
    }).on('error', rej);
  });
  assert.strictEqual(status, 200);

  await s1.stop();
  await s2.stop();
}

async function testVercelObsSync() {
  const outFile = path.join(process.cwd(), '.smoke-obs-sync.cjs');
  esbuild.buildSync({
    entryPoints: [path.join(process.cwd(), 'api/obs-sync.ts')],
    bundle: false,
    platform: 'node',
    format: 'cjs',
    outfile: outFile,
  });

  const origToken = process.env.OBS_SYNC_TOKEN;
  const origNodeEnv = process.env.NODE_ENV;
  const origRedisUrl = process.env.UPSTASH_REDIS_REST_URL;
  const origRedisToken = process.env.UPSTASH_REDIS_REST_TOKEN;
  const origKvUrl = process.env.KV_REST_API_URL;
  const origKvToken = process.env.KV_REST_API_TOKEN;
  const origAllowMem = process.env.OBS_SYNC_ALLOW_MEMORY;
  const origAllowedOrigin = process.env.OBS_SYNC_ALLOWED_ORIGIN;
  const origAllowLocal = process.env.OBS_SYNC_ALLOW_LOCAL_ORIGINS;

  try {
    const { createObsSyncHandler, GET: defaultGet, POST: defaultPost } = require(outFile);
    const fakeMap = new Map();
    let lastTtl = 0;
    const fakeStore = {
      async get(k) {
        return fakeMap.get(k) ?? null;
      },
      async set(k, v, ttl) {
        lastTtl = ttl;
        fakeMap.set(k, v);
      },
    };
    const handler = createObsSyncHandler(fakeStore);

    const validRoom = 'smoke_room_123456';

    // 405 on unsupported method
    let r = await handler(new Request(`https://x.test/api/obs-sync?room=${validRoom}`, { method: 'PUT' }));
    assert.strictEqual(r.status, 405);

    // 400 missing room + CORS checks
    r = await handler(
      new Request('https://x.test/api/obs-sync', {
        method: 'GET',
        headers: { Origin: 'https://x.test' },
      })
    );
    assert.strictEqual(r.status, 400);
    assert.strictEqual(r.headers.get('access-control-allow-origin'), 'https://x.test');

    // 400 short room (< 16 chars) and invalid chars on both GET and POST
    r = await handler(new Request('https://x.test/api/obs-sync?room=short123', { method: 'GET' }));
    assert.strictEqual(r.status, 400);
    const shortGetBody = await r.json();
    assert.ok(String(shortGetBody.error || '').includes('at least 16'));

    r = await handler(
      new Request('https://x.test/api/obs-sync?room=short123', {
        method: 'POST',
        headers: { Authorization: 'Bearer smoke-secret-token', 'Content-Type': 'application/json' },
        body: '{}',
      })
    );
    assert.strictEqual(r.status, 400);

    r = await handler(new Request('https://x.test/api/obs-sync?room=bad!%40%23room', { method: 'GET' }));
    assert.strictEqual(r.status, 400);

    // Localhost allowed in non-production
    process.env.NODE_ENV = 'development';
    delete process.env.OBS_SYNC_ALLOW_LOCAL_ORIGINS;
    r = await handler(
      new Request(`https://x.test/api/obs-sync?room=${validRoom}`, {
        method: 'OPTIONS',
        headers: { Origin: 'http://127.0.0.1:5173' },
      })
    );
    assert.strictEqual(r.status, 204);
    assert.strictEqual(r.headers.get('access-control-allow-origin'), 'http://127.0.0.1:5173');

    // Localhost blocked in production, listed origin allowed
    process.env.NODE_ENV = 'production';
    process.env.OBS_SYNC_ALLOWED_ORIGIN = 'https://custom.example';
    r = await handler(
      new Request(`https://x.test/api/obs-sync?room=${validRoom}`, {
        method: 'OPTIONS',
        headers: { Origin: 'http://127.0.0.1:5173' },
      })
    );
    assert.strictEqual(r.status, 204);
    assert.notStrictEqual(r.headers.get('access-control-allow-origin'), 'http://127.0.0.1:5173');

    r = await handler(
      new Request(`https://x.test/api/obs-sync?room=${validRoom}`, {
        method: 'OPTIONS',
        headers: { Origin: 'https://custom.example' },
      })
    );
    assert.strictEqual(r.status, 204);
    assert.strictEqual(r.headers.get('access-control-allow-origin'), 'https://custom.example');
    delete process.env.OBS_SYNC_ALLOWED_ORIGIN;

    // 503 storage not configured on GET in production when no Redis env vars
    delete process.env.UPSTASH_REDIS_REST_URL;
    delete process.env.UPSTASH_REDIS_REST_TOKEN;
    delete process.env.KV_REST_API_URL;
    delete process.env.KV_REST_API_TOKEN;
    delete process.env.OBS_SYNC_ALLOW_MEMORY;
    r = await defaultGet(new Request(`https://x.test/api/obs-sync?room=${validRoom}`, { method: 'GET' }));
    assert.strictEqual(r.status, 503);

    // POST without token must return 401 even when storage is unconfigured
    process.env.OBS_SYNC_TOKEN = 'smoke-secret-token';
    r = await defaultPost(new Request(`https://x.test/api/obs-sync?room=${validRoom}`, { method: 'POST', body: '{}' }));
    assert.strictEqual(r.status, 401);

    // POST with valid token and unconfigured storage returns 503
    r = await defaultPost(
      new Request(`https://x.test/api/obs-sync?room=${validRoom}`, {
        method: 'POST',
        headers: { Authorization: 'Bearer smoke-secret-token', 'Content-Type': 'application/json' },
        body: '{}',
      })
    );
    assert.strictEqual(r.status, 503);

    // 503 no OBS_SYNC_TOKEN
    delete process.env.OBS_SYNC_TOKEN;
    r = await handler(new Request(`https://x.test/api/obs-sync?room=${validRoom}`, { method: 'POST', body: '{}' }));
    assert.strictEqual(r.status, 503);

    // 401 bad token
    process.env.OBS_SYNC_TOKEN = 'smoke-secret-token';
    r = await handler(new Request(`https://x.test/api/obs-sync?room=${validRoom}`, { method: 'POST', body: '{}' }));
    assert.strictEqual(r.status, 401);

    // 413 > 64KB
    const big = JSON.stringify({ pad: 'a'.repeat(70000) });
    r = await handler(
      new Request(`https://x.test/api/obs-sync?room=${validRoom}`, {
        method: 'POST',
        headers: { Authorization: 'Bearer smoke-secret-token', 'Content-Type': 'application/json' },
        body: big,
      })
    );
    assert.strictEqual(r.status, 413);

    // 400 non-JSON
    r = await handler(
      new Request(`https://x.test/api/obs-sync?room=${validRoom}`, {
        method: 'POST',
        headers: { Authorization: 'Bearer smoke-secret-token', 'Content-Type': 'text/plain' },
        body: 'not-json',
      })
    );
    assert.strictEqual(r.status, 400);

    // 200 valid POST + GET with 24h TTL
    r = await handler(
      new Request(`https://x.test/api/obs-sync?room=${validRoom}`, {
        method: 'POST',
        headers: { Authorization: 'Bearer smoke-secret-token', 'Content-Type': 'application/json' },
        body: JSON.stringify({ obs: { isLive: true }, updatedAt: 999 }),
      })
    );
    assert.strictEqual(r.status, 200);
    assert.strictEqual(lastTtl, 86400);

    r = await handler(new Request(`https://x.test/api/obs-sync?room=${validRoom}`, { method: 'GET' }));
    assert.strictEqual(r.status, 200);
    const body = await r.json();
    assert.strictEqual(body.updatedAt, 999);
  } finally {
    if (origToken === undefined) delete process.env.OBS_SYNC_TOKEN;
    else process.env.OBS_SYNC_TOKEN = origToken;
    if (origNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = origNodeEnv;
    if (origRedisUrl === undefined) delete process.env.UPSTASH_REDIS_REST_URL;
    else process.env.UPSTASH_REDIS_REST_URL = origRedisUrl;
    if (origRedisToken === undefined) delete process.env.UPSTASH_REDIS_REST_TOKEN;
    else process.env.UPSTASH_REDIS_REST_TOKEN = origRedisToken;
    if (origKvUrl === undefined) delete process.env.KV_REST_API_URL;
    else process.env.KV_REST_API_URL = origKvUrl;
    if (origKvToken === undefined) delete process.env.KV_REST_API_TOKEN;
    else process.env.KV_REST_API_TOKEN = origKvToken;
    if (origAllowMem === undefined) delete process.env.OBS_SYNC_ALLOW_MEMORY;
    else process.env.OBS_SYNC_ALLOW_MEMORY = origAllowMem;
    if (origAllowedOrigin === undefined) delete process.env.OBS_SYNC_ALLOWED_ORIGIN;
    else process.env.OBS_SYNC_ALLOWED_ORIGIN = origAllowedOrigin;
    if (origAllowLocal === undefined) delete process.env.OBS_SYNC_ALLOW_LOCAL_ORIGINS;
    else process.env.OBS_SYNC_ALLOW_LOCAL_ORIGINS = origAllowLocal;
    fs.rmSync(outFile, { force: true });
  }
}

(async () => {
  try {
    await testDbAndBibles();
    await testSongImports();
    await testBackupRestore();
    await testOverlayServer();
    await testVercelObsSync();
    console.log('ALL SMOKE TESTS PASSED');
  } catch (err) {
    console.error('SMOKE TEST FAILED:', err);
    process.exitCode = 1;
  } finally {
    closeDatabase();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
})();
