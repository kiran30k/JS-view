import React, { useEffect, useState } from 'react';
import { WifiOff, AlertTriangle, X } from 'lucide-react';

interface NetworkInfo {
  effectiveType?: string;
  downlink?: number;
  rtt?: number;
  addEventListener?: (type: string, cb: () => void) => void;
  removeEventListener?: (type: string, cb: () => void) => void;
}

export const NetworkStatusBanner: React.FC = () => {
  const [isOffline, setIsOffline] = useState(typeof navigator !== 'undefined' ? !navigator.onLine : false);
  const [isSlowNetwork, setIsSlowNetwork] = useState(false);
  const [slowOperationMsg, setSlowOperationMsg] = useState<string | null>(null);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    const checkConnection = () => {
      const conn = (navigator as unknown as { connection?: NetworkInfo }).connection;
      if (!conn) return;
      const slow =
        conn.effectiveType === 'slow-2g' ||
        conn.effectiveType === '2g' ||
        (typeof conn.downlink === 'number' && conn.downlink > 0 && conn.downlink < 1.2) ||
        (typeof conn.rtt === 'number' && conn.rtt > 450);
      setIsSlowNetwork(Boolean(slow));
      if (slow) setDismissed(false);
    };

    const onOnline = () => setIsOffline(false);
    const onOffline = () => {
      setIsOffline(true);
      setDismissed(false);
    };
    const onSlowOp = (e: Event) => {
      const detail = (e as CustomEvent<{ active: boolean; message?: string }>).detail;
      if (detail?.active) {
        setSlowOperationMsg(detail.message || 'Slow connection detected — loading data, please wait...');
        setDismissed(false);
      } else {
        setSlowOperationMsg(null);
      }
    };

    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    window.addEventListener('jsview:slow-connection', onSlowOp);

    const conn = (navigator as unknown as { connection?: NetworkInfo }).connection;
    checkConnection();
    conn?.addEventListener?.('change', checkConnection);

    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('jsview:slow-connection', onSlowOp);
      conn?.removeEventListener?.('change', checkConnection);
    };
  }, []);

  if (dismissed || (!isOffline && !isSlowNetwork && !slowOperationMsg)) {
    return null;
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55 backdrop-blur-sm">
      <div
        className={`relative max-w-sm w-full rounded-2xl border p-6 text-center shadow-2xl space-y-3 ${
          isOffline
            ? 'bg-[#130D14] border-rose-500/40 text-rose-100'
            : 'bg-[#111827] border-amber-500/40 text-slate-100'
        }`}
      >
        <button
          onClick={() => setDismissed(true)}
          className="absolute top-3 right-3 text-slate-400 hover:text-white"
          aria-label="Dismiss network warning"
        >
          <X className="w-4 h-4" />
        </button>

        <img
          src="./assets/branding/js-view-logo.png"
          alt="JS VIEW Official Logo"
          className="w-16 h-16 rounded-full object-contain mx-auto animate-pulse"
        />

        <div className="flex items-center justify-center gap-2 text-sm font-bold">
          {isOffline ? (
            <>
              <WifiOff className="w-4 h-4 text-rose-400 shrink-0" />
              <span className="text-rose-300">No Internet Connection</span>
            </>
          ) : (
            <>
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
              <span className="text-amber-300">Slow Connection Detected</span>
            </>
          )}
        </div>

        <p className="text-xs text-slate-300 leading-relaxed">
          {isOffline
            ? 'Working in offline mode with cached data.'
            : slowOperationMsg || 'Bible datasets & OBS sync may take a few extra seconds. Please wait...'}
        </p>

        <button
          onClick={() => setDismissed(true)}
          className="px-4 py-1.5 rounded-lg bg-[#161F30] hover:bg-[#1E293B] border border-[#232F46] text-xs font-semibold text-slate-200"
        >
          Continue
        </button>
      </div>
    </div>
  );
};
