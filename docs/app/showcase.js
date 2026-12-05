/* Dither Studio Web — 2.6: Project Showcase.
 *
 * Красивая карточка работы для соцсетей и портфолио. Карточка рисуется
 * заново на canvas 2D (это не скриншот интерфейса): модуль знает шаблоны
 * «до/после», сетку 2×2, пайплайн, полосу палитры и постер, считает
 * геометрию в пикселях и раскладывает изображения с вписыванием contain —
 * без обрезки краёв блоков.
 *
 * Слои:
 *   1. чистая модель (window.DSA_SHOWCASE): TEMPLATES, SIZES, layout(),
 *      compose(), палитра из шагов/результата, список эффектов. Ни DOM,
 *      ни сети — поэтому модель проверяется в node (tests/web/showcase.test.cjs);
 *   2. рабочая область DSSTUDIO (id 'showcase', order 50): шаблоны, поля
 *      названия и описания, размер, необязательная подпись «Dither Studio»,
 *      выгрузка PNG и JPEG 0.92.
 *
 * Данные: исходник — DSSTUDIO.sourceImage(1400), результат — DSSTUDIO.previewImage()
 * (ImageData текущего превью) или DSA.applyPipeline на уменьшенном исходнике;
 * промежуточные варианты для сетки — первые три шага пайплайна по порядку.
 *
 * Ограничения: без зависимостей и сборки, без inline <script>, без сетевых
 * запросов и внешних шрифтов (system-ui / Segoe UI), стили — DSSTUDIO.css()
 * на токенах design.css.
 */
(function (root) {
  'use strict';

  const doc = root.document || null;

  /* --------------------------------------------------------------- токены */
  /* Значения дублируют design.css: canvas не умеет var(--ds-*), поэтому
   * модель хранит те же цвета и семейства шрифтов явно. */
  const FONT = '"Segoe UI", system-ui, -apple-system, "Helvetica Neue", sans-serif';
  const MONO = '"Cascadia Mono", "Consolas", "Lucida Console", monospace';

  const C = {
    ink: '#1F1519',
    ink2: '#5A454D',
    ink3: '#7A6169',
    paper: '#FCFAFB',
    paper2: '#F6F1F3',
    paper3: '#EDE5E8',
    mat: '#E7E1E4',
    line: '#DCD1D6',
    rose: '#A62B58'
  };

  /* -------------------------------------------------------------- шаблоны */
  const TEMPLATES = [
    { id: 'before_after', title: 'До / после', note: 'Исходник слева, результат справа.' },
    { id: 'grid', title: 'Сетка 2×2', note: 'Исходник и три промежуточных варианта.' },
    { id: 'pipeline', title: 'Pipeline', note: 'Крупный результат и список эффектов.' },
    { id: 'palette', title: 'Палитра', note: 'Результат и полоса цветов из шагов.' },
    { id: 'poster', title: 'Постер', note: 'Результат в рамке, название и подпись.' }
  ];

  const SIZES = [
    { id: 'wide', width: 1200, height: 800, label: '1200 × 800' },
    { id: 'portrait', width: 1080, height: 1350, label: '1080 × 1350' },
    { id: 'hd', width: 1600, height: 900, label: '1600 × 900' }
  ];

  const DEFAULT_PALETTE = ['#1F1519', '#5A454D', '#A62B58', '#DCD1D6', '#F6F1F3'];
  const MAX_EFFECTS = 8;

  /* Подписи на самой карточке: русский — язык проекта по умолчанию, английский
   * включается, когда интерфейс приложения переключён (DS_I18N.language). */
  const LABELS = {
    ru: {
      source: 'Исходник',
      result: 'Результат',
      step: (index) => 'Шаг ' + index,
      untitled: 'Без названия',
      emptyStack: 'Стек пуст — эффекты не применялись',
      noFrame: 'нет кадра'
    },
    en: {
      source: 'Source',
      result: 'Result',
      step: (index) => 'Step ' + index,
      untitled: 'Untitled',
      emptyStack: 'Empty stack — no effects applied',
      noFrame: 'no frame'
    }
  };

  function labelsOf(lang) {
    return lang === 'en' ? LABELS.en : LABELS.ru;
  }

  /* --------------------------------------------------------------- утилиты */
  function clamp(value, lo, hi) {
    const number = Number(value);
    if (!Number.isFinite(number)) return lo;
    return Math.max(lo, Math.min(hi, number));
  }

  function normHex(value) {
    const text = String(value == null ? '' : value).trim();
    if (/^#[0-9a-f]{6}$/i.test(text)) return text.toUpperCase();
    if (/^#[0-9a-f]{3}$/i.test(text)) {
      return ('#' + text.slice(1).split('').map((ch) => ch + ch).join('')).toUpperCase();
    }
    if (/^[0-9a-f]{6}$/i.test(text)) return '#' + text.toUpperCase();
    return null;
  }

  function hexToRgb(hex) {
    const value = normHex(hex) || '#000000';
    return [
      parseInt(value.slice(1, 3), 16),
      parseInt(value.slice(3, 5), 16),
      parseInt(value.slice(5, 7), 16)
    ];
  }

  function rgbToHex(red, green, blue) {
    const cell = (number) => clamp(Math.round(number), 0, 255).toString(16).padStart(2, '0');
    return ('#' + cell(red) + cell(green) + cell(blue)).toUpperCase();
  }

  function parseHexList(value) {
    return String(value == null ? '' : value)
      .split(/[^#0-9a-fA-F]+/)
      .map(normHex)
      .filter(Boolean);
  }

  function pushUnique(list, hex) {
    if (hex && list.indexOf(hex) < 0) list.push(hex);
    return list;
  }

  function pad2(value) {
    return String(value).padStart(2, '0');
  }

  function nameOf(entry) {
    if (typeof entry === 'string') return entry.trim();
    if (entry && entry.name) return String(entry.name).trim();
    return '';
  }

  /* Имя проекта по умолчанию — имя файла без расширения. */
  function projectName(name) {
    const raw = String(name == null ? '' : name).split(/[\\/]/).pop() || '';
    const base = raw.replace(/\.[a-z0-9]{1,5}$/i, '').replace(/[_\s]+/g, ' ').trim();
    return base.slice(0, 72) || 'Без названия';
  }

  /* ---------------------------------------------------- эффекты пайплайна */
  /* Список эффектов берётся только из шагов, которые реально есть в стеке и
   * есть в реестре DSA. Неизвестный id (старый проект, чужая сборка) молча
   * пропускается: карточка не должна падать из-за него. */
  function effectList(steps, registry) {
    const lib = registry || root.DSA || null;
    const defs = (lib && lib.effects) || {};
    const resolve = (lib && typeof lib.resolveEffect === 'function')
      ? lib.resolveEffect
      : (id) => id;
    const out = [];
    const seen = new Set();
    (Array.isArray(steps) ? steps : []).forEach((step) => {
      if (!step || !step.effect || step.enabled === false) return;
      const id = resolve(step.effect);
      const def = defs[id];
      if (!def || !def.name || seen.has(id)) return;
      seen.add(id);
      out.push({ id, name: def.name, category: def.category || '' });
    });
    return out;
  }

  function effectNames(steps, registry) {
    return effectList(steps, registry).map((item) => item.name).slice(0, MAX_EFFECTS);
  }

  /* --------------------------------------------------------------- палитра */
  const HEXISH_KEY = /(palette|colou?rs?|ink|paper|tint|tone|accent|swatch)/i;

  /* Hex из шагов: именованная палитра из реестра DSA (DSA.palettes), список
   * hex в custom_palette, отдельные цветовые параметры (ink, paper, color). */
  function paletteFromSteps(steps, options) {
    const opts = options || {};
    const lib = opts.registry || root.DSA || null;
    const tables = (lib && lib.palettes) || {};
    const out = [];
    (Array.isArray(steps) ? steps : []).forEach((step) => {
      if (!step || !step.params || step.enabled === false) return;
      Object.keys(step.params).forEach((key) => {
        if (!HEXISH_KEY.test(key)) return;
        const value = step.params[key];
        if (typeof value !== 'string') return;
        const direct = parseHexList(value);
        if (direct.length) {
          direct.forEach((hex) => pushUnique(out, hex));
          return;
        }
        const named = tables[value.trim()];
        if (Array.isArray(named)) named.forEach((hex) => pushUnique(out, normHex(hex)));
      });
    });
    return out;
  }

  /* Простое квантование по корзинам RGB (4 бита на канал) с отбраковкой
   * близких оттенков: «пять цветов кадра», а не пять почти одинаковых
   * градиентных ступеней. */
  function quantize(image, count) {
    const limit = Math.round(clamp(count || 5, 2, 16));
    const data = image && image.data;
    if (!data || data.length < 4) return [];
    const buckets = new Map();
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] < 8) continue;
      const red = data[i];
      const green = data[i + 1];
      const blue = data[i + 2];
      const key = ((red >> 4) << 8) | ((green >> 4) << 4) | (blue >> 4);
      const bucket = buckets.get(key);
      if (bucket) {
        bucket.r += red;
        bucket.g += green;
        bucket.b += blue;
        bucket.n += 1;
      } else {
        buckets.set(key, { key, r: red, g: green, b: blue, n: 1 });
      }
    }
    const sorted = Array.from(buckets.values()).sort((a, b) => (b.n - a.n) || (a.key - b.key));
    const picked = [];
    const close = [];
    for (let index = 0; index < sorted.length; index += 1) {
      const bucket = sorted[index];
      const color = {
        r: Math.round(bucket.r / bucket.n),
        g: Math.round(bucket.g / bucket.n),
        b: Math.round(bucket.b / bucket.n)
      };
      color.hex = rgbToHex(color.r, color.g, color.b);
      const near = picked.some((other) => colorDistance(other, color) < 34);
      if (near) close.push(color.hex);
      else picked.push(color);
      if (picked.length >= limit) break;
    }
    if (picked.length < limit) {
      close.forEach((hex) => {
        if (picked.length < limit && !picked.some((color) => color.hex === hex)) {
          const rgb = hexToRgb(hex);
          picked.push({ r: rgb[0], g: rgb[1], b: rgb[2], hex });
        }
      });
    }
    return picked.map((color) => color.hex).slice(0, limit);
  }

  function colorDistance(a, b) {
    const dr = a.r - b.r;
    const dg = a.g - b.g;
    const db = a.b - b.b;
    return Math.sqrt(dr * dr + dg * dg + db * db);
  }

  /* Палитра карточки: сначала hex из шагов, затем (если не хватает) квантование
   * результата, затем нейтральная подложка бренда — всегда ровно count цветов. */
  function palette(steps, image, options) {
    const opts = options || {};
    const count = Math.round(clamp(opts.count || 5, 2, 8));
    const result = paletteFromSteps(steps, opts).slice(0, count);
    if (result.length < count && image && image.data) {
      quantize(image, count * 2).forEach((hex) => {
        if (result.length < count) pushUnique(result, hex);
      });
    }
    (opts.fallback || DEFAULT_PALETTE).forEach((hex) => {
      if (result.length < count) pushUnique(result, normHex(hex));
    });
    return result.slice(0, count);
  }

  /* --------------------------------------------------------------- метрики */
  function sizeOf(options) {
    const opts = options || {};
    if (opts.width && opts.height) {
      return {
        width: Math.round(clamp(opts.width, 240, 4096)),
        height: Math.round(clamp(opts.height, 240, 4096))
      };
    }
    const preset = SIZES.find((item) => item.id === opts.size) || SIZES[0];
    return { width: preset.width, height: preset.height };
  }

  /* Отступы и типографика в px — единая шкала для всех шаблонов. */
  function metrics(width) {
    const w = Math.max(240, Math.round(width));
    return {
      margin: Math.round(w * 0.06),
      gap: Math.round(w * 0.023),
      titleSize: Math.round(w * 0.0375),
      leadSize: Math.round(w * 0.017),
      metaSize: Math.round(w * 0.014),
      smallSize: Math.round(w * 0.0125)
    };
  }

  /* Блок под кадр: если известна пропорция кадра (options.aspect), высота
   * блока подгоняется под неё — тогда contain не оставляет широких полей и
   * карточка выглядит плотной. Без пропорции блок занимает всё место. */
  function fitHeight(width, height, aspect) {
    const ratio = Number(aspect);
    if (!Number.isFinite(ratio) || ratio <= 0) return height;
    return Math.min(height, Math.round(width / ratio));
  }

  function estimateLines(text, width, size) {
    const value = String(text == null ? '' : text);
    if (!value.trim()) return 0;
    const perChar = Math.max(4, size * 0.52);
    const perLine = Math.max(6, Math.floor(width / perChar));
    return value.split('\n').reduce((total, line) => total + Math.max(1, Math.ceil(line.length / perLine)), 0);
  }

  /* ---------------------------------------------------------------- блоки */
  function textBlock(value, x, y, w, h, size, weight, color, extra) {
    const block = {
      kind: 'text',
      x: Math.round(x),
      y: Math.round(y),
      w: Math.round(w),
      h: Math.round(h),
      text: String(value == null ? '' : value),
      size: Math.round(size),
      weight: weight || 400,
      color: color || C.ink,
      font: FONT
    };
    if (extra) Object.keys(extra).forEach((key) => { block[key] = extra[key]; });
    return block;
  }

  function ruleBlock(x, y, w, h, color) {
    return { kind: 'rule', x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h), color: color || C.rose };
  }

  function imageBlock(slot, x, y, w, h, extra) {
    const block = { kind: 'image', slot, x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h) };
    if (extra) Object.keys(extra).forEach((key) => { block[key] = extra[key]; });
    return block;
  }

  function swatchBlock(hex, x, y, w, h) {
    return { kind: 'swatch', x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h), color: normHex(hex) || C.paper3 };
  }

  function within(block, width, height) {
    const x = clamp(block.x, 0, Math.max(0, width - 1));
    const y = clamp(block.y, 0, Math.max(0, height - 1));
    const w = clamp(block.w, 1, width - x);
    const h = clamp(block.h, 1, height - y);
    return Object.assign({}, block, { x, y, w, h });
  }

  function labelAt(labels, index, fallback) {
    const value = Array.isArray(labels) ? labels[index] : null;
    const text = String(value == null ? '' : value).trim();
    return text || fallback;
  }

  /* ------------------------------------------------------ общий верх/низ */
  function header(width, m, options) {
    const blocks = [];
    const innerW = width - 2 * m.margin;
    const titleH = Math.round(m.titleSize * 1.26);
    blocks.push(textBlock(options.title, m.margin, m.margin, innerW, titleH, m.titleSize, 700, C.ink, {
      textKey: 'title',
      maxLines: 1
    }));
    let y = m.margin + titleH;
    const description = String(options.description || '');
    if (description) {
      const descW = Math.round(innerW * 0.74);
      const lines = Math.min(3, Math.max(1, estimateLines(description, descW, m.leadSize)));
      const descH = lines * Math.round(m.leadSize * 1.34);
      y += Math.round(m.gap * 0.35);
      blocks.push(textBlock(description, m.margin, y, descW, descH, m.leadSize, 400, C.ink2, {
        textKey: 'description',
        maxLines: lines
      }));
      y += descH;
    }
    y += Math.round(m.gap * 0.6);
    blocks.push(ruleBlock(m.margin, y, innerW, 2, C.rose));
    y += 2 + m.gap;
    return { blocks, y };
  }

  function signatureBlock(width, height, m, options) {
    if (!options || options.signature !== true) return null;
    const size = m.smallSize;
    const boxW = Math.round(size * 9);
    return textBlock('Dither Studio', width - m.margin - boxW, height - m.margin - Math.round(size * 1.3), boxW,
      Math.round(size * 1.4), size, 600, C.ink3, {
        align: 'right',
        textKey: 'signature',
        maxLines: 1
      });
  }

  function contentBottom(height, m, options) {
    const reserve = options && options.signature === true ? Math.round(m.smallSize * 2.6) : Math.round(m.gap * 0.6);
    return height - m.margin - reserve;
  }

  /* ------------------------------------------------ список эффектов (px) */
  function placeEffectList(blocks, names, x, top, w, bottom, m, columns, emptyText) {
    const available = bottom - top;
    if (available <= 0) return;
    if (!names.length) {
      blocks.push(textBlock(emptyText || LABELS.ru.emptyStack, x, top, w,
        Math.round(m.leadSize * 1.4), m.leadSize, 400, C.ink3, { maxLines: 1 }));
      return;
    }
    const columnsCount = Math.max(1, Math.min(2, columns || 1));
    const rowMin = Math.max(24, Math.round(m.metaSize * 1.6));
    let list = names.slice(0, MAX_EFFECTS);
    let rows = Math.ceil(list.length / columnsCount);
    let rowH = Math.floor(available / Math.max(1, rows));
    if (rowH < rowMin) {
      rows = Math.max(1, Math.floor(available / rowMin));
      list = list.slice(0, rows * columnsCount);
      rowH = rowMin;
    }
    rowH = Math.min(rowH, Math.round(m.leadSize * 2.2));
    const colGap = Math.round(m.gap * 0.6);
    const colW = Math.floor((w - colGap * (columnsCount - 1)) / columnsCount);
    const numberW = Math.round(m.smallSize * 2.2);
    const nameX = numberW + Math.round(m.smallSize * 0.4);
    list.forEach((name, index) => {
      const col = index % columnsCount;
      const row = Math.floor(index / columnsCount);
      const cx = x + col * (colW + colGap);
      const cy = top + row * rowH;
      blocks.push(textBlock(pad2(index + 1), cx, cy, numberW, rowH, Math.round(m.smallSize * 1.05), 600, C.rose, {
        font: MONO,
        maxLines: 1
      }));
      blocks.push(textBlock(name, cx + nameX, cy, Math.max(20, colW - nameX), rowH, Math.round(m.metaSize * 1.05), 500, C.ink, {
        maxLines: 1
      }));
    });
  }

  /* ------------------------------------------------------- шаблон: до/после */
  function layoutBeforeAfter(width, height, m, options) {
    const label = labelsOf(options.lang);
    const head = header(width, m, options);
    const blocks = head.blocks.slice();
    const bottom = contentBottom(height, m, options);
    const innerW = width - 2 * m.margin;
    const gap = m.gap;
    const labelH = Math.round(m.metaSize * 1.5);
    const vertical = height > width * 1.12;
    const aspect = options.aspect;
    if (vertical) {
      const boxH = Math.max(90, Math.round((bottom - head.y - gap - labelH * 2 - gap) / 2));
      const eachH = Math.max(80, fitHeight(innerW, boxH, aspect));
      const pairH = labelH * 2 + eachH * 2 + gap;
      const topOne = head.y + Math.max(0, Math.round((bottom - head.y - pairH) / 2));
      blocks.push(textBlock(labelAt(options.labels, 0, label.source), m.margin, topOne, innerW, labelH, m.metaSize, 600, C.ink2, { maxLines: 1 }));
      blocks.push(imageBlock(0, m.margin, topOne + labelH, innerW, eachH, {}));
      const topTwo = topOne + labelH + eachH + gap;
      blocks.push(textBlock(labelAt(options.labels, 1, label.result), m.margin, topTwo, innerW, labelH, m.metaSize, 600, C.ink2, { maxLines: 1 }));
      blocks.push(imageBlock(1, m.margin, topTwo + labelH, innerW, eachH, {}));
    } else {
      const colW = Math.floor((innerW - gap) / 2);
      const boxH = Math.max(120, bottom - head.y - labelH);
      const imageH = Math.max(90, fitHeight(colW, boxH, aspect));
      const imageTop = head.y + labelH + Math.round((boxH - imageH) / 2);
      blocks.push(textBlock(labelAt(options.labels, 0, label.source), m.margin, imageTop - labelH, colW, labelH, m.metaSize, 600, C.ink2, { maxLines: 1 }));
      blocks.push(imageBlock(0, m.margin, imageTop, colW, imageH, {}));
      const secondX = m.margin + colW + gap;
      blocks.push(textBlock(labelAt(options.labels, 1, label.result), secondX, imageTop - labelH, colW, labelH, m.metaSize, 600, C.ink2, { maxLines: 1 }));
      blocks.push(imageBlock(1, secondX, imageTop, colW, imageH, {}));
    }
    const signature = signatureBlock(width, height, m, options);
    if (signature) blocks.push(signature);
    return blocks;
  }

  /* --------------------------------------------------------- шаблон: сетка */
  function layoutGrid(width, height, m, options) {
    const label = labelsOf(options.lang);
    const head = header(width, m, options);
    const blocks = head.blocks.slice();
    const bottom = contentBottom(height, m, options);
    const innerW = width - 2 * m.margin;
    const gap = m.gap;
    const labelH = Math.round(m.metaSize * 1.5);
    const defaultLabels = [label.source, label.step(1), label.step(2), label.step(3)];
    const cellW = Math.floor((innerW - gap) / 2);
    const cellH = Math.floor((bottom - head.y - gap) / 2);
    const imageBoxH = Math.max(80, cellH - labelH);
    const imageH = Math.max(60, fitHeight(cellW, imageBoxH, options.aspect));
    const imageOffset = Math.round((imageBoxH - imageH) / 2);
    for (let index = 0; index < 4; index += 1) {
      const col = index % 2;
      const row = Math.floor(index / 2);
      const x = m.margin + col * (cellW + gap);
      const y = head.y + row * (cellH + gap);
      blocks.push(textBlock(labelAt(options.labels, index, defaultLabels[index]), x, y, cellW, labelH,
        m.metaSize, 600, C.ink2, { maxLines: 1 }));
      blocks.push(imageBlock(index, x, y + labelH + imageOffset, cellW, imageH, {}));
    }
    const signature = signatureBlock(width, height, m, options);
    if (signature) blocks.push(signature);
    return blocks;
  }

  /* ------------------------------------------------------ шаблон: пайплайн */
  function layoutPipeline(width, height, m, options) {
    const head = header(width, m, options);
    const blocks = head.blocks.slice();
    const bottom = contentBottom(height, m, options);
    const innerW = width - 2 * m.margin;
    const gap = m.gap;
    const names = options.effects.slice(0, MAX_EFFECTS);
    const contentH = bottom - head.y;
    const vertical = height > width * 1.12;
    if (vertical) {
      const imageH = Math.min(Math.round(contentH * 0.62), fitHeight(innerW, contentH, options.aspect));
      blocks.push(imageBlock(1, m.margin, head.y, innerW, Math.max(90, imageH), {}));
      const listTop = head.y + Math.max(90, imageH) + Math.round(gap * 0.9);
      const headingH = Math.round(m.smallSize * 1.9);
      blocks.push(textBlock('PIPELINE', m.margin, listTop, innerW, headingH, m.smallSize, 600, C.ink3, { maxLines: 1 }));
      placeEffectList(blocks, names, m.margin, listTop + headingH, innerW, bottom, m, names.length >= 5 ? 2 : 1, labelsOf(options.lang).emptyStack);
    } else {
      const listW = Math.round(innerW * 0.36);
      const imageW = innerW - listW - gap;
      const imageH = Math.max(90, fitHeight(imageW, contentH, options.aspect));
      blocks.push(imageBlock(1, m.margin, head.y + Math.round((contentH - imageH) / 2), imageW, imageH, {}));
      const listX = m.margin + imageW + gap;
      const headingH = Math.round(m.smallSize * 1.9);
      blocks.push(textBlock('PIPELINE', listX, head.y, listW, headingH, m.smallSize, 600, C.ink3, { maxLines: 1 }));
      placeEffectList(blocks, names, listX, head.y + headingH, listW, bottom, m, 1, labelsOf(options.lang).emptyStack);
    }
    const signature = signatureBlock(width, height, m, options);
    if (signature) blocks.push(signature);
    return blocks;
  }

  /* -------------------------------------------------------- шаблон: палитра */
  function layoutPalette(width, height, m, options) {
    const head = header(width, m, options);
    const blocks = head.blocks.slice();
    const bottom = contentBottom(height, m, options);
    const innerW = width - 2 * m.margin;
    const gap = m.gap;
    const colors = options.palette;
    const count = Math.max(2, colors.length);
    const labelH = Math.round(m.smallSize * 1.6);
    const swatchGap = Math.round(gap * 0.55);
    const swatchH = Math.round(clamp((bottom - head.y) * 0.17, m.leadSize * 2.6, m.leadSize * 5));
    const imageBoxH = Math.max(120, bottom - head.y - swatchH - labelH - gap * 2);
    const imageH = Math.max(120, fitHeight(innerW, imageBoxH, options.aspect));
    const groupH = imageH + gap + swatchH + Math.round(labelH * 0.25) + labelH;
    const top = head.y + Math.max(0, Math.round((bottom - head.y - groupH) / 2));
    blocks.push(imageBlock(1, m.margin, top, innerW, imageH, {}));
    const swatchW = Math.floor((innerW - swatchGap * (count - 1)) / count);
    const stripY = top + imageH + gap;
    colors.forEach((hex, index) => {
      const x = m.margin + index * (swatchW + swatchGap);
      blocks.push(swatchBlock(hex, x, stripY, swatchW, swatchH));
      blocks.push(textBlock(hex, x, stripY + swatchH + Math.round(labelH * 0.25), swatchW, labelH,
        Math.round(m.smallSize * 0.95), 500, C.ink2, { font: MONO, maxLines: 1 }));
    });
    const signature = signatureBlock(width, height, m, options);
    if (signature) blocks.push(signature);
    return blocks;
  }

  /* --------------------------------------------------------- шаблон: постер */
  function layoutPoster(width, height, m, options) {
    const blocks = [];
    const innerW = width - 2 * m.margin;
    const gap = m.gap;
    const titleSize = Math.round(m.titleSize * 1.1);
    const titleH = Math.round(titleSize * 1.28);
    const descSize = m.leadSize;
    const descW = Math.round(innerW * 0.8);
    const description = String(options.description || '');
    const descLines = description ? Math.min(3, Math.max(1, estimateLines(description, descW, descSize))) : 0;
    const descH = descLines * Math.round(descSize * 1.34);
    const signature = signatureBlock(width, height, m, options);
    const sigH = signature ? Math.round(m.smallSize * 2.4) : 0;
    const boxW = Math.min(innerW, Math.round(width * 0.7));
    const boxH = Math.round(fitHeight(boxW, boxW * 0.86, options.aspect));
    const rest = Math.round(gap * 0.9) + titleH + Math.round(gap * 0.35) + 2 + Math.round(gap * 0.45) + descH;
    const availH = height - 2 * m.margin - sigH;
    const imageH = Math.max(120, Math.min(boxH, availH - rest));
    const stackH = imageH + rest;
    const boxX = Math.round(m.margin + (innerW - boxW) / 2);
    let y = m.margin + Math.max(0, Math.round((availH - stackH) / 2));
    blocks.push(imageBlock(1, boxX, y, boxW, imageH, { frame: true }));
    y += imageH + Math.round(gap * 0.9);
    blocks.push(textBlock(options.title, m.margin, y, innerW, titleH, titleSize, 700, C.ink, {
      align: 'center',
      textKey: 'title',
      maxLines: 1
    }));
    y += titleH + Math.round(gap * 0.35);
    blocks.push(ruleBlock(Math.round(width / 2 - 36), y, 72, 2, C.rose));
    y += 2 + Math.round(gap * 0.45);
    if (description) {
      blocks.push(textBlock(description, m.margin + Math.round((innerW - descW) / 2), y, descW, descH, descSize, 400,
        C.ink2, { align: 'center', textKey: 'description', maxLines: descLines }));
    }
    if (signature) blocks.push(signature);
    return blocks;
  }

  const BUILDERS = {
    before_after: layoutBeforeAfter,
    grid: layoutGrid,
    pipeline: layoutPipeline,
    palette: layoutPalette,
    poster: layoutPoster
  };

  /* ------------------------------------------------------------ normalize */
  function normalizePalette(list) {
    const source = Array.isArray(list) ? list : (typeof list === 'string' ? parseHexList(list) : []);
    const out = [];
    source.forEach((item) => pushUnique(out, normHex(item)));
    DEFAULT_PALETTE.forEach((hex) => {
      if (out.length < 5) pushUnique(out, hex);
    });
    return out.slice(0, 5);
  }

  function normalizeOptions(options) {
    const opts = Object.assign({}, options || {});
    opts.lang = opts.lang === 'en' ? 'en' : 'ru';
    opts.title = String(opts.title == null ? '' : opts.title).trim() || labelsOf(opts.lang).untitled;
    opts.description = String(opts.description == null ? '' : opts.description).trim();
    opts.signature = opts.signature === true;
    opts.effects = Array.isArray(opts.effects) ? opts.effects.map(nameOf).filter(Boolean) : [];
    opts.palette = normalizePalette(opts.palette);
    return opts;
  }

  function templateId(template) {
    if (template && typeof template === 'object' && template.id) {
      return BUILDERS[template.id] ? template.id : 'before_after';
    }
    const id = String(template == null ? '' : template);
    return BUILDERS[id] ? id : 'before_after';
  }

  /* --------------------------------------------------------------- layout */
  /* Чистая геометрия карточки: никакого DOM, только числа и строки. */
  function layout(template, options) {
    const opts = normalizeOptions(options);
    const id = templateId(template);
    const size = sizeOf(opts);
    const m = metrics(size.width);
    const blocks = BUILDERS[id](size.width, size.height, m, opts) || [];
    return {
      template: id,
      width: size.width,
      height: size.height,
      background: C.paper,
      font: FONT,
      lang: opts.lang,
      palette: opts.palette,
      text: {
        title: opts.title,
        description: opts.description,
        effects: opts.effects.slice(),
        palette: opts.palette.slice(),
        signature: opts.signature
      },
      blocks: blocks.map((block) => within(block, size.width, size.height))
    };
  }

  /* -------------------------------------------------------------- compose */
  function imageLikeToCanvas(image) {
    if (!doc || !image || !image.data) return null;
    const canvas = doc.createElement('canvas');
    canvas.width = image.width;
    canvas.height = image.height;
    const ctx = canvas.getContext('2d');
    ctx.putImageData(new root.ImageData(new Uint8ClampedArray(image.data), image.width, image.height), 0, 0);
    return canvas;
  }

  function drawContain(ctx, source, rect) {
    const drawable = source && typeof source.getContext === 'function' ? source : imageLikeToCanvas(source);
    if (!drawable || !drawable.width || !drawable.height || rect.w <= 0 || rect.h <= 0) return false;
    const scale = Math.min(rect.w / drawable.width, rect.h / drawable.height);
    const drawW = drawable.width * scale;
    const drawH = drawable.height * scale;
    ctx.imageSmoothingEnabled = scale < 1.05;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(drawable, rect.x + (rect.w - drawW) / 2, rect.y + (rect.h - drawH) / 2, drawW, drawH);
    return true;
  }

  function wrapLines(ctx, text, maxWidth, maxLines) {
    const width = Math.max(8, maxWidth);
    const paragraphs = String(text).split('\n');
    const lines = [];
    paragraphs.forEach((paragraph) => {
      const words = paragraph.split(/\s+/).filter(Boolean);
      if (!words.length) return;
      let line = '';
      words.forEach((word) => {
        const candidate = line ? line + ' ' + word : word;
        if (!line || ctx.measureText(candidate).width <= width) line = candidate;
        else {
          lines.push(line);
          line = word;
        }
      });
      if (line) lines.push(line);
    });
    if (!lines.length) return [];
    if (lines.length <= maxLines) return lines;
    const kept = lines.slice(0, maxLines);
    let last = kept[maxLines - 1];
    while (last.length > 1 && ctx.measureText(last + '…').width > width) last = last.slice(0, -1);
    kept[maxLines - 1] = last + '…';
    return kept;
  }

  function drawText(ctx, block, value) {
    const text = String(value == null ? '' : value);
    if (!text.trim()) return;
    const size = Math.max(6, block.size || 16);
    const weight = block.weight || 400;
    const lineHeight = Math.max(size + 1, Math.round(size * (block.lineHeight || 1.34)));
    const maxLines = Math.max(1, block.maxLines || Math.floor(block.h / lineHeight) || 1);
    ctx.save();
    ctx.beginPath();
    ctx.rect(block.x - 2, block.y - 2, block.w + 4, block.h + 4);
    ctx.clip();
    ctx.font = weight + ' ' + size + 'px ' + (block.font || FONT);
    ctx.textBaseline = 'top';
    ctx.fillStyle = block.color || C.ink;
    ctx.textAlign = block.align === 'center' ? 'center' : (block.align === 'right' ? 'right' : 'left');
    const textX = block.align === 'center' ? block.x + block.w / 2
      : (block.align === 'right' ? block.x + block.w : block.x);
    wrapLines(ctx, text, block.w, maxLines).forEach((line, index) => {
      const y = block.y + index * lineHeight;
      if (y + size > block.y + block.h + lineHeight) return;
      ctx.fillText(line, textX, y);
    });
    ctx.restore();
  }

  function drawSwatch(ctx, block) {
    ctx.fillStyle = block.color || C.paper3;
    ctx.fillRect(block.x, block.y, Math.max(1, block.w), Math.max(1, block.h));
    const rgb = hexToRgb(block.color);
    const light = 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2] > 235;
    if (light) {
      ctx.strokeStyle = C.line;
      ctx.lineWidth = 1;
      ctx.strokeRect(block.x + 0.5, block.y + 0.5, Math.max(1, block.w - 1), Math.max(1, block.h - 1));
    }
  }

  function drawImageBlock(ctx, block, source, canvasWidth, lang) {
    const base = canvasWidth || 1200;
    const pad = block.frame ? Math.max(10, Math.round(base * 0.014)) : 0;
    if (block.frame) {
      ctx.fillStyle = C.paper2;
      ctx.fillRect(block.x, block.y, block.w, block.h);
      ctx.strokeStyle = C.line;
      ctx.lineWidth = Math.max(1, Math.round(base / 900));
      ctx.strokeRect(block.x + 0.5, block.y + 0.5, Math.max(1, block.w - 1), Math.max(1, block.h - 1));
    }
    const inner = { x: block.x + pad, y: block.y + pad, w: block.w - pad * 2, h: block.h - pad * 2 };
    if (inner.w <= 0 || inner.h <= 0) return;
    if (drawContain(ctx, source, inner)) return;
    ctx.fillStyle = C.paper3;
    ctx.fillRect(inner.x, inner.y, inner.w, inner.h);
    ctx.strokeStyle = C.line;
    ctx.setLineDash([8, 6]);
    ctx.strokeRect(inner.x + 0.5, inner.y + 0.5, Math.max(1, inner.w - 1), Math.max(1, inner.h - 1));
    ctx.setLineDash([]);
    const size = Math.max(11, Math.round(base * 0.012));
    ctx.font = '500 ' + size + 'px ' + FONT;
    ctx.fillStyle = C.ink3;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(labelsOf(lang).noFrame, inner.x + inner.w / 2, inner.y + inner.h / 2);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
  }

  function overrideValue(block, overrides) {
    const key = block.textKey;
    if (!key || !overrides || !Object.prototype.hasOwnProperty.call(overrides, key)) return block.text;
    const value = overrides[key];
    if (value == null) return block.text;
    return Array.isArray(value) ? value.join(' · ') : String(value);
  }

  /* Рисование карточки на canvas 2D: фон, затем блоки в порядке layout. */
  function compose(ctx, plan, images, text) {
    if (!ctx || !plan || !Array.isArray(plan.blocks)) return null;
    const list = Array.isArray(images) ? images : [];
    ctx.save();
    if (ctx.setTransform) ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = plan.background || C.paper;
    ctx.fillRect(0, 0, plan.width, plan.height);
    plan.blocks.forEach((block) => {
      if (block.kind === 'rule') {
        ctx.fillStyle = block.color || C.rose;
        ctx.fillRect(block.x, block.y, Math.max(1, block.w), Math.max(1, block.h));
      } else if (block.kind === 'swatch') {
        drawSwatch(ctx, block);
      } else if (block.kind === 'text') {
        drawText(ctx, block, overrideValue(block, text));
      } else if (block.kind === 'image') {
        drawImageBlock(ctx, block, list[block.slot], plan.width, plan.lang);
      }
    });
    ctx.restore();
    return ctx;
  }

  /* ------------------------------------------------------------ публичная модель */
  const model = {
    TEMPLATES,
    SIZES,
    COLORS: C,
    FONT,
    MONO,
    DEFAULT_PALETTE,
    TEMPLATE_IDS: TEMPLATES.map((item) => item.id),
    sizeOf,
    metrics,
    projectName,
    labelAt,
    effectList,
    effectNames,
    paletteFromSteps,
    quantize,
    palette,
    layout,
    compose
  };

  /* ==========================================================================
   * Рабочая область
   * ======================================================================== */

  function studioRef() {
    return root.DSSTUDIO || null;
  }

  const STYLES = `
.s26-sc {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 324px;
  gap: var(--ds-6);
  align-items: start;
}
.s26-sc-stage {
  display: flex;
  flex-direction: column;
  gap: var(--ds-4);
  min-width: 0;
}
.s26-sc-canvas-wrap {
  display: grid;
  place-items: center;
  padding: var(--ds-5);
  border: 1px solid var(--ds-line);
  border-radius: var(--ds-r-md);
  background: var(--ds-paper-2);
}
.s26-sc-canvas-wrap[hidden] { display: none; }
.s26-sc-canvas {
  display: block;
  max-width: 100%;
  height: auto;
  border-radius: var(--ds-r-sm);
  background: var(--ds-paper);
  box-shadow: var(--ds-shadow-2);
}
.s26-sc-meta {
  display: flex;
  flex-wrap: wrap;
  gap: var(--ds-3);
  align-items: center;
}
.s26-sc-panel {
  display: flex;
  flex-direction: column;
  gap: var(--ds-5);
  min-width: 0;
}
.s26-sc-tpls {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--ds-3);
}
.s26-sc-tpl {
  display: flex;
  flex-direction: column;
  gap: 2px;
  align-items: flex-start;
  text-align: left;
  min-height: 52px;
  padding: var(--ds-3) var(--ds-4);
  border: 1px solid var(--ds-line);
  border-radius: var(--ds-r-sm);
  background: var(--ds-paper);
  color: var(--ds-ink);
  font: var(--ds-fs-sm) / var(--ds-lh-tight) var(--ds-font);
  cursor: pointer;
}
.s26-sc-tpl strong {
  font: 600 var(--ds-fs-sm) / var(--ds-lh-tight) var(--ds-font);
}
.s26-sc-tpl span {
  color: var(--ds-ink-2);
  font-size: var(--ds-fs-xs);
}
.s26-sc-tpl:hover { border-color: var(--ds-line-hover); }
.s26-sc-tpl[aria-pressed="true"] {
  border-color: var(--ds-rose);
  background: var(--ds-rose-soft);
  box-shadow: 0 0 0 1px var(--ds-rose) inset;
}
.s26-sc-tpl:focus-visible { outline: none; box-shadow: var(--ds-focus); }
.s26-sc-field {
  display: flex;
  flex-direction: column;
  gap: var(--ds-2);
  color: var(--ds-ink-3);
  font: var(--ds-fs-xs) / var(--ds-lh-tight) var(--ds-font);
}
.s26-sc-field input[type="text"],
.s26-sc-field textarea,
.s26-sc-field select {
  min-height: var(--h-ctl);
  padding: var(--ds-2) var(--ds-3);
  border: 1px solid var(--ds-line);
  border-radius: var(--ds-r-sm);
  background: var(--ds-paper);
  color: var(--ds-ink);
  font: var(--ds-fs-sm) / var(--ds-lh) var(--ds-font);
}
.s26-sc-field textarea {
  min-height: 64px;
  resize: vertical;
}
.s26-sc-field input:focus-visible,
.s26-sc-field textarea:focus-visible,
.s26-sc-field select:focus-visible {
  outline: none;
  box-shadow: var(--ds-focus);
}
.s26-sc-check {
  display: flex;
  gap: var(--ds-3);
  align-items: flex-start;
  cursor: pointer;
}
.s26-sc-check input {
  inline-size: 16px;
  block-size: 16px;
  margin: 2px 0 0;
  accent-color: var(--ds-rose);
}
.s26-sc-check-text {
  display: flex;
  flex-direction: column;
  gap: 2px;
  color: var(--ds-ink);
  font: var(--ds-fs-sm) / var(--ds-lh-tight) var(--ds-font);
}
.s26-sc-acts {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: var(--ds-3);
}
.s26-sc-acts .btn { width: 100%; }
.s26-sc-empty {
  display: flex;
  flex-direction: column;
  gap: var(--ds-4);
  align-items: flex-start;
  padding: var(--ds-7);
  border: 1px dashed var(--ds-line-control);
  border-radius: var(--ds-r-md);
  background: var(--ds-paper);
}
.s26-sc-hint {
  margin: 0;
  color: var(--ds-ink-2);
  font: var(--ds-fs-xs) / var(--ds-lh) var(--ds-font);
}
@media (max-width: 1100px) {
  .s26-sc { grid-template-columns: minmax(0, 1fr); }
  .s26-sc-tpls { grid-template-columns: repeat(3, minmax(0, 1fr)); }
}
@media (max-width: 700px) {
  .s26-sc-tpls { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .s26-sc-acts { grid-template-columns: 1fr; }
}
`;

  function ensureStyles() {
    const S = studioRef();
    if (!S || typeof S.css !== 'function') return;
    S.css('showcase', STYLES);
  }

  function defaultTitle() {
    const APP = root.DSAPP;
    const state = APP && APP.state;
    const name = state && (state.projectName || state.sourceName);
    return projectName(name || 'Без названия');
  }

  function fileName(state, kind) {
    const slug = (state.title.trim() || 'showcase')
      .toLowerCase()
      .replace(/[^\wа-яё0-9]+/gi, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || 'showcase';
    const size = SIZES.find((item) => item.id === state.size) || SIZES[0];
    const ext = kind === 'jpeg' ? 'jpg' : 'png';
    return 'showcase-' + state.template + '-' + slug + '-' + size.width + 'x' + size.height + '.' + ext;
  }

  function openShowcase(flow) {
    ensureStyles();
    const S = studioRef();
    if (!S || !doc) return null;
    const controller = flow || {};
    const makeWorkspace = typeof controller.workspace === 'function' ? controller.workspace : S.openWorkspace;
    if (typeof makeWorkspace !== 'function') return null;

    const view = makeWorkspace({
      id: 'showcase',
      title: 'Showcase',
      subtitle: 'Карточка работы: до/после, сетка, пайплайн, палитра и постер',
      size: 'full',
      hint: 'Esc — закрыть · файлы собираются локально, без сети'
    });
    if (!view) return null;

    const state = {
      template: 'before_after',
      size: 'wide',
      title: defaultTitle(),
      description: '',
      signature: false
    };

    let framesCache = null;
    let tileCache = { key: '', list: null };
    let canvasPlan = null;
    let renderTimer = 0;

    const canvas = doc.createElement('canvas');
    canvas.className = 's26-sc-canvas';
    canvas.setAttribute('aria-label', 'Предпросмотр карточки Showcase');
    const stageWrap = S.el('div', { class: 's26-sc-canvas-wrap' }, [canvas]);
    const meta = S.el('div', { class: 's26-sc-meta' });
    const emptyCard = S.el('div', { class: 's26-sc-empty' });

    const openFileButton = S.el('button', { type: 'button', class: 'btn accent', text: 'Открыть изображение' });
    emptyCard.appendChild(S.el('strong', { text: 'Кадр не открыт' }));
    emptyCard.appendChild(S.el('p', {
      class: 's26-sc-hint',
      text: 'Showcase собирает карточку из текущего кадра и стека эффектов. Откройте изображение — карточка появится сразу.'
    }));
    emptyCard.appendChild(openFileButton);

    const left = S.el('div', { class: 's26-sc-stage' }, [stageWrap, emptyCard, meta]);
    const panel = S.el('div', { class: 's26-sc-panel' });
    view.body.appendChild(S.el('div', { class: 's26-sc' }, [left, panel]));

    openFileButton.addEventListener('click', () => {
      view.close();
      root.setTimeout(() => {
        const input = doc.getElementById('fileInput');
        if (input) input.click();
      }, 120);
    });

    /* ---------- данные ---------- */

    function collectFrames() {
      const APP = root.DSAPP;
      const DSA = root.DSA;
      const appState = APP && APP.state;
      if (!appState || !appState.sourceCanvas || typeof S.sourceImage !== 'function') {
        return { source: null, result: null, steps: [], name: defaultTitle() };
      }
      const steps = typeof S.currentSteps === 'function' ? S.currentSteps() : [];
      const source = S.sourceImage(1400);
      let result = typeof S.previewImage === 'function' ? S.previewImage() : null;
      if (!result && source && DSA && typeof DSA.applyPipeline === 'function') {
        const small = S.sourceImage(900) || source;
        try {
          result = DSA.applyPipeline(small, steps, { scale: 1 });
        } catch (error) {
          result = null;
        }
      }
      return { source, result, steps, name: defaultTitle() };
    }

    function frames() {
      if (!framesCache) framesCache = collectFrames();
      return framesCache;
    }

    function gridImages() {
      const set = frames();
      const source = typeof S.sourceImage === 'function' ? (S.sourceImage(760) || set.source) : set.source;
      if (!source) return [];
      const steps = (set.steps || []).slice(0, 3);
      const key = steps.map((step) => step.effect + (step.enabled === false ? ':0' : ':1')).join('|')
        + '@' + source.width + 'x' + source.height;
      if (tileCache.key === key && tileCache.list) return tileCache.list;
      const list = [source];
      const DSA = root.DSA;
      if (DSA && typeof DSA.applyPipeline === 'function') {
        for (let index = 0; index < steps.length; index += 1) {
          const prefix = steps.slice(0, index + 1);
          let image = null;
          try {
            image = DSA.applyPipeline(source, prefix, { scale: 1 });
          } catch (error) {
            image = null;
          }
          list.push(image || set.result || source);
        }
      }
      while (list.length < 4) list.push(set.result || source);
      tileCache = { key, list: list.slice(0, 4) };
      return tileCache.list;
    }

    function gridLabels(set) {
      const DSA = root.DSA;
      const labels = ['Исходник'];
      const steps = (set.steps || []).slice(0, 3);
      for (let index = 0; index < 3; index += 1) {
        const step = steps[index];
        if (!step) {
          labels.push('Результат');
          continue;
        }
        const id = DSA && typeof DSA.resolveEffect === 'function' ? DSA.resolveEffect(step.effect) : step.effect;
        const def = DSA && DSA.effects ? DSA.effects[id] : null;
        labels.push(def && def.name ? def.name : 'Шаг ' + (index + 1));
      }
      return labels;
    }

    function currentPalette(set) {
      const image = set.result || set.source;
      return model.palette(set.steps, image, { count: 5, registry: root.DSA });
    }

    function layoutOptions(set) {
      const effects = model.effectNames(set.steps, root.DSA);
      const options = {
        size: state.size,
        title: state.title.trim() || defaultTitle(),
        description: state.description.trim(),
        effects,
        palette: currentPalette(set),
        signature: state.signature,
        lang: (typeof root !== 'undefined' && root.DS_I18N && root.DS_I18N.language) || 'ru'
      };
      const reference = set.result || set.source;
      if (reference && reference.width && reference.height) {
        options.aspect = reference.width / reference.height;
      }
      if (state.template === 'grid') options.labels = gridLabels(set);
      return options;
    }

    function imagesFor(template) {
      const set = frames();
      if (template === 'grid') return gridImages();
      return [set.source, set.result || set.source];
    }

    /* ---------- отрисовка ---------- */

    function render() {
      const set = frames();
      const empty = !set.source;
      if (empty) {
        stageWrap.hidden = true;
        emptyCard.hidden = false;
        meta.textContent = '';
        disableExports(true);
        view.setStatus('Нет кадра: откройте изображение и вернитесь в Showcase');
        return;
      }
      stageWrap.hidden = false;
      emptyCard.hidden = true;
      const options = layoutOptions(set);
      const plan = model.layout(state.template, options);
      const images = imagesFor(state.template);
      canvas.width = plan.width;
      canvas.height = plan.height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        view.setStatus('Canvas 2D недоступен в этом браузере', true);
        return;
      }
      model.compose(ctx, plan, images, { title: options.title, description: options.description });
      canvasPlan = plan;
      disableExports(false);
      meta.textContent = '';
      const effects = options.effects.length;
      [
        plan.width + ' × ' + plan.height,
        (plan.template === 'pipeline' ? effects + ' эффект(ов)' : plan.template === 'grid' ? '4 плитки' : ''),
        state.signature ? 'с подписью' : ''
      ].filter(Boolean).forEach((label) => {
        meta.appendChild(S.el('span', { class: 's26-badge is-quiet', text: label }));
      });
      const tiles = state.template === 'grid' ? Math.min(3, (set.steps || []).length) : 0;
      if (state.template === 'grid' && tiles < 3) {
        view.setStatus('В стеке ' + (set.steps || []).length + ' шаг(ов): свободные плитки показывают результат', false);
      } else {
        view.setStatus('Карточка ' + plan.width + ' × ' + plan.height + ' готова');
      }
    }

    function schedule() {
      if (renderTimer) root.clearTimeout(renderTimer);
      renderTimer = root.setTimeout(() => {
        renderTimer = 0;
        render();
      }, 90);
    }

    function disableExports(disabled) {
      pngButton.disabled = disabled;
      jpegButton.disabled = disabled;
    }

    function exportCard(kind) {
      const set = frames();
      if (!set.source) {
        S.toast('Сначала откройте изображение', 'err');
        return;
      }
      if (!canvas.width || !canvas.height) render();
      if (!canvas.width || !canvas.height) {
        view.setStatus('Карточка ещё не нарисована', true);
        return;
      }
      const type = kind === 'jpeg' ? 'image/jpeg' : 'image/png';
      const quality = kind === 'jpeg' ? 0.92 : undefined;
      const name = fileName(state, kind);
      canvas.toBlob((blob) => {
        if (!blob) {
          view.setStatus('Не удалось собрать файл', true);
          return;
        }
        const url = root.URL.createObjectURL(blob);
        const link = doc.createElement('a');
        link.href = url;
        link.download = name;
        doc.body.appendChild(link);
        link.click();
        link.remove();
        root.setTimeout(() => root.URL.revokeObjectURL(url), 4000);
        view.setStatus('Сохранено: ' + name);
        if (S.announce) S.announce('Showcase: ' + name);
      }, type, quality);
    }

    /* ---------- панель ---------- */

    const templateGrid = S.el('div', { class: 's26-sc-tpls' });
    const cards = new Map();
    model.TEMPLATES.forEach((def) => {
      const card = S.el('button', {
        type: 'button',
        class: 's26-sc-tpl',
        'aria-pressed': def.id === state.template ? 'true' : 'false'
      }, [
        S.el('strong', { text: def.title }),
        S.el('span', { text: def.note })
      ]);
      card.addEventListener('click', () => {
        state.template = def.id;
        cards.forEach((node, id) => node.setAttribute('aria-pressed', id === def.id ? 'true' : 'false'));
        schedule();
      });
      cards.set(def.id, card);
      templateGrid.appendChild(card);
    });

    const titleInput = S.el('input', {
      type: 'text',
      id: 'showcaseTitle',
      maxlength: '72',
      placeholder: 'Название проекта'
    });
    titleInput.value = state.title;
    titleInput.addEventListener('input', () => {
      state.title = titleInput.value;
      schedule();
    });

    const descInput = S.el('textarea', {
      id: 'showcaseDescription',
      rows: '2',
      maxlength: '220',
      placeholder: 'Короткое описание: техника, повод, серия'
    });
    descInput.value = state.description;
    descInput.addEventListener('input', () => {
      state.description = descInput.value;
      schedule();
    });

    const sizeSelect = S.el('select', { id: 'showcaseSize' });
    model.SIZES.forEach((size) => {
      const option = S.el('option', { value: size.id, text: size.label });
      if (size.id === state.size) option.setAttribute('selected', '');
      sizeSelect.appendChild(option);
    });
    sizeSelect.addEventListener('change', () => {
      state.size = sizeSelect.value;
      schedule();
    });

    const signatureInput = S.el('input', { type: 'checkbox', id: 'showcaseSignature' });
    signatureInput.checked = state.signature;
    signatureInput.addEventListener('change', () => {
      state.signature = signatureInput.checked;
      if (state.signature) view.setStatus('Подпись «Dither Studio» включена — она попадёт в файл');
      else view.setStatus('Подпись выключена');
      schedule();
    });

    const pngButton = S.el('button', { type: 'button', class: 'btn accent', text: 'Скачать PNG' });
    const jpegButton = S.el('button', { type: 'button', class: 'btn secondary', text: 'Скачать JPEG (0.92)' });
    pngButton.addEventListener('click', () => exportCard('png'));
    jpegButton.addEventListener('click', () => exportCard('jpeg'));

    const templateSection = S.el('section', { class: 's26-section' }, [
      S.el('h3', { class: 's26-section-title', text: 'Шаблон' }),
      templateGrid
    ]);
    const textSection = S.el('section', { class: 's26-section' }, [
      S.el('h3', { class: 's26-section-title', text: 'Текст' }),
      S.el('label', { class: 's26-sc-field' }, [
        S.el('span', { text: 'Название' }),
        titleInput
      ]),
      S.el('label', { class: 's26-sc-field' }, [
        S.el('span', { text: 'Описание' }),
        descInput
      ])
    ]);
    const formatSection = S.el('section', { class: 's26-section' }, [
      S.el('h3', { class: 's26-section-title', text: 'Формат' }),
      S.el('label', { class: 's26-sc-field' }, [
        S.el('span', { text: 'Размер' }),
        sizeSelect
      ]),
      S.el('label', { class: 's26-sc-check' }, [
        signatureInput,
        S.el('span', { class: 's26-sc-check-text' }, [
          S.el('strong', { text: 'Подпись «Dither Studio»' }),
          S.el('span', { class: 's26-sc-hint', text: 'По умолчанию выключена: водяной знак — только с вашего согласия.' })
        ])
      ])
    ]);
    const exportSection = S.el('section', { class: 's26-section' }, [
      S.el('h3', { class: 's26-section-title', text: 'Файл' }),
      S.el('div', { class: 's26-sc-acts' }, [pngButton, jpegButton]),
      S.el('p', { class: 's26-sc-hint', text: 'Карточка рисуется заново на canvas: PNG без потерь, JPEG 0.92 для соцсетей.' })
    ]);

    panel.appendChild(templateSection);
    panel.appendChild(textSection);
    panel.appendChild(formatSection);
    panel.appendChild(exportSection);

    /* Первый кадр нужен сразу: без него кнопки не должны выглядеть рабочими. */
    render();
    if (S.announce) S.announce('Showcase: карточка собирается локально, файлы не покидают браузер');

    return {
      view,
      render,
      state,
      get plan() { return canvasPlan; },
      canvas
    };
  }

  /* ------------------------------------------------------- регистрация модуля */
  root.DSA_SHOWCASE = Object.assign({}, model, { open: openShowcase });

  function register() {
    const S = root.DSSTUDIO;
    if (!S || typeof S.registerModule !== 'function') return false;
    if (typeof S.listModules === 'function' && S.listModules().some((item) => item.id === 'showcase')) return true;
    S.registerModule({
      id: 'showcase',
      title: 'Showcase',
      description: 'Карточка работы: до/после, сетка, пайплайн, палитра и постер в PNG или JPEG.',
      icon: '❖',
      order: 50,
      open: (flow) => openShowcase(flow)
    });
    return true;
  }

  if (!register() && doc && doc.readyState === 'loading') {
    doc.addEventListener('DOMContentLoaded', register, { once: true });
  }
})(typeof self !== 'undefined' ? self : this);
