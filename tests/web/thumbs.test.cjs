'use strict';

/*
 * Миниатюры эффектов в веб-версии: демо-картинка, рендер, отсутствие пустых
 * миниатюр у всех эффектов, различимость и детерминизм.
 *
 *   node tests/web/thumbs.test.cjs
 */
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');

const root = path.join(__dirname, '..', '..');
// Движок меряет время через performance (в браузере он есть всегда).
const { performance } = require('node:perf_hooks');
const context = { console, performance };
context.self = context;
vm.createContext(context);
for (const file of ['algorithms.js', 'thumbs.js']) {
  const source = fs.readFileSync(path.join(root, 'docs', 'app', file), 'utf8');
  vm.runInContext(source, context, { filename: file });
}
const A = context.DSA;
const T = context.DSA_THUMBS;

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

const variance = (image) => {
  let sum = 0;
  let sumSq = 0;
  let count = 0;
  for (let i = 0; i < image.data.length; i += 4) {
    const l = (image.data[i] + image.data[i + 1] + image.data[i + 2]) / 3;
    sum += l;
    sumSq += l * l;
    count += 1;
  }
  const mean = sum / count;
  return sumSq / count - mean * mean;
};

check('модуль экспортирует API', () => {
  assert.ok(T, 'DSA_THUMBS не объявлен');
  assert.equal(typeof T.demoImage, 'function');
  assert.equal(typeof T.renderThumb, 'function');
  assert.equal(typeof T.toDataUrl, 'function');
});

check('демо-картинка детерминирована и не пустая', () => {
  const first = T.demoImage(64, 64);
  const second = T.demoImage(64, 64);
  assert.equal(first.width, 64);
  assert.equal(first.height, 64);
  assert.equal(first.data.length, 64 * 64 * 4);
  assert.deepEqual(Array.from(first.data.slice(0, 64)), Array.from(second.data.slice(0, 64)));
  assert.ok(variance(first) > 200, 'картинка слишком ровная для сравнения эффектов');
});

check('у каждого эффекта есть непустая миниатюра', () => {
  const blank = [];
  for (const id of A.effectIds) {
    const thumb = T.renderThumb(id, 32);
    assert.equal(thumb.width, 32);
    assert.equal(thumb.height, 32);
    assert.equal(thumb.data.length, 32 * 32 * 4);
    for (const value of thumb.data) assert.ok(Number.isFinite(value));
    if (variance(thumb) < 1) blank.push(id);
  }
  assert.deepEqual(blank, [], `пустые миниатюры: ${blank.join(', ')}`);
});

check('миниатюры разных эффектов различаются', () => {
  const pairs = [
    ['pattern.crosshatch', 'retro.vhs'],
    ['dither.ordered', 'halftone.cmyk'],
    ['color.grayscale', 'retro.pixelate']
  ];
  for (const [left, right] of pairs) {
    const a = Array.from(T.renderThumb(left, 24).data);
    const b = Array.from(T.renderThumb(right, 24).data);
    assert.notDeepEqual(a, b, `${left} и ${right} дали одинаковую миниатюру`);
  }
});

check('результат детерминирован', () => {
  const first = Array.from(T.renderThumb('dither.error_diffusion', 24).data);
  const second = Array.from(T.renderThumb('dither.error_diffusion', 24).data);
  assert.deepEqual(first, second);
});

check('неизвестный эффект даёт понятную ошибку', () => {
  assert.throws(() => T.renderThumb('no.such.effect', 24), /Неизвестный эффект/);
});

check('renderOn работает на произвольной картинке (живое превью)', () => {
  const source = T.demoImage(64, 40);
  const rendered = T.renderOn('retro.vhs', source);
  assert.equal(rendered.width, 64);
  assert.equal(rendered.height, 40);
  assert.equal(rendered.data.length, 64 * 40 * 4);
  assert.ok(variance(rendered) > 1);
  // исходник не мутирован
  assert.deepEqual(Array.from(source.data.slice(0, 16)), Array.from(T.demoImage(64, 40).data.slice(0, 16)));
});

check('renderOn даёт разные картинки для разных эффектов и падает на неизвестном', () => {
  const source = T.demoImage(48, 48);
  const a = Array.from(T.renderOn('dither.ordered', source).data);
  const b = Array.from(T.renderOn('retro.vhs', source).data);
  assert.notDeepEqual(a, b);
  assert.throws(() => T.renderOn('no.such.effect', source), /Неизвестный эффект/);
});

check('toDataUrl без DOM возвращает null, а не падает', () => {
  assert.equal(T.toDataUrl(T.renderThumb('retro.vhs', 16)), null);
});

if (failures) {
  console.error(`thumbs tests: ${failures} failure(s)`);
  process.exit(1);
}
console.log('thumbs tests: PASS');
