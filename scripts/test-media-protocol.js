const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const Module = require('module');

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jsview-media-proto-test-'));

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
const { handleMediaRequest } = require('../dist-electron/services/mediaProtocol');

function toMediaUrl(src) {
  const normalized = src.replace(/\\/g, '/');
  const encoded = normalized
    .split('/')
    .map((seg, idx) => (idx === 0 && /^[A-Za-z]:$/.test(seg) ? seg : encodeURIComponent(seg)))
    .join('/');
  return `jsview-media://local/${encoded.replace(/^\/+/, '')}`;
}

(async () => {
  try {
    await initDatabase();
    const db = getDb();

    const mediaDir = path.join(tmpDir, 'Media');
    fs.mkdirSync(mediaDir, { recursive: true });

    const pngPath = path.join(mediaDir, 'ఆరాధన పాట.png');
    const mp4Path = path.join(mediaDir, 'ఆరాధన పాట.mp4');
    fs.writeFileSync(
      pngPath,
      Buffer.from(
        '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082',
        'hex'
      )
    );
    fs.writeFileSync(mp4Path, Buffer.from('00000018667479706d703432000000006d70343269736f6d', 'hex'));

    // Register in backgrounds and media_files
    db.prepare('INSERT INTO backgrounds (name, category, value, is_builtin) VALUES (?, ?, ?, 0)').run(
      'Telugu BG',
      'custom',
      pngPath
    );
    db.prepare('INSERT INTO media_files (name, file_path, media_type, extension) VALUES (?, ?, ?, ?)').run(
      'Telugu Video',
      mp4Path,
      'video',
      '.mp4'
    );

    // 1. Allowed background with spaces & Telugu chars
    const bgRes = handleMediaRequest(new Request(toMediaUrl(pngPath)));
    assert.strictEqual(bgRes.status, 200);
    assert.strictEqual(bgRes.headers.get('content-type'), 'image/png');

    // 2. Allowed media_files video with Range request -> 206
    const vidRes = handleMediaRequest(new Request(toMediaUrl(mp4Path), { headers: { Range: 'bytes=0-7' } }));
    assert.strictEqual(vidRes.status, 206);
    assert.strictEqual(vidRes.headers.get('content-type'), 'video/mp4');
    assert.strictEqual(vidRes.headers.get('content-range'), 'bytes 0-7/24');

    // 3. Allowed bundled asset
    const assetPath = path.resolve('assets/bibles/en_kjv.json');
    const assetRes = handleMediaRequest(new Request(toMediaUrl(assetPath)));
    assert.strictEqual(assetRes.status, 200);

    // 4. Disallowed system file -> 403
    const winRes = handleMediaRequest(new Request('jsview-media://local/C:/Windows/win.ini'));
    assert.strictEqual(winRes.status, 403);

    // 5. Path traversal -> 403
    const travRes = handleMediaRequest(new Request('jsview-media://local/C:/Windows/../Windows/win.ini'));
    assert.strictEqual(travRes.status, 403);

    // 6. UNC path -> 403
    const uncRes = handleMediaRequest(new Request('jsview-media://local/%5C%5Cserver%5Cshare%5Cfile.png'));
    assert.strictEqual(uncRes.status, 403);

    console.log('jsview-media protocol tests PASSED');
  } finally {
    closeDatabase();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
})();
