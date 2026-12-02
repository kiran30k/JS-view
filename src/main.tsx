import React from 'react';
import ReactDOM from 'react-dom/client';
import { initWebFallbackIfNeeded } from './utils/webFallback';
import App from './App';
import './index.css';

initWebFallbackIfNeeded();

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
