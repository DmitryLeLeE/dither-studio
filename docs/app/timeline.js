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

  /* Ключевые кадры принадлежат документу, а не открытому окну: раньше объект
   * tracks создавался внутри open() и все кадры терялись при закрытии диалога
   * (пользователь закрывал окно, чтобы поправить эффект, и трек был пуст). */
  const tracks = {};
  // Последняя выбранная дорожка: без этого после закрытия диалога список
  // открывался на первом параметре и выглядел как «ключевые кадры пропали».
  let lastTrackKey = null;

  /* Подписи сглаживания: значения (value) остаются машинными, а в списке
   * ключевых кадров пользователь видит русское слово, а не ease_in_out. */
  const EASE_LABELS = {
    linear: 'Линейно',
    ease_in: 'Ускорение',
    ease_out: 'Замедление',
    ease_in_out: 'Плавно'
  };

  /* Названия эффектов и параметров приходят из каталога и склеиваются в одной
   * опции («VHS · Дрожание, px»). Автоперевод знает только целые строки, поэтому
   * части переводим сами, а при смене языка список параметров пересобираем. */
  function label(text) {
    const i18n = window.DS_I18N;
    return i18n && typeof i18n.t === 'function' ? i18n.t(text) : text;
  }

  let refreshLabels = null;
  let langHooked = false;

  function hookLanguage() {
    if (langHooked || typeof window.addEventListener !== 'function') return;
    langHooked = true;
    window.addEventListener('ds-language', () => {
      if (typeof refreshLabels === 'function') refreshLabels();
    });
  }

  /* Разметка собирается один раз. Никаких style="" — всё в modules.css
   * (.tl-*), чтобы диалог жил по дизайн-системе, а не по своим числам. */
  function ensureDialog() {
    let dlg = document.getElementById('timelineDialog');
    if (dlg) return dlg;
    dlg = document.createElement('dialog');
    dlg.id = 'timelineDialog';
    dlg.className = 'app-dialog tl-dialog';
    dlg.setAttribute('aria-labelledby', 'timelineTitle');
    dlg.innerHTML = `
      <form method="dialog" class="dialog-head">
        <h2 id="timelineTitle">Видео и кадры</h2>
        <button class="icon-btn" type="submit" aria-label="Закрыть">✕</button>
      </form>
      <div class="dialog-body tl-body">
        <div class="tl-toolbar">
          <button type="button" class="btn accent" id="tlLoadVideo">Загрузить видео</button>
          <button type="button" class="btn secondary" id="tlFromCurrent">Из текущего кадра</button>
          <label class="tl-field"><span>Кадров/с</span>
            <input type="number" id="tlFps" min="2" max="30" value="12">
          </label>
          <label class="tl-field"><span>До (сек)</span>
            <input type="number" id="tlMaxSec" min="1" max="15" value="4">
          </label>
          <label class="check"><input type="checkbox" id="tlLoop" checked>
            <span class="check-box"></span><span class="check-text">Повтор</span>
          </label>
          <input type="file" id="tlVideoInput" accept="video/*" hidden>
        </div>

        <div class="tl-preview is-empty" id="tlPreviewBox">
          <canvas id="tlPreview" class="tl-canvas" width="320" height="200" role="img" aria-label="Превью кадра"></canvas>
          <p class="tl-empty" id="tlPreviewEmpty">Загрузите видео или соберите кадры из текущего изображения</p>
        </div>

        <div class="tl-transport">
          <button type="button" class="btn tiny secondary" id="tlPlay">Играть</button>
          <input type="range" id="tlScrub" min="0" max="0" value="0" aria-label="Позиция кадра">
          <span id="tlCounter" class="tl-counter">0 / 0</span>
        </div>

        <section class="tl-kf" aria-labelledby="tlKfTitle">
          <h3 id="tlKfTitle">Ключевые кадры — анимация параметра активного эффекта</h3>
          <div class="tl-kf-row">
            <select id="tlParamKey" class="pselect tl-select" aria-label="Параметр"></select>
            <input type="number" id="tlKfVal" class="tl-num" step="any" placeholder="Значение" aria-label="Значение в текущем кадре">
            <select id="tlKfEase" class="pselect tl-select" aria-label="Сглаживание">
              <option value="linear">Линейно</option>
              <option value="ease_in">Ускорение</option>
              <option value="ease_out">Замедление</option>
              <option value="ease_in_out">Плавно</option>
            </select>
          </div>
          <div class="tl-kf-actions">
            <button type="button" class="btn tiny secondary" id="tlAddKf">+ Ключевой кадр</button>
            <button type="button" class="btn tiny ghost" id="tlClearKf">Очистить трек</button>
          </div>
          <p id="tlKfList" class="tl-kf-list">Ключевых кадров нет.</p>
        </section>
      </div>
      <div class="dialog-foot tl-foot">
        <span id="tlStatus" class="tl-status" role="status" aria-live="polite">Готово к работе</span>
        <div class="tl-foot-actions">
          <button type="button" class="btn accent" id="tlExportWebm">Экспорт WebM</button>
          <button type="button" class="btn ghost" id="tlClose">Закрыть</button>
        </div>
      </div>
    `;
    document.body.appendChild(dlg);
    return dlg;
  }

  function open() {
    const dlg = ensureDialog();
    // Куда вернуть фокус после закрытия: у нативного <dialog> это работает не
    // всегда (диалог создаётся из JS и открывается повторно), а после Esc
    // фокус иначе уезжает в <body> и рейл теряется для клавиатуры.
    const opener = document.activeElement;
    const canvas = dlg.querySelector('#tlPreview');
    const previewBox = dlg.querySelector('#tlPreviewBox');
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

    function currentPipeline() {
      return window.DSAPP && window.DSAPP.state ? window.DSAPP.state.pipeline : [];
    }

    // Пока кадров нет, вместо пустого поля стоит подсказка. Класс, а не
    // инлайн-стиль: состояние переключается одной строкой.
    function syncPreview() {
      previewBox.classList.toggle('is-empty', !frames.length);
    }

    function populateParams() {
      paramSel.innerHTML = '';
      const pipeline = currentPipeline();
      const A = window.DSA;
      if (!pipeline.length || !A) {
        const opt = document.createElement('option');
        opt.value = '';
        opt.textContent = 'В стеке нет эффектов';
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
          opt.textContent = `${label(eff.name)} · ${label(p.label)}`;
          paramSel.appendChild(opt);
        });
      });
      // Возвращаемся на дорожку, которую пользователь редактировал в прошлый
      // раз: иначе кадры «теряются» из вида, хотя tracks живут в модуле.
      if (lastTrackKey) {
        const options = Array.from(paramSel.options).map((opt) => opt.value);
        if (options.includes(lastTrackKey)) paramSel.value = lastTrackKey;
      }
      syncKfInput();
    }

    function syncKfInput() {
      const key = paramSel.value;
      if (key) lastTrackKey = key;
      const list = tracks[key] || [];
      kfList.innerHTML = '';
      if (!list.length) {
        kfList.textContent = 'Ключевых кадров нет.';
      } else {
        // По одному кадру на элемент: так каждую строку можно перевести на
        // английский по отдельности, не разбирая склеенный текст.
        list.forEach((k) => {
          const item = document.createElement('span');
          item.className = 'tl-kf-item';
          item.textContent = `Кадр ${k.frame}: ${k.value} (${EASE_LABELS[k.easing] || k.easing})`;
          kfList.appendChild(item);
        });
      }
      if (!key) return;
      const [uid, pKey] = key.split(':');
      const step = currentPipeline().find((s) => s.uid === uid);
      if (step && step.params[pKey] != null) kfValIn.value = step.params[pKey];
    }

    // Ползунок скраба рисует заполнение из --p: без этого он показывал 50 %
    // при любом положении кадра.
    function syncScrubFill() {
      if (window.DSAPP && typeof window.DSAPP.setRangeFill === 'function') {
        window.DSAPP.setRangeFill(scrub);
      }
    }

    function renderAt(idx) {
      if (!frames.length) {
        syncPreview();
        return;
      }
      current = Math.min(frames.length - 1, Math.max(0, idx));
      scrub.value = String(current);
      syncScrubFill();
      counter.textContent = `${current + 1} / ${frames.length}`;
      const src = frames[current];
      canvas.width = src.width;
      canvas.height = src.height;
      syncPreview();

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
      playBtn.textContent = 'Играть';
    }

    playBtn.onclick = () => {
      if (timer) {
        stopPlay();
        return;
      }
      if (!frames.length) return;
      playBtn.textContent = 'Пауза';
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
      try {
        await new Promise((res, rej) => {
          video.onloadedmetadata = res;
          video.onerror = () => rej(new Error('video'));
        });
      } catch (_e) {
        // CSP страницы может запретить blob-видео (media-src). Раньше отказ
        // декодера уходил необработанным промисом: в консоли ошибка, в
        // диалоге вечное «Декодирование видео…». Теперь причина видна.
        URL.revokeObjectURL(url);
        videoIn.value = '';
        status.textContent = 'Не удалось прочитать видеофайл.';
        return;
      }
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
      if (!key) return;
      const count = (tracks[key] || []).length;
      // Очистка трека — разрушающее действие: спрашиваем, если есть что терять.
      if (count && typeof window.confirm === 'function'
        && !window.confirm(T(`Удалить ключевые кадры трека (${count})?`))) return;
      delete tracks[key];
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
    // Закрытие любым путём (Esc в том числе): останавливаем воспроизведение и
    // возвращаем фокус на кнопку, которая открыла диалог.
    dlg.onclose = () => {
      stopPlay();
      if (opener && typeof opener.focus === 'function' && document.contains(opener)) {
        opener.focus({ preventScroll: true });
      }
    };

    syncPreview();
    syncScrubFill();
    populateParams();
    // Пересборка списка параметров при смене языка: склеенные подписи
    // («VHS · Дрожание, px») переводим по частям и только при перерисовке.
    refreshLabels = populateParams;
    hookLanguage();
    dlg.showModal();
    // Фокус при открытии — на первое осмысленное действие, а не в тело диалога.
    const firstAction = dlg.querySelector('#tlLoadVideo');
    if (firstAction) firstAction.focus({ preventScroll: true });
  }

  root.DSA_TIMELINE = { open, evalTrack, ease };
})(typeof self !== 'undefined' ? self : this);
