const assert = require('assert');
const { spawn, execSync } = require('child_process');
const fs = require('fs');
const http = require('http');
const net = require('net');
const os = require('os');
const path = require('path');
const vm = require('vm');
const { WebSocket } = require('ws');
const { OverlayServer } = require('../dist-electron/services/overlayServer');

function getFreePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.listen(0, '127.0.0.1', () => {
      const p = s.address().port;
      s.close(() => resolve(p));
    });
    s.on('error', reject);
  });
}

function getJson(url) {
  return new Promise((resolve, reject) => {
    http
      .get(url, (res) => {
        let data = '';
        res.on('data', (c) => (data += c));
        res.on('end', () => resolve({ status: res.statusCode, body: data }));
      })
      .on('error', reject);
  });
}

function findBrowserExecutable() {
  const candidates = [
    path.join(process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'Microsoft\\Edge\\Application\\msedge.exe'),
    path.join(process.env.ProgramFiles || 'C:\\Program Files', 'Microsoft\\Edge\\Application\\msedge.exe'),
    path.join(process.env.ProgramFiles || 'C:\\Program Files', 'Google\\Chrome\\Application\\chrome.exe'),
    path.join(process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'Google\\Chrome\\Application\\chrome.exe'),
    path.join(process.env.LOCALAPPDATA || '', 'Google\\Chrome\\Application\\chrome.exe'),
  ];
  for (const c of candidates) {
    if (c && fs.existsSync(c)) return c;
  }

  // Check Playwright Chromium cache
  const pwDir = path.join(process.env.LOCALAPPDATA || '', 'ms-playwright');
  if (fs.existsSync(pwDir)) {
    for (const entry of fs.readdirSync(pwDir)) {
      if (entry.startsWith('chromium-')) {
        for (const sub of ['chrome-win\\chrome.exe', 'chrome-win64\\chrome.exe']) {
          const p = path.join(pwDir, entry, sub);
          if (fs.existsSync(p)) return p;
        }
      }
    }
  }
  return null;
}

async function testOverlayHtmlScriptSyntax() {
  const srv = new OverlayServer(3948);
  const html = srv.getOverlayHtml();
  const m = html.match(/<script>([\s\S]*?)<\/script>/);
  assert.ok(m && m[1], 'Expected inline <script> in overlay HTML');
  new vm.Script(m[1]);
}

async function testOverlayWithHeadlessBrowser() {
  const browserPath = findBrowserExecutable();
  if (!browserPath) {
    if (process.env.JSVIEW_SKIP_BROWSER_TESTS === '1') {
      console.log('Skipping headless browser overlay test (JSVIEW_SKIP_BROWSER_TESTS=1)');
      return;
    }
    throw new Error(
      'No headless browser found (tried Edge, Chrome, Playwright Chromium). Install Edge/Chrome or set JSVIEW_SKIP_BROWSER_TESTS=1 to opt out.'
    );
  }

  const port = await getFreePort();
  const cdpPort = await getFreePort();
  const server = new OverlayServer(port);
  await server.start(port);
  const ud = fs.mkdtempSync(path.join(os.tmpdir(), 'jsview-edge-tr-'));
  const proc = spawn(
    browserPath,
    [
      '--headless=new',
      `--remote-debugging-port=${cdpPort}`,
      `--user-data-dir=${ud}`,
      '--window-size=1280,720',
      `http://127.0.0.1:${port}/overlay/obs?status=0`,
    ],
    { stdio: 'ignore' }
  );
  let ws = null;

  try {
    const makeState = (body, reduce = false) => ({
      outputId: 'obs',
      isLive: true,
      isBlack: false,
      isClear: false,
      animations: {
        reduceAnimations: reduce,
        projectorTransition: 'slide-up',
        transitionDurationMs: 350,
        overlayAnimationsEnabled: true,
      },
      currentSlide: {
        id: `tr-${Date.now()}-${Math.random()}`,
        sourceType: 'song',
        title: 'T',
        body,
        lowerThird: true,
      },
      style: {
        fontFamily: 'Inter, Noto Sans Telugu, sans-serif',
        fontSize: 38,
        textColor: '#FFFFFF',
        accentColor: '#D4A853',
        backgroundColor: 'transparent',
        backgroundType: 'transparent',
        backgroundValue: 'transparent',
        textAlign: 'center',
        verticalAlign: 'bottom',
        lineSpacing: 1.4,
        showReference: true,
        textShadow: true,
        obsPosition: 'lower-third',
        obsBoxBg: 'rgba(11, 15, 23, 0.78)',
      },
    });

    server.broadcast(makeState('Before Reconnect'));

    let target = null;
    for (let i = 0; i < 40; i++) {
      try {
        const res = await getJson(`http://127.0.0.1:${cdpPort}/json`);
        const list = JSON.parse(res.body);
        target = list.find((t) => t.type === 'page' && t.url && t.url.includes('/overlay/obs'));
        if (target && target.webSocketDebuggerUrl) break;
      } catch {
        // wait
      }
      await new Promise((r) => setTimeout(r, 250));
    }
    assert.ok(target, 'Overlay CDP target not found');
    ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((res, rej) => {
      ws.on('open', res);
      ws.on('error', rej);
    });

    const pageErrors = [];
    const consoleErrors = [];

    let msgId = 0;
    function send(method, params = {}) {
      return new Promise((resolve, reject) => {
        const id = ++msgId;
        const onMsg = (raw) => {
          const msg = JSON.parse(raw.toString());
          if (msg.id === id) {
            ws.off('message', onMsg);
            if (msg.error) reject(new Error(msg.error.message));
            else resolve(msg.result);
          }
        };
        ws.on('message', onMsg);
        ws.send(JSON.stringify({ id, method, params }));
      });
    }

    ws.on('message', (raw) => {
      const msg = JSON.parse(raw.toString());
      if (msg.method === 'Runtime.exceptionThrown') {
        pageErrors.push(JSON.stringify(msg.params.exceptionDetails));
      } else if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
        consoleErrors.push(JSON.stringify(msg.params.args));
      } else if (msg.method === 'Log.entryAdded' && msg.params.entry?.level === 'error') {
        const u = msg.params.entry.url || '';
        if (!u.endsWith('/favicon.ico')) {
          consoleErrors.push(`${msg.params.entry.text} (${u})`);
        }
      }
    });

    await send('Runtime.enable');
    await send('Log.enable');

    async function evalJs(expression) {
      const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails));
      return r.result ? r.result.value : undefined;
    }

    let before = null;
    for (let i = 0; i < 20; i++) {
      await new Promise((r) => setTimeout(r, 250));
      before = await evalJs(`(() => {
        const card = document.getElementById('card');
        const body = document.getElementById('body');
        const status = document.getElementById('status');
        return {
          display: card ? card.style.display : null,
          opacity: card ? getComputedStyle(card).opacity : null,
          text: body ? body.textContent : null,
          statusVisible: status ? getComputedStyle(status).display !== 'none' : false,
        };
      })()`);
      if (before.text === 'Before Reconnect' && before.opacity === '1') break;
    }
    assert.strictEqual(before.display, 'block');
    assert.strictEqual(before.opacity, '1');
    assert.strictEqual(before.text, 'Before Reconnect');
    assert.strictEqual(before.statusVisible, false);

    // Ensure initial fonts finish loading before stopping server for reconnect test
    await evalJs('document.fonts.ready');

    // Stop and restart OverlayServer; verify automatic WS reconnect & clean replay
    await server.stop();
    await new Promise((r) => setTimeout(r, 300));
    await server.start(port);
    server.broadcast(makeState('After Reconnect'));

    let after = null;
    for (let i = 0; i < 25; i++) {
      await new Promise((r) => setTimeout(r, 250));
      after = await evalJs(`(() => {
        const card = document.getElementById('card');
        const body = document.getElementById('body');
        return {
          display: card.style.display,
          opacity: getComputedStyle(card).opacity,
          text: body.textContent,
        };
      })()`);
      if (after.text === 'After Reconnect' && after.opacity === '1') break;
    }
    assert.strictEqual(after.display, 'block');
    assert.strictEqual(after.opacity, '1');
    assert.strictEqual(after.text, 'After Reconnect');

    // Reduce animations -> 0s transition
    server.broadcast(makeState('Reduced Overlay', true));
    await new Promise((r) => setTimeout(r, 200));
    const reducedOv = await evalJs(`(() => {
      const card = document.getElementById('card');
      const cs = getComputedStyle(card);
      return {
        text: document.getElementById('body').textContent,
        opacity: cs.opacity,
        transitionDuration: cs.transitionDuration,
      };
    })()`);
    assert.strictEqual(reducedOv.text, 'Reduced Overlay');
    assert.strictEqual(reducedOv.opacity, '1');
    assert.ok(reducedOv.transitionDuration === '0s' || parseFloat(reducedOv.transitionDuration) <= 0.001);

    assert.deepStrictEqual(pageErrors, [], `Uncaught page errors: ${pageErrors.join('; ')}`);
    assert.deepStrictEqual(consoleErrors, [], `Console errors: ${consoleErrors.join('; ')}`);
  } finally {
    if (ws) ws.close();
    try {
      execSync(`taskkill /PID ${proc.pid} /T /F`, { stdio: 'ignore' });
    } catch {
      // ignore
    }
    await server.stop();
    await new Promise((r) => setTimeout(r, 400));
    fs.rmSync(ud, { recursive: true, force: true });
  }
}

(async () => {
  await testOverlayHtmlScriptSyntax();
  await testOverlayWithHeadlessBrowser();
  console.log('Transition & overlay reconnect tests PASSED');
})();
