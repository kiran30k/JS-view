const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const Module = require('module');
const AdmZip = require('adm-zip');

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jsview-logging-test-'));

const origLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === 'electron') {
    return {
      app: {
        getPath: () => tmpDir,
        getVersion: () => '1.0.0-test',
      },
    };
  }
  return origLoad.apply(this, arguments);
};

const {
  getLogsDir,
  getLogFilePath,
  redactSecrets,
  logLine,
  exportDiagnosticsZip,
} = require('../dist-electron/services/logService');

try {
  // 1. Redaction unit check
  const fakeToken = 'super_secret_token_999';
  const fakeRoom = 'secret_room_123456789012';
  const fakePass = 'MyObsPassword!42';
  const redacted = redactSecrets(
    `Authorization: Bearer ${fakeToken} url=https://example.com/?room=${fakeRoom}&token=${fakeToken} password=${fakePass}`,
    [fakeToken, fakeRoom, fakePass]
  );
  assert(!redacted.includes(fakeToken), 'Bearer/token should be redacted');
  assert(!redacted.includes(fakeRoom), 'Room should be redacted');
  assert(!redacted.includes(fakePass), 'Password should be redacted');

  // 2. Log rotation check with small maxBytes (200 bytes)
  for (let i = 0; i < 30; i += 1) {
    logLine(
      'INFO',
      'test-logging',
      `Entry #${i} connecting with Bearer ${fakeToken} to ?room=${fakeRoom}`,
      { obsPassword: fakePass, obsSyncToken: fakeToken, obsRoom: fakeRoom },
      200
    );
  }

  const logsDir = getLogsDir();
  const logFile = getLogFilePath();
  assert(fs.existsSync(logFile), 'Main log file should exist');
  assert(fs.existsSync(`${logFile}.1`), 'Rotated log .1 should exist');
  assert(fs.existsSync(`${logFile}.2`), 'Rotated log .2 should exist');
  assert(fs.existsSync(`${logFile}.3`), 'Rotated log .3 should exist');
  assert(!fs.existsSync(`${logFile}.4`), 'Should keep at most 3 rotated log files');

  const logFiles = fs.readdirSync(logsDir);
  for (const f of logFiles) {
    const body = fs.readFileSync(path.join(logsDir, f), 'utf-8');
    assert(!body.includes(fakeToken), `Log ${f} leaked token`);
    assert(!body.includes(fakeRoom), `Log ${f} leaked room`);
    assert(!body.includes(fakePass), `Log ${f} leaked password`);
  }

  // 3. Diagnostics export check: redacts system-info & logs, excludes sqlite/songs
  const diagZipPath = path.join(tmpDir, 'diag-export.zip');
  const exportRes = exportDiagnosticsZip(diagZipPath, {
    appVersion: '1.0.0-test',
    electronVersion: '45.0.0',
    displays: [{ id: 1, label: 'Primary', bounds: { x: 0, y: 0, width: 1920, height: 1080 } }],
    settings: {
      theme: 'dark',
      obsSyncToken: fakeToken,
      obsRoom: fakeRoom,
    },
    obsConfig: {
      obsHost: '127.0.0.1',
      obsPort: 4455,
      obsPassword: fakePass,
      vercelToken: fakeToken,
      vercelRoom: fakeRoom,
    },
    extraSecrets: [fakeToken, fakeRoom, fakePass],
  });

  assert.strictEqual(exportRes.ok, true, `Export failed: ${exportRes.error}`);
  assert(fs.existsSync(diagZipPath), 'Diagnostics zip should exist');

  const zip = new AdmZip(diagZipPath);
  const entries = zip.getEntries();
  const entryNames = entries.map((e) => e.entryName);
  assert(entryNames.includes('system-info.json'), 'system-info.json should be in diagnostics zip');
  assert(
    entryNames.some((n) => n.startsWith('logs/jsview.log')),
    'logs/jsview.log* should be in diagnostics zip'
  );
  assert(
    !entryNames.some((n) => n.endsWith('.sqlite') || n.includes('jsview.sqlite')),
    'SQLite database must never be in diagnostics zip'
  );

  for (const entry of entries) {
    const content = entry.getData().toString('utf-8');
    assert(!content.includes(fakeToken), `Diagnostics entry ${entry.entryName} leaked token`);
    assert(!content.includes(fakeRoom), `Diagnostics entry ${entry.entryName} leaked room`);
    assert(!content.includes(fakePass), `Diagnostics entry ${entry.entryName} leaked password`);
  }

  console.log('test-logging.js passed');
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}
