const assert = require('assert');
const { spawn } = require('child_process');
const fs = require('fs');
const http = require('http');
const net = require('net');
const os = require('os');
const path = require('path');
const { WebSocket } = require('ws');

const electronExe = path.join(__dirname, '..', 'node_modules', 'electron', 'dist', 'electron.exe');
const appDir = path.join(__dirname, '..');

const PAGES = [
  'Dashboard',
  'Bible',
  'Worship Songs',
  'Presentations',
  'Media Library',
  'Announcements',
  'Backgrounds & Themes',
  'Three-Screen Mgmt',
  'OBS Settings',
  'Service Planner',
  'Settings',
  'About JS VIEW',
];

const SIZES = [
  { width: 1366, height: 768 },
  { width: 1280, height: 720 },
  { width: 1100, height: 700 },
  { width: 1024, height: 640 },
  { width: 960, height: 600 },
];

const SCALES = [1, 1.25, 1.5];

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
    http.get(url, (res) => {
      const c = [];
      res.on('data', (d) => c.push(d));
      res.on('end', () => resolve({ status: res.statusCode, body: Buffer.concat(c).toString('utf8') }));
    }).on('error', reject);
  });
}

async function waitForTarget(cdpPort, pred) {
  for (let i = 0; i < 60; i++) {
    try {
      const res = await getHttp(`http://127.0.0.1:${cdpPort}/json/list`);
      if (res.status === 200) {
        const list = JSON.parse(res.body);
        const found = list.find(pred);
        if (found) return found;
      }
    } catch {}
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error('Timed out waiting for CDP target');
}

(async () => {
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jsview-ui-layout-test-'));
  const cdpPort = await getFreePort();
  const proc = spawn(electronExe, [appDir, `--user-data-dir=${userDataDir}`, `--remote-debugging-port=${cdpPort}`], {
    stdio: 'ignore',
  });

  let ws;
  try {
    const target = await waitForTarget(
      cdpPort,
      (t) => t.type === 'page' && t.webSocketDebuggerUrl && !t.url.includes('#/splash') && !t.url.includes('#/projector')
    );
    ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((res, rej) => {
      ws.once('open', res);
      ws.once('error', rej);
    });

    let nextId = 1;
    function send(method, params = {}) {
      return new Promise((resolve, reject) => {
        const id = nextId++;
        const onMsg = (raw) => {
          const m = JSON.parse(raw.toString());
          if (m.id === id) {
            ws.off('message', onMsg);
            if (m.error) reject(new Error(m.error.message));
            else resolve(m.result);
          }
        };
        ws.on('message', onMsg);
        ws.send(JSON.stringify({ id, method, params }));
      });
    }

    await send('Runtime.enable');
    for (let i = 0; i < 60; i++) {
      const r = await send('Runtime.evaluate', {
        expression: `Boolean(window.jsview && document.querySelector('.jsview-studio'))`,
        returnByValue: true,
      });
      if (r.result?.value) break;
      await new Promise((r) => setTimeout(r, 150));
    }

    // Dismiss WelcomeBanner if shown (poll briefly)
    for (let i = 0; i < 20; i++) {
      const dismissed = await send('Runtime.evaluate', {
        expression: `(() => {
          const enterBtn = Array.from(document.querySelectorAll('button')).find((b) => b.textContent?.includes('Enter JS VIEW'));
          if (enterBtn) { enterBtn.click(); return true; }
          return Boolean(document.querySelector('aside button'));
        })()`,
        returnByValue: true,
      });
      if (dismissed.result?.value) break;
      await new Promise((r) => setTimeout(r, 150));
    }
    await new Promise((r) => setTimeout(r, 250));

    // 1. Telugu Bible UI & cross-language search test
    await send('Runtime.evaluate', {
      expression: `(() => {
        const bibleBtn = Array.from(document.querySelectorAll('aside button')).find((b) => b.textContent?.trim() === 'Bible');
        if (bibleBtn) bibleBtn.click();
      })()`,
      returnByValue: true,
    });
    for (let i = 0; i < 25; i++) {
      const hasSelect = await send('Runtime.evaluate', {
        expression: `Boolean(Array.from(document.querySelectorAll('select')).find((s) => Array.from(s.options).some((o) => o.value === 'TE_OV')))`,
        returnByValue: true,
      });
      if (hasSelect.result?.value) break;
      await new Promise((r) => setTimeout(r, 150));
    }

    await send('Runtime.evaluate', {
      expression: `(() => {
        const sel = Array.from(document.querySelectorAll('select')).find((s) => Array.from(s.options).some((o) => o.value === 'TE_OV'));
        const setter = Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value').set;
        setter.call(sel, 'TE_OV');
        sel.dispatchEvent(new Event('change', { bubbles: true }));
      })()`,
      returnByValue: true,
    });

    let teVal = null;
    for (let i = 0; i < 30; i++) {
      await new Promise((r) => setTimeout(r, 200));
      const teCheck = await send('Runtime.evaluate', {
        expression: `(() => {
          const books = Array.from(document.querySelectorAll('main button')).filter((b) => /^\\d+\\.\\s+\\S+/.test((b.textContent || '').trim()));
          const teluguBooks = books.filter((b) => /[\\u0C00-\\u0C7F]/.test(b.textContent || ''));
          const mainText = document.querySelector('main')?.innerText || '';
          const verseBlocks = Array.from(document.querySelectorAll('main p.font-telugu')).filter((p) => /[\\u0C00-\\u0C7F]/.test(p.textContent || ''));
          return {
            booksCount: books.length,
            teluguBooksCount: teluguBooks.length,
            verseCount: verseBlocks.length,
            hasEmptyMsg: mainText.includes('No matching verses found'),
          };
        })()`,
        returnByValue: true,
      });
      teVal = teCheck.result.value;
      if (teVal.booksCount === 66 && teVal.teluguBooksCount >= 60 && teVal.verseCount > 0) break;
    }
    assert.strictEqual(teVal.booksCount, 66, `Expected 66 books, got ${teVal.booksCount}`);
    assert.ok(teVal.teluguBooksCount >= 60, `Expected Telugu book names, got ${teVal.teluguBooksCount}`);
    assert.ok(teVal.verseCount > 0, `Expected >0 Telugu verses in Matthew 17, got ${teVal.verseCount}`);
    assert.strictEqual(teVal.hasEmptyMsg, false, 'Should not show No matching verses found');

    // Also test English reference queries while TE_OV is selected
    for (const ref of ['Matthew 17:8', 'Genesis 1', 'John 3:16', 'Amos 7:1']) {
      const searchRes = await send('Runtime.evaluate', {
        expression: `(async () => {
          const res = await window.jsview.searchBible('TE_OV', ${JSON.stringify(ref)});
          return {
            count: res.length,
            hasIndic: res.some((v) => /[\u0C00-\u0C7F\u0900-\u097F]/.test(v.text || '')),
          };
        })()`,
        awaitPromise: true,
        returnByValue: true,
      });
      assert.ok(searchRes.result.value.count > 0, `searchBible('TE_OV', '${ref}') returned 0 verses`);
      assert.ok(searchRes.result.value.hasIndic, `searchBible('TE_OV', '${ref}') had no Telugu/Devanagari text`);
    }

    // 2. Layout overlap & horizontal overflow check across all 12 pages and 4x3 size/scale combinations
    const issues = [];
    for (const scale of SCALES) {
      for (const sz of SIZES) {
        await send('Emulation.setDeviceMetricsOverride', {
          width: sz.width,
          height: sz.height,
          deviceScaleFactor: scale,
          mobile: false,
        });
        await new Promise((r) => setTimeout(r, 80));

        for (const pageName of PAGES) {
          await send('Runtime.evaluate', {
            expression: `(() => {
              const b = Array.from(document.querySelectorAll('aside button')).find((x) => x.textContent?.trim() === ${JSON.stringify(pageName)});
              if (b) b.click();
            })()`,
            returnByValue: true,
          });
          await new Promise((r) => setTimeout(r, 120));

          const audit = await send('Runtime.evaluate', {
            expression: `(() => {
              const docOverflow = document.documentElement.scrollWidth > document.documentElement.clientWidth + 1;
              const main = document.querySelector('main');
              const mainRect = main ? main.getBoundingClientRect() : null;
              const overlaps = [];
              const clipped = [];

              if (main && mainRect) {
                for (const c of main.querySelectorAll('div')) {
                  const cs = getComputedStyle(c);
                  if (!cs.display.includes('flex')) continue;
                  const cRect = c.getBoundingClientRect();
                  const children = Array.from(c.children).filter((el) => {
                    const r = el.getBoundingClientRect();
                    return r.width > 0 && r.height > 0 && getComputedStyle(el).position !== 'absolute';
                  });
                  for (let i = 0; i < children.length; i++) {
                    const r1 = children[i].getBoundingClientRect();
                    if (cs.overflowX !== 'auto' && cs.overflowX !== 'scroll') {
                      if (r1.right > cRect.right + 2 || r1.right > mainRect.right + 2) {
                        clipped.push({
                          tag: children[i].tagName,
                          text: (children[i].textContent || '').trim().slice(0, 30),
                          right: Math.round(r1.right),
                          containerRight: Math.round(cRect.right),
                        });
                      }
                    }
                    for (let j = i + 1; j < children.length; j++) {
                      const r2 = children[j].getBoundingClientRect();
                      const ox = Math.min(r1.right, r2.right) - Math.max(r1.left, r2.left);
                      const oy = Math.min(r1.bottom, r2.bottom) - Math.max(r1.top, r2.top);
                      if (ox > 1 && oy > 1) {
                        overlaps.push({
                          a: (children[i].textContent || children[i].tagName).trim().slice(0, 25),
                          b: (children[j].textContent || children[j].tagName).trim().slice(0, 25),
                        });
                      }
                    }
                  }
                }
              }
              return { docOverflow, overlaps, clipped };
            })()`,
            returnByValue: true,
          });
          const res = audit.result.value;
          if (res.docOverflow || res.overlaps.length > 0 || res.clipped.length > 0) {
            issues.push({ scale, size: `${sz.width}x${sz.height}`, page: pageName, ...res });
          }
        }
      }
    }

    assert.strictEqual(issues.length, 0, `Layout issues found: ${JSON.stringify(issues, null, 2)}`);
    console.log('test-ui-layout.js passed (Telugu Bible TE_OV + 12 pages x 4 sizes x 3 scales)');
  } finally {
    try { if (ws) ws.close(); } catch {}
    try { proc.kill('SIGKILL'); } catch {}
    await new Promise((r) => setTimeout(r, 800));
    try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch {}
  }
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
