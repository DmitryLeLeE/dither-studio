/* Dither Studio Web — Timeline Editor, Streaming Video Engine & High Quality Export. */
(function (root) {
  'use strict';

  const VALID_EASINGS = {
    linear: true, ease_in: true, ease_out: true, ease_in_out: true, hold: true, cubic_bezier: true, spring: true
  };
  const VALID_QUALITIES = { preview: true, high: true, original: true };
  const DEFAULT_SETTINGS = { fps: 12, maxSec: 4, loop: true, quality: 'preview' };
  const QUALITY_LIMITS = { preview: 360, high: 960, original: Infinity };

  function motionApi() {
    return root.DSA_MOTION || null;
  }

  function ease(t, kind, opts) {
    const M = motionApi();
    if (M && typeof M.evalCurve === 'function') return M.evalCurve(t, kind, opts);
    if (kind === 'hold') return 0;
    const x = Math.min(1, Math.max(0, Number(t) || 0));
    if (kind === 'ease_in') return x * x;
    if (kind === 'ease_out') return 1 - (1 - x) * (1 - x);
    if (kind === 'ease_in_out') return x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2;
    return x;
  }

  function evalTrack(keyframes, frameIdx) {
    if (!Array.isArray(keyframes) || !keyframes.length) return null;
    const sorted = keyframes.slice().sort((a, b) => a.frame - b.frame);
    if (frameIdx <= sorted[0].frame) return sorted[0].value;
    if (frameIdx >= sorted[sorted.length - 1].frame) return sorted[sorted.length - 1].value;
    for (let i = 0; i < sorted.length - 1; i += 1) {
      const a = sorted[i];
      const b = sorted[i + 1];
      if (frameIdx >= a.frame && frameIdx <= b.frame) {
        if (frameIdx === b.frame) return b.value;
        if (a.easing === 'hold') return a.value;
        const span = Math.max(1, b.frame - a.frame);
        const t = ease((frameIdx - a.frame) / span, a.easing, a);
        return a.value + (b.value - a.value) * t;
      }
    }
    return sorted[sorted.length - 1].value;
  }

  /* Ключевые кадры и процедурные дорожки принадлежат документу, а не открытому окну. */
  const tracks = {};
  const procedural = {};
  const settings = Object.assign({}, DEFAULT_SETTINGS);
  let bpmState = { enabled: false, bpm: 120, beatsPerBar: 4, division: 1, snap: false };
  let audioState = {
    enabled: true, muted: false, volume: 1, fadeIn: 0, fadeOut: 0,
    offsetSec: 0, trimStart: 0, trimEnd: 0, includeInExport: true,
    sourceName: '', sourceSize: 0, codec: '', sampleRate: 0, channels: 0,
    durationSec: 0, startOffsetSec: 0, waveformPeaks: null
  };
  function audioApi() { return root.DSA_AUDIO || null; }
  let lastTrackKey = null;

  function clampNumber(val, min, max) {
    let out = val;
    if (typeof min === 'number' && Number.isFinite(min)) out = Math.max(min, out);
    if (typeof max === 'number' && Number.isFinite(max)) out = Math.min(max, out);
    return out;
  }

  function normalizeTimeline(raw) {
    const src = raw && typeof raw === 'object' ? raw : {};
    const fpsNum = Number(src.fps);
    const maxSecNum = Number(src.maxSec);
    const fps = Number.isFinite(fpsNum) ? Math.max(1, Math.min(60, Math.round(fpsNum))) : DEFAULT_SETTINGS.fps;
    const maxSec = Number.isFinite(maxSecNum) ? Math.max(1, Math.min(300, Math.round(maxSecNum))) : DEFAULT_SETTINGS.maxSec;
    const loop = typeof src.loop === 'boolean' ? src.loop : DEFAULT_SETTINGS.loop;
    const quality = VALID_QUALITIES[src.quality] ? src.quality : DEFAULT_SETTINGS.quality;
    const outTracks = {};
    if (src.tracks && typeof src.tracks === 'object' && !Array.isArray(src.tracks)) {
      Object.keys(src.tracks).forEach((key) => {
        if (!key || typeof key !== 'string') return;
        const list = src.tracks[key];
        if (!Array.isArray(list)) return;
        const byFrame = new Map();
        list.forEach((kf) => {
          if (!kf || typeof kf !== 'object') return;
          const frame = Number(kf.frame);
          const value = Number(kf.value);
          if (!Number.isFinite(frame) || frame < 0 || !Number.isFinite(value)) return;
          const roundedFrame = Math.round(frame);
          const easing = VALID_EASINGS[kf.easing] ? kf.easing : 'linear';
          const item = { frame: roundedFrame, value, easing };
          if (easing === 'cubic_bezier' && Array.isArray(kf.bezier) && kf.bezier.length >= 4) {
            item.bezier = kf.bezier.slice(0, 4).map((n) => Number(n) || 0);
          }
          if (easing === 'spring' && kf.spring && typeof kf.spring === 'object') {
            item.spring = {
              stiffness: Number(kf.spring.stiffness) || 180,
              damping: Number(kf.spring.damping) || 14,
              mass: Number(kf.spring.mass) || 1,
              velocity: Number(kf.spring.velocity) || 0
            };
          }
          byFrame.set(roundedFrame, item);
        });
        if (byFrame.size) {
          outTracks[key] = Array.from(byFrame.values()).sort((a, b) => a.frame - b.frame);
        }
      });
    }
    const M = motionApi();
    const outProc = {};
    if (src.procedural && typeof src.procedural === 'object' && !Array.isArray(src.procedural)) {
      Object.keys(src.procedural).forEach((key) => {
        if (!key || typeof key !== 'string') return;
        const rawProc = src.procedural[key];
        if (!rawProc || typeof rawProc !== 'object') return;
        if (Array.isArray(rawProc)) {
          const list = rawProc
            .filter((item) => item && typeof item === 'object')
            .map((item) => (M ? M.normalizeProceduralTrack(item) : Object.assign({}, item)));
          if (list.length) outProc[key] = list;
        } else {
          outProc[key] = M ? M.normalizeProceduralTrack(rawProc) : Object.assign({}, rawProc);
        }
      });
    }
    const normBpm = M ? M.normalizeBpm(src.bpm) : Object.assign({ enabled: false, bpm: 120, beatsPerBar: 4, division: 1, snap: false }, src.bpm || {});
    const A = audioApi();
    const outObj = { version: 1, fps, maxSec, loop, quality, tracks: outTracks, procedural: outProc, bpm: normBpm };
    if (src.audio && typeof src.audio === 'object' && !Array.isArray(src.audio)) {
      outObj.audio = A ? A.normalizeAudioConfig(src.audio) : Object.assign({}, src.audio);
    }
    return outObj;
  }

  function hasData() {
    if (Object.keys(tracks).some((k) => Array.isArray(tracks[k]) && tracks[k].length > 0)) return true;
    if (Object.keys(procedural).length > 0) return true;
    if (bpmState && bpmState.enabled) return true;
    if (audioState && (audioState.sourceName || audioState.muted || audioState.volume !== 1 || audioState.fadeIn > 0 || audioState.fadeOut > 0 || audioState.offsetSec !== 0 || audioState.trimStart > 0 || audioState.trimEnd > 0)) return true;
    return settings.fps !== DEFAULT_SETTINGS.fps
      || settings.maxSec !== DEFAULT_SETTINGS.maxSec
      || settings.loop !== DEFAULT_SETTINGS.loop
      || settings.quality !== DEFAULT_SETTINGS.quality;
  }

  function exportState() {
    return normalizeTimeline({
      fps: settings.fps,
      maxSec: settings.maxSec,
      loop: settings.loop,
      quality: settings.quality,
      tracks,
      procedural,
      bpm: bpmState,
      audio: audioState
    });
  }

  function remapTrackKey(key, uidMap) {
    if (!uidMap || typeof uidMap !== 'object' || key.startsWith('__')) return key;
    const idx = key.indexOf(':');
    if (idx <= 0) return key;
    const oldUid = key.slice(0, idx);
    const rest = key.slice(idx);
    return Object.prototype.hasOwnProperty.call(uidMap, oldUid) ? `${uidMap[oldUid]}${rest}` : key;
  }

  function importState(raw, uidMap) {
    const norm = normalizeTimeline(raw);
    settings.fps = norm.fps;
    settings.maxSec = norm.maxSec;
    settings.loop = norm.loop;
    settings.quality = norm.quality;
    bpmState = norm.bpm;
    const A = audioApi();
    audioState = A ? A.normalizeAudioConfig(norm.audio || {}) : Object.assign({}, audioState, norm.audio || {});
    Object.keys(tracks).forEach((k) => delete tracks[k]);
    Object.keys(norm.tracks).forEach((k) => {
      const targetKey = remapTrackKey(k, uidMap);
      tracks[targetKey] = norm.tracks[k].map((kf) => Object.assign({}, kf));
    });
    Object.keys(procedural).forEach((k) => delete procedural[k]);
    Object.keys(norm.procedural).forEach((k) => {
      const targetKey = remapTrackKey(k, uidMap);
      const entry = norm.procedural[k];
      procedural[targetKey] = Array.isArray(entry)
        ? entry.map((item) => Object.assign({}, item))
        : Object.assign({}, entry);
    });
    lastTrackKey = null;
    return exportState();
  }

  function addKeyframe(trackMap, key, frame, value, easing, curveOpts) {
    if (!trackMap || !key) return null;
    const f = Math.max(0, Math.round(Number(frame) || 0));
    const v = Number(value);
    if (!Number.isFinite(v)) return null;
    const e = VALID_EASINGS[easing] ? easing : 'linear';
    const next = (trackMap[key] || []).filter((k) => k.frame !== f);
    const item = { frame: f, value: v, easing: e };
    if (e === 'cubic_bezier' && curveOpts && Array.isArray(curveOpts.bezier)) {
      item.bezier = curveOpts.bezier.slice(0, 4).map((n) => Number(n) || 0);
    }
    if (e === 'spring' && curveOpts && curveOpts.spring) {
      item.spring = Object.assign({}, curveOpts.spring);
    }
    next.push(item);
    next.sort((a, b) => a.frame - b.frame);
    trackMap[key] = next;
    return item;
  }

  function removeKeyframe(trackMap, key, frame) {
    if (!trackMap || !key || !Array.isArray(trackMap[key])) return false;
    const f = Math.round(Number(frame));
    const before = trackMap[key].length;
    const next = trackMap[key].filter((k) => k.frame !== f);
    if (next.length === before) return false;
    if (next.length) trackMap[key] = next;
    else delete trackMap[key];
    return true;
  }

  function moveKeyframe(trackMap, key, fromFrame, toFrame) {
    if (!trackMap || !key || !Array.isArray(trackMap[key])) return null;
    const from = Math.round(Number(fromFrame));
    const to = Math.max(0, Math.round(Number(toFrame) || 0));
    const existing = trackMap[key].find((k) => k.frame === from);
    if (!existing) return null;
    if (from === to) return existing;
    const next = trackMap[key].filter((k) => k.frame !== from && k.frame !== to);
    const moved = { frame: to, value: existing.value, easing: existing.easing };
    next.push(moved);
    next.sort((a, b) => a.frame - b.frame);
    trackMap[key] = next;
    return moved;
  }

  function duplicateKeyframe(trackMap, key, fromFrame, toFrame) {
    if (!trackMap || !key || !Array.isArray(trackMap[key])) return null;
    const from = Math.round(Number(fromFrame));
    const existing = trackMap[key].find((k) => k.frame === from);
    if (!existing) return null;
    return addKeyframe(trackMap, key, toFrame, existing.value, existing.easing);
  }

  function listAnimatableParams(pipeline, A, tint) {
    const out = [];
    function walk(list) {
      if (!Array.isArray(list)) return;
      list.forEach((step) => {
        if (!step) return;
        if (step.kind === 'group' || (Array.isArray(step.children) && !step.effect)) {
          const gLabel = step.name || label('Группа');
          out.push({
            key: `${step.uid}:__opacity`,
            label: `${gLabel} · ${label('Непрозрачность')}`,
            min: 0,
            max: 1,
            step: 0.01,
            isInt: false,
            current: step.opacity == null ? 1 : step.opacity
          });
          walk(step.children);
          return;
        }
        if (!A || !A.effects) return;
        const eff = A.effects[step.effect];
        if (!eff) return;
        const effName = label(eff.name);
        (eff.params || []).forEach((p) => {
          if (p.type !== 'range' && p.type !== 'int') return;
          out.push({
            key: `${step.uid}:${p.key}`,
            label: `${effName} · ${label(p.label)}`,
            min: p.min,
            max: p.max,
            step: p.step,
            isInt: p.type === 'int',
            current: step.params && step.params[p.key] != null ? step.params[p.key] : p.default
          });
        });
        out.push({
          key: `${step.uid}:__opacity`,
          label: `${effName} · ${label('Непрозрачность')}`,
          min: 0,
          max: 1,
          step: 0.01,
          isInt: false,
          current: step.opacity == null ? 1 : step.opacity
        });
      });
    }
    walk(pipeline);
    if (tint && tint.enabled) {
      out.push({
        key: '__tint:opacity',
        label: `${label('Тон')} · ${label('Непрозрачность')}`,
        min: 0,
        max: 1,
        step: 0.01,
        isInt: false,
        current: tint.opacity == null ? 0.35 : tint.opacity
      });
    }
    out.push({
      key: '__audio:gain',
      label: `${label('Аудио')} · ${label('Громкость')}`,
      min: 0,
      max: 2,
      step: 0.05,
      isInt: false,
      current: audioState && audioState.volume != null ? audioState.volume : 1
    });
    return out;
  }

  function isProcActive(procEntry) {
    if (!procEntry) return false;
    if (Array.isArray(procEntry)) return procEntry.some((item) => item && item.enabled);
    return Boolean(procEntry.enabled);
  }

  /* ---------- Многослойные процедурные дорожки (C4.2) ---------- */
  function getProcLayers(procMap, key) {
    if (!procMap || !key || !procMap[key]) return [];
    const entry = procMap[key];
    return Array.isArray(entry) ? entry : [entry];
  }

  function setProcLayers(procMap, key, list) {
    if (!procMap || !key) return [];
    const M = motionApi();
    const limit = M && M.MAX_LAYERS_PER_PARAM ? M.MAX_LAYERS_PER_PARAM : 32;
    const clean = (Array.isArray(list) ? list : [])
      .filter((item) => item && typeof item === 'object')
      .slice(0, limit)
      .map((item) => (M ? M.normalizeProceduralTrack(item) : Object.assign({}, item)));
    if (clean.length) procMap[key] = clean;
    else delete procMap[key];
    return clean;
  }

  function addProcLayer(procMap, key, rawLayer) {
    if (!procMap || !key) return -1;
    const M = motionApi();
    const limit = M && M.MAX_LAYERS_PER_PARAM ? M.MAX_LAYERS_PER_PARAM : 32;
    const cur = getProcLayers(procMap, key).slice();
    if (cur.length >= limit) return -1;
    const norm = M ? M.normalizeProceduralTrack(rawLayer) : Object.assign({}, rawLayer);
    cur.push(norm);
    setProcLayers(procMap, key, cur);
    return cur.length - 1;
  }

  function duplicateProcLayer(procMap, key, idx) {
    const cur = getProcLayers(procMap, key).slice();
    if (idx < 0 || idx >= cur.length) return -1;
    const M = motionApi();
    const limit = M && M.MAX_LAYERS_PER_PARAM ? M.MAX_LAYERS_PER_PARAM : 32;
    if (cur.length >= limit) return -1;
    const src = cur[idx];
    const copy = JSON.parse(JSON.stringify(src));
    if (copy.name) copy.name = `${copy.name} (копия)`.slice(0, 40);
    cur.splice(idx + 1, 0, M ? M.normalizeProceduralTrack(copy) : copy);
    setProcLayers(procMap, key, cur);
    return idx + 1;
  }

  function removeProcLayer(procMap, key, idx) {
    const cur = getProcLayers(procMap, key).slice();
    if (idx < 0 || idx >= cur.length) return false;
    cur.splice(idx, 1);
    setProcLayers(procMap, key, cur);
    return true;
  }

  function moveProcLayer(procMap, key, fromIdx, toIdx) {
    const cur = getProcLayers(procMap, key).slice();
    if (fromIdx < 0 || fromIdx >= cur.length || toIdx < 0 || toIdx >= cur.length || fromIdx === toIdx) return false;
    const [moved] = cur.splice(fromIdx, 1);
    cur.splice(toIdx, 0, moved);
    setProcLayers(procMap, key, cur);
    return true;
  }

  function resetProcLayer(procMap, key, idx, defaultDur) {
    const cur = getProcLayers(procMap, key).slice();
    if (idx < 0 || idx >= cur.length) return false;
    const M = motionApi();
    cur[idx] = M ? M.normalizeProceduralTrack({ enabled: true, duration: defaultDur || 4 }) : { enabled: true };
    setProcLayers(procMap, key, cur);
    return true;
  }

  /* Чистое вычисление временного состояния Pipeline и Tint на кадре frameIdx (Keyframes + Procedural). */
  function evaluateStateAtFrame(pipeline, trackMap, frameIdx, A, tint, opts) {
    const activeTracks = trackMap || {};
    const options = opts && typeof opts === 'object' ? opts : {};
    const activeProc = options.procedural && typeof options.procedural === 'object' ? options.procedural : {};
    const fps = Math.max(1, Number(options.fps) || settings.fps || 12);
    const tSec = frameIdx / fps;
    const M = motionApi();
    const trackKeys = Object.keys(activeTracks);
    const procKeys = Object.keys(activeProc);

    function evalSteps(list) {
      return (list || []).map((step) => {
        if (!step) return step;
        const isGrp = step.kind === 'group' || (Array.isArray(step.children) && !step.effect);
        if (isGrp) {
          const copy = Object.assign({}, step, { children: evalSteps(step.children) });
          if (trackKeys.length || procKeys.length) {
            const opKey = `${copy.uid}:__opacity`;
            const kfList = activeTracks[opKey];
            const procCfg = activeProc[opKey];
            const hasKf = Array.isArray(kfList) && kfList.length > 0;
            const hasProc = Boolean(M && isProcActive(procCfg));
            if (hasKf || hasProc) {
              let val = hasKf ? evalTrack(kfList, frameIdx) : (copy.opacity == null ? 1 : copy.opacity);
              if (hasProc) val = M.combineValues(val, procCfg, tSec);
              if (val != null && Number.isFinite(val)) copy.opacity = clampNumber(val, 0, 1);
            }
          }
          return copy;
        }
        const copy = Object.assign({}, step, { params: Object.assign({}, step.params) });
        if (!trackKeys.length && !procKeys.length) return copy;
        const eff = A && A.effects ? A.effects[copy.effect] : null;
        const uidPrefix = `${copy.uid}:`;
        const paramKeys = new Set();
        for (let i = 0; i < trackKeys.length; i += 1) {
          if (trackKeys[i].startsWith(uidPrefix)) paramKeys.add(trackKeys[i]);
        }
        for (let i = 0; i < procKeys.length; i += 1) {
          if (procKeys[i].startsWith(uidPrefix)) paramKeys.add(procKeys[i]);
        }

        paramKeys.forEach((tKey) => {
          const pKey = tKey.slice(uidPrefix.length);
          const list = activeTracks[tKey];
          const procCfg = activeProc[tKey];
          const hasKf = Array.isArray(list) && list.length > 0;
          const hasProc = Boolean(M && isProcActive(procCfg));
          if (!hasKf && !hasProc) return;

          if (pKey === '__opacity') {
            let val = hasKf ? evalTrack(list, frameIdx) : (copy.opacity == null ? 1 : copy.opacity);
            if (hasProc) val = M.combineValues(val, procCfg, tSec);
            if (val != null && Number.isFinite(val)) copy.opacity = clampNumber(val, 0, 1);
            return;
          }
          const meta = eff && Array.isArray(eff.params) ? eff.params.find((p) => p.key === pKey) : null;
          if (!meta || (meta.type !== 'range' && meta.type !== 'int')) return;
          let val = hasKf ? evalTrack(list, frameIdx) : (copy.params[pKey] != null ? copy.params[pKey] : meta.default);
          if (hasProc) val = M.combineValues(val, procCfg, tSec);
          if (val == null || !Number.isFinite(val)) return;
          const clamped = clampNumber(val, meta.min, meta.max);
          copy.params[pKey] = meta.type === 'int' ? Math.round(clamped) : clamped;
        });
        return copy;
      });
    }
    const evaluatedPipeline = evalSteps(pipeline);

    const evaluatedTint = tint ? Object.assign({}, tint) : null;
    if (evaluatedTint) {
      const list = activeTracks['__tint:opacity'];
      const procCfg = activeProc['__tint:opacity'];
      const hasKf = Array.isArray(list) && list.length > 0;
      const hasProc = Boolean(M && isProcActive(procCfg));
      if (hasKf || hasProc) {
        let tintVal = hasKf ? evalTrack(list, frameIdx) : (evaluatedTint.opacity == null ? 0.35 : evaluatedTint.opacity);
        if (hasProc) tintVal = M.combineValues(tintVal, procCfg, tSec);
        if (tintVal != null && Number.isFinite(tintVal)) {
          evaluatedTint.opacity = clampNumber(tintVal, 0, 1);
        }
      }
    }
    let evaluatedAudioGain = 1;
    const audioList = activeTracks['__audio:gain'];
    const audioProc = activeProc['__audio:gain'];
    const hasAudioKf = Array.isArray(audioList) && audioList.length > 0;
    const hasAudioProc = Boolean(M && isProcActive(audioProc));
    if (hasAudioKf || hasAudioProc) {
      let aVal = hasAudioKf ? evalTrack(audioList, frameIdx) : 1;
      if (hasAudioProc) aVal = M.combineValues(aVal, audioProc, tSec);
      if (aVal != null && Number.isFinite(aVal)) {
        evaluatedAudioGain = clampNumber(aVal, 0, 2);
      }
    }
    return { pipeline: evaluatedPipeline, tint: evaluatedTint, audioGain: evaluatedAudioGain };
  }

  /* ---------- Streaming Video Engine helpers (B2) ---------- */

  function resolvePreviewDimensions(srcW, srcH, quality) {
    const w = Math.max(1, Math.round(Number(srcW) || 1));
    const h = Math.max(1, Math.round(Number(srcH) || 1));
    const limit = QUALITY_LIMITS[quality] || QUALITY_LIMITS.preview;
    if (!Number.isFinite(limit) || Math.max(w, h) <= limit) {
      return { width: w, height: h };
    }
    const scale = limit / Math.max(w, h);
    return {
      width: Math.max(1, Math.round(w * scale)),
      height: Math.max(1, Math.round(h * scale))
    };
  }

  function resolveExportDimensions(srcW, srcH, preset) {
    const w = Math.max(1, Math.round(Number(srcW) || 1));
    const h = Math.max(1, Math.round(Number(srcH) || 1));
    if (!preset || preset === 'original') {
      return { width: w, height: h };
    }
    const box = preset === '720p' ? { w: 1280, h: 720 } : { w: 1920, h: 1080 };
    const scale = Math.min(1, box.w / Math.max(w, h), box.h / Math.min(w, h));
    if (scale >= 1) {
      return { width: w, height: h };
    }
    const rw = Math.max(2, Math.round(w * scale) & ~1);
    const rh = Math.max(2, Math.round(h * scale) & ~1);
    return { width: rw, height: rh };
  }

  function estimateMemoryBytes(width, height, frameCount) {
    const w = Math.max(0, Math.round(Number(width) || 0));
    const h = Math.max(0, Math.round(Number(height) || 0));
    const n = Math.max(0, Math.round(Number(frameCount) || 0));
    return w * h * 4 * n;
  }

  function assessVideoMemory(srcW, srcH, frameCount, quality, exportPreset) {
    const previewDims = resolvePreviewDimensions(srcW, srcH, quality);
    const exportDims = resolveExportDimensions(srcW, srcH, exportPreset || 'original');
    const singleFrameBytes = estimateMemoryBytes(exportDims.width, exportDims.height, 1);
    const workingBufferBytes = singleFrameBytes * 3; // source + worker + output
    const previewCacheBytes = Math.min(
      48 * 1024 * 1024,
      estimateMemoryBytes(previewDims.width, previewDims.height, Math.min(24, Math.max(1, frameCount || 1)))
    );
    const nav = typeof navigator !== 'undefined' ? navigator : null;
    const approxDeviceGb = nav && typeof nav.deviceMemory === 'number' && Number.isFinite(nav.deviceMemory)
      ? nav.deviceMemory
      : null;

    let warning = null;
    const exportPixels = exportDims.width * exportDims.height;
    if (exportPixels >= 3840 * 2160 && approxDeviceGb != null && approxDeviceGb <= 4) {
      warning = label('4K экспорт на устройстве с малым объёмом памяти может работать медленно; рекомендуется 1080p или 720p.');
    } else if (quality === 'original' && Math.max(srcW, srcH) > 1920) {
      warning = label('Режим Original Resolution для превью требует больше памяти и времени на кадр; для монтажа быстрее Preview.');
    }

    return {
      previewDims,
      exportDims,
      singleFrameBytes,
      workingBufferBytes,
      previewCacheBytes,
      approxDeviceGb,
      warning
    };
  }

  function estimateExportStats(width, height, frameCount, fps) {
    const pixels = Math.max(1, width * height);
    const frames = Math.max(1, frameCount);
    const safeFps = Math.max(1, fps);
    const durationSec = frames / safeFps;
    // Приблизительная оценка битрейта WebM ~0.12–0.25 бит/пиксель·сек (ориентир)
    const approxBytes = Math.round(pixels * 0.025 * frames);
    const approxRenderSec = Math.max(1, Math.round((pixels / (1280 * 720)) * frames * 0.12));
    return {
      durationSec,
      approxBytes,
      approxRenderSec
    };
  }

  function createFrameCache(opts) {
    const maxEntries = Math.max(1, (opts && opts.maxEntries) || 24);
    const maxBytes = Math.max(1024 * 1024, (opts && opts.maxBytes) || 48 * 1024 * 1024);
    const map = new Map();
    let totalBytes = 0;

    function disposeEntry(entry) {
      if (!entry) return;
      if (entry.bitmap && typeof entry.bitmap.close === 'function') {
        try { entry.bitmap.close(); } catch (_e) { /* noop */ }
      }
      entry.bitmap = null;
      entry.imageData = null;
    }

    function evictIfNeeded() {
      while (map.size > maxEntries || totalBytes > maxBytes) {
        const oldestKey = map.keys().next().value;
        if (oldestKey === undefined) break;
        const entry = map.get(oldestKey);
        map.delete(oldestKey);
        totalBytes -= entry ? entry.bytes : 0;
        disposeEntry(entry);
      }
    }

    return {
      get(key) {
        if (!map.has(key)) return null;
        const entry = map.get(key);
        map.delete(key);
        map.set(key, entry);
        return entry;
      },
      set(key, entry) {
        if (map.has(key)) {
          const prev = map.get(key);
          totalBytes -= prev ? prev.bytes : 0;
          disposeEntry(prev);
          map.delete(key);
        }
        const bytes = entry && Number.isFinite(entry.bytes) ? entry.bytes : 0;
        map.set(key, entry);
        totalBytes += bytes;
        evictIfNeeded();
      },
      clear() {
        for (const entry of map.values()) disposeEntry(entry);
        map.clear();
        totalBytes = 0;
      },
      stats() {
        return { entries: map.size, bytes: totalBytes, maxEntries, maxBytes };
      }
    };
  }

  function probeCodecs() {
    const candidates = [
      'video/webm;codecs=vp9',
      'video/webm;codecs=vp8',
      'video/webm',
      'video/mp4;codecs=avc1.42E01E',
      'video/mp4'
    ];
    const hasRecorder = typeof MediaRecorder !== 'undefined' && typeof MediaRecorder.isTypeSupported === 'function';
    const supported = hasRecorder
      ? candidates.filter((mime) => {
          try { return MediaRecorder.isTypeSupported(mime); } catch (_e) { return false; }
        })
      : [];
    return {
      mediaRecorder: typeof MediaRecorder !== 'undefined',
      webCodecs: typeof VideoEncoder !== 'undefined' && typeof VideoDecoder !== 'undefined',
      supportedMimeTypes: supported
    };
  }

  async function probeWebCodecsSupport(width, height, fps) {
    if (typeof VideoEncoder === 'undefined' || typeof VideoEncoder.isConfigSupported !== 'function') {
      return { available: false, codecs: [] };
    }
    const w = Math.max(2, Math.round(width || 640) & ~1);
    const h = Math.max(2, Math.round(height || 480) & ~1);
    const configs = [
      { codec: 'vp09.00.10.08', width: w, height: h, framerate: fps || 12 },
      { codec: 'vp8', width: w, height: h, framerate: fps || 12 },
      { codec: 'avc1.42E01E', width: w, height: h, framerate: fps || 12 }
    ];
    const codecs = [];
    for (const cfg of configs) {
      try {
        const res = await VideoEncoder.isConfigSupported(cfg);
        if (res && res.supported) codecs.push(cfg.codec);
      } catch (_e) { /* unsupported */ }
    }
    return { available: true, codecs };
  }

  const EASE_LABELS = {
    linear: 'Линейно',
    ease_in: 'Ускорение',
    ease_out: 'Замедление',
    ease_in_out: 'Плавно',
    hold: 'Ступень',
    cubic_bezier: 'Безье',
    spring: 'Пружина'
  };

  function label(text) {
    const i18n = typeof window !== 'undefined' ? window.DS_I18N : null;
    return i18n && typeof i18n.t === 'function' ? i18n.t(text) : text;
  }

  function markTouched() {
    if (typeof window === 'undefined' || !window.DSAPP || !window.DSAPP.state) return;
    window.DSAPP.state.touchedAt = Date.now();
    if (typeof window.DSAPP.updateActions === 'function') window.DSAPP.updateActions();
  }

  let refreshLabels = null;
  let langHooked = false;

  function hookLanguage() {
    if (langHooked || typeof window === 'undefined' || typeof window.addEventListener !== 'function') return;
    langHooked = true;
    window.addEventListener('ds-language', () => {
      if (typeof refreshLabels === 'function') refreshLabels();
    });
  }

  const TL_STATE_KEY = 'ds.tlState';
  const TL_HEIGHT_KEY = 'ds.tlHeight';

  function clampDockHeight(px) {
    const minH = 140;
    const maxH = Math.max(220, Math.round((typeof window !== 'undefined' ? window.innerHeight : 900) * 0.62));
    return Math.max(minH, Math.min(maxH, Math.round(Number(px) || 210)));
  }

  function applyDockState(dlg, nextState, persist) {
    const allowed = ['collapsed', 'compact', 'expanded'];
    const st = allowed.includes(nextState) ? nextState : 'compact';
    dlg.dataset.tlState = st;
    if (st === 'expanded') {
      const h = Math.max(320, Math.round((typeof window !== 'undefined' ? window.innerHeight : 900) * 0.48));
      dlg.style.setProperty('--tl-dock-h', `${clampDockHeight(h)}px`);
    } else if (st === 'compact') {
      let storedH = 210;
      try { storedH = Number(window.localStorage.getItem(TL_HEIGHT_KEY)) || 210; } catch (_) {}
      dlg.style.setProperty('--tl-dock-h', `${clampDockHeight(storedH)}px`);
    }
    const colBtn = dlg.querySelector('#tlCollapseBtn');
    const expBtn = dlg.querySelector('#tlExpandBtn');
    if (colBtn) {
      colBtn.textContent = st === 'collapsed' ? label('Развернуть') : label('Свернуть');
      colBtn.setAttribute('aria-expanded', String(st !== 'collapsed'));
    }
    if (expBtn) {
      expBtn.textContent = st === 'expanded' ? label('Компактно') : label('Полный');
      expBtn.setAttribute('aria-pressed', String(st === 'expanded'));
    }
    if (persist) {
      try { window.localStorage.setItem(TL_STATE_KEY, st); } catch (_) {}
    }
    if (typeof document !== 'undefined' && document.body) {
      const mobile = typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(max-width: 900px)').matches;
      document.body.classList.toggle('tl-mobile-expanded', Boolean(mobile && !dlg.hidden && st === 'expanded'));
    }
  }

  function openDock(dlg) {
    if (dlg) dlg.hidden = false;
  }

  function closeDock(dlg) {
    if (dlg && !dlg.hidden) {
      dlg.hidden = true;
      if (typeof dlg.onclose === 'function') dlg.onclose();
    }
  }

  function ensureDialog() {
    let dlg = document.getElementById('timelineDialog');
    if (dlg) return dlg;
    dlg = document.createElement('section');
    dlg.id = 'timelineDialog';
    dlg.className = 'tl-dock';
    dlg.hidden = true;
    dlg.dataset.tlState = 'compact';
    dlg.setAttribute('aria-labelledby', 'timelineTitle');
    dlg.innerHTML = `
      <div class="tl-resizer" id="tlResizer" role="separator" aria-orientation="horizontal" tabindex="0" aria-label="Высота Timeline" title="Потяните, чтобы изменить высоту Timeline (↑/↓)"></div>
      <div class="tl-dock-head">
        <div class="tl-dock-title-wrap">
          <h2 id="timelineTitle">Timeline</h2>
          <span class="tl-dock-pill" id="tlDockPlayState" data-playing="0">Пауза</span>
          <span class="tl-dock-counter" id="tlDockCounter">0.00с · 0 / 0</span>
        </div>
        <div class="tl-dock-head-acts">
          <button type="button" class="btn tiny secondary" id="tlDockPlayBtn" aria-label="Воспроизвести или остановить">Играть</button>
          <button type="button" class="btn tiny ghost" id="tlCollapseBtn" aria-expanded="true">Свернуть</button>
          <button type="button" class="btn tiny ghost" id="tlExpandBtn" aria-pressed="false">Полный</button>
          <button class="icon-btn" id="tlHeadClose" type="button" aria-label="Закрыть Timeline">✕</button>
        </div>
      </div>
      <div class="dialog-body tl-body">
        <div class="tl-toolbar">
          <button type="button" class="btn accent" id="tlLoadVideo">Загрузить видео</button>
          <button type="button" class="btn secondary" id="tlFromCurrent">Из текущего кадра</button>
          <label class="tl-field"><span>Качество</span>
            <select id="tlQuality" class="pselect" aria-label="Режим качества предпросмотра">
              <option value="preview">Preview (360px)</option>
              <option value="high">High Quality (960px)</option>
              <option value="original">Original Resolution</option>
            </select>
          </label>
          <label class="tl-field"><span>Кадров/с</span>
            <input type="number" id="tlFps" min="2" max="60" value="12">
          </label>
          <label class="tl-field"><span>Длительность (с)</span>
            <input type="number" id="tlMaxSec" min="1" max="180" value="4">
          </label>
          <label class="check"><input type="checkbox" id="tlLoop" checked>
            <span class="check-box"></span><span class="check-text">Повтор</span>
          </label>
          <input type="file" id="tlVideoInput" accept="video/*" hidden>
        </div>

        <p id="tlResInfo" class="tl-res-info">Источник не выбран · без звука</p>

        <div class="tl-preview is-empty" id="tlPreviewBox">
          <canvas id="tlPreview" class="tl-canvas" width="320" height="200" role="img" aria-label="Превью кадра"></canvas>
          <p class="tl-empty" id="tlPreviewEmpty">Загрузите видео или соберите кадры из текущего изображения</p>
        </div>

        <div class="tl-transport">
          <button type="button" class="btn tiny secondary" id="tlPrevFrame" aria-label="Предыдущий кадр">◀</button>
          <button type="button" class="btn tiny secondary" id="tlPlay">Играть</button>
          <button type="button" class="btn tiny ghost" id="tlStop" aria-label="Стоп">■</button>
          <button type="button" class="btn tiny secondary" id="tlNextFrame" aria-label="Следующий кадр">▶</button>
          <input type="range" id="tlScrub" min="0" max="0" value="0" aria-label="Позиция кадра">
          <span id="tlCounter" class="tl-counter">0.00с · 0 / 0</span>
        </div>

        <section class="tl-tracks-panel" aria-labelledby="tlTracksTitle">
          <div class="tl-ruler" id="tlRuler"></div>
          <div class="tl-tracks" id="tlTracksBox" role="list" aria-label="Дорожки анимации"></div>
        </section>

        <section class="tl-kf" aria-labelledby="tlKfTitle">
          <h3 id="tlKfTitle">Ключевые кадры — анимация параметров Pipeline</h3>
          <div class="tl-kf-row">
            <select id="tlParamKey" class="pselect tl-select" aria-label="Параметр"></select>
            <input type="number" id="tlKfVal" class="tl-num" step="any" placeholder="Значение" aria-label="Значение в текущем кадре">
            <select id="tlKfEase" class="pselect tl-select" aria-label="Сглаживание перехода">
              <option value="linear">Линейно</option>
              <option value="ease_in">Ускорение</option>
              <option value="ease_out">Замедление</option>
              <option value="ease_in_out">Плавно</option>
              <option value="hold">Ступень</option>
              <option value="cubic_bezier">Безье</option>
              <option value="spring">Пружина</option>
            </select>
          </div>
          <div id="tlCurveBezier" class="tl-curve-row" hidden>
            <label class="tl-field"><span>x1</span><input type="number" id="tlBzX1" class="tl-num" min="0" max="1" step="0.05" value="0.25"></label>
            <label class="tl-field"><span>y1</span><input type="number" id="tlBzY1" class="tl-num" min="-1" max="2" step="0.05" value="0.1"></label>
            <label class="tl-field"><span>x2</span><input type="number" id="tlBzX2" class="tl-num" min="0" max="1" step="0.05" value="0.25"></label>
            <label class="tl-field"><span>y2</span><input type="number" id="tlBzY2" class="tl-num" min="-1" max="2" step="0.05" value="1"></label>
            <svg id="tlBzPreview" class="tl-curve-svg" viewBox="0 0 64 36" width="64" height="36" aria-hidden="true"><path id="tlBzPath" d="M2,34 C18,30 18,2 62,2" fill="none" stroke="currentColor" stroke-width="2"/></svg>
          </div>
          <div id="tlCurveSpring" class="tl-curve-row" hidden>
            <label class="tl-field"><span>Жёсткость</span><input type="number" id="tlSpStiff" class="tl-num" min="10" max="1000" step="10" value="180"></label>
            <label class="tl-field"><span>Затухание</span><input type="number" id="tlSpDamp" class="tl-num" min="1" max="100" step="1" value="14"></label>
            <label class="tl-field"><span>Масса</span><input type="number" id="tlSpMass" class="tl-num" min="0.1" max="10" step="0.1" value="1"></label>
            <label class="tl-field"><span>Скорость</span><input type="number" id="tlSpVel" class="tl-num" min="-20" max="20" step="0.5" value="0"></label>
          </div>
          <div class="tl-kf-actions">
            <button type="button" class="btn tiny secondary" id="tlAddKf">+ Ключевой кадр</button>
            <button type="button" class="btn tiny secondary" id="tlDupKf">Дублировать → +1</button>
            <button type="button" class="btn tiny ghost" id="tlDelKf">Удалить кадр</button>
            <button type="button" class="btn tiny ghost" id="tlClearKf">Очистить трек</button>
          </div>
          <p id="tlKfList" class="tl-kf-list">Ключевых кадров нет.</p>
        </section>

        <details class="tl-motion-panel" id="tlMotionPanel">
          <summary>Процедурное движение, слои, огибающие и BPM-сетка</summary>
          <div class="tl-motion-presets">
            <label class="tl-field tl-preset-field"><span>Motion Preset</span>
              <select id="tlMotionPreset" class="pselect tl-select"></select>
            </label>
            <button type="button" class="btn tiny secondary" id="tlApplyPreset">К слою</button>
            <button type="button" class="btn tiny secondary" id="tlAddPresetLayer">+ Как слой</button>
          </div>
          <div class="tl-layer-bar">
            <label class="tl-field tl-layer-sel-wrap"><span>Слой</span>
              <select id="tlProcLayerSel" class="pselect tl-select"></select>
            </label>
            <label class="tl-field"><span>Имя</span>
              <input type="text" id="tlProcName" class="tl-num tl-name-in" maxlength="40" placeholder="Слой">
            </label>
            <button type="button" class="btn tiny secondary" id="tlProcAdd">+ Слой</button>
            <button type="button" class="btn tiny secondary" id="tlProcDup">Дубл.</button>
            <button type="button" class="btn tiny ghost" id="tlProcUp" title="Выше по порядку">↑</button>
            <button type="button" class="btn tiny ghost" id="tlProcDown" title="Ниже по порядку">↓</button>
            <button type="button" class="btn tiny ghost" id="tlProcReset">Сброс</button>
            <button type="button" class="btn tiny ghost" id="tlProcDel">Удалить</button>
          </div>
          <div class="tl-motion-grid">
            <label class="tl-check"><input type="checkbox" id="tlProcEnabled"> Вкл. процедурное движение</label>
            <label class="tl-field"><span>Движение</span>
              <select id="tlProcType" class="pselect">
                <option value="sine">Sine (синус)</option>
                <option value="triangle">Triangle (треугольник)</option>
                <option value="sawtooth">Sawtooth (пила)</option>
                <option value="pulse">Pulse (импульс)</option>
                <option value="bounce">Bounce (отскок)</option>
                <option value="smooth_noise">Smooth Noise</option>
                <option value="stepped_random">Stepped Random</option>
                <option value="hold">Hold (постоянно)</option>
              </select>
            </label>
            <label class="tl-field"><span>Режим</span>
              <select id="tlProcBlend" class="pselect">
                <option value="replace">Replace (замена)</option>
                <option value="add">Add (добавить)</option>
                <option value="multiply">Multiply (умножить)</option>
                <option value="modulate">Modulate (модуляция)</option>
                <option value="override">Override (приоритет)</option>
              </select>
            </label>
            <label class="tl-field"><span>Повтор</span>
              <select id="tlProcLoop" class="pselect">
                <option value="loop">Loop</option>
                <option value="ping_pong">Ping-Pong</option>
                <option value="repeat_delay">Repeat + Delay</option>
                <option value="once">Once</option>
                <option value="infinite">Infinite</option>
              </select>
            </label>
            <label class="tl-field"><span>Частота, Гц</span><input type="number" id="tlProcFreq" class="tl-num" min="0.05" max="30" step="0.05" value="1"></label>
            <label class="tl-field"><span>Амплитуда</span><input type="number" id="tlProcAmp" class="tl-num" step="0.05" value="0.25"></label>
            <label class="tl-field"><span>Смещение</span><input type="number" id="tlProcOffset" class="tl-num" step="0.05" value="0"></label>
            <label class="tl-field"><span>Фаза</span><input type="number" id="tlProcPhase" class="tl-num" min="-10" max="10" step="0.05" value="0"></label>
            <label class="tl-field"><span>Начало, с</span><input type="number" id="tlProcStart" class="tl-num" min="0" max="300" step="0.1" value="0"></label>
            <label class="tl-field"><span>Длит., с</span><input type="number" id="tlProcDur" class="tl-num" min="0.1" max="300" step="0.1" value="4"></label>
            <label class="tl-field"><span>Seed</span><input type="number" id="tlProcSeed" class="tl-num" min="0" max="2147483647" step="1" value="101"></label>
            <label class="tl-field"><span>Огибающая</span>
              <select id="tlEnvType" class="pselect">
                <option value="none">Нет</option>
                <option value="fade_in">Fade In</option>
                <option value="fade_out">Fade Out</option>
                <option value="fade_in_out">Fade In/Out</option>
                <option value="hold">Hold</option>
                <option value="adsr">ADSR</option>
              </select>
            </label>
            <label class="tl-field"><span>Attack, с</span><input type="number" id="tlEnvAtt" class="tl-num" min="0.01" max="30" step="0.05" value="0.4"></label>
            <label class="tl-field"><span>Release, с</span><input type="number" id="tlEnvRel" class="tl-num" min="0.01" max="30" step="0.05" value="0.4"></label>
          </div>
          <div class="tl-bpm-row">
            <label class="tl-check"><input type="checkbox" id="tlBpmEnabled"> BPM-сетка</label>
            <label class="tl-field"><span>BPM</span><input type="number" id="tlBpmVal" class="tl-num" min="40" max="240" step="1" value="120"></label>
            <label class="tl-field"><span>Доли</span>
              <select id="tlBpmDiv" class="pselect">
                <option value="1">1/4 (удар)</option>
                <option value="2">1/8</option>
                <option value="4">1/16</option>
                <option value="0.5">1/2</option>
              </select>
            </label>
            <label class="tl-check"><input type="checkbox" id="tlBpmSnap"> Snap к сетке</label>
            <button type="button" class="btn tiny ghost" id="tlProcDel">Убрать процедуру</button>
          </div>
        </details>

        <details class="tl-audio-panel" id="tlAudioPanel">
          <summary>Аудиодорожка — <span id="tlAudioSummary">нет аудио</span></summary>
          <div class="tl-audio-wave-wrap">
            <canvas id="tlAudioWave" class="tl-audio-wave" width="600" height="48" aria-label="Waveform аудиодорожки"></canvas>
          </div>
          <div class="tl-audio-grid">
            <label class="tl-check"><input type="checkbox" id="tlAudioMute"> Mute</label>
            <label class="tl-field"><span>Громкость</span>
              <input type="range" id="tlAudioVol" min="0" max="200" step="5" value="100">
              <span id="tlAudioVolVal" class="tl-audio-val">100%</span>
            </label>
            <label class="tl-field"><span>Смещение (с)</span>
              <input type="number" id="tlAudioOffset" min="-60" max="60" step="0.1" value="0">
            </label>
            <label class="tl-field"><span>Старт (с)</span>
              <input type="number" id="tlAudioTrimStart" min="0" max="600" step="0.1" value="0">
            </label>
            <label class="tl-field"><span>Конец (с)</span>
              <input type="number" id="tlAudioTrimEnd" min="0" max="600" step="0.1" value="0">
            </label>
            <label class="tl-field"><span>Fade In (с)</span>
              <input type="number" id="tlAudioFadeIn" min="0" max="30" step="0.1" value="0">
            </label>
            <label class="tl-field"><span>Fade Out (с)</span>
              <input type="number" id="tlAudioFadeOut" min="0" max="30" step="0.1" value="0">
            </label>
          </div>
        </details>

        <details class="tl-export-opts">
          <summary>Параметры экспорта видео</summary>
          <div class="tl-export-grid">
            <label class="tl-field"><span>Разрешение экспорта</span>
              <select id="tlExportRes" class="pselect">
                <option value="original">Original Resolution</option>
                <option value="1080p">1080p (до 1920×1080)</option>
                <option value="720p">720p (до 1280×720)</option>
              </select>
            </label>
            <label class="tl-field"><span>Кодек</span>
              <select id="tlExportCodec" class="pselect"></select>
            </label>
            <label class="tl-check" id="tlExportAudioWrap"><input type="checkbox" id="tlExportWithAudio" checked> Экспорт со звуком (WebM VP9 + Opus)</label>
          </div>
          <p id="tlExportEst" class="tl-export-est"></p>
        </details>
      </div>
      <div class="dialog-foot tl-foot">
        <span id="tlStatus" class="tl-status" role="status" aria-live="polite">Готово к работе</span>
        <div class="tl-foot-actions">
          <button type="button" class="btn ghost" id="tlCancelExport" hidden>Отмена</button>
          <button type="button" class="btn accent" id="tlExportWebm">Экспорт видео</button>
          <button type="button" class="btn ghost" id="tlClose">Закрыть</button>
        </div>
      </div>
    `;
    const host = document.getElementById('timelineDockHost');
    (host || document.body).appendChild(dlg);
    return dlg;
  }

  function open() {
    if (typeof window !== 'undefined' && window.DSPRO && typeof window.DSPRO.closeSheet === 'function'
        && window.matchMedia && window.matchMedia('(max-width: 900px)').matches) {
      window.DSPRO.closeSheet(true);
    }
    const dlg = ensureDialog();
    const opener = document.activeElement;
    if (dlg.dataset.wired === '1') {
      let savedState = 'compact';
      try { savedState = window.localStorage.getItem(TL_STATE_KEY) || 'compact'; } catch (_) {}
      applyDockState(dlg, savedState, false);
      openDock(dlg);
      if (typeof dlg._refreshOnOpen === 'function') dlg._refreshOnOpen();
      const firstAction = dlg.querySelector('#tlLoadVideo');
      if (firstAction && dlg.dataset.tlState !== 'collapsed') firstAction.focus({ preventScroll: true });
      return;
    }
    const canvas = dlg.querySelector('#tlPreview');
    const previewBox = dlg.querySelector('#tlPreviewBox');
    const ctx = canvas.getContext('2d');
    const scrub = dlg.querySelector('#tlScrub');
    const counter = dlg.querySelector('#tlCounter');
    const qualitySel = dlg.querySelector('#tlQuality');
    const fpsIn = dlg.querySelector('#tlFps');
    const maxSecIn = dlg.querySelector('#tlMaxSec');
    const loopIn = dlg.querySelector('#tlLoop');
    const playBtn = dlg.querySelector('#tlPlay');
    const status = dlg.querySelector('#tlStatus');
    const resInfoEl = dlg.querySelector('#tlResInfo');
    const exportResSel = dlg.querySelector('#tlExportRes');
    const exportCodecSel = dlg.querySelector('#tlExportCodec');
    const exportAudioChk = dlg.querySelector('#tlExportWithAudio');
    const exportEstEl = dlg.querySelector('#tlExportEst');
    const audioSummaryEl = dlg.querySelector('#tlAudioSummary');
    const audioWaveCanvas = dlg.querySelector('#tlAudioWave');
    const audioMuteChk = dlg.querySelector('#tlAudioMute');
    const audioVolIn = dlg.querySelector('#tlAudioVol');
    const audioVolVal = dlg.querySelector('#tlAudioVolVal');
    const audioOffsetIn = dlg.querySelector('#tlAudioOffset');
    const audioTrimStartIn = dlg.querySelector('#tlAudioTrimStart');
    const audioTrimEndIn = dlg.querySelector('#tlAudioTrimEnd');
    const audioFadeInIn = dlg.querySelector('#tlAudioFadeIn');
    const audioFadeOutIn = dlg.querySelector('#tlAudioFadeOut');
    const exportBtn = dlg.querySelector('#tlExportWebm');
    const cancelExportBtn = dlg.querySelector('#tlCancelExport');
    const paramSel = dlg.querySelector('#tlParamKey');
    const kfValIn = dlg.querySelector('#tlKfVal');
    const kfEaseSel = dlg.querySelector('#tlKfEase');
    const kfList = dlg.querySelector('#tlKfList');
    const rulerEl = dlg.querySelector('#tlRuler');
    const tracksBox = dlg.querySelector('#tlTracksBox');
    const bzRow = dlg.querySelector('#tlCurveBezier');
    const spRow = dlg.querySelector('#tlCurveSpring');
    const bzPath = dlg.querySelector('#tlBzPath');
    const bzInputs = ['#tlBzX1', '#tlBzY1', '#tlBzX2', '#tlBzY2'].map((s) => dlg.querySelector(s));
    const spInputs = ['#tlSpStiff', '#tlSpDamp', '#tlSpMass', '#tlSpVel'].map((s) => dlg.querySelector(s));
    const presetSel = dlg.querySelector('#tlMotionPreset');
    const applyPresetBtn = dlg.querySelector('#tlApplyPreset');
    const addPresetLayerBtn = dlg.querySelector('#tlAddPresetLayer');
    const procLayerSel = dlg.querySelector('#tlProcLayerSel');
    const procNameIn = dlg.querySelector('#tlProcName');
    const procAddBtn = dlg.querySelector('#tlProcAdd');
    const procDupBtn = dlg.querySelector('#tlProcDup');
    const procUpBtn = dlg.querySelector('#tlProcUp');
    const procDownBtn = dlg.querySelector('#tlProcDown');
    const procResetBtn = dlg.querySelector('#tlProcReset');
    const procEnabledIn = dlg.querySelector('#tlProcEnabled');
    const procTypeSel = dlg.querySelector('#tlProcType');
    const procBlendSel = dlg.querySelector('#tlProcBlend');
    const procLoopSel = dlg.querySelector('#tlProcLoop');
    const procFreqIn = dlg.querySelector('#tlProcFreq');
    const procAmpIn = dlg.querySelector('#tlProcAmp');
    const procOffsetIn = dlg.querySelector('#tlProcOffset');
    const procPhaseIn = dlg.querySelector('#tlProcPhase');
    const procStartIn = dlg.querySelector('#tlProcStart');
    const procDurIn = dlg.querySelector('#tlProcDur');
    const procSeedIn = dlg.querySelector('#tlProcSeed');
    const envTypeSel = dlg.querySelector('#tlEnvType');
    const envAttIn = dlg.querySelector('#tlEnvAtt');
    const envRelIn = dlg.querySelector('#tlEnvRel');
    const procDelBtn = dlg.querySelector('#tlProcDel');
    const bpmEnabledIn = dlg.querySelector('#tlBpmEnabled');
    const bpmValIn = dlg.querySelector('#tlBpmVal');
    const bpmDivSel = dlg.querySelector('#tlBpmDiv');
    const bpmSnapIn = dlg.querySelector('#tlBpmSnap');

    let source = null; // { kind: 'image'|'video', width, height, canvas?, video?, url?, duration? }
    let totalFrames = 0;
    let current = 0;
    let rafId = null;
    let playStartMs = 0;
    let selectedKf = null;
    let selectedProcIdx = 0;
    const collapsedGroups = new Set();
    let paramMetaMap = new Map();
    let renderSeq = 0;
    let exportAbort = false;
    let exporting = false;
    let videoWorker = null;
    let workerPending = new Map();
    const frameCache = createFrameCache({ maxEntries: 24, maxBytes: 48 * 1024 * 1024 });
    const scratchCanvas = document.createElement('canvas');
    const scratchCtx = scratchCanvas.getContext('2d', { willReadFrequently: true });

    qualitySel.value = settings.quality;
    fpsIn.value = String(settings.fps);
    maxSecIn.value = String(settings.maxSec);
    loopIn.checked = settings.loop;
    bpmEnabledIn.checked = Boolean(bpmState.enabled);
    bpmValIn.value = String(bpmState.bpm || 120);
    bpmDivSel.value = String(bpmState.division || 1);
    bpmSnapIn.checked = Boolean(bpmState.snap);

    function populateMotionPresets() {
      presetSel.innerHTML = '';
      const M = motionApi();
      const list = M && Array.isArray(M.MOTION_PRESETS) ? M.MOTION_PRESETS : [];
      list.forEach((p) => {
        const opt = document.createElement('option');
        opt.value = p.id;
        opt.textContent = `[${p.group}] ${p.name} (${p.param})`;
        presetSel.appendChild(opt);
      });
    }
    populateMotionPresets();

    function syncCurveUi() {
      const e = kfEaseSel.value;
      bzRow.hidden = e !== 'cubic_bezier';
      spRow.hidden = e !== 'spring';
      if (e === 'cubic_bezier' && bzPath) {
        const x1 = Math.max(0, Math.min(1, Number(bzInputs[0].value) || 0.25));
        const y1 = Math.max(-0.5, Math.min(1.5, Number(bzInputs[1].value) || 0.1));
        const x2 = Math.max(0, Math.min(1, Number(bzInputs[2].value) || 0.25));
        const y2 = Math.max(-0.5, Math.min(1.5, Number(bzInputs[3].value) || 1));
        bzPath.setAttribute('d', `M2,34 C${(2 + x1 * 60).toFixed(1)},${(34 - y1 * 32).toFixed(1)} ${(2 + x2 * 60).toFixed(1)},${(34 - y2 * 32).toFixed(1)} 62,2`);
      }
    }

    function currentCurveOpts() {
      if (kfEaseSel.value === 'cubic_bezier') {
        return { bezier: bzInputs.map((el) => Number(el.value) || 0) };
      }
      if (kfEaseSel.value === 'spring') {
        return {
          spring: {
            stiffness: Number(spInputs[0].value) || 180,
            damping: Number(spInputs[1].value) || 14,
            mass: Number(spInputs[2].value) || 1,
            velocity: Number(spInputs[3].value) || 0
          }
        };
      }
      return null;
    }

    function syncProceduralUi() {
      const key = paramSel.value;
      const M = motionApi();
      const layers = key ? getProcLayers(procedural, key) : [];
      procLayerSel.innerHTML = '';
      if (!layers.length) {
        const opt = document.createElement('option');
        opt.value = '0';
        opt.textContent = label('Нет слоёв (будет создан Слой 1)');
        procLayerSel.appendChild(opt);
        selectedProcIdx = 0;
      } else {
        if (selectedProcIdx < 0 || selectedProcIdx >= layers.length) selectedProcIdx = 0;
        layers.forEach((l, i) => {
          const opt = document.createElement('option');
          opt.value = String(i);
          const nm = l.name || `${label('Слой')} ${i + 1}`;
          opt.textContent = `${i + 1}. ${nm} (${l.type} · ${l.blend}${l.enabled ? '' : ' · выкл'})`;
          procLayerSel.appendChild(opt);
        });
        procLayerSel.value = String(selectedProcIdx);
      }

      const cfg = layers[selectedProcIdx]
        || (M ? M.normalizeProceduralTrack({ enabled: false, duration: settings.maxSec }) : null);
      if (!cfg) return;
      procNameIn.value = cfg.name || '';
      procEnabledIn.checked = Boolean(layers[selectedProcIdx] && cfg.enabled);
      procTypeSel.value = cfg.type;
      procBlendSel.value = cfg.blend;
      procLoopSel.value = cfg.loopMode;
      procFreqIn.value = String(cfg.frequency);
      procAmpIn.value = String(cfg.amplitude);
      procOffsetIn.value = String(cfg.offset);
      procPhaseIn.value = String(cfg.phase);
      procStartIn.value = String(cfg.startSec);
      procDurIn.value = String(cfg.duration);
      procSeedIn.value = String(cfg.seed);
      envTypeSel.value = cfg.envelope.type;
      envAttIn.value = String(cfg.envelope.attack);
      envRelIn.value = String(cfg.envelope.release);
      procDupBtn.disabled = layers.length === 0;
      procDelBtn.disabled = layers.length === 0;
      procResetBtn.disabled = layers.length === 0;
      procUpBtn.disabled = layers.length < 2 || selectedProcIdx <= 0;
      procDownBtn.disabled = layers.length < 2 || selectedProcIdx >= layers.length - 1;
    }

    function populateCodecs() {
      exportCodecSel.innerHTML = '';
      const info = probeCodecs();
      const list = info.supportedMimeTypes.length ? info.supportedMimeTypes : ['video/webm'];
      list.forEach((mime) => {
        const opt = document.createElement('option');
        opt.value = mime;
        opt.textContent = mime;
        exportCodecSel.appendChild(opt);
      });
    }
    populateCodecs();

    function currentState() {
      return window.DSAPP && window.DSAPP.state ? window.DSAPP.state : {};
    }

    function currentPipeline() {
      return currentState().pipeline || [];
    }

    function activeGlobalMask() {
      const g = currentState().global;
      return g && g.enabled && g.mask ? g.mask : null;
    }

    function activeFps() {
      return Math.max(2, Math.min(60, Math.round(Number(fpsIn.value) || settings.fps)));
    }

    function totalFramesCount() {
      if (totalFrames > 0) return totalFrames;
      return Math.max(2, activeFps() * Math.max(1, Math.min(180, Math.round(Number(maxSecIn.value) || settings.maxSec))));
    }

    let audioCtx = null;
    let audioNode = null;
    let audioGainNode = null;

    function stopAudioPreview() {
      if (audioNode) {
        try { audioNode.onended = null; audioNode.stop(); audioNode.disconnect(); } catch (_e) { /* noop */ }
        audioNode = null;
      }
      if (audioGainNode) {
        try { audioGainNode.disconnect(); } catch (_e) { /* noop */ }
        audioGainNode = null;
      }
    }

    function startAudioPreview(fromSec) {
      stopAudioPreview();
      if (!source || !source.audioBuffer || audioState.muted || audioState.enabled === false) return;
      const AudioCtx = typeof AudioContext !== 'undefined' ? AudioContext : (typeof webkitAudioContext !== 'undefined' ? webkitAudioContext : null);
      if (!AudioCtx) return;
      const A = audioApi();
      const fps = activeFps();
      const tlDur = Math.max(0.05, totalFrames / fps);
      if (A && A.clipWindow) {
        const w = A.clipWindow(audioState, tlDur);
        if (w.playableDur <= 0 || fromSec >= w.endSec) return;
        try {
          if (!audioCtx || audioCtx.state === 'closed') audioCtx = new AudioCtx();
          if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
          const srcNode = audioCtx.createBufferSource();
          srcNode.buffer = source.audioBuffer;
          const gainNode = audioCtx.createGain();
          const nowT = audioCtx.currentTime;
          const animGain = evaluateStateAtFrame(currentPipeline(), tracks, current, window.DSA, currentState().tint, { procedural, fps }).audioGain;
          const g = A.computeAudioGainAtTime(audioState, fromSec, tlDur, animGain);
          gainNode.gain.setValueAtTime(g, nowT);
          srcNode.connect(gainNode);
          gainNode.connect(audioCtx.destination);

          const delaySec = Math.max(0, w.startSec - fromSec);
          const bufOffset = Math.max(0, (fromSec + delaySec - w.offset) + w.trimStart);
          const playDur = Math.max(0, w.endSec - Math.max(fromSec, w.startSec));
          if (playDur > 0.01 && bufOffset < source.audioBuffer.duration) {
            srcNode.start(nowT + delaySec, bufOffset, Math.min(playDur, source.audioBuffer.duration - bufOffset));
            audioNode = srcNode;
            audioGainNode = gainNode;
          }
        } catch (_e) { /* ignore autoplay block */ }
      }
    }

    function syncAudioPreviewGain(timelineSec) {
      if (!audioGainNode || !audioCtx || !source || !source.audioBuffer) return;
      const A = audioApi();
      const fps = activeFps();
      const tlDur = Math.max(0.05, totalFrames / fps);
      const animGain = evaluateStateAtFrame(currentPipeline(), tracks, current, window.DSA, currentState().tint, { procedural, fps }).audioGain;
      const g = A ? A.computeAudioGainAtTime(audioState, timelineSec, tlDur, animGain) : (audioState.muted ? 0 : audioState.volume);
      try { audioGainNode.gain.setTargetAtTime(g, audioCtx.currentTime, 0.015); } catch (_e) { /* noop */ }
    }

    function drawAudioWaveform() {
      if (!audioWaveCanvas) return;
      const wCtx = audioWaveCanvas.getContext('2d');
      const W = audioWaveCanvas.width;
      const H = audioWaveCanvas.height;
      wCtx.clearRect(0, 0, W, H);
      wCtx.fillStyle = 'rgba(0,0,0,0.04)';
      wCtx.fillRect(0, 0, W, H);
      const peaks = (source && source.audioMeta && source.audioMeta.waveformPeaks) || audioState.waveformPeaks;
      if (!Array.isArray(peaks) || !peaks.length) {
        wCtx.fillStyle = 'rgba(0,0,0,0.35)';
        wCtx.font = '11px system-ui, sans-serif';
        wCtx.fillText(audioState.sourceName ? `Загрузите «${audioState.sourceName}» для восстановления звука` : 'Нет аудиоданных', 10, H / 2 + 4);
        return;
      }
      const n = peaks.length;
      const barW = Math.max(1, W / n);
      wCtx.fillStyle = audioState.muted ? 'rgba(130,130,130,0.45)' : '#a62b58';
      for (let i = 0; i < n; i += 1) {
        const amp = Math.max(0.04, peaks[i] * Math.min(1, audioState.volume));
        const bh = Math.round(amp * (H - 6));
        wCtx.fillRect(i * barW, Math.round((H - bh) / 2), Math.max(1, barW - 1), bh);
      }
      // Playhead line
      if (totalFrames > 1) {
        const px = Math.round((current / Math.max(1, totalFrames - 1)) * (W - 1));
        wCtx.fillStyle = '#1d3dff';
        wCtx.fillRect(px, 0, 2, H);
      }
    }

    function syncAudioUi() {
      if (audioMuteChk) audioMuteChk.checked = Boolean(audioState.muted);
      if (audioVolIn) audioVolIn.value = String(Math.round((audioState.volume ?? 1) * 100));
      if (audioVolVal) audioVolVal.textContent = `${Math.round((audioState.volume ?? 1) * 100)}%`;
      if (audioOffsetIn) audioOffsetIn.value = String(audioState.offsetSec || 0);
      if (audioTrimStartIn) audioTrimStartIn.value = String(audioState.trimStart || 0);
      if (audioTrimEndIn) audioTrimEndIn.value = String(audioState.trimEnd || 0);
      if (audioFadeInIn) audioFadeInIn.value = String(audioState.fadeIn || 0);
      if (audioFadeOutIn) audioFadeOutIn.value = String(audioState.fadeOut || 0);
      if (exportAudioChk) {
        const hasAudio = Boolean(source && source.audioBuffer);
        exportAudioChk.disabled = !hasAudio;
        exportAudioChk.checked = hasAudio ? Boolean(audioState.includeInExport !== false) : false;
      }
      if (audioSummaryEl) {
        if (source && source.audioBuffer) {
          const codec = (source.audioMeta && source.audioMeta.codec) ? source.audioMeta.codec.toUpperCase() : 'PCM';
          audioSummaryEl.textContent = `${codec} · ${Math.round(source.audioBuffer.sampleRate / 1000)} кГц · ${source.audioBuffer.numberOfChannels} кан. · ${source.audioBuffer.duration.toFixed(1)} с`;
        } else if (!source && audioState.sourceName) {
          audioSummaryEl.textContent = `нужен файл «${audioState.sourceName}»`;
        } else {
          audioSummaryEl.textContent = 'нет аудио';
        }
      }
      drawAudioWaveform();
    }

    function clearSource() {
      stopAudioPreview();
      if (audioCtx && typeof audioCtx.close === 'function') {
        try { audioCtx.close(); } catch (_e) { /* noop */ }
        audioCtx = null;
      }
      frameCache.clear();
      if (window.DSA && typeof window.DSA.clearAlgorithmCaches === 'function') {
        window.DSA.clearAlgorithmCaches();
      }
      if (ctx.postWorkerClearCache) {
        try { ctx.postWorkerClearCache(); } catch (_e) { /* noop */ }
      }
      if (source && source.video) {
        try {
          source.video.pause();
          source.video.removeAttribute('src');
          source.video.load();
        } catch (_e) { /* noop */ }
      }
      if (source && source.url) {
        try { URL.revokeObjectURL(source.url); } catch (_e) { /* noop */ }
      }
      source = null;
      totalFrames = 0;
    }

    let workerDisabled = false;

    function renderFrameSync(imgData, evaluated, globalMask) {
      const A = window.DSA;
      let out = imgData;
      if (A && evaluated.pipeline.length) {
        out = A.applyPipeline(imgData, evaluated.pipeline, { scale: 1, globalMask });
      }
      if (evaluated.tint && evaluated.tint.enabled && evaluated.tint.opacity > 0 && window.DS_TINT) {
        out = window.DS_TINT.apply(out, evaluated.tint);
      }
      return out;
    }

    function terminateWorker() {
      if (videoWorker) {
        try { videoWorker.terminate(); } catch (_e) { /* noop */ }
        videoWorker = null;
      }
      for (const [, pending] of workerPending.entries()) {
        pending.reject(new Error('cancelled'));
      }
      workerPending.clear();
    }

    function ensureWorker() {
      if (workerDisabled || videoWorker || typeof Worker === 'undefined') return videoWorker;
      try {
        videoWorker = new Worker('worker.js');
        videoWorker.onmessage = (event) => {
          const msg = event.data || {};
          const entry = workerPending.get(msg.id);
          if (!entry) return;
          workerPending.delete(msg.id);
          if (msg.type === 'dropped') {
            entry.reject(new Error('dropped'));
          } else if (msg.type === 'error') {
            entry.reject(new Error(msg.message || 'Worker error'));
          } else if (msg.type === 'frame-result') {
            entry.resolve({
              width: msg.width,
              height: msg.height,
              elapsed: msg.elapsed,
              data: new Uint8ClampedArray(msg.buffer)
            });
          }
        };
        videoWorker.onerror = (ev) => {
          if (window.console && console.warn) {
            console.warn('[timeline worker fallback]', ev && ev.message ? ev.message : 'error');
          }
          workerDisabled = true;
          updateResInfo();
          const pendingList = Array.from(workerPending.values());
          workerPending.clear();
          if (videoWorker) {
            try { videoWorker.terminate(); } catch (_e) { /* noop */ }
            videoWorker = null;
          }
          pendingList.forEach((p) => p.fallback && p.fallback());
        };
      } catch (_e) {
        workerDisabled = true;
        videoWorker = null;
      }
      return videoWorker;
    }

    function activeColorState() {
      const st = currentState();
      if (st && st.color) return st.color;
      return { workingSpace: 'srgb', outputSpace: 'srgb', policy: 'legacy-srgb' };
    }

    function processFrameWithWorker(id, imgData, evaluated, globalMask) {
      const cState = activeColorState();
      const policy = cState.policy || 'legacy-srgb';
      const w = ensureWorker();
      if (!w) {
        return Promise.resolve(renderFrameSync(imgData, evaluated, globalMask));
      }
      return new Promise((resolve, reject) => {
        workerPending.set(id, {
          resolve,
          reject,
          fallback: () => resolve(renderFrameSync(imgData, evaluated, globalMask))
        });
        try {
          const copy = new Uint8ClampedArray(imgData.data);
          w.postMessage({
            type: 'render-frame',
            id,
            width: imgData.width,
            height: imgData.height,
            buffer: copy.buffer,
            steps: evaluated.pipeline,
            scale: 1,
            globalMask,
            tint: evaluated.tint,
            colorPolicy: policy
          }, [copy.buffer]);
        } catch (_postErr) {
          workerPending.delete(id);
          resolve(renderFrameSync(imgData, evaluated, globalMask));
        }
      });
    }

    async function decodeFrame(frameIdx, targetW, targetH) {
      if (!source) return null;
      if (scratchCanvas.width !== targetW) scratchCanvas.width = targetW;
      if (scratchCanvas.height !== targetH) scratchCanvas.height = targetH;

      if (source.kind === 'image') {
        scratchCtx.drawImage(source.canvas, 0, 0, targetW, targetH);
        return scratchCtx.getImageData(0, 0, targetW, targetH);
      }

      const fps = activeFps();
      const targetTime = Math.min(Math.max(0, (source.duration || 10) - 0.001), frameIdx / fps);
      const video = source.video;
      if (Math.abs(video.currentTime - targetTime) > 0.002) {
        await new Promise((resolve, reject) => {
          let done = false;
          const timer = setTimeout(() => {
            if (done) return;
            done = true;
            video.removeEventListener('seeked', onSeek);
            resolve();
          }, 1500);
          function onSeek() {
            if (done) return;
            done = true;
            clearTimeout(timer);
            video.removeEventListener('seeked', onSeek);
            resolve();
          }
          video.addEventListener('seeked', onSeek);
          try {
            video.currentTime = targetTime;
          } catch (err) {
            clearTimeout(timer);
            video.removeEventListener('seeked', onSeek);
            reject(err);
          }
        });
      }
      scratchCtx.drawImage(video, 0, 0, targetW, targetH);
      return scratchCtx.getImageData(0, 0, targetW, targetH);
    }

    async function getPreviewSourceFrame(frameIdx, targetW, targetH) {
      const key = `${settings.quality}:${targetW}x${targetH}:${frameIdx}`;
      const cached = frameCache.get(key);
      if (cached && cached.imageData) return cached.imageData;
      const img = await decodeFrame(frameIdx, targetW, targetH);
      if (img) {
        frameCache.set(key, {
          imageData: img,
          bytes: estimateMemoryBytes(targetW, targetH, 1)
        });
      }
      return img;
    }

    function updateResInfo() {
      if (!source) {
        resInfoEl.textContent = label('Источник не выбран · без звука');
        exportEstEl.textContent = '';
        return;
      }
      const frames = totalFramesCount();
      const assess = assessVideoMemory(source.width, source.height, frames, settings.quality, exportResSel.value);
      const est = estimateExportStats(assess.exportDims.width, assess.exportDims.height, frames, activeFps());
      const mb = (est.approxBytes / (1024 * 1024)).toFixed(1);
      const audioNote = label('без звука (покадровый рендер)');
      const workerNote = workerDisabled ? ` · ⚠ ${label('Worker недоступен: рендер в основном потоке')}` : '';
      resInfoEl.textContent =
        `${label('Исходник')}: ${source.width}×${source.height} · ` +
        `${label('Превью')}: ${assess.previewDims.width}×${assess.previewDims.height} · ` +
        `${label('Экспорт')}: ${assess.exportDims.width}×${assess.exportDims.height} · ${audioNote}` +
        workerNote +
        (assess.warning ? ` · ⚠ ${assess.warning}` : '');
      exportEstEl.textContent =
        `${label('Приблизительно')}: ~${mb} МБ · ~${est.approxRenderSec} с (${frames} кадр., ${est.durationSec.toFixed(1)} с)`;
    }

    function syncPreview() {
      previewBox.classList.toggle('is-empty', !source || totalFrames <= 0);
    }

    function syncScrubFill() {
      if (window.DSAPP && typeof window.DSAPP.setRangeFill === 'function') {
        window.DSAPP.setRangeFill(scrub);
      }
    }

    const dockCounter = dlg.querySelector('#tlDockCounter');
    const dockPlayState = dlg.querySelector('#tlDockPlayState');
    const dockPlayBtn = dlg.querySelector('#tlDockPlayBtn');

    function syncDockPlaybackUi(playing) {
      if (dockPlayState) {
        dockPlayState.textContent = label(playing ? 'Играет' : 'Пауза');
        dockPlayState.dataset.playing = playing ? '1' : '0';
      }
      if (dockPlayBtn) dockPlayBtn.textContent = label(playing ? 'Пауза' : 'Играть');
    }

    function updateCounter() {
      const fps = activeFps();
      const sec = (current / fps).toFixed(2);
      const txtVal = totalFrames > 0 ? `${sec}с · ${current + 1} / ${totalFrames}` : '0.00с · 0 / 0';
      counter.textContent = txtVal;
      if (dockCounter) dockCounter.textContent = txtVal;
    }

    function renderTracksUi() {
      const total = Math.max(2, totalFramesCount());
      const maxFrame = total - 1;
      const fps = activeFps();

      rulerEl.innerHTML = '';
      const secStep = total / fps > 10 ? 2 : 1;
      const maxSec = Math.floor(maxFrame / fps);
      for (let s = 0; s <= maxSec; s += secStep) {
        const tick = document.createElement('span');
        tick.className = 'tl-tick';
        tick.style.left = `${Math.min(100, (s * fps / maxFrame) * 100)}%`;
        tick.textContent = `${s}с`;
        rulerEl.appendChild(tick);
      }
      const head = document.createElement('span');
      head.className = 'tl-playhead';
      head.style.left = `${Math.min(100, (current / maxFrame) * 100)}%`;
      rulerEl.appendChild(head);

      tracksBox.innerHTML = '';
      const keySet = new Set();
      Object.keys(tracks).forEach((k) => { if (Array.isArray(tracks[k]) && tracks[k].length) keySet.add(k); });
      Object.keys(procedural).forEach((k) => { if (procedural[k]) keySet.add(k); });
      if (paramSel.value) keySet.add(paramSel.value);
      const keys = Array.from(keySet);

      if (!keys.length) {
        const empty = document.createElement('p');
        empty.className = 'tl-tracks-empty';
        empty.textContent = label('Выберите параметр ниже и добавьте ключевой кадр.');
        tracksBox.appendChild(empty);
        return;
      }

      keys.forEach((key) => {
        const meta = paramMetaMap.get(key);
        const list = tracks[key] || [];
        const layers = getProcLayers(procedural, key);
        const hasKf = list.length > 0;
        const activeLayers = layers.filter((l) => l && l.enabled);
        const hasOverride = activeLayers.some((l) => l.blend === 'override');
        const isCollapsed = collapsedGroups.has(key);

        const groupEl = document.createElement('div');
        groupEl.className = 'tl-track-group' + (key === paramSel.value ? ' is-active' : '');

        const hdr = document.createElement('div');
        hdr.className = 'tl-group-hdr';
        const toggleBtn = document.createElement('button');
        toggleBtn.type = 'button';
        toggleBtn.className = 'tl-group-toggle';
        toggleBtn.textContent = isCollapsed ? '▸' : '▾';
        toggleBtn.setAttribute('aria-expanded', String(!isCollapsed));
        toggleBtn.onclick = () => {
          if (collapsedGroups.has(key)) collapsedGroups.delete(key);
          else collapsedGroups.add(key);
          renderTracksUi();
        };

        const titleBtn = document.createElement('button');
        titleBtn.type = 'button';
        titleBtn.className = 'tl-group-title';
        const badges = [];
        if (hasKf) badges.push('KF');
        if (layers.length) badges.push(`PROC×${layers.length}`);
        if (hasOverride) badges.push('OVERRIDE');
        titleBtn.textContent = `${meta ? meta.label : key}${badges.length ? ` [${badges.join(' · ')}]` : ''}`;
        titleBtn.onclick = () => {
          if (paramMetaMap.has(key)) {
            paramSel.value = key;
            selectedProcIdx = 0;
            syncKfInput();
          }
        };
        hdr.appendChild(toggleBtn);
        hdr.appendChild(titleBtn);
        groupEl.appendChild(hdr);

        if (!isCollapsed) {
          // 1. Строка Keyframes
          const row = document.createElement('div');
          row.className = 'tl-track-row' + (key === paramSel.value ? ' is-active' : '');
          row.setAttribute('role', 'listitem');

          const nameBtn = document.createElement('button');
          nameBtn.type = 'button';
          nameBtn.className = 'tl-track-name';
          nameBtn.textContent = `${label('Keyframes')} (${list.length})`;
          nameBtn.onclick = () => {
            if (paramMetaMap.has(key)) {
              paramSel.value = key;
              syncKfInput();
            }
          };

          const lane = document.createElement('div');
          lane.className = 'tl-track-lane';
          lane.addEventListener('click', (e) => {
            if (e.target !== lane) return;
            const rect = lane.getBoundingClientRect();
            const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
            const targetFrame = Math.round(ratio * maxFrame);
            stopPlay();
            if (paramMetaMap.has(key)) paramSel.value = key;
            renderAt(targetFrame);
          });

          list.forEach((kf) => {
            const dot = document.createElement('button');
            dot.type = 'button';
            dot.className = 'tl-kf-dot' + (selectedKf && selectedKf.key === key && selectedKf.frame === kf.frame ? ' is-selected' : '');
            dot.style.left = `${Math.min(100, (kf.frame / maxFrame) * 100)}%`;
            dot.title = `${label('Кадр')} ${kf.frame}: ${kf.value} (${label(EASE_LABELS[kf.easing] || kf.easing)})`;
            dot.setAttribute('aria-label', dot.title);

            let dragging = false;
            let originFrame = kf.frame;
            let movedFrame = kf.frame;

            dot.addEventListener('pointerdown', (e) => {
              e.stopPropagation();
              stopPlay();
              dragging = true;
              originFrame = kf.frame;
              movedFrame = kf.frame;
              selectedKf = { key, frame: kf.frame };
              if (paramMetaMap.has(key)) paramSel.value = key;
              kfValIn.value = kf.value;
              kfEaseSel.value = kf.easing;
              dot.setPointerCapture(e.pointerId);
            });

            dot.addEventListener('pointermove', (e) => {
              if (!dragging) return;
              const rect = lane.getBoundingClientRect();
              const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
              movedFrame = Math.round(ratio * maxFrame);
              dot.style.left = `${Math.min(100, (movedFrame / maxFrame) * 100)}%`;
            });

            dot.addEventListener('pointerup', (e) => {
              if (!dragging) return;
              dragging = false;
              try { dot.releasePointerCapture(e.pointerId); } catch (_err) { /* noop */ }
              if (movedFrame !== originFrame) {
                moveKeyframe(tracks, key, originFrame, movedFrame);
                selectedKf = { key, frame: movedFrame };
                markTouched();
              }
              syncKfInput();
              renderAt(movedFrame);
            });

            lane.appendChild(dot);
          });

          row.appendChild(nameBtn);
          row.appendChild(lane);
          groupEl.appendChild(row);

          // 2. Подстроки Procedural Layer 1..N в точном порядке вычисления
          const totalSec = Math.max(0.1, totalFramesCount() / activeFps());
          layers.forEach((lCfg, lIdx) => {
            const pRow = document.createElement('div');
            const isSel = key === paramSel.value && lIdx === selectedProcIdx;
            pRow.className = 'tl-track-row tl-proc-layer-row'
              + (isSel ? ' is-selected' : '')
              + (lCfg.enabled ? '' : ' is-disabled')
              + (lCfg.blend === 'override' ? ' is-override' : '');
            pRow.setAttribute('role', 'listitem');

            const pBtn = document.createElement('button');
            pBtn.type = 'button';
            pBtn.className = 'tl-track-name';
            const lName = lCfg.name || `${label('Слой')} ${lIdx + 1}`;
            const endSec = (lCfg.startSec + lCfg.duration).toFixed(1);
            pBtn.textContent = `${lName} · ${lCfg.type} (${lCfg.blend}) ${lCfg.startSec.toFixed(1)}–${endSec}с${lCfg.enabled ? '' : ' [выкл]'}`;
            pBtn.onclick = () => {
              if (paramMetaMap.has(key)) paramSel.value = key;
              selectedProcIdx = lIdx;
              syncProceduralUi();
              renderTracksUi();
            };

            const pLane = document.createElement('div');
            pLane.className = 'tl-track-lane';
            const band = document.createElement('div');
            band.className = 'tl-proc-band'
              + (lCfg.enabled ? '' : ' is-disabled')
              + (lCfg.blend === 'override' ? ' is-override' : '');
            const leftPct = Math.max(0, Math.min(100, (lCfg.startSec / totalSec) * 100));
            const widthPct = Math.max(2, Math.min(100 - leftPct, (lCfg.duration / totalSec) * 100));
            band.style.left = `${leftPct}%`;
            band.style.width = `${widthPct}%`;
            pLane.appendChild(band);
            pLane.onclick = () => pBtn.click();

            pRow.appendChild(pBtn);
            pRow.appendChild(pLane);
            groupEl.appendChild(pRow);
          });
        }

        tracksBox.appendChild(groupEl);
      });
    }

    function populateParams() {
      paramSel.innerHTML = '';
      const pipeline = currentPipeline();
      const A = window.DSA;
      const items = listAnimatableParams(pipeline, A, currentState().tint);
      paramMetaMap = new Map();
      if (!items.length) {
        const opt = document.createElement('option');
        opt.value = '';
        opt.textContent = label('В стеке нет эффектов');
        paramSel.appendChild(opt);
        syncKfInput();
        return;
      }
      items.forEach((item) => {
        paramMetaMap.set(item.key, item);
        const opt = document.createElement('option');
        opt.value = item.key;
        opt.textContent = item.label;
        paramSel.appendChild(opt);
      });
      if (lastTrackKey && paramMetaMap.has(lastTrackKey)) {
        paramSel.value = lastTrackKey;
      }
      syncKfInput();
    }

    function syncKfInput() {
      const key = paramSel.value;
      if (key) lastTrackKey = key;
      const list = tracks[key] || [];
      kfList.innerHTML = '';
      if (!list.length) {
        kfList.textContent = label('Ключевых кадров нет.');
      } else {
        list.forEach((k) => {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'tl-kf-item' + (selectedKf && selectedKf.key === key && selectedKf.frame === k.frame ? ' is-selected' : '');
          btn.textContent = `${label('Кадр')} ${k.frame}: ${Number(k.value.toFixed(3))} (${label(EASE_LABELS[k.easing] || k.easing)})`;
          btn.onclick = () => {
            stopPlay();
            selectedKf = { key, frame: k.frame };
            kfValIn.value = k.value;
            kfEaseSel.value = k.easing;
            renderAt(k.frame);
            syncKfInput();
          };
          kfList.appendChild(btn);
        });
      }
      if (key) {
        const exact = list.find((k) => k.frame === current);
        if (exact) {
          kfValIn.value = exact.value;
          kfEaseSel.value = exact.easing;
          if (exact.easing === 'cubic_bezier' && Array.isArray(exact.bezier)) {
            bzInputs.forEach((el, i) => { el.value = String(exact.bezier[i] ?? el.value); });
          }
          if (exact.easing === 'spring' && exact.spring) {
            spInputs[0].value = String(exact.spring.stiffness ?? 180);
            spInputs[1].value = String(exact.spring.damping ?? 14);
            spInputs[2].value = String(exact.spring.mass ?? 1);
            spInputs[3].value = String(exact.spring.velocity ?? 0);
          }
        } else {
          const meta = paramMetaMap.get(key);
          if (meta && meta.current != null) kfValIn.value = meta.current;
        }
      }
      syncCurveUi();
      syncProceduralUi();
      renderTracksUi();
    }

    async function renderAt(idx) {
      if (!source || totalFrames <= 0) {
        syncPreview();
        updateCounter();
        renderTracksUi();
        return;
      }
      current = Math.min(totalFrames - 1, Math.max(0, Math.round(idx)));
      scrub.value = String(current);
      syncScrubFill();
      updateCounter();
      syncPreview();
      renderTracksUi();
      drawAudioWaveform();

      renderSeq += 1;
      const mySeq = renderSeq;
      if (videoWorker) {
        try { videoWorker.postMessage({ type: 'cancel', id: mySeq }); } catch (_e) { /* noop */ }
      }

      const dims = resolvePreviewDimensions(source.width, source.height, settings.quality);
      const srcImg = await getPreviewSourceFrame(current, dims.width, dims.height);
      if (!srcImg || mySeq !== renderSeq) return;

      const A = window.DSA;
      const evaluated = evaluateStateAtFrame(currentPipeline(), tracks, current, A, currentState().tint, {
        procedural,
        fps: activeFps()
      });
      try {
        const out = await processFrameWithWorker(mySeq, srcImg, evaluated, activeGlobalMask());
        if (mySeq !== renderSeq) return;
        if (canvas.width !== out.width) canvas.width = out.width;
        if (canvas.height !== out.height) canvas.height = out.height;
        ctx.putImageData(new ImageData(new Uint8ClampedArray(out.data), out.width, out.height), 0, 0);
      } catch (err) {
        if (err && (err.message === 'dropped' || err.message === 'cancelled')) return;
        status.textContent = `${label('Ошибка рендера:')} ${err.message || err}`;
      }
    }

    function stopPlay() {
      stopAudioPreview();
      if (rafId != null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      playBtn.textContent = label('Играть');
      syncDockPlaybackUi(false);
    }

    function tickPlay(now) {
      if (rafId == null) return;
      const fps = activeFps();
      const elapsedSec = (now - playStartMs) / 1000;
      let target = Math.floor(elapsedSec * fps);
      if (target >= totalFrames) {
        if (loopIn.checked) {
          playStartMs = now;
          target = 0;
          startAudioPreview(0);
        } else {
          renderAt(totalFrames - 1);
          stopPlay();
          return;
        }
      }
      syncAudioPreviewGain(elapsedSec);
      if (target !== current) renderAt(target);
      rafId = requestAnimationFrame(tickPlay);
    }

    playBtn.onclick = () => {
      if (rafId != null) {
        stopPlay();
        return;
      }
      if (!source || totalFrames <= 0) return;
      const fps = activeFps();
      if (current >= totalFrames - 1) current = 0;
      playBtn.textContent = label('Пауза');
      syncDockPlaybackUi(true);
      const startSec = current / fps;
      playStartMs = performance.now() - startSec * 1000;
      startAudioPreview(startSec);
      rafId = requestAnimationFrame(tickPlay);
    };

    dlg.querySelector('#tlStop').onclick = () => {
      stopPlay();
      renderAt(0);
    };
    dlg.querySelector('#tlPrevFrame').onclick = () => {
      stopPlay();
      if (totalFrames > 0) renderAt(current - 1);
    };
    dlg.querySelector('#tlNextFrame').onclick = () => {
      stopPlay();
      if (totalFrames > 0) renderAt(current + 1);
    };

    scrub.oninput = () => {
      stopPlay();
      renderAt(Number(scrub.value));
      syncKfInput();
    };

    qualitySel.onchange = () => {
      settings.quality = VALID_QUALITIES[qualitySel.value] ? qualitySel.value : 'preview';
      frameCache.clear();
      markTouched();
      updateResInfo();
      if (source && totalFrames > 0) renderAt(current);
    };

    exportResSel.onchange = updateResInfo;

    function recomputeTimelineLength() {
      if (!source) return;
      const fps = activeFps();
      if (source.kind === 'image') {
        totalFrames = Math.max(2, Math.min(360, fps * settings.maxSec));
      } else {
        const dur = Math.min(source.duration || settings.maxSec, settings.maxSec);
        totalFrames = Math.max(1, Math.floor(dur * fps));
      }
      scrub.max = String(Math.max(0, totalFrames - 1));
      if (current >= totalFrames) current = totalFrames - 1;
      updateResInfo();
      renderAt(current);
    }

    fpsIn.onchange = () => {
      settings.fps = activeFps();
      fpsIn.value = String(settings.fps);
      frameCache.clear();
      markTouched();
      recomputeTimelineLength();
    };
    maxSecIn.onchange = () => {
      settings.maxSec = Math.max(1, Math.min(180, Math.round(Number(maxSecIn.value) || DEFAULT_SETTINGS.maxSec)));
      maxSecIn.value = String(settings.maxSec);
      markTouched();
      recomputeTimelineLength();
    };
    loopIn.onchange = () => {
      settings.loop = Boolean(loopIn.checked);
      markTouched();
    };

    dlg.querySelector('#tlFromCurrent').onclick = () => {
      stopPlay();
      const srcCanvas = document.getElementById('canvas');
      if (!srcCanvas || !srcCanvas.width) {
        status.textContent = label('Сначала откройте изображение в редакторе.');
        return;
      }
      clearSource();
      const copyCanvas = document.createElement('canvas');
      copyCanvas.width = srcCanvas.width;
      copyCanvas.height = srcCanvas.height;
      copyCanvas.getContext('2d').drawImage(srcCanvas, 0, 0);
      source = { kind: 'image', width: copyCanvas.width, height: copyCanvas.height, canvas: copyCanvas };
      const fps = activeFps();
      totalFrames = Math.max(2, Math.min(360, fps * settings.maxSec));
      scrub.max = String(totalFrames - 1);
      updateResInfo();
      status.textContent = `${label('Создано кадров:')} ${totalFrames} (${source.width}×${source.height})`;
      renderAt(0);
    };

    const videoIn = dlg.querySelector('#tlVideoInput');
    dlg.querySelector('#tlLoadVideo').onclick = () => videoIn.click();
    videoIn.onchange = async () => {
      const file = videoIn.files && videoIn.files[0];
      if (!file) return;
      stopPlay();
      clearSource();
      status.textContent = label('Чтение метаданных видео…');
      const url = URL.createObjectURL(file);
      const video = document.createElement('video');
      video.muted = true;
      video.playsInline = true;
      video.preload = 'auto';
      video.src = url;
      try {
        await new Promise((res, rej) => {
          video.onloadedmetadata = res;
          video.onerror = () => rej(new Error('video'));
        });
      } catch (_e) {
        URL.revokeObjectURL(url);
        videoIn.value = '';
        status.textContent = label('Не удалось прочитать видеофайл.');
        return;
      }
      const w = video.videoWidth || 320;
      const h = video.videoHeight || 240;
      const duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : settings.maxSec;
      const A = audioApi();
      const audioMeta = A ? await A.probeAudioFromFile(file, video) : { hasAudio: false };
      source = {
        kind: 'video',
        file,
        url,
        video,
        width: w,
        height: h,
        duration,
        audioBuffer: audioMeta.audioBuffer || null,
        audioMeta
      };
      const prevName = audioState.sourceName;
      const prevSize = audioState.sourceSize;
      const hadExpected = Boolean(prevName);
      const sameSource = hadExpected && prevName === file.name && (prevSize <= 0 || prevSize === file.size);
      const rebindMismatch = hadExpected && !sameSource;
      if (!sameSource) {
        audioState = A ? A.normalizeAudioConfig({
          sourceName: file.name,
          sourceSize: file.size,
          codec: audioMeta.codec || '',
          sampleRate: audioMeta.sampleRate || 0,
          channels: audioMeta.channels || 0,
          durationSec: audioMeta.durationSec || duration,
          startOffsetSec: audioMeta.startOffsetSec || 0,
          waveformPeaks: audioMeta.waveformPeaks || null,
          includeInExport: Boolean(audioMeta.audioBuffer)
        }) : audioState;
      } else {
        audioState.durationSec = audioMeta.durationSec || duration;
        audioState.waveformPeaks = audioMeta.waveformPeaks || audioState.waveformPeaks;
      }
      const fps = activeFps();
      const dur = Math.min(duration, settings.maxSec);
      totalFrames = Math.max(1, Math.floor(dur * fps));
      videoIn.value = '';
      scrub.max = String(Math.max(0, totalFrames - 1));
      updateResInfo();
      syncAudioUi();
      if (audioMeta.memoryWarning) {
        status.textContent = `${audioMeta.memoryWarning} (${totalFrames} кадр., ${w}×${h})`;
      } else if (rebindMismatch) {
        status.textContent = `Файл «${file.name}» не совпадает с «${prevName}» — настройки аудио сброшены`;
      } else if (sameSource) {
        status.textContent = `Аудио привязано к проекту «${file.name}»: ${totalFrames} кадр.`;
      } else {
        status.textContent = audioMeta.hasAudio
          ? `${label('Видео + аудио готовы:')} ${totalFrames} кадр. (${w}×${h})`
          : `${label('Видео готово (без аудио):')} ${totalFrames} кадр. (${w}×${h})`;
      }
      renderAt(0);
    };

    if (audioMuteChk) {
      audioMuteChk.onchange = () => {
        audioState.muted = Boolean(audioMuteChk.checked);
        syncAudioPreviewGain(current / activeFps());
        drawAudioWaveform();
        markTouched();
      };
    }
    if (audioVolIn) {
      audioVolIn.oninput = () => {
        audioState.volume = Number(audioVolIn.value) / 100;
        if (audioVolVal) audioVolVal.textContent = `${audioVolIn.value}%`;
        syncAudioPreviewGain(current / activeFps());
        drawAudioWaveform();
      };
      audioVolIn.onchange = () => markTouched();
    }
    [
      [audioOffsetIn, 'offsetSec'],
      [audioTrimStartIn, 'trimStart'],
      [audioTrimEndIn, 'trimEnd'],
      [audioFadeInIn, 'fadeIn'],
      [audioFadeOutIn, 'fadeOut']
    ].forEach(([inp, key]) => {
      if (!inp) return;
      inp.onchange = () => {
        audioState[key] = Number(inp.value) || 0;
        drawAudioWaveform();
        markTouched();
      };
    });
    if (exportAudioChk) {
      exportAudioChk.onchange = () => {
        audioState.includeInExport = Boolean(exportAudioChk.checked);
        markTouched();
      };
    }

    paramSel.onchange = () => {
      selectedKf = null;
      syncKfInput();
    };

    kfEaseSel.onchange = syncCurveUi;
    bzInputs.forEach((el) => { el.oninput = syncCurveUi; });

    function commitProceduralFromUi(forceEnable) {
      const key = paramSel.value;
      const M = motionApi();
      if (!key || !M) return;
      const enabled = forceEnable === true ? true : Boolean(procEnabledIn.checked);
      if (forceEnable === true) procEnabledIn.checked = true;
      const layerObj = M.normalizeProceduralTrack({
        name: procNameIn.value,
        enabled,
        type: procTypeSel.value,
        blend: procBlendSel.value,
        loopMode: procLoopSel.value,
        frequency: Number(procFreqIn.value),
        amplitude: Number(procAmpIn.value),
        offset: Number(procOffsetIn.value),
        phase: Number(procPhaseIn.value),
        startSec: Number(procStartIn.value),
        duration: Number(procDurIn.value),
        seed: Number(procSeedIn.value),
        envelope: {
          type: envTypeSel.value,
          attack: Number(envAttIn.value),
          release: Number(envRelIn.value)
        }
      });
      const layers = getProcLayers(procedural, key).slice();
      if (!layers.length) {
        selectedProcIdx = addProcLayer(procedural, key, layerObj);
      } else {
        const idx = Math.max(0, Math.min(layers.length - 1, selectedProcIdx));
        layers[idx] = layerObj;
        setProcLayers(procedural, key, layers);
        selectedProcIdx = idx;
      }
      markTouched();
      syncProceduralUi();
      renderTracksUi();
      renderAt(current);
    }

    procLayerSel.onchange = () => {
      selectedProcIdx = Math.max(0, Number(procLayerSel.value) || 0);
      syncProceduralUi();
      renderTracksUi();
    };

    [procNameIn, procEnabledIn, procTypeSel, procBlendSel, procLoopSel, procFreqIn, procAmpIn, procOffsetIn, procPhaseIn, procStartIn, procDurIn, procSeedIn, envTypeSel, envAttIn, envRelIn]
      .forEach((el) => { el.onchange = () => commitProceduralFromUi(el !== procEnabledIn && el !== procNameIn); });

    procAddBtn.onclick = () => {
      const key = paramSel.value;
      if (!key) return;
      const idx = addProcLayer(procedural, key, {
        enabled: true,
        type: 'sine',
        blend: getProcLayers(procedural, key).length ? 'add' : 'replace',
        duration: settings.maxSec
      });
      if (idx >= 0) {
        selectedProcIdx = idx;
        markTouched();
        syncProceduralUi();
        renderTracksUi();
        renderAt(current);
      }
    };

    procDupBtn.onclick = () => {
      const key = paramSel.value;
      if (!key) return;
      const idx = duplicateProcLayer(procedural, key, selectedProcIdx);
      if (idx >= 0) {
        selectedProcIdx = idx;
        markTouched();
        syncProceduralUi();
        renderTracksUi();
        renderAt(current);
      }
    };

    procUpBtn.onclick = () => {
      const key = paramSel.value;
      if (!key || selectedProcIdx <= 0) return;
      if (moveProcLayer(procedural, key, selectedProcIdx, selectedProcIdx - 1)) {
        selectedProcIdx -= 1;
        markTouched();
        syncProceduralUi();
        renderTracksUi();
        renderAt(current);
      }
    };

    procDownBtn.onclick = () => {
      const key = paramSel.value;
      const layers = getProcLayers(procedural, key);
      if (!key || selectedProcIdx >= layers.length - 1) return;
      if (moveProcLayer(procedural, key, selectedProcIdx, selectedProcIdx + 1)) {
        selectedProcIdx += 1;
        markTouched();
        syncProceduralUi();
        renderTracksUi();
        renderAt(current);
      }
    };

    procResetBtn.onclick = () => {
      const key = paramSel.value;
      if (!key) return;
      if (resetProcLayer(procedural, key, selectedProcIdx, settings.maxSec)) {
        markTouched();
        syncProceduralUi();
        renderTracksUi();
        renderAt(current);
      }
    };

    procDelBtn.onclick = () => {
      const key = paramSel.value;
      if (!key || !removeProcLayer(procedural, key, selectedProcIdx)) return;
      const remaining = getProcLayers(procedural, key).length;
      selectedProcIdx = Math.max(0, Math.min(selectedProcIdx, remaining - 1));
      markTouched();
      syncProceduralUi();
      renderTracksUi();
      renderAt(current);
    };

    function applyMotionPresetMode(asNewLayer) {
      const M = motionApi();
      if (!M) return;
      const preset = M.MOTION_PRESETS.find((p) => p.id === presetSel.value);
      if (!preset) return;
      const pipeline = currentPipeline();
      let targetKey = paramSel.value;
      const matchedStep = pipeline.find((s) => s.effect === preset.effect);
      if (matchedStep && paramMetaMap.has(`${matchedStep.uid}:${preset.param}`)) {
        targetKey = `${matchedStep.uid}:${preset.param}`;
        paramSel.value = targetKey;
      }
      if (!targetKey) return;
      const layerObj = M.normalizeProceduralTrack(Object.assign({ name: preset.name, enabled: true, duration: settings.maxSec }, preset.proc));
      const layers = getProcLayers(procedural, targetKey).slice();
      if (asNewLayer || !layers.length) {
        if (asNewLayer && layers.length && layerObj.blend === 'replace') {
          layerObj.blend = 'add';
        }
        selectedProcIdx = addProcLayer(procedural, targetKey, layerObj);
      } else {
        const idx = Math.max(0, Math.min(layers.length - 1, selectedProcIdx));
        layers[idx] = layerObj;
        setProcLayers(procedural, targetKey, layers);
        selectedProcIdx = idx;
      }
      markTouched();
      syncProceduralUi();
      renderTracksUi();
      renderAt(current);
      status.textContent = `${label('Применён шаблон')}: ${preset.name}`;
    }

    applyPresetBtn.onclick = () => applyMotionPresetMode(false);
    addPresetLayerBtn.onclick = () => applyMotionPresetMode(true);

    function commitBpm() {
      const M = motionApi();
      const raw = {
        enabled: Boolean(bpmEnabledIn.checked),
        bpm: Number(bpmValIn.value),
        division: Number(bpmDivSel.value),
        snap: Boolean(bpmSnapIn.checked)
      };
      bpmState = M ? M.normalizeBpm(raw) : raw;
      markTouched();
    }
    [bpmEnabledIn, bpmValIn, bpmDivSel, bpmSnapIn].forEach((el) => { el.onchange = commitBpm; });

    dlg.querySelector('#tlAddKf').onclick = () => {
      const key = paramSel.value;
      if (!key) return;
      const meta = paramMetaMap.get(key);
      let val = Number(kfValIn.value);
      if (!Number.isFinite(val)) return;
      if (meta) {
        val = clampNumber(val, meta.min, meta.max);
        if (meta.isInt) val = Math.round(val);
        kfValIn.value = val;
      }
      const M = motionApi();
      const targetFrame = M ? M.snapFrameToBpm(current, activeFps(), bpmState) : current;
      const added = addKeyframe(tracks, key, targetFrame, val, kfEaseSel.value, currentCurveOpts());
      if (added) {
        selectedKf = { key, frame: added.frame };
        markTouched();
        syncKfInput();
        renderAt(added.frame);
      }
    };

    dlg.querySelector('#tlDupKf').onclick = () => {
      const key = paramSel.value;
      if (!key) return;
      const sourceFrame = selectedKf && selectedKf.key === key ? selectedKf.frame : current;
      const maxFrame = Math.max(1, totalFramesCount() - 1);
      const targetFrame = Math.min(maxFrame, sourceFrame + 1);
      const dup = duplicateKeyframe(tracks, key, sourceFrame, targetFrame);
      if (dup) {
        selectedKf = { key, frame: dup.frame };
        markTouched();
        syncKfInput();
        renderAt(dup.frame);
      }
    };

    dlg.querySelector('#tlDelKf').onclick = () => {
      const key = paramSel.value;
      if (!key) return;
      const targetFrame = selectedKf && selectedKf.key === key ? selectedKf.frame : current;
      if (removeKeyframe(tracks, key, targetFrame)) {
        selectedKf = null;
        markTouched();
        syncKfInput();
        renderAt(current);
      }
    };

    dlg.querySelector('#tlClearKf').onclick = () => {
      const key = paramSel.value;
      if (!key) return;
      const count = (tracks[key] || []).length;
      if (count && typeof window.confirm === 'function'
        && !window.confirm(label(`Удалить ключевые кадры трека (${count})?`))) return;
      delete tracks[key];
      selectedKf = null;
      markTouched();
      syncKfInput();
      renderAt(current);
    };

    cancelExportBtn.onclick = () => {
      exportAbort = true;
      cancelExportBtn.disabled = true;
      status.textContent = label('Отмена экспорта…');
    };

    exportBtn.onclick = async () => {
      if (exporting) return;
      if (!source || totalFrames <= 0 || typeof MediaRecorder === 'undefined') {
        status.textContent = label('Нет кадров или MediaRecorder не поддерживается.');
        return;
      }
      stopPlay();
      exporting = true;
      exportAbort = false;
      exportBtn.disabled = true;
      cancelExportBtn.hidden = false;
      cancelExportBtn.disabled = false;

      const fps = activeFps();
      const exportDims = resolveExportDimensions(source.width, source.height, exportResSel.value);
      const exportCanvas = document.createElement('canvas');
      exportCanvas.width = exportDims.width;
      exportCanvas.height = exportDims.height;
      const cState = activeColorState();
      const workSpace = cState.workingSpace === 'display-p3' ? 'display-p3' : 'srgb';
      const targetOutSpace = cState.outputSpace === 'display-p3' ? 'display-p3' : 'srgb';
      let p3Ctx = null;
      if (targetOutSpace === 'display-p3') {
        try {
          const testCtx = exportCanvas.getContext('2d', { colorSpace: 'display-p3' });
          if (testCtx && testCtx.getContextAttributes && testCtx.getContextAttributes().colorSpace === 'display-p3') {
            p3Ctx = testCtx;
          }
        } catch (_p3Err) { p3Ctx = null; }
      }
      const actualVideoSpace = p3Ctx ? 'display-p3' : 'srgb';
      const ectx = p3Ctx || exportCanvas.getContext('2d');
      const mimeType = exportCodecSel.value || 'video/webm';
      const ext = mimeType.includes('mp4') ? 'mp4' : 'webm';
      const A_MOD = audioApi();
      const M_MOD = root.DSA_WEBM_MUXER || null;
      const wantsAudio = Boolean(exportAudioChk && exportAudioChk.checked && source.audioBuffer && A_MOD && M_MOD);
      const caps = (A_MOD && M_MOD && !mimeType.includes('mp4'))
        ? await A_MOD.probeAudioCapabilities(exportDims.width, exportDims.height, fps, source.audioBuffer ? source.audioBuffer.numberOfChannels : 2)
        : { webCodecsVideo: false, webCodecsAudio: false };

      if (M_MOD && caps.webCodecsVideo && (!wantsAudio || caps.webCodecsAudio)) {
        let vEncoder = null;
        try {
          const encW = Math.max(2, exportDims.width & ~1);
          const encH = Math.max(2, exportDims.height & ~1);
          exportCanvas.width = encW;
          exportCanvas.height = encH;
          const muxer = M_MOD.createWebMMuxer({
            width: encW,
            height: encH,
            videoCodec: caps.videoCodec === 'vp8' ? 'V_VP8' : 'V_VP9',
            color: actualVideoSpace === 'display-p3'
              ? { primaries: 12, transfer: 13, matrix: 1, range: 1 }
              : { primaries: 1, transfer: 13, matrix: 1, range: 1 },
            audio: wantsAudio ? {
              sampleRate: 48000,
              inputSampleRate: source.audioBuffer.sampleRate || 48000,
              channels: Math.min(2, source.audioBuffer.numberOfChannels || 2)
            } : null
          });
          let vErr = null;
          vEncoder = new VideoEncoder({
            output: (chunk) => muxer.addVideoChunk(chunk),
            error: (e) => { vErr = e; }
          });
          vEncoder.configure({
            codec: caps.videoCodec,
            width: encW,
            height: encH,
            framerate: fps,
            bitrate: Math.min(20_000_000, Math.max(1_500_000, Math.round(encW * encH * fps * 0.12)))
          });

          const startedAt = performance.now();
          const A = window.DSA;
          const gMask = activeGlobalMask();
          const tintState = currentState().tint;
          const basePipeline = currentPipeline();

          for (let i = 0; i < totalFrames; i += 1) {
            if (exportAbort) break;
            if (vErr) throw vErr;
            while (vEncoder.encodeQueueSize > 8) {
              if (exportAbort) break;
              await new Promise((r) => setTimeout(r, 8));
            }
            const srcImg = await decodeFrame(i, encW, encH);
            if (!srcImg || exportAbort) break;
            const evaluated = evaluateStateAtFrame(basePipeline, tracks, i, A, tintState, { procedural, fps });
            renderSeq += 1;
            const out = await processFrameWithWorker(renderSeq, srcImg, evaluated, gMask);
            if (exportAbort) break;
            let frameBytes = out.data;
            if (workSpace !== actualVideoSpace && root.DSA_COLOR && typeof root.DSA_COLOR.convertRgbaBuffer === 'function') {
              frameBytes = root.DSA_COLOR.convertRgbaBuffer(out.data, workSpace, actualVideoSpace, { gamutMap: 'luma-preserve' });
            }
            const frameImgData = actualVideoSpace === 'display-p3'
              ? new ImageData(new Uint8ClampedArray(frameBytes), out.width, out.height, { colorSpace: 'display-p3' })
              : new ImageData(new Uint8ClampedArray(frameBytes), out.width, out.height);
            ectx.putImageData(frameImgData, 0, 0);
            const tsUs = Math.round((i / fps) * 1e6);
            const durUs = Math.round(1e6 / fps);
            const vFrame = new VideoFrame(exportCanvas, { timestamp: tsUs, duration: durUs });
            vEncoder.encode(vFrame, { keyFrame: i % Math.max(1, fps) === 0 });
            vFrame.close();

            const elapsedMs = performance.now() - startedAt;
            const avgMs = elapsedMs / (i + 1);
            const leftSec = Math.max(0, Math.round(((totalFrames - i - 1) * avgMs) / 1000));
            const pct = Math.round(((i + 1) / totalFrames) * 100);
            status.textContent = `${label('Экспорт A/V')}: ${i + 1}/${totalFrames} (${pct}%) · ~${leftSec} с`;
          }

          if (!exportAbort && wantsAudio) {
            status.textContent = label('Кодирование аудио Opus…');
            await A_MOD.encodeAudioBufferToOpus(source.audioBuffer, audioState, totalFrames / fps, muxer, {
              isAborted: () => exportAbort,
              getGainAtTime: (tSec) => evaluateStateAtFrame(basePipeline, tracks, tSec * fps, A, tintState, { procedural, fps }).audioGain
            });
          }
          await vEncoder.flush();
          vEncoder.close();
          vEncoder = null;

          if (exportAbort) {
            status.textContent = label('Экспорт отменён.');
          } else {
            const bytes = muxer.finalize(Math.round((totalFrames / fps) * 1000));
            const blob = new Blob([bytes], { type: 'video/webm' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = 'dither-animation.webm';
            a.click();
            URL.revokeObjectURL(url);
            status.textContent = `${label('Готово (VP9 + Opus):')} ${encW}×${encH} (${(blob.size / (1024 * 1024)).toFixed(2)} МБ)`;
          }
        } catch (err) {
          status.textContent = `${label('Ошибка A/V экспорта:')} ${err && err.message ? err.message : err}`;
        } finally {
          if (vEncoder) { try { vEncoder.close(); } catch (_e) { /* noop */ } }
          exportCanvas.width = 0;
          exportCanvas.height = 0;
          exporting = false;
          exportBtn.disabled = false;
          cancelExportBtn.hidden = true;
        }
        return;
      }

      if (wantsAudio && (!caps.webCodecsVideo || !caps.webCodecsAudio)) {
        status.textContent = label('WebCodecs/Opus недоступны — экспорт без звука…');
      }
      let stream = null;
      let rec = null;

      try {
        stream = exportCanvas.captureStream(0);
        const videoTrack = stream.getVideoTracks()[0];
        const canRequestFrame = Boolean(videoTrack && typeof videoTrack.requestFrame === 'function');
        if (!canRequestFrame) {
          stream.getTracks().forEach((t) => t.stop());
          stream = exportCanvas.captureStream(fps);
        }

        rec = new MediaRecorder(stream, { mimeType });
        const chunks = [];
        const stopped = new Promise((resolve, reject) => {
          rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
          rec.onerror = (e) => reject(e && e.error ? e.error : new Error('MediaRecorder error'));
          rec.onstop = () => resolve();
        });

        rec.start();
        const startedAt = performance.now();
        const A = window.DSA;
        const gMask = activeGlobalMask();
        const tintState = currentState().tint;
        const basePipeline = currentPipeline();

        for (let i = 0; i < totalFrames; i += 1) {
          if (exportAbort) break;
          const srcImg = await decodeFrame(i, exportDims.width, exportDims.height);
          if (!srcImg || exportAbort) break;
          const evaluated = evaluateStateAtFrame(basePipeline, tracks, i, A, tintState, {
            procedural,
            fps
          });
          renderSeq += 1;
          const out = await processFrameWithWorker(renderSeq, srcImg, evaluated, gMask);
          if (exportAbort) break;
          ectx.putImageData(new ImageData(new Uint8ClampedArray(out.data), out.width, out.height), 0, 0);
          if (canRequestFrame) videoTrack.requestFrame();
          const elapsedMs = performance.now() - startedAt;
          const avgMs = elapsedMs / (i + 1);
          const leftSec = Math.max(0, Math.round(((totalFrames - i - 1) * avgMs) / 1000));
          const pct = Math.round(((i + 1) / totalFrames) * 100);
          status.textContent = `${label('Экспорт')}: ${i + 1}/${totalFrames} (${pct}%) · ~${leftSec} с`;
          await new Promise((r) => setTimeout(r, canRequestFrame ? Math.max(16, Math.round(1000 / fps)) : Math.round(1000 / fps)));
        }

        if (rec.state !== 'inactive') rec.stop();
        await stopped;

        if (exportAbort) {
          status.textContent = label('Экспорт отменён.');
        } else {
          const blob = new Blob(chunks, { type: mimeType });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = `dither-animation.${ext}`;
          a.click();
          URL.revokeObjectURL(url);
          status.textContent = `${label('Готово:')} ${exportDims.width}×${exportDims.height} (${(blob.size / (1024 * 1024)).toFixed(2)} МБ)`;
        }
      } catch (err) {
        status.textContent = `${label('Ошибка экспорта:')} ${err && err.message ? err.message : err}`;
      } finally {
        if (stream) stream.getTracks().forEach((t) => t.stop());
        exportCanvas.width = 0;
        exportCanvas.height = 0;
        exporting = false;
        exportBtn.disabled = false;
        cancelExportBtn.hidden = true;
      }
    };

    if (dockPlayBtn) dockPlayBtn.onclick = () => playBtn.click();

    const collapseBtn = dlg.querySelector('#tlCollapseBtn');
    const expandBtn = dlg.querySelector('#tlExpandBtn');
    const headCloseBtn = dlg.querySelector('#tlHeadClose');
    const resizer = dlg.querySelector('#tlResizer');

    const preserveCanvasPan = (fn) => {
      const sc = document.getElementById('canvasScroll');
      const sl = sc ? sc.scrollLeft : 0;
      const st = sc ? sc.scrollTop : 0;
      fn();
      if (sc) {
        sc.scrollLeft = sl;
        sc.scrollTop = st;
      }
    };

    if (collapseBtn) {
      collapseBtn.onclick = () => {
        preserveCanvasPan(() => {
          const cur = dlg.dataset.tlState;
          applyDockState(dlg, cur === 'collapsed' ? 'compact' : 'collapsed', true);
        });
      };
    }
    if (expandBtn) {
      expandBtn.onclick = () => {
        preserveCanvasPan(() => {
          const cur = dlg.dataset.tlState;
          applyDockState(dlg, cur === 'expanded' ? 'compact' : 'expanded', true);
        });
      };
    }

    if (resizer) {
      let dragging = false;
      let startY = 0;
      let startH = 210;
      const setResizerAria = (h) => {
        resizer.setAttribute('aria-valuenow', String(Math.round(h)));
        resizer.setAttribute('aria-valuemin', '140');
        resizer.setAttribute('aria-valuemax', String(Math.max(220, Math.round(window.innerHeight * 0.62))));
      };
      const applyHeight = (h, persist) => {
        const clamped = clampDockHeight(h);
        preserveCanvasPan(() => {
          dlg.dataset.tlState = 'compact';
          dlg.style.setProperty('--tl-dock-h', `${clamped}px`);
          setResizerAria(clamped);
        });
        if (persist) {
          try {
            window.localStorage.setItem(TL_HEIGHT_KEY, String(clamped));
            window.localStorage.setItem(TL_STATE_KEY, 'compact');
          } catch (_) {}
        }
      };
      resizer.addEventListener('pointerdown', (event) => {
        if (event.button !== 0) return;
        dragging = true;
        startY = event.clientY;
        startH = dlg.getBoundingClientRect().height;
        resizer.setAttribute('data-dragging', '');
        if (typeof resizer.setPointerCapture === 'function') resizer.setPointerCapture(event.pointerId);
        event.preventDefault();
      });
      resizer.addEventListener('pointermove', (event) => {
        if (!dragging) return;
        applyHeight(startH + (startY - event.clientY), false);
      });
      const stopDrag = (event) => {
        if (!dragging) return;
        dragging = false;
        resizer.removeAttribute('data-dragging');
        if (event && typeof resizer.releasePointerCapture === 'function') {
          try { resizer.releasePointerCapture(event.pointerId); } catch (_) {}
        }
        applyHeight(dlg.getBoundingClientRect().height, true);
      };
      resizer.addEventListener('pointerup', stopDrag);
      resizer.addEventListener('pointercancel', stopDrag);
      resizer.addEventListener('lostpointercapture', stopDrag);
      resizer.addEventListener('keydown', (event) => {
        const curH = dlg.getBoundingClientRect().height || 210;
        const step = event.shiftKey ? 40 : 16;
        if (event.key === 'ArrowUp') { event.preventDefault(); applyHeight(curH + step, true); }
        else if (event.key === 'ArrowDown') { event.preventDefault(); applyHeight(curH - step, true); }
        else if (event.key === 'Home') { event.preventDefault(); applyHeight(140, true); }
        else if (event.key === 'End') { event.preventDefault(); applyHeight(Math.round(window.innerHeight * 0.62), true); }
      });
    }

    const doClose = () => {
      if (exporting) exportAbort = true;
      stopPlay();
      closeDock(dlg);
    };
    dlg.querySelector('#tlClose').onclick = doClose;
    if (headCloseBtn) headCloseBtn.onclick = doClose;

    dlg.onclose = () => {
      if (typeof document !== 'undefined' && document.body) {
        document.body.classList.remove('tl-mobile-expanded');
      }
      if (exporting) exportAbort = true;
      stopPlay();
      clearSource();
      terminateWorker();
      if (opener && typeof opener.focus === 'function' && document.contains(opener)) {
        opener.focus({ preventScroll: true });
      }
    };

    dlg._refreshOnOpen = () => {
      syncPreview();
      syncScrubFill();
      updateCounter();
      updateResInfo();
      syncAudioUi();
      populateParams();
    };
    dlg.dataset.wired = '1';

    let initialState = 'compact';
    try { initialState = window.localStorage.getItem(TL_STATE_KEY) || 'compact'; } catch (_) {}
    applyDockState(dlg, initialState, false);

    dlg._refreshOnOpen();
    refreshLabels = () => {
      populateParams();
      updateResInfo();
    };
    hookLanguage();
    dlg.showModal();
    const firstAction = dlg.querySelector('#tlLoadVideo');
    if (firstAction && dlg.dataset.tlState !== 'collapsed') firstAction.focus({ preventScroll: true });
  }

  function isOpen() {
    const dlg = typeof document !== 'undefined' ? document.getElementById('timelineDialog') : null;
    return Boolean(dlg && !dlg.hidden);
  }

  function close() {
    const dlg = typeof document !== 'undefined' ? document.getElementById('timelineDialog') : null;
    closeDock(dlg);
  }

  root.DSA_TIMELINE = {
    open,
    close,
    isOpen,
    evalTrack,
    ease,
    QUALITY_LIMITS,
    resolvePreviewDimensions,
    resolveExportDimensions,
    assessVideoMemory,
    estimateExportStats,
    createFrameCache,
    normalizeTimeline,
    hasData,
    exportState,
    importState,
    addKeyframe,
    removeKeyframe,
    moveKeyframe,
    duplicateKeyframe,
    getProcLayers,
    addProcLayer,
    duplicateProcLayer,
    removeProcLayer,
    moveProcLayer,
    resetProcLayer,
    listAnimatableParams,
    evaluateStateAtFrame,
    probeCodecs,
    probeWebCodecsSupport,
    estimateMemoryBytes
  };
})(typeof self !== 'undefined' ? self : this);
