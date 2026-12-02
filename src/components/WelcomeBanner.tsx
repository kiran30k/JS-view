import React, { useState } from 'react';
import { Sparkles, ArrowRight, X } from 'lucide-react';

export function getIstGreeting(): { greeting: string; timeStr: string } {
  const now = new Date();
  const hourStr = new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    hour: 'numeric',
    hour12: false,
  }).format(now);
  const hour = parseInt(hourStr, 10);

  let greeting = 'Good Evening';
  if (hour >= 4 && hour < 12) greeting = 'Good Morning';
  else if (hour >= 12 && hour < 17) greeting = 'Good Afternoon';
  else if (hour >= 17 && hour < 21) greeting = 'Good Evening';
  else greeting = 'Good Night';

  const timeStr = new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(now);

  return { greeting, timeStr: `${timeStr} IST` };
}

export const WelcomeBanner: React.FC = () => {
  const [visible, setVisible] = useState(true);
  const [exiting, setExiting] = useState(false);
  const [{ greeting, timeStr }] = useState(() => getIstGreeting());

  const handleEnter = () => {
    setExiting(true);
    window.setTimeout(() => setVisible(false), 320);
  };

  if (!visible) return null;

  return (
    <div
      className={`fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#070B12]/90 backdrop-blur-md overflow-hidden transition-opacity duration-300 ${
        exiting ? 'opacity-0' : 'opacity-100'
      }`}
    >
      {/* Animated Sanctuary Background Layers */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <div className="absolute -top-24 -left-24 w-[420px] h-[420px] rounded-full bg-[#9E3424]/25 blur-3xl animate-jsview-aurora" />
        <div className="absolute -bottom-28 -right-24 w-[460px] h-[460px] rounded-full bg-amber-500/15 blur-3xl animate-jsview-aurora" style={{ animationDelay: '3s' }} />
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[620px] h-[620px] rounded-full bg-indigo-500/10 blur-3xl animate-pulse" />

        {/* Sweeping Sanctuary Light Rays */}
        <div
          className="absolute -top-1/2 left-1/4 w-48 h-[180%] bg-gradient-to-b from-amber-300/20 via-amber-200/5 to-transparent blur-2xl animate-jsview-rays"
        />
        <div
          className="absolute -top-1/2 right-1/4 w-40 h-[180%] bg-gradient-to-b from-rose-400/15 via-amber-200/5 to-transparent blur-2xl animate-jsview-rays"
          style={{ animationDelay: '4s' }}
        />

        {/* Floating Golden Bokeh Particles */}
        <div className="absolute top-[18%] left-[15%] w-3 h-3 rounded-full bg-amber-300/60 blur-[1px] animate-jsview-float-1" />
        <div className="absolute top-[72%] left-[22%] w-2.5 h-2.5 rounded-full bg-amber-400/50 blur-[1px] animate-jsview-float-2" />
        <div className="absolute top-[28%] right-[18%] w-3.5 h-3.5 rounded-full bg-rose-300/45 blur-[1px] animate-jsview-float-3" />
        <div className="absolute top-[68%] right-[24%] w-2.5 h-2.5 rounded-full bg-amber-200/60 blur-[1px] animate-jsview-float-1" />
        <div className="absolute top-[45%] left-[10%] w-2 h-2 rounded-full bg-sky-300/40 blur-[1px] animate-jsview-float-2" />
        <div className="absolute top-[52%] right-[12%] w-2 h-2 rounded-full bg-amber-300/50 blur-[1px] animate-jsview-float-3" />
      </div>

      <div
        className={`relative z-10 max-w-lg w-full rounded-2xl border border-amber-500/40 bg-gradient-to-b from-[#161F30]/95 via-[#111827]/95 to-[#0B0F17]/95 p-7 text-center shadow-2xl space-y-5 transition-all duration-300 ${
          exiting ? 'scale-95 opacity-0' : 'scale-100 opacity-100'
        }`}
      >
        <button
          onClick={handleEnter}
          className="absolute top-3.5 right-3.5 text-slate-400 hover:text-white transition-colors"
          aria-label="Close welcome banner"
        >
          <X className="w-4 h-4" />
        </button>

        {/* Animated Official JS VIEW Logo with Ambient Glow */}
        <div className="relative w-32 h-32 mx-auto flex items-center justify-center animate-jsview-logo">
          <div className="absolute inset-0 rounded-full bg-amber-500/20 blur-xl animate-pulse" />
          <div className="absolute -inset-1 rounded-full border border-amber-500/30 animate-ping" style={{ animationDuration: '3s' }} />
          <img
            src="./assets/branding/js-view-logo.png"
            alt="JS VIEW Official Logo"
            className="relative w-28 h-28 rounded-full object-contain shadow-2xl"
          />
        </div>

        <div className="space-y-1.5 animate-jsview-fade-1">
          <div className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full bg-[#9E3424]/30 border border-[#9E3424]/70 text-amber-300 text-xs font-semibold">
            <Sparkles className="w-3.5 h-3.5 animate-pulse" /> Praise the Lord!
          </div>
          <h2 className="text-3xl font-bold text-white tracking-wide pt-1">
            {greeting}!
          </h2>
          <p className="text-xs text-amber-400/90 font-medium">
            Welcome to JS VIEW • {timeStr}
          </p>
        </div>

        <div className="border-t border-[#232F46] pt-3 space-y-1 animate-jsview-fade-2">
          <p className="text-[11px] font-semibold tracking-widest text-slate-300 uppercase">
            Jehovah Shammah House of Worship • Anantapuram
          </p>
          <p className="text-xs italic text-slate-400">
            "THEY SAW NO MAN, SAVE JESUS ONLY." — Matthew 17:8
          </p>
        </div>

        <div className="animate-jsview-fade-3">
          <button
            onClick={handleEnter}
            className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-[#9E3424] hover:bg-[#b53c2a] active:scale-95 text-white text-xs font-semibold shadow-lg transition-all"
          >
            Enter JS VIEW <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
};
