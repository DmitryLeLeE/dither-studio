'use strict';

/*
 * Command Palette: реестр команд, нечёткий поиск, недавние и сборка списка.
 * Модель без DOM: app.js не подключается, вместо него — минимальный DSAPP, а
 * реестр эффектов берётся настоящий из algorithms.js.
 *
 *   node tests/web/cmd-palette.test.cjs
 */
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');

const root = path.join(__dirname, '..', '..');
const appDir = path.join(root, 'docs', 'app');

function makeContext(patch) {
  const context = Object.assign({ console }, patch || {});
  context.self = context;
  vm.createContext(context);
  return context;
}

function load(context, file) {
  vm.runInContext(fs.readFileSync(path.join(appDir, file), 'utf8'), context, { filename: file });
}

/* --------------------------------------------------- стенд с настоящим реестром */
const presets = {};
for (let i = 0; i < 53; i += 1) {
  presets['preset_' + i] = { label: 'Пресет ' + (i + 1), category: 'Дизеринг', raw: [] };
}

const main = makeContext();
load(main, 'algorithms.js');
main.DSAPP = {
  state: {
    sourceCanvas: { width: 640, height: 480 },
    sourceWidth: 640,
    sourceHeight: 480,
    pipeline: [],
    masks: [],
    activeMaskId: null,
    page: 'library',
    history: [{}, {}],
    historyIndex: 1
  },
  allPresets: () => presets,
  makeStep: (effect, params) => ({ uid: 'step-' + effect, effect, params: params || {} }),
  pushHistory() {},
  refreshAfterPipeline() {},
  scheduleRender() {},
  updateActions() {},
  applyPreset() {},
  setPage() {},
  saveProject() { return true; },
  openSample() { return true; },
  restoreHistory() {},
  resetZoom() {},
  applyZoom() {},
  announce() {}
};
main.DSA_LOOKLAB = { open() {} };
main.DSA_PALETTE_LAB = { open() {} };
main.DSSTUDIO = { launch() {}, registerModule() {} };
/* DSA_PRESET_BROWSER, DSA_MASK_STUDIO, DSA_SNAPSHOTS, DSPRO намеренно нет. */
load(main, 'cmd-palette.js');
const P = main.DSA_CMDPAL;

/* Изолированный стенд: только палитра, ни одного модуля приложения. */
const solo = makeContext();
load(solo, 'cmd-palette.js');
const P0 = solo.DSA_CMDPAL;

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

function baseCtx(patch) {
  return Object.assign({
    hasDocument: true,
    hasUndo: false,
    hasRedo: false,
    hasPipeline: false,
    page: 'library',
    hasMask: false,
    recent: []
  }, patch || {});
}

function ids(rows) {
  return Array.from(rows, (row) => String(row.command.id));
}

function find(rows, id) {
  return rows.find((row) => row.command.id === id);
}

/* Фейковое хранилище вместо localStorage. */
function store() {
  const map = new Map();
  return {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => { map.set(key, String(value)); },
    removeItem: (key) => { map.delete(key); },
    dump: () => Object.fromEntries(map)
  };
}

/* --------------------------------------------------------------- проверки */
check('модель экспортируется без DOM', () => {
  ['buildCommands', 'filterCommands', 'matchCommand', 'contextFromApp', 'readRecent', 'pushRecent'].forEach((name) => {
    assert.equal(typeof P[name], 'function', `нет ${name}`);
  });
  assert.equal(P.RECENT_KEY, 'ds.cmd.recent');
  assert.equal(P.MAX_RECENT, 8);
  assert.ok(P.MAX_RESULTS >= 8);
  assert.equal(typeof P0.buildCommands, 'function', 'в изолированном стенде модели нет');
});

check('buildCommands собирает больше 50 команд', () => {
  const commands = P.buildCommands(baseCtx());
  assert.ok(commands.length > 50, `всего команд: ${commands.length}`);
  const effects = commands.filter((command) => command.category === 'Эффекты');
  assert.equal(effects.length, main.DSA.effectIds.length, 'эффекты не все');
  const presetCommands = commands.filter((command) => command.category === 'Пресеты');
  assert.equal(presetCommands.length, 53, 'пресеты не все');
  const unique = new Set(commands.map((command) => command.id));
  assert.equal(unique.size, commands.length, 'id команд повторяются');
  commands.forEach((command) => {
    assert.ok(command.id && command.title, `команда без id/title: ${JSON.stringify(command.id)}`);
    assert.equal(typeof command.run, 'function', `у ${command.id} нет run`);
  });
});

check('команды подключаются к настоящим id приложения', () => {
  const commands = P.buildCommands(baseCtx());
  const idSet = new Set(commands.map((command) => command.id));
  [
    'effect:dither.error_diffusion',
    'preset:preset_0',
    'doc.undo',
    'doc.redo',
    'doc.save',
    'doc.open',
    'doc.export',
    'doc.sample',
    'view.fit',
    'view.zoom100',
    'view.inspector',
    'view.compare',
    'page.params',
    'page.library',
    'page.pipeline',
    'page.mask',
    'module:look-lab',
    'module:palette-lab',
    'module:studio',
    'settings.lang',
    'settings.help'
  ].forEach((id) => assert.ok(idSet.has(id), `нет команды ${id}`));
});

check('эффекты добавляются шагом через pipeline', () => {
  const ctx = baseCtx();
  const command = P.buildCommands(ctx).find((item) => item.id === 'effect:dither.ordered');
  const APP = main.DSAPP;
  APP.state.pipeline = [];
  command.run();
  assert.equal(APP.state.pipeline.length, 1);
  assert.equal(APP.state.pipeline[0].effect, 'dither.ordered');
  assert.equal(APP.state.selected, APP.state.pipeline[0].uid);
});

check('эффекты без документа недоступны с причиной', () => {
  const ctx = baseCtx({ hasDocument: false });
  const rows = P.filterCommands(P.buildCommands(ctx), 'порог', ctx);
  const effect = find(rows, 'effect:dither.threshold');
  assert.ok(effect, 'эффект не найден');
  assert.equal(effect.enabled, false);
  assert.equal(effect.reason, 'Нет изображения');
  assert.equal(rows[rows.length - 1].enabled, false, 'недоступные должны быть в конце');
});

check('нечёткий поиск «look» ставит Look Lab первым', () => {
  const ctx = baseCtx();
  const rows = P.filterCommands(P.buildCommands(ctx), 'look', ctx);
  assert.ok(rows.length > 0);
  assert.equal(rows[0].command.id, 'module:look-lab', `первым оказался ${rows[0].command.id}`);
  assert.equal(rows[0].matched, 'title');
});

check('синоним «палитра» ведёт в Palette Lab, а не в эффект', () => {
  const ctx = baseCtx();
  const commands = P.buildCommands(ctx);
  assert.ok(commands.some((command) => command.id === 'effect:color.palette'), 'эффект «Палитра» должен существовать');
  const rows = P.filterCommands(commands, 'палитра', ctx);
  assert.equal(rows[0].command.id, 'module:palette-lab', `первым оказался ${rows[0].command.id}`);
  const effect = find(rows, 'effect:color.palette');
  assert.ok(effect, 'эффект «Палитра» не найден вовсе');
  assert.ok(ids(rows).indexOf('module:palette-lab') < ids(rows).indexOf('effect:color.palette'));
});

check('слабые совпадения по буквам не засоряют выдачу', () => {
  const ctx = baseCtx();
  const rows = P.filterCommands(P.buildCommands(ctx), 'палитра', ctx);
  assert.equal(find(rows, 'view.inspector'), undefined, ids(rows).join(','));
});

check('регистр и Ё не важны', () => {
  const ctx = baseCtx();
  const rows = P.filterCommands(P.buildCommands(ctx), 'ПЛЁНКА', ctx);
  assert.ok(rows.some((row) => row.command.id === 'effect:retro.film'), ids(rows).join(','));
  assert.equal(rows[0].command.id, 'effect:retro.film');
});

check('пустой запрос: сначала недавние, затем подборка', () => {
  const fake = store();
  P.pushRecent(fake, 'module:look-lab');
  P.pushRecent(fake, 'doc.save');
  assert.deepEqual(Array.from(P.readRecent(fake)), ['doc.save', 'module:look-lab']);
  const ctx = baseCtx({ recent: Array.from(P.readRecent(fake)) });
  const rows = P.filterCommands(P.buildCommands(ctx), '', ctx);
  assert.equal(rows[0].command.id, 'doc.save');
  assert.equal(rows[0].matched, 'recent');
  assert.equal(rows[1].command.id, 'module:look-lab');
  assert.equal(rows[2].matched, 'popular', 'после недавних идёт подборка');
  assert.equal(rows[0].command.category, 'Документ');
});

check('недавние ограничены восемью и без повторов', () => {
  const fake = store();
  for (let i = 0; i < 12; i += 1) P.pushRecent(fake, 'cmd' + i);
  P.pushRecent(fake, 'cmd11');
  const list = P.readRecent(fake);
  assert.equal(list.length, 8);
  assert.equal(list[0], 'cmd11');
  assert.equal(new Set(list).size, 8);
});

check('недоступная команда остаётся в выдаче с причиной', () => {
  const ctx = baseCtx({ hasUndo: false, hasRedo: false });
  const rows = P.filterCommands(P.buildCommands(ctx), 'отменить', ctx);
  assert.ok(rows.length > 0, 'команда «Отменить» исчезла');
  const undo = find(rows, 'doc.undo');
  assert.ok(undo);
  assert.equal(undo.enabled, false);
  assert.equal(undo.reason, 'Нечего отменять');
});

check('доступная команда идёт раньше недоступной с тем же запросом', () => {
  const ctx = baseCtx({ hasDocument: false });
  const commands = P.buildCommands(ctx);
  const rows = P.filterCommands(commands, 'сохранить', ctx);
  const enabledAt = rows.findIndex((row) => row.enabled);
  const disabledAt = rows.findIndex((row) => !row.enabled);
  assert.ok(disabledAt >= 0, 'недоступная команда не найдена');
  assert.ok(enabledAt >= 0 && disabledAt > enabledAt, 'порядок доступных и недоступных нарушен');
});

check('пустой запрос без совпадений и поиск мусора', () => {
  const ctx = baseCtx();
  const rows = P.filterCommands(P.buildCommands(ctx), 'ъъъъъъ', ctx);
  assert.equal(rows.length, 0, ids(rows).join(','));
});

check('сортировка стабильна и повторяема', () => {
  const ctx = baseCtx();
  const commands = P.buildCommands(ctx);
  const first = ids(P.filterCommands(commands, 'растр', ctx));
  const second = ids(P.filterCommands(commands, 'растр', ctx));
  assert.deepEqual(first, second);
  assert.ok(first.length > 1);
});

check('равные баллы разрешаются по названию, затем по id', () => {
  const rows = P.filterCommands([
    { id: 'b', title: 'Бета', category: 'Вид', run() {} },
    { id: 'a', title: 'Альфа', category: 'Вид', run() {} },
    { id: 'c', title: 'Альфа', category: 'Вид', run() {} }
  ], '', { recent: [] });
  assert.deepEqual(Array.from(rows, (row) => row.command.id), ['a', 'c', 'b']);
});

check('выдача ограничена', () => {
  const ctx = baseCtx();
  const rows = P.filterCommands(P.buildCommands(ctx), '', ctx);
  assert.ok(rows.length <= P.MAX_RESULTS + P.MAX_DISABLED, `строк: ${rows.length}`);
});

check('без модулей buildCommands не падает и не выдумывает команды', () => {
  const ctx = baseCtx();
  const commands = P0.buildCommands(ctx);
  assert.ok(Array.isArray(commands));
  assert.ok(commands.length >= 6, `команд: ${commands.length}`);
  assert.equal(commands.filter((command) => command.category === 'Эффекты').length, 0);
  assert.equal(commands.filter((command) => command.category === 'Пресеты').length, 0);
  assert.equal(commands.filter((command) => command.category === 'Модули').length, 0);
  ['page.params', 'page.library', 'page.pipeline', 'page.mask', 'settings.lang', 'settings.help'].forEach((id) => {
    assert.ok(commands.some((command) => command.id === id), `нет команды ${id}`);
  });
  const rows = P0.filterCommands(commands, 'маски', ctx);
  assert.ok(rows.some((row) => row.command.id === 'page.mask'));
});

check('контекст из состояния приложения считается верно', () => {
  const empty = P.contextFromApp({});
  assert.equal(empty.hasDocument, false);
  assert.equal(empty.hasUndo, false);
  assert.equal(empty.hasPipeline, false);
  const ready = P.contextFromApp({
    sourceCanvas: {}, pipeline: [{ uid: 1 }], masks: [{ id: 1 }],
    history: [{}, {}, {}], historyIndex: 2, page: 'mask'
  });
  assert.equal(ready.hasDocument, true);
  assert.equal(ready.hasUndo, true);
  assert.equal(ready.hasRedo, false);
  assert.equal(ready.hasPipeline, true);
  assert.equal(ready.hasMask, true);
  assert.equal(ready.page, 'mask');
});

check('запрос из двух слов ищет по названию', () => {
  const ctx = baseCtx();
  const rows = P.filterCommands(P.buildCommands(ctx), 'game boy', ctx);
  assert.ok(rows.some((row) => row.command.id === 'effect:retro.lcd'), ids(rows).join(','));
});

console.log(`\ncmd-palette tests: ${failures ? 'FAIL' : 'PASS'} (${passes} ok, ${failures} fail)`);
process.exit(failures ? 1 : 0);
