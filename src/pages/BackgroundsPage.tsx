import React, { useEffect, useRef, useState } from 'react';
import { Palette, Upload, Check, Star, RotateCcw, EyeOff } from 'lucide-react';
import type { BackgroundItem, OutputId, OutputState } from '../types/jsview';
import { useUi } from '../components/ToastContext';

interface BackgroundsPageProps {
  outputs: Record<OutputId, OutputState>;
  selectedOutput: OutputId;
  onSelectOutput: (id: OutputId) => void;
}

type CategoryTab = 'all' | 'worship' | 'bible' | 'lyrics' | 'programme' | 'favourites' | 'custom';
type ObsContentTarget = 'all' | 'song' | 'bible' | 'announcement';

function bgThumbStyle(val: string): React.CSSProperties {
  if (!val || val === 'transparent') return {};
  if (val.startsWith('#')) return { backgroundColor: val };
  if (val.startsWith('linear-gradient') || val.startsWith('radial-gradient')) return { background: val };
  const safeUrl = val.startsWith('data:') || val.startsWith('blob:') || val.startsWith('http')
    ? val
    : `file://${val.replace(/\\/g, '/')}`;
  return { backgroundImage: `url("${safeUrl}")`, backgroundSize: 'cover', backgroundPosition: 'center' };
}

export const BackgroundsPage: React.FC<BackgroundsPageProps> = ({
  outputs,
  selectedOutput,
  onSelectOutput,
}) => {
  const { notify } = useUi();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [bgs, setBgs] = useState<BackgroundItem[]>([]);
  const [category, setCategory] = useState<CategoryTab>('all');
  const [favIds, setFavIds] = useState<number[]>(() => {
    try {
      return JSON.parse(localStorage.getItem('jsview:favBgIds') || '[]');
    } catch {
      return [];
    }
  });
  const [obsTarget, setObsTarget] = useState<ObsContentTarget>('all');
  const [previewBg, setPreviewBg] = useState<BackgroundItem | null>(null);

  const activeStyle = outputs[selectedOutput].style;
  const isObs = selectedOutput === 'obs';

  const load = async () => {
    const res = await window.jsview.listBackgrounds();
    setBgs(res);
  };

  useEffect(() => {
    load();
  }, []);

  const toggleFav = (id: number) => {
    const next = favIds.includes(id) ? favIds.filter((x) => x !== id) : [...favIds, id];
    setFavIds(next);
    localStorage.setItem('jsview:favBgIds', JSON.stringify(next));
  };

  const applyBackground = (bg: BackgroundItem) => {
    const bgType =
      bg.category === 'solid'
        ? 'solid'
        : bg.category === 'image' || bg.value.startsWith('data:image/svg') === false && !bg.value.includes('gradient') && !bg.value.startsWith('#')
        ? 'image'
        : 'gradient';

    if (isObs) {
      if (obsTarget === 'all') {
        window.jsview.updateOutputStyle('obs', {
          obsBgMode: 'background',
          backgroundType: bgType,
          backgroundValue: bg.value,
        });
      } else {
        window.jsview.updateOutputStyle('obs', {
          obsBgMode: 'background',
          obsSeparateBg: {
            ...(activeStyle.obsSeparateBg || {}),
            [obsTarget]: bg.value,
          },
        });
      }
      notify(`Applied "${bg.name}" to OBS View (${obsTarget})`, 'success');
    } else {
      window.jsview.updateOutputStyle(selectedOutput, {
        backgroundType: bgType,
        backgroundValue: bg.value,
      });
      notify(`Applied "${bg.name}" to ${outputs[selectedOutput].label}`, 'success');
    }
  };

  const handleImportCustom = async () => {
    const files = await window.jsview.openFileDialog({
      filters: [{ name: 'Background Image/Video', extensions: ['png', 'jpg', 'jpeg', 'webp', 'mp4'] }],
    });
    if (files && files[0]) {
      const fp = files[0];
      const isVideo = fp.toLowerCase().endsWith('.mp4');
      await window.jsview.addBackground({
        name: fp.split(/[\\/]/).pop() || 'Custom Background',
        category: isVideo ? 'video' : 'image',
        value: fp,
      });
      notify('Custom background added!', 'success');
      load();
    } else {
      fileInputRef.current?.click();
    }
  };

  const filteredBgs = bgs.filter((bg) => {
    if (category === 'all') return true;
    if (category === 'favourites') return favIds.includes(bg.id);
    if (category === 'custom') return bg.is_builtin === 0;
    return bg.category === category;
  });

  const currentObsVal =
    obsTarget === 'all'
      ? activeStyle.backgroundValue
      : activeStyle.obsSeparateBg?.[obsTarget] || activeStyle.backgroundValue;

  return (
    <div className="p-4 md:p-6 space-y-5 overflow-y-auto h-full">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (!f) return;
          const reader = new FileReader();
          reader.onload = async () => {
            await window.jsview.addBackground({
              name: f.name,
              category: 'image',
              value: String(reader.result || ''),
            });
            notify(`Uploaded "${f.name}" to persistent background library!`, 'success');
            load();
          };
          reader.readAsDataURL(f);
          e.target.value = '';
        }}
      />

      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Palette className="w-5 h-5 text-purple-400" />
          <h2 className="text-xl font-bold text-white">Backgrounds &amp; OBS Studio Styling</h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(['projector1', 'projector2', 'obs'] as OutputId[]).map((id) => (
            <button
              key={id}
              onClick={() => onSelectOutput(id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                selectedOutput === id ? 'bg-[#9E3424] text-white' : 'bg-[#161F30] text-slate-300'
              }`}
            >
              {outputs[id].label}
            </button>
          ))}
          <button
            onClick={handleImportCustom}
            className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center gap-1"
          >
            <Upload className="w-3.5 h-3.5" /> Upload Custom
          </button>
        </div>
      </div>

      {/* OBS Dedicated Customization Panel */}
      {isObs && (
        <div className="bg-[#111827] border border-[#232F46] rounded-xl p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold text-white uppercase tracking-wider mr-2">OBS Background Mode:</span>
              <button
                onClick={() =>
                  window.jsview.updateOutputStyle('obs', {
                    obsBgMode: 'transparent',
                    backgroundType: 'transparent',
                    backgroundValue: 'transparent',
                    backgroundColor: 'transparent',
                  })
                }
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                  activeStyle.obsBgMode !== 'background'
                    ? 'bg-emerald-600 text-white'
                    : 'bg-[#0B0F17] text-slate-300 border border-[#232F46]'
                }`}
              >
                Mode 1: Transparent Overlay
              </button>
              <button
                onClick={() => window.jsview.updateOutputStyle('obs', { obsBgMode: 'background' })}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                  activeStyle.obsBgMode === 'background'
                    ? 'bg-[#9E3424] text-white'
                    : 'bg-[#0B0F17] text-slate-300 border border-[#232F46]'
                }`}
              >
                Mode 2: Background Image
              </button>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={() => {
                  if (obsTarget === 'all') {
                    window.jsview.updateOutputStyle('obs', {
                      obsBgMode: 'transparent',
                      backgroundValue: 'transparent',
                    });
                  } else {
                    window.jsview.updateOutputStyle('obs', {
                      obsSeparateBg: { ...(activeStyle.obsSeparateBg || {}), [obsTarget]: undefined },
                    });
                  }
                  notify('Background removed (Transparent mode restored).', 'info');
                }}
                className="px-2.5 py-1.5 rounded-lg bg-[#0B0F17] border border-[#232F46] text-xs text-slate-300 flex items-center gap-1"
              >
                <EyeOff className="w-3.5 h-3.5" /> Remove Bg
              </button>
              <button
                onClick={() => {
                  window.jsview.updateOutputStyle('obs', {
                    obsBgMode: 'transparent',
                    backgroundType: 'transparent',
                    backgroundValue: 'transparent',
                    obsBrightness: 100,
                    obsOpacity: 85,
                    obsBlur: 0,
                    obsOverlayDarkness: 35,
                    obsMaxWidth: 1100,
                    obsTextOutline: false,
                    obsSeparateBg: {},
                  });
                  notify('OBS styling reset to default.', 'info');
                }}
                className="px-2.5 py-1.5 rounded-lg bg-[#0B0F17] border border-[#232F46] text-xs text-amber-300 flex items-center gap-1"
              >
                <RotateCcw className="w-3.5 h-3.5" /> Reset Default
              </button>
            </div>
          </div>

          {/* Separate Background Target */}
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="text-slate-400">Apply background to:</span>
            {([
              ['all', 'Default OBS'],
              ['song', 'Song Lyrics'],
              ['bible', 'Bible Verses'],
              ['announcement', 'Announcements'],
            ] as [ObsContentTarget, string][]).map(([k, label]) => (
              <button
                key={k}
                onClick={() => setObsTarget(k)}
                className={`px-2.5 py-1 rounded-md font-medium ${
                  obsTarget === k ? 'bg-amber-500 text-black font-bold' : 'bg-[#0B0F17] text-slate-300'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {/* Sliders: Brightness, Opacity, Blur, Overlay Darkness, Max Width, Outline */}
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3 text-xs pt-1">
            <div className="bg-[#0B0F17] p-2.5 rounded-lg border border-[#1E293B]">
              <div className="text-slate-400 mb-1">Brightness ({activeStyle.obsBrightness ?? 100}%)</div>
              <input
                type="range"
                min={20}
                max={150}
                value={activeStyle.obsBrightness ?? 100}
                onChange={(e) => window.jsview.updateOutputStyle('obs', { obsBrightness: Number(e.target.value) })}
                className="w-full"
              />
            </div>
            <div className="bg-[#0B0F17] p-2.5 rounded-lg border border-[#1E293B]">
              <div className="text-slate-400 mb-1">Opacity ({activeStyle.obsOpacity ?? 85}%)</div>
              <input
                type="range"
                min={10}
                max={100}
                value={activeStyle.obsOpacity ?? 85}
                onChange={(e) => window.jsview.updateOutputStyle('obs', { obsOpacity: Number(e.target.value) })}
                className="w-full"
              />
            </div>
            <div className="bg-[#0B0F17] p-2.5 rounded-lg border border-[#1E293B]">
              <div className="text-slate-400 mb-1">Blur ({activeStyle.obsBlur ?? 0}px)</div>
              <input
                type="range"
                min={0}
                max={20}
                value={activeStyle.obsBlur ?? 0}
                onChange={(e) => window.jsview.updateOutputStyle('obs', { obsBlur: Number(e.target.value) })}
                className="w-full"
              />
            </div>
            <div className="bg-[#0B0F17] p-2.5 rounded-lg border border-[#1E293B]">
              <div className="text-slate-400 mb-1">Dark Overlay ({activeStyle.obsOverlayDarkness ?? 35}%)</div>
              <input
                type="range"
                min={0}
                max={85}
                value={activeStyle.obsOverlayDarkness ?? 35}
                onChange={(e) => window.jsview.updateOutputStyle('obs', { obsOverlayDarkness: Number(e.target.value) })}
                className="w-full"
              />
            </div>
            <div className="bg-[#0B0F17] p-2.5 rounded-lg border border-[#1E293B]">
              <div className="text-slate-400 mb-1">Max Text Width ({activeStyle.obsMaxWidth ?? 1100}px)</div>
              <input
                type="range"
                min={600}
                max={1600}
                step={50}
                value={activeStyle.obsMaxWidth ?? 1100}
                onChange={(e) => window.jsview.updateOutputStyle('obs', { obsMaxWidth: Number(e.target.value) })}
                className="w-full"
              />
            </div>
            <label className="bg-[#0B0F17] p-2.5 rounded-lg border border-[#1E293B] flex items-center gap-2 cursor-pointer text-slate-200">
              <input
                type="checkbox"
                checked={Boolean(activeStyle.obsTextOutline)}
                onChange={(e) => window.jsview.updateOutputStyle('obs', { obsTextOutline: e.target.checked })}
              />
              Text Outline
            </label>
          </div>
        </div>
      )}

      {/* Category Tabs */}
      <div className="flex flex-wrap gap-1.5 border-b border-[#1E293B] pb-3">
        {(
          [
            ['all', 'All Backgrounds'],
            ['worship', 'Worship'],
            ['bible', 'Bible Verses'],
            ['lyrics', 'Song Lyrics'],
            ['programme', 'Special Programmes'],
            ['favourites', `Favourites (${favIds.length})`],
            ['custom', 'Custom Uploads'],
          ] as [CategoryTab, string][]
        ).map(([id, label]) => (
          <button
            key={id}
            onClick={() => setCategory(id)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium ${
              category === id ? 'bg-[#9E3424] text-white' : 'bg-[#111827] text-slate-300 hover:bg-[#161F30]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Preview Before Applying */}
      {previewBg && (
        <div className="bg-[#111827] border border-amber-500/40 rounded-xl p-4 flex flex-col md:flex-row items-center gap-4">
          <div
            className="w-full md:w-64 aspect-video rounded-lg border border-[#232F46] flex items-center justify-center p-3 text-center"
            style={bgThumbStyle(previewBg.value)}
          >
            <span className="text-xs font-bold text-white drop-shadow-md font-telugu">
              "THEY SAW NO MAN, SAVE JESUS ONLY." — Matthew 17:8
            </span>
          </div>
          <div className="flex-1 space-y-2">
            <div className="text-sm font-bold text-white">{previewBg.name}</div>
            <div className="text-xs text-slate-400 uppercase">Category: {previewBg.category}</div>
            <div className="flex gap-2">
              <button
                onClick={() => applyBackground(previewBg)}
                className="px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold"
              >
                Apply to {outputs[selectedOutput].label}
              </button>
              <button
                onClick={() => setPreviewBg(null)}
                className="px-3 py-1.5 rounded-lg bg-[#161F30] text-xs text-slate-300"
              >
                Close Preview
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Background Grid */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
        {filteredBgs.map((bg) => {
          const isCurrent = (isObs ? currentObsVal : activeStyle.backgroundValue) === bg.value;
          const isFav = favIds.includes(bg.id);
          return (
            <div
              key={bg.id}
              onClick={() => setPreviewBg(bg)}
              className={`rounded-xl border overflow-hidden cursor-pointer transition-all group ${
                isCurrent ? 'border-amber-500 ring-2 ring-amber-500/30' : 'border-[#232F46] hover:border-slate-500'
              }`}
            >
              <div className="aspect-video w-full relative flex items-center justify-center" style={bgThumbStyle(bg.value)}>
                {isCurrent && (
                  <span className="w-7 h-7 rounded-full bg-amber-500 text-black flex items-center justify-center shadow-lg">
                    <Check className="w-4 h-4" />
                  </span>
                )}
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    toggleFav(bg.id);
                  }}
                  className="absolute top-2 right-2 p-1 rounded-full bg-black/50 text-amber-400 hover:bg-black/80"
                  title="Favourite Background"
                >
                  <Star className={`w-3.5 h-3.5 ${isFav ? 'fill-amber-400' : ''}`} />
                </button>
              </div>
              <div className="p-2.5 bg-[#111827] flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-white truncate">{bg.name}</div>
                  <div className="text-[10px] text-slate-400 uppercase">{bg.category}</div>
                </div>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    applyBackground(bg);
                  }}
                  className="px-2 py-1 rounded bg-[#9E3424] hover:bg-[#b53c2a] text-white text-[10px] font-semibold shrink-0"
                >
                  Apply
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
