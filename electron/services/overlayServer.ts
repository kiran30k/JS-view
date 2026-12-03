import crypto from 'crypto';
import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { WebSocketServer, WebSocket } from 'ws';
import type { OutputState } from '../types/jsview';
import { logLine } from './logService';

const IMAGE_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.gif', '.bmp']);
const NON_LOCAL_PREFIX_RE = /^(?:#|linear-gradient|radial-gradient|conic-gradient|gradient|data:|https?:|blob:)/i;

function isValidPort(port: unknown): port is number {
  return typeof port === 'number' && Number.isInteger(port) && port >= 1024 && port <= 65535;
}

export class OverlayServer {
  private server: http.Server | null = null;
  private wss: WebSocketServer | null = null;
  private port: number;
  private latestState: OutputState | null = null;
  private bgTokens = new Map<string, string>();
  private bgPathToToken = new Map<string, string>();

  constructor(port = 3948) {
    this.port = port;
  }

  public start(port?: number): Promise<number> {
    const targetPort = port !== undefined ? port : this.port;
    if (!isValidPort(targetPort)) {
      return Promise.reject(new Error('Invalid port: must be an integer between 1024 and 65535.'));
    }
    this.port = targetPort;
    return new Promise((resolve, reject) => {
      if (this.server) {
        resolve(this.port);
        return;
      }

      const app = express();

      const distFonts = path.join(__dirname, '../../dist/assets/fonts');
      const publicFonts = path.join(__dirname, '../../public/assets/fonts');
      const fontsDir = fs.existsSync(distFonts) ? distFonts : fs.existsSync(publicFonts) ? publicFonts : null;
      if (fontsDir) {
        app.use('/assets/fonts', express.static(fontsDir));
      }

      // Serve transparent OBS browser overlay
      app.get('/overlay/obs', (_req, res) => {
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        res.send(this.getOverlayHtml());
      });

      app.get('/api/state', (_req, res) => {
        res.json(this.latestState || {});
      });

      app.get('/bg/:token', (req, res) => {
        const filePath = this.bgTokens.get(req.params.token);
        if (!filePath || !fs.existsSync(filePath)) {
          res.status(404).end();
          return;
        }
        res.sendFile(path.resolve(filePath));
      });

      const server = http.createServer(app);
      const wss = new WebSocketServer({ server, path: '/ws' });
      this.server = server;
      this.wss = wss;

      let settled = false;
      const handleError = (err: unknown) => {
        if (!settled) {
          settled = true;
          try {
            wss.close();
          } catch {
            // ignore
          }
          try {
            server.close();
          } catch {
            // ignore
          }
          if (this.server === server) this.server = null;
          if (this.wss === wss) this.wss = null;
          reject(err);
        } else {
          console.error('Overlay server error:', err);
          logLine('ERROR', 'overlayServer', 'Overlay server runtime error', err);
        }
      };

      wss.on('error', handleError);

      wss.on('connection', (ws: WebSocket) => {
        ws.on('error', (err) => {
          console.error('Overlay WebSocket client error:', err);
        });
        if (this.latestState) {
          ws.send(JSON.stringify(this.latestState));
        }
      });

      server.on('error', handleError);

      try {
        server.listen(this.port, '127.0.0.1', () => {
          if (settled) return;
          settled = true;
          resolve(this.port);
        });
      } catch (err) {
        handleError(err);
      }
    });
  }

  public async restart(newPort: number): Promise<number> {
    if (!isValidPort(newPort)) {
      throw new Error('Invalid port: must be an integer between 1024 and 65535.');
    }
    const prevPort = this.port;
    await this.stop();
    try {
      return await this.start(newPort);
    } catch (err) {
      if (isValidPort(prevPort)) {
        try {
          await this.start(prevPort);
        } catch {
          // ignore fallback error
        }
      }
      throw err;
    }
  }

  public stop(): Promise<void> {
    return new Promise((resolve) => {
      const wss = this.wss;
      this.wss = null;
      if (wss) {
        for (const client of wss.clients) {
          try {
            client.terminate();
          } catch {
            // ignore
          }
        }
        try {
          wss.close();
        } catch {
          // ignore
        }
      }

      const server = this.server;
      this.server = null;
      if (server) {
        try {
          if (typeof server.closeAllConnections === 'function') {
            server.closeAllConnections();
          }
          server.close(() => {
            resolve();
          });
        } catch {
          resolve();
        }
      } else {
        resolve();
      }
    });
  }

  private rewriteBgValue(val: string | undefined): string | undefined {
    if (!val || val === 'transparent' || NON_LOCAL_PREFIX_RE.test(val)) {
      return val;
    }
    const ext = path.extname(val).toLowerCase();
    if (!IMAGE_EXTENSIONS.has(ext)) {
      return 'transparent';
    }
    let token = this.bgPathToToken.get(val);
    if (!token) {
      token = crypto.randomBytes(16).toString('hex');
      this.bgPathToToken.set(val, token);
      this.bgTokens.set(token, val);
    }
    return `http://127.0.0.1:${this.port}/bg/${token}`;
  }

  private rewriteStateBackgrounds(state: OutputState): OutputState {
    if (!state.style) return state;
    const style = { ...state.style };
    if (style.backgroundValue !== undefined) {
      style.backgroundValue = this.rewriteBgValue(style.backgroundValue) ?? style.backgroundValue;
    }
    if (style.obsSeparateBg) {
      style.obsSeparateBg = {
        song: this.rewriteBgValue(style.obsSeparateBg.song),
        bible: this.rewriteBgValue(style.obsSeparateBg.bible),
        announcement: this.rewriteBgValue(style.obsSeparateBg.announcement),
      };
    }
    return { ...state, style };
  }

  public broadcast(state: OutputState): void {
    const rewritten = this.rewriteStateBackgrounds(state);
    this.latestState = rewritten;
    if (!this.wss) return;
    const payload = JSON.stringify(rewritten);
    for (const client of this.wss.clients) {
      if (client.readyState === WebSocket.OPEN) {
        client.send(payload);
      }
    }
  }

  public getPort(): number {
    return this.port;
  }

  public getClientCount(): number {
    return this.wss ? this.wss.clients.size : 0;
  }

  private getOverlayHtml(): string {
    return `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>JS VIEW — OBS Transparent Overlay</title>
  <link rel="stylesheet" href="/assets/fonts/fonts.css" />
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    html, body {
      width: 100vw;
      height: 100vh;
      background: transparent !important;
      overflow: hidden;
      font-family: 'Inter', 'Noto Sans Telugu', 'Nirmala UI', 'Mangal', sans-serif;
    }
    #stage {
      width: 100%;
      height: 100%;
      display: flex;
      padding: 36px 64px;
    }
    #card {
      width: 100%;
      max-width: 1400px;
      margin: 0 auto;
      padding: 24px 36px;
      border-radius: 14px;
      opacity: 0;
      transform: translate3d(0, 14px, 0);
      will-change: transform, opacity;
    }
    @media (prefers-reduced-motion: reduce) {
      #card {
        transition: none !important;
        transform: none !important;
      }
    }
    #title {
      font-size: 0.55em;
      font-weight: 700;
      letter-spacing: 0.04em;
      margin-bottom: 8px;
      text-transform: uppercase;
    }
    #body {
      white-space: pre-wrap;
      word-break: break-word;
    }
    #reference {
      margin-top: 12px;
      font-size: 0.52em;
      font-weight: 600;
      opacity: 0.92;
    }
  </style>
</head>
<body>
  <div id="bg-layer" style="position:fixed;inset:0;z-index:0;display:none;"></div>
  <div id="bg-scrim" style="position:fixed;inset:0;z-index:0;display:none;"></div>
  <div id="stage" style="position:relative;z-index:1;">
    <div id="card" style="display:none;">
      <div id="title"></div>
      <div id="body"></div>
      <div id="reference"></div>
    </div>
  </div>
  <script>
    const bgLayer = document.getElementById('bg-layer');
    const bgScrim = document.getElementById('bg-scrim');
    const stage = document.getElementById('stage');
    const card = document.getElementById('card');
    const titleEl = document.getElementById('title');
    const bodyEl = document.getElementById('body');
    const refEl = document.getElementById('reference');

    function applyBgCss(el, val) {
      el.style.background = '';
      el.style.backgroundColor = '';
      el.style.backgroundImage = '';
      if (!val || val === 'transparent') return;
      if (val.startsWith('#')) el.style.backgroundColor = val;
      else if (val.startsWith('linear-gradient') || val.startsWith('radial-gradient')) el.style.background = val;
      else {
        var safeUrl = encodeURI(val).replace(/["'()\\\\]/g, function(c) { return '\\\\' + c; });
        el.style.backgroundImage = 'url("' + safeUrl + '")';
        el.style.backgroundSize = 'cover';
        el.style.backgroundPosition = 'center';
      }
    }

    let hideTimer = null;
    let enterRaf = null;
    let lastSlideKey = '';
    const reducedMedia = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    function getAnimConfig(state) {
      const a = (state && state.animations) || {};
      const reduced = reducedMedia || Boolean(a.reduceAnimations) || a.overlayAnimationsEnabled === false || a.projectorTransition === 'none';
      const inMs = reduced ? 0 : Math.min(800, Math.max(100, Number(a.transitionDurationMs || 350)));
      const outMs = reduced ? 0 : 250;
      const type = reduced ? 'none' : (a.projectorTransition || 'slide-up');
      return { reduced, inMs, outMs, type };
    }

    function getHiddenTransform(type) {
      if (type === 'zoom-in') return 'translate3d(0, 0, 0) scale(1.03)';
      if (type === 'fade' || type === 'none') return 'translate3d(0, 0, 0) scale(1)';
      return 'translate3d(0, 14px, 0) scale(1)';
    }

    function render(state) {
      const cfg = getAnimConfig(state);
      if (!state || !state.isLive || state.isClear || state.isBlack || !state.currentSlide) {
        if (enterRaf) { cancelAnimationFrame(enterRaf); enterRaf = null; }
        lastSlideKey = '';
        bgLayer.style.display = 'none';
        bgScrim.style.display = 'none';
        document.body.style.background = (state && state.isBlack) ? '#000000' : 'transparent';
        if (card.style.display !== 'none') {
          if (cfg.outMs === 0) {
            card.style.transition = 'none';
            card.style.opacity = '0';
            card.style.display = 'none';
          } else {
            card.style.transition = 'opacity ' + cfg.outMs + 'ms cubic-bezier(0.4, 0, 1, 1)';
            card.style.opacity = '0';
            if (hideTimer) clearTimeout(hideTimer);
            hideTimer = setTimeout(() => {
              card.style.display = 'none';
              hideTimer = null;
            }, cfg.outMs);
          }
        }
        return;
      }

      if (hideTimer) { clearTimeout(hideTimer); hideTimer = null; }
      if (enterRaf) { cancelAnimationFrame(enterRaf); enterRaf = null; }
      document.body.style.background = 'transparent';
      const s = state.style || {};
      const slide = state.currentSlide;
      const slideKey = (slide.id || '') + '::' + (slide.title || '') + '::' + (slide.body || '');
      const isNewSlide = slideKey !== lastSlideKey || card.style.display === 'none';
      lastSlideKey = slideKey;
      const useBg = s.obsBgMode === 'background';
      const sep = s.obsSeparateBg || {};
      const activeBg = (slide.sourceType === 'song' && sep.song) || (slide.sourceType === 'bible' && sep.bible) || (slide.sourceType === 'announcement' && sep.announcement) || s.backgroundValue;

      if (useBg && activeBg && activeBg !== 'transparent') {
        bgLayer.style.display = 'block';
        applyBgCss(bgLayer, activeBg);
        bgLayer.style.filter = 'brightness(' + (s.obsBrightness ?? 100) + '%) blur(' + (s.obsBlur ?? 0) + 'px)';
        bgLayer.style.opacity = String((s.obsOpacity ?? 85) / 100);
        bgScrim.style.display = 'block';
        bgScrim.style.backgroundColor = 'rgba(0,0,0,' + ((s.obsOverlayDarkness ?? 35) / 100) + ')';
      } else {
        bgLayer.style.display = 'none';
        bgScrim.style.display = 'none';
      }

      const pos = slide.lowerThird ? 'lower-third' : (s.obsPosition || 'lower-third');
      stage.style.alignItems = pos === 'top' ? 'flex-start' : pos === 'center' ? 'center' : 'flex-end';

      card.style.display = 'block';
      card.style.maxWidth = (s.obsMaxWidth || 1100) + 'px';
      card.style.background = useBg ? 'transparent' : (s.obsBoxBg || 'rgba(11, 15, 23, 0.78)');
      card.style.backdropFilter = useBg ? 'none' : 'blur(8px)';
      card.style.color = s.textColor || '#FFFFFF';
      card.style.fontFamily = s.fontFamily || "'Inter', 'Noto Sans Telugu', sans-serif";
      card.style.fontSize = (s.fontSize || 38) + 'px';
      card.style.textAlign = s.textAlign || 'center';
      card.style.lineHeight = String(s.lineSpacing || 1.4);
      card.style.textShadow = s.textShadow ? '0 2px 10px rgba(0,0,0,0.85)' : 'none';
      card.style.webkitTextStroke = s.obsTextOutline ? '0.6px rgba(0,0,0,0.85)' : '';

      titleEl.style.color = s.accentColor || '#D4A853';
      titleEl.style.display = slide.subtitle ? 'block' : 'none';
      titleEl.textContent = slide.subtitle || '';

      bodyEl.textContent = slide.body || slide.title || '';

      if (s.showReference !== false && slide.reference) {
        refEl.style.display = 'block';
        refEl.style.color = s.accentColor || '#D4A853';
        refEl.textContent = slide.reference;
      } else {
        refEl.style.display = 'none';
      }

      if (isNewSlide) {
        if (cfg.inMs === 0) {
          card.style.transition = 'none';
          card.style.opacity = '1';
          card.style.transform = 'translate3d(0, 0, 0) scale(1)';
        } else {
          card.style.transition = 'none';
          card.style.opacity = '0';
          card.style.transform = getHiddenTransform(cfg.type);
          enterRaf = requestAnimationFrame(() => {
            enterRaf = requestAnimationFrame(() => {
              card.style.transition =
                'opacity ' + cfg.inMs + 'ms cubic-bezier(0.16, 1, 0.3, 1), transform ' + cfg.inMs + 'ms cubic-bezier(0.16, 1, 0.3, 1)';
              card.style.opacity = '1';
              card.style.transform = 'translate3d(0, 0, 0) scale(1)';
            });
          });
        }
      }
    }

    function connect() {
      const ws = new WebSocket('ws://' + location.host + '/ws');
      ws.onmessage = (ev) => {
        try { render(JSON.parse(ev.data)); } catch {}
      };
      ws.onclose = () => setTimeout(connect, 1500);
    }
    connect();
  </script>
</body>
</html>`;
  }
}
