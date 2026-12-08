/* Benchmark D1.2: Legacy sRGB vs Linear Compositing vs Float32 color chain vs Mixed Pipeline (1080p и 4K). */
const { performance } = require('node:perf_hooks');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function loadDSA() {
  const sandbox = {
    self: {},
    console,
    Math,
    Uint8Array,
    Uint8ClampedArray,
    Uint16Array,
    Float32Array,
    Float64Array
  };
  sandbox.self = sandbox;
  vm.createContext(sandbox);
  for (const f of ['color-core.js', 'blue-noise.js', 'algorithms.js']) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'docs', 'app', f), 'utf8'), sandbox);
  }
  return sandbox.DSA;
}

const DSA = loadDSA();

function measure(name, fn) {
  fn(); // warmup
  const t0 = performance.now();
  fn();
  const dt = performance.now() - t0;
  return { name, ms: Number(dt.toFixed(2)) };
}

function benchResolution(label, width, height) {
  const len = width * height * 4;
  const data = new Uint8ClampedArray(len);
  for (let i = 0; i < len; i += 4) {
    data[i] = (i * 3) & 0xff;
    data[i + 1] = (i * 5) & 0xff;
    data[i + 2] = (i * 7) & 0xff;
    data[i + 3] = 200;
  }
  const img = { width, height, data };

  const colorChain = [
    { effect: 'color.levels', params: { black: 0.05, white: 0.95, gamma: 1.1 } },
    { effect: 'color.tone', params: { exposure: 0.4, contrast: 0.15, gamma: 1, saturation: 1.1 } },
    { effect: 'color.curves', params: { curve: { rgb: [[0, 0], [0.5, 0.55], [1, 1]] } } }
  ];

  const mixedPipeline = [
    { effect: 'color.tone', params: { exposure: 0.4, contrast: 0.15, gamma: 1, saturation: 1.1 } },
    { effect: 'color.levels', params: { black: 0.05, white: 0.95, gamma: 1.1 } },
    { effect: 'dither.bayer', params: { levels: 4, matrix_size: 4 }, opacity: 0.75, blend: 'normal' }
  ];

  const rows = [
    measure(`${label} Legacy sRGB (color chain)`, () => {
      DSA.applyPipeline(img, colorChain, { colorPolicy: 'legacy-srgb' });
    }),
    measure(`${label} Linear Compositing (blendImage 50%)`, () => {
      DSA.blendImage(img, img, 'overlay', 0.5, { colorPolicy: 'linear-compositing' });
    }),
    measure(`${label} Float32 High-Precision (color chain)`, () => {
      DSA.applyPipeline(img, colorChain, { colorPolicy: 'high-precision' });
    }),
    measure(`${label} Linear + High-Precision (color chain)`, () => {
      DSA.applyPipeline(img, colorChain, { colorPolicy: 'linear-high-precision' });
    }),
    measure(`${label} Mixed Pipeline (Linear + HP + Dither)`, () => {
      DSA.applyPipeline(img, mixedPipeline, { colorPolicy: 'linear-high-precision' });
    })
  ];

  console.log(`\n=== ${label} (${width}x${height}, ${(len / (1024 * 1024)).toFixed(2)} MiB/buf) ===`);
  console.table(rows);
}

benchResolution('1080p', 1920, 1080);
benchResolution('4K', 3840, 2160);
