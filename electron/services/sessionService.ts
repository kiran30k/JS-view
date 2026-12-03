import { logLine } from './logService';
import type { SessionSnapshot } from '../types/jsview';

export function parseLastSessionValue(raw: string | undefined): SessionSnapshot | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as SessionSnapshot;
    if (!parsed || typeof parsed !== 'object' || !parsed.outputs || typeof parsed.outputs !== 'object') {
      logLine('WARN', 'session', 'Ignoring invalid last_session shape in app_settings');
      return null;
    }
    return parsed;
  } catch (err) {
    logLine('WARN', 'session', 'Ignoring corrupt last_session JSON in app_settings', err);
    return null;
  }
}
