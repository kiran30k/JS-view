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

const { initDatabase, getDb, closeDatabase, loadSqlJs } = require('../dist-electron/db/database');
const {
  createFullBackup,
  restoreFullBackup,
  getAutoBackupsDir,
  createAutoBackupNow,
  listAutoBackups,
} = require('../dist-electron/services/backupService');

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

    // (4) Automatic backups: rotation keeps 7, corrupt/half-written excluded, restore works, write failure does not crash
    const backupsDir = getAutoBackupsDir();
    const sentinelFile = path.join(backupsDir, 'keep-me-unrelated.txt');
    fs.writeFileSync(sentinelFile, 'do not delete', 'utf-8');

    for (let i = 0; i < 10; i++) {
      const autoRes = createAutoBackupNow();
      assert.strictEqual(autoRes.ok, true, `Auto backup ${i} failed: ${autoRes.error}`);
      await new Promise((r) => setTimeout(r, 15));
    }

    const autoZipFiles = fs.readdirSync(backupsDir).filter((f) => f.startsWith('jsview-auto-') && f.endsWith('.zip'));
    assert.strictEqual(autoZipFiles.length, 7, `Expected 7 rotated auto-backups, got ${autoZipFiles.length}`);
    assert.ok(fs.existsSync(sentinelFile), 'Unrelated file in backups dir must not be deleted');

    // Drop a corrupt zip and a .tmp half-written file into backupsDir
    fs.writeFileSync(path.join(backupsDir, 'jsview-auto-2026-01-01-1.zip'), Buffer.from('corrupt-zip', 'utf-8'));
    fs.writeFileSync(path.join(backupsDir, 'jsview-auto-2026-01-01-2.zip.tmp'), Buffer.from('half-written', 'utf-8'));

    const listed = await listAutoBackups();
    assert.strictEqual(listed.length, 7, `Expected 7 valid auto-backups listed, got ${listed.length}`);
    assert.ok(listed.every((b) => !b.name.includes('2026-01-01')), 'Corrupt/half-written backup must not be listed');

    // Restore from newest automatic backup with matching row counts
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

    // Simulate write failure (backups path is an existing file instead of directory) -> must not throw
    fs.rmSync(backupsDir, { recursive: true, force: true });
    fs.writeFileSync(backupsDir, 'blocking-file', 'utf-8');
    const failRes = createAutoBackupNow();
    assert.strictEqual(failRes.ok, false, 'Expected write failure to return ok:false without throwing');
    assert.ok(failRes.error);

    console.log('Backup restore & auto-backup tests PASSED');
    closeDatabase();
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
})();
