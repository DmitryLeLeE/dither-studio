/* Dither Studio Web — UI and orchestration. */
(function () {
  'use strict';

  const A = window.DSA;
  const $ = (selector) => document.querySelector(selector);
  const MAX_PREVIEW = 1400;
  const MAX_EXPORT_PIXELS = 24_000_000;

  const state = {
    sourceCanvas: null,
    sourceName: '',
    sourceWidth: 0,
    sourceHeight: 0,
    preview: null,
    previewScale: 1,
    originalCanvas: null,
    result: null,
    pipeline: [],
    selected: null,
    worker: null,
    generation: 0,
    busy: false,
    exporting: false,
    compare: false,
    split: 50,
    zoom: 'fit',
    debounce: null,
    toastTimer: null
  };
  let uid = 0;

  const PRESETS = {
    gameboy_camera: {
      label: 'Game Boy · камера',
      steps: [
        ['retro.pixelate', { block: 3 }],
        ['dither.error_diffusion', { algorithm: 'floyd_steinberg', palette: 'gameboy', strength: 1 }]
      ]
    },
    newsprint: {
      label: 'Газетный растр',
      steps: [
        ['color.grayscale', { amount: 1 }],
        ['halftone.am', { cell: 7, angle: 45, shape: 'circle', gain: 1.08, ink: '#171513', paper: '#F3EBD9' }]
      ]
    },
    cmyk_press: {
      label: 'CMYK-печать',
      steps: [['halftone.cmyk', { cell: 8 }]]
    },
    vhs_1987: {
      label: 'VHS · 1987',
      steps: [
        ['retro.vhs', { jitter: 2.2, chroma: 2, noise: 0.09, tracking: 0.1, seed: 11 }],
        ['retro.scanlines', { spacing: 4, thickness: 0.3, opacity: 0.36 }]
      ]
    },
    amber_terminal: {
      label: 'Amber-терминал',
      steps: [
        ['color.grayscale', { amount: 1 }],
        ['color.palette_map', { palette: 'amber' }],
        ['retro.scanlines', { spacing: 3, thickness: 0.28, opacity: 0.28 }]
      ]
    },
    c64_title: {
      label: 'Commodore 64',
      steps: [['dither.ordered', { matrix: 8, palette: 'c64', strength: 0.9 }]]
    },
    datamosh: {
      label: 'Datamosh',
      steps: [
        ['glitch.slice', { slices: 15, shift: 38, seed: 7 }],
        ['glitch.channel_shift', { dx: 4, dy: 0 }],
        ['glitch.noise', { amount: 0.045, mono: false, seed: 3 }]
      ]
    },
    riso_two_ink: {
      label: 'Riso · две краски',
      steps: [
        ['color.grayscale', { amount: 1 }],
        ['retro.duotone', { dark: '#182A43', light: '#F1A69D' }],
        ['retro.scanlines', { spacing: 5, thickness: 0.22, opacity: 0.18 }]
      ]
    }
  };

  function makeStep(effect, params) {
    uid += 1;
    return {
      uid,
      effect,
      params: Object.assign(A.defaults(effect), params || {}),
      enabled: true
    };
  }

  function clonePipeline(pipeline) {
    return pipeline.map((step) => makeStep(step.effect, Object.assign({}, step.params)));
  }

  function serializePipeline() {
    return state.pipeline.map((step) => ({
      effect: step.effect,
      params: Object.assign({}, step.params),
      enabled: step.enabled !== false
    }));
  }

  function currentStep() {
    return state.pipeline.find((step) => step.uid === state.selected) || null;
  }

  function announce(message, error) {
    const toast = $('#toast');
    toast.textContent = message;
    toast.classList.toggle('error', Boolean(error));
    toast.hidden = false;
    clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(() => { toast.hidden = true; }, 4200);
  }

  function setStatus(text) {
    $('#statusText').textContent = text;
  }

  function setBusy(value, label) {
    state.busy = value;
    const badge = $('#renderBadge');
    badge.hidden = !value;
    if (value) badge.textContent = label || 'Рендер…';
    updateActions();
  }

  function updateActions() {
    const hasImage = Boolean(state.sourceCanvas);
    $('#exportBtn').disabled = !hasImage || state.busy || state.exporting;
    $('#clearBtn').disabled = state.pipeline.length === 0;
    $('#saveProjectBtn').disabled = state.pipeline.length === 0;
    $('#resetParamsBtn').disabled = !currentStep();
    $('#compareRange').disabled = !state.compare || !hasImage;
    $('#docName').textContent = hasImage ? state.sourceName : 'Нет изображения';
    $('#docDims').textContent = hasImage ? `${state.sourceWidth}×${state.sourceHeight} · локально` : 'загрузите файл или откройте пример';
    $('#stageName').textContent = hasImage ? state.sourceName : 'Изображение';
    $('#stageInfo').textContent = hasImage ? `${state.sourceWidth}×${state.sourceHeight}` : '—';
    $('#pipelineCount').textContent = `${state.pipeline.length} ${state.pipeline.length === 1 ? 'шаг' : 'шагов'}`;
    $('#zoomStatus').textContent = state.zoom === 'fit' ? 'Fit' : '100%';
  }

  /* ------------------------------------------------------------------ image */
  function canvasFromImage(image) {
    const canvas = document.createElement('canvas');
    canvas.width = image.width;
    canvas.height = image.height;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    context.drawImage(image, 0, 0);
    return canvas;
  }

  function setSource(canvas, name) {
    if (!canvas || !canvas.width || !canvas.height) return;
    state.sourceCanvas = canvas;
    state.sourceName = name || 'image';
    state.sourceWidth = canvas.width;
    state.sourceHeight = canvas.height;
    const factor = Math.min(1, MAX_PREVIEW / Math.max(canvas.width, canvas.height));
    const pw = Math.max(1, Math.round(canvas.width * factor));
    const ph = Math.max(1, Math.round(canvas.height * factor));
    const preview = document.createElement('canvas');
    preview.width = pw;
    preview.height = ph;
    const previewContext = preview.getContext('2d', { willReadFrequently: true });
    previewContext.imageSmoothingEnabled = true;
    previewContext.drawImage(canvas, 0, 0, pw, ph);
    state.preview = previewContext.getImageData(0, 0, pw, ph);
    state.previewScale = canvas.width / pw;
    state.originalCanvas = document.createElement('canvas');
    state.originalCanvas.width = pw;
    state.originalCanvas.height = ph;
    state.originalCanvas.getContext('2d').putImageData(state.preview, 0, 0);
    state.result = {
      width: state.preview.width,
      height: state.preview.height,
      data: new Uint8ClampedArray(state.preview.data),
      elapsed: 0
    };
    state.zoom = 'fit';
    $('#canvas').classList.remove('actual');
    $('#emptyState').hidden = true;
    $('#canvas').style.display = 'block';
    draw();
    updateActions();
    renderPreview();
  }

  function sampleCanvas() {
    const canvas = document.createElement('canvas');
    canvas.width = 1200;
    canvas.height = 800;
    const ctx = canvas.getContext('2d');
    const sky = ctx.createLinearGradient(0, 0, 0, 800);
    sky.addColorStop(0, '#081827');
    sky.addColorStop(0.34, '#2f536b');
    sky.addColorStop(0.62, '#b56f4c');
    sky.addColorStop(1, '#f0a63c');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, 1200, 800);

    const glow = ctx.createRadialGradient(860, 290, 5, 860, 290, 240);
    glow.addColorStop(0, 'rgba(255, 233, 177, 0.95)');
    glow.addColorStop(0.32, 'rgba(255, 190, 99, 0.45)');
    glow.addColorStop(1, 'rgba(255, 190, 99, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(560, 20, 600, 560);

    ctx.beginPath();
    ctx.arc(860, 290, 92, 0, Math.PI * 2);
    ctx.fillStyle = '#ffe4a5';
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(0, 570);
    ctx.lineTo(190, 380);
    ctx.lineTo(370, 545);
    ctx.lineTo(540, 350);
    ctx.lineTo(760, 570);
    ctx.lineTo(940, 425);
    ctx.lineTo(1200, 590);
    ctx.lineTo(1200, 800);
    ctx.lineTo(0, 800);
    ctx.closePath();
    ctx.fillStyle = '#1b2631';
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(0, 680);
    ctx.lineTo(220, 560);
    ctx.lineTo(420, 660);
    ctx.lineTo(650, 530);
    ctx.lineTo(880, 670);
    ctx.lineTo(1200, 590);
    ctx.lineTo(1200, 800);
    ctx.lineTo(0, 800);
    ctx.closePath();
    ctx.fillStyle = '#0c131b';
    ctx.fill();

    ctx.fillStyle = 'rgba(255, 255, 255, 0.24)';
    for (let i = 0; i < 110; i += 1) {
      const x = 40 + ((i * 97) % 1120);
      const y = 40 + ((i * 53) % 330);
      const r = 0.6 + ((i * 13) % 7) / 8;
      ctx.fillRect(x, y, r, r);
    }

    ctx.fillStyle = 'rgba(240, 166, 60, 0.8)';
    ctx.font = '700 12px Consolas, monospace';
    ctx.fillText('DITHER STUDIO / WEB SAMPLE', 36, 44);
    return canvas;
  }

  async function loadFile(file) {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      announce('Это не изображение. Выберите PNG, JPEG, WebP или TIFF.', true);
      return;
    }
    setStatus('Чтение файла…');
    try {
      let source;
      if ('createImageBitmap' in window) {
        source = await createImageBitmap(file);
      } else {
        source = await new Promise((resolve, reject) => {
          const image = new Image();
          const url = URL.createObjectURL(file);
          image.onload = () => { URL.revokeObjectURL(url); resolve(image); };
          image.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Не удалось открыть файл')); };
          image.src = url;
        });
      }
      if (source.width * source.height > MAX_EXPORT_PIXELS) {
        announce('Web-версия ограничена 24 Мп. Для больших файлов используйте Windows-версию.', true);
        return;
      }
      setSource(canvasFromImage(source), file.name);
      announce(`Открыто: ${file.name}`);
    } catch (error) {
      announce(`Не удалось открыть изображение: ${error.message}`, true);
      setStatus('Ошибка чтения файла.');
    }
  }

  function openSample() {
    setSource(sampleCanvas(), 'demo · test card');
    const preset = 'vhs_1987';
    $('#presetSelect').value = preset;
    applyPreset(preset, true);
  }

  /* ----------------------------------------------------------------- worker */
  function stopWorker() {
    if (state.worker) {
      state.worker.terminate();
      state.worker = null;
    }
  }

  function renderDirect(image, steps, scale) {
    return A.applyPipeline(image, steps, {
      scale: scale || 1,
      onProgress: (done, total) => setBusy(true, `Рендер… ${done}/${total}`)
    });
  }

  function fallbackPreview(generation) {
    if (generation !== state.generation) return;
    try {
      const result = renderDirect(state.preview, serializePipeline(), state.previewScale);
      state.result = result;
      draw();
      setBusy(false);
      setStatus(`${state.pipeline.length} шагов · ${Math.round(result.elapsed || 0)} мс · JS fallback`);
      $('#workerStatus').textContent = 'JS fallback';
    } catch (error) {
      setBusy(false);
      announce(`Ошибка рендера: ${error.message}`, true);
      setStatus('Ошибка рендера.');
    }
  }

  function renderPreview() {
    if (!state.sourceCanvas || !state.preview) return;
    clearTimeout(state.debounce);
    state.debounce = setTimeout(doPreview, 80);
  }

  function doPreview() {
    if (!state.sourceCanvas || !state.preview) return;
    const generation = ++state.generation;
    stopWorker();
    const steps = serializePipeline();
    if (steps.length === 0) {
      state.result = {
        width: state.preview.width,
        height: state.preview.height,
        data: new Uint8ClampedArray(state.preview.data),
        elapsed: 0
      };
      draw();
      setBusy(false);
      setStatus(`Оригинал · ${state.sourceWidth}×${state.sourceHeight}`);
      return;
    }
    setBusy(true, 'Рендер…');
    let worker;
    try {
      worker = new Worker('worker.js');
    } catch (error) {
      fallbackPreview(generation);
      return;
    }
    state.worker = worker;
    worker.onmessage = (event) => {
      const message = event.data || {};
      if (message.id !== generation) return;
      if (message.type === 'progress') {
        setBusy(true, `Рендер… ${message.done}/${message.total}`);
        return;
      }
      if (message.type === 'error') {
        worker.terminate();
        state.worker = null;
        fallbackPreview(generation);
        return;
      }
      if (message.type === 'result') {
        worker.terminate();
        state.worker = null;
        state.result = {
          width: message.width,
          height: message.height,
          data: new Uint8ClampedArray(message.buffer),
          elapsed: message.elapsed
        };
        draw();
        setBusy(false);
        setStatus(`${steps.length} шагов · ${Math.round(message.elapsed)} мс · Web Worker`);
        $('#workerStatus').textContent = 'Web Worker';
      }
    };
    worker.onerror = () => {
      worker.terminate();
      state.worker = null;
      fallbackPreview(generation);
    };
    const copy = new Uint8ClampedArray(state.preview.data);
    try {
      worker.postMessage({
        type: 'render',
        id: generation,
        width: state.preview.width,
        height: state.preview.height,
        buffer: copy.buffer,
        steps,
        scale: state.previewScale
      }, [copy.buffer]);
    } catch (error) {
      worker.terminate();
      state.worker = null;
      fallbackPreview(generation);
    }
  }

  function renderImageInWorker(imageData, steps, scale) {
    return new Promise((resolve, reject) => {
      let worker;
      try {
        worker = new Worker('worker.js');
      } catch (error) {
        reject(error);
        return;
      }
      const id = 900000 + Math.floor(Math.random() * 100000);
      worker.onmessage = (event) => {
        const message = event.data || {};
        if (message.id !== id) return;
        if (message.type === 'error') {
          worker.terminate();
          reject(new Error(message.message));
          return;
        }
        if (message.type === 'result') {
          worker.terminate();
          resolve({
            width: message.width,
            height: message.height,
            data: new Uint8ClampedArray(message.buffer),
            elapsed: message.elapsed
          });
        }
      };
      worker.onerror = () => {
        worker.terminate();
        reject(new Error('Web Worker недоступен'));
      };
      const copy = new Uint8ClampedArray(imageData.data);
      worker.postMessage({
        type: 'render', id,
        width: imageData.width,
        height: imageData.height,
        buffer: copy.buffer,
        steps,
        scale
      }, [copy.buffer]);
    });
  }

  /* ------------------------------------------------------------------- draw */
  function draw() {
    const canvas = $('#canvas');
    const result = state.result;
    if (!result) return;
    canvas.width = result.width;
    canvas.height = result.height;
    const context = canvas.getContext('2d');
    context.putImageData(new ImageData(new Uint8ClampedArray(result.data), result.width, result.height), 0, 0);
    if (state.compare && state.originalCanvas) {
      const split = Math.max(1, Math.min(result.width - 1, Math.round(result.width * state.split / 100)));
      context.drawImage(state.originalCanvas, 0, 0, split, result.height, 0, 0, split, result.height);
      context.fillStyle = 'rgba(240, 166, 60, .9)';
      context.fillRect(split - 1, 0, 2, result.height);
    }
    $('#canvasLabels').hidden = !state.compare;
    $('#emptyState').hidden = true;
    canvas.style.display = 'block';
    updateActions();
  }

  /* ---------------------------------------------------------------- export */
  function formatInfo() {
    const format = $('#formatSelect').value;
    if (format === 'jpeg') return { mime: 'image/jpeg', ext: 'jpg' };
    if (format === 'webp') return { mime: 'image/webp', ext: 'webp' };
    return { mime: 'image/png', ext: 'png' };
  }

  function downloadBlob(blob, ext) {
    const safe = (state.sourceName || 'image').replace(/\.[^.]+$/, '').replace(/[^\w\-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48) || 'image';
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `ditherstudio-${safe}-${stamp}.${ext}`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 4000);
  }

  function exportImage() {
    if (!state.sourceCanvas || state.exporting) return;
    if (state.sourceWidth * state.sourceHeight > MAX_EXPORT_PIXELS) {
      announce('Web-версия ограничена 24 Мп. Для больших файлов используйте Windows-версию.', true);
      return;
    }
    state.exporting = true;
    setBusy(true, 'Экспорт…');
    setStatus('Экспорт в полном разрешении…');
    const steps = serializePipeline();
    const context = state.sourceCanvas.getContext('2d', { willReadFrequently: true });
    const sourceData = context.getImageData(0, 0, state.sourceWidth, state.sourceHeight);
    const finish = (result) => {
      const out = document.createElement('canvas');
      out.width = result.width;
      out.height = result.height;
      const outContext = out.getContext('2d');
      if ($('#formatSelect').value === 'jpeg') {
        outContext.fillStyle = '#FFFFFF';
        outContext.fillRect(0, 0, out.width, out.height);
      }
      outContext.putImageData(new ImageData(new Uint8ClampedArray(result.data), result.width, result.height), 0, 0);
      const info = formatInfo();
      out.toBlob((blob) => {
        state.exporting = false;
        setBusy(false);
        if (!blob) {
          announce('Браузер не смог создать файл.', true);
          return;
        }
        downloadBlob(blob, info.ext);
        announce(`Экспорт: ${out.width}×${out.height}, ${Math.round(result.elapsed || 0)} мс`);
        setStatus(`Экспорт готов · ${out.width}×${out.height}`);
      }, info.mime, 0.92);
    };
    const fail = (error) => {
      state.exporting = false;
      setBusy(false);
      announce(`Экспорт не удался: ${error.message}`, true);
      setStatus('Ошибка экспорта.');
    };
    if (steps.length === 0) {
      finish({ width: sourceData.width, height: sourceData.height, data: sourceData.data, elapsed: 0 });
      return;
    }
    renderImageInWorker(sourceData, steps, 1).then(finish).catch((error) => {
      try {
        finish(renderDirect(sourceData, steps, 1));
      } catch (fallbackError) {
        fail(fallbackError || error);
      }
    });
  }

  /* ------------------------------------------------------------------- UI */
  function renderLibrary(filter) {
    const query = String(filter || '').toLowerCase().trim();
    const list = $('#libraryList');
    list.innerHTML = '';
    let count = 0;
    A.categories.forEach((category) => {
      const entries = A.effectIds
        .map((id) => [id, A.effects[id]])
        .filter(([id, effect]) => effect.category === category)
        .filter(([id, effect]) => !query || effect.name.toLowerCase().includes(query) || effect.description.toLowerCase().includes(query));
      if (!entries.length) return;
      const group = document.createElement('div');
      group.className = 'library-group';
      const title = document.createElement('h3');
      title.textContent = category;
      group.appendChild(title);
      entries.forEach(([id, effect]) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'effect-btn';
        button.dataset.effect = id;
        button.title = effect.description;
        button.innerHTML = `<span>${effect.name}</span><span>${id.split('.').pop()}</span>`;
        group.appendChild(button);
        count += 1;
      });
      list.appendChild(group);
    });
    if (!count) {
      const hint = document.createElement('p');
      hint.className = 'hint';
      hint.textContent = 'Ничего не найдено.';
      list.appendChild(hint);
    }
    $('#effectCount').textContent = `${A.effectIds.length} алгоритмов`;
  }

  function renderPresets() {
    const select = $('#presetSelect');
    Object.entries(PRESETS).forEach(([key, preset]) => {
      const option = document.createElement('option');
      option.value = key;
      option.textContent = preset.label;
      select.appendChild(option);
    });
  }

  function selectStep(uidValue) {
    state.selected = uidValue;
    renderPipelineList();
    renderParams();
    updateActions();
  }

  function renderPipelineList() {
    const list = $('#pipelineList');
    list.innerHTML = '';
    if (!state.pipeline.length) {
      const hint = document.createElement('p');
      hint.className = 'hint';
      hint.textContent = 'Добавьте эффект слева. Шаги применяются сверху вниз.';
      list.appendChild(hint);
      return;
    }
    state.pipeline.forEach((step, index) => {
      const effect = A.effects[step.effect];
      const item = document.createElement('div');
      item.className = 'pipeline-item' + (step.uid === state.selected ? ' selected' : '');
      item.dataset.uid = step.uid;
      const enable = document.createElement('input');
      enable.type = 'checkbox';
      enable.className = 'step-enable';
      enable.checked = step.enabled !== false;
      enable.title = 'Включить шаг';
      enable.dataset.action = 'toggle';
      const main = document.createElement('button');
      main.type = 'button';
      main.className = 'step-main';
      main.dataset.action = 'select';
      main.innerHTML = `<span class="step-name">${effect ? effect.name : step.effect}</span><span class="step-type">${step.effect}</span>`;
      const actions = document.createElement('div');
      actions.className = 'step-actions';
      actions.innerHTML = [
        `<button type="button" data-action="up" title="Выше" ${index === 0 ? 'disabled' : ''}>↑</button>`,
        `<button type="button" data-action="down" title="Ниже" ${index === state.pipeline.length - 1 ? 'disabled' : ''}>↓</button>`,
        '<button type="button" data-action="duplicate" title="Дублировать">⧉</button>',
        '<button type="button" data-action="remove" class="remove" title="Удалить">×</button>'
      ].join('');
      item.append(enable, main, actions);
      list.appendChild(item);
    });
  }

  function formatValue(value, step) {
    if (typeof value === 'number') {
      if (Number(step) >= 1) return String(Math.round(value * 100) / 100);
      return String(Math.round(value * 1000) / 1000);
    }
    return String(value);
  }

  function renderParams() {
    const panel = $('#paramsPanel');
    const step = currentStep();
    panel.innerHTML = '';
    if (!step) {
      $('#paramsTitle').textContent = 'Параметры';
      $('#paramsSubtitle').textContent = 'Выберите шаг pipeline';
      panel.innerHTML = '<p class="hint">Параметры появятся, когда вы добавите эффект.</p>';
      return;
    }
    const effect = A.effects[step.effect];
    $('#paramsTitle').textContent = effect.name;
    $('#paramsSubtitle').textContent = effect.description;
    effect.params.forEach((param) => {
      const row = document.createElement('div');
      row.className = 'param';
      const label = document.createElement('label');
      label.htmlFor = `param-${step.uid}-${param.key}`;
      label.textContent = param.label;
      const value = document.createElement('span');
      value.className = 'value';
      row.append(label, value);
      let input;
      if (param.type === 'choice') {
        input = document.createElement('select');
        input.id = `param-${step.uid}-${param.key}`;
        param.options.forEach(([optionValue, optionLabel]) => {
          const option = document.createElement('option');
          option.value = String(optionValue);
          option.textContent = optionLabel;
          input.appendChild(option);
        });
        input.value = String(step.params[param.key]);
        value.textContent = '';
        row.classList.add('param-choice');
        input.addEventListener('change', () => {
          step.params[param.key] = /^\d+$/.test(input.value) && typeof param.default === 'number' ? Number(input.value) : input.value;
          manualChange();
        });
      } else if (param.type === 'bool') {
        input = document.createElement('input');
        input.type = 'checkbox';
        input.id = `param-${step.uid}-${param.key}`;
        input.checked = Boolean(step.params[param.key]);
        const wrap = document.createElement('span');
        wrap.className = 'bool-wrap';
        wrap.appendChild(input);
        const text = document.createElement('span');
        text.textContent = 'вкл';
        wrap.appendChild(text);
        value.textContent = '';
        row.appendChild(wrap);
        input.addEventListener('change', () => {
          step.params[param.key] = input.checked;
          text.textContent = input.checked ? 'вкл' : 'выкл';
          manualChange();
        });
        panel.appendChild(row);
        return;
      } else if (param.type === 'color') {
        input = document.createElement('input');
        input.type = 'color';
        input.id = `param-${step.uid}-${param.key}`;
        input.value = step.params[param.key];
        value.textContent = '';
        row.appendChild(input);
        input.addEventListener('input', () => {
          step.params[param.key] = input.value;
          manualChange();
        });
        panel.appendChild(row);
        return;
      } else if (param.type === 'int') {
        input = document.createElement('input');
        input.type = 'number';
        input.id = `param-${step.uid}-${param.key}`;
        input.value = String(step.params[param.key]);
        input.min = String(param.min);
        input.max = String(param.max);
        input.step = String(param.step || 1);
        value.textContent = '';
        row.appendChild(input);
        input.addEventListener('change', () => {
          const next = Number(input.value);
          step.params[param.key] = Number.isFinite(next) ? Math.max(param.min, Math.min(param.max, Math.round(next))) : param.default;
          input.value = String(step.params[param.key]);
          manualChange();
        });
        panel.appendChild(row);
        return;
      } else {
        input = document.createElement('input');
        input.type = 'range';
        input.id = `param-${step.uid}-${param.key}`;
        input.min = String(param.min);
        input.max = String(param.max);
        input.step = String(param.step || 0.01);
        input.value = String(step.params[param.key]);
        value.textContent = formatValue(step.params[param.key], param.step);
        input.addEventListener('input', () => {
          step.params[param.key] = Number(input.value);
          value.textContent = formatValue(step.params[param.key], param.step);
          manualChange();
        });
      }
      row.appendChild(input);
      panel.appendChild(row);
    });
  }

  function manualChange() {
    const select = $('#presetSelect');
    if (select.value !== 'custom') select.value = 'custom';
    renderPreview();
  }

  function addEffect(id) {
    if (!A.effects[id]) return;
    const step = makeStep(id, null);
    state.pipeline.push(step);
    state.selected = step.uid;
    renderPipelineList();
    renderParams();
    updateActions();
    renderPreview();
  }

  function applyPreset(key, silent) {
    const preset = PRESETS[key];
    if (!preset) return;
    state.pipeline = preset.steps.map(([effect, params]) => makeStep(effect, params));
    state.selected = state.pipeline.length ? state.pipeline[0].uid : null;
    $('#presetSelect').value = key;
    renderPipelineList();
    renderParams();
    updateActions();
    if (!silent) renderPreview();
  }

  function resetParams() {
    const step = currentStep();
    if (!step) return;
    step.params = A.defaults(step.effect);
    renderParams();
    manualChange();
  }

  function saveProject() {
    const payload = {
      app: 'dither-studio-web',
      version: 1,
      image: state.sourceName || null,
      pipeline: serializePipeline()
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    downloadBlob(blob, 'json');
    announce('Pipeline сохранён в JSON.');
  }

  async function loadProject(file) {
    if (!file) return;
    try {
      const text = await file.text();
      const payload = JSON.parse(text);
      if (!payload || !Array.isArray(payload.pipeline)) throw new Error('Нет поля pipeline');
      const pipeline = payload.pipeline
        .filter((step) => step && A.effects[step.effect])
        .map((step) => makeStep(step.effect, step.params));
      if (!pipeline.length) throw new Error('В проекте нет известных эффектов');
      state.pipeline = pipeline;
      state.selected = pipeline[0].uid;
      $('#presetSelect').value = 'custom';
      renderPipelineList();
      renderParams();
      updateActions();
      if (state.sourceCanvas) renderPreview();
      announce(`Загружено ${pipeline.length} шагов.`);
    } catch (error) {
      announce(`Не удалось загрузить проект: ${error.message}`, true);
    }
  }

  function bind() {
    $('#openBtn').addEventListener('click', () => $('#fileInput').click());
    $('#emptyOpenBtn').addEventListener('click', () => $('#fileInput').click());
    $('#sampleBtn').addEventListener('click', openSample);
    $('#emptySampleBtn').addEventListener('click', openSample);
    $('#fileInput').addEventListener('change', (event) => {
      const file = event.target.files && event.target.files[0];
      event.target.value = '';
      loadFile(file);
    });
    $('#exportBtn').addEventListener('click', exportImage);
    $('#formatSelect').addEventListener('change', () => setStatus('Формат экспорта изменён.'));

    $('#searchInput').addEventListener('input', (event) => renderLibrary(event.target.value));
    $('#libraryList').addEventListener('click', (event) => {
      const button = event.target.closest('[data-effect]');
      if (button) addEffect(button.dataset.effect);
    });

    $('#clearBtn').addEventListener('click', () => {
      state.pipeline = [];
      state.selected = null;
      $('#presetSelect').value = 'custom';
      renderPipelineList();
      renderParams();
      updateActions();
      renderPreview();
    });

    $('#pipelineList').addEventListener('change', (event) => {
      if (event.target.matches('[data-action="toggle"]')) {
        const item = event.target.closest('[data-uid]');
        const step = state.pipeline.find((entry) => entry.uid === Number(item.dataset.uid));
        if (step) {
          step.enabled = event.target.checked;
          manualChange();
        }
      }
    });
    $('#pipelineList').addEventListener('click', (event) => {
      const action = event.target.closest('[data-action]');
      if (!action) return;
      const item = action.closest('[data-uid]');
      if (!item) return;
      const uidValue = Number(item.dataset.uid);
      const index = state.pipeline.findIndex((entry) => entry.uid === uidValue);
      if (index < 0) return;
      const name = action.dataset.action;
      if (name === 'select') {
        selectStep(uidValue);
        return;
      }
      if (name === 'remove') {
        state.pipeline.splice(index, 1);
        if (state.selected === uidValue) state.selected = state.pipeline.length ? state.pipeline[Math.min(index, state.pipeline.length - 1)].uid : null;
      } else if (name === 'duplicate') {
        const copy = makeStep(state.pipeline[index].effect, Object.assign({}, state.pipeline[index].params));
        state.pipeline.splice(index + 1, 0, copy);
        state.selected = copy.uid;
      } else if (name === 'up' && index > 0) {
        const [moved] = state.pipeline.splice(index, 1);
        state.pipeline.splice(index - 1, 0, moved);
      } else if (name === 'down' && index < state.pipeline.length - 1) {
        const [moved] = state.pipeline.splice(index, 1);
        state.pipeline.splice(index + 1, 0, moved);
      }
      $('#presetSelect').value = 'custom';
      renderPipelineList();
      renderParams();
      updateActions();
      renderPreview();
    });

    $('#resetParamsBtn').addEventListener('click', resetParams);
    $('#saveProjectBtn').addEventListener('click', saveProject);
    $('#loadProjectBtn').addEventListener('click', () => $('#projectInput').click());
    $('#projectInput').addEventListener('change', (event) => {
      const file = event.target.files && event.target.files[0];
      event.target.value = '';
      loadProject(file);
    });

    $('#presetSelect').addEventListener('change', (event) => {
      if (event.target.value !== 'custom') applyPreset(event.target.value);
    });

    $('#compareChk').addEventListener('change', (event) => {
      state.compare = event.target.checked;
      updateActions();
      draw();
    });
    $('#compareRange').addEventListener('input', (event) => {
      state.split = Number(event.target.value);
      draw();
    });
    $('#fitBtn').addEventListener('click', () => {
      state.zoom = 'fit';
      $('#canvas').classList.remove('actual');
      updateActions();
    });
    $('#actualBtn').addEventListener('click', () => {
      state.zoom = 'actual';
      $('#canvas').classList.add('actual');
      updateActions();
    });

    $('#canvasShell').addEventListener('dragover', (event) => {
      event.preventDefault();
      event.dataTransfer.dropEffect = 'copy';
    });
    $('#canvasShell').addEventListener('drop', (event) => {
      event.preventDefault();
      const file = event.dataTransfer.files && event.dataTransfer.files[0];
      loadFile(file);
    });

    document.addEventListener('keydown', (event) => {
      const target = event.target;
      if (target && ['INPUT', 'SELECT', 'TEXTAREA'].includes(target.tagName)) return;
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'o') {
        event.preventDefault();
        $('#fileInput').click();
      } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
        event.preventDefault();
        if (state.pipeline.length) saveProject();
      } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'e') {
        event.preventDefault();
        if (state.sourceCanvas) exportImage();
      }
    });

    window.addEventListener('beforeunload', stopWorker);
    $('#workerStatus').textContent = 'Web Worker';
    if (!window.Worker) {
      $('#workerStatus').textContent = 'JS fallback';
    }
  }

  function boot() {
    renderLibrary('');
    renderPresets();
    bind();
    updateActions();
    openSample();
  }

  boot();
})();
