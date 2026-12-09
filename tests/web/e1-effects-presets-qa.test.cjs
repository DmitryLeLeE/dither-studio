/* E1 QA: полное покрытие 63 эффектов и 99 пресетов на 5 типах тестовых изображений. */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function loadDSA() {
  const sandbox = {
    self: {},
    console,
    Math,
    performance: require('node:perf_hooks').performance,
    Uint8Array,
    Uint8ClampedArray,
    Uint16Array,
    Int32Array,
    Float32Array,
    Float64Array
  };
  sandbox.self = sandbox;
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  for (const f of ['color-core.js', 'blue-noise.js', 'algorithms.js', 'palettes.js', 'presets-model.js']) {
    const filePath = path.join(__dirname, '..', '..', 'docs', 'app', f);
    if (fs.existsSync(filePath)) {
      vm.runInContext(fs.readFileSync(filePath, 'utf8'), sandbox, { filename: f });
    }
  }
  return sandbox;
}

const APP = loadDSA();
const DSA = APP.DSA;

function makeFixtures(w = 48, h = 48) {
  const mk = (fn) => {
    const data = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < w; x += 1) {
        const i = (y * w + x) * 4;
        const [r, g, b, a] = fn(x, y, w, h);
        data[i] = r; data[i + 1] = g; data[i + 2] = b; data[i + 3] = a;
      }
    }
    return { width: w, height: h, data };
  };

  return {
    portrait: mk((x, y, W, H) => {
      const dx = (x - W * 0.5) / (W * 0.35);
      const dy = (y - H * 0.45) / (H * 0.4);
      const d = Math.min(1, Math.hypot(dx, dy));
      return [Math.round(235 - d * 120), Math.round(185 - d * 110), Math.round(155 - d * 95), 255];
    }),
    landscape: mk((x, y, W, H) => {
      if (y < H * 0.5) {
        const t = y / (H * 0.5);
        return [Math.round(90 + t * 80), Math.round(150 + t * 60), Math.round(235 - t * 20), 255];
      }
      const g = 70 + ((x * 7 + y * 13) % 90);
      return [Math.round(g * 0.6), g, Math.round(g * 0.4), 255];
    }),
    details: mk((x, y) => {
      const v = Math.round(128 + 120 * Math.sin(x * 1.3) * Math.cos(y * 1.1));
      return [v, 255 - v, (x * 19 + y * 23) & 255, 255];
    }),
    geometry: mk((x, y) => {
      const line = (x % 8 === 0) || (y % 8 === 0) || (Math.abs(x - y) < 2);
      return line ? [15, 15, 20, 255] : [245, 245, 240, 255];
    }),
    transparentPng: mk((x, y, W, H) => {
      const a = x < W / 3 ? 0 : x < (2 * W) / 3 ? 128 : 255;
      return [Math.round((x / W) * 255), Math.round((y / H) * 255), 180, a];
    })
  };
}

test('All 63 effects and 9 categories are registered with unique IDs and valid params', () => {
  const ids = DSA.effectIds;
  assert.equal(ids.length, 63, `Expected 63 effects, got ${ids.length}`);
  assert.equal(new Set(ids).size, 63, 'Duplicate effect IDs found');
  assert.equal(DSA.categories.length, 9, `Expected 9 categories, got ${DSA.categories.length}`);
  for (const id of ids) {
    assert.ok(DSA.effects[id], `Missing effect definition for ${id}`);
    assert.equal(typeof DSA.effects[id].apply, 'function');
  }
});

function loadWebPresets() {
  const appPath = path.join(__dirname, '..', '..', 'docs', 'app', 'app.js');
  const appSource = fs.readFileSync(appPath, 'utf8');
  const start = appSource.indexOf('  const PRESETS = {');
  const end = appSource.indexOf('  const state = {', start);
  assert.ok(start > 0 && end > start, 'PRESETS block not found in docs/app/app.js');
  const presetsSource = appSource.slice(start, end).trim();
  const presets = new Function(`${presetsSource.replace(/;\s*$/, '')}; return PRESETS;`)();
  assert.ok(presets && typeof presets === 'object', 'Failed to evaluate PRESETS from app.js');
  return presets;
}

test('All 99 presets have unique IDs and reference valid registered effects', () => {
  const webPresets = loadWebPresets();
  const keys = Object.keys(webPresets);
  assert.equal(keys.length, 99, `Expected 99 presets, got ${keys.length}`);
  assert.equal(new Set(keys).size, keys.length, 'Duplicate preset keys');

  for (const key of keys) {
    const p = webPresets[key];
    assert.ok(p && typeof p === 'object', `Invalid preset entry ${key}`);
    const title = p.label || p.name;
    assert.ok(typeof title === 'string' && title.length > 0, `Preset ${key} missing label/name`);
    assert.ok(typeof p.category === 'string' && p.category.length > 0, `Preset ${key} missing category`);
    assert.ok(Array.isArray(p.steps) && p.steps.length > 0, `Preset ${key} has no steps`);
    for (const step of p.steps) {
      const effectId = Array.isArray(step) ? step[0] : step.effect;
      const params = Array.isArray(step) ? (step[1] || {}) : (step.params || {});
      assert.ok(DSA.hasEffect(effectId), `Preset ${key} references unknown effect ${effectId}`);
      const defaults = DSA.defaults(effectId);
      for (const paramName of Object.keys(params)) {
        assert.ok(
          Object.prototype.hasOwnProperty.call(defaults, paramName),
          `Preset ${key}: effect ${effectId} has unknown param ${paramName}`
        );
      }
    }
  }

  const webOnlyPresets = JSON.parse(fs.readFileSync(path.join(__dirname, 'web-only-presets.json'), 'utf8'));
  const list = Array.isArray(webOnlyPresets) ? webOnlyPresets : (webOnlyPresets.presets || Object.values(webOnlyPresets));
  assert.ok(list.length > 0, 'web-only-presets.json must not be empty');
  for (const key of list) {
    assert.ok(Object.prototype.hasOwnProperty.call(webPresets, key), `web-only preset ${key} missing in app.js PRESETS`);
  }
});

test('All 63 effects produce finite valid RGBA without NaN/Infinity across 5 image categories', () => {
  const fixtures = makeFixtures(48, 48);
  const fixtureNames = Object.keys(fixtures);

  for (const id of DSA.effectIds) {
    const params = DSA.defaults(id);
    for (const fname of fixtureNames) {
      const img = fixtures[fname];
      const out = DSA.applyPipeline(img, [{ effect: id, params }], { scale: 1 });
      assert.equal(out.width, img.width, `${id} on ${fname}: width mismatch`);
      assert.equal(out.height, img.height, `${id} on ${fname}: height mismatch`);
      assert.equal(out.data.length, img.data.length, `${id} on ${fname}: buffer length mismatch`);
      for (let i = 0; i < out.data.length; i += 17) {
        const v = out.data[i];
        assert.ok(Number.isFinite(v) && v >= 0 && v <= 255, `${id} on ${fname}: invalid byte ${v} at ${i}`);
      }
    }
  }
});
