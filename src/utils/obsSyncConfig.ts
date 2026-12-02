const DEFAULT_DESKTOP_SYNC_URL = 'https://js-view.vercel.app/api/obs-sync';
const DEFAULT_WEB_SYNC_URL = '/api/obs-sync';

export function isWebRuntime(): boolean {
  if (typeof window === 'undefined') return false;
  return window.location.protocol.startsWith('http') && !window.location.hostname.includes('127.0.0.1');
}

export function getDefaultObsSyncUrl(): string {
  return isWebRuntime() ? DEFAULT_WEB_SYNC_URL : DEFAULT_DESKTOP_SYNC_URL;
}

export function getObsSyncUrl(overrideFromQuery?: string): string {
  if (overrideFromQuery && overrideFromQuery.trim()) {
    return overrideFromQuery.trim().replace(/\/+$/, '');
  }
  try {
    const raw = localStorage.getItem('jsview:obsSyncUrl');
    if (raw) {
      const parsed = JSON.parse(raw) as string;
      if (parsed && parsed.trim()) {
        return parsed.trim().replace(/\/+$/, '');
      }
    }
  } catch {
    // ignore invalid localStorage
  }
  return getDefaultObsSyncUrl();
}
