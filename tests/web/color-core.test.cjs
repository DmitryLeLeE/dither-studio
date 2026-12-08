/* Математические тесты для docs/app/color-core.js (DSA_COLOR). */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function loadColorCoreInVm(sandbox) {
  const ctx = sandbox || { self: {} };
  if (!ctx.self) ctx.self = ctx;
  vm.createContext(ctx);
  const source = fs.readFileSync(path.join(__dirname, '..', '..', 'docs', 'app', 'color-core.js'), 'utf8');
  vm.runInContext(source, ctx);
  return ctx.self.DSA_COLOR;
}

const COLOR = require(path.join(__dirname, '..', '..', 'docs', 'app', 'color-core.js'));

// Явно заданные численные допуски (определены до запуска тестов)
const TOL_F64_ROUNDTRIP = 1e-13;
const TOL_F64_REF = 1e-12;
const TOL_F32_LUT = 1e-7;     // точность IEEE-754 float32 (~2^-24 ≈ 5.96e-8)
const TOL_F32_MATRIX = 1e-6;  // накопление в float32 при матричном умножении

function refSrgbToLinear(v) {
  if (!Number.isFinite(v)) return v;
  if (v === 0) return 0;
  const sign = v < 0 ? -1 : 1;
  const a = Math.abs(v);
  return a <= 0.04045 ? v / 12.92 : sign * Math.pow((a + 0.055) / 1.055, 2.4);
}

function refLinearToSrgb(v) {
  if (!Number.isFinite(v)) return v;
  if (v === 0) return 0;
  const sign = v < 0 ? -1 : 1;
  const a = Math.abs(v);
  return a <= 0.0031308 ? v * 12.92 : sign * (1.055 * Math.pow(a, 1 / 2.4) - 0.055);
}

test('module registration, freeze and re-initialization guard', () => {
  assert.ok(COLOR);
  assert.equal(COLOR.__initialized, true);
  assert.equal(Object.isFrozen(COLOR), true);

  const sandbox = { self: {} };
  const first = loadColorCoreInVm(sandbox);
  const second = loadColorCoreInVm(sandbox);
  assert.equal(first, second);
});

test('no conflict when loaded alongside algorithms.js', () => {
  const sandbox = { self: {} };
  vm.createContext(sandbox);
  const colorSrc = fs.readFileSync(path.join(__dirname, '..', '..', 'docs', 'app', 'color-core.js'), 'utf8');
  const algSrc = fs.readFileSync(path.join(__dirname, '..', '..', 'docs', 'app', 'algorithms.js'), 'utf8');
  vm.runInContext(colorSrc, sandbox);
  vm.runInContext(algSrc, sandbox);
  assert.ok(sandbox.self.DSA_COLOR);
  assert.ok(sandbox.self.DSA);
});

test('sRGB transfer functions: boundaries, reference points, transition, round-trip and out-of-range', () => {
  assert.equal(COLOR.srgbToLinear(0), 0);
  assert.equal(COLOR.linearToSrgb(0), 0);
  assert.equal(COLOR.srgbToLinear(1), 1);
  assert.equal(COLOR.linearToSrgb(1), 1);

  // Точка перехода
  const tSrgb = 0.04045;
  const tLin = COLOR.srgbToLinear(tSrgb);
  assert.ok(Math.abs(tLin - 0.04045 / 12.92) <= TOL_F64_REF);
  // Непрерывность в точке перехода (~2.7e-6 расхождение стандартной IEC-формулы)
  const above = Math.pow((0.0404500001 + 0.055) / 1.055, 2.4);
  assert.ok(Math.abs(tLin - above) < 1e-5);

  // Контрольные точки (кроме самой точки перехода, где стандартные пороги 0.04045 и 0.0031308 имеют ~6.3e-8 разрыв)
  const samples = [-1.5, -0.5, -0.02, 0, 0.01, 0.1, 0.25, 0.5, 0.75, 1, 1.5, 3.0];
  for (const x of samples) {
    const lin = COLOR.srgbToLinear(x);
    assert.ok(Math.abs(lin - refSrgbToLinear(x)) <= TOL_F64_REF, `srgbToLinear(${x})`);
    const back = COLOR.linearToSrgb(lin);
    assert.ok(Math.abs(back - x) <= TOL_F64_ROUNDTRIP, `round-trip(${x})`);
  }
  assert.ok(Math.abs(COLOR.linearToSrgb(tLin) - tSrgb) < 1e-6, 'round-trip(0.04045)');

  // Отсутствие авто-clamp для значений вне [0, 1]
  assert.ok(COLOR.srgbToLinear(-0.5) < 0);
  assert.ok(COLOR.srgbToLinear(1.5) > 1);
  assert.ok(COLOR.linearToSrgb(-0.2) < 0);
  assert.ok(COLOR.linearToSrgb(2.0) > 1);
});

test('LUT: lazy reuse, exact 8-bit match, full 16-bit accuracy check', () => {
  const lut8a = COLOR.getSrgbU8ToLinearLut();
  const lut8b = COLOR.getSrgbU8ToLinearLut();
  assert.equal(lut8a, lut8b);
  assert.equal(lut8a.length, 256);
  assert.equal(lut8a.byteLength, 1024);

  let maxErr8 = 0;
  for (let i = 0; i < 256; i += 1) {
    const ref64 = refSrgbToLinear(i / 255);
    assert.equal(lut8a[i], Math.fround(ref64));
    const err = Math.abs(lut8a[i] - ref64);
    if (err > maxErr8) maxErr8 = err;
  }
  assert.ok(maxErr8 <= TOL_F32_LUT, `maxErr8=${maxErr8}`);

  const lut16a = COLOR.getSrgbU16ToLinearLut();
  const lut16b = COLOR.getSrgbU16ToLinearLut();
  assert.equal(lut16a, lut16b);
  assert.equal(lut16a.length, 65536);
  assert.equal(lut16a.byteLength, 262144);

  let maxErr16 = 0;
  for (let i = 0; i < 65536; i += 1) {
    const ref64 = refSrgbToLinear(i / 65535);
    assert.equal(lut16a[i], Math.fround(ref64));
    const err = Math.abs(lut16a[i] - ref64);
    if (err > maxErr16) maxErr16 = err;
  }
  assert.ok(maxErr16 <= TOL_F32_LUT, `maxErr16=${maxErr16}`);
});

test('buffer conversions: Uint8, Uint16, Float32, alpha linearity, immutability, reuse, edge cases', () => {
  // 8-bit full round-trip: все 256 значений
  const srcU8 = new Uint8ClampedArray(256 * 4);
  for (let i = 0; i < 256; i += 1) {
    srcU8[i * 4] = i;
    srcU8[i * 4 + 1] = 255 - i;
    srcU8[i * 4 + 2] = (i * 7) & 0xff;
    srcU8[i * 4 + 3] = i;
  }
  const srcU8Snapshot = new Uint8ClampedArray(srcU8);
  const f32FromU8 = COLOR.srgbU8ToLinearFloat32(srcU8);
  assert.deepEqual(srcU8, srcU8Snapshot, 'input Uint8ClampedArray must not be mutated');

  // Alpha должна быть строго линейной (без gamma), RGB — через sRGB transfer
  assert.ok(Math.abs(f32FromU8[128 * 4 + 3] - 128 / 255) <= TOL_F32_LUT);
  assert.ok(Math.abs(f32FromU8[128 * 4] - refSrgbToLinear(128 / 255)) <= TOL_F32_LUT);

  const backU8 = COLOR.linearFloat32ToSrgbU8(f32FromU8);
  assert.deepEqual(backU8, srcU8, 'u8 -> linear f32 -> u8 round-trip must have zero error');

  // Поддержка обычного Uint8Array и переиспользования out
  const plainU8 = new Uint8Array([0, 128, 255, 64]);
  const reusedF32 = new Float32Array(4);
  const resF32 = COLOR.srgbU8ToLinearFloat32(plainU8, reusedF32);
  assert.equal(resF32, reusedF32);
  const reusedU8 = new Uint8Array(4);
  const resU8 = COLOR.linearFloat32ToSrgbU8(resF32, reusedU8);
  assert.equal(resU8, reusedU8);
  assert.deepEqual(resU8, plainU8);

  // 16-bit full round-trip: все 65536 значений (4-канальные блоки по 16384 пикселей? Проверим все 65536)
  const srcU16 = new Uint16Array(65536 * 4);
  for (let i = 0; i < 65536; i += 1) {
    srcU16[i * 4] = i;
    srcU16[i * 4 + 1] = 65535 - i;
    srcU16[i * 4 + 2] = (i * 13) & 0xffff;
    srcU16[i * 4 + 3] = i;
  }
  const f32FromU16 = COLOR.srgbU16ToLinearFloat32(srcU16);
  const backU16 = COLOR.linearFloat32ToSrgbU16(f32FromU16);
  assert.deepEqual(backU16, srcU16, 'u16 -> linear f32 -> u16 round-trip must have zero error');

  // Float32 <-> Float32 без clamp
  const hdr = new Float32Array([-0.25, 0.5, 2.5, 0.75]);
  const hdrLin = COLOR.srgbFloat32ToLinearFloat32(hdr);
  assert.ok(hdrLin[0] < 0);
  assert.ok(hdrLin[2] > 1);
  assert.equal(hdrLin[3], 0.75);
  const hdrBack = COLOR.linearFloat32ToSrgbFloat32(hdrLin);
  for (let i = 0; i < 4; i += 1) {
    assert.ok(Math.abs(hdrBack[i] - hdr[i]) <= TOL_F32_MATRIX);
  }

  // Прямые линейные нормализации/квантизации
  const linU8 = COLOR.float32ToU8(new Float32Array([0, 0.5, 1]));
  assert.deepEqual(linU8, new Uint8ClampedArray([0, 128, 255]));
  const linU16 = COLOR.float32ToU16(new Float32Array([0, 0.5, 1]));
  assert.deepEqual(linU16, new Uint16Array([0, 32768, 65535]));

  // Пустые массивы и некорректная длина RGBA
  assert.equal(COLOR.srgbU8ToLinearFloat32(new Uint8ClampedArray(0)).length, 0);
  assert.equal(COLOR.linearFloat32ToSrgbU16(new Float32Array(0)).length, 0);
  assert.throws(() => COLOR.srgbU8ToLinearFloat32(new Uint8ClampedArray(3)), /кратна 4/);
  assert.throws(() => COLOR.linearFloat32ToSrgbU8(new Float32Array(5)), /кратна 4/);
  assert.throws(() => COLOR.srgbU16ToLinearFloat32(new Uint16Array(2)), /кратна 4/);
});

test('linear and encoded luminance for sRGB and Display P3', () => {
  assert.equal(COLOR.linearLuminanceSRGB(0, 0, 0), 0);
  assert.equal(COLOR.linearLuminanceSRGB(1, 1, 1), 1);
  assert.equal(COLOR.linearLuminanceP3(0, 0, 0), 0);
  assert.ok(Math.abs(COLOR.linearLuminanceP3(1, 1, 1) - 1) <= TOL_F64_REF);

  assert.equal(COLOR.linearLuminanceSRGB(1, 0, 0), 0.2126);
  assert.equal(COLOR.linearLuminanceSRGB(0, 1, 0), 0.7152);
  assert.equal(COLOR.linearLuminanceSRGB(0, 0, 1), 0.0722);

  assert.ok(Math.abs(COLOR.linearLuminanceP3(1, 0, 0) - 0.2289745640697488) <= TOL_F64_REF);
  assert.ok(Math.abs(COLOR.linearLuminanceP3(0, 1, 0) - 0.6917385218365064) <= TOL_F64_REF);
  assert.ok(Math.abs(COLOR.linearLuminanceP3(0, 0, 1) - 0.079286914093745) <= TOL_F64_REF);

  // Encoded helpers
  const encMix = COLOR.encodedSRGBLuminance(0.5, 0.25, 0.75);
  const refMix =
    0.2126 * refSrgbToLinear(0.5) +
    0.7152 * refSrgbToLinear(0.25) +
    0.0722 * refSrgbToLinear(0.75);
  assert.ok(Math.abs(encMix - refMix) <= TOL_F64_REF);
  assert.ok(encMix < 0.2126 * 0.5 + 0.7152 * 0.25 + 0.0722 * 0.75);

  const encP3 = COLOR.encodedP3Luminance(0.8, 0.4, 0.2);
  const refP3 =
    0.2289745640697488 * refSrgbToLinear(0.8) +
    0.6917385218365064 * refSrgbToLinear(0.4) +
    0.079286914093745 * refSrgbToLinear(0.2);
  assert.ok(Math.abs(encP3 - refP3) <= TOL_F64_REF);
});

test('color space conversions: sRGB <-> Display P3 round-trip and out-of-gamut preservation', () => {
  assert.deepEqual(COLOR.linearSRGBToLinearP3(0, 0, 0), [0, 0, 0]);
  assert.deepEqual(COLOR.linearP3ToLinearSRGB(0, 0, 0), [0, 0, 0]);

  const wP3 = COLOR.linearSRGBToLinearP3(1, 1, 1);
  assert.ok(Math.abs(wP3[0] - 1) <= TOL_F64_REF);
  assert.ok(Math.abs(wP3[1] - 1) <= TOL_F64_REF);
  assert.ok(Math.abs(wP3[2] - 1) <= TOL_F64_REF);

  // P3 Red (1,0,0) выходит за пределы sRGB gamut (должны сохраниться отрицательные G,B и R > 1)
  const p3RedInSrgb = COLOR.linearP3ToLinearSRGB(1, 0, 0);
  assert.ok(p3RedInSrgb[0] > 1.2);
  assert.ok(p3RedInSrgb[1] < 0);
  assert.ok(p3RedInSrgb[2] < 0);

  // Round-trip P3 -> sRGB -> P3 без clipping
  const p3Samples = [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
    [0.2, 0.85, 0.4],
    [1.4, -0.1, 0.6]
  ];
  for (const [r, g, b] of p3Samples) {
    const s = COLOR.linearP3ToLinearSRGB(r, g, b);
    const back = COLOR.linearSRGBToLinearP3(s[0], s[1], s[2]);
    assert.ok(Math.abs(back[0] - r) <= TOL_F64_ROUNDTRIP);
    assert.ok(Math.abs(back[1] - g) <= TOL_F64_ROUNDTRIP);
    assert.ok(Math.abs(back[2] - b) <= TOL_F64_ROUNDTRIP);
  }

  // Буферный round-trip Float32 с сохранением alpha и out-of-gamut
  const p3Buf = new Float32Array([1, 0, 0, 0.4, 0, 1, 0, 0.9]);
  const srgbBuf = COLOR.linearP3BufferToLinearSRGB(p3Buf);
  assert.ok(srgbBuf[0] > 1 && srgbBuf[1] < 0);
  assert.equal(srgbBuf[3], p3Buf[3]);
  const backBuf = COLOR.linearSRGBBufferToLinearP3(srgbBuf);
  for (let i = 0; i < p3Buf.length; i += 1) {
    assert.ok(Math.abs(backBuf[i] - p3Buf[i]) <= TOL_F32_MATRIX);
  }
});

test('numerical stability and explicit clamping/quantization/metadata', () => {
  assert.equal(Number.isNaN(COLOR.srgbToLinear(NaN)), true);
  assert.equal(Number.isNaN(COLOR.linearToSrgb(NaN)), true);
  assert.equal(COLOR.srgbToLinear(Infinity), Infinity);
  assert.equal(COLOR.srgbToLinear(-Infinity), -Infinity);
  assert.equal(COLOR.linearToSrgb(Infinity), Infinity);
  assert.equal(COLOR.linearToSrgb(-Infinity), -Infinity);

  // Очень малые числа
  assert.ok(Math.abs(COLOR.srgbToLinear(1e-12) - 1e-12 / 12.92) <= 1e-24);
  assert.ok(Math.abs(COLOR.srgbToLinear(-1e-12) - -1e-12 / 12.92) <= 1e-24);

  // Explicit clamp & quantize
  assert.equal(COLOR.clamp01(NaN), 0);
  assert.equal(COLOR.clamp01(-Infinity), 0);
  assert.equal(COLOR.clamp01(Infinity), 1);
  assert.equal(COLOR.clamp01(-0.5), 0);
  assert.equal(COLOR.clamp01(1.5), 1);
  assert.equal(COLOR.quantizeToU8(NaN), 0);
  assert.equal(COLOR.quantizeToU8(2.0), 255);
  assert.equal(COLOR.quantizeToU16(-1.0), 0);
  assert.equal(COLOR.quantizeToU16(2.0), 65535);

  const clamped = COLOR.clampBuffer01(new Float32Array([NaN, -1, 0.5, 2, Infinity, -Infinity]));
  assert.deepEqual(clamped, new Float32Array([0, 0, 0.5, 1, 1, 0]));

  // Дескрипторы
  const desc = COLOR.describeBuffer(new Float32Array(16));
  assert.equal(desc.format, 'f32');
  assert.equal(desc.colorSpace, 'linear-srgb');
  assert.equal(desc.linear, true);
  assert.equal(desc.alphaMode, 'straight');
  assert.equal(desc.channels, 4);

  const p3Desc = COLOR.createBufferDescriptor({
    format: COLOR.FORMATS.U16,
    colorSpace: COLOR.COLOR_SPACES.DISPLAY_P3,
    width: 1920,
    height: 1080
  });
  assert.equal(p3Desc.transfer, 'srgb');
  assert.equal(p3Desc.primaries, 'display-p3');
  assert.equal(p3Desc.linear, false);
});
