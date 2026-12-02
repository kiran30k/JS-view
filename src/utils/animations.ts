import type { AnimationSettings } from '../types/jsview';

export const ANIMATION_TOKENS = {
  durations: {
    fast: 150,
    page: 200,
    base: 250,
    slow: 350,
  },
  easings: {
    standard: 'cubic-bezier(0.2, 0, 0, 1)',
    decelerate: 'cubic-bezier(0.16, 1, 0.3, 1)',
    accelerate: 'cubic-bezier(0.4, 0, 1, 1)',
  },
} as const;

export const DEFAULT_ANIMATION_SETTINGS: AnimationSettings = {
  reduceAnimations: false,
  projectorTransition: 'fade',
  transitionDurationMs: 300,
  overlayAnimationsEnabled: true,
};

export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function applyReduceAnimations(enabled: boolean): void {
  if (typeof document === 'undefined') return;
  if (enabled) {
    document.documentElement.setAttribute('data-reduce-animations', 'true');
  } else {
    document.documentElement.removeAttribute('data-reduce-animations');
  }
}

export function resolveAnimationSettings(partial?: Partial<AnimationSettings> | null): AnimationSettings {
  return {
    reduceAnimations: Boolean(partial?.reduceAnimations ?? DEFAULT_ANIMATION_SETTINGS.reduceAnimations),
    projectorTransition: partial?.projectorTransition || DEFAULT_ANIMATION_SETTINGS.projectorTransition,
    transitionDurationMs: Math.min(
      800,
      Math.max(100, Number(partial?.transitionDurationMs ?? DEFAULT_ANIMATION_SETTINGS.transitionDurationMs))
    ),
    overlayAnimationsEnabled:
      partial?.overlayAnimationsEnabled ?? DEFAULT_ANIMATION_SETTINGS.overlayAnimationsEnabled,
  };
}
