'use strict';

/*
 * «Печать символами» (pattern.chars) — глифы 5×7, плотность следует за тоном.
 * Проверяем физику, а не отсутствие исключений: белое — бумага, чёрное — краска,
 * рост краски монотонен по затемнению, ячейка влияет на масштаб, альфа цела.
 *
 *   node tests/web/chars.test.cjs
 */
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');

const root = path.join(__dirname, '..', '..');
const context = { console };
context.self = context;
vm.createContext(context);
vm.runInContext(fs.readFileSync(path.join(root, 'docs', 'app', 'algorithms.js'), 'utf8'), context, {
  filename: 'algorithms.js'
});
const A = context.DSA;
const ID = 'pattern.chars';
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

function flat(width, height, value, alpha) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < data.length; i += 4) {
    data[i] = value;
    data[i + 1] = value;
    data[i + 2] = value;
    data[i + 3] = alpha === undefined ? 255 : alpha;
  }
  return { width, height, data };
}

const render = (img, overrides) =>
  effect.apply(img, Object.assign(A.defaults(ID), overrides || {}), {});

const inkFraction = (img, inkRgb) => {
  let ink = 0;
  for (let i = 0; i < img.data.length; i += 4) {
    if (Math.abs(img.data[i] - inkRgb[0]) <= 4 && Math.abs(img.data[i + 1] - inkRgb[1]) <= 4) ink += 1;
  }
  return ink / (img.data.length / 4);
};

const INK = [17, 17, 17];

check('эффект зарегистрирован, категория «Узор», помечен webOnly', () => {
  assert.ok(A.hasEffect(ID));
  assert.equal(effect.category, 'Узор');
  assert.equal(effect.webOnly, true);
  assert.ok(A.categories.includes('Узор'));
});

check('параметры и значения по умолчанию', () => {
  const defaults = A.defaults(ID);
  assert.deepEqual(Object.keys(defaults).sort(), ['cell', 'contrast', 'ink', 'paper']);
  assert.equal(defaults.cell, 8);
  assert.equal(defaults.contrast, 1);
  assert.equal(defaults.ink, '#111111');
  assert.equal(defaults.paper, '#F7F4EC');
});

check('белое — бумага, чёрное — краска', () => {
  assert.equal(inkFraction(render(flat(64, 64, 255)), INK), 0);
  const black = inkFraction(render(flat(64, 64, 0)), INK);
  assert.ok(black > 0.4, `чёрное должно быть плотным: ${black}`);
  assert.ok(black < 1, 'даже в чёрном остаются просветы между глифами');
});

check('краска растёт монотонно по затемнению', () => {
  const levels = [255, 216, 168, 120, 72, 24, 0];
  const fractions = levels.map((value) => inkFraction(render(flat(80, 80, value)), INK));
  for (let i = 1; i < fractions.length; i += 1) {
    assert.ok(
      fractions[i] >= fractions[i - 1] - 1e-9,
      `на уровне ${levels[i]} краски меньше: ${fractions[i]} < ${fractions[i - 1]}`
    );
  }
  assert.ok(fractions[fractions.length - 1] > fractions[0]);
});

check('символы действительно разные, а не одна сетка', () => {
  const seen = new Set();
  for (const value of [255, 200, 150, 100, 50, 0]) {
    const img = render(flat(32, 32, value));
    seen.add(Array.from(img.data.slice(0, 32 * 32 * 4)).join(','));
  }
  assert.ok(seen.size >= 4, `разных картинок: ${seen.size}`);
});

check('ячейка меняет размер глифа', () => {
  const small = render(flat(64, 64, 120), { cell: 5 });
  const large = render(flat(64, 64, 120), { cell: 16 });
  assert.notDeepEqual(Array.from(small.data), Array.from(large.data));
  assert.equal(small.width, large.width);
});

check('контраст управляет плотностью', () => {
  const soft = inkFraction(render(flat(64, 64, 128), { contrast: 0.5 }), INK);
  const hard = inkFraction(render(flat(64, 64, 128), { contrast: 2 }), INK);
  assert.ok(hard > soft, `контраст 2 должен давать больше краски: ${hard} против ${soft}`);
});

check('результат детерминирован и размер сохранён', () => {
  const img = flat(40, 24, 90);
  const first = render(img);
  const second = render(img);
  assert.deepEqual(Array.from(first.data), Array.from(second.data));
  assert.equal(first.width, 40);
  assert.equal(first.height, 24);
});

check('альфа сохраняется', () => {
  const out = render(flat(24, 24, 128, 96));
  for (let i = 3; i < out.data.length; i += 4) assert.equal(out.data[i], 96);
});

check('крайние значения параметров не ломают эффект', () => {
  for (const params of [
    { cell: 5, contrast: 0.5 },
    { cell: 16, contrast: 2 },
    { cell: 1, contrast: 0 },
    { cell: 99, contrast: 99 }
  ]) {
    const out = render(flat(32, 32, 120), params);
    assert.equal(out.data.length, 32 * 32 * 4);
    for (const value of out.data) assert.ok(Number.isFinite(value));
  }
});

if (failures) {
  console.error(`chars tests: ${failures} failure(s)`);
  process.exit(1);
}
console.log('chars tests: PASS');
