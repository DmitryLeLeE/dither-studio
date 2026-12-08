'use strict';

/*
 * C2 Printmaking Studio: 4 новых печатных алгоритма (Screen Print, Etching,
 * Linocut, Letterpress) + общий материал бумаги, RGBA, Seed, Worker и .dstudio.
 *
 *   node tests/web/c2-printmaking.test.cjs
 */
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');

const ROOT = path.join(__dirname, '..', '..');

function loadCtx() {
  const ctx = {
    console,
    TextEncoder,
    TextDecoder,
    Uint8Array,
    Uint8ClampedArray,
    Float32Array,
    Int32Array,
    ArrayBuffer,
    Math,
    Date,
    crypto: {
      subtle: {
        digest: async (_alg, bytes) => {
          const buf = Buffer.from(bytes.buffer || bytes, bytes.byteOffset || 0, bytes.byteLength);
          return crypto.createHash('sha256').update(buf).digest();
        }
      }
    }
  };
  ctx.self = ctx;
  ctx.window = ctx;
  vm.createContext(ctx);
  for (const file of ['blue-noise.js', 'algorithms.js', 'zip.js', 'project.js']) {
    vm.runInContext(fs.readFileSync(path.join(ROOT, 'docs', 'app', file), 'utf8'), ctx);
  }
  return ctx;
}

const ctx = loadCtx();
const A = ctx.DSA;
const P = ctx.DSPROJECT;

const C2_IDS = ['print.screen_print', 'print.etching', 'print.linocut', 'print.letterpress'];

function makePhoto(w, h, alpha = 255) {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const i = (y * w + x) * 4;
      const v = Math.round(((x + y) / Math.max(1, w + h - 2)) * 255);
      data[i] = v;
      data[i + 1] = (v * 0.85) | 0;
      data[i + 2] = (255 - v * 0.4) | 0;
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
    console.error(`FAIL ${name} — ${err.message}`);
  }
}

async function checkAsync(name, fn) {
  try {
    await fn();
    passes += 1;
    console.log(`ok   ${name}`);
  } catch (err) {
    failures += 1;
    console.error(`FAIL ${name} — ${err.message}`);
  }
}

check('все 4 эффекта C2 зарегистрированы в категории «Печать», webOnly и с группами', () => {
  for (const id of C2_IDS) {
    const def = A.effects[id];
    assert.ok(def, `нет эффекта ${id}`);
    assert.equal(def.category, 'Печать');
    assert.equal(def.webOnly, true);
    assert.ok(def.params.some((p) => p.group), `${id}: нет групп параметров`);
  }
});

check('1x1, 37x29 и сохранение прозрачности (alpha 0 и 128)', () => {
  for (const id of C2_IDS) {
    const tiny = makePhoto(1, 1, 0);
    const outTiny = A.applyPipeline(tiny, [{ effect: id, params: {}, enabled: true }]);
    assert.equal(outTiny.width, 1);
    assert.equal(outTiny.height, 1);
    assert.equal(outTiny.data[3], 0);

    const odd = makePhoto(37, 29, 128);
    const outOdd = A.applyPipeline(odd, [{ effect: id, params: {}, enabled: true }]);
    assert.equal(outOdd.width, 37);
    assert.equal(outOdd.height, 29);
    for (let i = 3; i < outOdd.data.length; i += 4) {
      assert.equal(outOdd.data[i], 128, `${id}: альфа изменилась`);
    }
  }
});

check('детерминированность Seed, влияние бумаги и режимов', () => {
  const src = makePhoto(48, 48, 255);
  for (const id of C2_IDS) {
    const a = A.applyPipeline(src, [{ effect: id, params: { seed: 77 }, enabled: true }]);
    const b = A.applyPipeline(src, [{ effect: id, params: { seed: 77 }, enabled: true }]);
    assert.deepEqual(a.data, b.data, `${id}: недетерминирован`);

    const noPaper = A.applyPipeline(src, [{ effect: id, params: { paper_influence: 0 }, enabled: true }]);
    const hiPaper = A.applyPipeline(src, [{ effect: id, params: { paper_influence: 0.9 }, enabled: true }]);
    let diff = 0;
    for (let i = 0; i < noPaper.data.length; i += 1) if (noPaper.data[i] !== hiPaper.data[i]) diff += 1;
    assert.ok(diff > 10, `${id}: paper_influence не влияет на результат`);
  }

  const lino = A.applyPipeline(src, [{ effect: 'print.linocut', params: { carve_mode: 'linocut' }, enabled: true }]);
  const rough = A.applyPipeline(src, [{ effect: 'print.linocut', params: { carve_mode: 'rough_relief' }, enabled: true }]);
  let linoDiff = 0;
  for (let i = 0; i < lino.data.length; i += 1) if (lino.data[i] !== rough.data[i]) linoDiff += 1;
  assert.ok(linoDiff > 10, 'режимы print.linocut должны отличаться');
});

check('worker.js: все 4 эффекта C2 выполняются через render-frame', () => {
  const messages = [];
  const wCtx = {
    console,
    performance: { now: () => 0 },
    Uint8ClampedArray,
    Float32Array,
    Int32Array,
    importScripts: (...files) => {
      for (const f of files) vm.runInContext(fs.readFileSync(path.join(ROOT, 'docs', 'app', f), 'utf8'), wCtx);
    },
    postMessage: (msg) => messages.push(msg)
  };
  wCtx.self = wCtx;
  vm.createContext(wCtx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'docs', 'app', 'worker.js'), 'utf8'), wCtx);

  const src = makePhoto(32, 32, 255);
  C2_IDS.forEach((id, idx) => {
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
  assert.equal(messages.length, C2_IDS.length);
  assert.ok(messages.every((m) => m.type === 'frame-result' && m.width === 32 && m.height === 32));
});

check('C2.1: paper_influence = 0 и нестандартные размеры (1x1, 37x29) для всех 4 эффектов', () => {
  for (const [w, h] of [[1, 1], [37, 29]]) {
    const img = makePhoto(w, h, 128);
    for (const id of C2_IDS) {
      const out = A.applyPipeline(img, [{ effect: id, params: { paper_influence: 0 }, enabled: true }]);
      assert.equal(out.width, w);
      assert.equal(out.height, h);
      assert.equal(out.data.length, w * h * 4);
      for (let i = 3; i < out.data.length; i += 4) {
        assert.equal(out.data[i], img.data[i], `${id} alpha at ${w}x${h}`);
      }
    }
  }
});

check('C2.1: LRU-кэш buildPaperField вытесняет старые записи и сохраняет детерминизм', () => {
  const img = makePhoto(64, 64);
  const first = A.applyPipeline(img, [{ effect: 'print.screen_print', params: { seed: 10001 }, enabled: true }]);
  for (let s = 10002; s <= 10012; s += 1) {
    A.applyPipeline(img, [{ effect: 'print.screen_print', params: { seed: s }, enabled: true }]);
  }
  const afterEvict = A.applyPipeline(img, [{ effect: 'print.screen_print', params: { seed: 10001 }, enabled: true }]);
  assert.deepEqual(Array.from(afterEvict.data), Array.from(first.data));
});

(async () => {
  await checkAsync('.dstudio: сохранение и восстановление всех 4 эффектов C2', async () => {
    const steps = C2_IDS.map((id, idx) => ({
      uid: idx + 1,
      effect: id,
      params: A.defaults(id),
      opacity: 0.9,
      blend: 'normal',
      enabled: true
    }));
    const built = await P.build({ name: 'c2-print', pipeline: steps });
    const parsed = await P.parse(built.bytes);
    assert.deepEqual(Array.from(parsed.steps.map((s) => s.effect)), C2_IDS);
  });

  console.log(`проверок пройдено: ${passes}`);
  if (failures) {
    console.error(`c2-printmaking tests: ${failures} failure(s)`);
    process.exit(1);
  }
  console.log('c2-printmaking tests: PASS');
})();
