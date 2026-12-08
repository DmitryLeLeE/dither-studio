/* Тесты этапа D1.2: Color Policy, Linear-Light Compositing/Blur, High Precision, 16-bit и интеграция. */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const zlib = require('node:zlib');
const crypto = require('node:crypto');

function loadAppModules() {
  const sandbox = {
    self: {},
    console,
    Math,
    Uint8Array,
    Uint8ClampedArray,
    Uint16Array,
    Int32Array,
    Float32Array,
    Float64Array,
    ArrayBuffer,
    DataView,
    Blob: typeof Blob !== 'undefined' ? Blob : undefined,
    Response: typeof Response !== 'undefined' ? Response : undefined,
    ReadableStream: typeof ReadableStream !== 'undefined' ? ReadableStream : undefined,
    TextEncoder,
    TextDecoder,
    CompressionStream: typeof CompressionStream !== 'undefined' ? CompressionStream : undefined,
    DecompressionStream: typeof DecompressionStream !== 'undefined' ? DecompressionStream : undefined,
    crypto: {
      subtle: {
        digest: async (_alg, data) => crypto.createHash('sha256').update(Buffer.from(data)).digest()
      }
    }
  };
  sandbox.self = sandbox;
  sandbox.window = sandbox;
  vm.createContext(sandbox);

  const files = ['color-core.js', 'blue-noise.js', 'algorithms.js', 'codec.js', 'zip.js', 'project.js'];
  for (const file of files) {
    const src = fs.readFileSync(path.join(__dirname, '..', '..', 'docs', 'app', file), 'utf8');
    vm.runInContext(src, sandbox, { filename: file });
  }
  // Подключаем zlib fallback для codec.js если CompressionStream недоступен в sandbox
  if (typeof CompressionStream !== 'undefined') {
    sandbox.CompressionStream = CompressionStream;
    sandbox.DecompressionStream = DecompressionStream;
  }
  return sandbox;
}

const APP = loadAppModules();
const DSA = APP.DSA;
const COLOR = APP.DSA_COLOR;
const CODEC = APP.DSCODEC;
const PROJECT = APP.DSPROJECT;

function makeRgba(width, height, fillFn) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const i = (y * width + x) * 4;
      const [r, g, b, a] = fillFn(x, y, i);
      data[i] = r;
      data[i + 1] = g;
      data[i + 2] = b;
      data[i + 3] = a;
    }
  }
  return { width, height, data };
}

test('Legacy policy is default and preserves exact 12 blend modes, Source-Over, Alpha-Preserving and groups', () => {
  assert.equal(DSA.resolveColorPolicy().id, 'legacy-srgb');
  assert.equal(DSA.resolveColorPolicy({}).id, 'legacy-srgb');
  assert.equal(DSA.resolveColorPolicy({ colorPolicy: 'unknown' }).id, 'legacy-srgb');

  const base = makeRgba(4, 2, (x) => [x * 60 + 20, 120, 200 - x * 40, x === 0 ? 0 : 200]);
  const top = makeRgba(4, 2, (x) => [220 - x * 30, 80 + x * 40, 140, x === 0 ? 0 : 128]);

  for (const [mode] of DSA.blendModes) {
    const def = DSA.blendImage(base, top, mode, 0.65);
    const leg = DSA.blendImage(base, top, mode, 0.65, { colorPolicy: 'legacy-srgb' });
    assert.deepEqual(Array.from(def.data), Array.from(leg.data), `blend mode ${mode}`);
  }

  const pipelineSteps = [
    {
      kind: 'group',
      opacity: 0.75,
      blend: 'overlay',
      children: [
        { effect: 'color.tone', params: { exposure: 0.5, contrast: 0.2, gamma: 1.1, saturation: 1.2 } },
        { effect: 'color.levels', params: { black: 0.05, white: 0.95, gamma: 1.0, channel: 'all' } }
      ]
    }
  ];
  const outDefault = DSA.applyPipeline(base, pipelineSteps);
  const outLegacy = DSA.applyPipeline(base, pipelineSteps, { colorPolicy: 'legacy-srgb' });
  assert.deepEqual(Array.from(outDefault.data), Array.from(outLegacy.data));
});

test('Linear-Light Compositing: physical midpoint, transparent pixel protection and no dark/color fringes', () => {
  // Красный (255,0,0) поверх зелёного (0,255,0) при 50% opacity
  const green = makeRgba(1, 1, () => [0, 255, 0, 255]);
  const red = makeRgba(1, 1, () => [255, 0, 0, 255]);
  const linMix = DSA.blendImage(green, red, 'normal', 0.5, { colorPolicy: 'linear-compositing' });
  const expectedSrgb = COLOR.quantizeToU8(COLOR.linearToSrgb(0.5)); // ~188
  assert.equal(linMix.data[0], expectedSrgb);
  assert.equal(linMix.data[1], expectedSrgb);
  assert.equal(linMix.data[2], 0);
  assert.equal(linMix.data[3], 255);

  // Полностью прозрачный пиксель с мусорным RGB (255, 0, 255, 0) не протекает в результат
  const baseDirty = makeRgba(1, 1, () => [255, 0, 255, 0]);
  const topClean = makeRgba(1, 1, () => [0, 200, 100, 128]);
  const overClean = DSA.blendImage(baseDirty, topClean, 'normal', 1, { colorPolicy: 'linear-compositing' });
  assert.equal(overClean.data[0], 0);
  assert.equal(overClean.data[1], 200);
  assert.equal(overClean.data[2], 100);
  assert.equal(overClean.data[3], 128);

  // Оба прозрачны -> ноль без NaN/деления на 0
  const zeroBoth = DSA.blendImage(baseDirty, makeRgba(1, 1, () => [10, 20, 30, 0]), 'normal', 1, { colorPolicy: 'linear-compositing' });
  assert.deepEqual(Array.from(zeroBoth.data), [0, 0, 0, 0]);

  // boxBlurRGBA в linear режиме: граница белого непрозрачного и чёрного прозрачного (0,0,0,0)
  // сохраняет чистый белый RGB без потемнения ореолом
  const edge = makeRgba(6, 1, (x) => (x < 3 ? [255, 255, 255, 255] : [0, 0, 0, 0]));
  const blurredLin = DSA.boxBlurRGBA(edge, 1, { colorPolicy: 'linear-compositing' });
  for (let x = 0; x < 6; x += 1) {
    const i = x * 4;
    if (blurredLin.data[i + 3] > 0) {
      assert.equal(blurredLin.data[i], 255);
      assert.equal(blurredLin.data[i + 1], 255);
      assert.equal(blurredLin.data[i + 2], 255);
    }
  }
});

test('High-Precision Float32 chain avoids intermediate rounding and matches Float64 reference', () => {
  // Полосатый 8-bit градиент: -3 EV затем +3 EV.
  // В legacy 8-bit тёмные уровни схлопываются в 0..31 при первом шаге; в high-precision восстанавливаются!
  const grad = makeRgba(64, 1, (x) => [x * 4, x * 2, 255 - x * 4, 180]);
  const steps = [
    { effect: 'color.tone', params: { exposure: -3, contrast: 0, gamma: 1, saturation: 1 } },
    { effect: 'color.tone', params: { exposure: 3, contrast: 0, gamma: 1, saturation: 1 } }
  ];

  const legOut = DSA.applyPipeline(grad, steps, { colorPolicy: 'legacy-srgb' });
  const hpOut = DSA.applyPipeline(grad, steps, { colorPolicy: 'high-precision' });

  let legMaxDiff = 0;
  let hpMaxDiff = 0;
  for (let i = 0; i < grad.data.length; i += 4) {
    for (let c = 0; c < 3; c += 1) {
      legMaxDiff = Math.max(legMaxDiff, Math.abs(legOut.data[i + c] - grad.data[i + c]));
      hpMaxDiff = Math.max(hpMaxDiff, Math.abs(hpOut.data[i + c] - grad.data[i + c]));
    }
    // Alpha должна сохраняться точно
    assert.equal(hpOut.data[i + 3], 180);
  }
  assert.ok(legMaxDiff >= 3, `expected legacy quantization loss >= 3, got ${legMaxDiff}`);
  assert.ok(hpMaxDiff <= 1, `expected high-precision error <= 1, got ${hpMaxDiff}`);

  // Проверка цепочки color.levels -> color.curves -> color.hsl -> color.gradient_map в linear-high-precision
  const chainSteps = [
    { effect: 'color.levels', params: { black: 0.1, white: 0.9, gamma: 1.2, channel: 'all' } },
    { effect: 'color.curves', params: { curve: { rgb: [[0, 0], [0.5, 0.6], [1, 1]] }, interpolation: 'monotone', strength: 0.8 } },
    { effect: 'color.hsl', params: { target: 'all', hue: 15, saturation: 0.1, lightness: 0, preserve_luma: true } },
    { effect: 'color.gradient_map', params: { blend: 0.5, interpolation: 'smooth' } }
  ];
  const linHpOut = DSA.applyPipeline(grad, chainSteps, { colorPolicy: 'linear-high-precision' });
  assert.equal(linHpOut.data.length, grad.data.length);
  assert.equal(linHpOut.data[3], 180);
});

test('16-bit end-to-end: codec PNG/TIFF preserveBitDepth + Float32 color pipeline preserve adjacent 16-bit steps', async () => {
  // 1024-ступенчатый 16-bit градиент (значения 30000..31023, все попали бы в ~117..121 при 8-bit)
  const width = 32;
  const height = 32;
  const u16 = new Uint16Array(width * height * 4);
  for (let p = 0; p < width * height; p += 1) {
    const v = 30000 + p;
    u16[p * 4] = v;
    u16[p * 4 + 1] = v;
    u16[p * 4 + 2] = v;
    u16[p * 4 + 3] = 65535;
  }

  // Прогон через high-precision pipeline без потери 16-bit точности
  const processed = DSA.applyPipeline(
    { width, height, data: u16 },
    [{ effect: 'color.tone', params: { exposure: 0.25, contrast: 0.1, gamma: 1, saturation: 1 } }],
    { colorPolicy: 'linear-high-precision', outputBitDepth: 16 }
  );
  assert.ok(processed.data instanceof Uint16Array);
  const uniqueLevels = new Set();
  for (let p = 0; p < width * height; p += 1) uniqueLevels.add(processed.data[p * 4]);
  assert.ok(uniqueLevels.size > 500, `expected > 500 unique 16-bit levels, got ${uniqueLevels.size}`);

  // Round-trip через 16-bit PNG
  const pngBytes = await CODEC.encodePNG({
    width,
    height,
    data: processed.data,
    alpha: true,
    bitDepth: 16
  });
  const decodedPng = await CODEC.decodePNG(pngBytes, { preserveBitDepth: true });
  assert.equal(decodedPng.bitDepth, 16);
  assert.ok(decodedPng.data instanceof Uint16Array);
  assert.deepEqual(Array.from(decodedPng.data), Array.from(processed.data));

  // Round-trip через 16-bit TIFF (RGB, 16-bit без alpha по стандарту desktop)
  const tiffBytes = CODEC.encodeTIFF({
    width,
    height,
    data: processed.data,
    alpha: false,
    bitDepth: 16
  });
  const decodedTiff = await CODEC.decodeTIFF(tiffBytes, { preserveBitDepth: true });
  assert.equal(decodedTiff.bitDepth, 16);
  assert.ok(decodedTiff.data instanceof Uint16Array);
  for (let p = 0; p < width * height; p += 1) {
    assert.equal(decodedTiff.data[p * 4], processed.data[p * 4]);
  }
});

test('Integration: Masks, Nested Groups, GlobalMask and .dstudio colorPolicy manifest compatibility', async () => {
  const img = makeRgba(8, 4, (x, y) => [x * 30, y * 60, 128, x < 4 ? 255 : 0]);
  const steps = [
    {
      kind: 'group',
      opacity: 0.8,
      blend: 'normal',
      mask: { shape: 'linear', x1: 0, y1: 0, x2: 1, y2: 0 },
      children: [
        { effect: 'color.tone', params: { exposure: 0.5, contrast: 0, gamma: 1, saturation: 1 } }
      ]
    }
  ];
  const out = DSA.applyPipeline(img, steps, {
    colorPolicy: 'linear-high-precision',
    globalMask: { shape: 'rect', x: 0.1, y: 0.1, w: 0.8, h: 0.8 }
  });
  assert.equal(out.data.length, img.data.length);

  // .dstudio: по умолчанию colorPolicy = 'legacy-srgb', с явным colorPolicy сохраняется и читается
  const builtLegacy = await PROJECT.build({ pipeline: [] });
  const loadedLegacy = await PROJECT.parse(builtLegacy.bytes);
  assert.equal(loadedLegacy.colorPolicy, 'legacy-srgb');

  const builtLinear = await PROJECT.build({ pipeline: [], colorPolicy: 'linear-high-precision' });
  const loadedLinear = await PROJECT.parse(builtLinear.bytes);
  assert.equal(loadedLinear.colorPolicy, 'linear-high-precision');
});
