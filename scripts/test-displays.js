const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const Module = require('module');

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jsview-displays-test-'));

const primaryDisplay = {
  id: 1,
  label: 'Primary Monitor',
  bounds: { x: 0, y: 0, width: 1920, height: 1080 },
  size: { width: 1920, height: 1080 },
  scaleFactor: 1,
};

const secondaryDisplay = {
  id: 2,
  label: 'Church Projector',
  bounds: { x: 1920, y: 0, width: 1920, height: 1080 },
  size: { width: 1920, height: 1080 },
  scaleFactor: 1,
};

let activeDisplays = [primaryDisplay, secondaryDisplay];
const createdWindows = [];

class FakeBrowserWindow {
  constructor(opts) {
    this._bounds = { x: opts.x || 0, y: opts.y || 0, width: opts.width || 800, height: opts.height || 600 };
    this._fullscreen = Boolean(opts.fullscreen);
    this._destroyed = false;
    this._handlers = {};
    this.loadedUrl = '';
    this.webContents = {
      setWindowOpenHandler: () => {},
      on: () => {},
      send: () => {},
    };
    createdWindows.push(this);
  }
  on(ev, cb) {
    this._handlers[ev] = cb;
  }
  loadURL(url) {
    this.loadedUrl = url;
  }
  loadFile() {}
  show() {}
  focus() {}
  close() {
    this._destroyed = true;
    if (this._handlers.closed) this._handlers.closed();
  }
  isDestroyed() {
    return this._destroyed;
  }
  isFullScreen() {
    return this._fullscreen;
  }
  setFullScreen(v) {
    this._fullscreen = Boolean(v);
  }
  getBounds() {
    return { ...this._bounds };
  }
  setBounds(b) {
    this._bounds = { ...b };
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
        getPrimaryDisplay: () => primaryDisplay,
        getAllDisplays: () => activeDisplays,
      },
    };
  }
  return origLoad.apply(this, arguments);
};

const { initDatabase, closeDatabase } = require('../dist-electron/db/database');
const { DisplayManager } = require('../dist-electron/services/displayManager');

(async () => {
  try {
    await initDatabase();
    const dm = new DisplayManager(path.join(__dirname, '../dist-electron/preload.js'), false);

    const notices = [];
    dm.subscribeNotice((n) => notices.push(n));

    // 1. Assign Projector 1 to secondary display and open it
    dm.assignMonitor('projector1', '2');
    const openRes = dm.openProjectorWindow('projector1');
    assert.strictEqual(openRes.ok, true);
    const proj1Win = createdWindows[0];
    assert.deepStrictEqual(proj1Win.getBounds(), secondaryDisplay.bounds, 'Should open on secondary display');

    // 2. Simulate disconnecting secondary display
    activeDisplays = [primaryDisplay];
    dm.handleDisplayTopologyChange();
    assert.deepStrictEqual(
      proj1Win.getBounds(),
      primaryDisplay.bounds,
      'Projector 1 should move safely to primary display on disconnect'
    );
    assert.strictEqual(
      dm.getState().outputs.projector1.monitorId,
      '2',
      'Remembered monitorId must not be overwritten on disconnect'
    );
    assert(
      notices[notices.length - 1] &&
        notices[notices.length - 1].includes('disconnected') &&
        notices[notices.length - 1].includes('Export Diagnostics'),
      'Should emit disconnect notice with Export Diagnostics hint'
    );

    // 3. Simulate reconnecting secondary display
    activeDisplays = [primaryDisplay, secondaryDisplay];
    dm.handleDisplayTopologyChange();
    assert.deepStrictEqual(
      proj1Win.getBounds(),
      secondaryDisplay.bounds,
      'Projector 1 should restore to remembered secondary display when reconnected'
    );
    assert(
      notices[notices.length - 1] && notices[notices.length - 1].includes('Reconnected'),
      'Should emit reconnection notice'
    );

    // 4. Identify displays creates 2 temporary windows and cleans them up
    const beforeCount = createdWindows.length;
    const idRes = dm.identifyDisplays(40);
    assert.strictEqual(idRes.ok, true);
    assert.strictEqual(idRes.count, 2);
    assert.strictEqual(createdWindows.length, beforeCount + 2);
    await new Promise((r) => setTimeout(r, 120));
    assert.strictEqual(createdWindows[beforeCount].isDestroyed(), true);
    assert.strictEqual(createdWindows[beforeCount + 1].isDestroyed(), true);

    // 5. Test pattern targets only that projector
    dm.setSyncMode('full_sync');
    dm.sendTestPattern('projector1');
    assert(
      dm.getState().outputs.projector1.currentSlide?.title?.includes('Test Pattern'),
      'Projector 1 should receive test pattern slide'
    );
    assert.strictEqual(
      dm.getState().outputs.obs.currentSlide,
      null,
      'Test pattern should not leak onto OBS output'
    );

    // 6. Sleep/wake (powerMonitor resume) recovery tests
    const winCountBeforeResume = createdWindows.length;
    let setBoundsCalls = 0;
    const origSetBounds = proj1Win.setBounds.bind(proj1Win);
    proj1Win.setBounds = (b) => {
      setBoundsCalls += 1;
      origSetBounds(b);
    };

    // 6a. Resume with no display changes -> zero setBounds calls, zero duplicate windows
    dm.handleSystemResume(25);
    await new Promise((r) => setTimeout(r, 60));
    assert.strictEqual(setBoundsCalls, 0, 'Resume with unchanged displays must not disrupt active projector');
    assert.strictEqual(createdWindows.length, winCountBeforeResume, 'Resume must not open duplicate windows');

    // 6b. Resume with changed resolution on secondary display -> projector bounds updated
    secondaryDisplay.bounds = { x: 1920, y: 0, width: 1280, height: 720 };
    dm.handleSystemResume(25);
    await new Promise((r) => setTimeout(r, 60));
    assert.deepStrictEqual(proj1Win.getBounds(), { x: 1920, y: 0, width: 1280, height: 720 });

    // 6c. Resume after display disappears -> moves to primary, monitorId preserved
    activeDisplays = [primaryDisplay];
    dm.handleSystemResume(25);
    await new Promise((r) => setTimeout(r, 60));
    assert.deepStrictEqual(proj1Win.getBounds(), primaryDisplay.bounds);
    assert.strictEqual(dm.getState().outputs.projector1.monitorId, '2');

    // 6d. Resume with delayed display reconnect (reappears after 30ms before delayed recheck fires at 60ms)
    dm.handleSystemResume(60);
    await new Promise((r) => setTimeout(r, 25));
    activeDisplays = [primaryDisplay, secondaryDisplay];
    await new Promise((r) => setTimeout(r, 80));
    assert.deepStrictEqual(proj1Win.getBounds(), secondaryDisplay.bounds);

    // 6e. Repeated rapid resume events -> coalesced cleanly without duplicate windows or errors
    for (let i = 0; i < 5; i++) {
      dm.handleSystemResume(30);
    }
    await new Promise((r) => setTimeout(r, 80));
    assert.strictEqual(createdWindows.length, winCountBeforeResume, 'Repeated resumes must not create duplicate windows');

    dm.closeAllProjectors();
    console.log('test-displays.js passed');
  } finally {
    closeDatabase();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
})();
