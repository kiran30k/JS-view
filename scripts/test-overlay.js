const assert = require('assert');
const fs = require('fs');
const http = require('http');
const net = require('net');
const os = require('os');
const path = require('path');

const { OverlayServer } = require('../dist-electron/services/overlayServer');

function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      const port = addr.port;
      srv.close(() => resolve(port));
    });
  });
}

function httpGet(url) {
  return new Promise((resolve, reject) => {
    http.get(url, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        resolve({
          status: res.statusCode,
          headers: res.headers,
          body: Buffer.concat(chunks),
        });
      });
    }).on('error', reject);
  });
}

(async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jsview-overlay-test-'));
  const imgPath = path.join(tmpDir, 'test-bg.png');
  // Minimal 1x1 PNG bytes
  const pngBytes = Buffer.from(
    '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082',
    'hex'
  );
  fs.writeFileSync(imgPath, pngBytes);

  const port = await getFreePort();
  const server = new OverlayServer(port);
  await server.start(port);

  try {
    server.broadcast({
      outputId: 'obs',
      isLive: true,
      isBlack: false,
      isClear: false,
      currentSlide: null,
      style: {
        fontFamily: 'Inter',
        fontSize: 38,
        textColor: '#FFFFFF',
        accentColor: '#D4A853',
        backgroundColor: '#000000',
        backgroundType: 'image',
        backgroundValue: imgPath,
        textAlign: 'center',
        verticalAlign: 'bottom',
        lineSpacing: 1.4,
        showReference: true,
        textShadow: true,
        obsSeparateBg: {
          song: imgPath,
          bible: 'linear-gradient(135deg, #000, #111)',
          announcement: path.join(tmpDir, 'video.mp4'),
        },
      },
    });

    const stateRes = await httpGet(`http://127.0.0.1:${port}/api/state`);
    assert.strictEqual(stateRes.status, 200);
    const stateJson = JSON.parse(stateRes.body.toString('utf-8'));

    const bgUrl = stateJson.style.backgroundValue;
    assert.ok(
      bgUrl.startsWith(`http://127.0.0.1:${port}/bg/`),
      `Expected rewritten URL, got: ${bgUrl}`
    );
    assert.strictEqual(stateJson.style.obsSeparateBg.song, bgUrl);
    assert.strictEqual(stateJson.style.obsSeparateBg.bible, 'linear-gradient(135deg, #000, #111)');
    assert.strictEqual(stateJson.style.obsSeparateBg.announcement, 'transparent');

    // Fetch the rewritten image URL
    const imgRes = await httpGet(bgUrl);
    assert.strictEqual(imgRes.status, 200, `Expected 200 for ${bgUrl}, got ${imgRes.status}`);
    assert.ok(
      String(imgRes.headers['content-type'] || '').includes('image/png'),
      `Expected image/png content-type, got ${imgRes.headers['content-type']}`
    );
    assert.deepStrictEqual(imgRes.body, pngBytes);

    // Unknown token -> 404
    const unknownRes = await httpGet(`http://127.0.0.1:${port}/bg/unknown-token-123`);
    assert.strictEqual(unknownRes.status, 404);

    // Path traversal attempts -> 404
    const trav1 = await httpGet(`http://127.0.0.1:${port}/bg/..%2F..%2Fpackage.json`);
    assert.strictEqual(trav1.status, 404);
    const trav2 = await httpGet(`http://127.0.0.1:${port}/bg/../../package.json`);
    assert.strictEqual(trav2.status, 404);

    console.log('Overlay server background tests PASSED');
  } finally {
    await server.stop();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
})();
