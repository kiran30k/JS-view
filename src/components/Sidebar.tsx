import React from 'react';
import {
  LayoutDashboard,
  BookOpen,
  Music,
  Presentation,
  Film,
  Megaphone,
  Palette,
  Monitor,
  Radio,
  CalendarDays,
  Settings,
  Info,
} from 'lucide-react';
import type { NavSection } from '../types/jsview';

interface SidebarProps {
  active: NavSection;
  onSelect: (section: NavSection) => void;
}

const MENU_ITEMS: { id: NavSection; label: string; icon: React.ReactNode }[] = [
  { id: 'dashboard', label: 'Dashboard', icon: <LayoutDashboard className="w-4 h-4" /> },
  { id: 'bible', label: 'Bible', icon: <BookOpen className="w-4 h-4" /> },
  { id: 'songs', label: 'Worship Songs', icon: <Music className="w-4 h-4" /> },
  { id: 'presentations', label: 'Presentations', icon: <Presentation className="w-4 h-4" /> },
  { id: 'media', label: 'Media Library', icon: <Film className="w-4 h-4" /> },
  { id: 'announcements', label: 'Announcements', icon: <Megaphone className="w-4 h-4" /> },
  { id: 'backgrounds', label: 'Backgrounds & Themes', icon: <Palette className="w-4 h-4" /> },
  { id: 'screens', label: 'Three-Screen Mgmt', icon: <Monitor className="w-4 h-4" /> },
  { id: 'obs', label: 'OBS Settings', icon: <Radio className="w-4 h-4" /> },
  { id: 'planner', label: 'Service Planner', icon: <CalendarDays className="w-4 h-4" /> },
  { id: 'settings', label: 'Settings', icon: <Settings className="w-4 h-4" /> },
  { id: 'about', label: 'About JS VIEW', icon: <Info className="w-4 h-4" /> },
];

export const Sidebar: React.FC<SidebarProps> = ({ active, onSelect }) => {
  return (
    <aside className="w-60 shrink-0 bg-[#0F1522] border-r border-[#1E293B] flex flex-col h-full">
      {/* Official JS VIEW Branding */}
      <div className="p-4 border-b border-[#1E293B] flex items-center gap-3">
        <img
          src={`${import.meta.env.BASE_URL}assets/branding/js-view-logo.png`}
          alt="JS VIEW Official Logo"
          className="w-12 h-12 rounded-full object-contain shrink-0 bg-transparent"
        />
        <div className="min-w-0">
          <h1 className="text-base font-bold tracking-wide text-white leading-tight">JS VIEW</h1>
          <p className="text-[10px] text-amber-400/90 font-medium truncate">Jehovah Shammah</p>
          <p className="text-[10px] text-slate-400 truncate">Anantapuram</p>
        </div>
      </div>

      <nav className="flex-1 overflow-y-auto py-2 px-2">
        <div className="relative space-y-0.5">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute left-0 top-0 w-1 h-8 rounded-r bg-amber-400 transition-transform duration-200"
            style={{
              transform: `translate3d(0, ${Math.max(0, MENU_ITEMS.findIndex((m) => m.id === active)) * 34}px, 0)`,
            }}
          />
          {MENU_ITEMS.map((item) => {
            const isActive = active === item.id;
            return (
              <button
                key={item.id}
                onClick={() => onSelect(item.id)}
                className={`w-full h-8 flex items-center gap-2.5 px-3 rounded-lg text-xs font-medium anim-sidebar-item transition-colors ${
                  isActive
                    ? 'bg-[#9E3424] text-white shadow-sm'
                    : 'text-slate-300 hover:bg-[#192234] hover:text-white'
                }`}
              >
                {item.icon}
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      <div className="p-3 border-t border-[#1E293B] text-[10px] text-slate-500 text-center space-y-0.5">
        <div>Matthew 17:8 • Offline Ready</div>
        <div className="text-slate-600">
          v{__APP_VERSION__} • {__BUILD_DATE__}
        </div>
      </div>
    </aside>
  );
};
