import { BrowserWindow, screen } from 'electron';
import path from 'path';
import { pathToFileURL } from 'url';
import { getDb } from '../db/database';
import { logLine } from './logService';
import type {
  AnimationSettings,
  OutputId,
  OutputState,
  OutputStyle,
  PhysicalDisplay,
  SlideContent,
  SyncMode,
} from '../types/jsview';

type StateListener = (outputs: Record<OutputId, OutputState>, syncMode: SyncMode) => void;
type NoticeListener = (notice: string | null) => void;

export class DisplayManager {
  private outputs: Record<OutputId, OutputState>;
  private syncMode: SyncMode = 'independent';
  private projectorWindows: Partial<Record<'projector1' | 'projector2', BrowserWindow>> = {};
  private identifyWindows: BrowserWindow[] = [];
  private identifyTimer: NodeJS.Timeout | null = null;
  private resumeTimer: NodeJS.Timeout | null = null;
  private fallenBackOutputs: Set<'projector1' | 'projector2'> = new Set();
  private lastTopologyNotice: string | null = null;
  private listeners: Set<StateListener> = new Set();
  private noticeListeners: Set<NoticeListener> = new Set();
  private preloadPath: string;
  private isDev: boolean;
  private animations: AnimationSettings;

  constructor(preloadPath: string, isDev: boolean) {
    this.preloadPath = preloadPath;
    this.isDev = isDev;
    this.animations = this.loadSavedAnimations();

    const savedStyles = this.loadSavedStyles();
    const savedMonitors = this.loadSavedMonitors();

    this.outputs = {
      projector1: {
        id: 'projector1',
        label: 'Projector 1',
        isLive: false,
        isBlack: false,
        isClear: false,
        isPaused: false,
        isFullscreen: false,
        monitorId: savedMonitors.projector1 || null,
        currentSlide: null,
        nextSlide: null,
        slideQueue: [],
        queueIndex: 0,
        style: savedStyles.projector1,
        animations: this.animations,
      },
      projector2: {
        id: 'projector2',
        label: 'Projector 2',
        isLive: false,
        isBlack: false,
        isClear: false,
        isPaused: false,
        isFullscreen: false,
        monitorId: savedMonitors.projector2 || null,
        currentSlide: null,
        nextSlide: null,
        slideQueue: [],
        queueIndex: 0,
        style: savedStyles.projector2,
        animations: this.animations,
      },
      obs: {
        id: 'obs',
        label: 'OBS View',
        isLive: true,
        isBlack: false,
        isClear: false,
        isPaused: false,
        isFullscreen: false,
        monitorId: null,
        currentSlide: null,
        nextSlide: null,
        slideQueue: [],
        queueIndex: 0,
        style: savedStyles.obs,
        animations: this.animations,
      },
    };
  }

  private loadSavedAnimations(): AnimationSettings {
    const fallback: AnimationSettings = {
      reduceAnimations: false,
      projectorTransition: 'fade',
      transitionDurationMs: 300,
      overlayAnimationsEnabled: true,
    };
    try {
      const row = getDb().prepare("SELECT value FROM app_settings WHERE key = 'general'").get() as
        | { value: string }
        | undefined;
      if (row?.value) {
        const parsed = JSON.parse(row.value) as { animations?: Partial<AnimationSettings> };
        if (parsed?.animations) {
          return { ...fallback, ...parsed.animations };
        }
      }
    } catch {
      // ignore
    }
    return fallback;
  }

  public setAnimations(animations: AnimationSettings): void {
    this.animations = animations;
    this.outputs.projector1.animations = animations;
    this.outputs.projector2.animations = animations;
    this.outputs.obs.animations = animations;
    this.emit();
  }

  private loadSavedStyles(): Record<OutputId, OutputStyle> {
    const db = getDb();
    const rows = db.prepare('SELECT output_id, style_json FROM output_settings').all() as {
      output_id: OutputId;
      style_json: string;
    }[];
    const map: Partial<Record<OutputId, OutputStyle>> = {};
    for (const r of rows) {
      try {
        map[r.output_id] = JSON.parse(r.style_json);
      } catch {
        // fallback handled below
      }
    }
    const fallback: OutputStyle = {
      fontFamily: "Inter, 'Noto Sans Telugu', 'Nirmala UI', Mangal, sans-serif",
      fontSize: 48,
      textColor: '#FFFFFF',
      accentColor: '#D4A853',
      backgroundColor: '#0A1020',
      backgroundType: 'gradient',
      backgroundValue: 'linear-gradient(135deg, #090D16 0%, #162447 50%, #1F122B 100%)',
      textAlign: 'center',
      verticalAlign: 'middle',
      lineSpacing: 1.4,
      showReference: true,
      textShadow: true,
      obsPosition: 'center',
      obsBoxBg: 'rgba(11, 15, 23, 0.78)',
    };
    return {
      projector1: map.projector1 || fallback,
      projector2: map.projector2 || { ...fallback },
      obs: map.obs || {
        ...fallback,
        fontSize: 38,
        backgroundColor: 'transparent',
        backgroundType: 'transparent',
        backgroundValue: 'transparent',
        verticalAlign: 'bottom',
        obsPosition: 'lower-third',
      },
    };
  }

  private loadSavedMonitors(): Partial<Record<OutputId, string | null>> {
    const db = getDb();
    const rows = db.prepare('SELECT output_id, monitor_id FROM monitor_assignments').all() as {
      output_id: OutputId;
      monitor_id: string | null;
    }[];
    const res: Partial<Record<OutputId, string | null>> = {};
    for (const r of rows) res[r.output_id] = r.monitor_id;
    return res;
  }

  public subscribe(listener: StateListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  public subscribeNotice(listener: NoticeListener): () => void {
    this.noticeListeners.add(listener);
    return () => this.noticeListeners.delete(listener);
  }

  public getLastTopologyNotice(): string | null {
    return this.lastTopologyNotice;
  }

  private emitNotice(notice: string | null): void {
    this.lastTopologyNotice = notice;
    for (const listener of this.noticeListeners) {
      listener(notice);
    }
  }

  private emit(): void {
    for (const listener of this.listeners) {
      listener(this.outputs, this.syncMode);
    }
    for (const key of ['projector1', 'projector2'] as const) {
      const win = this.projectorWindows[key];
      if (win && !win.isDestroyed()) {
        win.webContents.send('output:state-update', this.outputs[key]);
      }
    }
  }

  public getState(): { outputs: Record<OutputId, OutputState>; syncMode: SyncMode } {
    return { outputs: this.outputs, syncMode: this.syncMode };
  }

  public getPhysicalDisplays(): PhysicalDisplay[] {
    const primaryId = String(screen.getPrimaryDisplay().id);
    return screen.getAllDisplays().map((d, idx) => ({
      id: String(d.id),
      label: d.label || `Display ${idx + 1} (${d.size.width}×${d.size.height})${String(d.id) === primaryId ? ' [Primary]' : ''}`,
      isPrimary: String(d.id) === primaryId,
      bounds: d.bounds,
      scaleFactor: d.scaleFactor,
      connected: true,
    }));
  }

  public assignMonitor(outputId: 'projector1' | 'projector2', monitorId: string | null): void {
    this.outputs[outputId].monitorId = monitorId;
    const displays = this.getPhysicalDisplays();
    const found = displays.find((d) => d.id === monitorId);
    const db = getDb();
    db.prepare(
      `INSERT INTO monitor_assignments (output_id, monitor_id, monitor_label, updated_at)
       VALUES (?, ?, ?, datetime('now'))
       ON CONFLICT(output_id) DO UPDATE SET monitor_id = excluded.monitor_id, monitor_label = excluded.monitor_label, updated_at = datetime('now')`
    ).run(outputId, monitorId, found ? found.label : null);

    // If window is already open, reposition it
    const win = this.projectorWindows[outputId];
    if (win && !win.isDestroyed() && found) {
      win.setFullScreen(false);
      win.setBounds(found.bounds);
      win.setFullScreen(true);
    }
    this.emit();
  }

  public openProjectorWindow(outputId: 'projector1' | 'projector2'): { ok: boolean; warning?: string } {
    const existing = this.projectorWindows[outputId];
    if (existing && !existing.isDestroyed()) {
      existing.show();
      existing.focus();
      this.outputs[outputId].isLive = true;
      this.outputs[outputId].isFullscreen = existing.isFullScreen();
      this.emit();
      return { ok: true };
    }

    const displays = this.getPhysicalDisplays();
    if (displays.length === 0) {
      const msg = `${this.outputs[outputId].label}: No physical displays detected.`;
      this.emitNotice(msg);
      return { ok: false, warning: msg };
    }
    const assignedId = this.outputs[outputId].monitorId;
    let targetDisplay = displays.find((d) => d.id === assignedId);
    let warning: string | undefined;

    if (!targetDisplay) {
      if (assignedId) {
        this.fallenBackOutputs.add(outputId);
      }
      // Try to pick a non-primary display automatically if available
      const secondary = displays.filter((d) => !d.isPrimary);
      if (outputId === 'projector1' && secondary[0]) {
        targetDisplay = secondary[0];
      } else if (outputId === 'projector2' && secondary[1]) {
        targetDisplay = secondary[1];
      } else {
        targetDisplay = displays.find((d) => d.isPrimary) || displays[0];
        warning = `${this.outputs[outputId].label}: Assigned external monitor not detected. Opened on ${targetDisplay.label}.`;
        this.emitNotice(warning);
      }
    } else {
      this.fallenBackOutputs.delete(outputId);
    }

    const win = new BrowserWindow({
      x: targetDisplay.bounds.x,
      y: targetDisplay.bounds.y,
      width: targetDisplay.bounds.width,
      height: targetDisplay.bounds.height,
      frame: false,
      fullscreen: true,
      alwaysOnTop: false,
      skipTaskbar: false,
      backgroundColor: '#000000',
      title: `JS VIEW — ${this.outputs[outputId].label}`,
      webPreferences: {
        preload: this.preloadPath,
        contextIsolation: true,
        nodeIntegration: false,
      },
    });

    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    win.webContents.on('will-navigate', (event, targetUrl) => {
      const allowedPrefix = this.isDev
        ? 'http://127.0.0.1:5173/'
        : pathToFileURL(path.join(__dirname, '../../dist/index.html')).toString();
      if (!targetUrl.startsWith(allowedPrefix)) {
        event.preventDefault();
      }
    });

    const routeHash = `#/projector/${outputId === 'projector1' ? '1' : '2'}`;
    if (this.isDev) {
      win.loadURL(`http://127.0.0.1:5173/${routeHash}`);
    } else {
      win.loadFile(path.join(__dirname, '../../dist/index.html'), { hash: `/projector/${outputId === 'projector1' ? '1' : '2'}` });
    }

    win.on('closed', () => {
      if (this.projectorWindows[outputId] === win) {
        delete this.projectorWindows[outputId];
        this.outputs[outputId].isLive = false;
        this.outputs[outputId].isFullscreen = false;
        this.emit();
      }
    });

    win.webContents.on('did-finish-load', () => {
      win.webContents.send('output:state-update', this.outputs[outputId]);
    });

    this.projectorWindows[outputId] = win;
    this.outputs[outputId].isLive = true;
    this.outputs[outputId].isFullscreen = true;
    this.emit();
    return { ok: true, warning };
  }

  public closeProjectorWindow(outputId: 'projector1' | 'projector2'): void {
    const win = this.projectorWindows[outputId];
    if (win && !win.isDestroyed()) {
      win.close();
    }
    delete this.projectorWindows[outputId];
    this.outputs[outputId].isLive = false;
    this.outputs[outputId].isFullscreen = false;
    this.emit();
  }

  public toggleFullscreen(outputId: 'projector1' | 'projector2'): void {
    const win = this.projectorWindows[outputId];
    if (win && !win.isDestroyed()) {
      const next = !win.isFullScreen();
      win.setFullScreen(next);
      this.outputs[outputId].isFullscreen = next;
      this.emit();
    }
  }

  public setSyncMode(mode: SyncMode): void {
    this.syncMode = mode;
    this.emit();
  }

  private resolveTargetOutputs(primaryTarget: OutputId): OutputId[] {
    if (this.syncMode === 'full_sync') {
      return ['projector1', 'projector2', 'obs'];
    }
    if (this.syncMode === 'projector_sync' && (primaryTarget === 'projector1' || primaryTarget === 'projector2')) {
      return ['projector1', 'projector2'];
    }
    return [primaryTarget];
  }

  public sendSlide(target: OutputId, slide: SlideContent, queue?: SlideContent[], index?: number): void {
    const targets = this.resolveTargetOutputs(target);
    for (const id of targets) {
      const out = this.outputs[id];
      if (out.isPaused) continue;
      out.currentSlide = slide;
      out.isClear = false;
      out.isBlack = false;
      if (queue) {
        out.slideQueue = queue;
        out.queueIndex = index ?? 0;
        out.nextSlide = queue[(out.queueIndex ?? 0) + 1] || null;
      } else {
        out.nextSlide = null;
      }
    }
    this.emit();
  }

  public stepSlide(target: OutputId, delta: 1 | -1): void {
    const targets = this.resolveTargetOutputs(target);
    for (const id of targets) {
      const out = this.outputs[id];
      if (out.isPaused || out.slideQueue.length === 0) continue;
      const nextIdx = Math.max(0, Math.min(out.slideQueue.length - 1, out.queueIndex + delta));
      out.queueIndex = nextIdx;
      out.currentSlide = out.slideQueue[nextIdx] || null;
      out.nextSlide = out.slideQueue[nextIdx + 1] || null;
      out.isClear = false;
      out.isBlack = false;
    }
    this.emit();
  }

  public setControl(target: OutputId, control: 'black' | 'clear' | 'pause' | 'live', value?: boolean): void {
    const targets = this.resolveTargetOutputs(target);
    for (const id of targets) {
      const out = this.outputs[id];
      if (control === 'black') {
        out.isBlack = value !== undefined ? value : !out.isBlack;
        if (out.isBlack) out.isClear = false;
      } else if (control === 'clear') {
        out.isClear = value !== undefined ? value : !out.isClear;
        if (out.isClear) out.isBlack = false;
      } else if (control === 'pause') {
        out.isPaused = value !== undefined ? value : !out.isPaused;
      } else if (control === 'live') {
        if (id === 'projector1' || id === 'projector2') {
          const wantLive = value !== undefined ? value : !out.isLive;
          if (wantLive) this.openProjectorWindow(id);
          else this.closeProjectorWindow(id);
        } else {
          out.isLive = value !== undefined ? value : !out.isLive;
        }
      }
    }
    this.emit();
  }

  public updateStyle(outputId: OutputId, partialStyle: Partial<OutputStyle>): void {
    const updated = { ...this.outputs[outputId].style, ...partialStyle };
    this.outputs[outputId].style = updated;
    const db = getDb();
    db.prepare(
      `INSERT INTO output_settings (output_id, style_json, updated_at)
       VALUES (?, ?, datetime('now'))
       ON CONFLICT(output_id) DO UPDATE SET style_json = excluded.style_json, updated_at = datetime('now')`
    ).run(outputId, JSON.stringify(updated));
    this.emit();
  }

  private boundsMatch(
    a: { x: number; y: number; width: number; height: number },
    b: { x: number; y: number; width: number; height: number }
  ): boolean {
    return a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;
  }

  private moveWindowToDisplay(win: BrowserWindow, display: PhysicalDisplay): void {
    try {
      const wasFullscreen = win.isFullScreen();
      if (wasFullscreen) win.setFullScreen(false);
      win.setBounds(display.bounds);
      if (wasFullscreen) win.setFullScreen(true);
    } catch (err) {
      logLine('WARN', 'display', `Failed to reposition projector window to ${display.label}`, err);
    }
  }

  public handleDisplayTopologyChange(): void {
    const displays = this.getPhysicalDisplays();
    if (displays.length === 0) {
      this.emit();
      return;
    }

    const primaryDisplay = displays.find((d) => d.isPrimary) || displays[0];
    const secondary = displays.filter((d) => !d.isPrimary);
    const notices: string[] = [];

    for (const id of ['projector1', 'projector2'] as const) {
      const win = this.projectorWindows[id];
      if (!win || win.isDestroyed()) continue;

      const assignedId = this.outputs[id].monitorId;
      const winBounds = win.getBounds();

      if (assignedId) {
        const remembered = displays.find((d) => d.id === assignedId);
        if (remembered) {
          if (this.fallenBackOutputs.has(id) || !this.boundsMatch(winBounds, remembered.bounds)) {
            this.moveWindowToDisplay(win, remembered);
            if (this.fallenBackOutputs.has(id)) {
              this.fallenBackOutputs.delete(id);
              const msg = `${this.outputs[id].label}: Reconnected to assigned monitor (${remembered.label}).`;
              notices.push(msg);
              logLine('INFO', 'display', msg);
            }
          }
        } else {
          this.fallenBackOutputs.add(id);
          if (!this.boundsMatch(winBounds, primaryDisplay.bounds)) {
            this.moveWindowToDisplay(win, primaryDisplay);
          }
          const msg = `${this.outputs[id].label}: Assigned monitor disconnected. Moved safely to ${primaryDisplay.label}.`;
          notices.push(msg);
          logLine('WARN', 'display', msg);
        }
      } else {
        // Auto-select mode: verify current window center is inside a connected display
        const cx = winBounds.x + Math.floor(winBounds.width / 2);
        const cy = winBounds.y + Math.floor(winBounds.height / 2);
        const onConnected = displays.find(
          (d) => cx >= d.bounds.x && cx < d.bounds.x + d.bounds.width && cy >= d.bounds.y && cy < d.bounds.y + d.bounds.height
        );
        if (!onConnected) {
          const fallback =
            (id === 'projector1' ? secondary[0] : secondary[1]) || primaryDisplay;
          this.moveWindowToDisplay(win, fallback);
          const msg = `${this.outputs[id].label}: Display disconnected. Moved safely to ${fallback.label}.`;
          notices.push(msg);
          logLine('WARN', 'display', msg);
        }
      }
    }

    if (notices.length > 0) {
      this.emitNotice(
        `${notices.join(' ')} (Collect diagnostics for this: Settings → Export Diagnostics.)`
      );
    }
    this.emit();
  }

  public handleSystemResume(delayedRecheckMs = 1200): void {
    logLine('INFO', 'display', 'System power resume detected; rechecking display topology');
    this.handleDisplayTopologyChange();
    if (this.resumeTimer) {
      clearTimeout(this.resumeTimer);
      this.resumeTimer = null;
    }
    if (delayedRecheckMs > 0) {
      this.resumeTimer = setTimeout(() => {
        this.resumeTimer = null;
        this.handleDisplayTopologyChange();
      }, delayedRecheckMs);
      if (typeof this.resumeTimer.unref === 'function') {
        this.resumeTimer.unref();
      }
    }
  }

  public closeIdentifyWindows(): void {
    if (this.identifyTimer) {
      clearTimeout(this.identifyTimer);
      this.identifyTimer = null;
    }
    for (const win of this.identifyWindows) {
      if (win && !win.isDestroyed()) {
        try {
          win.close();
        } catch {
          // ignore
        }
      }
    }
    this.identifyWindows = [];
  }

  public identifyDisplays(durationMs = 3000): { ok: boolean; count: number } {
    this.closeIdentifyWindows();
    const displays = this.getPhysicalDisplays();
    displays.forEach((d, idx) => {
      const w = 320;
      const h = 180;
      const x = d.bounds.x + Math.floor((d.bounds.width - w) / 2);
      const y = d.bounds.y + Math.floor((d.bounds.height - h) / 2);
      const safeLabel = d.label.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
      const win = new BrowserWindow({
        x,
        y,
        width: w,
        height: h,
        frame: false,
        transparent: false,
        alwaysOnTop: true,
        skipTaskbar: true,
        focusable: false,
        resizable: false,
        backgroundColor: '#0B0F17',
        webPreferences: {
          contextIsolation: true,
          nodeIntegration: false,
        },
      });
      const html = `<!doctype html><html><body style="margin:0;height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;background:#0B0F17;color:#F8FAFC;font-family:system-ui,sans-serif;border:3px solid #F59E0B;box-sizing:border-box;text-align:center;">
        <div style="font-size:64px;font-weight:800;color:#FBBF24;line-height:1;">${idx + 1}</div>
        <div style="font-size:14px;font-weight:600;margin-top:8px;">${safeLabel}</div>
        <div style="font-size:12px;color:#94A3B8;margin-top:4px;">${d.bounds.width}×${d.bounds.height}${d.isPrimary ? ' • Primary' : ''}</div>
      </body></html>`;
      win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
      this.identifyWindows.push(win);
    });

    if (this.identifyWindows.length > 0) {
      this.identifyTimer = setTimeout(() => {
        this.closeIdentifyWindows();
      }, durationMs);
      if (typeof this.identifyTimer.unref === 'function') {
        this.identifyTimer.unref();
      }
    }
    return { ok: true, count: displays.length };
  }

  public sendTestPattern(outputId: 'projector1' | 'projector2'): { ok: boolean } {
    const out = this.outputs[outputId];
    out.currentSlide = {
      id: `test-pattern-${outputId}`,
      sourceType: 'custom',
      title: `${out.label} — Test Pattern`,
      body: `Display Alignment & Contrast Check\n${out.label} Active • JS VIEW`,
      reference: 'TEST PATTERN',
      language: 'en',
    };
    out.nextSlide = null;
    out.isClear = false;
    out.isBlack = false;
    this.emit();
    return { ok: true };
  }

  public restoreOutputSlides(
    outputId: OutputId,
    slide: SlideContent | null,
    queue: SlideContent[],
    index: number
  ): void {
    const out = this.outputs[outputId];
    out.currentSlide = slide;
    out.slideQueue = Array.isArray(queue) ? queue : [];
    out.queueIndex = index ?? 0;
    out.nextSlide = out.slideQueue[out.queueIndex + 1] || null;
    out.isClear = false;
    out.isBlack = false;
    this.emit();
  }

  public closeAllProjectors(): void {
    if (this.resumeTimer) {
      clearTimeout(this.resumeTimer);
      this.resumeTimer = null;
    }
    this.closeIdentifyWindows();
    this.closeProjectorWindow('projector1');
    this.closeProjectorWindow('projector2');
  }
}
