/// <reference types="vite/client" />
import type { JsViewApi } from '../electron/preload';

declare global {
  const __APP_VERSION__: string;
  const __BUILD_DATE__: string;
  interface Window {
    jsview: JsViewApi;
  }
}
