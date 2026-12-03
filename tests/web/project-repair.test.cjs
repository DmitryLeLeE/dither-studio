'use strict';

/*
 * Починка повреждённых проектов .dstudio.
 *
 *   node tests/web/project-repair.test.cjs
 */
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');

const root = path.join(__dirname, '..', '..');
const context = { console, module: { exports: {} } };
context.self = context;
vm.createContext(context);
vm.runInContext(fs.readFileSync(path.join(root, 'docs', 'app', 'project-repair.js'), 'utf8'), context, {
  filename: 'project-repair.js'
});
const R = context.DSA_PROJECT_REPAIR;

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

const KNOWN = new Set(['dither.ordered', 'dither.error_diffusion', 'retro.crt']);
const options = {
  knownEffects: KNOWN,
  defaults: (effect) => ({ matrix: 8, palette: '1bit' })
};

const baseProject = (steps) => JSON.stringify({
  format: 'ditherstudio.project',
  version: 2,
  created: '2026-11-30T10:00:00',
  notes: 'проверка',
  pipeline: { format: 'ditherstudio.pipeline', version: 2, steps },
  tint: null,
  global_mask: null
});

const step = (uid, effect, params) => ({
  uid,
  effect,
  params: params || { matrix: 4 },
  opacity: 1,
  blend: 'normal'
});

check('модуль экспортирует API', () => {
  assert.ok(R);
  for (const name of ['inspect', 'repair', 'tolerantParse']) {
    assert.equal(typeof R[name], 'function', name);
  }
});

check('целый проект не требует правок', () => {
  const full = step('a', 'dither.ordered', { matrix: 4, palette: '1bit' });
  const text = baseProject([full]);
  const report = R.inspect(text, options);
  assert.equal(report.ok, true);
  assert.equal(report.steps, 1);
  const fixed = R.repair(text, options);
  assert.equal(fixed.steps, 1);
  assert.deepEqual(Array.from(fixed.fixes), []);
  assert.equal(fixed.project.pipeline.steps[0].uid, 'a');
});

check('BOM и мусор перед объектом', () => {
  const text = '\uFEFF  мусор\n' + baseProject([step('a', 'retro.crt')]);
  const fixed = R.repair(text, options);
  assert.equal(fixed.steps, 1);
  assert.ok(fixed.fixes.some((item) => item.includes('BOM')), fixed.fixes.join('; '));
  assert.ok(fixed.fixes.some((item) => item.includes('лишних символов')));
});

check('висячие запятые и комментарии', () => {
  const broken = baseProject([step('a', 'dither.ordered')])
    .replace('"opacity":1', '"opacity":1,')
    .replace('{', '{\n// комментарий от руки\n');
  const fixed = R.repair(broken, options);
  assert.equal(fixed.steps, 1);
  assert.ok(fixed.fixes.some((item) => item.includes('синтаксис JSON')), fixed.fixes.join('; '));
});

check('обрезанный хвост файла', () => {
  const full = baseProject([step('a', 'dither.ordered'), step('b', 'retro.crt')]);
  const cut = full.slice(0, full.length - 40);
  const fixed = R.repair(cut, options);
  assert.ok(fixed.steps >= 1, `шагов: ${fixed.steps}`);
  assert.ok(
    fixed.fixes.some((item) => item.includes('синтаксис JSON') || item.includes('обрезанный хвост')),
    fixed.fixes.join('; ')
  );
});

check('нет метки формата и версии', () => {
  const text = JSON.stringify({
    pipeline: { steps: [step('a', 'dither.ordered')] }
  });
  const report = R.inspect(text, options);
  assert.equal(report.ok, false);
  assert.ok(report.issues.some((item) => item.code === 'format-missing'));
  const fixed = R.repair(text, options);
  assert.equal(fixed.project.format, 'ditherstudio.project');
  assert.equal(fixed.project.version, 2);
  assert.equal(fixed.steps, 1);
});

check('версия 1 обновляется до 2', () => {
  const text = JSON.stringify({
    format: 'ditherstudio.project',
    version: 1,
    pipeline: { steps: [step('a', 'dither.ordered')] }
  });
  const fixed = R.repair(text, options);
  assert.equal(fixed.project.version, 2);
  assert.equal(fixed.project.pipeline.version, 2);
  assert.ok(fixed.fixes.some((item) => item.includes('версии 1')));
});

check('версия из будущего читается с предупреждением', () => {
  const text = JSON.stringify({
    format: 'ditherstudio.project',
    version: 9,
    pipeline: { steps: [step('a', 'dither.ordered')] }
  });
  const report = R.inspect(text, options);
  assert.equal(report.ok, true);
  assert.ok(report.issues.some((item) => item.code === 'version-newer'));
  const fixed = R.repair(text, options);
  assert.equal(fixed.project.version, 2);
});

check('шаг с неизвестным эффектом отбрасывается, остальные живы', () => {
  const text = baseProject([
    step('a', 'dither.ordered'),
    step('b', 'неизвестный.эффект'),
    step('c', 'retro.crt')
  ]);
  const fixed = R.repair(text, options);
  assert.equal(fixed.steps, 2);
  assert.ok(fixed.fixes.some((item) => item.includes('неизвестен')), fixed.fixes.join('; '));
  assert.deepEqual(Array.from(fixed.project.pipeline.steps.map((s) => s.effect)), ['dither.ordered', 'retro.crt']);
});

check('повторяющиеся и потерянные uid', () => {
  const text = baseProject([
    step('same', 'dither.ordered'),
    step('same', 'retro.crt'),
    { effect: 'dither.error_diffusion', params: {} }
  ]);
  const fixed = R.repair(text, options);
  const uids = fixed.project.pipeline.steps.map((s) => s.uid);
  assert.equal(new Set(uids).size, 3, uids.join(', '));
  assert.ok(fixed.fixes.some((item) => item.includes('идентификатор')));
});

check('параметры добираются из значений по умолчанию', () => {
  const text = baseProject([step('a', 'dither.ordered', {})]);
  const fixed = R.repair(text, options);
  const params = fixed.project.pipeline.steps[0].params;
  assert.equal(params.matrix, 8);
  assert.equal(params.palette, '1bit');
  assert.ok(fixed.fixes.some((item) => item.includes('по умолчанию')));
});

check('pipeline массивом и объектом шагов', () => {
  const asArray = JSON.stringify({
    format: 'ditherstudio.project',
    version: 2,
    pipeline: [step('a', 'dither.ordered')]
  });
  assert.equal(R.repair(asArray, options).steps, 1);
  const asObject = JSON.stringify({
    format: 'ditherstudio.project',
    version: 2,
    pipeline: { steps: { 2: step('b', 'retro.crt'), 1: step('a', 'dither.ordered') } }
  });
  const fixed = R.repair(asObject, options);
  assert.deepEqual(Array.from(fixed.project.pipeline.steps.map((s) => s.uid)), ['a', 'b']);
});

check('нет pipeline — пустой проект с предупреждением', () => {
  const text = JSON.stringify({ format: 'ditherstudio.project', version: 2 });
  const fixed = R.repair(text, options);
  assert.equal(fixed.steps, 0);
  assert.ok(fixed.fixes.some((item) => item.includes('pipeline')));
});

check('совсем не проект — понятная ошибка', () => {
  assert.throws(() => R.repair('это текст, а не проект', options), /JSON|объект/);
  const report = R.inspect('не json', options);
  assert.equal(report.ok, false);
  assert.equal(report.issues[0].code, 'json-broken');
});

check('все шаги неизвестны — проект не собирается', () => {
  const text = baseProject([step('a', 'чужой'), step('b', 'другой')]);
  assert.throws(() => R.repair(text, options), /не осталось ни одного рабочего шага/);
});

check('опция без списка эффектов не мешает', () => {
  const text = baseProject([step('a', 'что.угодно')]);
  const fixed = R.repair(text, {});
  assert.equal(fixed.steps, 1);
});

check('повторный ремонт идемпотентен', () => {
  const text = '\uFEFF' + baseProject([step('a', 'dither.ordered'), step('b', 'чужой')]);
  const once = R.repair(text, options);
  const twice = R.repair(JSON.stringify(once.project), options);
  assert.equal(twice.steps, once.steps);
  assert.deepEqual(Array.from(twice.fixes), []);
});

check('маски, привязки, имя, подпись шага и настройки холста переживают починку', () => {
  const project = {
    format: 'broken-format',
    version: 'x',
    name: 'Мой проект',
    workspace: { mat: 'dark' },
    masks: [{ id: 1, name: 'Маска', shape: 'rect', x: 0, y: 0, w: 1, h: 1 }],
    mask_bindings: [{ step: 0, maskId: 1 }],
    pipeline: {
      format: 'dither-studio-pipeline',
      version: 2,
      steps: [{ effect: 'dither.ordered', params: { matrix: 4 }, label: '  Скан  ', mask: { shape: 'ellipse', x: 0.1, y: 0.1, w: 0.5, h: 0.5 } }]
    }
  };
  const fixed = R.repair(JSON.stringify(project), options);
  assert.equal(fixed.project.pipeline.steps[0].label, 'Скан');
  assert.equal(fixed.project.masks.length, 1);
  assert.equal(fixed.project.mask_bindings.length, 1);
  assert.equal(fixed.project.name, 'Мой проект');
  assert.deepEqual(JSON.parse(JSON.stringify(fixed.project.workspace)), { mat: 'dark' });
  assert.equal(fixed.project.pipeline.steps[0].mask.shape, 'ellipse');
});

if (failures) {
  console.error(`project-repair tests: ${failures} failure(s)`);
  process.exit(1);
}
console.log('project-repair tests: PASS');
