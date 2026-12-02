import React from 'react';
import { Sparkles, Cpu, Monitor, Languages, Info } from 'lucide-react';

export const AboutPage: React.FC = () => {
  return (
    <div className="p-8 overflow-y-auto h-full flex flex-col items-center justify-center text-center">
      <div className="max-w-xl bg-[#111827] border border-[#232F46] rounded-2xl p-8 space-y-4 shadow-2xl anim-section-in">
        <img
          src={`${import.meta.env.BASE_URL}assets/branding/js-view-logo.png`}
          alt="JS VIEW Official Logo"
          className="w-36 h-36 rounded-full object-contain mx-auto"
        />
        <h2 className="text-2xl font-bold text-white tracking-wide flex items-center justify-center gap-2">
          <Sparkles className="w-5 h-5 text-amber-400" /> JS VIEW
        </h2>
        <p className="text-xs font-semibold text-amber-400 uppercase tracking-widest">
          Jehovah Shammah House of Worship • Anantapuram
        </p>
        <p className="text-sm text-slate-300 italic">
          "THEY SAW NO MAN, SAVE JESUS ONLY." — MATTHEW 17:8
        </p>
        <div className="border-t border-[#232F46] pt-4 text-xs text-slate-400 space-y-2">
          <p className="flex items-center justify-center gap-1.5">
            <Info className="w-3.5 h-3.5 text-amber-400" />
            <strong>Version:</strong> {__APP_VERSION__} (Build {__BUILD_DATE__})
          </p>
          <p className="flex items-center justify-center gap-1.5">
            <Cpu className="w-3.5 h-3.5 text-sky-400" />
            <strong>Architecture:</strong> Electron • React • TypeScript • SQLite • OBS WebSocket v5
          </p>
          <p className="flex items-center justify-center gap-1.5">
            <Monitor className="w-3.5 h-3.5 text-emerald-400" />
            <strong>Outputs:</strong> Projector 1, Projector 2, and Transparent OBS Browser Overlay
          </p>
          <p className="flex items-center justify-center gap-1.5">
            <Languages className="w-3.5 h-3.5 text-purple-400" />
            <strong>Languages:</strong> Telugu (Unicode) &amp; English
          </p>
        </div>
      </div>
    </div>
  );
};
