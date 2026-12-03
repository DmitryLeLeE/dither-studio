'use strict';

/*
 * Пакетная обработка: очередь с добавлением, имена без потери кириллицы,
 * отчёт и бюджет памяти.
 *
 *   node tests/web/batch-model.test.cjs
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..', '..');
const context = { console };
context.self = context;
vm.createContext(context);
vm.runInContext(fs.readFileSync(path.join(root, 'docs', 'app', 'batch-model.js'), 'utf8'), context, {
  filename: 'batch-model.js'
});
const B = context.DSA_BATCH_MODEL;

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

const file = (name, size, type) => ({ name, size: size == null ? 1000 : size, type: type || '', lastModified: 1 });

check('модуль экспортирует API и лимиты', () => {
  for (const name of ['appendFiles', 'removeFile', 'sanitizeBase', 'uniqueEntryName', 'reportCsv', 'failedNames', 'summarize', 'createBudget']) {
    assert.equal(typeof B[name], 'function', name);
  }
  assert.equal(B.MAX_BATCH, 200);
  assert.ok(B.MAX_TOTAL_BYTES >= 256 * 1024 * 1024);
});

check('добавление не затирает очередь и отсеивает не-изображения', () => {
  const first = B.appendFiles([], [file('a.png'), file('notes.txt', 10, 'text/plain')]);
  assert.equal(first.files.length, 1);
  assert.deepEqual(JSON.parse(JSON.stringify(first.rejected)), ['notes.txt']);
  const second = B.appendFiles(first.files, [file('b.jpg', 10, 'image/jpeg'), file('c.tif')]);
  assert.deepEqual(JSON.parse(JSON.stringify(second.files.map((f) => f.name))), ['a.png', 'b.jpg', 'c.tif']);
  assert.equal(second.added, 2);
});

check('дубликаты не добавляются повторно', () => {
  const one = B.appendFiles([], [file('a.png')]).files;
  const again = B.appendFiles(one, [file('a.png')]);
  assert.equal(again.files.length, 1);
  assert.equal(again.duplicates, 1);
});

check('лимит очереди соблюдается и сообщается', () => {
  const files = Array.from({ length: 5 }, (_, i) => file(`f${i}.png`));
  const result = B.appendFiles([], files, { max: 3 });
  assert.equal(result.files.length, 3);
  assert.equal(result.rejected.length, 2);
  assert.equal(result.truncated, true);
  assert.equal(result.limit, 3);
});

check('удаление по индексу и защита от неверного индекса', () => {
  const files = [file('a.png'), file('b.png'), file('c.png')];
  assert.deepEqual(JSON.parse(JSON.stringify(B.removeFile(files, 1).map((f) => f.name))), ['a.png', 'c.png']);
  assert.equal(B.removeFile(files, 99).length, 3);
  assert.equal(B.removeFile(files, -1).length, 3);
});

check('имена: кириллица, пробелы, запрещённые символы, длина', () => {
  assert.equal(B.sanitizeBase('фото с дачи.png'), 'фото-с-дачи');
  assert.equal(B.sanitizeBase('a/b:c*.png'), 'a-b-c');
  assert.equal(B.sanitizeBase('...'), 'image');
  assert.equal(B.sanitizeBase('Ж'.repeat(120)).length, 60);
  const used = new Set();
  assert.equal(B.uniqueEntryName('фото.png', 'png', used), 'фото.png');
  assert.equal(B.uniqueEntryName('фото.png', 'png', used), 'фото-2.png');
  assert.equal(B.uniqueEntryName('фото.png', 'png', used), 'фото-3.png');
  assert.equal(B.uniqueEntryName('a b.jpg', 'jpg', new Set()), 'a-b.jpg');
});

check('отчёт CSV: BOM, семь колонок, точка с запятой в тексте заменена', () => {
  const csv = B.reportCsv([
    { name: 'фото.png', width: 10, height: 20, status: 'ok', bytes: 100, ms: 5, error: '' },
    { name: 'bad.png', width: '', height: '', status: 'error', bytes: '', ms: 2, error: 'ошибка; сбой' }
  ]);
  assert.ok(csv.startsWith('\uFEFF'));
  const lines = csv.replace('\uFEFF', '').trim().split('\r\n');
  assert.equal(lines.length, 3);
  assert.equal(lines[0], 'name;width;height;status;bytes;ms;error');
  assert.equal(lines[1], 'фото.png;10;20;ok;100;5;');
  assert.match(lines[2], /ошибка, сбой/);
});

check('итоги: ok/error/cancel, байты и время', () => {
  const rows = [
    { name: 'a.png', status: 'ok', bytes: 100, ms: 10 },
    { name: 'b.png', status: 'ok', bytes: 50, ms: 20 },
    { name: 'c.png', status: 'error', bytes: 0, ms: 5 },
    { name: 'd.png', status: 'cancel', bytes: 0, ms: 0 }
  ];
  const summary = B.summarize(rows);
  assert.deepEqual(Object.assign({}, summary), { ok: 2, failed: 1, cancelled: 1, bytes: 150, ms: 35, total: 4 });
  assert.deepEqual(Array.from(B.failedNames(rows)), ['c.png']);
  assert.match(B.reportText(summary), /готово 2, ошибок 1, остановлено/);
});

check('повтор проблемных: только упавшие имена', () => {
  const rows = [
    { name: 'a.png', status: 'ok' },
    { name: 'b.png', status: 'error' },
    { name: 'c.png', status: 'cancel' },
    { name: 'd.png', status: 'error' }
  ];
  assert.deepEqual(Array.from(B.failedNames(rows)), ['b.png', 'd.png']);
});

check('бюджет памяти пачки', () => {
  const budget = B.createBudget(1000);
  assert.equal(budget.add(400), true);
  assert.equal(budget.add(400), true);
  assert.equal(budget.add(400), false);
  assert.equal(budget.used(), 800);
  assert.equal(budget.remaining(), 200);
});

check('fileProblem: слишком большой файл', () => {
  assert.equal(B.fileProblem(file('small.png', 1000)), null);
  assert.match(B.fileProblem(file('huge.tif', B.MAX_FILE_BYTES + 1)), /200 МБ/);
});

if (failures) {
  console.error(`\nbatch-model tests: FAIL (${failures})`);
  process.exit(1);
}
console.log('\nbatch-model tests: PASS');

