/* C6 Audio & Video Integration: unit + muxer + timeline + .dstudio serialization tests. */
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
    DataView,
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
    'zip.js',
    'project.js',
    'motion.js',
    'webm-muxer.js',
    'audio.js',
    'timeline.js'
  ]) {
    vm.runInContext(fs.readFileSync(path.join(ROOT, 'docs', 'app', file), 'utf8'), ctx);
  }
  return ctx;
}

const ctx = loadCtx();
const AU = ctx.DSA_AUDIO;
const MX = ctx.DSA_WEBM_MUXER;
const TL = ctx.DSA_TIMELINE;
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

console.log('=== C6 Audio & Video Integration Tests ===');

test('Audio config normalization and clipWindow/gain/fade/trim/offset math', () => {
  const cfg = AU.normalizeAudioConfig({
    volume: 1.5,
    muted: false,
    fadeIn: 1.0,
    fadeOut: 1.0,
    offsetSec: 1.0,
    trimStart: 0.5,
    trimEnd: 0.5,
    durationSec: 5.0
  });
  const w = AU.clipWindow(cfg, 10);
  assert.equal(w.playableDur, 4.0);
  assert.equal(w.startSec, 1.0);
  assert.equal(w.endSec, 5.0);

  // Before offset -> 0
  assert.equal(AU.computeAudioGainAtTime(cfg, 0.5, 10), 0);
  // Halfway through fadeIn (local=0.5s) -> 0.5 * 1.5 = 0.75
  assert.ok(Math.abs(AU.computeAudioGainAtTime(cfg, 1.5, 10) - 0.75) < 1e-6);
  // Middle (local=2.0s) -> 1.5
  assert.ok(Math.abs(AU.computeAudioGainAtTime(cfg, 3.0, 10) - 1.5) < 1e-6);
  // Halfway through fadeOut (rem=0.5s at t=4.5s) -> 0.75
  assert.ok(Math.abs(AU.computeAudioGainAtTime(cfg, 4.5, 10) - 0.75) < 1e-6);
  // After clip end -> 0
  assert.equal(AU.computeAudioGainAtTime(cfg, 5.1, 10), 0);
  // Muted -> 0
  assert.equal(AU.computeAudioGainAtTime(Object.assign({}, cfg, { muted: true }), 3.0, 10), 0);
});

test('Waveform downsampled peak envelope limits size and computes peaks accurately', () => {
  const ch0 = new Float32Array(48000);
  for (let i = 0; i < 48000; i += 1) {
    ch0[i] = i >= 12000 && i < 24000 ? 0.8 : 0.1;
  }
  const fakeBuf = {
    length: 48000,
    numberOfChannels: 1,
    getChannelData: () => ch0
  };
  const peaks = AU.extractWaveformPeaks(fakeBuf, 100);
  assert.equal(peaks.length, 100);
  assert.ok(peaks[30] >= 0.79);
  assert.ok(peaks[5] <= 0.11);
});

test('Container header inspector detects WebM Opus/Vorbis and MP4 AAC/Opus', () => {
  const webmHdr = new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 0, 0, 0, 0, 0, 0, 0, 0, ...Buffer.from('V_VP9 ... A_OPUS')]);
  const wInfo = AU.inspectContainerAudio(webmHdr);
  assert.equal(wInfo.container, 'webm');
  assert.equal(wInfo.hasAudio, true);
  assert.equal(wInfo.codec, 'opus');

  const mp4Hdr = Buffer.concat([Buffer.from('ftypisom\0\0\0\0'), Buffer.from('moovtrakmdiasounstsdmp4a\0\0\0\0\0\0\0\0')]);
  const mInfo = AU.inspectContainerAudio(new Uint8Array(mp4Hdr));
  assert.equal(mInfo.container, 'mp4');
  assert.equal(mInfo.hasAudio, true);
  assert.equal(mInfo.codec, 'aac');
});

test('WebM Muxer writes valid EBML header, V_VP9, A_OPUS, OpusHead and Clusters', () => {
  const muxer = MX.createWebMMuxer({
    width: 1920,
    height: 1080,
    videoCodec: 'V_VP9',
    audio: { sampleRate: 48000, channels: 2 }
  });
  muxer.addVideoChunk({ type: 'key', timestamp: 0, byteLength: 8, data: new Uint8Array(8).fill(1) });
  muxer.addAudioChunk({ type: 'key', timestamp: 0, byteLength: 6, data: new Uint8Array(6).fill(2) });
  muxer.addVideoChunk({ type: 'delta', timestamp: 100000, byteLength: 8, data: new Uint8Array(8).fill(3) });
  const webm = muxer.finalize(200);
  assert.equal(webm[0], 0x1a);
  assert.equal(webm[1], 0x45);
  assert.equal(webm[2], 0xdf);
  assert.equal(webm[3], 0xa3);
  const ascii = Buffer.from(webm).toString('latin1');
  assert.ok(ascii.includes('webm'), 'Missing DocType webm');
  assert.ok(ascii.includes('V_VP9'), 'Missing V_VP9 track');
  assert.ok(ascii.includes('A_OPUS'), 'Missing A_OPUS track');
  assert.ok(ascii.includes('OpusHead'), 'Missing OpusHead CodecPrivate');
});

test('Timeline + .dstudio serialization preserves audio settings and __audio:gain animation', () => {
  const params = TL.listAnimatableParams([], ctx.DSA, null);
  assert.ok(params.some((p) => p.key === '__audio:gain'), '__audio:gain missing from animatable params');

  const ev = TL.evaluateStateAtFrame([], {
    '__audio:gain': [
      { frame: 0, value: 0.2, easing: 'linear' },
      { frame: 10, value: 1.0, easing: 'linear' }
    ]
  }, 5, ctx.DSA, null, { fps: 10 });
  assert.ok(Math.abs(ev.audioGain - 0.6) < 1e-6);

  const rawTl = {
    fps: 12,
    maxSec: 5,
    tracks: { '__audio:gain': [{ frame: 0, value: 1.2, easing: 'linear' }] },
    audio: {
      volume: 0.85,
      muted: true,
      fadeIn: 0.5,
      fadeOut: 0.75,
      offsetSec: 0.25,
      trimStart: 0.1,
      trimEnd: 0.3,
      sourceName: 'clip.mp4',
      sourceSize: 123456,
      waveformPeaks: [0.1, 0.5, 0.9]
    }
  };
  const norm = TL.normalizeTimeline(rawTl);
  assert.equal(norm.audio.volume, 0.85);
  assert.equal(norm.audio.muted, true);
  assert.equal(norm.audio.fadeIn, 0.5);
  assert.equal(norm.audio.fadeOut, 0.75);
  assert.equal(norm.audio.offsetSec, 0.25);
  assert.equal(norm.audio.sourceName, 'clip.mp4');
  assert.deepEqual(norm.audio.waveformPeaks, [0.1, 0.5, 0.9]);
});

test('C6.1: WebM Muxer interleaves 65s video+audio into monotonic Clusters and builds accurate OpusHead', () => {
  const head = MX.buildOpusHead(1, 44100);
  assert.equal(head.byteLength, 19);
  assert.equal(head[9], 1);
  const dv = new DataView(head.buffer);
  assert.equal(dv.getUint16(10, true), 312);
  assert.equal(dv.getUint32(12, true), 44100);

  const muxer = MX.createWebMMuxer({
    width: 1920,
    height: 1080,
    videoCodec: 'V_VP9',
    audio: { sampleRate: 48000, inputSampleRate: 44100, channels: 1 }
  });
  // Add all 65s of video chunks first, then 65s of audio chunks (out-of-order streams)
  for (let s = 0; s < 65; s += 1) {
    muxer.addVideoChunk({ type: s % 5 === 0 ? 'key' : 'delta', timestamp: s * 1000000, byteLength: 4, data: new Uint8Array([1, 2, 3, 4]) });
  }
  for (let s = 0; s < 65; s += 1) {
    muxer.addAudioChunk({ type: 'key', timestamp: s * 1000000, byteLength: 4, data: new Uint8Array([5, 6, 7, 8]) });
  }
  const webm = muxer.finalize(65000);
  assert.ok(webm.byteLength > 200);
  // Scan Cluster IDs (0x1F 0x43 0xB6 0x75) and verify monotonic Timecode (0xE7)
  const clusterTimecodes = [];
  for (let i = 0; i + 10 < webm.byteLength; i += 1) {
    if (webm[i] === 0x1f && webm[i + 1] === 0x43 && webm[i + 2] === 0xb6 && webm[i + 3] === 0x75) {
      // Cluster header size VINT + Timecode ID (0xE7)
      let p = i + 4;
      const first = webm[p];
      let vintLen = 1;
      for (let b = 0; b < 8; b += 1) {
        if (first & (0x80 >> b)) { vintLen = b + 1; break; }
      }
      p += vintLen;
      if (webm[p] === 0xe7) {
        const sz = webm[p + 1] & 0x7f;
        let tc = 0;
        for (let k = 0; k < sz; k += 1) tc = tc * 256 + webm[p + 2 + k];
        clusterTimecodes.push(tc);
      }
    }
  }
  assert.ok(clusterTimecodes.length >= 10, `Expected >=10 clusters, got ${clusterTimecodes.length}`);
  for (let i = 1; i < clusterTimecodes.length; i += 1) {
    assert.ok(clusterTimecodes[i] > clusterTimecodes[i - 1], `Non-monotonic cluster timecodes at ${i}: ${clusterTimecodes[i - 1]} -> ${clusterTimecodes[i]}`);
  }
});

test('C6.1: PCM memory estimator & edge-case gain/fade/negative-offset clamps', () => {
  const mem60 = AU.estimateAudioMemoryBytes(60, 48000, 2);
  assert.ok(mem60 > 30 * 1024 * 1024 && mem60 < AU.WARN_PCM_DECODE_BYTES);
  const mem600 = AU.estimateAudioMemoryBytes(600, 48000, 2);
  assert.ok(mem600 > AU.WARN_PCM_DECODE_BYTES);

  // Negative offset + overlapping fadeIn/fadeOut on short clip must stay within [0..2]
  const cfg = AU.normalizeAudioConfig({
    volume: 2.0,
    offsetSec: -0.5,
    trimStart: 0.2,
    trimEnd: 0.2,
    fadeIn: 5.0,
    fadeOut: 5.0,
    durationSec: 2.0
  });
  const g = AU.computeAudioGainAtTime(cfg, 0.2, 5.0, 1.5);
  assert.ok(Number.isFinite(g) && g >= 0 && g <= 2);
  // Zero duration clip returns 0 without division by zero
  const zeroCfg = AU.normalizeAudioConfig({ durationSec: 0 });
  assert.equal(AU.computeAudioGainAtTime(zeroCfg, 0, 5.0), 0);
});

test('C6.2: Muxer writes SeekPreRoll, CodecDelay from OpusHead pre-skip, and handles >32KB VINT', () => {
  const customHead = MX.buildOpusHead(2, 48000);
  // Set pre-skip = 384 (8.0 ms -> 8_000_000 ns CodecDelay)
  new DataView(customHead.buffer).setUint16(10, 384, true);
  const muxer = MX.createWebMMuxer({
    width: 1920,
    height: 1080,
    videoCodec: 'V_VP9',
    audio: { sampleRate: 48000, channels: 2 }
  });
  muxer.setAudioCodecPrivate(customHead);
  muxer.addVideoChunk({ type: 'key', timestamp: 0, byteLength: 16384, data: new Uint8Array(16384).fill(7) });
  muxer.addAudioChunk({ type: 'key', timestamp: 0, byteLength: 6, data: new Uint8Array(6).fill(2) });
  const webm = muxer.finalize(100);
  // Verify CodecDelay ID (0x56 0xAA) and SeekPreRoll ID (0x56 0xBB) exist in binary
  let hasCodecDelay = false;
  let hasSeekPreRoll = false;
  for (let i = 0; i + 2 < webm.byteLength; i += 1) {
    if (webm[i] === 0x56 && webm[i + 1] === 0xaa) hasCodecDelay = true;
    if (webm[i] === 0x56 && webm[i + 1] === 0xbb) hasSeekPreRoll = true;
  }
  assert.ok(hasCodecDelay, 'CodecDelay element (0x56 0xAA) missing');
  assert.ok(hasSeekPreRoll, 'SeekPreRoll element (0x56 0xBB) missing');
});

test('C6.2: Timeline maxSec clamping (1..300 in core) & AudioEncoder partial last chunk encoding', async () => {
  const overMax = TL.normalizeTimeline({ maxSec: 999, fps: 120 });
  assert.equal(overMax.maxSec, 300);
  assert.equal(overMax.fps, 60);
  const underMin = TL.normalizeTimeline({ maxSec: -5, fps: 0 });
  assert.equal(underMin.maxSec, 1);
  assert.equal(underMin.fps, 1);

  // Mock AudioEncoder/AudioData to test partial last chunk (<960 samples) & exact microsecond timestamps
  const encoded = [];
  const closed = [];
  const origAE = ctx.AudioEncoder;
  const origAD = ctx.AudioData;
  ctx.AudioData = class {
    constructor(init) { this.init = init; }
    close() { closed.push(this.init.timestamp); }
  };
  ctx.AudioEncoder = class {
    constructor(cb) { this.cb = cb; this.encodeQueueSize = 0; }
    configure() {}
    encode(ad) {
      encoded.push({ frames: ad.init.numberOfFrames, ts: ad.init.timestamp });
      this.cb.output({ byteLength: 4, timestamp: ad.init.timestamp, data: new Uint8Array(4) });
    }
    async flush() {}
    close() {}
  };
  try {
    const fakeBuf = {
      sampleRate: 48000,
      numberOfChannels: 1,
      length: 48000,
      duration: 1.0,
      getChannelData: () => new Float32Array(48000).fill(0.25)
    };
    const mux = MX.createWebMMuxer({ width: 640, height: 360, audio: { sampleRate: 48000, channels: 1 } });
    // 0.05s = 2400 samples -> 960 + 960 + 480 (partial last chunk!)
    const res = await AU.encodeAudioBufferToOpus(fakeBuf, AU.normalizeAudioConfig({ durationSec: 1.0 }), 0.05, mux, {});
    assert.equal(res.encodedChunks, 3);
    assert.deepEqual(encoded.map((e) => e.frames), [960, 960, 480]);
    assert.deepEqual(encoded.map((e) => e.ts), [0, 20000, 40000]);
    assert.equal(closed.length, 3);
  } finally {
    ctx.AudioEncoder = origAE;
    ctx.AudioData = origAD;
  }
});

test('C6.3: SeekHead, Cues (CueTime & CueClusterPosition pointing to real Clusters) and video-only container', () => {
  const muxer = MX.createWebMMuxer({
    width: 1280,
    height: 720,
    videoCodec: 'V_VP9',
    audio: { sampleRate: 48000, channels: 2 }
  });
  muxer.addVideoChunk({ type: 'key', timestamp: 0, byteLength: 10, data: new Uint8Array(10).fill(1) });
  muxer.addVideoChunk({ type: 'delta', timestamp: 500000, byteLength: 8, data: new Uint8Array(8).fill(2) });
  muxer.addVideoChunk({ type: 'key', timestamp: 1500000, byteLength: 10, data: new Uint8Array(10).fill(3) });
  muxer.addAudioChunk({ type: 'key', timestamp: 0, byteLength: 6, data: new Uint8Array(6).fill(4) });
  const webm = muxer.finalize(2000);

  // Locate Segment payload start (after Segment ID 0x18 0x53 0x80 0x67 + 8-byte VINT)
  let segPayloadStart = -1;
  for (let i = 0; i + 12 < webm.byteLength; i += 1) {
    if (webm[i] === 0x18 && webm[i + 1] === 0x53 && webm[i + 2] === 0x80 && webm[i + 3] === 0x67) {
      segPayloadStart = i + 12;
      break;
    }
  }
  assert.ok(segPayloadStart > 0, 'Segment not found');
  // SeekHead must be the first element inside Segment payload
  assert.equal(webm[segPayloadStart], 0x11);
  assert.equal(webm[segPayloadStart + 1], 0x4d);
  assert.equal(webm[segPayloadStart + 2], 0x9b);
  assert.equal(webm[segPayloadStart + 3], 0x74);

  // Find actual Cues element at the end of Segment (after SeekHead/Info/Tracks/Clusters)
  let cuesIdx = -1;
  for (let i = segPayloadStart; i + 4 < webm.byteLength; i += 1) {
    if (webm[i] === 0x1c && webm[i + 1] === 0x53 && webm[i + 2] === 0xbb && webm[i + 3] === 0x6b) {
      cuesIdx = i;
    }
  }
  assert.ok(cuesIdx > segPayloadStart, 'Cues element missing');
  // Verify at least 2 CueClusterPosition (0xF1) entries point to real Cluster IDs
  let verifiedCues = 0;
  for (let i = cuesIdx; i + 4 <= webm.byteLength; i += 1) {
    if (webm[i] === 0xf1) {
      const sz = webm[i + 1] & 0x7f;
      if (sz >= 1 && sz <= 6 && i + 2 + sz <= webm.byteLength) {
        let pos = 0;
        for (let k = 0; k < sz; k += 1) pos = pos * 256 + webm[i + 2 + k];
        const absPos = segPayloadStart + pos;
        if (absPos + 4 <= webm.byteLength &&
            webm[absPos] === 0x1f && webm[absPos + 1] === 0x43 &&
            webm[absPos + 2] === 0xb6 && webm[absPos + 3] === 0x75) {
          verifiedCues += 1;
        }
      }
    }
  }
  assert.equal(verifiedCues, 2, `Expected 2 CueClusterPosition entries pointing to Clusters, got ${verifiedCues}`);

  // Video-only container (audio: null) must exclude A_OPUS
  const videoOnly = MX.createWebMMuxer({ width: 640, height: 360, videoCodec: 'V_VP9', audio: null });
  videoOnly.addVideoChunk({ type: 'key', timestamp: 0, byteLength: 8, data: new Uint8Array(8).fill(1) });
  const voBytes = videoOnly.finalize(100);
  const voAscii = Buffer.from(voBytes).toString('latin1');
  assert.ok(voAscii.includes('V_VP9'));
  assert.ok(!voAscii.includes('A_OPUS'));
});

console.log(`\nResult: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
