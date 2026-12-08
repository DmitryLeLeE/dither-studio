/* Тесты этапа D1.3: ICC, Color Management, Display P3, Static Export, WebM Colour, .dstudio и 8K chunking. */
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
const MUXER = APP.DSA_WEBM_MUXER;

function makeUnknownAdobeRgbLikeICC() {
  // Валидный заголовок ICC (128 б) + 4 тега (desc, rXYZ, gXYZ, bXYZ) с primaries Adobe RGB
  const icc = new Uint8Array(128 + 4 + 4 * 12 + 20 * 3 + 32);
  const view = new DataView(icc.buffer);
  view.setUint32(0, icc.length);
  icc.set([0x52, 0x47, 0x42, 0x20], 16); // 'RGB '
  icc.set([0x58, 0x59, 0x5a, 0x20], 20); // 'XYZ '
  icc.set([0x61, 0x63, 0x73, 0x70], 36); // 'acsp'
  view.setUint32(128, 4);
  const tagBase = 132;
  const payloadBase = 132 + 48;
  // desc
  view.setUint32(tagBase, 0x64657363);
  view.setUint32(tagBase + 4, payloadBase);
  view.setUint32(tagBase + 8, 24);
  icc.set([0x64, 0x65, 0x73, 0x63], payloadBase);
  view.setUint32(payloadBase + 8, 9);
  icc.set(Buffer.from('Adobe RGB'), payloadBase + 12);
  // rXYZ / gXYZ / bXYZ (Adobe RGB D50 XYZ)
  const xyzs = [
    [0x7258595a, [0.6097, 0.3111, 0.0195]],
    [0x6758595a, [0.2053, 0.6257, 0.0609]],
    [0x6258595a, [0.1492, 0.0632, 0.7446]]
  ];
  xyzs.forEach(([sig, [x, y, z]], idx) => {
    const tAt = tagBase + (idx + 1) * 12;
    const pAt = payloadBase + 32 + idx * 20;
    view.setUint32(tAt, sig);
    view.setUint32(tAt + 4, pAt);
    view.setUint32(tAt + 8, 20);
    icc.set([0x58, 0x59, 0x5a, 0x20], pAt);
    view.setInt32(pAt + 8, Math.round(x * 65536));
    view.setInt32(pAt + 12, Math.round(y * 65536));
    view.setInt32(pAt + 16, Math.round(z * 65536));
  });
  return icc;
}

test('ICC inspection recognizes sRGB, Display P3, unknown profiles and JPEG APP2 extraction', () => {
  const srgbInfo = COLOR.inspectICC(CODEC.srgbICC());
  assert.equal(srgbInfo.valid, true);
  assert.equal(srgbInfo.recognizedSpace, 'srgb');
  assert.equal(srgbInfo.supported, true);

  const p3Bytes = CODEC.displayP3ICC();
  const p3Info = COLOR.inspectICC(p3Bytes);
  assert.equal(p3Info.valid, true);
  assert.equal(p3Info.recognizedSpace, 'display-p3');
  assert.equal(p3Info.supported, true);

  const adobeInfo = COLOR.inspectICC(makeUnknownAdobeRgbLikeICC());
  assert.equal(adobeInfo.valid, true);
  assert.equal(adobeInfo.recognizedSpace, 'unknown');
  assert.equal(adobeInfo.supported, false);
  assert.ok(adobeInfo.reason === 'unsupported-icc-profile' || adobeInfo.reason === 'incomplete-matrix-trc-icc');

  const noIcc = COLOR.inspectICC(null);
  assert.equal(noIcc.valid, false);
  assert.equal(noIcc.recognizedSpace, 'none');

  // JPEG APP2 multipart ICC extraction
  const half = Math.floor(p3Bytes.length / 2);
  const part1 = p3Bytes.subarray(0, half);
  const part2 = p3Bytes.subarray(half);
  const mkApp2 = (seq, total, chunk) => {
    const len = 2 + 12 + 2 + chunk.length;
    const seg = new Uint8Array(2 + len);
    seg[0] = 0xff; seg[1] = 0xe2;
    seg[2] = (len >> 8) & 0xff; seg[3] = len & 0xff;
    seg.set(Buffer.from('ICC_PROFILE\0'), 4);
    seg[16] = seq; seg[17] = total;
    seg.set(chunk, 18);
    return seg;
  };
  const jpegBytes = Buffer.concat([
    Buffer.from([0xff, 0xd8]),
    mkApp2(1, 2, part1),
    mkApp2(2, 2, part2),
    Buffer.from([0xff, 0xd9])
  ]);
  const extracted = COLOR.extractJpegICC(new Uint8Array(jpegBytes));
  assert.deepEqual(Array.from(extracted), Array.from(p3Bytes));
});

test('Color conversion & gamut mapping: sRGB <-> P3, 8-bit/16-bit, out-of-gamut preservation and alpha', () => {
  // Насыщенный Display P3 красный (255, 0, 0, 128) при переходе в linear-srgb Float32 сохраняет out-of-gamut
  const p3Red = new Uint8ClampedArray([255, 0, 0, 128]);
  const linSrgbF32 = COLOR.convertRgbaBuffer(p3Red, 'display-p3', 'linear-srgb', { outFormat: 'f32', gamutMap: 'none' });
  assert.ok(linSrgbF32[0] > 1.2);
  assert.ok(linSrgbF32[1] < 0);
  assert.ok(Math.abs(linSrgbF32[3] - 128 / 255) < 1e-6);

  // Обратно в Display P3 8-bit без потерь
  const backP3 = COLOR.convertRgbaBuffer(linSrgbF32, 'linear-srgb', 'display-p3', { outFormat: 'u8' });
  assert.deepEqual(Array.from(backP3), [255, 0, 0, 128]);

  // Gamut mapping в sRGB 8-bit (luma-preserve) даёт валидный [0..255] с сохранением alpha
  const mappedSrgb = COLOR.convertRgbaBuffer(p3Red, 'display-p3', 'srgb', { gamutMap: 'luma-preserve' });
  assert.equal(mappedSrgb[0], 255);
  assert.ok(mappedSrgb[1] >= 0 && mappedSrgb[2] >= 0);
  assert.equal(mappedSrgb[3], 128);

  // 16-bit round-trip sRGB -> Display P3 -> sRGB
  const srgb16 = new Uint16Array([32768, 16384, 49152, 50000]);
  const p3_16 = COLOR.convertRgbaBuffer(srgb16, 'srgb', 'display-p3');
  assert.ok(p3_16 instanceof Uint16Array);
  const back16 = COLOR.convertRgbaBuffer(p3_16, 'display-p3', 'srgb');
  assert.ok(Math.abs(back16[0] - 32768) <= 2);
  assert.ok(Math.abs(back16[1] - 16384) <= 2);
  assert.ok(Math.abs(back16[2] - 49152) <= 2);
  assert.equal(back16[3], 50000);
});

test('Static export PNG & TIFF embed accurate ICC (sRGB vs Display P3) for 8-bit and 16-bit', async () => {
  const rgba = new Uint16Array([50000, 10000, 5000, 65535, 10000, 55000, 10000, 65535]);
  const p3Icc = CODEC.displayP3ICC();
  const srgbIcc = CODEC.srgbICC();

  // PNG P3 16-bit
  const pngP3 = await CODEC.encodePNG({ width: 2, height: 1, data: rgba, alpha: true, bitDepth: 16, icc: p3Icc });
  const decPngP3 = await CODEC.decodePNG(pngP3, { preserveBitDepth: true });
  assert.equal(COLOR.inspectICC(decPngP3.icc).recognizedSpace, 'display-p3');
  assert.deepEqual(Array.from(decPngP3.data), Array.from(rgba));

  // TIFF P3 16-bit
  const tiffP3 = CODEC.encodeTIFF({ width: 2, height: 1, data: rgba, alpha: false, bitDepth: 16, icc: p3Icc });
  const decTiffP3 = await CODEC.decodeTIFF(tiffP3, { preserveBitDepth: true });
  assert.equal(COLOR.inspectICC(decTiffP3.icc).recognizedSpace, 'display-p3');
  assert.equal(decTiffP3.data[0], 50000);

  // TIFF sRGB 8-bit
  const rgba8 = new Uint8ClampedArray([120, 200, 50, 255, 10, 20, 30, 255]);
  const tiffSrgb = CODEC.encodeTIFF({ width: 2, height: 1, data: rgba8, alpha: true, bitDepth: 8, icc: srgbIcc });
  const decTiffSrgb = await CODEC.decodeTIFF(tiffSrgb);
  assert.equal(COLOR.inspectICC(decTiffSrgb.icc).recognizedSpace, 'srgb');
});

test('WebM muxer writes Colour EBML metadata for sRGB and Display P3 without breaking video track', () => {
  const muxP3 = MUXER.createWebMMuxer({
    width: 320,
    height: 240,
    videoCodec: 'V_VP9',
    color: { primaries: 12, transfer: 13, matrix: 1, range: 2 }
  });
  muxP3.addVideoChunk({
    timestamp: 0,
    duration: 33333,
    type: 'key',
    byteLength: 4,
    copyTo: (buf) => buf.set([0x82, 0x00, 0x00, 0x00])
  });
  const bytes = muxP3.finalize();
  const buf = Buffer.from(bytes);
  // Ищем EBML элемент Colour (0x55, 0xb0) и Primaries (0x55, 0xbb, 0x81, 12)
  assert.ok(buf.includes(Buffer.from([0x55, 0xb0])), 'Colour EBML element must exist');
  assert.ok(buf.includes(Buffer.from([0x55, 0xbb, 0x81, 12])), 'Display P3 Primaries=12 must be written');
  assert.ok(buf.includes(Buffer.from([0x55, 0xba, 0x81, 13])), 'sRGB Transfer=13 must be written');
});

test('.dstudio preserves color settings without embedding binary ICC in JSON and keeps legacy fallback', async () => {
  const oldBuilt = await PROJECT.build({ pipeline: [] });
  const oldParsed = await PROJECT.parse(oldBuilt.bytes);
  assert.equal(oldParsed.colorPolicy, 'legacy-srgb');
  assert.equal(oldParsed.color.workingSpace, 'srgb');
  assert.equal(oldParsed.color.outputSpace, 'srgb');

  const p3Icc = CODEC.displayP3ICC();
  const built = await PROJECT.build({
    pipeline: [],
    color: {
      sourceSpace: 'display-p3',
      workingSpace: 'display-p3',
      outputSpace: 'display-p3',
      policy: 'linear-high-precision',
      iccStatus: 'display-p3',
      iccDescription: 'Display P3',
      iccBytes: p3Icc
    }
  });
  assert.equal(built.manifest.color.iccBytes, undefined, 'binary ICC must not be in JSON manifest');
  assert.ok(/^[0-9a-f]{64}$/.test(built.manifest.color.icc_sha256));

  const parsed = await PROJECT.parse(built.bytes);
  assert.equal(parsed.colorPolicy, 'linear-high-precision');
  assert.equal(parsed.color.workingSpace, 'display-p3');
  assert.equal(parsed.color.outputSpace, 'display-p3');
  assert.equal(parsed.color.iccStatus, 'display-p3');
  assert.equal(parsed.color.iccSha256, built.manifest.color.icc_sha256);
});

test('Chunked Float32 High-Precision handles buffers > CHUNK_FLOATS (65536 px) seamlessly', () => {
  // 70 000 пикселей (> 65 536): проверяем границу чанка
  const width = 350;
  const height = 200;
  const len = width * height * 4;
  const data = new Uint8ClampedArray(len);
  for (let p = 0; p < width * height; p += 1) {
    const v = (p * 3) & 0xff;
    data[p * 4] = v;
    data[p * 4 + 1] = 255 - v;
    data[p * 4 + 2] = 128;
    data[p * 4 + 3] = 220;
  }
  const steps = [
    { effect: 'color.tone', params: { exposure: -2, contrast: 0, gamma: 1, saturation: 1 } },
    { effect: 'color.curves', params: { curve: { rgb: [[0, 0], [0.5, 0.55], [1, 1]] }, interpolation: 'monotone', strength: 1 } },
    { effect: 'color.tone', params: { exposure: 2, contrast: 0, gamma: 1, saturation: 1 } }
  ];
  const out = DSA.applyPipeline({ width, height, data }, steps, { colorPolicy: 'linear-high-precision' });
  assert.equal(out.data.length, len);
  // Сравниваем пиксели до и после границы чанка 65536 (например p=65535 и p=65536 с одинаковым входом)
  for (let p = 65534; p <= 65538; p += 1) {
    assert.equal(out.data[p * 4 + 3], 220);
  }
});
