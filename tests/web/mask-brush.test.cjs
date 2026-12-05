'use strict';

/*
 * Brush Mask Studio: штрихи, сглаживание, ручки градиентов и параметры
 * непрозрачности/потока в движке масок. Модель без DOM.
 *
 *   node tests/web/mask-brush.test.cjs
 */
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');

const root = path.join(__dirname, '..', '..');
const context = { console };
context.self = context;
vm.createContext(context);
vm.runInContext(fs.readFileSync(path.join(root, 'docs', 'app', 'algorithms.js'), 'utf8'), context, {
  filename: 'algorithms.js'
});
vm.runInContext(fs.readFileSync(path.join(root, 'docs', 'app', 'mask-brush.js'), 'utf8'), context, {
  filename: 'mask-brush.js'
});
const A = context.DSA;
const B = context.DSA_MASK_BRUSH;

let failures = 0;
let passes = 0;
function check(name, fn) {
  try {
    fn();
    passes += 1;
    console.log(`ok   ${name}`);
  } catch (error) {
    failures += 1;
    console.error(`FAIL ${name} — ${error.message}`);
  }
}

function line(length) {
  const points = [];
  for (let i = 0; i <= length; i += 1) points.push({ x: i / length, y: 0.5, pressure: null });
  return points;
}

check('модуль экспортирует модель', () => {
  assert.equal(typeof B.segmentsFromPoints, 'function');
  assert.equal(typeof B.gradientFromDrag, 'function');
  assert.ok(B.summarize({ strokes: [] }));
});

check('траектория превращается в капсулы с параметрами кисти', () => {
  const segments = B.segmentsFromPoints(line(40), { radius: 0.02, hardness: 0.7, opacity: 0.8, flow: 0.6, spacing: 0.8 });
  assert.ok(segments.length > 1);
  segments.forEach((segment) => {
    assert.ok(segment.r > 0);
    assert.equal(segment.hardness, 0.7);
    assert.equal(segment.opacity, 0.8);
    assert.equal(segment.flow, 0.6);
    assert.equal(segment.erase, false);
  });
});

check('короткий мазок из двух точек не пропадает', () => {
  const segments = B.segmentsFromPoints([{ x: 0.2, y: 0.2 }, { x: 0.21, y: 0.2 }], { radius: 0.05 });
  assert.equal(segments.length, 1);
});

check('ластик помечает штрихи erase', () => {
  const segments = B.segmentsFromPoints(line(10), { radius: 0.03, erase: true });
  assert.ok(segments.every((segment) => segment.erase === true));
});

check('больший интервал даёт меньше капсул', () => {
  const dense = B.segmentsFromPoints(line(60), { radius: 0.02, spacing: 0.2 }).length;
  const sparse = B.segmentsFromPoints(line(60), { radius: 0.02, spacing: 1.8 }).length;
  assert.ok(sparse < dense, `${sparse} должно быть меньше ${dense}`);
});

check('сглаживание убирает дрожание траектории', () => {
  const raw = [];
  for (let i = 0; i <= 20; i += 1) raw.push({ x: i / 20, y: 0.5 + (i % 2 ? 0.06 : -0.06) });
  const smooth = B.smoothPoints(raw, 0.6);
  const deviation = (points) => points.reduce((sum, point) => sum + Math.abs(point.y - 0.5), 0) / points.length;
  assert.ok(deviation(smooth) < deviation(raw), 'сглаженная линия ближе к прямой');
});

check('масштаб штрихов расширяет и сжимает радиусы', () => {
  const strokes = [{ r: 0.02 }, { r: 0.1 }];
  assert.equal(B.scaleStrokes(strokes, 2)[0].r, 0.04);
  assert.equal(B.scaleStrokes(strokes, 0.5)[1].r, 0.05);
  assert.equal(B.scaleStrokes(strokes, 100)[1].r, 0.5, 'радиус ограничен');
});

check('линейный градиент строится из протяжки и зажат в кадр', () => {
  const geometry = B.gradientFromDrag('linear', { x: -0.2, y: 0.5 }, { x: 1.4, y: 0.5 }, { feather: 0.4 });
  assert.equal(geometry.shape, 'linear');
  assert.equal(geometry.x1, 0);
  assert.equal(geometry.x2, 1);
  assert.equal(geometry.feather, 0.4);
});

check('радиальный градиент считает радиусы по протяжке', () => {
  const geometry = B.gradientFromDrag('radial', { x: 0.5, y: 0.5 }, { x: 0.8, y: 0.6 });
  assert.equal(geometry.shape, 'radial');
  assert.ok(Math.abs(geometry.rx - 0.3) < 1e-6);
  assert.ok(Math.abs(geometry.ry - 0.1) < 1e-6);
});

check('ручки градиента двигаются и находятся попаданием', () => {
  const geometry = B.gradientFromDrag('linear', { x: 0, y: 0 }, { x: 1, y: 0 });
  assert.equal(B.hitHandle(geometry, { x: 0.01, y: 0.02 }, 0.04), 'start');
  assert.equal(B.hitHandle(geometry, { x: 0.5, y: 0.5 }, 0.04), null);
  const moved = B.moveHandle(geometry, 'end', { x: 0.4, y: 0.7 });
  assert.equal(moved.x2, 0.4);
  assert.equal(moved.y2, 0.7);
  assert.equal(geometry.x2, 1, 'исходная геометрия не меняется');
});

check('ручка радиуса меняет rx, не трогая центр', () => {
  const geometry = B.gradientFromDrag('radial', { x: 0.5, y: 0.5 }, { x: 0.7, y: 0.5 });
  const moved = B.moveHandle(geometry, 'rx', { x: 0.9, y: 0.5 });
  assert.ok(Math.abs(moved.rx - 0.4) < 1e-6);
  assert.equal(moved.x, 0.5);
});

check('размер кисти в пикселях переводится в долю кадра', () => {
  assert.ok(Math.abs(B.radiusFromPixels(100, 1000, 800) - 0.0625) < 1e-6);
  assert.equal(B.radiusFromPixels(10, 1000, 800), B.radiusFromPixels(10, 800, 1000), 'короткая сторона одна');
});

check('сводка считает штрихи', () => {
  const summary = B.summarize({ strokes: [{ x0: 0, y0: 0, x1: 0.5, y1: 0, r: 0.01 }, { x0: 0, y0: 0, x1: 0.1, y1: 0, r: 0.02 }] });
  assert.equal(summary.strokes, 2);
  assert.ok(summary.area > 0 && summary.area <= 1);
});

/* --- движок: opacity/flow в штрихах ------------------------------------- */

function brushAlpha(stroke) {
  const mask = { shape: 'brush', invert: false, strokes: [Object.assign({ x0: 0.2, y0: 0.5, x1: 0.8, y1: 0.5, r: 0.2, hardness: 1 }, stroke)] };
  const field = A.maskAlphaField(mask, 64, 64);
  return field[32 * 64 + 32];
}

check('старый штрих без opacity/flow считается как раньше', () => {
  const legacy = brushAlpha({});
  const full = brushAlpha({ opacity: 1, flow: 1 });
  assert.ok(Math.abs(legacy - 1) < 1e-6);
  assert.ok(Math.abs(legacy - full) < 1e-6);
});

check('непрозрачность снижает альфу штриха', () => {
  assert.ok(brushAlpha({ opacity: 0.5 }) < 0.6);
  assert.ok(brushAlpha({ opacity: 1 }) > 0.99);
});

check('поток снижает альфу штриха', () => {
  assert.ok(brushAlpha({ flow: 0.4 }) < 0.5);
});

check('ластик с непрозрачностью стирает частично', () => {
  const mask = {
    shape: 'brush',
    invert: false,
    strokes: [
      { x0: 0.2, y0: 0.5, x1: 0.8, y1: 0.5, r: 0.2, hardness: 1 },
      { x0: 0.2, y0: 0.5, x1: 0.8, y1: 0.5, r: 0.2, hardness: 1, erase: true, opacity: 0.5 }
    ]
  };
  const field = A.maskAlphaField(mask, 64, 64);
  const value = field[32 * 64 + 32];
  assert.ok(value > 0.3 && value < 0.7, `частичное стирание дало ${value}`);
});

check('за пределами штриха альфа нулевая', () => {
  const mask = { shape: 'brush', invert: false, strokes: [{ x0: 0.2, y0: 0.2, x1: 0.3, y1: 0.2, r: 0.05, hardness: 1 }] };
  const field = A.maskAlphaField(mask, 64, 64);
  assert.equal(field[50 * 64 + 50], 0);
});

console.log(`\nmask-brush tests: ${failures ? 'FAIL' : 'PASS'} (${passes} ok, ${failures} fail)`);
process.exit(failures ? 1 : 0);
