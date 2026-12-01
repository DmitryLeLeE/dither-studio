'use strict';

/*
 * Библиотека масок: несколько масок, привязка к шагам, миграция проектов.
 *
 *   node tests/web/masklib.test.cjs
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
const M = context.DSA_MASKS;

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

const rect = (x) => ({ shape: 'rect', x, y: 0.1, w: 0.4, h: 0.4, feather: 0, invert: false });

check('API на месте', () => {
  for (const name of ['geometryOf', 'createMask', 'assignToStep', 'stepsUsing', 'removeMask', 'syncFromStep', 'migrate', 'resolve', 'setGeometry', 'syncFromLibrary']) {
    assert.equal(typeof M[name], 'function', name);
  }
});

check('геометрия копируется без служебных полей', () => {
  const geometry = M.geometryOf({ id: 7, name: 'Маска 7', ...rect(0.2), лишнее: 1 });
  assert.deepEqual(Object.keys(geometry).sort(), ['feather', 'h', 'invert', 'shape', 'w', 'x', 'y']);
  assert.equal(geometry.x, 0.2);
});

check('новая маска получает id и имя', () => {
  const first = M.createMask([], rect(0.1));
  assert.equal(first.id, 1);
  assert.equal(first.name, 'Маска 1');
  const second = M.createMask([first], rect(0.2));
  assert.equal(second.id, 2);
  assert.equal(second.name, 'Маска 2');
});

check('имена не повторяются при удалении середины', () => {
  const masks = [];
  masks.push(M.createMask(masks, rect(0.1)));
  masks.push(M.createMask(masks, rect(0.2)));
  const trimmed = [masks[0]];
  const next = M.createMask(trimmed, rect(0.3));
  assert.equal(next.name, 'Маска 2', 'имя Маска 2 свободно после удаления');
  assert.equal(next.id, 2);
});

check('привязка маски к шагу ставит maskId и копию геометрии', () => {
  const mask = M.createMask([], rect(0.25));
  const step = { uid: 1, maskId: null, mask: null };
  M.assignToStep(step, mask);
  assert.equal(step.maskId, mask.id);
  assert.equal(step.mask.x, 0.25, 'копия, а не ссылка');
  assert.notEqual(step.mask, mask, 'копия не должна быть тем же объектом');
});

check('снятие маски очищает и maskId, и геометрию', () => {
  const mask = M.createMask([], rect(0.25));
  const step = { uid: 1 };
  M.assignToStep(step, mask);
  M.assignToStep(step, null);
  assert.equal(step.maskId, null);
  assert.equal(step.mask, null);
});

check('две маски у двух шагов не мешают друг другу', () => {
  const masks = [];
  masks.push(M.createMask(masks, rect(0.1)));
  masks.push(M.createMask(masks, rect(0.8)));
  const a = { uid: 1 };
  const b = { uid: 2 };
  M.assignToStep(a, masks[0]);
  M.assignToStep(b, masks[1]);
  assert.equal(a.mask.x, 0.1);
  assert.equal(b.mask.x, 0.8);
  assert.deepEqual(M.stepsUsing([a, b], masks[0].id).map((s) => s.uid), [1]);
  assert.deepEqual(M.stepsUsing([a, b], masks[1].id).map((s) => s.uid), [2]);
});

check('удаление маски снимает её со всех шагов', () => {
  const masks = [];
  masks.push(M.createMask(masks, rect(0.1)));
  masks.push(M.createMask(masks, rect(0.8)));
  const a = { uid: 1 };
  const b = { uid: 2 };
  M.assignToStep(a, masks[0]);
  M.assignToStep(b, masks[0]);
  const left = M.removeMask(masks, [a, b], masks[0].id);
  assert.equal(left.length, 1);
  assert.equal(a.maskId, null);
  assert.equal(b.mask, null);
});

check('правка шага обновляет библиотеку и соседние шаги', () => {
  const mask = M.createMask([], rect(0.1));
  const author = { uid: 1 };
  const other = { uid: 2 };
  M.assignToStep(author, mask);
  M.assignToStep(other, mask);
  author.mask = { ...author.mask, x: 0.55 };
  const updated = M.syncFromStep([mask], [author, other], author);
  assert.equal(updated, 1);
  assert.equal(mask.x, 0.55, 'библиотека приняла правку');
  assert.equal(other.mask.x, 0.55, 'соседний шаг получил новую геометрию');
});

check('правка шага без maskId не трогает библиотеку', () => {
  const mask = M.createMask([], rect(0.1));
  const step = { uid: 1, maskId: null, mask: rect(0.9) };
  const updated = M.syncFromStep([mask], [step], step);
  assert.equal(updated, 0);
  assert.equal(mask.x, 0.1);
});

check('миграция старого шага создаёт запись и ставит maskId', () => {
  const pipeline = [{ uid: 1, mask: rect(0.3) }, { uid: 2, mask: null }];
  const result = M.migrate(pipeline, []);
  assert.equal(result.masks.length, 1);
  assert.equal(result.assigned, 1);
  assert.equal(pipeline[0].maskId, result.masks[0].id);
});

check('миграция переиспользует одинаковые маски', () => {
  const pipeline = [{ uid: 1, mask: rect(0.3) }, { uid: 2, mask: rect(0.3) }];
  const result = M.migrate(pipeline, []);
  assert.equal(result.masks.length, 1, 'одна запись на две одинаковые маски');
  assert.equal(pipeline[0].maskId, pipeline[1].maskId);
});

check('миграция не дублирует уже привязанные шаги', () => {
  const masks = [M.createMask([], rect(0.3))];
  const step = { uid: 1, maskId: masks[0].id, mask: rect(0.3) };
  const result = M.migrate([step], masks);
  assert.equal(result.masks.length, 1);
  assert.equal(result.assigned, 0);
});

check('resolve отдаёт библиотечную маску', () => {
  const mask = M.createMask([], rect(0.42));
  const step = { uid: 1, maskId: mask.id, mask: rect(0.1) };
  assert.equal(M.resolve(step, [mask]).x, 0.42);
});

check('resolve отдаёт старую маску шага, если maskId нет', () => {
  const step = { uid: 1, maskId: null, mask: rect(0.7) };
  assert.equal(M.resolve(step, []).x, 0.7);
  assert.equal(M.resolve({ uid: 2 }, []), null);
});

check('isMask отсекает мусор', () => {
  assert.equal(M.isMask(rect(0.1)), true);
  assert.equal(M.isMask(null), false);
  assert.equal(M.isMask({ shape: 'blob' }), false);
  assert.equal(M.isMask({}), false);
});

check('combineMasks собирает объединённую маску из двух', () => {
  const masks = [];
  masks.push(M.createMask(masks, rect(0.1)));
  masks.push(M.createMask(masks, Object.assign(rect(0.5), { y: 0.5 })));
  const group = M.combineMasks(masks, [masks[0].id, masks[1].id]);
  assert.equal(group.shape, 'group');
  assert.equal(group.parts.length, 2);
  assert.equal(group.sourceIds.length, 2);
  assert.equal(group.sourceIds[0], masks[0].id);
  assert.equal(group.sourceIds[1], masks[1].id);
  assert.ok(group.name.startsWith('Объединённая'), group.name);
  assert.equal(group.x, 0.1);
  assert.equal(Math.round(group.w * 100) / 100, 0.8);
  assert.equal(M.isMask(group), true);
  assert.equal(M.isGroup(group), true);
});

check('combineMasks требует минимум две маски', () => {
  const masks = [M.createMask([], rect(0.1))];
  assert.throws(() => M.combineMasks(masks, [1]), /минимум две/);
});

check('combineMasks разворачивает вложенную группу в части', () => {
  const masks = [];
  masks.push(M.createMask(masks, rect(0.1)));
  masks.push(M.createMask(masks, rect(0.4)));
  masks.push(M.createMask(masks, rect(0.7)));
  const first = M.combineMasks(masks, [masks[0].id, masks[1].id]);
  masks.push(first);
  const second = M.combineMasks(masks, [first.id, masks[2].id]);
  assert.equal(second.parts.length, 3);
  assert.equal(M.partsOf(second).length, 3);
});

check('geometryOf копирует части и не тащит sourceIds', () => {
  const masks = [M.createMask([], rect(0.1)), M.createMask([], rect(0.6))];
  const group = M.combineMasks(masks, [1, 2]);
  const geometry = M.geometryOf(group);
  assert.equal(geometry.parts.length, 2);
  assert.equal(geometry.sourceIds, undefined);
  geometry.parts[0].x = 0.99;
  assert.notEqual(group.parts[0].x, 0.99, 'копия не должна менять оригинал');
});

check('refreshGroups пересобирает части после правки исходной маски', () => {
  const masks = [M.createMask([], rect(0.1)), M.createMask([], rect(0.6))];
  const group = M.combineMasks(masks, [1, 2]);
  masks.push(group);
  masks[0].x = 0.25;
  masks[0].w = 0.2;
  const result = M.refreshGroups(masks, 1);
  assert.equal(result.updated, 1);
  assert.equal(result.removed.length, 0);
  assert.equal(group.parts[0].x, 0.25);
});

check('refreshGroups убирает группу, если части не осталось', () => {
  const masks = [];
  masks.push(M.createMask(masks, rect(0.1)));
  masks.push(M.createMask(masks, rect(0.6)));
  const group = M.combineMasks(masks, [masks[0].id, masks[1].id]);
  masks.push(group);
  const kept = [group];
  const result = M.refreshGroups(kept, masks[0].id);
  // Массивы из vm-контекста не проходят deepStrictEqual по прототипу.
  assert.equal(result.removed.length, 1);
  assert.equal(result.removed[0], group.id);
});

check('assignToStep кладёт в шаг объединённую геометрию', () => {  const masks = [M.createMask([], rect(0.1)), M.createMask([], rect(0.6))];
  const group = M.combineMasks(masks, [1, 2]);
  const step = { uid: 1, mask: null, maskId: null };
  M.assignToStep(step, group);
  assert.equal(step.maskId, group.id);
  assert.equal(step.mask.shape, 'group');
  assert.equal(step.mask.parts.length, 2);
});

check('findGroupBySources находит тот же союз в любом порядке', () => {
  const masks = [];
  masks.push(M.createMask(masks, rect(0.1)));
  masks.push(M.createMask(masks, rect(0.6)));
  const group = M.combineMasks(masks, [masks[0].id, masks[1].id]);
  masks.push(group);
  const found = M.findGroupBySources(masks, [masks[1].id, masks[0].id]);
  assert.equal(found && found.id, group.id);
  assert.equal(M.findGroupBySources(masks, [masks[0].id]), null);
  assert.equal(M.findGroupBySources(masks, [masks[0].id, 999]), null);
});

check('removeSource убирает часть и пересчитывает рамку', () => {
  const masks = [];
  masks.push(M.createMask(masks, rect(0.1)));
  masks.push(M.createMask(masks, rect(0.6)));
  const group = M.combineMasks(masks, [masks[0].id, masks[1].id]);
  masks.push(group);
  const before = group.w;
  const result = M.removeSource(masks, group.id, masks[1].id);
  assert.equal(result.ok, true);
  assert.equal(result.removed, false);
  assert.equal(group.sourceIds.length, 1);
  assert.equal(group.parts.length, 1);
  assert.ok(group.w < before, 'рамка сузилась до оставшейся части');
});

check('removeSource сообщает, что союз опустел', () => {
  const masks = [];
  masks.push(M.createMask(masks, rect(0.1)));
  masks.push(M.createMask(masks, rect(0.6)));
  const group = M.combineMasks(masks, [masks[0].id, masks[1].id]);
  masks.push(group);
  M.removeSource(masks, group.id, masks[0].id);
  const last = M.removeSource(masks, group.id, masks[1].id);
  assert.equal(last.ok, true);
  assert.equal(last.removed, true);
});

check('removeSource игнорирует чужую маску', () => {
  const masks = [];
  masks.push(M.createMask(masks, rect(0.1)));
  masks.push(M.createMask(masks, rect(0.6)));
  const group = M.combineMasks(masks, [masks[0].id, masks[1].id]);
  masks.push(group);
  const result = M.removeSource(masks, group.id, 777);
  assert.equal(result.ok, false);
});

check('setGeometry меняет геометрию записи, сохраняя id и имя', () => {
  const mask = M.createMask([], Object.assign(rect(0.2), { shape: 'poly', points: [[0.1, 0.1], [0.5, 0.1], [0.5, 0.5]] }));
  const id = mask.id;
  const name = mask.name;
  M.setGeometry(mask, { shape: 'rect', x: 0.3, y: 0.3, w: 0.2, h: 0.2, feather: 0.2, invert: true });
  assert.equal(mask.id, id);
  assert.equal(mask.name, name);
  assert.equal(mask.shape, 'rect');
  assert.equal(mask.x, 0.3);
  assert.equal(mask.points, undefined, 'старые points убраны при смене формы');
  assert.equal(mask.feather, 0.2);
  assert.equal(mask.invert, true);
});

check('setGeometry не портит чужой объект', () => {
  assert.equal(M.setGeometry({}, rect(0.1)), null);
  assert.equal(M.setGeometry(null, rect(0.1)), null);
});

check('syncFromLibrary расходится по всем шагам с этой маской', () => {
  const masks = [];
  const mask = M.createMask(masks, rect(0.2));
  masks.push(mask);
  const pipeline = [
    { uid: 1, maskId: mask.id, mask: M.geometryOf(mask) },
    { uid: 2, maskId: mask.id, mask: M.geometryOf(mask) },
    { uid: 3, maskId: null, mask: null }
  ];
  M.setGeometry(mask, Object.assign(rect(0.55), { feather: 0.3 }));
  const updated = M.syncFromLibrary(masks, pipeline, mask.id);
  assert.equal(updated, 2);
  assert.equal(pipeline[0].mask.x, 0.55);
  assert.equal(pipeline[1].mask.feather, 0.3);
  assert.equal(pipeline[2].mask, null);
  assert.equal(M.syncFromLibrary(masks, pipeline, 999), 0);
});

check('правка библиотечной маски обновляет союз, собранный из неё', () => {
  const masks = [];
  masks.push(M.createMask(masks, rect(0.1)));
  masks.push(M.createMask(masks, rect(0.6)));
  const group = M.combineMasks(masks, [masks[0].id, masks[1].id]);
  masks.push(group);
  M.setGeometry(masks[0], rect(0.2));
  M.refreshGroups(masks, masks[0].id);
  assert.equal(group.parts[0].x, 0.2, 'часть союза получила новую геометрию');
});

console.log(`проверок пройдено: ${passes}`);
if (failures) {
  console.error(`masklib tests: ${failures} failure(s)`);
  process.exit(1);
}
console.log('masklib tests: PASS');
