'use strict';

/*
 * Счётчик библиотеки обязан идти от реестров, а не от числа в разметке.
 *
 * История: в `docs/app/index.html` лежал fallback `35` — до инициализации
 * библиотеки пользователь видел 35 эффектов при 49 в реестре. Кроме того,
 * счётчик не отличал общее число от результата поиска.
 *
 *   node tests/web/effect-counter.test.cjs
 */
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');

const ROOT = path.join(__dirname, '..', '..');
const facts = require(path.join(ROOT, 'tools', 'docs_facts.cjs')).collect();
const html = fs.readFileSync(path.join(ROOT, 'docs', 'app', 'index.html'), 'utf8');
const app = fs.readFileSync(path.join(ROOT, 'docs', 'app', 'app.js'), 'utf8');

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

function counterMarkup() {
  const match = html.match(/id="effectCount"[^>]*>([^<]*)</);
  assert.ok(match, 'в docs/app/index.html нет #effectCount');
  return match[1].trim();
}

check('в разметке нет числа эффектов: до инициализации — нейтральное состояние', () => {
  const text = counterMarkup();
  assert.ok(!/\d/.test(text), `fallback с числом вернулся: «${text}»`);
});

function counterBody() {
  const start = app.indexOf('function updateLibraryCounter(');
  assert.ok(start >= 0, 'в app.js нет updateLibraryCounter');
  const next = app.indexOf('function renderLibrary(', start);
  assert.ok(next > start, 'не найден конец updateLibraryCounter');
  return app.slice(start, next);
}

check('счётчик не задаётся числом в app.js', () => {
  const body = counterBody();
  assert.match(body, /counter\.textContent/, 'счётчик не обновляет textContent');
  assert.ok(
    !/textContent\s*=\s*['"`]?\d/.test(body),
    'в updateLibraryCounter жёстко прописанное число'
  );
});

check('счётчик берёт общее число из реестров эффектов и пресетов', () => {
  assert.match(app, /A\.effectIds\.length/, 'нет A.effectIds.length');
  assert.match(app, /Object\.keys\(allPresets\(\)\)\.length/, 'нет числа пресетов из allPresets()');
  assert.match(app, /function updateLibraryCounter\(/, 'нет единой функции счётчика');
});

check('список, поиск, фильтр и пресеты зовут один и тот же счётчик', () => {
  assert.match(app, /updateLibraryCounter\(count\)/, 'renderLibrary не передаёт число совпадений');
  assert.match(app, /updateLibraryCounter\(items\.length\)/, 'галерея пресетов не передаёт число совпадений');
  const direct = app.match(/#effectCount'\)/g) || [];
  assert.equal(direct.length, 1, 'счётчик обновляется в обход updateLibraryCounter');
});

check('результат фильтра отделён от общего числа («N из M»)', () => {
  assert.match(app, /`\$\{shown\} из \$\{total\}`/, 'нет формата «N из M»');
  assert.match(app, /dataset\.total/, 'нет data-total');
  assert.match(app, /dataset\.visible/, 'нет data-visible');
});

check('мобильная версия использует тот же счётчик (общий renderLibrary)', () => {
  const calls = app.match(/renderLibrary\(/g) || [];
  assert.ok(calls.length >= 4, 'renderLibrary вызывается редко — мобильный путь мог разойтись');
  assert.ok(!/mobileEffectCount|effectCountMobile/.test(html + app), 'появился отдельный мобильный счётчик');
});

check('числа в тексте приложения совпадают с реестром', () => {
  const copy = [...html.matchAll(/(?<![\d.,])(\d+)\s+эффект[а-яё]*/g)].map((m) => Number(m[1]));
  assert.ok(copy.length > 0, 'в тексте приложения нет числа эффектов');
  for (const value of copy) {
    assert.equal(value, facts.web.effects, `текст приложения обещает ${value} эффектов, в реестре ${facts.web.effects}`);
  }
});

check('регрессия: устаревшее 35 не вернётся ни в разметку, ни в тексты', () => {
  const stale = 35;
  assert.ok(
    !new RegExp(`id="effectCount"[^>]*>\\s*${stale}\\s*<`).test(html),
    'fallback 35 вернулся'
  );
  const appCopy = [...html.matchAll(/(?<![\d.,])(\d+)\s+эффект[а-яё]*/g)].map((m) => Number(m[1]));
  assert.ok(!appCopy.includes(stale), 'текст приложения снова обещает 35 эффектов');
});

console.log(`проверок пройдено: ${passes}`);
if (failures) {
  console.error(`effect counter tests: ${failures} failure(s)`);
  process.exit(1);
}
console.log('effect counter tests: PASS');
