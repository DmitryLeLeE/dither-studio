/* Снятие реальных скриншотов приложения в Chrome для docs/launch/screenshots/ и исходников до/после для GIF/MP4. */
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { spawn } = require('node:child_process');

const DOCS_ROOT = path.join(__dirname, '..', 'docs');
const SHOTS_DIR = path.join(DOCS_ROOT, 'launch', 'screenshots');
const VIDEO_DIR = path.join(DOCS_ROOT, 'launch', 'video');
fs.mkdirSync(SHOTS_DIR, { recursive: true });
fs.mkdirSync(VIDEO_DIR, { recursive: true });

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
    server.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port }));
  });
}

async function evalCdp(ws, method, params, idRef) {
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

async function waitRender(ws, idRef) {
  for (let i = 0; i < 40; i += 1) {
    await new Promise((r) => setTimeout(r, 180));
    const st = await evalCdp(ws, 'Runtime.evaluate', {
      expression: 'Boolean(window.DSAPP && window.DSAPP.state && window.DSAPP.state.result && !document.body.classList.contains("busy"))',
      returnByValue: true
    }, idRef);
    if (st?.result?.value) {
      await new Promise((r) => setTimeout(r, 250));
      return;
    }
  }
}

async function capturePng(ws, idRef, outPath) {
  const shot = await evalCdp(ws, 'Page.captureScreenshot', { format: 'png' }, idRef);
  fs.writeFileSync(outPath, Buffer.from(shot.data, 'base64'));
}

(async () => {
  const { server, port } = await startServer();
  const url = `http://127.0.0.1:${port}/app/?lang=en`;
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ds-shots-'));
  const proc = spawn('C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', [
    '--headless=new',
    '--remote-debugging-port=9263',
    `--user-data-dir=${userDataDir}`,
    '--window-size=1440,900',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-gpu-sandbox',
    url
  ], { stdio: 'ignore' });

  try {
    let target = null;
    for (let i = 0; i < 40; i += 1) {
      await new Promise((r) => setTimeout(r, 200));
      try {
        const list = await (await fetch('http://127.0.0.1:9263/json/list')).json();
        target = list.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
        if (target) break;
      } catch (_e) {}
    }
    const ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.addEventListener('open', res); ws.addEventListener('error', rej); });
    const idRef = { val: 0 };
    await evalCdp(ws, 'Runtime.enable', {}, idRef);
    await evalCdp(ws, 'Page.enable', {}, idRef);
    await evalCdp(ws, 'Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false }, idRef);
    await evalCdp(ws, 'Page.navigate', { url }, idRef);

    for (let i = 0; i < 40; i += 1) {
      const ok = await evalCdp(ws, 'Runtime.evaluate', {
        expression: 'Boolean(window.DSAPP && window.DSAPP.state && window.DSAPP.state.result)',
        returnByValue: true
      }, idRef);
      if (ok?.result?.value) break;
      await new Promise((r) => setTimeout(r, 250));
    }
    await waitRender(ws, idRef);

    // Закрываем стартовый экран если открыт
    await evalCdp(ws, 'Runtime.evaluate', {
      expression: 'document.getElementById("startScreen")?.setAttribute("hidden", ""); true;'
    }, idRef);
    await new Promise((r) => setTimeout(r, 200));

    // Сохраняем чистый исходник демо-кадра для GIF Before/After
    const origDataUrl = await evalCdp(ws, 'Runtime.evaluate', {
      expression: 'window.DSAPP.state.sourceCanvas.toDataURL("image/png")',
      returnByValue: true
    }, idRef);
    fs.writeFileSync(path.join(VIDEO_DIR, '_before.png'), Buffer.from(origDataUrl.result.value.split(',')[1], 'base64'));

    // 1. Основной интерфейс
    await capturePng(ws, idRef, path.join(SHOTS_DIR, '01-main-workspace.png'));

    // 2. Dithering с режимом сравнения до/после
    await evalCdp(ws, 'Runtime.evaluate', {
      expression: `(() => {
        const DSAPP = window.DSAPP;
        DSAPP.state.pipeline = [DSAPP.makeStep('dither.floyd_steinberg', { palette: 'gameboy', serifs: true })];
        DSAPP.state.compare = true;
        DSAPP.state.split = 50;
        DSAPP.renderNow();
      })()`
    }, idRef);
    await waitRender(ws, idRef);
    await capturePng(ws, idRef, path.join(SHOTS_DIR, '02-dithering-compare.png'));

    // Сохраняем чистый кадр «После» (dither.floyd_steinberg без split) для GIF
    await evalCdp(ws, 'Runtime.evaluate', {
      expression: 'window.DSAPP.state.compare = false; window.DSAPP.renderNow();'
    }, idRef);
    await waitRender(ws, idRef);
    const afterDataUrl = await evalCdp(ws, 'Runtime.evaluate', {
      expression: 'document.getElementById("canvas").toDataURL("image/png")',
      returnByValue: true
    }, idRef);
    fs.writeFileSync(path.join(VIDEO_DIR, '_after.png'), Buffer.from(afterDataUrl.result.value.split(',')[1], 'base64'));

    // 3. Printmaking / Halftone
    await evalCdp(ws, 'Runtime.evaluate', {
      expression: `(() => {
        const DSAPP = window.DSAPP;
        DSAPP.state.pipeline = [
          DSAPP.makeStep('print.linocut', { detail: 0.65, ink_density: 0.85 }),
          DSAPP.makeStep('halftone.cmyk', { cell: 8, angle_c: 15 })
        ];
        DSAPP.renderNow();
      })()`
    }, idRef);
    await waitRender(ws, idRef);
    await capturePng(ws, idRef, path.join(SHOTS_DIR, '03-halftone-printmaking.png'));

    // 4. Illustration / Glitch
    await evalCdp(ws, 'Runtime.evaluate', {
      expression: `(() => {
        const DSAPP = window.DSAPP;
        DSAPP.state.pipeline = [
          DSAPP.makeStep('illustration.pen_ink', { density: 0.7, contour: 0.8 }),
          DSAPP.makeStep('glitch.rgb_split', { shift: 10, angle: 12 })
        ];
        DSAPP.renderNow();
      })()`
    }, idRef);
    await waitRender(ws, idRef);
    await capturePng(ws, idRef, path.join(SHOTS_DIR, '04-glitch-illustration.png'));

    // 5. Masks, Groups & Blend Modes
    await evalCdp(ws, 'Runtime.evaluate', {
      expression: `(() => {
        const DSAPP = window.DSAPP;
        const g = DSAPP.makeGroupStep('Tone & Print', [
          DSAPP.makeStep('color.tone', { exposure: 0.3, contrast: 0.25, gamma: 1, saturation: 1.2 }),
          DSAPP.makeStep('dither.bayer', { matrix_size: 4, levels: 4 })
        ]);
        g.opacity = 0.85;
        g.blend = 'overlay';
        DSAPP.state.pipeline = [g];
        DSAPP.renderNow();
      })()`
    }, idRef);
    await waitRender(ws, idRef);
    await capturePng(ws, idRef, path.join(SHOTS_DIR, '05-masks-groups.png'));

    // 6. Timeline / Color Management (открываем правую шторку с управлением цветом)
    await evalCdp(ws, 'Runtime.evaluate', {
      expression: `(() => {
        document.getElementById('sidebar')?.classList.add('open');
        window.DSAPP.setColorState({ workingSpace: 'display-p3', outputSpace: 'srgb', policy: 'linear-high-precision' });
      })()`
    }, idRef);
    await waitRender(ws, idRef);
    await capturePng(ws, idRef, path.join(SHOTS_DIR, '06-color-management.png'));

    ws.close();
    console.log('CAPTURED_ALL_6_SCREENSHOTS_AND_BEFORE_AFTER');
  } finally {
    try { proc.kill(); } catch (_e) {}
    server.close();
    try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch (_e) {}
  }
})();
