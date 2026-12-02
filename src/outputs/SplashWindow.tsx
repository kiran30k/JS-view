import React from 'react';
import { getIstGreeting } from '../components/WelcomeBanner';

export const SplashWindow: React.FC = () => {
  const { greeting, timeStr } = getIstGreeting();
  return (
    <div className="w-screen h-screen bg-[#0B0F17] flex flex-col items-center justify-center p-8 border border-[#232F46] select-none text-center">
      <img
        src="./assets/branding/js-view-logo.png"
        alt="JS VIEW Official Logo"
        className="w-36 h-36 rounded-full object-contain mb-4 shadow-2xl"
      />
      <div className="text-xs font-semibold text-amber-300 mb-1">Praise the Lord! • {greeting}</div>
      <h1 className="text-2xl font-bold tracking-widest text-white">JS VIEW</h1>
      <p className="text-[11px] text-amber-400 font-medium mt-1">
        JEHOVAH SHAMMAH HOUSE OF WORSHIP • ANANTAPURAM
      </p>
      <p className="text-[11px] text-slate-400 mt-3">{timeStr} • Initializing Presentation Engine...</p>
    </div>
  );
};
