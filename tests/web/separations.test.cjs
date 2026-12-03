'use strict';

/*
 * Разделение на каналы: CMYK (UCR/GCR/без чёрной) и RGB.
 *
 *   node tests/web/separations.test.cjs
 */
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');

const root = path.join(__dirname, '..', '..');
const context = { console };
context.self = context;
vm.createContext(context);
vm.runInContext(fs.readFileSync(path.join(root, 'docs', 'app', 'separations.js'), 'utf8'), context, {
  filename: 'separations.js'
});
const S = context.DSA_SEPARATIONS;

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

/* Изображение из одного цвета (плюс необязательная альфа). */
function solid(rgb, alpha) {
  const data = new Uint8ClampedArray(4 * 4);
  for (let i = 0; i < 4; i += 1) {
    data[i * 4] = rgb[0];
    data[i * 4 + 1] = rgb[1];
    data[i * 4 + 2] = rgb[2];
    data[i * 4 + 3] = alpha === undefined ? 255 : alpha;
  }
  return { width: 2, height: 2, data };
}

const inkOf = (plate, index) => plate.data[(index || 0) * 4];
const grayOf = (plate, index) => {
  const i = (index || 0) * 4;
  assert.equal(plate.data[i], plate.data[i + 1], 'канал должен быть серым');
  assert.equal(plate.data[i], plate.data[i + 2], 'канал должен быть серым');
  assert.equal(plate.data[i + 3], 255, 'альфа пластины непрозрачная');
  return plate.data[i];
};

check('модуль экспортирует API', () => {
  assert.ok(S);
  for (const name of ['separate', 'separateCmyk', 'separateRgb', 'coverage', 'reportText']) {
    assert.equal(typeof S[name], 'function', name);
  }
  assert.deepEqual(Array.from(S.MODES), ['none', 'cmyk', 'rgb']);
});

check('CMYK: белый — без краски, чёрный — только K', () => {
  const white = S.separateCmyk(solid([255, 255, 255]));
  for (const plate of white.plates) assert.equal(inkOf(plate), 0, 'белый не должен давать краску');

  const black = S.separateCmyk(solid([0, 0, 0]));
  assert.equal(inkOf(black.plates[3]), 255, 'чёрная форма должна быть полной');
  assert.equal(inkOf(black.plates[0]), 0, 'C при полном K должна быть пустой');
  assert.equal(inkOf(black.plates[1]), 0);
  assert.equal(inkOf(black.plates[2]), 0);
});

check('CMYK: чистые каналы дают свою форму', () => {
  const red = S.separateCmyk(solid([255, 0, 0]));
  assert.equal(inkOf(red.plates[0]), 0, 'C в красном');
  assert.equal(inkOf(red.plates[1]), 255, 'M в красном');
  assert.equal(inkOf(red.plates[2]), 255, 'Y в красном: красный = M + Y');
  assert.equal(inkOf(red.plates[3]), 0, 'K в красном');

  const green = S.separateCmyk(solid([0, 255, 0]));
  assert.equal(inkOf(green.plates[0]), 255, 'C в зелёном: зелёный = C + Y');
  assert.equal(inkOf(green.plates[1]), 0, 'M в зелёном');
  assert.equal(inkOf(green.plates[2]), 255, 'Y в зелёном');

  const blue = S.separateCmyk(solid([0, 0, 255]));
  assert.equal(inkOf(blue.plates[0]), 255);
  assert.equal(inkOf(blue.plates[1]), 255);
  assert.equal(inkOf(blue.plates[2]), 0);
  assert.equal(inkOf(blue.plates[3]), 0);
});

check('CMYK: серый уходит в чёрную форму (UCR)', () => {
  const gray = S.separateCmyk(solid([100, 100, 100]));
  const k = inkOf(gray.plates[3]);
  assert.equal(k, 155, 'K = 255 − 100');
  for (const plate of gray.plates.slice(0, 3)) {
    assert.ok(inkOf(plate) <= 1, `цветные формы должны быть пустыми, получили ${inkOf(plate)}`);
  }
});

check('CMYK без чёрной: серый даёт три равные формы', () => {
  const gray = S.separateCmyk(solid([100, 100, 100]), { black: 'none' });
  assert.equal(inkOf(gray.plates[3]), 0);
  for (const plate of gray.plates.slice(0, 3)) assert.equal(inkOf(plate), 155);
});

check('CMYK с GCR: чёрной меньше, цветных больше', () => {
  const gray = S.separateCmyk(solid([100, 100, 100]), { black: 'gcr' });
  const k = inkOf(gray.plates[3]);
  assert.equal(k, Math.round(155 * 0.7));
  assert.ok(inkOf(gray.plates[0]) > 0, 'цветные формы не должны быть пустыми при GCR');
});

check('CMYK: прозрачные пиксели не дают краски', () => {
  const result = S.separateCmyk(solid([0, 0, 0], 0));
  for (const plate of result.plates) assert.equal(inkOf(plate), 0);
});

check('RGB: пластины повторяют каналы', () => {
  const result = S.separateRgb(solid([10, 120, 240]));
  assert.equal(grayOf(result.plates[0]), 10);
  assert.equal(grayOf(result.plates[1]), 120);
  assert.equal(grayOf(result.plates[2]), 240);
  assert.deepEqual(Array.from(result.names), ['R', 'G', 'B']);
});

check('размеры пластин совпадают с исходником', () => {
  const image = { width: 5, height: 3, data: new Uint8ClampedArray(5 * 3 * 4).fill(200) };
  for (const mode of ['cmyk', 'rgb']) {
    const result = S.separate(image, mode);
    assert.equal(result.plates.length, mode === 'cmyk' ? 4 : 3);
    for (const plate of result.plates) {
      assert.equal(plate.width, 5);
      assert.equal(plate.height, 3);
      assert.equal(plate.data.length, 5 * 3 * 4);
    }
  }
});

check('покрытие считается по среднему количеству краски', () => {
  const half = {
    width: 2,
    height: 1,
    data: new Uint8ClampedArray([0, 0, 0, 255, 255, 255, 255, 255])
  };
  const result = S.separateCmyk(half);
  const stats = S.coverage(result);
  assert.equal(stats.length, 4);
  const k = stats.find((item) => item.name === 'K');
  assert.ok(Math.abs(k.coverage - 0.5) < 0.01, String(k.coverage));
});

check('отчёт перечисляет формы и честно говорит о профиле', () => {
  const text = S.reportText(S.separateCmyk(solid([10, 20, 30])), { name: 'demo.png' });
  assert.ok(text.includes('файл: demo.png'));
  assert.ok(text.includes('режим: CMYK'));
  assert.ok(text.includes('C:'));
  assert.ok(text.includes('профиль не применялся'));
});

check('неизвестный режим и пустое изображение — понятные ошибки', () => {
  assert.throws(() => S.separate(solid([0, 0, 0]), 'hsv'), /Неизвестный режим/);
  assert.throws(() => S.separateCmyk(null), /Нет изображения/);
  assert.throws(() => S.separateRgb({}), /Нет изображения/);
});

check('результат детерминирован', () => {
  const image = solid([37, 200, 91]);
  const first = S.separateCmyk(image);
  const second = S.separateCmyk(image);
  assert.deepEqual(Array.from(first.plates[0].data), Array.from(second.plates[0].data));
});

check('TAC: максимум и среднее по всем формам', () => {
  const gray = S.separate(solid([128, 128, 128]), 'cmyk');
  const grayTac = S.tac(gray);
  assert.ok(grayTac.maxPercent > 45 && grayTac.maxPercent < 55, `серый 50 %: ${grayTac.maxPercent}`);
  const blue = S.separate(solid([0, 0, 255]), 'cmyk');
  const blueTac = S.tac(blue);
  assert.ok(blueTac.maxPercent > 195 && blueTac.maxPercent < 205, `синий: ${blueTac.maxPercent}`);
  assert.equal(Math.round(grayTac.maxPercent), Math.round(grayTac.averagePercent));
});

check('UCR/GCR/без чёрной выбираются через публичный API', () => {
  const image = solid([40, 90, 160]);
  const ucr = S.separate(image, 'cmyk', { black: 'ucr' });
  const gcr = S.separate(image, 'cmyk', { black: 'gcr' });
  const none = S.separate(image, 'cmyk', { black: 'none' });
  assert.equal(ucr.black, 'ucr');
  assert.equal(gcr.black, 'gcr');
  assert.equal(none.black, 'none');
  const ucrK = ucr.plates[3].data[0];
  const gcrK = gcr.plates[3].data[0];
  assert.ok(gcrK > 0 && gcrK < ucrK, `GCR должен давать меньше чёрной: ${gcrK} < ${ucrK}`);
  assert.equal(none.plates[3].data[0], 0);
});

check('отчёт печати: DPI, физический размер и TAC', () => {
  const plates = S.separate(solid([0, 0, 0], 255), 'cmyk');
  const text = S.reportText(plates, { name: 'card.png', dpi: 300 });
  assert.match(text, /физический размер при 300 DPI/);
  assert.match(text, /TAC max: /);
  assert.match(text, /TAC средний: /);
  assert.match(text, /чёрная: ucr/);
});

if (failures) {
  console.error(`separations tests: ${failures} failure(s)`);
  process.exit(1);
}
console.log('separations tests: PASS');
