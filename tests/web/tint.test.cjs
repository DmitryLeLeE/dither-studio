/* Global tint math in the browser build (docs/app/tint.js). */
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const sandbox = { self: {} };
vm.createContext(sandbox);
const source = fs.readFileSync(path.join(__dirname, '..', '..', 'docs', 'app', 'tint.js'), 'utf8');
vm.runInContext(source, sandbox);
const TINT = sandbox.self.DS_TINT;

function grey(value) {
  const data = new Uint8ClampedArray(4 * 3);
  for (let i = 0; i < data.length; i += 4) {
    data[i] = value;
    data[i + 1] = value;
    data[i + 2] = value;
    data[i + 3] = 255;
  }
  return { width: 3, height: 1, data };
}

test('tint normalisation clamps opacity and rejects unknown modes', () => {
  const normalized = TINT.normalize({ enabled: true, opacity: 3, mode: 'nope' });
  assert.equal(normalized.opacity, 1);
  assert.equal(normalized.mode, 'color');
  assert.equal(TINT.normalize({}).enabled, false);
});

test('disabled tint returns the same buffer', () => {
  const image = grey(128);
  assert.equal(TINT.apply(image, { enabled: false }), image);
  assert.equal(TINT.apply(image, { enabled: true, opacity: 0 }), image);
});

test('multiply with red removes green and blue', () => {
  const image = grey(128);
  const out = TINT.apply(image, { enabled: true, color: '#ff0000', mode: 'multiply', opacity: 1 });
  assert.equal(out.data[0], 128);
  assert.equal(out.data[1], 0);
  assert.equal(out.data[2], 0);
  assert.equal(out.data[3], 255);
});

test('opacity blends halfway', () => {
  const image = grey(128);
  const out = TINT.apply(image, { enabled: true, color: '#ff0000', mode: 'multiply', opacity: 0.5 });
  assert.equal(out.data[1], 64);
});

test('color mode keeps luminance and tints the pixel', () => {
  const image = grey(102);
  const out = TINT.apply(image, { enabled: true, color: '#00d5ff', mode: 'color', opacity: 1 });
  const lum = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
  assert.ok(Math.abs(lum(out.data[0], out.data[1], out.data[2]) - 102) < 3);
  assert.ok(out.data[2] > out.data[0]);
});

test('parseHex supports short and full notation', () => {
  assert.deepEqual(TINT.parseHex('#0f0'), [0, 255, 0]);
  assert.deepEqual(TINT.parseHex('DE5A96'), [222, 90, 150]);
});
