import { app, BrowserWindow, dialog, ipcMain, powerMonitor, protocol, screen, shell } from 'electron';
import path from 'path';
import fs from 'fs';
import { pathToFileURL } from 'url';
import { initDatabase, getDb, closeDatabase, flushDatabase, subscribePersistStatus } from './db/database';
import { handleMediaRequest } from './services/mediaProtocol';
import { DisplayManager } from './services/displayManager';
import { OverlayServer } from './services/overlayServer';
import { ObsService } from './services/obsService';
import { generateCompletenessReports, importSongsFromFile, parseLyricsIntoStanzas } from './services/songImporter';
import {
  ensureBibleBooksSeeded,
  getBibleBooks,
  getBibleChapter,
  getBibleStats,
  getBibleVerificationReport,
  importBibleJson,
  searchBible,
  seedBuiltinBiblesIfEmpty,
} from './services/bibleService';
import {
  cleanupStaleBackupTempFiles,
  createFullBackupAsync,
  getAutoBackupsDir,
  listAutoBackups,
  restoreFullBackup,
  runAutoBackupIfDue,
  runAutoBackupOnQuit,
} from './services/backupService';
import { exportDiagnosticsZip, installProcessErrorHandlers, logLine } from './services/logService';
import {
  clearLastSessionFile,
  cleanupStaleSessionTempFiles,
  readLastSessionFile,
  saveLastSessionFile,
} from './services/sessionService';
import type { BibleTranslation, OutputId, OutputStyle, SongStanza, SyncMode } from './types/jsview';

const isDev = process.env.NODE_ENV === 'development';
let mainWindow: BrowserWindow | null = null;
let splashWindow: BrowserWindow | null = null;
let displayManager: DisplayManager;
let overlayServer: OverlayServer;
let obsService: ObsService;

function getLogoPath(): string {
  const devPath = path.join(process.cwd(), 'assets', 'branding', 'js-view-logo.png');
  if (fs.existsSync(devPath)) return devPath;
  return path.join(process.resourcesPath, 'assets', 'branding', 'js-view-logo.png');
}

function createSplashWindow(): void {
  splashWindow = new BrowserWindow({
    width: 440,
    height: 380,
    frame: false,
    transparent: false,
    backgroundColor: '#0B0F17',
    resizable: false,
    center: true,
    alwaysOnTop: true,
    icon: getLogoPath(),
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  if (isDev) {
    splashWindow.loadURL('http://127.0.0.1:5173/#/splash');
  } else {
    splashWindow.loadFile(path.join(__dirname, '../dist/index.html'), { hash: '/splash' });
  }
}

function createMainWindow(): void {
  const preloadPath = path.join(__dirname, 'preload.js');
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1200,
    minHeight: 740,
    show: false,
    backgroundColor: '#0B0F17',
    title: 'JS VIEW — Church Presentation & Live Streaming',
    icon: getLogoPath(),
    autoHideMenuBar: true,
    webPreferences: {
      preload: preloadPath,
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  mainWindow.webContents.on('will-navigate', (event, targetUrl) => {
    const allowedPrefix = isDev
      ? 'http://127.0.0.1:5173/'
      : pathToFileURL(path.join(__dirname, '../dist/index.html')).toString();
    if (!targetUrl.startsWith(allowedPrefix)) {
      event.preventDefault();
    }
  });

  if (isDev) {
    mainWindow.loadURL('http://127.0.0.1:5173/');
  } else {
    mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
  }

  mainWindow.once('ready-to-show', () => {
    setTimeout(() => {
      if (splashWindow && !splashWindow.isDestroyed()) {
        splashWindow.close();
        splashWindow = null;
      }
      mainWindow?.show();
      mainWindow?.focus();
    }, 900);
  });

  mainWindow.webContents.on('render-process-gone', (_e, details) => {
    logLine('ERROR', 'renderer', `render-process-gone: ${details.reason} (exitCode=${details.exitCode})`);
  });

  mainWindow.on('closed', () => {
    displayManager.closeAllProjectors();
    mainWindow = null;
  });
}

function registerIpcHandlers(): void {
  // Outputs & Display Management
  ipcMain.handle('outputs:getState', () => displayManager.getState());
  ipcMain.handle('outputs:getDisplays', () => displayManager.getPhysicalDisplays());
  ipcMain.handle('outputs:identifyDisplays', () => displayManager.identifyDisplays());
  ipcMain.handle('outputs:sendTestPattern', (_e, outId: 'projector1' | 'projector2') =>
    displayManager.sendTestPattern(outId)
  );
  ipcMain.handle('outputs:getDisplayNotice', () => displayManager.getLastTopologyNotice());
  ipcMain.handle('outputs:assignMonitor', (_e, outId: 'projector1' | 'projector2', monId: string | null) => {
    displayManager.assignMonitor(outId, monId);
    return displayManager.getState();
  });
  ipcMain.handle('outputs:openProjector', (_e, outId: 'projector1' | 'projector2') =>
    displayManager.openProjectorWindow(outId)
  );
  ipcMain.handle('outputs:closeProjector', (_e, outId: 'projector1' | 'projector2') =>
    displayManager.closeProjectorWindow(outId)
  );
  ipcMain.handle('outputs:toggleFullscreen', (_e, outId: 'projector1' | 'projector2') =>
    displayManager.toggleFullscreen(outId)
  );
  ipcMain.handle('outputs:setSyncMode', (_e, mode: SyncMode) => {
    displayManager.setSyncMode(mode);
    return displayManager.getState();
  });
  ipcMain.handle('outputs:sendSlide', (_e, target: OutputId, slide, queue, index) => {
    displayManager.sendSlide(target, slide, queue, index);
    return displayManager.getState();
  });
  ipcMain.handle('outputs:stepSlide', (_e, target: OutputId, delta: 1 | -1) => {
    displayManager.stepSlide(target, delta);
    return displayManager.getState();
  });
  ipcMain.handle('outputs:control', (_e, target: OutputId, control: 'black' | 'clear' | 'pause' | 'live', val?: boolean) => {
    displayManager.setControl(target, control, val);
    return displayManager.getState();
  });
  ipcMain.handle('outputs:updateStyle', (_e, outId: OutputId, style: Partial<OutputStyle>) => {
    displayManager.updateStyle(outId, style);
    return displayManager.getState();
  });

  // Hebron Songs
  ipcMain.handle('songs:getSongbooks', () => {
    return getDb().prepare('SELECT * FROM songbooks ORDER BY id ASC').all();
  });

  ipcMain.handle(
    'songs:list',
    (_e, filters: { songbookId?: number; language?: string; query?: string; onlyFavs?: boolean }) => {
      const db = getDb();
      let sql = `
        SELECT s.*, sb.name as songbook_name
        FROM songs s
        JOIN songbooks sb ON sb.id = s.songbook_id
        WHERE 1=1
      `;
      const params: unknown[] = [];
      if (filters.songbookId) {
        sql += ' AND s.songbook_id = ?';
        params.push(filters.songbookId);
      }
      if (filters.language && filters.language !== 'all') {
        sql += ' AND s.language = ?';
        params.push(filters.language);
      }
      if (filters.onlyFavs) {
        sql += ' AND s.is_favourite = 1';
      }
      if (filters.query && filters.query.trim()) {
        const q = `%${filters.query.trim()}%`;
        sql += ' AND (s.song_number LIKE ? OR s.title LIKE ? OR s.full_lyrics LIKE ?)';
        params.push(q, q, q);
      }
      sql += ' ORDER BY CAST(s.song_number AS INTEGER) ASC, s.song_number ASC, s.id ASC LIMIT 300';
      return db.prepare(sql).all(...params);
    }
  );

  ipcMain.handle('songs:get', (_e, id: number) => {
    const db = getDb();
    const song = db
      .prepare('SELECT s.*, sb.name as songbook_name FROM songs s JOIN songbooks sb ON sb.id = s.songbook_id WHERE s.id = ?')
      .get(id) as Record<string, unknown> | undefined;
    if (!song) return null;
    const stanzas = db.prepare('SELECT * FROM song_stanzas WHERE song_id = ? ORDER BY sort_order ASC').all(id);
    return { ...song, stanzas };
  });

  ipcMain.handle('songs:save', (_e, payload: Record<string, unknown>) => {
    const db = getDb();
    const stanzas = (payload.stanzas as SongStanza[]) || parseLyricsIntoStanzas(String(payload.full_lyrics || ''));
    const fullLyrics = stanzas.map((s) => `${s.label}\n${s.lyrics}`).join('\n\n') || String(payload.full_lyrics || '');

    let songId = Number(payload.id || 0);
    const tx = db.transaction(() => {
      if (songId > 0) {
        db.prepare(
          `UPDATE songs SET songbook_id = ?, song_number = ?, title = ?, language = ?, full_lyrics = ?,
           source_info = ?, verification_status = ?, needs_ocr_review = ?, updated_at = datetime('now') WHERE id = ?`
        ).run(
          payload.songbook_id,
          payload.song_number,
          payload.title,
          payload.language,
          fullLyrics,
          payload.source_info || 'Manual Entry',
          payload.verification_status || 'Complete',
          payload.needs_ocr_review ? 1 : 0,
          songId
        );
        db.prepare('DELETE FROM song_stanzas WHERE song_id = ?').run(songId);
      } else {
        const res = db
          .prepare(
            `INSERT INTO songs (songbook_id, song_number, title, language, full_lyrics, source_info, verification_status, needs_ocr_review)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .run(
            payload.songbook_id,
            payload.song_number,
            payload.title,
            payload.language,
            fullLyrics,
            payload.source_info || 'Manual Entry',
            payload.verification_status || 'Complete',
            payload.needs_ocr_review ? 1 : 0
          );
        songId = res.lastInsertRowid;
      }

      const insSt = db.prepare(`
        INSERT INTO song_stanzas (song_id, stanza_type, stanza_number, label, lyrics, sort_order, needs_ocr_review)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `);
      stanzas.forEach((st, idx) => {
        insSt.run(songId, st.stanza_type, st.stanza_number, st.label, st.lyrics, idx, st.needs_ocr_review ? 1 : 0);
      });

      const count = (db.prepare('SELECT COUNT(*) as c FROM songs WHERE songbook_id = ?').get(payload.songbook_id) as { c: number }).c;
      db.prepare('UPDATE songbooks SET imported_count = ? WHERE id = ?').run(count, payload.songbook_id);
    });
    tx();
    return { id: songId };
  });

  ipcMain.handle('songs:delete', (_e, id: number) => {
    const db = getDb();
    const row = db.prepare('SELECT songbook_id FROM songs WHERE id = ?').get(id) as { songbook_id: number } | undefined;
    db.prepare('DELETE FROM songs WHERE id = ?').run(id);
    if (row) {
      const count = (db.prepare('SELECT COUNT(*) as c FROM songs WHERE songbook_id = ?').get(row.songbook_id) as { c: number }).c;
      db.prepare('UPDATE songbooks SET imported_count = ? WHERE id = ?').run(count, row.songbook_id);
    }
    return { ok: true };
  });

  ipcMain.handle('songs:toggleFav', (_e, id: number) => {
    const db = getDb();
    db.prepare('UPDATE songs SET is_favourite = CASE WHEN is_favourite = 1 THEN 0 ELSE 1 END WHERE id = ?').run(id);
    return { ok: true };
  });

  ipcMain.handle(
    'songs:importFile',
    (_e, filePath: string, songbookId: number, sourceName: string, ocrLanguage?: 'eng+tel' | 'tel') =>
      importSongsFromFile(filePath, songbookId, sourceName, true, ocrLanguage || 'eng+tel')
  );

  ipcMain.handle('songs:completenessReport', () => generateCompletenessReports());

  ipcMain.handle('songs:updateBookStatus', (_e, id: number, status: string, expectedCount?: number | null) => {
    getDb()
      .prepare('UPDATE songbooks SET authorization_status = ?, expected_count = ? WHERE id = ?')
      .run(status, expectedCount ?? null, id);
    return { ok: true };
  });

  // Bible
  ipcMain.handle('bible:getBooks', (_e, translation: BibleTranslation) => getBibleBooks(translation));
  ipcMain.handle('bible:getChapter', (_e, translation: BibleTranslation, bookNumber: number, chapter: number) =>
    getBibleChapter(translation, bookNumber, chapter)
  );
  ipcMain.handle('bible:search', (_e, translation: BibleTranslation, query: string) => searchBible(translation, query));
  ipcMain.handle('bible:importJson', (_e, filePath: string, translation: BibleTranslation) =>
    importBibleJson(filePath, translation)
  );
  ipcMain.handle('bible:stats', () => getBibleStats());
  ipcMain.handle('bible:verificationReport', () => getBibleVerificationReport());
  ipcMain.handle('bible:toggleFav', (_e, id: number) => {
    getDb().prepare('UPDATE bible_verses SET is_favourite = CASE WHEN is_favourite = 1 THEN 0 ELSE 1 END WHERE id = ?').run(id);
    return { ok: true };
  });

  // Presentations
  ipcMain.handle('presentations:list', () => getDb().prepare('SELECT * FROM presentations ORDER BY updated_at DESC').all());
  ipcMain.handle('presentations:get', (_e, id: number) => {
    const db = getDb();
    const pres = db.prepare('SELECT * FROM presentations WHERE id = ?').get(id) as Record<string, unknown> | undefined;
    if (!pres) return null;
    const slides = db.prepare('SELECT * FROM presentation_slides WHERE presentation_id = ? ORDER BY sort_order ASC').all(id);
    return { ...pres, slides };
  });
  ipcMain.handle('presentations:save', (_e, pres: Record<string, unknown>) => {
    const db = getDb();
    let presId = Number(pres.id || 0);
    const slides = (pres.slides as Record<string, unknown>[]) || [];
    const tx = db.transaction(() => {
      if (presId > 0) {
        db.prepare("UPDATE presentations SET title = ?, description = ?, updated_at = datetime('now') WHERE id = ?").run(
          pres.title,
          pres.description || '',
          presId
        );
        db.prepare('DELETE FROM presentation_slides WHERE presentation_id = ?').run(presId);
      } else {
        const res = db
          .prepare('INSERT INTO presentations (title, description) VALUES (?, ?)')
          .run(pres.title, pres.description || '');
        presId = res.lastInsertRowid;
      }
      const ins = db.prepare(
        `INSERT INTO presentation_slides (presentation_id, sort_order, title, body, slide_type, media_path, background_value, notes)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      );
      slides.forEach((s, idx) => {
        ins.run(
          presId,
          idx,
          s.title || '',
          s.body || '',
          s.slide_type || 'text',
          s.media_path || '',
          s.background_value || '',
          s.notes || ''
        );
      });
    });
    tx();
    return { id: presId };
  });
  ipcMain.handle('presentations:delete', (_e, id: number) => {
    getDb().prepare('DELETE FROM presentations WHERE id = ?').run(id);
    return { ok: true };
  });

  // Media
  ipcMain.handle('media:list', (_e, folder?: string, query?: string) => {
    const db = getDb();
    let sql = 'SELECT * FROM media_files WHERE 1=1';
    const params: unknown[] = [];
    if (folder && folder !== 'All') {
      sql += ' AND folder = ?';
      params.push(folder);
    }
    if (query && query.trim()) {
      sql += ' AND name LIKE ?';
      params.push(`%${query.trim()}%`);
    }
    sql += ' ORDER BY created_at DESC';
    return db.prepare(sql).all(...params);
  });
  ipcMain.handle('media:import', (_e, filePaths: string[], folder: string) => {
    const db = getDb();
    const ins = db.prepare(
      `INSERT OR IGNORE INTO media_files (name, file_path, media_type, extension, folder, size_bytes)
       VALUES (?, ?, ?, ?, ?, ?)`
    );
    let added = 0;
    const tx = db.transaction(() => {
      for (const fp of filePaths) {
        if (!fs.existsSync(fp)) continue;
        const ext = path.extname(fp).toLowerCase();
        const mediaType = ['.mp4', '.webm', '.mov'].includes(ext)
          ? 'video'
          : ['.mp3', '.wav', '.aac', '.ogg'].includes(ext)
          ? 'audio'
          : 'image';
        const stat = fs.statSync(fp);
        const res = ins.run(path.basename(fp), fp, mediaType, ext, folder || 'General', stat.size);
        if (res.changes > 0) added++;
      }
    });
    tx();
    return { added };
  });
  ipcMain.handle('media:delete', (_e, id: number) => {
    // Only removes from JS VIEW library; never deletes original file on disk
    getDb().prepare('DELETE FROM media_files WHERE id = ?').run(id);
    return { ok: true };
  });

  // Announcements
  ipcMain.handle('announcements:list', () => getDb().prepare('SELECT * FROM announcements ORDER BY id DESC').all());
  ipcMain.handle('announcements:save', (_e, item: Record<string, unknown>) => {
    const db = getDb();
    if (Number(item.id || 0) > 0) {
      db.prepare(
        `UPDATE announcements SET title = ?, description = ?, event_date = ?, event_time = ?, event_location = ?, image_path = ?, template = ? WHERE id = ?`
      ).run(
        item.title,
        item.description || '',
        item.event_date || '',
        item.event_time || '',
        item.event_location || '',
        item.image_path || '',
        item.template || 'modern',
        item.id
      );
      return { id: item.id };
    }
    const res = db
      .prepare(
        `INSERT INTO announcements (title, description, event_date, event_time, event_location, image_path, template)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        item.title,
        item.description || '',
        item.event_date || '',
        item.event_time || '',
        item.event_location || '',
        item.image_path || '',
        item.template || 'modern'
      );
    return { id: res.lastInsertRowid };
  });
  ipcMain.handle('announcements:delete', (_e, id: number) => {
    getDb().prepare('DELETE FROM announcements WHERE id = ?').run(id);
    return { ok: true };
  });

  // Backgrounds
  ipcMain.handle('backgrounds:list', () => getDb().prepare('SELECT * FROM backgrounds ORDER BY is_builtin DESC, id DESC').all());
  ipcMain.handle('backgrounds:add', (_e, bg: { name: string; category: string; value: string }) => {
    const res = getDb()
      .prepare('INSERT INTO backgrounds (name, category, value, is_builtin) VALUES (?, ?, ?, 0)')
      .run(bg.name, bg.category, bg.value);
    return { id: res.lastInsertRowid };
  });
  ipcMain.handle('backgrounds:delete', (_e, id: number) => {
    getDb().prepare('DELETE FROM backgrounds WHERE id = ? AND is_builtin = 0').run(id);
    return { ok: true };
  });

  // Service Planner
  ipcMain.handle('planner:list', () => {
    const rows = getDb().prepare('SELECT * FROM service_plans ORDER BY updated_at DESC').all() as {
      id: number;
      title: string;
      service_date: string;
      items_json: string;
      updated_at: string;
    }[];
    return rows.map((r) => ({
      id: r.id,
      title: r.title,
      service_date: r.service_date,
      items: JSON.parse(r.items_json || '[]'),
      updated_at: r.updated_at,
    }));
  });
  ipcMain.handle('planner:save', (_e, plan: { id?: number; title: string; service_date: string; items: unknown[] }) => {
    const db = getDb();
    const itemsJson = JSON.stringify(plan.items || []);
    if (plan.id && plan.id > 0) {
      db.prepare("UPDATE service_plans SET title = ?, service_date = ?, items_json = ?, updated_at = datetime('now') WHERE id = ?").run(
        plan.title,
        plan.service_date,
        itemsJson,
        plan.id
      );
      return { id: plan.id };
    }
    const res = db
      .prepare('INSERT INTO service_plans (title, service_date, items_json) VALUES (?, ?, ?)')
      .run(plan.title, plan.service_date, itemsJson);
    return { id: res.lastInsertRowid };
  });
  ipcMain.handle('planner:delete', (_e, id: number) => {
    getDb().prepare('DELETE FROM service_plans WHERE id = ?').run(id);
    return { ok: true };
  });

  // OBS
  ipcMain.handle('obs:getConfig', () => obsService.getConfig());
  ipcMain.handle('obs:saveConfig', (_e, cfg) => obsService.saveConfig(cfg));
  ipcMain.handle('obs:connect', () => obsService.connect());
  ipcMain.handle('obs:disconnect', () => obsService.disconnect());
  ipcMain.handle('obs:refreshScenes', () => obsService.refreshScenes());
  ipcMain.handle('obs:setScene', (_e, sceneName: string) => obsService.setCurrentScene(sceneName));
  ipcMain.handle('obs:getSceneItems', (_e, sceneName: string) => obsService.getSceneItems(sceneName));
  ipcMain.handle('obs:toggleSceneItem', (_e, sceneName: string, id: number, enabled: boolean) =>
    obsService.toggleSceneItem(sceneName, id, enabled)
  );
  ipcMain.handle('obs:restartOverlay', async (_e, port: number) => {
    if (typeof port !== 'number' || !Number.isInteger(port) || port < 1024 || port > 65535) {
      const msg = 'Invalid OBS overlay port: must be an integer between 1024 and 65535.';
      obsService.setOverlayError(msg);
      throw new Error(msg);
    }
    try {
      const activePort = await overlayServer.restart(port);
      obsService.saveConfig({ overlayPort: activePort, overlayError: undefined });
      return { port: activePort };
    } catch (err) {
      const code = (err as NodeJS.ErrnoException)?.code;
      const msg =
        code === 'EADDRINUSE'
          ? `OBS overlay port ${port} is in use. Change it in OBS Settings.`
          : `OBS overlay server failed to start on port ${port}.`;
      obsService.setOverlayError(msg);
      logLine('ERROR', 'overlay', msg, err);
      throw err;
    }
  });

  // Settings, History, Backup, Dialogs
  ipcMain.handle('settings:get', () => {
    const row = getDb().prepare("SELECT value FROM app_settings WHERE key = 'general'").get() as { value: string } | undefined;
    return row ? JSON.parse(row.value) : {};
  });
  ipcMain.handle('settings:save', (_e, settings) => {
    getDb()
      .prepare("INSERT OR REPLACE INTO app_settings (key, value, updated_at) VALUES ('general', ?, datetime('now'))")
      .run(JSON.stringify(settings));
    if (settings && typeof settings === 'object' && 'animations' in settings && settings.animations) {
      displayManager.setAnimations(settings.animations);
    }
    return { ok: true };
  });
  ipcMain.handle('session:getLast', () => readLastSessionFile());
  ipcMain.handle('session:save', (_e, snapshot: unknown) => saveLastSessionFile(snapshot));
  ipcMain.handle('session:clear', () => clearLastSessionFile());
  ipcMain.handle(
    'session:restoreOutput',
    (_e, outputId: OutputId, slide: unknown, queue: unknown[], index: number) => {
      displayManager.restoreOutputSlides(outputId, slide as never, (queue || []) as never[], index || 0);
      return displayManager.getState();
    }
  );
  ipcMain.handle('history:add', (_e, entry: { item_type: string; item_id: string; title: string; subtitle?: string }) => {
    getDb()
      .prepare('INSERT INTO recent_history (item_type, item_id, title, subtitle) VALUES (?, ?, ?, ?)')
      .run(entry.item_type, entry.item_id, entry.title, entry.subtitle || '');
    return { ok: true };
  });
  ipcMain.handle('history:list', () =>
    getDb().prepare('SELECT * FROM recent_history ORDER BY id DESC LIMIT 20').all()
  );
  ipcMain.handle('favourites:list', () => {
    const db = getDb();
    const favSongs = db.prepare('SELECT id, song_number, title, language FROM songs WHERE is_favourite = 1 LIMIT 20').all();
    const favVerses = db
      .prepare(
        `SELECT v.id, v.translation, v.chapter, v.verse, v.text, b.name as book_name
         FROM bible_verses v JOIN bible_books b ON b.translation = v.translation AND b.book_number = v.book_number
         WHERE v.is_favourite = 1 LIMIT 20`
      )
      .all();
    return { songs: favSongs, verses: favVerses };
  });
  ipcMain.handle('backup:export', (_e, destPath: string) => createFullBackupAsync(destPath));
  ipcMain.handle('backup:restore', (_e, srcPath: string) => restoreFullBackup(srcPath));
  ipcMain.handle('backup:listAuto', () => listAutoBackups());
  ipcMain.handle('backup:openFolder', () => shell.openPath(getAutoBackupsDir()));
  ipcMain.on('log:rendererError', (_e, payload: { source?: string; message?: string; detail?: string }) => {
    logLine('ERROR', payload?.source || 'renderer', payload?.message || 'Renderer error', payload?.detail);
  });
  ipcMain.handle('diagnostics:export', (_e, destPath: string) => {
    const row = getDb().prepare("SELECT value FROM app_settings WHERE key = 'general'").get() as { value: string } | undefined;
    const settings = row ? JSON.parse(row.value) : {};
    const obsCfg = obsService.getConfig();
    return exportDiagnosticsZip(destPath, {
      appVersion: app.getVersion(),
      electronVersion: process.versions.electron,
      displays: displayManager.getPhysicalDisplays(),
      settings,
      obsConfig: obsCfg,
      extraSecrets: obsCfg.password ? [obsCfg.password] : [],
    });
  });

  ipcMain.handle('dialog:openFile', async (_e, options) => {
    const props: ('openFile' | 'multiSelections')[] = ['openFile'];
    if (options?.multiSelections) props.push('multiSelections');
    const res = await dialog.showOpenDialog({
      properties: props,
      filters: options?.filters || [],
    });
    return res.canceled ? [] : res.filePaths;
  });

  ipcMain.handle('dialog:saveFile', async (_e, options) => {
    const res = await dialog.showSaveDialog({
      defaultPath: options?.defaultPath,
      filters: options?.filters || [],
    });
    return res.canceled ? null : res.filePath;
  });
}

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'jsview-media',
    privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true },
  },
]);

const gotTheLock = app.requestSingleInstanceLock();
if (!gotTheLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    }
  });

  app.whenReady().then(async () => {
    installProcessErrorHandlers();
    logLine('INFO', 'main', `JS VIEW ${app.getVersion()} starting`);
    protocol.handle('jsview-media', (request) => handleMediaRequest(request));

    await initDatabase();
    cleanupStaleBackupTempFiles();
    cleanupStaleSessionTempFiles();
    ensureBibleBooksSeeded();
    seedBuiltinBiblesIfEmpty();

    const preloadPath = path.join(__dirname, 'preload.js');
    displayManager = new DisplayManager(preloadPath, isDev);
    obsService = new ObsService();
    const overlayPort = obsService.getConfig().overlayPort;
    overlayServer = new OverlayServer(overlayPort);

    const isOutputLiveForBackup = (): boolean => {
      const st = displayManager.getState().outputs;
      return st.projector1.isLive || st.projector2.isLive || overlayServer.getClientCount() > 0;
    };

    const scheduleBackupCheck = () => {
      runAutoBackupIfDue({ isLive: isOutputLiveForBackup })
        .then((res) => {
          if (res.skipped && res.reason === 'live-output-active') {
            setTimeout(scheduleBackupCheck, 5 * 60 * 1000).unref();
          }
        })
        .catch(() => {});
    };
    scheduleBackupCheck();
    setInterval(scheduleBackupCheck, 6 * 60 * 60 * 1000).unref();
    try {
      await overlayServer.start(overlayPort);
      obsService.setOverlayError(undefined);
    } catch (err) {
      console.error('Overlay server failed:', err);
      logLine('ERROR', 'overlay', 'Overlay server failed to start', err);
      const code = (err as NodeJS.ErrnoException)?.code;
      const msg =
        code === 'EADDRINUSE'
          ? `OBS overlay port ${overlayPort} is in use. Change it in OBS Settings.`
          : `OBS overlay server failed to start on port ${overlayPort}.`;
      obsService.setOverlayError(msg);
    }

    displayManager.subscribe((outputs, syncMode) => {
      overlayServer.broadcast(outputs.obs);
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('outputs:state-changed', { outputs, syncMode });
      }
    });

    displayManager.subscribeNotice((notice) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('display:topology-notice', notice);
      }
    });

    obsService.subscribe((cfg) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('obs:config-changed', cfg);
      }
    });

    const onDisplayChange = () => displayManager.handleDisplayTopologyChange();
    const onPowerResume = () => displayManager.handleSystemResume();
    screen.on('display-added', onDisplayChange);
    screen.on('display-removed', onDisplayChange);
    screen.on('display-metrics-changed', onDisplayChange);
    powerMonitor.on('resume', onPowerResume);

    const unsubPersist = subscribePersistStatus((notice) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('db:persist-notice', notice);
      }
    });

    app.once('will-quit', () => {
      unsubPersist();
      screen.removeListener('display-added', onDisplayChange);
      screen.removeListener('display-removed', onDisplayChange);
      screen.removeListener('display-metrics-changed', onDisplayChange);
      powerMonitor.removeListener('resume', onPowerResume);
      displayManager?.closeAllProjectors();
    });

    registerIpcHandlers();
    createSplashWindow();
    createMainWindow();

    if (obsService.getConfig().autoConnect) {
      obsService.connect().catch(() => {});
    }
  });
}

let quitBackupDone = false;
let quitBackupInProgress = false;

app.on('before-quit', (e) => {
  if (!quitBackupDone) {
    e.preventDefault();
    if (quitBackupInProgress) return;
    quitBackupInProgress = true;
    Promise.resolve()
      .then(() => runAutoBackupOnQuit())
      .catch(() => {
        // never crash on quit backup failure
      })
      .finally(() => {
        cleanupStaleBackupTempFiles();
        flushDatabase();
        quitBackupDone = true;
        quitBackupInProgress = false;
        app.quit();
      });
    return;
  }
  flushDatabase();
});

app.on('window-all-closed', () => {
  overlayServer?.stop();
  closeDatabase();
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
