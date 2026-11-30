'use strict';

/*
 * Сравнение «до/после»: разница по каналам и статистика.
 *
 *   node tests/web/compare.test.cjs
 */
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');

const root = path.join(__dirname, '..', '..');
const context = { console };
context.self = context;
vm.createContext(context);
vm.runInContext(fs.readFileSync(path.join(root, 'docs', 'app', 'compare.js'), 'utf8'), context, {
  filename: 'compare.js'
});
const C = context.DSA_COMPARE;

let failures = 0;
function check(name, fn) {
  try {
    fn();
    console.log(`ok   ${name}`);
  } catch (error) {
    failures += 1;
    console.error(`FAIL ${name} — ${error.message}`);
  }
}

function image(width, height, fill) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const i = (y * width + x) * 4;
      const [r, g, b, a] = fill(x, y);
      data[i] = r;
      data[i + 1] = g;
      data[i + 2] = b;
      data[i + 3] = a === undefined ? 255 : a;
    }
  }
  return { width, height, data };
}

check('модуль экспортирует API', () => {
  assert.ok(C);
  for (const name of ['difference', 'stats', 'describeStats']) {
    assert.equal(typeof C[name], 'function', name);
  }
  assert.equal(C.DEFAULT_GAIN, 3);
});

check('одинаковые изображения дают чёрную разницу и нулевую статистику', () => {
  const img = image(20, 10, (x) => [x * 10, 40, 200]);
  const diff = C.difference(img, img);
  assert.equal(diff.width, 20);
  assert.equal(diff.data.length, 20 * 10 * 4);
  for (let i = 0; i < diff.data.length; i += 4) {
    assert.equal(diff.data[i], 0);
    assert.equal(diff.data[i + 1], 0);
    assert.equal(diff.data[i + 2], 0);
    assert.equal(diff.data[i + 3], 255);
  }
  const stats = C.stats(img, img);
  assert.equal(stats.mean, 0);
  assert.equal(stats.max, 0);
  assert.equal(stats.changedFraction, 0);
});

check('разница усиливается и обрезается в 255', () => {
  const a = image(4, 4, () => [100, 100, 100]);
  const b = image(4, 4, () => [90, 110, 50]);
  const diff = C.difference(a, b, { gain: 2 });
  assert.equal(diff.data[0], 20); // |100-90| * 2
  assert.equal(diff.data[1], 20);
  assert.equal(diff.data[2], 100);
  const strong = C.difference(a, b, { gain: 16 });
  assert.equal(strong.data[2], 255); // 50 * 16 > 255
});

check('по умолчанию усиление 3, мусор в опциях не ломает', () => {
  const a = image(2, 2, () => [10, 10, 10]);
  const b = image(2, 2, () => [0, 0, 0]);
  assert.equal(C.difference(a, b).data[0], 30);
  assert.equal(C.difference(a, b, { gain: 0 }).data[0], 10);
  assert.equal(C.difference(a, b, { gain: 'abc' }).data[0], 10);
  assert.equal(C.difference(a, b, { gain: 99 }).data[0], 160);
});

check('статистика считает среднюю, максимум и долю изменённых', () => {
  const a = image(4, 4, (x, y) => (x < 2 ? [100, 100, 100] : [0, 0, 0]));
  const b = image(4, 4, (x, y) => (x < 2 ? [90, 100, 100] : [0, 0, 0]));
  const stats = C.stats(a, b);
  assert.equal(stats.pixels, 16);
  assert.equal(stats.max, 10);
  assert.equal(stats.mean, (10 * 8) / 16);
  assert.equal(stats.changedFraction, 0.5);
  assert.ok(C.describeStats(stats).includes('изменено 50%'));
});

check('разные размеры и пустые картинки дают понятную ошибку', () => {
  const a = image(4, 4, () => [0, 0, 0]);
  const b = image(5, 4, () => [0, 0, 0]);
  assert.throws(() => C.difference(a, b), /Размеры не совпадают/);
  assert.throws(() => C.stats(null, b), /Нет результата/);
  assert.throws(() => C.stats(a, null), /Нет оригинала/);
});

check('альфа результата не зависит от альфы оригинала', () => {
  const a = image(2, 2, () => [50, 50, 50, 255]);
  const b = image(2, 2, () => [50, 50, 50, 10]);
  const diff = C.difference(a, b);
  assert.equal(diff.data[0], 0);
  assert.equal(diff.data[3], 255);
});

check('результат детерминирован', () => {
  const a = image(8, 8, (x, y) => [x * 30, y * 30, 128]);
  const b = image(8, 8, (x, y) => [y * 30, x * 30, 128]);
  assert.deepEqual(Array.from(C.difference(a, b).data), Array.from(C.difference(a, b).data));
});

if (failures) {
  console.error(`compare tests: ${failures} failure(s)`);
  process.exit(1);
}
console.log('compare tests: PASS');
