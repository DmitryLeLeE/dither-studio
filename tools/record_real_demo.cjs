/* Реальная запись взаимодействия с работающим Dither Studio в Chrome (CDP Page.startScreencast -> MP4 9:16). */
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { spawn, execFileSync } = require('node:child_process');

const DOCS_ROOT = path.join(__dirname, '..', 'docs');
const OUT_MP4 = path.join(DOCS_ROOT, 'launch', 'video', 'dither-studio-demo-9x16.mp4');
const FFMPEG = 'E:\\video\\ffmpeg\\bin\\ffmpeg.exe';
const FFPROBE = 'E:\\video\\ffmpeg\\bin\\ffprobe.exe';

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

(async () => {
  const { server, port } = await startServer();
  const url = `http://127.0.0.1:${port}/app/?lang=en`;
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ds-rec-'));
  const framesDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ds-frames-'));
  const proc = spawn('C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', [
    '--headless=new',
    '--remote-debugging-port=9283',
    `--user-data-dir=${userDataDir}`,
    '--window-size=1080,1440',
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
        const list = await (await fetch('http://127.0.0.1:9283/json/list')).json();
        target = list.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
        if (target) break;
      } catch (_e) {}
    }
    const ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.addEventListener('open', res); ws.addEventListener('error', rej); });
    const idRef = { val: 0 };

    const capturedFrames = [];
    ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.method === 'Page.screencastFrame') {
        const { data, sessionId, metadata } = msg.params;
        const idx = capturedFrames.length;
        const fname = path.join(framesDir, `f_${String(idx).padStart(5, '0')}.jpg`);
        fs.writeFileSync(fname, Buffer.from(data, 'base64'));
        capturedFrames.push({ fname, ts: metadata.timestamp || (Date.now() / 1000) });
        ws.send(JSON.stringify({ id: (idRef.val += 1), method: 'Page.screencastFrameAck', params: { sessionId } }));
      }
    });

    await evalCdp(ws, 'Runtime.enable', {}, idRef);
    await evalCdp(ws, 'Page.enable', {}, idRef);
    await evalCdp(ws, 'Emulation.setDeviceMetricsOverride', { width: 1080, height: 1440, deviceScaleFactor: 1, mobile: false }, idRef);
    await evalCdp(ws, 'Page.navigate', { url }, idRef);

    for (let i = 0; i < 40; i += 1) {
      const ok = await evalCdp(ws, 'Runtime.evaluate', {
        expression: 'Boolean(window.DSAPP && window.DSAPP.state && window.DSAPP.state.result)',
        returnByValue: true
      }, idRef);
      if (ok?.result?.value) break;
      await new Promise((r) => setTimeout(r, 250));
    }

    // Закрываем стартовый оверлей и начинаем реальную запись Screencast
    await evalCdp(ws, 'Runtime.evaluate', { expression: 'document.getElementById("startScreen")?.setAttribute("hidden", "");' }, idRef);
    await evalCdp(ws, 'Page.startScreencast', { format: 'jpeg', quality: 92, maxWidth: 1080, maxHeight: 1440, everyNthFrame: 1 }, idRef);

    const stepWait = (ms) => new Promise((r) => setTimeout(r, ms));

    // Сцена 1 (0-3с): Исходный демо-интерфейс
    await stepWait(2200);

    // Сцена 2 (3-7с): Применяем Floyd-Steinberg Dithering (Game Boy palette)
    await evalCdp(ws, 'Runtime.evaluate', {
      expression: `(() => {
        const A = window.DSAPP;
        A.state.pipeline = [A.makeStep('dither.floyd_steinberg', { palette: 'gameboy', serifs: true })];
        A.renderNow();
      })()`
    }, idRef);
    await stepWait(2500);

    // Сцена 3 (7-12с): Меняем палитру на Amber + включаем Before/After и двигаем ползунок
    await evalCdp(ws, 'Runtime.evaluate', {
      expression: `(() => {
        const A = window.DSAPP;
        A.state.pipeline[0].params.palette = 'amber';
        A.state.compare = true;
        A.state.split = 25;
        A.renderNow();
      })()`
    }, idRef);
    await stepWait(1200);
    for (const s of [45, 65, 80, 50]) {
      await evalCdp(ws, 'Runtime.evaluate', {
        expression: `(() => { window.DSAPP.state.split = ${s}; window.DSAPP.draw(); })()`
      }, idRef);
      await stepWait(650);
    }

    // Сцена 4 (12-17с): Halftone / Printmaking (Linocut + CMYK)
    await evalCdp(ws, 'Runtime.evaluate', {
      expression: `(() => {
        const A = window.DSAPP;
        A.state.compare = false;
        A.state.pipeline = [
          A.makeStep('print.linocut', { detail: 0.65, ink_density: 0.85 }),
          A.makeStep('halftone.cmyk', { cell: 8, angle_c: 15 })
        ];
        A.renderNow();
      })()`
    }, idRef);
    await stepWait(3000);

    // Сцена 5 (17-22с): Группа + Blend Mode + Color Management
    await evalCdp(ws, 'Runtime.evaluate', {
      expression: `(() => {
        const A = window.DSAPP;
        const g = A.makeGroupStep('Studio Look', [
          A.makeStep('illustration.pen_ink', { density: 0.7, contour: 0.8 }),
          A.makeStep('glitch.rgb_split', { shift: 8, angle: 12 })
        ]);
        g.opacity = 0.9;
        g.blend = 'overlay';
        A.state.pipeline = [g];
        A.setColorState({ policy: 'linear-high-precision' });
      })()`
    }, idRef);
    await stepWait(3200);

    await evalCdp(ws, 'Page.stopScreencast', {}, idRef);
    ws.close();

    console.log('Recorded raw screencast frames:', capturedFrames.length);
    if (capturedFrames.length < 10) throw new Error('Too few screencast frames captured');

    // Собираем concat файл с реальными длительностями между кадрами (растягиваем до ~22 с при 30 FPS)
    const concatPath = path.join(framesDir, 'list.txt');
    const lines = [];
    const totalRaw = capturedFrames[capturedFrames.length - 1].ts - capturedFrames[0].ts;
    const scale = totalRaw > 1 ? Math.max(1, 22 / totalRaw) : 1;
    for (let i = 0; i < capturedFrames.length; i += 1) {
      const dur = i + 1 < capturedFrames.length
        ? Math.max(0.033, Math.min(2.5, (capturedFrames[i + 1].ts - capturedFrames[i].ts) * scale))
        : 1.5;
      lines.push(`file '${capturedFrames[i].fname.replace(/\\/g, '/')}'`);
      lines.push(`duration ${dur.toFixed(3)}`);
    }
    lines.push(`file '${capturedFrames[capturedFrames.length - 1].fname.replace(/\\/g, '/')}'`);
    fs.writeFileSync(concatPath, lines.join('\n'));

    execFileSync(FFMPEG, [
      '-y', '-f', 'concat', '-safe', '0', '-i', concatPath,
      '-vf', "scale=1080:-2,pad=1080:1920:(ow-iw)/2:(oh-ih)/2:color=#FFF6F8,fps=30,format=yuv420p,drawtext=text='DITHER STUDIO 2.6.0 · LIVE DEMO':fontsize=42:fontcolor=#1F1519:x=(w-text_w)/2:y=110,drawtext=text='dmitrylelee.github.io/dither-studio':fontsize=30:fontcolor=#D94A7C:x=(w-text_w)/2:y=1770",
      '-c:v', 'libx264', '-preset', 'medium', '-crf', '21', '-r', '30', '-movflags', '+faststart',
      OUT_MP4
    ], { stdio: 'inherit' });

    const probe = execFileSync(FFPROBE, ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', OUT_MP4], { encoding: 'utf8' });
    console.log('DEMO_MP4_FFPROBE:', probe);
  } finally {
    try { proc.kill(); } catch (_e) {}
    server.close();
    try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch (_e) {}
    try { fs.rmSync(framesDir, { recursive: true, force: true }); } catch (_e) {}
  }
})();
