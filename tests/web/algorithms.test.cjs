'use strict';

/*
 * Node tests for the browser algorithm core.  They do not need a DOM or npm:
 *   node --test tests/web/algorithms.test.cjs
 */
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');
const assert = require('node:assert/strict');

const source = fs.readFileSync(path.join(__dirname, '..', '..', 'docs', 'app', 'algorithms.js'), 'utf8');
const context = { console, performance: { now: () => Date.now() } };
context.self = context;
vm.createContext(context);
vm.runInContext(source, context, { filename: 'algorithms.js' });
const A = context.DSA;

function gradient(width = 24, height = 18) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const i = (y * width + x) * 4;
      data[i] = Math.round((x / Math.max(1, width - 1)) * 255);
      data[i + 1] = Math.round((y / Math.max(1, height - 1)) * 255);
      data[i + 2] = Math.round(((x + y) / Math.max(1, width + height - 2)) * 255);
      data[i + 3] = 255;
    }
  }
  return { width, height, data };
}

test('every registered effect keeps dimensions and writes finite bytes', () => {
  // Число эффектов не хардкодим: реестр — источник правды, а полноту
  // покрытия проверяет parity.test.cjs (desktop-фикстуры + allowlist).
  assert.ok(A.effectIds.length >= 33, `эффектов ${A.effectIds.length}, ожидалось не меньше 33`);
  for (const id of A.effectIds) {
    const image = gradient(24, 18);
    const result = A.applyPipeline(image, [{ effect: id, params: A.defaults(id), enabled: true }], { scale: 1 });
    assert.equal(result.width, 24, id);
    assert.equal(result.height, 18, id);
    assert.equal(result.data.length, 24 * 18 * 4, id);
    assert.ok(result.data.every((value) => Number.isFinite(value)), id);
  }
});

test('all effects survive 1x1 and transparent pixels', () => {
  for (const id of A.effectIds) {
    const image = { width: 1, height: 1, data: new Uint8ClampedArray([12, 34, 56, 0]) };
    const result = A.applyPipeline(image, [{ effect: id, params: A.defaults(id), enabled: true }], { scale: 1 });
    assert.equal(result.data.length, 4, id);
    assert.equal(result.data[3], 0, id);
  }
});

test('Riemersma is deterministic and stays inside the palette', () => {
  const image = gradient(32, 24);
  const params = A.defaults('dither.error_diffusion');
  params.algorithm = 'riemersma';
  params.palette = 'gameboy';
  const first = A.applyPipeline(image, [{ effect: 'dither.error_diffusion', params, enabled: true }], { scale: 1 });
  const second = A.applyPipeline(image, [{ effect: 'dither.error_diffusion', params, enabled: true }], { scale: 1 });
  assert.deepEqual(Array.from(first.data), Array.from(second.data));
  const allowed = new Set();
  for (const hex of A.palettes.gameboy) {
    const value = hex.replace('#', '');
    const r = parseInt(value.slice(0, 2), 16);
    const g = parseInt(value.slice(2, 4), 16);
    const b = parseInt(value.slice(4, 6), 16);
    allowed.add(`${r},${g},${b}`);
  }
  for (let i = 0; i < first.data.length; i += 4) {
    assert.ok(allowed.has(`${first.data[i]},${first.data[i + 1]},${first.data[i + 2]}`), `pixel ${i}`);
  }
});

test('ordered dithering uses only the selected palette', () => {
  const result = A.applyPipeline(gradient(), [{
    effect: 'dither.ordered',
    params: A.defaults('dither.ordered'),
    enabled: true
  }], { scale: 1 });
  const allowed = new Set(A.palettes['1bit'].map((hex) => {
    const value = hex.replace('#', '');
    return [
      parseInt(value.slice(0, 2), 16),
      parseInt(value.slice(2, 4), 16),
      parseInt(value.slice(4, 6), 16)
    ].join(',');
  }));
  for (let i = 0; i < result.data.length; i += 4) {
    assert.ok(allowed.has(`${result.data[i]},${result.data[i + 1]},${result.data[i + 2]}`));
  }
});

test('pipeline can be disabled, ordered, and does not mutate input', () => {
  const image = gradient(20, 14);
  const before = Array.from(image.data);
  const result = A.applyPipeline(image, [
    { effect: 'retro.posterize', params: { levels: 4 }, enabled: true },
    { effect: 'color.grayscale', params: { amount: 1 }, enabled: true },
    { effect: 'glitch.noise', params: { amount: 0.5, seed: 1 }, enabled: false }
  ], { scale: 1 });
  assert.equal(result.data.length, image.data.length);
  assert.deepEqual(Array.from(image.data), before);
  assert.ok(result.data.some((value, index) => index % 4 !== 3 && value !== image.data[index]));
});

test('28 palettes are available and no effect is an alias', () => {
  // 13 палитр было до 2.5.0; в 2.5 добавлены 15 тематических наборов
  // (портативные консоли, аркада и неон, плёнка и ризо, монохром, земля,
  // экспериментальные). Число берём из реестра, но фиксируем нижнюю границу:
  // «палитры пропали» — это регрессия, её должен ловить тест.
  assert.equal(Object.keys(A.palettes).length, 28);
  assert.equal(new Set(A.effectIds).size, A.effectIds.length);
  for (const id of A.effectIds) {
    assert.equal(typeof A.effects[id].apply, 'function', id);
    assert.ok(A.effects[id].params.length > 0, id);
  }
});

test('film effect is deterministic and changes pixels', () => {
  const image = {
    width: 32,
    height: 24,
    data: new Uint8ClampedArray(32 * 24 * 4).map((_, index) => (index % 4 === 3 ? 255 : (index * 7) % 256))
  };
  const params = { ...A.defaults('retro.film'), grain: 0.2, halation: 0.5, seed: 7 };
  const first = A.applyPipeline(image, [{ effect: 'retro.film', params, enabled: true }], { scale: 1 });
  const second = A.applyPipeline(image, [{ effect: 'retro.film', params, enabled: true }], { scale: 1 });
  assert.deepEqual(Array.from(first.data), Array.from(second.data));
  assert.notDeepEqual(Array.from(first.data), Array.from(image.data));
});

test('new print, retro and glitch effects are deterministic', () => {
  const image = gradient(48, 36);
  for (const id of [
    'halftone.riso', 'retro.lcd', 'glitch.datamosh', 'glitch.jpeg',
    'dither.random', 'halftone.fm', 'retro.crt_mask', 'retro.chromatic',
    'retro.vignette', 'glitch.block_displace'
  ]) {
    const params = A.defaults(id);
    const first = A.applyPipeline(image, [{ effect: id, params, enabled: true }], { scale: 1 });
    const second = A.applyPipeline(image, [{ effect: id, params, enabled: true }], { scale: 1 });
    assert.deepEqual(Array.from(first.data), Array.from(second.data), id);
    assert.equal(first.data.length, image.data.length, id);
  }
});

test('riso prints paper on white and keeps its two inks', () => {
  const white = { width: 40, height: 40, data: new Uint8ClampedArray(40 * 40 * 4).fill(255) };
  const params = A.defaults('halftone.riso');
  params.grain = 0;
  const result = A.applyPipeline(white, [{ effect: 'halftone.riso', params, enabled: true }], { scale: 1 });
  assert.deepEqual(Array.from(result.data.slice(0, 3)), [0xF5, 0xEF, 0xE2]);
});

test('lcd quantizes to the DMG palette without glow', () => {
  const image = gradient(40, 40);
  const params = A.defaults('retro.lcd');
  params.grid = 0;
  params.ghost = 0;
  params.glow = 0;
  const result = A.applyPipeline(image, [{ effect: 'retro.lcd', params, enabled: true }], { scale: 1 });
  const allowed = new Set(['15,56,15', '48,98,48', '139,172,15', '155,188,15']);
  for (let i = 0; i < result.data.length; i += 4) {
    assert.ok(allowed.has(`${result.data[i]},${result.data[i + 1]},${result.data[i + 2]}`), `pixel ${i}`);
  }
});

test('pixel scale makes ordered dithering chunky', () => {
  const image = gradient(400, 400);
  const params = A.defaults('dither.ordered');
  params.pixel = 10; // 10 px at the 1000 px reference = 4 px here
  const result = A.applyPipeline(image, [{ effect: 'dither.ordered', params, enabled: true }], { scale: 1 });
  // Every 4x4 block must be a solid colour after upscaling.
  for (let by = 0; by < 400; by += 4) {
    for (let bx = 0; bx < 400; bx += 4) {
      const first = (by * 400 + bx) * 4;
      for (let y = by; y < by + 4; y += 1) {
        for (let x = bx; x < bx + 4; x += 1) {
          const i = (y * 400 + x) * 4;
          assert.equal(result.data[i], result.data[first]);
          assert.equal(result.data[i + 1], result.data[first + 1]);
          assert.equal(result.data[i + 2], result.data[first + 2]);
        }
      }
    }
  }
});

test('remaining desktop effects behave distinctly', () => {
  const image = gradient(40, 32);
  const apply = (id, overrides) => A.applyPipeline(image, [{
    effect: id,
    params: Object.assign(A.defaults(id), overrides || {}),
    enabled: true
  }], { scale: 1 });

  const vignette = apply('retro.vignette', { strength: 1, radius: 0.2, softness: 0.2 });
  const mid = (32 * 20 + 20) * 4;
  assert.ok(vignette.data[mid] > vignette.data[0], 'centre must stay brighter than corner');
  assert.notDeepEqual(Array.from(apply('retro.chromatic', { offset: 6 }).data), Array.from(image.data));
  assert.notDeepEqual(Array.from(apply('retro.crt_mask', { strength: 0.8 }).data), Array.from(image.data));
  assert.notDeepEqual(Array.from(apply('glitch.block_displace', { count: 6, block_size: 16, offset: 24 }).data), Array.from(image.data));

  const fm = apply('halftone.fm');
  const colors = new Set();
  for (let i = 0; i < fm.data.length; i += 4) colors.add(`${fm.data[i]},${fm.data[i + 1]},${fm.data[i + 2]}`);
  assert.ok(colors.size <= 2, 'FM halftone is one ink on one paper');

  const first = apply('dither.random', { seed: 4 });
  const second = apply('dither.random', { seed: 4 });
  assert.deepEqual(Array.from(first.data), Array.from(second.data));
});

test('datamosh moves blocks and cmyk accepts GCR limits', () => {
  const image = gradient(48, 36);
  const moved = A.applyPipeline(image, [{
    effect: 'glitch.datamosh',
    params: Object.assign(A.defaults('glitch.datamosh'), { block: 24, intensity: 1, smear: 0.5, seed: 5 }),
    enabled: true
  }], { scale: 1 });
  assert.notDeepEqual(Array.from(moved.data), Array.from(image.data));
  for (const limit of [100, 300]) {
    const cmyk = A.applyPipeline(image, [{
      effect: 'halftone.cmyk',
      params: Object.assign(A.defaults('halftone.cmyk'), { black: 0.7, ink_limit: limit }),
      enabled: true
    }], { scale: 1 });
    assert.equal(cmyk.data.length, image.data.length);
    assert.ok(Array.from(cmyk.data).every((value) => Number.isFinite(value)));
  }
});

test('custom and adaptive palettes are honoured', () => {
  const image = gradient(32, 24);
  const custom = A.defaults('dither.error_diffusion');
  custom.palette = 'custom';
  custom.custom_palette = '#FF0000,#00FF00';
  let result = A.applyPipeline(image, [{ effect: 'dither.error_diffusion', params: custom, enabled: true }], { scale: 1 });
  const allowed = new Set(['255,0,0', '0,255,0']);
  for (let i = 0; i < result.data.length; i += 4) {
    assert.ok(allowed.has(`${result.data[i]},${result.data[i + 1]},${result.data[i + 2]}`));
  }

  const adaptive = A.defaults('dither.ordered');
  adaptive.palette = 'adaptive';
  adaptive.colors = 4;
  result = A.applyPipeline(image, [{ effect: 'dither.ordered', params: adaptive, enabled: true }], { scale: 1 });
  const colors = new Set();
  for (let i = 0; i < result.data.length; i += 4) {
    colors.add(`${result.data[i]},${result.data[i + 1]},${result.data[i + 2]}`);
  }
  assert.ok(colors.size >= 2 && colors.size <= 4, String(colors.size));
});

test('Oklab colour distance is deterministic and selectable', () => {
  const image = gradient(32, 24);
  const params = A.defaults('dither.error_diffusion');
  params.palette = 'gameboy';
  params.space = 'oklab';
  const first = A.applyPipeline(image, [{ effect: 'dither.error_diffusion', params, enabled: true }], { scale: 1 });
  const second = A.applyPipeline(image, [{ effect: 'dither.error_diffusion', params, enabled: true }], { scale: 1 });
  assert.deepEqual(Array.from(first.data), Array.from(second.data));
  const rgb = A.applyPipeline(image, [{ effect: 'dither.error_diffusion', params: { ...params, space: 'rgb' }, enabled: true }], { scale: 1 });
  assert.notDeepEqual(Array.from(first.data), Array.from(rgb.data));
});

test('grayscale methods match their definitions', () => {
  const image = { width: 1, height: 1, data: new Uint8ClampedArray([30, 90, 150, 255]) };
  const average = A.applyPipeline(image, [{ effect: 'color.grayscale', params: { method: 'average' }, enabled: true }], { scale: 1 });
  assert.equal(average.data[0], 90);
  const max = A.applyPipeline(image, [{ effect: 'color.grayscale', params: { method: 'max' }, enabled: true }], { scale: 1 });
  assert.equal(max.data[0], 150);
  const luminance = A.applyPipeline(image, [{ effect: 'color.grayscale', params: { method: 'luminance' }, enabled: true }], { scale: 1 });
  assert.ok(luminance.data[0] > 60 && luminance.data[0] < 100);
});

test('pixelate nearest differs from average', () => {
  const image = { width: 2, height: 2, data: new Uint8ClampedArray([0, 0, 0, 255, 255, 255, 255, 255, 0, 0, 0, 255, 255, 255, 255, 255]) };
  const average = A.applyPipeline(image, [{ effect: 'retro.pixelate', params: { block: 2, mode: 'average' }, enabled: true }], { scale: 1 });
  const nearest = A.applyPipeline(image, [{ effect: 'retro.pixelate', params: { block: 2, mode: 'nearest' }, enabled: true }], { scale: 1 });
  assert.equal(average.data[0], 128);
  assert.notEqual(nearest.data[0], average.data[0]);
});

test('scanline direction and channel shift modes change the right axis/channel', () => {
  const image = gradient(4, 4);
  const horizontal = A.applyPipeline(image, [{ effect: 'retro.scanlines', params: { ...A.defaults('retro.scanlines'), direction: 'horizontal', spacing: 3, thickness: 0.5, opacity: 1, softness: 0 }, enabled: true }], { scale: 1 });
  const vertical = A.applyPipeline(image, [{ effect: 'retro.scanlines', params: { ...A.defaults('retro.scanlines'), direction: 'vertical', spacing: 3, thickness: 0.5, opacity: 1, softness: 0 }, enabled: true }], { scale: 1 });
  assert.notDeepEqual(Array.from(horizontal.data), Array.from(vertical.data));
  const flat = { width: 4, height: 4, data: new Uint8ClampedArray(4 * 4 * 4).fill(200) };
  for (let i = 3; i < flat.data.length; i += 4) flat.data[i] = 255;
  const red = A.applyPipeline(flat, [{ effect: 'glitch.channel_shift', params: { offset: 1, angle: 0, mode: 'r' }, enabled: true }], { scale: 1 });
  assert.equal(red.data[1], 200);
  const blue = A.applyPipeline(flat, [{ effect: 'glitch.channel_shift', params: { offset: 1, angle: 0, mode: 'b' }, enabled: true }], { scale: 1 });
  assert.equal(blue.data[0], 200);
});

test('posterize dither and duotone tone controls have an effect', () => {
  const image = gradient(16, 16);
  const plain = A.applyPipeline(image, [{ effect: 'retro.posterize', params: { levels: 4, dither: 0 }, enabled: true }], { scale: 1 });
  const dithered = A.applyPipeline(image, [{ effect: 'retro.posterize', params: { levels: 4, dither: 0.5 }, enabled: true }], { scale: 1 });
  assert.notDeepEqual(Array.from(plain.data), Array.from(dithered.data));
  const flat = A.applyPipeline(image, [{ effect: 'retro.duotone', params: { shadow: '#000000', highlight: '#FFFFFF', contrast: 1, gamma: 1 }, enabled: true }], { scale: 1 });
  const contrast = A.applyPipeline(image, [{ effect: 'retro.duotone', params: { shadow: '#000000', highlight: '#FFFFFF', contrast: 2, gamma: 1 }, enabled: true }], { scale: 1 });
  assert.notDeepEqual(Array.from(flat.data), Array.from(contrast.data));
});

test('merged mask alpha is the pixel-wise maximum of its parts', () => {
  const width = 20;
  const height = 10;
  const left = { shape: 'rect', x: 0, y: 0, w: 0.5, h: 1, feather: 0, invert: false };
  const right = { shape: 'rect', x: 0.5, y: 0, w: 0.5, h: 1, feather: 0, invert: false };
  const a = A.maskAlphaField(left, width, height);
  const b = A.maskAlphaField(right, width, height);
  const union = A.maskAlphaField({ shape: 'group', parts: [left, right], feather: 0, invert: false }, width, height);
  assert.equal(union.length, width * height);
  for (let i = 0; i < union.length; i += 1) {
    assert.equal(union[i], Math.max(a[i], b[i]), `пиксель ${i}`);
    assert.ok(union[i] <= 1, 'объединение не складывает альфу');
  }
  const inverted = A.maskAlphaField({ shape: 'group', parts: [left, right], invert: true }, width, height);
  for (let i = 0; i < union.length; i += 1) {
    assert.ok(Math.abs(inverted[i] - (1 - union[i])) < 1e-6, `инверсия ${i}`);
  }
});

test('merged mask covers disjoint areas in one effect pass', () => {
  const image = gradient(24, 24);
  const left = { shape: 'rect', x: 0.0, y: 0.0, w: 0.3, h: 1, feather: 0, invert: false };
  const right = { shape: 'rect', x: 0.7, y: 0.0, w: 0.3, h: 1, feather: 0, invert: false };
  const mask = { shape: 'group', parts: [left, right], feather: 0, invert: false };
  const result = A.applyPipeline(image, [{ effect: 'color.grayscale', params: { mode: 'luma' }, enabled: true, mask }], { scale: 1 });
  const px = (x) => result.data[(12 * 24 + x) * 4];
  assert.equal(px(2), A.applyPipeline(image, [{ effect: 'color.grayscale', params: { mode: 'luma' }, enabled: true }], { scale: 1 }).data[(12 * 24 + 2) * 4], 'область покрыта');
  assert.equal(px(12), image.data[(12 * 24 + 12) * 4], 'между областями эффект не применяется');
});
