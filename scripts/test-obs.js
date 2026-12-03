const assert = require('assert');
const fs = require('fs');
const net = require('net');
const os = require('os');
const path = require('path');
const Module = require('module');
const msgpack = require('@msgpack/msgpack');
const { WebSocketServer } = require('ws');

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jsview-obs-test-'));

const origLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === 'electron') {
    return {
      app: {
        getPath: () => tmpDir,
      },
    };
  }
  return origLoad.apply(this, arguments);
};

const { initDatabase, closeDatabase } = require('../dist-electron/db/database');
const { ObsService } = require('../dist-electron/services/obsService');

function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const port = srv.address().port;
      srv.close(() => resolve(port));
    });
  });
}

(async () => {
  let wss = null;
  let obsService = null;
  try {
    const port = await getFreePort();
    let connectionCount = 0;
    let lastClient = null;

    wss = new WebSocketServer({
      port,
      host: '127.0.0.1',
      handleProtocols: (protocols) => {
        if (protocols.has('obswebsocket.msgpack')) return 'obswebsocket.msgpack';
        if (protocols.has('obswebsocket.json')) return 'obswebsocket.json';
        return Array.from(protocols)[0] || 'obswebsocket.msgpack';
      },
    });

    wss.on('connection', (ws) => {
      connectionCount += 1;
      lastClient = ws;
      const isMsgpack = ws.protocol === 'obswebsocket.msgpack';
      const sendMsg = (obj) => {
        if (isMsgpack) {
          ws.send(Buffer.from(msgpack.encode(obj)));
        } else {
          ws.send(JSON.stringify(obj));
        }
      };

      // Send Hello (op 0)
      sendMsg({
        op: 0,
        d: {
          obsWebSocketVersion: '5.0.0',
          rpcVersion: 1,
        },
      });

      ws.on('message', (raw) => {
        const msg = isMsgpack ? msgpack.decode(raw) : JSON.parse(raw.toString());
        if (msg.op === 1) {
          // Identify -> Identified (op 2)
          sendMsg({
            op: 2,
            d: { negotiatedRpcVersion: 1 },
          });
        } else if (msg.op === 6) {
          // Request -> RequestResponse (op 7)
          sendMsg({
            op: 7,
            d: {
              requestType: msg.d.requestType,
              requestId: msg.d.requestId,
              requestStatus: { result: true, code: 100 },
              responseData:
                msg.d.requestType === 'GetSceneList'
                  ? { currentProgramSceneName: 'Main', scenes: [{ sceneName: 'Main' }] }
                  : {},
            },
          });
        }
      });
    });

    await initDatabase();
    obsService = new ObsService();
    obsService.saveConfig({ host: '127.0.0.1', port, password: '', autoConnect: true });

    const res1 = await obsService.connect();
    assert.strictEqual(res1.ok, true, `Initial connect failed: ${res1.error}`);
    assert.strictEqual(obsService.getConfig().connected, true);
    assert.strictEqual(connectionCount, 1);

    // Calling connect() when already connected should be a no-op
    const resNoop = await obsService.connect();
    assert.strictEqual(resNoop.ok, true);
    assert.strictEqual(connectionCount, 1);

    // Manual disconnect with autoConnect=true must NOT reconnect within 7s
    await obsService.disconnect();
    assert.strictEqual(obsService.getConfig().connected, false);

    await new Promise((r) => setTimeout(r, 7000));
    assert.strictEqual(connectionCount, 1, `Expected no reconnect after manual disconnect, got ${connectionCount} connections`);
    assert.strictEqual(obsService.getConfig().connected, false);

    // Reconnect manually, then simulate unexpected server-side close
    const res2 = await obsService.connect();
    assert.strictEqual(res2.ok, true);
    assert.strictEqual(connectionCount, 2);

    lastClient.close();

    // Wait up to 7s for auto-reconnect (scheduleReconnect uses 5s)
    const deadline = Date.now() + 7000;
    while (Date.now() < deadline && connectionCount < 3) {
      await new Promise((r) => setTimeout(r, 200));
    }
    assert.strictEqual(connectionCount, 3, `Expected auto-reconnect after unexpected close, got ${connectionCount}`);
    assert.strictEqual(obsService.getConfig().connected, true);

    console.log('OBS manual disconnect & auto-reconnect tests PASSED');
  } finally {
    if (obsService) {
      await obsService.disconnect();
    }
    if (wss) {
      for (const client of wss.clients) {
        client.terminate();
      }
      await new Promise((resolve) => wss.close(resolve));
    }
    closeDatabase();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
})();
