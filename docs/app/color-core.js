/* Dither Studio Web — базовое математическое цветовое ядро (DSA_COLOR).
 *
 * Чистый беззависимый модуль для работы в основном потоке и Web Worker:
 * - точные piecewise sRGB transfer functions (IEC 61966-2-1) без авто-clamp;
 * - ленивые предвычисленные LUT для 8-bit (1 КБ) и 16-bit (256 КБ) sRGB → Linear;
 * - преобразование RGBA-буферов (Uint8Array / Uint8ClampedArray / Uint16Array / Float32Array)
 *   с сохранением линейного straight alpha;
 * - вычисление Linear Luminance (sRGB BT.709 D65 и Display P3 D65);
 * - матричные преобразования Linear sRGB ↔ Linear Display P3 без gamut clipping;
 * - явные операции clamping, normalization и quantization;
 * - дескрипторы цветовых пространств и буферов.
 */
(function (root) {
  'use strict';

  if (root && root.DSA_COLOR && root.DSA_COLOR.__initialized === true) {
    return;
  }

  /* ── Ошибки модуля ────────────────────────────────────────────────────── */

  function ColorCoreError(message) {
    const error = new Error(message);
    error.name = 'ColorCoreError';
    return error;
  }

  /* ── Константы пространств, форматов и метаданных ─────────────────────── */

  const COLOR_SPACES = Object.freeze({
    SRGB: 'srgb',
    LINEAR_SRGB: 'linear-srgb',
    DISPLAY_P3: 'display-p3',
    LINEAR_DISPLAY_P3: 'linear-display-p3'
  });

  const FORMATS = Object.freeze({
    U8: 'u8',
    U16: 'u16',
    F32: 'f32'
  });

  const ALPHA_MODES = Object.freeze({
    STRAIGHT: 'straight',
    PREMULTIPLIED: 'premultiplied'
  });

  const TRANSFER_FUNCTIONS = Object.freeze({
    SRGB: 'srgb',
    LINEAR: 'linear'
  });

  const COLOR_SPACE_INFO = Object.freeze({
    'srgb': Object.freeze({
      id: 'srgb',
      transfer: TRANSFER_FUNCTIONS.SRGB,
      primaries: 'srgb',
      whitePoint: 'D65',
      linear: false
    }),
    'linear-srgb': Object.freeze({
      id: 'linear-srgb',
      transfer: TRANSFER_FUNCTIONS.LINEAR,
      primaries: 'srgb',
      whitePoint: 'D65',
      linear: true
    }),
    'display-p3': Object.freeze({
      id: 'display-p3',
      transfer: TRANSFER_FUNCTIONS.SRGB,
      primaries: 'display-p3',
      whitePoint: 'D65',
      linear: false
    }),
    'linear-display-p3': Object.freeze({
      id: 'linear-display-p3',
      transfer: TRANSFER_FUNCTIONS.LINEAR,
      primaries: 'display-p3',
      whitePoint: 'D65',
      linear: true
    })
  });

  const FORMAT_INFO = Object.freeze({
    u8: Object.freeze({
      id: 'u8',
      bitsPerChannel: 8,
      bytesPerChannel: 1,
      maxValue: 255,
      isFloat: false
    }),
    u16: Object.freeze({
      id: 'u16',
      bitsPerChannel: 16,
      bytesPerChannel: 2,
      maxValue: 65535,
      isFloat: false
    }),
    f32: Object.freeze({
      id: 'f32',
      bitsPerChannel: 32,
      bytesPerChannel: 4,
      maxValue: 1,
      isFloat: true
    })
  });

  /* ── Константы IEC 61966-2-1 sRGB Transfer Function ───────────────────── */

  const SRGB_DECODE_THRESHOLD = 0.04045;
  const SRGB_ENCODE_THRESHOLD = 0.0031308;
  const SRGB_LINEAR_SCALE = 12.92;
  const SRGB_OFFSET = 0.055;
  const SRGB_SCALE = 1.055;
  const SRGB_GAMMA = 2.4;
  const SRGB_INV_GAMMA = 1 / 2.4;

  /* ── Коэффициенты Linear Luminance (D65) ──────────────────────────────── */

  // ITU-R BT.709 / sRGB (D65)
  const LUMA_SRGB_R = 0.2126;
  const LUMA_SRGB_G = 0.7152;
  const LUMA_SRGB_B = 0.0722;

  // Display P3 (SMPTE EG 432-1, D65) — строка Y матрицы P3 -> XYZ (D65)
  const LUMA_P3_R = 0.2289745640697488;
  const LUMA_P3_G = 0.6917385218365064;
  const LUMA_P3_B = 0.079286914093745;

  /* ── Матрицы Linear sRGB ↔ Linear Display P3 (D65) ─────────────────────── */

  // Вычислены аналитически из primaries sRGB (0.64,0.33 / 0.30,0.60 / 0.15,0.06)
  // и Display P3 (0.68,0.32 / 0.265,0.69 / 0.15,0.06) при общей белой точке D65 (0.3127,0.3290).
  const MAT_SRGB_TO_P3 = Object.freeze([
    0.8224619687143625, 0.1775380312856375, 0,
    0.03319419885096158, 0.9668058011490384, 0,
    0.017082630721120033, 0.07239744066396339, 0.9105199286149165
  ]);

  const MAT_P3_TO_SRGB = Object.freeze([
    1.2249401762805596, -0.2249401762805596, 0,
    -0.042056954709688066, 1.042056954709688, 0,
    -0.019637554590334436, -0.07863604555063179, 1.0982736001409663
  ]);

  /* ── Transfer Functions (без clamp, сохраняют значения вне [0, 1]) ────── */

  /**
   * Декодирует нормализованный sRGB (gamma-encoded) в линейный свет.
   * Значения < 0 и > 1 не обрезаются (нечётное расширение для сохранения обратимости).
   * NaN и ±Infinity возвращаются без искажения.
   */
  function srgbToLinear(value) {
    if (!Number.isFinite(value)) return value;
    if (value === 0) return 0;
    if (value === 1 || value === -1) return value;
    const sign = value < 0 ? -1 : 1;
    const abs = value < 0 ? -value : value;
    if (abs <= SRGB_DECODE_THRESHOLD) {
      return value / SRGB_LINEAR_SCALE;
    }
    return sign * Math.pow((abs + SRGB_OFFSET) / SRGB_SCALE, SRGB_GAMMA);
  }

  /**
   * Кодирует линейный свет в нормализованный sRGB (gamma-encoded).
   * Значения < 0 и > 1 не обрезаются (нечётное расширение для сохранения обратимости).
   * NaN и ±Infinity возвращаются без искажения.
   */
  function linearToSrgb(value) {
    if (!Number.isFinite(value)) return value;
    if (value === 0) return 0;
    if (value === 1 || value === -1) return value;
    const sign = value < 0 ? -1 : 1;
    const abs = value < 0 ? -value : value;
    if (abs <= SRGB_ENCODE_THRESHOLD) {
      return value * SRGB_LINEAR_SCALE;
    }
    return sign * (SRGB_SCALE * Math.pow(abs, SRGB_INV_GAMMA) - SRGB_OFFSET);
  }

  /* ── Ленивые LUT для 8-bit (1 КБ) и 16-bit (256 КБ) ───────────────────── */

  let _srgbU8ToLinearLut = null;
  let _srgbU16ToLinearLut = null;

  /**
   * Возвращает кэшированный Float32Array(256) LUT: индекс 0..255 → linear Float32.
   * Выделение памяти: 1024 байта (создаётся лениво при первом вызове).
   */
  function getSrgbU8ToLinearLut() {
    if (_srgbU8ToLinearLut === null) {
      const lut = new Float32Array(256);
      for (let i = 0; i < 256; i += 1) {
        lut[i] = srgbToLinear(i / 255);
      }
      _srgbU8ToLinearLut = lut;
    }
    return _srgbU8ToLinearLut;
  }

  /**
   * Возвращает кэшированный Float32Array(65536) LUT: индекс 0..65535 → linear Float32.
   * Выделение памяти: 262 144 байта (256 КБ, создаётся лениво при первом вызове).
   */
  function getSrgbU16ToLinearLut() {
    if (_srgbU16ToLinearLut === null) {
      const lut = new Float32Array(65536);
      for (let i = 0; i < 65536; i += 1) {
        lut[i] = srgbToLinear(i / 65535);
      }
      _srgbU16ToLinearLut = lut;
    }
    return _srgbU16ToLinearLut;
  }

  /* ── Явные операции Clamping, Normalization и Quantization ──────────────── */

  /**
   * Ограничивает значение в диапазон [0, 1].
   * NaN и -Infinity преобразуются в 0, +Infinity — в 1.
   */
  function clamp01(value) {
    if (Number.isNaN(value)) return 0;
    if (value <= 0) return 0;
    if (value >= 1) return 1;
    return value;
  }

  /**
   * Квантизирует нормализованное значение в 8-bit целое [0, 255].
   * NaN → 0, <0 → 0, >1 → 255.
   */
  function quantizeToU8(value) {
    return Math.round(clamp01(value) * 255);
  }

  /**
   * Квантизирует нормализованное значение в 16-bit целое [0, 65535].
   * NaN → 0, <0 → 0, >1 → 65535.
   */
  function quantizeToU16(value) {
    return Math.round(clamp01(value) * 65535);
  }

  /**
   * Нормализует 8-bit целое [0, 255] в Float [0, 1].
   */
  function normalizeU8(value) {
    if (Number.isNaN(value)) return 0;
    if (value <= 0) return 0;
    if (value >= 255) return 1;
    return value / 255;
  }

  /**
   * Нормализует 16-bit целое [0, 65535] в Float [0, 1].
   */
  function normalizeU16(value) {
    if (Number.isNaN(value)) return 0;
    if (value <= 0) return 0;
    if (value >= 65535) return 1;
    return value / 65535;
  }

  /**
   * Ограничивает все значения Float32-буфера в диапазон [0, 1].
   */
  function clampBuffer01(input, out) {
    assertReadableBuffer(input, 'clampBuffer01');
    const dst = resolveFloat32Out(input.length, out, 'clampBuffer01');
    for (let i = 0; i < input.length; i += 1) {
      dst[i] = clamp01(input[i]);
    }
    return dst;
  }

  /* ── Валидация буферов и переиспользование output ─────────────────────── */

  function assertReadableBuffer(input, fnName) {
    if (!input || typeof input.length !== 'number') {
      throw ColorCoreError(`${fnName}: входной буфер должен быть массивом с полем length`);
    }
  }

  function assertRgbaBuffer(input, fnName) {
    assertReadableBuffer(input, fnName);
    if (input.length % 4 !== 0) {
      throw ColorCoreError(`${fnName}: длина RGBA-буфера (${input.length}) должна быть кратна 4`);
    }
  }

  function resolveTypedOut(length, out, ExpectedCtor, label, fnName) {
    if (out === undefined || out === null) {
      return new ExpectedCtor(length);
    }
    if (typeof out.length !== 'number' || out.length < length) {
      throw ColorCoreError(`${fnName}: выходной буфер слишком мал (${out && out.length} < ${length})`);
    }
    if (!(out instanceof ExpectedCtor)) {
      throw ColorCoreError(`${fnName}: ожидается выходной буфер типа ${label}`);
    }
    return out;
  }

  function resolveFloat32Out(length, out, fnName) {
    return resolveTypedOut(length, out, Float32Array, 'Float32Array', fnName);
  }

  function resolveU8Out(length, out, fnName) {
    if (out === undefined || out === null) {
      return new Uint8ClampedArray(length);
    }
    if (typeof out.length !== 'number' || out.length < length) {
      throw ColorCoreError(`${fnName}: выходной буфер слишком мал (${out && out.length} < ${length})`);
    }
    if (!(out instanceof Uint8ClampedArray) && !(out instanceof Uint8Array)) {
      throw ColorCoreError(`${fnName}: ожидается выходной буфер Uint8ClampedArray или Uint8Array`);
    }
    return out;
  }

  function resolveU16Out(length, out, fnName) {
    return resolveTypedOut(length, out, Uint16Array, 'Uint16Array', fnName);
  }

  /* ── Преобразования RGBA-буферов (RGB через transfer, Alpha линейна) ──── */

  /**
   * Encoded sRGB Uint8/Uint8Clamped RGBA → Linear Float32 RGBA.
   * RGB декодируется через 8-bit LUT, Alpha нормируется линейно (a / 255).
   */
  function srgbU8ToLinearFloat32(input, out) {
    assertRgbaBuffer(input, 'srgbU8ToLinearFloat32');
    const dst = resolveFloat32Out(input.length, out, 'srgbU8ToLinearFloat32');
    const lut = getSrgbU8ToLinearLut();
    const inv255 = 1 / 255;
    for (let i = 0; i < input.length; i += 4) {
      dst[i] = lut[input[i] & 0xff];
      dst[i + 1] = lut[input[i + 1] & 0xff];
      dst[i + 2] = lut[input[i + 2] & 0xff];
      dst[i + 3] = (input[i + 3] & 0xff) * inv255;
    }
    return dst;
  }

  /**
   * Linear Float32 RGBA → Encoded sRGB Uint8ClampedArray (или переданный Uint8 out).
   * RGB кодируется через linearToSrgb + quantizeToU8, Alpha квантизируется линейно.
   */
  function linearFloat32ToSrgbU8(input, out) {
    assertRgbaBuffer(input, 'linearFloat32ToSrgbU8');
    const dst = resolveU8Out(input.length, out, 'linearFloat32ToSrgbU8');
    for (let i = 0; i < input.length; i += 4) {
      dst[i] = quantizeToU8(linearToSrgb(input[i]));
      dst[i + 1] = quantizeToU8(linearToSrgb(input[i + 1]));
      dst[i + 2] = quantizeToU8(linearToSrgb(input[i + 2]));
      dst[i + 3] = quantizeToU8(input[i + 3]);
    }
    return dst;
  }

  /**
   * Encoded sRGB Uint16 RGBA → Linear Float32 RGBA.
   * RGB декодируется через ленивый 16-bit LUT, Alpha нормируется линейно (a / 65535).
   */
  function srgbU16ToLinearFloat32(input, out) {
    assertRgbaBuffer(input, 'srgbU16ToLinearFloat32');
    const dst = resolveFloat32Out(input.length, out, 'srgbU16ToLinearFloat32');
    const lut = getSrgbU16ToLinearLut();
    const inv65535 = 1 / 65535;
    for (let i = 0; i < input.length; i += 4) {
      dst[i] = lut[input[i] & 0xffff];
      dst[i + 1] = lut[input[i + 1] & 0xffff];
      dst[i + 2] = lut[input[i + 2] & 0xffff];
      dst[i + 3] = (input[i + 3] & 0xffff) * inv65535;
    }
    return dst;
  }

  /**
   * Linear Float32 RGBA → Encoded sRGB Uint16Array.
   * RGB кодируется через linearToSrgb + quantizeToU16, Alpha квантизируется линейно.
   */
  function linearFloat32ToSrgbU16(input, out) {
    assertRgbaBuffer(input, 'linearFloat32ToSrgbU16');
    const dst = resolveU16Out(input.length, out, 'linearFloat32ToSrgbU16');
    for (let i = 0; i < input.length; i += 4) {
      dst[i] = quantizeToU16(linearToSrgb(input[i]));
      dst[i + 1] = quantizeToU16(linearToSrgb(input[i + 1]));
      dst[i + 2] = quantizeToU16(linearToSrgb(input[i + 2]));
      dst[i + 3] = quantizeToU16(input[i + 3]);
    }
    return dst;
  }

  /**
   * Encoded sRGB Float32 RGBA → Linear Float32 RGBA (без clamp, сохраняет out-of-gamut).
   * Alpha остаётся линейной и копируется без изменений.
   */
  function srgbFloat32ToLinearFloat32(input, out) {
    assertRgbaBuffer(input, 'srgbFloat32ToLinearFloat32');
    const dst = resolveFloat32Out(input.length, out, 'srgbFloat32ToLinearFloat32');
    for (let i = 0; i < input.length; i += 4) {
      dst[i] = srgbToLinear(input[i]);
      dst[i + 1] = srgbToLinear(input[i + 1]);
      dst[i + 2] = srgbToLinear(input[i + 2]);
      dst[i + 3] = input[i + 3];
    }
    return dst;
  }

  /**
   * Linear Float32 RGBA → Encoded sRGB Float32 RGBA (без clamp, сохраняет out-of-gamut).
   * Alpha остаётся линейной и копируется без изменений.
   */
  function linearFloat32ToSrgbFloat32(input, out) {
    assertRgbaBuffer(input, 'linearFloat32ToSrgbFloat32');
    const dst = resolveFloat32Out(input.length, out, 'linearFloat32ToSrgbFloat32');
    for (let i = 0; i < input.length; i += 4) {
      dst[i] = linearToSrgb(input[i]);
      dst[i + 1] = linearToSrgb(input[i + 1]);
      dst[i + 2] = linearToSrgb(input[i + 2]);
      dst[i + 3] = input[i + 3];
    }
    return dst;
  }

  /**
   * Прямая линейная нормализация Uint8/Uint8Clamped → Float32 [0, 1] (без transfer function).
   */
  function u8ToFloat32(input, out) {
    assertReadableBuffer(input, 'u8ToFloat32');
    const dst = resolveFloat32Out(input.length, out, 'u8ToFloat32');
    const inv255 = 1 / 255;
    for (let i = 0; i < input.length; i += 1) {
      dst[i] = (input[i] & 0xff) * inv255;
    }
    return dst;
  }

  /**
   * Квантизация Float32 → Uint8ClampedArray [0, 255] (без transfer function).
   */
  function float32ToU8(input, out) {
    assertReadableBuffer(input, 'float32ToU8');
    const dst = resolveU8Out(input.length, out, 'float32ToU8');
    for (let i = 0; i < input.length; i += 1) {
      dst[i] = quantizeToU8(input[i]);
    }
    return dst;
  }

  /**
   * Прямая линейная нормализация Uint16 → Float32 [0, 1] (без transfer function).
   */
  function u16ToFloat32(input, out) {
    assertReadableBuffer(input, 'u16ToFloat32');
    const dst = resolveFloat32Out(input.length, out, 'u16ToFloat32');
    const inv65535 = 1 / 65535;
    for (let i = 0; i < input.length; i += 1) {
      dst[i] = (input[i] & 0xffff) * inv65535;
    }
    return dst;
  }

  /**
   * Квантизация Float32 → Uint16Array [0, 65535] (без transfer function).
   */
  function float32ToU16(input, out) {
    assertReadableBuffer(input, 'float32ToU16');
    const dst = resolveU16Out(input.length, out, 'float32ToU16');
    for (let i = 0; i < input.length; i += 1) {
      dst[i] = quantizeToU16(input[i]);
    }
    return dst;
  }

  /* ── Linear Luminance (sRGB BT.709 D65 и Display P3 D65) ──────────────── */

  /**
   * Физическая яркость (Y) для ЛИНЕЙНОГО sRGB (D65, коэффициенты BT.709).
   * Не использовать напрямую на gamma-encoded sRGB без предварительного srgbToLinear.
   */
  function linearLuminanceSRGB(r, g, b) {
    return LUMA_SRGB_R * r + LUMA_SRGB_G * g + LUMA_SRGB_B * b;
  }

  /**
   * Физическая яркость (Y) для ЛИНЕЙНОГО Display P3 (D65).
   * Не использовать напрямую на gamma-encoded Display P3 без предварительного srgbToLinear.
   */
  function linearLuminanceP3(r, g, b) {
    return LUMA_P3_R * r + LUMA_P3_G * g + LUMA_P3_B * b;
  }

  /**
   * Физическая яркость (Y) для gamma-encoded sRGB [0, 1] (выполняет srgbToLinear).
   */
  function encodedSRGBLuminance(r, g, b) {
    return linearLuminanceSRGB(srgbToLinear(r), srgbToLinear(g), srgbToLinear(b));
  }

  /**
   * Физическая яркость (Y) для gamma-encoded Display P3 [0, 1] (выполняет srgbToLinear).
   */
  function encodedP3Luminance(r, g, b) {
    return linearLuminanceP3(srgbToLinear(r), srgbToLinear(g), srgbToLinear(b));
  }

  /* ── Преобразования пространств Linear sRGB ↔ Linear Display P3 ───────── */

  /**
   * Преобразует вектор (r, g, b) из линейного sRGB в линейный Display P3 (D65).
   * Не выполняет gamut clipping: значения вне [0, 1] сохраняются.
   */
  function linearSRGBToLinearP3(r, g, b, out) {
    const nr = MAT_SRGB_TO_P3[0] * r + MAT_SRGB_TO_P3[1] * g + MAT_SRGB_TO_P3[2] * b;
    const ng = MAT_SRGB_TO_P3[3] * r + MAT_SRGB_TO_P3[4] * g + MAT_SRGB_TO_P3[5] * b;
    const nb = MAT_SRGB_TO_P3[6] * r + MAT_SRGB_TO_P3[7] * g + MAT_SRGB_TO_P3[8] * b;
    if (out) {
      out[0] = nr;
      out[1] = ng;
      out[2] = nb;
      return out;
    }
    return [nr, ng, nb];
  }

  /**
   * Преобразует вектор (r, g, b) из линейного Display P3 в линейный sRGB (D65).
   * Не выполняет gamut clipping: значения < 0 или > 1 (out-of-sRGB gamut) сохраняются.
   */
  function linearP3ToLinearSRGB(r, g, b, out) {
    const nr = MAT_P3_TO_SRGB[0] * r + MAT_P3_TO_SRGB[1] * g + MAT_P3_TO_SRGB[2] * b;
    const ng = MAT_P3_TO_SRGB[3] * r + MAT_P3_TO_SRGB[4] * g + MAT_P3_TO_SRGB[5] * b;
    const nb = MAT_P3_TO_SRGB[6] * r + MAT_P3_TO_SRGB[7] * g + MAT_P3_TO_SRGB[8] * b;
    if (out) {
      out[0] = nr;
      out[1] = ng;
      out[2] = nb;
      return out;
    }
    return [nr, ng, nb];
  }

  function applyColorMatrixBuffer(input, mat, out, fnName) {
    assertRgbaBuffer(input, fnName);
    const dst = resolveFloat32Out(input.length, out, fnName);
    const m0 = mat[0];
    const m1 = mat[1];
    const m2 = mat[2];
    const m3 = mat[3];
    const m4 = mat[4];
    const m5 = mat[5];
    const m6 = mat[6];
    const m7 = mat[7];
    const m8 = mat[8];
    for (let i = 0; i < input.length; i += 4) {
      const r = input[i];
      const g = input[i + 1];
      const b = input[i + 2];
      dst[i] = m0 * r + m1 * g + m2 * b;
      dst[i + 1] = m3 * r + m4 * g + m5 * b;
      dst[i + 2] = m6 * r + m7 * g + m8 * b;
      dst[i + 3] = input[i + 3];
    }
    return dst;
  }

  /**
   * Преобразует Float32 RGBA-буфер из linear-srgb в linear-display-p3 (без clipping).
   */
  function linearSRGBBufferToLinearP3(input, out) {
    return applyColorMatrixBuffer(input, MAT_SRGB_TO_P3, out, 'linearSRGBBufferToLinearP3');
  }

  /**
   * Преобразует Float32 RGBA-буфер из linear-display-p3 в linear-srgb (без clipping).
   */
  function linearP3BufferToLinearSRGB(input, out) {
    return applyColorMatrixBuffer(input, MAT_P3_TO_SRGB, out, 'linearP3BufferToLinearSRGB');
  }

  /* ── Дескрипторы буферов и метаданные ─────────────────────────────────── */

  function inferFormat(data) {
    if (data instanceof Float32Array) return FORMATS.F32;
    if (data instanceof Uint16Array) return FORMATS.U16;
    if (data instanceof Uint8ClampedArray || data instanceof Uint8Array) return FORMATS.U8;
    return null;
  }

  /**
   * Создаёт нормализованный дескриптор буфера изображения для будущих этапов D1.2+.
   */
  function createBufferDescriptor(options) {
    const opts = options || {};
    const format = opts.format || inferFormat(opts.data) || FORMATS.U8;
    if (!FORMAT_INFO[format]) {
      throw ColorCoreError(`createBufferDescriptor: неизвестный формат "${format}"`);
    }
    const colorSpace = opts.colorSpace || COLOR_SPACES.SRGB;
    const spaceInfo = COLOR_SPACE_INFO[colorSpace];
    if (!spaceInfo) {
      throw ColorCoreError(`createBufferDescriptor: неизвестное цветовое пространство "${colorSpace}"`);
    }
    const alphaMode = opts.alphaMode || ALPHA_MODES.STRAIGHT;
    if (alphaMode !== ALPHA_MODES.STRAIGHT && alphaMode !== ALPHA_MODES.PREMULTIPLIED) {
      throw ColorCoreError(`createBufferDescriptor: неизвестный режим alpha "${alphaMode}"`);
    }
    const channels = opts.channels === undefined ? 4 : Number(opts.channels);
    if (!Number.isInteger(channels) || channels < 1 || channels > 4) {
      throw ColorCoreError(`createBufferDescriptor: некорректное число каналов "${opts.channels}"`);
    }
    return Object.freeze({
      format,
      colorSpace,
      transfer: spaceInfo.transfer,
      linear: spaceInfo.linear,
      primaries: spaceInfo.primaries,
      whitePoint: spaceInfo.whitePoint,
      channels,
      alphaMode,
      width: opts.width === undefined ? null : Number(opts.width),
      height: opts.height === undefined ? null : Number(opts.height)
    });
  }

  function describeBuffer(target) {
    if (!target) {
      throw ColorCoreError('describeBuffer: ожидается буфер или объект изображения');
    }
    if (ArrayBuffer.isView(target)) {
      const format = inferFormat(target);
      if (!format) {
        throw ColorCoreError('describeBuffer: неподдерживаемый тип TypedArray');
      }
      return createBufferDescriptor({
        format,
        colorSpace: format === FORMATS.F32 ? COLOR_SPACES.LINEAR_SRGB : COLOR_SPACES.SRGB
      });
    }
    return createBufferDescriptor(target);
  }

  /* ── Инспекция ICC-профилей (только честная проверка заголовка и тегов) ─ */

  // D50 Bradford-адаптированные XYZ колоранты для sRGB и Display P3 (эталон ICC v2/v4)
  const ICC_SRGB_XYZ = {
    r: [0.4360747, 0.2225045, 0.0139322],
    g: [0.3850649, 0.7168786, 0.0971045],
    b: [0.1430804, 0.0606169, 0.7141733]
  };
  const ICC_P3_XYZ = {
    r: [0.515121, 0.241196, -0.001053],
    g: [0.291977, 0.692245, 0.041885],
    b: [0.157104, 0.066574, 0.784073]
  };

  function readAscii(bytes, offset, length) {
    let out = '';
    const end = Math.min(bytes.length, offset + length);
    for (let i = offset; i < end; i += 1) {
      const code = bytes[i];
      if (code === 0) break;
      out += String.fromCharCode(code);
    }
    return out;
  }

  function readU32BE(bytes, offset) {
    return (
      ((bytes[offset] << 24) >>> 0) +
      (bytes[offset + 1] << 16) +
      (bytes[offset + 2] << 8) +
      bytes[offset + 3]
    ) >>> 0;
  }

  function readS15Fixed16(bytes, offset) {
    const raw = (bytes[offset] << 24) | (bytes[offset + 1] << 16) | (bytes[offset + 2] << 8) | bytes[offset + 3];
    return raw / 65536;
  }

  function matchXYZPrimaries(actual, ref, tol) {
    if (!actual || !actual.r || !actual.g || !actual.b) return false;
    for (const ch of ['r', 'g', 'b']) {
      for (let i = 0; i < 3; i += 1) {
        if (Math.abs(actual[ch][i] - ref[ch][i]) > tol) return false;
      }
    }
    return true;
  }

  function readDescTag(bytes, offset, size) {
    if (offset + 12 > bytes.length || size < 12) return '';
    const typeSig = readAscii(bytes, offset, 4);
    if (typeSig === 'desc') {
      const strLen = readU32BE(bytes, offset + 8);
      if (strLen > 0 && offset + 12 + strLen <= bytes.length) {
        return readAscii(bytes, offset + 12, strLen).trim();
      }
    } else if (typeSig === 'mluc' && offset + 28 <= bytes.length) {
      const count = readU32BE(bytes, offset + 8);
      if (count >= 1) {
        const strLen = readU32BE(bytes, offset + 20);
        const strOff = offset + readU32BE(bytes, offset + 24);
        if (strLen >= 2 && strOff + strLen <= bytes.length) {
          let text = '';
          for (let i = 0; i + 1 < strLen; i += 2) {
            const code = (bytes[strOff + i] << 8) | bytes[strOff + i + 1];
            if (code !== 0) text += String.fromCharCode(code);
          }
          return text.trim();
        }
      }
    }
    return '';
  }

  /**
   * Анализирует бинарный ICC-профиль без внешних зависимостей.
   * Распознаёт sRGB и Display P3 по сигнатуре/описанию/колорантам XYZ;
   * любые другие профили честно помечает как 'unknown' (supported: false).
   */
  function inspectICC(bytes) {
    if (!bytes || !(bytes instanceof Uint8Array || ArrayBuffer.isView(bytes)) || bytes.length < 132) {
      return {
        valid: false,
        recognizedSpace: 'none',
        supported: false,
        colorSpace: null,
        pcs: null,
        description: '',
        primariesXYZ: null,
        reason: bytes && bytes.length ? 'truncated-icc' : 'no-icc'
      };
    }
    const sig = readAscii(bytes, 36, 4);
    if (sig !== 'acsp') {
      return {
        valid: false,
        recognizedSpace: 'unknown',
        supported: false,
        colorSpace: null,
        pcs: null,
        description: '',
        primariesXYZ: null,
        reason: 'invalid-icc-signature'
      };
    }
    const colorSpace = readAscii(bytes, 16, 4).trim();
    const pcs = readAscii(bytes, 20, 4).trim();
    const tagCount = readU32BE(bytes, 128);
    let description = '';
    const primariesXYZ = {};
    let wtptXYZ = null;
    let hasChad = false;
    const trcSeen = { r: false, g: false, b: false };
    const tags = [];
    const maxTags = Math.min(tagCount, Math.floor((bytes.length - 132) / 12));
    for (let i = 0; i < maxTags; i += 1) {
      const at = 132 + i * 12;
      const tagSig = readAscii(bytes, at, 4);
      const tagOff = readU32BE(bytes, at + 4);
      const tagSize = readU32BE(bytes, at + 8);
      if (tagOff + tagSize > bytes.length) continue;
      tags.push(tagSig);
      if (tagSig === 'desc' && !description) {
        description = readDescTag(bytes, tagOff, tagSize);
      } else if ((tagSig === 'rXYZ' || tagSig === 'gXYZ' || tagSig === 'bXYZ') && tagSize >= 20) {
        if (readAscii(bytes, tagOff, 4) === 'XYZ ') {
          primariesXYZ[tagSig[0]] = [
            readS15Fixed16(bytes, tagOff + 8),
            readS15Fixed16(bytes, tagOff + 12),
            readS15Fixed16(bytes, tagOff + 16)
          ];
        }
      } else if (tagSig === 'wtpt' && tagSize >= 20) {
        if (readAscii(bytes, tagOff, 4) === 'XYZ ') {
          wtptXYZ = [
            readS15Fixed16(bytes, tagOff + 8),
            readS15Fixed16(bytes, tagOff + 12),
            readS15Fixed16(bytes, tagOff + 16)
          ];
        }
      } else if (tagSig === 'rTRC' || tagSig === 'gTRC' || tagSig === 'bTRC') {
        const trcSig = readAscii(bytes, tagOff, 4);
        if ((trcSig === 'curv' || trcSig === 'para') && tagSize >= 12) {
          trcSeen[tagSig[0]] = true;
        }
      } else if (tagSig === 'chad' && tagSize >= 44) {
        hasChad = readAscii(bytes, tagOff, 4) === 'sf32';
      }
    }

    const hasXYZ = Boolean(primariesXYZ.r && primariesXYZ.g && primariesXYZ.b);
    const hasWtpt = Boolean(wtptXYZ);
    const hasTRC = Boolean(trcSeen.r && trcSeen.g && trcSeen.b);
    const isMatrixTRC = colorSpace === 'RGB' && hasXYZ && hasWtpt && hasTRC;
    let recognizedSpace = 'unknown';
    let supported = false;
    let reason = 'unsupported-icc-profile';

    if (isMatrixTRC) {
      if (matchXYZPrimaries(primariesXYZ, ICC_P3_XYZ, 0.025)) {
        recognizedSpace = COLOR_SPACES.DISPLAY_P3;
        supported = true;
        reason = 'matched-display-p3';
      } else if (matchXYZPrimaries(primariesXYZ, ICC_SRGB_XYZ, 0.025)) {
        recognizedSpace = COLOR_SPACES.SRGB;
        supported = true;
        reason = 'matched-srgb';
      }
    } else if (colorSpace === 'RGB') {
      reason = 'incomplete-matrix-trc-icc';
    }

    return {
      valid: true,
      recognizedSpace,
      supported,
      colorSpace,
      pcs,
      description,
      primariesXYZ: hasXYZ ? primariesXYZ : null,
      wtptXYZ,
      hasWtpt,
      hasTRC,
      hasChad,
      tags,
      reason
    };
  }

  /**
   * Извлекает ICC-профиль из JPEG APP2 (0xFFE2 'ICC_PROFILE\0') без сторонних библиотек.
   */
  function extractJpegICC(bytes) {
    if (!bytes || bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
    const chunks = [];
    let totalCount = 0;
    let offset = 2;
    while (offset + 4 <= bytes.length) {
      if (bytes[offset] !== 0xff) break;
      const marker = bytes[offset + 1];
      offset += 2;
      if (marker === 0xd9 || marker === 0xda) break; // EOI / SOS
      if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
      if (offset + 2 > bytes.length) break;
      const segLen = (bytes[offset] << 8) | bytes[offset + 1];
      if (segLen < 2 || offset + segLen > bytes.length) break;
      if (marker === 0xe2 && segLen >= 16) {
        const bodyStart = offset + 2;
        if (readAscii(bytes, bodyStart, 12) === 'ICC_PROFILE') {
          const seq = bytes[bodyStart + 12];
          const count = bytes[bodyStart + 13];
          if (seq >= 1 && count >= seq) {
            totalCount = count;
            chunks[seq - 1] = bytes.subarray(bodyStart + 14, offset + segLen);
          }
        }
      }
      offset += segLen;
    }
    if (!totalCount) return null;
    let totalBytes = 0;
    for (let i = 0; i < totalCount; i += 1) {
      if (!chunks[i]) return null;
      totalBytes += chunks[i].length;
    }
    const out = new Uint8Array(totalBytes);
    let pos = 0;
    for (let i = 0; i < totalCount; i += 1) {
      out.set(chunks[i], pos);
      pos += chunks[i].length;
    }
    return out;
  }

  /* ── Gamut Mapping и конвертер пространств для RGBA-буферов ───────────── */

  /**
   * Мягкое отображение out-of-gamut линейных RGB в [0, 1] с сохранением яркости ('luma-preserve')
   * или простым клиппингом ('clip').
   */
  function gamutMapLinearSRGB(r, g, b, mode, out) {
    if (r >= 0 && r <= 1 && g >= 0 && g <= 1 && b >= 0 && b <= 1) {
      if (out) { out[0] = r; out[1] = g; out[2] = b; return out; }
      return [r, g, b];
    }
    if (mode === 'clip') {
      const cr = clamp01(r), cg = clamp01(g), cb = clamp01(b);
      if (out) { out[0] = cr; out[1] = cg; out[2] = cb; return out; }
      return [cr, cg, cb];
    }
    const L = clamp01(linearLuminanceSRGB(r, g, b));
    let scale = 1;
    for (const c of [r, g, b]) {
      if (c < 0 && L > 1e-6) {
        scale = Math.min(scale, L / (L - c));
      } else if (c > 1 && L < 1 - 1e-6) {
        scale = Math.min(scale, (1 - L) / (c - L));
      }
    }
    scale = clamp01(scale);
    const mr = clamp01(L + (r - L) * scale);
    const mg = clamp01(L + (g - L) * scale);
    const mb = clamp01(L + (b - L) * scale);
    if (out) { out[0] = mr; out[1] = mg; out[2] = mb; return out; }
    return [mr, mg, mb];
  }

  /**
   * Универсальный чистый конвертер RGBA-буфера между поддерживаемыми пространствами.
   * Поддерживает Uint8ClampedArray/Uint8Array, Uint16Array и Float32Array.
   * Alpha сохраняется линейно без прохождения через transfer function или gamut mapping.
   */
  function convertRgbaBuffer(input, fromSpace, toSpace, options) {
    assertRgbaBuffer(input, 'convertRgbaBuffer');
    const opts = options || {};
    const fromInfo = COLOR_SPACE_INFO[fromSpace];
    const toInfo = COLOR_SPACE_INFO[toSpace];
    if (!fromInfo) throw ColorCoreError(`convertRgbaBuffer: неизвестное исходное пространство "${fromSpace}"`);
    if (!toInfo) throw ColorCoreError(`convertRgbaBuffer: неизвестное целевое пространство "${toSpace}"`);

    const isF32In = input instanceof Float32Array;
    const isU16In = input instanceof Uint16Array;
    const outFormat = opts.outFormat || (opts.out instanceof Float32Array ? 'f32' : opts.out instanceof Uint16Array ? 'u16' : (opts.out ? 'u8' : (isF32In ? 'f32' : isU16In ? 'u16' : 'u8')));
    const dst = outFormat === 'f32'
      ? resolveFloat32Out(input.length, opts.out, 'convertRgbaBuffer')
      : (outFormat === 'u16'
        ? resolveU16Out(input.length, opts.out, 'convertRgbaBuffer')
        : resolveU8Out(input.length, opts.out, 'convertRgbaBuffer'));

    if (fromSpace === toSpace && ((isF32In && outFormat === 'f32') || (isU16In && outFormat === 'u16') || (!isF32In && !isU16In && outFormat === 'u8'))) {
      dst.set(input);
      return dst;
    }

    const lut8 = (!isF32In && !isU16In && !fromInfo.linear) ? getSrgbU8ToLinearLut() : null;
    const lut16 = (isU16In && !fromInfo.linear) ? getSrgbU16ToLinearLut() : null;
    const invIn = isU16In ? 1 / 65535 : (isF32In ? 1 : 1 / 255);
    const samePrimaries = fromInfo.primaries === toInfo.primaries;
    const mat = samePrimaries ? null : (fromInfo.primaries === 'srgb' ? MAT_SRGB_TO_P3 : MAT_P3_TO_SRGB);
    const gamutMode = opts.gamutMap === undefined ? 'luma-preserve' : opts.gamutMap;
    const needGamut = !samePrimaries && fromInfo.primaries === 'display-p3' && gamutMode !== 'none' && outFormat !== 'f32';
    const tmp = [0, 0, 0];

    for (let i = 0; i < input.length; i += 4) {
      let r, g, b;
      if (fromInfo.linear) {
        r = input[i] * invIn;
        g = input[i + 1] * invIn;
        b = input[i + 2] * invIn;
      } else if (lut8) {
        r = lut8[input[i] & 0xff];
        g = lut8[input[i + 1] & 0xff];
        b = lut8[input[i + 2] & 0xff];
      } else if (lut16) {
        r = lut16[input[i] & 0xffff];
        g = lut16[input[i + 1] & 0xffff];
        b = lut16[input[i + 2] & 0xffff];
      } else {
        r = srgbToLinear(input[i]);
        g = srgbToLinear(input[i + 1]);
        b = srgbToLinear(input[i + 2]);
      }

      if (mat) {
        const nr = mat[0] * r + mat[1] * g + mat[2] * b;
        const ng = mat[3] * r + mat[4] * g + mat[5] * b;
        const nb = mat[6] * r + mat[7] * g + mat[8] * b;
        r = nr; g = ng; b = nb;
      }

      if (needGamut) {
        gamutMapLinearSRGB(r, g, b, gamutMode, tmp);
        r = tmp[0]; g = tmp[1]; b = tmp[2];
      }

      if (!toInfo.linear) {
        r = linearToSrgb(r);
        g = linearToSrgb(g);
        b = linearToSrgb(b);
      }

      const a = isF32In ? input[i + 3] : input[i + 3] * invIn;
      if (outFormat === 'f32') {
        dst[i] = r;
        dst[i + 1] = g;
        dst[i + 2] = b;
        dst[i + 3] = a;
      } else if (outFormat === 'u16') {
        dst[i] = quantizeToU16(r);
        dst[i + 1] = quantizeToU16(g);
        dst[i + 2] = quantizeToU16(b);
        dst[i + 3] = quantizeToU16(a);
      } else {
        dst[i] = quantizeToU8(r);
        dst[i + 1] = quantizeToU8(g);
        dst[i + 2] = quantizeToU8(b);
        dst[i + 3] = quantizeToU8(a);
      }
    }
    return dst;
  }

  function createColorState(options) {
    const opts = options || {};
    const validIO = (s) => s === COLOR_SPACES.DISPLAY_P3 ? COLOR_SPACES.DISPLAY_P3 : COLOR_SPACES.SRGB;
    const validPolicy = (p) => (
      p === 'linear-compositing' || p === 'high-precision' || p === 'linear-high-precision'
        ? p
        : 'legacy-srgb'
    );
    return {
      sourceSpace: validIO(opts.sourceSpace),
      workingSpace: validIO(opts.workingSpace),
      displaySpace: validIO(opts.displaySpace),
      outputSpace: validIO(opts.outputSpace),
      policy: validPolicy(opts.policy),
      iccStatus: opts.iccStatus || 'none', // 'none' | 'srgb' | 'display-p3' | 'unsupported'
      iccDescription: opts.iccDescription || '',
      iccBytes: opts.iccBytes || null
    };
  }

  const api = Object.freeze({
    __initialized: true,
    version: '1.0.0',
    ColorCoreError,
    COLOR_SPACES,
    FORMATS,
    ALPHA_MODES,
    TRANSFER_FUNCTIONS,
    COLOR_SPACE_INFO,
    FORMAT_INFO,
    MATRICES: Object.freeze({
      SRGB_TO_P3: MAT_SRGB_TO_P3,
      P3_TO_SRGB: MAT_P3_TO_SRGB
    }),
    LUMINANCE_COEFFS: Object.freeze({
      SRGB: Object.freeze([LUMA_SRGB_R, LUMA_SRGB_G, LUMA_SRGB_B]),
      P3: Object.freeze([LUMA_P3_R, LUMA_P3_G, LUMA_P3_B])
    }),
    srgbToLinear,
    linearToSrgb,
    getSrgbU8ToLinearLut,
    getSrgbU16ToLinearLut,
    clamp01,
    clampBuffer01,
    quantizeToU8,
    quantizeToU16,
    normalizeU8,
    normalizeU16,
    srgbU8ToLinearFloat32,
    linearFloat32ToSrgbU8,
    srgbU16ToLinearFloat32,
    linearFloat32ToSrgbU16,
    srgbFloat32ToLinearFloat32,
    linearFloat32ToSrgbFloat32,
    u8ToFloat32,
    float32ToU8,
    u16ToFloat32,
    float32ToU16,
    linearLuminanceSRGB,
    linearLuminanceP3,
    encodedSRGBLuminance,
    encodedP3Luminance,
    linearSRGBToLinearP3,
    linearP3ToLinearSRGB,
    linearSRGBBufferToLinearP3,
    linearP3BufferToLinearSRGB,
    createBufferDescriptor,
    describeBuffer,
    inspectICC,
    extractJpegICC,
    gamutMapLinearSRGB,
    convertRgbaBuffer,
    createColorState
  });

  if (root) {
    root.DSA_COLOR = api;
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof self !== 'undefined' ? self : this);
