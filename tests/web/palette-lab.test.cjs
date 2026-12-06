'use strict';

/*
 * Smart Palette Lab: цветовые преобразования Lab, извлечение палитры
 * (median cut и k-means), слияние похожих, гармонии, GPL/JSON и квантизация
 * с дизерингом. Модель без DOM.
 *
 *   node tests/web/palette-lab.test.cjs
 */
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');

const root = path.join(__dirname, '..', '..');
const context = { console };
context.self = context;
vm.createContext(context);
vm.runInContext(fs.readFileSync(path.join(root, 'docs', 'app', 'palette-lab.js'), 'utf8'), context, {
  filename: 'palette-lab.js'
});
const P = context.DSA_PALETTE_LAB;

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

/* Синтетический кадр: paint(x, y) возвращает [r, g, b, a]. */
function makeImage(width, height, paint) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const rgba = paint(x, y) || [0, 0, 0, 0];
      const i = (y * width + x) * 4;
      data[i] = rgba[0];
      data[i + 1] = rgba[1];
      data[i + 2] = rgba[2];
      data[i + 3] = rgba.length > 3 ? rgba[3] : 255;
    }
  }
  return { width, height, data };
}

const QUADRANTS = [
  [255, 0, 0, 255],
  [0, 160, 0, 255],
  [0, 0, 255, 255],
  [255, 255, 0, 255]
];

const quadrantImage = makeImage(64, 64, (x, y) => {
  const column = x < 32 ? 0 : 1;
  const row = y < 32 ? 0 : 1;
  return QUADRANTS[row * 2 + column];
});

const gradientImage = makeImage(64, 64, (x, y) => [
  Math.round((x / 63) * 255),
  Math.round((y / 63) * 255),
  Math.round(((x + y) / 126) * 255),
  255
]);

check('модуль экспортирует модель без open в node', () => {
  assert.equal(typeof P, 'object');
  assert.equal(typeof P.extractPalette, 'function');
  assert.equal(typeof P.quantize, 'function');
  assert.equal(typeof P.parseGpl, 'function');
  assert.equal(typeof P.harmony, 'function');
  assert.equal(typeof P.createQuantizer, 'function');
  assert.equal(P.open, undefined, 'UI не должен появляться без document');
});

check('Lab: белый даёт L≈100 и a,b≈0', () => {
  const lab = P.hexToLab('#FFFFFF');
  assert.ok(Math.abs(lab[0] - 100) < 0.05, `L=${lab[0]}`);
  assert.ok(Math.abs(lab[1]) < 0.05, `a=${lab[1]}`);
  assert.ok(Math.abs(lab[2]) < 0.05, `b=${lab[2]}`);
});

check('Lab: серый 128 даёт L≈53.6 и нулевую цветность', () => {
  const lab = P.hexToLab('#808080');
  assert.ok(Math.abs(lab[0] - 53.585) < 0.3, `L=${lab[0]}`);
  assert.ok(Math.hypot(lab[1], lab[2]) < 0.2, `chroma=${Math.hypot(lab[1], lab[2])}`);
});

check('Lab: красный даёт известные координаты', () => {
  const lab = P.hexToLab('#FF0000');
  assert.ok(Math.abs(lab[0] - 53.24) < 0.2, `L=${lab[0]}`);
  assert.ok(Math.abs(lab[1] - 80.09) < 0.3, `a=${lab[1]}`);
  assert.ok(Math.abs(lab[2] - 67.2) < 0.3, `b=${lab[2]}`);
});

check('Lab: round-trip hex → Lab → hex', () => {
  ['#000000', '#FFFFFF', '#A62B58', '#1F1519', '#2F7358', '#FCFAFB', '#7A6169'].forEach((hex) => {
    const back = P.labToHex(P.hexToLab(hex));
    assert.equal(back.length, 7);
    const a = P.hexToRgb(hex);
    const b = P.hexToRgb(back);
    for (let i = 0; i < 3; i += 1) {
      assert.ok(Math.abs(a[i] - b[i]) <= 1, `${hex} → ${back}, канал ${i}`);
    }
  });
});

check('ΔE CIE76: 0 для одного цвета и большое для разных', () => {
  assert.ok(P.deltaE('#A62B58', '#A62B58') < 1e-9);
  assert.ok(P.deltaE('#FF0000', '#00A000') > 50);
  const compare = P.compareColors('#000000', '#FFFFFF');
  assert.equal(compare.a, '#000000');
  assert.ok(compare.deltaE > 99);
  assert.ok(compare.contrast > 20);
});

check('median cut: четыре квадранта дают четыре цвета', () => {
  const colors = P.extractPalette(quadrantImage, { count: 4, algorithm: 'median-cut', quality: 'exact' });
  assert.equal(colors.length, 4, `получено ${colors.join(',')}`);
  QUADRANTS.forEach((rgba) => {
    const hex = P.rgbToHex(rgba[0], rgba[1], rgba[2]);
    const best = Math.min.apply(null, colors.map((color) => P.deltaE(hex, color)));
    assert.ok(best < 6, `нет близкого цвета к ${hex} (ΔE ${best.toFixed(1)})`);
  });
});

check('median cut: количество ограничено 2…64', () => {
  const one = P.extractPalette(gradientImage, { count: 1 });
  assert.ok(one.length >= 2);
  assert.equal(P.clampCount(1), 2);
  assert.equal(P.clampCount(999), 64);
  const many = P.extractPalette(gradientImage, { count: 64 });
  assert.ok(many.length <= 64);
});

check('k-means: один seed даёт одинаковую палитру', () => {
  const options = { count: 4, algorithm: 'kmeans', quality: 'exact', seed: 7 };
  const first = P.extractPalette(quadrantImage, options);
  const second = P.extractPalette(quadrantImage, options);
  assert.deepEqual(Array.from(first), Array.from(second));
  assert.equal(first.length, 4);
  QUADRANTS.forEach((rgba) => {
    const hex = P.rgbToHex(rgba[0], rgba[1], rgba[2]);
    const best = Math.min.apply(null, first.map((color) => P.deltaE(hex, color)));
    assert.ok(best < 6, `k-means не нашёл ${hex}`);
  });
});

check('прозрачные пиксели не попадают в палитру', () => {
  const image = makeImage(48, 48, (x) => (x < 24 ? [255, 0, 0, 255] : [0, 255, 0, 0]));
  const colors = P.extractPalette(image, { count: 4, quality: 'exact' });
  const green = '#00FF00';
  assert.ok(!colors.includes(green), `прозрачный зелёный попал: ${colors.join(',')}`);
  colors.forEach((color) => {
    assert.ok(P.deltaE(color, '#FF0000') < 6, `лишний цвет ${color}`);
  });
});

check('порог альфы управляемый', () => {
  const image = makeImage(32, 32, (x) => (x < 16 ? [255, 0, 0, 255] : [0, 0, 255, 100]));
  const opaqueOnly = P.extractPalette(image, { count: 4, quality: 'exact', alphaFloor: 128 });
  assert.ok(!opaqueOnly.some((color) => P.deltaE(color, '#0000FF') < 8), 'альфа 100 прошла порог 128');
  const withHalf = P.extractPalette(image, { count: 4, quality: 'exact', alphaFloor: 40 });
  assert.ok(withHalf.some((color) => P.deltaE(color, '#0000FF') < 8), 'альфа 100 не прошла порог 40');
});

check('серый кадр даёт серую палитру', () => {
  const image = makeImage(64, 8, (x) => {
    const value = Math.round((x / 63) * 255);
    return [value, value, value, 255];
  });
  const colors = P.extractPalette(image, { count: 5, quality: 'exact' });
  assert.equal(colors.length, 5);
  colors.forEach((hex) => {
    const lab = P.hexToLab(hex);
    assert.ok(Math.hypot(lab[1], lab[2]) < 1.5, `${hex}: цветность ${Math.hypot(lab[1], lab[2]).toFixed(2)}`);
    const rgb = P.hexToRgb(hex);
    assert.ok(Math.abs(rgb[0] - rgb[1]) <= 2 && Math.abs(rgb[1] - rgb[2]) <= 2, `${hex} не серый`);
  });
});

check('слияние почти одинаковых цветов (ΔE < 4)', () => {
  const merged = P.mergeSimilar(['#FF0000', '#FF0101', '#00FF00'], 4);
  assert.equal(merged.length, 2, merged.join(','));
  assert.ok(P.deltaE(merged[0], '#FF0000') < 2, `представитель ${merged[0]}`);
  assert.equal(P.mergeSimilar(['#FF0000', '#00FF00'], 4).length, 2);
});

check('поиск похожих возвращает пары с ΔE', () => {
  const near = P.findSimilar(['#A62B58', '#A72C59', '#1F1519'], '#A62B58', 4);
  assert.equal(near.length, 1);
  assert.equal(near[0].hex, '#A72C59');
  assert.ok(near[0].deltaE < 4);
});

check('сортировка по светимости Lab', () => {
  const sorted = P.sortPalette(['#FFFFFF', '#1F1519', '#A62B58'], 'luminance');
  assert.equal(sorted[0], '#1F1519');
  assert.equal(sorted[2], '#FFFFFF');
});

check('гармонии дают валидные hex и нужное число цветов', () => {
  const expected = {
    complementary: 2,
    analogous: 3,
    triadic: 3,
    'split-complementary': 3,
    monochromatic: 5
  };
  Object.keys(expected).forEach((type) => {
    const colors = P.harmony('#A62B58', type);
    assert.equal(colors.length, expected[type], `${type}: ${colors.join(',')}`);
    assert.equal(new Set(colors).size, expected[type], `${type}: дубликаты ${colors.join(',')}`);
    colors.forEach((hex) => assert.match(hex, /^#[0-9A-F]{6}$/, `${type}: ${hex}`));
  });
  const complementary = P.harmony('#A62B58', 'complementary');
  assert.equal(complementary[0], '#A62B58', 'базовый цвет первый');
  // Complementary — это поворот тона на 180°, а не «примерный» цвет.
  const base = P.hexToHsl('#A62B58');
  const partner = P.hexToHsl(complementary[1]);
  assert.ok(Math.abs(((partner.h - base.h + 360) % 360) - 180) < 1.5, 'тон не на 180°');
});

check('гармония от серого не повторяет один и тот же цвет', () => {
  ['#808080', '#000000', '#FFFFFF'].forEach((base) => {
    ['complementary', 'analogous', 'triadic', 'split-complementary', 'monochromatic'].forEach((type) => {
      const colors = P.harmony(base, type);
      assert.equal(new Set(colors).size, colors.length, `${base} ${type}: ${colors.join(',')}`);
    });
  });
});

check('GPL: экспорт и разбор — один и тот же набор', () => {
  const colors = ['#A62B58', '#1F1519', '#FCFAFB', '#2F7358'];
  const text = P.toGpl('Mitra', colors, { '#A62B58': 'Роза' });
  assert.ok(text.startsWith('GIMP Palette'));
  assert.ok(text.includes('Name: Mitra'));
  assert.deepEqual(Array.from(P.parseGpl(text)), colors);
  const entries = P.parseGplEntries(text);
  assert.equal(entries.length, colors.length);
  assert.equal(entries[0].name, 'Роза');
});

check('GPL: разбор настоящего файла с именами', () => {
  const text = [
    'GIMP Palette',
    'Name: Test',
    'Columns: 4',
    '#',
    '255   0   0\tКрасный',
    '  0 128   0\tЗелёный'
  ].join('\n');
  assert.deepEqual(Array.from(P.parseGpl(text)), ['#FF0000', '#008000']);
  assert.equal(P.parseGplEntries(text)[1].name, 'Зелёный');
  assert.throws(() => P.parseGpl('не палитра и не hex'), /gpl|hex/i);
});

check('JSON: экспорт и разбор сохраняют имя и цвета', () => {
  const text = P.toJson({ name: 'Кино', colors: ['#1F1519', '#FCFAFB'], names: { '#1F1519': 'Ночь' } });
  const back = P.fromJson(text);
  assert.equal(back.name, 'Кино');
  assert.deepEqual(Array.from(back.colors), ['#1F1519', '#FCFAFB']);
  assert.equal(back.names['#1F1519'], 'Ночь');
});

check('квантизация сводит кадр к палитре', () => {
  const colors = ['#000000', '#404040', '#808080', '#FFFFFF'];
  const result = P.quantize(gradientImage, colors, { dither: 'none' });
  assert.equal(result.width, 64);
  assert.equal(result.height, 64);
  const unique = P.countUnique(result.data);
  assert.ok(unique <= colors.length, `уникальных ${unique}`);
  assert.ok(unique >= 2, 'результат не должен схлопнуться в один цвет');
});

check('квантизация сохраняет альфу', () => {
  const image = makeImage(8, 8, (x) => (x < 4 ? [255, 0, 0, 255] : [0, 0, 0, 0]));
  const result = P.quantize(image, ['#FF0000', '#FFFFFF'], { dither: 'none' });
  for (let i = 0; i < 8 * 8; i += 1) {
    const alpha = result.data[i * 4 + 3];
    const x = i % 8;
    if (x < 4) assert.equal(alpha, 255);
    else assert.equal(alpha, 0);
  }
});

check('Bayer и Floyd–Steinberg дают разные результаты', () => {
  const colors = ['#000000', '#FFFFFF'];
  const bayer = P.quantize(gradientImage, colors, { dither: 'bayer', strength: 1 });
  const floyd = P.quantize(gradientImage, colors, { dither: 'floyd' });
  const plain = P.quantize(gradientImage, colors, { dither: 'none' });
  const sample = (image) => {
    const out = [];
    for (let i = 0; i < 64 * 64; i += 37) out.push(image.data[i * 4]);
    return out.join(',');
  };
  assert.notEqual(sample(bayer), sample(plain), 'Bayer не изменил кадр');
  assert.notEqual(sample(floyd), sample(plain), 'Floyd–Steinberg не изменил кадр');
  assert.notEqual(sample(bayer), sample(floyd), 'Bayer и FS совпали');
});

check('пошаговый квантизатор даёт тот же результат, что полный проход', () => {
  const colors = ['#000000', '#777777', '#FFFFFF'];
  const full = P.quantize(gradientImage, colors, { dither: 'floyd' });
  const quantizer = P.createQuantizer(gradientImage, colors, { dither: 'floyd' });
  let guard = 0;
  while (!quantizer.stepRows(5) && guard < 200) guard += 1;
  assert.ok(quantizer.isDone());
  const stepped = quantizer.getResult();
  assert.deepEqual(Array.from(stepped.data), Array.from(full.data));
});

check('превью без дизеринга совпадает с шагом color.palette (Oklab) пиксель в пиксель', () => {
  /* Превью Palette Lab и применённый шаг обязаны выбирать одни и те же цвета:
   * движок ищет ближайший цвет в Oklab, значит и превью считает в Oklab. */
  const engineContext = { console };
  engineContext.self = engineContext;
  vm.createContext(engineContext);
  vm.runInContext(
    fs.readFileSync(path.join(root, 'docs', 'app', 'algorithms.js'), 'utf8'),
    engineContext,
    { filename: 'algorithms.js' }
  );
  const DSA = engineContext.DSA;
  /* Детерминированный «шум» + плавные переходы: много пограничных пикселей
   * между близкими цветами палитры, где CIE Lab и Oklab расходятся. */
  let seed = 12345;
  const rand = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const image = makeImage(96, 96, (x, y) => [
    Math.round(255 * ((x / 95) * 0.7 + rand() * 0.3)),
    Math.round(255 * ((y / 95) * 0.7 + rand() * 0.3)),
    Math.round(255 * (((x + y) / 190) * 0.6 + rand() * 0.4)),
    255
  ]);
  const colors = ['#1B2A41', '#324A5F', '#0C1821', '#CCC9DC', '#7A9E9F', '#C75146', '#EAD2AC', '#4F5D75'];
  const preview = P.quantize(image, colors, { dither: 'none' });
  const step = {
    effect: 'color.palette',
    params: { palette: 'custom', custom_palette: colors.join(','), space: 'oklab' }
  };
  const engine = DSA.applyPipeline(
    { width: image.width, height: image.height, data: new Uint8ClampedArray(image.data) },
    [step],
    {}
  );
  let mismatches = 0;
  for (let i = 0; i < image.data.length; i += 4) {
    if (
      preview.data[i] !== engine.data[i]
      || preview.data[i + 1] !== engine.data[i + 1]
      || preview.data[i + 2] !== engine.data[i + 2]
    ) mismatches += 1;
  }
  assert.equal(mismatches, 0, `${mismatches} из ${image.width * image.height} пикселей превью отличаются от шага`);
});

check('хранилище: палитры, избранное, поиск, дублирование', () => {
  let store = P.emptyStore();
  store = P.addPalette(store, { name: 'Кино', colors: ['#1F1519', '#FCFAFB'], category: 'Кино' });
  store = P.addPalette(store, { name: 'Печать', colors: ['#000000', '#FF0000'], category: 'Печать' });
  assert.equal(store.palettes.length, 2);
  // Одноимённая палитра заменяет прежнюю, а не плодит дубликат.
  store = P.addPalette(store, { name: 'Кино', colors: ['#1F1519', '#FCFAFB', '#A62B58'] });
  assert.equal(store.palettes.length, 2);
  const cinema = store.palettes.find((item) => item.name === 'Кино');
  assert.equal(cinema.colors.length, 3);
  assert.equal(P.listPalettes(store, { query: 'кин' }).length, 1);
  assert.equal(P.listPalettes(store, { category: 'Печать' }).length, 1);
  store = P.toggleFavorite(store, cinema.id);
  assert.equal(P.listPalettes(store, { favoriteOnly: true }).length, 1);
  store = P.duplicatePalette(store, cinema.id);
  assert.equal(store.palettes.length, 3);
  assert.ok(store.palettes.some((item) => item.name === 'Кино (копия)'));
  assert.throws(() => P.renamePalette(store, cinema.id, 'Печать'), /уже есть/);
  store = P.renamePalette(store, cinema.id, 'Кино 2');
  assert.ok(store.palettes.some((item) => item.name === 'Кино 2'));
  store = P.setCategory(store, cinema.id, 'Архив');
  assert.equal(P.findPalette(store, cinema.id).category, 'Архив');
  store = P.deletePalette(store, cinema.id);
  assert.equal(P.findPalette(store, cinema.id), null);
  assert.equal(P.listPalettes(store, { query: 'кино' }).length, 1, 'копия осталась');
});

check('хранилище: мусор в localStorage не ломает разбор', () => {
  const store = P.sanitizeStore({
    version: 1,
    palettes: [
      null,
      { name: 'ok', colors: ['#fff', 'нет-цвета'], category: '' },
      { name: 'пусто', colors: [] }
    ]
  });
  assert.equal(store.palettes.length, 1);
  assert.deepEqual(Array.from(store.palettes[0].colors), ['#FFFFFF']);
  assert.equal(store.palettes[0].category, 'Общее');
  const junk = P.sanitizeStore('мусор');
  assert.equal(junk.version, 1);
  assert.equal(junk.palettes.length, 0);
});

check('прозрачные и цветные пиксели считаются через countUnique', () => {
  const image = makeImage(4, 1, (x) => (x < 2 ? [1, 2, 3, 255] : [1, 2, 3, 0]));
  assert.equal(P.countUnique(image.data), 1);
});

console.log(`\npalette-lab tests: ${failures ? 'FAIL' : 'PASS'} (${passes} ok, ${failures} fail)`);
process.exit(failures ? 1 : 0);
