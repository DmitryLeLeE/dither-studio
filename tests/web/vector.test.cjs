'use strict';

/*
 * Векторный экспорт SVG в веб-версии: геометрия, дыры, структура, лимиты.
 * Проверяем не «нет исключения», а площадь контуров: сумма площадей путей
 * цвета должна совпадать с числом его пикселей.
 *
 *   node tests/web/vector.test.cjs
 */
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');

const root = path.join(__dirname, '..', '..');
const context = { console };
context.self = context;
vm.createContext(context);
for (const file of ['algorithms.js', 'vector.js']) {
  vm.runInContext(fs.readFileSync(path.join(root, 'docs', 'app', file), 'utf8'), context, { filename: file });
}
const V = context.DSA_VECTOR;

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

function makeImage(width, height, fill) {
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

const base = { tolerance: 1, minRegion: 1, simplify: 0, background: null, precision: 2 };

function loopsOf(d) {
  return (d.match(/M[^Z]+Z/g) || []).map((segment) =>
    (segment.match(/-?\d+(?:\.\d+)?/g) || []).map(Number).reduce((acc, value, index, all) => {
      if (index % 2 === 0) acc.push([value, all[index + 1]]);
      return acc;
    }, [])
  );
}

const area = (loop) => {
  let total = 0;
  for (let i = 0; i < loop.length; i += 1) {
    const [x1, y1] = loop[i];
    const [x2, y2] = loop[(i + 1) % loop.length];
    total += x1 * y2 - x2 * y1;
  }
  return total / 2;
};

const pathsByColour = (svg) => {
  const result = new Map();
  const re = /<path fill="(#[0-9a-f]{6})" fill-rule="evenodd" d="([^"]+)"/g;
  let match;
  while ((match = re.exec(svg))) {
    const list = result.get(match[1]) || [];
    for (const loop of loopsOf(match[2])) list.push(area(loop));
    result.set(match[1], list);
  }
  return result;
};

check('модуль экспортирует API и валидирует опции', () => {
  assert.ok(V && typeof V.imageToSvg === 'function');
  assert.deepEqual(Array.from(V.MODES), ['region', 'pixel', 'shape']);
  assert.throws(() => V.imageToSvg(makeImage(4, 4, () => [0, 0, 0]), { mode: 'magic' }), /метод/i);
  assert.throws(() => V.imageToSvg(makeImage(4, 4, () => [0, 0, 0]), { tolerance: 0 }), /Допуск/i);
  assert.throws(() => V.imageToSvg(makeImage(4, 4, () => [0, 0, 0]), { background: 'white' }), /Фон/i);
});

check('region повторяет площадь пикселей точно', () => {
  const image = makeImage(24, 16, (x, y) => (x >= 4 && x < 20 && y >= 2 && y < 12 ? [0, 0, 0] : [255, 255, 255]));
  const result = V.imageToSvg(image, Object.assign({ mode: 'region' }, base));
  const areas = pathsByColour(result.svg);
  const sum = (colour) => (areas.get(colour) || []).reduce((acc, value) => acc + value, 0);
  assert.equal(sum('#000000'), 16 * 10);
  assert.equal(sum('#ffffff'), 24 * 16 - 16 * 10);
});

check('дыра описана evenodd и не заливается', () => {
  const image = makeImage(20, 20, (x, y) => {
    if (x >= 4 && x < 16 && y >= 4 && y < 16) {
      return x >= 7 && x < 13 && y >= 7 && y < 13 ? [255, 255, 255] : [0, 0, 0];
    }
    return [255, 255, 255];
  });
  const result = V.imageToSvg(image, Object.assign({ mode: 'region' }, base));
  assert.ok(result.svg.includes('fill-rule="evenodd"'));
  const areas = pathsByColour(result.svg).get('#000000').slice().sort((a, b) => Math.abs(a) - Math.abs(b));
  assert.deepEqual(areas.map((value) => Math.round(Math.abs(value))), [36, 144]);
  assert.equal(areas.reduce((acc, value) => acc + value, 0), 108);
});

check('pixel сливает серии и сохраняет площадь', () => {
  const image = makeImage(40, 6, (x) => (x >= 10 && x < 30 ? [0, 0, 0] : [255, 255, 255]));
  const result = V.imageToSvg(image, Object.assign({ mode: 'pixel' }, base, { minRegion: 1 }));
  const rects = result.svg.match(/<rect x="[\d.]+" y="[\d.]+" width="[\d.]+" height="[\d.]+"\/>/g) || [];
  const total = rects.reduce((acc, rect) => {
    const [, w, h] = rect.match(/width="([\d.]+)" height="([\d.]+)"/);
    return acc + Number(w) * Number(h);
  }, 0);
  assert.equal(total, 40 * 6);
  assert.equal(result.methods, 'pixel');
});

check('минимум области отбрасывает одиночные пиксели', () => {
  const image = makeImage(32, 32, (x, y) => {
    if (x === 2 && y === 2) return [0, 0, 0];
    if (x >= 10 && x < 20 && y >= 10 && y < 20) return [0, 0, 0];
    return [255, 255, 255];
  });
  const result = V.imageToSvg(image, Object.assign({ mode: 'region' }, base, { minRegion: 4 }));
  const areas = pathsByColour(result.svg).get('#000000') || [];
  assert.deepEqual(areas.map((value) => Math.round(Math.abs(value))), [100]);
});

check('shape описывает точки кругами', () => {
  const image = makeImage(60, 60, (x, y) => {
    const spots = [[15, 15], [45, 15], [15, 45], [45, 45]];
    const inside = spots.some(([cx, cy]) => Math.abs(x - cx) <= 4 && Math.abs(y - cy) <= 4);
    return inside ? [0, 0, 0] : [255, 255, 255];
  });
  const result = V.imageToSvg(image, Object.assign({ mode: 'shape' }, base));
  const circles = result.svg.match(/<circle cx="[\d.]+" cy="[\d.]+" r="[\d.]+"\/>/g) || [];
  assert.equal(circles.length, 4);
  assert.equal(result.methods, 'shape');
});

check('документ валиден по структуре и без вложенного растра', () => {
  const image = makeImage(40, 30, (x, y) => [x * 6, y * 8, 128]);
  const result = V.imageToSvg(image, { mode: 'region', maxColors: 4, minRegion: 1, tolerance: 16, background: '#ffffff', dpi: 300 });
  assert.ok(result.svg.startsWith('<?xml'));
  assert.ok(result.svg.includes('<svg xmlns="http://www.w3.org/2000/svg"'));
  assert.ok(result.svg.includes('viewBox="0 0 40 30"'));
  assert.ok(result.svg.includes('mm"'), 'физический размер в мм');
  assert.equal(result.svg.includes('<image'), false);
  assert.equal(result.svg.includes('data:'), false);
  assert.equal(result.svg.includes('base64'), false);
  assert.ok(result.colors <= 4);
});

check('прозрачность: прозрачные пиксели не попадают в контуры', () => {
  const image = makeImage(20, 20, (x, y) => (y < 10 ? [255, 255, 255, 0] : [255, 255, 255, 255]));
  const result = V.imageToSvg(image, Object.assign({ mode: 'region' }, base));
  const areas = pathsByColour(result.svg).get('#ffffff') || [];
  assert.equal(areas.reduce((acc, value) => acc + value, 0), 200);
});

check('предел цветов прямо влияет на документ', () => {
  const image = makeImage(64, 64, (x, y) => [x * 4, y * 4, 128]);
  const many = V.imageToSvg(image, { mode: 'region', tolerance: 1, minRegion: 1, simplify: 0, maxColors: 64, background: null });
  const few = V.imageToSvg(image, { mode: 'region', tolerance: 1, minRegion: 1, simplify: 0, maxColors: 4, background: null });
  assert.equal(few.colors, 4);
  assert.ok(many.colors > few.colors);
  assert.ok(few.bytes < many.bytes, `мало цветов: ${few.bytes}, много: ${many.bytes}`);
});

check('упрощение контура уменьшает документ, не ломая площадь', () => {
  const image = makeImage(160, 160, (x, y) => {
    const inside = (x - 80) ** 2 + (y - 80) ** 2 < 3600;
    const v = inside ? 0 : 255;
    return [v, v, v];
  });
  const crisp = V.imageToSvg(image, { mode: 'region', tolerance: 1, minRegion: 1, simplify: 0, maxColors: 4, background: null });
  const smooth = V.imageToSvg(image, { mode: 'region', tolerance: 1, minRegion: 1, simplify: 2, maxColors: 4, background: null });
  assert.ok(smooth.bytes < crisp.bytes, `со сглаживанием: ${smooth.bytes}, без: ${crisp.bytes}`);
  const areaOf = (result) => {
    const list = pathsByColour(result.svg).get('#000000') || [];
    return Math.abs(list.reduce((acc, value) => acc + value, 0));
  };
  const truth = 3600 * Math.PI;
  assert.ok(Math.abs(areaOf(crisp) - truth) / truth < 0.02, `площадь ${areaOf(crisp)} против ${truth}`);
});

check('результат детерминирован', () => {
  const image = makeImage(32, 32, (x, y) => [x * 8, y * 8, 64]);
  const first = V.imageToSvg(image, { mode: 'region', background: null, minRegion: 1 });
  const second = V.imageToSvg(image, { mode: 'region', background: null, minRegion: 1 });
  assert.equal(first.svg, second.svg);
});

if (failures) {
  console.error(`vector tests: ${failures} failure(s)`);
  process.exit(1);
}
console.log('vector tests: PASS');
