'use strict';

/*
 * Project Showcase 2.6: чистая модель карточки работы.
 *
 *   node tests/web/showcase.test.cjs
 *
 * Проверяется геометрия шаблонов (блоки внутри холста), состав блоков
 * (2 картинки у «до/после», 4 у сетки, название у постера), выключаемая
 * подпись, палитра из синтетического ImageData и список эффектов, который
 * берётся только из существующих шагов стека.
 */
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');

const root = path.join(__dirname, '..', '..');
const context = { console };
context.self = context;
vm.createContext(context);
vm.runInContext(fs.readFileSync(path.join(root, 'docs', 'app', 'algorithms.js'), 'utf8'), context, {
  filename: 'algorithms.js'
});
vm.runInContext(fs.readFileSync(path.join(root, 'docs', 'app', 'showcase.js'), 'utf8'), context, {
  filename: 'showcase.js'
});
const A = context.DSA;
const SC = context.DSA_SHOWCASE;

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

function options(extra) {
  return Object.assign({
    size: 'wide',
    title: 'Яблоневый дом.png',
    description: 'Обложка главы: растровая печать и тёплая бумага.',
    effects: ['Диффузия ошибки', 'AM-растр', 'Дуотон'],
    palette: ['#1F1519', '#5A454D', '#A62B58', '#DCD1D6', '#FCFAFB'],
    signature: false
  }, extra || {});
}

/* Пять широких цветовых полос: квантование обязано вернуть пять цветов. */
function syntheticImage() {
  const width = 60;
  const height = 50;
  const bands = [
    [16, 16, 16],
    [96, 64, 48],
    [168, 32, 96],
    [220, 200, 160],
    [250, 250, 250]
  ];
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const band = bands[Math.min(bands.length - 1, Math.floor(x / (width / bands.length)))];
      const i = (y * width + x) * 4;
      data[i] = band[0];
      data[i + 1] = band[1];
      data[i + 2] = band[2];
      data[i + 3] = 255;
    }
  }
  return { width, height, data };
}

function blocksOf(plan, kind) {
  return plan.blocks.filter((block) => block.kind === kind);
}

check('модель экспортирует пять шаблонов и три размера', () => {
  assert.equal(typeof SC.layout, 'function');
  assert.equal(typeof SC.compose, 'function');
  assert.deepEqual(Array.from(SC.TEMPLATE_IDS).sort(), ['before_after', 'grid', 'palette', 'pipeline', 'poster']);
  assert.deepEqual(Array.from(SC.SIZES, (size) => `${size.width}x${size.height}`), ['1200x800', '1080x1350', '1600x900']);
});

check('layout каждого шаблона держит блоки внутри холста', () => {
  SC.TEMPLATES.forEach((template) => {
    SC.SIZES.forEach((size) => {
      const plan = SC.layout(template.id, options({ size: size.id }));
      assert.equal(plan.width, size.width, `${template.id}: ширина`);
      assert.equal(plan.height, size.height, `${template.id}: высота`);
      assert.ok(plan.blocks.length >= 4, `${template.id}: слишком мало блоков`);
      plan.blocks.forEach((block) => {
        const where = `${template.id}/${size.id} ${block.kind}`;
        assert.ok(Number.isFinite(block.x) && Number.isFinite(block.y), `${where}: координаты не числа`);
        assert.ok(block.x >= 0, `${where}: x < 0`);
        assert.ok(block.y >= 0, `${where}: y < 0`);
        assert.ok(block.x + block.w <= plan.width, `${where}: вылет вправо`);
        assert.ok(block.y + block.h <= plan.height, `${where}: вылет вниз`);
        assert.ok(block.w > 0 && block.h > 0, `${where}: пустой блок`);
      });
    });
  });
});

check('до/после: ровно два блока-картинки и подписи сторон', () => {
  const plan = SC.layout('before_after', options());
  const images = blocksOf(plan, 'image');
  assert.equal(images.length, 2);
  assert.deepEqual(Array.from(images, (block) => block.slot), [0, 1]);
  const texts = blocksOf(plan, 'text').map((block) => block.text);
  assert.ok(texts.includes('Исходник'));
  assert.ok(texts.includes('Результат'));
});

check('сетка 2×2: четыре блока-картинки и четыре подписи', () => {
  const plan = SC.layout('grid', options({ labels: ['Исходник', 'AM-растр', 'Дуотон', 'Результат'] }));
  assert.equal(blocksOf(plan, 'image').length, 4);
  const labels = blocksOf(plan, 'text').map((block) => block.text);
  ['Исходник', 'AM-растр', 'Дуотон', 'Результат'].forEach((label) => {
    assert.ok(labels.includes(label), `нет подписи ${label}`);
  });
});

check('постер: название, описание и результат в рамке', () => {
  const plan = SC.layout('poster', options());
  const texts = blocksOf(plan, 'text');
  assert.ok(texts.some((block) => block.text === 'Яблоневый дом.png'), 'нет названия проекта');
  assert.ok(texts.some((block) => block.text.startsWith('Обложка главы')), 'нет описания');
  const images = blocksOf(plan, 'image');
  assert.equal(images.length, 1);
  assert.equal(images[0].frame, true, 'результат должен быть в рамке');
});

check('пайплайн: крупный результат и эффекты из опций', () => {
  const plan = SC.layout('pipeline', options());
  const images = blocksOf(plan, 'image');
  assert.equal(images.length, 1);
  assert.equal(images[0].slot, 1);
  const texts = blocksOf(plan, 'text').map((block) => block.text);
  ['Диффузия ошибки', 'AM-растр', 'Дуотон'].forEach((name) => {
    assert.ok(texts.includes(name), `нет эффекта ${name}`);
  });
});

check('пустой стек не ломает пайплайн', () => {
  const plan = SC.layout('pipeline', options({ effects: [] }));
  assert.equal(blocksOf(plan, 'image').length, 1);
  assert.ok(blocksOf(plan, 'text').some((block) => block.text.includes('Стек пуст')));
});

check('палитра: полоса из пяти цветов и hex-подписи', () => {
  const plan = SC.layout('palette', options());
  const swatches = blocksOf(plan, 'swatch');
  assert.equal(swatches.length, 5);
  assert.deepEqual(Array.from(swatches, (block) => block.color), ['#1F1519', '#5A454D', '#A62B58', '#DCD1D6', '#FCFAFB']);
  const texts = blocksOf(plan, 'text').map((block) => block.text);
  swatches.forEach((block) => assert.ok(texts.includes(block.color), `нет подписи ${block.color}`));
});

check('подпись «Dither Studio» выключена по умолчанию и включается флагом', () => {
  SC.TEMPLATES.forEach((template) => {
    const without = SC.layout(template.id, options({ signature: false }));
    assert.ok(!blocksOf(without, 'text').some((block) => block.text === 'Dither Studio'),
      `${template.id}: подпись появилась без согласия`);
    const withSignature = SC.layout(template.id, options({ signature: true }));
    assert.equal(blocksOf(withSignature, 'text').filter((block) => block.text === 'Dither Studio').length, 1,
      `${template.id}: подпись не появилась`);
  });
});

check('палитра из синтетического ImageData — пять hex-цветов', () => {
  const colors = SC.palette([], syntheticImage(), { count: 5 });
  assert.equal(colors.length, 5);
  assert.equal(new Set(colors).size, 5, 'цвета должны быть разными');
  colors.forEach((hex) => assert.match(hex, /^#[0-9A-F]{6}$/));
  const quantized = SC.quantize(syntheticImage(), 5);
  assert.equal(quantized.length, 5);
  assert.ok(quantized.includes('#A82060'), 'полоса (168,32,96) должна попасть в палитру');
});

check('палитра берёт hex из шагов: именованная палитра и свои цвета', () => {
  const steps = [
    { effect: 'dither.ordered', params: { palette: 'gameboy', ink: '#123456', paper: '#F0EAD6' } },
    { effect: 'halftone.am', params: { palette: 'custom', custom_palette: '#AA0000,#00AA00' } }
  ];
  const colors = SC.palette(steps, null, { count: 8, registry: A });
  assert.ok(colors.includes('#123456'), 'нет цвета ink');
  assert.ok(colors.includes('#F0EAD6'), 'нет цвета paper');
  assert.ok(colors.includes('#AA0000'), 'нет своего цвета');
  assert.ok(colors.includes(A.palettes.gameboy[0].toUpperCase()), 'нет цвета именованной палитры');
  const withoutColors = SC.palette(steps, syntheticImage(), { count: 5, registry: A });
  assert.equal(withoutColors.length, 5);
});

check('эффекты берутся только из существующих шагов стека', () => {
  const list = SC.effectList([
    { effect: 'dither.ordered', params: {} },
    { effect: 'nope.missing', params: {} },
    { effect: 'dither.ordered', params: {} }
  ], A);
  assert.deepEqual(Array.from(list, (item) => item.name), ['Байер']);
  assert.equal(SC.effectList([{ effect: 'color.grayscale', enabled: false }], A).length, 0);
  assert.equal(SC.effectList([], A).length, 0);
  assert.deepEqual(Array.from(SC.effectNames([{ effect: 'halftone.am' }, { effect: 'retro.vhs' }], A)),
    ['AM-растр', 'VHS']);
});

check('имя проекта — имя файла без расширения', () => {
  assert.equal(SC.projectName('frame_01.PNG'), 'frame 01');
  assert.equal(SC.projectName('C:\\\\work\\\\yablon House.jpg'), 'yablon House');
  assert.equal(SC.projectName('без расширения'), 'без расширения');
  assert.equal(SC.projectName(''), 'Без названия');
});

check('размер можно задать числом, а не только пресетом', () => {
  const plan = SC.layout('before_after', { width: 1500, height: 1000, title: 'Тест' });
  assert.equal(plan.width, 1500);
  assert.equal(plan.height, 1000);
  plan.blocks.forEach((block) => {
    assert.ok(block.x + block.w <= plan.width);
    assert.ok(block.y + block.h <= plan.height);
  });
});

check('пропорция кадра подтягивает блоки-картинки', () => {
  const plan = SC.layout('before_after', options({ aspect: 2 }));
  blocksOf(plan, 'image').forEach((block) => {
    assert.ok(Math.abs(block.h - Math.round(block.w / 2)) <= 1, 'блок должен повторять пропорцию кадра');
  });
  const poster = SC.layout('poster', options({ aspect: 1.5 }));
  const frame = blocksOf(poster, 'image')[0];
  assert.ok(frame.h <= Math.round(frame.w / 1.5) + 1, 'рамка постера выше пропорции кадра');
  const grid = SC.layout('grid', options({ aspect: 3 }));
  blocksOf(grid, 'image').forEach((block) => {
    assert.ok(Math.abs(block.h - Math.round(block.w / 3)) <= 1, 'плитка сетки должна повторять пропорцию кадра');
  });
});

check('compose без canvas возвращает null, а не падает', () => {
  assert.equal(SC.compose(null, SC.layout('poster', options())), null);
  assert.equal(SC.compose({}, null), null);
});

console.log(`\nshowcase tests: ${failures ? 'FAIL' : 'PASS'} (${passes} ok, ${failures} fail)`);
process.exit(failures ? 1 : 0);
