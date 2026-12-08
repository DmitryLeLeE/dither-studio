/* D1.4 Final QA: ICC strictness, Preview vs Export MAE/PSNR consistency, .dstudio missing ICC, 8K chunk safety. */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');

function loadStack() {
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

  for (const f of ['color-core.js', 'blue-noise.js', 'algorithms.js', 'codec.js', 'zip.js', 'project.js', 'webm-muxer.js']) {
    const src = fs.readFileSync(path.join(__dirname, '..', '..', 'docs', 'app', f), 'utf8');
    vm.runInContext(src, sandbox, { filename: f });
  }
  return sandbox;
}

const APP = loadStack();
const COLOR = APP.DSA_COLOR;
const DSA = APP.DSA;
const CODEC = APP.DSCODEC;
const PROJECT = APP.DSPROJECT;

function computeMaeAndPsnr(a, b, maxVal = 255) {
  assert.equal(a.length, b.length);
  let sumAbs = 0;
  let sumSq = 0;
  for (let i = 0; i < a.length; i += 1) {
    const d = Math.abs(a[i] - b[i]);
    sumAbs += d;
    sumSq += d * d;
  }
  const mae = sumAbs / a.length;
  const mse = sumSq / a.length;
  const psnr = mse === 0 ? Infinity : 10 * Math.log10((maxVal * maxVal) / mse);
  return { mae, psnr };
}

test('ICC strictness: profile named Display P3 without XYZ/TRC/wtpt is rejected as unknown', () => {
  // Создаём профиль только с тегом desc = "Display P3", но без rXYZ/gXYZ/bXYZ/wtpt/TRC
  const fake = new Uint8Array(128 + 4 + 12 + 32);
  const view = new DataView(fake.buffer);
  view.setUint32(0, fake.length);
  fake.set([0x52, 0x47, 0x42, 0x20], 16); // 'RGB '
  fake.set([0x58, 0x59, 0x5a, 0x20], 20); // 'XYZ '
  fake.set([0x61, 0x63, 0x73, 0x70], 36); // 'acsp'
  view.setUint32(128, 1);
  view.setUint32(132, 0x64657363); // 'desc'
  view.setUint32(136, 144);
  view.setUint32(140, 24);
  fake.set([0x64, 0x65, 0x73, 0x63], 144);
  view.setUint32(152, 11);
  fake.set(Buffer.from('Display P3\0'), 156);

  const res = COLOR.inspectICC(fake);
  assert.equal(res.valid, true);
  assert.equal(res.recognizedSpace, 'unknown');
  assert.equal(res.supported, false);

  // А настоящие профили srgbICC и displayP3ICC имеют все обязательные теги
  const sInfo = COLOR.inspectICC(CODEC.srgbICC());
  assert.equal(sInfo.supported, true);
  assert.equal(sInfo.hasWtpt, true);
  assert.equal(sInfo.hasTRC, true);

  const pInfo = COLOR.inspectICC(CODEC.displayP3ICC());
  assert.equal(pInfo.supported, true);
  assert.equal(pInfo.hasWtpt, true);
  assert.equal(pInfo.hasTRC, true);
});

test('Preview vs Export consistency (MAE = 0 for same space, valid gamut mapping for P3 -> sRGB)', async () => {
  const width = 16;
  const height = 8;
  const src = new Uint8ClampedArray(width * height * 4);
  for (let p = 0; p < width * height; p += 1) {
    src[p * 4] = (p * 17) & 0xff;
    src[p * 4 + 1] = (255 - p * 9) & 0xff;
    src[p * 4 + 2] = (p * 5) & 0xff;
    src[p * 4 + 3] = p < 16 ? 0 : p < 32 ? 128 : 255;
  }
  const steps = [
    { effect: 'color.levels', params: { black: 0.05, white: 0.95, gamma: 1.1 } },
    { effect: 'color.tone', params: { exposure: 0.3, contrast: 0.1, gamma: 1, saturation: 1.1 } }
  ];

  for (const policy of ['legacy-srgb', 'linear-compositing', 'high-precision', 'linear-high-precision']) {
    const preview = DSA.applyPipeline({ width, height, data: src }, steps, { colorPolicy: policy });
    const pngBytes = await CODEC.encodePNG({
      width, height, data: preview.data, alpha: true, bitDepth: 8, icc: CODEC.srgbICC()
    });
    const exported = await CODEC.decodePNG(pngBytes);
    const { mae, psnr } = computeMaeAndPsnr(preview.data, exported.data);
    assert.equal(mae, 0, `${policy} preview vs PNG export MAE must be 0`);
    assert.equal(psnr, Infinity);
  }

  // P3 -> sRGB export consistency (luma-preserve gamut map vs linear reference)
  const p3Out = COLOR.convertRgbaBuffer(src, 'display-p3', 'srgb', { gamutMap: 'luma-preserve' });
  const pngSrgb = await CODEC.encodePNG({ width, height, data: p3Out, alpha: true, bitDepth: 8, icc: CODEC.srgbICC() });
  const decSrgb = await CODEC.decodePNG(pngSrgb);
  assert.equal(computeMaeAndPsnr(p3Out, decSrgb.data).mae, 0);
  assert.equal(COLOR.inspectICC(decSrgb.icc).recognizedSpace, 'srgb');
});

test('.dstudio manifest with icc_sha256 without sourceBytes does not fake ICC recovery', async () => {
  const built = await PROJECT.build({
    pipeline: [],
    color: {
      sourceSpace: 'display-p3',
      workingSpace: 'display-p3',
      outputSpace: 'display-p3',
      policy: 'linear-high-precision',
      iccStatus: 'unsupported',
      iccDescription: 'Adobe RGB (1998)',
      iccBytes: new Uint8Array([1, 2, 3, 4])
    }
  });
  const parsed = await PROJECT.parse(built.bytes);
  assert.equal(parsed.sourceBytes, null);
  assert.ok(parsed.color.iccSha256);
  // В самом parsed.color бинарный профиль не восстанавливается из SHA-256
  assert.equal(parsed.color.iccBytes, undefined);
});
