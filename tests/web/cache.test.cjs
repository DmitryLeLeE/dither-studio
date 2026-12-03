'use strict';

/*
 * Кэш префиксов pipeline: сколько шагов можно не пересчитывать.
 *
 *   node tests/web/cache.test.cjs
 */
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');

const root = path.join(__dirname, '..', '..');
const context = { console };
context.self = context;
vm.createContext(context);
vm.runInContext(fs.readFileSync(path.join(root, 'docs', 'app', 'cache.js'), 'utf8'), context, {
  filename: 'cache.js'
});
const C = context.DSA_CACHE;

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

const step = (effect, params) => ({ effect, params: params || {}, opacity: 1, blend: 'normal' });
const frame = (width, height, value) => ({
  width: width || 8,
  height: height || 8,
  data: new Uint8ClampedArray((width || 8) * (height || 8) * 4).fill(value || 0)
});

/* Имитация applyPipeline с подсчётом выполненных шагов. */
function runWithCache(cache, sourceId, steps, options) {
  const keys = C.prefixKeys(sourceId, steps, options);
  const plan = cache.plan(keys);
  let executed = 0;
  let current = plan.image || frame();
  for (let index = plan.startIndex; index < steps.length; index += 1) {
    executed += 1;
    current = frame(8, 8, index + 1);
    cache.store(keys, index, current);
  }
  return { executed, startIndex: plan.startIndex, image: current };
}

check('модуль экспортирует API', () => {
  assert.ok(C);
  for (const name of ['stepSignature', 'prefixKeys', 'createPipelineCache']) {
    assert.equal(typeof C[name], 'function', name);
  }
});

check('подпись шага не зависит от порядка параметров', () => {
  const a = C.stepSignature(step('dither.ordered', { matrix: 8, strength: 1 }));
  const b = C.stepSignature(step('dither.ordered', { strength: 1, matrix: 8 }));
  assert.equal(a, b);
  const c = C.stepSignature(step('dither.ordered', { matrix: 4, strength: 1 }));
  assert.notEqual(a, c);
});

check('подпись учитывает выключенность, прозрачность, смешивание и маску', () => {
  const base = step('retro.vhs', { jitter: 1 });
  const variants = [
    Object.assign({}, base, { enabled: false }),
    Object.assign({}, base, { opacity: 0.5 }),
    Object.assign({}, base, { blend: 'multiply' }),
    Object.assign({}, base, { mask: { x: 1, y: 2, w: 3, h: 4 } })
  ];
  const signatures = new Set([base].concat(variants).map((item) => C.stepSignature(item)));
  assert.equal(signatures.size, 5);
});

check('ключи префиксов цепляются от источника и масштаба', () => {
  const steps = [step('a'), step('b')];
  const keys1 = C.prefixKeys('src1', steps, { scale: 1 });
  const keys2 = C.prefixKeys('src2', steps, { scale: 1 });
  const keys3 = C.prefixKeys('src1', steps, { scale: 2 });
  assert.equal(keys1.length, 2);
  assert.notDeepEqual(keys1, keys2);
  assert.notDeepEqual(keys1, keys3);
  assert.deepEqual(C.prefixKeys('src1', steps, { scale: 1 }), keys1, 'детерминизм');
});

check('правка последнего шага не пересчитывает предыдущие', () => {
  const cache = C.createPipelineCache({ entries: 8 });
  const steps = [step('a'), step('b'), step('c')];
  const first = runWithCache(cache, 'src', steps);
  assert.equal(first.executed, 3);

  const edited = [step('a'), step('b'), step('c', { level: 2 })];
  const second = runWithCache(cache, 'src', edited);
  assert.equal(second.executed, 1, 'должен выполниться только последний шаг');
  assert.equal(second.startIndex, 2);

  const third = runWithCache(cache, 'src', [step('a'), step('b2'), step('c', { level: 2 })]);
  assert.equal(third.executed, 2, 'правка среднего шага — считаем с него');

  const fourth = runWithCache(cache, 'src', [step('a2'), step('b2')]);
  assert.equal(fourth.executed, 2, 'правка первого шага — считаем всё');
});

check('смена источника и масштаба сбрасывает попадания', () => {
  const cache = C.createPipelineCache({ entries: 8 });
  const steps = [step('a'), step('b')];
  runWithCache(cache, 'src1', steps, { scale: 1 });
  const otherSource = runWithCache(cache, 'src2', steps, { scale: 1 });
  assert.equal(otherSource.executed, 2);
  const otherScale = runWithCache(cache, 'src1', steps, { scale: 2 });
  assert.equal(otherScale.executed, 2);
});

check('повторный рендер того же состояния ничего не считает', () => {
  const cache = C.createPipelineCache({ entries: 4 });
  const steps = [step('a'), step('b')];
  runWithCache(cache, 'src', steps);
  const repeat = runWithCache(cache, 'src', steps);
  assert.equal(repeat.executed, 0);
  const stats = cache.stats();
  assert.equal(stats.hits, 1);
});

check('кэш помнит свежие записи и не растёт бесконечно', () => {
  const cache = C.createPipelineCache({ entries: 3 });
  for (let index = 0; index < 6; index += 1) {
    runWithCache(cache, `src${index}`, [step('a'), step('b'), step('c')]);
  }
  const stats = cache.stats();
  assert.equal(stats.size, 3, `в кэше ${stats.size} записей`);
});

check('кадры крупнее лимита не кешируются', () => {
  const cache = C.createPipelineCache({ entries: 4, maxPixels: 64 });
  const keys = C.prefixKeys('src', [step('a')]);
  assert.equal(cache.store(keys, 0, frame(8, 8)), true);
  assert.equal(cache.store(keys, 0, frame(16, 16)), false);
  assert.equal(cache.stats().skipped, 1);
});

check('очистка обнуляет кэш и статистику', () => {
  const cache = C.createPipelineCache({ entries: 4 });
  runWithCache(cache, 'src', [step('a')]);
  cache.clear();
  const after = JSON.parse(JSON.stringify(cache.stats()));
  assert.deepEqual(after, {
    size: 0, hits: 0, misses: 0, stored: 0, skipped: 0, evicted: 0,
    limit: 4, limitPixels: C.DEFAULT_MAX_TOTAL_PIXELS, bytes: 0
  });
});

check('ключ префикса различает глобальные маски', () => {
  const steps = [step('a')];
  const none = C.prefixKeys('src', steps, { scale: 1, globalMask: null });
  const first = C.prefixKeys('src', steps, { scale: 1, globalMask: { shape: 'rect', x: 0, y: 0, w: 1, h: 1 } });
  const second = C.prefixKeys('src', steps, { scale: 1, globalMask: { shape: 'rect', x: 0, y: 0, w: 0.5, h: 1 } });
  assert.notDeepEqual(first, none);
  assert.notDeepEqual(first, second, 'разные маски не должны делить кэш');
  const reordered = C.prefixKeys('src', steps, { scale: 1, globalMask: { h: 1, w: 1, y: 0, x: 0, shape: 'rect' } });
  assert.deepEqual(first, reordered, 'порядок ключей маски не важен');
});

check('вытеснение идёт по последнему обращению (LRU), а не по вставке', () => {
  const cache = C.createPipelineCache({ entries: 2, maxTotalPixels: 1000 });
  const [a] = C.prefixKeys('src', [step('a')]);
  const [b] = C.prefixKeys('src', [step('b')]);
  const [c] = C.prefixKeys('src', [step('c')]);
  assert.equal(cache.store([a], 0, frame()), true);
  assert.equal(cache.store([b], 0, frame()), true);
  cache.plan([a]);
  cache.store([c], 0, frame());
  assert.equal(cache.plan([a]).cached, true, 'A использован только что — должен остаться');
  assert.equal(cache.plan([b]).cached, false, 'B вытеснен');
});

check('суммарный бюджет кадров ограничивает кэш', () => {
  const cache = C.createPipelineCache({ entries: 10, maxTotalPixels: 128 });
  const keys = (name) => C.prefixKeys('src', [step(name)]);
  assert.equal(cache.store(keys('a'), 0, frame(8, 8)), true);
  assert.equal(cache.store(keys('b'), 0, frame(8, 8)), true);
  assert.equal(cache.store(keys('c'), 0, frame(8, 8)), true);
  const stats = cache.stats();
  assert.equal(stats.size, 2);
  assert.ok(stats.bytes <= 128 * 4, `bytes=${stats.bytes}`);
  assert.equal(stats.evicted, 1);
});

check('повторная запись того же ключа не удваивает бюджет', () => {
  const cache = C.createPipelineCache({ entries: 4, maxTotalPixels: 64 });
  const keys = C.prefixKeys('src', [step('a')]);
  assert.equal(cache.store(keys, 0, frame(8, 8)), true);
  assert.equal(cache.store(keys, 0, frame(8, 8)), true);
  assert.equal(cache.stats().bytes, 256);
  assert.equal(cache.stats().size, 1);
});

if (failures) {
  console.error(`cache tests: ${failures} failure(s)`);
  process.exit(1);
}
console.log('cache tests: PASS');

// Phase 3: подпись шага не зависит от его названия — переименование не сбрасывает кэш.
{
  const base = { effect: 'dither.ordered', params: { matrix: 8, strength: 1 }, opacity: 1, blend: 'normal' };
  const first = C.stepSignature(base);
  const renamed = C.stepSignature(Object.assign({}, base, { label: 'Мой слой' }));
  check('label не участвует в подписи кэша', () => assert.equal(first, renamed));
}


