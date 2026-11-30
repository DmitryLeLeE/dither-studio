'use strict';

/*
 * Гистограмма, автоуровни и эффект «Уровни».
 *
 *   node tests/web/histogram.test.cjs
 */
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');

const root = path.join(__dirname, '..', '..');
const context = { console, TextEncoder, TextDecoder, Uint8ClampedArray, Uint32Array, Math };
context.self = context;
vm.createContext(context);
vm.runInContext(fs.readFileSync(path.join(root, 'docs', 'app', 'histogram.js'), 'utf8'), context, {
  filename: 'histogram.js'
});
vm.runInContext(fs.readFileSync(path.join(root, 'docs', 'app', 'algorithms.js'), 'utf8'), context, {
  filename: 'algorithms.js'
});
const H = context.DSA_HIST;
const A = context.DSA;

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

/* Картинка из массива [r,g,b] на точку. */
function imageOf(pixels) {
  const data = new Uint8ClampedArray(pixels.length * 4);
  pixels.forEach(([r, g, b], index) => {
    data[index * 4] = r;
    data[index * 4 + 1] = g;
    data[index * 4 + 2] = b;
    data[index * 4 + 3] = 255;
  });
  return { width: pixels.length, height: 1, data };
}

function flat(value, count) {
  return Array.from({ length: count }, () => [value, value, value]);
}

const gray = (value) => imageOf(flat(value, 4)).data[0];
const levelsFor = () => A.effects['color.levels'].params.reduce((acc, param) => {
  acc[param.key] = param.default;
  return acc;
}, {});

function applyLevels(pixels, params) {
  const settings = Object.assign(levelsFor(), params);
  return A.effects['color.levels'].apply(imageOf(pixels), settings);
}

const channelOf = (result, index, offset) => result.data[index * 4 + offset];

check('модуль и эффект зарегистрированы', () => {
  for (const name of ['compute', 'suggestLevels', 'columns', 'describe']) {
    assert.equal(typeof H[name], 'function', name);
  }
  assert.ok(A.effects['color.levels'], 'нет эффекта color.levels');
  assert.equal(A.effects['color.levels'].webOnly, true);
  assert.equal(A.effects['color.levels'].category, 'Цвет');
});

check('корзины считают все пиксели', () => {
  const image = imageOf([[0, 0, 0], [255, 255, 255], [128, 128, 128], [128, 128, 128]]);
  const hist = H.compute(image);
  const total = [...hist.luma].reduce((sum, value) => sum + value, 0);
  assert.equal(total, 4);
  assert.equal(hist.stats.pixels, 4);
  assert.equal(hist.luma[0], 1);
  assert.equal(hist.luma[255], 1);
  assert.equal(hist.luma[128], 2);
});

check('статистика: min, max, среднее, медиана', () => {
  const image = imageOf(flat(0, 2).concat(flat(100, 2)));
  const { stats } = H.compute(image);
  assert.equal(stats.min, 0);
  assert.equal(stats.max, 100);
  assert.equal(stats.mean, 50);
  // Медиана — нижняя: значение, на котором накоплено не меньше половины пикселей.
  assert.equal(stats.median, 0, 'нижняя медиана при 50/50 — ноль');
  assert.equal(stats.range, 100);
  assert.equal(stats.unique, 2);
});

check('срез теней и светов считается в процентах', () => {
  const image = imageOf(flat(0, 1).concat(flat(255, 1)).concat(flat(120, 2)));
  const { stats } = H.compute(image);
  assert.equal(stats.clippedBlack, 25);
  assert.equal(stats.clippedWhite, 25);
});

check('каналы считаются отдельно', () => {
  const image = imageOf([[255, 0, 0], [0, 255, 0]]);
  const hist = H.compute(image);
  assert.equal(hist.red[255], 1);
  assert.equal(hist.green[255], 1);
  assert.equal(hist.blue[255], 0);
  assert.equal(hist.stats.meanR, 127.5);
});

check('подпись описывает срезы и узкий диапазон', () => {
  const dark = H.compute(imageOf(flat(0, 1).concat(flat(250, 1)).concat(flat(60, 8))));
  const text = H.describe(dark.stats);
  assert.ok(text.includes('яркость'), text);
  const narrow = H.compute(imageOf(flat(100, 4).concat(flat(120, 4))));
  assert.ok(H.describe(narrow.stats).includes('узкий диапазон'), H.describe(narrow.stats));
});

check('автоуровни отбрасывают выбросы по краям', () => {
  // 200 пикселей середины и по одному выбросу в крайних точках
  const pixels = flat(0, 1).concat(flat(128, 200)).concat(flat(255, 1));
  const hist = H.compute(imageOf(pixels));
  // Отсечка 2 %: одиночный выброс (0,5 % пикселей) отбрасывается, середина остаётся.
  const { black, white } = H.suggestLevels(hist, 0.02);
  assert.ok(black > 0.4 && black < 0.6, `чёрная точка ${black}`);
  assert.ok(white > 0.4 && white <= 0.6, `белая точка ${white}`);
  assert.ok(white > black);
});

check('малая отсечка оставляет одиночный выброс', () => {
  const pixels = flat(0, 1).concat(flat(128, 200)).concat(flat(255, 1));
  const hist = H.compute(imageOf(pixels));
  const { black, white } = H.suggestLevels(hist, 0.001);
  assert.equal(black, 0, 'выброс в нуле остаётся чёрной точкой');
  assert.ok(white > 0.4, `белая точка ${white}`);
});

check('колонки сохраняют пики', () => {
  const bins = new Uint32Array(256);
  bins[10] = 5;
  bins[200] = 9;
  const columns = H.columns(bins, 64);
  assert.equal(columns.length, 64);
  assert.equal(Math.max(...columns), 9);
  assert.equal(columns.reduce((sum, value) => sum + value, 0), 14);
});

check('колонки в один столбец дают общий максимум', () => {
  const bins = new Uint32Array(256);
  bins[3] = 2;
  bins[4] = 7;
  assert.deepEqual(Array.from(H.columns(bins, 1)), [7]);
});

check('уровни по умолчанию не меняют картинку', () => {
  const pixels = [[0, 0, 0], [77, 128, 200], [255, 255, 255]];
  const result = applyLevels(pixels, {});
  pixels.forEach(([r, g, b], index) => {
    assert.ok(Math.abs(channelOf(result, index, 0) - r) <= 1, `R ${index}`);
    assert.ok(Math.abs(channelOf(result, index, 1) - g) <= 1, `G ${index}`);
    assert.ok(Math.abs(channelOf(result, index, 2) - b) <= 1, `B ${index}`);
  });
});

check('чёрная и белая точки растягивают диапазон', () => {
  const result = applyLevels([[64, 64, 64], [192, 192, 192]], { black: 0.25, white: 0.75 });
  assert.ok(channelOf(result, 0, 0) <= 2, `тень стала ${channelOf(result, 0, 0)}`);
  assert.ok(channelOf(result, 1, 0) >= 253, `свет стала ${channelOf(result, 1, 0)}`);
});

check('гамма больше единицы поднимает середину', () => {
  const neutral = applyLevels([[128, 128, 128]], {});
  const bright = applyLevels([[128, 128, 128]], { gamma: 2 });
  assert.ok(channelOf(bright, 0, 0) > channelOf(neutral, 0, 0) + 20,
    `${channelOf(neutral, 0, 0)} → ${channelOf(bright, 0, 0)}`);
});

check('канал правится по отдельности', () => {
  const result = applyLevels([[128, 128, 128]], { gamma: 2, channel: 'r' });
  assert.ok(channelOf(result, 0, 0) > 160, 'красный поднялся');
  assert.ok(Math.abs(channelOf(result, 0, 1) - 128) <= 1, 'зелёный не тронут');
  assert.ok(Math.abs(channelOf(result, 0, 2) - 128) <= 1, 'синий не тронут');
});

check('уровни монотонны: светлее вход — не темнее выход', () => {
  let previous = -1;
  for (let value = 0; value < 256; value += 1) {
    const result = applyLevels([[value, value, value]], { black: 0.1, white: 0.9, gamma: 1.4 });
    const out = channelOf(result, 0, 0);
    assert.ok(out >= previous, `на ${value} выход ${out} < ${previous}`);
    previous = out;
  }
});

check('границы параметров не ломают расчёт', () => {
  const black = applyLevels([[10, 20, 30]], { black: 0.9, white: 0.91 });
  assert.ok(channelOf(black, 0, 0) <= 1);
  const weird = applyLevels([[10, 20, 30]], { black: 0.5, white: 0.2, gamma: 0.01 });
  for (let offset = 0; offset < 3; offset += 1) {
    const value = channelOf(weird, 0, offset);
    assert.ok(Number.isFinite(value) && value >= 0 && value <= 255, `значение ${value}`);
  }
});

check('гистограмма после уровней заполняет диапазон', () => {
  const flatish = imageOf(flat(80, 50).concat(flat(180, 50)));
  const before = H.compute(flatish);
  const after = H.compute(applyLevels(flatish.data.length ? Array.from({ length: 100 }, (_, index) => {
    const value = index < 50 ? 80 : 180;
    return [value, value, value];
  }) : [], { black: 80 / 255, white: 180 / 255 }));
  assert.ok(after.stats.range > before.stats.range, `${before.stats.range} → ${after.stats.range}`);
  assert.equal(after.stats.min, 0);
  assert.equal(after.stats.max, 255);
});

console.log(`проверок пройдено: ${passes}`);
if (failures) {
  console.error(`histogram tests: ${failures} failure(s)`);
  process.exit(1);
}
console.log('histogram tests: PASS');
