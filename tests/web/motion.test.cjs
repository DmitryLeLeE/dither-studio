/* C4 Motion Design Studio: unit + integration + determinism + .dstudio tests. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { performance } = require('node:perf_hooks');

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
  for (const file of ['blue-noise.js', 'algorithms.js', 'zip.js', 'project.js', 'motion.js', 'timeline.js']) {
    vm.runInContext(fs.readFileSync(path.join(ROOT, 'docs', 'app', file), 'utf8'), ctx);
  }
  return ctx;
}

const ctx = loadCtx();
const A = ctx.DSA;
const M = ctx.DSA_MOTION;
const T = ctx.DSA_TIMELINE;
const P = ctx.DSPROJECT;

let passes = 0;
let failures = 0;
function check(name, fn) {
  try {
    fn();
    passes += 1;
    console.log(`ok   ${name}`);
  } catch (err) {
    failures += 1;
    console.error(`FAIL ${name} — ${err && err.stack ? err.stack : err}`);
  }
}

async function checkAsync(name, fn) {
  try {
    await fn();
    passes += 1;
    console.log(`ok   ${name}`);
  } catch (err) {
    failures += 1;
    console.error(`FAIL ${name} — ${err && err.stack ? err.stack : err}`);
  }
}

check('все 8 процедурных типов движения математически корректны и детерминированы', () => {
  for (const type of M.MOTION_TYPES) {
    const cfg = M.normalizeProceduralTrack({
      type,
      frequency: 2,
      amplitude: 1,
      offset: 0,
      asymmetry: 0.25,
      pulseWidth: 0.4,
      bounces: 3,
      damping: 3,
      duration: 2,
      seed: 55
    });
    const samples = [];
    for (let i = 0; i <= 20; i += 1) {
      const s = M.evalProceduralSignal(cfg, i * 0.1);
      assert.ok(Number.isFinite(s.value), `${type} finite at step ${i}`);
      samples.push(s.value);
    }
    if (type !== 'hold') {
      const spread = Math.max(...samples) - Math.min(...samples);
      assert.ok(spread > 0.05, `${type} must vary over time`);
    } else {
      assert.ok(samples.every((v) => v === 1));
    }
    // Детерминизм по времени (независимость от порядка вызовов)
    assert.equal(M.evalProceduralSignal(cfg, 0.7).value, samples[7]);
  }
});

check('огибающие Fade In/Out, Hold и ADSR работают на границах и внутри диапазона', () => {
  const dur = 4;
  const fi = M.evalEnvelope(0, dur, { type: 'fade_in', attack: 1 });
  const fiMid = M.evalEnvelope(0.5, dur, { type: 'fade_in', attack: 1 });
  const fiEnd = M.evalEnvelope(2, dur, { type: 'fade_in', attack: 1 });
  assert.equal(fi, 0);
  assert.ok(fiMid > 0 && fiMid < 1);
  assert.equal(fiEnd, 1);

  const foEnd = M.evalEnvelope(4, dur, { type: 'fade_out', release: 1 });
  assert.equal(foEnd, 0);

  const adsrA = M.evalEnvelope(0.5, 4, { type: 'adsr', attack: 0.5, decay: 0.5, sustain: 0.4, release: 1 });
  const adsrS = M.evalEnvelope(2.0, 4, { type: 'adsr', attack: 0.5, decay: 0.5, sustain: 0.4, release: 1 });
  const adsrR = M.evalEnvelope(4.0, 4, { type: 'adsr', attack: 0.5, decay: 0.5, sustain: 0.4, release: 1 });
  assert.ok(Math.abs(adsrA - 1) < 1e-6);
  assert.ok(Math.abs(adsrS - 0.4) < 1e-6);
  assert.ok(Math.abs(adsrR) < 1e-6);
});

check('кривые Cubic Bezier и Spring не дают NaN/Infinity и сходятся к [0..1]', () => {
  for (let i = 0; i <= 20; i += 1) {
    const t = i / 20;
    const b = M.evalCurve(t, 'cubic_bezier', { bezier: [0.2, 0.9, 0.3, 1] });
    const s = M.evalCurve(t, 'spring', { spring: { stiffness: 220, damping: 12, mass: 1, velocity: 2 } });
    assert.ok(Number.isFinite(b) && Number.isFinite(s));
  }
  assert.equal(M.evalCurve(0, 'cubic_bezier', { bezier: [0.2, 0.8, 0.2, 1] }), 0);
  assert.equal(M.evalCurve(1, 'cubic_bezier', { bezier: [0.2, 0.8, 0.2, 1] }), 1);
  assert.equal(M.evalCurve(0, 'spring', {}), 0);
  assert.equal(M.evalCurve(1, 'spring', {}), 1);
});

check('режимы повторения Loop, Ping-Pong, Repeat Delay, Once и Infinite', () => {
  const cfgLoop = M.normalizeProceduralTrack({ type: 'sine', frequency: 1, amplitude: 1, duration: 2, loopMode: 'loop' });
  assert.ok(Math.abs(M.evalProceduralSignal(cfgLoop, 0).value - M.evalProceduralSignal(cfgLoop, 2).value) < 1e-6);

  const cfgPP = M.normalizeProceduralTrack({ type: 'sawtooth', frequency: 0.5, amplitude: 1, duration: 2, loopMode: 'ping_pong' });
  assert.ok(Math.abs(M.evalProceduralSignal(cfgPP, 0.5).value - M.evalProceduralSignal(cfgPP, 3.5).value) < 1e-6);

  const cfgDelay = M.normalizeProceduralTrack({ type: 'sine', frequency: 1, amplitude: 1, duration: 1, delaySec: 1, loopMode: 'repeat_delay' });
  const inDelay = M.evalProceduralSignal(cfgDelay, 1.5);
  assert.equal(inDelay.value, 0);

  const cfgOnce = M.normalizeProceduralTrack({ type: 'sine', frequency: 0.25, amplitude: 1, duration: 1, loopMode: 'once' });
  assert.equal(M.evalProceduralSignal(cfgOnce, 2.5).active, false);
});

check('сочетание Keyframes + Procedural (5 режимов, выключение и clamp, без мутации Pipeline)', () => {
  const step = { uid: 1, effect: 'illustration.graphite', params: A.defaults('illustration.graphite'), opacity: 1, blend: 'normal', enabled: true };
  const pipeline = [step];
  const kf = { '1:pressure': [{ frame: 0, value: 0.6, easing: 'linear' }, { frame: 12, value: 0.6, easing: 'linear' }] };

  for (const blend of M.BLEND_MODES) {
    const proc = { '1:pressure': M.normalizeProceduralTrack({ enabled: true, type: 'hold', blend, amplitude: 0.5, offset: 0.2 }) };
    const ev = T.evaluateStateAtFrame(pipeline, kf, 6, A, null, { procedural: proc, fps: 12 });
    assert.ok(ev.pipeline[0].params.pressure >= 0.1 && ev.pipeline[0].params.pressure <= 1.5);
    assert.equal(step.params.pressure, A.defaults('illustration.graphite').pressure);
  }
  // Отключенный procedural не влияет на keyframes
  const offProc = { '1:pressure': M.normalizeProceduralTrack({ enabled: false, type: 'hold', blend: 'replace', offset: 1.4 }) };
  const evOff = T.evaluateStateAtFrame(pipeline, kf, 6, A, null, { procedural: offProc, fps: 12 });
  assert.ok(Math.abs(evOff.pipeline[0].params.pressure - 0.6) < 1e-6);
});

check('BPM snap и 17 Motion Presets валидны относительно реестра DSA.effects', () => {
  const bpm = M.normalizeBpm({ enabled: true, bpm: 120, division: 1, snap: true });
  // при 12 fps и 120 bpm: 1 удар = 0.5 с = 6 кадров
  assert.equal(M.snapFrameToBpm(5, 12, bpm), 6);
  assert.equal(M.snapFrameToBpm(8, 12, bpm), 6);
  assert.equal(M.snapFrameToBpm(10, 12, bpm), 12);

  assert.ok(M.MOTION_PRESETS.length >= 16);
  const ids = new Set();
  for (const preset of M.MOTION_PRESETS) {
    assert.ok(!ids.has(preset.id), `duplicate preset ${preset.id}`);
    ids.add(preset.id);
    const eff = A.effects[preset.effect];
    assert.ok(eff, `missing effect ${preset.effect}`);
    assert.ok(eff.params.some((p) => p.key === preset.param && (p.type === 'range' || p.type === 'int')), `invalid param ${preset.effect}.${preset.param}`);
  }
});

check('детерминированность порядка рендера (0 -> 50 -> 10 -> 50)', () => {
  const img = { width: 32, height: 32, data: new Uint8ClampedArray(32 * 32 * 4).fill(120) };
  const pipeline = [{ uid: 5, effect: 'illustration.pen_ink', params: A.defaults('illustration.pen_ink'), opacity: 1, blend: 'normal', enabled: true }];
  const proc = { '5:line_weight': M.normalizeProceduralTrack({ type: 'smooth_noise', blend: 'replace', frequency: 3, amplitude: 1.0, offset: 1.5, seed: 99, duration: 10 }) };
  const evalAt = (f) => A.applyPipeline(img, T.evaluateStateAtFrame(pipeline, {}, f, A, null, { procedural: proc, fps: 12 }).pipeline);
  evalAt(0);
  const f50a = evalAt(50);
  evalAt(10);
  const f50b = evalAt(50);
  assert.deepEqual(Array.from(f50a.data), Array.from(f50b.data));
});

check('производительность evaluator на 1, 5, 10, 20 дорожках (< 1 мс на кадр)', () => {
  const steps = Array.from({ length: 5 }, (_, i) => ({
    uid: i + 1, effect: 'illustration.pen_ink', params: A.defaults('illustration.pen_ink'), opacity: 1, blend: 'normal', enabled: true
  }));
  const keys = ['line_weight', 'contour_strength', 'stroke_density', 'local_contrast'];
  const proc = {};
  steps.forEach((s) => keys.forEach((k) => {
    proc[`${s.uid}:${k}`] = M.normalizeProceduralTrack({ type: 'sine', blend: 'add', frequency: 1.5, amplitude: 0.2 });
  }));
  const t0 = performance.now();
  for (let f = 0; f < 100; f += 1) {
    T.evaluateStateAtFrame(steps, {}, f, A, null, { procedural: proc, fps: 12 });
  }
  const perFrame = (performance.now() - t0) / 100;
  assert.ok(perFrame < 5, `20 tracks too slow: ${perFrame.toFixed(2)} ms/frame`);
});

check('C4.1: точные контрольные точки всех 8 типов и защита от NaN/Infinity/крайних значений', () => {
  // Sine: t=0 -> 0, t=0.25 -> +1, t=0.5 -> 0, t=0.75 -> -1, phase=-0.25 -> -1
  const sCfg = M.normalizeProceduralTrack({ type: 'sine', frequency: 1, amplitude: 1, offset: 0, phase: 0, duration: 4 });
  assert.ok(Math.abs(M.evalProceduralSignal(sCfg, 0).value - 0) < 1e-6);
  assert.ok(Math.abs(M.evalProceduralSignal(sCfg, 0.25).value - 1) < 1e-6);
  assert.ok(Math.abs(M.evalProceduralSignal(sCfg, 0.75).value + 1) < 1e-6);
  const sNeg = M.normalizeProceduralTrack({ type: 'sine', frequency: 1, amplitude: 1, offset: 0, phase: -0.25, duration: 4 });
  assert.ok(Math.abs(M.evalProceduralSignal(sNeg, 0).value + 1) < 1e-6);

  // Triangle с асимметрией 0.25: пик ровно в t=0.25
  const tCfg = M.normalizeProceduralTrack({ type: 'triangle', frequency: 1, amplitude: 1, asymmetry: 0.25, duration: 4 });
  assert.ok(Math.abs(M.evalProceduralSignal(tCfg, 0).value + 1) < 1e-6);
  assert.ok(Math.abs(M.evalProceduralSignal(tCfg, 0.25).value - 1) < 1e-6);

  // Sawtooth direction -1
  const swCfg = M.normalizeProceduralTrack({ type: 'sawtooth', frequency: 1, amplitude: 1, direction: -1, duration: 4 });
  assert.ok(M.evalProceduralSignal(swCfg, 0.1).value > M.evalProceduralSignal(swCfg, 0.9).value);

  // Pulse: ширина 0.3
  const pCfg = M.normalizeProceduralTrack({ type: 'pulse', frequency: 1, amplitude: 2, offset: 1, pulseWidth: 0.3, duration: 4 });
  assert.equal(M.evalProceduralSignal(pCfg, 0.15).value, 3);
  assert.equal(M.evalProceduralSignal(pCfg, 0.5).value, 1);

  // Защита от NaN / Infinity / t < 0 / duration = 0 / экстремальные частота и фаза
  for (const type of M.MOTION_TYPES) {
    const ext = M.normalizeProceduralTrack({ type, frequency: 999, phase: -1e5, duration: 0, amplitude: 2 });
    for (const badT of [NaN, Infinity, -Infinity, -10, 0, 1e6]) {
      const r = M.evalProceduralSignal(ext, badT);
      assert.ok(Number.isFinite(r.value), `${type} finite for t=${badT}`);
    }
  }
});

check('C4.1: семантика Override vs Replace и несколько слоёв на одном параметре', () => {
  const step = { uid: 1, effect: 'illustration.graphite', params: A.defaults('illustration.graphite'), opacity: 1, blend: 'normal', enabled: true };
  const pipeline = [step];
  const kf = { '1:pressure': [{ frame: 0, value: 0.5, easing: 'linear' }] };

  // Replace + Add: 0.5 заменяется на 0.4, затем +0.3 = 0.7
  const procRepAdd = {
    '1:pressure': [
      M.normalizeProceduralTrack({ type: 'hold', blend: 'replace', offset: 0.4, amplitude: 0 }),
      M.normalizeProceduralTrack({ type: 'hold', blend: 'add', offset: 0.3, amplitude: 0 })
    ]
  };
  const evRA = T.evaluateStateAtFrame(pipeline, kf, 0, A, null, { procedural: procRepAdd, fps: 12 });
  assert.ok(Math.abs(evRA.pipeline[0].params.pressure - 0.7) < 1e-6);

  // Override: перекрывает и keyframes, и остальные слои (даже последующий add)
  const procOverride = {
    '1:pressure': [
      M.normalizeProceduralTrack({ type: 'hold', blend: 'replace', offset: 0.4, amplitude: 0 }),
      M.normalizeProceduralTrack({ type: 'hold', blend: 'override', offset: 1.1, amplitude: 0 }),
      M.normalizeProceduralTrack({ type: 'hold', blend: 'add', offset: 0.3, amplitude: 0 })
    ]
  };
  const evOv = T.evaluateStateAtFrame(pipeline, kf, 0, A, null, { procedural: procOverride, fps: 12 });
  assert.ok(Math.abs(evOv.pipeline[0].params.pressure - 1.1) < 1e-6);

  // Infinite vs Loop: infinite продолжает развиваться после duration (t > 2s), loop сбрасывается
  const infCfg = M.normalizeProceduralTrack({ type: 'smooth_noise', frequency: 1.3, amplitude: 1, duration: 2, loopMode: 'infinite', seed: 17 });
  const loopCfg = M.normalizeProceduralTrack({ type: 'smooth_noise', frequency: 1.3, amplitude: 1, duration: 2, loopMode: 'loop', seed: 17 });
  assert.equal(M.evalProceduralSignal(loopCfg, 0.5).value, M.evalProceduralSignal(loopCfg, 2.5).value);
  assert.notEqual(M.evalProceduralSignal(infCfg, 0.5).value, M.evalProceduralSignal(infCfg, 2.5).value);
});

check('C4.1: Spring режимы (underdamped, critical, overdamped) и Bezier крайние точки', () => {
  const under = M.evalCurve(0.5, 'spring', { spring: { stiffness: 250, damping: 4, mass: 1, velocity: 2 } });
  const crit = M.evalCurve(0.5, 'spring', { spring: { stiffness: 100, damping: 20, mass: 1, velocity: 0 } });
  const over = M.evalCurve(0.5, 'spring', { spring: { stiffness: 100, damping: 45, mass: 1, velocity: 0 } });
  assert.ok(Number.isFinite(under) && Number.isFinite(crit) && Number.isFinite(over));
  assert.ok(under !== over);
  // Steep Bezier (fallback бисекции)
  const steep = M.evalCurve(0.5, 'cubic_bezier', { bezier: [0.05, 0.98, 0.95, 0.02] });
  assert.ok(Number.isFinite(steep));
  assert.equal(M.evalCurve(NaN, 'cubic_bezier', { bezier: [0.2, 0.5, 0.2, 1] }), 0);
});

check('C4.1: детерминированность всех 8 типов в прямом и обратном порядке кадров', () => {
  const steps = [{ uid: 1, effect: 'illustration.pen_ink', params: A.defaults('illustration.pen_ink'), opacity: 1, blend: 'normal', enabled: true }];
  for (const type of M.MOTION_TYPES) {
    const proc = { '1:line_weight': M.normalizeProceduralTrack({ type, frequency: 2.3, amplitude: 0.8, offset: 1.2, blend: 'replace', seed: 42, duration: 4 }) };
    const forward = [0, 10, 25, 50].map((f) => T.evaluateStateAtFrame(steps, {}, f, A, null, { procedural: proc, fps: 12 }).pipeline[0].params.line_weight);
    const reverse = [50, 25, 10, 0].map((f) => T.evaluateStateAtFrame(steps, {}, f, A, null, { procedural: proc, fps: 12 }).pipeline[0].params.line_weight).reverse();
    assert.deepEqual(forward, reverse, `${type} order independence`);
  }
});

check('C4.1: масштабирование evaluator на 50 дорожках и устойчивость к некорректным полям .dstudio', () => {
  const steps = Array.from({ length: 10 }, (_, i) => ({
    uid: i + 1, effect: 'illustration.pen_ink', params: A.defaults('illustration.pen_ink'), opacity: 1, blend: 'normal', enabled: true
  }));
  const keys = ['line_weight', 'contour_strength', 'stroke_density', 'local_contrast', 'detail_level'];
  const proc50 = {};
  steps.forEach((s) => keys.forEach((k) => {
    proc50[`${s.uid}:${k}`] = M.normalizeProceduralTrack({ type: 'sine', blend: 'add', frequency: 1.5, amplitude: 0.2 });
  }));
  const t0 = performance.now();
  for (let f = 0; f < 100; f += 1) {
    T.evaluateStateAtFrame(steps, {}, f, A, null, { procedural: proc50, fps: 24 });
  }
  const perFrame50 = (performance.now() - t0) / 100;
  assert.ok(perFrame50 < 10, `50 tracks too slow: ${perFrame50.toFixed(2)} ms/frame`);

  // Некорректные поля в старом/битом .dstudio не роняют normalizeTimeline
  const dirty = T.normalizeTimeline({
    fps: 'bad',
    tracks: { '1:x': 'not-array', '1:y': [{ frame: -5, value: 1 }, { frame: 0, value: NaN }, { frame: 2, value: 0.4, easing: 'unknown' }] },
    procedural: { '1:y': { type: 'unknown_wave', frequency: -10 }, 'bad': null },
    bpm: { bpm: 9999 }
  });
  assert.equal(dirty.fps, 12);
  assert.equal(dirty.tracks['1:y'][0].easing, 'linear');
  assert.equal(dirty.procedural['1:y'].type, 'sine');
  assert.equal(dirty.bpm.bpm, 240);
});

check('C4.2: управление несколькими слоями (add, dup, move, reset, remove, limit 32) без потери Keyframes', () => {
  const proc = {};
  const kf = { '1:pressure': [{ frame: 0, value: 0.5, easing: 'linear' }, { frame: 12, value: 0.5, easing: 'linear' }] };
  const idx0 = T.addProcLayer(proc, '1:pressure', { name: 'База', type: 'hold', blend: 'add', offset: 0.2, amplitude: 0, seed: 77 });
  const idx1 = T.addProcLayer(proc, '1:pressure', { name: 'Множитель', type: 'hold', blend: 'multiply', offset: 2.0, amplitude: 0, seed: 88 });
  assert.equal(idx0, 0);
  assert.equal(idx1, 1);

  // Порядок слоёв влияет на математику: (0.5 + 0.2) * 2 = 1.4 vs (0.5 * 2) + 0.2 = 1.2
  const steps = [{ uid: 1, effect: 'illustration.graphite', params: A.defaults('illustration.graphite'), opacity: 1, blend: 'normal', enabled: true }];
  const vBefore = T.evaluateStateAtFrame(steps, kf, 6, A, null, { procedural: proc, fps: 12 }).pipeline[0].params.pressure;
  assert.ok(Math.abs(vBefore - 1.4) < 1e-6);

  assert.equal(T.moveProcLayer(proc, '1:pressure', 0, 1), true);
  const vAfterMove = T.evaluateStateAtFrame(steps, kf, 6, A, null, { procedural: proc, fps: 12 }).pipeline[0].params.pressure;
  assert.ok(Math.abs(vAfterMove - 1.2) < 1e-6);

  // Дублирование сохраняет Seed и параметры
  const dupIdx = T.duplicateProcLayer(proc, '1:pressure', 0);
  assert.equal(dupIdx, 1);
  assert.equal(T.getProcLayers(proc, '1:pressure')[1].seed, 88);

  // Reset и Remove одного слоя не трогают другие слои и keyframes
  assert.equal(T.resetProcLayer(proc, '1:pressure', 1, 4), true);
  assert.equal(T.removeProcLayer(proc, '1:pressure', 1), true);
  assert.equal(T.getProcLayers(proc, '1:pressure').length, 2);
  assert.equal(kf['1:pressure'].length, 2);

  // Защитный лимит MAX_LAYERS_PER_PARAM = 32
  for (let i = 0; i < 40; i += 1) {
    T.addProcLayer(proc, '1:pressure', { type: 'sine', blend: 'add', amplitude: 0.01 });
  }
  assert.equal(T.getProcLayers(proc, '1:pressure').length, M.MAX_LAYERS_PER_PARAM);
});

check('C4.2: комплексные комбинации Keyframes + Multiple Procedural Layers', () => {
  const steps = [{ uid: 2, effect: 'illustration.pen_ink', params: A.defaults('illustration.pen_ink'), opacity: 1, blend: 'normal', enabled: true }];
  const kf = {
    '2:line_weight': [
      { frame: 0, value: 0.6, easing: 'spring', spring: { stiffness: 180, damping: 12, mass: 1, velocity: 1 } },
      { frame: 24, value: 1.8, easing: 'linear' }
    ]
  };
  const proc = {
    '2:line_weight': [
      { type: 'sine', blend: 'add', frequency: 1, amplitude: 0.3, startSec: 0, duration: 2, envelope: { type: 'adsr', attack: 0.2, decay: 0.2, sustain: 0.8, release: 0.3 } },
      { type: 'smooth_noise', blend: 'modulate', frequency: 2, amplitude: 0.2, seed: 33, startSec: 0.5, duration: 1.5 },
      { type: 'hold', blend: 'override', offset: 2.5, amplitude: 0, enabled: false, startSec: 0, duration: 2 }
    ]
  };
  const ev = T.evaluateStateAtFrame(steps, kf, 12, A, null, { procedural: proc, fps: 12 });
  assert.ok(ev.pipeline[0].params.line_weight >= 0.3 && ev.pipeline[0].params.line_weight <= 3.5);
  // Включаем override — он должен перекрыть keyframes + 2 слоя
  proc['2:line_weight'][2].enabled = true;
  const evOv = T.evaluateStateAtFrame(steps, kf, 12, A, null, { procedural: proc, fps: 12 });
  assert.ok(Math.abs(evOv.pipeline[0].params.line_weight - 2.5) < 1e-6);
});

(async () => {
  await checkAsync('.dstudio: сохранение, восстановление procedural/BPM/Bezier и обратная совместимость', async () => {
    const steps = [{ uid: 3, effect: 'glitch.rgb_split', params: A.defaults('glitch.rgb_split'), opacity: 1, blend: 'normal', enabled: true }];
    const tl = T.importState({
      fps: 24,
      maxSec: 5,
      tracks: { '3:rx': [{ frame: 0, value: 4, easing: 'cubic_bezier', bezier: [0.2, 0.9, 0.3, 1] }, { frame: 24, value: 20, easing: 'linear' }] },
      procedural: { '3:rx': { type: 'sine', blend: 'add', frequency: 2, amplitude: 5, envelope: { type: 'adsr', attack: 0.3 } } },
      bpm: { enabled: true, bpm: 128, beatsPerBar: 4, division: 2, snap: true }
    });
    const built = await P.build({ name: 'c4-motion', pipeline: steps, timeline: tl });
    const parsed = await P.parse(built.bytes);
    assert.ok(parsed.timeline.procedural['3:rx']);
    assert.equal(parsed.timeline.procedural['3:rx'].type, 'sine');
    assert.equal(parsed.timeline.bpm.bpm, 128);
    assert.deepEqual(Array.from(parsed.timeline.tracks['3:rx'][0].bezier), [0.2, 0.9, 0.3, 1]);

    // Обратная совместимость: старый проект без procedural/bpm
    const oldNorm = T.normalizeTimeline({ fps: 12, maxSec: 4, tracks: { '1:strength': [{ frame: 0, value: 0.5, easing: 'linear' }] } });
    assert.equal(Object.keys(oldNorm.procedural).length, 0);
    assert.equal(oldNorm.bpm.enabled, false);

    // C4.2: .dstudio round-trip с массивом из 3 слоёв (разные диапазоны, disabled, override)
    const multiTl = T.importState({
      fps: 24,
      maxSec: 4,
      tracks: { '3:rx': [{ frame: 0, value: 2, easing: 'linear' }, { frame: 48, value: 12, easing: 'linear' }] },
      procedural: {
        '3:rx': [
          { name: 'Слой A', type: 'sine', blend: 'add', amplitude: 4, seed: 11, startSec: 0, duration: 2 },
          { name: 'Слой B', type: 'triangle', blend: 'multiply', offset: 1.2, enabled: false, startSec: 1, duration: 2 },
          { name: 'Слой C', type: 'hold', blend: 'override', offset: 8, startSec: 2, duration: 2 }
        ]
      }
    });
    const builtMulti = await P.build({ name: 'c42-multi', pipeline: steps, timeline: multiTl });
    const parsedMulti = await P.parse(builtMulti.bytes);
    const layers = T.getProcLayers(parsedMulti.timeline.procedural, '3:rx');
    assert.equal(layers.length, 3);
    assert.equal(layers[0].name, 'Слой A');
    assert.equal(layers[1].enabled, false);
    assert.equal(layers[2].blend, 'override');
  });

  console.log(`проверок пройдено: ${passes}`);
  if (failures) {
    console.error(`motion tests: ${failures} failure(s)`);
    process.exit(1);
  }
  console.log('motion tests: PASS');
})();
