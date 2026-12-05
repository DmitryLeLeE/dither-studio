'use strict';

/*
 * Финальная приёмка 2.6.0: регрессии Look Lab и Smart Palette Lab.
 *
 *  - Refresh одной карточки обязан давать другой вариант: рецепт слота
 *    исключается, seed сдвигается (иначе детерминированный regenerateSlot
 *    возвращал тот же кадр и попадал в кэш).
 *  - Гладкий серый градиент должен давать запрошенное число оттенков:
 *    при 5 битах гистограммы 64 цвета были физически недостижимы (32).
 *  - Remix остаётся числовой интерполяцией с переносом выбора/цветов.
 *
 *   node tests/web/final-acceptance-look-palette.test.cjs
 */
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');

const root = path.join(__dirname, '..', '..');
const app = path.join(root, 'docs', 'app');

function load(files) {
  const context = { console };
  context.self = context;
  vm.createContext(context);
  for (const file of files) {
    vm.runInContext(fs.readFileSync(path.join(app, file), 'utf8'), context, { filename: file });
  }
  return context;
}

const lookContext = load(['algorithms.js', 'look-lab.js']);
const A = lookContext.DSA;
const L = lookContext.DSA_LOOKLAB;
const paletteContext = load(['palette-lab.js']);
const P = paletteContext.DSA_PALETTE_LAB;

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

const registry = A.effects;
const stats = { mean: 120, contrast: 0.4 };

check('дважды один seed — один и тот же вариант (детерминизм)', () => {
  const first = L.regenerateSlot({ slot: 0, seed: 4242, registry, profile: 'balanced', strength: 1, complexity: 0.5, quality: 'fast', stats });
  const second = L.regenerateSlot({ slot: 0, seed: 4242, registry, profile: 'balanced', strength: 1, complexity: 0.5, quality: 'fast', stats });
  assert.ok(first && second);
  assert.equal(first.recipeId, second.recipeId);
  assert.deepEqual(JSON.parse(JSON.stringify(first.steps)), JSON.parse(JSON.stringify(second.steps)));
});

check('Refresh исключает рецепт слота → другой рецепт или другие параметры', () => {
  const first = L.regenerateSlot({ slot: 3, seed: 4242, registry, profile: 'balanced', strength: 1, complexity: 0.5, quality: 'fast', stats });
  const refreshed = L.regenerateSlot({
    slot: 3,
    seed: 4242 + 77,
    registry,
    profile: 'balanced',
    strength: 1,
    complexity: 0.5,
    quality: 'fast',
    stats,
    exclude: [first.recipeId]
  });
  assert.ok(first && refreshed);
  assert.notEqual(refreshed.recipeId, first.recipeId, 'рецепт слота должен смениться');
});

check('параметры варианта в диапазонах реестра, без NaN/Infinity', () => {
  for (let slot = 0; slot < 9; slot += 1) {
    const variant = L.regenerateSlot({ slot, seed: 900 + slot, registry, profile: 'extreme', strength: 1, complexity: 0.9, quality: 'fast', stats });
    assert.ok(variant, `слот ${slot}`);
    for (const step of variant.steps) {
      const def = registry[step.effect];
      assert.ok(def, `неизвестный эффект ${step.effect}`);
      for (const [name, value] of Object.entries(step.params || {})) {
        if (typeof value !== 'number') continue;
        assert.ok(Number.isFinite(value), `${step.effect}.${name} = ${value}`);
        const param = (def.params || []).find((item) => item.key === name);
        if (param && Number.isFinite(param.min)) assert.ok(value >= param.min - 1e-9, `${step.effect}.${name} < min`);
        if (param && Number.isFinite(param.max)) assert.ok(value <= param.max + 1e-9, `${step.effect}.${name} > max`);
      }
    }
  }
});

check('Remix интерполирует числа и целиком переносит выбор', () => {
  const a = [{ effect: 'color.tone', params: { contrast: 0, exposure: 0 }, enabled: true, opacity: 1, blend: 'normal' }];
  const b = [{ effect: 'color.tone', params: { contrast: 1, exposure: 1 }, enabled: true, opacity: 1, blend: 'normal' }];
  const mixed = L.remix(a, b, { registry, seed: 7, mix: 0.5 });
  assert.ok(mixed && mixed.steps.length === 1);
  assert.equal(mixed.steps[0].params.contrast, 0.5);
  assert.equal(mixed.steps[0].params.exposure, 0.5);
});

check('Remix не смешивает разные эффекты, а чередует шаги', () => {
  const a = [{ effect: 'color.tone', params: { contrast: 0.2 }, enabled: true, opacity: 1, blend: 'normal' }];
  const b = [{ effect: 'color.grayscale', params: {}, enabled: true, opacity: 1, blend: 'normal' }];
  const mixed = L.remix(a, b, { registry, seed: 1, mix: 0.5 });
  assert.ok(mixed && mixed.steps.length === 2);
  assert.deepEqual(JSON.parse(JSON.stringify(mixed.steps.map((step) => step.effect))), ['color.tone', 'color.grayscale']);
});

check('серый градиент: 16/32/64 оттенка достижимы и без дублей', () => {
  const width = 256;
  const height = 8;
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const i = (y * width + x) * 4;
      data[i] = x;
      data[i + 1] = x;
      data[i + 2] = x;
      data[i + 3] = 255;
    }
  }
  const image = { width, height, data };
  for (const count of [16, 32, 64]) {
    const colors = P.extractPalette(image, { count, algorithm: 'median-cut' });
    assert.equal(colors.length, count, `${count}: получили ${colors.length}`);
    assert.equal(new Set(colors).size, colors.length, `${count}: дубли`);
  }
  for (const count of [16, 32, 64]) {
    const colors = P.extractPalette(image, { count, algorithm: 'kmeans', seed: 5 });
    assert.equal(colors.length, count, `kmeans ${count}: получили ${colors.length}`);
  }
});

check('палитра на прозрачном кадре не берёт невидимые пиксели', () => {
  const width = 64;
  const height = 8;
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const i = (y * width + x) * 4;
      const transparent = x < width / 2;
      data[i] = transparent ? 255 : 16;
      data[i + 1] = transparent ? 255 : 18;
      data[i + 2] = transparent ? 255 : 20;
      data[i + 3] = transparent ? 0 : 255;
    }
  }
  const colors = P.extractPalette({ width, height, data }, { count: 4, algorithm: 'median-cut' });
  assert.ok(colors.length >= 1);
  assert.ok(!colors.includes('#FFFFFF'), `белый из прозрачных пикселей: ${colors.join(',')}`);
});

check('GPL round-trip сохраняет цвета и Unicode-имя', () => {
  const gpl = P.toGpl('Палитра «Тёст»', ['#A62B58', '#1F1519'], { '#A62B58': 'Тёплый розовый' });
  const entries = P.parseGplEntries(gpl);
  assert.deepEqual(JSON.parse(JSON.stringify(entries.map((entry) => entry.hex))), ['#A62B58', '#1F1519']);
  assert.equal(entries[0].name, 'Тёплый розовый');
  assert.ok(gpl.includes('Palette «Тёст»'.replace('«', '«')) || /Палитра/.test(gpl), 'шапка с именем');
});

check('битый GPL и JSON не бросают необработанных исключений', () => {
  assert.throws(() => P.parseGpl('not a gpl at all'), /gpl|palette|цвет/i);
  assert.throws(() => P.parseGpl('GIMP Palette\n#\nzzz 1 2\n'), /цвет|color|hex/i);
  assert.throws(() => P.fromJson('{'), /JSON/i);
});

console.log(`\nlook/palette acceptance: ${failures ? 'FAIL' : 'PASS'} (${passes} ok, ${failures} fail)`);
process.exit(failures ? 1 : 0);
