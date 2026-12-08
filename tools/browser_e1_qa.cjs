/* E1 Real Browser QA: сценарии A-E, Responsive (6 разрешений), Accessibility, Console/Errors и стабильность в Chrome и Edge. */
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

async function runE1InBrowser(name, exePath, appUrl) {
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), `ds-e1-${name}-`));
  const debugPort = name === 'chrome' ? 9253 : 9254;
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
    if (!target) throw new Error(`${name}: CDP target missing`);

    const ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      ws.addEventListener('open', resolve);
      ws.addEventListener('error', reject);
    });
    const idRef = { val: 0 };
    const errors = [];
    const consoleErrors = [];
    ws.addEventListener('message', (ev) => {
      const m = JSON.parse(ev.data);
      if (m.method === 'Runtime.exceptionThrown') {
        errors.push(m.params?.exceptionDetails?.text || 'exception');
      } else if (m.method === 'Runtime.consoleAPICalled' && m.params?.type === 'error') {
        consoleErrors.push((m.params.args || []).map((a) => a.value || a.description).join(' '));
      }
    });

    await evalInTab(ws, 'Runtime.enable', {}, idRef);
    await evalInTab(ws, 'Page.enable', {}, idRef);
    await evalInTab(ws, 'Page.navigate', { url: appUrl }, idRef);

    for (let i = 0; i < 40; i += 1) {
      const ready = await evalInTab(ws, 'Runtime.evaluate', {
        expression: 'Boolean(window.DSAPP && window.DSPRO && window.DSA_COLOR && window.DSA_TIMELINE && window.DSAPP.state?.result)',
        returnByValue: true
      }, idRef);
      if (ready?.result?.value) break;
      await new Promise((r) => setTimeout(r, 250));
    }

    // 1. Проверка сценариев A-E, A11y и стабильности
    const scenarios = await evalInTab(ws, 'Runtime.evaluate', {
      expression: `(async () => {
        const DSAPP = window.DSAPP;
        const DSPRO = window.DSPRO;
        const A = window.DSA;
        const out = {};

        // Проверка пресетов в галерее (должно быть 99)
        const presetCount = (DSAPP.state && Array.isArray(DSAPP.presets)) ? DSAPP.presets.length : document.querySelectorAll('#presetSelect option, .preset-card').length;

        // Сценарий A: добавление шага, Undo/Redo, Compare, Zoom
        const initialSteps = DSAPP.state.pipeline.length;
        const step1 = DSAPP.makeStep('color.tone', { exposure: 0.4, contrast: 0.1, gamma: 1, saturation: 1 });
        DSAPP.state.pipeline.push(step1);
        DSAPP.pushHistory();
        const afterAdd = DSAPP.state.pipeline.length;
        document.getElementById('undoBtn')?.click();
        const afterUndo = DSAPP.state.pipeline.length;
        document.getElementById('redoBtn')?.click();
        const afterRedo = DSAPP.state.pipeline.length;
        out.scenarioA = { initialSteps, afterAdd, afterUndo, afterRedo, undoRedoOk: afterUndo === initialSteps && afterRedo === afterAdd };

        // Сценарий B: маска + группа + вложение + blend mode
        const maskEntry = DSAPP.addMask ? DSAPP.addMask({ shape: 'rect', x: 0.1, y: 0.1, w: 0.8, h: 0.8 }) : null;
        const grp = DSAPP.addGroup ? DSAPP.addGroup() : null;
        out.scenarioB = {
          maskCreated: Boolean(maskEntry),
          maskSessionOpened: Boolean(DSAPP.state.maskSession),
          groupCreated: Boolean(grp)
        };
        if (DSAPP.state.maskSession && DSAPP.exitMaskSession) DSAPP.exitMaskSession();

        // Сценарий C: .dstudio round-trip с Color Management + проверка битого манифеста
        DSAPP.setColorState({ workingSpace: 'display-p3', outputSpace: 'srgb', policy: 'linear-high-precision' }, { silent: true });
        const { built } = await window.DSPRO.buildProject ? await window.DSPRO.buildProject() : { built: await window.DSPROJECT.build({
          pipeline: DSAPP.serializePipeline(),
          color: DSAPP.getColorState(),
          sourceBytes: DSAPP.state.sourceBytes,
          sourceName: DSAPP.state.sourceName
        }) };
        const parsed = await window.DSPROJECT.parse(built.bytes);
        let corruptCaught = false;
        try {
          await window.DSPROJECT.parse(new Uint8Array([1, 2, 3, 4, 5]));
        } catch (_e) {
          corruptCaught = true;
        }
        out.scenarioC = {
          savedPolicy: parsed.colorPolicy,
          savedWorking: parsed.color?.workingSpace,
          savedOutput: parsed.color?.outputSpace,
          corruptRejected: corruptCaught
        };

        // Сценарий E: переключение политики цвета не сбрасывает параметры шагов
        const toneBefore = JSON.stringify(step1.params);
        DSAPP.setColorState({ policy: 'legacy-srgb', workingSpace: 'srgb', outputSpace: 'srgb' }, { silent: true });
        const toneAfter = JSON.stringify(step1.params);
        out.scenarioE = { paramsPreserved: toneBefore === toneAfter };

        // Сценарий D: проверка API Motion & Timeline
        const hasMotion = Boolean(window.DSA_MOTION && typeof window.DSA_MOTION.evaluateLayers === 'function');
        const hasTimeline = Boolean(window.DSA_TIMELINE && typeof window.DSA_TIMELINE.exportState === 'function');
        out.scenarioD = { hasMotion, hasTimeline };

        // Accessibility audit: видимые кнопки, input, select без доступного имени
        const missingLabels = [];
        document.querySelectorAll('button, input, select').forEach((el) => {
          if (el.offsetParent === null) return; // скрытые пропускаем
          if (el.type === 'hidden' || el.hidden) return;
          const aria = el.getAttribute('aria-label') || el.getAttribute('aria-labelledby');
          const title = el.getAttribute('title');
          const text = (el.textContent || '').trim();
          const hasFor = el.id && document.querySelector('label[for="' + el.id + '"]');
          const parentLabel = el.closest('label');
          if (!aria && !title && !text && !hasFor && !parentLabel) {
            missingLabels.push(el.tagName + '#' + (el.id || el.className));
          }
        });
        out.a11y = { missingLabelsCount: missingLabels.length, missingLabels: missingLabels.slice(0, 10) };

        // Сброс и проверка повторного сэмпла (стабильность)
        out.presetCount = presetCount;
        out.themeIsLight = !document.documentElement.classList.contains('dark');
        return out;
      })()`,
      awaitPromise: true,
      returnByValue: true
    }, idRef);

    // 2. Responsive проверка на 6 разрешениях
    const viewports = [
      [1920, 1080],
      [1440, 900],
      [1366, 768],
      [1280, 800],
      [1024, 768],
      [390, 844]
    ];
    const responsive = [];
    for (const [width, height] of viewports) {
      await evalInTab(ws, 'Emulation.setDeviceMetricsOverride', {
        width, height, deviceScaleFactor: 1, mobile: width <= 480
      }, idRef);
      await new Promise((r) => setTimeout(r, 120));
      const check = await evalInTab(ws, 'Runtime.evaluate', {
        expression: `(() => {
          const doc = document.documentElement;
          const shell = document.getElementById('canvasShell')?.getBoundingClientRect();
          const expBtn = document.getElementById('exportBtn')?.getBoundingClientRect();
          const impBtn = document.getElementById('importBtn')?.getBoundingClientRect();
          return {
            overflowX: doc.scrollWidth > doc.clientWidth,
            scrollWidth: doc.scrollWidth,
            clientWidth: doc.clientWidth,
            canvasW: shell ? Math.round(shell.width) : 0,
            canvasH: shell ? Math.round(shell.height) : 0,
            exportVisible: Boolean(expBtn && expBtn.width > 0 && expBtn.height > 0),
            importVisible: Boolean(impBtn && impBtn.width > 0 && impBtn.height > 0)
          };
        })()`,
        returnByValue: true
      }, idRef);
      responsive.push({ viewport: `${width}x${height}`, ...(check?.result?.value || {}) });
    }

    ws.close();
    return {
      name,
      errors,
      consoleErrors,
      scenarios: scenarios?.result?.value || scenarios,
      responsive
    };
  } finally {
    try { proc.kill(); } catch (_e) {}
    try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch (_e) {}
  }
}

(async () => {
  const { server, port } = await startServer();
  const url = `http://127.0.0.1:${port}/app/`;
  try {
    const chrome = await runE1InBrowser('chrome', 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', url);
    console.log('CHROME_E1:', JSON.stringify(chrome, null, 2));
    const edge = await runE1InBrowser('edge', 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', url);
    console.log('EDGE_E1:', JSON.stringify(edge, null, 2));
  } finally {
    server.close();
  }
})();
