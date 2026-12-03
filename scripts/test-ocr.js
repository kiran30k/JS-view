const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const Module = require('module');

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jsview-ocr-test-'));

let createdWorkers = 0;
let terminatedWorkers = 0;

const origLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === 'electron') {
    return {
      app: {
        getPath: () => tmpDir,
      },
    };
  }
  const mod = origLoad.apply(this, arguments);
  if (request === 'tesseract.js') {
    const origCreateWorker = mod.createWorker;
    return {
      ...mod,
      createWorker: async (...args) => {
        createdWorkers += 1;
        const worker = await origCreateWorker(...args);
        const origTerminate = worker.terminate.bind(worker);
        worker.terminate = async (...tArgs) => {
          terminatedWorkers += 1;
          return origTerminate(...tArgs);
        };
        return worker;
      },
    };
  }
  return mod;
};

const { initDatabase, getDb, closeDatabase } = require('../dist-electron/db/database');
const { importSongsFromFile } = require('../dist-electron/services/songImporter');

// Minimal valid 16x16 white PNG
const BLANK_PNG = Buffer.from(
  '89504e470d0a1a0a0000000d4948445200000010000000100802000000909168360000001549444154789c63f8ffff3f0318881218881218881200f23003fde6418b160000000049454e44ae426082',
  'hex'
);

(async () => {
  try {
    await initDatabase();
    const book = getDb().prepare('SELECT id FROM songbooks LIMIT 1').get();
    assert.ok(book && book.id);

    const pngPath = path.join(tmpDir, 'blank.png');
    fs.writeFileSync(pngPath, BLANK_PNG);

    // Run OCR 4 times consecutively and check worker termination + memory stability
    const rssSamples = [];
    for (let i = 0; i < 4; i++) {
      const res = await importSongsFromFile(pngPath, book.id, `OCR Run ${i + 1}`);
      assert.strictEqual(res.imported, 0);
      assert.ok(res.errors.length > 0);
      rssSamples.push(Math.round(process.memoryUsage().rss / (1024 * 1024)));
    }

    assert.strictEqual(createdWorkers, 4, `Expected 4 workers created, got ${createdWorkers}`);
    assert.strictEqual(terminatedWorkers, 4, `Expected 4 workers terminated, got ${terminatedWorkers}`);

    // Corrupt image: worker.recognize throws, but finally must still call worker.terminate()
    const corruptPath = path.join(tmpDir, 'corrupt.png');
    fs.writeFileSync(corruptPath, Buffer.from('not a real png', 'utf-8'));
    let threw = false;
    try {
      await importSongsFromFile(corruptPath, book.id, 'Corrupt OCR');
    } catch {
      threw = true;
    }
    assert.strictEqual(threw, true, 'Expected corrupt PNG to throw during OCR');
    assert.strictEqual(createdWorkers, 5);
    assert.strictEqual(terminatedWorkers, 5, 'Expected worker.terminate() to run even when recognize throws');

    console.log('OCR worker leak tests PASSED:', {
      createdWorkers,
      terminatedWorkers,
      rssMB: rssSamples,
    });
  } finally {
    closeDatabase();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
})();
