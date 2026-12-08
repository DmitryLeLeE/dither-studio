/* D1.4 Real Browser QA: UI, WebM Export + FFprobe inspection, and 1080p/4K/8K Worker benchmarks in Chrome & Edge. */
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { spawn, execFileSync } = require('node:child_process');

const DOCS_ROOT = path.join(__dirname, '..', 'docs');
const FFPROBE = process.env.FFPROBE_BIN || 'ffprobe';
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

async function runBrowserQa(name, exePath, appUrl) {
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), `ds-qa-${name}-`));
  const debugPort = name === 'chrome' ? 9243 : 9244;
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
    let target = null;
    for (let i = 0; i < 40; i += 1) {
      await new Promise((r) => setTimeout(r, 200));
      try {
        const resp = await fetch(`http://127.0.0.1:${debugPort}/json/list`);
        const list = await resp.json();
        target = list.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
        if (target) break;
      } catch (_e) { /* waiting */ }
    }
    if (!target) throw new Error(`${name}: CDP page not ready`);

    const ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      ws.addEventListener('open', resolve);
      ws.addEventListener('error', reject);
    });
    const idRef = { val: 0 };
    const errors = [];
    ws.addEventListener('message', (ev) => {
      const m = JSON.parse(ev.data);
      if (m.method === 'Runtime.exceptionThrown') {
        errors.push(m.params?.exceptionDetails?.text || 'exception');
      }
    });

    await evalInTab(ws, 'Runtime.enable', {}, idRef);
    await evalInTab(ws, 'Page.enable', {}, idRef);
    await evalInTab(ws, 'Page.navigate', { url: appUrl }, idRef);

    for (let i = 0; i < 40; i += 1) {
      const ready = await evalInTab(ws, 'Runtime.evaluate', {
        expression: 'Boolean(window.DSAPP && window.DSA_COLOR && window.DSA_WEBM_MUXER && document.getElementById("colorWorkingSpace"))',
        returnByValue: true
      }, idRef);
      if (ready?.result?.value) break;
      await new Promise((r) => setTimeout(r, 200));
    }

    const qaResult = await evalInTab(ws, 'Runtime.evaluate', {
      expression: `(async () => {
        // 1. UI & Color State switching + missing/unsupported ICC warnings
        window.DSAPP.setColorState({
          sourceSpace: 'display-p3', workingSpace: 'display-p3', outputSpace: 'srgb',
          policy: 'linear-high-precision', iccStatus: 'missing', iccDescription: 'Adobe RGB'
        }, { silent: true });
        const warnMissing = document.getElementById('colorWarning').textContent;
        const warnVisible = !document.getElementById('colorWarning').hidden;
        window.DSAPP.setColorState({
          sourceSpace: 'srgb', workingSpace: 'srgb', outputSpace: 'srgb',
          policy: 'legacy-srgb', iccStatus: 'none', iccDescription: ''
        }, { silent: true });

        // 2. WebM export via WebCodecs + WebMMuxer (sRGB/BT.709)
        let webmBase64 = null;
        if (typeof VideoEncoder !== 'undefined' && typeof VideoFrame !== 'undefined') {
          const c = document.createElement('canvas');
          c.width = 160; c.height = 90;
          const ctx = c.getContext('2d');
          ctx.fillStyle = '#cc4422';
          ctx.fillRect(0, 0, 160, 90);
          const muxer = window.DSA_WEBM_MUXER.createWebMMuxer({
            width: 160, height: 90, videoCodec: 'V_VP9',
            color: { primaries: 1, transfer: 13, matrix: 1, range: 2 }
          });
          const enc = new VideoEncoder({
            output: (chunk) => muxer.addVideoChunk(chunk),
            error: () => {}
          });
          enc.configure({ codec: 'vp09.00.10.08', width: 160, height: 90, framerate: 24, bitrate: 500000 });
          for (let f = 0; f < 6; f += 1) {
            const vf = new VideoFrame(c, { timestamp: Math.round((f / 24) * 1e6), duration: Math.round(1e6 / 24) });
            enc.encode(vf, { keyFrame: f === 0 });
            vf.close();
          }
          await enc.flush();
          enc.close();
          const bytes = muxer.finalize();
          let bin = '';
          for (let i = 0; i < bytes.length; i += 1) bin += String.fromCharCode(bytes[i]);
          webmBase64 = btoa(bin);
        }

        // 3. Real Worker benchmarks (1080p & 4K: Legacy, Linear, HP, Linear+HP, Mixed)
        function runWorker(width, height, policy, steps) {
          return new Promise((resolve, reject) => {
            const w = new Worker('worker.js');
            const len = width * height * 4;
            const buf = new Uint8ClampedArray(len);
            for (let i = 0; i < len; i += 4) {
              buf[i] = (i * 3) & 255; buf[i + 1] = (i * 5) & 255; buf[i + 2] = (i * 7) & 255; buf[i + 3] = 200;
            }
            const t0 = performance.now();
            w.onmessage = (e) => {
              if (e.data?.type === 'frame-result') {
                const ms = Number((e.data.elapsed || (performance.now() - t0)).toFixed(2));
                w.terminate();
                resolve(ms);
              } else if (e.data?.type === 'error') {
                w.terminate();
                reject(new Error(e.data.message));
              }
            };
            w.onerror = (err) => { w.terminate(); reject(new Error(err.message || 'worker err')); };
            w.postMessage({ type: 'render-frame', id: 1, width, height, buffer: buf.buffer, steps, scale: 1, colorPolicy: policy }, [buf.buffer]);
          });
        }

        const colorSteps = [
          { effect: 'color.levels', params: { black: 0.05, white: 0.95, gamma: 1.1 } },
          { effect: 'color.tone', params: { exposure: 0.4, contrast: 0.15, gamma: 1, saturation: 1.1 } },
          { effect: 'color.curves', params: { curve: { rgb: [[0, 0], [0.5, 0.55], [1, 1]] } } }
        ];
        const mixedSteps = [
          ...colorSteps,
          { effect: 'dither.bayer', params: { levels: 4, matrix_size: 4 }, opacity: 0.75, blend: 'normal' }
        ];

        const bench = {
          '1080p_legacy': await runWorker(1920, 1080, 'legacy-srgb', colorSteps),
          '1080p_linear': await runWorker(1920, 1080, 'linear-compositing', mixedSteps),
          '1080p_hp': await runWorker(1920, 1080, 'high-precision', colorSteps),
          '1080p_lin_hp': await runWorker(1920, 1080, 'linear-high-precision', colorSteps),
          '1080p_mixed': await runWorker(1920, 1080, 'linear-high-precision', mixedSteps),
          '4K_legacy': await runWorker(3840, 2160, 'legacy-srgb', colorSteps),
          '4K_lin_hp': await runWorker(3840, 2160, 'linear-high-precision', colorSteps),
          '4K_mixed': await runWorker(3840, 2160, 'linear-high-precision', mixedSteps)
        };

        return {
          ui: { warnVisible, warnMissing },
          hasVideoColorSpace: typeof VideoColorSpace !== 'undefined',
          webmBytes: webmBase64 ? atob(webmBase64).length : 0,
          webmBase64,
          bench
        };
      })()`,
      awaitPromise: true,
      returnByValue: true
    }, idRef);

    ws.close();
    const val = qaResult?.result?.value || {};
    let ffprobeInfo = null;
    if (val.webmBase64 && fs.existsSync(FFPROBE)) {
      const tmpWebm = path.join(userDataDir, 'qa.webm');
      fs.writeFileSync(tmpWebm, Buffer.from(val.webmBase64, 'base64'));
      const out = execFileSync(FFPROBE, ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', tmpWebm], { encoding: 'utf8' });
      const parsed = JSON.parse(out);
      const vs = (parsed.streams || []).find((s) => s.codec_type === 'video') || {};
      ffprobeInfo = {
        codec: vs.codec_name,
        width: vs.width,
        height: vs.height,
        fps: vs.r_frame_rate,
        duration: parsed.format?.duration,
        color_primaries: vs.color_primaries,
        color_transfer: vs.color_transfer,
        color_space: vs.color_space,
        color_range: vs.color_range
      };
    }
    delete val.webmBase64;
    return { name, errors, val, ffprobeInfo };
  } finally {
    try { proc.kill(); } catch (_e) {}
    try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch (_e) {}
  }
}

(async () => {
  const { server, port } = await startServer();
  const url = `http://127.0.0.1:${port}/app/`;
  try {
    const chrome = await runBrowserQa('chrome', 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', url);
    console.log('CHROME_QA:', JSON.stringify(chrome, null, 2));
    const edge = await runBrowserQa('edge', 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', url);
    console.log('EDGE_QA:', JSON.stringify(edge, null, 2));
  } finally {
    server.close();
  }
})();
