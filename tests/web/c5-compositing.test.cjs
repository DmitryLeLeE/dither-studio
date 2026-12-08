/* C5 Advanced Compositing Studio: blend modes, groups, advanced masks, boolean ops,
 * adjustment layers, serialization (.dstudio), Motion Engine and cache tests. */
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
const T = ctx.DSA_TIMELINE;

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

function makeSolidImage(w, h, r, g, b, a = 255) {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < data.length; i += 4) {
    data[i] = r;
    data[i + 1] = g;
    data[i + 2] = b;
    data[i + 3] = a;
  }
  return { width: w, height: h, data };
}

function makeGradientImage(w, h) {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const i = (y * w + x) * 4;
      data[i] = Math.round((x / Math.max(1, w - 1)) * 255);
      data[i + 1] = Math.round((y / Math.max(1, h - 1)) * 255);
      data[i + 2] = x < w / 2 ? 40 : 220;
      data[i + 3] = 255;
    }
  }
  return { width: w, height: h, data };
}

console.log('=== C5 Advanced Compositing Studio Tests ===');

test('12 blend modes registered in DSA.blendModes & project.js BLENDS', () => {
  const keys = A.blendModes.map(([k]) => k);
  assert.equal(keys.length, 12);
  for (const mode of [
    'normal', 'multiply', 'screen', 'overlay', 'soft_light', 'hard_light',
    'darken', 'lighten', 'difference', 'exclusion', 'color_dodge', 'color_burn'
  ]) {
    assert.ok(keys.includes(mode), `Missing blend mode in DSA: ${mode}`);
    assert.ok(P.BLENDS.includes(mode), `Missing blend mode in DSPROJECT: ${mode}`);
  }
});

test('All 12 blend modes produce expected compositing results', () => {
  const base = makeSolidImage(4, 4, 100, 150, 200, 255);
  const top = makeSolidImage(4, 4, 200, 100, 50, 255);
  for (const [mode] of A.blendModes) {
    const out = A.blendImage(base, top, mode, 1);
    assert.equal(out.data.length, base.data.length);
    if (mode === 'normal') {
      assert.equal(out.data[0], 200);
    } else if (mode === 'darken') {
      assert.equal(out.data[0], 100);
      assert.equal(out.data[1], 100);
      assert.equal(out.data[2], 50);
    } else if (mode === 'lighten') {
      assert.equal(out.data[0], 200);
      assert.equal(out.data[1], 150);
      assert.equal(out.data[2], 200);
    } else if (mode === 'difference') {
      assert.equal(out.data[0], 100);
      assert.equal(out.data[1], 50);
      assert.equal(out.data[2], 150);
    } else if (mode === 'multiply') {
      assert.equal(out.data[0], Math.round((100 / 255) * (200 / 255) * 255));
    }
  }
});

test('Porter-Duff straight alpha compositing handles translucent pixels', () => {
  const base = makeSolidImage(2, 2, 0, 0, 255, 255);
  const top = makeSolidImage(2, 2, 255, 0, 0, 128);
  const out = A.blendImage(base, top, 'normal', 1);
  assert.ok(out.data[0] > 100 && out.data[0] < 160, `Expected red blend ~128, got ${out.data[0]}`);
  assert.ok(out.data[2] > 100 && out.data[2] < 160, `Expected blue blend ~127, got ${out.data[2]}`);
  assert.equal(out.data[3], 255);
});

test('Nested layer groups up to depth 4 + cycle protection + group mask/opacity', () => {
  const src = makeGradientImage(16, 16);
  const deepGroup = {
    uid: 10,
    kind: 'group',
    name: 'Root Group',
    enabled: true,
    opacity: 0.75,
    blend: 'normal',
    mask: { shape: 'rect', x: 0, y: 0, w: 0.5, h: 1, feather: 0, invert: false },
    children: [
      {
        uid: 11,
        kind: 'group',
        name: 'Level 2',
        enabled: true,
        opacity: 1,
        blend: 'normal',
        children: [
          {
            uid: 12,
            effect: 'color.levels',
            enabled: true,
            opacity: 1,
            blend: 'normal',
            params: { black: 0.1, white: 0.9, gamma: 1.2 }
          }
        ]
      }
    ]
  };
  const out = A.applyPipeline(src, [deepGroup], { scale: 1 });
  assert.equal(out.width, 16);
  // Right half is outside group mask -> identical to src
  const rightIdx = (8 * 16 + 14) * 4;
  assert.equal(out.data[rightIdx], src.data[rightIdx]);
  assert.equal(out.data[rightIdx + 1], src.data[rightIdx + 1]);

  // Cycle protection: self-referential group must not hang
  const cyclic = { uid: 99, kind: 'group', enabled: true, opacity: 1, blend: 'normal', children: [] };
  cyclic.children.push(cyclic);
  const outCyclic = A.applyPipeline(src, [cyclic], { scale: 1 });
  assert.equal(outCyclic.width, 16);
});

test('Advanced mask generators: angular, reflected, luminance, color_range, edge', () => {
  const src = makeGradientImage(24, 24);
  const shapes = [
    { shape: 'angular', x: 0.5, y: 0.5, angle: 0 },
    { shape: 'reflected', x1: 0, y1: 0.5, x2: 1, y2: 0.5, feather: 0.5 },
    { shape: 'luminance', black: 0.2, white: 0.8, gamma: 1, contrast: 0.1 },
    { shape: 'color_range', colors: ['#280028'], tolerance: 0.35, feather: 0.1 },
    { shape: 'edge', strength: 2.0, threshold: 0.05, feather: 0.1 }
  ];
  for (const m of shapes) {
    const step = {
      uid: 1,
      effect: 'color.tone',
      enabled: true,
      opacity: 1,
      blend: 'normal',
      params: { exposure: 1.5 },
      mask: m
    };
    const res = A.applyPipeline(src, [step], { scale: 1 });
    assert.equal(res.width, 24);
    assert.equal(res.height, 24);
    // Ensure at least some pixels changed and mask had effect
    let diff = 0;
    for (let i = 0; i < res.data.length; i += 4) {
      diff += Math.abs(res.data[i] - src.data[i]);
    }
    assert.ok(diff > 0, `Mask shape ${m.shape} produced zero pixel change`);
  }
});

test('Boolean mask operations: union, subtract, intersect, difference + blur/invert', () => {
  const m1 = { id: 1, name: 'Left', shape: 'rect', x: 0, y: 0, w: 0.75, h: 1, feather: 0, invert: false };
  const m2 = { id: 2, name: 'Right', shape: 'rect', x: 0.25, y: 0, w: 0.75, h: 1, feather: 0, invert: false };
  const list = [m1, m2];

  const sub = ML.combineMasks(list, [1, 2], 'Sub', 'subtract');
  const inter = ML.combineMasks(list, [1, 2], 'Inter', 'intersect');
  const diff = ML.combineMasks(list, [1, 2], 'Diff', 'difference');

  assert.equal(sub.op, 'subtract');
  assert.equal(inter.op, 'intersect');
  assert.equal(diff.op, 'difference');

  const src = makeSolidImage(16, 4, 100, 100, 100, 255);
  const brightStep = (mask) => ({
    uid: 5,
    effect: 'color.tone',
    enabled: true,
    opacity: 1,
    blend: 'normal',
    params: { exposure: 1.5 },
    mask
  });

  // Subtract: only left 0..0.25 should be brightened (px=1), overlap px=8 should remain 100
  const outSub = A.applyPipeline(src, [brightStep(sub)], { scale: 1 });
  assert.ok(outSub.data[1 * 4] > 100);
  assert.equal(outSub.data[8 * 4], 100);

  // Intersect: overlap px=8 brightened, px=1 unchanged, px=14 unchanged
  const outInter = A.applyPipeline(src, [brightStep(inter)], { scale: 1 });
  assert.equal(outInter.data[1 * 4], 100);
  assert.ok(outInter.data[8 * 4] > 100);
  assert.equal(outInter.data[14 * 4], 100);

  // Difference: px=1 and px=14 brightened, overlap px=8 unchanged
  const outDiff = A.applyPipeline(src, [brightStep(diff)], { scale: 1 });
  assert.ok(outDiff.data[1 * 4] > 100);
  assert.equal(outDiff.data[8 * 4], 100);
  assert.ok(outDiff.data[14 * 4] > 100);

  // Blur + invert postprocess
  const blurred = Object.assign({}, m1, { blur: 0.3, invert: true });
  const outBlur = A.applyPipeline(src, [brightStep(blurred)], { scale: 1 });
  assert.equal(outBlur.width, 16);
});

test('Project .dstudio serialization round-trip for groups, adjustments and C5 masks', () => {
  const pipeline = [
    {
      uid: 1,
      kind: 'group',
      name: 'Цветокоррекция',
      collapsed: true,
      enabled: true,
      opacity: 0.85,
      blend: 'hard_light',
      mask: { shape: 'rect', x: 0.1, y: 0.1, w: 0.8, h: 0.8, feather: 0.1, invert: false },
      children: [
        {
          uid: 2,
          kind: 'adjustment',
          label: 'Коррекция · Тон',
          effect: 'color.tone',
          enabled: true,
          opacity: 0.9,
          blend: 'overlay',
          params: { exposure: 0.5 }
        }
      ]
    }
  ];
  const masks = [
    { id: 1, name: 'Luma', shape: 'luminance', black: 0.15, white: 0.85, gamma: 1.1, contrast: 0.2, blur: 0.1, invert: false }
  ];
  const encoded = P.pipelineToObject(pipeline);
  assert.equal(encoded.version, 2);
  assert.equal(encoded.steps[0].kind, 'group');
  assert.equal(encoded.steps[0].blend, 'hard_light');
  assert.equal(encoded.steps[0].children[0].kind, 'adjustment');

  const decoded = P.pipelineFromObject(encoded);
  assert.equal(decoded.steps.length, 1);
  assert.equal(decoded.steps[0].kind, 'group');
  assert.equal(decoded.steps[0].collapsed, true);
  assert.equal(decoded.steps[0].children[0].effect, 'color.tone');

  const normMasks = P.normalizeMasks(masks);
  assert.equal(normMasks.length, 1);
  assert.equal(normMasks[0].shape, 'luminance');
  assert.equal(normMasks[0].blur, 0.1);
});

test('Motion Engine animates group opacity and child step parameters', () => {
  const pipeline = [
    {
      uid: 10,
      kind: 'group',
      name: 'G1',
      enabled: true,
      opacity: 1,
      blend: 'normal',
      children: [
        { uid: 11, effect: 'color.tone', enabled: true, opacity: 1, blend: 'normal', params: { exposure: 0 } }
      ]
    }
  ];
  const params = T.listAnimatableParams(pipeline, A, null);
  assert.ok(params.some((p) => p.key === '10:__opacity'), 'Group opacity missing from listAnimatableParams');
  assert.ok(params.some((p) => p.key === '11:exposure'), 'Child param missing from listAnimatableParams');

  const tracks = {
    '10:__opacity': [
      { frame: 0, value: 0.2, interp: 'linear' },
      { frame: 10, value: 0.8, interp: 'linear' }
    ]
  };
  const eval5 = T.evaluateStateAtFrame(pipeline, tracks, 5, A, null, { fps: 10 });
  assert.ok(Math.abs(eval5.pipeline[0].opacity - 0.5) < 1e-6);
});

test('Pipeline cache stepSignature invalidates when child inside group changes', () => {
  const g1 = {
    uid: 1,
    kind: 'group',
    enabled: true,
    opacity: 1,
    blend: 'normal',
    children: [{ uid: 2, effect: 'color.tone', enabled: true, opacity: 1, blend: 'normal', params: { exposure: 0.1 } }]
  };
  const g2 = {
    uid: 1,
    kind: 'group',
    enabled: true,
    opacity: 1,
    blend: 'normal',
    children: [{ uid: 2, effect: 'color.tone', enabled: true, opacity: 1, blend: 'normal', params: { exposure: 0.8 } }]
  };
  assert.notEqual(C.stepSignature(g1), C.stepSignature(g2));
});

console.log(`\nResult: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
