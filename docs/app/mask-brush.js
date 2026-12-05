/* Dither Studio Web — Brush Mask Studio (2.6).
 *
 * Кисть и ластик по маске прямо на холсте, ручки градиентных масок, режимы
 * показа маски (Overlay / Grayscale / Mask only / Image+Mask) и операции над
 * готовой маской. Модель (штрихи, сглаживание, ручки, геометрия) не трогает DOM
 * и проверяется в node; UI живёт в браузере и не создаёт второй системы масок:
 * правится та же библиотека state.masks и те же шаги пайплайна.
 *
 * Движок: algorithms.js, maskAlphaField — штрих-капсула {x0,y0,x1,y1,r,
 * hardness,opacity,flow,erase}, r — доля короткой стороны кадра.
 */
(function (root) {
  'use strict';

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function round(value, digits) {
    const factor = Math.pow(10, digits || 0);
    return Math.round(value * factor) / factor;
  }

  /* Сглаживание траектории: экспоненциальное сглаживание по точкам, чтобы мазок
   * не дрожал от дрожания руки. Первая точка не двигается. */
  function smoothPoints(points, factor) {
    const list = Array.isArray(points) ? points.filter((point) => point && Number.isFinite(point.x) && Number.isFinite(point.y)) : [];
    if (list.length < 2) return list.map((point) => ({ x: point.x, y: point.y, pressure: point.pressure }));
    const alpha = clamp(Number(factor == null ? 0.35 : factor), 0, 0.95);
    const out = [{ x: list[0].x, y: list[0].y, pressure: list[0].pressure }];
    for (let i = 1; i < list.length; i += 1) {
      const prev = out[i - 1];
      const point = list[i];
      out.push({
        x: prev.x + (point.x - prev.x) * (1 - alpha),
        y: prev.y + (point.y - prev.y) * (1 - alpha),
        pressure: point.pressure
      });
    }
    return out;
  }

  /* Штрихи из траектории: капсулы между соседними точками. Spacing — в долях
   * радиуса: слишком частые точки не нужны, движок рисует капсулу целиком. */
  function segmentsFromPoints(points, options) {
    const opts = options || {};
    const radius = Math.max(0.0005, Number(opts.radius) || 0.02);
    const spacing = Math.max(0.05, Number(opts.spacing == null ? 0.5 : opts.spacing));
    const hardness = clamp(Number(opts.hardness == null ? 0.8 : opts.hardness), 0, 1);
    const opacity = clamp(Number(opts.opacity == null ? 1 : opts.opacity), 0, 1);
    const flow = clamp(Number(opts.flow == null ? 1 : opts.flow), 0, 1);
    const erase = Boolean(opts.erase);
    const pressure = opts.pressure !== false;
    const list = smoothPoints(points, opts.smoothing);
    const segments = [];
    if (!list.length) return segments;
    const step = Math.max(0.0015, radius * spacing);
    let last = null;
    let carried = null;
    list.forEach((point, index) => {
      const scale = pressure && point.pressure != null ? 0.4 + clamp(point.pressure, 0, 1) * 0.6 : 1;
      const r = Math.max(0.0005, radius * scale);
      if (!last) {
        last = point;
        return;
      }
      let from = carried || last;
      let distance = Math.hypot(point.x - from.x, point.y - from.y);
      if (index === list.length - 1 && distance > 0) {
        // Последний сегмент добавляем всегда: иначе короткий мазок пропадает.
        segments.push(makeSegment(from, point, r, hardness, opacity, flow, erase));
        last = point;
        carried = null;
        return;
      }
      while (distance >= step) {
        const t = step / distance;
        const next = { x: from.x + (point.x - from.x) * t, y: from.y + (point.y - from.y) * t };
        segments.push(makeSegment(from, next, r, hardness, opacity, flow, erase));
        from = next;
        distance = Math.hypot(point.x - from.x, point.y - from.y);
      }
      carried = distance > 0 ? from : null;
      last = point;
    });
    if (!segments.length && list.length > 1) {
      const first = list[0];
      const final = list[list.length - 1];
      segments.push(makeSegment(first, final, radius, hardness, opacity, flow, erase));
    }
    return segments;
  }

  function makeSegment(from, to, radius, hardness, opacity, flow, erase) {
    return {
      x0: round(clamp(from.x, 0, 1), 5),
      y0: round(clamp(from.y, 0, 1), 5),
      x1: round(clamp(to.x, 0, 1), 5),
      y1: round(clamp(to.y, 0, 1), 5),
      r: round(radius, 5),
      hardness: round(hardness, 3),
      opacity: round(opacity, 3),
      flow: round(flow, 3),
      erase: Boolean(erase)
    };
  }

  /* Расширение/сжатие кистевой маски: радиусы штрихов. Второй аргумент —
   * множитель (1.2 — шире на 20 %), чтобы операция была предсказуемой. */
  function scaleStrokes(strokes, factor) {
    const scale = Number(factor);
    if (!Number.isFinite(scale) || scale <= 0) return (strokes || []).map((stroke) => Object.assign({}, stroke));
    return (strokes || []).map((stroke) => Object.assign({}, stroke, {
      r: round(clamp((Number(stroke.r) || 0.01) * scale, 0.0005, 0.5), 5)
    }));
  }

  function clearStrokes(strokes) {
    return Array.isArray(strokes) ? [] : [];
  }

  /* Геометрия градиента из протяжки: линейный — от точки к точке, радиальный —
   * центр в начале, радиусы по вектору протяжки. */
  function gradientFromDrag(kind, start, end, options) {
    const opts = options || {};
    const from = { x: clamp(Number(start && start.x) || 0, 0, 1), y: clamp(Number(start && start.y) || 0, 0, 1) };
    const to = { x: clamp(Number(end && end.x) || 0, 0, 1), y: clamp(Number(end && end.y) || 0, 0, 1) };
    const feather = clamp(Number(opts.feather == null ? 0.25 : opts.feather), 0, 1);
    if (kind === 'radial') {
      const rx = Math.max(0.01, Math.abs(to.x - from.x));
      const ry = Math.max(0.01, Math.abs(to.y - from.y) || rx);
      return { shape: 'radial', x: round(from.x, 4), y: round(from.y, 4), rx: round(rx, 4), ry: round(ry, 4), feather, invert: Boolean(opts.invert) };
    }
    return { shape: 'linear', x1: round(from.x, 4), y1: round(from.y, 4), x2: round(to.x, 4), y2: round(to.y, 4), feather, invert: Boolean(opts.invert) };
  }

  /* Ручки маски: id, позиция в долях кадра. */
  function handlesOf(geometry) {
    if (!geometry) return [];
    if (geometry.shape === 'linear') {
      return [
        { id: 'start', x: Number(geometry.x1) || 0, y: Number(geometry.y1) || 0 },
        { id: 'end', x: Number(geometry.x2 == null ? 1 : geometry.x2), y: Number(geometry.y2) || 0 }
      ];
    }
    if (geometry.shape === 'radial') {
      const cx = Number(geometry.x) || 0.5;
      const cy = Number(geometry.y) || 0.5;
      const rx = Math.max(0.01, Math.abs(Number(geometry.rx) || 0.4));
      const ry = Math.max(0.01, Math.abs(Number(geometry.ry) || rx));
      return [
        { id: 'center', x: cx, y: cy },
        { id: 'rx', x: clamp(cx + rx, 0, 1), y: cy },
        { id: 'ry', x: cx, y: clamp(cy + ry, 0, 1) }
      ];
    }
    return [];
  }

  function hitHandle(geometry, point, tolerance) {
    const list = handlesOf(geometry);
    const limit = Number(tolerance) > 0 ? Number(tolerance) : 0.035;
    let best = null;
    let bestDistance = Infinity;
    list.forEach((handle) => {
      const distance = Math.hypot(handle.x - point.x, handle.y - point.y);
      if (distance <= limit && distance < bestDistance) {
        best = handle.id;
        bestDistance = distance;
      }
    });
    return best;
  }

  /* Перенос ручки. Возвращает новую геометрию, исходная не меняется. */
  function moveHandle(geometry, handle, point) {
    if (!geometry) return null;
    const next = Object.assign({}, geometry);
    const x = clamp(Number(point && point.x) || 0, 0, 1);
    const y = clamp(Number(point && point.y) || 0, 0, 1);
    if (geometry.shape === 'linear') {
      if (handle === 'start') { next.x1 = round(x, 4); next.y1 = round(y, 4); }
      if (handle === 'end') { next.x2 = round(x, 4); next.y2 = round(y, 4); }
      return next;
    }
    if (geometry.shape === 'radial') {
      const cx = Number(geometry.x) || 0.5;
      const cy = Number(geometry.y) || 0.5;
      if (handle === 'center') { next.x = round(x, 4); next.y = round(y, 4); }
      if (handle === 'rx') next.rx = round(Math.max(0.01, Math.abs(x - cx)), 4);
      if (handle === 'ry') next.ry = round(Math.max(0.01, Math.abs(y - cy)), 4);
      return next;
    }
    return next;
  }

  /* Какая маска правится. Порядок: маска выбранного шага → активная маска → первая
   * кистевая. Раньше первым шёл «первая кистевая», поэтому открытие студии на шаге
   * с рамкой/градиентом создавало вторую маску и перепривязывало шаг: правка уходила
   * в копию, а исходная маска оставалась в библиотеке висеть без шага. Теперь шаг
   * сохраняет свою маску, и первый мазок переводит её в кистевую (с тостом). */
  function pickMaskTarget(masks, options) {
    const opts = options || {};
    const list = Array.isArray(masks) ? masks.filter((mask) => mask && typeof mask === 'object') : [];
    const byId = (id) => {
      if (id == null || id === '') return null;
      const wanted = Number(id);
      if (!Number.isFinite(wanted)) return null;
      return list.find((mask) => Number(mask.id) === wanted) || null;
    };
    const bound = byId(opts.boundId);
    if (bound) return bound;
    const active = byId(opts.activeId);
    if (active) return active;
    // fallback:false — у шага нет своей маски: нужна новая, а не чужая из
    // библиотеки (иначе правка шага молча переезжает на маску другого шага).
    if (opts.fallback === false) return null;
    return list.find((mask) => mask.shape === 'brush') || null;
  }

  /* Размер кисти в экранных пикселях → доля короткой стороны кадра. Так кисть
   * одинаково ощущается при любом zoom: 40 px на экране = 40 px под курсором. */
  function radiusFromPixels(sizePx, width, height) {
    const short = Math.max(1, Math.min(Number(width) || 1, Number(height) || 1));
    return clamp((Number(sizePx) || 1) / 2 / short, 0.0005, 0.5);
  }

  /* Сводка для панели: сколько штрихов и какая площадь примерно закрашена. */
  function summarize(mask) {
    if (!mask) return { strokes: 0, area: 0 };
    const strokes = Array.isArray(mask.strokes) ? mask.strokes : [];
    let area = 0;
    strokes.forEach((stroke) => {
      const length = Math.hypot((stroke.x1 || 0) - (stroke.x0 || 0), (stroke.y1 || 0) - (stroke.y0 || 0));
      const r = Number(stroke.r) || 0;
      area += Math.PI * r * r + length * 2 * r;
    });
    return { strokes: strokes.length, area: Math.min(1, area) };
  }

  const api = {
    smoothPoints,
    segmentsFromPoints,
    scaleStrokes,
    clearStrokes,
    gradientFromDrag,
    handlesOf,
    hitHandle,
    moveHandle,
    pickMaskTarget,
    radiusFromPixels,
    summarize
  };

  if (typeof root.document === 'undefined' || !root.document) {
    root.DSA_MASK_BRUSH = api;
    return;
  }

  /* ------------------------------------------------------------------- UI */
  const doc = root.document;
  const S = root.DSSTUDIO;
  const el = S.el;
  const MODES = [
    ['overlay', 'Overlay'],
    ['grayscale', 'Grayscale'],
    ['mask', 'Только маска'],
    ['image', 'Кадр + маска']
  ];
  const TOOLS = [
    ['brush', 'Кисть'],
    ['eraser', 'Ластик'],
    ['linear', 'Линейный'],
    ['radial', 'Радиальный']
  ];

  const ui = {
    open: false,
    panel: null,
    overlay: null,
    target: null,
    tool: 'brush',
    size: 60,
    hardness: 0.85,
    opacity: 1,
    flow: 1,
    spacing: 0.6,
    smoothing: 0.4,
    feather: 0.25,
    mode: 'overlay',
    painting: null,
    dragging: null,
    field: null,
    fieldKey: '',
    fieldImage: null,
    fieldImageKey: '',
    syncTimer: 0
  };

  /* Нативные диалоги выходят из DOM-переводчика, поэтому строки идут через T. */
  function T(text) {
    return root.DS_I18N && typeof root.DS_I18N.t === 'function' ? root.DS_I18N.t(text) : text;
  }

  function app() {
    return root.DSAPP;
  }

  function state() {
    return app().state;
  }

  function lib() {
    return root.DSA_MASKS;
  }

  function engine() {
    return root.DSA;
  }

  function canvasNode() {
    return doc.getElementById('canvas');
  }

  function overlayNode() {
    return doc.getElementById('maskBrushOverlay');
  }

  function rectOf() {
    const canvas = canvasNode();
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    return rect;
  }

  function targetMask() {
    const list = state().masks || [];
    const found = pickMaskTarget(list, { boundId: ui.target, activeId: state().activeMaskId });
    if (found) {
      ui.target = found.id;
      return found;
    }
    return null;
  }

  /* Маска для правки: сначала маска выбранного шага, потом активная, потом первая
   * кистевая. Кнопка «Новая кистевая маска» просит create:true — иначе она молча
   * возвращала уже существующую маску и обещала новую. */
  function ensureMask(options) {
    const opts = options || {};
    const apps = app();
    const step = apps.currentStep ? apps.currentStep() : (state().pipeline.find((entry) => entry.uid === state().selected) || null);
    if (!opts.create) {
      const existing = pickMaskTarget(state().masks || [], {
        boundId: step ? step.maskId : null,
        activeId: step ? null : state().activeMaskId,
        // У шага без маски новая маска обязательна: подхватывать чужую нельзя.
        fallback: !step
      });
      if (existing) {
        ui.target = existing.id;
        return existing;
      }
    }
    const created = step ? apps.addMaskForStep(step) : apps.addMask();
    if (!created) return null;
    lib().setGeometry(created, { shape: 'brush', x: 0, y: 0, w: 1, h: 1, feather: 0, invert: false, strokes: [] });
    if (step) lib().assignToStep(step, created);
    ui.target = created.id;
    apps.pushHistory();
    apps.refreshAfterPipeline();
    return created;
  }

  function brushMasks() {
    return (state().masks || []).filter((mask) => mask && mask.shape === 'brush');
  }

  function syncOverlay() {
    const canvas = canvasNode();
    const overlay = overlayNode();
    const rect = rectOf();
    if (!canvas || !overlay || !rect) return false;
    const dpr = Math.min(2, root.devicePixelRatio || 1);
    overlay.style.left = rect.left + 'px';
    overlay.style.top = rect.top + 'px';
    overlay.style.width = rect.width + 'px';
    overlay.style.height = rect.height + 'px';
    const width = Math.max(1, Math.round(rect.width * dpr));
    const height = Math.max(1, Math.round(rect.height * dpr));
    if (overlay.width !== width || overlay.height !== height) {
      overlay.width = width;
      overlay.height = height;
      invalidateField();
    }
    return true;
  }

  /* Сброс кэшей поля: и альфа-поля, и готовой картинки в цвете режима. Один
   * вход, чтобы подпись кэша и картинка не разъехались (иначе после отмены
   * правки на экране остался бы старый кадр поля). */
  function invalidateField() {
    ui.field = null;
    ui.fieldKey = '';
    ui.fieldImageKey = '';
  }

  function fieldFor(mask, rect) {
    const key = [mask.id, mask.strokes ? mask.strokes.length : 0, Math.round(rect.width), Math.round(rect.height), mask.invert ? 1 : 0, mask.feather].join(':');
    if (ui.field && ui.fieldKey === key) return ui.field;
    const width = Math.max(8, Math.round(rect.width));
    const height = Math.max(8, Math.round(rect.height));
    let field;
    try {
      field = engine().maskAlphaField(mask, width, height);
    } catch (error) {
      field = null;
    }
    ui.field = field ? { width, height, data: field } : null;
    ui.fieldKey = key;
    return ui.field;
  }

  /* Готовая картинка поля в цвете текущего режима. Собирается один раз на
   * (маска, размер, режим) и дальше только копируется на оверлей: раньше
   * ImageData на 389k пикселей пересобирался на каждое движение указателя, и
   * мазок на 1920×1080 стоил ~120 мс вместо единиц. */
  function fieldImageFor(mask, rect, mode) {
    const field = fieldFor(mask, rect);
    if (!field) return null;
    const key = ui.fieldKey + '|' + mode;
    if (ui.fieldImage && ui.fieldImageKey === key) return ui.fieldImage;
    const canvas = ui.fieldImage || doc.createElement('canvas');
    canvas.width = field.width;
    canvas.height = field.height;
    const ctx = canvas.getContext('2d');
    const image = ctx.createImageData(field.width, field.height);
    const data = image.data;
    for (let i = 0; i < field.data.length; i += 1) {
      const alpha = field.data[i];
      const j = i * 4;
      if (mode === 'overlay') {
        data[j] = 36; data[j + 1] = 12; data[j + 2] = 22;
        data[j + 3] = Math.round((1 - alpha) * 92);
      } else if (mode === 'grayscale') {
        const value = Math.round(alpha * 255);
        data[j] = value; data[j + 1] = value; data[j + 2] = value;
        data[j + 3] = 118;
      } else {
        const value = Math.round(alpha * 255);
        data[j] = value; data[j + 1] = value; data[j + 2] = value;
        data[j + 3] = Math.round(alpha * 255);
      }
    }
    ctx.putImageData(image, 0, 0);
    ui.fieldImage = canvas;
    ui.fieldImageKey = key;
    return canvas;
  }

  function drawOverlay() {
    const overlay = overlayNode();
    if (!overlay) return;
    if (!syncOverlay()) return;
    const ctx = overlay.getContext('2d');
    const rect = rectOf();
    const dpr = Math.min(2, root.devicePixelRatio || 1);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, rect.width, rect.height);
    const mask = targetMask();
    if (!mask) return;
    if (ui.mode === 'overlay' || ui.mode === 'grayscale' || ui.mode === 'mask') {
      const image = fieldImageFor(mask, rect, ui.mode);
      if (image) ctx.drawImage(image, 0, 0, rect.width, rect.height);
    }
    // Текущий мазок рисуется поверх, чтобы линия шла за курсором без задержки.
    if (ui.painting && ui.painting.preview.length) {
      drawSegments(ctx, ui.painting.preview, rect);
    }
    if (mask.shape === 'linear' || mask.shape === 'radial') {
      const handles = handlesOf(mask);
      ctx.save();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = 'rgba(255,255,255,.9)';
      ctx.fillStyle = '#A62B58';
      if (mask.shape === 'linear') {
        ctx.beginPath();
        ctx.moveTo(handles[0].x * rect.width, handles[0].y * rect.height);
        ctx.lineTo(handles[1].x * rect.width, handles[1].y * rect.height);
        ctx.stroke();
      }
      handles.forEach((handle) => {
        ctx.beginPath();
        ctx.arc(handle.x * rect.width, handle.y * rect.height, 7, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      });
      ctx.restore();
    }
  }

  function drawSegments(ctx, segments, rect) {
    if (!segments || !segments.length) return;
    const short = Math.min(rect.width, rect.height);
    segments.forEach((segment) => {
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineWidth = Math.max(1, segment.r * 2 * short);
      ctx.globalCompositeOperation = segment.erase ? 'destination-out' : 'source-over';
      ctx.strokeStyle = 'rgba(166, 43, 88, ' + (0.28 + segment.opacity * 0.42) + ')';
      ctx.beginPath();
      ctx.moveTo(segment.x0 * rect.width, segment.y0 * rect.height);
      ctx.lineTo(segment.x1 * rect.width, segment.y1 * rect.height);
      ctx.stroke();
      ctx.restore();
    });
  }

  function pointOf(event) {
    const rect = rectOf();
    if (!rect) return null;
    return {
      x: clamp((event.clientX - rect.left) / rect.width, 0, 1),
      y: clamp((event.clientY - rect.top) / rect.height, 0, 1),
      pressure: event.pointerType === 'pen' && event.pressure > 0 ? event.pressure : null
    };
  }

  function onPointerDown(event) {
    if (!ui.open || !ui.overlay) return;
    // Холст мог переехать (прокрутка, resize, панель): сначала выравниваем
    // оверлей, иначе превью мазка рисуется со сдвигом. Кэш поля не сбрасываем:
    // он привязан к размеру холста, а не к его позиции.
    syncOverlay();
    const point = pointOf(event);
    if (!point) return;
    const mask = targetMask();
    if (!mask) return;
    const rect = rectOf();
    // Захват указателя не обязателен для рисования: если браузер отказал
    // (указатель уже отпущен, событие синтетическое), мазок всё равно должен
    // начаться — иначе кнопка «молчит» без причины.
    try {
      ui.overlay.setPointerCapture(event.pointerId);
    } catch (error) {
      /* без захвата: pointerup придёт на оверлей, пока курсор над ним */
    }
    event.preventDefault();
    // Ручки градиента проверяются раньше «новой протяжки»: иначе при активном
    // инструменте «Линейный»/«Радиальный» перетаскивание ручки начинало новый
    // градиент, и ручки маски были недоступны вовсе.
    const handle = hitHandle(mask, point, 9 / Math.min(rect.width, rect.height));
    if (handle) {
      ui.dragging = { handle, maskId: mask.id, moved: false };
      drawOverlay();
      return;
    }
    if (ui.tool === 'linear' || ui.tool === 'radial') {
      ui.dragging = { kind: ui.tool, start: point, point };
      drawOverlay();
      return;
    }
    const radius = radiusFromPixels(ui.size, rect.width, rect.height);
    ui.painting = {
      points: [point],
      preview: [],
      radius,
      rect,
      erase: ui.tool === 'eraser',
      base: (mask.strokes || []).slice()
    };
    drawOverlay();
  }

  function onPointerMove(event) {
    if (!ui.open) return;
    const point = pointOf(event);
    if (!point) return;
    const mask = targetMask();
    if (ui.dragging && mask) {
      if (ui.dragging.handle) {
        const next = moveHandle(mask, ui.dragging.handle, point);
        lib().setGeometry(mask, Object.assign({}, next, { shape: mask.shape }));
        ui.dragging.moved = true;
        invalidateField();
        drawOverlay();
      } else if (ui.dragging.kind) {
        ui.dragging.point = point;
        drawOverlay();
        const rect = rectOf();
        const ctx = ui.overlay.getContext('2d');
        const dpr = Math.min(2, root.devicePixelRatio || 1);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        const from = ui.dragging.start;
        const to = point;
        ctx.save();
        const grad = ctx.createLinearGradient(from.x * rect.width, from.y * rect.height, to.x * rect.width, to.y * rect.height);
        grad.addColorStop(0, 'rgba(166,43,88,.55)');
        grad.addColorStop(1, 'rgba(166,43,88,0)');
        ctx.fillStyle = grad;
        if (ui.dragging.kind === 'linear') {
          ctx.fillRect(0, 0, rect.width, rect.height);
        } else {
          const rx = Math.abs(to.x - from.x) * rect.width;
          const ry = Math.abs(to.y - from.y) * rect.height || rx;
          ctx.beginPath();
          ctx.ellipse(from.x * rect.width, from.y * rect.height, Math.max(1, rx), Math.max(1, ry), 0, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
      return;
    }
    if (!ui.painting) return;
    // Слишком частые события не нужны: движок соединяет точки капсулами.
    const last = ui.painting.points[ui.painting.points.length - 1];
    if (last && Math.hypot(point.x - last.x, point.y - last.y) * Math.min(ui.painting.rect.width, ui.painting.rect.height) < 1.5) return;
    ui.painting.points.push(point);
    const radius = ui.painting.radius;
    const from = last || point;
    const segment = {
      x0: from.x, y0: from.y, x1: point.x, y1: point.y,
      r: radius, hardness: ui.hardness, opacity: ui.opacity, flow: ui.flow, erase: ui.painting.erase
    };
    ui.painting.preview.push(segment);
    drawOverlay();
  }

  function onPointerUp(event) {
    if (!ui.open) return;
    if (ui.overlay && ui.overlay.hasPointerCapture && ui.overlay.hasPointerCapture(event.pointerId)) {
      ui.overlay.releasePointerCapture(event.pointerId);
    }
    const mask = targetMask();
    if (!mask) {
      ui.painting = null;
      ui.dragging = null;
      return;
    }
    if (ui.dragging) {
      const rect = rectOf();
      const apps = app();
      if (ui.dragging.kind) {
        const geometry = gradientFromDrag(ui.dragging.kind, ui.dragging.start, ui.dragging.point, { feather: ui.feather });
        lib().setGeometry(mask, geometry);
        if (mask.shape !== geometry.shape) {
          // shape уже записан setGeometry; сбрасываем кэш и перерисовываем панель
          refreshPanel();
        }
        lib().syncFromLibrary(state().masks, state().pipeline, mask.id);
        apps.pushHistory();
        apps.refreshAfterPipeline();
        invalidateField();
        ui.tool = geometry.shape === 'radial' ? 'radial' : 'linear';
        refreshPanel();
      } else if (ui.dragging.moved) {
        lib().syncFromLibrary(state().masks, state().pipeline, mask.id);
        apps.pushHistory();
        apps.refreshAfterPipeline();
        invalidateField();
      }
      ui.dragging = null;
      drawOverlay();
      return;
    }
    if (!ui.painting) return;
    const painting = ui.painting;
    ui.painting = null;
    if (mask.shape !== 'brush' && (mask.strokes || []).length === 0) {
      S.toast('Маска «' + mask.name + '» станет кистевой: рамка/градиент заменяются штрихами');
    }
    const segments = segmentsFromPoints(painting.points, {
      radius: painting.radius,
      spacing: ui.spacing,
      hardness: ui.hardness,
      opacity: ui.opacity,
      flow: ui.flow,
      smoothing: ui.smoothing,
      erase: painting.erase
    });
    if (!segments.length) {
      drawOverlay();
      return;
    }
    const strokes = (mask.strokes || []).slice();
    segments.forEach((segment) => strokes.push(segment));
    lib().setGeometry(mask, {
      shape: 'brush',
      x: 0,
      y: 0,
      w: 1,
      h: 1,
      feather: 0,
      invert: Boolean(mask.invert),
      strokes
    });
    lib().syncFromLibrary(state().masks, state().pipeline, mask.id);
    app().pushHistory();
    app().refreshAfterPipeline();
    invalidateField();
    refreshPanel();
    drawOverlay();
  }

  /* ---------------------------------------------------------------- панель */
  const TEXT = {
    title: 'Mask Studio',
    hint: 'Рисуйте по холсту. Размер кисти — в экранных пикселях, поэтому zoom не меняет ощущение.',
    newMask: 'Новая кистевая маска',
    undo: 'Отменить',
    clear: 'Очистить',
    done: 'Готово',
    delete: 'Удалить маску',
    empty: 'Нет кистевой маски — создайте её кнопкой выше.'
  };

  function buildPanel() {
    if (ui.panel) return ui.panel;
    const panel = el('section', {
      class: 'mb-panel',
      id: 'maskBrushPanel',
      role: 'dialog',
      'aria-label': 'Brush Mask Studio'
    });
    const head = el('div', { class: 'mb-head' }, [
      el('h2', { class: 'mb-title', text: TEXT.title }),
      el('button', { class: 'icon-btn', type: 'button', id: 'mbClose', 'aria-label': 'Закрыть', html: '✕' })
    ]);
    const body = el('div', { class: 'mb-body' });
    panel.appendChild(head);
    panel.appendChild(body);
    doc.body.appendChild(panel);
    ui.panel = panel;
    panel.querySelector('#mbClose').addEventListener('click', () => close());
    S.css('mask-brush', [
      // Панель прижата к правому нижнему углу: по центру холста она перекрывала
      // рабочую зону, и мазок в середину кадра не рисовался вовсе (курсор попадал
      // в панель). На телефоне — прежний нижний лист на всю ширину.
      '.mb-panel{position:fixed;right:16px;bottom:16px;left:auto;transform:none;z-index:140;width:min(404px,calc(100vw - 24px));max-height:min(50vh,520px);overflow:auto;background:var(--ds-paper);border:1px solid var(--ds-line);border-radius:var(--ds-r-lg);box-shadow:var(--ds-shadow-3);padding:var(--ds-4) var(--ds-5);display:flex;flex-direction:column;gap:var(--ds-4);font:var(--ds-fs-sm)/var(--ds-lh) var(--ds-font);color:var(--ds-ink)}',
      '.mb-head{display:flex;align-items:center;justify-content:space-between;gap:var(--ds-3)}',
      '.mb-title{margin:0;font:600 var(--ds-fs-lg)/var(--ds-lh-tight) var(--ds-font)}',
      '.mb-body{display:flex;flex-direction:column;gap:var(--ds-3)}',
      '.mb-row{display:flex;flex-wrap:wrap;align-items:center;gap:var(--ds-3)}',
      '.mb-chips{display:flex;gap:var(--ds-2);flex-wrap:wrap}',
      '.mb-note{color:var(--ds-ink-2);font-size:var(--ds-fs-xs)}',
      '.mb-panel .s26-field input[type=range]{width:104px}',
      '.mb-panel select{min-height:var(--h-ctl);border:1px solid var(--ds-line);border-radius:var(--ds-r-sm);background:var(--ds-paper);color:var(--ds-ink);font:var(--ds-fs-sm)/var(--ds-lh) var(--ds-font);padding:0 var(--ds-3)}',
      '#maskBrushOverlay{position:fixed;z-index:60;cursor:crosshair;touch-action:none;border-radius:2px}',
      'body.mb-active #canvas{cursor:crosshair}',
      // 1024 px — порог, за которым панель 404 px ещё не накрывает центр кадра.
      '@media (max-width:1023px){.mb-panel{left:0;right:0;bottom:0;width:100vw;max-height:56vh;border-radius:var(--ds-r-lg) var(--ds-r-lg) 0 0}}',
      '@media (max-width:640px){.mb-panel{bottom:0;width:100vw;max-height:64vh;border-radius:var(--ds-r-lg) var(--ds-r-lg) 0 0}.mb-panel .s26-field select,.mb-panel .mb-chips button{min-height:44px}}'
    ].join('\n'));
    return panel;
  }

  function field(labelText, input) {
    const label = el('label', { class: 's26-field' }, [el('span', { text: labelText }), input]);
    return label;
  }

  function rangeInput(min, max, step, value, onInput) {
    const input = el('input', { type: 'range', min: String(min), max: String(max), step: String(step) });
    input.value = String(value);
    const valueNode = el('span', { class: 's26-value', text: String(value) });
    input.addEventListener('input', () => {
      valueNode.textContent = input.value;
      onInput(Number(input.value));
    });
    const wrap = el('span', { class: 'mb-range' }, [input, valueNode]);
    return wrap;
  }

  function refreshPanel() {
    const panel = buildPanel();
    const body = panel.querySelector('.mb-body');
    body.textContent = '';
    const mask = targetMask();

    const select = el('select', { id: 'mbMaskSelect', 'aria-label': 'Маска' });
    const SHAPE_LABEL = { brush: 'кисть', linear: 'градиент', radial: 'радиус', rect: 'рамка', ellipse: 'эллипс', poly: 'контур', group: 'объединённая' };
    (state().masks || []).forEach((item) => {
      const option = el('option', { text: item.name + ' — ' + (SHAPE_LABEL[item.shape] || item.shape) + (item.shape === 'brush' ? ' (' + ((item.strokes || []).length) + ')' : '') });
      option.value = String(item.id);
      if (mask && item.id === mask.id) option.selected = true;
      select.appendChild(option);
    });
    if (!mask) {
      const option = el('option', { text: '— нет —' });
      option.value = '';
      select.appendChild(option);
    }
    select.addEventListener('change', () => {
      ui.target = select.value ? Number(select.value) : null;
      invalidateField();
      drawOverlay();
      refreshPanel();
    });
    const createBtn = el('button', { type: 'button', class: 'btn secondary tiny', text: TEXT.newMask });
    createBtn.addEventListener('click', () => {
      ui.target = null;
      ensureMask({ create: true });
      invalidateField();
      drawOverlay();
      refreshPanel();
    });
    body.appendChild(el('div', { class: 'mb-row' }, [select, createBtn]));

    const tools = el('div', { class: 'mb-chips' });
    TOOLS.forEach(([id, label]) => {
      const chip = el('button', { type: 'button', class: 's26-chip', text: label });
      chip.setAttribute('aria-pressed', ui.tool === id ? 'true' : 'false');
      chip.addEventListener('click', () => {
        ui.tool = id;
        if (id === 'linear' || id === 'radial') {
          // Маску берём заново: undo мог пересоздать записи библиотеки, и
          // захваченная при отрисовке ссылка стала бы «мёртвой».
          const current = targetMask();
          if (current) {
            if (current.strokes && current.strokes.length) {
              S.toast('Градиент заменит штрихи маски — отмена кнопкой «Отменить»');
            }
            lib().setGeometry(current, Object.assign({ shape: id, feather: ui.feather, invert: Boolean(current.invert) }, gradientDefault(id)));
            lib().syncFromLibrary(state().masks, state().pipeline, current.id);
            app().pushHistory();
            app().refreshAfterPipeline();
            invalidateField();
            drawOverlay();
          }
        }
        refreshPanel();
      });
      tools.appendChild(chip);
    });
    body.appendChild(tools);

    if (ui.tool === 'brush' || ui.tool === 'eraser') {
      body.appendChild(field('Размер (px)', rangeInput(4, 240, 2, ui.size, (value) => { ui.size = value; })));
      body.appendChild(field('Жёсткость', rangeInput(0, 1, 0.05, ui.hardness, (value) => { ui.hardness = value; })));
      body.appendChild(field('Непрозрачность', rangeInput(0.05, 1, 0.05, ui.opacity, (value) => { ui.opacity = value; })));
      body.appendChild(field('Поток', rangeInput(0.05, 1, 0.05, ui.flow, (value) => { ui.flow = value; })));
      body.appendChild(field('Интервал', rangeInput(0.1, 2, 0.1, ui.spacing, (value) => { ui.spacing = value; })));
      body.appendChild(field('Сглаживание', rangeInput(0, 0.9, 0.05, ui.smoothing, (value) => { ui.smoothing = value; })));
    } else {
      body.appendChild(field('Растушёвка', rangeInput(0, 1, 0.05, ui.feather, (value) => {
        ui.feather = value;
        const current = targetMask();
        if (current) {
          lib().setGeometry(current, Object.assign({}, current, { feather: value }));
          invalidateField();
          drawOverlay();
        }
      })));
    }

    const modeSelect = el('select', { id: 'mbMode', 'aria-label': 'Показ маски' });
    MODES.forEach(([id, label]) => {
      const option = el('option', { text: label });
      option.value = id;
      if (id === ui.mode) option.selected = true;
      modeSelect.appendChild(option);
    });
    modeSelect.addEventListener('change', () => {
      ui.mode = modeSelect.value;
      drawOverlay();
    });
    const invert = el('button', { type: 'button', class: 'btn ghost tiny', text: mask && mask.invert ? 'Инверсия: вкл' : 'Инверсия' });
    invert.addEventListener('click', () => {
      const current = targetMask();
      if (!current) return;
      lib().setGeometry(current, Object.assign({}, current, { invert: !current.invert }));
      lib().syncFromLibrary(state().masks, state().pipeline, current.id);
      app().pushHistory();
      app().refreshAfterPipeline();
      invalidateField();
      refreshPanel();
      drawOverlay();
    });
    const scaleBtn = (label, factor) => {
      const button = el('button', { type: 'button', class: 'btn ghost tiny', text: label });
      button.addEventListener('click', () => {
        const current = targetMask();
        if (!current || current.shape !== 'brush') return;
        lib().setGeometry(current, Object.assign({}, current, { strokes: scaleStrokes(current.strokes || [], factor) }));
        lib().syncFromLibrary(state().masks, state().pipeline, current.id);
        app().pushHistory();
        app().refreshAfterPipeline();
        invalidateField();
        refreshPanel();
        drawOverlay();
      });
      return button;
    };
    const row = el('div', { class: 'mb-row' }, [
      field('Показ', modeSelect),
      invert,
      scaleBtn('Шире', 1.2),
      scaleBtn('Уже', 1 / 1.2)
    ]);
    body.appendChild(row);

    const actions = el('div', { class: 'mb-row' });
    const undo = el('button', { type: 'button', class: 'btn ghost tiny', text: TEXT.undo });
    undo.addEventListener('click', () => {
      const button = doc.getElementById('undoBtn');
      if (button && !button.disabled) button.click();
      else S.toast('Нечего отменять');
      root.setTimeout(() => { invalidateField(); refreshPanel(); drawOverlay(); }, 60);
    });
    const clear = el('button', { type: 'button', class: 'btn ghost tiny', text: TEXT.clear });
    clear.addEventListener('click', () => {
      const current = targetMask();
      if (!current || !(current.strokes || []).length) return;
      if (!root.confirm(T('Очистить все штрихи маски') + ' «' + current.name + '»? ' + T('Отмена — кнопкой «Вернуть».'))) return;
      lib().setGeometry(current, Object.assign({}, current, { strokes: [] }));
      lib().syncFromLibrary(state().masks, state().pipeline, current.id);
      app().pushHistory();
      app().refreshAfterPipeline();
      invalidateField();
      refreshPanel();
      drawOverlay();
    });
    const remove = el('button', { type: 'button', class: 'btn ghost tiny', text: TEXT.delete });
    remove.addEventListener('click', () => {
      const current = targetMask();
      if (!current) return;
      if (!root.confirm(T('Удалить маску') + ' «' + current.name + '»? ' + T('Шаги, которые её использовали, останутся без маски.'))) return;
      const L = lib();
      const apps = app();
      const entry = L.findMask(state().masks, current.id);
      if (entry) {
        state().masks = (state().masks || []).filter((item) => item.id !== entry.id);
        (state().pipeline || []).forEach((step) => {
          if (step.maskId === entry.id) {
            step.maskId = null;
            step.mask = null;
          }
        });
        state().selectedMasks = (state().selectedMasks || []).filter((id) => id !== entry.id);
        if (state().activeMaskId === entry.id) state().activeMaskId = null;
        apps.pushHistory();
        apps.refreshAfterPipeline();
      }
      ui.target = null;
      invalidateField();
      refreshPanel();
      drawOverlay();
    });
    const done = el('button', { type: 'button', class: 'btn accent tiny', text: TEXT.done });
    done.addEventListener('click', () => close());
    actions.appendChild(undo);
    actions.appendChild(clear);
    actions.appendChild(remove);
    actions.appendChild(done);
    body.appendChild(actions);

    const summary = summarize(mask);
    body.appendChild(el('p', {
      class: 'mb-note',
      text: mask
        ? 'Маска «' + mask.name + '»: ' + summary.strokes + ' штрих(ов), покрытие ≈ ' + Math.round(summary.area * 100) + ' %. ' + TEXT.hint
        : TEXT.empty
    }));
  }

  function gradientDefault(kind) {
    if (kind === 'radial') return { shape: 'radial', x: 0.5, y: 0.5, rx: 0.35, ry: 0.35, feather: ui.feather, invert: false };
    return { shape: 'linear', x1: 0, y1: 0, x2: 1, y2: 0, feather: ui.feather, invert: false };
  }

  function mountOverlay() {
    if (overlayNode()) return overlayNode();
    const overlay = el('canvas', { id: 'maskBrushOverlay', 'aria-label': 'Редактирование маски на холсте' });
    overlay.addEventListener('pointerdown', onPointerDown);
    overlay.addEventListener('pointermove', onPointerMove);
    overlay.addEventListener('pointerup', onPointerUp);
    overlay.addEventListener('pointercancel', onPointerUp);
    doc.body.appendChild(overlay);
    return overlay;
  }

  function open() {
    if (!S.requireSource()) return null;
    // Стартовый экран перекрывает холст: кисть без него, иначе пользователь
    // рисует «в пустоту» за панелью старта.
    if (root.DSA_START && root.DSA_START.isVisible && root.DSA_START.isVisible()) {
      root.DSA_START.hide(true);
    }
    if (ui.open) {
      close();
      return null;
    }
    const mask = ensureMask();
    if (!mask) {
      S.toast('Не удалось создать кистевую маску', 'err');
      return null;
    }
    ui.target = mask.id;
    ui.open = true;
    doc.body.classList.add('mb-active');
    ui.overlay = mountOverlay();
    refreshPanel();
    drawOverlay();
    ui.syncTimer = root.setInterval(() => {
      if (!ui.open) return;
      const rect = rectOf();
      if (!rect) return;
      const key = [Math.round(rect.left), Math.round(rect.top), Math.round(rect.width), Math.round(rect.height)].join(':');
      if (key === ui.lastRect) return;
      ui.lastRect = key;
      if (syncOverlay()) drawOverlay();
    }, 320);
    // Мазок — это правка шага: маска должна быть у выбранного шага.
    S.announce('Mask Studio: кисть по холсту, штрихи без Ctrl+Z можно отменить кнопкой «Отменить»');
    return ui.panel;
  }

  function close() {
    if (!ui.open) return;
    ui.open = false;
    ui.painting = null;
    ui.dragging = null;
    doc.body.classList.remove('mb-active');
    if (ui.syncTimer) {
      root.clearInterval(ui.syncTimer);
      ui.syncTimer = 0;
    }
    const overlay = overlayNode();
    if (overlay) overlay.remove();
    ui.overlay = null;
    invalidateField();
    if (ui.panel) ui.panel.remove();
    ui.panel = null;
  }

  root.DSA_MASK_BRUSH = Object.assign(api, { open, close, isOpen: () => ui.open });

  if (S && S.registerModule) {
    S.registerModule({
      id: 'mask-studio',
      title: 'Brush Mask Studio',
      description: 'Кисть и ластик по маске на холсте, градиенты и режимы показа.',
      icon: '✎',
      order: 30,
      open: () => open()
    });
  }
})(typeof self !== 'undefined' ? self : this);
