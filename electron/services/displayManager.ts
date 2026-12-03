import { BrowserWindow, screen } from 'electron';
import path from 'path';
import { pathToFileURL } from 'url';
import { getDb } from '../db/database';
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

export class DisplayManager {
  private outputs: Record<OutputId, OutputState>;
  private syncMode: SyncMode = 'independent';
  private projectorWindows: Partial<Record<'projector1' | 'projector2', BrowserWindow>> = {};
  private listeners: Set<StateListener> = new Set();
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
      fontFamily: 'Inter, Noto Sans Telugu, sans-serif',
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
    const assignedId = this.outputs[outputId].monitorId;
    let targetDisplay = displays.find((d) => d.id === assignedId);
    let warning: string | undefined;

    if (!targetDisplay) {
      // Try to pick a non-primary display automatically if available
      const secondary = displays.filter((d) => !d.isPrimary);
      if (outputId === 'projector1' && secondary[0]) {
        targetDisplay = secondary[0];
      } else if (outputId === 'projector2' && secondary[1]) {
        targetDisplay = secondary[1];
      } else {
        targetDisplay = displays[0];
        warning = `${this.outputs[outputId].label}: Assigned external monitor not detected. Opened on primary display.`;
      }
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

  public handleDisplayTopologyChange(): void {
    this.emit();
  }

  public closeAllProjectors(): void {
    this.closeProjectorWindow('projector1');
    this.closeProjectorWindow('projector2');
  }
}
