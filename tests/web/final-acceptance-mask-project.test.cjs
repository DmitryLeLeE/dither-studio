'use strict';

/*
 * Финальная приёмка 2.6.0 — регрессия на чистых функциях:
 *   - выбор маски для правки (bound > active > first brush, без fallback у шага);
 *   - сериализация штрихов кистевой маски (капсулы, параметры, JSON round-trip);
 *   - математика ручек линейного и радиального градиента;
 *   - валидация импорта снимков (битый JSON, неизвестные эффекты, planRestore);
 *   - компоновка Showcase (5 шаблонов × 3 формата, подпись, блоки в кадре).
 *
 *   node tests/web/final-acceptance-mask-project.test.cjs
 */
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');

const root = path.join(__dirname, '..', '..');
const context = { console };
context.self = context;
vm.createContext(context);
['algorithms.js', 'masklib.js', 'mask-brush.js', 'snapshots.js', 'showcase.js'].forEach((name) => {
  vm.runInContext(fs.readFileSync(path.join(root, 'docs', 'app', name), 'utf8'), context, { filename: name });
});

const A = context.DSA;
const L = context.DSA_MASKS;
const B = context.DSA_MASK_BRUSH;
const S = context.DSA_SNAPSHOTS;
const SH = context.DSA_SHOWCASE;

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

/* Значения из vm-контекста несут чужой прототип Array/Object: сравниваем через
 * JSON-копию (тот же приём, что в snapshots.test.cjs). */
function plain(value) {
  return value === undefined ? undefined : JSON.parse(JSON.stringify(value));
}

function assertClose(actual, expected, message, tolerance) {
  const limit = tolerance == null ? 1e-9 : tolerance;
  assert.ok(Math.abs(actual - expected) <= limit, `${message}: ${actual} ≠ ${expected}`);
}

function fieldStats(mask, side = 64) {
  const field = A.maskAlphaField(mask, side, side);
  let max = 0;
  let sum = 0;
  for (let index = 0; index < field.length; index += 1) {
    if (field[index] > max) max = field[index];
    sum += field[index];
  }
  return { max, mean: sum / field.length };
}

/* ------------------------------------------------------------- выбор маски */

check('модель отдаёт pickMaskTarget и прежние функции', () => {
  assert.equal(typeof B.pickMaskTarget, 'function');
  ['segmentsFromPoints', 'gradientFromDrag', 'handlesOf', 'hitHandle', 'moveHandle'].forEach((key) => {
    assert.equal(typeof B[key], 'function', key);
  });
});

check('pickMaskTarget: маска шага важнее активной и первой кистевой', () => {
  const masks = [
    { id: 1, shape: 'brush' },
    { id: 2, shape: 'ellipse' },
    { id: 5, shape: 'linear' }
  ];
  assert.equal(B.pickMaskTarget(masks, { boundId: 2, activeId: 5 }).id, 2);
  assert.equal(B.pickMaskTarget(masks, { boundId: null, activeId: 5 }).id, 5);
  assert.equal(B.pickMaskTarget(masks, { boundId: null, activeId: null }).id, 1);
  assert.equal(B.pickMaskTarget(masks, { boundId: '2', activeId: 5 }).id, 2, 'id из DOM приходит строкой');
});

check('pickMaskTarget: у шага без маски чужую не подхватывает (fallback:false)', () => {
  const masks = [{ id: 1, shape: 'brush' }, { id: 2, shape: 'rect' }];
  assert.equal(B.pickMaskTarget(masks, { boundId: null, activeId: null, fallback: false }), null);
  assert.equal(B.pickMaskTarget(masks, { boundId: 2, fallback: false }).id, 2);
  assert.equal(B.pickMaskTarget([], { boundId: 1, activeId: 2 }), null);
  assert.equal(B.pickMaskTarget(null, { boundId: 1 }), null);
});

check('pickMaskTarget: битые записи библиотеки не ломают выбор', () => {
  const masks = [null, undefined, 'мусор', { id: 3, shape: 'brush' }];
  assert.equal(B.pickMaskTarget(masks, {}).id, 3);
});

/* -------------------------------------------------------- штрихи и капсулы */

function wave(points, options) {
  const list = [];
  for (let index = 0; index < points; index += 1) {
    list.push({ x: index / (points - 1), y: 0.5 + Math.sin(index / 3) * 0.05, pressure: null });
  }
  return B.segmentsFromPoints(list, options || {});
}

check('капсулы одного мазка идут непрерывной цепочкой', () => {
  const strokes = wave(40, { radius: 0.03, spacing: 0.6, hardness: 0.8, opacity: 1, flow: 1 });
  assert.ok(strokes.length > 4, `капсул: ${strokes.length}`);
  for (let index = 1; index < strokes.length; index += 1) {
    const previous = strokes[index - 1];
    const current = strokes[index];
    const gap = Math.hypot(current.x0 - previous.x1, current.y0 - previous.y1);
    assert.ok(gap < 1e-6, `разрыв между капсулами ${index - 1} и ${index}: ${gap}`);
  }
});

check('параметры кисти попадают в каждую капсулу и округлены', () => {
  const strokes = wave(20, { radius: 0.031, spacing: 0.7, hardness: 0.37, opacity: 0.42, flow: 0.63, erase: true });
  assert.ok(strokes.length > 0);
  strokes.forEach((stroke) => {
    assert.equal(stroke.hardness, 0.37);
    assert.equal(stroke.opacity, 0.42);
    assert.equal(stroke.flow, 0.63);
    assert.equal(stroke.erase, true);
    assert.equal(stroke.r, 0.031);
    assert.equal(String(stroke.r).split('.')[1].length <= 5, true, 'радиус округлён до 5 знаков');
  });
});

check('штрихи переживают JSON round-trip без потерь', () => {
  const strokes = wave(24, { radius: 0.02, spacing: 0.5, hardness: 0.6, opacity: 0.8, flow: 0.9 });
  const back = JSON.parse(JSON.stringify(strokes));
  assert.deepEqual(plain(back), plain(strokes));
  const total = back.reduce((sum, stroke) => sum + Object.keys(stroke).length, 0);
  assert.equal(total, strokes.length * 9, 'у капсулы 9 полей: x0,y0,x1,y1,r,hardness,opacity,flow,erase');
});

check('geometryOf сохраняет штрихи новой формы в записи библиотеки', () => {
  const mask = L.createMask([], { shape: 'brush', x: 0, y: 0, w: 1, h: 1, feather: 0 });
  const strokes = wave(12, { radius: 0.02 });
  L.setGeometry(mask, { shape: 'brush', x: 0, y: 0, w: 1, h: 1, feather: 0, invert: false, strokes });
  assert.equal(mask.shape, 'brush');
  assert.equal(mask.strokes.length, strokes.length);
  assert.deepEqual(plain(L.geometryOf(mask).strokes), plain(strokes), 'копия штрихов равна исходным');
  assert.notEqual(L.geometryOf(mask).strokes, mask.strokes, 'копия не ссылается на живой массив');
  const step = { maskId: null, mask: null };
  L.assignToStep(step, mask);
  assert.equal(step.maskId, mask.id);
  assert.deepEqual(plain(step.mask.strokes), plain(strokes));
});

check('ластик в движке стирает альфу, а не источник', () => {
  const base = { x0: 0.2, y0: 0.5, x1: 0.8, y1: 0.5, r: 0.2, hardness: 1, opacity: 1, flow: 1 };
  const painted = fieldStats({ shape: 'brush', invert: false, strokes: [base] }).mean;
  const erased = fieldStats({ shape: 'brush', invert: false, strokes: [base, Object.assign({}, base, { erase: true })] }).mean;
  assert.ok(painted > 0.05 && erased < 0.001, `mean ${painted} → ${erased}`);
});

check('инверсия штрихов переворачивает поле альфы', () => {
  const stroke = { x0: 0.3, y0: 0.3, x1: 0.6, y1: 0.3, r: 0.2, hardness: 1 };
  const normal = fieldStats({ shape: 'brush', invert: false, strokes: [stroke] }).mean;
  const inverted = fieldStats({ shape: 'brush', invert: true, strokes: [stroke] }).mean;
  assertClose(inverted, 1 - normal, 'инверсия поля', 1e-6);
});

/* ------------------------------------------------------- ручки градиентов */

check('линейный градиент: геометрия, ручки и попадание', () => {
  const geometry = B.gradientFromDrag('linear', { x: 0.1, y: 0.2 }, { x: 0.9, y: 0.8 }, { feather: 0.3 });
  assert.equal(geometry.shape, 'linear');
  assert.equal(geometry.x1, 0.1);
  assert.equal(geometry.y2, 0.8);
  const handles = B.handlesOf(geometry);
  assert.deepEqual(plain(handles.map((handle) => handle.id)), ['start', 'end']);
  assert.equal(B.hitHandle(geometry, { x: 0.11, y: 0.21 }, 0.03), 'start');
  assert.equal(B.hitHandle(geometry, { x: 0.5, y: 0.5 }, 0.03), null);
});

check('moveHandle двигает ручку и не меняет исходную геометрию', () => {
  const geometry = B.gradientFromDrag('linear', { x: 0, y: 0 }, { x: 1, y: 0 });
  const moved = B.moveHandle(geometry, 'end', { x: 0.42, y: 0.73 });
  assert.equal(moved.x2, 0.42);
  assert.equal(moved.y2, 0.73);
  assert.equal(geometry.x2, 1, 'исходная геометрия не меняется');
  assert.equal(moved.shape, 'linear');
  const clamped = B.moveHandle(geometry, 'start', { x: -3, y: 4 });
  assert.equal(clamped.x1, 0);
  assert.equal(clamped.y1, 1);
});

check('радиальный градиент: центр и радиусы от протяжки', () => {
  const geometry = B.gradientFromDrag('radial', { x: 0.5, y: 0.5 }, { x: 0.8, y: 0.6 });
  assert.equal(geometry.shape, 'radial');
  assertClose(geometry.rx, 0.3, 'rx');
  assertClose(geometry.ry, 0.1, 'ry');
  const handles = B.handlesOf(geometry);
  assert.deepEqual(plain(handles.map((handle) => handle.id)), ['center', 'rx', 'ry']);
  assertClose(handles[1].x, 0.8, 'ручка rx стоит на радиусе');
  assertClose(handles[2].y, 0.6, 'ручка ry стоит на радиусе');
});

check('ручки радиуса меняют только свой радиус', () => {
  const geometry = B.gradientFromDrag('radial', { x: 0.5, y: 0.5 }, { x: 0.7, y: 0.7 });
  const wide = B.moveHandle(geometry, 'rx', { x: 0.95, y: 0.5 });
  assertClose(wide.rx, 0.45, 'rx');
  assertClose(wide.ry, geometry.ry, 'ry не тронут');
  assert.equal(wide.x, 0.5, 'центр не тронут');
  const tall = B.moveHandle(geometry, 'ry', { x: 0.5, y: 0.2 });
  assertClose(tall.ry, 0.3, 'ry');
  assert.equal(tall.x, 0.5);
  assert.equal(tall.y, 0.5);
});

check('ручки радиального градиента зажаты в кадр', () => {
  const geometry = { shape: 'radial', x: 0.9, y: 0.9, rx: 0.5, ry: 0.5, feather: 0.2 };
  const handles = B.handlesOf(geometry);
  handles.forEach((handle) => {
    assert.ok(handle.x >= 0 && handle.x <= 1, `x=${handle.x}`);
    assert.ok(handle.y >= 0 && handle.y <= 1, `y=${handle.y}`);
  });
  const moved = B.moveHandle(geometry, 'rx', { x: 9, y: 9 });
  assert.equal(moved.rx, 0.1, 'радиус зажат остатком кадра');
});

check('перенос ручки меняет поле альфы', () => {
  const geometry = B.gradientFromDrag('linear', { x: 0, y: 0.5 }, { x: 1, y: 0.5 });
  const before = fieldStats(geometry).mean;
  const after = fieldStats(B.moveHandle(geometry, 'end', { x: 0.5, y: 0.5 })).mean;
  assert.ok(Math.abs(after - before) > 0.02, `mean ${before} → ${after}`);
});

check('radial и linear отдают поле альфы 0..1 без NaN', () => {
  [B.gradientFromDrag('linear', { x: 0, y: 0 }, { x: 1, y: 1 }),
    B.gradientFromDrag('radial', { x: 0.5, y: 0.5 }, { x: 0.9, y: 0.7 })].forEach((geometry) => {
    const field = A.maskAlphaField(geometry, 32, 32);
    assert.equal(field.length, 1024);
    for (let index = 0; index < field.length; index += 1) {
      assert.ok(Number.isFinite(field[index]) && field[index] >= 0 && field[index] <= 1, `пиксель ${index}: ${field[index]}`);
    }
  });
});

/* ------------------------------------------------- импорт снимков (валидация) */

const KNOWN = (effect) => ['retro.vhs', 'retro.chromatic', 'color.grayscale'].includes(effect);

function store(snapshots) {
  return JSON.stringify({ version: 1, savedAt: 1, snapshots });
}

const SAMPLE = {
  id: 'snap-a',
  name: 'Снимок A',
  at: 1730000000000,
  pipeline: [
    { effect: 'retro.vhs', params: { amount: 0.4 }, opacity: 0.42, blend: 'multiply' },
    { effect: 'color.grayscale', params: {}, opacity: 1, blend: 'normal' }
  ],
  masks: [{ id: 1, name: 'Маска 1', shape: 'brush', strokes: [{ x0: 0.1, y0: 0.2, x1: 0.3, y1: 0.2, r: 0.02 }] }],
  global: { enabled: false, mask: null }
};

check('parseStore: битый JSON не бросает и не отдаёт снимков', () => {
  const parsed = S.parseStore('{"version": 1, "snapshots": [ {"name": "x"');
  assert.equal(parsed.ok, false);
  assert.equal(parsed.snapshots.length, 0);
  assert.match(parsed.error, /битый JSON/);
});

check('parseStore: пустая строка, null и мусор отбрасываются', () => {
  [null, '', 'null', '42', '"строка"'].forEach((value) => {
    const parsed = S.parseStore(value);
    assert.equal(parsed.ok, false, `значение ${String(value)}`);
    assert.equal(parsed.snapshots.length, 0);
  });
});

check('parseStore: конверт, голый массив и round-trip toStore', () => {
  const fromEnvelope = S.parseStore(store([SAMPLE]));
  assert.equal(fromEnvelope.ok, true);
  assert.equal(fromEnvelope.snapshots.length, 1);
  assert.equal(fromEnvelope.snapshots[0].name, 'Снимок A');
  const bare = S.parseStore(JSON.stringify([SAMPLE]));
  assert.equal(bare.snapshots.length, 1);
  const again = S.parseStore(S.toStore(S.normalizeSnapshot(SAMPLE) && [S.normalizeSnapshot(SAMPLE)]));
  assert.equal(again.snapshots.length, 1);
  assert.deepEqual(plain(again.snapshots[0].masks), plain(fromEnvelope.snapshots[0].masks));
  assert.deepEqual(S.fromStore(store([SAMPLE])).length, 1);
});

check('parseStore: неизвестные эффекты отбрасываются и перечисляются', () => {
  const payload = store([Object.assign({}, SAMPLE, {
    pipeline: [
      { effect: 'x.unknown.future', params: { a: 1 } },
      { effect: 'retro.vhs', params: { amount: 0.2 } }
    ]
  })]);
  const parsed = S.parseStore(payload, { known: KNOWN });
  assert.equal(parsed.ok, true);
  assert.deepEqual(plain(parsed.dropped), ['x.unknown.future']);
  assert.deepEqual(plain(parsed.snapshots[0].pipeline.map((step) => step.effect)), ['retro.vhs']);
});

check('parseStore без списка известных эффектов ведёт себя как раньше', () => {
  const payload = store([Object.assign({}, SAMPLE, {
    pipeline: [{ effect: 'x.unknown.future', params: {} }]
  })]);
  const parsed = S.parseStore(payload);
  assert.deepEqual(plain(parsed.dropped), []);
  assert.equal(parsed.snapshots[0].pipeline.length, 1, 'без known фильтра нет');
});

check('parseStore: known принимает Set и объект реестра', () => {
  const payload = store([Object.assign({}, SAMPLE, { pipeline: [{ effect: 'retro.vhs' }, { effect: 'x.unknown' }] })]);
  assert.deepEqual(plain(S.parseStore(payload, { known: new Set(['retro.vhs']) }).dropped), ['x.unknown']);
  assert.deepEqual(plain(S.parseStore(payload, { known: { 'retro.vhs': {} } }).dropped), ['x.unknown']);
  assert.deepEqual(plain(S.parseStore(payload, { known: ['retro.vhs'] }).dropped), ['x.unknown']);
});

check('planRestore: неизвестный эффект не попадает в стек', () => {
  const snapshot = S.normalizeSnapshot(Object.assign({}, SAMPLE, {
    pipeline: [
      { effect: 'x.unknown.future', params: {} },
      { effect: 'retro.vhs', params: { amount: 0.3 }, opacity: 0.5, blend: 'screen' }
    ]
  }));
  const plan = S.planRestore(snapshot, { known: KNOWN });
  assert.deepEqual(plain(plan.pipeline.map((step) => step.effect)), ['retro.vhs']);
  assert.equal(plan.pipeline[0].opacity, 0.5);
  assert.equal(plan.pipeline[0].blend, 'screen');
});

check('planRestore: порядок шагов, opacity/blend и маски сохраняются', () => {
  const snapshot = S.normalizeSnapshot(SAMPLE);
  const plan = S.planRestore(snapshot, { masks: L, known: KNOWN });
  assert.deepEqual(plain(plan.pipeline.map((step) => step.effect)), ['retro.vhs', 'color.grayscale']);
  assert.equal(plan.pipeline[0].opacity, 0.42);
  assert.equal(plan.pipeline[0].blend, 'multiply');
  assert.equal(plan.pipeline[0].params.amount, 0.4);
  assert.equal(plan.masks.length, 1);
  assert.equal(plan.masks[0].shape, 'brush');
  assert.equal(plan.masks[0].strokes.length, 1);
  assert.deepEqual(plain(plan.masks[0].strokes), plain(SAMPLE.masks[0].strokes));
  assert.equal(plan.global.enabled, false);
});

check('planRestore: чужая маска в шаге поднимается в библиотеку', () => {
  const snapshot = S.normalizeSnapshot({
    name: 'старый снимок',
    pipeline: [{ effect: 'retro.vhs', mask: { shape: 'ellipse', x: 0.2, y: 0.2, w: 0.3, h: 0.3, feather: 0.1 }, maskId: null }],
    masks: []
  });
  const plan = S.planRestore(snapshot, { masks: L, known: KNOWN });
  assert.equal(plan.masks.length, 1);
  assert.equal(plan.pipeline[0].maskId, plan.masks[0].id, 'шаг получает ссылку на запись библиотеки');
});

check('diff и подпись: маски и параметры считаются изменёнными', () => {
  const before = S.normalizeSnapshot(SAMPLE);
  const after = S.normalizeSnapshot(Object.assign({}, SAMPLE, {
    pipeline: [
      Object.assign({}, SAMPLE.pipeline[0], { opacity: 1, blend: 'normal' }),
      SAMPLE.pipeline[1],
      { effect: 'retro.chromatic', params: {} }
    ],
    masks: []
  }));
  const result = S.diff(before, after);
  assert.equal(result.stepsAdded.length, 1);
  assert.equal(result.masksChanged, true);
  assert.equal(result.paramsChanged, 1);
  assert.match(S.describeDiff(result, (effect) => effect), /Маски: изменены/);
});

/* ----------------------------------------------------- компоновка Showcase */

function layoutAll() {
  const out = [];
  SH.TEMPLATES.forEach((template) => {
    SH.SIZES.forEach((size) => {
      out.push(SH.layout(template.id, {
        size: size.id,
        title: 'Кириллица / Latin 2.6',
        description: 'Проверка компоновки карточки',
        effects: ['VHS', 'Скан-линии', 'Зерно'],
        palette: ['#1F1519', '#A62B58', '#DCD1D6'],
        signature: false,
        aspect: 1.5
      }));
    });
  });
  return out;
}

check('Showcase: 5 шаблонов × 3 формата дают нужные размеры', () => {
  const plans = layoutAll();
  assert.equal(plans.length, 15);
  plans.forEach((plan) => {
    const size = SH.SIZES.find((item) => item.width === plan.width && item.height === plan.height);
    assert.ok(size, `размер ${plan.width}×${plan.height} не из реестра`);
    assert.equal(plan.template, plan.template);
  });
  const ids = new Set(plans.map((plan) => plan.template));
  assert.equal(ids.size, 5);
});

check('Showcase: все блоки внутри кадра', () => {
  layoutAll().forEach((plan) => {
    plan.blocks.forEach((block) => {
      assert.ok(block.x >= 0 && block.y >= 0, `${plan.template}: x=${block.x}, y=${block.y}`);
      assert.ok(block.x + block.w <= plan.width + 1, `${plan.template}: блок шире кадра (${block.x}+${block.w})`);
      assert.ok(block.y + block.h <= plan.height + 1, `${plan.template}: блок выше кадра (${block.y}+${block.h})`);
      assert.ok(block.w > 0 && block.h > 0, `${plan.template}: пустой блок`);
    });
  });
});

check('Showcase: в каждом шаблоне есть заголовок и изображение', () => {
  layoutAll().forEach((plan) => {
    const blocks = plan.blocks;
    assert.ok(blocks.some((block) => block.kind === 'text' && (block.textKey === 'title' || block.text)), `${plan.template}: нет текста`);
    assert.ok(blocks.some((block) => block.kind === 'image'), `${plan.template}: нет изображения`);
  });
});

check('Showcase: подпись по умолчанию выключена, с флагом добавляется одна', () => {
  SH.TEMPLATES.forEach((template) => {
    const off = SH.layout(template.id, { size: 'wide', title: 'Тест', signature: false });
    assert.equal(off.text.signature, false);
    assert.equal(off.blocks.filter((block) => block.textKey === 'signature').length, 0, `${template.id}: подпись без флага`);
    const on = SH.layout(template.id, { size: 'wide', title: 'Тест', signature: true });
    const signed = on.blocks.filter((block) => block.textKey === 'signature');
    assert.equal(signed.length, 1, `${template.id}: подпись не добавлена`);
    assert.equal(signed[0].text, 'Dither Studio');
    assert.ok(signed[0].x + signed[0].w <= on.width + 1, `${template.id}: подпись вышла за кадр`);
    assert.ok(signed[0].y + signed[0].h <= on.height + 1, `${template.id}: подпись вышла за низ`);
  });
});

check('Showcase: палитра даёт 5 цветовых блоков, pipeline — список эффектов', () => {
  const palette = SH.layout('palette', { size: 'wide', title: 'Палитра', palette: ['#1F1519', '#A62B58'] });
  assert.equal(palette.blocks.filter((block) => block.kind === 'swatch').length, 5, 'палитра добивается до 5 цветов');
  const pipeline = SH.layout('pipeline', { size: 'hd', title: 'Стек', effects: ['VHS', 'Скан-линии'] });
  const numbered = pipeline.blocks.filter((block) => block.font === SH.MONO || block.text === '01' || block.text === '02');
  assert.ok(numbered.length >= 2, 'нумерация эффектов нарисована');
  assert.equal(pipeline.text.effects.length, 2);
});

check('Showcase: неизвестный шаблон и пустые опции дают безопасный макет', () => {
  const plan = SH.layout('нет такого', {});
  assert.equal(plan.template, 'before_after');
  assert.ok(plan.blocks.length > 0);
  assert.equal(plan.text.title, 'Без названия');
  const empty = SH.layout('poster', { size: 'нет', title: '', description: '' });
  assert.equal(empty.width, SH.SIZES[0].width);
  assert.ok(empty.blocks.some((block) => block.kind === 'image'));
});

check('Showcase: 4K-пропорции и портрет не ломают сетку', () => {
  [3840 / 2160, 600 / 900, 64 / 48, 1600 / 400].forEach((aspect) => {
    SH.TEMPLATES.forEach((template) => {
      const plan = SH.layout(template.id, { size: template.id === 'poster' ? 'portrait' : 'wide', title: 'Тест', aspect, effects: ['A'] });
      plan.blocks.forEach((block) => {
        assert.ok(Number.isFinite(block.x) && Number.isFinite(block.y), `${template.id}: NaN в геометрии`);
        assert.ok(block.x + block.w <= plan.width + 1 && block.y + block.h <= plan.height + 1, `${template.id}: блок за кадром`);
      });
    });
  });
});

check('Showcase: compose без canvas возвращает null, а не падает', () => {
  assert.equal(SH.compose(null, SH.layout('grid', {}), [], {}), null);
  assert.equal(SH.compose({}, null, [], {}), null);
});

console.log(`\nfinal-acceptance tests: ${failures ? 'FAIL' : 'PASS'} (${passes} ok, ${failures} fail)`);
process.exit(failures ? 1 : 0);
