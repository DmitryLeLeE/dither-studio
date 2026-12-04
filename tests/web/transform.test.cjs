'use strict';

/*
 * Геометрия кадра (docs/app/transform.js): обрезка, масштаб, отражение,
 * поворот, перспектива. Проверяем числа, а не отсутствие исключений:
 * границы пикселей, точные байты известных узоров, направление поворота,
 * направление сдвига в перспективе и порядок операций в apply().
 *
 *   node tests/web/transform.test.cjs
 */
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');

// Модуль — обычный IIFE, которому нужен только глобальный «self». Грузим его в
// текущем realm: объекты и ошибки остаются родными для assert, и код не теряет
// скорость из-за песочницы vm (на ней те же вызовы в 20 раз медленнее).
const sandbox = {};
new Function('self', 'window', fs.readFileSync(
  path.join(__dirname, '..', '..', 'docs', 'app', 'transform.js'), 'utf8'
))(sandbox, sandbox);
const T = sandbox.DSTRANSFORM;

let failures = 0;
let checks = 0;
function check(name, fn) {
  checks += 1;
  try {
    fn();
    console.log(`ok   ${name}`);
  } catch (error) {
    failures += 1;
    console.error(`FAIL ${name} — ${error.message}`);
  }
}

// ------------------------------------------------------------------ утилиты

function makeImage(width, height, paint) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const rgba = paint(x, y);
      const at = (y * width + x) * 4;
      data[at] = rgba[0];
      data[at + 1] = rgba[1];
      data[at + 2] = rgba[2];
      data[at + 3] = rgba[3] === undefined ? 255 : rgba[3];
    }
  }
  return { width, height, data };
}

function bytes(image) {
  return Array.from(image.data);
}

function pixel(image, x, y) {
  const at = (y * image.width + x) * 4;
  return [image.data[at], image.data[at + 1], image.data[at + 2], image.data[at + 3]];
}

function assertPixel(image, x, y, expected, label) {
  assert.deepEqual(pixel(image, x, y), expected, `${label} — пиксель (${x}, ${y})`);
}

function assertShape(image, width, height, label) {
  assert.equal(image.width, width, `${label}: ширина`);
  assert.equal(image.height, height, `${label}: высота`);
  assert.equal(image.data.length, width * height * 4, `${label}: длина буфера`);
  assert.ok(Number.isInteger(image.width) && Number.isInteger(image.height), label);
}

function assertBytesOnly(image, label) {
  for (let i = 0; i < image.data.length; i += 1) {
    assert.ok(Number.isFinite(image.data[i]), `${label}: байт ${i} не конечное число`);
    assert.ok(image.data[i] >= 0 && image.data[i] <= 255, `${label}: байт ${i} вне 0…255`);
  }
}

function throwsTransform(fn, label) {
  let caught = null;
  try {
    fn();
  } catch (error) {
    caught = error;
  }
  assert.ok(caught, `${label}: ожидалась ошибка TransformError`);
  assert.ok(caught instanceof T.TransformError, `${label}: ожидался TransformError, получено ${caught && caught.name}`);
  assert.ok(caught instanceof Error, `${label}: TransformError должен наследовать Error`);
  assert.equal(caught.name, 'TransformError', label);
  assert.ok(caught.message && /[А-Яа-яЁё]/.test(caught.message), `${label}: сообщение должно быть русским`);
  return caught;
}

// 4×4 с узнаваемым байтом в каждом пикселе: [x*16, y*16, (x+y)*8, 255].
function pattern4() {
  return makeImage(4, 4, (x, y) => [x * 16, y * 16, (x + y) * 8, 255]);
}

// 3×2, все шесть пикселей разные — по нему видно направление отражения.
function pattern3x2() {
  return makeImage(3, 2, (x, y) => {
    if (y === 0) return [[255, 0, 0, 255], [0, 255, 0, 255], [0, 0, 255, 255]][x];
    return [[255, 255, 0, 255], [0, 255, 255, 255], [255, 0, 255, 128]][x];
  });
}

function gradient(width, height) {
  return makeImage(width, height, (x, y) => [
    Math.round((x / Math.max(1, width - 1)) * 255),
    Math.round((y / Math.max(1, height - 1)) * 255),
    (x * 29 + y * 17) % 256,
    255
  ]);
}

function checker(size) {
  return makeImage(size, size, (x, y) => [((x + y) % 2) * 255, ((x + y) % 2) * 255, ((x + y) % 2) * 255, 255]);
}

// ------------------------------------------------------------ экспорт модуля

check('экспорт: DEFAULTS, METHODS, лимит и TransformError', () => {
  assert.deepEqual(Object.keys(T).sort(), [
    'DEFAULTS', 'MAX_OUTPUT_PIXELS', 'METHODS', 'METHOD_IDS', 'METHOD_LABELS',
    'TransformError', 'apply', 'crop', 'describe', 'flip', 'normalize',
    'perspective', 'resize', 'rotate'
  ]);
  assert.deepEqual(T.DEFAULTS.crop, { x: 0, y: 0, w: 1, h: 1 });
  assert.deepEqual(T.DEFAULTS.rotate, { angle: 0, fill: '#000000', fillAlpha: 255, expand: true });
  assert.deepEqual(T.DEFAULTS.resize, { width: 0, height: 0, method: 'bilinear', keepAspect: true });
  assert.deepEqual(T.DEFAULTS.perspective.corners, [
    { x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }
  ]);
  assert.deepEqual(T.DEFAULTS.flip, { horizontal: false, vertical: false });
  assert.equal(T.MAX_OUTPUT_PIXELS, 24000000);
  assert.deepEqual(T.METHODS.map((entry) => entry[0]), ['nearest', 'bilinear', 'bicubic', 'lanczos3']);
  assert.deepEqual(T.METHODS.map((entry) => entry[1]), ['Ближайший', 'Билинейная', 'Бикубическая', 'Ланцош 3']);
  assert.deepEqual(T.METHOD_IDS, ['nearest', 'bilinear', 'bicubic', 'lanczos3']);
  assert.equal(T.METHOD_LABELS.lanczos3, 'Ланцош 3');
  const error = new T.TransformError('проба');
  assert.ok(error instanceof Error);
  assert.equal(error.name, 'TransformError');
});

// -------------------------------------------------------------------- обрезка

check('crop: нормализованный прямоугольник даёт точные границы пикселей', () => {
  const image = makeImage(10, 10, (x, y) => [x, y, 0, 255]);
  const out = T.crop(image, { x: 0.2, y: 0.3, w: 0.5, h: 0.4 });
  // x0 = round(2), y0 = round(3), x1 = round(7), y1 = round(7).
  assertShape(out, 5, 4, 'crop 10×10');
  assertPixel(out, 0, 0, [2, 3, 0, 255], 'crop');
  assertPixel(out, 4, 3, [6, 6, 0, 255], 'crop');
});

check('crop: обрезка в один пиксель', () => {
  const image = pattern4();
  const out = T.crop(image, { x: 0.75, y: 0.25, w: 0.25, h: 0.25 });
  assertShape(out, 1, 1, 'crop 1×1');
  // Пиксель (3, 1): [48, 16, (3+1)*8 = 32, 255].
  assertPixel(out, 0, 0, [48, 16, 32, 255], 'crop 1×1');
});

check('crop: прямоугольник у края обрезается по кадру', () => {
  const image = pattern4();
  const out = T.crop(image, { x: -0.5, y: -0.5, w: 2, h: 2 });
  assertShape(out, 4, 4, 'crop за краем');
  assert.deepEqual(bytes(out), bytes(image));
});

check('crop: узор 4×4 — точные байты правой нижней четверти', () => {
  const out = T.crop(pattern4(), { x: 0.5, y: 0.5, w: 0.5, h: 0.5 });
  assertShape(out, 2, 2, 'crop четверть');
  assert.deepEqual(bytes(out), [
    32, 32, 32, 255, 48, 32, 40, 255,
    32, 48, 40, 255, 48, 48, 48, 255
  ]);
});

check('crop: нулевая ширина — TransformError', () => {
  throwsTransform(() => T.crop(pattern4(), { w: 0 }), 'crop w=0');
});

// -------------------------------------------------------------- масштабирование

check('resize: тот же размер — байт в байт, но новый объект', () => {
  const image = gradient(6, 5);
  const out = T.resize(image, { width: 6, height: 5 });
  assert.notEqual(out, image);
  assert.notEqual(out.data, image.data);
  assert.deepEqual(bytes(out), bytes(image));
  assert.deepEqual(bytes(T.resize(image, { width: 0, height: 0 })), bytes(image));
});

check('resize: nearest при 2× дублирует пиксели точно', () => {
  const quad = [[255, 0, 0, 255], [0, 255, 0, 255], [0, 0, 255, 255], [255, 255, 255, 255]];
  const image = makeImage(2, 2, (x, y) => quad[y * 2 + x]);
  const out = T.resize(image, { width: 4, height: 4, method: 'nearest' });
  assertShape(out, 4, 4, 'nearest ×2');
  assertPixel(out, 0, 0, [255, 0, 0, 255], 'nearest');
  assertPixel(out, 1, 1, [255, 0, 0, 255], 'nearest');
  assertPixel(out, 2, 0, [0, 255, 0, 255], 'nearest');
  assertPixel(out, 3, 3, [255, 255, 255, 255], 'nearest');
  assertPixel(out, 0, 2, [0, 0, 255, 255], 'nearest');
});

check('resize: билинейное 2× уменьшение шахматки даёт среднее', () => {
  const out = T.resize(checker(8), { width: 4, height: 4, method: 'bilinear' });
  assertShape(out, 4, 4, 'шахматка /2');
  // Внутри кадра веса симметричны: 0.125/0.375/0.375/0.125 → 127.5 → 128.
  // Крайние пиксели смещены: у края ядро усечено, но остаток нормирован.
  for (const [x, y] of [[1, 1], [2, 2], [1, 2], [2, 1]]) {
    const value = pixel(out, x, y)[0];
    assert.ok(Math.abs(value - 128) <= 2, `шахматка (${x}, ${y}) = ${value}`);
    assert.equal(pixel(out, x, y)[3], 255, 'альфа сохраняется');
  }
  assertBytesOnly(out, 'шахматка /2');
});

check('resize: четыре метода дают разные результаты на градиенте', () => {
  const image = gradient(12, 9);
  const results = ['nearest', 'bilinear', 'bicubic', 'lanczos3'].map((method) => {
    const out = T.resize(image, { width: 29, height: 17, method });
    assertShape(out, 29, 17, `resize ${method}`);
    assertBytesOnly(out, `resize ${method}`);
    return bytes(out);
  });
  for (let a = 0; a < results.length; a += 1) {
    for (let b = a + 1; b < results.length; b += 1) {
      assert.notDeepEqual(results[a], results[b],
        `методы ${T.METHOD_IDS[a]} и ${T.METHOD_IDS[b]} совпали`);
    }
  }
  // 'cubic' — псевдоним 'bicubic', история пресетов его знает.
  assert.deepEqual(
    bytes(T.resize(image, { width: 29, height: 17, method: 'cubic' })),
    results[2]
  );
});

check('resize: альфа не подмешивается в цвет', () => {
  const image = makeImage(9, 5, (x) => [200, 100, 50, Math.round((x / 8) * 255)]);
  const out = T.resize(image, { width: 15, height: 9, method: 'bilinear' });
  for (let y = 0; y < out.height; y += 1) {
    for (let x = 0; x < out.width; x += 1) {
      assert.deepEqual(pixel(out, x, y).slice(0, 3), [200, 100, 50], `цвет (${x}, ${y})`);
    }
  }
  assert.equal(pixel(out, 0, 0)[3], 0, 'прозрачный край остаётся прозрачным');
  assert.equal(pixel(out, out.width - 1, 0)[3], 255, 'непрозрачный край остаётся плотным');
  assert.ok(pixel(out, 7, 0)[3] > pixel(out, 3, 0)[3], 'альфа растёт слева направо');
});

check('resize: недопустимый размер и лимит 24 Мп — TransformError', () => {
  throwsTransform(() => T.resize(gradient(4, 4), { width: -1 }), 'resize width=-1');
  throwsTransform(() => T.resize(gradient(4, 4), { width: Number.NaN }), 'resize width=NaN');
  throwsTransform(() => T.resize(gradient(4, 4), { width: 6000, height: 5000 }), 'resize 30 Мп');
});

// ---------------------------------------------------------------- отражение

check('flip: двойное отражение возвращает исходные байты', () => {
  const image = pattern3x2();
  const once = T.flip(image, { horizontal: true, vertical: true });
  const twice = T.flip(once, { horizontal: true, vertical: true });
  assert.deepEqual(bytes(twice), bytes(image));
});

check('flip: горизонтальное отражение 3×2 — точные байты', () => {
  const out = T.flip(pattern3x2(), { horizontal: true });
  assertShape(out, 3, 2, 'flip H');
  assert.deepEqual(bytes(out), [
    0, 0, 255, 255, 0, 255, 0, 255, 255, 0, 0, 255,
    255, 0, 255, 128, 0, 255, 255, 255, 255, 255, 0, 255
  ]);
});

check('flip: вертикальное отражение 3×2 — точные байты', () => {
  const out = T.flip(pattern3x2(), { vertical: true });
  assert.deepEqual(bytes(out), [
    255, 255, 0, 255, 0, 255, 255, 255, 255, 0, 255, 128,
    255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255
  ]);
});

// ------------------------------------------------------------------ поворот

check('rotate: 0° и 360° — байт в байт, но новый объект', () => {
  const image = pattern3x2();
  const zero = T.rotate(image, { angle: 0, expand: true });
  assert.notEqual(zero, image);
  assert.deepEqual(bytes(zero), bytes(image));
  assert.deepEqual(bytes(T.rotate(image, { angle: 360, expand: true })), bytes(image));
  assert.deepEqual(bytes(T.rotate(image, { angle: -360, expand: true })), bytes(image));
});

check('rotate: 90° по часовой — размеры меняются местами, пиксели переставляются', () => {
  const out = T.rotate(pattern3x2(), { angle: 90, expand: true });
  assertShape(out, 2, 3, 'rotate 90');
  // Исходник:  A B C      Поворот на 90° по часовой:  D A
  //           D E F                                  E B
  //                                                  F C
  assertPixel(out, 0, 0, [255, 255, 0, 255], 'rotate 90');
  assertPixel(out, 1, 0, [255, 0, 0, 255], 'rotate 90');
  assertPixel(out, 0, 1, [0, 255, 255, 255], 'rotate 90');
  assertPixel(out, 1, 1, [0, 255, 0, 255], 'rotate 90');
  assertPixel(out, 0, 2, [255, 0, 255, 128], 'rotate 90');
  assertPixel(out, 1, 2, [0, 0, 255, 255], 'rotate 90');
  // 270° разворачивает в другую сторону: первым идёт верхний ряд в обратном порядке.
  const back = T.rotate(out, { angle: -90, expand: true });
  assert.deepEqual(bytes(back), bytes(pattern3x2()));
});

check('rotate: 45° расширяет холст до описанного прямоугольника', () => {
  const square = T.rotate(gradient(8, 8), { angle: 45, expand: true });
  assertShape(square, 12, 12, 'rotate 45 8×8');
  const rect = T.rotate(gradient(6, 4), { angle: -45, expand: true });
  assertShape(rect, 8, 8, 'rotate -45 6×4');
  assertBytesOnly(rect, 'rotate -45');
});

check('rotate: expand:false заливает углы цветом заливки', () => {
  const image = makeImage(4, 4, () => [10, 20, 30, 255]);
  const out = T.rotate(image, { angle: 45, expand: false, fill: '#ff8800', fillAlpha: 255 });
  assertShape(out, 4, 4, 'rotate 45 без расширения');
  assertPixel(out, 0, 0, [255, 136, 0, 255], 'угол — заливка');
  assertPixel(out, 3, 0, [255, 136, 0, 255], 'угол — заливка');
  assertPixel(out, 1, 1, [10, 20, 30, 255], 'центр — исходный цвет');
  const half = T.rotate(image, { angle: 45, expand: false, fill: '#ff8800', fillAlpha: 128 });
  assert.equal(pixel(half, 0, 0)[3], 128, 'прозрачность заливки');
});

check('rotate: произвольный угол не даёт дыр и NaN', () => {
  const image = makeImage(9, 7, () => [77, 88, 99, 255]);
  // Заливка того же цвета, что кадр: углы расширенного холста уходят за
  // источник, и любая дыра в геометрии сразу стала бы чёрной.
  const out = T.rotate(image, { angle: 37.5, expand: true, fill: '#4d5863' });
  assertBytesOnly(out, 'rotate 37.5');
  for (let y = 0; y < out.height; y += 1) {
    for (let x = 0; x < out.width; x += 1) {
      assert.deepEqual(pixel(out, x, y), [77, 88, 99, 255], `rotate 37.5 (${x}, ${y})`);
    }
  }
});

check('rotate: поворот на 90° без расширения режет по исходному кадру', () => {
  // Кадр 6×2 после поворота занимает 2×6: бока холста 6×2 оказываются вне
  // источника и заливаются цветом заливки.
  const image = makeImage(6, 2, () => [10, 20, 30, 255]);
  const out = T.rotate(image, { angle: 90, expand: false, fill: '#00ff00' });
  assertShape(out, 6, 2, 'rotate 90 без расширения');
  assertPixel(out, 0, 0, [0, 255, 0, 255], 'заливка слева');
  assertPixel(out, 5, 1, [0, 255, 0, 255], 'заливка справа');
  assertPixel(out, 3, 1, [10, 20, 30, 255], 'центр — исходный цвет');
  assertBytesOnly(out, 'rotate 90 без расширения');
});

// -------------------------------------------------------------- перспектива

check('perspective: тождественные углы — байт в байт', () => {
  const image = gradient(7, 5);
  const out = T.perspective(image, { corners: T.DEFAULTS.perspective.corners });
  assertShape(out, 7, 5, 'perspective identity');
  assert.deepEqual(bytes(out), bytes(image));
  assert.deepEqual(bytes(T.perspective(image, {})), bytes(image));
});

check('perspective: четверть кадра (левый верх) растягивается на весь кадр', () => {
  const image = makeImage(4, 4, (x, y) => [x * 64, y * 64, 0, 255]);
  const out = T.perspective(image, {
    corners: [{ x: 0, y: 0 }, { x: 0.5, y: 0 }, { x: 0.5, y: 0.5 }, { x: 0, y: 0.5 }]
  });
  assertShape(out, 4, 4, 'perspective четверть');
  // Пиксель (3, 3): nx = 0.875 → u = 0.4375 → непрерывная координата 1.75,
  // то есть индекс 1.25 между 64 и 128 → 80.
  const corner = pixel(out, 3, 3);
  assert.ok(Math.abs(corner[0] - 80) <= 1, `правый низ: r = ${corner[0]}`);
  assert.ok(Math.abs(corner[1] - 80) <= 1, `правый низ: g = ${corner[1]}`);
  assertPixel(out, 0, 0, [0, 0, 0, 255], 'левый верх');
  assert.ok(corner[0] > pixel(out, 0, 0)[0], 'яркость растёт к правому низу');
});

check('perspective: выборка вне четырёхугольника прижимается к краю кадра', () => {
  const image = makeImage(4, 4, (x, y) => [x * 64, y * 64, 0, 255]);
  const out = T.perspective(image, {
    corners: [{ x: -0.25, y: -0.25 }, { x: 1.25, y: -0.25 }, { x: 1.25, y: 1.25 }, { x: -0.25, y: 1.25 }]
  });
  assertShape(out, 4, 4, 'perspective с запасом');
  // Углы результата уходят за кадр источника: там должен быть крайний пиксель,
  // а не чёрная дыра и не интерполяция с соседом.
  assertPixel(out, 0, 0, [0, 0, 0, 255], 'левый верх — крайний пиксель');
  assertPixel(out, 3, 3, [192, 192, 0, 255], 'правый низ — крайний пиксель');
});

check('perspective: скошенный четырёхугольник сдвигает пиксели в нужную сторону', () => {
  const image = makeImage(8, 8, (x) => [x * 36, 0, 0, 255]);
  const out = T.perspective(image, {
    corners: [{ x: 0.2, y: 0 }, { x: 0.8, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }]
  });
  assertShape(out, 8, 8, 'perspective скос');
  const topLeft = pixel(out, 0, 0)[0];
  const bottomLeft = pixel(out, 0, 7)[0];
  const topRight = pixel(out, 7, 0)[0];
  const bottomRight = pixel(out, 7, 7)[0];
  assert.ok(topLeft > bottomLeft, `слева сверху (${topLeft}) должно быть правее, чем снизу (${bottomLeft})`);
  assert.ok(topRight < bottomRight, `справа сверху (${topRight}) должно быть левее, чем снизу (${bottomRight})`);
  assertBytesOnly(out, 'perspective скос');
});

check('perspective: битые углы — TransformError, а не мусор', () => {
  const image = gradient(5, 5);
  throwsTransform(() => T.perspective(image, { corners: [{ x: 0, y: 0 }] }), 'углов меньше четырёх');
  throwsTransform(() => T.perspective(image, { corners: 'nope' }), 'углы — строка');
  throwsTransform(() => T.perspective(image, {
    corners: [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: Number.NaN, y: 1 }]
  }), 'угол с NaN');
  throwsTransform(() => T.perspective(image, {
    corners: [{ x: 0, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 0 }]
  }), 'вырожденный четырёхугольник');
});

// -------------------------------------------------------------------- apply

check('apply: порядок — отражение, потом обрезка', () => {
  const image = makeImage(4, 4, (x, y) => [x * 64, y * 64, 0, 255]);
  const spec = { flip: { horizontal: true }, crop: { x: 0, y: 0, w: 0.5, h: 1 } };
  const out = T.apply(image, spec);
  // Отражение → обрезка: левая половина отражённого кадра = правая половина исходника.
  assertShape(out, 2, 4, 'flip → crop');
  assertPixel(out, 0, 0, [192, 0, 0, 255], 'flip → crop');
  assertPixel(out, 1, 0, [128, 0, 0, 255], 'flip → crop');
  assert.deepEqual(bytes(out), bytes(T.crop(T.flip(image, spec.flip), spec.crop)));
  // Обратный порядок дал бы другую картинку — и это не то, что нужно.
  assert.notDeepEqual(bytes(out), bytes(T.flip(T.crop(image, spec.crop), spec.flip)));
});

check('apply: пустой набор возвращает копию, а не тот же объект', () => {
  const image = gradient(5, 3);
  const out = T.apply(image, {});
  assert.notEqual(out, image);
  assert.notEqual(out.data, image.data);
  assert.deepEqual(bytes(out), bytes(image));
  const other = T.apply(image, null);
  assert.notEqual(other, image);
  assert.deepEqual(bytes(other), bytes(image));
});

check('apply: все пять шагов вместе считаются без мусора', () => {
  const image = gradient(16, 12);
  const out = T.apply(image, {
    flip: { horizontal: true },
    rotate: { angle: 15, expand: true, fill: '#123456' },
    perspective: { corners: [{ x: 0.1, y: 0 }, { x: 0.9, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }] },
    resize: { width: 40, height: 32, method: 'bicubic' },
    crop: { x: 0.1, y: 0.1, w: 0.8, h: 0.8 }
  });
  assertShape(out, 32, 26, 'apply всё');
  assertBytesOnly(out, 'apply всё');
});

check('apply: вход не меняется ни одной операцией', () => {
  const image = pattern4();
  const before = bytes(image);
  T.crop(image, { x: 0.1, y: 0.1, w: 0.5, h: 0.5 });
  T.resize(image, { width: 9, height: 7, method: 'lanczos3' });
  T.flip(image, { horizontal: true, vertical: true });
  T.rotate(image, { angle: 22, expand: true, fill: '#abcdef' });
  T.perspective(image, { corners: [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0.2, y: 1 }] });
  T.apply(image, { rotate: { angle: 33 }, resize: { width: 5, height: 5 } });
  assert.deepEqual(bytes(image), before, 'входной буфер изменился');
});

// --------------------------------------------------------- normalize/describe

check('normalize: умолчания подмешиваются, объекты не общие', () => {
  assert.deepEqual(T.normalize({}), T.DEFAULTS);
  const first = T.normalize({});
  first.crop.w = 0.25;
  first.perspective.corners[0].x = 9;
  assert.equal(T.normalize({}).crop.w, 1, 'умолчания протекли в normalize');
  assert.equal(T.normalize({}).perspective.corners[0].x, 0, 'углы протекли в normalize');
  const saved = T.DEFAULTS.crop.w;
  T.DEFAULTS.crop.w = 0.5;
  assert.equal(T.normalize({}).crop.w, 1, 'правка DEFAULTS изменила поведение');
  T.DEFAULTS.crop.w = saved;
});

check('normalize: углы по модулю 360, размеры округляются, метод проверяется', () => {
  assert.equal(T.normalize({ rotate: { angle: 370 } }).rotate.angle, 10);
  assert.equal(T.normalize({ rotate: { angle: -15 } }).rotate.angle, 345);
  assert.equal(T.normalize({ rotate: { angle: 720 } }).rotate.angle, 0);
  const resized = T.normalize({ resize: { width: 1200.4, height: 0, method: 'lanczos3' } });
  assert.equal(resized.resize.width, 1200);
  assert.equal(resized.resize.height, 0);
  assert.equal(resized.resize.method, 'lanczos3');
  assert.equal(T.normalize({ resize: { method: 'cubic' } }).resize.method, 'bicubic');
  assert.equal(T.normalize({ resize: { method: 'нет такого' } }).resize.method, 'bilinear');
  assert.equal(T.normalize({ flip: { horizontal: 1 } }).flip.horizontal, true);
  assert.equal(T.normalize({ rotate: { fill: '#f80' } }).rotate.fill, '#ff8800');
  assert.equal(T.normalize({ crop: { x: 2, w: 5 } }).crop.x, 1 - 1e-6);
});

check('normalize: недопустимые числа — TransformError с русским текстом', () => {
  throwsTransform(() => T.normalize({ rotate: { fillAlpha: 300 } }), 'альфа 300');
  throwsTransform(() => T.normalize({ rotate: { fillAlpha: -1 } }), 'альфа -1');
  throwsTransform(() => T.normalize({ rotate: { fillAlpha: Number.NaN } }), 'альфа NaN');
  throwsTransform(() => T.normalize({ rotate: { angle: Number.NaN } }), 'угол NaN');
  throwsTransform(() => T.normalize({ rotate: { angle: Number.POSITIVE_INFINITY } }), 'угол Infinity');
  throwsTransform(() => T.normalize({ crop: { w: 0 } }), 'обрезка w=0');
  throwsTransform(() => T.normalize({ crop: { h: -0.2 } }), 'обрезка h<0');
  throwsTransform(() => T.normalize({ resize: { width: -4 } }), 'ширина -4');
  throwsTransform(() => T.normalize({ perspective: { corners: [{ x: 0, y: 0 }] } }), 'углы');
  // Ни одно поле не остаётся NaN.
  const settings = T.normalize({ crop: { x: 0.1 }, rotate: { angle: 12.5, fillAlpha: 0 } });
  for (const key of Object.keys(settings)) {
    for (const value of Object.values(settings[key])) {
      if (typeof value === 'number') assert.ok(Number.isFinite(value), `NaN в ${key}`);
    }
  }
});

check('describe: по строке на операцию, числа и подписи в порядке', () => {
  assert.deepEqual(T.describe({}), []);
  assert.deepEqual(T.describe(null), []);
  const cases = [
    [{ flip: { horizontal: true } }, /горизонтали/],
    [{ flip: { vertical: true } }, /вертикали/],
    [{ rotate: { angle: 12.5 } }, /Поворот 12\.5°/],
    [{ perspective: {} }, /Перспектива/],
    [{ resize: { width: 800, height: 600 } }, /Размер 800×600/],
    [{ crop: { x: 0, y: 0, w: 0.5, h: 0.5 } }, /Обрезка/]
  ];
  for (const [spec, pattern] of cases) {
    const lines = T.describe(spec);
    assert.equal(lines.length, 1, `строк для ${JSON.stringify(spec)}`);
    assert.equal(typeof lines[0], 'string');
    assert.ok(lines[0].length > 0, 'пустая строка описания');
    assert.match(lines[0], pattern, lines[0]);
  }
  assert.equal(T.describe({ resize: { width: 1200, height: 800, method: 'lanczos3' } })[0], 'Размер 1200×800 · Ланцош 3');
  assert.equal(T.describe({ crop: { w: 0.5, h: 0.25 } }, { width: 1200, height: 800 })[0], 'Обрезка 600×200');
  assert.equal(T.describe({ resize: { width: 600 } }, { width: 1200, height: 800 })[0], 'Размер 600×400 · Билинейная');
  const full = T.describe({
    flip: { horizontal: true },
    rotate: { angle: 90 },
    perspective: {},
    resize: { width: 10, height: 10 },
    crop: { w: 0.5, h: 0.5 }
  }, { width: 40, height: 40 });
  assert.equal(full.length, 5, 'полный набор — пять строк');
  full.forEach((line) => assert.ok(line.trim().length > 0, 'пустая строка в полном наборе'));
});

// --------------------------------------------------------------- крайние случаи

check('resize: keepAspect достраивает вторую сторону по исходнику', () => {
  const image = gradient(12, 8);
  const wide = T.resize(image, { width: 30, keepAspect: true });
  assertShape(wide, 30, 20, 'keepAspect по ширине');
  const tall = T.resize(image, { height: 16, keepAspect: true });
  assertShape(tall, 24, 16, 'keepAspect по высоте');
  const free = T.resize(image, { width: 30, keepAspect: false });
  assertShape(free, 30, 8, 'без пропорций высота исходная');
});

check('1×1 проходит через все операции', () => {
  const image = { width: 1, height: 1, data: new Uint8ClampedArray([12, 34, 56, 200]) };
  const outputs = [
    ['crop', T.crop(image, { x: 0, y: 0, w: 1, h: 1 })],
    ['resize', T.resize(image, { width: 3, height: 2, method: 'bicubic' })],
    ['flip', T.flip(image, { horizontal: true, vertical: true })],
    ['rotate', T.rotate(image, { angle: 45, expand: true })],
    ['perspective', T.perspective(image, {
      corners: [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0.3, y: 1 }]
    })]
  ];
  for (const [name, out] of outputs) {
    assert.ok(out.width >= 1 && out.height >= 1, `${name}: размер`);
    assert.equal(out.data.length, out.width * out.height * 4, `${name}: длина`);
    assertBytesOnly(out, name);
  }
  assert.deepEqual(bytes(T.crop(image, { x: 0, y: 0, w: 1, h: 1 })), [12, 34, 56, 200]);
  assert.deepEqual(bytes(T.rotate(image, { angle: 90, expand: true })), [12, 34, 56, 200]);
});

check('MAX_OUTPUT_PIXELS отсекает слишком большой результат', () => {
  const image = gradient(8, 8);
  const error = throwsTransform(() => T.resize(image, { width: 6000, height: 5000 }), '30 Мп');
  assert.match(error.message, /24/);
  assert.ok(!Number.isNaN(T.MAX_OUTPUT_PIXELS));
});

check('случайные наборы дают только валидные кадры или TransformError', () => {
  let seed = 20261204;
  const random = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const between = (min, max) => min + random() * (max - min);
  const methods = ['nearest', 'bilinear', 'bicubic', 'lanczos3'];
  for (let iteration = 0; iteration < 24; iteration += 1) {
    const width = 1 + Math.floor(random() * 12);
    const height = 1 + Math.floor(random() * 12);
    const image = gradient(width, height);
    const before = bytes(image);
    const spec = {
      flip: { horizontal: random() > 0.5, vertical: random() > 0.5 },
      rotate: {
        angle: between(-720, 720),
        fill: '#' + Math.floor(random() * 0xffffff).toString(16).padStart(6, '0'),
        fillAlpha: Math.floor(between(0, 255)),
        expand: random() > 0.5
      },
      perspective: {
        corners: [
          { x: between(-0.3, 0.3), y: between(-0.3, 0.3) },
          { x: between(0.7, 1.3), y: between(-0.3, 0.3) },
          { x: between(0.7, 1.3), y: between(0.7, 1.3) },
          { x: between(-0.3, 0.3), y: between(0.7, 1.3) }
        ]
      },
      resize: { width: 1 + Math.floor(random() * 30), method: methods[iteration % 4] },
      crop: { x: between(0, 0.8), y: between(0, 0.8), w: between(0.05, 1), h: between(0.05, 1) }
    };
    try {
      const out = T.apply(image, spec);
      assert.ok(out.width >= 1 && out.height >= 1, `итерация ${iteration}: размер`);
      assert.equal(out.data.length, out.width * out.height * 4, `итерация ${iteration}: длина`);
      assertBytesOnly(out, `итерация ${iteration}`);
    } catch (error) {
      assert.ok(error instanceof T.TransformError,
        `итерация ${iteration}: неожиданная ошибка ${error && error.name}: ${error && error.message}`);
    }
    assert.deepEqual(bytes(image), before, `итерация ${iteration}: вход изменился`);
  }
});

check('битая картинка на входе — TransformError, а не падение с индексами', () => {
  throwsTransform(() => T.flip(null, {}), 'null');
  throwsTransform(() => T.flip({ width: 2, height: 2, data: new Uint8ClampedArray(4) }, {}), 'короткий буфер');
  throwsTransform(() => T.crop({ width: 0, height: 2, data: new Uint8ClampedArray(4) }, {}), 'нулевая ширина');
});

// -------------------------------------------------------------------- итоги

try {
  const big = gradient(1024, 1024);
  const measure = (fn) => {
    let best = Infinity;
    for (let run = 0; run < 3; run += 1) {
      const started = process.hrtime.bigint();
      fn();
      best = Math.min(best, Number(process.hrtime.bigint() - started) / 1e6);
    }
    return best;
  };
  const resizeMs = measure(() => T.resize(big, { width: 1536, height: 1536, method: 'bilinear' }));
  let size = null;
  const rotateMs = measure(() => {
    size = T.rotate(big, { angle: 45, expand: true });
  });
  console.log(`\ntiming: resize 1024→1536 bilinear ${resizeMs.toFixed(0)} мс; ` +
    `rotate 45° 1024×1024→${size.width}×${size.height} ${rotateMs.toFixed(0)} мс (лучшее из трёх)`);
} catch (error) {
  console.error(`FAIL тайминг — ${error.message}`);
  failures += 1;
}

if (failures) {
  console.error(`\ntransform tests: FAIL (${failures})`);
  process.exit(1);
}
console.log(`\ntransform tests: PASS (${checks} проверок)`);
