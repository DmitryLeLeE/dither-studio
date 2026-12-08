'use strict';

/*
 * Галерея пресетов: геометрия плиток, обрезка и фильтрация.
 *
 *   node tests/web/preset-gallery.test.cjs
 */
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');

const root = path.join(__dirname, '..', '..');
const context = { console, Math };
context.self = context;
vm.createContext(context);
vm.runInContext(fs.readFileSync(path.join(root, 'docs', 'app', 'preset-gallery.js'), 'utf8'), context, {
  filename: 'preset-gallery.js'
});
const G = context.DSA_GALLERY;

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

/* Пресеты берём из app.js: галерея обязана показывать то же, что и список. */
const appSource = fs.readFileSync(path.join(root, 'docs', 'app', 'app.js'), 'utf8');
const start = appSource.indexOf('  const PRESETS = {');
const end = appSource.indexOf('  const state = {', start);
assert.ok(start > 0 && end > start, 'блок PRESETS не найден');
const presetsContext = { console };
presetsContext.self = presetsContext;
vm.createContext(presetsContext);
const block = appSource.slice(start + '  const PRESETS = '.length, end).replace(/;\s*$/, '');
// `const` в vm не попадает в объект контекста — присваиваем явно в globalThis.
vm.runInContext(`globalThis.PRESETS = ${block}`, presetsContext, { filename: 'presets.js' });
const PRESETS = presetsContext.PRESETS;

check('API на месте', () => {
  for (const name of ['tileSize', 'cropRect', 'categories', 'filterPresets']) {
    assert.equal(typeof G[name], 'function', name);
  }
  assert.equal(G.TILE_WIDTH, 168);
  assert.equal(G.TILE_HEIGHT, 112);
});

check('плитка не больше кадра и сохраняет пропорции', () => {
  const small = G.tileSize(100, 80, 2);
  assert.equal(small.width, 100, 'ширина не может превышать источник');
  const wide = G.tileSize(4000, 3000, 2);
  assert.equal(wide.width, 336);
  assert.equal(wide.height, 252);
});

check('пресеты в реестре все с категорией', () => {
  const categories = G.categories(PRESETS);
  assert.ok(categories.length >= 5, `категорий ${categories.length}`);
  for (const [key, preset] of Object.entries(PRESETS)) {
    assert.ok(preset.category, `${key}: нет категории`);
    assert.ok(categories.includes(preset.category), `${key}: неизвестная категория ${preset.category}`);
  }
});

const { execFileSync } = require('node:child_process');
const FACTS = JSON.parse(execFileSync(process.execPath, [path.join(root, 'tools', 'docs_facts.cjs'), '--json'], { encoding: 'utf8' }));

check(`пресетов ${FACTS.web.presets} и все имеют шаги`, () => {
  const keys = Object.keys(PRESETS);
  assert.equal(keys.length, FACTS.web.presets, `пресетов ${keys.length}`);
  for (const key of keys) {
    assert.ok(Array.isArray(PRESETS[key].steps) && PRESETS[key].steps.length > 0, `${key}: нет шагов`);
  }
});

check('обрезка по центру для широкого кадра', () => {
  const rect = G.cropRect(400, 100, 168, 112);
  assert.equal(rect.height, 100);
  assert.equal(rect.width, 150, '400×(112/168*… ) → 150');
  assert.equal(rect.x, 125, 'по центру');
  assert.equal(rect.y, 0);
});

check('обрезка по центру для высокого кадра', () => {
  const rect = G.cropRect(100, 400, 168, 112);
  assert.equal(rect.width, 100);
  assert.equal(rect.height, 67);
  assert.equal(rect.y, 167);
  assert.equal(rect.x, 0);
});

check('обрезка ничего не выходит за кадр', () => {
  const cases = [[640, 480], [1, 1], [3000, 200], [200, 3000]];
  for (const [width, height] of cases) {
    const rect = G.cropRect(width, height, 168, 112);
    assert.ok(rect.x >= 0 && rect.y >= 0, `${width}×${height}: отрицательное начало`);
    assert.ok(rect.x + rect.width <= width, `${width}×${height}: вышли справа`);
    assert.ok(rect.y + rect.height <= height, `${width}×${height}: вышли снизу`);
  }
});

check('неверные размеры дают понятные ошибки', () => {
  assert.throws(() => G.tileSize(0, 10, 2), /больше нуля/);
  assert.throws(() => G.cropRect(0, 10, 10, 10), /положительные размеры/);
});

check('фильтр по категории', () => {
  const print = G.filterPresets(PRESETS, { category: 'Печать' });
  assert.ok(print.length >= 4, `пресетов печати ${print.length}`);
  assert.ok(print.every((item) => item.category === 'Печать'), 'попали чужие категории');
  assert.equal(print.length, Object.values(PRESETS).filter((preset) => preset.category === 'Печать').length);
});

check('«все» возвращает весь набор в пределах MAX_TILES', () => {
  const total = Math.min(Object.keys(PRESETS).length, G.MAX_TILES || Object.keys(PRESETS).length);
  assert.equal(G.filterPresets(PRESETS, { category: 'all' }).length, total);
  assert.equal(G.filterPresets(PRESETS, {}).length, total);
});

check('поиск по имени без учёта регистра', () => {
  const found = G.filterPresets(PRESETS, { query: 'vhs' });
  assert.ok(found.length >= 2, `найдено ${found.length}`);
  assert.ok(found.every((item) => /vhs/i.test(item.label)), 'попал пресет без совпадения');
});

check('поиск и категория работают вместе', () => {
  const found = G.filterPresets(PRESETS, { query: 'рисо', category: 'Печать' });
  assert.ok(found.every((item) => item.category === 'Печать'), 'категория не учтена');
  const miss = G.filterPresets(PRESETS, { query: 'нет такого', category: 'Печать' });
  assert.equal(miss.length, 0);
});

check('в плитке есть ключ, имя, категория и число шагов', () => {
  const [first] = G.filterPresets(PRESETS, {});
  for (const field of ['key', 'label', 'category', 'steps']) {
    assert.ok(field in first, `нет поля ${field}`);
  }
  assert.ok(Number.isInteger(first.steps) && first.steps > 0);
});

check('пресеты «Печать» действительно про печать', () => {
  for (const key of ['newsprint', 'newsprint_fine', 'laser_print', 'riso_two_ink']) {
    assert.equal(PRESETS[key].category, 'Печать', key);
  }
});

console.log(`проверок пройдено: ${passes}`);
if (failures) {
  console.error(`preset-gallery tests: ${failures} failure(s)`);
  process.exit(1);
}
console.log('preset-gallery tests: PASS');
