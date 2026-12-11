/* Dither Studio Web — проекты, экспорт, пачки, маски и мобильные шторки.
 *
 * app.js отвечает за движок и базовый интерфейс; этот слой добавляет то, что
 * было только в Windows-версии: .dstudio со встроенным изображением,
 * автосейв и восстановление, 16-битный PNG/TIFF, ICC/DPI/EXIF, BMP,
 * пакетную обработку, избранное, пользовательские пресеты и маски шага.
 */
(function () {
  'use strict';

  if (!window.DSAPP) return;
  const APP = window.DSAPP;
  const { state, A, T, $, $$, announce, setStatus, setBusy, formatPixels, stepsLabel, clamp } = APP;
  const store = window.DSSTORE;
  const codec = window.DSCODEC;
  const ZIP = window.DSZIP;
  const PROJECT = window.DSPROJECT;
  const TINT = window.DS_TINT;
  // Версия веб-приложения. Не путать с версией Windows-сборки и пакета
// ditherstudio: у веба свой релизный цикл (2.6.0 — модули студии, 05.12.2026).
const VERSION = '2.6.0';
  const AUTOSAVE_MS = 30000;
  const MAX_BATCH = 200;

  const DEFAULT_EXPORT = {
    format: 'png',
    depth: 8,
    quality: 92,
    alpha: 'keep',
    background: '#ffffff',
    dpi: 72,
    dpiSource: true,
    icc: true,
    exif: true,
    keepAspect: true
  };

  let maskEditUid = null;
  let globalActivePart = 0;
  let maskLassoArmed = false;
  let maskDrawHide = false;
  let polyPending = [];
  let overlayDrag = null;
  let ghostMask = null;
  let exportBusy = false;
  let batchBusy = false;
  let batchFiles = [];
  let batchCancel = false;
  let autosaveBusy = false;
  let openSheetName = null;
  let sheetOpener = null;
  let currentExportSettings = Object.assign({}, DEFAULT_EXPORT);
  let recentUrls = [];
  let lastAutosaveAt = 0;

  /* ------------------------------------------------------------- настройки */
  function loadSettings() {
    state.favorites = store.readJson('favorites.effects', []);
    state.recentEffects = store.readJson('recent.effects', []);
    state.customPresets = APP.migrateCustomPresets();
    APP.loadUserPalettes();
    currentExportSettings = Object.assign({}, DEFAULT_EXPORT, store.readJson('export.settings', {}));
    state.exportSettings = currentExportSettings;
  }

  function refreshCustomPresets() {
    state.customPresets = APP.getCustomPresets();
  }

  /* --------------------------------------------------- паки пресетов */
  function downloadText(text, filename, mime) {
    const blob = new Blob([text], { type: mime || 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  function exportPresetPack() {
    try {
      refreshCustomPresets();
      const text = DSA_PACKS.packToText(state.customPresets);
      const stamp = new Date().toISOString().slice(0, 10);
      downloadText(text, `dither-presets-${stamp}.json`);
      announce(`Пак выгружен: ${DSA_PACKS.describePack({ presets: state.customPresets })}`);
    } catch (error) {
      announce(`Не удалось выгрузить пак: ${error.message}`, true);
    }
  }

  function importPresetPack(text, filename) {
    const parsed = DSA_PACKS.parsePack(text, {
      effects: Object.keys(A.effects),
      maxBytes: 2 * 1024 * 1024
    });
    const existing = APP.getCustomPresets();
    const merged = DSA_PACKS.mergePacks(existing, parsed.presets);
    const normalized = {};
    Object.entries(merged.presets).forEach(([id, preset]) => {
      const model = window.DSA_PRESETS_MODEL;
      const stored = model ? model.toStored(Object.assign({}, preset, { custom: true })) : null;
      if (stored) normalized[id] = stored;
    });
    if (!APP.saveCustomPresetsMap(normalized)) {
      announce('Пак прочитан, но сохранить пресеты не удалось: хранилище недоступно или переполнено.', true);
      return;
    }
    refreshCustomPresets();
    APP.renderPresets();
    if (state.libraryMode === 'presets' && APP.renderPresetGallery) APP.renderPresetGallery();
    const skipped = parsed.skipped ? `, пропущено ${parsed.skipped}` : '';
    announce(`Пак «${filename}»: добавлено ${merged.added}${skipped}`);
  }

  function wirePackButtons() {
    const exportButton = $('#packExportBtn');
    if (exportButton) exportButton.addEventListener('click', exportPresetPack);
    const importButton = $('#packImportBtn');
    const input = $('#packFileInput');
    if (!importButton || !input) return;
    importButton.addEventListener('click', () => input.click());
    input.addEventListener('change', () => {
      const file = input.files && input.files[0];
      input.value = '';
      if (!file) return;
      file.text().then((raw) => {
        try {
          importPresetPack(raw, file.name);
        } catch (error) {
          announce(`Не удалось загрузить пак: ${error.message}`, true);
        }
      }).catch((error) => announce(`Не удалось прочитать файл: ${error.message}`, true));
    });
  }

  function persistFavorites() {
    store.writeJson('favorites.effects', state.favorites);
  }

  function persistRecent() {
    store.writeJson('recent.effects', state.recentEffects);
  }

  function toggleFavorite(id) {
    if (!A.effects[id]) return;
    const index = state.favorites.indexOf(id);
    if (index >= 0) state.favorites.splice(index, 1);
    else state.favorites.unshift(id);
    persistFavorites();
    APP.renderLibrary();
    announce(index >= 0 ? 'Убрано из избранного' : 'Добавлено в избранное');
  }

  function addRecentEffect(id) {
    state.recentEffects = [id].concat(state.recentEffects.filter((entry) => entry !== id)).slice(0, 12);
    persistRecent();
    APP.renderLibrary();
  }

  /* --------------------------------------------------------- слой и маска */
  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  const MASK_HANDLES = [
    ['nw', 0, 0], ['n', 0.5, 0], ['ne', 1, 0], ['e', 1, 0.5],
    ['se', 1, 1], ['s', 0.5, 1], ['sw', 0, 1], ['w', 0, 0.5]
  ];
  const MASK_CURSORS = {
    nw: 'nwse-resize', se: 'nwse-resize', ne: 'nesw-resize', sw: 'nesw-resize',
    n: 'ns-resize', s: 'ns-resize', e: 'ew-resize', w: 'ew-resize'
  };

  function maskDefaults() {
    return { shape: 'rect', x: 0.1, y: 0.1, w: 0.8, h: 0.8, feather: 0, invert: false };
  }

  function sanitizePoints(raw) {
    if (!Array.isArray(raw)) return [];
    const points = [];
    raw.forEach((point) => {
      if (!Array.isArray(point) || point.length < 2) return;
      const x = Number(point[0]);
      const y = Number(point[1]);
      if (!Number.isFinite(x) || !Number.isFinite(y)) return;
      points.push([clamp(x, 0, 1), clamp(y, 0, 1)]);
    });
    return points;
  }

  function boxCorners(x, y, w, h) {
    return [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
  }

  function maskPoints(mask) {
    const points = sanitizePoints(mask && mask.points);
    if (points.length >= 3) return points;
    return boxCorners(Number(mask.x) || 0, Number(mask.y) || 0, Number(mask.w) || 0.001, Number(mask.h) || 0.001);
  }

  function isGroupMask(mask) {
    return Boolean(mask && window.DSA_MASKS && window.DSA_MASKS.isGroup(mask));
  }

  function clampMask(mask) {
    const lib = window.DSA_MASKS;
    if (lib && lib.isGroup(mask)) {
      const flat = [];
      for (const part of mask.parts) {
        if (isGroupMask(part) && lib) flat.push(...lib.partsOf(part));
        else flat.push(part);
      }
      const parts = flat.map((part) => clampMask(part));
      return Object.assign(
        {
          shape: 'group',
          feather: clamp(Number(mask.feather) || 0, 0, 1),
          invert: Boolean(mask.invert),
          parts
        },
        lib.boundingBox(parts)
      );
    }
    const next = Object.assign({}, mask);
    next.shape = ['rect', 'ellipse', 'poly'].includes(next.shape) ? next.shape : 'rect';
    next.x = clamp(Number(next.x) || 0, 0, 0.999);
    next.y = clamp(Number(next.y) || 0, 0, 0.999);
    next.w = clamp(Number(next.w) || 0.001, 0.001, 1 - next.x);
    next.h = clamp(Number(next.h) || 0.001, 0.001, 1 - next.y);
    next.feather = clamp(Number(next.feather) || 0, 0, 1);
    next.invert = Boolean(next.invert);
    if (next.shape === 'poly') {
      let points = sanitizePoints(next.points);
      if (points.length < 3) points = boxCorners(next.x, next.y, next.w, next.h);
      const xs = points.map((point) => point[0]);
      const ys = points.map((point) => point[1]);
      const x0 = clamp(Math.min.apply(null, xs), 0, 0.999);
      const y0 = clamp(Math.min.apply(null, ys), 0, 0.999);
      const x1 = clamp(Math.max.apply(null, xs), 0, 1);
      const y1 = clamp(Math.max.apply(null, ys), 0, 1);
      next.x = x0;
      next.y = y0;
      next.w = clamp(x1 - x0, 0.001, 1 - x0);
      next.h = clamp(y1 - y0, 0.001, 1 - y0);
      next.points = points;
    } else {
      delete next.points;
    }
    return next;
  }

  function scaleMaskPoints(mask, box) {
    const points = maskPoints(mask);
    const oldW = Math.max(0.001, Number(mask.w) || 0.001);
    const oldH = Math.max(0.001, Number(mask.h) || 0.001);
    return points.map((point) => [
      clamp(box.x + ((point[0] - mask.x) / oldW) * box.w, 0, 1),
      clamp(box.y + ((point[1] - mask.y) / oldH) * box.h, 0, 1)
    ]);
  }

  function maskWithBox(mask, box) {
    const base = Object.assign({}, mask, { x: box.x, y: box.y, w: box.w, h: box.h });
    if (mask.shape === 'poly') base.points = scaleMaskPoints(mask, box);
    return clampMask(base);
  }

  function imageSize() {
    const width = (state.result && state.result.width) || state.sourceWidth || 1;
    const height = (state.result && state.result.height) || state.sourceHeight || 1;
    return { width, height };
  }

  function maskShapeLabel(shape) {
    if (shape === 'poly') return T('Произвольная форма');
    if (shape === 'ellipse') return T('Эллипс');
    if (shape === 'linear') return T('Линейный градиент');
    if (shape === 'radial') return T('Радиальный градиент');
    if (shape === 'angular') return T('Угловой градиент');
    if (shape === 'reflected') return T('Отражённый градиент');
    if (shape === 'brush') return T('Кисть');
    if (shape === 'luminance') return T('По яркости');
    if (shape === 'color_range') return T('По цвету');
    if (shape === 'edge') return T('По границам');
    if (shape === 'group') return T('Объединённая');
    return T('Прямоугольник');
  }

  //: Host whose `mask` the canvas overlay edits: the active library mask on the
  //: mask page, the canvas mask there when nothing is active, otherwise the
  //: selected pipeline step.
  function maskHost() {
    if (state.page === 'mask') return activeMaskHost() || state.global || null;
    return APP.currentStep();
  }

  /* Маска из библиотеки как объект правки. Геометрия живёт в самой записи
   * `state.masks`, а присваивание `host.mask = …` расходится по всем шагам,
   * которые на неё ссылаются. Поэтому холст, карточка и шаги не расходятся. */
  function activeMaskHost() {
    const lib = window.DSA_MASKS;
    if (!lib || !Array.isArray(state.masks)) return null;
    const entry = lib.findMask(state.masks, state.activeMaskId);
    if (!entry) return null;
    const uid = 'mask:' + entry.id;
    const host = { uid, maskId: entry.id, kind: 'library', name: entry.name };
    Object.defineProperty(host, 'mask', {
      configurable: true,
      enumerable: true,
      get() {
        return entry;
      },
      set(value) {
        if (!value || !lib.isMask(value)) return;
        const wasGroup = lib.isGroup(entry);
        lib.setGeometry(entry, value);
        lib.syncFromLibrary(state.masks, state.pipeline, entry.id);
        // Союз двигается целиком и хранит части у себя: пересборка из исходных
        // масок вернула бы его на место. Пересобираем только одиночную маску.
        if (!wasGroup) lib.refreshGroups(state.masks, entry.id);
        // Ограничение pipeline (если оно включено) следует за правкой маски.
        // Сама правка его больше не включает: выделение маски — не команда
        // «обрезать весь стек этой областью».
        if (state.maskSession && state.maskSessionOwnsGlobal && state.global && state.global.enabled) {
          state.global.mask = lib.geometryOf(entry);
        }
      }
    });
    return host;
  }

  function globalPartHost(parentHost, partIdx) {
    const lib = window.DSA_MASKS;
    const proxy = { uid: 'global', partIdx };
    Object.defineProperty(proxy, 'mask', {
      configurable: true,
      enumerable: true,
      get() {
        const cur = parentHost.mask;
        if (!cur || !isGroupMask(cur)) return cur;
        return cur.parts[partIdx] || cur.parts[0];
      },
      set(val) {
        const cur = parentHost.mask;
        if (!cur || !isGroupMask(cur)) {
          parentHost.mask = val;
          return;
        }
        const nextParts = cur.parts.slice();
        nextParts[partIdx] = clampMask(val);
        const box = lib ? lib.boundingBox(nextParts) : { x: 0, y: 0, w: 1, h: 1 };
        parentHost.mask = clampMask({
          shape: 'group',
          parts: nextParts,
          x: box.x,
          y: box.y,
          w: box.w,
          h: box.h,
          feather: cur.feather != null ? cur.feather : 0.12,
          invert: Boolean(cur.invert)
        });
      }
    });
    return proxy;
  }

  function activeMaskEntry() {
    const lib = window.DSA_MASKS;
    if (!lib || !Array.isArray(state.masks)) return null;
    return lib.findMask(state.masks, state.activeMaskId);
  }

  function refreshMaskSelect() {
    const select = $('#maskSelect');
    if (!select) return;
    const steps = state.pipeline || [];
    const masked = [];
    steps.forEach((step, index) => {
      if (step.mask) masked.push({ step, index });
    });
    const global = state.global || {};
    select.textContent = '';
    const head = document.createElement('option');
    head.value = '';
    head.textContent = masked.length ? `${T('Маски')} · ${masked.length}` : T('Маски');
    select.appendChild(head);
    if (global.mask) {
      const option = document.createElement('option');
      option.value = 'global';
      option.textContent = `${T('Маска холста')} · ${maskShapeLabel(global.mask.shape)}`;
      select.appendChild(option);
    }
    masked.forEach(({ step, index }) => {
      const option = document.createElement('option');
      const effect = A.effects[step.effect];
      const name = effect ? effect.name : step.effect;
      option.value = step.uid;
      option.textContent = `${String(index + 1).padStart(2, '0')} · ${name} · ${maskShapeLabel(step.mask.shape)}`;
      select.appendChild(option);
    });
    const current = steps.find((step) => step.uid === state.selected);
    if (maskEditUid === 'global' && global.mask) select.value = 'global';
    else select.value = current && current.mask ? current.uid : '';
    select.disabled = masked.length === 0 && !global.mask;
  }

  /* --- карточка маски: общая маска и маска шага -------------------------- */
  function buildMaskCard(host, options) {
    const opts = options || {};
    const refreshUi = opts.refresh || APP.renderParams;
    const card = el('section', 'step-card');
    card.appendChild(el('h2', '', opts.title || 'Маска'));

    const enableRow = el('div', 'opt-row opt-row-switch');
    enableRow.appendChild(el('span', 'opt-label', opts.switchLabel || 'Только в маске'));
    const enableWrap = el('label', 'switch');
    const enable = document.createElement('input');
    enable.type = 'checkbox';
    enable.checked = opts.switchChecked != null ? Boolean(opts.switchChecked) : Boolean(host.mask);
    enable.setAttribute('aria-label', opts.switchAria || 'Применять шаг только в маске');
    enableWrap.append(enable, el('span', 'switch-track'));
    enableRow.appendChild(enableWrap);
    card.appendChild(enableRow);
    enable.addEventListener('change', () => {
      if (typeof opts.onToggle === 'function') {
        opts.onToggle(enable.checked);
        return;
      }
      host.mask = enable.checked ? clampMask(maskDefaults()) : null;
      maskEditUid = enable.checked ? host.uid : null;
      maskLassoArmed = false;
      maskDrawHide = false;
      polyPending = [];
      APP.pushHistory();
      APP.refreshAfterPipeline();
      drawOverlay();
    });

    if (!host.mask) {
      const hintText = opts.emptyText || 'Нажмите «Выделить область» и протяните рамку на холсте.';
      const row = el('div', 'mask-empty-acts');
      const create = el('button', 'btn tiny mask-create', 'Выделить область');
      create.type = 'button';
      create.addEventListener('click', () => {
        if (typeof opts.onCreate === 'function') {
          opts.onCreate();
          return;
        }
        host.mask = clampMask(maskDefaults());
        maskEditUid = host.uid;
        maskLassoArmed = true;
        maskDrawHide = true;
        polyPending = [];
        APP.pushHistory();
        refreshUi();
        drawOverlay();
      });
      const tipWrap = el('span', 'ds-infotip');
      const tipBtn = el('button', 'icon-btn ds-infotip-btn', '?');
      tipBtn.type = 'button';
      tipBtn.setAttribute('aria-expanded', 'false');
      tipBtn.setAttribute('aria-label', 'Подсказка по выделению маски');
      const tipPop = el('div', 'ds-infotip-pop', hintText);
      tipPop.setAttribute('role', 'region');
      tipPop.hidden = true;
      const closeTip = () => {
        tipPop.hidden = true;
        tipBtn.setAttribute('aria-expanded', 'false');
      };
      tipBtn.addEventListener('click', (event) => {
        event.stopPropagation();
        const next = tipPop.hidden;
        tipPop.hidden = !next;
        tipBtn.setAttribute('aria-expanded', String(next));
      });
      tipWrap.addEventListener('keydown', (event) => {
        if (event.key === 'Escape' && !tipPop.hidden) {
          event.stopPropagation();
          closeTip();
          tipBtn.focus();
        }
      });
      document.addEventListener('pointerdown', (event) => {
        if (!tipPop.hidden && !tipWrap.contains(event.target)) closeTip();
      });
      tipWrap.append(tipBtn, tipPop);
      row.append(create, tipWrap);
      card.appendChild(row);
      return card;
    }

    if (isGroupMask(host.mask)) {
      const lib = window.DSA_MASKS;
      const rootHost = host;
      const parts = lib.partsOf(rootHost.mask);
      const isGlobal = rootHost.uid === 'global' || rootHost.mask === (state.global && state.global.mask);
      if (isGlobal) globalActivePart = clamp(globalActivePart, 0, Math.max(0, parts.length - 1));
      const record = rootHost.maskId != null ? (state.masks || []).find((mask) => mask.id === rootHost.maskId) : null;
      const sourceIds = record && Array.isArray(record.sourceIds) ? record.sourceIds : [];
      const entries = sourceIds.length
        ? sourceIds.map((id) => {
          const source = (state.masks || []).find((mask) => mask.id === id);
          return {
            id,
            name: source ? source.name : `маска ${id}`,
            shape: source ? source.shape : 'rect'
          };
        })
        : parts.map((part, index) => ({ id: null, name: `область ${index + 1}`, shape: part.shape }));
      card.appendChild(el('p', 'dlg-note',
        isGlobal
          ? `Областей в маске холста: ${entries.length}. Выберите область ниже для настройки её формы, размера и края.`
          : `Объединённая маска: областей — ${entries.length}. Один эффект работает во всех сразу; части правятся в своих масках, группа обновится сама.`));
      const chips = el('div', 'mask-part-chips');
      entries.forEach((entry, index) => {
        const chip = el('span', `mask-part-chip${isGlobal && index === globalActivePart ? ' is-active' : ''}`, `${index + 1} · ${entry.name}`);
        chip.title = isGlobal ? `Редактировать: ${entry.name}` : maskShapeLabel(entry.shape);
        if (isGlobal) {
          chip.style.cursor = 'pointer';
          chip.addEventListener('click', (event) => {
            if (event.target.closest('.mask-part-drop')) return;
            globalActivePart = index;
            refreshUi();
            drawOverlay();
          });
        }
        if ((entry.id != null || isGlobal) && entries.length > 1) {
          const dropPart = el('button', 'mask-part-drop', '✕');
          dropPart.type = 'button';
          dropPart.title = 'Убрать область';
          dropPart.setAttribute('aria-label', `Убрать «${entry.name}»`);
          dropPart.addEventListener('click', (event) => {
            event.stopPropagation();
            if (isGlobal) {
              const nextParts = parts.filter((_, idx) => idx !== index);
              globalActivePart = clamp(globalActivePart >= index ? globalActivePart - 1 : globalActivePart, 0, Math.max(0, nextParts.length - 1));
              if (nextParts.length === 1) {
                rootHost.mask = clampMask(Object.assign({}, nextParts[0], { invert: Boolean(rootHost.mask.invert) }));
              } else {
                const box = lib ? lib.boundingBox(nextParts) : { x: 0, y: 0, w: 1, h: 1 };
                rootHost.mask = clampMask({
                  shape: 'group',
                  parts: nextParts,
                  x: box.x,
                  y: box.y,
                  w: box.w,
                  h: box.h,
                  feather: rootHost.mask.feather || 0.12,
                  invert: Boolean(rootHost.mask.invert)
                });
              }
              APP.pushHistory();
              APP.refreshAfterPipeline();
              refreshUi();
              drawOverlay();
            } else if (APP.removeUnionSource) {
              APP.removeUnionSource(record.id, entry.id);
            }
          });
          chip.appendChild(dropPart);
        }
        chips.appendChild(chip);
      });
      card.appendChild(chips);
      if (!isGlobal) {
        card.appendChild(el('p', 'dlg-note',
          'Тяните союз на холсте, чтобы сдвинуть все области сразу. Отдельную рамку части не тянут — она правится в своей маске.'));
        return card;
      }
      // Для маски холста продолжаем рендер карточки с полным набором полей для активной области!
      const parentHost = host;
      const partIdx = globalActivePart;
      host = { uid: 'global' };
      Object.defineProperty(host, 'mask', {
        configurable: true,
        enumerable: true,
        get() {
          const cur = parentHost.mask;
          if (!cur || !isGroupMask(cur)) return cur;
          return cur.parts[partIdx] || cur.parts[0];
        },
        set(val) {
          const cur = parentHost.mask;
          if (!cur || !isGroupMask(cur)) {
            parentHost.mask = val;
            return;
          }
          const nextParts = cur.parts.slice();
          nextParts[partIdx] = clampMask(val);
          const box = lib ? lib.boundingBox(nextParts) : { x: 0, y: 0, w: 1, h: 1 };
          parentHost.mask = clampMask({
            shape: 'group',
            parts: nextParts,
            x: box.x,
            y: box.y,
            w: box.w,
            h: box.h,
            feather: cur.feather != null ? cur.feather : 0.12,
            invert: Boolean(val && val.invert != null ? val.invert : cur.invert)
          });
        }
      });
    }

    const shapeRow = el('div', 'opt-row');
    shapeRow.appendChild(el('span', 'opt-label', 'Форма'));
    const shape = document.createElement('select');
    shape.setAttribute('aria-label', 'Форма маски');
    [
      ['rect', 'Прямоугольник'],
      ['ellipse', 'Эллипс'],
      ['poly', 'Произвольная форма'],
      ['linear', 'Линейный градиент'],
      ['radial', 'Радиальный градиент'],
      ['angular', 'Угловой градиент'],
      ['reflected', 'Отражённый градиент'],
      ['brush', 'Кисть'],
      ['luminance', 'По яркости (Luminance)'],
      ['color_range', 'По цвету (Color Range)'],
      ['edge', 'По границам (Edge)']
    ].forEach(([value, label]) => {
      const option = document.createElement('option');
      option.value = value;
      option.textContent = label;
      shape.appendChild(option);
    });
    shape.value = host.mask.shape;
    shape.addEventListener('change', () => {
      const nextShape = shape.value;
      const patch = { shape: nextShape };
      if (nextShape === 'poly') patch.points = [];
      if (nextShape === 'linear' || nextShape === 'reflected') {
        patch.x1 = host.mask.x1 ?? 0;
        patch.y1 = host.mask.y1 ?? (nextShape === 'reflected' ? 0.5 : 0);
        patch.x2 = host.mask.x2 ?? 1;
        patch.y2 = host.mask.y2 ?? (nextShape === 'reflected' ? 0.5 : 0);
      } else if (nextShape === 'radial') {
        patch.x = 0.5;
        patch.y = 0.5;
        patch.rx = 0.4;
        patch.ry = 0.4;
      } else if (nextShape === 'angular') {
        patch.x = 0.5;
        patch.y = 0.5;
        patch.angle = host.mask.angle ?? 0;
      } else if (nextShape === 'brush') {
        patch.strokes = Array.isArray(host.mask.strokes) ? host.mask.strokes : [];
      } else if (nextShape === 'luminance') {
        patch.black = host.mask.black ?? 0.2;
        patch.white = host.mask.white ?? 0.8;
        patch.gamma = host.mask.gamma ?? 1;
        patch.contrast = host.mask.contrast ?? 0;
      } else if (nextShape === 'color_range') {
        patch.colors = Array.isArray(host.mask.colors) && host.mask.colors.length ? host.mask.colors : ['#FFFFFF'];
        patch.tolerance = host.mask.tolerance ?? 0.25;
      } else if (nextShape === 'edge') {
        patch.strength = host.mask.strength ?? 1.8;
        patch.threshold = host.mask.threshold ?? 0.08;
      }
      host.mask = clampMask(Object.assign({}, host.mask, patch));
      polyPending = [];
      if (nextShape === 'poly') {
        maskEditUid = host.uid;
        maskLassoArmed = true;
        maskDrawHide = true;
        state.maskEditMode = 'poly';
        if (window.DSPRO && window.DSPRO.closeSheet) window.DSPRO.closeSheet(true);
        announce('Обведите область мышью или расставьте точки, Enter — замкнуть');
      } else if (nextShape === 'brush') {
        maskLassoArmed = false;
        maskDrawHide = false;
        state.maskEditMode = 'brush';
        if (window.DSPRO && window.DSPRO.applyMaskTool) window.DSPRO.applyMaskTool('brush');
      } else {
        maskLassoArmed = false;
        maskDrawHide = false;
      }
      APP.pushHistory();
      APP.scheduleRender('commit');
      refreshUi();
      drawOverlay();
    });
    shapeRow.appendChild(shape);
    card.appendChild(shapeRow);

    function addMaskRangeParam(labelText, key, min, max, stepSize, fallback, fmt) {
      const rRow = el('div', 'opt-row');
      rRow.appendChild(el('span', 'opt-label', labelText));
      const rWrap = el('div');
      const inp = document.createElement('input');
      inp.type = 'range';
      inp.setAttribute('aria-label', T(labelText));
      inp.min = String(min);
      inp.max = String(max);
      inp.step = String(stepSize);
      const cur = host.mask[key] != null ? Number(host.mask[key]) : fallback;
      inp.value = String(cur);
      const valSpan = el('span', 'opt-value', fmt ? fmt(cur) : String(cur));
      rWrap.append(inp, valSpan);
      rRow.appendChild(rWrap);
      inp.addEventListener('input', () => {
        const v = Number(inp.value);
        host.mask = Object.assign({}, host.mask, { [key]: v });
        valSpan.textContent = fmt ? fmt(v) : String(v);
        APP.scheduleRender('auto');
      });
      inp.addEventListener('change', () => {
        APP.pushHistory();
        APP.scheduleRender('commit');
      });
      card.appendChild(rRow);
    }

    if (host.mask.shape === 'luminance') {
      addMaskRangeParam('Чёрный (Black)', 'black', 0, 0.95, 0.01, 0.2, (v) => `${Math.round(v * 100)}%`);
      addMaskRangeParam('Белый (White)', 'white', 0.05, 1, 0.01, 0.8, (v) => `${Math.round(v * 100)}%`);
      addMaskRangeParam('Гамма (Midtone)', 'gamma', 0.2, 3, 0.05, 1, (v) => v.toFixed(2));
    } else if (host.mask.shape === 'color_range') {
      addMaskRangeParam('Допуск (Tolerance)', 'tolerance', 0.02, 1, 0.01, 0.25, (v) => `${Math.round(v * 100)}%`);
      const colRow = el('div', 'opt-row');
      colRow.appendChild(el('span', 'opt-label', 'Цвет'));
      const colInp = document.createElement('input');
      colInp.type = 'color';
      const colorsArr = Array.isArray(host.mask.colors) && host.mask.colors.length ? host.mask.colors : ['#FFFFFF'];
      colInp.value = String(colorsArr[0]).startsWith('#') ? colorsArr[0] : '#FFFFFF';
      colInp.addEventListener('change', () => {
        host.mask = Object.assign({}, host.mask, { colors: [colInp.value] });
        APP.pushHistory();
        APP.scheduleRender('commit');
      });
      colRow.appendChild(colInp);
      card.appendChild(colRow);
    } else if (host.mask.shape === 'edge') {
      addMaskRangeParam('Усиление', 'strength', 0.2, 6, 0.1, 1.8, (v) => v.toFixed(1));
      addMaskRangeParam('Порог', 'threshold', 0, 0.8, 0.01, 0.08, (v) => `${Math.round(v * 100)}%`);
    } else if (host.mask.shape === 'angular') {
      addMaskRangeParam('Угол', 'angle', 0, 360, 1, 0, (v) => `${Math.round(v)}°`);
    }
    addMaskRangeParam('Размытие (Blur)', 'blur', 0, 1, 0.01, 0, (v) => `${Math.round(v * 100)}%`);
    addMaskRangeParam('Контраст', 'contrast', -1, 1, 0.02, 0, (v) => `${Math.round(v * 100)}%`);

    const image = imageSize();
    const geometry = el('div', 'mask-geometry');
    const fields = [
      ['x', 'X', Math.round(host.mask.x * image.width), image.width],
      ['y', 'Y', Math.round(host.mask.y * image.height), image.height],
      ['w', 'W', Math.round(host.mask.w * image.width), image.width],
      ['h', 'H', Math.round(host.mask.h * image.height), image.height]
    ];
    const inputs = {};
    fields.forEach(([key, label, value, max]) => {
      const field = el('label', 'mask-field');
      field.appendChild(el('span', '', label));
      const input = document.createElement('input');
      input.type = 'number';
      input.min = '0';
      input.max = String(max);
      input.step = '1';
      input.value = String(value);
      input.setAttribute('aria-label', 'Маска: ' + label);
      field.appendChild(input);
      field.appendChild(el('span', 'mask-unit', 'px'));
      inputs[key] = input;
      geometry.appendChild(field);
    });
    geometry.addEventListener('change', () => {
      const x = clamp((Number(inputs.x.value) || 0) / image.width, 0, 0.999);
      const y = clamp((Number(inputs.y.value) || 0) / image.height, 0, 0.999);
      const w = clamp((Number(inputs.w.value) || 0) / image.width, 0.002, 1 - x);
      const h = clamp((Number(inputs.h.value) || 0) / image.height, 0.002, 1 - y);
      host.mask = maskWithBox(host.mask, { x, y, w, h });
      inputs.x.value = String(Math.round(host.mask.x * image.width));
      inputs.y.value = String(Math.round(host.mask.y * image.height));
      inputs.w.value = String(Math.round(host.mask.w * image.width));
      inputs.h.value = String(Math.round(host.mask.h * image.height));
      APP.pushHistory();
      APP.scheduleRender('commit');
      drawOverlay();
    });
    card.appendChild(geometry);

    const featherRow = el('div', 'opt-row');
    featherRow.appendChild(el('span', 'opt-label', 'Край'));
    const featherWrap = el('div');
    const feather = document.createElement('input');
    feather.type = 'range';
    feather.min = '0';
    feather.max = '100';
    feather.step = '1';
    feather.value = String(Math.round((host.mask.feather || 0) * 100));
    feather.setAttribute('aria-label', 'Мягкость края маски');
    const featherValue = el('span', 'opt-value', feather.value + '%');
    featherWrap.append(feather, featherValue);
    featherRow.appendChild(featherWrap);
    feather.addEventListener('input', () => {
      host.mask = clampMask(Object.assign({}, host.mask, { feather: Number(feather.value) / 100 }));
      featherValue.textContent = feather.value + '%';
      APP.scheduleRender('auto');
    });
    feather.addEventListener('change', () => {
      APP.pushHistory();
      APP.scheduleRender('commit');
    });
    card.appendChild(featherRow);

    const actions = el('div', 'mask-actions');
    const draw = el('button', 'btn tiny', 'Обвести');
    draw.type = 'button';
    draw.title = 'Обвести новую область: форма сразу станет произвольной';
    draw.addEventListener('click', () => {
      // «Обвести» всегда включает произвольную форму: рамку и эллипс рисуют
      // маркерами, а кнопка нужна именно для свободного контура.
      host.mask = clampMask(Object.assign({}, host.mask, { shape: 'poly' }));
      maskEditUid = host.uid;
      maskLassoArmed = true;
      maskDrawHide = true;
      polyPending = [];
      if (window.DSPRO && window.DSPRO.closeSheet) window.DSPRO.closeSheet(true);
      refreshUi();
      announce('Обведите область мышью или расставьте точки, Enter — замкнуть');
      drawOverlay();
    });
    const half = el('button', 'btn tiny', 'Половина');
    half.type = 'button';
    half.addEventListener('click', () => {
      host.mask = clampMask({ shape: host.mask.shape, x: 0, y: 0, w: 0.5, h: 1, feather: host.mask.feather, invert: host.mask.invert });
      maskLassoArmed = false;
      maskDrawHide = false;
      APP.pushHistory();
      APP.refreshAfterPipeline();
    });
    const fillAll = el('button', 'btn tiny', 'Всё');
    fillAll.type = 'button';
    fillAll.title = 'Заполнить маской всё изображение';
    fillAll.addEventListener('click', () => {
      host.mask = clampMask({
        shape: host.mask.shape === 'poly' ? 'rect' : host.mask.shape,
        x: 0, y: 0, w: 1, h: 1,
        feather: host.mask.feather,
        invert: host.mask.invert
      });
      maskLassoArmed = false;
      maskDrawHide = false;
      APP.pushHistory();
      APP.refreshAfterPipeline();
      announce('Маска заполнила всё изображение');
    });
    const resetShape = el('button', 'btn tiny ghost', 'Сброс');
    resetShape.type = 'button';
    resetShape.title = 'Вернуть рамку по умолчанию';
    resetShape.addEventListener('click', () => {
      host.mask = clampMask(maskDefaults());
      maskLassoArmed = false;
      maskDrawHide = false;
      maskEditUid = host.uid;
      APP.pushHistory();
      APP.refreshAfterPipeline();
      announce('Маска сброшена к рамке по умолчанию');
    });
    const invert = el('label', 'check');
    const invertInput = document.createElement('input');
    invertInput.type = 'checkbox';
    invertInput.checked = Boolean(host.mask.invert);
    invert.append(invertInput, el('span', 'check-box'), el('span', 'check-text', 'Инверсия'));
    invertInput.addEventListener('change', () => {
      host.mask = clampMask(Object.assign({}, host.mask, { invert: invertInput.checked }));
      APP.pushHistory();
      APP.scheduleRender('commit');
    });
    const show = el('button', 'btn tiny', maskEditUid === host.uid ? 'Скрыть рамку' : 'Показать рамку');
    show.type = 'button';
    show.addEventListener('click', () => {
      maskEditUid = maskEditUid === host.uid ? null : host.uid;
      maskLassoArmed = false;
      maskDrawHide = false;
      show.textContent = maskEditUid === host.uid ? 'Скрыть рамку' : 'Показать рамку';
      drawOverlay();
    });
    const clear = el('button', 'btn tiny ghost', 'Убрать');
    clear.type = 'button';
    clear.addEventListener('click', () => {
      if (typeof opts.onClear === 'function') {
        opts.onClear();
        return;
      }
      host.mask = null;
      maskEditUid = null;
      maskLassoArmed = false;
      maskDrawHide = false;
      polyPending = [];
      APP.pushHistory();
      APP.refreshAfterPipeline();
      drawOverlay();
    });
    actions.append(draw, half, fillAll, resetShape, invert, show, clear);
    if (Array.isArray(opts.extraActions)) {
      opts.extraActions.forEach((item) => {
        if (!item || typeof item.run !== 'function') return;
        const extra = el('button', 'btn tiny', item.label || '');
        extra.type = 'button';
        if (item.title) extra.title = item.title;
        extra.addEventListener('click', item.run);
        actions.appendChild(extra);
      });
    }
    card.appendChild(actions);
    card.appendChild(el('p', 'dlg-note', opts.note || (host.mask.shape === 'poly'
      ? 'Тяните по холсту или щёлкайте точки, Enter — замкнуть. Щелчок по ребру добавляет точку; точки можно двигать, Shift — пропорции, Alt — от центра.'
      : 'Тяните углы и стороны рамки; Shift — пропорции, Alt — от центра. Клик вне рамки начинает новую область.')));
    return card;
  }

  /* --- страница «Маска»: одна общая маска на весь pipeline --------------- */
  function renderGlobalMask() {
    const panel = $('#globalMaskPanel');
    if (!panel) return;
    const global = state.global || { enabled: false, mask: null };
    panel.innerHTML = '';

    panel.appendChild(el('p', 'dlg-note',
      'Маска холста одна на весь стек: внутри неё работают все эффекты, снаружи остаётся исходное изображение.'));

    if (global.mask && global.enabled !== true) {
      const warn = el('p', 'dlg-note mask-warn', 'Маска нарисована, но выключена: эффекты пока действуют по всему изображению.');
      panel.appendChild(warn);
    }

    const card = buildMaskCard(global, {
      title: 'Маска холста',
      switchLabel: 'Ограничить эффект маской холста',
      switchAria: 'Применять все эффекты только внутри маски холста',
      switchChecked: Boolean(global.mask && global.enabled),
      emptyText: 'Маски холста нет. Включите «Ограничить эффект маской холста» или нажмите «Выделить область» и протяните рамку на холсте.',
      refresh: renderGlobalMask,
      onToggle: (on) => {
        if (on && !global.mask) {
          state.activeMaskId = null;
          global.mask = clampMask(maskDefaults());
          maskEditUid = 'global';
          maskLassoArmed = true;
          maskDrawHide = true;
          polyPending = [];
          announce('Протяните область на холсте — все эффекты будут работать внутри неё');
        } else {
          maskEditUid = on ? 'global' : null;
          maskLassoArmed = false;
          maskDrawHide = false;
          polyPending = [];
          announce(on
            ? 'Все эффекты работают только внутри маски холста'
            : 'Маска выключена: эффекты действуют по всему изображению');
        }
        global.enabled = on;
        APP.pushHistory();
        APP.refreshAfterPipeline();
        drawOverlay();
      },
      onCreate: () => {
        // Правка на холсте переключается на маску холста: активная маска библиотеки остаётся записью, но не рамкой.
        state.activeMaskId = null;
        global.mask = clampMask(maskDefaults());
        global.enabled = true;
        maskEditUid = 'global';
        maskLassoArmed = true;
        maskDrawHide = true;
        polyPending = [];
        APP.pushHistory();
        renderMaskPage();
        APP.refreshAfterPipeline();
        if (window.DSPRO && window.DSPRO.closeSheet) window.DSPRO.closeSheet(true);
        announce('Протяните область на холсте — все эффекты будут работать внутри неё');
        drawOverlay();
      },
      onClear: () => {
        global.mask = null;
        global.enabled = false;
        maskEditUid = null;
        maskLassoArmed = false;
        maskDrawHide = false;
        polyPending = [];
        APP.pushHistory();
        APP.refreshAfterPipeline();
        drawOverlay();
      },
      extraActions: [
        {
          label: '+ Добавить область',
          title: 'Добавить ещё одну область к маске холста',
          run: () => {
            const lib = window.DSA_MASKS;
            if (!lib || !global.mask) return;
            const parts = lib.partsOf(global.mask).map((p) => lib.geometryOf(p));
            const last = parts[parts.length - 1] || { x: 0.15, y: 0.15, w: 0.4, h: 0.4 };
            const nx = clamp((last.x || 0.1) + 0.18, 0.05, 0.65);
            const ny = clamp((last.y || 0.1) + 0.18, 0.05, 0.65);
            const newPart = clampMask({
              shape: 'rect',
              x: nx,
              y: ny,
              w: Math.min(0.35, 0.95 - nx),
              h: Math.min(0.35, 0.95 - ny),
              feather: global.mask.feather != null ? global.mask.feather : 0.12,
              invert: false
            });
            parts.push(newPart);
            globalActivePart = parts.length - 1;
            const box = lib.boundingBox(parts);
            global.mask = clampMask({
              shape: 'group',
              parts,
              x: box.x,
              y: box.y,
              w: box.w,
              h: box.h,
              feather: global.mask.feather != null ? global.mask.feather : 0.12,
              invert: Boolean(global.mask.invert)
            });
            global.enabled = true;
            maskEditUid = 'global';
            APP.pushHistory();
            APP.refreshAfterPipeline();
            drawOverlay();
            announce(`Добавлена область ${parts.length} к маске холста`);
          }
        }
      ],
      note: global.mask && global.mask.shape === 'poly'
        ? 'Тяните по холсту или щёлкайте точки, Enter — замкнуть. Точки можно двигать, Shift — пропорции, Alt — от центра. Снаружи маски остаётся исходное изображение.'
        : 'Тяните углы и стороны рамки; Shift — пропорции, Alt — от центра. Клик вне рамки начинает новую область. Снаружи маски остаётся исходное изображение.'
    });
    panel.appendChild(card);

    const summary = el('p', 'dlg-note',
      state.pipeline.length
        ? `Эффектов в стеке: ${state.pipeline.length}. Маска применяется ко всем сразу, маски шагов действуют поверх неё.`
        : 'Стек пуст: маска сохранится и включится, как только появится первый эффект.');
    panel.appendChild(summary);
    refreshMaskSelect();
  }

  /* --- страница «Маска»: библиотека, активная маска и маска холста -------- */
  /* Одна страница показывает три независимых состояния: библиотека масок,
   * маска, которую правят (activeMaskId), и маска холста. Правка не включает
   * ограничение эффекта — это делает только переключатель на карточке. */
  function renderMaskPage() {
    if (state.page !== 'mask') return;
    const entry = activeMaskEntry();
    if (entry) maskEditUid = 'mask:' + entry.id;
    else if (state.global && state.global.mask) maskEditUid = 'global';
    else maskEditUid = null;
    const meta = $('#globalMaskMeta');
    if (meta) {
      meta.textContent = entry
        ? `${entry.name} · ${maskShapeLabel(entry.shape)}`
        : (state.global && state.global.mask ? T('маска холста') : T('не задана'));
    }
    renderActiveMaskPanel();
    renderGlobalMask();
    if (typeof APP.renderMaskLibrary === 'function') APP.renderMaskLibrary();
    refreshMaskSelect();
    drawOverlay();
  }

  function renderActiveMaskPanel() {
    const panel = $('#activeMaskPanel');
    if (!panel) return;
    panel.innerHTML = '';
    const entry = activeMaskEntry();
    if (!entry) {
      panel.appendChild(el('p', 'hint mask-active-empty',
        'Маска не выбрана: щёлкните маску в списке или нажмите «+ Новая» — она сразу откроется для правки.'));
      return;
    }
    const lib = window.DSA_MASKS;
    const group = isGroupMask(entry);
    const step = APP.currentStep();
    const used = lib ? lib.stepsUsing(state.pipeline, entry.id).length : 0;

    // Инструменты правки: сразу видно, чем сейчас работаешь на холсте.
    const tools = el('div', 'mask-tools');
    tools.setAttribute('role', 'group');
    tools.setAttribute('aria-label', T('Инструмент маски'));
    [['select', 'Перемещение'], ['rect', 'Рамка'], ['ellipse', 'Эллипс'], ['poly', 'Контур'], ['brush', 'Кисть']]
      .forEach(([mode, label]) => {
        const button = el('button', 'btn tiny mask-tool', T(label));
        button.type = 'button';
        button.dataset.maskTool = mode;
        button.setAttribute('aria-pressed', String((state.maskEditMode || 'select') === mode));
        button.disabled = group && mode !== 'select';
        button.addEventListener('click', () => {
          if (mode === 'brush' && entry.shape !== 'brush' && !group) {
            entry.shape = 'brush';
            if (!Array.isArray(entry.strokes)) entry.strokes = [];
            APP.pushHistory();
          }
          APP.setMaskEditMode(mode);
        });
        tools.appendChild(button);
      });
    panel.appendChild(tools);

    // Явное назначение маски объекту (Документ, Слой или Группа).
    const targetBox = el('div', 'mask-target-row');
    targetBox.appendChild(el('span', 'opt-label', 'Назначение маски'));
    const targetSelect = document.createElement('select');
    targetSelect.setAttribute('aria-label', 'Назначение маски');
    const noneOpt = document.createElement('option');
    noneOpt.value = '';
    noneOpt.textContent = 'Не назначена';
    targetSelect.appendChild(noneOpt);
    const docOpt = document.createElement('option');
    docOpt.value = 'global';
    docOpt.textContent = 'Весь документ (Global)';
    targetSelect.appendChild(docOpt);
    const flatNodes = typeof APP.flattenSteps === 'function' ? APP.flattenSteps() : (state.pipeline || []).map((s) => ({ step: s, depth: 0 }));
    flatNodes.forEach(({ step: node, depth }) => {
      const opt = document.createElement('option');
      opt.value = `step:${node.uid}`;
      const indent = depth ? '↳ '.repeat(depth) : '';
      const isGrp = node.kind === 'group' || (Array.isArray(node.children) && !node.effect);
      const nodeLabel = isGrp ? `Группа: ${node.name || 'Группа'}` : `Слой: ${node.label || (A.effects[node.effect] ? A.effects[node.effect].name : node.effect)}`;
      opt.textContent = `${indent}${nodeLabel}`;
      targetSelect.appendChild(opt);
    });
    const boundNode = flatNodes.find(({ step: node }) => node.maskId === entry.id);
    if (state.maskSession && state.global && state.global.enabled) {
      targetSelect.value = 'global';
    } else if (boundNode) {
      targetSelect.value = `step:${boundNode.step.uid}`;
    } else {
      targetSelect.value = '';
    }
    targetSelect.addEventListener('change', () => {
      const val = targetSelect.value;
      if (val === 'global') {
        APP.enterMaskSession(entry);
      } else if (val.startsWith('step:')) {
        const uidVal = Number(val.slice(5));
        if (state.maskSession) APP.exitMaskSession({ silent: true });
        APP.assignMaskToStep(entry.id, uidVal);
      } else {
        if (state.maskSession) APP.exitMaskSession({ silent: true });
        flatNodes.forEach(({ step: node }) => {
          if (node.maskId === entry.id) APP.assignMaskToStep(null, node.uid);
        });
      }
      renderMaskPage();
    });
    targetBox.appendChild(targetSelect);
    panel.appendChild(targetBox);

    const card = buildMaskCard(activeMaskHost(), {
      title: `Маска «${entry.name}»`,
      // Подпись называет объект, к которому применяется переключатель: в
      // параметрах шага есть такая же связь, но с другой стороны, и одинаковый
      // текст в двух местах читался как один и тот же орган управления.
      switchLabel: 'Шаг внутри этой маски',
      switchAria: 'Применять выбранный шаг только внутри этой маски',
      switchChecked: Boolean(step && step.maskId === entry.id),
      refresh: renderMaskPage,
      onToggle: (on) => {
        if (!step) {
          announce('Сначала выберите шаг стека', true);
          return;
        }
        APP.assignMaskToStep(on ? entry.id : null);
        renderMaskPage();
      },
      onClear: () => APP.dropActiveMask(),
      extraActions: [
        { label: state.maskSession ? 'Снять ограничение стеком' : 'Ограничить весь стек этой маской', title: 'Применять все эффекты и новые слои только внутри этой маски', run: () => (state.maskSession ? APP.exitMaskSession() : APP.enterMaskSession(entry)) },
        { label: 'Переименовать', title: 'Переименовать маску', run: () => APP.renameMask(entry.id) },
        { label: 'Дублировать', title: 'Создать копию маски', run: () => APP.duplicateMask(entry.id) }
      ],
      note: group
        ? 'Союз двигается на холсте целиком; отдельные области правятся в своих масках.'
        : (entry.shape === 'poly'
          ? 'Тяните по холсту или щёлкайте точки, Enter — замкнуть. Точки можно двигать, Shift — пропорции, Alt — от центра.'
          : 'Тяните углы и стороны рамки; Shift — пропорции, Alt — от центра. Клик вне рамки начинает новую область.')
    });
    panel.appendChild(card);

    const summary = el('p', 'dlg-note',
      used
        ? `Шагов с этой маской: ${used}. Правка отражается во всех сразу.`
        : 'Маска в библиотеке, но эффект не ограничен: включите «Шаг внутри этой маски».');
    if (!used) summary.classList.add('mask-warn');
    panel.appendChild(summary);
    if (step && step.maskId !== entry.id && used) {
      panel.appendChild(el('p', 'dlg-note',
        'Выбранный шаг использует другую маску: переключатель на карточке меняет привязку только этого шага.'));
    }
  }

  /* Навести правку на конкретную маску: сам шаг и его привязка не меняются. */
  function focusMask(maskId, options) {
    const lib = window.DSA_MASKS;
    const entry = lib ? lib.findMask(state.masks, maskId) : null;
    if (!entry) return;
    const opts = options || {};
    polyPending = [];
    maskLassoArmed = false;
    maskDrawHide = false;
    maskEditUid = 'mask:' + entry.id;
    const mode = opts.mode || 'select';
    state.maskEditMode = mode;
    if (mode !== 'select') {
      applyMaskTool(mode);
      return;
    }
    refreshMaskSelect();
    drawOverlay();
  }

  /* После правки маски: обновить панель и миниатюры, не уводя с холста. */
  function afterMaskEdit() {
    if (state.page === 'mask') renderMaskPage();
    else APP.renderParams();
    refreshMaskSelect();
  }

  /* Инструмент правки: «Перемещение» — ручки, остальные сразу готовят рисование. */
  function applyMaskTool(mode) {
    const host = maskHost();
    polyPending = [];
    maskLassoArmed = false;
    maskDrawHide = false;
    if (!host || !host.mask) {
      drawOverlay();
      return;
    }
    if (isGroupMask(host.mask)) {
      if (mode !== 'select') announce('Части объединённой маски правятся в исходных масках');
      drawOverlay();
      return;
    }
    if (mode === 'select') {
      drawOverlay();
      return;
    }
    const patch = { shape: mode };
    if (mode === 'poly') {
      patch.points = [];
    }
    host.mask = clampMask(Object.assign({}, host.mask, patch));
    maskEditUid = host.uid;
    maskLassoArmed = true;
    maskDrawHide = true;
    APP.pushHistory();
    if (state.page === 'mask') renderMaskPage();
    if (window.DSPRO && window.DSPRO.closeSheet) window.DSPRO.closeSheet(true);
    announce(mode === 'poly'
      ? 'Обведите область мышью или расставьте точки, Enter — замкнуть'
      : 'Протяните область на холсте');
    drawOverlay();
  }

  function renderStepOptions(panel, step) {
    // После undo/redo шаги пересоздаются с новыми uid: ссылка на старый
    // «редактируемый шаг» иначе навсегда остаётся мёртвой и маску не сдвинуть.
    const flatAll = typeof APP.flattenSteps === 'function'
      ? APP.flattenSteps().map((n) => n.step)
      : (state.pipeline || []);
    if (maskEditUid && maskEditUid !== 'global' && String(maskEditUid).indexOf('mask:') !== 0 &&
        !flatAll.some((entry) => entry.uid === maskEditUid)) {
      maskEditUid = null;
    }
    // Маска из библиотеки могла исчезнуть через undo или удаление.
    if (maskEditUid && String(maskEditUid).indexOf('mask:') === 0) {
      const lib = window.DSA_MASKS;
      const maskId = Number(String(maskEditUid).slice(5));
      if (!lib || !lib.findMask(state.masks, maskId)) maskEditUid = null;
    }
    const wrap = el('div', 'step-options');

    /* --- слой: непрозрачность и режим смешивания ------------------------ */
    const layer = el('section', 'step-card');
    layer.appendChild(el('h3', '', step.kind === 'group' ? 'Группа слоёв' : 'Шаг стека'));
    const opacityRow = el('div', 'opt-row');
    opacityRow.appendChild(el('span', 'opt-label', 'Непрозрачность'));
    const opacityWrap = el('div');
    const opacity = document.createElement('input');
    opacity.type = 'range';
    opacity.min = '0';
    opacity.max = '100';
    opacity.step = '1';
    opacity.value = String(Math.round((step.opacity == null ? 1 : step.opacity) * 100));
    opacity.setAttribute('aria-label', 'Непрозрачность шага');
    opacity.setAttribute('aria-valuetext', opacity.value + ' %');
    const opacityValue = el('span', 'opt-value', opacity.value + '%');
    opacityWrap.append(opacity, opacityValue);
    opacityRow.appendChild(opacityWrap);
    opacity.addEventListener('input', () => {
      step.opacity = Number(opacity.value) / 100;
      opacityValue.textContent = opacity.value + '%';
      opacity.setAttribute('aria-valuetext', opacity.value + ' %');
      APP.scheduleRender('auto');
    });
    opacity.addEventListener('change', () => {
      APP.pushHistory();
      APP.refreshAfterPipeline();
    });
    layer.appendChild(opacityRow);

    const blendRow = el('div', 'opt-row');
    blendRow.appendChild(el('span', 'opt-label', 'Смешивание'));
    const blend = document.createElement('select');
    blend.setAttribute('aria-label', 'Режим смешивания шага');
    (A.blendModes || []).forEach(([key, label]) => {
      const option = document.createElement('option');
      option.value = key;
      option.textContent = label;
      blend.appendChild(option);
    });
    blend.value = step.blend || 'normal';
    blend.addEventListener('change', () => {
      step.blend = blend.value;
      APP.pushHistory();
      APP.refreshAfterPipeline();
    });
    blendRow.appendChild(blend);
    layer.appendChild(blendRow);
    wrap.appendChild(layer);

    wrap.appendChild(buildMaskCard(step, {
      title: 'Маска',
      switchLabel: 'Ограничить эффект этой маской',
      switchAria: 'Применять шаг только внутри маски',
      switchChecked: Boolean(step.mask),
      onCreate: () => {
        // Маски ещё нет: создаём запись библиотеки и привязываем её к шагу.
        APP.addMaskForStep(step);
      },
      onToggle: (on) => {
        const lib = window.DSA_MASKS;
        if (!on) {
          step.mask = null;
          step.maskId = null;
          maskEditUid = maskEditUid === step.uid ? null : maskEditUid;
          maskLassoArmed = false;
          maskDrawHide = false;
          polyPending = [];
          APP.pushHistory();
          APP.refreshAfterPipeline();
          drawOverlay();
          return;
        }
        const existing = lib ? lib.findMask(state.masks, step.maskId) : null;
        if (existing) {
          lib.assignToStep(step, existing);
          APP.pushHistory();
          APP.refreshAfterPipeline();
          drawOverlay();
          return;
        }
        // Маска шага: берём выбранную в библиотеке, а не первую попавшуюся.
        const chosen = lib
          ? lib.findMask(state.masks, state.activeMaskId || state.maskPrimary)
          : null;
        if (chosen) {
          lib.assignToStep(step, chosen);
          APP.pushHistory();
          APP.refreshAfterPipeline();
          drawOverlay();
          announce(`Шагу назначена «${chosen.name}»`);
          return;
        }
        if (state.masks.length) {
          // Маски есть, но ни одна не выбрана: подставлять первую молча нельзя
          // (был баг: переключатель вешал случайную маску).
          APP.refreshAfterPipeline();
          drawOverlay();
          announce('Выберите маску в библиотеке масок — или создайте новую для этого шага', true);
          return;
        }
        APP.addMaskForStep(step);
      }
    }));

    panel.appendChild(wrap);
    if (step.mask && maskEditUid == null) maskEditUid = step.uid;
    if (!step.mask && maskEditUid === step.uid) maskEditUid = null;
    refreshMaskSelect();
    window.setTimeout(drawOverlay, 0);
  }

  /* ------------------------------------------------------- оверлей холста */
  function overlayGeometry() {
    const canvas = $('#canvas');
    const overlay = $('#overlay');
    const stage = $('#canvasStage');
    if (!canvas || !overlay || !stage || !state.result || !canvas.dataset.ready) return null;
    const cssWidth = canvas.clientWidth;
    const cssHeight = canvas.clientHeight;
    if (!cssWidth || !cssHeight) return null;
    if (overlay.width !== state.result.width || overlay.height !== state.result.height) {
      overlay.width = state.result.width;
      overlay.height = state.result.height;
    }
    overlay.style.left = canvas.offsetLeft + 'px';
    overlay.style.top = canvas.offsetTop + 'px';
    overlay.style.width = cssWidth + 'px';
    overlay.style.height = cssHeight + 'px';
    return {
      overlay,
      ctx: overlay.getContext('2d'),
      width: state.result.width,
      height: state.result.height,
      cssWidth,
      cssHeight,
      scale: state.result.width / cssWidth
    };
  }

  function maskPath(ctx, mask, width, height, newPath) {
    if (newPath !== false) ctx.beginPath();
    if (mask.shape === 'group' && Array.isArray(mask.parts)) {
      for (const part of mask.parts) maskPath(ctx, part, width, height, false);
      return;
    }
    if (mask.shape === 'poly') {
      const points = maskPoints(mask);
      points.forEach((point, index) => {
        const x = point[0] * width;
        const y = point[1] * height;
        if (index === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.closePath();
    } else if (mask.shape === 'ellipse') {
      ctx.ellipse(
        (mask.x + mask.w / 2) * width,
        (mask.y + mask.h / 2) * height,
        Math.max(1, (mask.w * width) / 2),
        Math.max(1, (mask.h * height) / 2),
        0, 0, Math.PI * 2
      );
    } else {
      ctx.rect(mask.x * width, mask.y * height, Math.max(1, mask.w * width), Math.max(1, mask.h * height));
    }
  }

  function pointInPolygon(x, y, points) {
    let inside = false;
    for (let i = 0, j = points.length - 1; i < points.length; j = i, i += 1) {
      const xi = points[i][0];
      const yi = points[i][1];
      const xj = points[j][0];
      const yj = points[j][1];
      if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  }

  function maskHit(mask, point) {
    const rect = point.rect;
    const vertices = mask.shape === 'poly' ? maskPoints(mask) : [];
    for (let index = 0; index < vertices.length; index += 1) {
      const vx = vertices[index][0] * rect.width;
      const vy = vertices[index][1] * rect.height;
      if (Math.hypot(point.cssX - vx, point.cssY - vy) <= 11) return { kind: 'mask-vertex', index };
    }
    if (mask.shape === 'poly') {
      for (let index = 0; index < vertices.length; index += 1) {
        const start = vertices[index];
        const end = vertices[(index + 1) % vertices.length];
        const ax = start[0] * rect.width;
        const ay = start[1] * rect.height;
        const bx = end[0] * rect.width;
        const by = end[1] * rect.height;
        const dx = bx - ax;
        const dy = by - ay;
        const lengthSq = dx * dx + dy * dy;
        if (!lengthSq) continue;
        const t = ((point.cssX - ax) * dx + (point.cssY - ay) * dy) / lengthSq;
        if (t <= 0.05 || t >= 0.95) continue;
        const nx = ax + t * dx;
        const ny = ay + t * dy;
        if (Math.hypot(point.cssX - nx, point.cssY - ny) <= 8) {
          return { kind: 'mask-edge', index, t };
        }
      }
    } else {
      for (let index = 0; index < MASK_HANDLES.length; index += 1) {
        const [name, fx, fy] = MASK_HANDLES[index];
        const hx = (mask.x + mask.w * fx) * rect.width;
        const hy = (mask.y + mask.h * fy) * rect.height;
        if (Math.hypot(point.cssX - hx, point.cssY - hy) <= 10) return { kind: 'mask-handle', handle: name };
      }
    }
    let inside;
    if (mask.shape === 'poly') {
      inside = pointInPolygon(point.x, point.y, maskPoints(mask));
    } else if (mask.shape === 'ellipse') {
      const rx = Math.max(0.0005, mask.w / 2);
      const ry = Math.max(0.0005, mask.h / 2);
      inside = ((point.x - (mask.x + rx)) / rx) ** 2 + ((point.y - (mask.y + ry)) / ry) ** 2 <= 1;
    } else {
      inside = point.x >= mask.x && point.x <= mask.x + mask.w &&
        point.y >= mask.y && point.y <= mask.y + mask.h;
    }
    return inside ? { kind: 'mask-move' } : null;
  }

  function drawMaskHud(ctx, mask, width, height, scale) {
    const text = `${Math.round(mask.w * width)} × ${Math.round(mask.h * height)} px`;
    const fontSize = 12 * scale;
    ctx.save();
    ctx.font = `600 ${fontSize}px system-ui, sans-serif`;
    const pad = 6 * scale;
    const textWidth = ctx.measureText(text).width;
    const boxW = textWidth + pad * 2;
    const boxH = fontSize + pad * 2;
    let x = mask.x * width;
    let y = mask.y * height - boxH - 6 * scale;
    if (y < 2 * scale) y = (mask.y + mask.h) * height + 6 * scale;
    x = clamp(x, 2 * scale, Math.max(2 * scale, width - boxW - 2 * scale));
    y = clamp(y, 2 * scale, Math.max(2 * scale, height - boxH - 2 * scale));
    ctx.fillStyle = 'rgba(255, 246, 248, 0.94)';
    ctx.strokeStyle = 'rgba(216, 170, 185, 0.9)';
    ctx.lineWidth = Math.max(1, scale);
    ctx.beginPath();
    ctx.rect(x, y, boxW, boxH);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#2C161D';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, x + pad, y + boxH / 2);
    ctx.restore();
  }

  /* Выделенные в библиотеке маски: рисуем их контуры всегда, даже когда
   * ни одна не редактируется, — «при выделении масок их все должно быть видно». */
  let maskOutlines = [];

  function setMaskOutlines(list) {
    maskOutlines = (Array.isArray(list) ? list : [])
      .filter((mask) => mask && window.DSA_MASKS && window.DSA_MASKS.isMask(mask))
      .map((mask) => clampMask(mask));
    drawOverlay();
  }

  function drawOverlay() {
    const overlay = $('#overlay');
    if (!overlay) return;
    const host = maskHost();
    const step = APP.currentStep();
    const showMask = Boolean(host && host.mask && maskEditUid === host.uid);
    const showWave = Boolean(state.page !== 'mask' && step && step.effect === 'distort.wave');
    const ghost = ghostMask;
    const showOutlines = maskOutlines.length > 0;
    if (!showMask && !showWave && !ghost && !showOutlines) {
      overlay.removeAttribute('data-active');
      overlay.removeAttribute('data-ghost');
      overlay.removeAttribute('data-cursor');
      overlay.style.cursor = '';
      return;
    }
    const geom = overlayGeometry();
    if (!geom) {
      overlay.removeAttribute('data-active');
      overlay.removeAttribute('data-ghost');
      return;
    }
    const { ctx, width, height, scale } = geom;
    ctx.clearRect(0, 0, width, height);
    if (showMask || showWave) overlay.setAttribute('data-active', '1');
    else overlay.removeAttribute('data-active');
    if (!showMask && !showWave && (ghost || showOutlines)) overlay.setAttribute('data-ghost', '1');
    else overlay.removeAttribute('data-ghost');

    if (showMask) {
      const mask = host.mask;
      const group = Boolean(window.DSA_MASKS && window.DSA_MASKS.isGroup(mask));
      overlay.removeAttribute('data-cursor');
      if (!maskDrawHide && !polyPending.length) {
        if (group) {
          //: Объединённая маска: затемняем всё, кроме суммы областей.
          //: evenodd тут не годится — на пересечении частей он дал бы дырку,
          //: поэтому вырезаем части композитом destination-out.
          ctx.save();
          ctx.fillStyle = 'rgba(32, 10, 20, 0.42)';
          ctx.beginPath();
          ctx.rect(0, 0, width, height);
          ctx.fill();
          ctx.globalCompositeOperation = 'destination-out';
          ctx.beginPath();
          maskPath(ctx, mask, width, height, false);
          ctx.fill();
          ctx.restore();
          for (const part of mask.parts) {
            maskPath(ctx, part, width, height, true);
            ctx.strokeStyle = 'rgba(0, 0, 0, 0.7)';
            ctx.lineWidth = Math.max(1, 1.4 * scale);
            ctx.stroke();
            ctx.save();
            ctx.setLineDash([4 * scale, 4 * scale]);
            ctx.strokeStyle = '#FFFFFF';
            ctx.lineWidth = Math.max(1, 1.2 * scale);
            ctx.stroke();
            ctx.restore();
          }
          if (host.uid === 'global' && mask.parts.length) {
            const activePart = mask.parts[clamp(globalActivePart, 0, mask.parts.length - 1)];
            if (activePart && activePart.shape !== 'poly') {
              const handleSize = 9 * scale;
              ctx.fillStyle = '#FFFFFF';
              ctx.strokeStyle = '#A62B58';
              ctx.lineWidth = Math.max(1, 1.6 * scale);
              MASK_HANDLES.forEach(([, fx, fy]) => {
                const hx = (activePart.x + activePart.w * fx) * width;
                const hy = (activePart.y + activePart.h * fy) * height;
                ctx.beginPath();
                ctx.rect(hx - handleSize / 2, hy - handleSize / 2, handleSize, handleSize);
                ctx.fill();
                ctx.stroke();
              });
            } else if (activePart && activePart.shape === 'poly') {
              ctx.fillStyle = '#A62B58';
              maskPoints(activePart).forEach((pt) => {
                ctx.beginPath();
                ctx.arc(pt[0] * width, pt[1] * height, 3.6 * scale, 0, Math.PI * 2);
                ctx.fill();
              });
            }
          }
        } else {
          ctx.save();
          ctx.fillStyle = 'rgba(32, 10, 20, 0.42)';
          ctx.beginPath();
          ctx.rect(0, 0, width, height);
          maskPath(ctx, mask, width, height, false);
          ctx.fill('evenodd');
          ctx.restore();

          // Marching ants: dark hairline plus a white dash reads on any photo.
          maskPath(ctx, mask, width, height, true);
          ctx.strokeStyle = 'rgba(0, 0, 0, 0.7)';
          ctx.lineWidth = Math.max(1, 1.4 * scale);
          ctx.stroke();
          ctx.save();
          ctx.setLineDash([4 * scale, 4 * scale]);
          ctx.strokeStyle = '#FFFFFF';
          ctx.lineWidth = Math.max(1, 1.2 * scale);
          ctx.stroke();
          ctx.restore();

          if (mask.shape !== 'poly') {
            const handleSize = 9 * scale;
            ctx.fillStyle = '#FFFFFF';
            ctx.strokeStyle = '#A62B58';
            ctx.lineWidth = Math.max(1, 1.6 * scale);
            MASK_HANDLES.forEach(([, fx, fy]) => {
              const hx = (mask.x + mask.w * fx) * width;
              const hy = (mask.y + mask.h * fy) * height;
              ctx.beginPath();
              ctx.rect(hx - handleSize / 2, hy - handleSize / 2, handleSize, handleSize);
              ctx.fill();
              ctx.stroke();
            });
          }
          if (mask.shape === 'poly') {
            ctx.fillStyle = '#A62B58';
            maskPoints(mask).forEach((point) => {
              ctx.beginPath();
              ctx.arc(point[0] * width, point[1] * height, 3.6 * scale, 0, Math.PI * 2);
              ctx.fill();
            });
          }

          if (overlayDrag && overlayDrag.kind && overlayDrag.kind.indexOf('mask-') === 0 &&
              overlayDrag.kind !== 'mask-lasso') {
            drawMaskHud(ctx, mask, width, height, scale);
          }
        }
      }

      if (overlayDrag && overlayDrag.kind === 'mask-lasso' && overlayDrag.points.length > 1) {
        ctx.save();
        ctx.beginPath();
        overlayDrag.points.forEach((point, index) => {
          const x = point[0] * width;
          const y = point[1] * height;
          if (index === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        });
        ctx.strokeStyle = '#A62B58';
        ctx.lineWidth = Math.max(1, 1.4 * scale);
        ctx.setLineDash([5 * scale, 4 * scale]);
        ctx.stroke();
        ctx.restore();
      }

      if (polyPending.length) {
        ctx.save();
        ctx.beginPath();
        polyPending.forEach((point, index) => {
          const x = point[0] * width;
          const y = point[1] * height;
          if (index === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        });
        ctx.closePath();
        ctx.fillStyle = 'rgba(166, 43, 88, 0.12)';
        ctx.fill();
        ctx.strokeStyle = '#A62B58';
        ctx.lineWidth = Math.max(1, 1.4 * scale);
        ctx.setLineDash([5 * scale, 4 * scale]);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = '#FFFFFF';
        polyPending.forEach((point) => {
          ctx.beginPath();
          ctx.arc(point[0] * width, point[1] * height, 4 * scale, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        });
        ctx.restore();
      }
      if (polyPending.length) {
        overlay.setAttribute('data-cursor', 'crosshair');
        if (!overlayDrag) overlay.style.cursor = 'crosshair';
      } else if (!overlayDrag) {
        overlay.style.cursor = maskLassoArmed ? 'crosshair' : 'default';
      }
    }

    if (showWave) {
      const wave = step.params;      const vertical = wave.axis !== 'horizontal';
      const lineWidth = Math.max(1, 1.5 * scale);
      ctx.save();
      ctx.strokeStyle = 'rgba(166, 43, 88, 0.95)';
      ctx.lineWidth = lineWidth;
      ctx.setLineDash([8 * scale, 5 * scale]);
      ctx.beginPath();
      if (vertical) {
        const x = clamp(Number(wave.position) || 0.5, 0, 1) * width;
        ctx.moveTo(x, 0);
        ctx.lineTo(x, height);
      } else {
        const y = clamp(Number(wave.position) || 0.5, 0, 1) * height;
        ctx.moveTo(0, y);
        ctx.lineTo(width, y);
      }
      ctx.stroke();
      ctx.restore();
      ctx.fillStyle = '#A62B58';
      ctx.beginPath();
      const cx = vertical ? clamp(Number(wave.position) || 0.5, 0, 1) * width : width / 2;
      const cy = vertical ? height / 2 : clamp(Number(wave.position) || 0.5, 0, 1) * height;
      ctx.arc(cx, cy, 6 * scale, 0, Math.PI * 2);
      ctx.fill();
      overlay.setAttribute('data-cursor', vertical ? 'ew-resize' : 'ns-resize');
      if (!overlayDrag) overlay.style.cursor = vertical ? 'ew-resize' : 'ns-resize';
    }

    if (ghost && !showMask) {
      maskPath(ctx, ghost, width, height, true);
      ctx.save();
      ctx.strokeStyle = 'rgba(166, 43, 88, 0.95)';
      ctx.lineWidth = Math.max(1, 1.3 * scale);
      ctx.setLineDash([6 * scale, 4 * scale]);
      ctx.stroke();
      ctx.restore();
    }

    if (showOutlines && !maskDrawHide && !polyPending.length) {
      const lib = window.DSA_MASKS;
      const activeId = showMask && state.activeMaskId != null ? Number(state.activeMaskId) : null;
      const visibleOutlines = activeId != null && maskOutlines.length === 1 && Number(maskOutlines[0].id) === activeId
        ? []
        : maskOutlines;
      visibleOutlines.forEach((outline, index) => {
        if (activeId != null && Number(outline.id) === activeId) return;
        const parts = lib ? lib.partsOf(outline) : [outline];
        ctx.save();
        ctx.strokeStyle = 'rgba(166, 43, 88, 0.9)';
        ctx.lineWidth = Math.max(1, 2 * scale);
        ctx.setLineDash([7 * scale, 5 * scale]);
        ctx.beginPath();
        for (const part of parts) maskPath(ctx, part, width, height, false);
        ctx.stroke();
        ctx.restore();
        const box = lib ? lib.boundingBox(parts) : outline;
        const bx = clamp(box.x, 0, 1) * width;
        const by = clamp(box.y, 0, 1) * height;
        const radius = Math.max(7, 10 * scale);
        ctx.save();
        ctx.fillStyle = 'rgba(166, 43, 88, 0.95)';
        ctx.beginPath();
        ctx.arc(bx + radius, by + radius, radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#FFFFFF';
        ctx.font = `600 ${Math.max(9, 11 * scale)}px "Segoe UI", sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(index + 1), bx + radius, by + radius + 0.5 * scale);
        ctx.restore();
      });
    }
  }

  /* Подсветка маски без правки: наведение на карточку Pipeline или список «Маски». */
  function previewMask(mask) {
    const next = mask ? clampMask(mask) : null;
    const current = ghostMask ? JSON.stringify(ghostMask) : 'null';
    if ((next ? JSON.stringify(next) : 'null') === current) return;
    ghostMask = next;
    drawOverlay();
  }

  function overlayPoint(event) {
    const geom = overlayGeometry();
    if (!geom) return null;
    const rect = geom.overlay.getBoundingClientRect();
    return {
      x: clamp((event.clientX - rect.left) / Math.max(1, rect.width), 0, 1),
      y: clamp((event.clientY - rect.top) / Math.max(1, rect.height), 0, 1),
      cssX: event.clientX - rect.left,
      cssY: event.clientY - rect.top,
      rect,
      scale: geom.scale
    };
  }

  function startMaskGesture(host, point, kind) {
    const mask = Object.assign({}, host.mask);
    if (kind === 'mask-lasso') {
      overlayDrag = {
        kind,
        startX: point.x,
        startY: point.y,
        startCssX: point.cssX,
        startCssY: point.cssY,
        moved: false,
        points: [[point.x, point.y]],
        mask
      };
    } else {
      overlayDrag = {
        kind,
        startX: point.x,
        startY: point.y,
        startCssX: point.cssX,
        startCssY: point.cssY,
        moved: false,
        mask
      };
    }
    maskLassoArmed = false;
  }

  function overlayDown(event) {
    const host = maskHost();
    const step = APP.currentStep();
    if (!host) return;
    if (event.button != null && event.button !== 0) return;
    const point = overlayPoint(event);
    if (!point) return;
    if (host.mask && maskEditUid === host.uid && isGroupMask(host.mask)) {
      if (host.uid === 'global' && host.mask.parts && host.mask.parts.length) {
        const parts = host.mask.parts;
        let idx = clamp(globalActivePart, 0, parts.length - 1);
        let hit = maskHit(parts[idx], point);
        if (!hit) {
          for (let i = parts.length - 1; i >= 0; i -= 1) {
            if (i === idx) continue;
            const otherHit = maskHit(parts[i], point);
            if (otherHit) {
              idx = i;
              globalActivePart = i;
              hit = otherHit;
              renderGlobalMask();
              drawOverlay();
              break;
            }
          }
        }
        if (hit) {
          const pHost = globalPartHost(host, idx);
          let partMask = Object.assign({}, pHost.mask);
          let index = hit.index;
          if (hit.kind === 'mask-edge') {
            const points = maskPoints(partMask);
            const sp = points[hit.index];
            const ep = points[(hit.index + 1) % points.length];
            points.splice(hit.index + 1, 0, [sp[0] + (ep[0] - sp[0]) * hit.t, sp[1] + (ep[1] - sp[1]) * hit.t]);
            partMask = clampMask(Object.assign({}, partMask, { points }));
            pHost.mask = partMask;
            index = hit.index + 1;
            APP.scheduleRender('auto');
          }
          overlayDrag = Object.assign({
            host: pHost,
            startX: point.x,
            startY: point.y,
            startCssX: point.cssX,
            startCssY: point.cssY,
            moved: false,
            mask: partMask
          }, hit.kind === 'mask-edge' ? { kind: 'mask-vertex', index } : hit);
          try { event.currentTarget.setPointerCapture(event.pointerId); } catch (error) { /* synthetic */ }
          event.preventDefault();
          return;
        }
      }
      // Союз двигаем целиком.
      overlayDrag = {
        kind: 'group-move',
        startX: point.x,
        startY: point.y,
        startCssX: point.cssX,
        startCssY: point.cssY,
        mask: clampMask(host.mask),
        moved: false
      };
      event.preventDefault();
      return;
    }
    if (host.mask && maskEditUid === host.uid && !isGroupMask(host.mask)) {
      if (polyPending.length) {
        const first = polyPending[0];
        const dx = (first[0] - point.x) * point.rect.width;
        const dy = (first[1] - point.y) * point.rect.height;
        if (polyPending.length >= 3 && Math.hypot(dx, dy) <= 14) {
          finishPolygon();
        } else {
          polyPending.push([point.x, point.y]);
          drawOverlay();
        }
        event.preventDefault();
        return;
      }
      if (maskLassoArmed || (state.page === 'mask' && state.maskEditMode && state.maskEditMode !== 'select')) {
        const drawKind = (state.maskEditMode === 'poly' || host.mask.shape === 'poly') ? 'mask-lasso' : 'mask-draw';
        startMaskGesture(host, point, drawKind);
      } else {
        const hit = maskHit(host.mask, point);
        if (hit) {
          let mask = Object.assign({}, host.mask);
          let index = hit.index;
          if (hit.kind === 'mask-edge') {
            const points = maskPoints(host.mask);
            const startPoint = points[hit.index];
            const endPoint = points[(hit.index + 1) % points.length];
            const inserted = [
              startPoint[0] + (endPoint[0] - startPoint[0]) * hit.t,
              startPoint[1] + (endPoint[1] - startPoint[1]) * hit.t
            ];
            points.splice(hit.index + 1, 0, inserted);
            mask = clampMask(Object.assign({}, host.mask, { points }));
            host.mask = mask;
            index = hit.index + 1;
            APP.scheduleRender('auto');
          }
          overlayDrag = Object.assign({
            startX: point.x,
            startY: point.y,
            startCssX: point.cssX,
            startCssY: point.cssY,
            moved: false,
            mask
          }, hit.kind === 'mask-edge' ? { kind: 'mask-vertex', index } : hit);
        } else {
          startMaskGesture(host, point, host.mask.shape === 'poly' ? 'mask-lasso' : 'mask-draw');
        }
      }
    } else if (state.page !== 'mask' && step && step.effect === 'distort.wave') {
      overlayDrag = {
        kind: 'wave',
        axis: step.params.axis === 'horizontal' ? 'horizontal' : 'vertical'
      };
    } else {
      return;
    }
    try { event.currentTarget.setPointerCapture(event.pointerId); } catch (error) { /* synthetic */ }
    event.preventDefault();
  }

  function resizeMaskBox(start, handle, point, shift, alt) {
    const image = imageSize();
    const x0 = start.x;
    const y0 = start.y;
    const x1 = start.x + start.w;
    const y1 = start.y + start.h;
    const cx = (x0 + x1) / 2;
    const cy = (y0 + y1) / 2;
    const nx = clamp(point.x, 0, 1);
    const ny = clamp(point.y, 0, 1);
    let left = x0;
    let right = x1;
    let top = y0;
    let bottom = y1;
    if (handle.indexOf('w') >= 0) {
      left = nx;
      if (alt) right = 2 * cx - nx;
    }
    if (handle.indexOf('e') >= 0) {
      right = nx;
      if (alt) left = 2 * cx - nx;
    }
    if (handle.indexOf('n') >= 0) {
      top = ny;
      if (alt) bottom = 2 * cy - ny;
    }
    if (handle.indexOf('s') >= 0) {
      bottom = ny;
      if (alt) top = 2 * cy - ny;
    }
    if (shift && handle.length === 2) {
      let aspect = (start.w * image.width) / Math.max(1, start.h * image.height);
      if (!(aspect > 0)) aspect = 1;
      let pixelW = Math.abs(right - left) * image.width;
      let pixelH = Math.abs(bottom - top) * image.height;
      if (pixelW >= pixelH * aspect) pixelH = pixelW / aspect;
      else pixelW = pixelH * aspect;
      const signX = right >= left ? 1 : -1;
      const signY = bottom >= top ? 1 : -1;
      if (handle.indexOf('w') >= 0) left = right - (signX * pixelW) / image.width;
      else right = left + (signX * pixelW) / image.width;
      if (handle.indexOf('n') >= 0) top = bottom - (signY * pixelH) / image.height;
      else bottom = top + (signY * pixelH) / image.height;
    }
    left = clamp(left, 0, 1 - 0.002);
    top = clamp(top, 0, 1 - 0.002);
    right = clamp(right, left + 0.002, 1);
    bottom = clamp(bottom, top + 0.002, 1);
    return { x: left, y: top, w: right - left, h: bottom - top };
  }

  function simplifyPolygon(points, rect) {
    if (points.length <= 3) return points.map((point) => point.slice());
    const sx = Math.max(1, rect.width);
    const sy = Math.max(1, rect.height);
    const distance = (point, start, end) => {
      const px = point[0] * sx;
      const py = point[1] * sy;
      const ax = start[0] * sx;
      const ay = start[1] * sy;
      const bx = end[0] * sx;
      const by = end[1] * sy;
      const dx = bx - ax;
      const dy = by - ay;
      if (!dx && !dy) return Math.hypot(px - ax, py - ay);
      const t = clamp(((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy), 0, 1);
      return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
    };
    const rdp = (seq, epsilon) => {
      if (seq.length < 3) return seq.slice();
      let worst = 0;
      let index = 0;
      for (let i = 1; i < seq.length - 1; i += 1) {
        const value = distance(seq[i], seq[0], seq[seq.length - 1]);
        if (value > worst) {
          worst = value;
          index = i;
        }
      }
      if (worst > epsilon) {
        const left = rdp(seq.slice(0, index + 1), epsilon);
        const right = rdp(seq.slice(index), epsilon);
        return left.slice(0, -1).concat(right);
      }
      return [seq[0], seq[seq.length - 1]];
    };
    const simplified = rdp(points, 0.5);
    return simplified.length >= 3 ? simplified : points.map((point) => point.slice());
  }

  function finishPolygon() {
    const host = maskHost();
    if (!host || !host.mask) {
      polyPending = [];
      drawOverlay();
      return;
    }
    if (polyPending.length >= 3) {
      const geom = overlayGeometry();
      const rect = geom && geom.overlay.getBoundingClientRect();
      const points = simplifyPolygon(polyPending, rect || { width: 1, height: 1 });
      host.mask = clampMask(Object.assign({}, host.mask, { shape: 'poly', points }));
      maskLassoArmed = false;
      maskDrawHide = false;
      APP.pushHistory();
      APP.scheduleRender('commit');
      afterMaskEdit();
    }
    polyPending = [];
    drawOverlay();
  }

  function nudgeMask(dxPx, dyPx) {
    const host = maskHost();
    if (!host || !host.mask || maskEditUid !== host.uid) return false;
    const image = imageSize();
    host.mask = translateMask(host.mask, dxPx / image.width, dyPx / image.height);
    APP.pushHistory();
    APP.scheduleRender('commit');
    drawOverlay();
    return true;
  }

  /* Сдвиг маски: одиночная едет рамкой, объединённая — всеми частями сразу. */
  function translateMask(mask, dx, dy) {
    if (isGroupMask(mask)) {
      const box = window.DSA_MASKS.boundingBox(mask.parts);
      const shiftX = clamp(dx, -box.x, 1 - (box.x + box.w));
      const shiftY = clamp(dy, -box.y, 1 - (box.y + box.h));
      const parts = mask.parts.map((part) => Object.assign({}, part, {
        x: Number(part.x) + shiftX,
        y: Number(part.y) + shiftY
      }));
      return Object.assign({}, mask, {
        parts,
        x: box.x + shiftX,
        y: box.y + shiftY,
        w: box.w,
        h: box.h
      });
    }
    return maskWithBox(mask, {
      x: clamp(mask.x + dx, 0, 1 - mask.w),
      y: clamp(mask.y + dy, 0, 1 - mask.h),
      w: mask.w,
      h: mask.h
    });
  }

  function overlayMove(event) {
    const host = (overlayDrag && overlayDrag.host) || maskHost();
    const step = APP.currentStep();
    if (!host) return;
    const point = overlayPoint(event);
    if (!point) return;
    if (!overlayDrag) {
      if (host.uid === 'global' && host.mask && maskEditUid === host.uid && isGroupMask(host.mask)) {
        const activePart = host.mask.parts[clamp(globalActivePart, 0, host.mask.parts.length - 1)];
        const hit = activePart ? maskHit(activePart, point) : null;
        let cursor = 'move';
        if (hit && hit.kind === 'mask-handle') cursor = MASK_CURSORS[hit.handle] || 'default';
        else if (hit && (hit.kind === 'mask-vertex' || hit.kind === 'mask-edge')) cursor = 'crosshair';
        $('#overlay').style.cursor = cursor;
        return;
      }
      if (host.mask && maskEditUid === host.uid && isGroupMask(host.mask)) {
        $('#overlay').style.cursor = 'move';
        return;
      }
      if (host.mask && maskEditUid === host.uid && !isGroupMask(host.mask)) {
        if (polyPending.length) {
          $('#overlay').style.cursor = 'crosshair';
          return;
        }
        const hit = maskHit(host.mask, point);
        let cursor = 'crosshair';
        if (hit && hit.kind === 'mask-handle') cursor = MASK_CURSORS[hit.handle] || 'default';
        else if (hit && hit.kind === 'mask-vertex') cursor = 'crosshair';
        else if (hit && hit.kind === 'mask-edge') cursor = 'crosshair';
        else if (hit) cursor = 'move';
        $('#overlay').style.cursor = cursor;
      }
      return;
    }
    if (overlayDrag.kind === 'group-move') {
      const moved = Math.hypot(point.cssX - overlayDrag.startCssX, point.cssY - overlayDrag.startCssY);
      if (moved > 2) overlayDrag.moved = true;
      host.mask = translateMask(overlayDrag.mask, point.x - overlayDrag.startX, point.y - overlayDrag.startY);
      APP.scheduleRender('auto');
      $('#overlay').style.cursor = 'grabbing';
      drawOverlay();
      return;
    }
    if (overlayDrag.kind === 'wave') {
      if (!step) return;
      step.params.position = clamp(overlayDrag.axis === 'vertical' ? point.x : point.y, 0, 1);
      APP.scheduleRender('auto');
      drawOverlay();
      return;
    }
    if (overlayDrag.kind === 'mask-lasso') {
      const moved = Math.hypot(point.cssX - overlayDrag.startCssX, point.cssY - overlayDrag.startCssY);
      if (moved > 3) overlayDrag.moved = true;
      if (overlayDrag.moved) {
        const last = overlayDrag.points[overlayDrag.points.length - 1];
        const dx = (point.x - last[0]) * point.rect.width;
        const dy = (point.y - last[1]) * point.rect.height;
        if (Math.hypot(dx, dy) >= 2) overlayDrag.points.push([point.x, point.y]);
        $('#overlay').style.cursor = 'crosshair';
        drawOverlay();
      }
      return;
    }
    const start = overlayDrag.mask;
    if (overlayDrag.kind === 'mask-draw') {
      const image = imageSize();
      let dx = point.x - overlayDrag.startX;
      let dy = point.y - overlayDrag.startY;
      if (event.shiftKey) {
        const side = Math.max(Math.abs(dx) * image.width, Math.abs(dy) * image.height);
        dx = Math.sign(dx || 1) * (side / image.width);
        dy = Math.sign(dy || 1) * (side / image.height);
      }
      let x0;
      let x1;
      let y0;
      let y1;
      if (event.altKey) {
        x0 = overlayDrag.startX - Math.abs(dx);
        x1 = overlayDrag.startX + Math.abs(dx);
        y0 = overlayDrag.startY - Math.abs(dy);
        y1 = overlayDrag.startY + Math.abs(dy);
      } else {
        x0 = Math.min(overlayDrag.startX, overlayDrag.startX + dx);
        x1 = Math.max(overlayDrag.startX, overlayDrag.startX + dx);
        y0 = Math.min(overlayDrag.startY, overlayDrag.startY + dy);
        y1 = Math.max(overlayDrag.startY, overlayDrag.startY + dy);
      }
      host.mask = clampMask(Object.assign({}, start, {
        x: clamp(x0, 0, 0.999),
        y: clamp(y0, 0, 0.999),
        w: Math.max(0.002, x1 - x0),
        h: Math.max(0.002, y1 - y0)
      }));
    } else if (overlayDrag.kind === 'mask-move') {
      const dx = point.x - overlayDrag.startX;
      const dy = point.y - overlayDrag.startY;
      const box = {
        x: clamp(start.x + dx, 0, 1 - start.w),
        y: clamp(start.y + dy, 0, 1 - start.h),
        w: start.w,
        h: start.h
      };
      host.mask = maskWithBox(start, box);
    } else if (overlayDrag.kind === 'mask-handle') {
      const box = resizeMaskBox(start, overlayDrag.handle, point, event.shiftKey, event.altKey);
      host.mask = maskWithBox(start, box);
    } else if (overlayDrag.kind === 'mask-vertex') {
      const points = maskPoints(start);
      const index = clamp(overlayDrag.index, 0, points.length - 1);
      points[index] = [clamp(point.x, 0, 1), clamp(point.y, 0, 1)];
      host.mask = clampMask(Object.assign({}, start, { shape: 'poly', points }));
    }
    if (event.shiftKey || event.altKey) {
      $('#overlay').setAttribute('data-modifiers', '1');
    }
    APP.scheduleRender('auto');
    drawOverlay();
  }

  function overlayUp() {
    if (!overlayDrag) return;
    const drag = overlayDrag;
    const host = (drag && drag.host) || maskHost();
    overlayDrag = null;
    if (drag.kind === 'mask-lasso') {
      if (drag.moved && drag.points.length >= 3) {
        const rect = drag.startCssX != null
          ? { width: $('#overlay').getBoundingClientRect().width, height: $('#overlay').getBoundingClientRect().height }
          : { width: 1, height: 1 };
        const points = simplifyPolygon(drag.points, rect);
        if (host && host.mask) {
          host.mask = clampMask(Object.assign({}, host.mask, { shape: 'poly', points }));
          maskLassoArmed = false;
          maskDrawHide = false;
          if (state.maskEditMode === 'poly') state.maskEditMode = 'select';
          APP.pushHistory();
          APP.scheduleRender('commit');
          afterMaskEdit();
        }
      } else {
        polyPending = [[drag.startX, drag.startY]];
        maskDrawHide = false;
      }
      refreshMaskSelect();
      drawOverlay();
      return;
    }
    maskDrawHide = false;
    APP.pushHistory();
    APP.scheduleRender('commit');
    afterMaskEdit();
    refreshMaskSelect();
    drawOverlay();
  }

  function maskKeydown(event) {
    const host = maskHost();
    if (!host || !host.mask || maskEditUid !== host.uid) return;
    const tag = (event.target && event.target.tagName ? event.target.tagName : '').toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
    if (event.key === 'Enter') {
      if (polyPending.length) {
        event.preventDefault();
        finishPolygon();
      }
      return;
    }
    if (event.key === 'Escape') {
      if (polyPending.length || maskLassoArmed || maskDrawHide ||
          (overlayDrag && overlayDrag.kind === 'mask-lasso')) {
        polyPending = [];
        maskLassoArmed = false;
        maskDrawHide = false;
        overlayDrag = null;
        drawOverlay();
        event.preventDefault();
      }
      return;
    }
    const steps = {
      ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1]
    };
    const delta = steps[event.key];
    if (delta) {
      const amount = event.shiftKey ? 10 : 1;
      if (nudgeMask(delta[0] * amount, delta[1] * amount)) event.preventDefault();
    }
  }


  /* ------------------------------------------------------------- экспорт */
  /* «мс» / «ms» по языку интерфейса: строка собирается из частей и
   * словарём по целой строке не переводится. */
  function msUnit() {
    return window.DS_I18N && window.DS_I18N.language === 'en' ? 'ms' : 'мс';
  }

  function formatBytes(bytes) {
    if (!Number.isFinite(bytes) || bytes <= 0) return '—';
    if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} МБ`;
    if (bytes >= 1024) return `${Math.round(bytes / 1024)} КБ`;
    return `${bytes} Б`;
  }

  function extensionFor(format) {
    if (format === 'jpeg') return 'jpg';
    if (format === 'tiff') return 'tif';
    return format;
  }

  function mimeFor(format) {
    if (format === 'pdf') return 'application/pdf';
    if (format === 'jpeg') return 'image/jpeg';
    if (format === 'tiff') return 'image/tiff';
    if (format === 'bmp') return 'image/bmp';
    if (format === 'webp') return 'image/webp';
    return 'image/png';
  }

  function sourceMime(bytes, name) {
    const kind = codec && codec.sniff ? codec.sniff(bytes) : null;
    if (kind) return kind === 'jpeg' ? 'image/jpeg' : `image/${kind}`;
    const ext = String(name || '').split('.').pop().toLowerCase();
    return ext === 'jpg' ? 'image/jpeg' : `image/${ext}`;
  }

  function downloadBytes(bytes, filename, mime) {
    const part = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    const blob = new Blob([part], { type: mime || 'application/octet-stream' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 5000);
    return blob;
  }

  function baseName() {
    return String(state.projectName || state.sourceName || 'image')
      .replace(/\.[^.]+$/, '')
      .replace(/[^\w\- ]+/g, '-')
      .replace(/[\s-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || 'image';
  }

  function currentTargetSize() {
    const widthInput = Number($('#exportWidth').value) || state.sourceWidth;
    const heightInput = Number($('#exportHeight').value) || state.sourceHeight;
    return {
      width: clamp(Math.round(widthInput), 1, 20000),
      height: clamp(Math.round(heightInput), 1, 20000)
    };
  }

  function readExportSettings() {
    const format = $('#exportFormat').value;
    const size = currentTargetSize();
    return {
      format,
      depth: Number($('#exportDepth').value) || 8,
      quality: Number($('#exportQuality').value) || 92,
      alpha: $('#exportAlpha').value,
      background: $('#exportBackground').value,
      dpi: clamp(Number($('#exportDpi').value) || 72, 1, 2400),
      dpiSource: $('#exportDpiSource').checked,
      icc: $('#exportIcc').checked,
      exif: $('#exportExif').checked,
      keepAspect: $('#exportKeepAspect').checked,
      channels: $('#exportChannels') ? $('#exportChannels').value : 'none',
      black: $('#exportBlack') ? $('#exportBlack').value : 'ucr',
      width: size.width,
      height: size.height,
      sourceWidth: state.sourceWidth || 0,
      sourceHeight: state.sourceHeight || 0,
      vector: format === 'svg'
        ? {
          mode: $('#exportSvgMode').value,
          maxColors: clamp(Number($('#exportSvgColors').value) || 16, 2, 256),
          simplify: clamp(Number($('#exportSvgSimplify').value) || 0, 0, 20),
          minRegion: clamp(Math.round(Number($('#exportSvgMinRegion').value) || 0), 0, 64)
        }
        : null
    };
  }

  /* Показ полей и оценка строятся на матрице возможностей формата: скрытый
   * параметр не только прячется, но и сбрасывается, иначе он продолжает
   * действовать (каналы CMYK раньше отменяли выбранный SVG). */
  function updateExportFields() {
    const planModule = window.DSA_EXPORT_PLAN;
    const raw = readExportSettings();
    const plan = planModule ? planModule.resolve(raw, state.sourceDpi) : null;
    const format = raw.format;
    const caps = plan ? plan.caps : {
      depth: [8, 16], alpha: true, icc: true, exif: true, dpi: true, quality: false, channels: true
    };
    const channelsField = $('#channelsField');
    const channelsHint = $('#channelsHint');
    const blackField = $('#blackField');
    if (channelsField) {
      channelsField.hidden = !caps.channels;
      if (!caps.channels && $('#exportChannels') && $('#exportChannels').value !== 'none') {
        $('#exportChannels').value = 'none';
        raw.channels = 'none';
      }
    }
    const channels = raw.channels;
    if (channelsHint) channelsHint.hidden = !caps.channels || channels === 'none';
    if (blackField) blackField.hidden = !caps.channels || channels !== 'cmyk';

    const supportsDepth = caps.depth.length > 1;
    const quality = Boolean(caps.quality);
    const supportsAlpha = Boolean(caps.alpha);
    const vector = format === 'svg';
    const vectorBox = $('#vectorFields');
    const vectorBox2 = $('#vectorFields2');
    if (vectorBox) vectorBox.hidden = !vector;
    if (vectorBox2) vectorBox2.hidden = !vector;
    $('#qualityField').hidden = !quality;
    $('#depthField').hidden = !supportsDepth;
    if (!supportsDepth) $('#exportDepth').value = '8';
    $('#alphaField').hidden = !supportsAlpha;
    if (!supportsAlpha) $('#exportAlpha').value = 'background';
    $('#backgroundField').hidden = plan ? plan.alpha : (raw.alpha === 'keep' && supportsAlpha);
    const dpiCapable = Boolean(caps.dpi);
    if ($('#dpiField')) $('#dpiField').hidden = !dpiCapable;
    if ($('#dpiSourceField')) $('#dpiSourceField').hidden = !dpiCapable;
    $('#exportDpi').disabled = !dpiCapable;
    $('#exportDpiSource').disabled = !dpiCapable;
    const iccLabel = $('#exportIcc').closest('.check');
    const exifLabel = $('#exportExif').closest('.check');
    if (iccLabel) iccLabel.hidden = !caps.icc;
    if (exifLabel) exifLabel.hidden = !caps.exif;

    const resolved = plan || {
      width: raw.width, height: raw.height, pixels: raw.width * raw.height,
      dpi: raw.dpi, format, separations: false, vector: raw.vector
    };
    $('#exportInfo').textContent = `${resolved.width}×${resolved.height} · ${formatPixels(resolved.width * resolved.height)}`;
    if ($('#exportPhysical')) {
      $('#exportPhysical').textContent = format === 'svg' && !plan
        ? '—'
        : (planModule ? planModule.physicalText(resolved.width, resolved.height, resolved.dpi) : '—');
    }
    let estimate = null;
    if (planModule && !resolved.separations) {
      estimate = planModule.estimateBytes(resolved);
    } else if (!planModule && codec && codec.estimateBytes) {
      try {
        estimate = codec.estimateBytes({
          format, width: resolved.width, height: resolved.height, bitDepth: raw.depth,
          alpha: raw.alpha === 'keep' && supportsAlpha, quality: raw.quality
        });
      } catch (error) {
        estimate = null;
      }
    }
    const plateCount = raw.channels === 'cmyk' ? 4 : 3;
    $('#exportEstimate').textContent = vector
      ? (planModule && planModule.svgPreflight(resolved) ? 'после подтверждения' : 'считается после экспорта')
      : resolved.separations
        ? `${plateCount} формы PNG + отчёт — считается после экспорта`
        : (estimate ? `≈ ${formatBytes(estimate)}` : '—');
    $('#exportNote').textContent = planModule && plan ? planModule.note(plan) : 'Экспорт пересчитывает изображение в полном разрешении.';
    const warn = $('#exportWarn');
    if (warn) {
      const list = planModule && plan
        ? planModule.warnings(plan, { width: state.sourceWidth, height: state.sourceHeight })
        : [];
      if (list.length) {
        warn.hidden = false;
        warn.textContent = list.map((item) => item.text).join(' ');
        warn.classList.toggle('is-error', list.some((item) => item.level === 'error'));
      } else {
        warn.hidden = true;
        warn.textContent = '';
        warn.classList.remove('is-error');
      }
    }
    $('#exportQualityValue').textContent = String(Number($('#exportQuality').value) || 92);
    currentExportSettings = raw;
  }

  /* Быстрые сценарии экспорта: пресет выставляет те же поля, которые читает
   * существующий движок. Никаких отдельных «демо»-настроек — только значения. */
  const EXPORT_PRESETS = {
    web: { format: 'png', depth: '8', quality: 92, alpha: 'background', background: '#ffffff', dpi: '72', dpiSource: false, icc: true, exif: false },
    social: { format: 'jpeg', quality: 88, alpha: 'background', background: '#ffffff', dpi: '72', dpiSource: false, icc: true, exif: false },
    print: { format: 'tiff', depth: '16', alpha: 'background', background: '#ffffff', dpi: '300', dpiSource: false, icc: true, exif: true },
    separations: { format: 'png', channels: 'cmyk', black: 'ucr', alpha: 'background', dpi: '300', dpiSource: false },
    alpha: { format: 'png', depth: '8', alpha: 'keep', dpiSource: true, icc: true, exif: false },
    vector: { format: 'svg', alpha: 'keep', dpiSource: true }
  };

  function markExportPreset(name) {
    $$('#exportPresets [data-export-preset]').forEach((chip) => {
      chip.setAttribute('aria-pressed', String(chip.dataset.exportPreset === name));
    });
  }

  function applyExportPreset(name) {
    const preset = EXPORT_PRESETS[name];
    if (!preset) return;
    if (preset.format) $('#exportFormat').value = preset.format;
    if (preset.depth) $('#exportDepth').value = preset.depth;
    if (preset.quality != null) $('#exportQuality').value = String(preset.quality);
    if (preset.alpha) $('#exportAlpha').value = preset.alpha;
    if (preset.background) $('#exportBackground').value = preset.background;
    if (preset.dpi) $('#exportDpi').value = preset.dpi;
    if (preset.dpiSource != null) $('#exportDpiSource').checked = preset.dpiSource;
    if (preset.icc != null) $('#exportIcc').checked = preset.icc;
    if (preset.exif != null) $('#exportExif').checked = preset.exif;
    // channels — липкое поле: без явного сброса после «CMYK-формы» чип «Веб»
    // оставлял разделение каналов, и export-plan отдавал ZIP форм вместо PNG.
    const channelsSelect = $('#exportChannels');
    if (channelsSelect) channelsSelect.value = preset.channels || 'none';
    if (preset.black && $('#exportBlack')) $('#exportBlack').value = preset.black;
    if (preset.channels && $('#exportAdvanced')) $('#exportAdvanced').open = true;
    updateExportFields();
    markExportPreset(name);
  }

  // showModal() на уже открытом диалоге бросает InvalidStateError и обрывает
  // обработчик горячей клавиши, поэтому открываем только закрытый диалог.
  function openModal(dialog) {
    if (!dialog || typeof dialog.showModal !== 'function' || dialog.open) return false;
    // Диалог поверх диалога — тупик для пользователя: за «Меню» оставалась
    // вторая модальная подложка, и Esc закрывал не то окно. Меню закрываем, но
    // помним, откуда его открыли: иначе после закрытия вложенного диалога фокус
    // уходил в body и клавиатура начинала обход страницы с начала.
    const more = $('#moreDialog');
    let opener = null;
    if (more && more.open && more !== dialog) {
      const active = document.activeElement;
      opener = active && active.closest && active.closest('#tabbar')
        ? $('#moreTabBtn')
        : $('#moreBtn');
      more.close();
    }
    dialog.showModal();
    if (opener) {
      dialog.addEventListener('close', () => {
        if (opener && opener.offsetParent !== null) opener.focus({ preventScroll: true });
      }, { once: true });
    }
    return true;
  }

  function openExport() {
    if (!state.sourceCanvas) return;
    markExportPreset(null);
    $('#exportFormat').value = currentExportSettings.format || 'png';
    $('#exportDepth').value = String(currentExportSettings.depth || 8);
    $('#exportQuality').value = String(currentExportSettings.quality || 92);
    $('#exportAlpha').value = currentExportSettings.alpha || 'keep';
    $('#exportBackground').value = currentExportSettings.background || '#ffffff';
    $('#exportDpi').value = String(clamp(Math.round(state.sourceDpi || currentExportSettings.dpi || 72), 1, 2400));
    $('#exportDpiSource').checked = currentExportSettings.dpiSource !== false;
    $('#exportIcc').checked = currentExportSettings.icc !== false;
    $('#exportExif').checked = currentExportSettings.exif !== false;
    $('#exportKeepAspect').checked = currentExportSettings.keepAspect !== false;
    const channelsSelect = $('#exportChannels');
    if (channelsSelect) {
      channelsSelect.value = currentExportSettings.channels || 'none';
      channelsSelect.onchange = () => {
        currentExportSettings = Object.assign({}, currentExportSettings, readExportSettings());
        updateExportFields();
      };
    }
    const blackSelect = $('#exportBlack');
    if (blackSelect) blackSelect.value = currentExportSettings.black || 'ucr';
    // Размер прошлого экспорта сохраняется, пока не сменили изображение.
    const sameSource = currentExportSettings.sourceWidth === state.sourceWidth
      && currentExportSettings.sourceHeight === state.sourceHeight;
    $('#exportWidth').value = String(sameSource && currentExportSettings.width ? currentExportSettings.width : state.sourceWidth);
    $('#exportHeight').value = String(sameSource && currentExportSettings.height ? currentExportSettings.height : state.sourceHeight);
    if (currentExportSettings.vector) {
      const vector = currentExportSettings.vector;
      if (vector.mode) $('#exportSvgMode').value = vector.mode;
      if (vector.maxColors) $('#exportSvgColors').value = String(vector.maxColors);
      if (vector.simplify != null) $('#exportSvgSimplify').value = String(vector.simplify);
      if (vector.minRegion != null) $('#exportSvgMinRegion').value = String(vector.minRegion);
    }
    updateExportFields();
    const dialog = $('#exportDialog');
    openModal(dialog);
  }

  function compositeOver(data, width, height, color) {
    const rgb = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(color || '#ffffff');
    const r = rgb ? parseInt(rgb[1], 16) : 255;
    const g = rgb ? parseInt(rgb[2], 16) : 255;
    const b = rgb ? parseInt(rgb[3], 16) : 255;
    const out = new Uint8ClampedArray(width * height * 4);
    for (let i = 0; i < data.length; i += 4) {
      const a = data[i + 3] / 255;
      out[i] = data[i] * a + r * (1 - a);
      out[i + 1] = data[i + 1] * a + g * (1 - a);
      out[i + 2] = data[i + 2] * a + b * (1 - a);
      out[i + 3] = 255;
    }
    return out;
  }

  function prepareResult(result, settings) {
    const width = clamp(Math.round(settings.width), 1, 20000);
    const height = clamp(Math.round(settings.height), 1, 20000);
    let canvas = document.createElement('canvas');
    canvas.width = result.width;
    canvas.height = result.height;
    canvas.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(result.data), result.width, result.height), 0, 0);
    if (width !== result.width || height !== result.height) {
      const scaled = document.createElement('canvas');
      scaled.width = width;
      scaled.height = height;
      const ctx = scaled.getContext('2d');
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(canvas, 0, 0, width, height);
      canvas.width = 0;
      canvas.height = 0;
      canvas = scaled;
    }
    const context = canvas.getContext('2d', { willReadFrequently: true });
    let image = context.getImageData(0, 0, width, height);
    const format = settings.format;
    const keepAlpha = settings.alpha === true
      || (settings.alpha === 'keep'
        && (format === 'png' || format === 'webp' || format === 'svg' || (format === 'tiff' && settings.depth === 8)));
    if (!keepAlpha) {
      image = { width, height, data: compositeOver(image.data, width, height, settings.background) };
    }
    return { width, height, data: image.data, hasAlpha: keepAlpha };
  }

  function canvasFromResult(prepared) {
    const canvas = document.createElement('canvas');
    canvas.width = prepared.width;
    canvas.height = prepared.height;
    canvas.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(prepared.data), prepared.width, prepared.height), 0, 0);
    return canvas;
  }

  function jpegMetadata(bytes, options) {
    const segments = [];
    if (options.exif && codec && codec.exifOrientation1) {
      const exif = codec.exifOrientation1();
      segments.push(concatBytes([[0xFF, 0xE1], u16Big(exif.length + 8), ascii('Exif\u0000\u0000'), exif]));
    }
    if (options.icc && (options.icc instanceof Uint8Array || (codec && codec.srgbICC))) {
      const profile = options.icc instanceof Uint8Array ? options.icc : codec.srgbICC();
      const chunkSize = 65519;
      const count = Math.ceil(profile.length / chunkSize);
      for (let index = 0; index < count; index += 1) {
        const chunk = profile.subarray(index * chunkSize, Math.min(profile.length, (index + 1) * chunkSize));
        segments.push(concatBytes([[0xFF, 0xE2], u16Big(chunk.length + 16), ascii('ICC_PROFILE\u0000'), new Uint8Array([index + 1, count]), chunk]));
      }
    }
    if (options.dpi) {
      const density = clamp(Math.round(options.dpi), 1, 2400);
      segments.push(concatBytes([[0xFF, 0xE0], u16Big(16), ascii('JFIF\u0000'), new Uint8Array([1, 1, 1, density >> 8, density & 0xFF, density >> 8, density & 0xFF, 0, 0])]));
    }
    // Убираем старые APP0 (JFIF), Exif и ICC, чтобы не дублировать метаданные.
    const kept = [];
    let index = 2;
    while (index + 4 <= bytes.length) {
      if (bytes[index] !== 0xFF) break;
      const marker = bytes[index + 1];
      if (marker === 0xDA || marker === 0xD9) break;
      const length = (bytes[index + 2] << 8) | bytes[index + 3];
      const end = index + 2 + length;
      const body = bytes.subarray(index + 4, end);
      const isJfif = marker === 0xE0 && ascii('JFIF\u0000').every((value, i) => body[i] === value);
      const isExif = marker === 0xE1 && ascii('Exif\u0000\u0000').every((value, i) => body[i] === value);
      const isIcc = marker === 0xE2 && ascii('ICC_PROFILE\u0000').every((value, i) => body[i] === value);
      if (!isJfif && !isExif && !isIcc) kept.push(bytes.subarray(index, end));
      index = end;
    }
    return concatBytes([[0xFF, 0xD8], ...segments, ...kept, bytes.subarray(index)]);
  }

  function ascii(text) {
    const out = new Uint8Array(text.length);
    for (let i = 0; i < text.length; i += 1) out[i] = text.charCodeAt(i) & 0xFF;
    return out;
  }

  function u16Big(value) {
    return new Uint8Array([(value >> 8) & 0xFF, value & 0xFF]);
  }

  function concatBytes(parts) {
    let length = 0;
    parts.forEach((part) => { length += part.length; });
    const out = new Uint8Array(length);
    let offset = 0;
    parts.forEach((part) => {
      out.set(part, offset);
      offset += part.length;
    });
    return out;
  }

  function effectiveDpi(settings) {
    if (settings.dpiSource) return Number(state.sourceDpi) || Number(settings.dpi) || 72;
    return Number(settings.dpi) || 72;
  }

  /* PDF: одна страница, изображение XObject. Прозрачность подмешивается к
   * фону (в PDF нет альфы у такого изображения), сжатие — deflate из браузера. */
  async function encodePdf(prepared, settings) {
    const pdf = window.DSA_PDF;
    if (!pdf) throw new Error('модуль PDF не загружен');
    const flat = pdf.flattenToRgb(prepared, settings.background || '#ffffff');
    return pdf.buildPdf({
      width: flat.width,
      height: flat.height,
      dpi: effectiveDpi(settings),
      colorSpace: 'rgb',
      pixels: flat.pixels,
      deflate: async (pixels) => {
        if (typeof CompressionStream !== 'function') return null;
        try {
          const stream = new Blob([pixels]).stream().pipeThrough(new CompressionStream('deflate'));
          const packed = await new Response(stream).arrayBuffer();
          return new Uint8Array(packed);
        } catch (error) {
          return null;
        }
      }
    });
  }

  function encodePrepared(prepared, plan) {
    const { width, height, hasAlpha } = prepared;
    let data = prepared.data;
    const dpi = plan.dpi;
    const cState = state.color || {};
    const workSpace = cState.workingSpace === 'display-p3' ? 'display-p3' : 'srgb';
    const outSpace = cState.outputSpace === 'display-p3' ? 'display-p3' : 'srgb';
    if (workSpace !== outSpace && window.DSA_COLOR && typeof window.DSA_COLOR.convertRgbaBuffer === 'function') {
      data = window.DSA_COLOR.convertRgbaBuffer(data, workSpace, outSpace, { gamutMap: 'luma-preserve' });
    }
    const exportIcc = plan.icc
      ? (outSpace === 'display-p3' && codec && codec.displayP3ICC
        ? codec.displayP3ICC()
        : (codec && codec.srgbICC ? codec.srgbICC() : true))
      : false;
    if (plan.format === 'png') {
      return codec.encodePNG({
        width, height, data, alpha: hasAlpha, bitDepth: plan.depth,
        dpi,
        icc: exportIcc,
        exif: plan.exif
      }).then((bytes) => ({ bytes, mime: 'image/png', ext: 'png' }));
    }
    if (plan.format === 'tiff') {
      const bytes = codec.encodeTIFF({
        width, height, data, alpha: hasAlpha && plan.depth === 8, bitDepth: plan.depth,
        dpi, icc: exportIcc
      });
      return Promise.resolve({ bytes, mime: 'image/tiff', ext: 'tif' });
    }
    if (plan.format === 'bmp') {
      const bytes = codec.encodeBMP({ width, height, data, dpi });
      return Promise.resolve({ bytes, mime: 'image/bmp', ext: 'bmp' });
    }
    if (plan.format === 'pdf') {
      return encodePdf(Object.assign({}, prepared, { data }), plan).then((bytes) => ({ bytes, mime: 'application/pdf', ext: 'pdf' }));
    }
    const canvas = canvasFromResult(Object.assign({}, prepared, { data }));
    const mime = mimeFor(plan.format);
    return new Promise((resolve, reject) => {
      canvas.toBlob((blob) => {
        canvas.width = 0;
        canvas.height = 0;
        if (!blob) {
          reject(new Error('Браузер не смог собрать файл'));
          return;
        }
        blob.arrayBuffer().then((buffer) => {
          let bytes = new Uint8Array(buffer);
          if (plan.format === 'jpeg') {
            bytes = jpegMetadata(bytes, {
              dpi,
              icc: exportIcc,
              exif: plan.exif
            });
          }
          resolve({ bytes, mime, ext: extensionFor(plan.format) });
        }).catch(reject);
      }, mime, clamp(plan.quality / 100, 0.3, 1));
    });
  }

  /* Вектор: результат рендера уходит в `DSA_VECTOR`, файл — текстовый SVG. */
  function encodeVector(prepared, plan) {
    if (!window.DSA_VECTOR) throw new Error('Модуль векторного экспорта не загружен');
    const vector = plan.vector || {};
    const transparent = plan.alpha;
    const svg = window.DSA_VECTOR.imageToSvg(prepared, {
      mode: vector.mode || 'region',
      maxColors: vector.maxColors || 16,
      simplify: vector.simplify || 0,
      minRegion: vector.minRegion || 4,
      tolerance: vector.tolerance || 1,
      background: transparent ? null : String(plan.background || '#ffffff').toLowerCase(),
      dpi: plan.dpi || 72,
      scale: 1
    });
    const text = svg.svg;
    const bytes = new TextEncoder().encode(text);
    state.vectorInfo = { paths: svg.paths, elements: svg.elements, colors: svg.colors, methods: svg.methods };
    return { bytes, ext: 'svg', mime: 'image/svg+xml' };
  }

  /* Разделение на формы: каждая пластина — серый PNG, плюс отчёт о покрытии
   * краски и TAC. Формат всегда PNG: печатные формы не сжимают «с потерями». */
  async function exportSeparations(result, plan) {
    const separations = window.DSA_SEPARATIONS;
    if (!separations) throw new Error('модуль разделения каналов не загружен');
    const prepared = prepareResult(result, plan);
    const separated = separations.separate(prepared, plan.channels, { black: plan.black });
    const base = baseName();
    const entries = [];
    for (let index = 0; index < separated.plates.length; index += 1) {
      const plate = separated.plates[index];
      const png = await codec.encodePNG({
        width: plate.width,
        height: plate.height,
        data: plate.data,
        alpha: false,
        bitDepth: 8,
        dpi: plan.dpi,
        icc: false,
        exif: false
      });
      entries.push({
        name: `${base}-${separated.names[index]}.png`,
        data: png,
        compress: false
      });
    }
    entries.push({
      name: `${base}-report.txt`,
      data: new TextEncoder().encode(separations.reportText(separated, { name: `${base}.png`, dpi: plan.dpi })),
      compress: true
    });
    const zipBytes = await ZIP.write(entries);
    downloadBytes(zipBytes, `${base}-${plan.channels}.zip`, 'application/zip');
    return { count: entries.length, bytes: zipBytes.length, coverage: separations.coverage(separated) };
  }

  async function runExport() {
    if (exportBusy || !state.sourceCanvas) return;
    const planModule = window.DSA_EXPORT_PLAN;
    const raw = readExportSettings();
    const plan = planModule
      ? planModule.resolve(raw, state.sourceDpi)
      : Object.assign({}, raw, { pixels: raw.width * raw.height, caps: { alpha: true } });
    const blocked = planModule ? planModule.blockingWarning(plan, { width: state.sourceWidth, height: state.sourceHeight }) : null;
    if (blocked) {
      announce(blocked.text, true);
      return;
    }
    if (plan.format === 'svg' && planModule) {
      const preflight = planModule.svgPreflight(plan);
      if (preflight && preflight.level === 'warn') {
        const proceed = typeof window.confirm === 'function'
          ? window.confirm(`${T(preflight.text)}\n\n${T('Продолжить экспорт SVG?')}`)
          : true;
        if (!proceed) return;
      }
    }
    exportBusy = true;
    state.exporting = true;
    // Кнопка сообщает о работе: повторный клик игнорировался молча, и
    // пользователь не понимал, идёт экспорт или клик потерялся.
    const confirmButton = $('#exportConfirm');
    if (confirmButton) {
      confirmButton.setAttribute('aria-busy', 'true');
      confirmButton.disabled = true;
      confirmButton.dataset.label = confirmButton.textContent;
      confirmButton.textContent = 'Экспорт…';
    }
    APP.setBusy(true, plan.format === 'svg' ? 'Векторизация…' : 'Экспорт…');
    setStatus(plan.format === 'svg' ? 'SVG: построение контуров в полном разрешении…' : 'Экспорт в полном разрешении…');
    APP.updateActions();
    try {
      const result = await APP.renderFullResult();
      if (plan.separations) {
        const plates = await exportSeparations(result, plan);
        currentExportSettings = raw;
        state.exportSettings = raw;
        store.writeJson('export.settings', raw);
        const coverage = plates.coverage
          .map((item) => `${item.name} ${(item.coverage * 100).toFixed(1)} %`)
          .join(', ');
        announce(`Формы ${plan.channels.toUpperCase()}: ${plates.count} файлов · ${formatBytes(plates.bytes)} · ${coverage}`);
        setStatus(`Экспорт форм · ${plan.channels.toUpperCase()} · ${plates.count} файлов`);
        const dialog = $('#exportDialog');
        if (dialog && dialog.open) dialog.close();
        return;
      }
      let encoded;
      if (plan.format === 'svg') {
        // Даём браузеру отрисовать бейдж «Векторизация…» до синхронного расчёта.
        await new Promise((resolve) => setTimeout(resolve, 0));
        encoded = encodeVector(prepareResult(result, plan), plan);
      } else {
        encoded = await encodePrepared(prepareResult(result, plan), plan);
      }
      const filename = `${baseName()}-${plan.width}x${plan.height}.${encoded.ext}`;
      downloadBytes(encoded.bytes, filename, encoded.mime);
      currentExportSettings = raw;
      state.exportSettings = raw;
      store.writeJson('export.settings', raw);
      const info = state.vectorInfo;
      const vectorNote = plan.format === 'svg' && info
        ? ` · ${info.paths} путей, ${info.colors} цветов`
        : '';
      announce(`Экспорт: ${plan.width}×${plan.height}, ${formatBytes(encoded.bytes.length)}${vectorNote}`);
      setStatus(`Экспорт готов · ${filename} · ${formatBytes(encoded.bytes.length)}`);
      const dialog = $('#exportDialog');
      if (dialog && dialog.open) dialog.close();
    } catch (error) {
      announce(`Экспорт не удался: ${error.message}`, true);
      setStatus('Ошибка экспорта.');
    } finally {
      exportBusy = false;
      state.exporting = false;
      if (confirmButton) {
        confirmButton.removeAttribute('aria-busy');
        confirmButton.disabled = false;
        if (confirmButton.dataset.label) confirmButton.textContent = confirmButton.dataset.label;
      }
      APP.setBusy(false);
      APP.updateActions();
    }
  }

  /* ------------------------------------------------------------- проекты */
  function nowIso() {
    return new Date().toISOString().slice(0, 19);
  }

  function safeName(value) {
    return String(value || 'project').replace(/[<>:"/\\|?*\u0000-\u001f]/g, '-').replace(/\s+/g, ' ').trim().slice(0, 80) || 'project';
  }

  async function thumbnailBytes() {
    if (!state.result) return null;
    const scale = Math.min(1, 320 / Math.max(state.result.width, state.result.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(state.result.width * scale));
    canvas.height = Math.max(1, Math.round(state.result.height * scale));
    const context = canvas.getContext('2d');
    let bitmap = null;
    try {
      if ('createImageBitmap' in window) {
        // Кадр меньше в 5–30 раз: полноразмерный canvas на 50 Мп ради плитки
        // 320 px выделял сотни мегабайт на каждом автосейве.
        bitmap = await createImageBitmap(
          new ImageData(new Uint8ClampedArray(state.result.data), state.result.width, state.result.height)
        );
        context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      } else {
        const source = document.createElement('canvas');
        source.width = state.result.width;
        source.height = state.result.height;
        source.getContext('2d').putImageData(
          new ImageData(new Uint8ClampedArray(state.result.data), state.result.width, state.result.height),
          0, 0
        );
        context.drawImage(source, 0, 0, canvas.width, canvas.height);
        source.width = 0;
        source.height = 0;
      }
    } finally {
      if (bitmap && typeof bitmap.close === 'function') bitmap.close();
    }
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
    canvas.width = 0;
    canvas.height = 0;
    if (!blob) return null;
    return new Uint8Array(await blob.arrayBuffer());
  }

  async function buildProjectBytes(nameOverride) {
    if (!state.sourceBytes) throw new Error('У проекта нет встроенного изображения');
    const thumbnail = await thumbnailBytes();
    const projectName = nameOverride || state.projectName || null;
    // После трансформации кадра источник в памяти — это новый кадр, а
    // state.sourceBytes ещё указывает на исходный файл. Спрашиваем у движка
    // актуальные байты, иначе проект сохранял бы картинку до обрезки.
    const sourceBytes = APP.sourceBytesForSave
      ? await APP.sourceBytesForSave()
      : state.sourceBytes;
    const tlState = window.DSA_TIMELINE && typeof window.DSA_TIMELINE.exportState === 'function'
      && typeof window.DSA_TIMELINE.hasData === 'function' && window.DSA_TIMELINE.hasData()
      ? window.DSA_TIMELINE.exportState()
      : null;
    const built = await PROJECT.build({
      pipeline: APP.serializePipeline(),
      tint: state.tint,
      globalMask: APP.serializeGlobalMask(),
      masks: APP.serializeMasks ? APP.serializeMasks() : [],
      maskBindings: APP.maskBindings ? APP.maskBindings() : [],
      timeline: tlState,
      color: state.color || null,
      colorPolicy: (state.color && state.color.policy) || 'legacy-srgb',
      sourceBytes,
      sourceName: state.sourceName,
      name: projectName,
      workspace: { mat: state.canvasMat || null },
      dpi: state.sourceDpi || null,
      thumbnailPng: thumbnail,
      imagePath: null,
      created: state.projectCreated || nowIso(),
      notes: '',
      previewMax: 1600,
      appName: 'Dither Studio Web',
      appVersion: VERSION
    });
    return { built, thumbnail };
  }

  async function decodeToCanvas(bytes, name, type) {
    const kind = codec && codec.sniff ? codec.sniff(bytes) : null;
    const colorCore = window.DSA_COLOR;
    const p3Supported = APP.supportsDisplayP3Canvas ? APP.supportsDisplayP3Canvas() : false;
    let decoded = null;
    let iccBytes = null;
    let iccInfo = null;
    if (kind === 'tiff') {
      decoded = await codec.decodeTIFF(bytes);
      iccBytes = decoded.icc || null;
    } else if (kind === 'bmp') {
      decoded = codec.decodeBMP(bytes);
    } else if (kind === 'png') {
      try {
        const pngDec = await codec.decodePNG(bytes);
        iccBytes = pngDec.icc || null;
        if (iccBytes && colorCore) {
          iccInfo = colorCore.inspectICC(iccBytes);
          if (iccInfo.recognizedSpace === 'display-p3' || (bytes.length > 25 && bytes[24] === 16)) {
            decoded = pngDec;
          }
        } else if (bytes.length > 25 && bytes[24] === 16) {
          decoded = pngDec;
        }
      } catch (_e) { /* fallback */ }
    } else if (kind === 'jpeg' && colorCore) {
      iccBytes = colorCore.extractJpegICC(bytes);
    }
    if (iccBytes && !iccInfo && colorCore) {
      iccInfo = colorCore.inspectICC(iccBytes);
    }
    let detectedSourceSpace = 'srgb';
    let iccStatus = 'none';
    let iccDescription = '';
    if (iccInfo && iccInfo.valid) {
      iccDescription = iccInfo.description || '';
      if (iccInfo.recognizedSpace === 'display-p3') {
        detectedSourceSpace = 'display-p3';
        iccStatus = 'display-p3';
      } else if (iccInfo.recognizedSpace === 'srgb') {
        detectedSourceSpace = 'srgb';
        iccStatus = 'srgb';
      } else {
        iccStatus = 'unsupported';
      }
    }

    if (decoded) {
      const canvas = document.createElement('canvas');
      canvas.width = decoded.width;
      canvas.height = decoded.height;
      const useP3Ctx = detectedSourceSpace === 'display-p3' && p3Supported;
      const ctx = useP3Ctx
        ? canvas.getContext('2d', { colorSpace: 'display-p3', willReadFrequently: true })
        : canvas.getContext('2d', { willReadFrequently: true });
      let putPixels = decoded.data;
      if (detectedSourceSpace === 'display-p3' && !useP3Ctx && colorCore) {
        putPixels = colorCore.convertRgbaBuffer(decoded.data, 'display-p3', 'srgb', { gamutMap: 'luma-preserve' });
        detectedSourceSpace = 'srgb';
      }
      const imgData = useP3Ctx
        ? new ImageData(new Uint8ClampedArray(putPixels), decoded.width, decoded.height, { colorSpace: 'display-p3' })
        : new ImageData(new Uint8ClampedArray(putPixels), decoded.width, decoded.height);
      ctx.putImageData(imgData, 0, 0);
      canvas.dpi = decoded.dpi || null;
      canvas._colorMeta = { sourceSpace: useP3Ctx ? 'display-p3' : 'srgb', iccStatus, iccDescription, iccBytes };
      return canvas;
    }
    const mime = type || sourceMime(bytes, name);
    const useP3Import = detectedSourceSpace === 'display-p3' && p3Supported;
    if ('createImageBitmap' in window) {
      const bitmap = await createImageBitmap(new Blob([bytes], { type: mime }));
      try {
        const canvas = document.createElement('canvas');
        canvas.width = bitmap.width;
        canvas.height = bitmap.height;
        const ctx = useP3Import
          ? canvas.getContext('2d', { colorSpace: 'display-p3', willReadFrequently: true })
          : canvas.getContext('2d');
        ctx.drawImage(bitmap, 0, 0);
        canvas._colorMeta = { sourceSpace: useP3Import ? 'display-p3' : 'srgb', iccStatus, iccDescription, iccBytes };
        return canvas;
      } finally {
        if (typeof bitmap.close === 'function') bitmap.close();
      }
    }
    return new Promise((resolve, reject) => {
      const image = new Image();
      const url = URL.createObjectURL(new Blob([bytes], { type: mime }));
      image.onload = () => {
        URL.revokeObjectURL(url);
        const canvas = document.createElement('canvas');
        canvas.width = image.width;
        canvas.height = image.height;
        const ctx = useP3Import
          ? canvas.getContext('2d', { colorSpace: 'display-p3', willReadFrequently: true })
          : canvas.getContext('2d');
        ctx.drawImage(image, 0, 0);
        canvas._colorMeta = { sourceSpace: useP3Import ? 'display-p3' : 'srgb', iccStatus, iccDescription, iccBytes };
        resolve(canvas);
      };
      image.onerror = () => {
        URL.revokeObjectURL(url);
        reject(new Error('Браузер не смог прочитать изображение'));
      };
      image.src = url;
    });
  }

  function applyProjectSteps(parsed, uidMap) {
    const raw = Array.isArray(parsed.pipeline) ? parsed.pipeline : [];
    const steps = [];
    raw.forEach((entry) => {
      if (!entry) return;
      const effectId = A.resolveEffect ? A.resolveEffect(entry.effect) : entry.effect;
      if (!A.effects[effectId]) return;
      const step = APP.makeStep(effectId, Object.assign({}, entry.params || {}));
      if (uidMap && entry.uid != null) uidMap[String(entry.uid)] = String(step.uid);
      step.enabled = entry.enabled !== false;
      step.opacity = entry.opacity == null ? 1 : clamp(Number(entry.opacity), 0, 1);
      step.blend = entry.blend || 'normal';
      step.mask = entry.mask ? clampMask(entry.mask) : null;
      if (entry.label) step.label = String(entry.label).replace(/\s+/g, ' ').trim().slice(0, 60);
      steps.push(step);
    });
    return steps;
  }

  async function applyProject(parsed, options) {
    const opts = options || {};
    let canvas = null;
    const hasSource = Boolean(parsed.sourceBytes && parsed.sourceBytes.length);
    if (hasSource) {
      canvas = await decodeToCanvas(parsed.sourceBytes, parsed.sourceName);
      if (canvas.width * canvas.height > APP.MAX_SOURCE_PIXELS) throw new Error('Изображение проекта больше 50 Мп');
    }
    if (canvas) {
      APP.setSource(canvas, parsed.sourceName || 'project', parsed.sourceBytes, {
        keepProject: true,
        mime: sourceMime(parsed.sourceBytes, parsed.sourceName),
        type: codec && codec.sniff ? codec.sniff(parsed.sourceBytes) : 'image',
        dpi: canvas.dpi || parsed.sourceDpi || (parsed.metadata && parsed.metadata.dpi) || null
      });
    }
    // Проект без встроенного изображения (старый JSON) применяется к текущему
    // холсту, как пресет: pipeline меняется, картинка остаётся. Об этом
    // сообщаем в announce, чтобы не выдавать чужой кадр за содержимое проекта.
    const uidMap = {};
    const steps = applyProjectSteps(parsed, uidMap);
    const rawSteps = Array.isArray(parsed.pipeline) ? parsed.pipeline.length : 0;
    const skippedParsed = Array.isArray(parsed.skipped) ? parsed.skipped : [];
    const skipped = Math.max(0, rawSteps - steps.length);
    const skippedNote = skipped || skippedParsed.length
      ? ` · пропущено шагов: ${skipped + skippedParsed.length} (эффект не поддерживается)`
      : '';
    const noImageNote = hasSource ? '' : (parsed.sourceError
      ? ` · изображение не открыто: ${parsed.sourceError}`
      : ' · изображение не встроено (старый формат)');
    state.pipeline = steps;
    state.selected = steps.length ? steps[0].uid : null;
    const global = parsed.globalMask || null;
    state.global.enabled = Boolean(global && global.enabled && global.mask);
    state.global.mask = global && global.mask ? clampMask(global.mask) : null;
    // Библиотека масок из манифеста: у старых проектов её нет — тогда маски
    // поднимутся из шагов миграцией в refreshAfterPipeline.
    const lib = window.DSA_MASKS;
    state.masks = [];
    if (lib && Array.isArray(parsed.masks)) {
      parsed.masks.forEach((raw) => {
        if (!lib.isMask(raw)) return;
        const entry = { id: Number(raw.id), name: String(raw.name || `Маска ${raw.id}`) };
        Object.assign(entry, lib.geometryOf(raw));
        if (Array.isArray(raw.sourceIds)) entry.sourceIds = raw.sourceIds.slice();
        state.masks.push(entry);
      });
    }
    state.activeMaskId = null;
    state.maskEditMode = 'select';
    // Настройки холста — необязательный блок; старый проект просто не трогает фон.
    if (parsed.workspace && parsed.workspace.mat && APP.applyCanvasMat) {
      APP.applyCanvasMat(parsed.workspace.mat, true);
    }
    if (parsed.tint) APP.setTint(parsed.tint, { history: false });
    if (APP.setColorState) {
      const baseColor = Object.assign({}, parsed.color || { policy: parsed.colorPolicy || 'legacy-srgb' });
      if (canvas && canvas._colorMeta) {
        baseColor.sourceSpace = canvas._colorMeta.sourceSpace;
        baseColor.iccStatus = canvas._colorMeta.iccStatus;
        baseColor.iccDescription = canvas._colorMeta.iccDescription;
        baseColor.iccBytes = canvas._colorMeta.iccBytes;
      } else if (baseColor.iccSha256 && (!hasSource || !baseColor.iccBytes)) {
        // По SHA-256 хешу сам ICC-профиль восстановить нельзя — честно предупреждаем
        baseColor.iccStatus = 'missing';
      }
      APP.setColorState(baseColor, { silent: true });
    }
    state.projectName = opts.name || parsed.name || String(parsed.sourceName || 'project').replace(/\.[^.]+$/, '');
    state.projectCreated = parsed.created || nowIso();
    state.projectId = opts.id || null;
    state.savedAt = opts.savedAt === undefined ? Date.now() : opts.savedAt;
    state.selectedMasks = [];
    state.maskPrimary = null;
    if (APP.applyMaskBindings) APP.applyMaskBindings(state.pipeline, parsed.maskBindings);
    if (window.DSA_TIMELINE && typeof window.DSA_TIMELINE.importState === 'function') {
      window.DSA_TIMELINE.importState(parsed.timeline || null, uidMap);
    }
    APP.pushHistory();
    // pushHistory отмечает правку временем «сейчас»; открытый проект считается
    // сохранённым, поэтому флаг несохранённых изменений сбрасываем после него.
    state.touchedAt = state.savedAt;
    APP.refreshAfterPipeline();
    APP.updateActions();
    drawOverlay();
    renderRecent();
    announce(`${opts.message || 'Проект открыт'}${skippedNote}${noImageNote}`);
  }

  function webOnlySteps() {
    return (state.pipeline || [])
      .map((step) => step.effect)
      .filter((id, index, list) => list.indexOf(id) === index)
      .filter((id) => A.effects[id] && A.effects[id].webOnly);
  }

  async function saveProjectNow() {
    if (!state.sourceCanvas || !state.sourceBytes) {
      announce('Сначала откройте изображение: проект хранит его внутри.', true);
      return;
    }
    const webOnly = webOnlySteps();
    if (webOnly.length) {
      const names = webOnly.map((id) => A.effects[id].name).join(', ');
      const proceed = window.confirm(T(`В проекте есть эффекты только для веб-версии: ${names}.\nWindows-сборка их не откроет — шаги с ними будут пропущены.\n\nСохранить проект?`));
      if (!proceed) return;
    }
    const nameInput = $('#projectNameInput');
    const name = safeName(nameInput && nameInput.value ? nameInput.value : (state.projectName || baseName()));
    setBusy(true, 'Сохранение проекта…');
    setStatus('Сборка .dstudio…');
    try {
      const { built, thumbnail } = await buildProjectBytes(name);
      downloadBytes(built.bytes, `${name}.dstudio`, 'application/zip');
      const id = state.projectId || ('p' + Date.now().toString(36));
      const thumbBuffer = thumbnail ? thumbnail.buffer.slice(thumbnail.byteOffset, thumbnail.byteOffset + thumbnail.byteLength) : null;
      const stored = await store.putProject({
        id,
        name,
        created: state.projectCreated || nowIso(),
        sourceName: state.sourceName,
        width: state.sourceWidth,
        height: state.sourceHeight,
        steps: state.pipeline.length,
        bytes: built.bytes,
        thumbnail: thumbBuffer
      });
      state.projectId = id;
      state.projectName = name;
      state.savedAt = Date.now();
      state.touchedAt = state.savedAt;
      // После явного сохранения старый автосейв не должен предлагаться снова.
      try {
        await store.clearAutosave();
      } catch (error) {
        /* автосейв мог не создаваться — это не ошибка сохранения */
      }
      lastAutosaveAt = state.touchedAt;
      APP.updateActions();
      renderRecent();
      if (stored) {
        announce(`Проект сохранён: ${name}.dstudio`);
      } else {
        // Файл уже скачан; в «недавних» его нет — молчать об этом нельзя.
        announce(`Файл ${name}.dstudio скачан, но сохранить его в браузере не удалось: хранилище недоступно или переполнено.`, true);
      }
      setStatus(`Проект · ${state.sourceWidth}×${state.sourceHeight} · ${built.bytes.length} байт`);
      const dialog = $('#projectDialog');
      if (dialog && dialog.open) dialog.close();
    } catch (error) {
      announce(`Не удалось сохранить проект: ${error.message}`, true);
    } finally {
      setBusy(false);
      APP.updateActions();
    }
  }

  function openProjectDialog() {
    const dialog = $('#projectDialog');
    const input = $('#projectNameInput');
    if (input) input.value = state.projectName || baseName();
    const meta = $('#projectMeta');
    if (meta) {
      meta.textContent = state.sourceCanvas
        ? `${state.sourceName || 'изображение'} · ${state.sourceWidth}×${state.sourceHeight} · ${stepsLabel(state.pipeline.length)}`
        : 'Проект хранит изображение, стек, тон и маску в одном ZIP-файле .dstudio.';
    }
    renderRecent();
    openModal(dialog);
  }

  /* Повреждённый JSON-проект пробуем починить: собрать заново из того, что
   * уцелело, и честно перечислить, что пришлось исправить. Архив .dstudio
   * (zip) не чиним — там битые CRC и восстановление неоднозначно. */
  async function repairProjectBytes(buffer) {
    const repair = window.DSA_PROJECT_REPAIR;
    if (!repair) return null;
    const bytes = new Uint8Array(buffer);
    if (bytes.length > 2 && bytes[0] === 0x50 && bytes[1] === 0x4b) return null;
    let text;
    try {
      text = new TextDecoder('utf-8').decode(bytes);
    } catch (error) {
      return null;
    }
    let result;
    try {
      result = repair.repair(text, {
        knownEffects: new Set(A.effectIds),
        defaults: (id) => A.defaults(id)
      });
    } catch (error) {
      return null;
    }
    const rebuilt = new TextEncoder().encode(JSON.stringify(result.project));
    const parsed = await PROJECT.parse(rebuilt);
    return { parsed, fixes: result.fixes, steps: result.steps };
  }

  function showProjectIssue(title, lines, isError) {
    const dialog = $('#projectIssueDialog');
    if (!dialog) {
      announce(`${title}: ${(lines || []).join('; ')}`, Boolean(isError));
      return;
    }
    const heading = $('#projectIssueTitle');
    if (heading) heading.textContent = title;
    const body = $('#projectIssueBody');
    if (body) {
      body.innerHTML = '';
      (lines || []).forEach((line) => {
        const row = el('p', 'issue-line' + (isError ? ' issue-error' : ''));
        row.textContent = line;
        body.appendChild(row);
      });
    }
    dialog.classList.toggle('is-error', Boolean(isError));
    openModal(dialog);
  }

  async function loadProjectFile(file) {
    if (!file) return;
    if (!APP.confirmDiscard('Открыть проект? Несохранённые правки текущего будут потеряны.')) return;
    setStatus('Чтение проекта…');
    let buffer = null;
    try {
      buffer = await file.arrayBuffer();
      const parsed = await PROJECT.parse(buffer);
      // Имя из манифеста важнее имени файла: пользователь мог переименовать
      // скачанный .dstudio, но проект должен остаться «QA проект».
      await applyProject(parsed, { name: parsed.name || String(file.name || '').replace(/\.(dstudio|json)$/i, '') });
      const dialog = $('#projectDialog');
      if (dialog && dialog.open) dialog.close();
      if (parsed.sourceError) {
        showProjectIssue('Проект открыт без изображения', [
          `Pipeline и настройки прочитаны: ${stepsLabel(parsed.steps.length)}.`,
          `Встроенное изображение не удалось прочитать: ${parsed.sourceError}.`,
          'Откройте исходный файл изображения заново и сохраните проект ещё раз.'
        ], false);
      }
    } catch (error) {
      let repaired = null;
      if (buffer) {
        try {
          repaired = await repairProjectBytes(buffer);
        } catch (repairError) {
          repaired = null;
        }
      }
      if (!repaired) {
        announce(`Не удалось загрузить проект: ${error.message}`, true);
        setStatus('Ошибка чтения проекта.');
        showProjectIssue('Проект не открылся', [
          error.message,
          'Файл не изменён. Проверьте, что это .dstudio или JSON проекта Dither Studio.',
          'Если файл повреждён, попробуйте открыть его резервную копию или автосейв.'
        ], true);
        return;
      }
      const name = String(file.name || '').replace(/\.(dstudio|json)$/i, '');
      const count = repaired.fixes.length;
      const first = count ? `: ${repaired.fixes.slice(0, 2).join('; ')}` : '';
      // Сообщение передаём в applyProject: иначе его перетрёт «Проект открыт».
      await applyProject(repaired.parsed, {
        name,
        message: `Проект починен — исправлений: ${count}, шагов: ${repaired.steps}${first}`
      });
      state.lastRepair = { fixes: repaired.fixes.slice(), steps: repaired.steps };
      const dialog = $('#projectDialog');
      if (dialog && dialog.open) dialog.close();
      setStatus(`Проект починен · ${stepsLabel(repaired.steps)}`);
      const report = [
        `Восстановлено шагов: ${repaired.steps}.`,
        count ? `Исправлений: ${count}.` : 'Критических повреждений не найдено.',
        ...repaired.fixes.slice(0, 12),
        'Проверьте маски и параметры и сохраните проект заново.'
      ];
      showProjectIssue('Проект восстановлен', report, false);
      if (window.console && console.info) {
        console.info('[Dither Studio] починка проекта:', repaired.fixes);
      }
    }
  }

  function newProject() {
    if (!APP.confirmDiscard('Закрыть текущий проект и создать пустой?')) return false;
    state.projectId = null;
    state.projectName = '';
    state.projectCreated = nowIso();
    state.savedAt = 0;
    APP.setTint(TINT.DEFAULT);
    if (window.DSA_TIMELINE && typeof window.DSA_TIMELINE.importState === 'function') {
      window.DSA_TIMELINE.importState(null);
    }
    if (typeof APP.clearWorkspace === 'function') APP.clearWorkspace();
    renderRecent();
    announce('Создан пустой проект');
    return true;
  }

  function resetEffectsOnImage() {
    state.pipeline = [];
    state.selected = null;
    state.masks = [];
    state.activeMaskId = null;
    state.selectedMasks = [];
    state.global.enabled = false;
    state.global.mask = null;
    APP.setTint(TINT.DEFAULT);
    APP.pushHistory();
    APP.refreshAfterPipeline();
    APP.updateActions();
    announce('Эффекты сброшены');
  }

  async function openRecent(id) {
    try {
      const record = await store.getProject(id);
      if (!record || !record.bytes) throw new Error('Проект не найден в локальном хранилище');
      const parsed = await PROJECT.parse(record.bytes);
      await applyProject(parsed, { name: record.name, id: record.id, savedAt: record.updated });
      closeSheet();
      const dialog = $('#projectDialog');
      if (dialog && dialog.open) dialog.close();
    } catch (error) {
      announce(`Не удалось открыть недавний проект: ${error.message}`, true);
    }
  }

  async function renderRecent() {
    const rows = await store.listProjects(8);
    recentUrls.forEach((url) => URL.revokeObjectURL(url));
    recentUrls = [];
    const emptyWrap = $('#emptyRecent');
    if (emptyWrap) emptyWrap.hidden = !rows.length;
    ['#recentProjects', '#projectRecent', '#emptyRecentList'].forEach((selector) => {
      const host = $(selector);
      if (!host) return;
      host.innerHTML = '';
      if (!rows.length) {
        if (selector !== '#emptyRecentList') {
          host.appendChild(el('p', 'sb-hint', 'Пока пусто. Сохраните проект — он появится здесь.'));
        }
        return;
      }
      rows.forEach((row) => {
        const item = document.createElement('div');
        item.className = 'recent-item';
        item.dataset.recentId = row.id;
        item.setAttribute('role', 'group');
        item.setAttribute('aria-label', row.name || row.sourceName || 'Проект');
        const thumb = el('span', 'recent-thumb');
        if (row.thumbnail) {
          const url = URL.createObjectURL(new Blob([row.thumbnail], { type: 'image/png' }));
          recentUrls.push(url);
          thumb.style.backgroundImage = `url("${url}")`;
        }
        const text = el('span', 'recent-text');
        text.appendChild(el('span', 'recent-name', row.name || row.sourceName || 'Проект'));
        const date = row.updated ? new Date(row.updated).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '';
        text.appendChild(el('span', 'recent-date', `${row.steps || 0} шаг(ов) · ${date}`));
        // Открытие — отдельная кнопка: вкладывать кнопку удаления внутрь
        // role="button" нельзя, скринридер видит две вложенные кнопки.
        const open = document.createElement('button');
        open.type = 'button';
        open.className = 'recent-open';
        open.dataset.recentOpen = row.id;
        open.append(thumb, text);
        const del = el('button', 'recent-del', '✕');
        del.type = 'button';
        del.title = 'Удалить из недавних';
        del.setAttribute('aria-label', `Удалить из недавних: ${row.name || row.sourceName || 'Проект'}`);
        del.dataset.recentDelete = row.id;
        item.append(open, del);
        host.appendChild(item);
      });
    });
  }

  async function deleteRecent(id) {
    await store.deleteProject(id);
    if (state.projectId === id) state.projectId = null;
    renderRecent();
  }

  /* --------------------------------------------------------- автосейв */
  async function autoSave() {
    if (autosaveBusy || !state.sourceBytes || !state.sourceCanvas) return;
    if (/^demo\b/i.test(String(state.sourceName || ''))) return;
    if (state.touchedAt <= Math.max(lastAutosaveAt, state.savedAt || 0)) return;
    autosaveBusy = true;
    try {
      const { built, thumbnail } = await buildProjectBytes();
      const thumbBuffer = thumbnail ? thumbnail.buffer.slice(thumbnail.byteOffset, thumbnail.byteOffset + thumbnail.byteLength) : null;
      await store.putAutosave({
        name: state.projectName || state.sourceName,
        sourceName: state.sourceName,
        width: state.sourceWidth,
        height: state.sourceHeight,
        steps: state.pipeline.length,
        bytes: built.bytes,
        thumbnail: thumbBuffer
      });
      lastAutosaveAt = state.touchedAt;
    } catch (error) {
      /* автосейв не должен мешать работе: ошибка видна только в консоли */
      if (window.console) console.warn('autosave failed', error);
    } finally {
      autosaveBusy = false;
    }
  }

  let pendingRecovery = null;

  async function checkRecovery() {
    const snapshot = await store.getAutosave();
    if (!snapshot || !snapshot.bytes) return;
    pendingRecovery = snapshot;
    const info = $('#recoveryInfo');
    if (info) {
      const date = snapshot.savedAt ? new Date(snapshot.savedAt).toLocaleString('ru-RU') : '';
      info.textContent = `Найден автосейв «${snapshot.name || snapshot.sourceName || 'проект'}» от ${date}: ${snapshot.steps || 0} шаг(ов), ${snapshot.width || '?'}×${snapshot.height || '?'}.`;
    }
    const dialog = $('#recoveryDialog');
    openModal(dialog);
  }

  async function restoreRecovery() {
    if (!pendingRecovery) return;
    try {
      const parsed = await PROJECT.parse(pendingRecovery.bytes);
      await applyProject(parsed, {
        name: pendingRecovery.name,
        savedAt: 0,
        message: 'Проект восстановлен из автосейва'
      });
      await store.clearAutosave();
      pendingRecovery = null;
      const dialog = $('#recoveryDialog');
      if (dialog && dialog.open) dialog.close();
    } catch (error) {
      announce(`Автосейв повреждён: ${error.message}`, true);
    }
  }

  async function discardRecovery() {
    await store.clearAutosave();
    pendingRecovery = null;
    const dialog = $('#recoveryDialog');
    if (dialog && dialog.open) dialog.close();
  }

  /* ------------------------------------------------------------- пачка */
  const batchModel = () => window.DSA_BATCH_MODEL;
  let batchRows = [];
  let batchUrls = [];
  let batchLastFailed = [];

  function batchOutputPlan() {
    const plan = window.DSA_EXPORT_PLAN;
    const format = $('#batchFormat').value;
    const dpi = Number($('#batchDpi') ? $('#batchDpi').value : 72) || 72;
    if (plan) {
      return plan.resolve({
        format,
        depth: 8,
        quality: Number($('#batchQuality').value) || 92,
        alpha: $('#batchAlpha') ? $('#batchAlpha').value : 'keep',
        background: $('#batchBackground') ? $('#batchBackground').value : '#ffffff',
        dpi,
        dpiSource: false,
        icc: false,
        exif: false,
        channels: 'none'
      }, null);
    }
    return { format, quality: 92, alpha: 'keep', background: '#ffffff', dpi, caps: { alpha: format !== 'jpeg' && format !== 'bmp' } };
  }

  function batchSteps() {
    const select = $('#batchPipeline');
    const value = select ? select.value : '';
    if (value === 'none') return [];
    if (value.startsWith('preset:')) {
      const presets = APP.allPresets ? APP.allPresets() : APP.PRESETS;
      const preset = presets[value.slice(7)];
      return preset && Array.isArray(preset.raw) ? preset.raw : [];
    }
    return APP.serializePipeline();
  }

  function fillBatchPipelines() {
    const select = $('#batchPipeline');
    if (!select) return;
    const current = select.value;
    const presets = APP.allPresets ? APP.allPresets() : APP.PRESETS;
    const rows = ['<option value="">Текущий стек</option>', '<option value="none">Без эффектов</option>'];
    Object.entries(presets).forEach(([key, preset]) => {
      rows.push(`<option value="preset:${APP.escapeHtml(key)}">Пресет: ${APP.escapeHtml(preset.label)}</option>`);
    });
    select.innerHTML = rows.join('');
    if (current) select.value = current;
  }

  function formatFileSize(bytes) {
    return formatBytes(bytes);
  }

  function renderBatchList() {
    const host = $('#batchList');
    if (!host) return;
    batchUrls.forEach((url) => URL.revokeObjectURL(url));
    batchUrls = [];
    host.innerHTML = '';
    batchFiles.forEach((file, index) => {
      const item = el('li', 'batch-item');
      const thumb = document.createElement('img');
      thumb.className = 'batch-thumb';
      thumb.alt = '';
      thumb.width = 40;
      thumb.height = 40;
      const url = URL.createObjectURL(file);
      batchUrls.push(url);
      thumb.src = url;
      const name = el('span', 'batch-name', file.name);
      const size = el('span', 'batch-size', formatFileSize(file.size));
      const remove = el('button', 'batch-del', '✕');
      remove.type = 'button';
      remove.dataset.batchRemove = String(index);
      remove.title = 'Убрать из пачки';
      remove.setAttribute('aria-label', `Убрать ${file.name}`);
      item.append(thumb, name, size, remove);
      host.appendChild(item);
    });
    host.hidden = !batchFiles.length;
  }

  function updateBatchCount() {
    const label = $('#batchCount');
    if (!label) return;
    if (!batchFiles.length) {
      label.textContent = T('или выберите файлы и папку');
      return;
    }
    const total = batchFiles.reduce((sum, file) => sum + (Number(file.size) || 0), 0);
    const model = batchModel();
    const limit = model ? model.MAX_BATCH : 200;
    label.textContent = `${batchFiles.length} файл(ов) · ${formatBytes(total)} · предел ${limit}`;
  }

  function setBatchFiles(files) {
    const model = batchModel();
    if (!model) return;
    const result = model.appendFiles(batchFiles, files);
    batchFiles = result.files;
    if (result.rejected.length) {
      announce(`Не добавлено ${result.rejected.length} файл(ов): не изображения или превышен предел ${result.limit}.`, true);
    } else if (result.duplicates) {
      announce(`Пропущено дубликатов: ${result.duplicates}`);
    }
    renderBatchList();
    updateBatchCount();
  }

  function batchRowNode(row) {
    const node = el('div', 'batch-row ' + (row.status === 'ok' ? 'ok' : row.status === 'cancel' ? 'cancel' : 'fail'));
    node.append(
      el('span', 'batch-row-name', row.name),
      el('span', 'batch-row-meta', row.status === 'ok'
        ? `${row.width}×${row.height} · ${formatBytes(row.bytes)} · ${row.ms} ${msUnit()}`
        : (row.error || 'остановлено'))
    );
    return node;
  }

  async function encodeForBatch(result, plan) {
    const format = plan.format;
    const prepared = {
      width: result.width,
      height: result.height,
      data: result.data,
      hasAlpha: Boolean(plan.alpha)
    };
    if (format === 'jpeg' || (format === 'bmp' && plan.alphaRequested)) {
      prepared.data = compositeOver(prepared.data, prepared.width, prepared.height, plan.background);
      prepared.hasAlpha = false;
    }
    if (format === 'png') {
      return {
        bytes: await codec.encodePNG({
          width: prepared.width, height: prepared.height, data: prepared.data,
          alpha: prepared.hasAlpha, bitDepth: 8, dpi: plan.dpi, icc: false, exif: false
        }),
        ext: 'png', mime: 'image/png'
      };
    }
    if (format === 'tiff') {
      return {
        bytes: codec.encodeTIFF({
          width: prepared.width, height: prepared.height, data: prepared.data,
          alpha: prepared.hasAlpha, bitDepth: 8, dpi: plan.dpi, icc: false
        }),
        ext: 'tif', mime: 'image/tiff'
      };
    }
    if (format === 'bmp') {
      return {
        bytes: codec.encodeBMP({ width: prepared.width, height: prepared.height, data: prepared.data, dpi: plan.dpi }),
        ext: 'bmp', mime: 'image/bmp'
      };
    }
    const canvas = canvasFromResult(prepared);
    const mime = mimeFor(format);
    return new Promise((resolve, reject) => {
      canvas.toBlob((blob) => {
        canvas.width = 0;
        canvas.height = 0;
        if (!blob) {
          reject(new Error('Браузер не смог собрать файл'));
          return;
        }
        blob.arrayBuffer().then((buffer) => {
          resolve({ bytes: new Uint8Array(buffer), ext: extensionFor(format), mime });
        }).catch(reject);
      }, mime, clamp((Number(plan.quality) || 92) / 100, 0.3, 1));
    });
  }

  function uniqueEntryName(name, ext, used) {
    const model = batchModel();
    if (model) return model.uniqueEntryName(name, ext, used);
    let candidate = `${String(name || 'image').replace(/\.[^.]+$/, '')}.${ext}`;
    let index = 2;
    while (used.has(candidate)) {
      candidate = `${String(name || 'image').replace(/\.[^.]+$/, '')}-${index}.${ext}`;
      index += 1;
    }
    used.add(candidate);
    return candidate;
  }

  async function runBatch() {
    if (batchBusy) {
      batchCancel = true;
      const startButton = $('#batchStart');
      if (startButton) startButton.textContent = T('Останавливаю…');
      return;
    }
    if (!batchFiles.length) {
      announce('Выберите файлы для пачки', true);
      return;
    }
    const model = batchModel();
    const plan = batchOutputPlan();
    const format = plan.format;
    const steps = batchSteps();
    const prefix = String($('#batchPrefix') ? $('#batchPrefix').value : '').trim();
    batchBusy = true;
    batchCancel = false;
    batchRows = [];
    batchLastFailed = [];
    const startButton = $('#batchStart');
    const retryButton = $('#batchRetry');
    if (retryButton) retryButton.hidden = true;
    startButton.textContent = 'Остановить';
    startButton.setAttribute('aria-busy', 'true');
    $('#batchProgress').hidden = false;
    $('#batchProgress').setAttribute('aria-valuenow', '0');
    $('#batchBar').style.width = '0%';
    $('#batchResults').innerHTML = '';
    const entries = [];
    const usedNames = new Set();
    const budget = model ? model.createBudget(model.MAX_TOTAL_BYTES) : null;
    const started = performance.now();

    try {
      for (let index = 0; index < batchFiles.length; index += 1) {
        if (batchCancel) break;
        const file = batchFiles[index];
        const fileStarted = performance.now();
        $('#batchProgressText').textContent = `Файл ${index + 1} из ${batchFiles.length}: ${file.name}`;
        $('#batchBar').style.width = `${Math.round((index / Math.max(1, batchFiles.length)) * 100)}%`;
        $('#batchProgress').setAttribute('aria-valuenow', String(Math.round((index / Math.max(1, batchFiles.length)) * 100)));
        let canvas = null;
        let result = null;
        let tinted = null;
        try {
          const problem = model ? model.fileProblem(file) : null;
          if (problem) throw new Error(problem);
          const bytes = new Uint8Array(await file.arrayBuffer());
          if (batchCancel) throw new Error('остановлено пользователем');
          canvas = await decodeToCanvas(bytes, file.name, file.type);
          if (canvas.width * canvas.height > APP.MAX_SOURCE_PIXELS) throw new Error('больше 50 Мп');
          const context = canvas.getContext('2d', { willReadFrequently: true });
          const source = context.getImageData(0, 0, canvas.width, canvas.height);
          // Пиксели уже скопированы в ImageData; полноразмерный canvas больше не нужен.
          canvas.width = 0;
          canvas.height = 0;
          canvas = null;
          if (steps.length) {
            try {
              result = await APP.renderImageInWorker(source, steps, 1);
            } catch (error) {
              result = APP.renderDirect(source, steps, 1);
            }
          } else {
            result = { width: source.width, height: source.height, data: source.data };
          }
          if (batchCancel) throw new Error('остановлено пользователем');
          tinted = APP.applyTintTo(result);
          result = null;
          const encoded = await encodeForBatch(tinted, plan);
          if (budget && !budget.add(encoded.bytes.length)) {
            throw new Error(`предел пачки ${formatBytes(budget.limit)}: файл не вошёл в архив`);
          }
          const sourceStem = prefix ? `${prefix}-${file.name}` : file.name;
          const entryName = uniqueEntryName(sourceStem, encoded.ext, usedNames);
          entries.push({ name: `results/${entryName}`, data: encoded.bytes, compress: false });
          const elapsed = Math.round(performance.now() - fileStarted);
          const row = {
            name: file.name, width: tinted.width, height: tinted.height,
            status: 'ok', bytes: encoded.bytes.length, ms: elapsed, error: ''
          };
          batchRows.push(row);
          $('#batchResults').appendChild(batchRowNode(row));
        } catch (error) {
          const cancelled = batchCancel || /остановлено пользователем/.test(error.message);
          const row = {
            name: file.name,
            width: '',
            height: '',
            status: cancelled ? 'cancel' : 'error',
            bytes: '',
            ms: Math.round(performance.now() - fileStarted),
            error: cancelled ? 'остановлено пользователем' : error.message
          };
          batchRows.push(row);
          if (!cancelled) batchLastFailed.push(file);
          $('#batchResults').appendChild(batchRowNode(row));
          if (budget && /предел пачки/.test(error.message)) break;
        } finally {
          if (canvas) {
            canvas.width = 0;
            canvas.height = 0;
          }
          tinted = null;
        }
        $('#batchBar').style.width = `${Math.round(((index + 1) / Math.max(1, batchFiles.length)) * 100)}%`;
        await new Promise((resolve) => setTimeout(resolve, 0));
      }

      const summary = model ? model.summarize(batchRows) : {
        ok: batchRows.filter((row) => row.status === 'ok').length,
        failed: batchRows.filter((row) => row.status === 'error').length,
        cancelled: batchRows.filter((row) => row.status === 'cancel').length,
        bytes: entries.reduce((sum, entry) => sum + entry.data.length, 0),
        ms: performance.now() - started
      };
      // Даже после отмены готовые файлы не выбрасываются: архив и отчёт уходят
      // пользователю, а строки с ошибками видны в отчёте.
      if (batchRows.length) {
        if ($('#batchCsv').checked) {
          const csv = model
            ? model.reportCsv(batchRows)
            : ['name;width;height;status;bytes;ms;error'].concat(batchRows.map((row) => [row.name, row.width, row.height, row.status, row.bytes, row.ms, row.error].join(';'))).join('\r\n');
          entries.push({ name: 'report.csv', data: new TextEncoder().encode(csv), compress: true });
          const text = [
            model ? model.reportText(summary) : `Готово: ${summary.ok}, ошибок ${summary.failed}`,
            '',
            ...batchRows.map((row) => `${row.status === 'ok' ? '✓' : row.status === 'cancel' ? '■' : '✕'} ${row.name}${row.error ? ' — ' + row.error : ''}`)
          ].join('\n');
          entries.push({ name: 'report.txt', data: new TextEncoder().encode(text), compress: true });
        }
        try {
          const zipBytes = await ZIP.write(entries);
          downloadBytes(zipBytes, `${baseName()}-batch-${format}.zip`, 'application/zip');
          announce(`${model ? model.reportText(summary, { prefix: 'Пачка' }) : 'Пачка'} · ${formatBytes(zipBytes.length)}`);
        } catch (error) {
          announce(`Не удалось собрать ZIP: ${error.message}`, true);
        }
      }
      $('#batchProgressText').textContent = batchCancel
        ? `Остановлено: ${summary.ok} готово, ${summary.failed} с ошибкой`
        : `Готово: ${summary.ok} файлов, ошибок ${summary.failed}, ${((performance.now() - started) / 1000).toFixed(1)} с`;
      $('#batchBar').style.width = '100%';
      const progress = $('#batchProgress');
      if (progress) progress.setAttribute('aria-valuenow', '100');
    } finally {
      entries.length = 0;
      batchBusy = false;
      startButton.removeAttribute('aria-busy');
      batchCancel = false;
      startButton.textContent = 'Обработать';
      if (batchLastFailed.length && retryButton) {
        retryButton.hidden = false;
        retryButton.textContent = `Повторить ошибки (${batchLastFailed.length})`;
      }
    }
  }

  function retryFailedBatch() {
    if (batchBusy || !batchLastFailed.length) return;
    batchFiles = batchLastFailed.slice();
    batchLastFailed = [];
    const retryButton = $('#batchRetry');
    if (retryButton) retryButton.hidden = true;
    $('#batchResults').innerHTML = '';
    $('#batchProgressText').textContent = 'Повтор проблемных файлов';
    renderBatchList();
    updateBatchCount();
    runBatch();
  }

  function openBatch() {
    if (batchBusy) return;
    const dialog = $('#batchDialog');
    fillBatchPipelines();
    if (currentExportSettings) {
      if ($('#batchDpi') && currentExportSettings.dpi) $('#batchDpi').value = String(currentExportSettings.dpi);
      if ($('#batchAlpha') && currentExportSettings.alpha) $('#batchAlpha').value = currentExportSettings.alpha;
      if ($('#batchBackground') && currentExportSettings.background) $('#batchBackground').value = currentExportSettings.background;
    }
    renderBatchList();
    updateBatchCount();
    if (!batchRows.length) {
      $('#batchResults').innerHTML = '';
      $('#batchProgressText').textContent = 'Готов к запуску';
      $('#batchProgress').hidden = true;
    }
    const retryButton = $('#batchRetry');
    if (retryButton) retryButton.hidden = !batchLastFailed.length;
    openModal(dialog);
  }

  /* ----------------------------------------------------------- пресеты */
  function openPresetDialog() {
    if (!state.pipeline.length) {
      announce('Сначала соберите стек', true);
      return;
    }
    $('#presetName').value = activePresetLabel() || 'Мой пресет';
    fillPresetCategories();
    const dialog = $('#presetDialog');
    openModal(dialog);
  }

  function activePresetLabel() {
    const key = APP.activePresetKey ? APP.activePresetKey() : null;
    const presets = APP.allPresets ? APP.allPresets() : APP.PRESETS;
    return key && presets[key] ? presets[key].label : '';
  }

  function fillPresetCategories() {
    const select = $('#presetCategory');
    if (!select) return;
    const model = window.DSA_PRESETS_MODEL;
    const presets = APP.allPresets ? APP.allPresets() : APP.PRESETS;
    const categories = model ? model.categories(presets) : [];
    const list = ['Мои пресеты'].concat(categories.filter((name) => name !== 'Мои пресеты'));
    select.innerHTML = list.map((name) => `<option value="${APP.escapeHtml(name)}">${APP.escapeHtml(name)}</option>`).join('');
    select.value = 'Мои пресеты';
  }

  function savePresetNow() {
    const name = String($('#presetName').value || '').trim().slice(0, 60);
    if (!name) {
      announce('Введите название пресета', true);
      return;
    }
    const category = $('#presetCategory') ? $('#presetCategory').value : 'Мои пресеты';
    try {
      APP.addCustomPreset({
        label: name,
        category,
        raw: APP.serializePipeline(),
        global_mask: APP.serializeGlobalMask()
      });
      refreshCustomPresets();
      APP.renderPresets();
      if (state.libraryMode === 'presets' && APP.renderPresetGallery) APP.renderPresetGallery();
      announce(`Пресет сохранён: ${name}`);
      const dialog = $('#presetDialog');
      if (dialog && dialog.open) dialog.close();
    } catch (error) {
      announce(`Не удалось сохранить пресет: ${error.message}`, true);
    }
  }

  /* ------------------------------------------------------------- мобильное */
  function isMobile() {
    return window.matchMedia('(max-width: 900px)').matches;
  }

  function updateTabs(page) {
    $$('#tabbar [data-tab]').forEach((button) => {
      const active = button.dataset.tab === page;
      button.setAttribute('aria-pressed', String(active));
    });
  }

  function openSheet(name) {
    if (!isMobile()) return;
    if (window.DSA_TIMELINE && typeof window.DSA_TIMELINE.close === 'function') {
      window.DSA_TIMELINE.close();
    }
    closeSheet(true);
    const node = $('#inspector');
    if (!node) return;
    openSheetName = name;
    node.dataset.open = '1';
    node.inert = false;
    // На телефоне лист ведёт себя как модальный диалог: подложка перекрывает
    // содержимое, фокус уходит внутрь, закрытие возвращает его на вкладку.
    node.setAttribute('role', 'dialog');
    node.setAttribute('aria-modal', 'true');
    if (document.activeElement && document.activeElement.closest('#tabbar')) sheetOpener = document.activeElement;
    const backdrop = $('#sheetBackdrop');
    if (backdrop) {
      backdrop.setAttribute('aria-hidden', 'true');
      backdrop.hidden = false;
      requestAnimationFrame(() => { backdrop.dataset.open = '1'; });
    }
    // Открытый лист не должен закрывать холст целиком: сообщаем каркасу его
    // высоту, и #canvasStage ужимается до свободной полосы над листом.
    requestAnimationFrame(() => fitCanvasAboveSheet(node));
  }

  function fitCanvasAboveSheet(node) {
    if (!node) return;
    const height = Math.round(node.getBoundingClientRect().height);
    document.body.classList.add('sheet-open');
    document.documentElement.style.setProperty('--sheet-open-h', `${height}px`);
    if (APP.applyZoom) APP.applyZoom();
    if (window.DSMASK && window.DSMASK.drawOverlay) window.DSMASK.drawOverlay();
  }

  function closeSheet(silent) {
    const wasOpen = openSheetName;
    if (openSheetName) {
      const node = openSheetName === 'sidebar' ? $('#sidebar') : $('#inspector');
      if (node) {
        delete node.dataset.open;
        node.setAttribute('role', 'complementary');
        node.removeAttribute('aria-modal');
      }
      if (node && isMobile()) node.inert = true;
    }
    openSheetName = null;
    document.body.classList.remove('sheet-open');
    document.documentElement.style.removeProperty('--sheet-open-h');
    const backdrop = $('#sheetBackdrop');
    if (backdrop) {
      delete backdrop.dataset.open;
      backdrop.hidden = true;
    }
    if (!silent) {
      updateTabs(state.page);
      if (wasOpen && sheetOpener && sheetOpener.isConnected) {
        sheetOpener.focus({ preventScroll: true });
      }
    }
    if (wasOpen && APP.applyZoom) APP.applyZoom();
    sheetOpener = null;
  }

  function bindSheets() {
    $$('#tabbar [data-tab]').forEach((button) => {
      button.addEventListener('click', () => {
        const page = button.dataset.tab;
        // «Меню» — это диалог, а не лист: на телефоне он даёт доступ к проекту,
        // пресетам, пачке, справке и видео, которые иначе недостижимы (рейл скрыт).
        if (page === 'more') {
          if (APP.openMore) APP.openMore();
          return;
        }
        const sheetName = button.dataset.sheet;
        const same = openSheetName === sheetName && (sheetName === 'sidebar' || state.page === page);
        if (same) {
          closeSheet();
          return;
        }
        openSheet(sheetName);
        if (sheetName === 'inspector') {
          APP.setPage(page);
          updateTabs(page);
        }
      });
    });
    const backdrop = $('#sheetBackdrop');
    if (backdrop) backdrop.addEventListener('click', () => closeSheet());
    // Фокус не должен уходить за пределы открытого модального листа.
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && openSheetName && !document.querySelector('dialog[open]')) {
        event.preventDefault();
        closeSheet();
        return;
      }
      if (event.key !== 'Tab' || !openSheetName) return;
      const node = openSheetName === 'sidebar' ? $('#sidebar') : $('#inspector');
      if (!node) return;
      const focusables = $$('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])', node)
        .filter((el) => !el.disabled && el.getClientRects().length && el.getAttribute('aria-hidden') !== 'true');
      if (!focusables.length) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (!node.contains(document.activeElement)) {
        event.preventDefault();
        first.focus();
        return;
      }
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    });
    $$('.sheet-handle').forEach((handle) => {
      handle.addEventListener('click', () => closeSheet());
      handle.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          closeSheet();
        }
      });
    });
    document.addEventListener('ds-page', (event) => {
      updateTabs(event.detail.page);
      if (event.detail.page === 'mask') {
        maskLassoArmed = false;
        maskDrawHide = false;
        polyPending = [];
        state.maskEditMode = 'select';
        renderMaskPage();
      } else {
        // С параметров правится маска выбранного шага; активная маска
        // библиотеки при этом остаётся активной и переживает смену шага.
        const step = APP.currentStep();
        maskLassoArmed = false;
        maskDrawHide = false;
        polyPending = [];
        maskEditUid = step && step.mask ? step.uid : null;
      }
      refreshMaskSelect();
      const maskSelectNode = $('#maskSelect');
      if (maskSelectNode) maskSelectNode.hidden = event.detail.page === 'mask';
      ghostMask = null;
      drawOverlay();
      if (openSheetName === 'inspector' && isMobile()) openSheet('inspector');
    });
    const media = window.matchMedia('(max-width: 900px)');
    const onChange = () => {
      closeSheet(true);
      syncSheetsA11y();
    };
    if (media.addEventListener) media.addEventListener('change', onChange);
    else if (media.addListener) media.addListener(onChange);
    syncSheetsA11y();
  }

  /* Закрытые нижние листы остаются в DOM (их уводит transform). Без inert они
   * держат в себе Tab и озвучиваются скринридером, хотя визуально скрыты. */
  function syncSheetsA11y() {
    const mobile = isMobile();
    [$('#inspector'), $('#sidebar')].forEach((node) => {
      if (!node) return;
      node.inert = mobile && node.dataset.open !== '1';
    });
    if (!mobile) {
      document.body.classList.remove('sheet-open');
      document.documentElement.style.removeProperty('--sheet-open-h');
    }
  }

  function initTouchCanvas() {
    const area = $('#canvasScroll');
    if (!area) return;
    const pointers = new Map();
    let pinch = null;
    let pan = null;
    let lastTap = 0;
    area.addEventListener('pointerdown', (event) => {
      if (event.pointerType !== 'touch') return;
      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (pointers.size === 2) {
        const [a, b] = Array.from(pointers.values());
        pinch = { distance: Math.hypot(a.x - b.x, a.y - b.y), cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2 };
        pan = null;
      } else if (pointers.size === 1) {
        pan = {
          x: event.clientX,
          y: event.clientY,
          left: area.scrollLeft,
          top: area.scrollTop,
          moved: 0
        };
      }
    }, { passive: true });
    area.addEventListener('pointermove', (event) => {
      if (event.pointerType !== 'touch' || !pointers.has(event.pointerId)) return;
      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (pointers.size === 2 && pinch) {
        const [a, b] = Array.from(pointers.values());
        const distance = Math.hypot(a.x - b.x, a.y - b.y);
        if (pinch.distance > 4 && distance > 4) {
          APP.zoomBy(distance / pinch.distance, (a.x + b.x) / 2, (a.y + b.y) / 2);
        }
        pinch.distance = distance;
        event.preventDefault();
      } else if (pointers.size === 1 && pan) {
        const dx = event.clientX - pan.x;
        const dy = event.clientY - pan.y;
        pan.moved = Math.max(pan.moved, Math.abs(dx) + Math.abs(dy));
        area.scrollLeft = pan.left - dx;
        area.scrollTop = pan.top - dy;
        event.preventDefault();
      }
    }, { passive: false });
    const finish = (event) => {
      if (event.pointerType !== 'touch') return;
      pointers.delete(event.pointerId);
      if (pointers.size < 2) pinch = null;
      if (pointers.size === 1) {
        const remaining = Array.from(pointers.values())[0];
        pan = { x: remaining.x, y: remaining.y, left: area.scrollLeft, top: area.scrollTop, moved: 0 };
      } else if (pointers.size === 0) {
        if (pan && pan.moved < 8) {
          const now = Date.now();
          if (now - lastTap < 300) {
            state.zoom = state.zoom == null ? 1 : null;
            APP.applyZoom();
            lastTap = 0;
          } else {
            lastTap = now;
          }
        }
        pan = null;
      }
    };
    area.addEventListener('pointerup', finish);
    area.addEventListener('pointercancel', finish);
  }

  /* --------------------------------------------------------- фокус-режим */
  function setFocus(enabled) {
    document.body.classList.toggle('focus-mode', enabled);
    const button = $('#focusBtn');
    if (button) button.setAttribute('aria-pressed', String(enabled));
    if (enabled) {
      if (document.documentElement.requestFullscreen) {
        document.documentElement.requestFullscreen().catch(() => { /* не разрешено */ });
      }
    } else if (document.fullscreenElement && document.exitFullscreen) {
      document.exitFullscreen().catch(() => { /* уже вышли */ });
    }
    setTimeout(() => APP.applyZoom(), 120);
  }

  function toggleFocus() {
    setFocus(!document.body.classList.contains('focus-mode'));
  }

  /* ------------------------------------------------------------- события */
  function bindUi() {
    $('#headerProject').addEventListener('click', openProjectDialog);
    $('#saveProjectSide').addEventListener('click', openProjectDialog);
    $('#openProjectSide').addEventListener('click', () => $('#projectInput').click());
    $('#projectOpenFile').addEventListener('click', () => $('#projectInput').click());
    $('#projectSaveConfirm').addEventListener('click', saveProjectNow);
    $('#projectNew').addEventListener('click', () => {
      if (newProject()) {
        const dialog = $('#projectDialog');
        if (dialog && dialog.open) dialog.close();
      }
    });
    const resetEffectsBtn = $('#projectResetEffects');
    if (resetEffectsBtn) {
      resetEffectsBtn.addEventListener('click', () => {
        resetEffectsOnImage();
        const dialog = $('#projectDialog');
        if (dialog && dialog.open) dialog.close();
      });
    }
    $('#projectClose').addEventListener('click', () => $('#projectDialog').close());
    const issueClose = $('#projectIssueClose');
    if (issueClose) issueClose.addEventListener('click', () => $('#projectIssueDialog').close());
    $('#pipelineSaveJson').addEventListener('click', () => APP.saveProject());
    $('#pipelineLoadJson').addEventListener('click', () => $('#projectInput').click());
    $('#clearRecent').addEventListener('click', async () => {
      await store.clearProjects();
      renderRecent();
      announce('Список недавних проектов очищен');
    });
    ['#recentProjects', '#projectRecent', '#emptyRecentList'].forEach((selector) => {
      const host = $(selector);
      if (!host) return;
      host.addEventListener('click', (event) => {
        const del = event.target.closest('[data-recent-delete]');
        if (del) {
          event.stopPropagation();
          deleteRecent(del.dataset.recentDelete);
          return;
        }
        const item = event.target.closest('[data-recent-id]');
        if (item) openRecent(item.dataset.recentId);
      });
      host.addEventListener('keydown', (event) => {
        if (event.key !== 'Enter') return;
        const item = event.target.closest('[data-recent-id]');
        if (item) openRecent(item.dataset.recentId);
      });
    });

    $('#batchBtn').addEventListener('click', openBatch);
    $('#batchFiles').addEventListener('change', (event) => {
      setBatchFiles(event.target.files);
      event.target.value = '';
    });
    const folderButton = $('#batchFolderBtn');
    if (folderButton) folderButton.addEventListener('click', () => $('#batchFolderInput').click());
    const folderInput = $('#batchFolderInput');
    if (folderInput) {
      folderInput.addEventListener('change', (event) => {
        setBatchFiles(event.target.files);
        event.target.value = '';
      });
    }
    const drop = $('#batchDrop');
    if (drop) {
      drop.addEventListener('dragover', (event) => {
        event.preventDefault();
        drop.classList.add('dragover');
      });
      drop.addEventListener('dragleave', () => drop.classList.remove('dragover'));
      drop.addEventListener('drop', (event) => {
        event.preventDefault();
        drop.classList.remove('dragover');
        setBatchFiles(event.dataTransfer.files);
      });
    }
    $('#batchQuality').addEventListener('input', () => {
      $('#batchQualityValue').textContent = $('#batchQuality').value;
    });
    $('#batchStart').addEventListener('click', () => runBatch());
    const retryButton = $('#batchRetry');
    if (retryButton) retryButton.addEventListener('click', retryFailedBatch);
    const batchDialogEl = $('#batchDialog');
    $('#batchClose').addEventListener('click', () => {
      if (batchBusy) {
        batchCancel = true;
        const startButton = $('#batchStart');
        if (startButton) startButton.textContent = T('Останавливаю…');
        announce('Пачка остановится после текущего файла; готовые файлы войдут в архив.');
        return;
      }
      batchDialogEl.close();
    });
    if (batchDialogEl) {
      batchDialogEl.addEventListener('cancel', (event) => {
        if (batchBusy) {
          event.preventDefault();
          batchCancel = true;
          const startButton = $('#batchStart');
          if (startButton) startButton.textContent = T('Останавливаю…');
          announce('Пачка остановится после текущего файла; готовые файлы войдут в архив.');
        }
      });
      batchDialogEl.addEventListener('close', () => {
        if (batchBusy) batchCancel = true;
      });
    }
    const batchList = $('#batchList');
    if (batchList) {
      batchList.addEventListener('click', (event) => {
        const remove = event.target.closest('[data-batch-remove]');
        if (!remove || batchBusy) return;
        const model = batchModel();
        batchFiles = model ? model.removeFile(batchFiles, Number(remove.dataset.batchRemove)) : batchFiles;
        renderBatchList();
        updateBatchCount();
      });
    }
    const syncBatchFormat = () => {
      const format = $('#batchFormat').value;
      const quality = ['jpeg', 'webp'].includes(format);
      $('#batchQualityField').hidden = !quality;
      if ($('#batchDpi')) {
        $('#batchDpi').disabled = format === 'webp';
        $('#batchDpi').title = format === 'webp' ? 'WebP не хранит DPI' : '';
      }
      const alpha = $('#batchAlpha');
      if (alpha) {
        alpha.disabled = format === 'jpeg' || format === 'bmp';
        if (alpha.disabled) alpha.value = 'background';
      }
      const background = $('#batchBackground');
      if (background) {
        background.disabled = alpha ? alpha.value === 'keep' && !alpha.disabled : false;
      }
    };
    $('#batchFormat').addEventListener('change', syncBatchFormat);
    if ($('#batchAlpha')) $('#batchAlpha').addEventListener('change', syncBatchFormat);
    syncBatchFormat();

    $('#savePresetBtn').addEventListener('click', openPresetDialog);
    wirePackButtons();
    $('#presetConfirm').addEventListener('click', savePresetNow);
    $('#presetCancel').addEventListener('click', () => $('#presetDialog').close());
    $('#presetSearch').addEventListener('input', (event) => {
      state.presetQuery = event.target.value;
      APP.renderPresets();
      if (state.libraryMode === 'presets' && APP.renderPresetGallery) APP.renderPresetGallery();
    });

    $('#exportConfirm').addEventListener('click', runExport);
    $('#exportCancel').addEventListener('click', () => $('#exportDialog').close());
    // Ручная правка полей снимает подсветку пресета: интерфейс не должен
    // утверждать, что активен сценарий, параметры которого уже изменены.
    const manualExportChange = () => {
      markExportPreset(null);
      updateExportFields();
    };
    ['#exportFormat', '#exportDepth', '#exportAlpha', '#exportIcc', '#exportExif', '#exportDpiSource',
      '#exportChannels', '#exportBlack', '#exportSvgMode', '#exportSvgColors',
      '#exportSvgSimplify', '#exportSvgMinRegion'].forEach((selector) => {
      const node = $(selector);
      if (node) node.addEventListener('change', manualExportChange);
    });
    $$('#exportPresets [data-export-preset]').forEach((chip) => {
      chip.addEventListener('click', () => applyExportPreset(chip.dataset.exportPreset));
    });
    $('#exportQuality').addEventListener('input', manualExportChange);
    $('#exportBackground').addEventListener('input', manualExportChange);
    $('#exportDpi').addEventListener('input', manualExportChange);
    const widthInput = $('#exportWidth');
    const heightInput = $('#exportHeight');
    widthInput.addEventListener('input', () => {
      const value = Number(widthInput.value);
      if ($('#exportKeepAspect').checked && value > 0) {
        heightInput.value = String(Math.max(1, Math.round((value * state.sourceHeight) / state.sourceWidth)));
      }
      updateExportFields();
    });
    heightInput.addEventListener('input', () => {
      const value = Number(heightInput.value);
      if ($('#exportKeepAspect').checked && value > 0) {
        widthInput.value = String(Math.max(1, Math.round((value * state.sourceWidth) / state.sourceHeight)));
      }
      updateExportFields();
    });
    $('#exportKeepAspect').addEventListener('change', updateExportFields);
    $('#exportDialog').addEventListener('close', () => {
      if (!exportBusy) currentExportSettings = readExportSettings();
    });

    $('#recoveryRestore').addEventListener('click', restoreRecovery);
    $('#recoveryDelete').addEventListener('click', discardRecovery);
    // Закрытие диалога (Esc, ✕, клик по подложке) — это отказ, а не удаление:
    // раньше здесь стирался автосейв, то есть единственная копия несохранённой
    // работы пропадала без подтверждения. Снимок удаляет только «Удалить»,
    // а отказ оставляет его до следующей сессии.
    $('#recoveryDialog').addEventListener('close', () => {
      pendingRecovery = null;
    });

    $('#focusBtn').addEventListener('click', toggleFocus);
    // В фокусе весь каркас скрыт: без этой кнопки режим превращался в ловушку.
    const focusExit = $('#focusExitBtn');
    if (focusExit) focusExit.addEventListener('click', () => setFocus(false));

    const overlay = $('#overlay');
    overlay.addEventListener('pointerdown', overlayDown);
    overlay.addEventListener('pointermove', overlayMove);
    overlay.addEventListener('pointerup', overlayUp);
    overlay.addEventListener('pointercancel', overlayUp);
    overlay.addEventListener('dblclick', (event) => {
      if (polyPending.length) {
        event.preventDefault();
        finishPolygon();
      }
    });
    document.addEventListener('keydown', maskKeydown);

    const maskSelect = $('#maskSelect');
    if (maskSelect) {
      maskSelect.addEventListener('change', () => {
        const uid = maskSelect.value;
        if (!uid) {
          maskEditUid = null;
          drawOverlay();
          return;
        }
        if (uid === 'global') {
          state.activeMaskId = null;
          maskEditUid = 'global';
          maskDrawHide = false;
          maskLassoArmed = false;
          polyPending = [];
          APP.setPage('mask');
          renderMaskPage();
          const node = $('#maskSelect');
          if (node) node.hidden = true;
          if (window.DSPRO && window.DSPRO.closeSheet) window.DSPRO.closeSheet(true);
          drawOverlay();
          announce('Маска холста');
          return;
        }
        const step = (state.pipeline || []).find((entry) => String(entry.uid) === String(uid));
        if (!step || !step.mask) return;
        maskEditUid = step.uid;
        maskDrawHide = false;
        APP.selectStep(step.uid);
        if (state.page === 'mask') APP.setPage('params');
        if (window.DSPRO && window.DSPRO.closeSheet) window.DSPRO.closeSheet(true);
        drawOverlay();
        const effect = A.effects[step.effect];
        announce(`Маска: ${effect ? effect.name : step.effect}`);
      });
      const previewSelectMask = () => {
        const uid = maskSelect.value;
        if (!uid) { previewMask(null); return; }
        if (uid === 'global') { previewMask(state.global.mask); return; }
        const step = (state.pipeline || []).find((entry) => String(entry.uid) === String(uid));
        previewMask(step && step.mask ? step.mask : null);
      };
      maskSelect.addEventListener('mouseenter', previewSelectMask);
      maskSelect.addEventListener('focus', previewSelectMask);
      maskSelect.addEventListener('mouseleave', () => previewMask(null));
      maskSelect.addEventListener('blur', () => previewMask(null));
      maskSelect.addEventListener('change', () => {
        previewMask(null);
        previewSelectMask();
      });
      refreshMaskSelect();
    }

    // i18n.js рассылает ds-language через window: слушатель на document его
    // никогда не получал, и перерисовка после смены языка не запускалась.
    window.addEventListener('ds-language', () => {
      APP.renderLibrary();
      APP.renderPresets();
      APP.updateActions();
      renderRecent();
      updateExportFields();
      updateBatchCount();
      // Маски и карточки шага собираются из строк на лету: без перерисовки
      // в EN-режиме остались бы русские подписи и старые значения.
      APP.renderParams();
      renderMaskPage();
    });
  }

  function escape() {
    if (openSheetName) {
      closeSheet();
      return;
    }
    $$('dialog[open]').forEach((dialog) => dialog.close());
    if (document.body.classList.contains('focus-mode')) setFocus(false);
  }

  function sourceChanged() {
    APP.updateActions();
    if (window.setTimeout) {
      clearTimeout(sourceChanged.timer);
      sourceChanged.timer = setTimeout(() => autoSave(), 1500);
    }
  }

  /* ------------------------------------------------------------------ init */
  let initialized = false;

  function init() {
    if (initialized) return;
    initialized = true;
    loadSettings();
    bindUi();
    bindSheets();
    initTouchCanvas();
    renderRecent();
    APP.renderPresets();
    APP.renderLibrary();
    APP.renderParams();
    APP.updateActions();
    updateTabs(state.page);
    if (store.init) store.init();
    setInterval(() => {
      if (document.visibilityState === 'visible') autoSave();
    }, AUTOSAVE_MS);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') autoSave();
    });
    setTimeout(checkRecovery, 900);
    window.addEventListener('resize', () => {
      if (!isMobile()) closeSheet(true);
      drawOverlay();
    });
  }

  window.DSPRO = {
    init,
    sourceChanged,
    renderStepOptions,
    renderGlobalMask,
    renderMaskPage,
    focusMask,
    applyMaskTool,
    previewMask,
    setMaskOutlines,
    drawOverlay,
    toggleFavorite,
    addRecentEffect,
    saveProjectDialog: openProjectDialog,
    openProjectDialog,
    openPresetDialog,
    loadProjectFile,
    newProject,
    openBatch,
    toggleFocus,
    escape,
    openSheet,
    closeSheet
  };
  window.DSEXPORT = { open: openExport, run: runExport };
  window.DSMASK = { drawOverlay };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
  else init();
})();
