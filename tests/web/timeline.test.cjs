'use strict';

/*
 * Таймлайн и сериализация анимации в .dstudio: добавление/удаление/перемещение/
 * дублирование ключевых кадров, 5 режимов интерполяции, мульти-дорожки,
 * неразрушающее вычисление Pipeline и обратная совместимость .dstudio.
 *
 *   node tests/web/timeline.test.cjs
 */
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');

const ROOT = path.join(__dirname, '..', '..');

function loadAppContext() {
  const context = {
    console,
    TextEncoder,
    TextDecoder,
    Uint8Array,
    Uint8ClampedArray,
    ArrayBuffer,
    Math,
    Date,
    crypto: {
      subtle: {
        digest: async (_alg, bytes) => {
          const buf = Buffer.from(bytes.buffer || bytes, bytes.byteOffset || 0, bytes.byteLength);
          return crypto.createHash('sha256').update(buf).digest();
        }
      }
    }
  };
  context.self = context;
  context.window = context;
  vm.createContext(context);
  for (const file of ['zip.js', 'blue-noise.js', 'algorithms.js', 'project.js', 'timeline.js']) {
    vm.runInContext(
      fs.readFileSync(path.join(ROOT, 'docs', 'app', file), 'utf8'),
      context,
      { filename: file }
    );
  }
  return context;
}

const ctx = loadAppContext();
const TL = ctx.DSA_TIMELINE;
const P = ctx.DSPROJECT;
const A = ctx.DSA;

let failures = 0;
let passes = 0;

function check(name, fn) {
  try {
    fn();
    passes += 1;
    console.log(`ok   ${name}`);
  } catch (error) {
    failures += 1;
    console.error(`FAIL ${name} — ${error.message}`);
  }
}

async function checkAsync(name, fn) {
  try {
    await fn();
    passes += 1;
    console.log(`ok   ${name}`);
  } catch (error) {
    failures += 1;
    console.error(`FAIL ${name} — ${error.message}`);
  }
}

check('ease и evalTrack: все 5 режимов (linear, ease_in, ease_out, ease_in_out, hold)', () => {
  assert.equal(TL.ease(0, 'linear'), 0);
  assert.equal(TL.ease(1, 'linear'), 1);
  assert.equal(TL.ease(0.5, 'linear'), 0.5);
  assert.equal(TL.ease(0.5, 'ease_in'), 0.25);
  assert.equal(TL.ease(0.5, 'ease_out'), 0.75);
  assert.equal(TL.ease(0.5, 'ease_in_out'), 0.5);
  assert.equal(TL.ease(0.8, 'hold'), 0);

  const holdTrack = [
    { frame: 0, value: 0.2, easing: 'hold' },
    { frame: 10, value: 0.9, easing: 'linear' }
  ];
  assert.equal(TL.evalTrack(holdTrack, 0), 0.2);
  assert.equal(TL.evalTrack(holdTrack, 5), 0.2);
  assert.equal(TL.evalTrack(holdTrack, 9), 0.2);
  assert.equal(TL.evalTrack(holdTrack, 10), 0.9);
  assert.equal(TL.evalTrack(holdTrack, 25), 0.9);
});

check('addKeyframe, moveKeyframe, duplicateKeyframe, removeKeyframe: сортировка и дедупликация', () => {
  const map = {};
  TL.addKeyframe(map, '1:strength', 10, 0.8, 'ease_in');
  TL.addKeyframe(map, '1:strength', 0, 0.1, 'linear');
  TL.addKeyframe(map, '1:strength', 10, 0.9, 'ease_out');
  assert.equal(map['1:strength'].length, 2);
  assert.equal(map['1:strength'][1].value, 0.9);

  TL.moveKeyframe(map, '1:strength', 10, 20);
  assert.deepEqual(Array.from(map['1:strength'].map((k) => k.frame)), [0, 20]);

  TL.duplicateKeyframe(map, '1:strength', 20, 21);
  assert.deepEqual(Array.from(map['1:strength'].map((k) => k.frame)), [0, 20, 21]);

  assert.equal(TL.removeKeyframe(map, '1:strength', 21), true);
  assert.equal(TL.removeKeyframe(map, '1:strength', 99), false);
  assert.deepEqual(Array.from(map['1:strength'].map((k) => k.frame)), [0, 20]);
});

check('normalizeTimeline: очищает некорректные данные и сохраняет hold', () => {
  const norm = TL.normalizeTimeline({
    fps: 120,
    maxSec: 0,
    loop: false,
    quality: 'original',
    tracks: {
      's1:amount': [
        { frame: 12, value: 0.8, easing: 'hold' },
        { frame: -1, value: 0.5, easing: 'linear' },
        { frame: 0, value: 'bad', easing: 'linear' },
        { frame: 0, value: 0.1, easing: 'unknown' }
      ],
      broken: 'not-an-array'
    }
  });
  assert.equal(norm.version, 1);
  assert.equal(norm.fps, 60);
  assert.equal(norm.maxSec, 1);
  assert.equal(norm.loop, false);
  assert.equal(norm.quality, 'original');
  assert.deepEqual(JSON.parse(JSON.stringify(norm.tracks)), {
    's1:amount': [
      { frame: 0, value: 0.1, easing: 'linear' },
      { frame: 12, value: 0.8, easing: 'hold' }
    ]
  });
});

check('importState: ремаппинг uidMap при открытии проекта и сохранение __tint:opacity', () => {
  TL.importState({
    fps: 24,
    maxSec: 8,
    loop: false,
    quality: 'high',
    tracks: {
      '5:strength': [{ frame: 0, value: 0.2, easing: 'ease_in' }],
      '__tint:opacity': [{ frame: 0, value: 0.5, easing: 'linear' }]
    }
  }, { '5': '1' });
  const exported = TL.exportState();
  assert.ok(exported.tracks['1:strength'], 'ключ шага должен перемапиться 5 -> 1');
  assert.ok(!exported.tracks['5:strength'], 'старый uid не должен остаться');
  assert.ok(exported.tracks['__tint:opacity'], '__tint:opacity не должен потеряться');
  assert.equal(TL.hasData(), true);
});

check('listAnimatableParams и evaluateStateAtFrame: мульти-дорожки, opacity, tint и реальный рендер Pipeline', () => {
  const pipeline = [
    {
      uid: 7,
      effect: 'dither.ordered',
      params: Object.assign(A.defaults('dither.ordered'), { strength: 0 }),
      opacity: 1,
      blend: 'normal',
      enabled: true,
      mask: null
    }
  ];
  const tint = { enabled: true, color: '#D94A7C', mode: 'color', opacity: 0.2 };
  const params = TL.listAnimatableParams(pipeline, A, tint);
  assert.ok(params.some((p) => p.key === '7:__opacity'));
  assert.ok(params.some((p) => p.key === '__tint:opacity'));
  assert.ok(params.some((p) => p.key === '7:strength'));

  const trackMap = {
    '7:strength': [
      { frame: 0, value: 0, easing: 'linear' },
      { frame: 10, value: 1, easing: 'linear' }
    ],
    '7:__opacity': [
      { frame: 0, value: 0.2, easing: 'linear' },
      { frame: 10, value: 1.0, easing: 'linear' }
    ],
    '__tint:opacity': [
      { frame: 0, value: 0.1, easing: 'linear' },
      { frame: 10, value: 0.8, easing: 'linear' }
    ]
  };

  const state0 = TL.evaluateStateAtFrame(pipeline, trackMap, 0, A, tint);
  const state10 = TL.evaluateStateAtFrame(pipeline, trackMap, 10, A, tint);

  assert.equal(pipeline[0].params.strength, 0);
  assert.equal(pipeline[0].opacity, 1);
  assert.equal(tint.opacity, 0.2);

  assert.equal(state0.pipeline[0].params.strength, 0);
  assert.equal(state0.pipeline[0].opacity, 0.2);
  assert.equal(state0.tint.opacity, 0.1);
  assert.equal(state10.pipeline[0].params.strength, 1);
  assert.equal(state10.pipeline[0].opacity, 1);
  assert.equal(state10.tint.opacity, 0.8);

  const src = {
    width: 16,
    height: 16,
    data: new Uint8ClampedArray(16 * 16 * 4)
  };
  for (let i = 0; i < src.data.length; i += 4) {
    const v = Math.round(((i / 4) % 16) * 16);
    src.data[i] = v;
    src.data[i + 1] = v;
    src.data[i + 2] = v;
    src.data[i + 3] = 255;
  }
  const out0 = A.applyPipeline(src, state0.pipeline, { scale: 1 });
  const out10 = A.applyPipeline(src, state10.pipeline, { scale: 1 });
  let diff = 0;
  for (let i = 0; i < out0.data.length; i += 1) {
    if (out0.data[i] !== out10.data[i]) diff += 1;
  }
  assert.ok(diff > 0, 'анимация параметров должна менять пиксели результата');
});

check('probeCodecs и estimateMemoryBytes работают без DOM', () => {
  const codecs = TL.probeCodecs();
  assert.equal(typeof codecs.mediaRecorder, 'boolean');
  assert.equal(typeof codecs.webCodecs, 'boolean');
  assert.ok(Array.isArray(codecs.supportedMimeTypes));
  assert.equal(TL.estimateMemoryBytes(1920, 1080, 10), 1920 * 1080 * 4 * 10);
});

check('resolvePreviewDimensions и resolveExportDimensions: 3 режима и сохранение пропорций', () => {
  assert.deepEqual(JSON.parse(JSON.stringify(TL.resolvePreviewDimensions(3840, 2160, 'preview'))), { width: 360, height: 203 });
  assert.deepEqual(JSON.parse(JSON.stringify(TL.resolvePreviewDimensions(3840, 2160, 'high'))), { width: 960, height: 540 });
  assert.deepEqual(JSON.parse(JSON.stringify(TL.resolvePreviewDimensions(3840, 2160, 'original'))), { width: 3840, height: 2160 });

  assert.deepEqual(JSON.parse(JSON.stringify(TL.resolveExportDimensions(3840, 2160, 'original'))), { width: 3840, height: 2160 });
  assert.deepEqual(JSON.parse(JSON.stringify(TL.resolveExportDimensions(3840, 2160, '1080p'))), { width: 1920, height: 1080 });
  assert.deepEqual(JSON.parse(JSON.stringify(TL.resolveExportDimensions(3840, 2160, '720p'))), { width: 1280, height: 720 });
  // Портрет: пропорции не растягиваются
  assert.deepEqual(JSON.parse(JSON.stringify(TL.resolveExportDimensions(1080, 1920, '720p'))), { width: 720, height: 1280 });
  // 4:3, 1:1, 3:2 и нечётный размер без даунскейла (без потери 1 пикселя)
  assert.deepEqual(JSON.parse(JSON.stringify(TL.resolveExportDimensions(1600, 1200, '1080p'))), { width: 1440, height: 1080 });
  assert.deepEqual(JSON.parse(JSON.stringify(TL.resolveExportDimensions(1200, 1200, '720p'))), { width: 720, height: 720 });
  assert.deepEqual(JSON.parse(JSON.stringify(TL.resolveExportDimensions(1500, 1000, '720p'))), { width: 1080, height: 720 });
  assert.deepEqual(JSON.parse(JSON.stringify(TL.resolveExportDimensions(900, 675, '720p'))), { width: 900, height: 675 });
});

check('createFrameCache: LRU-вытеснение и вызов close() для ImageBitmap', () => {
  const closed = [];
  const cache = TL.createFrameCache({ maxEntries: 2, maxBytes: 1024 * 1024 });
  cache.set('k1', { bytes: 100, bitmap: { close: () => closed.push('k1') } });
  cache.set('k2', { bytes: 100, bitmap: { close: () => closed.push('k2') } });
  cache.get('k1'); // k1 теперь свежий, k2 вытеснится первым
  cache.set('k3', { bytes: 100, bitmap: { close: () => closed.push('k3') } });
  assert.deepEqual(closed, ['k2']);
  assert.equal(cache.stats().entries, 2);
  cache.clear();
  assert.deepEqual(closed.sort(), ['k1', 'k2', 'k3']);
  assert.equal(cache.stats().entries, 0);
});

check('assessVideoMemory и estimateExportStats: оценка памяти и длительности', () => {
  const est = TL.estimateExportStats(1920, 1080, 60, 30);
  assert.equal(est.durationSec, 2);
  assert.ok(est.approxBytes > 0);
  assert.ok(est.approxRenderSec >= 1);

  const mem = TL.assessVideoMemory(3840, 2160, 48, 'original', 'original');
  assert.equal(mem.exportDims.width, 3840);
  assert.equal(mem.singleFrameBytes, 3840 * 2160 * 4);
  assert.ok(mem.warning, 'режим original на 4K должен предупреждать');
});

check('worker.js: render-frame применяет Pipeline + Tint и отбрасывает устаревшие id', () => {
  const messages = [];
  const wCtx = {
    console,
    performance: { now: () => 0 },
    Uint8ClampedArray,
    importScripts: (...files) => {
      for (const f of files) {
        vm.runInContext(fs.readFileSync(path.join(ROOT, 'docs', 'app', f), 'utf8'), wCtx, { filename: f });
      }
    },
    postMessage: (msg) => messages.push(msg)
  };
  wCtx.self = wCtx;
  vm.createContext(wCtx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'docs', 'app', 'worker.js'), 'utf8'), wCtx, { filename: 'worker.js' });

  const buf1 = new Uint8ClampedArray(4 * 4 * 4).fill(128).buffer;
  wCtx.onmessage({ data: { type: 'cancel', id: 10 } });
  wCtx.onmessage({ data: { type: 'render-frame', id: 5, width: 4, height: 4, buffer: buf1, steps: [] } });
  assert.equal(messages[0].type, 'dropped');

  const buf2 = new Uint8ClampedArray(4 * 4 * 4).fill(128).buffer;
  wCtx.onmessage({
    data: {
      type: 'render-frame',
      id: 11,
      width: 4,
      height: 4,
      buffer: buf2,
      steps: [{ effect: 'color.grayscale', params: { method: 'luma' }, enabled: true, opacity: 1, blend: 'normal' }],
      tint: { enabled: true, color: '#FF0000', mode: 'color', opacity: 0.5 }
    }
  });
  assert.equal(messages[1].type, 'frame-result');
  assert.equal(messages[1].id, 11);
  assert.equal(messages[1].width, 4);
  const outBytes = new Uint8ClampedArray(messages[1].buffer);
  assert.ok(outBytes[0] > outBytes[1], 'tint должен окрасить пиксели в красный');
});

(async () => {
  await checkAsync('проект .dstudio сохраняет и восстанавливает timeline (включая hold), а старые проекты без timeline читаются', async () => {
    const timeline = {
      fps: 24,
      maxSec: 6,
      loop: false,
      quality: 'original',
      tracks: {
        'step1:strength': [
          { frame: 0, value: 0.25, easing: 'hold' },
          { frame: 12, value: 0.75, easing: 'ease_in_out' }
        ]
      }
    };
    const archiveWithTl = await P.build({
      name: 'anim',
      pipeline: [{ uid: 'step1', effect: 'dither.ordered', params: { strength: 0.5 }, opacity: 1, blend: 'normal', enabled: true }],
      timeline
    });
    const loadedWithTl = await P.parse(archiveWithTl.bytes);
    assert.ok(loadedWithTl.timeline, 'timeline не восстановился из .dstudio');
    assert.equal(loadedWithTl.timeline.fps, 24);
    assert.equal(loadedWithTl.timeline.maxSec, 6);
    assert.equal(loadedWithTl.timeline.loop, false);
    assert.equal(loadedWithTl.timeline.quality, 'original');
    assert.equal(loadedWithTl.timeline.tracks['step1:strength'][0].easing, 'hold');

    const archiveLegacy = await P.build({
      name: 'legacy',
      pipeline: [{ uid: 'step1', effect: 'dither.ordered', params: { strength: 0.5 }, opacity: 1, blend: 'normal', enabled: true }]
    });
    const loadedLegacy = await P.parse(archiveLegacy.bytes);
    assert.equal(loadedLegacy.timeline, null);
  });

  console.log(`проверок пройдено: ${passes}`);
  if (failures) {
    console.error(`timeline tests: ${failures} failure(s)`);
    process.exit(1);
  }
  console.log('timeline tests: PASS');
})();
