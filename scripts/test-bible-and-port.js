const assert = require('assert');
const fs = require('fs');
const net = require('net');
const os = require('os');
const path = require('path');
const Module = require('module');

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jsview-bible-port-test-'));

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
const {
  ensureBibleBooksSeeded,
  searchBible,
  importBibleJson,
  getBibleVerificationReport,
} = require('../dist-electron/services/bibleService');
const { OverlayServer } = require('../dist-electron/services/overlayServer');
const { ObsService } = require('../dist-electron/services/obsService');

function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const port = srv.address().port;
      srv.close(() => resolve(port));
    });
  });
}

(async () => {
  let server = null;
  try {
    await initDatabase();
    ensureBibleBooksSeeded();
    const db = getDb();

    // 8c: Port validation tests
    const port = await getFreePort();
    server = new OverlayServer(port);
    await assert.rejects(() => server.start(80), /Invalid port/);
    await assert.rejects(() => server.start(70000), /Invalid port/);
    await assert.rejects(() => server.start(3948.5), /Invalid port/);

    await server.start(port);
    await assert.rejects(() => server.restart(80), /Invalid port/);
    assert.strictEqual(server.getPort(), port, 'Port should remain unchanged after rejected restart');

    const obs = new ObsService();
    assert.throws(() => obs.saveConfig({ port: 80 }), /Invalid OBS WebSocket port/);
    assert.throws(() => obs.saveConfig({ overlayPort: 70000 }), /Invalid OBS overlay port/);

    // 8d & 8e: Bible search & import cleanup tests
    const testJsonPath = path.join(tmpDir, 'test-bible.json');
    fs.writeFileSync(
      testJsonPath,
      JSON.stringify([
        { book: 1, chapter: 1, verse: 1, text: 'In the beginning' },
        { book: 23, chapter: 53, verse: 5, text: 'But he was wounded for our transgressions' },
        { book: 40, chapter: 17, verse: 8, text: 'And when they had lifted up their eyes' },
        { book: 43, chapter: 3, verse: 16, text: 'For God so loved the world' },
        { book: 50, chapter: 2, verse: 5, text: 'Let this mind be in you' },
        { book: 62, chapter: 4, verse: 8, text: 'God is love' },
        { book: 13, chapter: 20, verse: 8, text: 'And this was killed by Jonathan>' },
        { book: 14, chapter: 35, verse: 26, text: '\u200BNow the rest of the acts' },
        { book: 14, chapter: 35, verse: 27, text: '' },
      ]),
      'utf-8'
    );

    const imp = importBibleJson(testJsonPath, 'KJV');
    assert.strictEqual(imp.imported, 9);

    const is535 = searchBible('KJV', 'Is 53:5');
    assert.strictEqual(is535.length, 1);
    assert.strictEqual(is535[0].book_number, 23, 'Is 53:5 must resolve to Isaiah (23), not Genesis (1)');

    const phil25 = searchBible('KJV', 'Phil 2:5');
    assert.strictEqual(phil25.length, 1);
    assert.strictEqual(phil25[0].book_number, 50, 'Phil 2:5 must resolve to Philippians (50)');

    const matt178 = searchBible('KJV', 'Matthew 17:8');
    assert.strictEqual(matt178.length, 1);
    assert.strictEqual(matt178[0].book_number, 40);

    const john316 = searchBible('KJV', 'John 3:16');
    assert.strictEqual(john316.length, 1);
    assert.strictEqual(john316[0].book_number, 43, 'John 3:16 must resolve to John (43), not 1 John (62)');

    const firstJohn48 = searchBible('KJV', '1 John 4:8');
    assert.strictEqual(firstJohn48.length, 1);
    assert.strictEqual(firstJohn48[0].book_number, 62);

    // 8e: Cleanup checks
    const strayRow = db
      .prepare("SELECT text FROM bible_verses WHERE translation='KJV' AND book_number=13 AND chapter=20 AND verse=8")
      .get();
    assert.strictEqual(strayRow.text, 'And this was killed by Jonathan');

    const zwspRow = db
      .prepare("SELECT text FROM bible_verses WHERE translation='KJV' AND book_number=14 AND chapter=35 AND verse=26")
      .get();
    assert.strictEqual(zwspRow.text, 'Now the rest of the acts');

    const emptyRow = db
      .prepare("SELECT text FROM bible_verses WHERE translation='KJV' AND book_number=14 AND chapter=35 AND verse=27")
      .get();
    assert.strictEqual(emptyRow.text, '');

    // 8f: Verification report requires 66 books, 1189 chapters, >31000 verses
    const report = getBibleVerificationReport();
    const kjvReport = report.find((r) => r.translation === 'KJV');
    assert.strictEqual(kjvReport.verificationStatus, 'Awaiting Verification');

    console.log('Bible search, cleanup, verification, and port tests PASSED');
  } finally {
    if (server) await server.stop();
    closeDatabase();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
})();
