/* Реальная проверка D1.3 и Worker benchmark в Google Chrome и Microsoft Edge через CDP. */
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { spawn } = require('node:child_process');

const DOCS_ROOT = path.join(__dirname, '..', 'docs');
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp'
};

function startServer() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
      let filePath = path.join(DOCS_ROOT, urlPath === '/' ? 'index.html' : urlPath);
      if (fs.existsSync(filePath) && fs.statSync(filePath).isDirectory()) {
        filePath = path.join(filePath, 'index.html');
      }
      if (!filePath.startsWith(DOCS_ROOT) || !fs.existsSync(filePath)) {
        res.writeHead(404);
        res.end('Not found');
        return;
      }
      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
      fs.createReadStream(filePath).pipe(res);
    });
    server.listen(0, '127.0.0.1', () => {
      resolve({ server, port: server.address().port });
    });
  });
}

async function runCdp(wsUrl, method, params, msgIdRef) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl);
    const id = (msgIdRef.val += 1);
    ws.addEventListener('open', () => {
      ws.send(JSON.stringify({ id, method, params: params || {} }));
    });
    ws.addEventListener('message', (ev) => {
      const data = JSON.parse(ev.data);
      if (data.id === id) {
        ws.close();
        if (data.error) reject(new Error(data.error.message));
        else resolve(data.result);
      }
    });
    ws.addEventListener('error', (err) => reject(err));
  });
}

async function evalInTab(ws, method, params, idRef) {
  const id = (idRef.val += 1);
  return new Promise((resolve, reject) => {
    const onMsg = (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id === id) {
        ws.removeEventListener('message', onMsg);
        if (msg.error) reject(new Error(msg.error.message));
        else resolve(msg.result);
      }
    };
    ws.addEventListener('message', onMsg);
    ws.send(JSON.stringify({ id, method, params: params || {} }));
  });
}

async function checkBrowser(name, exePath, appUrl) {
  if (!fs.existsSync(exePath)) {
    return { name, skipped: true, reason: 'binary not found' };
  }
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), `ds-${name}-`));
  const debugPort = name === 'chrome' ? 9233 : 9234;
  const proc = spawn(exePath, [
    '--headless=new',
    `--remote-debugging-port=${debugPort}`,
    `--user-data-dir=${userDataDir}`,
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-gpu-sandbox',
    appUrl
  ], { stdio: 'ignore' });

  try {
    let targets = null;
    for (let i = 0; i < 40; i += 1) {
      await new Promise((r) => setTimeout(r, 200));
      try {
        const resp = await fetch(`http://127.0.0.1:${debugPort}/json/list`);
        const list = await resp.json();
        const page = list.find((t) => t.type === 'page' && t.url.includes('/app/'));
        if (page && page.webSocketDebuggerUrl) {
          targets = page;
          break;
        }
      } catch (_e) { /* waiting */ }
    }
    if (!targets) throw new Error(`${name}: CDP page not ready`);

    const ws = new WebSocket(targets.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      ws.addEventListener('open', resolve);
      ws.addEventListener('error', reject);
    });
    const idRef = { val: 0 };
    const errors = [];
    ws.addEventListener('message', (ev) => {
      const m = JSON.parse(ev.data);
      if (m.method === 'Runtime.exceptionThrown') {
        errors.push(m.params?.exceptionDetails?.text || JSON.stringify(m.params));
      }
    });
    await evalInTab(ws, 'Runtime.enable', {}, idRef);
    await evalInTab(ws, 'Page.enable', {}, idRef);
    await evalInTab(ws, 'Page.navigate', { url: appUrl }, idRef);

    // Ждём загрузки window.DSAPP и DOM
    for (let i = 0; i < 40; i += 1) {
      const ready = await evalInTab(ws, 'Runtime.evaluate', {
        expression: 'Boolean(window.DSAPP && window.DSA_COLOR && document.getElementById("colorWorkingSpace"))',
        returnByValue: true
      }, idRef);
      if (ready && ready.result && ready.result.value) break;
      await new Promise((r) => setTimeout(r, 200));
    }
    const globals = await evalInTab(ws, 'Runtime.evaluate', {
      expression: 'JSON.stringify({ href: location.href, title: document.title, scripts: document.scripts.length, hasColor: Boolean(window.DSA_COLOR), hasDSA: Boolean(window.DSA), hasDSAPP: Boolean(window.DSAPP) })',
      returnByValue: true
    }, idRef);
    console.log(name, 'globals:', globals?.result?.value);

    const probe = await evalInTab(ws, 'Runtime.evaluate', {
      expression: `(async () => {
        const ui = {
          working: Boolean(document.getElementById('colorWorkingSpace')),
          output: Boolean(document.getElementById('colorOutputSpace')),
          policy: Boolean(document.getElementById('colorPolicySelect')),
          status: document.getElementById('colorSourceStatus')?.textContent || ''
        };
        const p3Canvas = window.DSAPP.supportsDisplayP3Canvas();
        const c = document.createElement('canvas');
        c.width = 2; c.height = 2;
        const p3Ctx = c.getContext('2d', { colorSpace: 'display-p3', willReadFrequently: true });
        p3Ctx.fillStyle = 'color(display-p3 1 0 0)';
        p3Ctx.fillRect(0, 0, 2, 2);
        const p3Px = Array.from(p3Ctx.getImageData(0, 0, 1, 1, { colorSpace: 'display-p3' }).data);
        const srgbPx = Array.from(p3Ctx.getImageData(0, 0, 1, 1, { colorSpace: 'srgb' }).data);

        // Реальный Web Worker benchmark (1080p и 4K)
        function runWorkerBench(width, height, policy) {
          return new Promise((resolve, reject) => {
            const w = new Worker('worker.js');
            const len = width * height * 4;
            const buf = new Uint8ClampedArray(len);
            for (let i = 0; i < len; i += 4) {
              buf[i] = (i * 3) & 255; buf[i + 1] = (i * 5) & 255; buf[i + 2] = (i * 7) & 255; buf[i + 3] = 220;
            }
            const steps = [
              { effect: 'color.levels', params: { black: 0.05, white: 0.95, gamma: 1.1 } },
              { effect: 'color.tone', params: { exposure: 0.4, contrast: 0.15, gamma: 1, saturation: 1.1 } },
              { effect: 'color.curves', params: { curve: { rgb: [[0, 0], [0.5, 0.55], [1, 1]] } } }
            ];
            const t0 = performance.now();
            w.onmessage = (e) => {
              if (e.data && e.data.type === 'frame-result') {
                const totalMs = Number((performance.now() - t0).toFixed(2));
                const workerMs = Number((e.data.elapsed || 0).toFixed(2));
                w.terminate();
                resolve({ totalMs, workerMs });
              } else if (e.data && e.data.type === 'error') {
                w.terminate();
                reject(new Error(e.data.message));
              }
            };
            w.onerror = (err) => { w.terminate(); reject(new Error(err.message || 'worker error')); };
            w.postMessage({ type: 'render-frame', id: 1, width, height, buffer: buf.buffer, steps, scale: 1, colorPolicy: policy }, [buf.buffer]);
          });
        }

        const bench1080Legacy = await runWorkerBench(1920, 1080, 'legacy-srgb');
        const bench1080HP = await runWorkerBench(1920, 1080, 'high-precision');
        const bench1080LinHP = await runWorkerBench(1920, 1080, 'linear-high-precision');
        const bench4KLegacy = await runWorkerBench(3840, 2160, 'legacy-srgb');
        const bench4KLinHP = await runWorkerBench(3840, 2160, 'linear-high-precision');

        return {
          ui, p3Canvas, p3Px, srgbPx,
          bench: { bench1080Legacy, bench1080HP, bench1080LinHP, bench4KLegacy, bench4KLinHP }
        };
      })()`,
      awaitPromise: true,
      returnByValue: true
    }, idRef);

    ws.close();
    return { name, ok: true, errors, result: probe.result ? probe.result.value : probe };
  } finally {
    try { proc.kill(); } catch (_e) {}
    try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch (_e) {}
  }
}

(async () => {
  const { server, port } = await startServer();
  const url = `http://127.0.0.1:${port}/app/`;
  try {
    const chrome = await checkBrowser('chrome', 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', url);
    console.log('CHROME:', JSON.stringify(chrome, null, 2));
    const edge = await checkBrowser('edge', 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', url);
    console.log('EDGE:', JSON.stringify(edge, null, 2));
  } finally {
    server.close();
  }
})();
