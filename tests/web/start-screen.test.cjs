'use strict';

/*
 * Стартовый экран 2.6: чистая модель без DOM.
 *
 * Проверяется то, что реально ломается: демо-шаги должны существовать в
 * реестре и быть в допустимых пределах, картинка демо — детерминированной,
 * плотной по тону и непрозрачной, форматирование недавних проектов — без
 * «NaN» и «undefined».
 *
 *   node tests/web/start-screen.test.cjs
 */
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');

const root = path.join(__dirname, '..', '..');
const sourcePath = path.join(root, 'docs', 'app', 'start-screen.js');
const sourceText = fs.readFileSync(sourcePath, 'utf8');

const context = { console };
context.self = context;
vm.createContext(context);
vm.runInContext(fs.readFileSync(path.join(root, 'docs', 'app', 'algorithms.js'), 'utf8'), context, {
  filename: 'algorithms.js'
});
vm.runInContext(sourceText, context, { filename: 'start-screen.js' });

const A = context.DSA;
const S = context.DSA_START;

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

function sameBytes(left, right) {
  return Buffer.compare(Buffer.from(left), Buffer.from(right)) === 0;
}

function lumaStats(image) {
  const data = image.data;
  let sum = 0;
  let sumSq = 0;
  let count = 0;
  const levels = new Set();
  for (let index = 0; index < data.length; index += 4) {
    const luma = 0.2126 * data[index] + 0.7152 * data[index + 1] + 0.0722 * data[index + 2];
    sum += luma;
    sumSq += luma * luma;
    count += 1;
    levels.add(Math.round(luma));
  }
  const mean = sum / count;
  return { mean, std: Math.sqrt(Math.max(0, sumSq / count - mean * mean)), levels: levels.size };
}

function checkDemoSteps(demo) {
  demo.steps.forEach((step) => {
    const definition = A.effects[step.effect];
    assert.ok(definition, `${demo.id}: неизвестный эффект ${step.effect}`);
    const params = step.params || {};
    assert.equal(
      Object.keys(params).length,
      definition.params.length,
      `${demo.id}/${step.effect}: заданы не все параметры (${Object.keys(params).length} из ${definition.params.length})`
    );
    Object.keys(params).forEach((key) => {
      const param = definition.params.find((entry) => entry.key === key);
      assert.ok(param, `${demo.id}/${step.effect}: параметра ${key} нет в реестре`);
      const value = params[key];
      if (param.type === 'range' || param.type === 'int') {
        const number = Number(value);
        assert.ok(Number.isFinite(number), `${demo.id}/${step.effect}.${key}: не число`);
        if (param.type === 'int') assert.ok(Number.isInteger(number), `${demo.id}/${step.effect}.${key}: не целое`);
        if (param.min != null) assert.ok(number >= param.min, `${demo.id}/${step.effect}.${key} < min (${param.min})`);
        if (param.max != null) assert.ok(number <= param.max, `${demo.id}/${step.effect}.${key} > max (${param.max})`);
      } else if (param.type === 'choice') {
        const options = (param.options || []).map((option) => (Array.isArray(option) ? option[0] : option));
        assert.ok(options.includes(value), `${demo.id}/${step.effect}.${key}: «${value}» нет среди вариантов`);
      } else if (param.type === 'color') {
        assert.match(String(value), /^#[0-9a-fA-F]{6}$/, `${demo.id}/${step.effect}.${key}: не hex-цвет`);
      } else if (param.type === 'bool') {
        assert.equal(typeof value, 'boolean', `${demo.id}/${step.effect}.${key}: не bool`);
      }
    });
  });
}

check('модуль экспортирует модель', () => {
  assert.equal(typeof S, 'object');
  assert.equal(typeof S.demoImage, 'function');
  assert.equal(typeof S.recentProjects, 'function');
  assert.equal(typeof S.demoById, 'function');
  assert.equal(S.DEMOS.length, 6, 'демо должно быть шесть');
  assert.equal(S.ONBOARDING.length, 5, 'подсказок должно быть пять');
});

check('модель не использует Math.random', () => {
  assert.ok(!/Math\.random/.test(sourceText), 'в файле есть Math.random — демо перестанет быть воспроизводимым');
});

check('шесть демо с уникальными id и заголовками', () => {
  const ids = S.DEMOS.map((demo) => demo.id);
  const titles = S.DEMOS.map((demo) => demo.title);
  assert.equal(new Set(ids).size, 6);
  assert.equal(new Set(titles).size, 6);
  ['risograph-poster', 'vintage-newspaper', 'gameboy-portrait', 'stipple-illustration', 'experimental-glitch', 'engraving-landscape']
    .forEach((id) => assert.ok(ids.includes(id), `нет демо ${id}`));
  S.DEMOS.forEach((demo) => {
    assert.ok(demo.title.length > 2, `${demo.id}: нет заголовка`);
    assert.ok(demo.description.length > 20, `${demo.id}: нет описания`);
  });
});

check('у каждого демо 2–4 шага с полными параметрами из реестра', () => {
  S.DEMOS.forEach((demo) => {
    assert.ok(demo.steps.length >= 2 && demo.steps.length <= 4, `${demo.id}: шагов ${demo.steps.length}`);
    checkDemoSteps(demo);
  });
});

check('палитра демо — 4–6 hex-цветов', () => {
  S.DEMOS.forEach((demo) => {
    assert.ok(Array.isArray(demo.palette), `${demo.id}: нет палитры`);
    assert.ok(demo.palette.length >= 4 && demo.palette.length <= 6, `${demo.id}: цветов ${demo.palette.length}`);
    demo.palette.forEach((hex) => assert.match(String(hex), /^#[0-9a-fA-F]{6}$/, `${demo.id}: «${hex}» не hex`));
    assert.equal(new Set(demo.palette.map((hex) => hex.toUpperCase())).size, demo.palette.length, `${demo.id}: цвета повторяются`);
  });
});

check('demoImage детерминирован: тот же вход — те же байты', () => {
  S.DEMOS.forEach((demo) => {
    const first = S.demoImage(demo.id, 160, 120);
    const second = S.demoImage(demo.id, 160, 120);
    assert.equal(first.width, 160);
    assert.equal(first.height, 120);
    assert.ok(sameBytes(first.data, second.data), `${demo.id}: два вызова дали разные пиксели`);
  });
  // Разные размеры одного демо считаются независимо, но тоже воспроизводимо.
  const small = S.demoImage('stipple-illustration', 96, 72);
  const smallAgain = S.demoImage('stipple-illustration', 96, 72);
  assert.ok(sameBytes(small.data, smallAgain.data));
});

check('демо отличаются друг от друга', () => {
  const signatures = S.DEMOS.map((demo) => {
    const image = S.demoImage(demo.id, 96, 72);
    let hash = 0;
    for (let index = 0; index < image.data.length; index += 41) hash = (hash * 31 + image.data[index]) >>> 0;
    return hash;
  });
  assert.equal(new Set(signatures).size, 6, 'два демо рисуют одинаковую картинку');
});

check('размер, длина данных и альфа корректны', () => {
  S.DEMOS.forEach((demo) => {
    const image = S.demoImage(demo.id, 144, 108);
    assert.equal(image.width, 144);
    assert.equal(image.height, 108);
    assert.equal(Object.prototype.toString.call(image.data), '[object Uint8ClampedArray]', `${demo.id}: данные не Uint8ClampedArray`);
    assert.equal(image.data.length, 144 * 108 * 4, `${demo.id}: неверная длина буфера`);
    for (let index = 3; index < image.data.length; index += 4) {
      if (image.data[index] !== 255) throw new Error(`${demo.id}: непрозрачность сломана на пикселе ${(index - 3) / 4}`);
    }
  });
});

check('изображение не пустое: контраст и число тонов', () => {
  S.DEMOS.forEach((demo) => {
    [160, 96].forEach((side) => {
      const image = S.demoImage(demo.id, side, Math.round((side * 3) / 4));
      const stats = lumaStats(image);
      assert.ok(stats.std > 8, `${demo.id} ${side}px: std ${stats.std.toFixed(1)} ≤ 8 — кадр плоский`);
      assert.ok(stats.levels > 16, `${demo.id} ${side}px: тонов всего ${stats.levels}`);
      assert.ok(stats.mean > 8 && stats.mean < 247, `${demo.id}: кадр вырожденный (mean ${stats.mean.toFixed(1)})`);
    });
  });
});

check('demoImage терпит неизвестный id и крайние размеры', () => {
  const fallback = S.demoImage('нет-такого-демо', 64, 64);
  assert.equal(fallback.width, 64);
  assert.equal(fallback.height, 64);
  assert.equal(fallback.data.length, 64 * 64 * 4);
  const tiny = S.demoImage('experimental-glitch', 1, 1);
  assert.ok(tiny.width >= 8 && tiny.height >= 8, 'слишком маленький размер не поднят до минимума');
});

check('шаги демо работают в настоящем пайплайне', () => {
  S.DEMOS.forEach((demo) => {
    const image = S.demoImage(demo.id, 120, 90);
    const before = new Uint8ClampedArray(image.data);
    const result = A.applyPipeline(image, demo.steps, { scale: 1 });
    assert.equal(result.width, 120);
    assert.equal(result.height, 90);
    let changed = 0;
    for (let index = 0; index < result.data.length; index += 4) {
      if (result.data[index] !== before[index] ||
        result.data[index + 1] !== before[index + 1] ||
        result.data[index + 2] !== before[index + 2]) changed += 1;
    }
    const ratio = changed / (120 * 90);
    assert.ok(ratio > 0.5, `${demo.id}: пайплайн изменил только ${(ratio * 100).toFixed(1)}% пикселей`);
  });
});

check('recentProjects форматирует дату, размер и шаги', () => {
  const now = new Date(2026, 11, 5, 15, 0, 0).getTime();
  const rows = S.recentProjects([
    { id: 'a', name: 'Постер', updated: new Date(2026, 11, 5, 9, 30, 0).getTime(), width: 1920, height: 1080, steps: 3 },
    { id: 'b', sourceName: 'scan.png', updated: new Date(2026, 11, 4, 18, 5, 0).getTime(), width: 800, height: 600, steps: 1 },
    { id: 'c', name: 'Old', updated: new Date(2026, 10, 28, 7, 45, 0).getTime(), steps: 22 },
    { id: 'd', name: 'Лишний', updated: now, steps: 2 }
  ], now);
  assert.equal(rows.length, 3, 'показываем не больше трёх недавних');
  assert.equal(rows[0].name, 'Постер');
  assert.equal(rows[0].meta, '3 шага · 1920×1080 · сегодня 09:30');
  assert.equal(rows[0].size, '1920×1080');
  assert.equal(rows[0].steps, 3);
  assert.equal(rows[1].name, 'scan.png', 'без name берём sourceName');
  assert.equal(rows[1].meta, '1 шаг · 800×600 · вчера 18:05');
  assert.equal(rows[2].meta, '22 шага · 28.11 07:45');
});

check('recentProjects: пустое хранилище и мусорные записи', () => {
  assert.equal(S.recentProjects([], Date.now()).length, 0);
  assert.equal(S.recentProjects(null, Date.now()).length, 0);
  const [row] = S.recentProjects([{ id: 7 }], Date.now());
  assert.equal(row.id, '7');
  assert.equal(row.name, 'Проект');
  assert.equal(row.steps, 0);
  assert.equal(row.size, '');
  assert.equal(row.when, 'без даты');
  assert.equal(row.meta, 'без даты');
});

check('formatBytes и formatPixels без NaN', () => {
  assert.equal(S.formatBytes(512), '512 Б');
  assert.equal(S.formatBytes(2048), '2,0 КБ');
  assert.equal(S.formatBytes(1572864), '1,5 МБ');
  assert.equal(S.formatBytes(0), '');
  assert.equal(S.formatBytes('мусор'), '');
  assert.equal(S.formatPixels(1920, 1080), '1920×1080');
  assert.equal(S.formatPixels(0, 0), '');
  assert.equal(S.formatPixels(undefined, 10), '');
});

check('подсказки идут по маршруту «открыть → эффект → маска → пресет → экспорт»', () => {
  const titles = S.ONBOARDING.map((step) => step.title);
  assert.deepEqual(Array.from(titles), ['Открыть изображение', 'Добавить эффект', 'Ограничить маской', 'Взять пресет', 'Экспортировать']);
  S.ONBOARDING.forEach((step) => assert.ok(step.text.length > 40, `${step.title}: слишком короткая подсказка`));
});

console.log(`\nstart-screen tests: ${failures ? 'FAIL' : 'PASS'} (${passes} ok, ${failures} fail)`);
process.exit(failures ? 1 : 0);
