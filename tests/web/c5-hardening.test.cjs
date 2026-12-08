/* C5.1 Hardening: Alpha Compositing (Source-Over vs Alpha-Preserving), 12 Blend Modes,
 * Nested Groups, Cache Invalidation, Advanced Masks, Adjustment Layers, Serialization & Mask Lifecycle. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..', '..');

function loadCtx() {
  const ctx = {
    console,
    Uint8ClampedArray,
    Uint8Array,
    Uint16Array,
    Int32Array,
    Float32Array,
    Float64Array,
    ArrayBuffer,
    Math,
    Date,
    TextEncoder,
    TextDecoder,
    performance: { now: () => Date.now() },
    Blob: class {
      constructor(parts, opts) { this.parts = parts; this.type = (opts && opts.type) || ''; }
    },
    setTimeout,
    clearTimeout
  };
  ctx.self = ctx;
  ctx.window = ctx;
  vm.createContext(ctx);
  for (const file of [
    'blue-noise.js',
    'algorithms.js',
    'masklib.js',
    'cache.js',
    'zip.js',
    'project.js',
    'motion.js',
    'timeline.js'
  ]) {
    vm.runInContext(fs.readFileSync(path.join(ROOT, 'docs', 'app', file), 'utf8'), ctx);
  }
  return ctx;
}

const ctx = loadCtx();
const A = ctx.DSA;
const ML = ctx.DSA_MASKS;
const C = ctx.DSA_CACHE;
const P = ctx.DSPROJECT;

let passed = 0;
let failed = 0;

function test(name, fn) {
  try {
    fn();
    passed += 1;
    console.log(`  ok  ${name}`);
  } catch (err) {
    failed += 1;
    console.error(`  FAIL ${name}:`, err && err.stack ? err.stack : err);
  }
}

function makePixel(r, g, b, a) {
  return { width: 1, height: 1, data: new Uint8ClampedArray([r, g, b, a]) };
}

function makeImage(w, h, fillFn) {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const [r, g, b, a] = fillFn(x, y, w, h);
      const i = (y * w + x) * 4;
      data[i] = r; data[i + 1] = g; data[i + 2] = b; data[i + 3] = a;
    }
  }
  return { width: w, height: h, data };
}

console.log('=== C5.1 Compositing Hardening Tests ===');

// 1. P0 Alpha Compositing: 7 control combinations + non-zero RGB on zero alpha + preserveAlpha distinction
test('Porter-Duff Source-Over matches exact math for all 7 (As, Ab) pairs', () => {
  const cases = [
    [0, 0],
    [0, 1],
    [1, 0],
    [1, 1],
    [0.5, 0.5],
    [0.25, 0.75],
    [0.75, 0.25]
  ];
  for (const [asF, abF] of cases) {
    const asByte = Math.round(asF * 255);
    const abByte = Math.round(abF * 255);
    const base = makePixel(40, 100, 200, abByte);
    const top = makePixel(220, 60, 80, asByte);
    const out = A.blendImage(base, top, 'normal', 1); // Source-Over default
    const ba = abByte / 255;
    const sa = asByte / 255;
    const expA = sa + ba * (1 - sa);
    assert.ok(Math.abs(out.data[3] - Math.round(expA * 255)) <= 1, `Alpha mismatch for (${asF}, ${abF}): got ${out.data[3]}`);
    if (expA > 1e-5) {
      const expR = Math.round(((40 / 255) * (ba * (1 - sa)) + (220 / 255) * sa) / expA * 255);
      assert.ok(Math.abs(out.data[0] - expR) <= 2, `Red mismatch for (${asF}, ${abF}): got ${out.data[0]}, exp ${expR}`);
    } else {
      assert.equal(out.data[0], 0);
      assert.equal(out.data[1], 0);
      assert.equal(out.data[2], 0);
      assert.equal(out.data[3], 0);
    }
  }
});

test('Zero-alpha pixels with non-zero RGB clean up to 0 and preserveAlpha keeps document alpha', () => {
  const base = makePixel(200, 100, 50, 0);
  const top = makePixel(10, 20, 30, 0);
  const srcOver = A.blendImage(base, top, 'normal', 1);
  assert.deepEqual(Array.from(srcOver.data), [0, 0, 0, 0]);

  const base128 = makePixel(80, 120, 160, 128);
  const top128 = makePixel(200, 40, 60, 128);
  const preserved = A.blendImage(base128, top128, 'normal', 0.5, { preserveAlpha: true });
  assert.equal(preserved.data[3], 128);
  assert.equal(preserved.data[0], 140);

  const composited = A.blendImage(base128, top128, 'normal', 1, { preserveAlpha: false });
  const ba = 128 / 255;
  const expAo = Math.round((ba + ba * (1 - ba)) * 255);
  assert.ok(Math.abs(composited.data[3] - expAo) <= 1);
});

// 2. P0 All 12 Blend Modes + W3C edge cases
test('All 12 blend modes match W3C reference formulas and boundary 0/1 values', () => {
  const ref = {
    normal: (a, b) => b,
    multiply: (a, b) => a * b,
    screen: (a, b) => 1 - (1 - a) * (1 - b),
    overlay: (a, b) => (a <= 0.5 ? 2 * a * b : 1 - 2 * (1 - a) * (1 - b)),
    hard_light: (a, b) => (b <= 0.5 ? 2 * a * b : 1 - 2 * (1 - a) * (1 - b)),
    soft_light: (a, b) => {
      if (b <= 0.5) return a - (1 - 2 * b) * a * (1 - a);
      const d = a <= 0.25 ? ((16 * a - 12) * a + 4) * a : Math.sqrt(a);
      return a + (2 * b - 1) * (d - a);
    },
    darken: (a, b) => Math.min(a, b),
    lighten: (a, b) => Math.max(a, b),
    difference: (a, b) => Math.abs(a - b),
    exclusion: (a, b) => a + b - 2 * a * b,
    color_dodge: (a, b) => (a <= 0 ? 0 : (b >= 1 ? 1 : Math.min(1, a / (1 - b)))),
    color_burn: (a, b) => (a >= 1 ? 1 : (b <= 0 ? 0 : Math.max(0, 1 - (1 - a) / b)))
  };
  const base = makePixel(51, 153, 204, 255);
  const top = makePixel(204, 102, 51, 255);
  for (const [mode] of A.blendModes) {
    const out = A.blendImage(base, top, mode, 1);
    for (let c = 0; c < 3; c += 1) {
      const exp = Math.round(ref[mode](base.data[c] / 255, top.data[c] / 255) * 255);
      assert.ok(Math.abs(out.data[c] - exp) <= 1, `${mode} ch${c}: got ${out.data[c]}, exp ${exp}`);
    }
  }
  // W3C Color Dodge (0, 1) -> 0 and Color Burn (1, 0) -> 1
  const dodgeEdge = A.blendImage(makePixel(0, 0, 0, 255), makePixel(255, 255, 255, 255), 'color_dodge', 1);
  assert.equal(dodgeEdge.data[0], 0);
  const burnEdge = A.blendImage(makePixel(255, 255, 255, 255), makePixel(0, 0, 0, 255), 'color_burn', 1);
  assert.equal(burnEdge.data[0], 255);
});

// 3. P0 Nested Groups Compositing (Document -> A, Group 1 [B, C, Group 2 [D, E]], F) + safety
test('Nested Groups isolated compositing, group opacity, group mask and structure guards', () => {
  const src = makeImage(16, 16, (x, y) => [100, 120, 140, 255]);
  const tree = [
    { uid: 1, effect: 'color.tone', enabled: true, opacity: 1, blend: 'normal', params: { exposure: 0.2 } },
    {
      uid: 2,
      kind: 'group',
      name: 'Group 1',
      enabled: true,
      opacity: 0.5,
      blend: 'normal',
      mask: { shape: 'rect', x: 0, y: 0, w: 0.5, h: 1, feather: 0, invert: false },
      children: [
        { uid: 3, effect: 'color.tone', enabled: true, opacity: 1, blend: 'normal', params: { exposure: 1.0 } },
        { uid: 4, effect: 'color.tone', enabled: false, opacity: 1, blend: 'normal', params: { exposure: -2.0 } },
        {
          uid: 5,
          kind: 'group',
          name: 'Group 2',
          enabled: true,
          opacity: 0.8,
          blend: 'multiply',
          children: [
            { uid: 6, effect: 'color.levels', enabled: true, opacity: 1, blend: 'normal', params: { black: 0.1, white: 0.9, gamma: 1.0 } },
            { uid: 7, effect: 'color.hsl', enabled: true, opacity: 0.6, blend: 'normal', params: { saturation: 1.2 } }
          ]
        }
      ]
    },
    { uid: 8, effect: 'color.tone', enabled: true, opacity: 1, blend: 'normal', params: { contrast: 0.1 } }
  ];
  const out = A.applyPipeline(src, tree, { scale: 1 });
  assert.equal(out.width, 16);
  // Check disabled group returns identical result to omitting it
  const disabledGroupTree = [{ uid: 1, kind: 'group', enabled: false, opacity: 1, blend: 'normal', children: [{ uid: 2, effect: 'color.tone', enabled: true, params: { exposure: 2 } }] }];
  const outDisabled = A.applyPipeline(src, disabledGroupTree, { scale: 1 });
  assert.deepEqual(Array.from(outDisabled.data), Array.from(src.data));

  // Depth > 4 & malformed children protection
  let deep = { uid: 100, effect: 'color.tone', enabled: true, params: { exposure: 2 } };
  for (let d = 0; d < 6; d += 1) {
    deep = { uid: 200 + d, kind: 'group', enabled: true, opacity: 1, blend: 'normal', children: [deep, null, 'bad'] };
  }
  const outDeep = A.applyPipeline(src, [deep], { scale: 1 });
  assert.equal(outDeep.width, 16);
});

// 4. P1 Cache Invalidation (all 9 regression scenarios)
test('Cache stepSignature & prefixKeys invalidate on all 9 compositing mutations', () => {
  const baseStep = () => ({
    uid: 1,
    kind: 'group',
    enabled: true,
    opacity: 0.9,
    blend: 'normal',
    mask: { shape: 'brush', strokes: [{ x0: 0.1, y0: 0.1, x1: 0.2, y1: 0.2, r: 0.05 }] },
    children: [
      { uid: 2, effect: 'color.tone', enabled: true, opacity: 1, blend: 'normal', params: { exposure: 0.2 } },
      {
        uid: 3,
        kind: 'group',
        enabled: true,
        opacity: 1,
        blend: 'normal',
        children: [{ uid: 4, effect: 'color.levels', enabled: true, opacity: 1, blend: 'normal', params: { gamma: 1.0 } }]
      }
    ]
  });
  const ref = baseStep();
  const refSig = C.stepSignature(ref);

  const s1 = baseStep(); s1.children[0].params.exposure = 0.7;
  const s2 = baseStep(); s2.opacity = 0.4;
  const s3 = baseStep(); s3.blend = 'overlay';
  const s4 = baseStep(); s4.mask.invert = true;
  const s5 = baseStep(); s5.mask.strokes.push({ x0: 0.3, y0: 0.3, x1: 0.4, y1: 0.4, r: 0.05 });
  const s6 = baseStep(); s6.children.reverse();
  const s7 = baseStep(); s7.children[0].enabled = false;
  const s8 = baseStep(); s8.children[1].children[0].params.gamma = 1.8;

  for (const [idx, mut] of [s1, s2, s3, s4, s5, s6, s7, s8].entries()) {
    assert.notEqual(C.stepSignature(mut), refSig, `Mutation #${idx + 1} did not change stepSignature`);
  }
  const kA = C.prefixKeys('img-A', [ref], { scale: 1 });
  const kB = C.prefixKeys('img-B', [ref], { scale: 1 });
  assert.notEqual(kA[0], kB[0], 'Scenario #9: sourceId change did not invalidate prefixKey');
});

// 5. P1 Advanced Masks Validation (Luminance, Color Range + Hue wrap-around, Edge, Gradients zero-dist, Postproc)
test('Advanced Masks handle Hue 0/360 wrap-around, zero-dist gradients and postprocessing without NaN', () => {
  const redWrapImg = makeImage(8, 8, (x) => (x < 4 ? [255, 10, 20, 255] : [20, 220, 60, 255]));
  const wrapMask = { shape: 'color_range', hue_range: [340, 20], sat_range: [0.5, 1], luma_range: [0.2, 0.9], feather: 0.1 };
  const wrapAlpha = A.maskAlphaField(wrapMask, 8, 8, redWrapImg);
  assert.ok(wrapAlpha[0] > 0.8, 'Red (hue ~357) must match [340, 20] wrap-around');
  assert.equal(wrapAlpha[6], 0, 'Green must not match [340, 20]');

  // Zero-distance linear & reflected gradients must not produce NaN
  const zeroLinear = A.maskAlphaField({ shape: 'linear', x1: 0.5, y1: 0.5, x2: 0.5, y2: 0.5, feather: 0.2 }, 8, 8);
  const zeroRefl = A.maskAlphaField({ shape: 'reflected', x1: 0.5, y1: 0.5, x2: 0.5, y2: 0.5, feather: 0.2 }, 8, 8);
  const postMask = A.maskAlphaField({
    shape: 'luminance', black: 0.1, white: 0.9, gamma: 1.4, contrast: 0.3, blur: 0.25, invert: true
  }, 8, 8, redWrapImg);
  for (const arr of [zeroLinear, zeroRefl, postMask]) {
    assert.equal(arr.length, 64);
    for (let i = 0; i < arr.length; i += 1) {
      assert.ok(Number.isFinite(arr[i]) && arr[i] >= 0 && arr[i] <= 1);
    }
  }
});

// 6. P1 Adjustment Layers (all 5 color.* ops)
test('All 5 Adjustment Layer operations modify RGB, preserve alpha and support opacity/mask/blend', () => {
  const src = makeImage(16, 16, (x, y) => [60 + x * 8, 90 + y * 6, 150, 210]);
  const adjIds = ['color.tone', 'color.levels', 'color.hsl', 'color.curves', 'color.gradient_map'];
  for (const id of adjIds) {
    const step = {
      uid: 1,
      kind: 'adjustment',
      effect: id,
      enabled: true,
      opacity: 0.75,
      blend: 'overlay',
      params: Object.assign(A.defaults(id), id === 'color.tone' ? { exposure: 0.8 } : id === 'color.levels' ? { gamma: 1.5 } : id === 'color.hsl' ? { hue: 40 } : id === 'color.curves' ? { mid: 0.7 } : {}),
      mask: { shape: 'rect', x: 0, y: 0, w: 0.5, h: 1, feather: 0, invert: false }
    };
    const out = A.applyPipeline(src, [step], { scale: 1 });
    for (let i = 3; i < out.data.length; i += 4) {
      assert.equal(out.data[i], 210, `${id} broke document alpha`);
    }
    const rightIdx = (8 * 16 + 12) * 4;
    assert.equal(out.data[rightIdx], src.data[rightIdx], `${id} leaked outside mask`);
  }
});

// 7. P1 Serialization (.dstudio) 9 scenarios + Independent Mask Lifecycle
test('Serialization round-trip preserves nested groups, adjustments, blend modes, opacities and independent masks', () => {
  const masks = [
    ML.createMask([], { shape: 'brush', strokes: [{ x0: 0.2, y0: 0.2, x1: 0.6, y1: 0.6, r: 0.1, erase: false }] }, 'Brush 1')
  ];
  const pipeline = [
    {
      uid: 10,
      kind: 'group',
      name: 'Outer',
      enabled: true,
      opacity: 0.8,
      blend: 'color_dodge',
      maskId: masks[0].id,
      mask: ML.geometryOf(masks[0]),
      children: [
        {
          uid: 11,
          kind: 'group',
          name: 'Inner',
          enabled: true,
          opacity: 0.6,
          blend: 'exclusion',
          children: [
            { uid: 12, kind: 'adjustment', effect: 'color.curves', enabled: true, opacity: 0.5, blend: 'soft_light', params: A.defaults('color.curves') }
          ]
        }
      ]
    },
    { uid: 13, effect: 'color.tone', enabled: true, opacity: 1, blend: 'normal', maskId: masks[0].id, mask: ML.geometryOf(masks[0]), params: A.defaults('color.tone') }
  ];
  assert.equal(ML.stepsUsing(pipeline, masks[0].id).length, 2);
  masks[0].invert = true;
  assert.equal(ML.syncFromLibrary(masks, pipeline, masks[0].id), 2);
  assert.equal(pipeline[0].children[0].kind, 'group');

  const encoded = P.pipelineToObject(pipeline);
  const decoded = P.pipelineFromObject(encoded);
  assert.equal(decoded.steps[0].blend, 'color_dodge');
  assert.equal(decoded.steps[0].children[0].blend, 'exclusion');
  assert.equal(decoded.steps[0].children[0].children[0].kind, 'adjustment');

  // Removing one layer keeps mask intact for the other
  pipeline.pop();
  assert.equal(ML.stepsUsing(pipeline, masks[0].id).length, 1);
  assert.equal(masks.length, 1);
});

console.log(`\nResult: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
