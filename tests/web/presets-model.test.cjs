'use strict';

/*
 * Единая модель пресетов: миграция двух старых форматов, фильтры и подпись.
 *
 *   node tests/web/presets-model.test.cjs
 */
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');

const root = path.join(__dirname, '..', '..');
const context = { console };
context.self = context;
vm.createContext(context);
vm.runInContext(fs.readFileSync(path.join(root, 'docs', 'app', 'presets-model.js'), 'utf8'), context, {
  filename: 'presets-model.js'
});
const P = context.DSA_PRESETS_MODEL;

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

check('модуль экспортирует API', () => {
  for (const name of ['normalizeStep', 'normalizePreset', 'normalizeMap', 'toStored', 'categories', 'filterPresets', 'signature', 'makeId']) {
    assert.equal(typeof P[name], 'function', name);
  }
  assert.equal(P.CATEGORY_CUSTOM, 'Мои пресеты');
});

check('старый формат steps мигрирует в raw с полями слоя по умолчанию', () => {
  const preset = P.normalizePreset({
    label: '  Старый  ',
    category: 'Печать',
    custom: true,
    steps: [['dither.ordered', { matrix: 4 }], ['color.tone', { contrast: 0.2 }]]
  }, { custom: true });
  assert.equal(preset.label, 'Старый');
  assert.equal(preset.category, 'Печать');
  assert.equal(preset.raw.length, 2);
  assert.equal(preset.raw[0].effect, 'dither.ordered');
  assert.deepEqual(JSON.parse(JSON.stringify(preset.steps[0])), ['dither.ordered', { matrix: 4 }]);
  assert.equal(preset.raw[0].opacity, 1);
  assert.equal(preset.raw[0].blend, 'normal');
  assert.equal(preset.raw[0].mask, null);
});

check('канон raw сохраняет непрозрачность, смешивание, маску и глобальную маску', () => {
  const preset = P.normalizePreset({
    label: 'Слои',
    raw: [{
      effect: 'retro.vhs',
      params: { jitter: 2 },
      enabled: false,
      opacity: 0.42,
      blend: 'screen',
      mask: { shape: 'rect', x: 0, y: 0, w: 1, h: 1 }
    }],
    global_mask: { shape: 'ellipse', x: 0.1, y: 0.1, w: 0.5, h: 0.5 }
  }, { custom: true });
  assert.equal(preset.category, P.CATEGORY_CUSTOM);
  assert.equal(preset.raw[0].enabled, false);
  assert.equal(preset.raw[0].opacity, 0.42);
  assert.equal(preset.raw[0].blend, 'screen');
  assert.equal(preset.raw[0].mask.shape, 'rect');
  assert.equal(preset.global_mask.shape, 'ellipse');
});

check('неизвестное смешивание приводится к normal, пустые пресеты отбрасываются', () => {
  const preset = P.normalizePreset({ label: 'X', raw: [{ effect: 'a.b', params: {}, blend: 'magic' }] });
  assert.equal(preset.raw[0].blend, 'normal');
  assert.equal(P.normalizePreset({ label: 'Пусто', steps: [] }), null);
  assert.equal(P.normalizePreset({ label: '', raw: [{ effect: 'a.b' }] }), null);
  assert.equal(P.normalizePreset(null), null);
});

check('normalizeMap мигрирует обе схемы и не теряет записи', () => {
  const result = P.normalizeMap({
    old: { label: 'Old', steps: [['color.grayscale', {}]] },
    newer: { label: 'New', raw: [{ effect: 'color.tone', params: { contrast: 0.1 } }], global_mask: null },
    broken: { label: 'Broken' },
    empty: null
  });
  assert.deepEqual(Object.keys(result.presets).sort(), ['newer', 'old']);
  assert.deepEqual(Array.from(result.migrated), ['old']);
  assert.deepEqual(Array.from(result.dropped).sort(), ['broken', 'empty']);
  assert.equal(result.presets.old.category, P.CATEGORY_CUSTOM);
});

check('toStored пишет канон и не теряет маски', () => {
  const stored = P.toStored({
    label: 'Пак',
    steps: [['dither.ordered', { matrix: 8 }]],
    global_mask: { shape: 'rect', x: 0, y: 0, w: 1, h: 1 }
  });
  assert.equal(stored.custom, true);
  assert.ok(Array.isArray(stored.raw));
  assert.equal(stored.raw.length, 1);
  assert.ok(stored.global_mask);
  assert.equal(stored.category, P.CATEGORY_CUSTOM);
});

check('категории: свои пресеты первыми, дубликатов нет', () => {
  const map = {
    a: P.normalizePreset({ label: 'A', category: 'Печать', steps: [['a.b', {}]] }),
    b: P.normalizePreset({ label: 'B', category: 'Retro', steps: [['a.b', {}]] }),
    c: P.normalizePreset({ label: 'C', steps: [['a.b', {}]] }, { custom: true })
  };
  assert.deepEqual(Array.from(P.categories(map)), ['Мои пресеты', 'Печать', 'Retro']);
});

check('фильтр: поиск по имени, категории и эффекту', () => {
  const map = {
    a: P.normalizePreset({ label: 'Газета', category: 'Печать', steps: [['halftone.am', {}]] }),
    b: P.normalizePreset({ label: 'VHS', category: 'Retro', steps: [['retro.vhs', {}]] }),
    c: P.normalizePreset({ label: 'Мой', steps: [['retro.vhs', { jitter: 1 }]] }, { custom: true })
  };
  assert.equal(P.filterPresets(map, { query: 'vhs' }).length, 2);
  assert.equal(P.filterPresets(map, { query: 'печать' }).length, 1);
  assert.equal(P.filterPresets(map, { query: 'retro vhs' }).length, 2);
  assert.equal(P.filterPresets(map, { category: 'Retro' }).length, 1);
  assert.equal(P.filterPresets(map).length, 3);
});

check('фильтр: избранное и лимит', () => {
  const map = {
    a: P.normalizePreset({ label: 'A', steps: [['a.b', {}]] }),
    b: P.normalizePreset({ label: 'B', steps: [['a.b', {}]] })
  };
  const favorites = new Set(['b']);
  assert.deepEqual(JSON.parse(JSON.stringify(P.filterPresets(map, { favorites }).map((item) => item.key))), ['a', 'b']);
  assert.deepEqual(JSON.parse(JSON.stringify(P.filterPresets(map, { favorites, favoritesOnly: true }).map((item) => item.key))), ['b']);
  assert.equal(P.filterPresets(map, { max: 1 }).length, 1);
});

check('подпись учитывает слои и нормализацию параметров', () => {
  const preset = { label: 'Sig', raw: [{ effect: 'a.b', params: { x: 1 }, opacity: 0.5, blend: 'screen' }] };
  const sig = P.signature(preset, (effect, params) => Object.assign({ y: 2 }, params));
  assert.equal(sig, JSON.stringify([['a.b', { y: 2, x: 1 }, true, 0.5, 'screen', null]]));
  assert.equal(P.signature({ raw: [] }), '');
});

check('подпись пресета совпадает с pipeline, где слои заполнены умолчаниями', () => {
  const preset = { label: 'Plain', raw: [{ effect: 'a.b', params: { x: 1 } }] };
  const pipeline = { label: 'Plain', raw: [{ effect: 'a.b', params: { x: 1 }, enabled: true, opacity: 1, blend: 'normal', mask: null }] };
  assert.equal(P.signature(preset), P.signature(pipeline));
});

check('makeId уникален в одну миллисекунду', () => {
  const ids = new Set(Array.from({ length: 20 }, () => P.makeId('Мой пресет')));
  assert.equal(ids.size, 20);
  assert.ok(Array.from(ids).every((id) => /^[a-zа-я0-9-]+$/.test(id)));
});

if (failures) {
  console.error(`\npresets-model tests: FAIL (${failures})`);
  process.exit(1);
}
console.log('\npresets-model tests: PASS');

