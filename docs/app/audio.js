/* Dither Studio Web — C6 Audio Engine.
 *
 * Отвечает за:
 *  - нормализацию настроек аудиоклипа и расчёт gain/fade/trim/offset;
 *  - лёгкую инспекцию контейнеров MP4/WebM (кодек, каналы, sample rate, startOffset);
 *  - извлечение компактной peak waveform (без хранения всех сэмплов);
 *  - feature detection WebCodecs AudioEncoder (Opus) & VideoEncoder (VP9/VP8);
 *  - timestamp-driven кодирование аудио в Opus с backpressure и очисткой AudioData.
 */
(function (root) {
  'use strict';

  const DEFAULT_AUDIO = {
    enabled: true,
    muted: false,
    volume: 1,
    fadeIn: 0,
    fadeOut: 0,
    offsetSec: 0,
    trimStart: 0,
    trimEnd: 0,
    includeInExport: true
  };

  function clamp(v, min, max) {
    return v < min ? min : (v > max ? max : v);
  }

  function finiteOr(v, fallback) {
    const n = Number(v);
    return Number.isFinite(n) ? n : fallback;
  }

  function normalizeAudioConfig(raw) {
    const src = raw && typeof raw === 'object' ? raw : {};
    const trimStart = Math.max(0, finiteOr(src.trimStart, 0));
    const trimEnd = Math.max(0, finiteOr(src.trimEnd, 0));
    return {
      enabled: src.enabled === undefined ? true : Boolean(src.enabled),
      muted: Boolean(src.muted),
      volume: clamp(finiteOr(src.volume, 1), 0, 2),
      fadeIn: Math.max(0, finiteOr(src.fadeIn, 0)),
      fadeOut: Math.max(0, finiteOr(src.fadeOut, 0)),
      offsetSec: finiteOr(src.offsetSec, 0),
      trimStart,
      trimEnd,
      includeInExport: src.includeInExport === undefined ? true : Boolean(src.includeInExport),
      sourceName: typeof src.sourceName === 'string' ? src.sourceName.slice(0, 180) : '',
      sourceSize: Math.max(0, Math.round(finiteOr(src.sourceSize, 0))),
      codec: typeof src.codec === 'string' ? src.codec : '',
      sampleRate: Math.max(0, Math.round(finiteOr(src.sampleRate, 0))),
      channels: Math.max(0, Math.round(finiteOr(src.channels, 0))),
      durationSec: Math.max(0, finiteOr(src.durationSec, 0)),
      startOffsetSec: finiteOr(src.startOffsetSec, 0),
      waveformPeaks: Array.isArray(src.waveformPeaks)
        ? src.waveformPeaks.slice(0, 512).map((p) => clamp(finiteOr(p, 0), 0, 1))
        : null
    };
  }

  /* Эффективное окно аудио на шкале времени Timeline [activeStart, activeEnd]. */
  function clipWindow(cfg, timelineDurationSec) {
    const dur = Math.max(0, finiteOr(cfg.durationSec, timelineDurationSec));
    const trimStart = clamp(finiteOr(cfg.trimStart, 0), 0, dur);
    const trimEnd = clamp(finiteOr(cfg.trimEnd, 0), 0, Math.max(0, dur - trimStart));
    const playableDur = Math.max(0, dur - trimStart - trimEnd);
    const offset = finiteOr(cfg.offsetSec, 0);
    const startSec = Math.max(0, offset);
    const endSec = Math.min(timelineDurationSec, offset + playableDur);
    return { trimStart, trimEnd, playableDur, offset, startSec, endSec };
  }

  /* Расчёт мгновенного усиления (0..2) в момент timelineSec с учётом
   * mute, volume, trim, offset, fadeIn, fadeOut и опционального animatedGain. */
  function computeAudioGainAtTime(cfg, timelineSec, timelineDurationSec, animatedGain) {
    if (!cfg || cfg.enabled === false || cfg.muted) return 0;
    const w = clipWindow(cfg, timelineDurationSec);
    if (timelineSec < w.startSec || timelineSec >= w.endSec || w.playableDur <= 0) return 0;
    let gain = clamp(finiteOr(cfg.volume, 1), 0, 2);
    if (animatedGain != null && Number.isFinite(Number(animatedGain))) {
      gain *= clamp(Number(animatedGain), 0, 2);
    }
    const localTime = timelineSec - w.offset;
    if (cfg.fadeIn > 0 && localTime < cfg.fadeIn) {
      gain *= clamp(localTime / cfg.fadeIn, 0, 1);
    }
    const rem = w.playableDur - localTime;
    if (cfg.fadeOut > 0 && rem < cfg.fadeOut) {
      gain *= clamp(rem / cfg.fadeOut, 0, 1);
    }
    return clamp(gain, 0, 2);
  }

  /* Компактная пиковая огибающая (downsampled peak envelope) для отрисовки waveform. */
  function extractWaveformPeaks(audioBuffer, numBins) {
    if (!audioBuffer || !audioBuffer.length || !audioBuffer.numberOfChannels) return [];
    const bins = Math.max(16, Math.min(512, Math.round(Number(numBins) || 200)));
    const total = audioBuffer.length;
    const chCount = audioBuffer.numberOfChannels;
    const peaks = new Array(bins);
    const step = Math.max(1, Math.floor(total / bins));
    for (let b = 0; b < bins; b += 1) {
      const start = Math.floor((b * total) / bins);
      const end = Math.min(total, start + step);
      let maxVal = 0;
      const stride = Math.max(1, Math.floor((end - start) / 64));
      for (let c = 0; c < chCount; c += 1) {
        const ch = audioBuffer.getChannelData(c);
        for (let i = start; i < end; i += stride) {
          const v = Math.abs(ch[i]);
          if (v > maxVal) maxVal = v;
        }
      }
      peaks[b] = Number(clamp(maxVal, 0, 1).toFixed(4));
    }
    return peaks;
  }

  /* Лёгкий парсер заголовков MP4/ISOBMFF (ищет звуковой trak и кодек в stsd). */
  function inspectMp4AudioBytes(bytes) {
    const len = bytes.byteLength;
    const dv = new DataView(bytes.buffer, bytes.byteOffset, len);
    function tag4(pos) {
      return String.fromCharCode(bytes[pos], bytes[pos + 1], bytes[pos + 2], bytes[pos + 3]);
    }
    const info = { container: 'mp4', hasAudio: false, codec: '', sampleRate: 0, channels: 0, startOffsetSec: 0 };
    // Быстрый скан сигнатур звуковых атомов (mp4a, Opus, .mp3, soun) в переданном срезе заголовков
    for (let i = 0; i + 8 <= len; i += 1) {
      if (bytes[i] === 0x73 && bytes[i + 1] === 0x6f && bytes[i + 2] === 0x75 && bytes[i + 3] === 0x6e) {
        // 'soun' в hdlr
        info.hasAudio = true;
      }
      const t = tag4(i);
      if (t === 'mp4a' || t === 'Opus' || t === '.mp3' || t === 'ac-3' || t === 'ec-3') {
        info.hasAudio = true;
        if (!info.codec) {
          info.codec = t === 'mp4a' ? 'aac' : (t === '.mp3' ? 'mp3' : t.toLowerCase());
        }
        // В AudioSampleEntry: +16 байт после четырёхсимвольного типа идут channels (uint16) и sampleRate (uint32 16.16)
        if (i + 28 <= len) {
          const ch = dv.getUint16(i + 20, false);
          const sr = dv.getUint16(i + 28, false);
          if (ch >= 1 && ch <= 8 && !info.channels) info.channels = ch;
          if (sr >= 8000 && sr <= 192000 && !info.sampleRate) info.sampleRate = sr;
        }
      }
    }
    return info;
  }

  /* Лёгкий парсер заголовков WebM/Matroska (ищет TrackType=2, CodecID A_OPUS/A_VORBIS/A_AAC). */
  function inspectWebmAudioBytes(bytes) {
    const info = { container: 'webm', hasAudio: false, codec: '', sampleRate: 0, channels: 0, startOffsetSec: 0 };
    let text = '';
    const limit = Math.min(bytes.byteLength, 131072);
    for (let i = 0; i < limit; i += 1) {
      const b = bytes[i];
      text += (b >= 32 && b <= 126) ? String.fromCharCode(b) : ' ';
    }
    if (text.includes('A_OPUS')) {
      info.hasAudio = true;
      info.codec = 'opus';
    } else if (text.includes('A_VORBIS')) {
      info.hasAudio = true;
      info.codec = 'vorbis';
    } else if (text.includes('A_AAC')) {
      info.hasAudio = true;
      info.codec = 'aac';
    }
    return info;
  }

  function inspectContainerAudio(bytes) {
    if (!bytes || bytes.byteLength < 12) {
      return { container: 'unknown', hasAudio: false, codec: '', sampleRate: 0, channels: 0, startOffsetSec: 0 };
    }
    if (bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3) {
      return inspectWebmAudioBytes(bytes);
    }
    return inspectMp4AudioBytes(bytes);
  }

  function estimateAudioMemoryBytes(durationSec, sampleRate, channels) {
    const dur = Math.max(0, finiteOr(durationSec, 0));
    const sr = Math.max(8000, Math.round(finiteOr(sampleRate, 48000)));
    const ch = Math.max(1, Math.min(8, Math.round(finiteOr(channels, 2))));
    // Float32Array (4 bytes/sample) + 1.5x overhead для декодирования и ресемплинга
    return Math.round(dur * sr * ch * 4 * 1.5);
  }

  const MAX_PCM_DECODE_BYTES = 350 * 1024 * 1024;
  const WARN_PCM_DECODE_BYTES = 120 * 1024 * 1024;

  async function probeAudioFromFile(file, videoEl) {
    const meta = {
      hasAudio: false,
      codec: '',
      container: 'unknown',
      sampleRate: 0,
      channels: 0,
      durationSec: videoEl && Number.isFinite(videoEl.duration) ? videoEl.duration : 0,
      startOffsetSec: 0,
      estimatedPcmBytes: 0,
      memoryWarning: '',
      audioBuffer: null,
      waveformPeaks: []
    };
    if (!file) return meta;

    // 1. Читаем заголовок (первые 256 КБ) и хвост (последние 256 КБ, для MP4 с moov в конце)
    try {
      const headSlice = await file.slice(0, Math.min(file.size, 262144)).arrayBuffer();
      const headInfo = inspectContainerAudio(new Uint8Array(headSlice));
      Object.assign(meta, headInfo);
      if (!meta.hasAudio && file.size > 262144 && headInfo.container !== 'webm') {
        const tailStart = Math.max(0, file.size - 262144);
        const tailSlice = await file.slice(tailStart, file.size).arrayBuffer();
        const tailInfo = inspectMp4AudioBytes(new Uint8Array(tailSlice));
        if (tailInfo.hasAudio) {
          meta.hasAudio = true;
          if (tailInfo.codec) meta.codec = tailInfo.codec;
          if (tailInfo.sampleRate) meta.sampleRate = tailInfo.sampleRate;
          if (tailInfo.channels) meta.channels = tailInfo.channels;
        }
      }
    } catch (_e) { /* ignore container header errors */ }

    // 2. Оценка памяти до полного декодирования PCM через AudioContext
    meta.estimatedPcmBytes = estimateAudioMemoryBytes(meta.durationSec, meta.sampleRate || 48000, meta.channels || 2);
    if (meta.estimatedPcmBytes > MAX_PCM_DECODE_BYTES) {
      meta.memoryWarning = `Аудио слишком велико для PCM (${Math.round(meta.estimatedPcmBytes / (1024 * 1024))} МБ > лимита ${Math.round(MAX_PCM_DECODE_BYTES / (1024 * 1024))} МБ)`;
      return meta;
    }
    if (meta.estimatedPcmBytes > WARN_PCM_DECODE_BYTES) {
      meta.memoryWarning = `Крупный аудиобуфер (~${Math.round(meta.estimatedPcmBytes / (1024 * 1024))} МБ PCM)`;
    }
    const AudioCtx = typeof AudioContext !== 'undefined' ? AudioContext : (typeof webkitAudioContext !== 'undefined' ? webkitAudioContext : null);
    if (AudioCtx && file.size <= 250 * 1024 * 1024) {
      let ac = null;
      try {
        ac = new AudioCtx();
        const buf = await file.arrayBuffer();
        const decoded = await ac.decodeAudioData(buf);
        if (decoded && decoded.numberOfChannels > 0 && decoded.length > 0) {
          meta.hasAudio = true;
          meta.audioBuffer = decoded;
          meta.sampleRate = decoded.sampleRate || meta.sampleRate || 48000;
          meta.channels = decoded.numberOfChannels || meta.channels || 2;
          meta.durationSec = decoded.duration || meta.durationSec;
          meta.waveformPeaks = extractWaveformPeaks(decoded, 240);
        }
      } catch (_e) {
        // Файл без аудиодорожки или неподдерживаемый браузером аудиокодек
      } finally {
        if (ac && typeof ac.close === 'function') {
          try { await ac.close(); } catch (_e) { /* noop */ }
        }
      }
    }
    return meta;
  }

  /* Реальная проверка поддержки WebCodecs (VP9/VP8 + Opus). */
  async function probeAudioCapabilities(width, height, fps, channels) {
    const out = {
      webCodecsVideo: false,
      webCodecsAudio: false,
      videoCodec: null,
      audioCodec: null,
      opusSupported: false,
      vp9Supported: false,
      vp8Supported: false
    };
    const w = Math.max(2, Math.round(width || 640) & ~1);
    const h = Math.max(2, Math.round(height || 480) & ~1);
    const ch = Math.max(1, Math.min(2, Math.round(channels || 2)));

    if (typeof VideoEncoder !== 'undefined' && typeof VideoEncoder.isConfigSupported === 'function') {
      try {
        const vp9 = await VideoEncoder.isConfigSupported({ codec: 'vp09.00.10.08', width: w, height: h, framerate: fps || 12 });
        if (vp9 && vp9.supported) { out.vp9Supported = true; out.videoCodec = 'vp09.00.10.08'; }
      } catch (_e) { /* noop */ }
      try {
        const vp8 = await VideoEncoder.isConfigSupported({ codec: 'vp8', width: w, height: h, framerate: fps || 12 });
        if (vp8 && vp8.supported) { out.vp8Supported = true; if (!out.videoCodec) out.videoCodec = 'vp8'; }
      } catch (_e) { /* noop */ }
      out.webCodecsVideo = Boolean(out.videoCodec);
    }

    if (typeof AudioEncoder !== 'undefined' && typeof AudioEncoder.isConfigSupported === 'function') {
      try {
        const opus = await AudioEncoder.isConfigSupported({
          codec: 'opus',
          sampleRate: 48000,
          numberOfChannels: ch,
          bitrate: 128000
        });
        if (opus && opus.supported) {
          out.opusSupported = true;
          out.webCodecsAudio = true;
          out.audioCodec = 'opus';
        }
      } catch (_e) { /* noop */ }
    }
    return out;
  }

  /* Потоковое ресемплирование + gain/fade/trim + кодирование в Opus через AudioEncoder. */
  async function encodeAudioBufferToOpus(audioBuffer, cfg, timelineDurationSec, muxer, options) {
    const opts = options || {};
    const targetRate = 48000;
    const channels = Math.max(1, Math.min(2, audioBuffer ? audioBuffer.numberOfChannels : 2));
    const totalOutSamples = Math.max(0, Math.round(timelineDurationSec * targetRate));
    if (!audioBuffer || totalOutSamples <= 0 || typeof AudioEncoder === 'undefined' || typeof AudioData === 'undefined') {
      return { encodedChunks: 0 };
    }

    const srcRate = audioBuffer.sampleRate || 48000;
    const rateRatio = srcRate / targetRate;
    const srcChannels = [];
    for (let c = 0; c < channels; c += 1) {
      srcChannels.push(audioBuffer.getChannelData(Math.min(c, audioBuffer.numberOfChannels - 1)));
    }
    const w = clipWindow(cfg, timelineDurationSec);
    const frameSamples = 960; // 20 ms at 48 kHz

    let encodedChunks = 0;
    let encodeError = null;
    const encoder = new AudioEncoder({
      output: (chunk, metadata) => {
        encodedChunks += 1;
        muxer.addAudioChunk(chunk, metadata);
      },
      error: (err) => { encodeError = err; }
    });

    encoder.configure({
      codec: 'opus',
      sampleRate: targetRate,
      numberOfChannels: channels,
      bitrate: Number(opts.audioBitrate) || 128000
    });

    try {
      for (let pos = 0; pos < totalOutSamples; pos += frameSamples) {
        if (opts.isAborted && opts.isAborted()) break;
        if (encodeError) throw encodeError;
        while (encoder.encodeQueueSize > 16) {
          if (opts.isAborted && opts.isAborted()) break;
          await new Promise((r) => setTimeout(r, 8));
        }
        const count = Math.min(frameSamples, totalOutSamples - pos);
        const planar = new Float32Array(count * channels);
        for (let i = 0; i < count; i += 1) {
          const timelineSec = (pos + i) / targetRate;
          const animGain = typeof opts.getGainAtTime === 'function' ? opts.getGainAtTime(timelineSec) : null;
          const gain = computeAudioGainAtTime(cfg, timelineSec, timelineDurationSec, animGain);
          if (gain <= 0) continue;
          const srcSec = (timelineSec - w.offset) + w.trimStart;
          const srcIdxF = srcSec * srcRate;
          const idx0 = Math.floor(srcIdxF);
          if (idx0 < 0 || idx0 >= audioBuffer.length) continue;
          const idx1 = Math.min(audioBuffer.length - 1, idx0 + 1);
          const frac = srcIdxF - idx0;
          for (let c = 0; c < channels; c += 1) {
            const ch = srcChannels[c];
            const sample = ch[idx0] * (1 - frac) + ch[idx1] * frac;
            planar[c * count + i] = clamp(sample * gain, -1, 1);
          }
        }
        const timestampUs = Math.round((pos / targetRate) * 1e6);
        const audioData = new AudioData({
          format: 'f32-planar',
          sampleRate: targetRate,
          numberOfChannels: channels,
          numberOfFrames: count,
          timestamp: timestampUs,
          data: planar
        });
        encoder.encode(audioData);
        audioData.close();
      }
      await encoder.flush();
    } finally {
      try { encoder.close(); } catch (_e) { /* noop */ }
    }
    return { encodedChunks, sampleRate: targetRate, channels };
  }

  root.DSA_AUDIO = {
    DEFAULT_AUDIO,
    MAX_PCM_DECODE_BYTES,
    WARN_PCM_DECODE_BYTES,
    estimateAudioMemoryBytes,
    normalizeAudioConfig,
    clipWindow,
    computeAudioGainAtTime,
    extractWaveformPeaks,
    inspectContainerAudio,
    probeAudioFromFile,
    probeAudioCapabilities,
    encodeAudioBufferToOpus
  };
})(typeof self !== 'undefined' ? self : this);
