const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const Module = require('module');
const AdmZip = require('adm-zip');

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jsview-restore-test-'));

let relaunchCalls = 0;
let exitCalls = [];

const origLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === 'electron') {
    return {
      app: {
        getPath: () => tmpDir,
        relaunch: () => {
          relaunchCalls += 1;
        },
        exit: (code) => {
          exitCalls.push(code);
        },
      },
    };
  }
  return origLoad.apply(this, arguments);
};

const { initDatabase, getDb, flushDatabase, closeDatabase, loadSqlJs } = require('../dist-electron/db/database');
const { ensureBibleBooksSeeded, seedBuiltinBiblesIfEmpty } = require('../dist-electron/services/bibleService');
const {
  createFullBackup,
  createFullBackupAsync,
  restoreFullBackup,
  getAutoBackupsDir,
  createAutoBackupNow,
  rotateAutoBackups,
  runAutoBackupIfDue,
  listAutoBackups,
} = require('../dist-electron/services/backupService');
const { getLogFilePath } = require('../dist-electron/services/logService');
const { monitorEventLoopDelay } = require('perf_hooks');

(async () => {
  try {
    await initDatabase();
    const db = getDb();

    // Insert marker data and create a valid backup
    db.prepare('INSERT INTO app_settings (key, value) VALUES (?, ?)').run('restore_marker', 'original_v1');
    const expectedCounts = {
      songbooks: db.prepare('SELECT COUNT(*) as c FROM songbooks').get().c,
      songs: db.prepare('SELECT COUNT(*) as c FROM songs').get().c,
      app_settings: db.prepare('SELECT COUNT(*) as c FROM app_settings').get().c,
    };
    const backupZipPath = path.join(tmpDir, 'valid-backup.zip');
    const created = createFullBackup(backupZipPath);
    assert.strictEqual(created.ok, true);
    assert.ok(fs.existsSync(backupZipPath), 'Backup zip should exist');

    // Mutate live DB after backup
    db.prepare('UPDATE app_settings SET value = ? WHERE key = ?').run('mutated_v2', 'restore_marker');
    db.persist(true);
    const mutatedRow = db.prepare('SELECT value FROM app_settings WHERE key = ?').get('restore_marker');
    assert.strictEqual(mutatedRow.value, 'mutated_v2');

    // (2a) Garbage file (not a zip) is rejected and live DB is unchanged
    const garbageZipPath = path.join(tmpDir, 'garbage.zip');
    fs.writeFileSync(garbageZipPath, Buffer.from('not a zip file at all', 'utf-8'));
    const garbageRes = await restoreFullBackup(garbageZipPath);
    assert.strictEqual(garbageRes.ok, false, 'Garbage file must be rejected');
    assert.ok(garbageRes.error, 'Garbage file must return an error message');
    assert.strictEqual(
      getDb().prepare('SELECT value FROM app_settings WHERE key = ?').get('restore_marker').value,
      'mutated_v2',
      'Live DB must be unchanged after garbage restore attempt'
    );

    // (2b) Valid zip with garbage jsview.sqlite bytes is rejected and live DB is unchanged
    const badSqliteZipPath = path.join(tmpDir, 'bad-sqlite.zip');
    const badZip = new AdmZip();
    badZip.addFile('jsview.sqlite', Buffer.from('definitely not sqlite bytes', 'utf-8'));
    badZip.writeZip(badSqliteZipPath);
    const badSqliteRes = await restoreFullBackup(badSqliteZipPath);
    assert.strictEqual(badSqliteRes.ok, false, 'Zip with garbage sqlite must be rejected');
    assert.strictEqual(
      getDb().prepare('SELECT value FROM app_settings WHERE key = ?').get('restore_marker').value,
      'mutated_v2',
      'Live DB must be unchanged after invalid sqlite restore attempt'
    );

    // (3) Valid SQLite file missing required tables is rejected and live DB is unchanged
    const SQL = await loadSqlJs();
    const incompleteDb = new SQL.Database();
    incompleteDb.run('CREATE TABLE dummy (id INTEGER PRIMARY KEY, name TEXT);');
    const incompleteBytes = Buffer.from(incompleteDb.export());
    incompleteDb.close();

    const incompleteZipPath = path.join(tmpDir, 'incomplete.zip');
    const incompleteZip = new AdmZip();
    incompleteZip.addFile('jsview.sqlite', incompleteBytes);
    incompleteZip.writeZip(incompleteZipPath);

    const incompleteRes = await restoreFullBackup(incompleteZipPath);
    assert.strictEqual(incompleteRes.ok, false, 'Incomplete SQLite DB must be rejected');
    assert.ok(
      incompleteRes.error && incompleteRes.error.includes('missing required tables'),
      `Expected missing required tables error, got: ${incompleteRes.error}`
    );
    assert.strictEqual(
      getDb().prepare('SELECT value FROM app_settings WHERE key = ?').get('restore_marker').value,
      'mutated_v2',
      'Live DB must be unchanged after incomplete DB restore attempt'
    );

    // (1) Valid backup restores correctly with matching row counts
    const validRes = await restoreFullBackup(backupZipPath);
    assert.strictEqual(validRes.ok, true, `Valid restore failed: ${validRes.error}`);
    const restoredRow = getDb().prepare('SELECT value FROM app_settings WHERE key = ?').get('restore_marker');
    assert.strictEqual(restoredRow.value, 'original_v1', 'Restored DB should contain original marker');
    assert.strictEqual(getDb().prepare('SELECT COUNT(*) as c FROM songbooks').get().c, expectedCounts.songbooks);
    assert.strictEqual(getDb().prepare('SELECT COUNT(*) as c FROM songs').get().c, expectedCounts.songs);
    assert.strictEqual(getDb().prepare('SELECT COUNT(*) as c FROM app_settings').get().c, expectedCounts.app_settings);

    // Verify .bak file was created in data folder
    const dataFiles = fs.readdirSync(path.join(tmpDir, 'data'));
    const bakFiles = dataFiles.filter((f) => f.startsWith('jsview.sqlite.bak-'));
    assert.strictEqual(bakFiles.length, 1, 'Expected 1 pre-restore .bak file');

    // Wait briefly for scheduled relaunch/exit
    await new Promise((r) => setTimeout(r, 350));
    assert.strictEqual(relaunchCalls, 1, 'Expected app.relaunch() to be called');
    assert.deepStrictEqual(exitCalls, [0], 'Expected app.exit(0) to be called');

    // (4) Automatic backups: calendar-day + 24h short-term rotation, 10 simulated days -> 7 days, corrupt excluded, protected preserved
    const backupsDir = getAutoBackupsDir();
    const sentinelFile = path.join(backupsDir, 'keep-me-unrelated.txt');
    fs.writeFileSync(sentinelFile, 'do not delete', 'utf-8');

    // (4a) 5 backups on the same day (within 24h) -> keeps 1 newest for the day + 2 short-term = 3 files
    for (let i = 0; i < 5; i++) {
      const autoRes = await createAutoBackupNow();
      assert.strictEqual(autoRes.ok, true, `Auto backup ${i} failed: ${autoRes.error}`);
      await new Promise((r) => setTimeout(r, 15));
    }

    const sameDayZips = fs.readdirSync(backupsDir).filter((f) => f.startsWith('jsview-auto-') && f.endsWith('.zip'));
    assert.strictEqual(
      sameDayZips.length,
      3,
      `Expected 3 backups on same day (1 daily + 2 short-term), got ${sameDayZips.length}`
    );
    assert.ok(fs.existsSync(sentinelFile), 'Unrelated file in backups dir must not be deleted');

    // Drop a corrupt zip and a .tmp half-written file into backupsDir
    const corruptZipPath = path.join(backupsDir, 'jsview-auto-2026-12-03-9999999999999.zip');
    fs.writeFileSync(corruptZipPath, Buffer.from('corrupt-zip', 'utf-8'));
    fs.writeFileSync(path.join(backupsDir, 'jsview-auto-2026-01-01-2.zip.tmp'), Buffer.from('half-written', 'utf-8'));

    const listed = await listAutoBackups();
    assert.strictEqual(listed.length, 3, `Expected 3 valid auto-backups listed, got ${listed.length}`);
    assert.ok(listed.every((b) => b.name !== path.basename(corruptZipPath)), 'Corrupt backup must not be listed');

    // (4b) 10 simulated days + 1 corrupt file -> keeps exactly 7 valid days
    const simDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jsview-sim-days-'));
    try {
      const baseBackup = listed[0].path;
      const nowMs = Date.UTC(2026, 11, 15, 12, 0, 0);
      for (let d = 0; d < 10; d++) {
        const dayDate = new Date(nowMs - d * 24 * 60 * 60 * 1000);
        const dayStr = dayDate.toISOString().slice(0, 10);
        const dest = path.join(simDir, `jsview-auto-${dayStr}-${dayDate.getTime()}.zip`);
        fs.copyFileSync(baseBackup, dest);
        fs.utimesSync(dest, dayDate, dayDate);
      }
      // Add a corrupt file with newest timestamp — must NOT count as a kept day
      const simCorrupt = path.join(simDir, `jsview-auto-2026-12-15-${nowMs + 5000}.zip`);
      fs.writeFileSync(simCorrupt, Buffer.from('not-a-zip'));
      // Add a protected file from day 10 — must NOT be deleted when protectedPath is set
      const oldestDay = new Date(nowMs - 9 * 24 * 60 * 60 * 1000);
      const oldestDest = path.join(simDir, `jsview-auto-${oldestDay.toISOString().slice(0, 10)}-${oldestDay.getTime()}.zip`);
      await rotateAutoBackups(simDir, { nowMs, protectedPath: oldestDest });
      const remaining = fs.readdirSync(simDir).filter((f) => f.endsWith('.zip'));
      assert.ok(!fs.existsSync(simCorrupt), 'Corrupt zip should be deleted and not counted');
      assert.ok(fs.existsSync(oldestDest), 'Protected backup being restored must not be deleted');
      assert.strictEqual(remaining.length, 8, `Expected 7 newest days + 1 protected = 8, got ${remaining.length}`);

      // Without protectedPath, 10 days -> exactly 7 days
      await rotateAutoBackups(simDir, { nowMs });
      const remaining7 = fs.readdirSync(simDir).filter((f) => f.endsWith('.zip'));
      assert.strictEqual(remaining7.length, 7, `Expected exactly 7 kept days, got ${remaining7.length}`);
    } finally {
      fs.rmSync(simDir, { recursive: true, force: true });
    }

    // (4c) Scheduled backup skipped when live output is active
    const liveSkipRes = await runAutoBackupIfDue({ isLive: () => true });
    assert.strictEqual(liveSkipRes.ok, true);
    assert.strictEqual(liveSkipRes.skipped, true);
    assert.strictEqual(liveSkipRes.reason, 'live-output-active');

    // (4d) Restore from newest automatic backup with matching row counts
    getDb().prepare('INSERT INTO app_settings (key, value) VALUES (?, ?)').run('after_auto', 'temp');
    const preRestoreCounts = {
      songbooks: getDb().prepare('SELECT COUNT(*) as c FROM songbooks').get().c,
      songs: getDb().prepare('SELECT COUNT(*) as c FROM songs').get().c,
    };
    const autoRestoreRes = await restoreFullBackup(listed[0].path);
    assert.strictEqual(autoRestoreRes.ok, true, `Restore from auto backup failed: ${autoRestoreRes.error}`);
    assert.strictEqual(getDb().prepare('SELECT value FROM app_settings WHERE key = ?').get('after_auto'), undefined);
    assert.strictEqual(getDb().prepare('SELECT COUNT(*) as c FROM songbooks').get().c, preRestoreCounts.songbooks);
    assert.strictEqual(getDb().prepare('SELECT COUNT(*) as c FROM songs').get().c, preRestoreCounts.songs);

    // (4e) Realistic database (~19 MB: seeded Bibles + 500 songs + presentations) backup, event-loop delay & clean-dir restore
    ensureBibleBooksSeeded();
    seedBuiltinBiblesIfEmpty();
    const dbNow = getDb();
    dbNow.transaction(() => {
      const insSong = dbNow.prepare(
        `INSERT INTO songs (songbook_id, song_number, title, language, full_lyrics, source_info, verification_status, needs_ocr_review)
         VALUES (1, ?, ?, 'te', ?, 'realistic-test', 'verified', 0)`
      );
      const insStanza = dbNow.prepare(
        `INSERT INTO song_stanzas (song_id, stanza_type, stanza_number, label, lyrics, sort_order, needs_ocr_review)
         VALUES (?, 'verse', ?, ?, ?, ?, 0)`
      );
      for (let i = 1; i <= 500; i++) {
        const lyrics = `స్తుతి స్తుతి యేసు నాధా ${i}\nPraise the Lord O my soul (${i})`;
        const r = insSong.run(i, `Realistic Song #${i}`, lyrics);
        for (let s = 1; s <= 4; s++) {
          insStanza.run(r.lastInsertRowid, s, `Verse ${s}`, `${lyrics}\nStanza ${s}`, s - 1);
        }
      }
      const presRes = dbNow.prepare('INSERT INTO presentations (title, description) VALUES (?, ?)').run(
        'Sunday Sermon',
        'Matthew 17:8'
      );
      dbNow.prepare('INSERT INTO presentation_slides (presentation_id, sort_order, title, body) VALUES (?, 0, ?, ?)').run(
        presRes.lastInsertRowid,
        'Slide 1',
        'Matthew 17:8'
      );
      dbNow.prepare("INSERT OR REPLACE INTO app_settings (key, value) VALUES ('realistic_marker', 'ok')").run();
    })();
    flushDatabase();

    const originalCounts = {
      kjv: dbNow.prepare("SELECT COUNT(*) as c FROM bible_verses WHERE translation = 'KJV'").get().c,
      teOv: dbNow.prepare("SELECT COUNT(*) as c FROM bible_verses WHERE translation = 'TE_OV'").get().c,
      songs: dbNow.prepare('SELECT COUNT(*) as c FROM songs').get().c,
      songStanzas: dbNow.prepare('SELECT COUNT(*) as c FROM song_stanzas').get().c,
      presentations: dbNow.prepare('SELECT COUNT(*) as c FROM presentations').get().c,
      appSettings: dbNow.prepare('SELECT COUNT(*) as c FROM app_settings').get().c,
    };
    assert.strictEqual(originalCounts.kjv, 31102, 'Expected 31,102 KJV verses');
    assert.strictEqual(originalCounts.teOv, 31102, 'Expected 31,102 TE_OV verses');

    const dbSizeBytes = fs.statSync(path.join(tmpDir, 'data', 'jsview.sqlite')).size;
    const elMonitor = monitorEventLoopDelay({ resolution: 10 });
    elMonitor.enable();
    const bigZipPath = path.join(tmpDir, 'realistic-async-backup.zip');
    const bigRes = await createFullBackupAsync(bigZipPath);
    elMonitor.disable();
    const p50DelayMs = +(elMonitor.percentile(50) / 1e6).toFixed(2);
    const p99DelayMs = +(elMonitor.percentile(99) / 1e6).toFixed(2);
    const maxDelayMs = +(elMonitor.max / 1e6).toFixed(2);
    assert.strictEqual(bigRes.ok, true);
    assert(p99DelayMs < 50, `Expected p99 event-loop delay < 50 ms, got ${p99DelayMs} ms`);
    assert(maxDelayMs < 100, `Expected max event-loop delay < 100 ms, got ${maxDelayMs} ms`);
    console.log('ASYNC_BACKUP_REALISTIC_METRIC:', {
      dbSizeMB: +(dbSizeBytes / (1024 * 1024)).toFixed(2),
      zipSizeMB: +(bigRes.sizeBytes / (1024 * 1024)).toFixed(2),
      compressionRatioPct: +((bigRes.sizeBytes / dbSizeBytes) * 100).toFixed(1),
      p50EventLoopDelayMs: p50DelayMs,
      p99EventLoopDelayMs: p99DelayMs,
      maxEventLoopDelayMs: maxDelayMs,
    });

    // Restore realistic backup into a clean userData directory and compare every table count
    const cleanDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jsview-clean-restore-'));
    const prevTmp = tmpDir;
    try {
      closeDatabase();
      // Point electron app.getPath to cleanDir by mutating tmpDir? Instead restore into cleanDir via tmpDir swap:
      // Wait: Module._load captured () => tmpDir, so let's copy cleanDir's data after restore or use a helper:
      // Actually we can wipe tmpDir/data cleanly before initDatabase()+restoreFullBackup!
      fs.rmSync(path.join(prevTmp, 'data'), { recursive: true, force: true });
      await initDatabase();
      const cleanRestoreRes = await restoreFullBackup(bigZipPath);
      assert.strictEqual(cleanRestoreRes.ok, true, `Clean restore failed: ${cleanRestoreRes.error}`);
      const rDb = getDb();
      const restoredCounts = {
        kjv: rDb.prepare("SELECT COUNT(*) as c FROM bible_verses WHERE translation = 'KJV'").get().c,
        teOv: rDb.prepare("SELECT COUNT(*) as c FROM bible_verses WHERE translation = 'TE_OV'").get().c,
        songs: rDb.prepare('SELECT COUNT(*) as c FROM songs').get().c,
        songStanzas: rDb.prepare('SELECT COUNT(*) as c FROM song_stanzas').get().c,
        presentations: rDb.prepare('SELECT COUNT(*) as c FROM presentations').get().c,
        appSettings: rDb.prepare('SELECT COUNT(*) as c FROM app_settings').get().c,
      };
      assert.deepStrictEqual(restoredCounts, originalCounts, 'Restored table counts must match original realistic DB');
    } finally {
      fs.rmSync(cleanDir, { recursive: true, force: true });
    }

    // (4f) Simulate write failure (backups path is an existing file instead of directory) -> logged, no crash
    fs.rmSync(backupsDir, { recursive: true, force: true });
    fs.writeFileSync(backupsDir, 'blocking-file', 'utf-8');
    const failRes = await createAutoBackupNow();
    assert.strictEqual(failRes.ok, false, 'Expected write failure to return ok:false without throwing');
    assert.ok(failRes.error);
    const logContent = fs.readFileSync(getLogFilePath(), 'utf-8');
    assert.ok(logContent.includes('Automatic backup failed'), 'Backup failure should be logged to jsview.log');

    console.log('Backup restore & auto-backup tests PASSED');
    closeDatabase();
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
})();
