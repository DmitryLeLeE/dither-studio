'use strict';

/*
 * Палитры веб-версии: извлечение из изображения (median cut) и импорт GPL/hex.
 *
 *   node tests/web/palettes.test.cjs
 */
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');

const root = path.join(__dirname, '..', '..');
const context = { console };
context.self = context;
vm.createContext(context);
vm.runInContext(fs.readFileSync(path.join(root, 'docs', 'app', 'palettes.js'), 'utf8'), context, {
  filename: 'palettes.js'
});
const P = context.DSA_PALETTES;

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

function image(width, height, parts) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const i = (y * width + x) * 4;
      const colour = parts(x, y);
      data[i] = colour[0];
      data[i + 1] = colour[1];
      data[i + 2] = colour[2];
      data[i + 3] = colour.length > 3 ? colour[3] : 255;
    }
  }
  return { width, height, data };
}

const near = (hex, target, tolerance) => {
  const a = hex.replace('#', '');
  const b = target.replace('#', '');
  for (let i = 0; i < 3; i += 1) {
    const left = parseInt(a.slice(i * 2, i * 2 + 2), 16);
    const right = parseInt(b.slice(i * 2, i * 2 + 2), 16);
    if (Math.abs(left - right) > tolerance) return false;
  }
  return true;
};

check('модуль экспортирует API', () => {
  assert.ok(P, 'DSA_PALETTES не объявлен');
  for (const name of ['parseGpl', 'parseHexList', 'extractPalette', 'toCsv', 'describe', 'renamePalette']) {
    assert.equal(typeof P[name], 'function', name);
  }
});

check('hex-список: варианты записи, дубликаты и мусор', () => {
  const parsed = P.parseHexList('#ff0000, 00ff00; #0000FF\n#ff0000 мусор #abc');
  assert.deepEqual(Array.from(parsed), ['#FF0000', '#00FF00', '#0000FF', '#AABBCC']);
});

check('GPL: заголовок, комментарии, Name/Columns и значения', () => {
  const text = [
    'GIMP Palette',
    'Name: Mitra Cinema',
    'Columns: 4',
    '# комментарий',
    '17  17  17\tBlack',
    '247 244 236\tPaper',
    '255 0 0',
    '300 0 0' // вне диапазона — отбрасываем
  ].join('\n');
  const colors = P.parseGpl(text);
  assert.deepEqual(Array.from(colors), ['#111111', '#F7F4EC', '#FF0000']);
});

check('GPL: файл без заголовка отвергается, но чистый hex-список принимается', () => {
  assert.throws(() => P.parseGpl('это не палитра'), /GPL|gpl/);
  assert.deepEqual(Array.from(P.parseGpl('#000000 #FFFFFF')), ['#000000', '#FFFFFF']);
});

check('извлечение находит настоящие цвета картинки', () => {
  const img = image(60, 60, (x, y) => {
    if (x < 20) return [17, 17, 17];
    if (x < 40) return [255, 0, 0];
    return [255, 255, 255];
  });
  const colors = P.extractPalette(img, 3);
  assert.equal(colors.length, 3);
  const targets = ['#111111', '#FF0000', '#FFFFFF'];
  for (const target of targets) {
    assert.ok(colors.some((color) => near(color, target, 12)), `нет цвета ${target}: ${colors}`);
  }
});

check('предел цветов соблюдается, результат отсортирован по яркости', () => {
  const img = image(40, 40, (x, y) => [x * 6, y * 6, 128]);
  for (const count of [2, 4, 8, 16]) {
    const colors = P.extractPalette(img, count);
    assert.ok(colors.length <= count, `${colors.length} > ${count}`);
    const luma = (hex) => {
      const v = hex.replace('#', '');
      return 0.2126 * parseInt(v.slice(0, 2), 16) + 0.7152 * parseInt(v.slice(2, 4), 16) + 0.0722 * parseInt(v.slice(4, 6), 16);
    };
    for (let i = 1; i < colors.length; i += 1) {
      assert.ok(luma(colors[i]) >= luma(colors[i - 1]) - 1e-9, 'порядок по яркости нарушен');
    }
  }
});

check('извлечение детерминировано', () => {
  const img = image(50, 50, (x, y) => [x * 5, y * 5, (x + y) * 2]);
  assert.deepEqual(Array.from(P.extractPalette(img, 6)), Array.from(P.extractPalette(img, 6)));
});

check('прозрачные пиксели не участвуют', () => {
  const img = image(40, 40, (x) => (x < 20 ? [255, 0, 0, 0] : [0, 0, 255]));
  const colors = P.extractPalette(img, 4);
  assert.ok(colors.every((color) => !near(color, '#FF0000', 30)), `прозрачный красный попал: ${colors}`);
});

check('пустое изображение и мусор дают понятные ошибки', () => {
  assert.throws(() => P.extractPalette(null, 4), /Нет изображения/);
  const empty = image(8, 8, () => [0, 0, 0, 0]);
  assert.throws(() => P.extractPalette(empty, 4), /видимых пикселей/);
});

check('свои палитры: слияние, замена одноимённой, удаление и поиск', () => {
  let list = P.upsertPalette([], 'Mitra Cinema', ['#111111', '#F7F4EC', '#E2452F']);
  assert.equal(list.length, 1);
  assert.equal(list[0].name, 'Mitra Cinema');
  assert.deepEqual(Array.from(list[0].colors), ['#111111', '#F7F4EC', '#E2452F']);
  const firstId = list[0].id;

  // то же имя — заменяем, id сохраняется
  list = P.upsertPalette(list, '  mitra   cinema ', ['#000000', '#FFFFFF']);
  assert.equal(list.length, 1);
  assert.equal(list[0].id, firstId);
  assert.equal(list[0].name.toLowerCase(), 'mitra cinema');
  assert.deepEqual(Array.from(list[0].colors), ['#000000', '#FFFFFF']);

  // вторая палитра
  list = P.upsertPalette(list, 'Winter', ['#0B1020', '#9FB4D9']);
  assert.equal(list.length, 2);
  const winter = P.findPalette(list, list[1].id);
  assert.equal(winter.name, 'Winter');

  // поиск по набору цветов
  assert.equal(P.matchPalette(list, ['#000000', '#FFFFFF']).name.toLowerCase(), 'mitra cinema');
  assert.equal(P.matchPalette(list, ['#123456']), null);

  // удаление
  list = P.removePalette(list, winter.id);
  assert.equal(list.length, 1);
  assert.equal(P.findPalette(list, winter.id), null);
});

check('переименование без дубликата имени и защита чужого id', () => {
  let list = P.upsertPalette([], 'Первая', ['#101010']);
  list = P.upsertPalette(list, 'Вторая', ['#202020']);
  assert.throws(() => P.renamePalette(list, list[0].id, 'вторая'), /уже есть/);
  const renamed = P.renamePalette(list, list[0].id, '  Новая  ');
  assert.equal(renamed[0].name, 'Новая');
  assert.equal(renamed[0].id, list[0].id);
  assert.equal(P.renamePalette(list, 'nope', 'X').length, 2);
});

check('id палитры уникален при создании в одну миллисекунду', () => {
  const ids = new Set(Array.from({ length: 20 }, () => P.makePaletteId('Палитра')));
  assert.equal(ids.size, 20);
});

check('свои палитры: пустая палитра и имя по умолчанию', () => {
  assert.throws(() => P.upsertPalette([], 'пусто', []), /Пустая палитра/);
  const list = P.upsertPalette([], '   ', ['#101010']);
  assert.equal(list[0].name, 'Своя палитра');
  assert.ok(list[0].id.startsWith('paleta-') || list[0].id.length > 3);
});

check('экспорт в .gpl читается обратно нашим же парсером', () => {
  const colors = ['#111111', '#F7F4EC', '#E2452F', '#1F4E8C'];
  const text = P.toGpl('Mitra Winter', colors);
  assert.ok(text.startsWith('GIMP Palette'));
  assert.ok(text.includes('Name: Mitra Winter'));
  assert.deepEqual(Array.from(P.parseGpl(text)), colors);
  assert.throws(() => P.toGpl('x', []), /Пустая палитра/);
});

check('csv и описание для интерфейса', () => {
  assert.equal(P.toCsv(['#FF0000', '#ff0000', '#00FF00']), '#FF0000,#00FF00');
  assert.equal(P.describe(['#000000', '#FFFFFF']), '2 цвета');
  assert.equal(P.describe(['#000000']), '1 цвет');
  assert.equal(P.describe(['#000000', '#111111', '#222222', '#333333', '#444444']), '5 цветов');
});

check('большое изображение прореживается, но остаётся быстрым', () => {
  const img = image(600, 400, (x, y) => [x % 256, y % 256, 90]);
  const started = Date.now();
  const colors = P.extractPalette(img, 12);
  const elapsed = Date.now() - started;
  assert.ok(colors.length <= 12);
  assert.ok(elapsed < 2000, `слишком медленно: ${elapsed} мс`);
});

if (failures) {
  console.error(`palettes tests: ${failures} failure(s)`);
  process.exit(1);
}
console.log('palettes tests: PASS');
