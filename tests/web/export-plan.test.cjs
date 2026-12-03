'use strict';

/*
 * План экспорта: матрица «формат × параметр», оценка размера, физический
 * размер, предупреждения и SVG-пределы.
 *
 *   node tests/web/export-plan.test.cjs
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..', '..');
const context = { console };
context.self = context;
vm.createContext(context);
vm.runInContext(fs.readFileSync(path.join(root, 'docs', 'app', 'export-plan.js'), 'utf8'), context, {
  filename: 'export-plan.js'
});
const P = context.DSA_EXPORT_PLAN;

// Кодек нужен, чтобы сравнивать оценку с реальным размером PNG/BMP/TIFF.
vm.runInThisContext(fs.readFileSync(path.join(root, 'docs', 'app', 'codec.js'), 'utf8'), {
  filename: 'codec.js'
});
const CODEC = globalThis.DSCODEC;

let failures = 0;
const pending = [];
function check(name, fn) {
  try {
    const result = fn();
    if (result && typeof result.then === 'function') {
      pending.push(result.then(
        () => console.log(`ok   ${name}`),
        (error) => {
          failures += 1;
          console.error(`FAIL ${name} — ${error.message}`);
        }
      ));
      return;
    }
    console.log(`ok   ${name}`);
  } catch (error) {
    failures += 1;
    console.error(`FAIL ${name} — ${error.message}`);
  }
}

const settings = (patch) => Object.assign({
  format: 'png', width: 1200, height: 800, depth: 8, quality: 92,
  alpha: 'keep', background: '#ffffff', dpi: 300,
  icc: true, exif: true, channels: 'none', black: 'ucr',
  vector: { mode: 'region', maxColors: 16, simplify: 0.6, minRegion: 4 }
}, patch);

check('матрица: глубина, альфа, ICC, EXIF, DPI, каналы', () => {
  const png = P.resolve(settings());
  assert.equal(png.depth, 8);
  assert.equal(png.alpha, true);
  assert.equal(png.icc, true);
  assert.equal(png.exif, true);
  assert.equal(png.channels, 'none');
  const jpeg = P.resolve(settings({ format: 'jpeg' }));
  assert.equal(jpeg.alpha, false);
  assert.equal(jpeg.depth, 8);
  assert.equal(jpeg.exif, true);
  const webp = P.resolve(settings({ format: 'webp' }));
  assert.equal(webp.alpha, true);
  assert.equal(webp.icc, false);
  assert.equal(webp.exif, false);
  const tiff16 = P.resolve(settings({ format: 'tiff', depth: 16 }));
  assert.equal(tiff16.depth, 16);
  assert.equal(tiff16.alpha, false);
  assert.equal(P.resolve(settings({ format: 'png', depth: 16 })).alpha, false);
  const bmp = P.resolve(settings({ format: 'bmp', channels: 'cmyk' }));
  assert.equal(bmp.channels, 'cmyk');
  assert.equal(bmp.icc, false);
  const pdf = P.resolve(settings({ format: 'pdf', channels: 'rgb' }));
  assert.equal(pdf.channels, 'none');
  const svg = P.resolve(settings({ format: 'svg', channels: 'cmyk', depth: 16 }));
  assert.equal(svg.channels, 'none');
  assert.equal(svg.depth, 8);
});

check('неподдерживаемая глубина приводится к 8, качество и DPI — к диапазону', () => {
  assert.equal(P.resolve(settings({ format: 'jpeg', depth: 16 })).depth, 8);
  assert.equal(P.resolve(settings({ quality: 5 })).quality, 30);
  assert.equal(P.resolve(settings({ quality: 500 })).quality, 100);
  assert.equal(P.resolve(settings({ dpi: -5 })).dpi, 1);
  assert.equal(P.resolve(settings({ dpi: 99999 })).dpi, 2400);
  assert.equal(P.resolve(settings({ width: 0, height: -3 })).width, 1);
  assert.equal(P.resolve(settings({ width: 999999 })).width, 20000);
});

check('DPI из источника и фон', () => {
  const plan = P.resolve(settings({ dpiSource: true, dpi: 72 }), 600);
  assert.equal(plan.dpi, 600);
  assert.equal(P.resolve(settings({ dpiSource: false, dpi: 300 }), 600).dpi, 300);
  assert.equal(P.resolve(settings({ background: 'red' })).background, '#ffffff');
  assert.equal(P.resolve(settings({ background: '#AABBCC' })).background, '#aabbcc');
});

check('каналы действуют только для растровых форматов', () => {
  assert.equal(P.resolve(settings({ format: 'png', channels: 'cmyk' })).separations, true);
  assert.equal(P.resolve(settings({ format: 'pdf', channels: 'cmyk' })).separations, false);
  assert.equal(P.resolve(settings({ format: 'svg', channels: 'rgb' })).separations, false);
  assert.equal(P.resolve(settings({ format: 'png', channels: 'none' })).separations, false);
});

check('физический размер: пиксели / DPI × 25,4', () => {
  const size = P.physicalSize(1200, 800, 300);
  assert.equal(Math.round(size.widthMm * 10) / 10, 101.6);
  assert.equal(Math.round(size.heightMm * 10) / 10, 67.7);
  assert.match(P.physicalText(1200, 800, 300), /101\.6×67\.7 мм · 300 DPI/);
  assert.equal(P.physicalSize(1200, 800, 72).widthMm, 423.3333333333333);
});

check('оценка растёт с размером и глубиной, зависит от формата и качества', () => {
  const png8 = P.estimateBytes(settings({ format: 'png' }));
  const png16 = P.estimateBytes(settings({ format: 'png', depth: 16 }));
  assert.ok(png16 > png8, '16 бит больше 8 бит');
  const big = P.estimateBytes(settings({ width: 2400, height: 1600 }));
  assert.ok(big > png8 * 3.5, 'вчетверо больше пикселей — вчетверо больше файл');
  const jpegLow = P.estimateBytes(settings({ format: 'jpeg', quality: 40 }));
  const jpegHigh = P.estimateBytes(settings({ format: 'jpeg', quality: 95 }));
  assert.ok(jpegHigh > jpegLow * 2, 'качество влияет на JPEG');
  const bmp = P.estimateBytes(settings({ format: 'bmp' }));
  assert.equal(bmp, 1200 * 800 * 3 + 512);
  assert.equal(P.estimateBytes(settings({ format: 'svg' })), null);
  assert.equal(P.estimateBytes(settings({ format: 'png', channels: 'cmyk' })), null);
});

check('оценка PNG/BMP/TIFF согласуется с реальным кодеком (±60 %)', async () => {
  const width = 96;
  const height = 64;
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const i = (y * width + x) * 4;
      const checker = ((x >> 2) + (y >> 2)) % 2;
      data[i] = checker ? 20 : 235;
      data[i + 1] = (x * 255 / width) | 0;
      data[i + 2] = (y * 255 / height) | 0;
      data[i + 3] = 255;
    }
  }
  const png = await CODEC.encodePNG({ width, height, data, alpha: false, bitDepth: 8, dpi: 72, icc: false, exif: false });
  const real = {
    png: png.length,
    bmp: CODEC.encodeBMP({ width, height, data, dpi: 72 }).length,
    tiff: CODEC.encodeTIFF({ width, height, data, alpha: false, bitDepth: 8, dpi: 72, icc: false }).length
  };
  for (const format of ['png', 'bmp', 'tiff']) {
    const estimated = P.estimateBytes(settings({ format, width, height, alpha: 'background', icc: false, exif: false }));
    const ratio = estimated / real[format];
    assert.ok(ratio > 0.4 && ratio < 1.6, `${format}: оценка ${estimated}, факт ${real[format]}, отношение ${ratio.toFixed(2)}`);
  }
});

check('предупреждения: лимиты пикселей и SVG', () => {
  const huge = P.resolve(settings({ width: 9000, height: 6000 }));
  const errors = P.warnings(huge, null).filter((item) => item.level === 'error');
  assert.equal(errors.length, 1);
  assert.match(errors[0].text, /50 Мп/);
  const svgHuge = P.resolve(settings({ format: 'svg', width: 8000, height: 5800 }));
  const svgErrors = P.warnings(svgHuge, null).filter((item) => item.level === 'error');
  assert.equal(svgErrors.length, 1);
  assert.match(svgErrors[0].text, /40 Мп/);
  assert.ok(P.svgPreflight(P.resolve(settings({ format: 'svg', width: 3000, height: 2000 }))));
  assert.equal(P.svgPreflight(P.resolve(settings({ format: 'png' }))), null);
});

check('предупреждения: масштаб, JPEG-альфа, 16 бит', () => {
  const scaled = P.resolve(settings({ width: 600, height: 400 }));
  assert.ok(P.warnings(scaled, { width: 1200, height: 800 }).some((item) => /Масштаб 50/.test(item.text)));
  const jpeg = P.resolve(settings({ format: 'jpeg' }));
  assert.ok(P.warnings(jpeg, null).some((item) => /JPEG не хранит альфу/.test(item.text)));
  const deep = P.resolve(settings({ depth: 16 }));
  assert.ok(P.warnings(deep, null).some((item) => /16 бит/.test(item.text)));
});

check('заметка описывает формат и физический размер', () => {
  assert.match(P.note(P.resolve(settings({ format: 'pdf' }))), /PDF: одна страница .*мм.*не PDF\/X/);
  assert.match(P.note(P.resolve(settings({ format: 'svg' }))), /SVG: вектор/);
  assert.match(P.note(P.resolve(settings({ format: 'png', channels: 'cmyk', black: 'gcr' }))), /4 серых PNG \(CMYK, чёрная: GCR 70 %\)/);
  assert.match(P.note(P.resolve(settings({ format: 'tiff', depth: 8 }))), /TIFF: альфа сохраняется; ICC sRGB; .*мм · 300 DPI/);
  // DPI не дублируется: раньше он стоял и в метаданных, и в физическом размере.
  const tiffNote = P.note(P.resolve(settings({ format: 'tiff', depth: 8 })));
  assert.equal(tiffNote.match(/300 DPI/g).length, 1, tiffNote);
  assert.match(P.note(P.resolve(settings({ format: 'tiff', depth: 16, alpha: 'background' }))), /фон #ffffff подмешан/);
});

Promise.all(pending).then(() => {
  if (failures) {
    console.error(`\nexport-plan tests: FAIL (${failures})`);
    process.exit(1);
  }
  console.log('\nexport-plan tests: PASS');
});
