import React from 'react';
import type { OutputState, SlideContent } from '../types/jsview';

interface SlideRendererProps {
  output: OutputState;
  slideOverride?: SlideContent | null;
  compact?: boolean;
}

function toMediaUrl(src: string): string {
  if (!src) return '';
  if (src.startsWith('blob:') || src.startsWith('data:') || src.startsWith('http://') || src.startsWith('https://')) {
    return src;
  }
  return `file://${src.replace(/\\/g, '/')}`;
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

export const SlideRenderer: React.FC<SlideRendererProps> = ({ output, slideOverride, compact = false }) => {
  const slide = slideOverride !== undefined ? slideOverride : output.currentSlide;
  const style = output.style;
  const isObs = output.id === 'obs';

  if (output.isBlack) {
    return <div className="w-full h-full bg-black" />;
  }

  // Determine OBS background mode (Mode 1 = Transparent Overlay, Mode 2 = Background Image)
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

  if (output.isClear || !slide) {
    return (
      <div
        className={`w-full h-full flex items-center justify-center relative overflow-hidden ${
          isObs && !obsUseBg ? (compact ? 'checkerboard-bg' : 'bg-transparent') : ''
        }`}
        style={!isObs ? resolveBackgroundCss(style.backgroundValue, style.backgroundType) : undefined}
      >
        {obsUseBg && activeBgVal && activeBgVal !== 'transparent' && (
          <div
            className="absolute inset-0"
            style={{
              ...resolveBackgroundCss(activeBgVal, style.backgroundType),
              filter: `brightness(${style.obsBrightness ?? 100}%) blur(${style.obsBlur ?? 0}px)`,
              opacity: (style.obsOpacity ?? 85) / 100,
            }}
          />
        )}
        {compact && (
          <span className="relative z-10 text-[10px] uppercase tracking-widest text-slate-400 font-medium">
            {output.isClear ? 'Cleared' : 'Ready'}
          </span>
        )}
      </div>
    );
  }

  const scaledFontSize = compact ? Math.max(10, Math.round(style.fontSize * 0.24)) : style.fontSize;
  const pos = slide.lowerThird ? 'lower-third' : style.obsPosition;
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

  return (
    <div
      className={`relative w-full h-full flex overflow-hidden ${
        isObs && !obsUseBg ? (compact ? 'checkerboard-bg' : 'bg-transparent') : ''
      }`}
      style={{
        ...(!isObs ? resolveBackgroundCss(style.backgroundValue, style.backgroundType) : {}),
        alignItems,
        justifyContent: 'center',
        padding: compact ? '10px' : '48px 72px',
      }}
    >
      {/* OBS Mode 2: Background Image / Gradient with Brightness, Opacity, Blur & Overlay Darkness */}
      {obsUseBg && activeBgVal && activeBgVal !== 'transparent' && (
        <>
          <div
            className="absolute inset-0 z-0 animate-jsview-aurora"
            style={{
              ...resolveBackgroundCss(activeBgVal, style.backgroundType),
              filter: `brightness(${style.obsBrightness ?? 100}%) blur(${style.obsBlur ?? 0}px)`,
              opacity: (style.obsOpacity ?? 85) / 100,
              transform: (style.obsBlur ?? 0) > 0 ? 'scale(1.06)' : undefined,
            }}
          />
          <div
            className="absolute inset-0 z-0"
            style={{ backgroundColor: `rgba(0, 0, 0, ${(style.obsOverlayDarkness ?? 35) / 100})` }}
          />
        </>
      )}

      {/* Subtle Ambient Floating Particles on Non-Transparent Presentation Backgrounds */}
      {(!isObs || obsUseBg) && !compact && (
        <div className="pointer-events-none absolute inset-0 z-0 overflow-hidden">
          <div className="absolute top-[20%] left-[12%] w-3 h-3 rounded-full bg-amber-300/25 blur-[2px] animate-jsview-float-1" />
          <div className="absolute top-[70%] left-[25%] w-2.5 h-2.5 rounded-full bg-white/20 blur-[2px] animate-jsview-float-2" />
          <div className="absolute top-[30%] right-[16%] w-3 h-3 rounded-full bg-amber-200/20 blur-[2px] animate-jsview-float-3" />
        </div>
      )}

      {!isObs && style.backgroundType === 'video' && style.backgroundValue && (
        <video
          src={toMediaUrl(style.backgroundValue)}
          autoPlay
          loop
          muted
          className="absolute inset-0 w-full h-full object-cover z-0"
        />
      )}

      {slide.mediaPath && slide.mediaType === 'image' && (
        <img
          src={toMediaUrl(slide.mediaPath)}
          alt={slide.title}
          className="absolute inset-0 w-full h-full object-contain z-0"
        />
      )}

      {slide.mediaPath && slide.mediaType === 'video' && (
        <video
          src={toMediaUrl(slide.mediaPath)}
          autoPlay
          loop
          controls={!compact}
          className="absolute inset-0 w-full h-full object-contain z-0"
        />
      )}

      <div
        key={slide.id}
        className="relative z-10 w-full rounded-xl transition-all animate-jsview-slide-in"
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
        {slide.subtitle && (
          <div
            className="font-semibold uppercase tracking-wider mb-1"
            style={{
              color: style.accentColor,
              fontSize: `${Math.max(8, Math.round(scaledFontSize * 0.48))}px`,
            }}
          >
            {slide.subtitle}
          </div>
        )}
        <div className="whitespace-pre-wrap break-words font-telugu">
          {slide.body || slide.title}
        </div>
        {style.showReference && slide.reference && (
          <div
            className="mt-2 font-semibold"
            style={{
              color: style.accentColor,
              fontSize: `${Math.max(8, Math.round(scaledFontSize * 0.5))}px`,
            }}
          >
            {slide.reference}
          </div>
        )}
      </div>
    </div>
  );
};
