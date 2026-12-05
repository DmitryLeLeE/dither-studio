'use strict';

/*
 * Финальная приёмка UI 2.6: чистые функции без DOM.
 *
 * Покрывает три вещи, которые в приёмке 2.6 ломались и проверяются здесь
 * дёшево и точно:
 *   1) маппинг онбординга стартового экрана (пять шагов, порядок, переходы);
 *   2) счётчик команд палитры — фактическое число = реестр эффектов + реестр
 *      пресетов + фиксированные команды + команды подключённых модулей,
 *      без дублей и «раздутых» скрытых копий;
 *   3) фильтрация: RU/EN-запросы, недоступные команды с причиной, not-found.
 *
 * Стенд собирается из настоящего algorithms.js; DSAPP и модули — минимальные
 * заглушки, чтобы число команд было предсказуемым.
 *
 *   node tests/web/final-acceptance-ui.test.cjs
 */
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');

const root = path.join(__dirname, '..', '..');
const appDir = path.join(root, 'docs', 'app');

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

function makeContext(patch) {
  const context = Object.assign({ console }, patch || {});
  context.self = context;
  vm.createContext(context);
  return context;
}

function load(context, file) {
  vm.runInContext(fs.readFileSync(path.join(appDir, file), 'utf8'), context, { filename: file });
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

const NO_DOC = { hasDocument: false };

/* ------------------------------------------------------------- стенд палитры */
const presets = {};
for (let index = 0; index < 53; index += 1) {
  presets['preset_' + index] = { label: 'Пресет ' + (index + 1), category: 'Дизеринг', raw: [] };
}

function paletteStand(modules) {
  const context = makeContext();
  load(context, 'algorithms.js');
  context.DSAPP = {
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
    pushHistory() {}, refreshAfterPipeline() {}, scheduleRender() {}, updateActions() {},
    applyPreset() {}, setPage() {}, saveProject() { return true; }, openSample() { return true; },
    restoreHistory() {}, resetZoom() {}, applyZoom() {}, announce() {}
  };
  context.DSSTUDIO = { launch() {}, registerModule() {}, listModules: () => [] };
  if (modules.lookLab) context.DSA_LOOKLAB = { open() {} };
  if (modules.paletteLab) context.DSA_PALETTE_LAB = { open() {} };
  if (modules.maskBrush) context.DSA_MASK_BRUSH = { open() {} };
  if (modules.maskStudio) context.DSA_MASK_STUDIO = { open() {} };
  if (modules.snapshots) context.DSA_SNAPSHOTS = { open() {} };
  if (modules.showcase) context.DSA_SHOWCASE = { open() {} };
  if (modules.startScreen) context.DSA_START = { show() {} };
  load(context, 'cmd-palette.js');
  return context;
}

const all = paletteStand({
  lookLab: true, paletteLab: true, maskBrush: true, snapshots: true,
  showcase: true, startScreen: true
});
const P = all.DSA_CMDPAL;
const effectCount = all.DSA.effectIds.length;
const presetCount = Object.keys(presets).length;

function ids(rows) {
  return Array.from(rows, (row) => String(row.command.id));
}

function find(rows, id) {
  return rows.find((row) => row.command.id === id);
}

/* --------------------------------------------------- 1) онбординг старт-экрана */
const start = makeContext();
load(start, 'algorithms.js');
load(start, 'start-screen.js');
const S = start.DSA_START;
const startSource = fs.readFileSync(path.join(appDir, 'start-screen.js'), 'utf8');

check('онбординг: пять шагов в порядке «открыть → эффект → маска → пресет → экспорт»', () => {
  assert.equal(S.ONBOARDING.length, 5, `шагов: ${S.ONBOARDING.length}`);
  assert.deepEqual(
    Array.from(S.ONBOARDING, (step) => step.title),
    ['Открыть изображение', 'Добавить эффект', 'Ограничить маской', 'Взять пресет', 'Экспортировать']
  );
  S.ONBOARDING.forEach((step, index) => {
    assert.ok(step.title.length > 3, `шаг ${index + 1}: пустой заголовок`);
    assert.ok(step.text.length > 40, `шаг ${index + 1}: текст короче 40 символов`);
  });
  assert.equal(new Set(S.ONBOARDING.map((step) => step.title)).size, 5, 'заголовки шагов повторяются');
});

check('онбординг: состояние хранится в ds.onboarding.done и не сбрасывается показом', () => {
  assert.ok(startSource.includes("'ds.onboarding.done'"), 'нет ключа ds.onboarding.done');
  assert.ok(!/localStorage\.removeItem\(\s*ONBOARDING_KEY/.test(startSource), 'показ экрана стирает отметку «пройдено»');
  assert.ok(/reopen\s*\(/.test(startSource), 'нет повторного открытия подсказок');
  assert.ok(/id:\s*'ssHintsBtn'/.test(startSource), 'нет кнопки «Показать подсказки»');
});

check('карточки Explore ведут в модули 2.6 с их настоящими именами', () => {
  assert.ok(startSource.includes('root.DSA_PALETTE_LAB'), 'Palette Lab 2.6 не используется');
  assert.ok(startSource.includes('root.DSA_MASK_BRUSH'), 'Brush Mask Studio не используется');
  assert.ok(startSource.includes('root.DSA_SNAPSHOTS'), 'Snapshots не используется');
  assert.ok(startSource.includes('root.DSA_SHOWCASE'), 'Showcase не используется');
});

check('шесть демо: id уникальны, шаги существуют в реестре эффектов', () => {
  assert.equal(S.DEMOS.length, 6);
  assert.equal(new Set(S.DEMOS.map((demo) => demo.id)).size, 6);
  S.DEMOS.forEach((demo) => {
    assert.ok(demo.steps.length >= 2 && demo.steps.length <= 4, `${demo.id}: шагов ${demo.steps.length}`);
    demo.steps.forEach((step) => {
      assert.ok(start.DSA.effects[step.effect], `${demo.id}: нет эффекта ${step.effect}`);
    });
  });
});

/* --------------------------------------------------------- 2) счётчик команд */
const commands = P.buildCommands(baseCtx());
const byCategory = {};
commands.forEach((command) => {
  byCategory[command.category] = (byCategory[command.category] || 0) + 1;
});

check('счётчик: фактическое число равно сумме реестров и подключённых модулей', () => {
  const fixedDocument = 6;
  const fixedView = 4; // view.focus добавляется только при DSPRO.toggleFocus, которого на стенде нет
  const fixedPages = 4;
  const moduleCommands = 7; // look-lab, palette-lab, mask-studio, showcase, start-screen, snapshots, studio
  const fixedSettings = 2;
  const expected = effectCount + presetCount + fixedDocument + fixedView + fixedPages + moduleCommands + fixedSettings;
  assert.equal(commands.length, expected,
    `команд ${commands.length}, ожидалось ${expected} (эффекты ${effectCount} + пресеты ${presetCount} + документ ${fixedDocument} + вид ${fixedView} + страницы ${fixedPages} + модули ${moduleCommands} + настройки ${fixedSettings})`);
  assert.equal(byCategory['Эффекты'], effectCount, 'эффекты не все');
  assert.equal(byCategory['Пресеты'], presetCount, 'пресеты не все');
  assert.equal(byCategory['Модули'], moduleCommands, `модулей ${byCategory['Модули']}`);
  assert.equal(byCategory['Документ'], fixedDocument);
  assert.equal(byCategory['Страницы'], fixedPages);
  assert.equal(byCategory['Настройки'], fixedSettings);
});

check('счётчик: id уникальны, нет дублей «название + действие» и пустых категорий', () => {
  assert.equal(new Set(commands.map((command) => command.id)).size, commands.length, 'id повторяются');
  const seen = new Map();
  commands.forEach((command) => {
    assert.ok(command.id && command.title, `команда без id/title: ${command.id}`);
    assert.ok(command.category, `команда без категории: ${command.id}`);
    assert.equal(typeof command.run, 'function', `у ${command.id} нет run`);
    const key = command.title + '|' + String(command.run);
    assert.ok(!seen.has(key), `дубль ${command.id} и ${seen.get(key)}`);
    seen.set(key, command.id);
  });
});

check('счётчик: число не раздуто скрытыми копиями модулей', () => {
  const moduleIds = commands.map((command) => command.id).filter((id) => id.startsWith('module:'));
  assert.equal(new Set(moduleIds).size, moduleIds.length, 'модульная команда продублирована');
  assert.ok(!moduleIds.includes('module:preset-browser'), 'команда несуществующего Preset Browser осталась');
  assert.ok(moduleIds.includes('module:mask-studio'), 'нет команды Brush Mask Studio');
  assert.ok(moduleIds.includes('module:showcase'), 'нет команды Showcase');
  assert.ok(moduleIds.includes('module:start-screen'), 'нет команды стартового экрана');
});

check('модули: Brush Mask Studio находится и по новому, и по старому имени', () => {
  const fresh = paletteStand({ maskBrush: true }).DSA_CMDPAL.buildCommands(baseCtx());
  assert.ok(fresh.some((command) => command.id === 'module:mask-studio'), 'DSA_MASK_BRUSH не даёт команду');
  const legacy = paletteStand({ maskStudio: true }).DSA_CMDPAL.buildCommands(baseCtx());
  assert.ok(legacy.some((command) => command.id === 'module:mask-studio'), 'DSA_MASK_STUDIO не даёт команду');
  const none = paletteStand({}).DSA_CMDPAL.buildCommands(baseCtx());
  assert.ok(!none.some((command) => command.id === 'module:mask-studio'), 'команда есть без модуля');
});

check('счётчик в выдаче не превышает MAX_RESULTS + MAX_DISABLED', () => {
  const rows = P.filterCommands(commands, '', baseCtx());
  assert.ok(rows.length <= P.MAX_RESULTS + P.MAX_DISABLED, `строк ${rows.length}`);
  const enabled = rows.filter((row) => row.enabled).length;
  const disabled = rows.length - enabled;
  assert.ok(enabled <= P.MAX_RESULTS, `доступных ${enabled} > ${P.MAX_RESULTS}`);
  assert.ok(disabled <= P.MAX_DISABLED, `недоступных ${disabled} > ${P.MAX_DISABLED}`);
});

/* --------------------------------------------------------------- 3) фильтрация */
check('фильтрация RU: «look» ведёт в Look Lab', () => {
  const rows = P.filterCommands(commands, 'look', baseCtx());
  assert.equal(rows[0].command.id, 'module:look-lab', `первым ${rows[0].command.id}`);
});

check('фильтрация RU: «палитра» ведёт в Palette Lab, а не в эффект «Палитра»', () => {
  const rows = P.filterCommands(commands, 'палитра', baseCtx());
  assert.equal(rows[0].command.id, 'module:palette-lab', `первым ${rows[0].command.id}`);
  assert.ok(ids(rows).indexOf('module:palette-lab') < ids(rows).indexOf('effect:color.palette'));
});

check('фильтрация RU: «маск» находит Brush Mask Studio', () => {
  const rows = P.filterCommands(commands, 'маск', baseCtx());
  const idsList = ids(rows);
  assert.ok(idsList.includes('module:mask-studio'), `нет команды маски: ${idsList.join(',')}`);
  assert.ok(idsList.indexOf('module:mask-studio') < 5, `команда маски слишком низко: ${idsList.indexOf('module:mask-studio')}`);
});

check('фильтрация RU: «снимк» → Snapshots, «экспорт» → экспорт', () => {
  assert.equal(P.filterCommands(commands, 'снимк', baseCtx())[0].command.id, 'module:snapshots');
  assert.equal(P.filterCommands(commands, 'экспорт', baseCtx())[0].command.id, 'doc.export');
});

check('фильтрация EN: look / palette / mask / snapshot / export', () => {
  const cases = {
    look: 'module:look-lab',
    palette: 'module:palette-lab',
    snapshot: 'module:snapshots',
    export: 'doc.export'
  };
  Object.keys(cases).forEach((query) => {
    const rows = P.filterCommands(commands, query, baseCtx());
    assert.ok(rows.some((row) => row.command.id === cases[query]),
      `«${query}» не находит ${cases[query]}: ${ids(rows).join(',')}`);
  });
  const masked = P.filterCommands(commands, 'mask', baseCtx());
  assert.ok(masked.some((row) => row.command.id === 'module:mask-studio'), `«mask» не находит Brush Mask Studio: ${ids(masked)}`);
});

check('фильтрация: not-found даёт пустую выдачу, а не мусор', () => {
  assert.equal(P.filterCommands(commands, 'ъъъъъъ', baseCtx()).length, 0);
  assert.equal(P.filterCommands(commands, '%$#@!', baseCtx()).length, 0);
});

check('фильтрация: без документа эффект и экспорт недоступны с причиной', () => {
  const ctx = baseCtx(NO_DOC);
  const rows = P.filterCommands(commands, 'экспорт', ctx);
  const exportRow = find(rows, 'doc.export');
  assert.ok(exportRow, 'команда «Экспорт» исчезла из выдачи');
  assert.equal(exportRow.enabled, false);
  assert.equal(exportRow.reason, 'Нет изображения');
  const effectRows = P.filterCommands(commands, 'порог', ctx);
  const effect = find(effectRows, 'effect:dither.threshold');
  assert.ok(effect, 'эффект не найден');
  assert.equal(effect.enabled, false);
  assert.equal(effect.reason, 'Нет изображения');
  assert.equal(effectRows[effectRows.length - 1].enabled, false, 'недоступные должны быть в конце');
});

check('фильтрация: с документом те же команды доступны', () => {
  const ctx = baseCtx();
  assert.equal(find(P.filterCommands(commands, 'экспорт', ctx), 'doc.export').enabled, true);
  assert.equal(find(P.filterCommands(commands, 'порог', ctx), 'effect:dither.threshold').enabled, true);
});

check('фильтрация: недоступная команда не выполняется через run расчётом на UI', () => {
  // Модель не запускает команды: отбор помечает строку enabled=false, а UI
  // обязан вызвать toast вместо run. Проверяем контракт фильтра.
  const rows = P.filterCommands(commands, 'экспорт', baseCtx(NO_DOC));
  const blocked = rows.filter((row) => !row.enabled);
  assert.ok(blocked.length > 0);
  blocked.forEach((row) => {
    assert.equal(typeof row.reason, 'string');
    assert.ok(row.reason.length > 0, `у ${row.command.id} пустая причина`);
  });
});

check('фильтрация: пустой запрос сначала отдаёт недавние', () => {
  const ctx = baseCtx({ recent: ['module:snapshots', 'doc.save'] });
  const rows = P.filterCommands(commands, '', ctx);
  assert.equal(rows[0].command.id, 'module:snapshots');
  assert.equal(rows[0].matched, 'recent');
  assert.equal(rows[1].command.id, 'doc.save');
  assert.equal(rows[2].matched, 'popular');
});

console.log(`\nfinal-acceptance-ui tests: ${failures ? 'FAIL' : 'PASS'} (${passes} ok, ${failures} fail)`);
process.exit(failures ? 1 : 0);
