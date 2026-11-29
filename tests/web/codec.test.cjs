'use strict';

/*
 * Node tests for the browser image codec in docs/app/codec.js.
 *
 * No npm packages, no DOM, no network:  node tests/web/codec.test.cjs
 * The TIFF fixtures in FIXTURES were produced with the project .venv
 * (Pillow) and hand-built tag layouts; they are base64 so the test stays a
 * single self-contained file.
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '..', '..', 'docs', 'app', 'codec.js'), 'utf8');
vm.runInThisContext(source, { filename: 'codec.js' });
const C = globalThis.DSCODEC;

/* -------------------------------------------------------------------------- */
/* Fixtures                                                                   */
/* -------------------------------------------------------------------------- */

// 4x3 RGB ramp used by every TIFF fixture below (row-major, 12 pixels).
const FIXTURE_PIXELS = [
  [10, 20, 5], [70, 20, 25], [130, 20, 45], [190, 20, 65],
  [10, 100, 35], [70, 100, 55], [130, 100, 75], [190, 100, 95],
  [10, 180, 65], [70, 180, 85], [130, 180, 105], [190, 180, 125]
];

const FIXTURES = {
  lzw: 'SUkqADQAAACAAoKAUjBQMoIKC1fBQggoyCMjGQboIyEtfGQvgpaEEjLQqoJaGlfLQ+wEAAoAAAEDAAEAAAAEAAAAAQEDAAEAAAADAAAAAgEDAAMAAACyAAAAAwEDAAEAAAAFAAAABgEDAAEAAAACAAAAEQEEAAEAAAAIAAAAFQEDAAEAAAADAAAAFgEDAAEAAAADAAAAFwEEAAEAAAArAAAAHAEDAAEAAAABAAAAAAAAAAgACAAIAA==',
  packbits: 'SUkqAAgAAAAKAAABBAABAAAABAAAAAEBBAABAAAAAwAAAAIBAwADAAAAhgAAAAMBAwABAAAABYAAAAYBAwABAAAAAgAAABEBBAABAAAAjAAAABUBAwABAAAAAwAAABYBBAABAAAAAwAAABcBBAABAAAAJQAAABwBAwABAAAAAQAAAAAAAAAIAAgACAAjChQFRhQZghQtvhRBCmQjRmQ3gmRLvmRfCrRBRrRVgrRpvrR9',
  deflate: 'SUkqADYAAAB4nOMSYXUTkWwS0d0n4siVouyWYt6U4r0vJZ5ri6PbltCmLZn7ttQCALBGDG0ACgAAAQMAAQAAAAQAAAABAQMAAQAAAAMAAAACAQMAAwAAALQAAAADAQMAAQAAAAgAAAAGAQMAAQAAAAIAAAARAQQAAQAAAAgAAAAVAQMAAQAAAAMAAAAWAQMAAQAAAAMAAAAXAQQAAQAAAC0AAAAcAQMAAQAAAAEAAAAAAAAACAAIAAgA',
  predictor2: 'SUkqAAgAAAALAAABBAABAAAABAAAAAEBBAABAAAAAwAAAAIBAwADAAAAkgAAAAMBAwABAAAACAAAAAYBAwABAAAAAgAAABEBBAABAAAAmAAAABUBAwABAAAAAwAAABYBBAABAAAAAwAAABcBBAABAAAAGAAAABwBAwABAAAAAQAAAD0BAwABAAAAAgAAAAAAAAAIAAgACAB42uMSYbVhEIEgrhRlBHuLI5wNAE3WBIQ=',
  grayWhiteIsZero: 'SUkqAAgAAAAJAAABBAABAAAAAwAAAAEBBAABAAAAAgAAAAIBAwABAAAACAAAAAMBAwABAAAAAQAAAAYBAwABAAAAAAAAABEBBAABAAAAegAAABUBAwABAAAAAQAAABYBBAABAAAAAgAAABcBBAABAAAABgAAAAAAAAAKFB4oMjw=',
  gray: 'SUkqAAgAAAAJAAABBAABAAAAAwAAAAEBBAABAAAAAgAAAAIBAwABAAAACAAAAAMBAwABAAAAAQAAAAYBAwABAAAAAQAAABEBBAABAAAAegAAABUBAwABAAAAAQAAABYBBAABAAAAAgAAABcBBAABAAAABgAAAAAAAAAKFB4oMjw=',
  rgb16: 'SUkqAAgAAAAKAAABBAABAAAAAgAAAAEBBAABAAAAAgAAAAIBAwADAAAAhgAAAAMBAwABAAAAAQAAAAYBAwABAAAAAgAAABEBBAABAAAAjAAAABUBAwABAAAAAwAAABYBBAABAAAAAgAAABcBBAABAAAAGAAAABwBAwABAAAAAQAAAAAAAAAQABAAEAAAAAAB//8AgP8ANBI0EgCA/wD//wABAAA=',
  pngPalette: 'iVBORw0KGgoAAAANSUhEUgAAAAMAAAACCAMAAACqqpYoAAAADFBMVEUAAAD/AAAA/wAAAP+bwBPcAAAABHRSTlP/gAD/oaGUZgAAABBJREFUeNpjYGBkYmBmZAAAACMACOOZch0AAAAASUVORK5CYII=',
  // 24x24 pseudo-random RGB LZW: the code width grows 9 -> 10 -> 11 bits.
  lzwLarge: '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',
  // 4x3 RGB uncompressed TIFF with RowsPerStrip = 1 (three strips).
  multistrip: 'SUkqAAgAAAAKAAABBAABAAAABAAAAAEBBAABAAAAAwAAAAIBAwADAAAAhgAAAAMBAwABAAAAAQAAAAYBAwABAAAAAgAAABEBBAADAAAAjAAAABUBAwABAAAAAwAAABYBBAABAAAAAQAAABcBBAADAAAAmAAAABwBAwABAAAAAQAAAAAAAAAIAAgACACkAAAAsAAAALwAAAAMAAAADAAAAAwAAAAKFAVGFBmCFC2+FEEKZCNGZDeCZEu+ZF8KtEFGtFWCtGm+tH0=',
  // 16x12 RGB PNG with Pillow adaptive filters (rows use Sub and Paeth).
  pngFiltered: 'iVBORw0KGgoAAAANSUhEUgAAABAAAAAMCAIAAADkharWAAAAaElEQVR42o3LuQqAMBRE0YiOgyBIhAFBEB5Y2Pj/v2fhviQGTnGbmzk3ebp0BeTAPN0xlImuQ5XiMdRxnvV7aOI+hzZsDg26G0F5ClRk6HZ26S4+9Cdt8TdoAG8CgwQa2IMDaKB52hoLS0sUKJ6dyFoAAAAASUVORK5CYII=',
  // 5x4 RGB PNG that uses row filters 0, Up (2) and Average (3) explicitly.
  pngFilters23: 'iVBORw0KGgoAAAANSUhEUgAAAAUAAAAECAIAAADJUWIXAAAAKElEQVR42mNgYGXXYFUNYHWuYE1cwFrPxGUjgoyY+WOVJOUk4QhdHgAgKQhSG3N/rgAAAABJRU5ErkJggg==',
  // 8x4 16-bit grayscale PNG (colour type 0, bit depth 16).
  pngGray16: 'iVBORw0KGgoAAAANSUhEUgAAAAgAAAAEEAAAAADGNv1vAAAAGElEQVR4nGNkYOBAgYwOaAIs6AKMB9AEAD9kAigiMI20AAAAAElFTkSuQmCC'
};

/* -------------------------------------------------------------------------- */
/* Helpers                                                                    */
/* -------------------------------------------------------------------------- */

let crcTable = null;

function crc32(bytes) {
  if (!crcTable) {
    crcTable = new Uint32Array(256);
    for (let n = 0; n < 256; n += 1) {
      let value = n;
      for (let bit = 0; bit < 8; bit += 1) value = value & 1 ? 0xEDB88320 ^ (value >>> 1) : value >>> 1;
      crcTable[n] = value >>> 0;
    }
  }
  let crc = 0xFFFFFFFF;
  for (let i = 0; i < bytes.length; i += 1) crc = crcTable[(crc ^ bytes[i]) & 0xFF] ^ (crc >>> 8);
  return (crc ^ 0xFFFFFFFF) >>> 0;
}

function readUint32(bytes, offset) {
  return ((bytes[offset] << 24) | (bytes[offset + 1] << 16) | (bytes[offset + 2] << 8) | bytes[offset + 3]) >>> 0;
}

function base64ToBytes(text) {
  return new Uint8Array(Buffer.from(text, 'base64'));
}

function makeImage(width, height, seed) {
  const data = new Uint8ClampedArray(width * height * 4);
  const shift = seed || 0;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const at = (y * width + x) * 4;
      data[at] = (x * 37 + y * 11 + shift * 7) & 0xFF;
      data[at + 1] = (y * 53 + x * 3 + 17) & 0xFF;
      data[at + 2] = (x * y * 13 + 29) & 0xFF;
      data[at + 3] = 255 - ((x * 17 + y * 23) & 0xFF);
    }
  }
  return { width, height, data };
}

function rgbPixels(width, height, data) {
  const out = [];
  for (let i = 0; i < width * height; i += 1) out.push([data[i * 4], data[i * 4 + 1], data[i * 4 + 2]]);
  return out;
}

function pngChunks(bytes) {
  const chunks = [];
  let position = 8;
  while (position + 12 <= bytes.length) {
    const length = readUint32(bytes, position);
    const type = String.fromCharCode(bytes[position + 4], bytes[position + 5], bytes[position + 6], bytes[position + 7]);
    const payload = bytes.subarray(position + 8, position + 8 + length);
    chunks.push({
      type,
      length,
      payload,
      storedCrc: readUint32(bytes, position + 8 + length),
      computedCrc: crc32(bytes.subarray(position + 4, position + 8 + length))
    });
    position += 12 + length;
    if (type === 'IEND') break;
  }
  return chunks;
}

function tiffDirectory(bytes) {
  const little = bytes[0] === 0x49 && bytes[1] === 0x49;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const ifdOffset = view.getUint32(4, little);
  const count = view.getUint16(ifdOffset, little);
  const tags = new Map();
  for (let i = 0; i < count; i += 1) {
    const at = ifdOffset + 2 + i * 12;
    tags.set(view.getUint16(at, little), {
      type: view.getUint16(at + 2, little),
      count: view.getUint32(at + 4, little),
      value: view.getUint32(at + 8, little)
    });
  }
  return { little, view, tags, ifdOffset, count };
}

function chunkOf(chunks, type) {
  return chunks.find((chunk) => chunk.type === type) || null;
}

// Mirrors the LCG that generated the 24x24 LZW fixture.
function lcgBytes(count) {
  let seed = 12345;
  const out = new Uint8Array(count);
  for (let i = 0; i < count; i += 1) {
    seed = (Math.imul(seed, 1103515245) + 12345) & 0x7FFFFFFF;
    out[i] = (seed >> 16) & 0xFF;
  }
  return out;
}

// Row filter bytes of a PNG, decompressed independently of the codec.
function pngRowFilters(bytes) {
  const chunks = pngChunks(bytes);
  const header = chunkOf(chunks, 'IHDR').payload;
  const channels = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[header[9]];
  const stride = Math.ceil((readUint32(header, 0) * channels * header[8]) / 8);
  const height = readUint32(header, 4);
  const parts = chunks.filter((chunk) => chunk.type === 'IDAT').map((chunk) => Buffer.from(chunk.payload));
  const raw = new Uint8Array(require('node:zlib').inflateSync(Buffer.concat(parts)));
  const filters = [];
  for (let y = 0; y < height; y += 1) filters.push(raw[y * (stride + 1)]);
  return filters;
}

function pixelsOf(image) {
  const out = [];
  for (let at = 0; at < image.data.length; at += 4) {
    out.push([image.data[at], image.data[at + 1], image.data[at + 2], image.data[at + 3]]);
  }
  return out;
}

/* -------------------------------------------------------------------------- */
/* Tiny test runner                                                           */
/* -------------------------------------------------------------------------- */

const checks = [];

function check(name, run) {
  checks.push({ name, run });
}

async function main() {
  let failed = 0;
  for (let index = 0; index < checks.length; index += 1) {
    const item = checks[index];
    try {
      await item.run();
      console.log('ok ' + (index + 1) + ' - ' + item.name);
    } catch (error) {
      failed += 1;
      console.error('FAIL ' + (index + 1) + ' - ' + item.name);
      console.error((error && error.stack) || String(error));
    }
  }
  if (failed) {
    console.error('codec tests: ' + failed + ' из ' + checks.length + ' проверок провалены');
    process.exit(1);
  }
  console.log('codec tests: PASS');
  process.exit(0);
}

/* -------------------------------------------------------------------------- */
/* 1. PNG 8-bit roundtrip                                                     */
/* -------------------------------------------------------------------------- */

check('PNG 8-bit RGB и RGBA roundtrip, пиксели совпадают', async () => {
  const image = makeImage(7, 5, 1);
  for (const alpha of [false, true]) {
    const png = await C.encodePNG({ width: image.width, height: image.height, data: image.data, alpha });
    assert.equal(C.sniff(png), 'png');
    const decoded = await C.decodePNG(png);
    assert.equal(decoded.width, 7);
    assert.equal(decoded.height, 5);
    assert.equal(decoded.bitDepth, 8);
    assert.equal(decoded.format, 'png');
    assert.ok(decoded.data instanceof Uint8ClampedArray);
    assert.equal(decoded.data.length, 7 * 5 * 4);

    const ihdr = chunkOf(pngChunks(png), 'IHDR');
    assert.equal(ihdr.payload[8], 8, 'bit depth 8');
    assert.equal(ihdr.payload[9], alpha ? 6 : 2, 'color type');
    for (let i = 0; i < image.width * image.height; i += 1) {
      const at = i * 4;
      assert.deepEqual(
        [decoded.data[at], decoded.data[at + 1], decoded.data[at + 2]],
        [image.data[at], image.data[at + 1], image.data[at + 2]],
        'pixel ' + i + ' alpha=' + alpha
      );
      assert.equal(decoded.data[at + 3], alpha ? image.data[at + 3] : 255, 'alpha ' + i);
    }
  }
});

/* -------------------------------------------------------------------------- */
/* 2. PNG 16-bit container, 8-bit values                                      */
/* -------------------------------------------------------------------------- */

check('PNG 16-bit: IHDR depth 16, значения v*257, alpha сохраняется', async () => {
  const image = makeImage(6, 4, 2);
  for (const alpha of [false, true]) {
    const png = await C.encodePNG({
      width: image.width,
      height: image.height,
      data: image.data,
      alpha,
      bitDepth: 16
    });
    const ihdr = chunkOf(pngChunks(png), 'IHDR');
    assert.equal(ihdr.payload[8], 16, 'IHDR bit depth');
    assert.equal(ihdr.payload[9], alpha ? 6 : 2, 'IHDR color type');

    const decoded = await C.decodePNG(png);
    assert.equal(decoded.bitDepth, 16);
    assert.equal(decoded.width, 6);
    assert.equal(decoded.height, 4);
    for (let at = 0; at < image.data.length; at += 4) {
      assert.equal(decoded.data[at], image.data[at], 'R at ' + at);
      assert.equal(decoded.data[at + 1], image.data[at + 1], 'G at ' + at);
      assert.equal(decoded.data[at + 2], image.data[at + 2], 'B at ' + at);
      assert.equal(decoded.data[at + 3], alpha ? image.data[at + 3] : 255, 'A at ' + at);
    }
  }
});

/* -------------------------------------------------------------------------- */
/* 3. PNG metadata and structure                                              */
/* -------------------------------------------------------------------------- */

check('PNG: pHYs -> dpi 300, iCCP с реальным профилем, eXIf Orientation=1, CRC/IEND', async () => {
  const image = makeImage(5, 3, 3);
  const png = await C.encodePNG({
    width: image.width,
    height: image.height,
    data: image.data,
    alpha: false,
    dpi: 300,
    icc: true,
    exif: true
  });

  const signature = [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A];
  assert.deepEqual(Array.from(png.subarray(0, 8)), signature, 'PNG signature');

  const chunks = pngChunks(png);
  for (const chunk of chunks) assert.equal(chunk.computedCrc, chunk.storedCrc, 'CRC ' + chunk.type);
  assert.equal(chunks[chunks.length - 1].type, 'IEND', 'last chunk is IEND');

  const order = chunks.map((chunk) => chunk.type);
  const idatIndex = order.indexOf('IDAT');
  for (const type of ['iCCP', 'pHYs', 'eXIf']) {
    assert.ok(order.indexOf(type) >= 0, type + ' присутствует');
    assert.ok(order.indexOf(type) < idatIndex, type + ' до IDAT');
  }

  const phys = chunkOf(chunks, 'pHYs').payload;
  const view = new DataView(phys.buffer, phys.byteOffset, phys.byteLength);
  assert.equal(view.getUint32(0), Math.round(300 / 0.0254), 'pixels per metre');
  assert.equal(phys[8], 1, 'pHYs unit = metre');

  const iccp = chunkOf(chunks, 'iCCP').payload;
  assert.equal(iccp[0], 0x73, 'iCCP keyword starts with s');
  let keywordEnd = 0;
  while (keywordEnd < iccp.length && iccp[keywordEnd] !== 0) keywordEnd += 1;
  assert.equal(String.fromCharCode(...iccp.subarray(0, keywordEnd)), 'sRGB', 'iCCP keyword');
  assert.equal(iccp[keywordEnd + 1], 0, 'iCCP compression method 0');
  const inflatedProfile = new Uint8Array(require('node:zlib').inflateSync(iccp.subarray(keywordEnd + 2)));
  assert.deepEqual(Array.from(inflatedProfile), Array.from(C.srgbICC()), 'iCCP несёт srgbICC()');

  const exif = chunkOf(chunks, 'eXIf').payload;
  assert.deepEqual(Array.from(exif), Array.from(C.exifOrientation1()), 'eXIf = exifOrientation1()');
  const exifView = new DataView(exif.buffer, exif.byteOffset, exif.byteLength);
  assert.equal(exifView.getUint16(10, true), 0x0112, 'тег Orientation');
  assert.equal(exifView.getUint16(18, true), 1, 'Orientation = 1');

  // Structural Pillow compatibility: IDAT inflates to exactly the scanline block.
  const idat = chunkOf(chunks, 'IDAT').payload;
  const raw = new Uint8Array(require('node:zlib').inflateSync(idat));
  assert.equal(raw.length, (1 + image.width * 3) * image.height, 'IDAT = (filter + RGB row) * height');

  const decoded = await C.decodePNG(png);
  assert.ok(Math.abs(decoded.dpi - 300) < 0.1, 'decodePNG dpi ~ 300, получено ' + decoded.dpi);
  assert.deepEqual(Array.from(decoded.icc), Array.from(C.srgbICC()), 'decodePNG вернул ICC');
});

check('PNG: palette + tRNS (фикстура Pillow) и понятная ошибка на interlace', async () => {
  const decoded = await C.decodePNG(base64ToBytes(FIXTURES.pngPalette));
  assert.equal(decoded.width, 3);
  assert.equal(decoded.height, 2);
  assert.equal(decoded.format, 'png');
  const expected = [
    [0, 0, 0, 255], [255, 0, 0, 128], [0, 255, 0, 0],
    [0, 0, 255, 255], [255, 0, 0, 128], [0, 0, 0, 255]
  ];
  for (let i = 0; i < expected.length; i += 1) {
    assert.deepEqual(
      [decoded.data[i * 4], decoded.data[i * 4 + 1], decoded.data[i * 4 + 2], decoded.data[i * 4 + 3]],
      expected[i],
      'palette pixel ' + i
    );
  }

  // Flip the interlace flag in IHDR and fix its CRC: the decoder must complain.
  const image = makeImage(4, 4, 4);
  const png = await C.encodePNG({ width: 4, height: 4, data: image.data, alpha: true });
  const interlaced = new Uint8Array(png);
  interlaced[8 + 8 + 12] = 1;
  const headerCrc = crc32(interlaced.subarray(8 + 4, 8 + 8 + 13));
  new DataView(interlaced.buffer).setUint32(8 + 8 + 13, headerCrc);
  await assert.rejects(() => C.decodePNG(interlaced), /Adam7|интерлейс/i);
});

check('PNG: фильтры строк 1–4 (Pillow adaptive и Up/Average вручную)', async () => {
  const adaptive = base64ToBytes(FIXTURES.pngFiltered);
  const adaptiveFilters = pngRowFilters(adaptive);
  assert.ok(adaptiveFilters.includes(1), 'фикстура содержит фильтр Sub (1): ' + adaptiveFilters.join(','));
  assert.ok(adaptiveFilters.includes(4), 'фикстура содержит фильтр Paeth (4): ' + adaptiveFilters.join(','));
  const decoded = await C.decodePNG(adaptive);
  assert.equal(decoded.width, 16);
  assert.equal(decoded.height, 12);
  for (let y = 0; y < 12; y += 1) {
    for (let x = 0; x < 16; x += 1) {
      const at = (y * 16 + x) * 4;
      assert.deepEqual(
        [decoded.data[at], decoded.data[at + 1], decoded.data[at + 2]],
        [(x * 17 + y * 5) & 0xFF, (y * 21 + x * 7) & 0xFF, (x * y * 3 + 40) & 0xFF],
        'adaptive pixel ' + x + ',' + y
      );
    }
  }

  const manual = base64ToBytes(FIXTURES.pngFilters23);
  assert.deepEqual(pngRowFilters(manual), [0, 2, 3, 2], 'строки 0, Up, Average, Up');
  const manualImage = await C.decodePNG(manual);
  assert.equal(manualImage.width, 5);
  assert.equal(manualImage.height, 4);
  for (let y = 0; y < 4; y += 1) {
    for (let x = 0; x < 5; x += 1) {
      const at = (y * 5 + x) * 4;
      assert.deepEqual(
        [manualImage.data[at], manualImage.data[at + 1], manualImage.data[at + 2]],
        [(x * 40 + y * 10) & 0xFF, (y * 60 + 5) & 0xFF, (x * 30 + y * 20 + 7) & 0xFF],
        'filtered pixel ' + x + ',' + y
      );
    }
  }
});

check('PNG: 16-бит серый (color type 0) приводится к 8 битам', async () => {
  const decoded = await C.decodePNG(base64ToBytes(FIXTURES.pngGray16));
  assert.equal(decoded.width, 8);
  assert.equal(decoded.height, 4);
  assert.equal(decoded.bitDepth, 16);
  for (let y = 0; y < 4; y += 1) {
    for (let x = 0; x < 8; x += 1) {
      const expected = Math.round(((y * 8 + x) * 2048 * 255) / 65535);
      const at = (y * 8 + x) * 4;
      assert.deepEqual(
        [decoded.data[at], decoded.data[at + 1], decoded.data[at + 2], decoded.data[at + 3]],
        [expected, expected, expected, 255],
        'gray16 pixel ' + x + ',' + y
      );
    }
  }
});

/* -------------------------------------------------------------------------- */
/* 4. TIFF roundtrip and tags                                                 */
/* -------------------------------------------------------------------------- */
check('TIFF 8/16 бит roundtrip, dpi 300 и ICC в тегах', async () => {  const image = makeImage(6, 5, 5);
  for (const bitDepth of [8, 16]) {
    for (const alpha of [false, true]) {
      const tiff = C.encodeTIFF({
        width: image.width,
        height: image.height,
        data: image.data,
        bitDepth,
        alpha,
        dpi: 300,
        icc: true
      });
      assert.equal(C.sniff(tiff), 'tiff');
      assert.equal(tiff[0], 0x49, 'little-endian II');
      assert.equal(tiff[1], 0x49);

      const directory = tiffDirectory(tiff);
      for (const tag of [256, 257, 258, 259, 262, 273, 274, 277, 278, 279, 282, 283, 284, 296, 305, 34675]) {
        assert.ok(directory.tags.has(tag), 'тег ' + tag + ' (bitDepth=' + bitDepth + ', alpha=' + alpha + ')');
      }
      const keepsAlpha = alpha && bitDepth === 8;
      assert.equal(directory.tags.get(258).count, keepsAlpha ? 4 : 3, 'BitsPerSample count = SamplesPerPixel');
      assert.equal(directory.tags.get(277).value, keepsAlpha ? 4 : 3, 'SamplesPerPixel');
      assert.equal(directory.tags.get(338) ? 1 : 0, keepsAlpha ? 1 : 0, 'ExtraSamples только с alpha');
      if (keepsAlpha) assert.equal(directory.tags.get(338).value, 2, 'ExtraSamples = unassociated');
      if (bitDepth === 16) assert.equal(directory.tags.get(258).count, 3, '16 бит без alpha, как desktop');

      const decoded = await C.decodeTIFF(tiff);
      assert.equal(decoded.width, 6);
      assert.equal(decoded.height, 5);
      assert.equal(decoded.bitDepth, bitDepth);
      assert.equal(decoded.format, 'tiff');
      assert.ok(Math.abs(decoded.dpi - 300) < 0.5, 'dpi ~ 300, получено ' + decoded.dpi);
      assert.ok(decoded.icc && decoded.icc.length > 500, 'ICC вернулся из decodeTIFF');
      assert.equal(String.fromCharCode(...decoded.icc.subarray(36, 40)), 'acsp');

      for (let at = 0; at < image.data.length; at += 4) {
        assert.equal(decoded.data[at], image.data[at], 'R ' + at + ' depth ' + bitDepth);
        assert.equal(decoded.data[at + 1], image.data[at + 1], 'G ' + at + ' depth ' + bitDepth);
        assert.equal(decoded.data[at + 2], image.data[at + 2], 'B ' + at + ' depth ' + bitDepth);
        assert.equal(decoded.data[at + 3], keepsAlpha ? image.data[at + 3] : 255, 'A ' + at + ' depth ' + bitDepth);
      }
    }
  }
});

check('TIFF: несколько strips (RowsPerStrip=1) собираются в одно изображение', async () => {
  const bytes = base64ToBytes(FIXTURES.multistrip);
  const directory = tiffDirectory(bytes);
  assert.equal(directory.tags.get(273).count, 3, 'три StripOffsets');
  assert.equal(directory.tags.get(279).count, 3, 'три StripByteCounts');
  const decoded = await C.decodeTIFF(bytes);
  assert.equal(decoded.width, 4);
  assert.equal(decoded.height, 3);
  const expected = FIXTURE_PIXELS.map((pixel) => [pixel[0], pixel[1], pixel[2], 255]);
  assert.deepEqual(pixelsOf(decoded), expected, 'пиксели multi-strip TIFF');
});

/* -------------------------------------------------------------------------- */
/* 5. BMP                                                                     */
/* -------------------------------------------------------------------------- */

check('BMP 24-bit roundtrip, выравнивание строк, dpi', async () => {
  const image = makeImage(7, 5, 6);
  const bmp = C.encodeBMP({ width: image.width, height: image.height, data: image.data, dpi: 300 });
  assert.equal(C.sniff(bmp), 'bmp');
  const view = new DataView(bmp.buffer, bmp.byteOffset, bmp.byteLength);
  const rowStride = Math.ceil((image.width * 3) / 4) * 4;
  assert.equal(view.getUint32(2, true), 14 + 40 + rowStride * image.height, 'bfSize');
  assert.equal(view.getUint32(14, true), 40, 'BITMAPINFOHEADER size');
  assert.equal(view.getUint16(28, true), 24, 'biBitCount');
  assert.equal(view.getUint32(30, true), 0, 'BI_RGB');
  assert.equal(view.getInt32(22, true), image.height, 'positive height = bottom-up');

  const decoded = C.decodeBMP(bmp);
  assert.equal(decoded.width, 7);
  assert.equal(decoded.height, 5);
  assert.equal(decoded.bitDepth, 8);
  assert.equal(decoded.format, 'bmp');
  assert.ok(Math.abs(decoded.dpi - 300) < 0.5, 'BMP dpi ~ 300, получено ' + decoded.dpi);
  assert.deepEqual(rgbPixels(7, 5, decoded.data), rgbPixels(7, 5, image.data));
  for (let at = 3; at < decoded.data.length; at += 4) assert.equal(decoded.data[at], 255, 'alpha = 255');
});

check('BMP: 32-бит BI_BITFIELDS сверху вниз не падает и даёт верные каналы', () => {
  // Hand-built 2x2 top-down 32-bit BI_BITFIELDS file: AARRGGBB masks.
  const width = 2;
  const height = 2;
  const pixels = [
    [0x00112233, 0x00445566],
    [0x00778899, 0x00AABBCC]
  ];
  const rowStride = width * 4;
  const bytes = new Uint8Array(14 + 40 + 16 + rowStride * height);
  const view = new DataView(bytes.buffer);
  bytes[0] = 0x42;
  bytes[1] = 0x4D;
  view.setUint32(2, bytes.length, true);
  view.setUint32(10, 14 + 40 + 16, true);
  view.setUint32(14, 40, true);
  view.setInt32(18, width, true);
  view.setInt32(22, -height, true); // negative height: rows stored top-down
  view.setUint16(26, 1, true);
  view.setUint16(28, 32, true);
  view.setUint32(30, 3, true); // BI_BITFIELDS
  view.setUint32(34, rowStride * height, true);
  view.setUint32(54, 0x00FF0000, true);
  view.setUint32(58, 0x0000FF00, true);
  view.setUint32(62, 0x000000FF, true);
  view.setUint32(66, 0xFF000000, true);
  let at = 14 + 40 + 16;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      view.setUint32(at + x * 4, pixels[y][x], true);
    }
    at += rowStride;
  }
  const decoded = C.decodeBMP(bytes);
  assert.equal(decoded.width, 2);
  assert.equal(decoded.height, 2);
  assert.deepEqual(
    Array.from(decoded.data),
    [0x11, 0x22, 0x33, 255, 0x44, 0x55, 0x66, 255, 0x77, 0x88, 0x99, 255, 0xAA, 0xBB, 0xCC, 255]
  );
});

check('BMP: 8-бит палитра (BI_RGB) декодируется с учётом CLRQUAD', () => {
  const width = 3;
  const height = 2;
  const rowStride = Math.ceil(width / 4) * 4;
  const palette = [[0, 0, 0], [255, 0, 0], [0, 255, 0], [0, 0, 255]];
  const bytes = new Uint8Array(14 + 40 + palette.length * 4 + rowStride * height);
  const view = new DataView(bytes.buffer);
  bytes[0] = 0x42;
  bytes[1] = 0x4D;
  view.setUint32(2, bytes.length, true);
  view.setUint32(10, 14 + 40 + palette.length * 4, true);
  view.setUint32(14, 40, true);
  view.setInt32(18, width, true);
  view.setInt32(22, height, true); // bottom-up
  view.setUint16(26, 1, true);
  view.setUint16(28, 8, true);
  view.setUint32(30, 0, true);
  view.setUint32(34, rowStride * height, true);
  view.setUint32(46, palette.length, true);
  palette.forEach((color, index) => {
    const at = 54 + index * 4;
    // CLRQUAD is stored as B, G, R, reserved
    bytes[at] = color[2];
    bytes[at + 1] = color[1];
    bytes[at + 2] = color[0];
    bytes[at + 3] = 0;
  });
  // Stored rows are bottom-up: first stored row is the bottom of the image.
  const stored = [[0, 1, 2], [1, 2, 3]];
  let at = 54 + palette.length * 4;
  stored.forEach((row) => {
    row.forEach((index, x) => {
      bytes[at + x] = index;
    });
    at += rowStride;
  });
  const decoded = C.decodeBMP(bytes);
  assert.equal(decoded.width, 3);
  assert.equal(decoded.height, 2);
  assert.deepEqual(pixelsOf(decoded), [
    [255, 0, 0, 255], [0, 255, 0, 255], [0, 0, 255, 255],
    [0, 0, 0, 255], [255, 0, 0, 255], [0, 255, 0, 255]
  ]);
});

check('BMP: слишком большие размеры отклоняются до выделения памяти', () => {
  const image = { width: 2, height: 2, data: new Uint8ClampedArray(16).fill(255) };
  const bmp = C.encodeBMP({ width: 2, height: 2, data: image.data });
  const view = new DataView(bmp.buffer, bmp.byteOffset, bmp.byteLength);
  view.setInt32(18, 60000, true);
  view.setInt32(22, 60000, true);
  assert.throws(() => C.decodeBMP(bmp), /50 Мп|65535/);
});

/* -------------------------------------------------------------------------- */
/* 6. TIFF fixture decoders                                                   */
/* -------------------------------------------------------------------------- */

async function assertFixturePixels(name, expected) {
  const decoded = await C.decodeTIFF(base64ToBytes(FIXTURES[name]));
  assert.equal(decoded.format, 'tiff');
  const actual = [];
  for (let at = 0; at < decoded.data.length; at += 4) {
    actual.push([decoded.data[at], decoded.data[at + 1], decoded.data[at + 2], decoded.data[at + 3]]);
  }
  assert.deepEqual(actual, expected, 'пиксели фикстуры ' + name);
  return decoded;
}

check('TIFF LZW, PackBits и Deflate (Pillow) декодируются в исходные пиксели', async () => {
  const rgbExpected = FIXTURE_PIXELS.map((pixel) => [pixel[0], pixel[1], pixel[2], 255]);
  for (const name of ['lzw', 'packbits', 'deflate']) {
    const decoded = await assertFixturePixels(name, rgbExpected);
    assert.equal(decoded.width, 4);
    assert.equal(decoded.height, 3);
    assert.equal(decoded.bitDepth, 8);
  }
});

check('TIFF Predictor 2 (horizontal differencing) декодируется', async () => {
  const rgbExpected = FIXTURE_PIXELS.map((pixel) => [pixel[0], pixel[1], pixel[2], 255]);
  await assertFixturePixels('predictor2', rgbExpected);
});

check('TIFF LZW: поток 24x24 со сменой разрядности кодов (9->10->11 бит)', async () => {
  const decoded = await C.decodeTIFF(base64ToBytes(FIXTURES.lzwLarge));
  assert.equal(decoded.width, 24);
  assert.equal(decoded.height, 24);
  assert.equal(decoded.bitDepth, 8);
  const expected = lcgBytes(24 * 24 * 3);
  const actual = [];
  for (let at = 0; at < decoded.data.length; at += 4) {
    actual.push(decoded.data[at], decoded.data[at + 1], decoded.data[at + 2]);
    assert.equal(decoded.data[at + 3], 255, 'alpha at ' + at);
  }
  assert.deepEqual(actual, Array.from(expected), 'LZW-поток с расширением кодов');
});

check('TIFF Photometric 0/1 (WhiteIsZero и BlackIsZero) и 16 бит', async () => {
  const inverted = await assertFixturePixels('grayWhiteIsZero', [
    [245, 245, 245, 255], [235, 235, 235, 255], [225, 225, 225, 255],
    [215, 215, 215, 255], [205, 205, 205, 255], [195, 195, 195, 255]
  ]);
  assert.equal(inverted.width, 3);
  assert.equal(inverted.height, 2);

  await assertFixturePixels('gray', [
    [10, 10, 10, 255], [20, 20, 20, 255], [30, 30, 30, 255],
    [40, 40, 40, 255], [50, 50, 50, 255], [60, 60, 60, 255]
  ]);

  const sixteen = await assertFixturePixels('rgb16', [
    [0, 1, 255, 255], [128, 1, 18, 255],
    [18, 128, 1, 255], [255, 1, 0, 255]
  ]);
  assert.equal(sixteen.bitDepth, 16);
});

/* -------------------------------------------------------------------------- */
/* 7. ICC profile                                                             */
/* -------------------------------------------------------------------------- */

check('srgbICC(): acsp на смещении 36, реальный размер littleCMS-профиля', () => {
  const profile = C.srgbICC();
  assert.ok(profile instanceof Uint8Array);
  assert.equal(String.fromCharCode(...profile.subarray(36, 40)), 'acsp', "сигнатура 'acsp' на 36");
  assert.equal(String.fromCharCode(...profile.subarray(16, 20)), 'RGB ', 'color space RGB');
  assert.ok(profile.length > 500, 'длина профиля ' + profile.length + ' байт');
  assert.equal(readUint32(profile, 0), profile.length, 'поле размера в заголовке ICC');
  assert.equal(readUint32(profile, 0) >= 1, true);

  const before = profile[36];
  profile[36] = 0;
  assert.equal(C.srgbICC()[36], before, 'srgbICC() отдаёт копию, кэш не портится');
});

/* -------------------------------------------------------------------------- */
/* 8. sniff, EXIF, оценка размера                                             */
/* -------------------------------------------------------------------------- */

check('sniff() распознаёт png/tiff/bmp, jpeg/webp и не путает мусор', async () => {
  const image = makeImage(3, 3, 7);
  const png = await C.encodePNG({ width: 3, height: 3, data: image.data, alpha: true });
  const tiff = C.encodeTIFF({ width: 3, height: 3, data: image.data });
  const bmp = C.encodeBMP({ width: 3, height: 3, data: image.data });
  assert.equal(C.sniff(png), 'png');
  assert.equal(C.sniff(tiff), 'tiff');
  assert.equal(C.sniff(bmp), 'bmp');
  assert.equal(C.sniff(new Uint8Array([0xFF, 0xD8, 0xFF, 0xE0, 0x00])), 'jpeg');
  const webp = new Uint8Array(16);
  webp.set([0x52, 0x49, 0x46, 0x46], 0);
  webp.set([0x57, 0x45, 0x42, 0x50], 8);
  assert.equal(C.sniff(webp), 'webp');
  assert.equal(C.sniff(new Uint8Array([1, 2, 3, 4, 5])), null);
  assert.equal(C.sniff(new TextEncoder().encode('BM not a bitmap at all')), null);
  assert.equal(C.sniff(png.buffer), 'png', 'ArrayBuffer тоже принимается');
});

check('exifOrientation1() — минимальный EXIF c Orientation=1', () => {
  const exif = C.exifOrientation1();
  assert.equal(exif.length, 26);
  const view = new DataView(exif.buffer, exif.byteOffset, exif.byteLength);
  assert.equal(String.fromCharCode(exif[0], exif[1]), 'II', 'little-endian');
  assert.equal(view.getUint16(2, true), 42, 'TIFF magic');
  assert.equal(view.getUint32(4, true), 8, 'IFD offset');
  assert.equal(view.getUint16(8, true), 1, 'одна запись');
  assert.equal(view.getUint16(10, true), 0x0112, 'тег Orientation');
  assert.equal(view.getUint16(12, true), 3, 'тип SHORT');
  assert.equal(view.getUint32(14, true), 1, 'count 1');
  assert.equal(view.getUint16(18, true), 1, 'значение 1');
  assert.equal(view.getUint32(22, true), 0, 'нет следующего IFD');
});

check('estimateBytes() даёт число для валидных опций и null для мусора', () => {
  const small = C.estimateBytes({ width: 100, height: 100, alpha: false });
  const large = C.estimateBytes({ width: 100, height: 100, alpha: false, bitDepth: 16 });
  assert.equal(typeof small, 'number');
  assert.ok(small > 100 * 100 * 3 * 0.4 && small < 100 * 100 * 3, 'оценка в разумных пределах');
  assert.ok(large > small, '16 бит оценивается больше');
  assert.equal(C.estimateBytes({ width: 0, height: 10 }), null);
  assert.equal(C.estimateBytes({}), null);
  assert.equal(C.estimateBytes(null), null);
});

main();
