import React from 'react';
import { Monitor, Radio, Wifi, WifiOff, Pause } from 'lucide-react';
import type { ObsConfig, OutputId, OutputState, SyncMode } from '../types/jsview';
import { SlideRenderer } from './SlideRenderer';

interface PreviewPanelProps {
  outputs: Record<OutputId, OutputState>;
  selectedOutput: OutputId;
  onSelectOutput: (id: OutputId) => void;
  syncMode: SyncMode;
  obsConfig: ObsConfig;
}

export const PreviewPanel: React.FC<PreviewPanelProps> = ({
  outputs,
  selectedOutput,
  onSelectOutput,
  syncMode,
  obsConfig,
}) => {
  const activeOut = outputs[selectedOutput];

  const renderPreviewCard = (id: OutputId, icon: React.ReactNode) => {
    const out = outputs[id];
    const isSelected = selectedOutput === id;

    return (
      <div
        key={id}
        onClick={() => onSelectOutput(id)}
        className={`rounded-xl border p-2 cursor-pointer transition-all duration-200 anim-card-lift anim-btn-press ${
          isSelected
            ? 'border-amber-500 bg-[#161F30] shadow-md'
            : 'border-[#232F46] bg-[#111827] hover:border-slate-500'
        }`}
      >
        <div className="flex items-center justify-between mb-1.5 px-1">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-200">
            {icon}
            <span>{out.label}</span>
          </div>
          <div className="flex items-center gap-1">
            {out.isPaused && (
              <span
                data-testid={`paused-badge-${id}`}
                className="px-1.5 py-0.5 text-[9px] font-bold rounded bg-amber-500/20 text-amber-300 flex items-center gap-0.5"
              >
                <Pause className="w-2.5 h-2.5" /> PAUSED
              </span>
            )}
            <span
              className={`px-1.5 py-0.5 text-[9px] font-bold rounded flex items-center gap-1 ${
                out.isBlack
                  ? 'bg-slate-800 text-slate-300'
                  : out.isLive
                  ? 'bg-emerald-500/20 text-emerald-400'
                  : 'bg-slate-700/60 text-slate-400'
              }`}
            >
              {out.isLive && !out.isBlack && !out.isClear && (
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-ping" />
              )}
              {out.isBlack ? 'BLACK' : out.isClear ? 'CLEAR' : out.isLive ? 'LIVE' : 'OFFLINE'}
            </span>
          </div>
        </div>
        <div className="jsview-preview-stage aspect-video w-full rounded-lg overflow-hidden border border-[#232F46] bg-black">
          <SlideRenderer output={out} compact />
        </div>
      </div>
    );
  };

  return (
    <aside className="w-80 shrink-0 bg-[#0F1522] border-l border-[#1E293B] flex flex-col h-full overflow-y-auto p-3 space-y-3">
      {/* Status Header */}
      <div className="flex items-center justify-between bg-[#161F30] rounded-lg px-3 py-2 border border-[#232F46]">
        <div className="text-[11px]">
          <span className="text-slate-400">Sync: </span>
          <span className="font-semibold text-amber-400">
            {syncMode === 'independent'
              ? 'Independent'
              : syncMode === 'projector_sync'
              ? 'Projector Sync'
              : 'Full Sync'}
          </span>
        </div>
        <div className="flex items-center gap-1 text-[11px]">
          {obsConfig.connected ? (
            <span className="flex items-center gap-1 text-emerald-400 font-medium">
              <Wifi className="w-3.5 h-3.5" /> OBS On
            </span>
          ) : (
            <span className="flex items-center gap-1 text-slate-400">
              <WifiOff className="w-3.5 h-3.5" /> OBS Off
            </span>
          )}
        </div>
      </div>

      {/* Three Output Previews */}
      {renderPreviewCard('projector1', <Monitor className="w-3.5 h-3.5 text-sky-400" />)}
      {renderPreviewCard('projector2', <Monitor className="w-3.5 h-3.5 text-indigo-400" />)}
      {renderPreviewCard('obs', <Radio className="w-3.5 h-3.5 text-rose-400" />)}

      {/* Current & Next Slide Inspector */}
      <div className="bg-[#111827] border border-[#232F46] rounded-xl p-2.5 space-y-2">
        <div className="text-[11px] font-semibold text-slate-300 uppercase tracking-wider">
          {activeOut.label} — Cue
        </div>
        <div className="bg-[#0B0F17] rounded-lg p-2 border border-[#1E293B]">
          <div className="text-[10px] text-emerald-400 font-semibold mb-0.5">CURRENT SLIDE</div>
          <div className="text-xs text-slate-200 line-clamp-2 font-telugu">
            {activeOut.currentSlide ? activeOut.currentSlide.body || activeOut.currentSlide.title : 'No active slide'}
          </div>
        </div>
        <div className="bg-[#0B0F17] rounded-lg p-2 border border-[#1E293B]">
          <div className="text-[10px] text-amber-400 font-semibold mb-0.5">NEXT SLIDE</div>
          <div className="text-xs text-slate-400 line-clamp-2 font-telugu">
            {activeOut.nextSlide ? activeOut.nextSlide.body || activeOut.nextSlide.title : 'End of queue'}
          </div>
        </div>
      </div>
    </aside>
  );
};
