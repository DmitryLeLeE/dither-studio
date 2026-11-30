'use strict';

/*
 * Штриховка (pattern.crosshatch) — первый эффект, которого пока нет в
 * Windows-сборке. Проверяем не «не падает», а физику: белое — бумага,
 * чёрное — сплошная краска, середина — смесь, параметры влияют на результат,
 * результат детерминирован, альфа не теряется.
 *
 *   node tests/web/pattern.test.cjs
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

const ID = 'pattern.crosshatch';
const effect = A.effects[ID];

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
      const colour = fill(x, y);
      data[i] = colour[0];
      data[i + 1] = colour[1];
      data[i + 2] = colour[2];
      data[i + 3] = colour.length > 3 ? colour[3] : 255;
    }
  }
  return { width, height, data };
}

const render = (img, overrides) =>
  effect.apply(img, Object.assign(A.defaults(ID), overrides || {}), {});

const pixels = (img) => {
  const out = [];
  for (let i = 0; i < img.data.length; i += 4) {
    out.push([img.data[i], img.data[i + 1], img.data[i + 2]]);
  }
  return out;
};

check('эффект зарегистрирован и помечен webOnly', () => {
  assert.ok(A.hasEffect(ID), 'нет эффекта в реестре');
  assert.equal(effect.category, 'Узор');
  assert.equal(effect.webOnly, true);
  assert.ok(A.categories.includes('Узор'));
});

check('параметры и значения по умолчанию', () => {
  const defaults = A.defaults(ID);
  assert.deepEqual(Object.keys(defaults).sort(), ['angle', 'ink', 'levels', 'paper', 'spacing', 'thickness']);
  assert.equal(defaults.spacing, 8);
  assert.equal(defaults.angle, 45);
  assert.equal(defaults.thickness, 0.35);
  assert.equal(defaults.levels, 3);
  assert.equal(defaults.ink, '#111111');
  assert.equal(defaults.paper, '#F7F4EC');
});

check('белое остаётся бумагой, чёрное — сплошной краской', () => {
  const white = render(image(32, 32, () => [255, 255, 255]));
  const paper = A.defaults(ID).paper;
  const hex = paper.replace('#', '');
  const expected = [parseInt(hex.slice(0, 2), 16), parseInt(hex.slice(2, 4), 16), parseInt(hex.slice(4, 6), 16)];
  pixels(white).forEach(([r, g, b]) => {
    assert.equal(r, expected[0]);
    assert.equal(g, expected[1]);
    assert.equal(b, expected[2]);
  });

  const black = render(image(32, 32, () => [0, 0, 0]));
  const ink = A.defaults(ID).ink.replace('#', '');
  const inkRgb = [parseInt(ink.slice(0, 2), 16), parseInt(ink.slice(2, 4), 16), parseInt(ink.slice(4, 6), 16)];
  pixels(black).forEach(([r, g, b]) => {
    assert.equal(r, inkRgb[0]);
    assert.equal(g, inkRgb[1]);
    assert.equal(b, inkRgb[2]);
  });
});

check('средний тон даёт и краску, и бумагу', () => {
  const mid = render(image(64, 64, () => [128, 128, 128]));
  const values = new Set(pixels(mid).map((rgb) => rgb.join(',')));
  assert.ok(values.size >= 2, 'середина должна быть штриховкой, а не заливкой');
});

check('угол меняет картинку', () => {
  const img = image(48, 48, (x) => [Math.round(255 * x / 47), Math.round(255 * x / 47), Math.round(255 * x / 47)]);
  const a = render(img, { angle: 0 });
  const b = render(img, { angle: 45 });
  assert.notDeepEqual(Array.from(a.data), Array.from(b.data));
});

check('толщина линии увеличивает долю краски', () => {
  const img = image(64, 64, () => [150, 150, 150]);
  const coverage = (thickness) => {
    const out = render(img, { thickness });
    const ink = A.defaults(ID).ink;
    let dark = 0;
    for (let i = 0; i < out.data.length; i += 4) {
      if (out.data[i] < 80) dark += 1;
    }
    assert.ok(ink);
    return dark;
  };
  const thin = coverage(0.1);
  const thick = coverage(0.6);
  assert.ok(thick > thin, `толще должно быть больше краски: ${thin} -> ${thick}`);
});

check('шаг штриховки влияет на период', () => {
  const img = image(64, 64, () => [120, 120, 120]);
  const small = render(img, { spacing: 4 });
  const large = render(img, { spacing: 24 });
  assert.notDeepEqual(Array.from(small.data), Array.from(large.data));
});

check('результат детерминирован', () => {
  const img = image(32, 32, (x, y) => [x * 8, y * 8, 128]);
  const first = render(img);
  const second = render(img);
  assert.deepEqual(Array.from(first.data), Array.from(second.data));
});

check('альфа сохраняется, размер не меняется', () => {
  const img = image(20, 14, () => [90, 90, 90, 128]);
  const out = render(img);
  assert.equal(out.width, 20);
  assert.equal(out.height, 14);
  assert.equal(out.data.length, 20 * 14 * 4);
  for (let i = 3; i < out.data.length; i += 4) assert.equal(out.data[i], 128);
});

check('крайние значения параметров не ломают эффект', () => {
  for (const params of [
    { spacing: 2, thickness: 0.05, levels: 2, angle: 0 },
    { spacing: 40, thickness: 0.9, levels: 4, angle: 180 },
    { spacing: 1, thickness: 1, levels: 99, angle: -30 }
  ]) {
    const out = render(image(16, 16, () => [100, 100, 100]), params);
    assert.equal(out.data.length, 16 * 16 * 4);
    for (const value of out.data) assert.ok(Number.isFinite(value));
  }
});

if (failures) {
  console.error(`pattern tests: ${failures} failure(s)`);
  process.exit(1);
}
console.log('pattern tests: PASS');
