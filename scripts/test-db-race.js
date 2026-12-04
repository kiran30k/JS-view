const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const Module = require('module');

let currentTmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jsview-dbrace-init-'));

const origLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === 'electron') {
    return {
      app: {
        getPath: () => currentTmpDir,
        getVersion: () => '1.0.0-test',
        relaunch: () => {},
        exit: () => {},
      },
    };
  }
  return origLoad.apply(this, arguments);
};

const {
  initDatabase,
  getDb,
  flushDatabase,
  flushDatabaseAsync,
  closeDatabase,
  subscribePersistStatus,
  resetPersistNoticeThrottleForTests,
  cleanupStaleDataTempFiles,
} = require('../dist-electron/db/database');
const { cleanupStaleSessionTempFiles } = require('../dist-electron/services/sessionService');
const { spawn } = require('child_process');
const { ensureBibleBooksSeeded, seedBuiltinBiblesIfEmpty } = require('../dist-electron/services/bibleService');
const {
  cleanupStaleBackupTempFiles,
  createFullBackupAsync,
  getAutoBackupsDir,
  restoreFullBackup,
  runAutoBackupIfDue,
} = require('../dist-electron/services/backupService');
const { getLogFilePath } = require('../dist-electron/services/logService');
const { monitorEventLoopDelay } = require('perf_hooks');

(async () => {
  const dirsToClean = [currentTmpDir];
  try {
    // 1. Repeat concurrent startup backup + immediate song/presentation transactions 20 times with fresh profiles
    for (let rep = 1; rep <= 20; rep++) {
      const repDir = fs.mkdtempSync(path.join(os.tmpdir(), `jsview-dbrace-${rep}-`));
      dirsToClean.push(repDir);
      currentTmpDir = repDir;

      await initDatabase();
      ensureBibleBooksSeeded();
      seedBuiltinBiblesIfEmpty();

      const db = getDb();

      // Fire startup automatic backup WITHOUT awaiting first (simulates startup race)
      const backupPromise = runAutoBackupIfDue();

      // Immediately execute song & presentation transactions concurrently with the backup
      const saveSongTx = db.transaction(() => {
        const res = db
          .prepare(
            `INSERT INTO songs (songbook_id, song_number, title, language, full_lyrics, source_info, verification_status, needs_ocr_review)
             VALUES (1, ?, ?, 'te', ?, 'race-test', 'Complete', 0)`
          )
          .run(500 + rep, `Race Song ${rep}`, `స్తుతి పాట ${rep}`);
        db.prepare(
          `INSERT INTO song_stanzas (song_id, stanza_type, stanza_number, label, lyrics, sort_order, needs_ocr_review)
           VALUES (?, 'verse', 1, 'Verse 1', ?, 0, 0)`
        ).run(res.lastInsertRowid, `స్తుతి పాట ${rep}`);
        return Number(res.lastInsertRowid);
      });

      const savePresTx = db.transaction(() => {
        const res = db
          .prepare('INSERT INTO presentations (title, description) VALUES (?, ?)')
          .run(`Race Pres ${rep}`, 'Concurrent');
        db.prepare(
          'INSERT INTO presentation_slides (presentation_id, sort_order, title, body) VALUES (?, 0, ?, ?)'
        ).run(res.lastInsertRowid, 'Slide 1', `Body ${rep}`);
        return Number(res.lastInsertRowid);
      });

      const songId = saveSongTx();
      const presId = savePresTx();

      // Also test simultaneous follow-up transaction while backup is still running
      const followUpTx = db.transaction(() => {
        db.prepare("INSERT OR REPLACE INTO app_settings (key, value) VALUES ('race_rep', ?)").run(String(rep));
      });
      followUpTx();

      const bkRes = await backupPromise;
      assert.strictEqual(bkRes.ok, true, `Rep ${rep} backup failed: ${bkRes.error}`);
      assert(bkRes.path && fs.existsSync(bkRes.path), `Rep ${rep} backup zip missing`);

      // Verify SQLite records, integrity_check, and continued usability
      const songRow = db.prepare('SELECT title FROM songs WHERE id = ?').get(songId);
      const presRow = db.prepare('SELECT title FROM presentations WHERE id = ?').get(presId);
      const integrity = db.prepare('PRAGMA integrity_check').get();
      assert.strictEqual(songRow?.title, `Race Song ${rep}`);
      assert.strictEqual(presRow?.title, `Race Pres ${rep}`);
      assert.strictEqual(Object.values(integrity)[0], 'ok');

      // On rep 20, also verify backup restoration works cleanly
      if (rep === 20) {
        const restoreRes = await restoreFullBackup(bkRes.path);
        assert.strictEqual(restoreRes.ok, true, `Backup restore failed: ${restoreRes.error}`);
      }

      closeDatabase();
    }

    // 2. Test ordinary transaction failure rolls back cleanly and leaves DB usable
    const errDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jsview-dbrace-rollback-'));
    dirsToClean.push(errDir);
    currentTmpDir = errDir;
    await initDatabase();
    const db2 = getDb();

    const failingTx = db2.transaction(() => {
      db2.prepare("INSERT INTO app_settings (key, value) VALUES ('should_rollback', 'bad')").run();
      throw new Error('Intentional mid-tx failure');
    });
    assert.throws(() => failingTx(), /Intentional mid-tx failure/);
    assert.strictEqual(
      db2.prepare("SELECT value FROM app_settings WHERE key = 'should_rollback'").get(),
      undefined,
      'Failed transaction must roll back inserted row'
    );

    // Subsequent transaction must work (inTransaction was reset)
    db2.transaction(() => {
      db2.prepare("INSERT INTO app_settings (key, value) VALUES ('after_rollback', 'good')").run();
    })();
    assert.strictEqual(
      db2.prepare("SELECT value FROM app_settings WHERE key = 'after_rollback'").get()?.value,
      'good'
    );

    // 3. Test post-COMMIT async persistence error & non-blocking EBUSY rename retry
    const origPromiseRename = fs.promises.rename;
    // 3a. Force rename to fail twice with EBUSY, succeed on 3rd try; measure event-loop delay
    let renameAttempts = 0;
    fs.promises.rename = async (src, dst) => {
      renameAttempts += 1;
      if (renameAttempts <= 2) {
        const e = new Error('Simulated transient EBUSY');
        e.code = 'EBUSY';
        throw e;
      }
      return origPromiseRename(src, dst);
    };
    try {
      db2.prepare("INSERT INTO app_settings (key, value) VALUES ('retry_twice', 'ok')").run();
      const el = monitorEventLoopDelay({ resolution: 10 });
      el.enable();
      await db2.writeAtomicallyAsync();
      el.disable();
      const maxRetryDelayMs = +(el.max / 1e6).toFixed(2);
      assert.strictEqual(renameAttempts, 3, 'Expected 3 rename attempts (2 failures + 1 success)');
      assert(maxRetryDelayMs < 35, `Retry backoff blocked event loop: ${maxRetryDelayMs} ms`);
      console.log('ASYNC_RENAME_RETRY_METRIC:', { attempts: renameAttempts, maxEventLoopDelayMs: maxRetryDelayMs });
    } finally {
      fs.promises.rename = origPromiseRename;
    }

    // 3b. Force all 5 retries to fail -> logged, rate-limited operator notice emitted, not wedged, next save clears notice
    const persistNotices = [];
    resetPersistNoticeThrottleForTests();
    const unsubPersist = subscribePersistStatus((msg) => persistNotices.push(msg));
    fs.promises.rename = async () => {
      const e = new Error('Simulated persistent EBUSY');
      e.code = 'EBUSY';
      throw e;
    };
    try {
      db2.prepare("INSERT INTO app_settings (key, value) VALUES ('retry_fail_all', 'pending')").run();
      await assert.rejects(() => db2.writeAtomicallyAsync(), /Simulated persistent EBUSY/);
      // Second immediate failure within 1 minute must be throttled (not repeated)
      await assert.rejects(() => db2.writeAtomicallyAsync(), /Simulated persistent EBUSY/);
    } finally {
      fs.promises.rename = origPromiseRename;
    }
    assert.strictEqual(persistNotices.length, 1, 'Persist error notice must be rate-limited to once per minute');
    assert.ok(
      persistNotices[0] && persistNotices[0].includes('Could not save to disk') && persistNotices[0].includes('Export Diagnostics'),
      'Persist error notice must include clear message and Export Diagnostics hint'
    );
    const logBody = fs.readFileSync(getLogFilePath(), 'utf-8');
    assert.ok(logBody.includes('Failed to persist database after retries'), 'Exhausted retry error should be logged');

    // Verify DB is not wedged and next save succeeds cleanly and clears the warning state
    db2.transaction(() => {
      db2.prepare("INSERT INTO app_settings (key, value) VALUES ('after_persist_err', 'yes')").run();
    })();
    await flushDatabaseAsync();
    unsubPersist();
    assert.strictEqual(persistNotices[persistNotices.length - 1], null, 'Later successful save must clear warning state');
    assert.strictEqual(
      db2.prepare("SELECT value FROM app_settings WHERE key = 'after_persist_err'").get()?.value,
      'yes'
    );

    // 4. Write a row (delayed persist only), immediately take backup, restore it, and prove row is present
    db2.prepare("INSERT INTO app_settings (key, value) VALUES ('delayed_before_backup', 'present')").run();
    const immediateZip = path.join(errDir, 'immediate-snapshot.zip');
    const immRes = await createFullBackupAsync(immediateZip);
    assert.strictEqual(immRes.ok, true);
    assert.strictEqual(fs.existsSync(`${immediateZip}.sqlite.tmp`), false, 'Snapshot .tmp must be deleted');
    db2.prepare("DELETE FROM app_settings WHERE key = 'delayed_before_backup'").run();
    await flushDatabaseAsync();
    const immRestore = await restoreFullBackup(immediateZip);
    assert.strictEqual(immRestore.ok, true, `Immediate snapshot restore failed: ${immRestore.error}`);
    assert.strictEqual(
      getDb().prepare("SELECT value FROM app_settings WHERE key = 'delayed_before_backup'").get()?.value,
      'present',
      'Backup must flush pending delayed write before snapshot'
    );

    // 5. Stale .tmp cleanup inside backups folder only
    const bDir = getAutoBackupsDir();
    const staleTmp = path.join(bDir, 'jsview-auto-stale.zip.sqlite.tmp');
    const keepTxt = path.join(bDir, 'keep-note.txt');
    const outsideTmp = path.join(errDir, 'outside.tmp');
    fs.writeFileSync(staleTmp, 'stale');
    fs.writeFileSync(keepTxt, 'keep');
    fs.writeFileSync(outsideTmp, 'outside');
    cleanupStaleBackupTempFiles();
    assert.strictEqual(fs.existsSync(staleTmp), false, 'Stale .tmp in backups dir should be cleaned');
    assert.strictEqual(fs.existsSync(keepTxt), true, 'Non-tmp file in backups dir must be kept');
    assert.strictEqual(fs.existsSync(outsideTmp), true, 'Files outside backups dir must never be deleted');

    // 6. Stale temp files in data/ and last-session.json.tmp cleanup at startup
    closeDatabase();
    const dataDir = path.join(errDir, 'data');
    const staleDbTmp1 = path.join(dataDir, 'jsview.sqlite.tmp');
    const staleDbTmp2 = path.join(dataDir, 'jsview.sqlite.99999.1.tmp');
    const keepBak = path.join(dataDir, 'jsview.sqlite.bak-12345');
    const staleSessTmp = path.join(errDir, 'last-session.json.tmp');
    const keepSess = path.join(errDir, 'last-session.json');
    const keepBackupZip = path.join(bDir, 'jsview-auto-keep.zip');
    fs.writeFileSync(staleDbTmp1, 'stale1');
    fs.writeFileSync(staleDbTmp2, 'stale2');
    fs.writeFileSync(keepBak, 'bak');
    fs.writeFileSync(staleSessTmp, 'stale-sess');
    fs.writeFileSync(keepSess, '{}');
    fs.writeFileSync(keepBackupZip, 'zip');

    await initDatabase();
    cleanupStaleSessionTempFiles();
    assert.strictEqual(fs.existsSync(staleDbTmp1), false, 'jsview.sqlite.tmp should be cleaned at startup');
    assert.strictEqual(fs.existsSync(staleDbTmp2), false, 'jsview.sqlite.<pid>.<seq>.tmp should be cleaned at startup');
    assert.strictEqual(fs.existsSync(staleSessTmp), false, 'last-session.json.tmp should be cleaned at startup');
    assert.strictEqual(fs.existsSync(path.join(dataDir, 'jsview.sqlite')), true, 'Real DB must be untouched');
    assert.strictEqual(fs.existsSync(keepBak), true, 'Pre-restore .bak must be untouched');
    assert.strictEqual(fs.existsSync(keepSess), true, 'last-session.json must be untouched');
    assert.strictEqual(fs.existsSync(keepBackupZip), true, 'Backups must be untouched');
    closeDatabase();

    // 7. Hard-kill child process mid-write loop and verify jsview.sqlite still passes PRAGMA integrity_check
    const hkDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jsview-hk-write-'));
    dirsToClean.push(hkDir);
    const childCode = `
      const fs = require('fs'), path = require('path'), Module = require('module');
      const orig = Module._load;
      Module._load = function(r) { if (r === 'electron') return { app: { getPath: () => ${JSON.stringify(hkDir)}, getVersion: () => '1.0' } }; return orig.apply(this, arguments); };
      const { initDatabase, getDb } = require(${JSON.stringify(path.join(__dirname, '../dist-electron/db/database'))});
      (async () => {
        await initDatabase();
        const db = getDb();
        await db.flushAsync();
        process.stdout.write('READY\\n');
        for (let i = 0; i < 500; i++) {
          db.prepare("INSERT OR REPLACE INTO app_settings (key, value) VALUES ('hk', ?)").run(String(i));
          await db.writeAtomicallyAsync();
        }
      })();
    `;
    const child = spawn(process.execPath, ['-e', childCode], { stdio: ['ignore', 'pipe', 'ignore'] });
    await new Promise((resolve) => {
      child.stdout.once('data', () => {
        setTimeout(() => {
          child.kill('SIGKILL');
          resolve();
        }, 60);
      });
    });
    await new Promise((r) => setTimeout(r, 150));
    currentTmpDir = hkDir;
    await initDatabase();
    const hkIntegrity = getDb().prepare('PRAGMA integrity_check').get();
    assert.strictEqual(Object.values(hkIntegrity)[0], 'ok', 'DB must pass PRAGMA integrity_check after hard-kill mid-write');
    closeDatabase();

    console.log('test-db-race.js passed (20 concurrent startup race reps + non-blocking retry + persist notice + temp cleanup + hard-kill integrity)');
  } finally {
    closeDatabase();
    for (const d of dirsToClean) {
      try {
        fs.rmSync(d, { recursive: true, force: true });
      } catch {}
    }
  }
})();
