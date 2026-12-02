import React, { useEffect, useState } from 'react';
import {
  Menu,
  Monitor,
  X,
  Sun,
  Moon,
  LayoutDashboard,
  BookOpen,
  Music,
  Presentation,
  Film,
  Megaphone,
  Palette,
  Radio,
  CalendarDays,
  Settings,
  Info,
} from 'lucide-react';
import type { NavSection, ObsConfig, OutputId, OutputState, SlideContent, SyncMode } from './types/jsview';
import { Sidebar } from './components/Sidebar';
import { PreviewPanel } from './components/PreviewPanel';
import { BottomToolbar } from './components/BottomToolbar';
import { NetworkStatusBanner } from './components/NetworkStatusBanner';
import { WelcomeBanner } from './components/WelcomeBanner';
import { DashboardSkeleton } from './components/Skeleton';
import { UiProvider, useUi } from './components/ToastContext';
import { applyReduceAnimations, resolveAnimationSettings } from './utils/animations';
import { DashboardPage } from './pages/DashboardPage';
import { BiblePage } from './pages/BiblePage';
import { HebronSongsPage } from './pages/HebronSongsPage';
import { PresentationsPage } from './pages/PresentationsPage';
import { MediaLibraryPage } from './pages/MediaLibraryPage';
import { AnnouncementsPage } from './pages/AnnouncementsPage';
import { BackgroundsPage } from './pages/BackgroundsPage';
import { ThreeScreenPage } from './pages/ThreeScreenPage';
import { ObsSettingsPage } from './pages/ObsSettingsPage';
import { ServicePlannerPage } from './pages/ServicePlannerPage';
import { SettingsPage } from './pages/SettingsPage';
import { AboutPage } from './pages/AboutPage';
import { ProjectorWindow } from './outputs/ProjectorWindow';
import { ObsOverlayWindow } from './outputs/ObsOverlayWindow';
import { SplashWindow } from './outputs/SplashWindow';

export function App() {
  const hash = window.location.hash;
  const pathname = window.location.pathname;
  if (hash === '#/splash' || pathname === '/splash') return <SplashWindow />;
  if (hash === '#/projector/1' || pathname === '/projector/1') return <ProjectorWindow outputId="projector1" />;
  if (hash === '#/projector/2' || pathname === '/projector/2') return <ProjectorWindow outputId="projector2" />;
  if (hash.startsWith('#/overlay/obs') || pathname === '/overlay/obs') return <ObsOverlayWindow />;

  return (
    <UiProvider>
      <MainDashboard />
    </UiProvider>
  );
}

const MainDashboard: React.FC = () => {
  const { notify } = useUi();
  const [nav, setNav] = useState<NavSection>('dashboard');
  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    try {
      return localStorage.getItem('jsview:theme') === 'light' ? 'light' : 'dark';
    } catch {
      return 'dark';
    }
  });
  const [selectedOutput, setSelectedOutput] = useState<OutputId>('projector1');
  const [outputs, setOutputs] = useState<Record<OutputId, OutputState> | null>(null);
  const [syncMode, setSyncMode] = useState<SyncMode>('independent');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [mobilePreviewOpen, setMobilePreviewOpen] = useState(false);
  const [obsConfig, setObsConfig] = useState<ObsConfig>({
    host: '127.0.0.1',
    port: 4455,
    password: '',
    overlayPort: 3948,
    autoConnect: false,
    connected: false,
    currentScene: '',
    scenes: [],
  });

  useEffect(() => {
    document.documentElement.classList.toggle('light', theme === 'light');
    document.documentElement.classList.toggle('dark', theme === 'dark');
    try {
      localStorage.setItem('jsview:theme', theme);
    } catch {
      // ignore
    }
  }, [theme]);

  useEffect(() => {
    window.jsview.getSettings().then((s: { animations?: { reduceAnimations?: boolean } }) => {
      applyReduceAnimations(resolveAnimationSettings(s?.animations).reduceAnimations);
    }).catch(() => {});

    const onSettingsChanged = (e: Event) => {
      const detail = (e as CustomEvent<{ animations?: { reduceAnimations?: boolean } }>).detail;
      if (detail?.animations !== undefined) {
        applyReduceAnimations(resolveAnimationSettings(detail.animations).reduceAnimations);
      }
    };
    window.addEventListener('jsview:settings-changed', onSettingsChanged);

    window.jsview.getOutputState().then((res: { outputs: Record<OutputId, OutputState>; syncMode: SyncMode }) => {
      setOutputs(res.outputs);
      setSyncMode(res.syncMode);
    });
    window.jsview.getObsConfig().then((cfg: ObsConfig) => {
      setObsConfig(cfg);
      if (cfg?.overlayError) {
        notify(cfg.overlayError, 'error');
      }
    });

    const unsubOut = window.jsview.onOutputsUpdate((res) => {
      setOutputs(res.outputs);
      setSyncMode(res.syncMode);
    });
    const unsubObs = window.jsview.onObsUpdate((cfg) => {
      const next = cfg as ObsConfig;
      setObsConfig((prev) => {
        if (next.overlayError && next.overlayError !== prev.overlayError) {
          notify(next.overlayError, 'error');
        }
        return next;
      });
    });

    return () => {
      window.removeEventListener('jsview:settings-changed', onSettingsChanged);
      unsubOut();
      unsubObs();
    };
  }, []);

  // Global Keyboard Shortcuts (guarded against input fields)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      const isTyping = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';

      if (e.ctrlKey && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        setNav('songs');
        return;
      }

      if (e.ctrlKey && e.key.toLowerCase() === 's') {
        e.preventDefault();
        window.dispatchEvent(new CustomEvent('jsview:save'));
        return;
      }

      if (isTyping) return;

      if (e.code === 'Space' || e.key === 'ArrowRight') {
        e.preventDefault();
        window.jsview.stepSlide(selectedOutput, 1);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        window.jsview.stepSlide(selectedOutput, -1);
      } else if (e.key.toLowerCase() === 'b') {
        e.preventDefault();
        window.jsview.controlOutput(selectedOutput, 'black');
      } else if (e.key === 'Escape') {
        if (selectedOutput === 'projector1' || selectedOutput === 'projector2') {
          window.jsview.toggleFullscreen(selectedOutput);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedOutput]);

  if (!outputs) {
    return (
      <div className="w-screen h-screen bg-[#0B0F17] flex flex-col overflow-hidden">
        <div className="p-6 flex items-center gap-3 border-b border-[#1E293B]">
          <img
            src={`${import.meta.env.BASE_URL}assets/branding/js-view-logo.png`}
            alt="JS VIEW Official Logo"
            className="w-12 h-12 rounded-full object-contain animate-pulse"
          />
          <div>
            <div className="text-sm font-bold tracking-widest text-white">JS VIEW</div>
            <div className="text-xs text-slate-400">Initializing Presentation Engine...</div>
          </div>
        </div>
        <div className="flex-1 overflow-hidden">
          <DashboardSkeleton />
        </div>
      </div>
    );
  }

  const handleSendSlide = (slide: SlideContent) => {
    window.jsview.sendSlide(selectedOutput, slide, [slide], 0);
  };

  const handleSendQueue = (slides: SlideContent[], index: number) => {
    if (!slides[index]) return;
    window.jsview.sendSlide(selectedOutput, slides[index], slides, index);
  };

  const handleSelectNav = (s: NavSection) => {
    setNav(s);
    setMobileMenuOpen(false);
  };

  const NAV_META: Record<NavSection, { label: string; icon: React.ReactNode }> = {
    dashboard: { label: 'Dashboard', icon: <LayoutDashboard className="w-4 h-4 text-amber-400" /> },
    bible: { label: 'Bible', icon: <BookOpen className="w-4 h-4 text-sky-400" /> },
    songs: { label: 'Worship Songs', icon: <Music className="w-4 h-4 text-rose-400" /> },
    presentations: { label: 'Presentations', icon: <Presentation className="w-4 h-4 text-amber-400" /> },
    media: { label: 'Media Library', icon: <Film className="w-4 h-4 text-teal-400" /> },
    announcements: { label: 'Announcements', icon: <Megaphone className="w-4 h-4 text-orange-400" /> },
    backgrounds: { label: 'Backgrounds & Themes', icon: <Palette className="w-4 h-4 text-purple-400" /> },
    screens: { label: 'Three-Screen Mgmt', icon: <Monitor className="w-4 h-4 text-sky-400" /> },
    obs: { label: 'OBS Settings', icon: <Radio className="w-4 h-4 text-rose-400" /> },
    planner: { label: 'Service Planner', icon: <CalendarDays className="w-4 h-4 text-emerald-400" /> },
    settings: { label: 'Settings', icon: <Settings className="w-4 h-4 text-slate-300" /> },
    about: { label: 'About JS VIEW', icon: <Info className="w-4 h-4 text-amber-400" /> },
  };

  return (
    <div className="jsview-studio w-screen h-screen flex flex-col bg-[#0B0F17] text-slate-100 overflow-hidden transition-colors duration-200">
      <WelcomeBanner />
      <NetworkStatusBanner />
      {/* Unified Top Studio Header (Desktop + Mobile) */}
      <header className="h-11 shrink-0 bg-[#0F1522] border-b border-[#1E293B] px-3 flex items-center justify-between gap-2 transition-colors duration-200">
        <div className="flex items-center gap-2 min-w-0">
          <button
            onClick={() => setMobileMenuOpen(true)}
            className="lg:hidden p-1.5 rounded-lg bg-[#161F30] text-slate-200 anim-btn-press"
            aria-label="Open menu"
          >
            <Menu className="w-5 h-5" />
          </button>
          <div className="lg:hidden flex items-center gap-2">
            <img
              src={`${import.meta.env.BASE_URL}assets/branding/js-view-logo.png`}
              alt="JS VIEW"
              className="w-6 h-6 rounded-full object-contain"
            />
            <span className="text-sm font-bold tracking-wide text-white">JS VIEW</span>
          </div>
          <div key={nav} className="hidden lg:flex items-center gap-2 text-xs font-semibold text-slate-200 anim-header-title">
            {NAV_META[nav].icon}
            <span>{NAV_META[nav].label}</span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            role="switch"
            aria-checked={theme === 'light'}
            onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
            aria-label={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Night Mode'}
            title={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Night Mode'}
            className={`group relative inline-flex items-center w-[62px] h-7 rounded-full p-0.5 border transition-colors duration-300 anim-btn-press ${
              theme === 'dark'
                ? 'bg-[#161F30] border-[#2B3954]'
                : 'bg-amber-100 border-amber-300'
            }`}
          >
            <span className="w-full flex items-center justify-between px-1.5 pointer-events-none">
              <Moon className={`w-3.5 h-3.5 transition-opacity duration-300 ${theme === 'dark' ? 'text-sky-400 opacity-100' : 'text-slate-400 opacity-50'}`} />
              <Sun className={`w-3.5 h-3.5 transition-opacity duration-300 ${theme === 'light' ? 'text-amber-500 opacity-100' : 'text-amber-400/50 opacity-50'}`} />
            </span>
            <span
              className={`absolute top-0.5 left-0.5 w-6 h-6 rounded-full shadow-md flex items-center justify-center transition-transform duration-300 ease-out ${
                theme === 'light'
                  ? 'translate-x-[34px] bg-white text-amber-500'
                  : 'translate-x-0 bg-[#0B0F17] text-sky-400'
              }`}
            >
              {theme === 'dark' ? (
                <Moon className="w-3.5 h-3.5 anim-theme-icon" />
              ) : (
                <Sun className="w-3.5 h-3.5 anim-theme-icon" />
              )}
            </span>
          </button>
          <button
            onClick={() => setMobilePreviewOpen(!mobilePreviewOpen)}
            className="lg:hidden p-1.5 rounded-lg bg-[#161F30] text-amber-400 anim-btn-press"
            aria-label="Toggle live previews"
          >
            <Monitor className="w-5 h-5" />
          </button>
        </div>
      </header>

      <div className="flex-1 flex overflow-hidden relative">
        {/* Desktop Sidebar */}
        <div className="hidden lg:block h-full">
          <Sidebar active={nav} onSelect={handleSelectNav} />
        </div>

        {/* Mobile Drawer Sidebar */}
        {mobileMenuOpen && (
          <div className="fixed inset-0 z-40 lg:hidden flex">
            <div className="relative z-10 h-full anim-drawer-left">
              <Sidebar active={nav} onSelect={handleSelectNav} />
            </div>
            <div className="flex-1 bg-black/60 backdrop-blur-[1px] anim-backdrop-in" onClick={() => setMobileMenuOpen(false)} />
          </div>
        )}

        <main className="flex-1 overflow-hidden bg-[#0B0F17] transition-colors duration-300">
          <div key={nav} className="h-full w-full anim-page-enter">
          {nav === 'dashboard' && (
            <DashboardPage onNavigate={handleSelectNav} selectedOutput={selectedOutput} onSendSlide={handleSendSlide} />
          )}
          {nav === 'bible' && (
            <BiblePage
              selectedOutput={selectedOutput}
              activeOutput={outputs[selectedOutput]}
              onSendQueue={handleSendQueue}
            />
          )}
          {nav === 'songs' && (
            <HebronSongsPage selectedOutput={selectedOutput} onSendQueue={handleSendQueue} />
          )}
          {nav === 'presentations' && (
            <PresentationsPage selectedOutput={selectedOutput} onSendQueue={handleSendQueue} />
          )}
          {nav === 'media' && (
            <MediaLibraryPage selectedOutput={selectedOutput} onSendSlide={handleSendSlide} />
          )}
          {nav === 'announcements' && (
            <AnnouncementsPage selectedOutput={selectedOutput} onSendSlide={handleSendSlide} />
          )}
          {nav === 'backgrounds' && (
            <BackgroundsPage
              outputs={outputs}
              selectedOutput={selectedOutput}
              onSelectOutput={setSelectedOutput}
            />
          )}
          {nav === 'screens' && (
            <ThreeScreenPage
              outputs={outputs}
              syncMode={syncMode}
              onChangeSyncMode={(m) => window.jsview.setSyncMode(m)}
              overlayPort={obsConfig.overlayPort}
            />
          )}
          {nav === 'obs' && (
            <ObsSettingsPage obsConfig={obsConfig} obsOutput={outputs.obs} />
          )}
          {nav === 'planner' && (
            <ServicePlannerPage selectedOutput={selectedOutput} onSendQueue={handleSendQueue} />
          )}
          {nav === 'settings' && <SettingsPage />}
          {nav === 'about' && <AboutPage />}
          </div>
        </main>

        {/* Desktop Preview Panel */}
        <div className="hidden xl:block h-full">
          <PreviewPanel
            outputs={outputs}
            selectedOutput={selectedOutput}
            onSelectOutput={setSelectedOutput}
            syncMode={syncMode}
            obsConfig={obsConfig}
          />
        </div>

        {/* Mobile/Tablet Preview Drawer */}
        {mobilePreviewOpen && (
          <div className="fixed inset-0 z-40 xl:hidden flex justify-end">
            <div className="flex-1 bg-black/60 backdrop-blur-[1px] anim-backdrop-in" onClick={() => setMobilePreviewOpen(false)} />
            <div className="relative z-10 h-full bg-[#0F1522] flex flex-col anim-drawer-right">
              <button
                onClick={() => setMobilePreviewOpen(false)}
                className="self-end m-2 p-1 rounded bg-[#161F30] text-slate-300"
              >
                <X className="w-4 h-4" />
              </button>
              <PreviewPanel
                outputs={outputs}
                selectedOutput={selectedOutput}
                onSelectOutput={setSelectedOutput}
                syncMode={syncMode}
                obsConfig={obsConfig}
              />
            </div>
          </div>
        )}
      </div>

      <BottomToolbar
        outputs={outputs}
        selectedOutput={selectedOutput}
        onSelectOutput={setSelectedOutput}
        syncMode={syncMode}
        onChangeSyncMode={(m) => window.jsview.setSyncMode(m)}
        onStep={(delta) => window.jsview.stepSlide(selectedOutput, delta)}
        onControl={(ctrl) => window.jsview.controlOutput(selectedOutput, ctrl)}
      />
    </div>
  );
};

export default App;
