import React, { useEffect, useState } from 'react';
import type { OutputId, OutputState } from '../types/jsview';
import { SlideRenderer } from '../components/SlideRenderer';

interface ProjectorWindowProps {
  outputId: 'projector1' | 'projector2';
}

export const ProjectorWindow: React.FC<ProjectorWindowProps> = ({ outputId }) => {
  const [state, setState] = useState<OutputState | null>(null);

  useEffect(() => {
    window.jsview.getOutputState().then((res: { outputs: Record<OutputId, OutputState> }) => {
      if (res?.outputs?.[outputId]) setState(res.outputs[outputId]);
    });
    const unsub = window.jsview.onSingleOutputUpdate((next) => {
      if (next.id === outputId) setState(next);
    });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        window.jsview.toggleFullscreen(outputId);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      unsub();
      window.removeEventListener('keydown', onKey);
    };
  }, [outputId]);

  if (!state) {
    return <div className="w-screen h-screen bg-black" />;
  }

  return (
    <div className="w-screen h-screen overflow-hidden bg-black">
      <SlideRenderer output={state} />
    </div>
  );
};
