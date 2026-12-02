import React, { useEffect, useRef, useState } from 'react';
import type { OutputId, OutputState } from '../types/jsview';
import { SlideRenderer } from '../components/SlideRenderer';

function getRoomParam(): string {
  const hash = window.location.hash || '';
  const qIndex = hash.indexOf('?');
  if (qIndex >= 0) {
    const params = new URLSearchParams(hash.slice(qIndex + 1));
    if (params.get('room')) return params.get('room')!;
  }
  const searchParams = new URLSearchParams(window.location.search);
  return searchParams.get('room') || 'jehovah-shammah';
}

export const ObsOverlayWindow: React.FC = () => {
  const [state, setState] = useState<OutputState | null>(null);
  const lastUpdatedRef = useRef<number>(0);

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

    // Cross-process sync for OBS Studio Browser Source via Netlify Function + Blobs
    let timer: number | undefined;
    if (window.location.protocol.startsWith('http')) {
      const room = getRoomParam();
      const poll = async () => {
        try {
          const res = await fetch(`/api/obs-sync?room=${encodeURIComponent(room)}`, { cache: 'no-store' });
          if (res.ok) {
            const data = await res.json();
            if (data?.obs && data.updatedAt && data.updatedAt !== lastUpdatedRef.current) {
              lastUpdatedRef.current = data.updatedAt;
              setState(data.obs);
            }
          }
        } catch {
          // ignore transient network errors
        }
      };
      poll();
      timer = window.setInterval(poll, 450);
    }

    return () => {
      unsub();
      unsubAll();
      if (timer) window.clearInterval(timer);
    };
  }, []);

  if (!state) return null;

  return (
    <div className="w-screen h-screen overflow-hidden bg-transparent">
      <SlideRenderer output={state} />
    </div>
  );
};
