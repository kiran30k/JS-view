import React from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Play,
  Square,
  Eraser,
  Pause,
  Link2,
  Monitor,
  Radio,
} from 'lucide-react';
import type { OutputId, OutputState, SyncMode } from '../types/jsview';

interface BottomToolbarProps {
  outputs: Record<OutputId, OutputState>;
  selectedOutput: OutputId;
  onSelectOutput: (id: OutputId) => void;
  syncMode: SyncMode;
  onChangeSyncMode: (mode: SyncMode) => void;
  onStep: (delta: -1 | 1) => void;
  onControl: (control: 'live' | 'black' | 'clear' | 'pause') => void;
}

export const BottomToolbar: React.FC<BottomToolbarProps> = ({
  outputs,
  selectedOutput,
  onSelectOutput,
  syncMode,
  onChangeSyncMode,
  onStep,
  onControl,
}) => {
  const active = outputs[selectedOutput];

  return (
    <footer className="min-h-14 shrink-0 bg-[#0F1522] border-t border-[#1E293B] px-2 sm:px-3 py-2 flex flex-wrap items-center justify-between gap-2">
      {/* Output Selector */}
      <div className="flex flex-wrap items-center gap-1 bg-[#161F30] p-1 rounded-lg border border-[#232F46]">
        {(['projector1', 'projector2', 'obs'] as OutputId[]).map((id) => (
          <button
            key={id}
            onClick={() => onSelectOutput(id)}
            className={`px-2 sm:px-2.5 py-1 rounded-md text-[11px] sm:text-xs font-medium flex items-center gap-1 transition-all duration-200 anim-btn-press ${
              selectedOutput === id
                ? 'bg-[#9E3424] text-white shadow-sm'
                : 'text-slate-300 hover:bg-[#1E293B]'
            }`}
          >
            {id === 'obs' ? <Radio className="w-3.5 h-3.5" /> : <Monitor className="w-3.5 h-3.5" />}
            {outputs[id].label}
            {outputs[id].isPaused && (
              <span
                data-testid={`toolbar-paused-${id}`}
                title={`${outputs[id].label} is paused`}
                className="ml-0.5 px-1 py-0.2 rounded bg-amber-500/25 text-amber-300 text-[9px] font-bold"
              >
                PAUSED
              </span>
            )}
          </button>
        ))}
      </div>

      {/* Main Presentation Controls */}
      <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
        <button
          onClick={() => onStep(-1)}
          title="Previous Slide (Left Arrow)"
          className="px-2.5 sm:px-3 py-1.5 rounded-lg bg-[#161F30] hover:bg-[#1E293B] border border-[#232F46] text-xs font-medium flex items-center gap-1 text-slate-200 transition-all duration-150 anim-btn-press"
        >
          <ChevronLeft className="w-4 h-4" /> Prev
        </button>

        <button
          onClick={() => onStep(1)}
          title="Next Slide (Space / Right Arrow)"
          className="px-2.5 sm:px-3 py-1.5 rounded-lg bg-[#161F30] hover:bg-[#1E293B] border border-[#232F46] text-xs font-medium flex items-center gap-1 text-slate-200 transition-all duration-150 anim-btn-press"
        >
          Next <ChevronRight className="w-4 h-4" />
        </button>

        <div className="hidden sm:block h-6 w-px bg-[#232F46] mx-1" />

        <button
          onClick={() => onControl('live')}
          className={`px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1 transition-all duration-200 anim-btn-press ${
            active.isLive
              ? 'bg-emerald-600 hover:bg-emerald-500 text-white shadow-sm'
              : 'bg-[#161F30] hover:bg-[#1E293B] border border-[#232F46] text-emerald-400'
          }`}
        >
          <Play className="w-3.5 h-3.5" /> {active.isLive ? 'Live' : 'Go Live'}
        </button>

        <button
          onClick={() => onControl('black')}
          title="Black Screen (B)"
          className={`px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1 border transition-all duration-200 anim-btn-press ${
            active.isBlack
              ? 'bg-white text-black border-white'
              : 'bg-[#161F30] hover:bg-[#1E293B] border-[#232F46] text-slate-200'
          }`}
        >
          <Square className="w-3.5 h-3.5 fill-current" /> Black
        </button>

        <button
          onClick={() => onControl('clear')}
          className={`px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1 border ${
            active.isClear
              ? 'bg-amber-500 text-black border-amber-400'
              : 'bg-[#161F30] hover:bg-[#1E293B] border-[#232F46] text-slate-200'
          }`}
        >
          <Eraser className="w-3.5 h-3.5" /> Clear
        </button>

        <button
          onClick={() => onControl('pause')}
          title={active.isPaused ? `${active.label} is paused — click to resume` : `Pause ${active.label} output`}
          className={`px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1 border ${
            active.isPaused
              ? 'bg-amber-600 text-white border-amber-500'
              : 'bg-[#161F30] hover:bg-[#1E293B] border-[#232F46] text-slate-200'
          }`}
        >
          <Pause className="w-3.5 h-3.5" /> {active.isPaused ? 'Paused' : 'Pause'}
        </button>
      </div>

      {/* Sync Mode Selector */}
      <div className="flex items-center gap-2">
        <Link2 className="w-4 h-4 text-amber-400" />
        <select
          value={syncMode}
          onChange={(e) => onChangeSyncMode(e.target.value as SyncMode)}
          className="bg-[#161F30] border border-[#232F46] rounded-lg px-2.5 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-amber-500"
        >
          <option value="independent">Independent Mode</option>
          <option value="projector_sync">Projector Sync (P1 + P2)</option>
          <option value="full_sync">Full Sync (P1 + P2 + OBS)</option>
        </select>
      </div>
    </footer>
  );
};
