'use strict';

/*
 * Desktop/web parity guard.
 *
 * The fixtures are generated from the Python engine:
 *   .\.venv\Scripts\python.exe -c "..."   (see tests/web/README-PARITY.md)
 * They contain every desktop effect parameter and every built-in preset, so a
 * web change that renames a key or drops a param fails here before a .dstudio
 * written by the browser stops opening in the Windows build.
 *
 *   node tests/web/parity.test.cjs
 */
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');

const root = path.join(__dirname, '..', '..');
const algorithmsSource = fs.readFileSync(path.join(root, 'docs', 'app', 'algorithms.js'), 'utf8');
const context = { console };
context.self = context;
vm.createContext(context);
vm.runInContext(algorithmsSource, context, { filename: 'algorithms.js' });
const A = context.DSA;

const desktopEffects = JSON.parse(fs.readFileSync(path.join(__dirname, 'desktop-effects.json'), 'utf8'));
const desktopPresets = JSON.parse(fs.readFileSync(path.join(__dirname, 'desktop-presets.json'), 'utf8'));
// Эффекты, которых пока нет в Windows-сборке. Список — контракт: добавили эффект
// только в веб — впишите его сюда и пометьте `webOnly: true` в algorithms.js.
const webOnlyEffects = JSON.parse(fs.readFileSync(path.join(__dirname, 'web-only-effects.json'), 'utf8')).effects;
// Тот же контракт для пресетов: свои пресеты объявляются явно.
const webOnlyPresets = JSON.parse(fs.readFileSync(path.join(__dirname, 'web-only-presets.json'), 'utf8')).presets;

const appSource = fs.readFileSync(path.join(root, 'docs', 'app', 'app.js'), 'utf8');
const start = appSource.indexOf('  const PRESETS = {');
const end = appSource.indexOf('  const state = {', start);
assert.ok(start > 0 && end > start, 'PRESETS block not found in app.js');
const presetsSource = appSource.slice(start, end).trim();
const webPresets = new Function(`${presetsSource.replace(/;\s*$/, '')}; return PRESETS;`)();

const KIND = {
  choice: 'choice',
  palette: 'palette',
  float: 'range',
  int: 'int',
  seed: 'int',
  bool: 'bool',
  color: 'color',
  text: 'text'
};

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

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

check('every desktop effect has a web implementation', () => {
  const web = new Set(Array.from(A.effectIds));
  const missing = Object.keys(desktopEffects).filter((id) => !web.has(id));
  assert.equal(missing.length, 0, `нет в web: ${missing.join(', ')}`);
});

check('web-only effects are declared explicitly and flagged', () => {
  const extra = Array.from(A.effectIds).filter((id) => !(id in desktopEffects)).sort();
  assert.equal(same(extra, webOnlyEffects.slice().sort()), true, `web-only: ${extra.join(', ')}`);
  for (const id of webOnlyEffects) {
    assert.ok(A.effects[id], `web-only эффект ${id} не найден`);
    assert.equal(A.effects[id].webOnly, true, `${id} должен быть помечен webOnly: true`);
    assert.ok(id in A.effects, `${id} отсутствует в реестре`);
  }
});

for (const [effectId, desktop] of Object.entries(desktopEffects)) {
  check(`${effectId}: parameter keys match desktop`, () => {
    const web = A.effects[effectId];
    assert.equal(same(web.params.map((p) => p.key).sort(), desktop.params.map((p) => p.key).sort()), true);
  });
  for (const param of desktop.params) {
    const web = A.effects[effectId].params.find((p) => p.key === param.key);
    check(`${effectId}.${param.key}: kind/default`, () => {
      assert.equal(web.type, KIND[param.kind], `kind ${param.kind} -> ${web.type}`);
      assert.equal(same(web.default, param.default), true, `default ${JSON.stringify(param.default)} -> ${JSON.stringify(web.default)}`);
    });
    if (param.kind === 'float' || param.kind === 'int' || param.kind === 'seed') {
      check(`${effectId}.${param.key}: limits`, () => {
        if (param.minimum != null) assert.equal(web.min, param.minimum);
        if (param.maximum != null) assert.equal(web.max, param.maximum);
      });
    }
    if (param.kind !== 'palette' && param.choices.length) {
      check(`${effectId}.${param.key}: choice values`, () => {
        assert.equal(same(web.options.map(([value]) => String(value)).sort(), param.choices.map((value) => String(value)).sort()), true);
      });
    }
  }
}

check('desktop presets match names and steps, web-only declared', () => {
  const extra = Object.keys(webPresets).filter((key) => !(key in desktopPresets)).sort();
  assert.equal(same(extra, webOnlyPresets.slice().sort()), true, 'веб-пресеты: ' + extra.join(', '));
  for (const key of webOnlyPresets) {
    assert.ok(webPresets[key], 'веб-пресет ' + key + ' не найден');
    assert.ok(webPresets[key].category, 'у пресета ' + key + ' нет категории');
  }
  for (const [key, preset] of Object.entries(desktopPresets)) {
    const web = webPresets[key];
    assert.equal(web.label, preset.name, `${key}: label`);
    assert.equal(web.steps.length, preset.steps.length, `${key}: step count`);
    preset.steps.forEach((step, index) => {
      assert.equal(web.steps[index][0], step.effect, `${key}[${index}]: effect`);
      assert.equal(same(web.steps[index][1], step.params), true, `${key}[${index}]: params`);
    });
  }
});

check('preset params are accepted by the web defaults', () => {
  for (const [key, preset] of Object.entries(webPresets)) {
    preset.steps.forEach(([effect, params], index) => {
      assert.ok(A.hasEffect(effect), `${key}[${index}]: unknown effect ${effect}`);
      const defaults = A.defaults(effect);
      for (const name of Object.keys(params)) {
        assert.ok(Object.prototype.hasOwnProperty.call(defaults, name), `${key}[${index}]: ${effect} has no param ${name}`);
      }
    });
  }
});

check('число эффектов = desktop + объявленные веб-эффекты', () => {
  // Считаем из фикстур: добавили эффект в реестр и в allowlist — тест не правим.
  const expected = Object.keys(desktopEffects).length + webOnlyEffects.length;
  assert.equal(A.effectIds.length, expected, `ждём ${expected}, получили ${A.effectIds.length}`);
  assert.equal(A.effectIds.length, 63);
  assert.equal(same(Array.from(A.categories), ['Дизеринг', 'Растр', 'Печать', 'Иллюстрация', 'Узор', 'Retro', 'Glitch', 'Цвет', 'Distort']), true);
});

if (failures) {
  console.error(`parity tests: ${failures} failure(s)`);
  process.exit(1);
}
console.log('parity tests: PASS');
