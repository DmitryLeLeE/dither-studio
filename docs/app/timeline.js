/* Dither Studio Web — Timeline Editor, Keyframe Animation & Local Video Processing. */
(function (root) {
  'use strict';

  function ease(t, kind) {
    const x = Math.min(1, Math.max(0, Number(t) || 0));
    if (kind === 'ease_in') return x * x;
    if (kind === 'ease_out') return 1 - (1 - x) * (1 - x);
    if (kind === 'ease_in_out') return x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2;
    return x;
  }

  function evalTrack(keyframes, frameIdx) {
    if (!keyframes.length) return null;
    const sorted = keyframes.slice().sort((a, b) => a.frame - b.frame);
    if (frameIdx <= sorted[0].frame) return sorted[0].value;
    if (frameIdx >= sorted[sorted.length - 1].frame) return sorted[sorted.length - 1].value;
    for (let i = 0; i < sorted.length - 1; i += 1) {
      const a = sorted[i];
      const b = sorted[i + 1];
      if (frameIdx >= a.frame && frameIdx <= b.frame) {
        const span = Math.max(1, b.frame - a.frame);
        const t = ease((frameIdx - a.frame) / span, a.easing);
        return a.value + (b.value - a.value) * t;
      }
    }
    return sorted[sorted.length - 1].value;
  }

  function ensureDialog() {
    let dlg = document.getElementById('timelineDialog');
    if (dlg) return dlg;
    dlg = document.createElement('dialog');
    dlg.id = 'timelineDialog';
    dlg.className = 'app-dialog';
    dlg.style.maxWidth = '720px';
    dlg.innerHTML = `
      <form method="dialog" class="dialog-head">
        <h2>Timeline &amp; Видео</h2>
        <button class="icon-btn" type="submit" aria-label="Закрыть">✕</button>
      </form>
      <div class="dialog-body" style="display:flex;flex-direction:column;gap:12px;">
        <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;">
          <button type="button" class="btn tiny accent" id="tlLoadVideo">Загрузить видео (MP4/WebM)</button>
          <button type="button" class="btn tiny" id="tlFromCurrent">Из текущего кадра (16 кадров)</button>
          <label style="display:flex;gap:4px;align-items:center;">FPS
            <input type="number" id="tlFps" min="2" max="30" value="12" style="width:52px;">
          </label>
          <label style="display:flex;gap:4px;align-items:center;">До (сек)
            <input type="number" id="tlMaxSec" min="1" max="15" value="4" style="width:52px;">
          </label>
          <label style="display:flex;gap:4px;align-items:center;"><input type="checkbox" id="tlLoop" checked> Loop</label>
          <input type="file" id="tlVideoInput" accept="video/*" hidden>
        </div>

        <div style="display:flex;justify-content:center;background:#111;border-radius:10px;padding:8px;min-height:220px;align-items:center;">
          <canvas id="tlPreview" width="320" height="200" style="max-width:100%;max-height:280px;border-radius:6px;"></canvas>
        </div>

        <div style="display:flex;gap:8px;align-items:center;">
          <button type="button" class="btn tiny" id="tlPlay">Play</button>
          <input type="range" id="tlScrub" min="0" max="0" value="0" style="flex:1;">
          <span id="tlCounter" style="min-width:74px;text-align:right;font-variant-numeric:tabular-nums;">0 / 0</span>
        </div>

        <div style="padding:10px;border:1px solid var(--line);border-radius:10px;display:flex;flex-direction:column;gap:8px;">
          <div style="font-weight:600;font-size:12px;">Keyframes (анимация параметра активного эффекта)</div>
          <div style="display:flex;flex-wrap:wrap;gap:6px;align-items:center;">
            <select id="tlParamKey" class="pselect" style="width:auto;min-width:150px;"></select>
            <input type="number" id="tlKfVal" step="any" style="width:80px;" title="Значение в текущем кадре">
            <select id="tlKfEase" class="pselect" style="width:auto;">
              <option value="linear">Linear</option>
              <option value="ease_in">Ease In</option>
              <option value="ease_out">Ease Out</option>
              <option value="ease_in_out">Ease In Out</option>
            </select>
            <button type="button" class="btn tiny" id="tlAddKf">+ Keyframe</button>
            <button type="button" class="btn tiny ghost" id="tlClearKf">Очистить трек</button>
          </div>
          <div id="tlKfList" style="font-size:12px;color:var(--muted);">Ключевых кадров нет.</div>
        </div>
      </div>
      <div class="dialog-foot" style="display:flex;justify-content:space-between;gap:8px;">
        <span id="tlStatus" style="font-size:12px;color:var(--muted);">Готово к работе</span>
        <div style="display:flex;gap:8px;">
          <button type="button" class="btn accent" id="tlExportWebm">Экспорт WebM</button>
          <button type="button" class="btn" id="tlClose">Закрыть</button>
        </div>
      </div>
    `;
    document.body.appendChild(dlg);
    return dlg;
  }

  function open() {
    const dlg = ensureDialog();
    const canvas = dlg.querySelector('#tlPreview');
    const ctx = canvas.getContext('2d');
    const scrub = dlg.querySelector('#tlScrub');
    const counter = dlg.querySelector('#tlCounter');
    const fpsIn = dlg.querySelector('#tlFps');
    const maxSecIn = dlg.querySelector('#tlMaxSec');
    const loopIn = dlg.querySelector('#tlLoop');
    const playBtn = dlg.querySelector('#tlPlay');
    const status = dlg.querySelector('#tlStatus');
    const paramSel = dlg.querySelector('#tlParamKey');
    const kfValIn = dlg.querySelector('#tlKfVal');
    const kfEaseSel = dlg.querySelector('#tlKfEase');
    const kfList = dlg.querySelector('#tlKfList');

    let frames = [];
    let current = 0;
    let timer = null;
    const tracks = {};

    function currentPipeline() {
      return window.DSAPP && window.DSAPP.state ? window.DSAPP.state.pipeline : [];
    }

    function populateParams() {
      paramSel.innerHTML = '';
      const pipeline = currentPipeline();
      const A = window.DSA;
      if (!pipeline.length || !A) {
        const opt = document.createElement('option');
        opt.value = '';
        opt.textContent = 'Нет эффектов в Pipeline';
        paramSel.appendChild(opt);
        return;
      }
      pipeline.forEach((step) => {
        const eff = A.effects[step.effect];
        if (!eff) return;
        eff.params.forEach((p) => {
          if (p.type !== 'range' && p.type !== 'int') return;
          const opt = document.createElement('option');
          opt.value = `${step.uid}:${p.key}`;
          opt.textContent = `${eff.name} · ${p.label}`;
          paramSel.appendChild(opt);
        });
      });
      syncKfInput();
    }

    function syncKfInput() {
      const key = paramSel.value;
      const list = tracks[key] || [];
      kfList.textContent = list.length
        ? list.map((k) => `Кадр ${k.frame}: ${k.value} (${k.easing})`).join(' · ')
        : 'Ключевых кадров нет.';
      if (!key) return;
      const [uid, pKey] = key.split(':');
      const step = currentPipeline().find((s) => s.uid === uid);
      if (step && step.params[pKey] != null) kfValIn.value = step.params[pKey];
    }

    function renderAt(idx) {
      if (!frames.length) return;
      current = Math.min(frames.length - 1, Math.max(0, idx));
      scrub.value = String(current);
      counter.textContent = `${current + 1} / ${frames.length}`;
      const src = frames[current];
      canvas.width = src.width;
      canvas.height = src.height;

      const A = window.DSA;
      const pipeline = currentPipeline().map((step) => {
        const copy = Object.assign({}, step, { params: Object.assign({}, step.params) });
        Object.keys(tracks).forEach((tKey) => {
          const [uid, pKey] = tKey.split(':');
          if (uid === copy.uid && tracks[tKey].length) {
            const val = evalTrack(tracks[tKey], current);
            if (val != null) copy.params[pKey] = Number.isInteger(copy.params[pKey]) ? Math.round(val) : val;
          }
        });
        return copy;
      });

      if (A && pipeline.length) {
        const out = A.applyPipeline(src, pipeline, { scale: 1 });
        ctx.putImageData(new ImageData(new Uint8ClampedArray(out.data), out.width, out.height), 0, 0);
      } else {
        ctx.putImageData(src, 0, 0);
      }
    }

    function stopPlay() {
      if (timer) {
        clearInterval(timer);
        timer = null;
      }
      playBtn.textContent = 'Play';
    }

    playBtn.onclick = () => {
      if (timer) {
        stopPlay();
        return;
      }
      if (!frames.length) return;
      playBtn.textContent = 'Pause';
      const delay = Math.max(30, Math.round(1000 / Math.max(1, Number(fpsIn.value) || 12)));
      timer = setInterval(() => {
        let next = current + 1;
        if (next >= frames.length) {
          if (loopIn.checked) next = 0;
          else { stopPlay(); return; }
        }
        renderAt(next);
      }, delay);
    };

    scrub.oninput = () => {
      stopPlay();
      renderAt(Number(scrub.value));
    };

    dlg.querySelector('#tlFromCurrent').onclick = () => {
      stopPlay();
      const srcCanvas = document.getElementById('sourceCanvas') || document.getElementById('canvas');
      if (!srcCanvas || !srcCanvas.width) {
        status.textContent = 'Сначала откройте изображение в редакторе.';
        return;
      }
      const maxDim = 360;
      const scale = Math.min(1, maxDim / Math.max(srcCanvas.width, srcCanvas.height));
      const w = Math.max(1, Math.round(srcCanvas.width * scale));
      const h = Math.max(1, Math.round(srcCanvas.height * scale));
      const tmp = document.createElement('canvas');
      tmp.width = w; tmp.height = h;
      tmp.getContext('2d').drawImage(srcCanvas, 0, 0, w, h);
      const img = tmp.getContext('2d').getImageData(0, 0, w, h);
      frames = Array.from({ length: 16 }, () => new ImageData(new Uint8ClampedArray(img.data), w, h));
      scrub.max = String(frames.length - 1);
      status.textContent = `Создано 16 кадров (${w}×${h})`;
      renderAt(0);
    };

    const videoIn = dlg.querySelector('#tlVideoInput');
    dlg.querySelector('#tlLoadVideo').onclick = () => videoIn.click();
    videoIn.onchange = async () => {
      const file = videoIn.files && videoIn.files[0];
      if (!file) return;
      stopPlay();
      status.textContent = 'Декодирование видео…';
      const url = URL.createObjectURL(file);
      const video = document.createElement('video');
      video.muted = true;
      video.src = url;
      await new Promise((res, rej) => {
        video.onloadedmetadata = res;
        video.onerror = rej;
      });
      const fps = Math.max(2, Math.min(30, Number(fpsIn.value) || 12));
      const dur = Math.min(video.duration || 3, Math.max(1, Number(maxSecIn.value) || 4));
      const scale = Math.min(1, 360 / Math.max(video.videoWidth || 320, video.videoHeight || 240));
      const w = Math.max(1, Math.round((video.videoWidth || 320) * scale));
      const h = Math.max(1, Math.round((video.videoHeight || 240) * scale));
      const tmp = document.createElement('canvas');
      tmp.width = w; tmp.height = h;
      const tctx = tmp.getContext('2d');
      const total = Math.max(1, Math.floor(dur * fps));
      frames = [];
      for (let i = 0; i < total; i += 1) {
        video.currentTime = i / fps;
        await new Promise((r) => { video.onseeked = r; });
        tctx.drawImage(video, 0, 0, w, h);
        frames.push(tctx.getImageData(0, 0, w, h));
        status.textContent = `Кадр ${i + 1} / ${total}`;
      }
      URL.revokeObjectURL(url);
      videoIn.value = '';
      scrub.max = String(Math.max(0, frames.length - 1));
      status.textContent = `Загружено кадров: ${frames.length} (${w}×${h})`;
      renderAt(0);
    };

    paramSel.onchange = syncKfInput;
    dlg.querySelector('#tlAddKf').onclick = () => {
      const key = paramSel.value;
      if (!key) return;
      if (!tracks[key]) tracks[key] = [];
      tracks[key] = tracks[key].filter((k) => k.frame !== current);
      tracks[key].push({ frame: current, value: Number(kfValIn.value), easing: kfEaseSel.value });
      tracks[key].sort((a, b) => a.frame - b.frame);
      syncKfInput();
      renderAt(current);
    };
    dlg.querySelector('#tlClearKf').onclick = () => {
      const key = paramSel.value;
      if (key) delete tracks[key];
      syncKfInput();
      renderAt(current);
    };

    dlg.querySelector('#tlExportWebm').onclick = async () => {
      if (!frames.length || typeof MediaRecorder === 'undefined') {
        status.textContent = 'Нет кадров или MediaRecorder не поддерживается.';
        return;
      }
      stopPlay();
      const fps = Math.max(2, Number(fpsIn.value) || 12);
      const stream = canvas.captureStream(fps);
      const rec = new MediaRecorder(stream, { mimeType: 'video/webm' });
      const chunks = [];
      rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
      rec.onstop = () => {
        const blob = new Blob(chunks, { type: 'video/webm' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'dither-animation.webm';
        a.click();
        URL.revokeObjectURL(url);
        status.textContent = 'WebM экспортирован.';
      };
      rec.start();
      status.textContent = 'Запись WebM…';
      for (let i = 0; i < frames.length; i += 1) {
        renderAt(i);
        await new Promise((r) => setTimeout(r, Math.round(1000 / fps)));
      }
      rec.stop();
    };

    dlg.querySelector('#tlClose').onclick = () => {
      stopPlay();
      dlg.close();
    };
    dlg.onclose = stopPlay;

    populateParams();
    dlg.showModal();
  }

  root.DSA_TIMELINE = { open, evalTrack, ease };
})(typeof self !== 'undefined' ? self : this);
