/* C3 Illustration Studio: тесты 5 новых алгоритмов, Pipeline, Timeline, Worker и .dstudio. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..', '..');

function loadCtx() {
  const ctx = {
    console,
    Uint8ClampedArray,
    Uint8Array,
    Uint16Array,
    Int32Array,
    Float32Array,
    Float64Array,
    ArrayBuffer,
    Math,
    Date,
    TextEncoder,
    TextDecoder,
    performance: { now: () => Date.now() },
    Blob: class {
      constructor(parts, opts) { this.parts = parts; this.type = (opts && opts.type) || ''; }
    },
    setTimeout,
    clearTimeout
  };
  ctx.self = ctx;
  ctx.window = ctx;
  vm.createContext(ctx);
  for (const file of ['blue-noise.js', 'algorithms.js', 'zip.js', 'project.js', 'timeline.js']) {
    vm.runInContext(fs.readFileSync(path.join(ROOT, 'docs', 'app', file), 'utf8'), ctx);
  }
  return ctx;
}

const ctx = loadCtx();
const A = ctx.DSA;
const P = ctx.DSPROJECT;
const T = ctx.DSA_TIMELINE;

const C3_IDS = [
  'illustration.pen_ink',
  'illustration.crosshatching',
  'illustration.graphite',
  'illustration.charcoal',
  'illustration.lithography'
];

function makePhoto(w, h, alpha = 255) {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const i = (y * w + x) * 4;
      const v = Math.round(((x + y) / Math.max(1, w + h - 2)) * 255);
      data[i] = v;
      data[i + 1] = (v * 0.88) | 0;
      data[i + 2] = (255 - v * 0.35) | 0;
      data[i + 3] = alpha;
    }
  }
  return { width: w, height: h, data };
}

let passes = 0;
let failures = 0;
function check(name, fn) {
  try {
    fn();
    passes += 1;
    console.log(`ok   ${name}`);
  } catch (err) {
    failures += 1;
    console.error(`FAIL ${name} — ${err && err.stack ? err.stack : err}`);
  }
}

async function checkAsync(name, fn) {
  try {
    await fn();
    passes += 1;
    console.log(`ok   ${name}`);
  } catch (err) {
    failures += 1;
    console.error(`FAIL ${name} — ${err && err.stack ? err.stack : err}`);
  }
}

check('все 5 эффектов C3 зарегистрированы в категории «Иллюстрация», webOnly и с группами', () => {
  assert.ok(Array.from(A.categories).includes('Иллюстрация'));
  for (const id of C3_IDS) {
    const def = A.effects[id];
    assert.ok(def, `missing ${id}`);
    assert.equal(def.category, 'Иллюстрация');
    assert.equal(def.webOnly, true);
    assert.ok(def.params.some((p) => Boolean(p.group)));
    assert.ok(def.params.some((p) => p.key === 'seed'));
  }
});

check('1x1, 37x29, alpha=0/128 и полностью прозрачное изображение', () => {
  for (const [w, h, alpha] of [[1, 1, 255], [37, 29, 128], [24, 24, 0]]) {
    const img = makePhoto(w, h, alpha);
    for (const id of C3_IDS) {
      const out = A.applyPipeline(img, [{ effect: id, params: {}, enabled: true }]);
      assert.equal(out.width, w);
      assert.equal(out.height, h);
      assert.equal(out.data.length, w * h * 4);
      for (let i = 3; i < out.data.length; i += 4) {
        assert.equal(out.data[i], alpha, `${id} alpha at ${w}x${h}`);
      }
      for (let i = 0; i < out.data.length; i += 1) {
        assert.ok(Number.isFinite(out.data[i]), `${id} finite byte`);
      }
    }
  }
});

check('детерминированность Seed, режимы и крайние значения параметров', () => {
  const img = makePhoto(48, 48);
  for (const id of C3_IDS) {
    const a = A.applyPipeline(img, [{ effect: id, params: { seed: 42 }, enabled: true }]);
    const b = A.applyPipeline(img, [{ effect: id, params: { seed: 42 }, enabled: true }]);
    assert.deepEqual(Array.from(a.data), Array.from(b.data), `${id} deterministic`);
  }

  // Режимы pen_ink
  const fine = A.applyPipeline(img, [{ effect: 'illustration.pen_ink', params: { style: 'fine_pen' }, enabled: true }]);
  const comic = A.applyPipeline(img, [{ effect: 'illustration.pen_ink', params: { style: 'comic_ink' }, enabled: true }]);
  assert.notDeepEqual(Array.from(fine.data), Array.from(comic.data));

  // Зависимость crosshatching от структуры (горизонтальные vs вертикальные полосы)
  const hStripes = { width: 48, height: 48, data: new Uint8ClampedArray(48 * 48 * 4) };
  const vStripes = { width: 48, height: 48, data: new Uint8ClampedArray(48 * 48 * 4) };
  for (let y = 0; y < 48; y += 1) {
    for (let x = 0; x < 48; x += 1) {
      const i = (y * 48 + x) * 4;
      const vh = ((y >> 3) & 1) ? 40 : 210;
      const vv = ((x >> 3) & 1) ? 40 : 210;
      hStripes.data[i] = hStripes.data[i + 1] = hStripes.data[i + 2] = vh;
      vStripes.data[i] = vStripes.data[i + 1] = vStripes.data[i + 2] = vv;
      hStripes.data[i + 3] = vStripes.data[i + 3] = 255;
    }
  }
  const outH = A.applyPipeline(hStripes, [{ effect: 'illustration.crosshatching', params: { hatch_mode: 'contour', curvature: 0.7 }, enabled: true }]);
  const outV = A.applyPipeline(vStripes, [{ effect: 'illustration.crosshatching', params: { hatch_mode: 'contour', curvature: 0.7 }, enabled: true }]);
  assert.notDeepEqual(Array.from(outH.data), Array.from(outV.data));
});

check('Pipeline и Timeline: многошаговый стек + анимация числовых параметров C3', () => {
  const img = makePhoto(32, 32);
  const steps = [
    { uid: 1, effect: 'illustration.graphite', params: A.defaults('illustration.graphite'), opacity: 1, blend: 'normal', enabled: true },
    { uid: 2, effect: 'illustration.pen_ink', params: A.defaults('illustration.pen_ink'), opacity: 0.45, blend: 'multiply', enabled: true }
  ];
  const animParams = T.listAnimatableParams(steps, A);
  assert.ok(animParams.some((p) => p.key === '1:pressure'));
  assert.ok(animParams.some((p) => p.key === '2:stroke_density'));

  const tl = T.normalizeTimeline({
    enabled: true,
    tracks: {
      '1:pressure': [
        { frame: 0, value: 0.3, easing: 'linear' },
        { frame: 10, value: 1.2, easing: 'linear' }
      ]
    }
  });
  const eval0 = T.evaluateStateAtFrame(steps, tl.tracks, 0, A);
  const eval1 = T.evaluateStateAtFrame(steps, tl.tracks, 10, A);
  const r0 = A.applyPipeline(img, eval0.pipeline);
  const r1 = A.applyPipeline(img, eval1.pipeline);
  assert.notDeepEqual(Array.from(r0.data), Array.from(r1.data));
});

check('worker.js: все 5 эффектов C3 выполняются через render-frame', () => {
  const messages = [];
  const wCtx = {
    console,
    Uint8ClampedArray,
    Uint8Array,
    Uint16Array,
    Int32Array,
    Float32Array,
    Float64Array,
    ArrayBuffer,
    Math,
    performance: { now: () => Date.now() },
    importScripts: (...files) => {
      for (const f of files) vm.runInContext(fs.readFileSync(path.join(ROOT, 'docs', 'app', f), 'utf8'), wCtx);
    },
    postMessage: (msg) => messages.push(msg)
  };
  wCtx.self = wCtx;
  vm.createContext(wCtx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'docs', 'app', 'worker.js'), 'utf8'), wCtx);

  const src = makePhoto(32, 32);
  C3_IDS.forEach((id, idx) => {
    const buf = new Uint8ClampedArray(src.data).buffer;
    wCtx.onmessage({
      data: {
        type: 'render-frame',
        id: idx + 1,
        width: 32,
        height: 32,
        buffer: buf,
        steps: [{ effect: id, params: {}, enabled: true, opacity: 1, blend: 'normal' }]
      }
    });
  });
  assert.equal(messages.length, C3_IDS.length);
  assert.ok(messages.every((m) => m.type === 'frame-result' && m.width === 32 && m.height === 32));
});

check('C3.1: инвалидация strokeFieldCache (разные фото одного размера, 1 локальное отличие) и очистка', () => {
  A.clearAlgorithmCaches();
  const imgA = makePhoto(96, 96);
  const imgB = makePhoto(96, 96);
  // Меняем локальный блок 12x12 в центре — старая 64-точечная выборка могла его пропустить, полный хеш обязан поймать!
  for (let y = 40; y < 52; y += 1) {
    for (let x = 40; x < 52; x += 1) {
      const i = (y * 96 + x) * 4;
      imgB.data[i] = 250; imgB.data[i + 1] = 20; imgB.data[i + 2] = 20;
    }
  }
  const outA = A.applyPipeline(imgA, [{ effect: 'illustration.crosshatching', params: { hatch_mode: 'contour', seed: 10 }, enabled: true }]);
  const outB = A.applyPipeline(imgB, [{ effect: 'illustration.crosshatching', params: { hatch_mode: 'contour', seed: 10 }, enabled: true }]);
  assert.notDeepEqual(Array.from(outA.data), Array.from(outB.data));

  // Повторный рендер с другим параметром на том же imgB переиспользует запись кэша без роста числа записей
  const beforeStats = A.getAlgorithmCacheStats();
  A.applyPipeline(imgB, [{ effect: 'illustration.crosshatching', params: { hatch_mode: 'contour', line_spacing: 9, seed: 10 }, enabled: true }]);
  const afterStats = A.getAlgorithmCacheStats();
  assert.equal(afterStats.strokeEntries, beforeStats.strokeEntries);

  // Вытеснение: прогон 4 разных изображений ограничивается maxEntries = 2
  const imgC = makePhoto(80, 80);
  const imgD = makePhoto(84, 84);
  A.applyPipeline(imgC, [{ effect: 'illustration.pen_ink', params: {}, enabled: true }]);
  A.applyPipeline(imgD, [{ effect: 'illustration.pen_ink', params: {}, enabled: true }]);
  const evictStats = A.getAlgorithmCacheStats();
  assert.ok(evictStats.strokeEntries <= 2);

  A.clearAlgorithmCaches();
  const cleared = A.getAlgorithmCacheStats();
  assert.equal(cleared.strokeEntries, 0);
  assert.equal(cleared.paperEntries, 0);
  assert.equal(cleared.strokeBytes, 0);
});

check('C3.1: сочетания C3 с Halftone, Paper, Linocut и Color Palette (сохранение альфы и blend)', () => {
  const img = makePhoto(36, 36, 180);
  const combos = [
    [
      { effect: 'illustration.pen_ink', params: {}, enabled: true },
      { effect: 'halftone.am', params: { cell: 6 }, opacity: 0.4, blend: 'multiply', enabled: true }
    ],
    [
      { effect: 'illustration.crosshatching', params: {}, enabled: true },
      { effect: 'print.paper', params: { strength: 0.35 }, opacity: 0.6, blend: 'normal', enabled: true }
    ],
    [
      { effect: 'illustration.graphite', params: {}, enabled: true },
      { effect: 'print.etching', params: {}, opacity: 0.4, blend: 'multiply', enabled: true }
    ],
    [
      { effect: 'illustration.charcoal', params: {}, enabled: true },
      { effect: 'print.linocut', params: {}, opacity: 0.5, blend: 'multiply', enabled: true }
    ],
    [
      { effect: 'illustration.lithography', params: {}, enabled: true },
      { effect: 'color.palette', params: { colors: 6 }, opacity: 1, blend: 'normal', enabled: true }
    ]
  ];
  for (const stack of combos) {
    const out = A.applyPipeline(img, stack);
    assert.equal(out.width, 36);
    assert.equal(out.height, 36);
    for (let i = 3; i < out.data.length; i += 4) {
      assert.equal(out.data[i], 180);
    }
  }
});

(async () => {
  await checkAsync('.dstudio: сохранение и восстановление всех 5 эффектов C3', async () => {
    const steps = C3_IDS.map((id, idx) => ({
      uid: idx + 1,
      effect: id,
      params: A.defaults(id),
      opacity: 0.9,
      blend: 'normal',
      enabled: true
    }));
    const built = await P.build({ name: 'c3-illustration', pipeline: steps });
    const parsed = await P.parse(built.bytes);
    assert.deepEqual(Array.from(parsed.steps.map((s) => s.effect)), C3_IDS);
  });

  console.log(`проверок пройдено: ${passes}`);
  if (failures) {
    console.error(`c3-illustration tests: ${failures} failure(s)`);
    process.exit(1);
  }
  console.log('c3-illustration tests: PASS');
})();
