import OBSWebSocket from 'obs-websocket-js';
import { getDb } from '../db/database';
import type { ObsConfig } from '../types/jsview';
import { logLine } from './logService';

export class ObsService {
  private obs: OBSWebSocket;
  private config: ObsConfig;
  private reconnectTimer: NodeJS.Timeout | null = null;
  private manualDisconnect = false;
  private listeners: Set<(cfg: ObsConfig) => void> = new Set();

  constructor() {
    this.obs = new OBSWebSocket();
    this.config = this.loadConfig();

    this.obs.on('ConnectionClosed', () => {
      this.config.connected = false;
      this.emit();
      if (this.config.autoConnect && !this.manualDisconnect) {
        this.scheduleReconnect();
      }
    });

    this.obs.on('CurrentProgramSceneChanged', (data) => {
      this.config.currentScene = data.sceneName;
      this.emit();
    });
  }

  private loadConfig(): ObsConfig {
    const db = getDb();
    const row = db.prepare('SELECT host, port, password, overlay_port, auto_connect FROM obs_settings WHERE id = 1').get() as
      | { host: string; port: number; password: string; overlay_port: number; auto_connect: number }
      | undefined;

    return {
      host: row?.host || '127.0.0.1',
      port: row?.port || 4455,
      password: row?.password || '',
      overlayPort: row?.overlay_port || 3948,
      autoConnect: Boolean(row?.auto_connect),
      connected: false,
      currentScene: '',
      scenes: [],
    };
  }

  public subscribe(listener: (cfg: ObsConfig) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emit(): void {
    for (const l of this.listeners) l(this.config);
  }

  public getConfig(): ObsConfig {
    return this.config;
  }

  public setOverlayError(error?: string): void {
    this.config = { ...this.config, overlayError: error };
    this.emit();
  }

  public saveConfig(partial: Partial<ObsConfig>): ObsConfig {
    if (partial.port !== undefined && (!Number.isInteger(partial.port) || partial.port < 1024 || partial.port > 65535)) {
      throw new Error('Invalid OBS WebSocket port: must be an integer between 1024 and 65535.');
    }
    if (partial.overlayPort !== undefined && (!Number.isInteger(partial.overlayPort) || partial.overlayPort < 1024 || partial.overlayPort > 65535)) {
      throw new Error('Invalid OBS overlay port: must be an integer between 1024 and 65535.');
    }
    this.config = { ...this.config, ...partial };
    const db = getDb();
    db.prepare(
      `UPDATE obs_settings SET host = ?, port = ?, password = ?, overlay_port = ?, auto_connect = ? WHERE id = 1`
    ).run(
      this.config.host,
      this.config.port,
      this.config.password,
      this.config.overlayPort,
      this.config.autoConnect ? 1 : 0
    );
    this.emit();
    return this.config;
  }

  public async connect(): Promise<{ ok: boolean; error?: string }> {
    if (this.config.connected) {
      return { ok: true };
    }
    this.manualDisconnect = false;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    try {
      const url = `ws://${this.config.host}:${this.config.port}`;
      await this.obs.connect(url, this.config.password || undefined);
      this.config.connected = true;
      this.config.lastError = undefined;
      try {
        await this.refreshScenes();
      } catch {
        // Keep live connection even if initial scene fetch fails
      }
      this.emit();
      return { ok: true };
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to connect to OBS WebSocket';
      logLine('ERROR', 'obsService', `OBS connection failed: ${msg}`);
      this.config.connected = false;
      this.config.lastError = msg;
      this.emit();
      return { ok: false, error: msg };
    }
  }

  public async disconnect(): Promise<void> {
    this.manualDisconnect = true;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    try {
      await this.obs.disconnect();
    } catch {
      // ignore
    }
    this.config.connected = false;
    this.emit();
  }

  private scheduleReconnect(): void {
    if (this.manualDisconnect || this.reconnectTimer) return;
    this.reconnectTimer = setTimeout(async () => {
      this.reconnectTimer = null;
      await this.connect();
    }, 5000);
  }

  public async refreshScenes(): Promise<string[]> {
    if (!this.config.connected) return [];
    const res = await this.obs.call('GetSceneList');
    this.config.scenes = (res.scenes as { sceneName: string }[]).map((s) => s.sceneName).reverse();
    this.config.currentScene = res.currentProgramSceneName || '';
    this.emit();
    return this.config.scenes;
  }

  public async setCurrentScene(sceneName: string): Promise<void> {
    if (!this.config.connected) return;
    await this.obs.call('SetCurrentProgramScene', { sceneName });
    this.config.currentScene = sceneName;
    this.emit();
  }

  public async getSceneItems(sceneName: string): Promise<{ sceneItemId: number; sourceName: string; sceneItemEnabled: boolean }[]> {
    if (!this.config.connected) return [];
    const res = await this.obs.call('GetSceneItemList', { sceneName });
    return (res.sceneItems as unknown as { sceneItemId: number; sourceName: string; sceneItemEnabled: boolean }[]) || [];
  }

  public async toggleSceneItem(sceneName: string, sceneItemId: number, enabled: boolean): Promise<void> {
    if (!this.config.connected) return;
    await this.obs.call('SetSceneItemEnabled', { sceneName, sceneItemId, sceneItemEnabled: enabled });
  }
}
