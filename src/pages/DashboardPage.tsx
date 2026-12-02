import React, { useEffect, useState } from 'react';
import {
  BookOpen,
  Music,
  Presentation,
  Film,
  Monitor,
  CalendarDays,
  Search,
  Star,
  Clock,
  ArrowRight,
  Database,
} from 'lucide-react';
import type { NavSection, OutputId, ServicePlan, SlideContent } from '../types/jsview';
import { DashboardSkeleton } from '../components/Skeleton';
import { prefersReducedMotion } from '../utils/animations';

interface DashboardPageProps {
  onNavigate: (section: NavSection) => void;
  selectedOutput: OutputId;
  onSendSlide: (slide: SlideContent) => void;
}

const RollingNumber: React.FC<{ value: number; duration?: number }> = ({ value, duration = 900 }) => {
  const [display, setDisplay] = useState(0);

  useEffect(() => {
    if (value <= 0) {
      setDisplay(0);
      return;
    }
    const reduced =
      prefersReducedMotion() ||
      (typeof document !== 'undefined' && document.documentElement.getAttribute('data-reduce-animations') === 'true');
    if (reduced) {
      setDisplay(value);
      return;
    }
    let raf = 0;
    const start = performance.now();
    const step = (now: number) => {
      const progress = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplay(Math.round(value * eased));
      if (progress < 1) {
        raf = requestAnimationFrame(step);
      }
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value, duration]);

  return <span>{display.toLocaleString()}</span>;
};

export const DashboardPage: React.FC<DashboardPageProps> = ({
  onNavigate,
  selectedOutput,
  onSendSlide,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState({
    songsCount: 0,
    bibleVerses: 0,
    presentationsCount: 0,
    mediaCount: 0,
  });
  const [upcomingPlan, setUpcomingPlan] = useState<ServicePlan | null>(null);
  const [recent, setRecent] = useState<{ id: number; item_type: string; title: string; subtitle: string }[]>([]);
  const [favs, setFavs] = useState<{
    songs: { id: number; song_number: string; title: string }[];
    verses: { id: number; book_name: string; chapter: number; verse: number; text: string }[];
  }>({ songs: [], verses: [] });
  const [quickSongs, setQuickSongs] = useState<{ id: number; song_number: string; title: string; full_lyrics: string }[]>([]);

  useEffect(() => {
    Promise.all([
      window.jsview.listSongs({}),
      window.jsview.getBibleStats(),
      window.jsview.listPresentations(),
      window.jsview.listMedia('All', ''),
      window.jsview.listServicePlans(),
      window.jsview.listRecentHistory(),
      window.jsview.listFavourites(),
    ])
      .then(([songs, bStats, pres, media, plans, rec, fv]) => {
        const totalVerses = (bStats as { versesCount: number }[]).reduce((acc, s) => acc + (s.versesCount || 0), 0);
        setStats({
          songsCount: songs.length,
          bibleVerses: totalVerses,
          presentationsCount: pres.length,
          mediaCount: media.length,
        });
        setUpcomingPlan(plans[0] || null);
        setRecent(rec);
        setFavs(fv);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (!searchQuery.trim()) {
      setQuickSongs([]);
      return;
    }
    window.jsview.listSongs({ query: searchQuery }).then((res) => setQuickSongs(res.slice(0, 8))).catch(() => {});
  }, [searchQuery]);

  const quickActions: { id: NavSection; label: string; desc: string; icon: React.ReactNode; color: string }[] = [
    { id: 'bible', label: 'Open Bible', desc: 'Telugu & KJV Search', icon: <BookOpen className="w-5 h-5" />, color: 'bg-sky-500/15 text-sky-400 border-sky-500/30' },
    { id: 'songs', label: 'Search Songs', desc: 'Church Worship Songs', icon: <Music className="w-5 h-5" />, color: 'bg-rose-500/15 text-rose-400 border-rose-500/30' },
    { id: 'presentations', label: 'Create Presentation', desc: 'Slide Builder & Templates', icon: <Presentation className="w-5 h-5" />, color: 'bg-amber-500/15 text-amber-400 border-amber-500/30' },
    { id: 'media', label: 'Open Media Library', desc: 'Images, MP4 & Audio', icon: <Film className="w-5 h-5" />, color: 'bg-teal-500/15 text-teal-400 border-teal-500/30' },
    { id: 'planner', label: 'Start Service', desc: 'Sunday Worship Order', icon: <CalendarDays className="w-5 h-5" />, color: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30' },
    { id: 'screens', label: 'Manage Outputs', desc: 'Projector 1, 2 & OBS', icon: <Monitor className="w-5 h-5" />, color: 'bg-indigo-500/15 text-indigo-400 border-indigo-500/30' },
  ];

  return (
    <div className="p-4 md:p-6 space-y-6 overflow-y-auto h-full">
      {/* Header + Search */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 animate-jsview-fade-1">
        <div className="flex items-center gap-3">
          <img
            src="./assets/branding/js-view-logo.png"
            alt="JS VIEW"
            className="w-11 h-11 rounded-full object-contain hidden sm:block transition-transform duration-300 hover:scale-105"
          />
          <div>
            <h2 className="text-xl font-bold text-white">Operator Dashboard</h2>
            <p className="text-xs text-slate-400">
              Active target output: <span className="text-amber-400 font-semibold uppercase">{selectedOutput}</span>
            </p>
          </div>
        </div>

        <div className="relative w-full md:w-96">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Quick search songs by number, title, or lyrics..."
            className="w-full bg-[#111827] border border-[#232F46] rounded-xl pl-9 pr-4 py-2 text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-amber-500 transition-colors"
          />
          {quickSongs.length > 0 && (
            <div className="absolute z-30 mt-1 w-full bg-[#161F30] border border-[#232F46] rounded-xl shadow-2xl max-h-64 overflow-y-auto animate-jsview-page-in">
              {quickSongs.map((s) => (
                <button
                  key={s.id}
                  onClick={() => {
                    onSendSlide({
                      id: `song-${s.id}`,
                      sourceType: 'song',
                      sourceId: s.id,
                      title: s.title,
                      subtitle: `Song #${s.song_number}`,
                      body: s.full_lyrics.split('\n\n')[0] || s.title,
                    });
                    setSearchQuery('');
                  }}
                  className="w-full text-left px-3 py-2 hover:bg-[#1E293B] border-b border-[#232F46]/60 last:border-0 flex items-center justify-between transition-colors"
                >
                  <span className="text-xs text-slate-100 font-telugu truncate">
                    #{s.song_number} — {s.title}
                  </span>
                  <span className="text-[10px] text-amber-400 shrink-0 ml-2">Present →</span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Real Database Metrics with Rolling Numbers */}
      {loading ? (
        <DashboardSkeleton />
      ) : (
      <>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 animate-jsview-fade-1">
        <div className="bg-[#111827] hover:bg-[#161F30] border border-[#232F46] hover:border-rose-500/40 rounded-xl p-3.5 transition-all duration-200 hover:-translate-y-0.5 shadow-sm hover:shadow-md group">
          <div className="text-[11px] text-slate-400 flex items-center gap-1.5">
            <Music className="w-3.5 h-3.5 text-rose-400 transition-transform group-hover:scale-110" /> Total Songs
          </div>
          <div className="text-2xl font-bold text-white mt-1 tabular-nums">
            <RollingNumber value={stats.songsCount} />
          </div>
        </div>
        <div className="bg-[#111827] hover:bg-[#161F30] border border-[#232F46] hover:border-sky-500/40 rounded-xl p-3.5 transition-all duration-200 hover:-translate-y-0.5 shadow-sm hover:shadow-md group">
          <div className="text-[11px] text-slate-400 flex items-center gap-1.5">
            <BookOpen className="w-3.5 h-3.5 text-sky-400 transition-transform group-hover:scale-110" /> Bible (66 Books)
          </div>
          <div className="text-2xl font-bold text-white mt-1 tabular-nums">
            <RollingNumber value={stats.bibleVerses} /> <span className="text-xs font-normal text-slate-400">verses</span>
          </div>
        </div>
        <div className="bg-[#111827] hover:bg-[#161F30] border border-[#232F46] hover:border-amber-500/40 rounded-xl p-3.5 transition-all duration-200 hover:-translate-y-0.5 shadow-sm hover:shadow-md group">
          <div className="text-[11px] text-slate-400 flex items-center gap-1.5">
            <Presentation className="w-3.5 h-3.5 text-amber-400 transition-transform group-hover:scale-110" /> Saved Presentations
          </div>
          <div className="text-2xl font-bold text-white mt-1 tabular-nums">
            <RollingNumber value={stats.presentationsCount} />
          </div>
        </div>
        <div className="bg-[#111827] hover:bg-[#161F30] border border-[#232F46] hover:border-teal-500/40 rounded-xl p-3.5 transition-all duration-200 hover:-translate-y-0.5 shadow-sm hover:shadow-md group">
          <div className="text-[11px] text-slate-400 flex items-center gap-1.5">
            <Database className="w-3.5 h-3.5 text-teal-400 transition-transform group-hover:scale-110" /> Media Files
          </div>
          <div className="text-2xl font-bold text-white mt-1 tabular-nums">
            <RollingNumber value={stats.mediaCount} />
          </div>
        </div>
      </div>

      {/* Quick Actions */}
      <div className="grid grid-cols-2 lg:grid-cols-3 gap-3 animate-jsview-fade-2">
        {quickActions.map((qa) => (
          <button
            key={qa.id}
            onClick={() => onNavigate(qa.id)}
            className="bg-[#111827] hover:bg-[#161F30] border border-[#232F46] hover:border-slate-500 hover:-translate-y-0.5 active:scale-[0.99] rounded-xl p-4 text-left transition-all duration-200 group shadow-sm hover:shadow-lg"
          >
            <div className="flex items-center gap-3">
              <div className={`w-9 h-9 rounded-lg border flex items-center justify-center shrink-0 transition-transform duration-200 group-hover:scale-110 ${qa.color}`}>
                {qa.icon}
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold text-white truncate">{qa.label}</span>
                  <ArrowRight className="w-3.5 h-3.5 text-slate-500 group-hover:text-amber-400 group-hover:translate-x-0.5 transition-all shrink-0" />
                </div>
                <p className="text-[11px] text-slate-400 truncate">{qa.desc}</p>
              </div>
            </div>
          </button>
        ))}
      </div>

      {/* Upcoming Service + Recent + Favourites */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 animate-jsview-fade-3">
        <div className="bg-[#111827] border border-[#232F46] hover:border-slate-600 rounded-xl p-4 transition-colors anim-card-lift">
          <div className="flex items-center justify-between mb-3">
            <span className="flex items-center gap-2 text-xs font-semibold text-slate-200 uppercase tracking-wider">
              <CalendarDays className="w-4 h-4 text-emerald-400" /> Upcoming Service
            </span>
            <button onClick={() => onNavigate('planner')} className="text-[11px] text-amber-400 hover:underline">
              Open Planner
            </button>
          </div>
          {!upcomingPlan ? (
            <p className="text-xs text-slate-500 py-4 text-center">No service plan saved yet.</p>
          ) : (
            <div className="space-y-2">
              <div className="text-sm font-bold text-white">{upcomingPlan.title}</div>
              <div className="text-[11px] text-amber-400">{upcomingPlan.service_date}</div>
              <div className="space-y-1 max-h-36 overflow-y-auto pt-1">
                {upcomingPlan.items.slice(0, 6).map((it, idx) => (
                  <div key={it.id} className="text-xs text-slate-300 bg-[#0B0F17] px-2.5 py-1.5 rounded border border-[#1E293B] truncate">
                    {idx + 1}. {it.title}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="bg-[#111827] border border-[#232F46] hover:border-slate-600 rounded-xl p-4 transition-colors anim-card-lift">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-200 uppercase tracking-wider mb-3">
            <Clock className="w-4 h-4 text-sky-400" /> Recent Activity
          </div>
          {recent.length === 0 ? (
            <p className="text-xs text-slate-500 py-4 text-center">
              Present a song, Bible verse, or slide to see recent activity here.
            </p>
          ) : (
            <div className="space-y-1.5 max-h-48 overflow-y-auto">
              {recent.map((r) => (
                <div key={r.id} className="flex items-center justify-between bg-[#0B0F17] px-3 py-2 rounded-lg border border-[#1E293B] transition-colors hover:border-slate-600">
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-slate-200 truncate font-telugu">{r.title}</div>
                    <div className="text-[10px] text-slate-500 uppercase">{r.item_type} {r.subtitle ? `• ${r.subtitle}` : ''}</div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-[#111827] border border-[#232F46] hover:border-slate-600 rounded-xl p-4 transition-colors anim-card-lift">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-200 uppercase tracking-wider mb-3">
            <Star className="w-4 h-4 text-amber-400" /> Favourites
          </div>
          {favs.songs.length === 0 && favs.verses.length === 0 ? (
            <p className="text-xs text-slate-500 py-4 text-center">
              Star any song or Bible verse to pin it here for Sunday service.
            </p>
          ) : (
            <div className="space-y-1.5 max-h-48 overflow-y-auto">
              {favs.songs.map((s) => (
                <div key={`fs-${s.id}`} className="bg-[#0B0F17] px-3 py-2 rounded-lg border border-[#1E293B] text-xs text-slate-200 font-telugu">
                  🎵 #{s.song_number} — {s.title}
                </div>
              ))}
              {favs.verses.map((v) => (
                <button
                  key={`fv-${v.id}`}
                  onClick={() =>
                    onSendSlide({
                      id: `fav-v-${v.id}`,
                      sourceType: 'bible',
                      title: `${v.book_name} ${v.chapter}:${v.verse}`,
                      body: v.text,
                      reference: `${v.book_name} ${v.chapter}:${v.verse}`,
                    })
                  }
                  className="w-full text-left bg-[#0B0F17] hover:bg-[#161F30] px-3 py-2 rounded-lg border border-[#1E293B] text-xs text-slate-200 font-telugu transition-colors"
                >
                  📖 {v.book_name} {v.chapter}:{v.verse} — {v.text}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
      </>
      )}
    </div>
  );
};
