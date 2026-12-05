'use strict';

/*
 * Look Lab: детерминированная генерация вариантов, разброс параметров в
 * пределах реестра, Remix и геометрия контактного листа. Модель без DOM.
 *
 *   node tests/web/look-lab.test.cjs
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
vm.runInContext(fs.readFileSync(path.join(root, 'docs', 'app', 'look-lab.js'), 'utf8'), context, {
  filename: 'look-lab.js'
});
const A = context.DSA;
const L = context.DSA_LOOKLAB;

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

function plan(seed, extra) {
  return L.generatePlan(Object.assign({
    seed,
    count: 9,
    registry: A.effects,
    profile: 'balanced',
    strength: 1,
    complexity: 0.5,
    quality: 'fast',
    stats: { mean: 120, contrast: 0.4 }
  }, extra || {}));
}

check('модуль экспортирует модель', () => {
  assert.equal(typeof L.generatePlan, 'function');
  assert.equal(typeof L.remix, 'function');
  assert.ok(L.RECIPES.length >= 9);
});

check('тот же seed даёт тот же набор', () => {
  const first = plan(4242);
  const second = plan(4242);
  assert.equal(first.length, 9);
  assert.deepEqual(first.map((v) => v.signature), second.map((v) => v.signature));
});

check('разные seed дают разные наборы', () => {
  const first = plan(1).map((v) => v.signature).join('|');
  const second = plan(2).map((v) => v.signature).join('|');
  assert.notEqual(first, second);
});

check('в наборе нет одинаковых результатов', () => {
  const variants = plan(777);
  const unique = new Set(variants.map((v) => v.signature));
  assert.equal(unique.size, variants.length);
});

check('все эффекты вариантов существуют в реестре', () => {
  plan(99).forEach((variant) => {
    variant.steps.forEach((step) => {
      assert.ok(A.effects[step.effect], `неизвестный эффект ${step.effect}`);
      const def = A.effects[step.effect];
      def.params.forEach((param) => {
        if (param.type !== 'range' && param.type !== 'int') return;
        const value = Number(step.params[param.key]);
        assert.ok(Number.isFinite(value), `${step.effect}.${param.key} не число`);
        if (param.min != null) assert.ok(value >= param.min, `${step.effect}.${param.key} < min`);
        if (param.max != null) assert.ok(value <= param.max, `${step.effect}.${param.key} > max`);
      });
    });
  });
});

check('параметры нормализуются по реестру', () => {
  const steps = L.buildVariant({
    recipe: 'newsprint',
    seed: 5,
    registry: A.effects,
    profile: 'balanced',
    stats: { mean: 60, contrast: 0.3 }
  }).steps;
  const halftone = steps.find((step) => step.effect === 'halftone.am');
  assert.ok(halftone);
  assert.ok(halftone.params.cell >= 2 && halftone.params.cell <= 64);
});

check('тёмный кадр получает подъём экспозиции', () => {
  const dark = L.normalizeStep({ mean: 30, contrast: 0.2 });
  const light = L.normalizeStep({ mean: 225, contrast: 0.2 });
  assert.ok(dark.params.exposure > 0);
  assert.ok(light.params.exposure < 0);
});

check('профиль Extreme добавляет шагов больше, чем Subtle', () => {
  const subtle = L.buildVariant({
    recipe: 'riso', seed: 3, registry: A.effects, profile: 'subtle', strength: 0.4, complexity: 1
  });
  const extreme = L.buildVariant({
    recipe: 'riso', seed: 3, registry: A.effects, profile: 'extreme', strength: 1, complexity: 1
  });
  assert.ok(extreme.steps.length >= subtle.steps.length);
});

check('remix собирает валидный pipeline из двух наборов', () => {
  const variants = plan(31);
  const mixed = L.remix(variants[0].steps, variants[1].steps, { registry: A.effects, seed: 12 });
  assert.ok(mixed);
  assert.ok(mixed.steps.length >= 1);
  mixed.steps.forEach((step) => assert.ok(A.effects[step.effect]));
});

check('remix интерполирует числа, но не смешивает выбор', () => {
  const left = [{ effect: 'halftone.am', params: { cell: 4, angle: 0, shape: 'round', ink: '#000000' } }];
  const right = [{ effect: 'halftone.am', params: { cell: 60, angle: 180, shape: 'line', ink: '#FFFFFF' } }];
  const mixed = L.remix(left, right, { registry: A.effects, seed: 7, mix: 0.5 });
  const params = mixed.steps[0].params;
  assert.ok(params.cell > 4 && params.cell < 60, 'число интерполировано');
  assert.ok(params.angle > 0 && params.angle < 180, 'угол интерполирован');
  // Выбор и цвет переносятся от одного из родителей целиком: «полуline» не бывает.
  assert.ok(['round', 'line'].includes(params.shape), 'выбор переносится как есть');
  assert.ok(['#000000', '#FFFFFF'].includes(params.ink.toUpperCase()), 'цвет не смешивается');
});

check('degenerate ловит чёрный и белый кадр', () => {
  assert.equal(L.degenerate({ mean: 2, contrast: 0.3 }), true);
  assert.equal(L.degenerate({ mean: 252, contrast: 0.3 }), true);
  assert.equal(L.degenerate({ mean: 120, contrast: 0.35 }), false);
});

check('план контактного листа считает сетку и ячейки', () => {
  const layout = L.contactSheetPlan({ count: 9, columns: 3, tileW: 300, tileH: 220, gap: 10, headerH: 40, margin: 20 });
  assert.equal(layout.cells.length, 9);
  assert.equal(layout.rows, 3);
  assert.equal(layout.width, 20 * 2 + 3 * 300 + 2 * 10);
  assert.equal(layout.cells[4].x, 20 + 300 + 10);
  assert.equal(layout.cells[3].y, 20 + 220 + 40 + 10);
});

check('рецепты покрывают направления из брифа', () => {
  const ids = L.RECIPES.map((recipe) => recipe.id);
  ['newsprint', 'riso', 'engraving', 'gameboy', 'console', 'stipple', 'mono', 'film', 'glitch', 'halftone', 'pixel'].forEach((id) => {
    assert.ok(ids.includes(id), `нет рецепта ${id}`);
  });
});

console.log(`\nlook-lab tests: ${failures ? 'FAIL' : 'PASS'} (${passes} ok, ${failures} fail)`);
process.exit(failures ? 1 : 0);
