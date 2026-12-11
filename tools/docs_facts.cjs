'use strict';

/*
 * Единый источник фактов о веб-версии для документации.
 *
 *   node tools/docs_facts.cjs           — перезаписать docs/WEB_FACTS.md
 *   node tools/docs_facts.cjs --check   — сравнить, не меняя файл
 *
 * Факты берутся только из реестров и кода, ничего не выдумывается:
 *
 *   • эффекты, категории и палитры — docs/app/algorithms.js (vm, как в
 *     tools/gen_effects_doc.cjs);
 *   • пресеты и темы — литералы `const PRESETS` / `const THEMES` из
 *     docs/app/app.js: весь app.js не исполняется, вырезается только литерал;
 *   • desktop-манифесты — tests/web/desktop-effects.json и desktop-presets.json,
 *     веб-исключения — web-only-effects.json и web-only-presets.json;
 *   • формат экспорта — публичные объекты модулей codec/vector/pdf/separations/
 *     timeline, загруженных в vm;
 *   • карта модулей — теги <script src> из docs/app/index.html плюс первая
 *     строка шапки каждого файла как роль;
 *   • веб-тесты — tests/web/*.test.cjs.
 *
 * Тест tests/web/docs-facts.test.cjs падает, если файл устарел или если числа
 * в WEB.md/README/PROJECT_STATUS/TESTING/ARCHITECTURE разошлись с фактами.
 */
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
const TARGET = path.join(ROOT, 'docs', 'WEB_FACTS.md');

const APP_DIR = path.join(ROOT, 'docs', 'app');
const TESTS_DIR = path.join(ROOT, 'tests', 'web');

// Модули, из которых берутся форматы экспорта: имя файла -> публичный объект.
const EXPORT_MODULES = [
  { file: 'codec.js', global: 'DSCODEC', format: 'PNG / TIFF / BMP (+ чтение JPEG, WebP)', role: 'кодеки изображений' },
  { file: 'vector.js', global: 'DSA_VECTOR', format: 'SVG', role: 'векторный экспорт' },
  { file: 'pdf.js', global: 'DSA_PDF', format: 'PDF', role: 'запись PDF' },
  { file: 'separations.js', global: 'DSA_SEPARATIONS', format: 'PNG-пластины CMYK/RGB + отчёт', role: 'печатные формы' },
  { file: 'timeline.js', global: 'DSA_TIMELINE', format: 'кадры анимации (keyframes)', role: 'таймлайн' }
];

function read(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

function readJson(relPath) {
  return JSON.parse(read(relPath));
}

/* ---------- реестр алгоритмов ---------- */

function loadAlgorithms() {
  const context = { console, TextEncoder, TextDecoder };
  context.self = context;
  vm.createContext(context);
  const source = fs.readFileSync(path.join(APP_DIR, 'algorithms.js'), 'utf8');
  vm.runInContext(source, context, { filename: 'algorithms.js' });
  return context.DSA;
}

/* ---------- литералы из app.js без исполнения файла ---------- */

// Вырезает литерал после `const NAME =` с учётом кавычек и комментариев.
function extractLiteral(source, name) {
  const marker = new RegExp(`const\\s+${name}\\s*=\\s*`);
  const match = marker.exec(source);
  if (!match) throw new Error(`app.js: не найден литерал const ${name}`);
  const start = match.index + match[0].length;
  const open = source[start];
  if (open !== '{' && open !== '[') {
    throw new Error(`app.js: const ${name} — не объект и не массив (${open})`);
  }
  const pairs = { '{': '}', '[': ']' };
  const stack = [open];
  let quote = null;
  let escaped = false;
  let lineComment = false;
  let blockComment = false;
  for (let i = start + 1; i < source.length; i += 1) {
    const ch = source[i];
    const next = source[i + 1];
    if (lineComment) {
      if (ch === '\n') lineComment = false;
      continue;
    }
    if (blockComment) {
      if (ch === '*' && next === '/') {
        blockComment = false;
        i += 1;
      }
      continue;
    }
    if (quote) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === quote) quote = null;
      continue;
    }
    if (ch === '/' && next === '/') {
      lineComment = true;
      i += 1;
      continue;
    }
    if (ch === '/' && next === '*') {
      blockComment = true;
      i += 1;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === '`') {
      quote = ch;
      continue;
    }
    if (ch === '{' || ch === '[') stack.push(ch);
    else if (ch === '}' || ch === ']') {
      const expected = pairs[stack[stack.length - 1]];
      if (ch !== expected) throw new Error(`app.js: несбалансированные скобки в const ${name}`);
      stack.pop();
      if (!stack.length) return source.slice(start, i + 1);
    }
  }
  throw new Error(`app.js: литерал const ${name} не закрыт`);
}

function evalLiteral(literal, filename) {
  const context = {};
  vm.createContext(context);
  const value = vm.runInContext(`(${literal})`, context, { filename });
  // vm отдаёт объекты из другого realm: приводим к обычным через JSON.
  return JSON.parse(JSON.stringify(value));
}

function loadAppRegistries() {
  const source = fs.readFileSync(path.join(APP_DIR, 'app.js'), 'utf8');
  const presets = evalLiteral(extractLiteral(source, 'PRESETS'), 'app.js#PRESETS');
  const themes = evalLiteral(extractLiteral(source, 'THEMES'), 'app.js#THEMES');
  return { presets, themes };
}

/* ---------- модули экспорта ---------- */

function loadExportModule(file) {
  // Модули без DOM: им хватает того, что даёт Node, кроме ссылок на document.
  const context = {
    console,
    TextEncoder,
    TextDecoder,
    Uint8Array,
    Uint8ClampedArray,
    Uint16Array,
    Uint32Array,
    Int8Array,
    Int16Array,
    Int32Array,
    Float32Array,
    Float64Array,
    DataView,
    ArrayBuffer,
    Map,
    Set,
    Promise,
    Math,
    Number,
    String,
    Array,
    Object,
    JSON,
    Error,
    TypeError,
    RegExp,
    Date,
    isNaN,
    parseInt,
    parseFloat,
    Blob,
    Response,
    CompressionStream,
    DecompressionStream,
    setTimeout,
    clearTimeout,
    requestAnimationFrame: () => 0
  };
  // Модуль ищет root = window/globalThis и пишет туда публичный объект.
  context.self = context;
  context.window = context;
  context.globalThis = context;
  vm.createContext(context);
  const source = fs.readFileSync(path.join(APP_DIR, file), 'utf8');
  vm.runInContext(source, context, { filename: file });
  return context;
}

function describeExports() {
  return EXPORT_MODULES.map((entry) => {
    const context = loadExportModule(entry.file);
    const api = context[entry.global];
    if (!api) throw new Error(`${entry.file}: не найден публичный объект ${entry.global}`);
    const keys = Object.keys(api);
    return {
      file: entry.file,
      global: entry.global,
      format: entry.format,
      role: entry.role,
      api: keys,
      modes: Array.isArray(api.MODES) ? api.MODES.slice() : null
    };
  });
}

/* ---------- карта модулей ---------- */

function scriptSources() {
  const html = fs.readFileSync(path.join(APP_DIR, 'index.html'), 'utf8');
  const found = [];
  // Атрибуты (`defer`, `type`, …) допустимы в любом порядке: модули грузятся
  // с `defer`, но остаются теми же файлами оболочки.
  const pattern = /<script\b[^>]*\bsrc="([^"]+)"/g;
  let match = pattern.exec(html);
  while (match) {
    found.push(match[1]);
    match = pattern.exec(html);
  }
  return found;
}

// Первый абзац шапки файла: роль модуля или теста без служебных строк.
function headerRole(source) {
  const match = /\/\*([\s\S]*?)\*\//.exec(source);
  if (!match) return '';
  const paragraph = [];
  for (const raw of match[1].split('\n')) {
    const line = raw.replace(/^\s*\*?\s?/, '').trim();
    if (!line) {
      if (paragraph.length) break;
      continue;
    }
    // Строки-команды («node tests/...», «npm ...») в роль не входят.
    if (/^(?:node|python|npm|py|\.\\|\$)\s/i.test(line) && /\.(?:cjs|mjs|py|ps1)\b/.test(line)) continue;
    paragraph.push(line);
  }
  let role = '';
  for (const line of paragraph) {
    role = role ? `${role} ${line}` : line;
    if (/[.!?]$/.test(role)) break;
  }
  return role
    .replace(/^Dither Studio Web\s*[—-]\s*/i, '')
    .replace(/[\s:]+$/, '')
    .replace(/\s+/g, ' ')
    .slice(0, 160)
    .replace(/[,;:\s]+$/, '')
    .concat(role.length > 160 ? '…' : '');
}

function collectModules() {
  return scriptSources().map((src) => {
    // Путь из тега считается от docs/app: `../i18n.js` — это docs/i18n.js.
    const resolved = path.normalize(path.join(APP_DIR, src));
    const exists = fs.existsSync(resolved);
    return {
      src,
      file: path.relative(ROOT, resolved).replace(/\\/g, '/'),
      exists,
      role: exists ? headerRole(fs.readFileSync(resolved, 'utf8')) : ''
    };
  });
}

/* ---------- веб-тесты ---------- */

function collectTests() {
  return fs
    .readdirSync(TESTS_DIR)
    .filter((name) => name.endsWith('.test.cjs'))
    .sort()
    .map((name) => {
      const source = fs.readFileSync(path.join(TESTS_DIR, name), 'utf8');
      const cases = (source.match(/^\s*(?:check|test)\(/gm) || []).length;
      const assertions = (source.match(/assert\./g) || []).length;
      return { file: name, cases, assertions, role: headerRole(source) };
    });
}

/* ---------- сбор фактов ---------- */

function collect() {
  const A = loadAlgorithms();
  const { presets, themes } = loadAppRegistries();
  const desktopEffects = readJson('tests/web/desktop-effects.json');
  const desktopPresets = readJson('tests/web/desktop-presets.json');
  const webOnlyEffects = readJson('tests/web/web-only-effects.json').effects || [];
  const webOnlyPresets = readJson('tests/web/web-only-presets.json').presets || [];

  const effects = Array.from(A.effectIds, (id) => {
    const effect = A.effects[id] || {};
    return {
      id,
      name: effect.name || id,
      category: effect.category || 'Прочее',
      webOnly: effect.webOnly === true
    };
  });

  const categories = Array.from(A.categories, (name) => ({
    name,
    effects: effects.filter((effect) => effect.category === name).length,
    webOnly: effects.filter((effect) => effect.category === name && effect.webOnly).length,
    presets: []
  }));

  const presetList = Object.keys(presets)
    .map((key) => ({
      key,
      label: presets[key].label || key,
      category: presets[key].category || 'Прочее',
      steps: Array.isArray(presets[key].steps) ? presets[key].steps.length : 0,
      webOnly: webOnlyPresets.includes(key)
    }))
    .sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));

  const presetCategories = [];
  for (const preset of presetList) {
    let bucket = presetCategories.find((entry) => entry.name === preset.category);
    if (!bucket) {
      bucket = { name: preset.category, presets: 0, webOnly: 0 };
      presetCategories.push(bucket);
    }
    bucket.presets += 1;
    if (preset.webOnly) bucket.webOnly += 1;
  }
  presetCategories.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));

  const desktopEffectIds = Object.keys(desktopEffects);
  const desktopPresetIds = Object.keys(desktopPresets);
  const webEffectIds = effects.map((effect) => effect.id);
  const webPresetIds = presetList.map((preset) => preset.key);

  const missingInWeb = desktopEffectIds.filter((id) => !webEffectIds.includes(id));
  const missingInDesktop = effects.filter((effect) => !desktopEffectIds.includes(effect.id)).map((effect) => effect.id);
  const presetMissingInWeb = desktopPresetIds.filter((id) => !webPresetIds.includes(id));
  const presetMissingInDesktop = presetList.filter((preset) => !desktopPresetIds.includes(preset.key)).map((preset) => preset.key);
  const webOnlyFlagMismatch = effects
    .filter((effect) => effect.webOnly !== webOnlyEffects.includes(effect.id))
    .map((effect) => effect.id);
  const webOnlyPresetFlagMismatch = presetList
    .filter((preset) => preset.webOnly === desktopPresetIds.includes(preset.key))
    .map((preset) => preset.key);

  return {
    web: {
      effects: effects.length,
      categories: categories.length,
      webOnlyEffects: effects.filter((effect) => effect.webOnly).length,
      presets: presetList.length,
      webOnlyPresets: presetList.filter((preset) => preset.webOnly).length,
      palettes: Object.keys(A.palettes).length,
      paletteIds: Object.keys(A.palettes),
      themes: themes.length,
      themeIds: themes.map((theme) => theme.id),
      effectList: effects,
      categoryList: categories,
      presetList,
      presetCategories
    },
    desktop: {
      effects: desktopEffectIds.length,
      presets: desktopPresetIds.length,
      effectIds: desktopEffectIds,
      presetIds: desktopPresetIds
    },
    crossCheck: {
      missingInWeb,
      missingInDesktop,
      presetMissingInWeb,
      presetMissingInDesktop,
      webOnlyFlagMismatch,
      webOnlyPresetFlagMismatch
    },
    modules: collectModules(),
    exportModules: describeExports(),
    tests: collectTests()
  };
}

/* ---------- markdown ---------- */

const HEADER = [
  '# Веб-версия: факты из реестров',
  '',
  '> Файл сгенерирован из реестров кода скриптом `tools/docs_facts.cjs`.',
  '> Руками не править: числа берутся из `docs/app/algorithms.js`, `docs/app/app.js`,',
  '> `docs/app/index.html`, модулей экспорта и `tests/web/*.json`.',
  '> Проверка — `node tools/docs_facts.cjs --check` и `tests/web/docs-facts.test.cjs`.'
];

function cell(value) {
  return String(value == null ? '' : value).replace(/\|/g, '\\|').replace(/\s+/g, ' ').trim();
}

function buildMarkdown() {
  const facts = collect();
  const { web, desktop, crossCheck } = facts;
  const lines = HEADER.slice();

  lines.push('');
  lines.push('## Счётчики');
  lines.push('');
  lines.push('| Показатель | Значение | Источник |');
  lines.push('|---|---:|---|');
  lines.push(`| Эффекты (web) | ${web.effects} | \`docs/app/algorithms.js\` |`);
  lines.push(`| Категории эффектов | ${web.categories} | \`docs/app/algorithms.js\` |`);
  lines.push(`| Эффекты только в вебе | ${web.webOnlyEffects} | пометка \`webOnly\` в реестре |`);
  lines.push(`| Пресеты (web) | ${web.presets} | \`docs/app/app.js\` (\`const PRESETS\`) |`);
  lines.push(`| Пресеты только в вебе | ${web.webOnlyPresets} | \`tests/web/web-only-presets.json\` |`);
  lines.push(`| Палитры | ${web.palettes} | \`A.palettes\` в \`docs/app/algorithms.js\` |`);
  lines.push(`| Темы оформления | ${web.themes} | \`docs/app/app.js\` (\`const THEMES\`) |`);
  lines.push(`| Эффекты (desktop) | ${desktop.effects} | \`tests/web/desktop-effects.json\` |`);
  lines.push(`| Пресеты (desktop) | ${desktop.presets} | \`tests/web/desktop-presets.json\` |`);
  lines.push(`| Модулей в \`docs/app/index.html\` | ${facts.modules.length} | теги \`<script src>\` |`);
  lines.push(`| Файлов веб-тестов | ${facts.tests.length} | \`tests/web/*.test.cjs\` |`);
  lines.push('');

  lines.push('## Категории эффектов');
  lines.push('');
  lines.push('| Категория | Эффектов | Из них только в вебе |');
  lines.push('|---|---:|---:|');
  for (const category of web.categoryList) {
    lines.push(`| ${cell(category.name)} | ${category.effects} | ${category.webOnly} |`);
  }
  lines.push('');

  lines.push('## Пресеты');
  lines.push('');
  lines.push('| Ключ | Название | Категория | Шагов | Только в вебе |');
  lines.push('|---|---|---|---:|---|');
  for (const preset of web.presetList) {
    lines.push(
      `| \`${preset.key}\` | ${cell(preset.label)} | ${cell(preset.category)} | ${preset.steps} | ${preset.webOnly ? 'да' : '—'} |`
    );
  }
  lines.push('');
  lines.push(
    `Всего пресетов: **${web.presets}**, из них только в вебе: **${web.webOnlyPresets}**.` +
      ` Пресетов по категориям: ${web.presetCategories
        .map((category) => `${cell(category.name)} (${category.presets})`)
        .join(', ')}.`
  );
  lines.push('');

  lines.push('## Форматы экспорта');
  lines.push('');
  lines.push('| Модуль | Формат | Публичный API |');
  lines.push('|---|---|---|');
  for (const module of facts.exportModules) {
    const api = module.api.map((name) => `\`${name}\``).join(', ');
    const modes = module.modes ? ` Режимы: ${module.modes.map((mode) => `\`${mode}\``).join(', ')}.` : '';
    lines.push(`| \`${module.file}\` | ${cell(module.format)}${modes} | ${api} |`);
  }
  lines.push('');

  lines.push('## Карта модулей');
  lines.push('');
  lines.push('Порядок — как в `docs/app/index.html`.');
  lines.push('');
  lines.push('| Файл | Роль (из шапки файла) |');
  lines.push('|---|---|');
  for (const module of facts.modules) {
    const role = module.exists ? module.role || '—' : 'файла нет';
    lines.push(`| \`${module.file}\` | ${cell(role)} |`);
  }
  lines.push('');

  lines.push('## Веб-тесты');
  lines.push('');
  lines.push('| Файл | Случаев | Утверждений | Роль |');
  lines.push('|---|---:|---:|---|');
  for (const test of facts.tests) {
    const cases = test.cases ? String(test.cases) : '—';
    lines.push(`| \`${test.file}\` | ${cases} | ${test.assertions} | ${cell(test.role) || '—'} |`);
  }
  lines.push('');

  lines.push('## Сверка с desktop-манифестами');
  lines.push('');
  const webOnlyIds = crossCheck.missingInDesktop.slice().sort();
  const expectedWebOnly = web.webOnlyEffects;
  const presetWebOnlyIds = crossCheck.presetMissingInDesktop.slice().sort();
  const expectedPresetWebOnly = web.webOnlyPresets;
  const anomalies = [
    ['эффекты desktop без веб-версии', crossCheck.missingInWeb],
    ['пресеты desktop без веб-версии', crossCheck.presetMissingInWeb],
    ['расхождение пометки webOnly у эффектов', crossCheck.webOnlyFlagMismatch],
    ['расхождение списка веб-пресетов', crossCheck.webOnlyPresetFlagMismatch]
  ].filter(([, list]) => list.length);
  if (webOnlyIds.length !== expectedWebOnly) {
    anomalies.push([`эффектов без desktop-аналога ${webOnlyIds.length}, а пометка webOnly у ${expectedWebOnly}`, webOnlyIds]);
  }
  if (presetWebOnlyIds.length !== expectedPresetWebOnly) {
    anomalies.push([`веб-пресетов ${presetWebOnlyIds.length}, а в списке ${expectedPresetWebOnly}`, presetWebOnlyIds]);
  }
  if (!anomalies.length) {
    lines.push('Расхождений нет: реестры веба и desktop-манифесты согласованы.');
    lines.push('');
  }
  for (const [label, list] of anomalies) {
    lines.push(`- ${label}: ${list.join(', ')}`);
  }
  lines.push(`- Только в вебе: ${webOnlyIds.length} эффект(ов) — ${webOnlyIds.join(', ')};` +
    ` ${presetWebOnlyIds.length} пресет(ов) — ${presetWebOnlyIds.join(', ')}.`);
  lines.push('');

  return lines.join('\n');
}

function main() {
  if (process.argv.includes('--json')) {
    console.log(JSON.stringify(collect()));
    return 0;
  }
  const check = process.argv.includes('--check');
  const markdown = buildMarkdown();
  if (check) {
    const current = fs.existsSync(TARGET) ? fs.readFileSync(TARGET, 'utf8').replace(/\r\n/g, '\n') : '';
    if (current !== markdown) {
      console.error('docs/WEB_FACTS.md устарел: запустите node tools/docs_facts.cjs');
      return 1;
    }
    console.log('docs/WEB_FACTS.md в порядке');
    return 0;
  }
  fs.writeFileSync(TARGET, markdown, 'utf8');
  console.log(`docs/WEB_FACTS.md обновлён (${markdown.length} байт)`);
  return 0;
}

if (require.main === module) {
  process.exit(main());
}

module.exports = { collect, buildMarkdown, extractLiteral, loadAlgorithms, loadAppRegistries };
