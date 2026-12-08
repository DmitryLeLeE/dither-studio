'use strict';

/*
 * Dither Studio Web 2.5 — эффекты «Печать», палитры, gradient/brush-маски.
 * Проверяем не «не падает», а поведение: реестр, детерминизм по seed, физику
 * градиентной карты и кривых, обратимость выборочной HSL, геометрию варпов и
 * альфа-поля масок. Только Node, без npm и без фреймворка:
 *
 *   node tests/web/effects-2_5.test.cjs
 */
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');

const root = path.join(__dirname, '..', '..');
const source = fs.readFileSync(path.join(root, 'docs', 'app', 'algorithms.js'), 'utf8');
const context = { console };
context.self = context;
vm.createContext(context);
vm.runInContext(source, context, { filename: 'algorithms.js' });
const A = context.DSA;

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

// [id, имя, категория] — ровно те 14 эффектов, что добавляет 2.5.
const NEW_EFFECTS = [
  ['print.stipple', 'Стипплинг', 'Печать'],
  ['print.woodcut', 'Ксилография', 'Печать'],
  ['print.engraving', 'Гравировка', 'Печать'],
  ['halftone.radial', 'Радиальный растр', 'Растр'],
  ['print.riso_multi', 'Ризография, много красок', 'Печать'],
  ['pattern.moire', 'Мурэ', 'Узор'],
  ['print.paper', 'Фактура бумаги', 'Печать'],
  ['print.ink_bleed', 'Растекание краски', 'Печать'],
  ['color.gradient_map', 'Карта градиента', 'Цвет'],
  ['color.curves', 'Кривые', 'Цвет'],
  ['color.hsl', 'Выборочный цвет (HSL)', 'Цвет'],
  ['distort.lens', 'Дисторсия объектива', 'Distort'],
  ['distort.swirl', 'Закручивание', 'Distort'],
  ['distort.displacement', 'Смещение по карте', 'Distort']
];

const NEW_PALETTES = [
  ['dmg_pocket', 'Game Boy Pocket'],
  ['virtual_boy', 'Virtual Boy'],
  ['msx', 'MSX'],
  ['apple2', 'Apple II'],
  ['arcade_neon', 'Arcade Neon'],
  ['synthwave', 'Synthwave'],
  ['vintage_film', 'Vintage Film'],
  ['riso_fluo', 'Riso Fluorescent'],
  ['riso_muted', 'Riso Muted'],
  ['mono_warm', 'Моно тёплая'],
  ['mono_cool', 'Моно холодная'],
  ['earth', 'Земля и природа'],
  ['muted_pastel', 'Приглушённая пастель'],
  ['magma', 'Магма'],
  ['acid', 'Кислота']
];

const PARAM_TYPES = ['range', 'int', 'bool', 'choice', 'color', 'text', 'gradient', 'curve'];
// Эти два эффекта по контракту нейтральны на дефолтах (тождество), поэтому
// «что-то изменилось» для них проверяется отдельным ненулевым параметром.
const NEUTRAL_BY_DESIGN = new Set(['color.curves', 'color.hsl']);
const GEOMETRY = new Set(['distort.lens', 'distort.swirl', 'distort.displacement']);

function image(width, height, fill) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const i = (y * width + x) * 4;
      const colour = fill(x, y);
      data[i] = colour[0];
      data[i + 1] = colour[1];
      data[i + 2] = colour[2];
      data[i + 3] = colour.length > 3 ? colour[3] : 255;
    }
  }
  return { width, height, data };
}

function scene(width = 64, height = 64) {
  const img = image(width, height, (x, y) => {
    const u = x / Math.max(1, width - 1);
    const v = y / Math.max(1, height - 1);
    // Градиент + три цветных заплатки, чтобы каждый эффект получил и тон, и цвет.
    if (y > height * 0.2 && y < height * 0.45 && x > width * 0.1 && x < width * 0.35) return [214, 58, 46];
    if (y > height * 0.2 && y < height * 0.45 && x > width * 0.45 && x < width * 0.7) return [38, 132, 74];
    if (y > height * 0.55 && y < height * 0.8 && x > width * 0.55 && x < width * 0.85) return [42, 64, 176];
    return [Math.round(u * 255), Math.round(v * 255), Math.round((u * 0.6 + v * 0.4) * 255)];
  });
  // Один полностью прозрачный пиксель: эффект не должен терять альфу кадра.
  const hole = (Math.floor(height / 2) * width + Math.floor(width / 2)) * 4;
  img.data[hole + 3] = 0;
  return img;
}

const defaults = (id) => A.defaults(id);
const render = (id, img, overrides) =>
  A.effects[id].apply(img, Object.assign(A.defaults(id), overrides || {}), {});

function checksum(img) {
  let hash = 2166136261;
  for (let i = 0; i < img.data.length; i += 1) {
    hash ^= img.data[i];
    hash = Math.imul(hash, 16777619) >>> 0;
  }
  return hash;
}

function diffCount(left, right) {
  let count = 0;
  for (let i = 0; i < left.data.length; i += 4) {
    if (left.data[i] !== right.data[i]
      || left.data[i + 1] !== right.data[i + 1]
      || left.data[i + 2] !== right.data[i + 2]) count += 1;
  }
  return count;
}

const sameBytes = (left, right) => Array.from(left.data).join() === Array.from(right.data).join();

function assertFinite(img, label) {
  for (let i = 0; i < img.data.length; i += 1) {
    assert.ok(Number.isFinite(img.data[i]), `${label}: байт ${i} не конечен`);
  }
}

// ---------------------------------------------------------------- 1. реестр ---
const { execFileSync } = require('node:child_process');
const FACTS = JSON.parse(execFileSync(process.execPath, [path.join(root, 'tools', 'docs_facts.cjs'), '--json'], { encoding: 'utf8' }));

check(`реестр: ${FACTS.web.effects} эффектов, ${FACTS.web.categories} категорий в документированном порядке`, () => {
  assert.equal(A.effectIds.length, FACTS.web.effects, `эффектов ${A.effectIds.length}`);
  assert.equal(A.categories.length, FACTS.web.categories, `категорий ${A.categories.length}`);
  assert.deepEqual(
    Array.from(A.categories),
    ['Дизеринг', 'Растр', 'Печать', 'Иллюстрация', 'Узор', 'Retro', 'Glitch', 'Цвет', 'Distort']
  );
  assert.equal(new Set(A.effectIds).size, A.effectIds.length);
});

check('реестр: 28 палитр, новые ключи и подписи на месте', () => {
  const keys = Object.keys(A.palettes);
  assert.equal(keys.length, 28, `палитр ${keys.length}`);
  assert.equal(A.paletteOptions.length, 28);
  assert.deepEqual(keys.slice(13), NEW_PALETTES.map(([key]) => key));
  for (const [key, label] of NEW_PALETTES) {
    assert.equal(A.paletteLabels[key], label, `подпись ${key}`);
    const colours = A.palettes[key];
    assert.ok(Array.isArray(colours) && colours.length >= 2, `${key}: нет цветов`);
    for (const colour of colours) {
      assert.match(colour, /^#[0-9A-Fa-f]{6}$/, `${key}: цвет ${colour}`);
    }
  }
  assert.deepEqual(JSON.parse(JSON.stringify(A.paletteOptions[A.paletteOptions.length - 1])), ['acid', 'Кислота']);
});

check('реестр: у каждого нового эффекта имя, категория, описание и apply', () => {
  for (const [id, name, category] of NEW_EFFECTS) {
    const effect = A.effects[id];
    assert.ok(effect, `нет эффекта ${id}`);
    assert.equal(effect.name, name, `${id}: имя`);
    assert.equal(effect.category, category, `${id}: категория`);
    assert.equal(typeof effect.description, 'string', `${id}: описание`);
    assert.ok(effect.description.length > 12, `${id}: описание слишком короткое`);
    assert.equal(typeof effect.apply, 'function', `${id}: apply`);
    assert.equal(effect.webOnly, true, `${id}: webOnly`);
    assert.ok(A.categories.includes(category), `${id}: категория не объявлена`);
  }
});

check('реестр: контракт параметров (key/label/type/default, диапазоны, options)', () => {
  for (const [id] of NEW_EFFECTS) {
    const effect = A.effects[id];
    assert.ok(effect.params.length >= 3, `${id}: слишком мало параметров`);
    const keys = effect.params.map((param) => param.key);
    assert.equal(new Set(keys).size, keys.length, `${id}: повторяются ключи`);
    for (const param of effect.params) {
      assert.ok(param.key && typeof param.key === 'string', `${id}: пустой key`);
      assert.ok(param.label && typeof param.label === 'string', `${id}:${param.key}: label`);
      assert.ok(PARAM_TYPES.includes(param.type), `${id}:${param.key}: тип ${param.type}`);
      assert.ok('default' in param, `${id}:${param.key}: нет default`);
      if (param.type === 'choice') {
        assert.ok(Array.isArray(param.options) && param.options.length >= 2, `${id}:${param.key}: options`);
        const values = param.options.map((option) => option[0]);
        assert.ok(values.some((value) => value === param.default), `${id}:${param.key}: default вне options`);
        for (const option of param.options) assert.equal(option[1].length > 0, true, `${id}:${param.key}: подпись`);
      }
      if (param.type === 'range' || param.type === 'int') {
        assert.ok(Number.isFinite(param.min), `${id}:${param.key}: min`);
        assert.ok(Number.isFinite(param.max), `${id}:${param.key}: max`);
        assert.ok(param.min <= param.default && param.default <= param.max, `${id}:${param.key}: default вне диапазона`);
        assert.ok(param.max > param.min, `${id}:${param.key}: пустой диапазон`);
      }
      if (param.type === 'color') assert.match(param.default, /^#[0-9A-Fa-f]{6}$/, `${id}:${param.key}`);
      if (param.type === 'gradient') assert.ok(Array.isArray(param.default) && param.default.length >= 2);
      if (param.type === 'curve') assert.ok(param.default && typeof param.default === 'object');
    }
  }
});

check('реестр: дефолты новых эффектов совпадают с ТЗ', () => {
  const expect = {
    'print.stipple': { dot_size: 2.2, density: 0.55, spacing: 4, threshold: 0.5, contrast: 0.2, distribution: 'jitter', randomness: 0.35, seed: 7, dot_shape: 'round', invert: false, ink: '#111111', paper: '#F6F1E6' },
    'print.woodcut': { threshold: 0.5, contrast: 0.3, ink_density: 0.7, line_angle: 45, line_spacing: 6, edge_strength: 0.5, texture: 0.35, seed: 3, invert: false, ink: '#1A1614', paper: '#F3EDE0' },
    'print.engraving': { line_density: 12, angle_primary: 45, angle_secondary: 135, crosshatch: 0.35, stroke_width: 1.2, contrast: 0.25, threshold: 0.55, texture: 0.2, direction: 'luminance', ink: '#141414', paper: '#FBF6EC' },
    // Дефолты сверены с замером на контрольном изображении: значения ниже
    // дают различимый результат (mean 139 для растра, 75 для ризо, 43 для
    // растекания), прежние уходили в почти чёрный кадр.
    'halftone.radial': { center_x: 0.5, center_y: 0.5, frequency: 12, dot_size: 0.5, rotation: 0, radial_strength: 1, dot_shape: 'round', contrast: 0, invert: false, ink: '#111111', paper: '#F7F4EC' },
    'print.riso_multi': { channels: 3, ink1: '#FF48B0', ink2: '#0078BF', ink3: '#FFE800', ink4: '#1A1A1A', angle1: 15, angle2: 75, angle3: 45, angle4: 0, frequency: 8, ink_density: 0.55, registration_x: 1, registration_y: 0.6, paper: '#F7F2E7', grain: 0.2, seed: 11 },
    'pattern.moire': { angle_a: 30, angle_b: 34, frequency_a: 14, frequency_b: 15, phase: 0, contrast: 0.6, amplitude: 0.7, scale: 1, blend: 'multiply' },
    'print.paper': { fiber_scale: 2, grain: 0.35, roughness: 0.4, stains: 0.15, contrast: 0, brightness: 0.04, color: '#EFE6D3', seed: 5, strength: 0.6 },
    'print.ink_bleed': { spread: 1.5, amount: 0.4, threshold: 0.5, edge_softness: 0.5, absorption: 0.4, texture: 0.3, blur: 1, seed: 9 },
    'color.gradient_map': { interpolation: 'smooth', blend: 1, contrast: 0, brightness: 0, reverse: false },
    'color.curves': { interpolation: 'monotone', strength: 1 },
    'color.hsl': { target: 'red', hue: 0, saturation: 0, lightness: 0, range_width: 0.5, feathering: 0.3, preserve_luma: true },
    'distort.lens': { barrel: 0.25, pincushion: 0, fisheye: 0, center_x: 0.5, center_y: 0.5, radius: 1, scale: 1, edge: 'clamp' },
    'distort.swirl': { center_x: 0.5, center_y: 0.5, radius: 0.6, angle: 180, falloff: 0.6, direction: 'cw', edge: 'clamp' },
    'distort.displacement': { horizontal_scale: 40, vertical_scale: 0, source: 'noise', scale: 1, blur: 2, strength: 1, edge: 'clamp', interpolation: 'bilinear', seed: 13 }
  };
  for (const [id, values] of Object.entries(expect)) {
    const params = defaults(id);
    for (const [key, value] of Object.entries(values)) {
      assert.deepEqual(params[key], value, `${id}.${key}`);
    }
  }
  // Объекты из vm-контекста сравниваем через JSON: у них другой прототип.
  const plain = (value) => JSON.parse(JSON.stringify(value));
  assert.deepEqual(plain(defaults('color.gradient_map').gradient), [
    { pos: 0, color: '#0B0B12' },
    { pos: 0.5, color: '#B03A5B' },
    { pos: 1, color: '#F6E7C1' }
  ]);
  assert.deepEqual(plain(defaults('color.curves').curve), {
    rgb: [[0, 0], [1, 1]], r: [[0, 0], [1, 1]], g: [[0, 0], [1, 1]], b: [[0, 0], [1, 1]]
  });
});

// ------------------------------------------------- 2. рендер и сохранность ---
check('64×64: размер сохранён, байты конечны, вход не мутирован', () => {
  for (const [id] of NEW_EFFECTS) {
    const img = scene();
    const before = Array.from(img.data);
    const result = A.effects[id].apply(img, defaults(id), {});
    assert.notEqual(result, img, `${id}: вернулся тот же объект`);
    assert.notEqual(result.data, img.data, `${id}: тот же буфер`);
    assert.equal(result.width, 64, `${id}: ширина`);
    assert.equal(result.height, 64, `${id}: высота`);
    assert.equal(result.data.length, 64 * 64 * 4, `${id}: длина`);
    assertFinite(result, id);
    assert.deepEqual(Array.from(img.data), before, `${id}: вход изменён`);
  }
});

check('64×64: с дефолтами что-то меняется (кроме нейтральных по контракту)', () => {
  for (const [id] of NEW_EFFECTS) {
    const img = scene();
    const result = A.effects[id].apply(img, defaults(id), {});
    if (NEUTRAL_BY_DESIGN.has(id)) {
      assert.ok(sameBytes(result, img), `${id}: дефолт должен быть тождеством`);
      continue;
    }
    const diff = diffCount(img, result);
    assert.ok(diff > 64, `${id}: изменилось всего ${diff} пикселей (${checksum(result)})`);
  }
  // Нейтральные по контракту эффекты обязаны реагировать на ненулевые значения.
  const curves = render('color.curves', scene(48, 48), { curve: { rgb: [[0, 0], [0.5, 0.75], [1, 1]] } });
  assert.ok(diffCount(scene(48, 48), curves) > 0, 'кривые не сработали');
  const hsl = render('color.hsl', scene(48, 48), { target: 'all', hue: 40 });
  assert.ok(diffCount(scene(48, 48), hsl) > 0, 'HSL не сработал');
});

check('альфа сохраняется у эффектов без геометрии, прозрачный кадр остаётся прозрачным', () => {
  for (const [id] of NEW_EFFECTS) {
    if (GEOMETRY.has(id)) continue;
    const img = image(24, 18, () => [90, 110, 130, 77]);
    const result = A.effects[id].apply(img, defaults(id), {});
    for (let i = 3; i < result.data.length; i += 4) assert.equal(result.data[i], 77, `${id}: альфа`);
  }
  for (const id of GEOMETRY) {
    const clear = image(24, 18, () => [40, 40, 40, 0]);
    const result = A.effects[id].apply(clear, defaults(id), {});
    assert.equal(result.data.length, 24 * 18 * 4, `${id}: длина`);
    for (let i = 3; i < result.data.length; i += 4) assert.equal(result.data[i], 0, `${id}: прозрачность`);
  }
});

// ------------------------------------------------------------ 3. детерминизм ---
check('детерминизм по seed и неизменность params', () => {
  let seeded = 0;
  for (const [id] of NEW_EFFECTS) {
    const hasSeed = A.effects[id].params.some((param) => param.key === 'seed');
    if (!hasSeed) continue;
    seeded += 1;
    const img = scene();
    const params = defaults(id);
    const snapshot = JSON.stringify(params);
    const first = A.effects[id].apply(img, params, {});
    const second = A.effects[id].apply(img, params, {});
    assert.deepEqual(Array.from(first.data), Array.from(second.data), `${id}: вывод недетерминирован`);
    assert.equal(JSON.stringify(params), snapshot, `${id}: params мутированы`);
    // Другой seed обязан дать другую картинку.
    const other = A.effects[id].apply(img, Object.assign({}, params, { seed: Number(params.seed) + 1234 }), {});
    assert.ok(!sameBytes(first, other), `${id}: seed не влияет на результат`);
  }
  assert.ok(seeded >= 6, `эффектов с seed: ${seeded}`);
});

check('детерминизм на повторных вызовах без seed-параметра', () => {
  for (const [id] of NEW_EFFECTS) {
    const img = scene(32, 32);
    const first = A.effects[id].apply(img, defaults(id), {});
    const second = A.effects[id].apply(img, defaults(id), {});
    assert.equal(checksum(first), checksum(second), `${id}: повторный вызов отличается`);
  }
});

// ------------------------------------------------------- 4. карта градиента ---
check('градиентная карта: монотонное отображение яркости', () => {
  const ramp = image(256, 1, (x) => [x, x, x]);
  const out = A.effects['color.gradient_map'].apply(ramp, defaults('color.gradient_map'), {});
  for (let c = 0; c < 3; c += 1) {
    for (let x = 1; x < 256; x += 1) {
      assert.ok(
        out.data[x * 4 + c] >= out.data[(x - 1) * 4 + c] - 1,
        `канал ${c} не монотонен на x=${x}`
      );
    }
  }
});

check('градиентная карта: reverse и blend работают', () => {
  const ramp = image(256, 1, (x) => [x, x, x]);
  const normal = A.effects['color.gradient_map'].apply(ramp, defaults('color.gradient_map'), {});
  const reversed = render('color.gradient_map', ramp, { reverse: true });
  assert.deepEqual(
    [reversed.data[0], reversed.data[1], reversed.data[2]],
    [normal.data[255 * 4], normal.data[255 * 4 + 1], normal.data[255 * 4 + 2]]
  );
  const blended = render('color.gradient_map', ramp, { blend: 0 });
  assert.deepEqual(Array.from(blended.data.slice(0, 12)), Array.from(ramp.data.slice(0, 12)));
});

check('градиентная карта: битый градиент не бросает и падает на дефолт', () => {
  const img = scene(32, 32);
  const reference = A.effects['color.gradient_map'].apply(img, defaults('color.gradient_map'), {});
  const broken = [
    'garbage', '{not json', 42, null, {}, [], [{ pos: 'x', color: '#fff' }],
    [{ pos: 0.4, color: '#FF0000' }],
    [{ color: '#FF0000' }, { color: '#00FF00' }],
    [{ pos: 0.2 }, { pos: 0.8, color: '#123456' }],
    [null, 'red', { pos: 0.5, hex: '#ABCDEF' }, { pos: 1, color: '#000000' }]
  ];
  for (const value of broken) {
    const result = render('color.gradient_map', img, { gradient: value });
    assert.equal(result.data.length, img.data.length);
    assertFinite(result, `gradient=${JSON.stringify(value)}`);
  }
  const single = render('color.gradient_map', img, { gradient: [{ pos: 0.4, color: '#FF0000' }] });
  assert.ok(sameBytes(single, reference), 'одна точка должна падать на дефолтный градиент');
  // Несортированные точки сортируются: результат равен отсортированному варианту.
  const unsorted = render('color.gradient_map', img, {
    gradient: [{ pos: 1, color: '#FFFFFF' }, { pos: 0, color: '#000000' }]
  });
  const sorted = render('color.gradient_map', img, {
    gradient: [{ pos: 0, color: '#000000' }, { pos: 1, color: '#FFFFFF' }]
  });
  assert.ok(sameBytes(unsorted, sorted), 'несортированные точки не приведены к порядку');
  // JSON-строка — тоже валидный вход.
  const fromString = render('color.gradient_map', img, {
    gradient: JSON.stringify([{ pos: 0, color: '#000000' }, { pos: 1, color: '#FFFFFF' }])
  });
  assert.ok(sameBytes(fromString, sorted), 'JSON-строка градиента не разобрана');
});

// --------------------------------------------------------------- 5. кривые ----
check('кривые: тождество байт-в-байт', () => {
  const img = scene(48, 48);
  const out = A.effects['color.curves'].apply(img, defaults('color.curves'), {});
  assert.ok(sameBytes(out, img), 'тождественная кривая изменила кадр');
  const linearIdentity = render('color.curves', img, { interpolation: 'linear' });
  assert.ok(sameBytes(linearIdentity, img), 'тождество сломано на линейной интерполяции');
});

check('кривые: подъём середины действительно осветляет средние тона', () => {
  const grey = image(8, 8, () => [128, 128, 128]);
  const lifted = render('color.curves', grey, { curve: { rgb: [[0, 0], [0.5, 0.72], [1, 1]] } });
  assert.ok(lifted.data[0] > 128 + 20, `середина не поднялась: ${lifted.data[0]}`);
  assert.equal(lifted.data[3], 255);
  const lowered = render('color.curves', grey, { curve: { rgb: [[0, 0], [0.5, 0.28], [1, 1]] } });
  assert.ok(lowered.data[0] < 128 - 20, `середина не опустилась: ${lowered.data[0]}`);
});

check('кривые: поканальная кривая трогает только свой канал', () => {
  const grey = image(8, 8, () => [128, 128, 128]);
  const redOnly = render('color.curves', grey, {
    curve: { rgb: [[0, 0], [1, 1]], r: [[0, 0], [0.5, 0.8], [1, 1]], g: [[0, 0], [1, 1]], b: [[0, 0], [1, 1]] }
  });
  assert.ok(redOnly.data[0] > 128 + 10, 'красный канал не поднялся');
  assert.equal(redOnly.data[1], 128, 'зелёный канал изменился');
  assert.equal(redOnly.data[2], 128, 'синий канал изменился');
  const strengthHalf = render('color.curves', grey, {
    curve: { rgb: [[0, 0], [0.5, 0.8], [1, 1]] },
    strength: 0.5
  });
  assert.ok(strengthHalf.data[0] > 128 && strengthHalf.data[0] < redOnly.data[0] + 1, 'сила не ослабила кривую');
});

check('кривые: битый вход не бросает', () => {
  const img = scene(24, 24);
  const broken = [
    'garbage', '{', 42, null, {}, [], { rgb: 'x' }, { rgb: [[0.5, 0.5]] },
    { rgb: [[2, -5], [3, 9]] }, { rgb: [{ x: 0.2, y: 0.9 }, null, 'bad'] },
    { r: [[0.9, 0.1], [0.1, 0.9]], g: 'no', b: [[0, 0]] },
    '{"rgb":[[0,0],[1,1]]}'
  ];
  for (const value of broken) {
    const result = render('color.curves', img, { curve: value });
    assert.equal(result.data.length, img.data.length);
    assertFinite(result, `curve=${JSON.stringify(value)}`);
  }
});

check('кривые: монотонная интерполяция не вылетает за диапазон (без звона)', () => {
  const ramp = image(256, 1, (x) => [x, x, x]);
  const steep = { rgb: [[0, 0], [0.12, 0.02], [0.88, 0.98], [1, 1]] };
  const out = render('color.curves', ramp, { curve: steep, interpolation: 'monotone' });
  let previous = out.data[0];
  for (let x = 0; x < 256; x += 1) {
    const value = out.data[x * 4];
    assert.ok(value >= 0 && value <= 255, `вылет диапазона на x=${x}: ${value}`);
    assert.ok(value >= previous - 1, `немонотонность на x=${x}: ${previous} → ${value}`);
    previous = value;
  }
  // Кривая с плоским участком не должна осциллировать вокруг него.
  const plateau = { rgb: [[0, 0], [0.3, 0.3], [0.6, 0.3], [1, 1]] };
  const flat = render('color.curves', ramp, { curve: plateau });
  for (let x = 0; x < 256; x += 1) {
    assert.ok(flat.data[x * 4] >= 0 && flat.data[x * 4] <= 255, `плато вылетело на x=${x}`);
  }
  for (let x = 76; x <= 152; x += 1) {
    assert.ok(Math.abs(flat.data[x * 4] - 77) <= 2, `плато осциллирует на x=${x}: ${flat.data[x * 4]}`);
  }
});

// ------------------------------------------------------------------ 6. HSL ----
check('HSL: «все цвета» с нулевыми дельтами — тождество', () => {
  const img = scene(32, 32);
  const out = render('color.hsl', img, { target: 'all' });
  assert.ok(sameBytes(out, img), 'нулевая коррекция изменила кадр');
});

check('HSL: поворот тона трогает только выбранный диапазон', () => {
  const patches = image(48, 12, (x) => {
    if (x < 16) return [210, 40, 40];   // красный, тон ~0°
    if (x < 32) return [40, 170, 60];   // зелёный, тон ~120°
    return [40, 60, 200];               // синий, тон ~220°
  });
  const out = render('color.hsl', patches, {
    target: 'red', hue: 60, range_width: 0.1, feathering: 0.1, preserve_luma: false
  });
  const pixel = (img, x) => [img.data[(6 * 48 + x) * 4], img.data[(6 * 48 + x) * 4 + 1], img.data[(6 * 48 + x) * 4 + 2]];
  assert.notDeepEqual(pixel(out, 6), pixel(patches, 6), 'красный не повернулся');
  assert.deepEqual(pixel(out, 24), pixel(patches, 24), 'зелёный задет вне диапазона');
  assert.deepEqual(pixel(out, 42), pixel(patches, 42), 'синий задет вне диапазона');
  // preserve_luma держит яркость кадра.
  const preserved = render('color.hsl', patches, { target: 'all', hue: 120 });
  const luma = (rgb) => 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
  for (let x = 4; x < 48; x += 8) {
    const before = luma(pixel(patches, x));
    const after = luma(pixel(preserved, x));
    assert.ok(Math.abs(before - after) <= 6, `яркость уехала на x=${x}: ${before.toFixed(1)} → ${after.toFixed(1)}`);
  }
});

check('HSL: ширина диапазона монотонно расширяет область правки', () => {
  const patches = image(72, 8, (x) => {
    const hue = (x / 72) * 360;
    // Простой HSV→RGB с постоянными S/V, чтобы получить весь круг оттенков.
    const c = 180;
    const sector = hue / 60;
    const part = sector - Math.floor(sector);
    const up = Math.round(part * c);
    const table = [
      [c, up, 0], [c - up, c, 0], [0, c, up], [0, c - up, c], [up, 0, c], [c, 0, c - up]
    ];
    return table[Math.min(5, Math.floor(sector))];
  });
  const count = (width) => {
    const out = render('color.hsl', patches, {
      target: 'red', hue: 40, range_width: width, feathering: 0.05, preserve_luma: false
    });
    let changed = 0;
    for (let i = 0; i < out.data.length; i += 4) {
      if (out.data[i] !== patches.data[i] || out.data[i + 1] !== patches.data[i + 1] || out.data[i + 2] !== patches.data[i + 2]) changed += 1;
    }
    return changed;
  };
  const narrow = count(0.05);
  const middle = count(0.3);
  const wide = count(0.9);
  assert.ok(narrow <= middle, `узкий диапазон шире среднего: ${narrow} > ${middle}`);
  assert.ok(middle <= wide, `средний диапазон шире широкого: ${middle} > ${wide}`);
  assert.ok(wide > narrow, 'ширина диапазона ни на что не влияет');
});

// ------------------------------------------------------------- 7. геометрия ---
check('геометрия: размер кадра сохраняется', () => {
  for (const id of GEOMETRY) {
    for (const [width, height] of [[48, 32], [32, 48], [7, 5]]) {
      const img = scene(width, height);
      const out = A.effects[id].apply(img, defaults(id), {});
      assert.equal(out.width, width, `${id}: ширина ${width}×${height}`);
      assert.equal(out.height, height, `${id}: высота ${width}×${height}`);
      assert.equal(out.data.length, width * height * 4, `${id}: длина`);
      assertFinite(out, id);
    }
  }
});

check('смещение: нулевая сила и нулевые сдвиги — тождество', () => {
  const img = scene(40, 30);
  assert.ok(sameBytes(render('distort.displacement', img, { strength: 0 }), img), 'strength=0 не тождество');
  assert.ok(
    sameBytes(render('distort.displacement', img, { horizontal_scale: 0, vertical_scale: 0 }), img),
    'нулевые сдвиги не тождество'
  );
  const waves = render('distort.displacement', img, { source: 'waves', strength: 0 });
  assert.ok(sameBytes(waves, img), 'strength=0 не тождество для волн');
});

check('геометрия: центр и знак смещения меняют результат', () => {
  const img = scene(48, 48);
  const left = render('distort.lens', img, { center_x: 0.25, center_y: 0.25 });
  const right = render('distort.lens', img, { center_x: 0.75, center_y: 0.75 });
  assert.ok(!sameBytes(left, right), 'центр объектива не влияет');
  const swirlA = render('distort.swirl', img, { center_x: 0.2, center_y: 0.2 });
  const swirlB = render('distort.swirl', img, { center_x: 0.8, center_y: 0.8 });
  assert.ok(!sameBytes(swirlA, swirlB), 'центр закрутки не влияет');
  const cw = render('distort.swirl', img, { direction: 'cw' });
  const ccw = render('distort.swirl', img, { direction: 'ccw' });
  assert.ok(!sameBytes(cw, ccw), 'направление закрутки не влияет');
  const plus = render('distort.displacement', img, { horizontal_scale: 40 });
  const minus = render('distort.displacement', img, { horizontal_scale: -40 });
  const none = render('distort.displacement', img, { horizontal_scale: 0 });
  assert.ok(!sameBytes(plus, minus), 'знак смещения не влияет');
  assert.ok(!sameBytes(plus, none), 'смещение не двигает пиксели');
  const waves = render('distort.displacement', img, { source: 'waves' });
  const noise = render('distort.displacement', img, { source: 'noise' });
  assert.ok(!sameBytes(waves, noise), 'источник карты не влияет');
  const nearest = render('distort.displacement', img, { interpolation: 'nearest' });
  assert.ok(!sameBytes(nearest, plus), 'интерполяция не влияет');
});

check('геометрия: политика края «чёрный» даёт чёрную рамку', () => {
  const img = scene(48, 48);
  const lens = render('distort.lens', img, { barrel: 1, fisheye: 1, edge: 'black' });
  let black = 0;
  for (let y = 0; y < 48; y += 1) {
    for (let x = 0; x < 48; x += 1) {
      if (y > 2 && y < 45 && x > 2 && x < 45) continue;
      const i = (y * 48 + x) * 4;
      if (lens.data[i] === 0 && lens.data[i + 1] === 0 && lens.data[i + 2] === 0) black += 1;
    }
  }
  assert.ok(black > 8, `кромка не почернела: ${black} px`);
  assert.equal(lens.data[3], 255, 'чёрный край должен быть непрозрачным');
  const swirl = render('distort.swirl', img, { angle: 600, radius: 0.35, edge: 'black' });
  let swirlBlack = 0;
  for (let i = 0; i < swirl.data.length; i += 4) {
    if (swirl.data[i] === 0 && swirl.data[i + 1] === 0 && swirl.data[i + 2] === 0) swirlBlack += 1;
  }
  assert.ok(swirlBlack > 0, 'закрутка с чёрным краем не дала чёрных пикселей');
  const displacementBlack = render('distort.displacement', img, {
    horizontal_scale: 200, strength: 2, source: 'gradient', edge: 'black'
  });
  let displacement = 0;
  for (let i = 0; i < displacementBlack.data.length; i += 4) {
    if (displacementBlack.data[i] === 0 && displacementBlack.data[i + 1] === 0 && displacementBlack.data[i + 2] === 0) displacement += 1;
  }
  assert.ok(displacement > 0, 'смещение с чёрным краем не дало чёрных пикселей');
});

check('мурэ: фаза 360° возвращает тот же кадр (анимация Timeline)', () => {
  const img = scene(48, 48);
  const zero = render('pattern.moire', img, { phase: 0 });
  const full = render('pattern.moire', img, { phase: 360 });
  const round = render('pattern.moire', img, { phase: 720 });
  assert.ok(sameBytes(zero, full), 'фаза 360° не равна фазе 0°');
  assert.ok(sameBytes(zero, round), 'фаза 720° не равна фазе 0°');
  const half = render('pattern.moire', img, { phase: 180 });
  assert.ok(!sameBytes(zero, half), 'фаза 180° ничего не меняет');
  // Нулевая амплитуда — тождество.
  const flat = render('pattern.moire', img, { amplitude: 0 });
  assert.ok(sameBytes(flat, img), 'amplitude=0 не тождество');
});

check('ризо: каждая краска видимо влияет на результат', () => {
  const img = scene(48, 48);
  const base = render('print.riso_multi', img, { channels: 4 });
  for (const key of ['ink1', 'ink2', 'ink3', 'ink4']) {
    const changed = render('print.riso_multi', img, { channels: 4, [key]: '#00FF00' });
    assert.ok(!sameBytes(base, changed), `${key} не влияет на результат`);
  }
  // 2/3/4 краски дают разные оттиски, приводка тоже видна.
  const two = render('print.riso_multi', img, { channels: 2 });
  const three = render('print.riso_multi', img, { channels: 3 });
  assert.ok(!sameBytes(two, three), 'число красок не влияет');
  assert.ok(!sameBytes(three, base), 'четыре краски не отличаются от трёх');
  const shifted = render('print.riso_multi', img, { registration_x: 6, registration_y: -4 });
  assert.ok(!sameBytes(base, shifted), 'приводка не влияет');
});

check('пиксельные параметры учитывают ctx.scale', () => {
  // Превью (scale < 1) обязано давать тот же рисунок, что и полный рендер:
  // проверяем, что масштаб вообще доходит до эффектов с пиксельными размерами.
  const cases = [
    ['print.stipple', 'spacing'],
    ['print.woodcut', 'line_spacing'],
    ['print.engraving', 'line_density'],
    ['print.riso_multi', 'frequency'],
    ['print.ink_bleed', 'spread'],
    ['distort.displacement', 'blur']
  ];
  const img = scene(48, 48);
  for (const [id] of cases) {
    const params = defaults(id);
    const full = A.effects[id].apply(img, params, { scale: 1 });
    const preview = A.effects[id].apply(img, params, { scale: 0.5 });
    assert.equal(preview.data.length, full.data.length, `${id}: размер превью`);
    assertFinite(preview, `${id}: превью`);
    assert.ok(!sameBytes(full, preview), `${id}: ctx.scale не доходит до эффекта`);
  }
});

// ----------------------------------------------------------------- 8. маски ---
check('маска linear: края, монотонность, растушёвка и инверсия', () => {
  const width = 64;
  const height = 32;
  const hard = A.maskAlphaField({ shape: 'linear', x1: 0, y1: 0, x2: 1, y2: 0, feather: 0 }, width, height);
  const row = 16 * width;
  assert.ok(hard[row] < 0.01, `левый край ${hard[row]}`);
  assert.ok(hard[row + width - 1] > 0.99, `правый край ${hard[row + width - 1]}`);
  assert.equal(hard[row + 2], 0, 'жёсткий режим должен давать ровно 0');
  assert.equal(hard[row + width - 3], 1, 'жёсткий режим должен давать ровно 1');
  for (let x = 1; x < width; x += 1) {
    assert.ok(hard[row + x] >= hard[row + x - 1], `немонотонность на x=${x}`);
  }
  const softMask = A.maskAlphaField({ shape: 'linear', x1: 0, y1: 0, x2: 1, y2: 0, feather: 0.4 }, width, height);
  assert.ok(softMask[row + 24] > 0 && softMask[row + 24] < 0.2, `начало рампы ${softMask[row + 24]}`);
  assert.ok(Math.abs(softMask[row + 31] - 0.5) < 0.1, `середина рампы ${softMask[row + 31]}`);
  assert.ok(softMask[row + 56] > 0.8, `конец рампы ${softMask[row + 56]}`);
  const inverted = A.maskAlphaField({ shape: 'linear', x1: 0, y1: 0, x2: 1, y2: 0, feather: 0.4, invert: true }, width, height);
  assert.ok(Math.abs(inverted[row + 31] - (1 - softMask[row + 31])) < 1e-6, 'инверсия');
  const vertical = A.maskAlphaField({ shape: 'linear', x1: 0, y1: 0, x2: 0, y2: 1, feather: 0 }, width, height);
  assert.ok(vertical[0] < 0.01 && vertical[(height - 1) * width] > 0.99, 'вертикальный градиент');
  // Совсем без геометрии — дефолт 0,0 → 1,0.
  const fallback = A.maskAlphaField({ shape: 'linear' }, width, height);
  assert.ok(fallback[row] < 0.01 && fallback[row + width - 1] > 0.99, 'дефолтная геометрия');
});

check('маска radial: центр 1, край 0, ry наследует rx, инверсия', () => {
  const width = 64;
  const height = 64;
  const field = A.maskAlphaField({ shape: 'radial', x: 0.5, y: 0.5, rx: 0.4, ry: 0.4, feather: 0.2 }, width, height);
  assert.equal(field[32 * width + 32], 1, 'центр должен быть 1');
  assert.equal(field[0], 0, 'угол должен быть 0');
  assert.equal(field[32 * width], 0, 'далеко за радиусом должен быть 0');
  const fallbackRy = A.maskAlphaField({ shape: 'radial', x: 0.5, y: 0.5, rx: 0.4 }, width, height);
  assert.equal(fallbackRy[32 * width + 32], 1, 'ry должен наследовать rx');
  const plain = A.maskAlphaField({ shape: 'radial', x: 0.5, y: 0.5 }, width, height);
  assert.equal(plain[32 * width + 32], 1, 'радиус по умолчанию .5');
  const inverted = A.maskAlphaField({ shape: 'radial', x: 0.5, y: 0.5, rx: 0.4, feather: 0.2, invert: true }, width, height);
  assert.equal(inverted[32 * width + 32], 0, 'инверсия центра');
  assert.equal(inverted[0], 1, 'инверсия угла');
  // Растушёвка монотонна от центра к краю.
  let previous = 1;
  for (let x = 32; x < 64; x += 1) {
    const value = field[32 * width + x];
    assert.ok(value <= previous + 1e-6, `растушёвка немонотонна на x=${x}`);
    previous = value;
  }
});

check('маска brush: пустые штрихи, капсула, стирание, инверсия', () => {
  const width = 64;
  const height = 64;
  const empty = A.maskAlphaField({ shape: 'brush', strokes: [] }, width, height);
  assert.equal(Math.max(...Array.from(empty)), 0, 'пустые штрихи должны давать нули');
  const missing = A.maskAlphaField({ shape: 'brush' }, width, height);
  assert.equal(Math.max(...Array.from(missing)), 0, 'без strokes должны быть нули');

  const one = A.maskAlphaField({
    shape: 'brush',
    strokes: [{ x0: 0.2, y0: 0.5, x1: 0.8, y1: 0.5, r: 0.12, hardness: 1 }]
  }, width, height);
  assert.equal(one[32 * width + 32], 1, 'центр капсулы должен быть 1');
  assert.equal(one[32 * width + 14], 1, 'линия капсулы должна быть закрашена');
  assert.equal(one[0], 0, 'угол должен остаться 0');
  assert.equal(one[60 * width + 60], 0, 'вне капсулы 0');

  const erased = A.maskAlphaField({
    shape: 'brush',
    strokes: [
      { x0: 0.1, y0: 0.5, x1: 0.9, y1: 0.5, r: 0.18, hardness: 1 },
      { x0: 0.5, y0: 0.5, x1: 0.5, y1: 0.5, r: 0.1, hardness: 1, erase: true }
    ]
  }, width, height);
  assert.equal(erased[32 * width + 32], 0, 'стирание не убрало центр');
  assert.ok(erased[32 * width + 12] > 0.9, `стирание задело соседний участок: ${erased[32 * width + 12]}`);

  const inverted = A.maskAlphaField({
    shape: 'brush', invert: true,
    strokes: [{ x0: 0.5, y0: 0.5, x1: 0.5, y1: 0.5, r: 0.1 }]
  }, width, height);
  assert.equal(inverted[32 * width + 32], 0, 'инверсия центра');
  assert.equal(inverted[0], 1, 'инверсия угла');

  // Мягкая кисть спадает монотонно и слабее жёсткой на половине радиуса.
  const soft = A.maskAlphaField({
    shape: 'brush',
    strokes: [{ x0: 0.5, y0: 0.5, x1: 0.5, y1: 0.5, r: 0.2, hardness: 0 }]
  }, width, height);
  const hard = A.maskAlphaField({
    shape: 'brush',
    strokes: [{ x0: 0.5, y0: 0.5, x1: 0.5, y1: 0.5, r: 0.2, hardness: 1 }]
  }, width, height);
  const centre = 32 * width + 32;
  assert.ok(Math.abs(soft[centre] - 1) < 0.02, `мягкая кисть в центре ${soft[centre]}`);
  assert.ok(soft[centre + 6] < hard[centre + 6], 'мягкая кисть должна спадать');
  assert.ok(soft[centre + 6] > soft[centre + 10], 'спад должен быть монотонным');
  assert.equal(hard[centre + 11], 1, 'жёсткая кисть держит край');

  const malformed = A.maskAlphaField({
    shape: 'brush',
    strokes: [null, 'x', {}, { x0: 'a', y0: 0 }, { x0: 0.5, y0: 0.5, r: 0 }]
  }, width, height);
  assert.equal(Math.max(...Array.from(malformed)), 0, 'битые штрихи должны игнорироваться');
});

check('маски rect/ellipse/poly/group ведут себя как раньше', () => {
  const width = 32;
  const height = 32;
  const rect = A.maskAlphaField({ shape: 'rect', x: 0.25, y: 0.25, w: 0.5, h: 0.5, feather: 0 }, width, height);
  assert.equal(rect[16 * width + 16], 1, 'rect: центр');
  assert.equal(rect[2 * width + 2], 0, 'rect: снаружи');
  assert.equal(rect[16 * width + 8], 1, 'rect: левая граница');
  const ellipse = A.maskAlphaField({ shape: 'ellipse', x: 0.25, y: 0.25, w: 0.5, h: 0.5, feather: 0 }, width, height);
  assert.equal(ellipse[16 * width + 16], 1, 'ellipse: центр');
  assert.equal(ellipse[2 * width + 2], 0, 'ellipse: угол');
  const poly = A.maskAlphaField({
    shape: 'poly', points: [[0.2, 0.2], [0.8, 0.2], [0.8, 0.8], [0.2, 0.8]], feather: 0
  }, width, height);
  assert.equal(poly[16 * width + 16], 1, 'poly: внутри');
  assert.equal(poly[2 * width + 2], 0, 'poly: снаружи');
  const group = A.maskAlphaField({
    shape: 'group',
    parts: [
      { shape: 'rect', x: 0, y: 0, w: 0.5, h: 0.5, feather: 0 },
      { shape: 'rect', x: 0.5, y: 0.5, w: 0.5, h: 0.5, feather: 0 }
    ]
  }, width, height);
  assert.equal(group[8 * width + 8], 1, 'group: первая часть');
  assert.equal(group[24 * width + 24], 1, 'group: вторая часть');
  assert.equal(group[8 * width + 24], 0, 'group: между частями');
  const invertedRect = A.maskAlphaField({ shape: 'rect', x: 0.25, y: 0.25, w: 0.5, h: 0.5, feather: 0, invert: true }, width, height);
  assert.equal(invertedRect[16 * width + 16], 0, 'rect: инверсия');
  assert.equal(invertedRect[2 * width + 2], 1, 'rect: инверсия снаружи');
});

// ------------------------------------------------------------ 9. краевые ------
check('краевые кадры: 1×1, 2×1 и полностью прозрачный', () => {
  const cases = [
    { width: 1, height: 1, data: new Uint8ClampedArray([12, 34, 56, 0]) },
    { width: 2, height: 1, data: new Uint8ClampedArray([10, 20, 30, 255, 200, 180, 160, 255]) },
    image(9, 7, () => [0, 0, 0, 0])
  ];
  for (const [id] of NEW_EFFECTS) {
    for (const img of cases) {
      const out = A.effects[id].apply(img, defaults(id), {});
      assert.equal(out.width, img.width, `${id}: ширина ${img.width}×${img.height}`);
      assert.equal(out.height, img.height, `${id}: высота`);
      assert.equal(out.data.length, img.data.length, `${id}: длина`);
      assertFinite(out, `${id} ${img.width}×${img.height}`);
      assert.equal(out.data[3], img.data[3], `${id}: альфа первого пикселя`);
    }
  }
});

check('крайние значения числовых параметров не ломают эффекты', () => {
  for (const [id] of NEW_EFFECTS) {
    const effect = A.effects[id];
    const numeric = effect.params.filter((param) => param.type === 'range' || param.type === 'int');
    const low = {};
    const high = {};
    for (const param of numeric) {
      low[param.key] = param.min;
      high[param.key] = param.max;
    }
    for (const params of [low, high]) {
      const img = image(20, 14, (x, y) => [x * 12, y * 18, (x + y) * 6]);
      const out = effect.apply(img, Object.assign(defaults(id), params), {});
      assert.equal(out.data.length, img.data.length, `${id}: длина на крайних значениях`);
      assertFinite(out, `${id}: крайние значения`);
    }
  }
});

check('крайние значения choice/bool параметров не ломают эффекты', () => {
  for (const [id] of NEW_EFFECTS) {
    const effect = A.effects[id];
    const img = image(16, 12, (x, y) => [x * 15, y * 20, 128]);
    for (const param of effect.params) {
      if (param.type === 'choice') {
        for (const [value] of param.options) {
          const params = Object.assign(defaults(id), { [param.key]: value });
          const out = effect.apply(img, params, {});
          assertFinite(out, `${id}:${param.key}=${value}`);
        }
      } else if (param.type === 'bool') {
        const out = effect.apply(img, Object.assign(defaults(id), { [param.key]: true }), {});
        assertFinite(out, `${id}:${param.key}=true`);
      }
    }
  }
});

check('палитры 2.5 доступны эффектам пайплайна', () => {
  const img = image(16, 16, (x, y) => [x * 16, y * 16, 128]);
  for (const [key] of NEW_PALETTES) {
    const params = Object.assign(defaults('color.palette'), { palette: key });
    const out = A.effects['color.palette'].apply(img, params, {});
    assert.equal(out.data.length, img.data.length, `палитра ${key}`);
    assertFinite(out, `палитра ${key}`);
    const allowed = new Set(A.palettes[key].map((hex) => {
      const value = hex.replace('#', '');
      return `${parseInt(value.slice(0, 2), 16)},${parseInt(value.slice(2, 4), 16)},${parseInt(value.slice(4, 6), 16)}`;
    }));
    for (let i = 0; i < out.data.length; i += 4) {
      assert.ok(allowed.has(`${out.data[i]},${out.data[i + 1]},${out.data[i + 2]}`), `палитра ${key}: чужой цвет в ${i}`);
    }
  }
});

if (failures) {
  console.error(`effects 2.5 tests: ${failures} failure(s)`);
  process.exit(1);
}
console.log('effects 2.5 tests: PASS');
