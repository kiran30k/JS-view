const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const Module = require('module');

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jsview-session-test-'));

let openedWindowCount = 0;
class FakeBrowserWindow {
  constructor() {
    openedWindowCount += 1;
  }
}

const origLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === 'electron') {
    return {
      app: {
        getPath: () => tmpDir,
        getVersion: () => '1.0.0-test',
      },
      BrowserWindow: FakeBrowserWindow,
      screen: {
        getPrimaryDisplay: () => ({
          id: 1,
          label: 'Primary',
          bounds: { x: 0, y: 0, width: 1920, height: 1080 },
          size: { width: 1920, height: 1080 },
          scaleFactor: 1,
        }),
        getAllDisplays: () => [
          {
            id: 1,
            label: 'Primary',
            bounds: { x: 0, y: 0, width: 1920, height: 1080 },
            size: { width: 1920, height: 1080 },
            scaleFactor: 1,
          },
        ],
      },
    };
  }
  return origLoad.apply(this, arguments);
};

const { initDatabase, closeDatabase } = require('../dist-electron/db/database');
const { DisplayManager } = require('../dist-electron/services/displayManager');
const {
  getSessionFilePath,
  parseLastSessionValue,
  readLastSessionFile,
  saveLastSessionFile,
  clearLastSessionFile,
} = require('../dist-electron/services/sessionService');
const { getLogFilePath } = require('../dist-electron/services/logService');

(async () => {
  try {
    await initDatabase();

    // 1. Save a session snapshot atomically to last-session.json
    const snapshot = {
      savedAt: new Date().toISOString(),
      nav: 'songs',
      selectedOutput: 'projector1',
      outputs: {
        projector1: {
          currentSlide: {
            id: 'song-10-st-1',
            sourceType: 'song',
            title: 'Grace Greater Than Our Sin',
            body: 'Marvelous grace of our loving Lord',
            reference: 'Song 10 • Verse 1',
            language: 'en',
          },
          slideQueue: [
            {
              id: 'song-10-st-1',
              sourceType: 'song',
              title: 'Grace Greater Than Our Sin',
              body: 'Marvelous grace of our loving Lord',
              reference: 'Song 10 • Verse 1',
              language: 'en',
            },
            {
              id: 'song-10-st-2',
              sourceType: 'song',
              title: 'Grace Greater Than Our Sin',
              body: 'Grace that exceeds our sin and our guilt',
              reference: 'Song 10 • Verse 2',
              language: 'en',
            },
          ],
          queueIndex: 0,
        },
      },
    };

    await saveLastSessionFile(snapshot);
    assert(fs.existsSync(getSessionFilePath()), 'last-session.json should exist');

    // 2. Read back across simulated restart
    const restored = readLastSessionFile();
    assert(restored, 'last-session.json should persist');
    assert.strictEqual(restored.nav, 'songs');
    assert.strictEqual(restored.outputs.projector1.currentSlide.title, 'Grace Greater Than Our Sin');

    // 3. Restore into DisplayManager and verify projectors do NOT auto-open
    const dm = new DisplayManager(path.join(__dirname, '../dist-electron/preload.js'), false);
    assert.strictEqual(dm.getState().outputs.projector1.isLive, false);

    dm.restoreOutputSlides(
      'projector1',
      restored.outputs.projector1.currentSlide,
      restored.outputs.projector1.slideQueue,
      restored.outputs.projector1.queueIndex
    );

    const state = dm.getState();
    assert.strictEqual(openedWindowCount, 0, 'Restoring session must NEVER auto-open projector windows');
    assert.strictEqual(state.outputs.projector1.isLive, false, 'Projector 1 must remain closed until operator opens it');
    assert.strictEqual(state.outputs.projector1.currentSlide?.title, 'Grace Greater Than Our Sin');
    assert.strictEqual(state.outputs.projector1.nextSlide?.id, 'song-10-st-2');

    // 4. Corrupt / half-written / invalid last-session.json must be ignored safely with a WARN log line
    fs.writeFileSync(getSessionFilePath(), '{half-written-json', 'utf-8');
    assert.strictEqual(readLastSessionFile(), null, 'Corrupt file should return null');
    assert.strictEqual(parseLastSessionValue('{"nav":"songs"}'), null, 'Invalid shape should return null');
    const logContent = fs.readFileSync(getLogFilePath(), 'utf-8');
    assert.ok(logContent.includes('Ignoring corrupt last_session JSON'), 'Corrupt JSON warning should be logged');
    assert.ok(logContent.includes('Ignoring invalid last_session shape'), 'Invalid shape warning should be logged');

    await clearLastSessionFile();
    assert.strictEqual(fs.existsSync(getSessionFilePath()), false, 'clearLastSessionFile should remove file');

    console.log('test-session-recovery.js passed');
  } finally {
    closeDatabase();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
})();
