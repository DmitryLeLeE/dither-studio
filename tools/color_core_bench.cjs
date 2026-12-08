/* Benchmark для docs/app/color-core.js (1080p и 4K). Не запускается автоматически. */
const { performance } = require('node:perf_hooks');
const COLOR = require('../docs/app/color-core.js');

function measure(name, iterations, fn) {
  // Прогрев JIT
  fn();
  const memBefore = process.memoryUsage().heapUsed;
  const t0 = performance.now();
  for (let i = 0; i < iterations; i += 1) {
    fn();
  }
  const dt = (performance.now() - t0) / iterations;
  const memAfter = process.memoryUsage().heapUsed;
  return {
    name,
    ms: Number(dt.toFixed(2)),
    heapDeltaKB: Math.round((memAfter - memBefore) / 1024)
  };
}

function runForResolution(label, width, height) {
  const pixels = width * height;
  const len = pixels * 4;

  const u8In = new Uint8ClampedArray(len);
  const u16In = new Uint16Array(len);
  for (let i = 0; i < len; i += 1) {
    u8In[i] = i & 0xff;
    u16In[i] = (i * 257) & 0xffff;
  }

  const f32Work = new Float32Array(len);
  const u8Out = new Uint8ClampedArray(len);
  const u16Out = new Uint16Array(len);

  // Прогреваем ленивые LUT заранее, чтобы замерить чистую скорость конвертации
  const lut8 = COLOR.getSrgbU8ToLinearLut();
  const lut16 = COLOR.getSrgbU16ToLinearLut();

  const scalarPass = measure(`${label} scalar srgbToLinear (RGB)`, 3, () => {
    for (let i = 0; i < len; i += 4) {
      f32Work[i] = COLOR.srgbToLinear(u8In[i] / 255);
      f32Work[i + 1] = COLOR.srgbToLinear(u8In[i + 1] / 255);
      f32Work[i + 2] = COLOR.srgbToLinear(u8In[i + 2] / 255);
      f32Work[i + 3] = u8In[i + 3] / 255;
    }
  });

  const lutU8Pass = measure(`${label} LUT u8 -> f32 (reuse out)`, 5, () => {
    COLOR.srgbU8ToLinearFloat32(u8In, f32Work);
  });

  const lutU16Pass = measure(`${label} LUT u16 -> f32 (reuse out)`, 5, () => {
    COLOR.srgbU16ToLinearFloat32(u16In, f32Work);
  });

  const f32ToU8Pass = measure(`${label} f32 -> sRGB u8 (reuse out)`, 3, () => {
    COLOR.linearFloat32ToSrgbU8(f32Work, u8Out);
  });

  const f32ToU16Pass = measure(`${label} f32 -> sRGB u16 (reuse out)`, 3, () => {
    COLOR.linearFloat32ToSrgbU16(f32Work, u16Out);
  });

  // Максимальная погрешность LUT относительно скаляра Float64
  let maxErr8 = 0;
  for (let i = 0; i < 256; i += 1) {
    const e = Math.abs(lut8[i] - COLOR.srgbToLinear(i / 255));
    if (e > maxErr8) maxErr8 = e;
  }
  let maxErr16 = 0;
  for (let i = 0; i < 65536; i += 1) {
    const e = Math.abs(lut16[i] - COLOR.srgbToLinear(i / 65535));
    if (e > maxErr16) maxErr16 = e;
  }

  console.log(`\n=== ${label} (${width}x${height}, ${pixels} px) ===`);
  console.log(`LUT sizes: 8-bit=${lut8.byteLength} B, 16-bit=${lut16.byteLength} B`);
  console.log(`Max error vs Float64: 8-bit=${maxErr8.toExponential(3)}, 16-bit=${maxErr16.toExponential(3)}`);
  console.table([scalarPass, lutU8Pass, lutU16Pass, f32ToU8Pass, f32ToU16Pass]);
}

runForResolution('1080p', 1920, 1080);
runForResolution('4K', 3840, 2160);
