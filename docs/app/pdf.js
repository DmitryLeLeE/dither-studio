/* Dither Studio Web — запись PDF.
 *
 * Минимальный, но корректный PDF 1.4: одна страница, изображение как
 * XObject /DeviceRGB (или /DeviceGray) с FlateDecode, размер страницы в
 * точках из DPI. Без векторных операций, без шрифтов, без PDF/X-метаданных —
 * это «положить картинку на страницу нужного размера», а не типографский PDF.
 *
 * Модуль без DOM: сборка байтов и проверка структуры — в node, сжатие можно
 * подменить обычным zlib.
 */
(function (root) {
  'use strict';

  function PdfError(message) {
    const error = new Error(message);
    error.name = 'PdfError';
    return error;
  }

  const encoder = new TextEncoder();

  function ascii(text) {
    return encoder.encode(text);
  }

  function pad10(value) {
    return String(value).padStart(10, '0');
  }

  function points(px, dpi) {
    const safeDpi = Number(dpi) > 0 ? Number(dpi) : 72;
    return (Number(px) / safeDpi) * 72;
  }

  /* Собирает PDF. pixels — RGB (3 байта на точку) или серый (1 байт).
   * deflate — функция (Uint8Array) → Promise<Uint8Array>; без неё поток
   * кладётся несжатым (так писать можно, просто файл больше). */
  async function buildPdf(options) {
    const opts = options || {};
    const width = Math.round(Number(opts.width));
    const height = Math.round(Number(opts.height));
    if (!(width > 0 && height > 0)) throw PdfError('PDF: нужны положительные ширина и высота');
    const gray = opts.colorSpace === 'gray';
    const perPixel = gray ? 1 : 3;
    const pixels = opts.pixels;
    if (!pixels || pixels.length !== width * height * perPixel) {
      throw PdfError(`PDF: ожидалось ${width * height * perPixel} байт (${gray ? 'серый' : 'RGB'}), получено ${pixels ? pixels.length : 0}`);
    }
    const dpi = Number(opts.dpi) > 0 ? Number(opts.dpi) : 72;
    const pageWidth = points(width, dpi);
    const pageHeight = points(height, dpi);
    let stream = pixels;
    let filter = '';
    if (typeof opts.deflate === 'function') {
      const packed = await opts.deflate(pixels);
      if (packed && packed.length) {
        stream = packed;
        filter = ' /Filter /FlateDecode';
      }
    }

    const chunks = [];
    const offsets = [];
    let position = 0;
    const push = (data) => {
      const bytes = typeof data === 'string' ? ascii(data) : data;
      chunks.push(bytes);
      position += bytes.length;
    };

    push('%PDF-1.4\n%\u00e2\u00e3\u00cf\u00d3\n');

    const addObject = (number, parts) => {
      offsets[number] = position;
      push(`${number} 0 obj\n`);
      for (const part of parts) push(part);
      push('endobj\n');
    };

    addObject(1, ['<< /Type /Catalog /Pages 2 0 R >>\n']);
    addObject(2, ['<< /Type /Pages /Kids [3 0 R] /Count 1 >>\n']);
    addObject(3, [
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageWidth.toFixed(3)} ${pageHeight.toFixed(3)}]`,
      ' /Resources << /XObject << /Im0 5 0 R >> >> /Contents 4 0 R >>\n'
    ]);
    // Содержимое страницы: изображение масштабируется на весь MediaBox.
    // Без этого оператора PDF открывается пустой страницей (было до фазы 1).
    const content = `q\n${pageWidth.toFixed(3)} 0 0 ${pageHeight.toFixed(3)} 0 0 cm\n/Im0 Do\nQ\n`;
    addObject(4, [`<< /Length ${ascii(content).length} >>\nstream\n`, content, 'endstream\n']);
    addObject(5, [
      `<< /Type /XObject /Subtype /Image /Width ${width} /Height ${height}`,
      ` /ColorSpace /${gray ? 'DeviceGray' : 'DeviceRGB'} /BitsPerComponent 8`,
      `${filter} /Length ${stream.length} >>\nstream\n`,
      stream,
      '\nendstream\n'
    ]);

    const xrefStart = position;
    const objectCount = 6;
    let xref = `xref\n0 ${objectCount}\n0000000000 65535 f \n`;
    for (let number = 1; number < objectCount; number += 1) {
      xref += `${pad10(offsets[number])} 00000 n \n`;
    }
    push(xref);
    push(`trailer\n<< /Size ${objectCount} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`);

    const total = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
    const out = new Uint8Array(total);
    let cursor = 0;
    for (const chunk of chunks) {
      out.set(chunk, cursor);
      cursor += chunk.length;
    }
    return out;
  }

  /* RGB-массив с альфой → RGB без альфы, подмешанный к фону. */
  function flattenToRgb(image, background) {
    const width = image.width;
    const height = image.height;
    const hex = String(background || '#ffffff').replace('#', '');
    const br = parseInt(hex.slice(0, 2), 16) || 0;
    const bg = parseInt(hex.slice(2, 4), 16) || 0;
    const bb = parseInt(hex.slice(4, 6), 16) || 0;
    const out = new Uint8Array(width * height * 3);
    for (let index = 0, target = 0; index < width * height * 4; index += 4, target += 3) {
      const alpha = image.data[index + 3] / 255;
      out[target] = image.data[index] * alpha + br * (1 - alpha);
      out[target + 1] = image.data[index + 1] * alpha + bg * (1 - alpha);
      out[target + 2] = image.data[index + 2] * alpha + bb * (1 - alpha);
    }
    return { width, height, pixels: out };
  }

  /* RGB → серый по Rec. 709 (для ч/б страниц). */
  function toGray(image) {
    const width = image.width;
    const height = image.height;
    const out = new Uint8Array(width * height);
    for (let index = 0, target = 0; index < width * height * 4; index += 4, target += 1) {
      out[target] = Math.round(
        0.2126 * image.data[index] + 0.7152 * image.data[index + 1] + 0.0722 * image.data[index + 2]
      );
    }
    return { width, height, pixels: out };
  }

  root.DSA_PDF = { buildPdf, flattenToRgb, toGray, points, PdfError };
})(typeof self !== 'undefined' ? self : this);
