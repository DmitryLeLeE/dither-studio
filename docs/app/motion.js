/* Dither Studio Web — C4 Procedural Motion Engine, Envelopes, Curves & BPM Sync.
 * Чистый детерминированный модуль без DOM: используется в Timeline (Preview/Export) и тестах.
 */
(function (root) {
  'use strict';

  const MOTION_TYPES = ['sine', 'triangle', 'sawtooth', 'pulse', 'bounce', 'smooth_noise', 'stepped_random', 'hold'];
  const BLEND_MODES = ['replace', 'add', 'multiply', 'modulate', 'override'];
  const LOOP_MODES = ['once', 'loop', 'ping_pong', 'repeat_delay', 'infinite'];
  const ENVELOPE_TYPES = ['none', 'fade_in', 'fade_out', 'fade_in_out', 'hold', 'adsr'];
  const CURVE_TYPES = ['linear', 'ease_in', 'ease_out', 'ease_in_out', 'hold', 'cubic_bezier', 'spring'];
  const MAX_LAYERS_PER_PARAM = 32;

  function clamp(v, min, max) {
    const n = Number(v);
    if (!Number.isFinite(n)) return min;
    return n < min ? min : (n > max ? max : n);
  }

  /* ---------- Детерминированный 1D хеш по (index, seed) -> [0..1) ---------- */
  function hash1D(idx, seed) {
    let h = ((idx | 0) * 374761393 + ((Number(seed) || 1) | 0) * 668265263) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }

  function smoothNoise1D(x, seed) {
    const i0 = Math.floor(x);
    const f = x - i0;
    const u = f * f * (3 - 2 * f);
    const v0 = hash1D(i0, seed) * 2 - 1;
    const v1 = hash1D(i0 + 1, seed) * 2 - 1;
    return v0 + (v1 - v0) * u;
  }

  /* ---------- Кривые движения (Cubic Bezier & Analytical Spring) ---------- */
  function sampleBezier(u, p1, p2) {
    const inv = 1 - u;
    return 3 * inv * inv * u * p1 + 3 * inv * u * u * p2 + u * u * u;
  }

  function evalCubicBezier(t, bezier) {
    const tNum = Number(t);
    if (!Number.isFinite(tNum)) return 0;
    const x = clamp(tNum, 0, 1);
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    const arr = Array.isArray(bezier) ? bezier : [0.25, 0.1, 0.25, 1];
    const x1 = clamp(arr[0], 0, 1);
    const y1 = Number.isFinite(Number(arr[1])) ? Number(arr[1]) : 0.1;
    const x2 = clamp(arr[2], 0, 1);
    const y2 = Number.isFinite(Number(arr[3])) ? Number(arr[3]) : 1;

    let lo = 0;
    let hi = 1;
    let u = x;
    for (let i = 0; i < 12; i += 1) {
      const xu = sampleBezier(u, x1, x2);
      const err = xu - x;
      if (Math.abs(err) < 1e-6) break;
      const inv = 1 - u;
      const dx = 3 * inv * inv * x1 + 6 * inv * u * (x2 - x1) + 3 * u * u * (1 - x2);
      if (xu < x) lo = u;
      else hi = u;
      if (Math.abs(dx) > 1e-6) {
        const next = u - err / dx;
        u = next > lo && next < hi ? next : 0.5 * (lo + hi);
      } else {
        u = 0.5 * (lo + hi);
      }
    }
    return sampleBezier(u, y1, y2);
  }

  function evalSpring(t, opts) {
    const x = clamp(t, 0, 1);
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    const o = opts && typeof opts === 'object' ? opts : {};
    const stiffness = clamp(o.stiffness == null ? 180 : o.stiffness, 10, 1000);
    const damping = clamp(o.damping == null ? 14 : o.damping, 1, 100);
    const mass = clamp(o.mass == null ? 1 : o.mass, 0.1, 10);
    const v0 = clamp(o.velocity == null ? 0 : o.velocity, -20, 20);

    const wn = Math.sqrt(stiffness / mass);
    const zeta = damping / (2 * Math.sqrt(stiffness * mass));
    // Временной масштаб ~ 1.2с на [0..1] для наглядного пружинного отклика
    const tReal = x * 1.2;

    let disp;
    if (zeta < 0.999) {
      const wd = wn * Math.sqrt(1 - zeta * zeta);
      const a = 1;
      const b = (zeta * wn * a - v0) / wd;
      disp = Math.exp(-zeta * wn * tReal) * (a * Math.cos(wd * tReal) + b * Math.sin(wd * tReal));
    } else if (zeta > 1.001) {
      const s = wn * Math.sqrt(zeta * zeta - 1);
      const r1 = -zeta * wn + s;
      const r2 = -zeta * wn - s;
      const c2 = (r1 - v0) / (r1 - r2);
      const c1 = 1 - c2;
      disp = c1 * Math.exp(r1 * tReal) + c2 * Math.exp(r2 * tReal);
    } else {
      disp = Math.exp(-wn * tReal) * (1 + (wn - v0) * tReal);
    }
    const raw = 1 - disp;
    // Мягкая подгонка хвоста на x > 0.85, чтобы в x=1 гарантированно прийти к 1.0
    const endBlend = x > 0.85 ? (x - 0.85) / 0.15 : 0;
    return raw * (1 - endBlend * endBlend) + endBlend * endBlend;
  }

  function evalCurve(t, kind, opts) {
    if (kind === 'hold' || kind === 'step') return 0;
    const x = clamp(t, 0, 1);
    if (kind === 'ease_in') return x * x;
    if (kind === 'ease_out') return 1 - (1 - x) * (1 - x);
    if (kind === 'ease_in_out') return x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2;
    if (kind === 'cubic_bezier') return evalCubicBezier(x, opts && opts.bezier);
    if (kind === 'spring') return evalSpring(x, opts && opts.spring);
    return x;
  }

  /* ---------- Временной диапазон и режимы повторения (Looping) ---------- */
  function mapLoopTime(tSec, cfg) {
    const tNum = Number(tSec);
    if (!Number.isFinite(tNum)) return { active: false, t: 0, norm: 0 };
    const start = Number.isFinite(Number(cfg.startSec)) ? Math.max(0, Number(cfg.startSec)) : 0;
    const dur = Math.max(0.01, Number.isFinite(Number(cfg.duration)) ? Number(cfg.duration) : 4);
    const delay = Math.max(0, Number.isFinite(Number(cfg.delaySec)) ? Number(cfg.delaySec) : 0.5);
    const loopMode = LOOP_MODES.includes(cfg.loopMode) ? cfg.loopMode : 'loop';

    const local = tNum - start;
    if (local < 0) return { active: false, t: 0, norm: 0 };

    if (loopMode === 'infinite') {
      return { active: true, t: local, norm: (local % dur) / dur };
    }
    if (loopMode === 'once') {
      if (local > dur) return { active: false, t: dur, norm: 1 };
      return { active: true, t: local, norm: local / dur };
    }
    if (loopMode === 'ping_pong') {
      const period2 = dur * 2;
      const m = ((local % period2) + period2) % period2;
      const tWrapped = m <= dur ? m : period2 - m;
      return { active: true, t: tWrapped, norm: tWrapped / dur };
    }
    if (loopMode === 'repeat_delay') {
      const periodD = dur + delay;
      const m = ((local % periodD) + periodD) % periodD;
      if (m > dur) return { active: true, t: dur, norm: 1, inDelay: true };
      return { active: true, t: m, norm: m / dur };
    }
    // 'loop'
    const m = ((local % dur) + dur) % dur;
    return { active: true, t: m, norm: m / dur };
  }

  /* ---------- Огибающие движения (Envelopes: Fade, Hold, ADSR) ---------- */
  function evalEnvelope(tLocal, dur, envCfg) {
    const e = envCfg && typeof envCfg === 'object' ? envCfg : {};
    const type = ENVELOPE_TYPES.includes(e.type) ? e.type : 'none';
    const base = Number.isFinite(Number(e.baseLevel)) ? Number(e.baseLevel) : 0;
    const peak = Number.isFinite(Number(e.maxLevel)) ? Number(e.maxLevel) : 1;
    if (type === 'none') return 1;

    const curve = CURVE_TYPES.includes(e.curve) ? e.curve : 'linear';
    const d = Math.max(0.01, dur);
    const t = clamp(tLocal, 0, d);
    const att = clamp(e.attack == null ? 0.4 : e.attack, 0.001, d);
    const dec = clamp(e.decay == null ? 0.3 : e.decay, 0.001, d);
    const sus = clamp(e.sustain == null ? 0.7 : e.sustain, 0, 1);
    const rel = clamp(e.release == null ? 0.4 : e.release, 0.001, d);

    let level = 1;
    if (type === 'hold') {
      level = t >= 0 && t <= d ? 1 : 0;
    } else if (type === 'fade_in') {
      level = t < att ? evalCurve(t / att, curve, e) : 1;
    } else if (type === 'fade_out') {
      const startRel = Math.max(0, d - rel);
      level = t > startRel ? 1 - evalCurve((t - startRel) / rel, curve, e) : 1;
    } else if (type === 'fade_in_out') {
      const a = Math.min(att, d * 0.5);
      const r = Math.min(rel, d * 0.5);
      if (t < a) level = evalCurve(t / a, curve, e);
      else if (t > d - r) level = 1 - evalCurve((t - (d - r)) / r, curve, e);
      else level = 1;
    } else if (type === 'adsr') {
      const relStart = Math.max(att + dec, d - rel);
      if (t < att) {
        level = evalCurve(t / att, curve, e);
      } else if (t < att + dec) {
        level = 1 - (1 - sus) * evalCurve((t - att) / dec, curve, e);
      } else if (t <= relStart) {
        level = sus;
      } else {
        const startLvl = relStart > att + dec ? sus : 1 - (1 - sus) * clamp((relStart - att) / dec, 0, 1);
        level = startLvl * (1 - evalCurve((t - relStart) / Math.max(0.001, d - relStart), curve, e));
      }
    }
    return base + (peak - base) * clamp(level, 0, 1);
  }

  /* ---------- Нормализация процедурной дорожки ---------- */
  function normalizeProceduralTrack(raw) {
    const src = raw && typeof raw === 'object' ? raw : {};
    return {
      name: typeof src.name === 'string' ? src.name.trim().slice(0, 40) : '',
      enabled: src.enabled !== false,
      type: MOTION_TYPES.includes(src.type) ? src.type : 'sine',
      blend: BLEND_MODES.includes(src.blend) ? src.blend : 'add',
      frequency: clamp(src.frequency == null ? 1 : src.frequency, 0.01, 30),
      amplitude: Number.isFinite(Number(src.amplitude)) ? Number(src.amplitude) : 0.25,
      offset: Number.isFinite(Number(src.offset)) ? Number(src.offset) : 0,
      phase: Number.isFinite(Number(src.phase)) ? Number(src.phase) : 0,
      asymmetry: clamp(src.asymmetry == null ? 0.5 : src.asymmetry, 0.05, 0.95),
      direction: Number(src.direction) < 0 ? -1 : 1,
      pulseWidth: clamp(src.pulseWidth == null ? 0.3 : src.pulseWidth, 0.05, 0.95),
      damping: clamp(src.damping == null ? 3.5 : src.damping, 0.1, 15),
      bounces: Math.max(1, Math.min(12, Math.round(Number(src.bounces) || 3))),
      startSec: Math.max(0, Number.isFinite(Number(src.startSec)) ? Number(src.startSec) : 0),
      duration: Math.max(0.1, Number.isFinite(Number(src.duration)) ? Number(src.duration) : 4),
      delaySec: Math.max(0, Number.isFinite(Number(src.delaySec)) ? Number(src.delaySec) : 0.5),
      loopMode: LOOP_MODES.includes(src.loopMode) ? src.loopMode : 'loop',
      seed: Number.isFinite(Number(src.seed)) ? Math.round(Number(src.seed)) : 101,
      envelope: {
        type: src.envelope && ENVELOPE_TYPES.includes(src.envelope.type) ? src.envelope.type : 'none',
        attack: clamp(src.envelope && src.envelope.attack != null ? src.envelope.attack : 0.4, 0.01, 30),
        decay: clamp(src.envelope && src.envelope.decay != null ? src.envelope.decay : 0.3, 0.01, 30),
        sustain: clamp(src.envelope && src.envelope.sustain != null ? src.envelope.sustain : 0.7, 0, 1),
        release: clamp(src.envelope && src.envelope.release != null ? src.envelope.release : 0.4, 0.01, 30),
        baseLevel: Number.isFinite(Number(src.envelope && src.envelope.baseLevel)) ? Number(src.envelope.baseLevel) : 0,
        maxLevel: Number.isFinite(Number(src.envelope && src.envelope.maxLevel)) ? Number(src.envelope.maxLevel) : 1,
        curve: src.envelope && CURVE_TYPES.includes(src.envelope.curve) ? src.envelope.curve : 'linear'
      }
    };
  }

  /* ---------- Вычисление процедурного значения на времени tSec ---------- */
  function evalProceduralSignal(cfg, tSec) {
    const mapped = mapLoopTime(tSec, cfg);
    const t = mapped.t;
    const freq = cfg.frequency;
    const phase = cfg.phase;
    const u = t * freq + phase;
    const frac = u - Math.floor(u);

    let wave = 0;
    if (cfg.type === 'sine') {
      wave = Math.sin(u * Math.PI * 2);
    } else if (cfg.type === 'triangle') {
      const a = cfg.asymmetry;
      wave = frac < a ? (-1 + (2 * frac) / a) : (1 - (2 * (frac - a)) / (1 - a));
    } else if (cfg.type === 'sawtooth') {
      wave = (frac * 2 - 1) * cfg.direction;
    } else if (cfg.type === 'pulse') {
      wave = frac < cfg.pulseWidth ? 1 : 0;
    } else if (cfg.type === 'bounce') {
      const n = mapped.norm;
      wave = Math.exp(-cfg.damping * n) * Math.abs(Math.sin(Math.PI * cfg.bounces * n));
    } else if (cfg.type === 'smooth_noise') {
      wave = smoothNoise1D(u, cfg.seed);
    } else if (cfg.type === 'stepped_random') {
      wave = hash1D(Math.floor(u), cfg.seed) * 2 - 1;
    } else if (cfg.type === 'hold') {
      wave = 1;
    }
    if (mapped.inDelay) wave = 0;

    const env = evalEnvelope(t, cfg.duration, cfg.envelope);
    const val = cfg.offset + wave * cfg.amplitude * env;
    return { active: mapped.active, value: val, wave, env };
  }

  function combineSingle(baseVal, procCfg, tSec) {
    if (!procCfg || !procCfg.enabled) return baseVal;
    const sig = evalProceduralSignal(procCfg, tSec);
    if (!sig.active || !Number.isFinite(sig.value)) return baseVal;

    const p = sig.value;
    const b = Number.isFinite(Number(baseVal)) ? Number(baseVal) : 0;
    if (procCfg.blend === 'replace' || procCfg.blend === 'override') {
      return p;
    }
    if (procCfg.blend === 'multiply') {
      return b * p;
    }
    if (procCfg.blend === 'modulate') {
      return b * (1 + p);
    }
    // 'add'
    return b + p;
  }

  // Поддерживает как одиночный процедурный слой, так и массив слоёв на один параметр.
  // Семантика: последний активный слой с blend === 'override' перекрывает keyframes и все остальные слои.
  function combineValues(baseVal, procEntry, tSec) {
    if (!procEntry) return baseVal;
    if (!Array.isArray(procEntry)) return combineSingle(baseVal, procEntry, tSec);
    if (!procEntry.length) return baseVal;

    // 1. Приоритет override: последний активный override перекрывает всё.
    for (let i = procEntry.length - 1; i >= 0; i -= 1) {
      const layer = procEntry[i];
      if (layer && layer.enabled && layer.blend === 'override') {
        const sig = evalProceduralSignal(layer, tSec);
        if (sig.active && Number.isFinite(sig.value)) return sig.value;
      }
    }

    // 2. Последовательное применение обычных слоёв.
    let acc = Number.isFinite(Number(baseVal)) ? Number(baseVal) : 0;
    for (let i = 0; i < procEntry.length; i += 1) {
      acc = combineSingle(acc, procEntry[i], tSec);
    }
    return acc;
  }

  /* ---------- BPM Синхронизация ---------- */
  function normalizeBpm(raw) {
    const src = raw && typeof raw === 'object' ? raw : {};
    return {
      enabled: Boolean(src.enabled),
      bpm: clamp(src.bpm == null ? 120 : src.bpm, 40, 240),
      beatsPerBar: Math.max(2, Math.min(8, Math.round(Number(src.beatsPerBar) || 4))),
      division: clamp(src.division == null ? 1 : src.division, 0.25, 4),
      snap: Boolean(src.snap)
    };
  }

  function snapFrameToBpm(frameIdx, fps, bpmCfg) {
    if (!bpmCfg || !bpmCfg.enabled || !bpmCfg.snap) return Math.max(0, Math.round(frameIdx));
    const stepSec = (60 / bpmCfg.bpm) / bpmCfg.division;
    const stepFrames = Math.max(1, stepSec * Math.max(1, fps));
    return Math.max(0, Math.round(Math.round(frameIdx / stepFrames) * stepFrames));
  }

  /* ---------- 17 выразительных Motion Presets ---------- */
  const MOTION_PRESETS = [
    // Glitch Motion (5)
    { id: 'vhs_jitter', group: 'Glitch', name: 'VHS Jitter', effect: 'glitch.slice', param: 'offset', proc: { type: 'smooth_noise', blend: 'add', frequency: 6, amplitude: 18, offset: 0, loopMode: 'loop', seed: 11 } },
    { id: 'signal_instability', group: 'Glitch', name: 'Signal Instability', effect: 'glitch.sync_tear', param: 'tear_prob', proc: { type: 'pulse', blend: 'replace', frequency: 2, amplitude: 0.65, offset: 0.1, pulseWidth: 0.25, loopMode: 'loop', envelope: { type: 'adsr', attack: 0.2, decay: 0.3, sustain: 0.8, release: 0.4 } } },
    { id: 'rgb_oscillation', group: 'Glitch', name: 'RGB Oscillation', effect: 'glitch.rgb_split', param: 'rx', proc: { type: 'sine', blend: 'replace', frequency: 1.5, amplitude: 12, offset: 14, loopMode: 'ping_pong' } },
    { id: 'digital_breakdown', group: 'Glitch', name: 'Digital Breakdown', effect: 'glitch.bit_corrupt', param: 'intensity', proc: { type: 'stepped_random', blend: 'replace', frequency: 4, amplitude: 0.35, offset: 0.45, loopMode: 'loop', seed: 73 } },
    { id: 'horizontal_tear', group: 'Glitch', name: 'Horizontal Tear', effect: 'glitch.sync_tear', param: 'phase', proc: { type: 'sawtooth', blend: 'replace', frequency: 1, amplitude: 0.5, offset: 0.5, direction: 1, loopMode: 'loop' } },

    // Halftone Motion (4)
    { id: 'breathing_halftone', group: 'Halftone', name: 'Breathing Halftone', effect: 'halftone.am', param: 'cell', proc: { type: 'sine', blend: 'replace', frequency: 0.5, amplitude: 4, offset: 10, loopMode: 'loop' } },
    { id: 'expanding_dots', group: 'Halftone', name: 'Expanding Dots', effect: 'halftone.am', param: 'dot_gain', proc: { type: 'triangle', blend: 'replace', frequency: 0.5, amplitude: 0.45, offset: 0.45, asymmetry: 0.5, loopMode: 'loop', envelope: { type: 'fade_in_out', attack: 0.4, release: 0.4 } } },
    { id: 'radial_pulse', group: 'Halftone', name: 'Radial Pulse', effect: 'halftone.concentric', param: 'phase', proc: { type: 'sawtooth', blend: 'replace', frequency: 1, amplitude: 0.5, offset: 0.5, loopMode: 'loop' } },
    { id: 'oscillating_frequency', group: 'Halftone', name: 'Oscillating Frequency', effect: 'halftone.concentric', param: 'period', proc: { type: 'sine', blend: 'replace', frequency: 0.5, amplitude: 6, offset: 14, loopMode: 'ping_pong' } },

    // Print Motion (4)
    { id: 'ink_pulsation', group: 'Print', name: 'Ink Pulsation', effect: 'print.screen_print', param: 'ink_density', proc: { type: 'sine', blend: 'replace', frequency: 0.75, amplitude: 0.35, offset: 0.9, loopMode: 'loop' } },
    { id: 'registration_drift', group: 'Print', name: 'Registration Drift', effect: 'print.riso_multi', param: 'registration_x', proc: { type: 'triangle', blend: 'replace', frequency: 0.5, amplitude: 5, offset: 0, loopMode: 'ping_pong' } },
    { id: 'paper_imperfection', group: 'Print', name: 'Paper Imperfection', effect: 'print.letterpress', param: 'pressure_var', proc: { type: 'smooth_noise', blend: 'replace', frequency: 2.5, amplitude: 0.35, offset: 0.4, loopMode: 'loop', seed: 44 } },
    { id: 'print_pressure', group: 'Print', name: 'Print Pressure', effect: 'print.letterpress', param: 'pressure', proc: { type: 'bounce', blend: 'replace', frequency: 1, amplitude: 0.7, offset: 0.5, damping: 2.5, bounces: 3, loopMode: 'loop' } },

    // Illustration Motion (4)
    { id: 'sketch_reveal', group: 'Illustration', name: 'Sketch Reveal', effect: 'illustration.pen_ink', param: 'stroke_density', proc: { type: 'sawtooth', blend: 'replace', frequency: 0.25, amplitude: 0.65, offset: 0.7, loopMode: 'once', envelope: { type: 'fade_in', attack: 1.2, curve: 'ease_out' } } },
    { id: 'ink_flow', group: 'Illustration', name: 'Ink Flow', effect: 'illustration.pen_ink', param: 'line_weight', proc: { type: 'sine', blend: 'replace', frequency: 0.5, amplitude: 0.55, offset: 1.2, loopMode: 'loop' } },
    { id: 'graphite_pressure', group: 'Illustration', name: 'Graphite Pressure', effect: 'illustration.graphite', param: 'pressure', proc: { type: 'triangle', blend: 'replace', frequency: 0.5, amplitude: 0.45, offset: 0.8, loopMode: 'ping_pong' } },
    { id: 'charcoal_pulse', group: 'Illustration', name: 'Charcoal Pulse', effect: 'illustration.charcoal', param: 'darkness', proc: { type: 'pulse', blend: 'replace', frequency: 1, amplitude: 0.6, offset: 0.9, pulseWidth: 0.4, loopMode: 'loop', envelope: { type: 'adsr', attack: 0.2, decay: 0.25, sustain: 0.75, release: 0.35 } } }
  ];

  root.DSA_MOTION = {
    MOTION_TYPES,
    BLEND_MODES,
    LOOP_MODES,
    ENVELOPE_TYPES,
    CURVE_TYPES,
    MAX_LAYERS_PER_PARAM,
    MOTION_PRESETS,
    evalCurve,
    evalCubicBezier,
    evalSpring,
    evalEnvelope,
    mapLoopTime,
    normalizeProceduralTrack,
    evalProceduralSignal,
    combineValues,
    normalizeBpm,
    snapFrameToBpm
  };
})(typeof self !== 'undefined' ? self : this);
