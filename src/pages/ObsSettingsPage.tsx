import React, { useEffect, useState } from 'react';
import { Radio, Wifi, WifiOff, RefreshCw, Eye, EyeOff, Copy, Check, Tv, Layers } from 'lucide-react';
import type { ObsConfig, OutputState } from '../types/jsview';
import { getDefaultObsSyncUrl, getObsSyncUrl, isWebRuntime } from '../utils/obsSyncConfig';

interface ObsSettingsPageProps {
  obsConfig: ObsConfig;
  obsOutput: OutputState;
}

export const ObsSettingsPage: React.FC<ObsSettingsPageProps> = ({ obsConfig, obsOutput }) => {
  const [host, setHost] = useState(obsConfig.host);
  const [port, setPort] = useState(obsConfig.port);
  const [password, setPassword] = useState(obsConfig.password);
  const [overlayPort, setOverlayPort] = useState(obsConfig.overlayPort);
  const [autoConnect, setAutoConnect] = useState(obsConfig.autoConnect);
  const [obsRoom, setObsRoom] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('jsview:obsRoom') || '""');
    } catch {
      return '';
    }
  });
  const [obsSyncToken, setObsSyncToken] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('jsview:obsSyncToken') || '""');
    } catch {
      return '';
    }
  });
  const [obsSyncUrl, setObsSyncUrl] = useState(() => getObsSyncUrl());
  const [syncError, setSyncError] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState('');
  const [copied, setCopied] = useState(false);
  const [sceneItems, setSceneItems] = useState<{ sceneItemId: number; sourceName: string; sceneItemEnabled: boolean }[]>([]);

  useEffect(() => {
    setHost(obsConfig.host);
    setPort(obsConfig.port);
    setPassword(obsConfig.password);
    setOverlayPort(obsConfig.overlayPort);
    setAutoConnect(obsConfig.autoConnect);
    if (obsConfig.connected && obsConfig.currentScene) {
      window.jsview.getObsSceneItems(obsConfig.currentScene).then(setSceneItems).catch(() => {});
    }
  }, [obsConfig]);

  useEffect(() => {
    const onSyncStatus = (e: Event) => {
      const detail = (e as CustomEvent<{ ok: boolean; status: number; error?: string }>).detail;
      if (!detail || detail.ok) {
        setSyncError(null);
      } else if (detail.status === 401) {
        setSyncError('Invalid or missing Sync Token (401). Check your Sync Token below.');
      } else if (detail.status === 503) {
        setSyncError('Sync server storage or OBS_SYNC_TOKEN is not configured (503).');
      } else {
        setSyncError(detail.error || `Sync error (${detail.status})`);
      }
    };
    window.addEventListener('jsview:sync-status', onSyncStatus);
    return () => window.removeEventListener('jsview:sync-status', onSyncStatus);
  }, []);

  const isWebMode = isWebRuntime();
  const roomStr = String(obsRoom || '');
  const hasInvalidRoomChars = /[^a-zA-Z0-9_-]/.test(roomStr);
  const isRoomTooShort = roomStr.length > 0 && roomStr.length < 16;
  const isRoomInvalid = hasInvalidRoomChars || isRoomTooShort;

  const handleGenerateRoomId = () => {
    const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-';
    const bytes = new Uint8Array(24);
    crypto.getRandomValues(bytes);
    let id = '';
    for (let i = 0; i < bytes.length; i++) {
      id += alphabet[bytes[i] & 63];
    }
    setObsRoom(id);
    localStorage.setItem('jsview:obsRoom', JSON.stringify(id));
  };
  const overlayUrl = isWebMode
    ? `${window.location.origin}/overlay/obs?room=${encodeURIComponent(obsRoom)}`
    : `http://127.0.0.1:${overlayPort}/overlay/obs`;

  const handleSaveAndConnect = async () => {
    await window.jsview.saveObsConfig({ host, port: Number(port), password, overlayPort: Number(overlayPort), autoConnect });
    const res = await window.jsview.connectObs();
    setStatusMsg(res.ok ? 'Connected to OBS Studio!' : `Connection error: ${res.error}`);
  };

  const handleApplyOverlayPort = async () => {
    await window.jsview.restartOverlayServer(Number(overlayPort));
    setStatusMsg(`OBS Browser Overlay server restarted on port ${overlayPort}`);
  };

  const handleCopyUrl = () => {
    navigator.clipboard.writeText(overlayUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="p-6 space-y-6 overflow-y-auto h-full">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-bold text-white">OBS Studio Integration</h2>
          <p className="text-xs text-slate-400">
            Connect via OBS WebSocket v5 and configure the transparent Browser Source overlay.
          </p>
        </div>
        <div
          className={`px-3 py-1.5 rounded-full text-xs font-semibold flex items-center gap-1.5 ${
            obsConfig.connected
              ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
              : 'bg-slate-800 text-slate-400 border border-[#232F46]'
          }`}
        >
          {obsConfig.connected ? <Wifi className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5" />}
          {obsConfig.connected ? 'Connected to OBS' : 'Disconnected'}
        </div>
      </div>

      {statusMsg && (
        <div className="bg-[#161F30] border border-amber-500/40 rounded-xl px-4 py-2.5 text-xs text-amber-200">
          {statusMsg}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* WebSocket Settings */}
        <div className="bg-[#111827] border border-[#232F46] rounded-xl p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-semibold text-slate-200 uppercase tracking-wider flex items-center gap-2">
              <Radio className="w-4 h-4 text-rose-400" /> OBS WebSocket Connection
            </h3>
            {isWebMode && (
              <span className="px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 text-[10px] font-semibold">
                Desktop app only
              </span>
            )}
          </div>
          {isWebMode && (
            <p className="text-[11px] text-slate-400 bg-[#0B0F17] border border-[#1E293B] rounded-lg px-3 py-2">
              Local OBS Studio WebSocket (127.0.0.1:4455) requires the JS VIEW Windows desktop app. Use the Transparent OBS Browser Source card to sync over the web.
            </p>
          )}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">Host / IP</label>
              <input
                disabled={isWebMode}
                value={host}
                onChange={(e) => setHost(e.target.value)}
                className="w-full bg-[#0B0F17] border border-[#232F46] rounded-lg px-3 py-2 text-xs text-white disabled:opacity-50"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">WebSocket Port</label>
              <input
                disabled={isWebMode}
                type="number"
                value={port}
                onChange={(e) => setPort(Number(e.target.value))}
                className="w-full bg-[#0B0F17] border border-[#232F46] rounded-lg px-3 py-2 text-xs text-white disabled:opacity-50"
              />
            </div>
          </div>
          <div>
            <label className="block text-[11px] text-slate-400 mb-1">WebSocket Password</label>
            <input
              disabled={isWebMode}
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Leave empty if OBS auth is disabled"
              className="w-full bg-[#0B0F17] border border-[#232F46] rounded-lg px-3 py-2 text-xs text-white disabled:opacity-50"
            />
          </div>
          <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
            <input
              disabled={isWebMode}
              type="checkbox"
              checked={autoConnect}
              onChange={(e) => setAutoConnect(e.target.checked)}
              className="rounded border-slate-600 disabled:opacity-50"
            />
            Auto-connect &amp; reconnect on disconnection
          </label>
          <div className="flex gap-2 pt-1">
            <button
              disabled={isWebMode}
              onClick={handleSaveAndConnect}
              className="flex-1 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {obsConfig.connected ? 'Reconnect' : 'Save & Connect'}
            </button>
            {obsConfig.connected && (
              <button
                onClick={() => window.jsview.disconnectObs()}
                className="px-4 py-2 rounded-lg bg-rose-600/80 hover:bg-rose-600 text-white text-xs font-semibold"
              >
                Disconnect
              </button>
            )}
          </div>
        </div>

        {/* Browser Overlay URL & Styling */}
        <div className="bg-[#111827] border border-[#232F46] rounded-xl p-4 space-y-3 anim-section-in-2 anim-card-lift">
          <h3 className="text-xs font-semibold text-slate-200 uppercase tracking-wider flex items-center gap-2">
            <Tv className="w-4 h-4 text-amber-400" /> Transparent OBS Browser Source
          </h3>
          <div className="flex gap-2">
            <input
              readOnly
              value={overlayUrl}
              className="flex-1 bg-[#0B0F17] border border-[#232F46] rounded-lg px-3 py-2 text-xs font-mono text-amber-300"
            />
            <button
              onClick={handleCopyUrl}
              className="px-3 py-2 rounded-lg bg-[#161F30] hover:bg-[#1E293B] border border-[#232F46] text-xs text-slate-200 flex items-center gap-1"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? 'Copied' : 'Copy'}
            </button>
          </div>

          <div className="flex items-end gap-2">
            {isWebMode ? (
              <div className="flex-1 space-y-2.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block text-[11px] text-slate-400">
                        Room Name (16+ chars, random)
                      </label>
                      <button
                        type="button"
                        onClick={handleGenerateRoomId}
                        className="text-[11px] text-amber-400 hover:text-amber-300 font-semibold"
                      >
                        Generate random room ID
                      </button>
                    </div>
                    <input
                      value={obsRoom}
                      placeholder="e.g. a9f3k8x2m7q4p1z6r8t2w5y9"
                      onChange={(e) => {
                        const v = e.target.value.replace(/[^a-zA-Z0-9_-]/g, '');
                        setObsRoom(v);
                        localStorage.setItem('jsview:obsRoom', JSON.stringify(v));
                      }}
                      className="w-full bg-[#0B0F17] border border-[#232F46] rounded-lg px-3 py-2 text-xs text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">
                      Sync Token (matches server OBS_SYNC_TOKEN)
                    </label>
                    <input
                      type="password"
                      value={obsSyncToken}
                      placeholder="Bearer token"
                      onChange={(e) => {
                        const v = e.target.value;
                        setObsSyncToken(v);
                        localStorage.setItem('jsview:obsSyncToken', JSON.stringify(v));
                      }}
                      className="w-full bg-[#0B0F17] border border-[#232F46] rounded-lg px-3 py-2 text-xs text-white"
                    />
                    <p className="text-[10px] text-slate-500 mt-1">
                      Never put the token in the OBS browser-source URL; it is only used for sending updates.
                    </p>
                  </div>
                </div>
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">
                    Sync Endpoint URL (default: {getDefaultObsSyncUrl()})
                  </label>
                  <input
                    value={obsSyncUrl}
                    placeholder={getDefaultObsSyncUrl()}
                    onChange={(e) => {
                      const v = e.target.value.trim();
                      setObsSyncUrl(v);
                      localStorage.setItem('jsview:obsSyncUrl', JSON.stringify(v));
                    }}
                    className="w-full bg-[#0B0F17] border border-[#232F46] rounded-lg px-3 py-2 text-xs text-white font-mono"
                  />
                </div>
                {(!obsRoom || !obsSyncToken) && (
                  <div className="text-[11px] text-amber-300 bg-amber-950/40 border border-amber-500/30 rounded-lg px-3 py-2">
                    Enter both a <strong>Room Name</strong> and <strong>Sync Token</strong> to enable live OBS overlay sync.
                  </div>
                )}
                {isRoomInvalid && (
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-rose-300 bg-rose-950/40 border border-rose-500/30 rounded-lg px-3 py-2">
                    <span>
                      {hasInvalidRoomChars
                        ? 'Saved Room Name contains invalid characters (only letters, numbers, _ and - are allowed).'
                        : `Saved Room Name is too short (${roomStr.length}/16 chars min) and will be rejected with 400.`}
                    </span>
                    <button
                      type="button"
                      onClick={handleGenerateRoomId}
                      className="px-2.5 py-1 rounded bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 font-semibold"
                    >
                      Generate random room ID
                    </button>
                  </div>
                )}
                {syncError && (
                  <div className="text-[11px] text-rose-300 bg-rose-950/40 border border-rose-500/30 rounded-lg px-3 py-2">
                    {syncError}
                  </div>
                )}
              </div>
            ) : (
              <div className="flex-1 space-y-2.5">
                <div className="flex items-end gap-2">
                  <div className="flex-1">
                    <label className="block text-[11px] text-slate-400 mb-1">Overlay Server Port</label>
                    <input
                      type="number"
                      value={overlayPort}
                      onChange={(e) => setOverlayPort(Number(e.target.value))}
                      className="w-full bg-[#0B0F17] border border-[#232F46] rounded-lg px-3 py-2 text-xs text-white"
                    />
                  </div>
                  <button
                    onClick={handleApplyOverlayPort}
                    className="px-4 py-2 rounded-lg bg-[#9E3424] hover:bg-[#b53c2a] text-white text-xs font-semibold"
                  >
                    Apply Port
                  </button>
                </div>
                {isRoomInvalid && (
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-rose-300 bg-rose-950/40 border border-rose-500/30 rounded-lg px-3 py-2">
                    <span>
                      {hasInvalidRoomChars
                        ? 'Saved web sync Room Name contains invalid characters (only letters, numbers, _ and - are allowed).'
                        : `Saved web sync Room Name is too short (${roomStr.length}/16 chars min).`}
                    </span>
                    <button
                      type="button"
                      onClick={handleGenerateRoomId}
                      className="px-2.5 py-1 rounded bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 font-semibold"
                    >
                      Generate random room ID
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3 pt-1">
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">OBS Layout Position</label>
              <select
                value={obsOutput.style.obsPosition}
                onChange={(e) => window.jsview.updateOutputStyle('obs', { obsPosition: e.target.value })}
                className="w-full bg-[#0B0F17] border border-[#232F46] rounded-lg px-2.5 py-2 text-xs text-white"
              >
                <option value="lower-third">Lower Third</option>
                <option value="center">Center</option>
                <option value="top">Top</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">Font Size ({obsOutput.style.fontSize}px)</label>
              <input
                type="range"
                min={22}
                max={64}
                value={obsOutput.style.fontSize}
                onChange={(e) => window.jsview.updateOutputStyle('obs', { fontSize: Number(e.target.value) })}
                className="w-full mt-2"
              />
            </div>
          </div>

          <div className="bg-[#0B0F17] border border-[#1E293B] rounded-lg p-2.5 text-[11px] text-slate-400 space-y-1">
            <div className="font-semibold text-slate-300">How to add in OBS Studio:</div>
            <div>1. In OBS Studio, click <strong>+</strong> under Sources → <strong>Browser</strong>.</div>
            <div>2. Paste <code className="text-amber-300">{overlayUrl}</code>, set Width <strong>1920</strong>, Height <strong>1080</strong>.</div>
            <div>3. Leave Custom CSS empty — JS VIEW renders a 100% transparent background automatically.</div>
          </div>
        </div>
      </div>

      {/* Live OBS Scenes & Sources */}
      <div className="bg-[#111827] border border-[#232F46] rounded-xl p-4 space-y-3 anim-section-in-3 anim-card-lift">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold text-slate-200 uppercase tracking-wider flex items-center gap-2">
            <Layers className="w-4 h-4 text-sky-400" /> OBS Scenes &amp; Sources
          </h3>
          <button
            onClick={() => window.jsview.refreshObsScenes()}
            disabled={!obsConfig.connected}
            className="px-2.5 py-1 rounded bg-[#161F30] text-xs text-slate-300 flex items-center gap-1 disabled:opacity-40"
          >
            <RefreshCw className="w-3 h-3" /> Refresh
          </button>
        </div>

        {!obsConfig.connected ? (
          <p className="text-xs text-slate-500">Connect to OBS Studio above to view and switch scenes/sources.</p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <div className="text-[11px] text-slate-400 font-medium">Scenes</div>
              {obsConfig.scenes.map((sc) => (
                <button
                  key={sc}
                  onClick={() => window.jsview.setObsScene(sc)}
                  className={`w-full text-left px-3 py-2 rounded-lg text-xs font-medium border ${
                    obsConfig.currentScene === sc
                      ? 'bg-[#9E3424] border-[#9E3424] text-white'
                      : 'bg-[#0B0F17] border-[#1E293B] text-slate-300 hover:border-slate-500'
                  }`}
                >
                  {sc}
                </button>
              ))}
            </div>
            <div className="space-y-1.5">
              <div className="text-[11px] text-slate-400 font-medium">
                Sources in "{obsConfig.currentScene}"
              </div>
              {sceneItems.map((item) => (
                <div
                  key={item.sceneItemId}
                  className="flex items-center justify-between bg-[#0B0F17] border border-[#1E293B] px-3 py-2 rounded-lg text-xs"
                >
                  <span className="text-slate-200">{item.sourceName}</span>
                  <button
                    onClick={() =>
                      window.jsview.toggleObsSceneItem(obsConfig.currentScene, item.sceneItemId, !item.sceneItemEnabled)
                    }
                    className={`p-1 rounded ${item.sceneItemEnabled ? 'text-emerald-400' : 'text-slate-500'}`}
                  >
                    {item.sceneItemEnabled ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
