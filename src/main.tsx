import React from 'react';
import ReactDOM from 'react-dom/client';
import { initWebFallbackIfNeeded } from './utils/webFallback';
import App from './App';
import './index.css';

initWebFallbackIfNeeded();

window.addEventListener('error', (event) => {
  window.jsview?.logRendererError?.({
    source: 'renderer:error',
    message: event.message || 'Unhandled window error',
    detail: event.error?.stack || `${event.filename}:${event.lineno}`,
  });
});

window.addEventListener('unhandledrejection', (event) => {
  const reason = event.reason;
  window.jsview?.logRendererError?.({
    source: 'renderer:unhandledrejection',
    message: reason instanceof Error ? reason.message : String(reason),
    detail: reason instanceof Error ? reason.stack : undefined,
  });
});

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
