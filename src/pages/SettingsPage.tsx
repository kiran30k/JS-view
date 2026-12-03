import React, { useEffect, useRef, useState } from 'react';
import { Settings, Download, Upload, Save, Keyboard, Sparkles, Play, Sliders, Database, FolderOpen, RotateCcw } from 'lucide-react';
import type { AnimationSettings, AppSettings, AutoBackupEntry, OutputState, ProjectorTransitionType, SlideContent, SyncMode } from '../types/jsview';
import { useUi } from '../components/ToastContext';
import { SlideRenderer } from '../components/SlideRenderer';
import { applyReduceAnimations, resolveAnimationSettings } from '../utils/animations';
import { isWebRuntime } from '../utils/obsSyncConfig';

export const SettingsPage: React.FC = () => {
  const { notify } = useUi();
  const restoreInputRef = useRef<HTMLInputElement | null>(null);
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [previewStep, setPreviewStep] = useState(0);
  const [autoBackups, setAutoBackups] = useState<AutoBackupEntry[]>([]);

  useEffect(() => {
    window.jsview.getSettings().then((loaded: AppSettings) => {
      setSettings({
        ...loaded,
        autoBackupEnabled: loaded?.autoBackupEnabled ?? true,
        animations: resolveAnimationSettings(loaded?.animations),
      });
    });
    if (!isWebRuntime()) {
      window.jsview.listAutoBackups().then(setAutoBackups).catch(() => {});
    }
  }, []);

  const updateAnimations = (patch: Partial<AnimationSettings>) => {
    if (!settings) return;
    const nextAnim = resolveAnimationSettings({ ...settings.animations, ...patch });
    if (patch.reduceAnimations !== undefined) {
      applyReduceAnimations(nextAnim.reduceAnimations);
    }
    setSettings({ ...settings, animations: nextAnim });
  };

  const handleSave = async () => {
    if (!settings) return;
    const normalized: AppSettings = {
      ...settings,
      animations: resolveAnimationSettings(settings.animations),
    };
    await window.jsview.saveSettings(normalized);
    applyReduceAnimations(normalized.animations!.reduceAnimations);
    window.dispatchEvent(new CustomEvent('jsview:settings-changed', { detail: normalized }));
    notify('Settings saved!', 'success');
  };

  const handleBackup = async () => {
    const dest = await window.jsview.saveFileDialog({
      defaultPath: `jsview-backup-${new Date().toISOString().slice(0, 10)}.zip`,
      filters: [{ name: 'JS VIEW Backup Archive', extensions: ['zip'] }],
    });
    const res = await window.jsview.exportBackup(dest || 'web-backup.json');
    if (res.ok) notify(`Backup exported: ${res.path}`, 'success');
  };

  const handleRestore = async () => {
    const files = await window.jsview.openFileDialog({
      filters: [{ name: 'JS VIEW Backup Archive', extensions: ['zip', 'json'] }],
    });
    if (files && files[0]) {
      const res = await window.jsview.restoreBackup(files[0]);
      notify(res.ok ? 'Backup restored. JS VIEW will restart.' : `Restore error: ${res.error}`, res.ok ? 'success' : 'error');
    } else {
      restoreInputRef.current?.click();
    }
  };

  if (!settings) return null;

  const anim = resolveAnimationSettings(settings.animations);
  const previewSlides: SlideContent[] = [
    {
      id: 'preview-1',
      sourceType: 'bible',
      title: 'Matthew 17:8',
      subtitle: 'KJV',
      body: 'They saw no man, save Jesus only.',
      reference: 'Matthew 17:8',
    },
    {
      id: 'preview-2',
      sourceType: 'bible',
      title: 'మత్తయి 17:8',
      subtitle: 'తెలుగు బైబిల్',
      body: 'వారు కన్నులెత్తి చూడగా యేసు తప్ప మరి ఎవరును కనబడలేదు.',
      reference: 'మత్తయి 17:8',
    },
  ];
  const previewOutput: OutputState = {
    id: 'projector1',
    label: 'Preview',
    isLive: true,
    isBlack: false,
    isClear: false,
    isPaused: false,
    isFullscreen: false,
    monitorId: null,
    currentSlide: previewSlides[previewStep % previewSlides.length],
    nextSlide: null,
    slideQueue: previewSlides,
    queueIndex: previewStep % previewSlides.length,
    style: {
      fontFamily: settings.teluguFont || 'Noto Sans Telugu, Inter, sans-serif',
      fontSize: 44,
      textColor: '#FFFFFF',
      accentColor: '#D4A853',
      textAlign: 'center',
      verticalAlign: 'middle',
      lineSpacing: 1.4,
      textShadow: true,
      backgroundType: 'gradient',
      backgroundColor: '#0B0F17',
      backgroundValue: 'linear-gradient(135deg, #0B0F17 0%, #1E293B 100%)',
      showReference: true,
      obsBgMode: 'transparent',
      obsBoxBg: 'rgba(11, 15, 23, 0.78)',
      obsPosition: 'lower-third',
      obsMaxWidth: 1100,
      obsBrightness: 100,
      obsBlur: 0,
      obsOpacity: 85,
      obsOverlayDarkness: 35,
      obsTextOutline: false,
    },
    animations: anim,
  };

  return (
    <div className="p-4 md:p-6 space-y-6 overflow-y-auto h-full max-w-4xl">
      <input
        ref={restoreInputRef}
        type="file"
        accept=".json,.zip"
        className="hidden"
        onChange={async (e) => {
          const file = e.target.files?.[0];
          if (file) {
            const res = await (window.jsview.restoreBackup as (f: string | File) => Promise<{ ok: boolean; error?: string }>)(file);
            if (res.ok) {
              notify('Backup restored! Reloading page...', 'success');
              setTimeout(() => window.location.reload(), 600);
            } else {
              notify(`Restore error: ${res.error}`, 'error');
            }
          }
          e.target.value = '';
        }}
      />

      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Settings className="w-5 h-5 text-slate-300" />
          <h2 className="text-xl font-bold text-white">Application Settings &amp; Backup</h2>
        </div>
        <button
          onClick={handleSave}
          className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center gap-1.5"
        >
          <Save className="w-3.5 h-3.5" /> Save Settings
        </button>
      </div>

      {/* General */}
      <div className="bg-[#111827] border border-[#232F46] rounded-xl p-4 space-y-4 anim-section-in-1">
        <h3 className="text-xs font-bold text-slate-200 uppercase tracking-wider flex items-center gap-2">
          <Sliders className="w-4 h-4 text-sky-400" /> General &amp; Typography
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
          <div>
            <label className="block text-[11px] text-slate-400 mb-1">Interface Language</label>
            <select
              value={settings.language}
              onChange={(e) => setSettings({ ...settings, language: e.target.value as 'en' | 'te' })}
              className="w-full bg-[#0B0F17] border border-[#232F46] rounded-lg px-3 py-2 text-white"
            >
              <option value="en">English</option>
              <option value="te">Telugu (తెలుగు)</option>
            </select>
          </div>
          <div>
            <label className="block text-[11px] text-slate-400 mb-1">Default Sync Mode</label>
            <select
              value={settings.defaultSyncMode}
              onChange={(e) => setSettings({ ...settings, defaultSyncMode: e.target.value as SyncMode })}
              className="w-full bg-[#0B0F17] border border-[#232F46] rounded-lg px-3 py-2 text-white"
            >
              <option value="independent">Independent</option>
              <option value="projector_sync">Projector Sync</option>
              <option value="full_sync">Full Sync</option>
            </select>
          </div>
          <div>
            <label className="block text-[11px] text-slate-400 mb-1">Telugu Font</label>
            <input
              value={settings.teluguFont}
              onChange={(e) => setSettings({ ...settings, teluguFont: e.target.value })}
              className="w-full bg-[#0B0F17] border border-[#232F46] rounded-lg px-3 py-2 text-white"
            />
          </div>
        </div>
      </div>

      {/* Animations */}
      <div className="bg-[#111827] border border-[#232F46] rounded-xl p-4 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-bold text-slate-200 uppercase tracking-wider flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-amber-400" /> Animations (యానిమేషన్లు)
          </h3>
          <button
            type="button"
            onClick={() => setPreviewStep((s) => s + 1)}
            className="px-3 py-1.5 rounded-lg bg-[#9E3424] hover:bg-[#b53c2a] text-white text-xs font-semibold flex items-center gap-1.5 anim-btn-press"
          >
            <Play className="w-3.5 h-3.5" /> Live Preview
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          <div className="space-y-3">
            <label className="flex items-center justify-between bg-[#0B0F17] border border-[#1E293B] rounded-lg px-3 py-2.5 cursor-pointer">
              <div>
                <div className="font-medium text-slate-200">Reduce Animations</div>
                <div className="text-[11px] text-slate-400">Turn off all dashboard, projector &amp; overlay animations</div>
              </div>
              <input
                type="checkbox"
                checked={anim.reduceAnimations}
                onChange={(e) => updateAnimations({ reduceAnimations: e.target.checked })}
                className="w-4 h-4 accent-amber-500"
              />
            </label>

            <label className="flex items-center justify-between bg-[#0B0F17] border border-[#1E293B] rounded-lg px-3 py-2.5 cursor-pointer">
              <div>
                <div className="font-medium text-slate-200">OBS Overlay Animations</div>
                <div className="text-[11px] text-slate-400">Slide/fade lower-third &amp; verse overlays in OBS</div>
              </div>
              <input
                type="checkbox"
                checked={anim.overlayAnimationsEnabled}
                onChange={(e) => updateAnimations({ overlayAnimationsEnabled: e.target.checked })}
                className="w-4 h-4 accent-amber-500"
              />
            </label>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-[11px] text-slate-400">Projector Slide Transition</label>
                {isWebRuntime() && (
                  <span className="px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 text-[10px] font-semibold">
                    Desktop app only
                  </span>
                )}
              </div>
              <select
                value={anim.projectorTransition}
                onChange={(e) => updateAnimations({ projectorTransition: e.target.value as ProjectorTransitionType })}
                className="w-full bg-[#0B0F17] border border-[#232F46] rounded-lg px-3 py-2 text-white"
              >
                <option value="none">None (Instant Cut)</option>
                <option value="fade">Fade (Default)</option>
                <option value="slide-up">Slide Up</option>
                <option value="zoom-in">Zoom-In (Subtle)</option>
              </select>
            </div>

            <div>
              <div className="flex items-center justify-between text-[11px] text-slate-400 mb-1">
                <span>Transition Duration</span>
                <span className="text-amber-300 font-mono">{anim.transitionDurationMs} ms</span>
              </div>
              <input
                type="range"
                min={100}
                max={800}
                step={50}
                value={anim.transitionDurationMs}
                onChange={(e) => updateAnimations({ transitionDurationMs: Number(e.target.value) })}
                className="w-full accent-amber-500"
              />
            </div>
          </div>

          <div className="flex flex-col">
            <div className="text-[11px] text-slate-400 mb-1">Transition Preview (English / తెలుగు)</div>
            <div className="flex-1 min-h-[160px] rounded-lg overflow-hidden border border-[#232F46] bg-black">
              <SlideRenderer output={previewOutput} compact />
            </div>
          </div>
        </div>
      </div>

      {/* Keyboard Shortcuts */}
      <div className="bg-[#111827] border border-[#232F46] rounded-xl p-4 space-y-3">
        <h3 className="text-xs font-bold text-slate-200 uppercase tracking-wider flex items-center gap-2">
          <Keyboard className="w-4 h-4 text-amber-400" /> Keyboard Shortcuts
        </h3>
        <div className="grid grid-cols-2 md:grid-cols-3 gap-3 text-xs">
          {(
            [
              ['nextSlide', 'Next Slide'],
              ['prevSlide', 'Previous Slide'],
              ['blackScreen', 'Black Screen'],
              ['exitFullscreen', 'Exit Fullscreen'],
              ['search', 'Search'],
              ['save', 'Save'],
            ] as const
          ).map(([key, label]) => (
            <div key={key} className="bg-[#0B0F17] border border-[#1E293B] rounded-lg p-2.5 flex items-center justify-between">
              <span className="text-slate-400">{label}</span>
              <input
                value={settings.shortcuts?.[key] || ''}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    shortcuts: { ...settings.shortcuts, [key]: e.target.value },
                  })
                }
                className="w-24 bg-[#161F30] border border-[#232F46] rounded px-2 py-1 text-center text-amber-300 font-mono text-[11px]"
              />
            </div>
          ))}
        </div>
      </div>

      {/* Backup & Restore */}
      <div className="bg-[#111827] border border-[#232F46] rounded-xl p-4 space-y-3 anim-section-in-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs font-bold text-slate-200 uppercase tracking-wider flex items-center gap-2">
            <Database className="w-4 h-4 text-emerald-400" /> Database Backup &amp; Restore
          </h3>
          {isWebRuntime() && (
            <span className="px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 text-[10px] font-semibold">
              SQLite .zip: Desktop app only
            </span>
          )}
        </div>
        <p className="text-xs text-slate-400">
          {isWebRuntime()
            ? 'Browser mode exports and restores a JSON backup of your browser data. Full SQLite .zip database backups require the JS VIEW Windows desktop app.'
            : 'Export a complete backup of your songs, presentations, service plans, announcements, favourites, and settings, or restore from a previous backup.'}
        </p>
        <div className="flex flex-wrap gap-3">
          <button
            onClick={handleBackup}
            className="px-4 py-2 rounded-lg bg-[#9E3424] hover:bg-[#b53c2a] text-white text-xs font-semibold flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" /> Export Full Backup
          </button>
          <button
            onClick={handleRestore}
            className="px-4 py-2 rounded-lg bg-[#161F30] hover:bg-[#1E293B] border border-[#232F46] text-xs font-semibold text-slate-200 flex items-center gap-1.5"
          >
            <Upload className="w-3.5 h-3.5" /> Restore from Backup
          </button>
          {!isWebRuntime() && (
            <button
              onClick={() => window.jsview.openBackupsFolder()}
              className="px-4 py-2 rounded-lg bg-[#161F30] hover:bg-[#1E293B] border border-[#232F46] text-xs font-semibold text-slate-200 flex items-center gap-1.5"
            >
              <FolderOpen className="w-3.5 h-3.5" /> Open Backups Folder
            </button>
          )}
          {!isWebRuntime() && (
            <button
              onClick={async () => {
                const dest = await window.jsview.saveFileDialog({
                  defaultPath: `jsview-diagnostics-${new Date().toISOString().slice(0, 10)}.zip`,
                  filters: [{ name: 'JS VIEW Diagnostics Archive', extensions: ['zip'] }],
                });
                if (!dest) return;
                const res = await window.jsview.exportDiagnostics(dest);
                if (res.ok) notify(`Diagnostics exported: ${res.path}`, 'success');
                else notify(`Diagnostics error: ${res.error}`, 'error');
              }}
              className="px-4 py-2 rounded-lg bg-[#161F30] hover:bg-[#1E293B] border border-[#232F46] text-xs font-semibold text-slate-200 flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5 text-sky-400" /> Export Diagnostics
            </button>
          )}
        </div>

        {!isWebRuntime() && (
          <div className="pt-2 border-t border-[#1E293B] space-y-3">
            <label className="flex items-center justify-between bg-[#0B0F17] border border-[#1E293B] rounded-lg px-3 py-2.5 cursor-pointer text-xs">
              <div>
                <div className="font-medium text-slate-200">Automatic Backups</div>
                <div className="text-[11px] text-slate-400">
                  Back up the database daily and on app exit (keeps newest 7)
                </div>
              </div>
              <input
                type="checkbox"
                checked={settings.autoBackupEnabled ?? true}
                onChange={(e) => setSettings({ ...settings, autoBackupEnabled: e.target.checked })}
                className="w-4 h-4 accent-emerald-500"
              />
            </label>

            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold text-slate-300">
                Available Automatic Backups ({autoBackups.length})
              </div>
              {autoBackups.length === 0 ? (
                <div className="text-[11px] text-slate-500">No automatic backups found yet.</div>
              ) : (
                <div className="space-y-1.5 max-h-48 overflow-y-auto">
                  {autoBackups.map((b) => (
                    <div
                      key={b.path}
                      className="flex items-center justify-between gap-2 bg-[#0B0F17] border border-[#1E293B] rounded-lg px-3 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="text-slate-200 font-mono text-[11px] truncate">{b.name}</div>
                        <div className="text-[10px] text-slate-400">
                          {new Date(b.createdAt).toLocaleString()} • {Math.max(1, Math.round(b.sizeBytes / 1024))} KB
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={async () => {
                          const res = await window.jsview.restoreBackup(b.path);
                          notify(
                            res.ok ? 'Backup restored. JS VIEW will restart.' : `Restore error: ${res.error}`,
                            res.ok ? 'success' : 'error'
                          );
                        }}
                        className="shrink-0 px-3 py-1.5 rounded bg-emerald-600/80 hover:bg-emerald-600 text-white text-[11px] font-semibold flex items-center gap-1"
                      >
                        <RotateCcw className="w-3 h-3" /> Restore
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
