'use strict';

/*
 * Запись PDF: структура, xref, размер страницы, сжатие и распаковка обратно.
 *
 *   node tests/web/pdf.test.cjs
 */
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const zlib = require('node:zlib');
const assert = require('node:assert/strict');

const root = path.join(__dirname, '..', '..');
const context = { console, TextEncoder, TextDecoder };
context.self = context;
vm.createContext(context);
vm.runInContext(fs.readFileSync(path.join(root, 'docs', 'app', 'pdf.js'), 'utf8'), context, {
  filename: 'pdf.js'
});
const P = context.DSA_PDF;

let failures = 0;
let passes = 0;

async function check(name, fn) {
  try {
    await fn();
    passes += 1;
    console.log(`ok   ${name}`);
  } catch (error) {
    failures += 1;
    console.error(`FAIL ${name} — ${error.message}`);
  }
}

const text = (bytes) => Buffer.from(bytes).toString('latin1');
const deflate = async (bytes) => new Uint8Array(zlib.deflateSync(Buffer.from(bytes)));

const rgbImage = (width, height, fill) => {
  const pixels = new Uint8Array(width * height * 3);
  for (let i = 0; i < width * height; i += 1) {
    const [r, g, b] = fill(i);
    pixels[i * 3] = r;
    pixels[i * 3 + 1] = g;
    pixels[i * 3 + 2] = b;
  }
  return { width, height, pixels };
};

/* Достаёт поток изображения как латинскую строку. */
function imageStream(pdfText) {
  const marker = pdfText.indexOf('/Subtype /Image');
  const streamStart = pdfText.indexOf('stream\n', marker);
  const start = streamStart + 'stream\n'.length;
  const end = pdfText.indexOf('\nendstream', start);
  return pdfText.slice(start, end);
}

async function main() {
  await check('модуль экспортирует API', () => {
    assert.ok(P);
    for (const name of ['buildPdf', 'flattenToRgb', 'toGray', 'points']) {
      assert.equal(typeof P[name], 'function', name);
    }
  });

  await check('структура PDF: заголовок, объекты, trailer', async () => {
    const image = rgbImage(4, 3, () => [10, 200, 30]);
    const bytes = await P.buildPdf({ width: 4, height: 3, dpi: 72, pixels: image.pixels, deflate });
    const pdfText = text(bytes);
    assert.ok(pdfText.startsWith('%PDF-1.4'), 'заголовок');
    for (const marker of ['/Type /Catalog', '/Type /Pages', '/Type /Page', '/Subtype /Image', '/Root 1 0 R']) {
      assert.ok(pdfText.includes(marker), marker);
    }
    assert.ok(pdfText.trimEnd().endsWith('%%EOF'), 'конец файла');
    assert.ok(pdfText.includes('/Width 4 /Height 3'), 'размеры изображения');
    assert.ok(pdfText.includes('/ColorSpace /DeviceRGB'), 'цветовое пространство');
  });

  await check('xref: смещения указывают на начала объектов', async () => {
    const image = rgbImage(2, 2, () => [0, 0, 0]);
    const bytes = await P.buildPdf({ width: 2, height: 2, pixels: image.pixels, deflate });
    const pdfText = text(bytes);
    // «xref» входит в «startxref» — ищем отдельную строку таблицы.
    const xrefIndex = pdfText.indexOf('\nxref\n') + 1;
    const startxref = Number(/startxref\s+(\d+)/.exec(pdfText)[1]);
    assert.equal(startxref, xrefIndex, 'startxref должен указывать на таблицу');
    // строки таблицы: 'xref', '0 N', запись объекта 0 (свободная), затем объекты
    const entries = pdfText.slice(xrefIndex).split('\n').slice(3, 8);
    entries.forEach((line, index) => {
      const offset = Number(line.slice(0, 10));
      const header = pdfText.slice(offset, offset + 12);
      assert.ok(header.startsWith(`${index + 1} 0 obj`), `объект ${index + 1}: ${header}`);
    });
  });

  await check('содержимое страницы рисует изображение (Im0 Do, точный Length)', async () => {
    const image = rgbImage(4, 3, () => [10, 200, 30]);
    const bytes = await P.buildPdf({ width: 4, height: 3, dpi: 72, pixels: image.pixels, deflate });
    const pdfText = text(bytes);
    const objStart = pdfText.indexOf('4 0 obj');
    assert.ok(objStart >= 0, 'объект содержимого 4 0 obj');
    const streamStart = pdfText.indexOf('stream\n', objStart) + 'stream\n'.length;
    const end = pdfText.indexOf('endstream', streamStart);
    const content = pdfText.slice(streamStart, end);
    assert.ok(content.includes('/Im0 Do'), 'оператор вывода изображения');
    assert.ok(content.includes(' cm'), 'масштаб изображения на страницу');
    const declared = Number(/\/Length (\d+)/.exec(pdfText.slice(objStart, streamStart))[1]);
    assert.equal(declared, content.length, '/Length совпадает с потоком');
    assert.ok(pdfText.includes('/XObject << /Im0 5 0 R >>'), 'ссылка на изображение');
  });

  await check('сжатие: поток распаковывается в исходные пиксели', async () => {
    const image = rgbImage(5, 4, (i) => [i * 10, 255 - i, 128]);
    const bytes = await P.buildPdf({ width: 5, height: 4, pixels: image.pixels, deflate });
    const pdfText = text(bytes);
    assert.ok(pdfText.includes('/Filter /FlateDecode'));
    const raw = Buffer.from(imageStream(pdfText), 'latin1');
    const unpacked = zlib.inflateSync(raw);
    assert.deepEqual(Array.from(unpacked), Array.from(image.pixels));
  });

  await check('без сжатия поток кладётся как есть', async () => {
    const image = rgbImage(2, 2, () => [7, 7, 7]);
    const bytes = await P.buildPdf({ width: 2, height: 2, pixels: image.pixels });
    const pdfText = text(bytes);
    assert.equal(pdfText.includes('/FlateDecode'), false);
    const raw = imageStream(pdfText);
    assert.equal(raw.length, image.pixels.length);
  });

  await check('размер страницы считается из DPI', async () => {
    const pixels = new Uint8Array(300 * 150 * 3);
    const at72 = text(await P.buildPdf({ width: 300, height: 150, dpi: 72, pixels }));
    assert.ok(at72.includes('/MediaBox [0 0 300.000 150.000]'), at72.match(/\/MediaBox[^\]]+\]/)[0]);
    const at300 = text(await P.buildPdf({ width: 300, height: 150, dpi: 300, pixels }));
    assert.ok(at300.includes('/MediaBox [0 0 72.000 36.000]'), at300.match(/\/MediaBox[^\]]+\]/)[0]);
    assert.equal(P.points(300, 96), 225);
  });

  await check('серый режим: DeviceGray и один байт на точку', async () => {
    const gray = P.toGray({
      width: 3,
      height: 2,
      data: Uint8ClampedArray.from(Array.from({ length: 6 }, () => [128, 128, 128, 255]).flat())
    });
    assert.equal(gray.pixels.length, 6);
    const pdfText = text(await P.buildPdf({ width: 3, height: 2, colorSpace: 'gray', pixels: gray.pixels }));
    assert.ok(pdfText.includes('/ColorSpace /DeviceGray'));
    assert.ok(pdfText.includes('/Width 3 /Height 2'));
  });

  await check('неверные размеры и данные — понятные ошибки', async () => {
    await assert.rejects(() => P.buildPdf({ width: 0, height: 4, pixels: new Uint8Array(12) }), /положительные/);
    await assert.rejects(
      () => P.buildPdf({ width: 2, height: 2, pixels: new Uint8Array(4) }),
      /ожидалось 12 байт/
    );
  });

  await check('flattenToRgb подмешивает фон и укладывается в длину', () => {
    const flat = P.flattenToRgb({
      width: 2,
      height: 1,
      data: Uint8ClampedArray.from([255, 0, 0, 0, 255, 0, 0, 255])
    }, '#000000');
    assert.equal(flat.pixels.length, 6);
    assert.deepEqual(Array.from(flat.pixels), [0, 0, 0, 255, 0, 0]);
  });

  await check('серый по Rec. 709', () => {
    const gray = P.toGray({ width: 1, height: 1, data: Uint8ClampedArray.from([255, 0, 0, 255]) });
    assert.equal(gray.pixels[0], 54);
  });

  await check('результат детерминирован', async () => {
    const image = rgbImage(3, 3, (i) => [i, i * 2, i * 3]);
    const first = await P.buildPdf({ width: 3, height: 3, dpi: 150, pixels: image.pixels, deflate });
    const second = await P.buildPdf({ width: 3, height: 3, dpi: 150, pixels: image.pixels, deflate });
    assert.deepEqual(Array.from(first), Array.from(second));
  });

  console.log(`проверок пройдено: ${passes}`);
  if (failures) {
    console.error(`pdf tests: ${failures} failure(s)`);
    process.exit(1);
  }
  console.log('pdf tests: PASS');
}

main();
