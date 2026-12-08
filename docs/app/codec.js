/*
 * Dither Studio Web — self-contained image codec (PNG / TIFF / BMP).
 *
 * No DOM, no network and no third-party code: only what Node 24 and Chromium
 * both provide (CompressionStream / DecompressionStream, DataView, typed
 * arrays).  The desktop app writes the same formats in Python
 * (ditherstudio/core/formats.py); this module is the web counterpart, so the
 * browser build can export 16-bit PNG/TIFF and import formats that the browser
 * itself does not decode (TIFF, BMP).
 *
 * Contract — window.DSCODEC:
 *   sniff(bytes)          -> 'png' | 'jpeg' | 'webp' | 'tiff' | 'bmp' | null
 *   srgbICC()             -> Uint8Array        (real littleCMS sRGB profile)
 *   encodePNG(opts)       -> Promise<Uint8Array>
 *   encodeTIFF(opts)      -> Uint8Array
 *   encodeBMP(opts)       -> Uint8Array
 *   decodePNG(bytes)      -> Promise<ImageLike>
 *   decodeTIFF(bytes)     -> Promise<ImageLike>
 *   decodeBMP(bytes)      -> ImageLike
 *   exifOrientation1()    -> Uint8Array        (minimal EXIF with Orientation=1)
 *   estimateBytes(opts)   -> number | null
 *
 * ImageLike = { width, height, data: Uint8ClampedArray (RGBA), bitDepth,
 *               format, icc: Uint8Array | null, dpi: number | null }
 * decodePNG() additionally exposes `exif` (the eXIf payload) so the caller can
 * read the orientation without a separate parser.
 * opts      = { width, height, data, alpha, bitDepth, dpi, icc, exif }
 *
 * Documented limitation: the web engine works with 8-bit RGBA pixels, so 16-bit
 * output widens every channel with v * 257 (v * 0x0101); the container is
 * 16-bit, the values are the 8-bit ones.  PNG interlacing (Adam7) is rejected
 * with an explicit error on decode.
 *
 * Other explicit limits (each one fails with a readable message instead of
 * guessing): BigTIFF, TIFF tiles, TIFF CMYK (Photometric 5), JPEG-in-TIFF,
 * PlanarConfiguration 2, bit depths other than 8/16 in TIFF, and BMP RLE.
 * TIFF BitsPerSample carries SamplesPerPixel values (4 for 8-bit RGBA), as the
 * TIFF 6.0 specification requires; 16-bit TIFF is written without alpha, same
 * as the desktop writer in ditherstudio/core/formats.py.
 */
(function (root) {
  'use strict';

  const PNG_SIGNATURE = [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A];
  const PNG_COLOR_CHANNELS = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };
  const PNG_VALID_DEPTHS = { 0: [1, 2, 4, 8, 16], 2: [8, 16], 3: [1, 2, 4, 8], 4: [8, 16], 6: [8, 16] };

  const TIFF_TYPE_SIZE = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 6: 1, 7: 1, 8: 2, 9: 4, 10: 8, 11: 4, 12: 8 };

  // Real littleCMS sRGB profile, the exact bytes the desktop app embeds
  // (PIL.ImageCms.ImageCmsProfile(ImageCms.createProfile('sRGB')).tobytes()).
  // Its compact form is 588 bytes; header fields: size at 0, 'acsp' at 36.
  const SRGB_ICC_BASE64 =
    'AAACTGxjbXMEQAAAbW50clJHQiBYWVogB+oACwAdABIAEwAKYWNzcE1TRlQAAAAAAAAAAAAA' +
    'AAAAAAAAAAAAAAAAAAAAAPbWAAEAAAAA0y1sY21zAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA' +
    'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAALZGVzYwAAAQgAAAA2Y3BydAAAAUAAAABMd3RwdAAA' +
    'AYwAAAAUY2hhZAAAAaAAAAAsclhZWgAAAcwAAAAUYlhZWgAAAeAAAAAUZ1hZWgAAAfQAAAAU' +
    'clRSQwAAAggAAAAgZ1RSQwAAAggAAAAgYlRSQwAAAggAAAAgY2hybQAAAigAAAAkbWx1YwAA' +
    'AAAAAAABAAAADGVuVVMAAAAaAAAAHABzAFIARwBCACAAYgB1AGkAbAB0AC0AaQBuAABtbHVj' +
    'AAAAAAAAAAEAAAAMZW5VUwAAADAAAAAcAE4AbwAgAGMAbwBwAHkAcgBpAGcAaAB0ACwAIAB1' +
    'AHMAZQAgAGYAcgBlAGUAbAB5WFlaIAAAAAAAAPbWAAEAAAAA0y1zZjMyAAAAAAABDEIAAAXe' +
    '///zJQAAB5MAAP2Q///7of///aIAAAPcAADAblhZWiAAAAAAAABvoAAAOPUAAAOQWFlaIAAA' +
    'AAAAACSfAAAPhAAAtsNYWVogAAAAAAAAYpcAALeHAAAY2XBhcmEAAAAAAAMAAAACZmYAAPKn' +
    'AAANWQAAE9AAAApbY2hybQAAAAAAAwAAAACj1wAAVHsAAEzNAACZmgAAJmYAAA9c';

  const SOFTWARE = 'Dither Studio Web';
  let srgbCache = null;

  /* ------------------------------------------------------------------ */
  /* Small helpers                                                       */
  /* ------------------------------------------------------------------ */

  function fail(message) {
    throw new Error(message);
  }

  function toBytes(input, label) {
    if (input instanceof Uint8Array) return input;
    if (input instanceof ArrayBuffer) return new Uint8Array(input);
    if (ArrayBuffer.isView(input)) return new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
    fail((label || 'codec') + ': ожидается Uint8Array или ArrayBuffer');
    return null;
  }

  function ascii(bytes, offset, length) {
    let text = '';
    for (let i = 0; i < length; i += 1) text += String.fromCharCode(bytes[offset + i]);
    return text;
  }

  function base64ToBytes(text) {
    const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
    const lookup = new Int16Array(256).fill(-1);
    for (let i = 0; i < alphabet.length; i += 1) lookup[alphabet.charCodeAt(i)] = i;
    const clean = text.replace(/[^A-Za-z0-9+/]/g, '');
    const out = new Uint8Array(Math.floor((clean.length * 3) / 4));
    let position = 0;
    let buffer = 0;
    let bits = 0;
    for (let i = 0; i < clean.length; i += 1) {
      const value = lookup[clean.charCodeAt(i)];
      if (value < 0) continue;
      buffer = (buffer << 6) | value;
      bits += 6;
      if (bits >= 8) {
        bits -= 8;
        out[position] = (buffer >> bits) & 0xFF;
        position += 1;
      }
    }
    return out.subarray(0, position);
  }

  let crcTable = null;

  function crc32(bytes) {
    if (!crcTable) {
      crcTable = new Uint32Array(256);
      for (let n = 0; n < 256; n += 1) {
        let c = n;
        for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
        crcTable[n] = c >>> 0;
      }
    }
    let crc = 0xFFFFFFFF;
    for (let i = 0; i < bytes.length; i += 1) crc = crcTable[(crc ^ bytes[i]) & 0xFF] ^ (crc >>> 8);
    return (crc ^ 0xFFFFFFFF) >>> 0;
  }

  function readUint32BE(bytes, offset) {
    return ((bytes[offset] << 24) | (bytes[offset + 1] << 16) | (bytes[offset + 2] << 8) | bytes[offset + 3]) >>> 0;
  }

  function concatBytes(parts) {
    let total = 0;
    for (let i = 0; i < parts.length; i += 1) total += parts[i].length;
    const out = new Uint8Array(total);
    let position = 0;
    for (let i = 0; i < parts.length; i += 1) {
      out.set(parts[i], position);
      position += parts[i].length;
    }
    return out;
  }

  /* ------------------------------------------------------------------ */
  /* deflate / inflate through the platform streams                      */
  /* ------------------------------------------------------------------ */

  async function transformBytes(stream, bytes) {
    const writer = stream.writable.getWriter();
    const write = (async () => {
      try {
        await writer.write(bytes);
        await writer.close();
      } catch (error) {
        try {
          await writer.abort(error);
        } catch (ignored) {
          // the reader below reports the real error
        }
      }
    })();
    const read = new Response(stream.readable).arrayBuffer();
    const result = await Promise.all([read, write]);
    return new Uint8Array(result[0]);
  }

  function deflateBytes(bytes) {
    if (typeof CompressionStream !== 'function') fail('Кодек: среда не поддерживает CompressionStream');
    return transformBytes(new CompressionStream('deflate'), bytes);
  }

  async function inflateBytes(bytes, raw) {
    if (typeof DecompressionStream !== 'function') fail('Кодек: среда не поддерживает DecompressionStream');
    return transformBytes(new DecompressionStream(raw ? 'deflate-raw' : 'deflate'), bytes);
  }

  /* ------------------------------------------------------------------ */
  /* Option normalisation                                                */
  /* ------------------------------------------------------------------ */

  function resolveICC(value) {
    if (!value) return null;
    if (value === true) return srgbICC();
    const bytes = toBytes(value, 'ICC');
    const copy = new Uint8Array(bytes.length);
    copy.set(bytes);
    return copy;
  }

  function resolveExif(value) {
    if (!value) return null;
    if (value === true) return exifOrientation1();
    const bytes = toBytes(value, 'EXIF');
    const copy = new Uint8Array(bytes.length);
    copy.set(bytes);
    return copy;
  }

  function normalizeOptions(options, label) {
    if (!options || typeof options !== 'object') fail(label + ': не переданы параметры кодирования');
    const width = Math.floor(Number(options.width));
    const height = Math.floor(Number(options.height));
    if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
      fail(label + ': ширина и высота должны быть положительными целыми');
    }
    if (!options.data || typeof options.data.length !== 'number' || options.data.length !== width * height * 4) {
      fail(label + ': data должна содержать RGBA-пиксели (' + width * height * 4 + ' байт)');
    }
    const dpi = Number(options.dpi);
    return {
      width,
      height,
      data: options.data,
      alpha: Boolean(options.alpha),
      bitDepth: options.bitDepth === 16 ? 16 : 8,
      dpi: Number.isFinite(dpi) && dpi > 0 ? dpi : null,
      icc: resolveICC(options.icc),
      exif: resolveExif(options.exif)
    };
  }

  /* ------------------------------------------------------------------ */
  /* PNG encode                                                          */
  /* ------------------------------------------------------------------ */

  function pngChunk(type, payload) {
    const out = new Uint8Array(12 + payload.length);
    const view = new DataView(out.buffer);
    view.setUint32(0, payload.length);
    for (let i = 0; i < 4; i += 1) out[4 + i] = type.charCodeAt(i);
    out.set(payload, 8);
    view.setUint32(8 + payload.length, crc32(out.subarray(4, 8 + payload.length)));
    return out;
  }

  function dpiToPixelsPerMetre(dpi) {
    return Math.max(1, Math.round(dpi / 0.0254));
  }

  async function encodePNG(options) {
    const settings = normalizeOptions(options, 'PNG');
    const width = settings.width;
    const height = settings.height;
    const data = settings.data;
    const alpha = settings.alpha;
    const bitDepth = settings.bitDepth;
    const channels = alpha ? 4 : 3;
    const bytesPerSample = bitDepth === 16 ? 2 : 1;
    const rowBytes = width * channels * bytesPerSample;
    const raw = new Uint8Array((rowBytes + 1) * height);
    let position = 0;

    const isU16 = data instanceof Uint16Array;
    for (let y = 0; y < height; y += 1) {
      raw[position] = 0; // filter type None: the simplest valid choice
      position += 1;
      const rowStart = y * width * 4;
      for (let x = 0; x < width; x += 1) {
        const source = rowStart + x * 4;
        if (bitDepth === 16) {
          if (isU16) {
            const r = data[source] & 0xffff;
            const g = data[source + 1] & 0xffff;
            const b = data[source + 2] & 0xffff;
            raw[position] = r >> 8;
            raw[position + 1] = r & 0xff;
            raw[position + 2] = g >> 8;
            raw[position + 3] = g & 0xff;
            raw[position + 4] = b >> 8;
            raw[position + 5] = b & 0xff;
            position += 6;
            if (alpha) {
              const a = data[source + 3] & 0xffff;
              raw[position] = a >> 8;
              raw[position + 1] = a & 0xff;
              position += 2;
            }
          } else {
            // v * 257 === (v << 8) | v, and PNG stores samples big-endian.
            raw[position] = data[source];
            raw[position + 1] = data[source];
            raw[position + 2] = data[source + 1];
            raw[position + 3] = data[source + 1];
            raw[position + 4] = data[source + 2];
            raw[position + 5] = data[source + 2];
            position += 6;
            if (alpha) {
              raw[position] = data[source + 3];
              raw[position + 1] = data[source + 3];
              position += 2;
            }
          }
        } else {
          const r = isU16 ? Math.round((data[source] * 255) / 65535) : data[source];
          const g = isU16 ? Math.round((data[source + 1] * 255) / 65535) : data[source + 1];
          const b = isU16 ? Math.round((data[source + 2] * 255) / 65535) : data[source + 2];
          raw[position] = r;
          raw[position + 1] = g;
          raw[position + 2] = b;
          position += 3;
          if (alpha) {
            raw[position] = isU16 ? Math.round((data[source + 3] * 255) / 65535) : data[source + 3];
            position += 1;
          }
        }
      }
    }

    const chunks = [];
    const header = new Uint8Array(13);
    const headerView = new DataView(header.buffer);
    headerView.setUint32(0, width);
    headerView.setUint32(4, height);
    header[8] = bitDepth;
    header[9] = alpha ? 6 : 2;
    chunks.push(pngChunk('IHDR', header));

    if (settings.icc) {
      const compressed = await deflateBytes(settings.icc);
      let iccName = 'sRGB';
      if (root.DSA_COLOR && typeof root.DSA_COLOR.inspectICC === 'function') {
        const info = root.DSA_COLOR.inspectICC(settings.icc);
        if (info.recognizedSpace === 'display-p3') iccName = 'Display P3';
        else if (info.recognizedSpace !== 'srgb') iccName = 'ICC Profile';
      }
      const name = new Uint8Array(iccName.length + 2);
      for (let i = 0; i < iccName.length; i += 1) name[i] = iccName.charCodeAt(i) & 0x7f;
      // NUL + compression method 0 уже равны 0
      chunks.push(pngChunk('iCCP', concatBytes([name, compressed])));
    }
    if (settings.dpi) {
      const phys = new Uint8Array(9);
      const physView = new DataView(phys.buffer);
      const ppm = dpiToPixelsPerMetre(settings.dpi);
      physView.setUint32(0, ppm);
      physView.setUint32(4, ppm);
      phys[8] = 1; // unit: metre
      chunks.push(pngChunk('pHYs', phys));
    }
    if (settings.exif) chunks.push(pngChunk('eXIf', settings.exif));

    chunks.push(pngChunk('IDAT', await deflateBytes(raw)));
    chunks.push(pngChunk('IEND', new Uint8Array(0)));

    return concatBytes([new Uint8Array(PNG_SIGNATURE), ...chunks]);
  }

  /* ------------------------------------------------------------------ */
  /* PNG decode                                                          */
  /* ------------------------------------------------------------------ */

  function paethPredictor(left, up, upLeft) {
    const p = left + up - upLeft;
    const pa = Math.abs(p - left);
    const pb = Math.abs(p - up);
    const pc = Math.abs(p - upLeft);
    if (pa <= pb && pa <= pc) return left;
    if (pb <= pc) return up;
    return upLeft;
  }

  function unfilterPNG(inflated, width, height, channels, bitDepth) {
    const stride = Math.ceil((width * channels * bitDepth) / 8);
    const bpp = Math.max(1, Math.ceil((channels * bitDepth) / 8));
    const expected = (stride + 1) * height;
    if (inflated.length < expected) {
      fail('PNG: данных IDAT не хватает (' + inflated.length + ' из ' + expected + ' байт)');
    }
    const out = new Uint8Array(stride * height);
    let source = 0;
    for (let y = 0; y < height; y += 1) {
      const filter = inflated[source];
      source += 1;
      const row = y * stride;
      const previous = row - stride;
      for (let i = 0; i < stride; i += 1) {
        const raw = inflated[source + i];
        const left = i >= bpp ? out[row + i - bpp] : 0;
        const up = y > 0 ? out[previous + i] : 0;
        const upLeft = y > 0 && i >= bpp ? out[previous + i - bpp] : 0;
        let value;
        if (filter === 0) value = raw;
        else if (filter === 1) value = raw + left;
        else if (filter === 2) value = raw + up;
        else if (filter === 3) value = raw + ((left + up) >> 1);
        else if (filter === 4) value = raw + paethPredictor(left, up, upLeft);
        else fail('PNG: неизвестный фильтр строки ' + filter);
        out[row + i] = value & 0xFF;
      }
      source += stride;
    }
    return { pixels: out, stride };
  }

  function makeSampleReader(pixels, stride, channels, bitDepth) {
    const maximum = (1 << bitDepth) - 1;
    if (bitDepth === 8) {
      return function (y, x, channel) {
        return pixels[y * stride + x * channels + channel];
      };
    }
    if (bitDepth === 16) {
      return function (y, x, channel) {
        const offset = y * stride + (x * channels + channel) * 2;
        return (pixels[offset] << 8) | pixels[offset + 1];
      };
    }
    const perByte = 8 / bitDepth;
    return function (y, x, channel) {
      const index = x * channels + channel;
      const byte = pixels[y * stride + Math.floor(index / perByte)];
      const shift = 8 - bitDepth * ((index % perByte) + 1);
      return (byte >> shift) & maximum;
    };
  }

  const MAX_DECODE_PIXELS = 50000000;

  function guardSize(width, height, label) {
    if (!Number.isFinite(width) || !Number.isFinite(height) || width < 1 || height < 1) {
      fail(label + ': некорректные размеры ' + width + '×' + height);
    }
    if (width > 65535 || height > 65535 || width * height > MAX_DECODE_PIXELS) {
      fail(label + ': изображение больше 50 Мп или стороны больше 65535 px');
    }
  }

  async function decodePNG(input, options) {
    const bytes = toBytes(input, 'PNG');
    if (bytes.length < 8 + 12 + 13) fail('PNG: файл слишком короткий');
    for (let i = 0; i < PNG_SIGNATURE.length; i += 1) {
      if (bytes[i] !== PNG_SIGNATURE[i]) fail('PNG: неверная сигнатура');
    }

    let header = null;
    let palette = null;
    let transparency = null;
    let physical = null;
    let exif = null;
    let icc = null;
    const idat = [];
    let position = 8;

    while (position + 12 <= bytes.length) {
      const length = readUint32BE(bytes, position);
      if (position + 12 + length > bytes.length) fail('PNG: чанк выходит за пределы файла');
      const type = ascii(bytes, position + 4, 4);
      const payload = bytes.subarray(position + 8, position + 8 + length);
      const stored = readUint32BE(bytes, position + 8 + length);
      if (crc32(bytes.subarray(position + 4, position + 8 + length)) !== stored) {
        fail('PNG: неверный CRC в чанке ' + type);
      }
      if (type === 'IHDR') {
        if (length < 13) fail('PNG: битый IHDR');
        header = {
          width: readUint32BE(payload, 0),
          height: readUint32BE(payload, 4),
          bitDepth: payload[8],
          colorType: payload[9],
          compression: payload[10],
          filter: payload[11],
          interlace: payload[12]
        };
        guardSize(header.width, header.height, 'PNG');
      } else if (type === 'PLTE') {
        palette = payload;
      } else if (type === 'tRNS') {
        transparency = payload;
      } else if (type === 'pHYs') {
        if (length >= 9) physical = { x: readUint32BE(payload, 0), y: readUint32BE(payload, 4), unit: payload[8] };
      } else if (type === 'eXIf') {
        exif = payload;
      } else if (type === 'iCCP') {
        let end = 0;
        while (end < length && payload[end] !== 0) end += 1;
        if (end + 2 <= length && payload[end + 1] === 0) {
          try {
            icc = await inflateBytes(payload.subarray(end + 2));
          } catch (error) {
            icc = null; // a broken ICC profile must not break the pixels
          }
        }
      } else if (type === 'IDAT') {
        idat.push(payload);
      } else if (type === 'IEND') {
        break;
      }
      position += 12 + length;
    }

    if (!header) fail('PNG: нет чанка IHDR');
    if (!idat.length) fail('PNG: нет данных IDAT');
    if (header.interlace !== 0) {
      fail('PNG: интерлейс (Adam7) не поддерживается — пересохраните файл без интерлейса');
    }
    if (header.compression !== 0) fail('PNG: неизвестный метод сжатия ' + header.compression);
    const channels = PNG_COLOR_CHANNELS[header.colorType];
    if (!channels) fail('PNG: color type ' + header.colorType + ' не поддерживается');
    const depths = PNG_VALID_DEPTHS[header.colorType];
    if (depths.indexOf(header.bitDepth) < 0) {
      fail('PNG: bit depth ' + header.bitDepth + ' недопустим для color type ' + header.colorType);
    }
    if (header.colorType === 3 && !palette) fail('PNG: палитровый файл без PLTE');

    const width = header.width;
    const height = header.height;
    const bitDepth = header.bitDepth;
    const preserve16 = Boolean(options && options.preserveBitDepth) && bitDepth === 16;
    const inflated = await inflateBytes(concatBytes(idat));
    const unfiltered = unfilterPNG(inflated, width, height, channels, bitDepth);
    const sample = makeSampleReader(unfiltered.pixels, unfiltered.stride, channels, bitDepth);
    const maximum = (1 << bitDepth) - 1;
    const scale = preserve16
      ? (value) => value
      : (bitDepth === 8 ? (value) => value : (value) => Math.round((value * 255) / maximum));
    const maxAlpha = preserve16 ? 65535 : 255;
    const rgba = preserve16 ? new Uint16Array(width * height * 4) : new Uint8ClampedArray(width * height * 4);

    let transparentGray = -1;
    let transparentRGB = null;
    if (transparency) {
      if (header.colorType === 0 && transparency.length >= 2) {
        transparentGray = (transparency[0] << 8) | transparency[1];
      } else if (header.colorType === 2 && transparency.length >= 6) {
        transparentRGB = [
          (transparency[0] << 8) | transparency[1],
          (transparency[2] << 8) | transparency[3],
          (transparency[4] << 8) | transparency[5]
        ];
      }
    }

    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const target = (y * width + x) * 4;
        if (header.colorType === 0) {
          const gray = scale(sample(y, x, 0));
          rgba[target] = gray;
          rgba[target + 1] = gray;
          rgba[target + 2] = gray;
          rgba[target + 3] = sample(y, x, 0) === transparentGray ? 0 : maxAlpha;
        } else if (header.colorType === 2) {
          const r = sample(y, x, 0);
          const g = sample(y, x, 1);
          const b = sample(y, x, 2);
          rgba[target] = scale(r);
          rgba[target + 1] = scale(g);
          rgba[target + 2] = scale(b);
          rgba[target + 3] = transparentRGB && r === transparentRGB[0] && g === transparentRGB[1] && b === transparentRGB[2] ? 0 : maxAlpha;
        } else if (header.colorType === 3) {
          const index = sample(y, x, 0);
          const at = index * 3;
          rgba[target] = at + 2 < palette.length ? palette[at] : 0;
          rgba[target + 1] = at + 2 < palette.length ? palette[at + 1] : 0;
          rgba[target + 2] = at + 2 < palette.length ? palette[at + 2] : 0;
          rgba[target + 3] = transparency && index < transparency.length ? transparency[index] : 255;
        } else if (header.colorType === 4) {
          const gray = scale(sample(y, x, 0));
          rgba[target] = gray;
          rgba[target + 1] = gray;
          rgba[target + 2] = gray;
          rgba[target + 3] = scale(sample(y, x, 1));
        } else {
          rgba[target] = scale(sample(y, x, 0));
          rgba[target + 1] = scale(sample(y, x, 1));
          rgba[target + 2] = scale(sample(y, x, 2));
          rgba[target + 3] = scale(sample(y, x, 3));
        }
      }
    }

    let dpi = null;
    if (physical && physical.unit === 1) dpi = Math.round(physical.x * 0.0254 * 100) / 100;

    return {
      width,
      height,
      data: rgba,
      bitDepth,
      format: 'png',
      icc: icc ? new Uint8Array(icc) : null,
      dpi,
      exif: exif ? new Uint8Array(exif) : null
    };
  }

  /* ------------------------------------------------------------------ */
  /* TIFF encode                                                         */
  /* ------------------------------------------------------------------ */

  function rationalBytes(value) {
    const scaled = Math.max(1, Math.round(value * 100));
    const out = new Uint8Array(8);
    new DataView(out.buffer).setUint32(0, scaled, true);
    new DataView(out.buffer).setUint32(4, 100, true);
    return out;
  }

  // Builds a valid little-endian TIFF: header, one IFD, extras, pixel block.
  function buildTiffFile(spec) {
    const entries = spec.entries.slice().sort((left, right) => left.tag - right.tag);
    const ifdOffset = 8;
    const ifdSize = 2 + entries.length * 12 + 4;
    const chunks = [];
    let cursor = ifdOffset + ifdSize;

    for (let i = 0; i < entries.length; i += 1) {
      const entry = entries[i];
      const total = entry.count * TIFF_TYPE_SIZE[entry.type];
      if (entry.bytes && total > 4) {
        if (cursor % 2 !== 0) {
          chunks.push(new Uint8Array(1));
          cursor += 1;
        }
        entry.offset = cursor;
        chunks.push(entry.bytes);
        cursor += entry.bytes.length;
      }
    }
    if (cursor % 2 !== 0) {
      chunks.push(new Uint8Array(1));
      cursor += 1;
    }
    const pixelsOffset = cursor;

    const out = new Uint8Array(pixelsOffset + spec.pixels.length);
    const view = new DataView(out.buffer);
    out[0] = 0x49;
    out[1] = 0x49;
    view.setUint16(2, 42, true);
    view.setUint32(4, ifdOffset, true);
    view.setUint16(ifdOffset, entries.length, true);

    let at = ifdOffset + 2;
    for (let i = 0; i < entries.length; i += 1) {
      const entry = entries[i];
      view.setUint16(at, entry.tag, true);
      view.setUint16(at + 2, entry.type, true);
      view.setUint32(at + 4, entry.count, true);
      if (entry.tag === 273) {
        view.setUint32(at + 8, pixelsOffset, true);
      } else if (entry.offset !== undefined) {
        view.setUint32(at + 8, entry.offset, true);
      } else if (entry.bytes && entry.bytes.length <= 4) {
        out.set(entry.bytes, at + 8);
      } else {
        const size = TIFF_TYPE_SIZE[entry.type];
        if (size === 1) out[at + 8] = entry.value & 0xFF;
        else if (size === 2) view.setUint16(at + 8, entry.value, true);
        else view.setUint32(at + 8, entry.value, true);
      }
      at += 12;
    }
    view.setUint32(at, 0, true); // no next IFD

    let cursor2 = ifdOffset + ifdSize;
    for (let i = 0; i < chunks.length; i += 1) {
      out.set(chunks[i], cursor2);
      cursor2 += chunks[i].length;
    }
    out.set(spec.pixels, pixelsOffset);
    return out;
  }

  function tiffPixels(options, samples, bits) {
    const width = options.width;
    const height = options.height;
    const data = options.data;
    const bytesPerSample = bits / 8;
    const rowBytes = width * samples * bytesPerSample;
    const pixels = new Uint8Array(rowBytes * height);
    let position = 0;
    const isU16 = data instanceof Uint16Array;
    for (let y = 0; y < height; y += 1) {
      const rowStart = y * width * 4;
      for (let x = 0; x < width; x += 1) {
        const source = rowStart + x * 4;
        if (bits === 16) {
          if (isU16) {
            const r = data[source] & 0xffff;
            const g = data[source + 1] & 0xffff;
            const b = data[source + 2] & 0xffff;
            pixels[position] = r & 0xff;
            pixels[position + 1] = r >> 8;
            pixels[position + 2] = g & 0xff;
            pixels[position + 3] = g >> 8;
            pixels[position + 4] = b & 0xff;
            pixels[position + 5] = b >> 8;
            position += 6;
          } else {
            // Little-endian 16-bit samples, widened 8-bit values (v * 257).
            pixels[position] = data[source];
            pixels[position + 1] = data[source];
            pixels[position + 2] = data[source + 1];
            pixels[position + 3] = data[source + 1];
            pixels[position + 4] = data[source + 2];
            pixels[position + 5] = data[source + 2];
            position += 6;
          }
        } else {
          pixels[position] = isU16 ? Math.round((data[source] * 255) / 65535) : data[source];
          pixels[position + 1] = isU16 ? Math.round((data[source + 1] * 255) / 65535) : data[source + 1];
          pixels[position + 2] = isU16 ? Math.round((data[source + 2] * 255) / 65535) : data[source + 2];
          position += 3;
          if (samples === 4) {
            pixels[position] = isU16 ? Math.round((data[source + 3] * 255) / 65535) : data[source + 3];
            position += 1;
          }
        }
      }
    }
    return pixels;
  }

  function encodeTIFF(options) {
    const settings = normalizeOptions(options, 'TIFF');
    const bitDepth = settings.bitDepth;
    const alpha = settings.alpha && bitDepth === 8; // desktop parity: no 16-bit alpha
    const samples = alpha ? 4 : 3;
    const pixels = tiffPixels(settings, samples, bitDepth);
    const dpi = settings.dpi || 72;
    const bits = new Uint8Array(samples * 2);
    const bitsView = new DataView(bits.buffer);
    for (let i = 0; i < samples; i += 1) bitsView.setUint16(i * 2, bitDepth, true);
    const software = new Uint8Array(SOFTWARE.length + 1);
    for (let i = 0; i < SOFTWARE.length; i += 1) software[i] = SOFTWARE.charCodeAt(i);

    const entries = [
      { tag: 256, type: 4, count: 1, value: settings.width },
      { tag: 257, type: 4, count: 1, value: settings.height },
      { tag: 258, type: 3, count: samples, bytes: bits },
      { tag: 259, type: 3, count: 1, value: 1 }, // Compression: none
      { tag: 262, type: 3, count: 1, value: 2 }, // Photometric: RGB
      { tag: 273, type: 4, count: 1, value: 0 }, // StripOffsets, filled in below
      { tag: 274, type: 3, count: 1, value: 1 }, // Orientation: top-left
      { tag: 277, type: 3, count: 1, value: samples },
      { tag: 278, type: 4, count: 1, value: settings.height },
      { tag: 279, type: 4, count: 1, value: pixels.length },
      { tag: 282, type: 5, count: 1, bytes: rationalBytes(dpi) },
      { tag: 283, type: 5, count: 1, bytes: rationalBytes(dpi) },
      { tag: 284, type: 3, count: 1, value: 1 }, // PlanarConfiguration: chunky
      { tag: 296, type: 3, count: 1, value: 2 }, // ResolutionUnit: inch
      { tag: 305, type: 2, count: software.length, bytes: software }
    ];
    if (alpha) entries.push({ tag: 338, type: 3, count: 1, value: 2 }); // ExtraSamples: unassociated alpha
    if (settings.icc) entries.push({ tag: 34675, type: 7, count: settings.icc.length, bytes: settings.icc });

    return buildTiffFile({ entries, pixels });
  }

  /* ------------------------------------------------------------------ */
  /* TIFF decode                                                         */
  /* ------------------------------------------------------------------ */

  function lzwDecode(input, expected) {
    let out = new Uint8Array(Math.max(expected || 0, 1024));
    let outPosition = 0;
    let dictionary = [];
    let codeSize = 9;
    let nextCode = 258;
    let previous = null;
    let bitPosition = 0;
    const bitLength = input.length * 8;

    function ensure(extra) {
      if (outPosition + extra <= out.length) return;
      let size = out.length;
      while (size < outPosition + extra) size *= 2;
      const grown = new Uint8Array(size);
      grown.set(out.subarray(0, outPosition));
      out = grown;
    }

    function resetDictionary() {
      dictionary = new Array(258);
      for (let i = 0; i < 256; i += 1) dictionary[i] = [i];
      nextCode = 258;
      codeSize = 9;
      previous = null;
    }

    function readCode() {
      if (bitPosition + codeSize > bitLength) return -1;
      let code = 0;
      for (let i = 0; i < codeSize; i += 1) {
        const bit = (input[(bitPosition + i) >> 3] >> (7 - ((bitPosition + i) & 7))) & 1;
        code = (code << 1) | bit;
      }
      bitPosition += codeSize;
      return code;
    }

    resetDictionary();
    for (;;) {
      const code = readCode();
      if (code === -1 || code === 257) break;
      if (code === 256) {
        resetDictionary();
        continue;
      }
      let entry;
      if (code < nextCode && dictionary[code]) entry = dictionary[code];
      else if (code === nextCode && previous) entry = previous.concat(previous[0]);
      else fail('TIFF: битый поток LZW (код ' + code + ')');
      ensure(entry.length);
      for (let i = 0; i < entry.length; i += 1) out[outPosition + i] = entry[i];
      outPosition += entry.length;
      if (previous) {
        const added = previous.concat(entry[0]);
        if (nextCode < 4096) {
          dictionary[nextCode] = added;
          nextCode += 1;
          // TIFF LZW uses early change: the width grows one code before the
          // table is full (same as libtiff and Photoshop writers).
          if (nextCode >= (1 << codeSize) - 1 && codeSize < 12) codeSize += 1;
        }
      }
      previous = entry;
    }
    return out.subarray(0, outPosition);
  }

  function packBitsDecode(input, expected) {
    const out = new Uint8Array(Math.max(expected || 0, input.length * 4, 1024));
    let source = 0;
    let target = 0;
    while (source < input.length && target < out.length) {
      const control = input[source];
      source += 1;
      if (control < 128) {
        const count = control + 1;
        for (let i = 0; i < count && source < input.length && target < out.length; i += 1) {
          out[target] = input[source];
          target += 1;
          source += 1;
        }
      } else if (control > 128) {
        const count = 257 - control;
        if (source >= input.length) break;
        const value = input[source];
        source += 1;
        for (let i = 0; i < count && target < out.length; i += 1) {
          out[target] = value;
          target += 1;
        }
      }
      // control === 128 is a no-op by the PackBits specification
    }
    return out.subarray(0, target);
  }

  function reversePredictor(raw, rowBytes, samples, bitDepth, little) {
    if (bitDepth === 16) {
      const view = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
      const count = Math.floor(rowBytes / 2);
      for (let y = 0; y * rowBytes < raw.length; y += 1) {
        const row = y * rowBytes;
        for (let i = samples; i < count; i += 1) {
          const at = row + i * 2;
          const value = (view.getUint16(at, little) + view.getUint16(at - samples * 2, little)) & 0xFFFF;
          view.setUint16(at, value, little);
        }
      }
      return;
    }
    for (let y = 0; y * rowBytes < raw.length; y += 1) {
      const row = y * rowBytes;
      for (let i = samples; i < rowBytes; i += 1) {
        raw[row + i] = (raw[row + i] + raw[row + i - samples]) & 0xFF;
      }
    }
  }

  function readTiffEntries(bytes, view, little, ifdOffset) {
    if (ifdOffset + 2 > bytes.length) fail('TIFF: IFD выходит за пределы файла');
    const count = view.getUint16(ifdOffset, little);
    if (ifdOffset + 2 + count * 12 > bytes.length) fail('TIFF: таблица IFD обрывается');
    const entries = new Map();
    for (let i = 0; i < count; i += 1) {
      const at = ifdOffset + 2 + i * 12;
      const tag = view.getUint16(at, little);
      const type = view.getUint16(at + 2, little);
      const values = view.getUint32(at + 4, little);
      const size = (TIFF_TYPE_SIZE[type] || 0) * values;
      const dataAt = size <= 4 ? at + 8 : view.getUint32(at + 8, little);
      entries.set(tag, { tag, type, count: values, size, at: dataAt });
    }
    return entries;
  }

  function tiffNumbers(bytes, view, little, entry) {
    if (!entry) return null;
    const size = TIFF_TYPE_SIZE[entry.type];
    if (!size) fail('TIFF: неизвестный тип ' + entry.type + ' у тега ' + entry.tag);
    if (entry.at + entry.size > bytes.length) fail('TIFF: тег ' + entry.tag + ' выходит за пределы файла');
    const values = [];
    for (let i = 0; i < entry.count; i += 1) {
      const at = entry.at + i * size;
      switch (entry.type) {
        case 1:
        case 7:
          values.push(bytes[at]);
          break;
        case 3:
          values.push(view.getUint16(at, little));
          break;
        case 4:
          values.push(view.getUint32(at, little));
          break;
        case 5: {
          const denominator = view.getUint32(at + 4, little);
          values.push(denominator === 0 ? 0 : view.getUint32(at, little) / denominator);
          break;
        }
        case 6:
          values.push(view.getInt8(at));
          break;
        case 8:
          values.push(view.getInt16(at, little));
          break;
        case 9:
          values.push(view.getInt32(at, little));
          break;
        case 10: {
          const denominator = view.getInt32(at + 4, little);
          values.push(denominator === 0 ? 0 : view.getInt32(at, little) / denominator);
          break;
        }
        case 11:
          values.push(view.getFloat32(at, little));
          break;
        case 12:
          values.push(view.getFloat64(at, little));
          break;
        default:
          values.push(0);
      }
    }
    return values;
  }

  async function inflateTiffStrip(bytes) {
    try {
      return await inflateBytes(bytes);
    } catch (error) {
      // Some writers emit raw deflate for Compression 8/32946.
      try {
        return await inflateBytes(bytes, true);
      } catch (fallbackError) {
        fail('TIFF: не удалось распаковать Deflate-полосу: ' + error.message);
        return null;
      }
    }
  }

  async function decodeTiffStrip(bytes, compression, expected) {
    if (compression === 1) return bytes;
    if (compression === 5) return lzwDecode(bytes, expected);
    if (compression === 8 || compression === 32946) return inflateTiffStrip(bytes);
    if (compression === 32773) return packBitsDecode(bytes, expected);
    fail('TIFF: сжатие ' + compression + ' не поддерживается (есть none, LZW, Deflate, PackBits)');
    return null;
  }

  async function decodeTIFF(input, options) {
    const bytes = toBytes(input, 'TIFF');
    if (bytes.length < 8) fail('TIFF: файл слишком короткий');
    const order = ascii(bytes, 0, 2);
    const little = order === 'II';
    if (!little && order !== 'MM') fail('TIFF: неизвестный порядок байт "' + order + '"');
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const magic = view.getUint16(2, little);
    if (magic === 43) fail('TIFF: BigTIFF (версия 43) не поддерживается — сохраните обычный TIFF');
    if (magic !== 42) fail('TIFF: неверная сигнатура (ожидалось 42, получено ' + magic + ')');
    const ifdOffset = view.getUint32(4, little);
    const entries = readTiffEntries(bytes, view, little, ifdOffset);

    const numbers = (tag) => tiffNumbers(bytes, view, little, entries.get(tag));
    const first = (tag, fallback) => {
      const values = numbers(tag);
      return values && values.length ? values[0] : fallback;
    };

    const width = first(256, 0);
    const height = first(257, 0);
    if (!width || !height) fail('TIFF: не найдены Width/Length');
    guardSize(width, height, 'TIFF');
    if (entries.has(322) || entries.has(324)) fail('TIFF: tile-организация не поддерживается — только strips');

    const bits = numbers(258) || [1];
    const bitDepth = bits[0];
    if (bitDepth !== bits[bits.length - 1]) fail('TIFF: разные BitsPerSample не поддерживаются');
    if (bitDepth !== 8 && bitDepth !== 16) {
      fail('TIFF: битовая глубина ' + bitDepth + ' не поддерживается (есть 8 и 16)');
    }

    const compression = first(259, 1);
    const photometric = first(262, 2);
    const planar = first(284, 1);
    if (planar !== 1) fail('TIFF: PlanarConfiguration ' + planar + ' не поддерживается');
    const predictor = first(317, 1);
    const samples = first(277, photometric === 2 ? 3 : 1);
    const rowsPerStrip = first(278, height);
    const offsets = numbers(273) || [];
    const counts = numbers(279) || [];
    if (!offsets.length) fail('TIFF: нет StripOffsets');
    if (photometric === 5) fail('TIFF: CMYK (Photometric 5) не поддерживается');
    if (photometric !== 0 && photometric !== 1 && photometric !== 2 && photometric !== 3) {
      fail('TIFF: Photometric ' + photometric + ' не поддерживается');
    }
    if (samples < 1 || samples > 4) fail('TIFF: SamplesPerPixel ' + samples + ' не поддерживается');

    const rowBytes = Math.ceil((width * samples * bitDepth) / 8);
    const raw = new Uint8Array(rowBytes * height);
    const rawView = new DataView(raw.buffer);
    const stripRows = Math.max(1, Math.min(rowsPerStrip, height));
    let target = 0;

    for (let strip = 0; strip < offsets.length; strip += 1) {
      const rows = Math.min(stripRows, height - strip * stripRows);
      if (rows <= 0) break;
      const expected = rows * rowBytes;
      let start = offsets[strip];
      let count = counts[strip] || 0;
      if (!count) {
        count = (strip + 1 < offsets.length ? offsets[strip + 1] : bytes.length) - start;
      }
      if (start + count > bytes.length) fail('TIFF: полоса ' + strip + ' выходит за пределы файла');
      const decoded = await decodeTiffStrip(bytes.subarray(start, start + count), compression, expected);
      if (decoded.length < expected) {
        fail('TIFF: полоса ' + strip + ' распакована не полностью (' + decoded.length + ' из ' + expected + ')');
      }
      raw.set(decoded.subarray(0, expected), target);
      target += expected;
    }
    if (target < raw.length) fail('TIFF: распаковано меньше строк, чем ожидалось');

    if (predictor === 2) reversePredictor(raw, rowBytes, samples, bitDepth, little);

    const colormap = numbers(320);
    const extraSamples = numbers(338) || [];
    if (photometric === 3 && !colormap) fail('TIFF: палитровый файл без ColorMap');
    const maximum = (1 << bitDepth) - 1;
    const preserve16 = Boolean(options && options.preserveBitDepth) && bitDepth === 16;
    const scale = preserve16
      ? (value) => value
      : (bitDepth === 8 ? (value) => value : (value) => Math.round((value * 255) / 65535));
    const maxAlpha = preserve16 ? 65535 : 255;

    function sampleAt(row, index) {
      if (bitDepth === 16) return rawView.getUint16(row * rowBytes + index * 2, little);
      return raw[row * rowBytes + index];
    }

    const rgba = preserve16 ? new Uint16Array(width * height * 4) : new Uint8ClampedArray(width * height * 4);
    const hasAlpha = samples === 4 || (samples === 2 && (photometric === 0 || photometric === 1));
    const premultiplied = extraSamples.length > 0 && extraSamples[0] === 1;

    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const out = (y * width + x) * 4;
        if (photometric === 0 || photometric === 1) {
          const base = x * samples;
          let gray = scale(sampleAt(y, base));
          if (photometric === 0) gray = maxAlpha - gray; // WhiteIsZero
          rgba[out] = gray;
          rgba[out + 1] = gray;
          rgba[out + 2] = gray;
          rgba[out + 3] = hasAlpha ? scale(sampleAt(y, base + 1)) : maxAlpha;
        } else if (photometric === 2) {
          let r = scale(sampleAt(y, x * samples));
          let g = scale(sampleAt(y, x * samples + 1));
          let b = scale(sampleAt(y, x * samples + 2));
          let a = maxAlpha;
          if (samples === 4) {
            a = scale(sampleAt(y, x * samples + 3));
            if (premultiplied) {
              r = a === 0 ? 0 : Math.min(maxAlpha, Math.round((r * maxAlpha) / a));
              g = a === 0 ? 0 : Math.min(maxAlpha, Math.round((g * maxAlpha) / a));
              b = a === 0 ? 0 : Math.min(maxAlpha, Math.round((b * maxAlpha) / a));
            }
          }
          rgba[out] = r;
          rgba[out + 1] = g;
          rgba[out + 2] = b;
          rgba[out + 3] = a;
        } else {
          const index = sampleAt(y, x * samples);
          const tableSize = Math.floor(colormap.length / 3);
          if (index >= tableSize) {
            rgba[out] = 0;
            rgba[out + 1] = 0;
            rgba[out + 2] = 0;
          } else {
            rgba[out] = Math.round((colormap[index] * 255) / 65535);
            rgba[out + 1] = Math.round((colormap[tableSize + index] * 255) / 65535);
            rgba[out + 2] = Math.round((colormap[tableSize * 2 + index] * 255) / 65535);
          }
          rgba[out + 3] = 255;
        }
      }
    }

    let dpi = null;
    const unit = first(296, 2);
    const xResolution = first(282, 0);
    if (xResolution > 0) {
      const factor = unit === 3 ? 2.54 : unit === 2 ? 1 : 0;
      if (factor) dpi = Math.round(xResolution * factor * 100) / 100;
    }

    const iccEntry = entries.get(34675);
    let icc = null;
    if (iccEntry && iccEntry.at + iccEntry.size <= bytes.length) {
      icc = new Uint8Array(bytes.subarray(iccEntry.at, iccEntry.at + iccEntry.size));
    }

    return {
      width,
      height,
      data: rgba,
      bitDepth,
      format: 'tiff',
      icc,
      dpi
    };
  }

  /* ------------------------------------------------------------------ */
  /* BMP                                                                 */
  /* ------------------------------------------------------------------ */

  const BMP_HEADER_SIZE = 40;

  function encodeBMP(options) {
    const settings = normalizeOptions(options, 'BMP');
    const width = settings.width;
    const height = settings.height;
    const data = settings.data;
    const rowStride = Math.ceil((width * 3) / 4) * 4;
    const pixelBytes = rowStride * height;
    const fileSize = 14 + BMP_HEADER_SIZE + pixelBytes;
    const out = new Uint8Array(fileSize);
    const view = new DataView(out.buffer);

    out[0] = 0x42;
    out[1] = 0x4D;
    view.setUint32(2, fileSize, true);
    view.setUint32(10, 14 + BMP_HEADER_SIZE, true); // pixel data offset

    view.setUint32(14, BMP_HEADER_SIZE, true);
    view.setInt32(18, width, true);
    view.setInt32(22, height, true); // positive height: bottom-up rows
    view.setUint16(26, 1, true); // planes
    view.setUint16(28, 24, true); // bits per pixel
    view.setUint32(30, 0, true); // BI_RGB
    view.setUint32(34, pixelBytes, true);
    const ppm = settings.dpi ? dpiToPixelsPerMetre(settings.dpi) : 2835; // 72 dpi
    view.setInt32(38, ppm, true);
    view.setInt32(42, ppm, true);
    view.setUint32(46, 0, true);
    view.setUint32(50, 0, true);

    for (let y = 0; y < height; y += 1) {
      const sourceRow = (height - 1 - y) * width * 4; // BMP stores rows bottom-up
      let target = 14 + BMP_HEADER_SIZE + y * rowStride;
      for (let x = 0; x < width; x += 1) {
        const source = sourceRow + x * 4;
        out[target] = data[source + 2];
        out[target + 1] = data[source + 1];
        out[target + 2] = data[source];
        target += 3;
      }
    }
    return out;
  }

  function channelFromMask(value, mask) {
    if (!mask) return 0;
    let shift = 0;
    let bits = mask;
    while ((bits & 1) === 0) {
      bits >>>= 1;
      shift += 1;
    }
    const maximum = bits;
    const raw = (value & mask) >>> shift;
    if (maximum === 0) return 0;
    return Math.round((raw * 255) / maximum);
  }

  function decodeBMP(input) {
    const bytes = toBytes(input, 'BMP');
    if (bytes.length < 26) fail('BMP: файл слишком короткий');
    if (bytes[0] !== 0x42 || bytes[1] !== 0x4D) fail('BMP: нет сигнатуры BM');
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    if (bytes.length < 14 + 4) fail('BMP: нет заголовка DIB');
    const headerSize = view.getUint32(14, true);
    if (headerSize < BMP_HEADER_SIZE) fail('BMP: поддерживаются только BITMAPINFOHEADER и новее');
    if (14 + headerSize > bytes.length) fail('BMP: заголовок выходит за пределы файла');

    const width = view.getInt32(18, true);
    const rawHeight = view.getInt32(22, true);
    const planes = view.getUint16(26, true);
    const bitCount = view.getUint16(28, true);
    const compression = view.getUint32(30, true);
    const declaredOffset = view.getUint32(10, true);
    const height = Math.abs(rawHeight);
    const topDown = rawHeight < 0;
    const clrUsed = view.getUint32(46, true);
    if (width <= 0 || height <= 0) fail('BMP: нулевые размеры');
    guardSize(width, height, 'BMP');
    if (planes !== 1) fail('BMP: planes=' + planes + ' не поддерживается');
    if (compression !== 0 && compression !== 3) {
      fail('BMP: сжатие ' + compression + ' не поддерживается (есть BI_RGB и BI_BITFIELDS)');
    }
    if (bitCount !== 24 && bitCount !== 32 && bitCount !== 8) {
      fail('BMP: ' + bitCount + ' бит на пиксель не поддерживается (есть 8, 24, 32)');
    }

    let redMask = 0;
    let greenMask = 0;
    let blueMask = 0;
    let alphaMask = 0;
    if (compression === 3) {
      if (bitCount !== 32) fail('BMP: BI_BITFIELDS поддерживается только для 32 бит');
      const masksAt = 14 + headerSize;
      const readMask = (offset, fallback) => (offset + 4 <= bytes.length ? view.getUint32(offset, true) : fallback);
      redMask = readMask(masksAt, 0x00FF0000);
      greenMask = readMask(masksAt + 4, 0x0000FF00);
      blueMask = readMask(masksAt + 8, 0x000000FF);
      alphaMask = readMask(masksAt + 12, 0);
    }

    const paletteAt = 14 + headerSize;
    let paletteCount = 0;
    if (bitCount === 8) {
      paletteCount = clrUsed > 0 && clrUsed <= 256 ? clrUsed : 256;
      if (paletteAt + paletteCount * 4 > bytes.length) fail('BMP: палитра выходит за пределы файла');
    }

    let dataOffset = declaredOffset || 14 + headerSize + paletteCount * 4;
    if (dataOffset < 14 + headerSize) dataOffset = 14 + headerSize + paletteCount * 4;

    const rowStride = Math.floor((width * bitCount + 31) / 32) * 4;
    if (dataOffset + rowStride * height > bytes.length) fail('BMP: данных изображения не хватает');

    const rgba = new Uint8ClampedArray(width * height * 4);
    let anyAlpha = false;

    for (let row = 0; row < height; row += 1) {
      const y = topDown ? row : height - 1 - row;
      const sourceRow = dataOffset + row * rowStride;
      for (let x = 0; x < width; x += 1) {
        const out = (y * width + x) * 4;
        if (bitCount === 24) {
          const at = sourceRow + x * 3;
          rgba[out] = bytes[at + 2];
          rgba[out + 1] = bytes[at + 1];
          rgba[out + 2] = bytes[at];
          rgba[out + 3] = 255;
        } else if (bitCount === 8) {
          const index = bytes[sourceRow + x];
          const at = paletteAt + index * 4;
          rgba[out] = bytes[at + 2];
          rgba[out + 1] = bytes[at + 1];
          rgba[out + 2] = bytes[at];
          rgba[out + 3] = 255;
        } else {
          const at = sourceRow + x * 4;
          const value = view.getUint32(at, true);
          if (compression === 3) {
            rgba[out] = channelFromMask(value, redMask);
            rgba[out + 1] = channelFromMask(value, greenMask);
            rgba[out + 2] = channelFromMask(value, blueMask);
            rgba[out + 3] = alphaMask ? channelFromMask(value, alphaMask) : 255;
          } else {
            rgba[out] = value & 0xFF;
            rgba[out + 1] = (value >>> 8) & 0xFF;
            rgba[out + 2] = (value >>> 16) & 0xFF;
            rgba[out + 3] = 255; // BI_RGB 32-bit keeps the fourth byte unused
          }
          if (rgba[out + 3] !== 0) anyAlpha = true;
        }
      }
    }

    if (bitCount === 32 && compression === 3 && alphaMask && !anyAlpha) {
      for (let i = 3; i < rgba.length; i += 4) rgba[i] = 255;
    }

    const ppmX = view.getInt32(38, true);
    let dpi = null;
    if (ppmX > 0) dpi = Math.round(ppmX * 0.0254 * 100) / 100;

    return {
      width,
      height,
      data: rgba,
      bitDepth: 8,
      format: 'bmp',
      icc: null,
      dpi
    };
  }

  /* ------------------------------------------------------------------ */
  /* Signatures, ICC, EXIF, size estimate                                */
  /* ------------------------------------------------------------------ */

  function sniff(input) {
    let bytes;
    try {
      bytes = toBytes(input, 'sniff');
    } catch (error) {
      return null;
    }
    if (bytes.length >= 8) {
      let png = true;
      for (let i = 0; i < PNG_SIGNATURE.length; i += 1) {
        if (bytes[i] !== PNG_SIGNATURE[i]) {
          png = false;
          break;
        }
      }
      if (png) return 'png';
    }
    if (bytes.length >= 3 && bytes[0] === 0xFF && bytes[1] === 0xD8 && bytes[2] === 0xFF) return 'jpeg';
    if (bytes.length >= 12 && ascii(bytes, 0, 4) === 'RIFF' && ascii(bytes, 8, 4) === 'WEBP') return 'webp';
    if (bytes.length >= 4) {
      const little = bytes[0] === 0x49 && bytes[1] === 0x49 && bytes[2] === 0x2A && bytes[3] === 0x00;
      const big = bytes[0] === 0x4D && bytes[1] === 0x4D && bytes[2] === 0x00 && bytes[3] === 0x2A;
      if (little || big) return 'tiff';
    }
    if (bytes.length >= 18 && bytes[0] === 0x42 && bytes[1] === 0x4D) {
      const dibSize = bytes[14] | (bytes[15] << 8) | (bytes[16] << 16) | (bytes[17] << 24);
      const known = [12, 40, 52, 56, 64, 108, 124];
      if (known.indexOf(dibSize) >= 0) return 'bmp';
    }
    return null;
  }

  let displayP3Cache = null;

  function writeU32BE(buf, offset, value) {
    buf[offset] = (value >>> 24) & 0xff;
    buf[offset + 1] = (value >>> 16) & 0xff;
    buf[offset + 2] = (value >>> 8) & 0xff;
    buf[offset + 3] = value & 0xff;
  }

  function writeS15Fixed16(buf, offset, value) {
    const fixed = Math.round(value * 65536);
    writeU32BE(buf, offset, fixed >>> 0);
  }

  function writeAsciiTag(buf, offset, text) {
    for (let i = 0; i < text.length; i += 1) {
      buf[offset + i] = text.charCodeAt(i) & 0x7f;
    }
  }

  function buildDisplayP3ICC() {
    // Валидный ICC v2.4 Display P3 (D65 -> D50 Bradford primaries + 256-entry sRGB TRC)
    const tags = [];
    function addTag(sig, payload) {
      const paddedLen = (payload.length + 3) & ~3;
      const buf = new Uint8Array(paddedLen);
      buf.set(payload);
      tags.push({ sig, data: buf, size: payload.length });
    }

    // desc
    const descStr = 'Display P3\u0000';
    const descBuf = new Uint8Array(12 + descStr.length + 78);
    writeAsciiTag(descBuf, 0, 'desc');
    writeU32BE(descBuf, 8, descStr.length);
    writeAsciiTag(descBuf, 12, descStr);
    addTag('desc', descBuf);

    // cprt
    const cprtStr = 'Dither Studio Display P3\u0000';
    const cprtBuf = new Uint8Array(8 + cprtStr.length);
    writeAsciiTag(cprtBuf, 0, 'text');
    writeAsciiTag(cprtBuf, 8, cprtStr);
    addTag('cprt', cprtBuf);

    // wtpt (D50), rXYZ, gXYZ, bXYZ
    function xyzTag(x, y, z) {
      const b = new Uint8Array(20);
      writeAsciiTag(b, 0, 'XYZ ');
      writeS15Fixed16(b, 8, x);
      writeS15Fixed16(b, 12, y);
      writeS15Fixed16(b, 16, z);
      return b;
    }
    addTag('wtpt', xyzTag(0.9642029, 1.0, 0.8249054));
    addTag('rXYZ', xyzTag(0.515121, 0.241196, -0.001053));
    addTag('gXYZ', xyzTag(0.291977, 0.692245, 0.041885));
    addTag('bXYZ', xyzTag(0.157104, 0.066574, 0.784073));

    // curv (256-entry 16-bit sRGB TRC)
    const curv = new Uint8Array(12 + 256 * 2);
    writeAsciiTag(curv, 0, 'curv');
    writeU32BE(curv, 8, 256);
    for (let i = 0; i < 256; i += 1) {
      const v = i / 255;
      const lin = v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
      const u16 = Math.max(0, Math.min(65535, Math.round(lin * 65535)));
      curv[12 + i * 2] = (u16 >> 8) & 0xff;
      curv[13 + i * 2] = u16 & 0xff;
    }
    addTag('rTRC', curv);
    addTag('gTRC', curv);
    addTag('bTRC', curv);

    const headerSize = 128;
    const tableSize = 4 + tags.length * 12;
    let totalSize = headerSize + tableSize;
    const offsets = [];
    for (const tag of tags) {
      offsets.push(totalSize);
      totalSize += tag.data.length;
    }

    const icc = new Uint8Array(totalSize);
    writeU32BE(icc, 0, totalSize);
    writeAsciiTag(icc, 4, 'DITH');
    icc[8] = 2; icc[9] = 0x40; // v2.4.0
    writeAsciiTag(icc, 12, 'mntr');
    writeAsciiTag(icc, 16, 'RGB ');
    writeAsciiTag(icc, 20, 'XYZ ');
    writeAsciiTag(icc, 36, 'acsp');
    writeAsciiTag(icc, 40, 'APPL');
    writeS15Fixed16(icc, 68, 0.9642029);
    writeS15Fixed16(icc, 72, 1.0);
    writeS15Fixed16(icc, 76, 0.8249054);
    writeU32BE(icc, 128, tags.length);
    for (let i = 0; i < tags.length; i += 1) {
      const at = 132 + i * 12;
      writeAsciiTag(icc, at, tags[i].sig);
      writeU32BE(icc, at + 4, offsets[i]);
      writeU32BE(icc, at + 8, tags[i].size);
      icc.set(tags[i].data, offsets[i]);
    }
    return icc;
  }

  function displayP3ICC() {
    if (!displayP3Cache) {
      displayP3Cache = buildDisplayP3ICC();
    }
    const copy = new Uint8Array(displayP3Cache.length);
    copy.set(displayP3Cache);
    return copy;
  }

  function srgbICC() {
    if (!srgbCache) {
      const profile = new Uint8Array(base64ToBytes(SRGB_ICC_BASE64));
      if (profile.length < 100) fail('ICC: встроенный sRGB-профиль повреждён');
      if (ascii(profile, 36, 4) !== 'acsp') fail('ICC: встроенный sRGB-профиль без сигнатуры acsp');
      srgbCache = profile;
    }
    const copy = new Uint8Array(srgbCache.length);
    copy.set(srgbCache);
    return copy;
  }

  function exifOrientation1() {
    // Minimal EXIF block: TIFF header + one IFD entry (Orientation = 1).
    const out = new Uint8Array(8 + 2 + 12 + 4);
    const view = new DataView(out.buffer);
    out[0] = 0x49; // 'II' — little-endian
    out[1] = 0x49;
    view.setUint16(2, 42, true);
    view.setUint32(4, 8, true);
    view.setUint16(8, 1, true); // one entry
    view.setUint16(10, 0x0112, true); // Orientation
    view.setUint16(12, 3, true); // SHORT
    view.setUint32(14, 1, true);
    view.setUint16(18, 1, true); // Orientation = 1 (normal)
    view.setUint32(22, 0, true); // no next IFD
    return out;
  }

  function estimateBytes(options) {
    const source = options || {};
    const width = Math.floor(Number(source.width));
    const height = Math.floor(Number(source.height));
    if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) return null;
    const bitDepth = source.bitDepth === 16 ? 16 : 8;
    const channels = source.alpha ? 4 : 3;
    const raw = width * height * channels * (bitDepth / 8);
    if (!Number.isFinite(raw) || raw <= 0) return null;
    // Filter 0 + zlib on dithered output lands around 0.5–0.7 of the raw size.
    const ratio = bitDepth === 16 ? 0.62 : 0.55;
    return Math.round(raw * ratio + 512 + (source.icc ? 1024 : 0));
  }

  root.DSCODEC = {
    sniff,
    srgbICC,
    displayP3ICC,
    encodePNG,
    encodeTIFF,
    encodeBMP,
    decodePNG,
    decodeTIFF,
    decodeBMP,
    exifOrientation1,
    estimateBytes
  };
})(typeof self !== 'undefined' ? self : typeof globalThis !== 'undefined' ? globalThis : this);
