/// <reference types="vite/client" />
import type { JsViewApi } from '../electron/preload';

declare global {
  interface Window {
    jsview: JsViewApi;
  }
}
