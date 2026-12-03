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

const { initDatabase, getDb, flushDatabase, closeDatabase } = require('../dist-electron/db/database');
const { ensureBibleBooksSeeded, seedBuiltinBiblesIfEmpty } = require('../dist-electron/services/bibleService');
const { runAutoBackupIfDue, restoreFullBackup } = require('../dist-electron/services/backupService');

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

    // 3. Test post-COMMIT persistence error does NOT attempt ROLLBACK or throw "cannot rollback"
    const origRename = fs.renameSync;
    fs.renameSync = () => {
      const e = new Error('Simulated non-transient disk I/O error');
      e.code = 'EIO';
      throw e;
    };
    try {
      const postCommitTx = db2.transaction(() => {
        db2.prepare("INSERT INTO app_settings (key, value) VALUES ('committed_ok', 'yes')").run();
      });
      assert.throws(() => postCommitTx(), /Simulated non-transient disk I\/O error/);
    } finally {
      fs.renameSync = origRename;
    }
    // Verify inTransaction is false and DB still commits subsequent transactions
    flushDatabase();
    db2.transaction(() => {
      db2.prepare("INSERT INTO app_settings (key, value) VALUES ('after_persist_err', 'yes')").run();
    })();
    assert.strictEqual(
      db2.prepare("SELECT value FROM app_settings WHERE key = 'after_persist_err'").get()?.value,
      'yes'
    );

    closeDatabase();
    console.log('test-db-race.js passed (20 concurrent startup race reps + rollback + post-commit error tests)');
  } finally {
    closeDatabase();
    for (const d of dirsToClean) {
      try {
        fs.rmSync(d, { recursive: true, force: true });
      } catch {}
    }
  }
})();
