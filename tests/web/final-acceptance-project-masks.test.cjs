'use strict';

/*
 * Финальная приёмка 2.6.0: расширенные маски в формате .dstudio.
 *
 * Найдено на приёмке: проект сохранял кистевые и градиентные маски как `rect`
 * без штрихов (`MASK_SHAPES` знал только rect/ellipse/poly), то есть мазки
 * терялись при сохранении. Здесь проверяется, что:
 *  - библиотека масок хранит brush/linear/radial точно (штрихи, радиусы, erase);
 *  - поле шага остаётся безопасной рамкой для desktop-версии;
 *  - старые формы и старые файлы читаются как раньше;
 *  - round-trip build → parse не теряет ни одного штриха.
 *
 *   node tests/web/final-acceptance-project-masks.test.cjs
 */
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');

const ROOT = path.join(__dirname, '..', '..');
const APP = path.join(ROOT, 'docs', 'app');

function load() {
  const context = {
    console,
    Uint8Array,
    Uint32Array,
    ArrayBuffer,
    DataView,
    Blob,
    TextEncoder,
    TextDecoder,
    CompressionStream,
    DecompressionStream,
    crypto: globalThis.crypto
  };
  context.self = context;
  vm.createContext(context);
  for (const file of ['zip.js', 'project.js']) {
    const full = path.join(APP, file);
    vm.runInContext(fs.readFileSync(full, 'utf8'), context, { filename: file });
  }
  return context;
}

const MODULES = load();
const P = MODULES.DSPROJECT;

function plain(value) {
  return value === undefined || value === null ? value : JSON.parse(JSON.stringify(value));
}

let failures = 0;
let passes = 0;
function check(name, fn) {
  try {
    const result = fn();
    if (result && typeof result.then === 'function') throw new Error('async проверка должна идти через checkAsync');
    passes += 1;
    console.log(`ok   ${name}`);
  } catch (error) {
    failures += 1;
    console.error(`FAIL ${name} — ${error.message}`);
  }
}

async function checkAsync(name, fn) {
  try {
    await fn();
    passes += 1;
    console.log(`ok   ${name}`);
  } catch (error) {
    failures += 1;
    console.error(`FAIL ${name} — ${error.message}`);
  }
}

const brushStrokes = [
  { x0: 0.1, y0: 0.2, x1: 0.3, y1: 0.2, r: 0.02, hardness: 0.8, opacity: 1, flow: 1, erase: false },
  { x0: 0.3, y0: 0.2, x1: 0.5, y1: 0.25, r: 0.02, hardness: 0.8, opacity: 0.6, flow: 0.7, erase: false },
  { x0: 0.35, y0: 0.2, x1: 0.4, y1: 0.22, r: 0.015, hardness: 1, opacity: 0.5, flow: 0.5, erase: true }
];

const library = [
  { id: 1, name: 'Кисть', shape: 'brush', invert: false, strokes: brushStrokes },
  { id: 2, name: 'Линия', shape: 'linear', x1: 0.1, y1: 0.2, x2: 0.9, y2: 0.8, feather: 0.3, invert: false },
  { id: 3, name: 'Радиус', shape: 'radial', x: 0.5, y: 0.5, rx: 0.3, ry: 0.2, feather: 0.4, invert: true },
  { id: 4, name: 'Рамка', shape: 'rect', x: 0.2, y: 0.2, w: 0.05, h: 0.5, feather: 0.1, invert: false },
  { id: 5, name: 'Полигон', shape: 'poly', points: [[0.1, 0.1], [0.8, 0.1], [0.4, 0.7]], feather: 0, invert: false }
];

const pipeline = [
  {
    effect: 'color.grayscale',
    params: {},
    enabled: true,
    opacity: 1,
    blend: 'normal',
    maskId: 1,
    mask: { shape: 'brush', strokes: brushStrokes }
  },
  {
    effect: 'color.tone',
    params: { contrast: 0.2 },
    enabled: true,
    opacity: 0.8,
    blend: 'multiply',
    maskId: 2,
    mask: { shape: 'linear', x1: 0.1, y1: 0.2, x2: 0.9, y2: 0.8, feather: 0.3 }
  }
];

check('модуль проекта загружен', () => {
  assert.equal(typeof P.build, 'function');
  assert.equal(typeof P.parse, 'function');
});

check('библиотека хранит штрихи кисти точно', () => {
  const masks = plain(P.normalizeMasks(library));
  const brush = masks.find((mask) => mask.shape === 'brush');
  assert.ok(brush, 'кистевая маска потерялась');
  assert.equal(brush.strokes.length, brushStrokes.length);
  brush.strokes.forEach((stroke, index) => {
    const source = brushStrokes[index];
    assert.equal(stroke.x0, source.x0);
    assert.equal(stroke.y1, source.y1);
    assert.equal(stroke.r, source.r);
    assert.equal(stroke.opacity, source.opacity);
    assert.equal(stroke.flow, source.flow);
    assert.equal(stroke.erase, source.erase);
  });
});

check('градиенты сохраняют геометрию', () => {
  const masks = plain(P.normalizeMasks(library));
  const linear = masks.find((mask) => mask.shape === 'linear');
  const radial = masks.find((mask) => mask.shape === 'radial');
  assert.ok(linear && radial);
  assert.deepEqual([linear.x1, linear.y1, linear.x2, linear.y2], [0.1, 0.2, 0.9, 0.8]);
  assert.deepEqual([radial.x, radial.y, radial.rx, radial.ry], [0.5, 0.5, 0.3, 0.2]);
  assert.equal(radial.invert, true);
});

check('старые формы не изменились', () => {
  const masks = plain(P.normalizeMasks(library));
  const rect = masks.find((mask) => mask.shape === 'rect');
  const poly = masks.find((mask) => mask.shape === 'poly');
  assert.equal(rect.w, 0.05);
  assert.equal(poly.points.length, 3);
});

check('поле шага для web-only маски остаётся рамкой', () => {
  const steps = plain(P.pipelineToObject(pipeline).steps);
  assert.equal(steps[0].mask.shape, 'rect', 'desktop-версии нельзя отдавать незнакомую форму');
  assert.ok(steps[0].mask.w > 0 && steps[0].mask.h > 0);
  assert.equal(steps[1].mask.shape, 'rect');
  assert.equal(steps[1].opacity, 0.8);
  assert.equal(steps[1].blend, 'multiply');
});

(async () => {
  await checkAsync('build → parse возвращает штрихи и привязки', async () => {
    const built = await P.build({
      pipeline: plain(P.pipelineToObject(pipeline).steps),
      masks: plain(P.normalizeMasks(library)),
      maskBindings: [{ index: 0, maskId: 1 }, { index: 1, maskId: 2 }],
      appName: 'Dither Studio Web',
      appVersion: '2.6.0'
    });
    const bytes = built && (built.bytes || built.blob || built);
    assert.ok(bytes, 'build не вернул архив');
    const project = await P.parse(bytes);
    const masks = plain(project.masks);
    const brush = masks.find((mask) => mask.shape === 'brush');
    assert.ok(brush, 'в архиве нет кистевой маски');
    assert.equal(brush.strokes.length, 3);
    assert.equal(brush.strokes[2].erase, true);
    const linear = masks.find((mask) => mask.shape === 'linear');
    assert.ok(linear, 'в архиве нет линейной маски');
    assert.equal(linear.x2, 0.9);
    const bindings = plain(project.maskBindings || []);
    assert.equal(bindings.length, 2);
  });

  check('невалидный штрих не превращает маску во «всё изображение»', () => {
    const masks = plain(P.normalizeMasks([
      { id: 9, shape: 'brush', strokes: [{ x0: 0.1, y0: 0.1, x1: 0.2, y1: 0.2, r: 0 }] }
    ]));
    assert.equal(masks.length, 1);
    assert.equal(masks[0].shape, 'rect', 'без валидных штрихов остаётся безопасная рамка');
  });

  console.log(`\nproject masks acceptance: ${failures ? 'FAIL' : 'PASS'} (${passes} ok, ${failures} fail)`);
  process.exit(failures ? 1 : 0);
})();
