import React, { useState } from 'react';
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
  Layers,
  Cast,
  SlidersHorizontal,
} from 'lucide-react';
import type { NavSection } from '../types/jsview';

interface SidebarProps {
  active: NavSection;
  onSelect: (section: NavSection) => void;
}

interface MenuGroup {
  title: string;
  icon: React.ReactNode;
  items: { id: NavSection; label: string; icon: React.ReactNode }[];
}

const MENU_GROUPS: MenuGroup[] = [
  {
    title: 'Presentation',
    icon: <Layers className="w-3 h-3 text-amber-400/80" />,
    items: [
      { id: 'dashboard', label: 'Dashboard', icon: <LayoutDashboard className="w-4 h-4" /> },
      { id: 'bible', label: 'Bible', icon: <BookOpen className="w-4 h-4" /> },
      { id: 'songs', label: 'Worship Songs', icon: <Music className="w-4 h-4" /> },
      { id: 'presentations', label: 'Presentations', icon: <Presentation className="w-4 h-4" /> },
      { id: 'media', label: 'Media Library', icon: <Film className="w-4 h-4" /> },
      { id: 'announcements', label: 'Announcements', icon: <Megaphone className="w-4 h-4" /> },
      { id: 'backgrounds', label: 'Backgrounds & Themes', icon: <Palette className="w-4 h-4" /> },
    ],
  },
  {
    title: 'Outputs & Live',
    icon: <Cast className="w-3 h-3 text-sky-400/80" />,
    items: [
      { id: 'screens', label: 'Three-Screen Mgmt', icon: <Monitor className="w-4 h-4" /> },
      { id: 'obs', label: 'OBS Settings', icon: <Radio className="w-4 h-4" /> },
      { id: 'planner', label: 'Service Planner', icon: <CalendarDays className="w-4 h-4" /> },
    ],
  },
  {
    title: 'System',
    icon: <SlidersHorizontal className="w-3 h-3 text-slate-400" />,
    items: [
      { id: 'settings', label: 'Settings', icon: <Settings className="w-4 h-4" /> },
      { id: 'about', label: 'About JS VIEW', icon: <Info className="w-4 h-4" /> },
    ],
  },
];

export const Sidebar: React.FC<SidebarProps> = ({ active, onSelect }) => {
  const [clickSeq, setClickSeq] = useState(0);

  const handleClick = (id: NavSection) => {
    setClickSeq((s) => s + 1);
    onSelect(id);
  };

  return (
    <aside className="w-64 shrink-0 bg-gradient-to-b from-[#0F1522] via-[#0D1320] to-[#0A0E17] border-r border-[#1E293B]/90 flex flex-col h-full">
      {/* Official JS VIEW Branding */}
      <div className="p-4 border-b border-[#1E293B]/80 flex items-center gap-3 bg-[#111827]/40">
        <div className="relative shrink-0">
          <img
            src={`${import.meta.env.BASE_URL}assets/branding/js-view-logo.png`}
            alt="JS VIEW Official Logo"
            className="w-11 h-11 rounded-full object-contain bg-transparent ring-1 ring-amber-400/25"
          />
        </div>
        <div className="min-w-0">
          <h1 className="text-base font-bold tracking-wide text-white leading-tight">JS VIEW</h1>
          <p className="text-[10px] text-amber-400/90 font-semibold uppercase tracking-wider truncate">
            Jehovah Shammah
          </p>
          <p className="text-[10px] text-slate-400 truncate">Anantapuram</p>
        </div>
      </div>

      <nav className="flex-1 overflow-y-auto py-3 px-2.5 space-y-4">
        {MENU_GROUPS.map((group) => (
          <div key={group.title} className="space-y-1">
            <div className="px-2.5 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-widest text-slate-500">
              {group.icon}
              <span>{group.title}</span>
            </div>
            <div className="space-y-0.5">
              {group.items.map((item) => {
                const isActive = active === item.id;
                return (
                  <button
                    key={item.id}
                    onClick={() => handleClick(item.id)}
                    className={`group relative w-full h-9 flex items-center gap-2.5 px-2.5 rounded-xl text-xs font-medium anim-sidebar-item ${
                      isActive
                        ? 'bg-gradient-to-r from-[#9E3424] to-[#b53c2a] text-white shadow-md shadow-[#9E3424]/25'
                        : 'text-slate-300 hover:bg-[#161F30]/90 hover:text-white'
                    }`}
                  >
                    <span
                      className={`w-1 h-4 rounded-full bg-amber-300 transition-all duration-200 ${
                        isActive ? 'opacity-100 scale-y-100' : 'opacity-0 scale-y-50'
                      }`}
                    />
                    <span
                      key={isActive ? `${item.id}-${clickSeq}` : item.id}
                      className={`w-6 h-6 rounded-lg flex items-center justify-center shrink-0 transition-transform duration-150 ${
                        isActive
                          ? 'bg-white/15 text-amber-200 anim-sidebar-icon-pop'
                          : 'bg-[#161F30]/70 text-slate-400 group-hover:text-white group-hover:bg-[#1E293B]'
                      }`}
                    >
                      {item.icon}
                    </span>
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      <div className="p-3 border-t border-[#1E293B]/80 text-[10px] text-slate-500 text-center space-y-0.5 bg-[#0A0E17]/60">
        <div>Matthew 17:8 • Offline Ready</div>
        <div className="text-slate-600">
          v{__APP_VERSION__} • {__BUILD_DATE__}
        </div>
      </div>
    </aside>
  );
};
