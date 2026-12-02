import React, { useEffect, useState } from 'react';
import { Menu, Monitor, X } from 'lucide-react';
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

  return (
    <div className="w-screen h-screen flex flex-col bg-[#0B0F17] text-slate-100 overflow-hidden">
      <WelcomeBanner />
      <NetworkStatusBanner />
      {/* Mobile / Tablet Top Header */}
      <header className="lg:hidden h-12 shrink-0 bg-[#0F1522] border-b border-[#1E293B] px-3 flex items-center justify-between">
        <button
          onClick={() => setMobileMenuOpen(true)}
          className="p-1.5 rounded-lg bg-[#161F30] text-slate-200"
          aria-label="Open menu"
        >
          <Menu className="w-5 h-5" />
        </button>
        <div className="flex items-center gap-2">
          <img
            src={`${import.meta.env.BASE_URL}assets/branding/js-view-logo.png`}
            alt="JS VIEW"
            className="w-7 h-7 rounded-full object-contain"
          />
          <span className="text-sm font-bold tracking-wide text-white">JS VIEW</span>
        </div>
        <button
          onClick={() => setMobilePreviewOpen(!mobilePreviewOpen)}
          className="p-1.5 rounded-lg bg-[#161F30] text-amber-400"
          aria-label="Toggle live previews"
        >
          <Monitor className="w-5 h-5" />
        </button>
      </header>

      <div className="flex-1 flex overflow-hidden relative">
        {/* Desktop Sidebar */}
        <div className="hidden lg:block h-full">
          <Sidebar active={nav} onSelect={handleSelectNav} />
        </div>

        {/* Mobile Drawer Sidebar */}
        {mobileMenuOpen && (
          <div className="fixed inset-0 z-40 lg:hidden flex">
            <div className="relative z-10 h-full">
              <Sidebar active={nav} onSelect={handleSelectNav} />
            </div>
            <div className="flex-1 bg-black/60" onClick={() => setMobileMenuOpen(false)} />
          </div>
        )}

        <main className="flex-1 overflow-hidden bg-[#0B0F17]">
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
            <div className="flex-1 bg-black/60" onClick={() => setMobilePreviewOpen(false)} />
            <div className="relative z-10 h-full bg-[#0F1522] flex flex-col">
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
