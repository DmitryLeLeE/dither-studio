/* Browser QA для docs/launch/ (EN и RU) в Google Chrome и Microsoft Edge на 4 разрешениях + проверка SEO и 6 PNG. */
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
  '.webp': 'image/webp',
  '.gif': 'image/gif'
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

async function checkLaunchPage(ws, idRef, pageUrl) {
  await evalCdp(ws, 'Page.navigate', { url: pageUrl }, idRef);
  for (let i = 0; i < 30; i += 1) {
    await new Promise((r) => setTimeout(r, 150));
    const st = await evalCdp(ws, 'Runtime.evaluate', { expression: 'document.readyState', returnByValue: true }, idRef);
    if (st?.result?.value === 'complete') break;
  }
  await new Promise((r) => setTimeout(r, 250));

  // Поэтапно прокрутим страницу, чтобы lazy-картинки точно попали в viewport и загрузились в Edge и Chrome
  await evalCdp(ws, 'Runtime.evaluate', {
    expression: `(async () => {
      document.querySelectorAll('img[loading="lazy"]').forEach(img => { img.loading = 'eager'; });
      for (let y = 0; y <= document.body.scrollHeight; y += 600) {
        window.scrollTo(0, y);
        await new Promise(r => setTimeout(r, 80));
      }
      await Promise.all(Array.from(document.images).map(img => img.complete && img.naturalWidth > 0 ? Promise.resolve() : new Promise(r => { img.onload = r; img.onerror = r; setTimeout(r, 4000); })));
      window.scrollTo(0, 0);
    })()`,
    awaitPromise: true
  }, idRef);

  const seoAndImages = await evalCdp(ws, 'Runtime.evaluate', {
    expression: `(() => {
      const imgs = Array.from(document.images);
      const broken = imgs.filter(i => !i.complete || i.naturalWidth === 0).map(i => i.getAttribute('src'));
      const gif = imgs.find(i => (i.getAttribute('src') || '').includes('before-after.gif'));
      const ogImg = document.querySelector('meta[property="og:image"]')?.content || '';
      return {
        lang: document.documentElement.lang,
        title: document.title,
        description: Boolean(document.querySelector('meta[name="description"]')?.content),
        canonical: document.querySelector('link[rel="canonical"]')?.href || '',
        ogTitle: Boolean(document.querySelector('meta[property="og:title"]')?.content),
        ogDesc: Boolean(document.querySelector('meta[property="og:description"]')?.content),
        ogImg,
        favicon: Boolean(document.querySelector('link[rel="icon"]')),
        hreflangs: document.querySelectorAll('link[rel="alternate"][hreflang]').length,
        totalImages: imgs.length,
        brokenImages: broken,
        gifLoaded: Boolean(gif && gif.naturalWidth === 720 && gif.naturalHeight === 480),
        hasAppCta: Boolean(document.querySelector('a[href*="/app/"]')),
        hasGithubLink: Boolean(document.querySelector('a[href*="github.com/DmitryLeLeE/dither-studio"]')),
        hasLangSwitch: Boolean(document.querySelector('a.lang'))
      };
    })()`,
    returnByValue: true
  }, idRef);

  const viewports = [
    [1920, 1080],
    [1440, 900],
    [1280, 800],
    [390, 844]
  ];
  const responsive = [];
  for (const [width, height] of viewports) {
    await evalCdp(ws, 'Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width <= 480 }, idRef);
    await new Promise((r) => setTimeout(r, 100));
    const r = await evalCdp(ws, 'Runtime.evaluate', {
      expression: '({ overflowX: document.documentElement.scrollWidth > document.documentElement.clientWidth, scrollW: document.documentElement.scrollWidth, clientW: document.documentElement.clientWidth })',
      returnByValue: true
    }, idRef);
    responsive.push({ viewport: `${width}x${height}`, ...(r?.result?.value || {}) });
  }

  return { seoAndImages: seoAndImages?.result?.value, responsive };
}

async function runBrowser(name, exePath, baseUrl) {
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), `ds-lqa-${name}-`));
  const port = name === 'chrome' ? 9273 : 9274;
  const proc = spawn(exePath, [
    '--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${userDataDir}`,
    '--no-first-run', '--no-default-browser-check', '--disable-gpu-sandbox', 'about:blank'
  ], { stdio: 'ignore' });
  try {
    let target = null;
    for (let i = 0; i < 40; i += 1) {
      await new Promise((r) => setTimeout(r, 200));
      try {
        const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
        target = list.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
        if (target) break;
      } catch (_e) {}
    }
    const ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.addEventListener('open', res); ws.addEventListener('error', rej); });
    const idRef = { val: 0 };
    const errors = [];
    ws.addEventListener('message', (ev) => {
      const m = JSON.parse(ev.data);
      if (m.method === 'Runtime.exceptionThrown') errors.push('exception');
    });
    await evalCdp(ws, 'Runtime.enable', {}, idRef);
    await evalCdp(ws, 'Page.enable', {}, idRef);

    const en = await checkLaunchPage(ws, idRef, `${baseUrl}/launch/`);
    const ru = await checkLaunchPage(ws, idRef, `${baseUrl}/launch/ru/`);
    ws.close();
    return { name, errors, en, ru };
  } finally {
    try { proc.kill(); } catch (_e) {}
    try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch (_e) {}
  }
}

(async () => {
  const { server, port } = await startServer();
  const baseUrl = `http://127.0.0.1:${port}`;
  try {
    const chrome = await runBrowser('chrome', 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', baseUrl);
    console.log('CHROME_LAUNCH_QA:', JSON.stringify(chrome, null, 2));
    const edge = await runBrowser('edge', 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', baseUrl);
    console.log('EDGE_LAUNCH_QA:', JSON.stringify(edge, null, 2));
  } finally {
    server.close();
  }
})();
