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

test('all 19 effects keep dimensions and write finite bytes', () => {
  assert.equal(A.effectIds.length, 19);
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

test('13 palettes are available and no effect is an alias', () => {
  assert.equal(Object.keys(A.palettes).length, 13);
  assert.equal(new Set(A.effectIds).size, A.effectIds.length);
  for (const id of A.effectIds) {
    assert.equal(typeof A.effects[id].apply, 'function', id);
    assert.ok(A.effects[id].params.length > 0, id);
  }
});
