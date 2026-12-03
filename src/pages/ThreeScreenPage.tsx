import React, { useEffect, useState } from 'react';
import { Monitor, Radio, RefreshCw, Maximize2, Power, AlertTriangle, Link2 } from 'lucide-react';
import type { OutputId, OutputState, PhysicalDisplay, SyncMode } from '../types/jsview';
import { isWebRuntime } from '../utils/obsSyncConfig';

interface ThreeScreenPageProps {
  outputs: Record<OutputId, OutputState>;
  syncMode: SyncMode;
  onChangeSyncMode: (mode: SyncMode) => void;
  overlayPort: number;
}

export const ThreeScreenPage: React.FC<ThreeScreenPageProps> = ({
  outputs,
  syncMode,
  onChangeSyncMode,
  overlayPort,
}) => {
  const [displays, setDisplays] = useState<PhysicalDisplay[]>([]);
  const [warning, setWarning] = useState<string | null>(null);
  const isWeb = isWebRuntime();

  const loadDisplays = async () => {
    const list = await window.jsview.getDisplays();
    setDisplays(list);
  };

  useEffect(() => {
    loadDisplays();
    window.jsview.getDisplayNotice?.().then((n) => {
      if (n) setWarning(n);
    });
    const unsub = window.jsview.onDisplayNotice?.((n) => {
      setWarning(n);
      loadDisplays();
    });
    return () => {
      unsub?.();
    };
  }, []);

  const handleOpenProjector = async (id: 'projector1' | 'projector2') => {
    const res = await window.jsview.openProjector(id);
    if (res.warning) setWarning(res.warning);
    else setWarning(null);
  };

  return (
    <div className="p-6 space-y-6 overflow-y-auto h-full">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-bold text-white">Three-Screen Management</h2>
          <p className="text-xs text-slate-400">
            Configure Projector 1, Projector 2 (extended desktop fullscreen), and OBS View (transparent browser overlay).
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => window.jsview.identifyDisplays()}
            disabled={isWeb}
            title={isWeb ? 'Desktop app only' : 'Flash display numbers on all connected monitors'}
            className={`px-3 py-2 rounded-lg border text-xs font-medium flex items-center gap-1.5 ${
              isWeb
                ? 'bg-[#161F30] border-[#232F46] text-slate-500 cursor-not-allowed opacity-75'
                : 'bg-[#161F30] hover:bg-[#1E293B] border-[#232F46] text-amber-300'
            }`}
          >
            <Monitor className="w-3.5 h-3.5" /> Identify Displays
            {isWeb && <span className="px-1 py-0.5 rounded bg-amber-500/20 text-amber-300 text-[9px]">Desktop app only</span>}
          </button>
          <button
            onClick={loadDisplays}
            className="px-3 py-2 rounded-lg bg-[#161F30] hover:bg-[#1E293B] border border-[#232F46] text-xs font-medium flex items-center gap-1.5 text-slate-200"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Detect Monitors
          </button>
        </div>
      </div>

      {displays.length < 2 && (
        <div className="bg-amber-500/10 border border-amber-500/30 rounded-xl p-3 flex items-start gap-2.5 text-xs text-amber-200">
          <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
          <div>
            <strong>Single Display Detected:</strong> Only {displays.length} physical monitor is currently connected.
            Connect external church projectors via HDMI/VGA in Windows Extended Desktop mode to assign Projector 1 and Projector 2 to separate screens.
          </div>
        </div>
      )}

      {warning && (
        <div className="bg-rose-500/10 border border-rose-500/30 rounded-xl p-3 text-xs text-rose-200 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
          <span>{warning}</span>
        </div>
      )}

      {/* Synchronization Mode */}
      <div className="bg-[#111827] border border-[#232F46] rounded-xl p-4 anim-section-in-1">
        <div className="flex items-center gap-2 text-xs font-semibold text-slate-200 uppercase tracking-wider mb-3">
          <Link2 className="w-4 h-4 text-amber-400" /> Output Synchronization Mode
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {[
            {
              id: 'independent' as SyncMode,
              title: 'Independent Mode',
              desc: 'All three outputs (Projector 1, Projector 2, OBS View) can display completely different content.',
            },
            {
              id: 'projector_sync' as SyncMode,
              title: 'Projector Sync Mode',
              desc: 'Projector 1 and Projector 2 show identical content. OBS View remains independent.',
            },
            {
              id: 'full_sync' as SyncMode,
              title: 'Full Sync Mode',
              desc: 'All three outputs show the same slide, while OBS View keeps its transparent overlay styling.',
            },
          ].map((m) => (
            <button
              key={m.id}
              onClick={() => onChangeSyncMode(m.id)}
              className={`p-3 rounded-xl border text-left transition-all ${
                syncMode === m.id
                  ? 'border-amber-500 bg-[#161F30]'
                  : 'border-[#232F46] bg-[#0B0F17] hover:border-slate-500'
              }`}
            >
              <div className="text-xs font-bold text-white">{m.title}</div>
              <div className="text-[11px] text-slate-400 mt-1">{m.desc}</div>
            </button>
          ))}
        </div>
      </div>

      {/* Output Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 anim-section-in-2">
        {(['projector1', 'projector2'] as const).map((id) => {
          const out = outputs[id];
          return (
            <div key={id} className="bg-[#111827] border border-[#232F46] rounded-xl p-4 space-y-3 anim-card-lift">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 font-semibold text-sm text-white">
                  <Monitor className="w-4 h-4 text-sky-400" />
                  {out.label}
                </div>
                <span className={`text-[10px] font-bold px-2 py-0.5 rounded ${out.isLive ? 'bg-emerald-500/20 text-emerald-400' : 'bg-slate-800 text-slate-400'}`}>
                  {out.isLive ? 'LIVE' : 'CLOSED'}
                </span>
              </div>

              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Assigned Physical Monitor</label>
                <select
                  value={out.monitorId || ''}
                  onChange={(e) => window.jsview.assignMonitor(id, e.target.value || null)}
                  className="w-full bg-[#0B0F17] border border-[#232F46] rounded-lg px-2.5 py-2 text-xs text-slate-200"
                >
                  <option value="">Auto-Select Secondary Display</option>
                  {displays.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.label} ({d.bounds.width}×{d.bounds.height})
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center gap-2 pt-1">
                {isWeb ? (
                  <div className="w-full space-y-1.5">
                    <button
                      disabled
                      title="Desktop app only"
                      className="w-full py-2 rounded-lg bg-[#161F30] border border-[#232F46] text-slate-400 text-xs font-semibold flex items-center justify-center gap-2 cursor-not-allowed opacity-75"
                    >
                      <Power className="w-3.5 h-3.5" /> Open Fullscreen
                      <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 text-[10px]">
                        Desktop app only
                      </span>
                    </button>
                    <p className="text-[10px] text-slate-400">
                      Fullscreen multi-monitor projector windows require the JS VIEW Windows desktop app.
                    </p>
                  </div>
                ) : !out.isLive ? (
                  <button
                    onClick={() => handleOpenProjector(id)}
                    className="flex-1 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center justify-center gap-1.5"
                  >
                    <Power className="w-3.5 h-3.5" /> Open Fullscreen
                  </button>
                ) : (
                  <>
                    <button
                      onClick={() => window.jsview.toggleFullscreen(id)}
                      className="flex-1 py-2 rounded-lg bg-[#161F30] hover:bg-[#1E293B] border border-[#232F46] text-xs font-medium text-slate-200 flex items-center justify-center gap-1"
                    >
                      <Maximize2 className="w-3.5 h-3.5" /> Toggle FS
                    </button>
                    <button
                      onClick={() => window.jsview.closeProjector(id)}
                      className="flex-1 py-2 rounded-lg bg-rose-600/80 hover:bg-rose-600 text-white text-xs font-semibold"
                    >
                      Close Output
                    </button>
                  </>
                )}
              </div>
              <button
                onClick={() => window.jsview.sendTestPattern(id)}
                className="w-full py-1.5 rounded-lg bg-[#0B0F17] hover:bg-[#161F30] border border-[#232F46] text-[11px] font-medium text-sky-300"
              >
                Send Test Pattern to {out.label}
              </button>
            </div>
          );
        })}

        {/* Output 3: OBS View */}
        <div className="bg-[#111827] border border-[#232F46] rounded-xl p-4 space-y-3 anim-card-lift">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 font-semibold text-sm text-white">
              <Radio className="w-4 h-4 text-rose-400" />
              OBS View (Output 3)
            </div>
            <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-400">
              BROWSER OVERLAY
            </span>
          </div>
          <p className="text-xs text-slate-400">
            Transparent HTML/CSS Browser Source for OBS Studio. Does not require a third physical monitor.
          </p>
          <div className="bg-[#0B0F17] border border-[#1E293B] rounded-lg p-2.5 text-xs font-mono text-amber-300 select-all">
            http://127.0.0.1:{overlayPort}/overlay/obs
          </div>
          <button
            onClick={() =>
              window.open(
                `${window.location.origin}${window.location.pathname}#/overlay/obs`,
                'jsview-obs-overlay',
                'width=1280,height=720'
              )
            }
            className="w-full py-2 rounded-lg bg-[#161F30] hover:bg-[#1E293B] border border-[#232F46] text-xs font-semibold text-amber-300"
          >
            Open Web OBS Overlay Window
          </button>
          <p className="text-[11px] text-slate-500">
            Add this URL in OBS → Sources → Browser (1920×1080). Background is 100% transparent.
          </p>
        </div>
      </div>

      {/* Detected Displays Table */}
      <div className="bg-[#111827] border border-[#232F46] rounded-xl p-4 anim-section-in-3">
        <h3 className="text-xs font-semibold text-slate-300 uppercase tracking-wider mb-3 flex items-center gap-2">
          <Monitor className="w-4 h-4 text-sky-400" /> Connected Physical Displays ({displays.length})
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
          {displays.map((d) => (
            <div key={d.id} className="bg-[#0B0F17] border border-[#1E293B] rounded-lg p-3 flex items-center justify-between text-xs">
              <div>
                <div className="font-semibold text-slate-200">{d.label}</div>
                <div className="text-[11px] text-slate-500">
                  Resolution: {d.bounds.width}×{d.bounds.height} • Offset: ({d.bounds.x}, {d.bounds.y})
                </div>
              </div>
              {d.isPrimary && (
                <span className="px-2 py-0.5 rounded bg-sky-500/20 text-sky-300 text-[10px] font-semibold">
                  Operator Primary
                </span>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
