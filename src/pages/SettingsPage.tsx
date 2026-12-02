import React, { useEffect, useRef, useState } from 'react';
import { Settings, Download, Upload, Save, Keyboard } from 'lucide-react';
import type { AppSettings, SyncMode } from '../types/jsview';
import { useUi } from '../components/ToastContext';

export const SettingsPage: React.FC = () => {
  const { notify } = useUi();
  const restoreInputRef = useRef<HTMLInputElement | null>(null);
  const [settings, setSettings] = useState<AppSettings | null>(null);

  useEffect(() => {
    window.jsview.getSettings().then(setSettings);
  }, []);

  const handleSave = async () => {
    if (!settings) return;
    await window.jsview.saveSettings(settings);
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
      notify(res.ok ? 'Backup restored successfully!' : `Restore error: ${res.error}`, res.ok ? 'success' : 'error');
    } else {
      restoreInputRef.current?.click();
    }
  };

  if (!settings) return null;

  return (
    <div className="p-4 md:p-6 space-y-6 overflow-y-auto h-full max-w-4xl">
      <input
        ref={restoreInputRef}
        type="file"
        accept=".json"
        className="hidden"
        onChange={async (e) => {
          const file = e.target.files?.[0];
          if (file) {
            const res = await (window.jsview.restoreBackup as (f: string | File) => Promise<{ ok: boolean; error?: string }>)(file);
            notify(res.ok ? 'Backup restored!' : `Restore error: ${res.error}`, res.ok ? 'success' : 'error');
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
      <div className="bg-[#111827] border border-[#232F46] rounded-xl p-4 space-y-4">
        <h3 className="text-xs font-bold text-slate-200 uppercase tracking-wider">General &amp; Typography</h3>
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
      <div className="bg-[#111827] border border-[#232F46] rounded-xl p-4 space-y-3">
        <h3 className="text-xs font-bold text-slate-200 uppercase tracking-wider">Database Backup &amp; Restore</h3>
        <p className="text-xs text-slate-400">
          Export a complete backup of your songs, presentations, service plans, announcements, favourites, and settings, or restore from a previous backup.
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
        </div>
      </div>
    </div>
  );
};
