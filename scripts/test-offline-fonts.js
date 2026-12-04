const assert = require('assert');
const { spawn, execSync } = require('child_process');
const fs = require('fs');
const http = require('http');
const net = require('net');
const os = require('os');
const path = require('path');
const zlib = require('zlib');
const { WebSocket } = require('ws');
const { OverlayServer } = require('../dist-electron/services/overlayServer');

function getWoff2CoveredCodepoints(woff2Path) {
  const buf = fs.readFileSync(woff2Path);
  assert.strictEqual(buf.toString('ascii', 0, 4), 'wOF2', `Invalid WOFF2 signature: ${woff2Path}`);
  function readU128(b, o) {
    let res = 0;
    for (let i = 0; i < 5; i++) {
      const byte = b[o.pos++];
      res = (res << 7) | (byte & 0x7f);
      if ((byte & 0x80) === 0) return res;
    }
    throw new Error('Invalid UIntBase128 in WOFF2');
  }
  const knownTags = [
    'cmap', 'head', 'hhea', 'hmtx', 'maxp', 'name', 'OS/2', 'post', 'cvt ', 'fpgm', 'glyf', 'loca', 'prep',
    'CFF ', 'VORG', 'EBDT', 'EBLC', 'gasp', 'hdmx', 'kern', 'LTSH', 'PCLT', 'VDMX', 'vhea', 'vmtx', 'BASE',
    'GDEF', 'GPOS', 'GSUB', 'EBSC', 'JSTF', 'MATH', 'CBDT', 'CBLC', 'COLR', 'CPAL', 'SVG ', 'sbix', 'acnt',
    'avar', 'bdat', 'bloc', 'bsln', 'cvar', 'fdsc', 'feat', 'fmtx', 'fvar', 'gvar', 'hsty', 'just', 'lcar',
    'mort', 'morx', 'opbd', 'prop', 'trak', 'Zapf', 'Silf', 'Glat', 'Gloc', 'Feat', 'Sill',
  ];
  const numTables = buf.readUInt16BE(12);
  const o = { pos: 48 };
  const tables = [];
  let streamOff = 0;
  for (let i = 0; i < numTables; i++) {
    const flags = buf[o.pos++];
    const tagIdx = flags & 0x3f;
    const tag = tagIdx === 63 ? buf.toString('ascii', o.pos, (o.pos += 4)) : knownTags[tagIdx];
    const origLen = readU128(buf, o);
    const transformVer = (flags >> 6) & 3;
    let compLen = origLen;
    if ((tag === 'glyf' || tag === 'loca') ? transformVer !== 3 : transformVer !== 0) {
      compLen = readU128(buf, o);
    }
    tables.push({ tag, origLen, compLen, streamOff });
    streamOff += compLen;
  }
  const compStream = buf.subarray(o.pos, o.pos + buf.readUInt32BE(20));
  const decomp = zlib.brotliDecompressSync(compStream);
  const cmapT = tables.find((t) => t.tag === 'cmap');
  assert(cmapT, `No cmap table in ${woff2Path}`);
  const cmap = decomp.subarray(cmapT.streamOff, cmapT.streamOff + cmapT.compLen);
  const numSub = cmap.readUInt16BE(2);
  const covered = new Set();
  for (let i = 0; i < numSub; i++) {
    const subOff = cmap.readUInt32BE(4 + i * 8 + 4);
    const fmt = cmap.readUInt16BE(subOff);
    if (fmt === 4) {
      const segCount = cmap.readUInt16BE(subOff + 6) / 2;
      for (let s = 0; s < segCount; s++) {
        const end = cmap.readUInt16BE(subOff + 14 + s * 2);
        const start = cmap.readUInt16BE(subOff + 14 + segCount * 2 + 2 + s * 2);
        if (start === 0xffff) continue;
        for (let cp = start; cp <= end; cp++) covered.add(cp);
      }
    } else if (fmt === 12) {
      const nGroups = cmap.readUInt32BE(subOff + 12);
      for (let g = 0; g < nGroups; g++) {
        const start = cmap.readUInt32BE(subOff + 16 + g * 12);
        const end = cmap.readUInt32BE(subOff + 16 + g * 12 + 4);
        for (let cp = start; cp <= end; cp++) covered.add(cp);
      }
    }
  }
  return covered;
}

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

function getHttp(url) {
  return new Promise((resolve, reject) => {
    http
      .get(url, (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => resolve({ status: res.statusCode, body: Buffer.concat(chunks) }));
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
  return null;
}

class CdpClient {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.nextId = 1;
    this.pending = new Map();
    this.events = [];
    this.ready = new Promise((resolve, reject) => {
      this.ws.on('open', resolve);
      this.ws.on('error', reject);
    });
    this.ws.on('message', (raw) => {
      const msg = JSON.parse(raw.toString());
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message));
        else resolve(msg.result);
      } else if (msg.method) {
        this.events.push(msg);
      }
    });
  }
  async send(method, params = {}) {
    await this.ready;
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  close() {
    this.ws.close();
  }
}

(async () => {
  // 1. Check built dist/index.html & bundled font files
  const distHtmlPath = path.join(__dirname, '../dist/index.html');
  assert(fs.existsSync(distHtmlPath), 'dist/index.html must exist (run vite build first)');
  const distHtml = fs.readFileSync(distHtmlPath, 'utf-8');
  assert(!distHtml.includes('fonts.googleapis.com'), 'dist/index.html must not reference fonts.googleapis.com');
  assert(!distHtml.includes('fonts.gstatic.com'), 'dist/index.html must not reference fonts.gstatic.com');
  assert(distHtml.includes('./assets/fonts/fonts.css'), 'dist/index.html must reference relative ./assets/fonts/fonts.css');
  assert(!/["']\/assets\//.test(distHtml), 'dist/index.html must not use absolute /assets/ web base');

  const expectedFonts = [
    'fonts.css',
    'inter-latin-400.woff2',
    'inter-latin-500.woff2',
    'inter-latin-600.woff2',
    'inter-latin-700.woff2',
    'noto-sans-telugu-telugu-400.woff2',
    'noto-sans-telugu-telugu-500.woff2',
    'noto-sans-telugu-telugu-600.woff2',
    'noto-sans-telugu-telugu-700.woff2',
    'OFL-Inter.txt',
    'OFL-Noto-Sans-Telugu.txt',
  ];
  for (const f of expectedFonts) {
    const p = path.join(__dirname, '../dist/assets/fonts', f);
    assert(fs.existsSync(p), `Missing bundled font asset in dist: ${f}`);
    assert(fs.statSync(p).size > 0, `Empty font asset in dist: ${f}`);
  }

  // 1b. Verify Noto Sans Telugu WOFF2 glyph coverage across U+0C00-0C7F and Telugu Bible (te_ov.json)
  const teJson = JSON.parse(fs.readFileSync(path.join(__dirname, '../assets/bibles/te_ov.json'), 'utf8'));
  const bibleTeluguCps = new Set();
  const walkBible = (v) => {
    if (typeof v === 'string') {
      for (const ch of v) {
        const cp = ch.codePointAt(0);
        if ((cp >= 0x0c00 && cp <= 0x0c7f) || cp === 0x200c || cp === 0x200d) {
          bibleTeluguCps.add(cp);
        }
      }
    } else if (Array.isArray(v)) v.forEach(walkBible);
    else if (v && typeof v === 'object') Object.values(v).forEach(walkBible);
  };
  walkBible(teJson);

  for (const w of [400, 500, 600, 700]) {
    const fontPath = path.join(__dirname, `../dist/assets/fonts/noto-sans-telugu-telugu-${w}.woff2`);
    const covered = getWoff2CoveredCodepoints(fontPath);
    let blockCount = 0;
    for (let cp = 0x0c00; cp <= 0x0c7f; cp++) {
      if (covered.has(cp)) blockCount += 1;
    }
    assert.strictEqual(blockCount, 100, `Expected 100 Telugu block codepoints in weight ${w}, got ${blockCount}`);
    for (const cp of bibleTeluguCps) {
      assert(
        covered.has(cp),
        `Noto Sans Telugu weight ${w} missing Telugu Bible codepoint U+${cp.toString(16).toUpperCase()}`
      );
    }
  }

  // 2. Check OverlayServer serves local fonts and has zero Google Fonts links
  const port = await getFreePort();
  const overlay = new OverlayServer(port);
  await overlay.start(port);

  const browserExe = findBrowserExecutable();
  assert(browserExe, 'Headless Edge/Chrome executable is required for test-offline-fonts.js');
  const cdpPort = await getFreePort();
  const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jsview-offline-fonts-'));
  const proc = spawn(
    browserExe,
    [
      '--headless=new',
      '--disable-gpu',
      `--remote-debugging-port=${cdpPort}`,
      `--user-data-dir=${profileDir}`,
      '--no-first-run',
      '--no-default-browser-check',
      'about:blank',
    ],
    { stdio: 'ignore' }
  );

  let cdp = null;
  try {
    const cssRes = await getHttp(`http://127.0.0.1:${port}/assets/fonts/fonts.css`);
    assert.strictEqual(cssRes.status, 200, 'OverlayServer should serve /assets/fonts/fonts.css');
    const woffRes = await getHttp(`http://127.0.0.1:${port}/assets/fonts/noto-sans-telugu-telugu-600.woff2`);
    assert.strictEqual(woffRes.status, 200, 'OverlayServer should serve Noto Sans Telugu woff2');

    // Wait for CDP
    let targets = null;
    for (let i = 0; i < 40; i++) {
      try {
        const res = await getHttp(`http://127.0.0.1:${cdpPort}/json/list`);
        if (res.status === 200) {
          const parsed = JSON.parse(res.body.toString('utf-8'));
          if (Array.isArray(parsed) && parsed.some((t) => t.type === 'page' && t.webSocketDebuggerUrl)) {
            targets = parsed.filter((t) => t.type === 'page' && t.webSocketDebuggerUrl);
            break;
          }
        }
      } catch {
        // retry
      }
      await new Promise((r) => setTimeout(r, 150));
    }
    assert(targets && targets[0] && targets[0].webSocketDebuggerUrl, 'CDP target did not open');

    cdp = new CdpClient(targets[0].webSocketDebuggerUrl);
    await cdp.send('Network.enable');
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Page.navigate', { url: `http://127.0.0.1:${port}/overlay/obs` });

    await new Promise((r) => setTimeout(r, 1500));

    // Broadcast Telugu conjuncts
    overlay.broadcast({
      id: 'obs',
      label: 'OBS View',
      isLive: true,
      isBlack: false,
      isClear: false,
      isPaused: false,
      isFullscreen: false,
      monitorId: null,
      currentSlide: {
        id: 'tel-font-test',
        sourceType: 'song',
        title: 'స్తుతి కీర్తన — ప్రార్థన',
        body: 'స్తు క్ష శ్రీ ప్ర ద్వా న్నా త్ర — స్తుతించుడి యెహోవాను\nPraise the LORD (Inter + Noto Sans Telugu)',
        reference: 'Psalm 150',
        language: 'te',
      },
      nextSlide: null,
      slideQueue: [],
      queueIndex: 0,
      style: {
        fontFamily: 'Inter, Noto Sans Telugu, sans-serif',
        fontSize: 44,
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
        obsBoxBg: 'rgba(11, 15, 23, 0.85)',
      },
    });

    await new Promise((r) => setTimeout(r, 600));

    // Verify all network requests were local only
    const requests = cdp.events
      .filter((e) => e.method === 'Network.requestWillBeSent')
      .map((e) => e.params.request.url);
    assert(requests.length > 0, 'Expected network requests to be recorded');
    for (const u of requests) {
      if (u.startsWith('data:') || u.startsWith('ws://127.0.0.1:') || u.startsWith(`http://127.0.0.1:${port}/`)) {
        continue;
      }
      assert.fail(`Stray external/non-local network request detected: ${u}`);
    }

    // Verify local fonts loaded and rendered
    const evalRes = await cdp.send('Runtime.evaluate', {
      expression: `(async () => {
        await document.fonts.ready;
        const bodyText = document.body.innerText || '';
        const loaded = Array.from(document.fonts).filter((f) => f.status === 'loaded').map((f) => f.family.replace(/['"]/g, ''));
        return {
          interLoaded: loaded.includes('Inter'),
          teluguLoaded: loaded.includes('Noto Sans Telugu'),
          hasConjuncts:
            bodyText.includes('స్తు') &&
            bodyText.includes('క్ష') &&
            bodyText.includes('శ్రీ') &&
            bodyText.includes('ప్ర') &&
            bodyText.includes('ద్వా') &&
            bodyText.includes('న్నా') &&
            bodyText.includes('త్ర'),
        };
      })()`,
      awaitPromise: true,
      returnByValue: true,
    });
    const info = evalRes.result.value;
    assert.strictEqual(info.interLoaded, true, 'Local Inter font did not load');
    assert.strictEqual(info.teluguLoaded, true, 'Local Noto Sans Telugu font did not load');
    assert.strictEqual(info.hasConjuncts, true, 'Telugu conjuncts did not render');

    if (process.env.JSVIEW_FONT_SCREENSHOT) {
      const shot = await cdp.send('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(process.env.JSVIEW_FONT_SCREENSHOT, Buffer.from(shot.data, 'base64'));
    }

    console.log('test-offline-fonts.js passed:', info);
  } finally {
    if (cdp) cdp.close();
    try {
      execSync(`taskkill /PID ${proc.pid} /T /F`, { stdio: 'ignore' });
    } catch {
      // ignore
    }
    overlay.stop();
    try {
      fs.rmSync(profileDir, { recursive: true, force: true });
    } catch {
      // ignore Windows Edge profile lock on exit
    }
  }
})();
