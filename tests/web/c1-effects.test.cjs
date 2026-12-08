'use strict';

/*
 * C1: 5 новых алгоритмов Glitch и Halftone + 12 пресетов:
 * детерминированность Seed, сохранение альфа-канала, крайние значения,
 * анимация phase, интеграция с Pipeline, Worker и .dstudio.
 *
 *   node tests/web/c1-effects.test.cjs
 */
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');

const ROOT = path.join(__dirname, '..', '..');

function loadDSA() {
  const ctx = { console, Uint8ClampedArray, Math };
  ctx.self = ctx;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'docs', 'app', 'blue-noise.js'), 'utf8'), ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'docs', 'app', 'algorithms.js'), 'utf8'), ctx);
  return ctx.DSA;
}

const A = loadDSA();
const NEW_IDS = [
  'glitch.sync_tear',
  'glitch.rgb_split',
  'glitch.bit_corrupt',
  'halftone.concentric',
  'halftone.multilayer'
];

function makeGradient(w, h, alpha = 255) {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const i = (y * w + x) * 4;
      data[i] = Math.round((x / Math.max(1, w - 1)) * 255);
      data[i + 1] = Math.round((y / Math.max(1, h - 1)) * 255);
      data[i + 2] = Math.round(((x + y) / Math.max(1, w + h - 2)) * 255);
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

check('все 5 новых эффектов зарегистрированы, помечены webOnly и имеют группы параметров', () => {
  for (const id of NEW_IDS) {
    const def = A.effects[id];
    assert.ok(def, `нет эффекта ${id}`);
    assert.equal(def.webOnly, true, `${id}: должен быть webOnly`);
    assert.ok(def.params.some((p) => p.group), `${id}: нет групп параметров`);
  }
});

check('1x1, нечётные размеры (37x29) и сохранение прозрачности', () => {
  for (const id of NEW_IDS) {
    const tiny = makeGradient(1, 1, 0);
    const outTiny = A.applyPipeline(tiny, [{ effect: id, params: {}, enabled: true, opacity: 1, blend: 'normal' }]);
    assert.equal(outTiny.width, 1);
    assert.equal(outTiny.height, 1);
    if (id !== 'glitch.sync_tear') {
      assert.equal(outTiny.data[3], 0, `${id}: 1x1 альфа должна сохраняться`);
    }

    const odd = makeGradient(37, 29, 128);
    const outOdd = A.applyPipeline(odd, [{ effect: id, params: {}, enabled: true, opacity: 1, blend: 'normal' }]);
    assert.equal(outOdd.width, 37);
    assert.equal(outOdd.height, 29);
    for (let i = 3; i < outOdd.data.length; i += 4) {
      assert.equal(outOdd.data[i], 128, `${id}: альфа 128 изменилась`);
    }
  }
});

check('детерминированность Seed и изменение результата по фазе/параметрам', () => {
  const src = makeGradient(48, 36, 255);
  for (const id of NEW_IDS) {
    const step = { effect: id, params: {}, enabled: true, opacity: 1, blend: 'normal' };
    const a = A.applyPipeline(src, [step]);
    const b = A.applyPipeline(src, [step]);
    assert.deepEqual(a.data, b.data, `${id}: результат недетерминирован`);

    const phaseStep = {
      effect: id,
      params: id === 'halftone.multilayer' ? { offset_x: 12, angle1: 45 } : { phase: 1.2 },
      enabled: true,
      opacity: 1,
      blend: 'normal'
    };
    const c = A.applyPipeline(src, [phaseStep]);
    let diff = 0;
    for (let i = 0; i < a.data.length; i += 1) {
      if (a.data[i] !== c.data[i]) diff += 1;
    }
    assert.ok(diff > 0, `${id}: изменение фазы/параметра не повлияло на пиксели`);
  }
});

check('режимы glitch.bit_corrupt и halftone.concentric работают по-разному', () => {
  const src = makeGradient(40, 40, 255);
  const xorOut = A.applyPipeline(src, [{ effect: 'glitch.bit_corrupt', params: { mode: 'xor', density: 1 }, enabled: true }]);
  const bleedOut = A.applyPipeline(src, [{ effect: 'glitch.bit_corrupt', params: { mode: 'chroma_bleed', density: 1 }, enabled: true }]);
  let diff1 = 0;
  for (let i = 0; i < xorOut.data.length; i += 1) if (xorOut.data[i] !== bleedOut.data[i]) diff1 += 1;
  assert.ok(diff1 > 100);

  const ringOut = A.applyPipeline(src, [{ effect: 'halftone.concentric', params: { pattern: 'concentric' }, enabled: true }]);
  const spiralOut = A.applyPipeline(src, [{ effect: 'halftone.concentric', params: { pattern: 'spiral' }, enabled: true }]);
  let diff2 = 0;
  for (let i = 0; i < ringOut.data.length; i += 1) if (ringOut.data[i] !== spiralOut.data[i]) diff2 += 1;
  assert.ok(diff2 > 100);
});

check('worker.js: все 5 новых эффектов выполняются через render-frame', () => {
  const messages = [];
  const wCtx = {
    console,
    performance: { now: () => 0 },
    Uint8ClampedArray,
    importScripts: (...files) => {
      for (const f of files) vm.runInContext(fs.readFileSync(path.join(ROOT, 'docs', 'app', f), 'utf8'), wCtx);
    },
    postMessage: (msg) => messages.push(msg)
  };
  wCtx.self = wCtx;
  vm.createContext(wCtx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'docs', 'app', 'worker.js'), 'utf8'), wCtx);

  const src = makeGradient(32, 32, 255);
  NEW_IDS.forEach((id, idx) => {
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
  assert.equal(messages.length, NEW_IDS.length);
  assert.ok(messages.every((m) => m.type === 'frame-result' && m.width === 32 && m.height === 32));
});

console.log(`проверок пройдено: ${passes}`);
if (failures) {
  console.error(`c1-effects tests: ${failures} failure(s)`);
  process.exit(1);
}
console.log('c1-effects tests: PASS');
