import React, { useEffect, useRef, useState } from 'react';
import type { OutputState, ProjectorTransitionType, SlideContent } from '../types/jsview';
import { toMediaUrl } from '../utils/mediaUrl';
import { prefersReducedMotion, resolveAnimationSettings } from '../utils/animations';

interface SlideRendererProps {
  output: OutputState;
  slideOverride?: SlideContent | null;
  compact?: boolean;
}

interface BgSpec {
  key: string;
  isObs: boolean;
  obsUseBg: boolean;
  bgType: string;
  bgValue: string;
  obsBrightness: number;
  obsBlur: number;
  obsOpacity: number;
  obsOverlayDarkness: number;
}

function resolveBackgroundCss(val: string, type?: string): React.CSSProperties {
  if (!val || val === 'transparent') return {};
  if (type === 'solid' || val.startsWith('#')) return { backgroundColor: val };
  if (val.startsWith('linear-gradient') || val.startsWith('radial-gradient')) return { background: val };
  return {
    backgroundImage: `url("${toMediaUrl(val)}")`,
    backgroundSize: 'cover',
    backgroundPosition: 'center',
  };
}

function getEnterTransform(type: ProjectorTransitionType, entered: boolean): string {
  if (entered || type === 'none' || type === 'fade') return 'translate3d(0, 0, 0) scale(1)';
  if (type === 'slide-up') return 'translate3d(0, 20px, 0) scale(1)';
  if (type === 'zoom-in') return 'translate3d(0, 0, 0) scale(1.03)';
  return 'translate3d(0, 0, 0) scale(1)';
}

export const SlideRenderer: React.FC<SlideRendererProps> = ({ output, slideOverride, compact = false }) => {
  const slide = slideOverride !== undefined ? slideOverride : output.currentSlide;
  const style = output.style;
  const isObs = output.id === 'obs';

  const anim = resolveAnimationSettings(output.animations);
  const reduced = anim.reduceAnimations || prefersReducedMotion();
  const effectiveTransition: ProjectorTransitionType = reduced ? 'none' : anim.projectorTransition;
  const durationMs = effectiveTransition === 'none' ? 0 : anim.transitionDurationMs;

  // Escape cuts instantly
  const instantNextRef = useRef(false);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        instantNextRef.current = true;
        setTimeout(() => {
          instantNextRef.current = false;
        }, 120);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // --- Background layer state (independent from slide text so background videos never restart) ---
  const obsUseBg = isObs && style.obsBgMode === 'background';
  const separateObsVal =
    slide?.sourceType === 'song'
      ? style.obsSeparateBg?.song
      : slide?.sourceType === 'bible'
      ? style.obsSeparateBg?.bible
      : slide?.sourceType === 'announcement'
      ? style.obsSeparateBg?.announcement
      : undefined;
  const activeBgVal = isObs ? separateObsVal || style.backgroundValue : style.backgroundValue;

  const bgSpec: BgSpec = {
    key: isObs
      ? obsUseBg && activeBgVal && activeBgVal !== 'transparent'
        ? `obs:${style.backgroundType}:${activeBgVal}`
        : 'obs:transparent'
      : `proj:${style.backgroundType}:${style.backgroundValue}`,
    isObs,
    obsUseBg,
    bgType: style.backgroundType,
    bgValue: activeBgVal,
    obsBrightness: style.obsBrightness ?? 100,
    obsBlur: style.obsBlur ?? 0,
    obsOpacity: style.obsOpacity ?? 85,
    obsOverlayDarkness: style.obsOverlayDarkness ?? 35,
  };

  const [bgState, setBgState] = useState<{ prev: BgSpec | null; curr: BgSpec; entered: boolean }>({
    prev: null,
    curr: bgSpec,
    entered: true,
  });
  const currBgRef = useRef(bgSpec);
  const bgTimerRef = useRef<number | null>(null);
  const bgRafRef = useRef<number | null>(null);

  useEffect(() => {
    if (bgSpec.key === currBgRef.current.key) {
      // Update style props in-place without triggering a crossfade or video restart
      currBgRef.current = bgSpec;
      setBgState((s) => ({ ...s, curr: bgSpec }));
      return;
    }
    if (bgTimerRef.current) clearTimeout(bgTimerRef.current);
    if (bgRafRef.current) cancelAnimationFrame(bgRafRef.current);

    const prev = currBgRef.current;
    currBgRef.current = bgSpec;
    const ms = instantNextRef.current ? 0 : durationMs;

    if (ms === 0) {
      setBgState({ prev: null, curr: bgSpec, entered: true });
      return;
    }

    setBgState({ prev, curr: bgSpec, entered: false });
    bgRafRef.current = requestAnimationFrame(() => {
      setBgState((s) => ({ ...s, entered: true }));
    });
    bgTimerRef.current = window.setTimeout(() => {
      setBgState((s) => ({ ...s, prev: null }));
    }, ms);
  }, [bgSpec.key, durationMs]); // eslint-disable-line react-hooks/exhaustive-deps

  // --- Foreground slide crossfade state (prevents empty/black frames and handles rapid stepping) ---
  const targetSlide = output.isClear ? null : slide;
  const slideKey = targetSlide
    ? `${targetSlide.id}::${targetSlide.title}::${targetSlide.body}::${targetSlide.mediaPath || ''}`
    : 'empty';

  const [slideState, setSlideState] = useState<{
    prev: SlideContent | null;
    curr: SlideContent | null;
    currKey: string;
    entered: boolean;
  }>({
    prev: null,
    curr: targetSlide,
    currKey: slideKey,
    entered: true,
  });
  const currSlideRef = useRef<{ slide: SlideContent | null; key: string }>({ slide: targetSlide, key: slideKey });
  const slideTimerRef = useRef<number | null>(null);
  const slideRafRef = useRef<number | null>(null);

  useEffect(() => {
    if (slideKey === currSlideRef.current.key) {
      currSlideRef.current = { slide: targetSlide, key: slideKey };
      setSlideState((s) => ({ ...s, curr: targetSlide }));
      return;
    }
    if (slideTimerRef.current) clearTimeout(slideTimerRef.current);
    if (slideRafRef.current) cancelAnimationFrame(slideRafRef.current);

    const prev = currSlideRef.current.slide;
    currSlideRef.current = { slide: targetSlide, key: slideKey };

    const ms = instantNextRef.current ? 0 : targetSlide ? durationMs : reduced ? 0 : 200;
    if (ms === 0) {
      setSlideState({ prev: null, curr: targetSlide, currKey: slideKey, entered: true });
      return;
    }

    setSlideState({ prev, curr: targetSlide, currKey: slideKey, entered: false });
    slideRafRef.current = requestAnimationFrame(() => {
      setSlideState((s) => ({ ...s, entered: true }));
    });
    slideTimerRef.current = window.setTimeout(() => {
      setSlideState((s) => ({ ...s, prev: null }));
    }, ms);
  }, [slideKey, durationMs, reduced]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    return () => {
      if (bgTimerRef.current) clearTimeout(bgTimerRef.current);
      if (bgRafRef.current) cancelAnimationFrame(bgRafRef.current);
      if (slideTimerRef.current) clearTimeout(slideTimerRef.current);
      if (slideRafRef.current) cancelAnimationFrame(slideRafRef.current);
    };
  }, []);

  const scaledFontSize = compact ? Math.max(10, Math.round(style.fontSize * 0.24)) : style.fontSize;
  const pos = (slideState.curr?.lowerThird ?? slideState.prev?.lowerThird) ? 'lower-third' : style.obsPosition;
  const alignItems = isObs
    ? pos === 'top'
      ? 'flex-start'
      : pos === 'center'
      ? 'center'
      : 'flex-end'
    : style.verticalAlign === 'top'
    ? 'flex-start'
    : style.verticalAlign === 'bottom'
    ? 'flex-end'
    : 'center';

  const renderBgLayer = (bg: BgSpec, opacity: number, zClass: string) => {
    const animateBg = durationMs > 0;
    const transitionStyle: React.CSSProperties = {
      opacity,
      transition: animateBg ? `opacity ${durationMs}ms cubic-bezier(0.2, 0, 0, 1)` : 'none',
    };

    if (bg.isObs) {
      if (!bg.obsUseBg || !bg.bgValue || bg.bgValue === 'transparent') return null;
      return (
        <div key={bg.key} className={`absolute inset-0 ${zClass} pointer-events-none`} style={transitionStyle}>
          <div
            className="absolute inset-0"
            style={{
              ...resolveBackgroundCss(bg.bgValue, bg.bgType),
              filter: `brightness(${bg.obsBrightness}%) blur(${bg.obsBlur}px)`,
              opacity: bg.obsOpacity / 100,
              transform: bg.obsBlur > 0 ? 'scale(1.06)' : undefined,
            }}
          />
          <div
            className="absolute inset-0"
            style={{ backgroundColor: `rgba(0, 0, 0, ${bg.obsOverlayDarkness / 100})` }}
          />
        </div>
      );
    }

    return (
      <div
        key={bg.key}
        className={`absolute inset-0 ${zClass} pointer-events-none`}
        style={{
          ...resolveBackgroundCss(bg.bgValue, bg.bgType),
          ...transitionStyle,
        }}
      >
        {bg.bgType === 'video' && bg.bgValue && (
          <video
            key={`vid-${bg.key}`}
            src={toMediaUrl(bg.bgValue)}
            autoPlay
            loop
            muted
            className="absolute inset-0 w-full h-full object-cover"
          />
        )}
      </div>
    );
  };

  const renderSlideLayer = (
    s: SlideContent,
    key: string,
    opacity: number,
    transform: string,
    zClass: string,
    ms: number
  ) => (
    <div
      key={key}
      className={`absolute inset-0 flex overflow-hidden ${zClass}`}
      style={{
        alignItems,
        justifyContent: 'center',
        padding: compact ? '10px' : '48px 72px',
        opacity,
        transform,
        transition:
          ms > 0
            ? `opacity ${ms}ms cubic-bezier(0.16, 1, 0.3, 1), transform ${ms}ms cubic-bezier(0.16, 1, 0.3, 1)`
            : 'none',
        willChange: ms > 0 ? 'transform, opacity' : undefined,
      }}
    >
      {s.mediaPath && s.mediaType === 'image' && (
        <img
          src={toMediaUrl(s.mediaPath)}
          alt={s.title}
          className="absolute inset-0 w-full h-full object-contain z-0"
        />
      )}

      {s.mediaPath && s.mediaType === 'video' && (
        <video
          src={toMediaUrl(s.mediaPath)}
          autoPlay
          loop
          controls={!compact}
          className="absolute inset-0 w-full h-full object-contain z-0"
        />
      )}

      <div
        className="relative z-10 w-full rounded-xl"
        style={{
          maxWidth: isObs && !compact && style.obsMaxWidth ? `${style.obsMaxWidth}px` : '64rem',
          background: isObs && !obsUseBg ? style.obsBoxBg : 'transparent',
          padding: isObs ? (compact ? '6px 10px' : '20px 32px') : '0',
          color: style.textColor,
          fontFamily: style.fontFamily,
          fontSize: `${scaledFontSize}px`,
          textAlign: style.textAlign,
          lineHeight: style.lineSpacing,
          textShadow: style.textShadow ? '0 2px 12px rgba(0,0,0,0.88)' : 'none',
          WebkitTextStroke: isObs && style.obsTextOutline && !compact ? '0.6px rgba(0,0,0,0.85)' : undefined,
        }}
      >
        {s.subtitle && (
          <div
            className="font-semibold uppercase tracking-wider mb-1"
            style={{
              color: style.accentColor,
              fontSize: `${Math.max(8, Math.round(scaledFontSize * 0.48))}px`,
            }}
          >
            {s.subtitle}
          </div>
        )}
        <div className="whitespace-pre-wrap break-words font-telugu">{s.body || s.title}</div>
        {style.showReference && s.reference && (
          <div
            className="mt-2 font-semibold"
            style={{
              color: style.accentColor,
              fontSize: `${Math.max(8, Math.round(scaledFontSize * 0.5))}px`,
            }}
          >
            {s.reference}
          </div>
        )}
      </div>
    </div>
  );

  const blackFadeMs = reduced || instantNextRef.current ? 0 : 200;

  return (
    <div
      className={`relative w-full h-full overflow-hidden ${
        isObs && !obsUseBg ? (compact ? 'checkerboard-bg' : 'bg-transparent') : ''
      }`}
    >
      {/* Background layers */}
      {bgState.prev && renderBgLayer(bgState.prev, 1, 'z-0')}
      {renderBgLayer(bgState.curr, bgState.prev ? (bgState.entered ? 1 : 0) : 1, 'z-0')}

      {/* Subtle Ambient Floating Particles on Non-Transparent Presentation Backgrounds */}
      {(!isObs || obsUseBg) && !compact && !reduced && (
        <div className="pointer-events-none absolute inset-0 z-0 overflow-hidden">
          <div className="absolute top-[20%] left-[12%] w-3 h-3 rounded-full bg-amber-300/25 blur-[2px] animate-jsview-float-1" />
          <div className="absolute top-[70%] left-[25%] w-2.5 h-2.5 rounded-full bg-white/20 blur-[2px] animate-jsview-float-2" />
          <div className="absolute top-[30%] right-[16%] w-3 h-3 rounded-full bg-amber-200/20 blur-[2px] animate-jsview-float-3" />
        </div>
      )}

      {/* Compact Ready / Cleared badge when empty */}
      {compact && !slideState.curr && !output.isBlack && (
        <div className="absolute inset-0 z-10 flex items-center justify-center pointer-events-none">
          <span className="text-[10px] uppercase tracking-widest text-slate-400 font-medium">
            {output.isClear ? 'Cleared' : 'Ready'}
          </span>
        </div>
      )}

      {/* Previous slide stays visible underneath during crossfade (no empty/black frame) */}
      {slideState.prev &&
        renderSlideLayer(
          slideState.prev,
          `prev-${slideState.currKey}`,
          slideState.curr ? 1 : slideState.entered ? 0 : 1,
          'translate3d(0, 0, 0) scale(1)',
          'z-10',
          slideState.curr ? 0 : reduced ? 0 : 200
        )}

      {/* Current slide fades/slides/zooms in on top */}
      {slideState.curr &&
        renderSlideLayer(
          slideState.curr,
          `curr-${slideState.currKey}`,
          slideState.entered ? 1 : 0,
          getEnterTransform(effectiveTransition, slideState.entered),
          'z-20',
          durationMs
        )}

      {/* Black / Blank (B) 200 ms fade overlay */}
      <div
        className="pointer-events-none absolute inset-0 z-30 bg-black"
        style={{
          opacity: output.isBlack ? 1 : 0,
          transition: blackFadeMs > 0 ? `opacity ${blackFadeMs}ms cubic-bezier(0.2, 0, 0, 1)` : 'none',
        }}
      />
    </div>
  );
};
