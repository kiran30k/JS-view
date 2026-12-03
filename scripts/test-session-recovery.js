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

const { initDatabase, getDb, closeDatabase } = require('../dist-electron/db/database');
const { DisplayManager } = require('../dist-electron/services/displayManager');
const { parseLastSessionValue } = require('../dist-electron/services/sessionService');
const { getLogFilePath } = require('../dist-electron/services/logService');

(async () => {
  try {
    await initDatabase();
    const db = getDb();

    // 1. Save a session snapshot into app_settings ('last_session')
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

    db.prepare(
      "INSERT OR REPLACE INTO app_settings (key, value, updated_at) VALUES ('last_session', ?, datetime('now'))"
    ).run(JSON.stringify(snapshot));

    // 2. Re-open database (simulates app restart) and read snapshot
    closeDatabase();
    await initDatabase();
    const row = getDb()
      .prepare("SELECT value FROM app_settings WHERE key = 'last_session'")
      .get();
    assert(row && row.value, 'last_session should persist across DB restart');
    const restored = JSON.parse(row.value);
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

    // 4. Corrupt / half-written / invalid last_session JSON must be ignored safely with a WARN log line
    assert.strictEqual(parseLastSessionValue('{half-written-json'), null, 'Corrupt JSON should return null');
    assert.strictEqual(parseLastSessionValue('{"nav":"songs"}'), null, 'Invalid shape should return null');
    const logContent = fs.readFileSync(getLogFilePath(), 'utf-8');
    assert.ok(logContent.includes('Ignoring corrupt last_session JSON'), 'Corrupt JSON warning should be logged');
    assert.ok(logContent.includes('Ignoring invalid last_session shape'), 'Invalid shape warning should be logged');

    console.log('test-session-recovery.js passed');
  } finally {
    closeDatabase();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
})();
