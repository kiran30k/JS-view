import React, { useEffect, useRef, useState } from 'react';
import type { OutputId, OutputState } from '../types/jsview';
import { SlideRenderer } from '../components/SlideRenderer';
import { getObsSyncUrl } from '../utils/obsSyncConfig';

function getQueryParam(name: string): string {
  const hash = window.location.hash || '';
  const qIndex = hash.indexOf('?');
  if (qIndex >= 0) {
    const params = new URLSearchParams(hash.slice(qIndex + 1));
    if (params.get(name)) return params.get(name)!;
  }
  const searchParams = new URLSearchParams(window.location.search);
  return searchParams.get(name) || '';
}

export const ObsOverlayWindow: React.FC = () => {
  const [state, setState] = useState<OutputState | null>(null);
  const [syncStatus, setSyncStatus] = useState<string | null>(null);
  const lastUpdatedRef = useRef<number>(0);
  const hideStatus = getQueryParam('status') === '0';

  useEffect(() => {
    document.documentElement.style.background = 'transparent';
    document.body.style.background = 'transparent';

    window.jsview.getOutputState().then((res: { outputs: Record<OutputId, OutputState> }) => {
      if (res?.outputs?.obs) setState(res.outputs.obs);
    });

    const unsub = window.jsview.onSingleOutputUpdate((next) => {
      if (next.id === 'obs') setState(next);
    });

    const unsubAll = window.jsview.onOutputsUpdate((res) => {
      if (res?.outputs?.obs) setState(res.outputs.obs);
    });

    // Cross-process sync for OBS Studio Browser Source via configurable sync endpoint
    let timer: number | undefined;
    if (window.location.protocol.startsWith('http')) {
      const room = getQueryParam('room').replace(/[^a-zA-Z0-9_-]/g, '');
      const syncUrl = getObsSyncUrl(getQueryParam('syncUrl'));
      if (!room) {
        setSyncStatus('Waiting for room…');
      } else if (syncUrl) {
        const poll = async () => {
          try {
            const res = await fetch(`${syncUrl}?room=${encodeURIComponent(room)}`, {
              cache: 'no-store',
            });
            if (res.ok) {
              setSyncStatus(null);
              const data = await res.json();
              if (data?.obs && data.updatedAt && data.updatedAt !== lastUpdatedRef.current) {
                lastUpdatedRef.current = data.updatedAt;
                setState(data.obs);
              }
            } else if (res.status === 400) {
              const errData = await res.json().catch(() => null);
              const errMsg = String(errData?.error || '').toLowerCase();
              if (room.length < 16 || errMsg.includes('at least 16')) {
                setSyncStatus('Room name too short (min 16)');
              } else {
                setSyncStatus('Invalid room name (400)');
              }
            } else if (res.status === 503) {
              setSyncStatus('Sync storage not configured (503)');
            } else {
              setSyncStatus(`Sync server error (${res.status})`);
            }
          } catch {
            setSyncStatus('Cannot reach sync server');
          }
        };
        poll();
        timer = window.setInterval(poll, 450);
      }
    }

    return () => {
      unsub();
      unsubAll();
      if (timer) window.clearInterval(timer);
    };
  }, []);

  if (!state && !syncStatus) return null;

  const effectiveState: OutputState | null = state
    ? state.animations?.overlayAnimationsEnabled === false
      ? { ...state, animations: { ...state.animations, projectorTransition: 'none' } }
      : state
    : null;

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-transparent">
      {effectiveState && <SlideRenderer output={effectiveState} />}
      {!hideStatus && syncStatus && (
        <div className="pointer-events-none fixed bottom-4 left-4 z-50 px-3 py-1.5 rounded-lg bg-black/70 border border-white/15 text-[11px] font-medium text-slate-200">
          {syncStatus}
        </div>
      )}
    </div>
  );
};
