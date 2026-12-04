import { contextBridge, ipcRenderer } from 'electron';
import type { BibleTranslation, OutputId, OutputState, SyncMode } from './types/jsview';

const api = {
  // Outputs & Displays
  getOutputState: () => ipcRenderer.invoke('outputs:getState'),
  getDisplays: () => ipcRenderer.invoke('outputs:getDisplays'),
  identifyDisplays: () => ipcRenderer.invoke('outputs:identifyDisplays'),
  sendTestPattern: (outputId: 'projector1' | 'projector2') => ipcRenderer.invoke('outputs:sendTestPattern', outputId),
  getDisplayNotice: () => ipcRenderer.invoke('outputs:getDisplayNotice'),
  onDisplayNotice: (cb: (notice: string | null) => void) => {
    const handler = (_: unknown, notice: string | null) => cb(notice);
    ipcRenderer.on('display:topology-notice', handler);
    return () => ipcRenderer.removeListener('display:topology-notice', handler);
  },
  assignMonitor: (outputId: 'projector1' | 'projector2', monitorId: string | null) =>
    ipcRenderer.invoke('outputs:assignMonitor', outputId, monitorId),
  openProjector: (outputId: 'projector1' | 'projector2') => ipcRenderer.invoke('outputs:openProjector', outputId),
  closeProjector: (outputId: 'projector1' | 'projector2') => ipcRenderer.invoke('outputs:closeProjector', outputId),
  toggleFullscreen: (outputId: 'projector1' | 'projector2') => ipcRenderer.invoke('outputs:toggleFullscreen', outputId),
  setSyncMode: (mode: SyncMode) => ipcRenderer.invoke('outputs:setSyncMode', mode),
  sendSlide: (target: OutputId, slide: unknown, queue?: unknown[], index?: number) =>
    ipcRenderer.invoke('outputs:sendSlide', target, slide, queue, index),
  stepSlide: (target: OutputId, delta: 1 | -1) => ipcRenderer.invoke('outputs:stepSlide', target, delta),
  controlOutput: (target: OutputId, control: 'black' | 'clear' | 'pause' | 'live', value?: boolean) =>
    ipcRenderer.invoke('outputs:control', target, control, value),
  updateOutputStyle: (outputId: OutputId, style: unknown) => ipcRenderer.invoke('outputs:updateStyle', outputId, style),

  onOutputsUpdate: (cb: (data: { outputs: Record<OutputId, OutputState>; syncMode: SyncMode }) => void) => {
    const handler = (_: unknown, data: { outputs: Record<OutputId, OutputState>; syncMode: SyncMode }) => cb(data);
    ipcRenderer.on('outputs:state-changed', handler);
    return () => ipcRenderer.removeListener('outputs:state-changed', handler);
  },
  onSingleOutputUpdate: (cb: (state: OutputState) => void) => {
    const handler = (_: unknown, state: OutputState) => cb(state);
    ipcRenderer.on('output:state-update', handler);
    return () => ipcRenderer.removeListener('output:state-update', handler);
  },

  // Hebron Songs
  getSongbooks: () => ipcRenderer.invoke('songs:getSongbooks'),
  listSongs: (filters: { songbookId?: number; language?: string; query?: string; onlyFavs?: boolean }) =>
    ipcRenderer.invoke('songs:list', filters),
  getSong: (id: number) => ipcRenderer.invoke('songs:get', id),
  saveSong: (song: unknown) => ipcRenderer.invoke('songs:save', song),
  deleteSong: (id: number) => ipcRenderer.invoke('songs:delete', id),
  toggleSongFav: (id: number) => ipcRenderer.invoke('songs:toggleFav', id),
  importSongFile: (filePath: string, songbookId: number, sourceName: string, ocrLanguage?: 'eng+tel' | 'tel') =>
    ipcRenderer.invoke('songs:importFile', filePath, songbookId, sourceName, ocrLanguage),
  getCompletenessReport: () => ipcRenderer.invoke('songs:completenessReport'),
  updateSongbookStatus: (id: number, status: string, expectedCount?: number | null) =>
    ipcRenderer.invoke('songs:updateBookStatus', id, status, expectedCount),

  // Bible
  getBibleBooks: (translation: BibleTranslation) => ipcRenderer.invoke('bible:getBooks', translation),
  getBibleChapter: (translation: BibleTranslation, bookNumber: number, chapter: number) =>
    ipcRenderer.invoke('bible:getChapter', translation, bookNumber, chapter),
  searchBible: (translation: BibleTranslation, query: string) => ipcRenderer.invoke('bible:search', translation, query),
  importBibleJson: (filePath: string, translation: BibleTranslation) =>
    ipcRenderer.invoke('bible:importJson', filePath, translation),
  getBibleStats: () => ipcRenderer.invoke('bible:stats'),
  getBibleVerificationReport: () => ipcRenderer.invoke('bible:verificationReport'),
  toggleBibleFav: (id: number) => ipcRenderer.invoke('bible:toggleFav', id),

  // Presentations
  listPresentations: () => ipcRenderer.invoke('presentations:list'),
  getPresentation: (id: number) => ipcRenderer.invoke('presentations:get', id),
  savePresentation: (pres: unknown) => ipcRenderer.invoke('presentations:save', pres),
  deletePresentation: (id: number) => ipcRenderer.invoke('presentations:delete', id),

  // Media
  listMedia: (folder?: string, query?: string) => ipcRenderer.invoke('media:list', folder, query),
  importMediaFiles: (filePaths: string[], folder: string) => ipcRenderer.invoke('media:import', filePaths, folder),
  deleteMediaRecord: (id: number) => ipcRenderer.invoke('media:delete', id),

  // Announcements
  listAnnouncements: () => ipcRenderer.invoke('announcements:list'),
  saveAnnouncement: (item: unknown) => ipcRenderer.invoke('announcements:save', item),
  deleteAnnouncement: (id: number) => ipcRenderer.invoke('announcements:delete', id),

  // Backgrounds
  listBackgrounds: () => ipcRenderer.invoke('backgrounds:list'),
  addBackground: (bg: unknown) => ipcRenderer.invoke('backgrounds:add', bg),
  deleteBackground: (id: number) => ipcRenderer.invoke('backgrounds:delete', id),

  // Service Planner
  listServicePlans: () => ipcRenderer.invoke('planner:list'),
  saveServicePlan: (plan: unknown) => ipcRenderer.invoke('planner:save', plan),
  deleteServicePlan: (id: number) => ipcRenderer.invoke('planner:delete', id),

  // OBS
  getObsConfig: () => ipcRenderer.invoke('obs:getConfig'),
  saveObsConfig: (cfg: unknown) => ipcRenderer.invoke('obs:saveConfig', cfg),
  connectObs: () => ipcRenderer.invoke('obs:connect'),
  disconnectObs: () => ipcRenderer.invoke('obs:disconnect'),
  refreshObsScenes: () => ipcRenderer.invoke('obs:refreshScenes'),
  setObsScene: (sceneName: string) => ipcRenderer.invoke('obs:setScene', sceneName),
  getObsSceneItems: (sceneName: string) => ipcRenderer.invoke('obs:getSceneItems', sceneName),
  toggleObsSceneItem: (sceneName: string, sceneItemId: number, enabled: boolean) =>
    ipcRenderer.invoke('obs:toggleSceneItem', sceneName, sceneItemId, enabled),
  restartOverlayServer: (port: number) => ipcRenderer.invoke('obs:restartOverlay', port),
  onObsUpdate: (cb: (cfg: unknown) => void) => {
    const handler = (_: unknown, cfg: unknown) => cb(cfg);
    ipcRenderer.on('obs:config-changed', handler);
    return () => ipcRenderer.removeListener('obs:config-changed', handler);
  },

  // Settings, History, Backup, Dialogs
  getSettings: () => ipcRenderer.invoke('settings:get'),
  saveSettings: (settings: unknown) => ipcRenderer.invoke('settings:save', settings),
  getLastSession: () => ipcRenderer.invoke('session:getLast'),
  saveSession: (snapshot: unknown) => ipcRenderer.invoke('session:save', snapshot),
  clearSession: () => ipcRenderer.invoke('session:clear'),
  restoreSessionOutput: (outputId: OutputId, slide: unknown, queue: unknown[], index: number) =>
    ipcRenderer.invoke('session:restoreOutput', outputId, slide, queue, index),
  addRecentHistory: (entry: { item_type: string; item_id: string; title: string; subtitle?: string }) =>
    ipcRenderer.invoke('history:add', entry),
  listRecentHistory: () => ipcRenderer.invoke('history:list'),
  listFavourites: () => ipcRenderer.invoke('favourites:list'),
  exportBackup: (destPath: string) => ipcRenderer.invoke('backup:export', destPath),
  restoreBackup: (srcPath: string) => ipcRenderer.invoke('backup:restore', srcPath),
  listAutoBackups: () => ipcRenderer.invoke('backup:listAuto'),
  openBackupsFolder: () => ipcRenderer.invoke('backup:openFolder'),
  logRendererError: (payload: { source?: string; message?: string; detail?: string }) =>
    ipcRenderer.send('log:rendererError', payload),
  exportDiagnostics: (destPath: string) => ipcRenderer.invoke('diagnostics:export', destPath),
  openFileDialog: (options: { filters?: { name: string; extensions: string[] }[]; multiSelections?: boolean }) =>
    ipcRenderer.invoke('dialog:openFile', options),
  saveFileDialog: (options: { defaultPath?: string; filters?: { name: string; extensions: string[] }[] }) =>
    ipcRenderer.invoke('dialog:saveFile', options),
  onPersistNotice: (cb: (notice: string | null) => void) => {
    const handler = (_: unknown, notice: string | null) => cb(notice);
    ipcRenderer.on('db:persist-notice', handler);
    return () => ipcRenderer.removeListener('db:persist-notice', handler);
  },
};

contextBridge.exposeInMainWorld('jsview', api);
export type JsViewApi = typeof api;
