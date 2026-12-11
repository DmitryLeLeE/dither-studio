'use strict';

/*
 * Факты о веб-версии не должны расходиться с кодом и документацией.
 *
 *   node tests/web/docs-facts.test.cjs
 */
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');

const ROOT = path.join(__dirname, '..', '..');
const generator = require(path.join(ROOT, 'tools', 'docs_facts.cjs'));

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

const markdown = generator.buildMarkdown();
const facts = generator.collect();

// Документы, где числа обязаны совпадать с реестрами. CHANGELOG и отчёты
// аудита не входят: они фиксируют состояние на свою дату.
const DOCS = ['WEB.md', 'README.md', 'README_RU.md', 'PROJECT_STATUS.md', 'TESTING.md', 'ARCHITECTURE.md'];

// «35 эффектов», «32 effects», но не «1.1.0» и не «25.11.2026».
const COUNT_PREFIX = '(?<![\\d.,])';

function scanCounts(file, pattern) {
  const text = fs.readFileSync(path.join(ROOT, file), 'utf8');
  const found = [];
  const lines = text.split('\n');
  lines.forEach((line, index) => {
    const regex = new RegExp(pattern, 'gi');
    let match = regex.exec(line);
    while (match) {
      found.push({ line: index + 1, value: Number(match[1]), text: match[0].trim() });
      match = regex.exec(line);
    }
  });
  return found;
}

check('docs/WEB_FACTS.md совпадает с генератором (нет расхождений)', () => {
  const current = fs.readFileSync(path.join(ROOT, 'docs', 'WEB_FACTS.md'), 'utf8').replace(/\r\n/g, '\n');
  assert.equal(current, markdown, 'docs/WEB_FACTS.md устарел: node tools/docs_facts.cjs');
});

check('в шапке сказано, что файл сгенерирован и руками не правится', () => {
  assert.ok(markdown.includes('Файл сгенерирован'), 'нет пометки о генерации');
  assert.ok(markdown.includes('Руками не править'), 'нет запрета править руками');
  assert.ok(markdown.includes('tools/docs_facts.cjs'), 'нет ссылки на генератор');
});

check('эффекты: web = desktop + веб-исключения', () => {
  assert.equal(facts.web.effects, facts.desktop.effects + facts.web.webOnlyEffects);
  assert.equal(
    facts.web.webOnlyEffects,
    facts.web.effectList.filter((effect) => effect.webOnly).length
  );
});

check('счётчики в файле совпадают с реестрами', () => {
  const expected = [
    ['Эффекты (web)', facts.web.effects],
    ['Категории эффектов', facts.web.categories],
    ['Эффекты только в вебе', facts.web.webOnlyEffects],
    ['Пресеты (web)', facts.web.presets],
    ['Пресеты только в вебе', facts.web.webOnlyPresets],
    ['Палитры', facts.web.palettes],
    ['Эффекты (desktop)', facts.desktop.effects],
    ['Пресеты (desktop)', facts.desktop.presets],
    ['Модулей в `docs/app/index.html`', facts.modules.length],
    ['Файлов веб-тестов', facts.tests.length]
  ];
  for (const [label, value] of expected) {
    assert.ok(
      markdown.includes(`| ${label} | ${value} |`),
      `в файле нет строки «${label} = ${value}»`
    );
  }
});

check('сумма эффектов по категориям равна числу эффектов', () => {
  const sum = facts.web.categoryList.reduce((total, category) => total + category.effects, 0);
  assert.equal(sum, facts.web.effects);
  for (const category of facts.web.categoryList) {
    assert.ok(markdown.includes(`| ${category.name} | ${category.effects} |`), `нет категории ${category.name}`);
  }
});

check('в файле перечислены все пресеты с категориями', () => {
  for (const preset of facts.web.presetList) {
    assert.ok(markdown.includes(`| \`${preset.key}\` |`), `нет пресета ${preset.key}`);
    assert.ok(markdown.includes(preset.category), `нет категории пресета ${preset.key}`);
  }
  const sum = facts.web.presetCategories.reduce((total, category) => total + category.presets, 0);
  assert.equal(sum, facts.web.presets);
});

check('форматы экспорта взяты из публичного API модулей', () => {
  for (const module of facts.exportModules) {
    assert.ok(markdown.includes(module.file), `нет модуля ${module.file}`);
    for (const name of module.api) {
      assert.ok(markdown.includes(`\`${name}\``), `${module.file}: нет функции ${name}`);
    }
  }
  const codec = facts.exportModules.find((module) => module.file === 'codec.js');
  assert.ok(codec.api.includes('encodePNG') && codec.api.includes('encodeTIFF'), 'codec: нет PNG/TIFF');
});

check('карта модулей совпадает с тегами script в docs/app/index.html', () => {
  const html = fs.readFileSync(path.join(ROOT, 'docs', 'app', 'index.html'), 'utf8');
  // Скрипты грузятся с `defer`, поэтому атрибуты не должны ломать подсчёт.
  const srcs = [...html.matchAll(/<script\b[^>]*\bsrc="([^"]+)"/g)].map((match) => match[1]);
  assert.equal(facts.modules.length, srcs.length, 'число модулей не совпало с числом тегов script');
  for (const module of facts.modules) {
    assert.ok(markdown.includes(`\`${module.file}\``), `нет строки модуля ${module.file}`);
    assert.ok(module.exists, `файл модуля не найден: ${module.file}`);
  }
});

check('инвентарь тестов покрывает все файлы tests/web/*.test.cjs', () => {
  const onDisk = fs
    .readdirSync(path.join(ROOT, 'tests', 'web'))
    .filter((name) => name.endsWith('.test.cjs'))
    .sort();
  assert.deepEqual(facts.tests.map((test) => test.file), onDisk);
  for (const test of facts.tests) {
    assert.ok(markdown.includes(`\`${test.file}\``), `нет строки теста ${test.file}`);
  }
});

check('сверка с desktop-манифестами не нашла расхождений', () => {
  const { crossCheck } = facts;
  assert.deepEqual(crossCheck.missingInWeb, [], 'эффекты desktop пропали из веба');
  assert.deepEqual(crossCheck.presetMissingInWeb, [], 'пресеты desktop пропали из веба');
  assert.deepEqual(crossCheck.webOnlyFlagMismatch, [], 'пометка webOnly не совпала со списком');
  assert.deepEqual(crossCheck.webOnlyPresetFlagMismatch, [], 'список веб-пресетов не совпал');
  assert.ok(markdown.includes('Расхождений нет'), 'в файле нет вывода сверки');
});

check('числа эффектов в документации не противоречат реестрам', () => {
  const allowed = new Set([facts.web.effects, facts.desktop.effects]);
  const pattern = `${COUNT_PREFIX}(\\d+)\\s*(?:эффект[а-яё]*|effects?\\b|в браузере)`;
  const problems = [];
  for (const file of DOCS) {
    for (const hit of scanCounts(file, pattern)) {
      if (!allowed.has(hit.value)) problems.push(`${file}:${hit.line}: ${hit.text}`);
    }
  }
  assert.deepEqual(problems, [], `неверные числа эффектов:\n${problems.join('\n')}`);
});

check('числа пресетов в документации не противоречат реестрам', () => {
  const allowed = new Set([facts.web.presets, facts.desktop.presets]);
  const pattern = `${COUNT_PREFIX}(\\d+)\\s*(?:пресет[а-яё]*|presets?\\b)`;
  const problems = [];
  for (const file of DOCS) {
    for (const hit of scanCounts(file, pattern)) {
      if (!allowed.has(hit.value)) problems.push(`${file}:${hit.line}: ${hit.text}`);
    }
  }
  assert.deepEqual(problems, [], `неверные числа пресетов:\n${problems.join('\n')}`);
});

check('числа палитр в документации не противоречат реестру', () => {
  const allowed = new Set([facts.web.palettes]);
  const pattern = `${COUNT_PREFIX}(\\d+)\\s*(?:палитр[а-яё]*|palettes?\\b)`;
  const problems = [];
  for (const file of DOCS) {
    for (const hit of scanCounts(file, pattern)) {
      if (!allowed.has(hit.value)) problems.push(`${file}:${hit.line}: ${hit.text}`);
    }
  }
  assert.deepEqual(problems, [], `неверные числа палитр:\n${problems.join('\n')}`);
});

check('ключевые числа названы в документации', () => {
  // 35 эффектов веба и 32 пресета веба должны быть прямо названы в WEB.md.
  const web = fs.readFileSync(path.join(ROOT, 'WEB.md'), 'utf8');
  assert.ok(web.includes(`${facts.web.effects} эффект`), `WEB.md: нет «${facts.web.effects} эффект»`);
  assert.ok(web.includes(`${facts.web.presets} пресет`), `WEB.md: нет «${facts.web.presets} пресет»`);
  const readme = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');
  assert.ok(readme.includes(`${facts.web.presets} preset`), `README.md: нет «${facts.web.presets} preset»`);
  const readmeRu = fs.readFileSync(path.join(ROOT, 'README_RU.md'), 'utf8');
  assert.ok(readmeRu.includes(`${facts.web.presets} пресет`), `README_RU.md: нет «${facts.web.presets} пресет»`);
});

check('страницы запуска docs/launch синхронизированы с реестрами', () => {
  const launchEn = fs.readFileSync(path.join(ROOT, 'docs', 'launch', 'index.html'), 'utf8');
  const launchRu = fs.readFileSync(path.join(ROOT, 'docs', 'launch', 'ru', 'index.html'), 'utf8');
  assert.ok(!launchEn.includes('2.0.0'), 'docs/launch/index.html: осталась устаревшая версия 2.0.0');
  assert.ok(!launchRu.includes('2.0.0'), 'docs/launch/ru/index.html: осталась устаревшая версия 2.0.0');
  assert.ok(launchEn.includes(`${facts.web.effects} web effects`), 'docs/launch/index.html: неверное число эффектов');
  assert.ok(launchEn.includes(`${facts.web.presets} presets`), 'docs/launch/index.html: неверное число пресетов');
  assert.ok(launchEn.includes(`${facts.web.palettes} palettes`), 'docs/launch/index.html: неверное число палитр');
  assert.ok(launchRu.includes(`${facts.web.effects} эффектов`), 'docs/launch/ru/index.html: неверное число эффектов');
  assert.ok(launchRu.includes(`${facts.web.presets} пресетов`), 'docs/launch/ru/index.html: неверное число пресетов');
  assert.ok(launchRu.includes(`${facts.web.palettes} палитр`), 'docs/launch/ru/index.html: неверное число палитр');
});

console.log(`проверок пройдено: ${passes}`);
if (failures) {
  console.error(`docs-facts tests: ${failures} failure(s)`);
  process.exit(1);
}
console.log('docs-facts tests: PASS');
