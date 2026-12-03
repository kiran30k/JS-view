const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const Module = require('module');

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jsview-ocr-test-'));

let createdWorkers = 0;
let terminatedWorkers = 0;
const workerLangCalls = [];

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
        workerLangCalls.push(args[0]);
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

// Valid 64x32 24-bit uncompressed white BMP
function createWhiteBmp(width, height) {
  const rowSize = Math.ceil((width * 3) / 4) * 4;
  const pixelArraySize = rowSize * height;
  const fileSize = 54 + pixelArraySize;
  const buf = Buffer.alloc(fileSize, 0xff);
  buf.write('BM', 0, 'ascii');
  buf.writeUInt32LE(fileSize, 2);
  buf.writeUInt32LE(0, 6);
  buf.writeUInt32LE(54, 10);
  buf.writeUInt32LE(40, 14);
  buf.writeInt32LE(width, 18);
  buf.writeInt32LE(height, 22);
  buf.writeUInt16LE(1, 26);
  buf.writeUInt16LE(24, 28);
  buf.writeUInt32LE(0, 30);
  buf.writeUInt32LE(pixelArraySize, 34);
  buf.writeInt32LE(2835, 38);
  buf.writeInt32LE(2835, 42);
  buf.writeUInt32LE(0, 46);
  buf.writeUInt32LE(0, 50);
  return buf;
}

(async () => {
  try {
    await initDatabase();
    const book = getDb().prepare('SELECT id FROM songbooks LIMIT 1').get();
    assert.ok(book && book.id);

    const bmpPath = path.join(tmpDir, 'blank.bmp');
    fs.writeFileSync(bmpPath, createWhiteBmp(64, 32));

    // Run OCR 4 times consecutively and check worker termination + memory stability
    const rssSamples = [];
    for (let i = 0; i < 4; i++) {
      const res = await importSongsFromFile(bmpPath, book.id, `OCR Run ${i + 1}`);
      assert.strictEqual(res.imported, 0);
      assert.ok(res.errors.length > 0);
      rssSamples.push(Math.round(process.memoryUsage().rss / (1024 * 1024)));
    }

    assert.strictEqual(createdWorkers, 4, `Expected 4 workers created, got ${createdWorkers}`);
    assert.strictEqual(terminatedWorkers, 4, `Expected 4 workers terminated, got ${terminatedWorkers}`);

    // Verify both OCR language modes ('eng+tel' default and 'tel' Telugu-only)
    await importSongsFromFile(bmpPath, book.id, 'OCR Lang Default', true, 'eng+tel');
    await importSongsFromFile(bmpPath, book.id, 'OCR Lang Telugu Only', true, 'tel');
    assert.deepStrictEqual(workerLangCalls[4], ['eng', 'tel']);
    assert.deepStrictEqual(workerLangCalls[5], ['tel']);
    assert.strictEqual(createdWorkers, 6);
    assert.strictEqual(terminatedWorkers, 6);

    console.log('OCR worker leak & language mode tests PASSED:', {
      createdWorkers,
      terminatedWorkers,
      langsTested: [workerLangCalls[4], workerLangCalls[5]],
      rssMB: rssSamples,
    });
  } finally {
    closeDatabase();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
})();
