'use strict';

/*
 * Pipeline Snapshots: модель снимков состояния Pipeline без DOM. Проверяем
 * копирование состояния, детерминированную подпись, round-trip хранилища,
 * безопасный разбор битого JSON, diff по подписям шагов, лимит и уникальные
 * имена, а также сборку плана восстановления с миграцией старых масок.
 *
 *   node tests/web/snapshots.test.cjs
 */
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');

const root = path.join(__dirname, '..', '..');
const context = { console };
context.self = context;
vm.createContext(context);
vm.runInContext(fs.readFileSync(path.join(root, 'docs', 'app', 'masklib.js'), 'utf8'), context, {
  filename: 'masklib.js'
});
vm.runInContext(fs.readFileSync(path.join(root, 'docs', 'app', 'snapshots.js'), 'utf8'), context, {
  filename: 'snapshots.js'
});
const MASKS = context.DSA_MASKS;
const S = context.DSA_SNAPSHOTS;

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

/* Значения приходят из vm-контекста, поэтому у массивов и объектов чужая
 * ветка прототипов: сравниваем снимки через JSON, а не по ссылке. */
function plain(value) {
  return value === undefined ? undefined : JSON.parse(JSON.stringify(value));
}

function same(actual, expected) {
  assert.deepEqual(plain(actual), plain(expected));
}

let uidSeed = 0;
function step(effect, params, extra) {
  uidSeed += 1;
  return Object.assign({
    uid: uidSeed,
    effect,
    params: params || {},
    enabled: true,
    opacity: 1,
    blend: 'normal',
    mask: null,
    maskId: null
  }, extra || {});
}

function stateOf(pipeline, extra) {
  return Object.assign({
    projectId: null,
    projectName: '',
    pipeline: pipeline || [],
    masks: [],
    selected: null,
    global: { uid: 'global', enabled: false, mask: null },
    activeMaskId: null
  }, extra || {});
}

function snapshotOf(pipeline, extra) {
  return S.createSnapshot(stateOf(pipeline, extra), { name: 'Тест', now: 1767225600000 });
}

check('модуль экспортирует модель', () => {
  assert.equal(typeof S.createSnapshot, 'function');
  assert.equal(typeof S.diff, 'function');
  assert.equal(typeof S.describeDiff, 'function');
  assert.equal(typeof S.toStore, 'function');
  assert.equal(typeof S.fromStore, 'function');
  assert.equal(typeof S.parseStore, 'function');
  assert.equal(typeof S.planRestore, 'function');
  assert.equal(typeof S.uniqueName, 'function');
  assert.equal(S.SCHEMA_VERSION, 1);
  assert.equal(S.MAX_SNAPSHOTS, 20);
  assert.equal(S.STORE_PREFIX, 'ds.snapshots.');
  assert.equal(S.EMPTY_TEXT, 'Снимков пока нет — сохраните текущее состояние, чтобы вернуться к нему');
});

check('createSnapshot копирует состояние: правка state не меняет снимок', () => {
  const state = stateOf(
    [step('riso', { cell: 4, ink: '#000000' }), step('noise', { amount: 0.2 })],
    {
      masks: [{ id: 5, name: 'Маска 5', shape: 'rect', x: 0.1, y: 0.1, w: 0.5, h: 0.5, feather: 0.1, invert: false }],
      activeMaskId: 5
    }
  );
  const snapshot = S.createSnapshot(state, { name: 'Черновик', now: 1000 });
  assert.equal(snapshot.name, 'Черновик');
  assert.equal(snapshot.at, 1000);
  assert.equal(snapshot.pipeline.length, 2);
  assert.equal(snapshot.pipeline[0].uid, undefined, 'uid — идентификатор выполнения, в снимок не попадает');
  assert.equal(snapshot.activeMaskId, 5);

  state.pipeline[0].params.cell = 40;
  state.pipeline.reverse();
  state.pipeline[1].params.ink = '#FF0000';
  state.pipeline[0].enabled = false;
  state.masks[0].x = 0.9;
  state.masks.push({ id: 6, shape: 'ellipse' });
  state.global.enabled = true;

  assert.equal(snapshot.pipeline[0].params.cell, 4);
  assert.equal(snapshot.pipeline[0].params.ink, '#000000');
  assert.equal(snapshot.pipeline[0].enabled, true);
  assert.equal(snapshot.masks.length, 1);
  assert.equal(snapshot.masks[0].x, 0.1);
  assert.equal(snapshot.global.enabled, false);
});

check('подпись детерминирована и не зависит от порядка ключей параметров', () => {
  const first = snapshotOf([step('halftone.am', { cell: 8, angle: 45, shape: 'round' })]);
  const second = snapshotOf([step('halftone.am', { shape: 'round', angle: 45, cell: 8 })]);
  const third = snapshotOf([step('halftone.am', { cell: 9, angle: 45, shape: 'round' })]);
  assert.equal(typeof first.signature, 'string');
  assert.ok(first.signature.length >= 5);
  assert.equal(first.signature, second.signature, 'порядок ключей не влияет на подпись');
  assert.notEqual(first.signature, third.signature, 'другое значение параметра меняет подпись');
  const repeat = S.signatureOf(first);
  assert.equal(repeat, first.signature, 'подпись считается из содержимого');
});

check('toStore/fromStore — round-trip снимков', () => {
  const one = S.createSnapshot(
    stateOf([step('riso', { cell: 6 })], { projectId: 42, projectName: 'Плакат' }),
    { name: 'Первый', now: 111 }
  );
  const two = S.createSnapshot(
    stateOf([step('riso', { cell: 6 }), step('noise', { amount: 0.4 })], { projectId: 42 }),
    { name: 'Второй', now: 222 }
  );
  const text = S.toStore([two, one]);
  assert.equal(JSON.parse(text).version, 1);
  const restored = S.fromStore(text);
  assert.equal(restored.length, 2);
  same(restored, S.fromStore(S.toStore([two, one])));
  same(restored[0].pipeline, two.pipeline);
  same(restored[0].masks, two.masks);
  same(restored[0].global, two.global);
  assert.equal(restored[0].name, 'Второй');
  assert.equal(restored[0].at, 222);
  assert.equal(restored[0].signature, two.signature);
});

check('чужие поля переживают round-trip', () => {
  const own = snapshotOf([step('riso', { cell: 4 })]);
  own.note = 'заметка пользователя';
  own.custom = { from: 'future-version', level: 3 };
  const restored = S.fromStore(S.toStore([own]))[0];
  assert.equal(restored.note, 'заметка пользователя');
  same(restored.custom, { from: 'future-version', level: 3 });

  // Незнакомое поле шага (будущая версия) тоже не теряется.
  const foreign = S.fromStore(JSON.stringify({
    version: 1,
    snapshots: [{
      id: 'foreign',
      name: 'Импорт',
      at: 5,
      pipeline: [{ effect: 'riso', params: { cell: 4 }, marker: 7 }],
      masks: [],
      global: { enabled: false, mask: null }
    }]
  }))[0];
  assert.equal(foreign.id, 'foreign');
  assert.equal(foreign.pipeline[0].marker, 7);
  assert.equal(foreign.pipeline[0].params.cell, 4);
});

check('битый JSON не падает и даёт пустой список', () => {
  same(S.fromStore('{оops'), []);
  same(S.fromStore(''), []);
  same(S.fromStore(null), []);
  same(S.fromStore('null'), []);
  same(S.fromStore('42'), []);
  same(S.fromStore('{"version":1}'), []);
  const broken = S.parseStore('{оops');
  assert.equal(broken.ok, false);
  assert.equal(broken.snapshots.length, 0);
  assert.match(broken.error, /JSON|данные/);
  // Голый массив тоже принимается: так удобнее делиться списком руками.
  const plain = S.fromStore(JSON.stringify([{ name: 'Из массива', pipeline: [{ effect: 'riso', params: {} }] }]));
  assert.equal(plain.length, 1);
  assert.equal(plain[0].name, 'Из массива');
});

check('diff находит добавленные и убранные шаги', () => {
  const base = snapshotOf([step('riso', { cell: 4 }), step('noise', { amount: 0.2 })]);
  const longer = snapshotOf([
    step('riso', { cell: 4 }),
    step('noise', { amount: 0.2 }),
    step('wave', { amplitude: 0.5 })
  ]);
  const grown = S.diff(base, longer);
  same(grown.stepsAdded, ['wave']);
  same(grown.stepsRemoved, []);
  assert.equal(grown.paramsChanged, 0);

  const shrunk = S.diff(longer, base);
  same(shrunk.stepsAdded, []);
  same(shrunk.stepsRemoved, ['wave']);

  // Замена эффекта на той же позиции — это «убрано» плюс «добавлено».
  const replaced = S.diff(snapshotOf([step('riso', { cell: 4 })]), snapshotOf([step('halftone.am', { cell: 4 })]));
  same(replaced.stepsAdded, ['halftone.am']);
  same(replaced.stepsRemoved, ['riso']);
});

check('diff считает изменения параметров без интерполяции', () => {
  const before = snapshotOf([step('riso', { cell: 4 }), step('noise', { amount: 0.2 }), step('wave', { amplitude: 0.5 })]);
  const after = snapshotOf([step('riso', { cell: 9 }), step('noise', { amount: 0.2 }), step('wave', { amplitude: 0.7 })]);
  const result = S.diff(before, after);
  assert.equal(result.paramsChanged, 2);
  same(result.stepsAdded, []);
  same(result.stepsRemoved, []);
  assert.equal(result.orderChanged, false);
  assert.equal(result.masksChanged, false);
  // Точное совпадение — ноль изменений.
  const identical = S.diff(before, S.fromStore(S.toStore([before]))[0]);
  assert.equal(identical.paramsChanged, 0);
  assert.equal(identical.masksChanged, false);
  assert.equal(identical.orderChanged, false);
});

check('diff видит перестановку шагов и правку масок', () => {
  const first = snapshotOf([step('riso', { cell: 4 }), step('noise', { amount: 0.2 })]);
  const swapped = snapshotOf([step('noise', { amount: 0.2 }), step('riso', { cell: 4 })]);
  const moved = S.diff(first, swapped);
  assert.equal(moved.orderChanged, true);
  assert.equal(moved.paramsChanged, 0);
  same(moved.stepsAdded, []);
  same(moved.stepsRemoved, []);

  const withMask = snapshotOf([step('riso', { cell: 4 })], {
    masks: [{ id: 1, name: 'Маска 1', shape: 'rect', x: 0.2, y: 0.2, w: 0.4, h: 0.4, feather: 0.1, invert: false }]
  });
  const plain = snapshotOf([step('riso', { cell: 4 })]);
  assert.equal(S.diff(plain, withMask).masksChanged, true);
  assert.equal(S.diff(plain, withMask).globalChanged, false);

  const withGlobal = snapshotOf([step('riso', { cell: 4 })], {
    global: { enabled: true, mask: { shape: 'ellipse', x: 0.1, y: 0.1, w: 0.8, h: 0.8, feather: 0.2, invert: false } }
  });
  const globalDiff = S.diff(plain, withGlobal);
  assert.equal(globalDiff.masksChanged, true, 'глобальная маска входит в «Маски»');
  assert.equal(globalDiff.globalChanged, true);
});

check('describeDiff пишет по-русски и по образцу', () => {
  const result = {
    stepsAdded: ['riso', 'noise'],
    stepsRemoved: ['wave'],
    paramsChanged: 3,
    masksChanged: true,
    orderChanged: false
  };
  const names = { riso: 'Riso', noise: 'Шум', wave: 'Волна' };
  const text = S.describeDiff(result, (effect) => names[effect] || effect);
  assert.equal(text, 'Добавлено 2 шага: Riso, Шум. Убрано 1: Волна. Изменено параметров: 3. Маски: изменены');

  const same = S.describeDiff({
    stepsAdded: [], stepsRemoved: [], paramsChanged: 0, masksChanged: false, orderChanged: false
  });
  assert.equal(same, 'Снимки совпадают: стек, параметры и маски не отличаются');

  const order = S.describeDiff({ stepsAdded: [], stepsRemoved: [], paramsChanged: 0, masksChanged: false, orderChanged: true });
  assert.match(order, /Порядок шагов: изменён/);
  assert.match(order, /Маски: без изменений/);
  assert.equal(S.plural(1, 'шаг', 'шага', 'шагов'), 'шаг');
  assert.equal(S.plural(2, 'шаг', 'шага', 'шагов'), 'шага');
  assert.equal(S.plural(5, 'шаг', 'шага', 'шагов'), 'шагов');
  assert.equal(S.plural(11, 'шаг', 'шага', 'шагов'), 'шагов');
});

check('лимит 20 снимков, новые сверху', () => {
  let list = [];
  for (let index = 1; index <= 25; index += 1) {
    list = S.add(list, snapshotOf([step('riso', { cell: index })], { projectName: 'Проект' }), S.MAX_SNAPSHOTS);
  }
  assert.equal(list.length, S.MAX_SNAPSHOTS);
  assert.equal(list[0].pipeline[0].params.cell, 25, 'сверху самый свежий');
  assert.equal(list[list.length - 1].pipeline[0].params.cell, 6, 'старые отрезаны');
  assert.equal(S.trim(list, 3).length, 3);
});

check('уникальные имена «Снимок N» и неповторяющиеся id', () => {
  assert.equal(S.uniqueName([], 'Снимок'), 'Снимок 1');
  assert.equal(S.uniqueName([{ name: 'Снимок 1' }, { name: 'Снимок 2' }], 'Снимок'), 'Снимок 3');
  assert.equal(S.uniqueName([{ name: 'Снимок 1' }, { name: 'Снимок 3' }], 'Снимок'), 'Снимок 4');
  let list = [];
  for (let index = 0; index < 3; index += 1) {
    const snapshot = S.createSnapshot(stateOf([]), { name: S.uniqueName(list), now: 7 });
    list = S.add(list, snapshot, S.MAX_SNAPSHOTS);
  }
  same(list.map((item) => item.name), ['Снимок 3', 'Снимок 2', 'Снимок 1']);
  const twins = S.add(list, Object.assign({}, list[0]), S.MAX_SNAPSHOTS);
  assert.equal(new Set(twins.map((item) => item.id)).size, twins.length, 'id не повторяются');
});

check('add/remove/rename не меняют исходный список', () => {
  const one = snapshotOf([step('riso', { cell: 4 })], { projectName: 'A' });
  const two = snapshotOf([step('noise', { amount: 0.1 })], { projectName: 'A' });
  const list = [two, one];
  const added = S.add(list, snapshotOf([step('wave', { amplitude: 0.3 })]), S.MAX_SNAPSHOTS);
  assert.equal(added.length, 3);
  assert.equal(list.length, 2);
  const removed = S.remove(list, one.id);
  assert.equal(removed.length, 1);
  assert.equal(removed[0].id, two.id);
  const renamed = S.rename(list, two.id, '  Новое имя  ');
  assert.equal(renamed[0].name, 'Новое имя');
  assert.equal(renamed[1].name, 'Тест');
  assert.equal(list[0].name, 'Тест');
  assert.equal(S.rename(list, two.id, '   ')[0].name, 'Тест', 'пустое имя оставляет прежнее');
});

check('ключ проекта: id проекта или scratch', () => {
  assert.equal(S.projectKey(stateOf([])), 'scratch');
  assert.equal(S.projectKey({ projectId: 42 }), '42');
  assert.equal(S.projectKey({ projectId: '' }), 'scratch');
  assert.equal(S.projectKey(null), 'scratch');
  assert.equal(S.storageKey({ projectId: 'abc' }), 'ds.snapshots.abc');
  assert.equal(S.storageKey(stateOf([])), 'ds.snapshots.scratch');
});

check('planRestore собирает шаги через makeStep и маски через DSA_MASKS', () => {
  let nextUid = 0;
  const makeStep = (effect, params) => {
    nextUid += 1;
    return { uid: nextUid, effect, params: Object.assign({}, params), enabled: true, opacity: 1, blend: 'normal', mask: null, maskId: null };
  };
  const mask = { id: 3, name: 'Маска 3', shape: 'rect', x: 0.1, y: 0.1, w: 0.6, h: 0.6, feather: 0.1, invert: false };
  const snapshot = S.createSnapshot(stateOf(
    [step('riso', { cell: 5 }, { maskId: 3, mask: MASKS.geometryOf(mask), opacity: 0.8, blend: 'multiply' })],
    { masks: [mask], activeMaskId: 3 }
  ), { name: 'С маской', now: 9 });

  const plan = S.planRestore(snapshot, { makeStep, masks: MASKS });
  assert.equal(plan.pipeline.length, 1);
  assert.ok(plan.pipeline[0].uid > 0, 'uid выдаёт приложение');
  assert.equal(plan.pipeline[0].effect, 'riso');
  assert.equal(plan.pipeline[0].params.cell, 5);
  assert.equal(plan.pipeline[0].opacity, 0.8);
  assert.equal(plan.pipeline[0].blend, 'multiply');
  assert.equal(plan.pipeline[0].maskId, 3);
  same(plan.pipeline[0].mask, MASKS.geometryOf(mask));
  assert.equal(plan.masks.length, 1);
  assert.notEqual(plan.masks[0], snapshot.masks[0], 'маски клонируются, а не переиспользуются');
  plan.masks[0].x = 0.8;
  assert.equal(snapshot.masks[0].x, 0.1);
  assert.equal(plan.activeMaskId, 3);
  assert.equal(plan.global.enabled, false);
});

check('planRestore чинит старые снимки: маска в шаге без maskId', () => {
  const makeStep = (effect, params) => ({ uid: 1, effect, params, enabled: true, opacity: 1, blend: 'normal', mask: null, maskId: null });
  const legacy = S.fromStore(JSON.stringify({
    version: 1,
    snapshots: [{
      id: 'legacy',
      name: 'Старый',
      at: 1,
      pipeline: [{ effect: 'riso', params: { cell: 4 }, mask: { shape: 'rect', x: 0.2, y: 0.2, w: 0.5, h: 0.5, feather: 0.1, invert: false } }],
      masks: [],
      global: { enabled: false, mask: null }
    }]
  }))[0];
  const plan = S.planRestore(legacy, { makeStep, masks: MASKS });
  assert.equal(plan.masks.length, 1, 'маска мигрировала в библиотеку');
  assert.equal(plan.pipeline[0].maskId, plan.masks[0].id);
  assert.equal(plan.activeMaskId, null);
});

check('planRestore работает без приложения и без библиотеки масок', () => {
  const snapshot = snapshotOf([step('riso', { cell: 4 })], {
    masks: [{ id: 1, name: 'Маска 1', shape: 'rect', x: 0.1, y: 0.1, w: 0.3, h: 0.3, feather: 0.1, invert: false }]
  });
  const plan = S.planRestore(snapshot);
  assert.equal(plan.pipeline.length, 1);
  assert.equal(plan.pipeline[0].uid, null);
  assert.equal(plan.pipeline[0].params.cell, 4);
  assert.equal(plan.masks.length, 1);
  assert.equal(plan.masks[0].shape, 'rect');
  const broken = S.planRestore(null);
  same(broken.pipeline, []);
  same(broken.masks, []);
});

check('diff работает и на живом state, и на снимке', () => {
  const live = stateOf([step('riso', { cell: 4 }), step('noise', { amount: 0.1 })]);
  const snapshot = S.createSnapshot(live, { name: 'Снято', now: 3 });
  live.pipeline[1].params.amount = 0.6;
  live.pipeline.push(step('wave', { amplitude: 0.3 }));
  const result = S.diff(snapshot, live);
  same(result.stepsAdded, ['wave']);
  assert.equal(result.paramsChanged, 1);
});

console.log(`\nsnapshots tests: ${failures ? 'FAIL' : 'PASS'} (${passes} ok, ${failures} fail)`);
process.exit(failures ? 1 : 0);
