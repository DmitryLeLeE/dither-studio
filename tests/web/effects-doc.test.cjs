'use strict';

/*
 * Справочник эффектов не должен расходиться с кодом.
 *
 *   node tests/web/effects-doc.test.cjs
 */
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');

const ROOT = path.join(__dirname, '..', '..');
const generator = require(path.join(ROOT, 'tools', 'gen_effects_doc.cjs'));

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
const { A, ordered } = generator.collect();

check('справочник совпадает с реестром (нет расхождений)', () => {
  const current = fs.readFileSync(path.join(ROOT, 'docs', 'EFFECTS.md'), 'utf8').replace(/\r\n/g, '\n');
  assert.equal(current, markdown, 'docs/EFFECTS.md устарел: node tools/gen_effects_doc.cjs');
});

check('в справочнике есть каждый эффект из реестра', () => {
  for (const id of A.effectIds) {
    assert.ok(markdown.includes(`\`${id}\``), `нет эффекта ${id}`);
  }
  const effect = A.effects[A.effectIds[0]];
  assert.ok(markdown.includes(effect.name), 'нет названия первого эффекта');
});

check('счётчики в шапке соответствуют реестру', () => {
  assert.ok(markdown.includes(`Всего эффектов: **${A.effectIds.length}**`), 'неверное число эффектов');
  assert.ok(markdown.includes(`категорий: **${ordered.length}**`), 'неверное число категорий');
  const webOnly = ordered.flatMap(([, items]) => items).filter((item) => item.webOnly);
  assert.ok(markdown.includes(`только в вебе: **${webOnly.length}**`), 'неверный счёт только-веб эффектов');
});

check('у каждого эффекта указана категория и описание', () => {
  for (const [category, items] of ordered) {
    assert.ok(markdown.includes(`## ${category}`), `нет раздела ${category}`);
    for (const item of items) {
      assert.ok(item.description && item.description !== '—', `${item.id}: пустое описание`);
      assert.ok(markdown.includes(`### ${item.name}`), `нет заголовка ${item.id}`);
    }
  }
});

check('каждый параметр попал в таблицу с типом и значением по умолчанию', () => {
  // Строку ищем внутри раздела эффекта: ключи вроде `ink` встречаются у разных эффектов.
  const sections = markdown.split('\n### ');
  for (const [, items] of ordered) {
    for (const item of items) {
      const section = sections.find((part) => part.startsWith(`${item.name}`) || part.startsWith(`${item.name} · `));
      assert.ok(section, `${item.id}: нет раздела`);
      for (const param of item.params) {
        assert.ok(section.includes(`\`${param.key}\``), `${item.id}: нет параметра ${param.key}`);
        const row = section.split('\n').find((line) => line.startsWith('| ') && line.includes(`\`${param.key}\``));
        assert.ok(row, `${item.id}.${param.key}: строка таблицы не найдена`);
        assert.ok(row.includes(generator.defaultValue(param)), `${item.id}.${param.key}: значение по умолчанию «${generator.defaultValue(param)}» не найдено в «${row}»`);
        assert.ok(row.includes(generator.describeParam(param)), `${item.id}.${param.key}: неверный тип`);
      }
    }
  }
});

check('эффекты «только веб» помечены', () => {
  const webOnly = ordered.flatMap(([, items]) => items).filter((item) => item.webOnly);
  assert.ok(webOnly.length >= 2, `ожидались хотя бы 2, найдено ${webOnly.length}`);
  for (const item of webOnly) {
    assert.ok(markdown.includes(`### ${item.name} · _только веб_`), `${item.id}: нет пометки`);
  }
});

check('диапазоны и варианты выбора печатаются по-человечески', () => {
  const range = { key: 'strength', label: 'Сила', type: 'range', min: 0, max: 1, default: 1 };
  assert.equal(generator.describeParam(range), 'число, 0…1');
  assert.equal(generator.defaultValue(range), '`1`');
  const choice = {
    key: 'matrix', label: 'Матрица', type: 'choice', default: 8,
    options: [[2, '2×2'], [4, '4×4'], [8, '8×8']]
  };
  assert.equal(generator.describeParam(choice), 'выбор, 3 вариантов');
  assert.equal(generator.defaultValue(choice), '«8×8»');
  assert.equal(generator.defaultValue({ key: 'x', type: 'bool', default: false }), 'нет');
  assert.equal(generator.defaultValue({ key: 'x', type: 'bool', default: true }), 'да');
  assert.equal(generator.defaultValue({ key: 'x', type: 'text' }), '—');
});

check('в справочнике есть раздел о совместимости с Windows', () => {
  assert.ok(markdown.includes('## Совместимость с Windows-сборкой'));
  assert.ok(markdown.includes('parity.test.cjs'));
});

console.log(`проверок пройдено: ${passes}`);
if (failures) {
  console.error(`effects-doc tests: ${failures} failure(s)`);
  process.exit(1);
}
console.log('effects-doc tests: PASS');
