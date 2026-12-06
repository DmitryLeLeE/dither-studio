/* Dither Studio Web — Smart Palette Lab (2.6).
 *
 * Лаборатория палитр: извлечение палитры из кадра в Lab (median cut и
 * взвешенный k-means), перцептивные расстояния CIE76 (ΔE), гармонии, слияние
 * похожих цветов, квантизация с дизерингом (Bayer 4×4, Floyd–Steinberg),
 * импорт/экспорт GPL и JSON, свои палитры в localStorage по ключу
 * 'ds.paletteLab'.
 *
 * Модель не трогает DOM и работает в node (tests/web/palette-lab.test.cjs).
 * Интерфейс собирается только при наличии document и использует каркас
 * DSSTUDIO (el/css/openWorkspace/applySteps), поэтому модуль не дублирует
 * оболочку, стили и тосты. Стили — один <style> через DSSTUDIO.css, только
 * токены design.css: новых цветов и шрифтов не появляется.
 *
 * Подключается после studio26.js и pro.js.
 */
(function (root) {
  'use strict';

  /* Нативные диалоги не проходят через DOM-переводчик — строки идут через T. */
  function T(text) {
    return root.DS_I18N && typeof root.DS_I18N.t === 'function' ? root.DS_I18N.t(text) : text;
  }

  const VERSION = '2.6.0';
  const MIN_COLORS = 2;
  const MAX_COLORS = 64;
  const COUNT_PRESETS = [4, 8, 16, 24, 32];
  /* Порог склейки: ΔE < 4 — цвета, которые человек не различает как разные. */
  const MERGE_THRESHOLD = 4;
  const STORE_KEY = 'ds.paletteLab';
  const STORE_VERSION = 1;
  const NAME_LIMIT = 40;
  const MAX_SAVED = 200;

  const ALGORITHMS = [
    { id: 'median-cut', title: 'Median Cut' },
    { id: 'kmeans', title: 'K-Means (Lab)' }
  ];

  const QUALITIES = [
    { id: 'fast', title: 'Быстро (прореживание)' },
    { id: 'exact', title: 'Точно (до 400 000 пикселей)' }
  ];

  const DITHERS = [
    { id: 'none', title: 'Без дизеринга' },
    { id: 'bayer', title: 'Bayer 4×4' },
    { id: 'floyd', title: 'Floyd–Steinberg' }
  ];

  const HARMONY_TYPES = [
    { id: 'complementary', title: 'Complementary (2)' },
    { id: 'analogous', title: 'Analogous (3)' },
    { id: 'triadic', title: 'Triadic (3)' },
    { id: 'split-complementary', title: 'Split-complementary (3)' },
    { id: 'monochromatic', title: 'Monochromatic (5)' }
  ];

  /* D65, наблюдатель 2°: белая точка для XYZ→Lab. */
  const WHITE = [0.95047, 1, 1.08883];
  const LAB_EPS = 216 / 24389;
  const LAB_KAPPA = 24389 / 27;

  /* 4×4 матрица Байера: 16 уровней порога, значения 0…15. */
  const BAYER4 = [
    0, 8, 2, 10,
    12, 4, 14, 6,
    3, 11, 1, 9,
    15, 7, 13, 5
  ];

  /* ------------------------------------------------------------------ числа */
  const clamp = (value, lo, hi) => Math.max(lo, Math.min(hi, value));
  const clampByte = (value) => clamp(Math.round(Number(value) || 0), 0, 255);
  const clamp01 = (value) => clamp(Number(value) || 0, 0, 1);

  function clampCount(value) {
    const number = Math.round(Number(value) || 0);
    if (!Number.isFinite(number)) return 8;
    return clamp(number, MIN_COLORS, MAX_COLORS);
  }

  function plural(count, one, few, many) {
    const last = count % 10;
    const pair = count % 100;
    if (last === 1 && pair !== 11) return one;
    if (last >= 2 && last <= 4 && (pair < 12 || pair > 14)) return few;
    return many;
  }

  function describeCount(count) {
    return `${count} ${plural(count, 'цвет', 'цвета', 'цветов')}`;
  }

  /* ------------------------------------------------------- sRGB ↔ XYZ ↔ Lab */
  /* Линеаризация sRGB по IEC 61966-2-1: 0…255 → 0…1 линейного света. */
  function srgbToLinear(value) {
    const v = clampByte(value) / 255;
    return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  }

  function linearToSrgb(linear) {
    const v = clamp01(linear);
    const encoded = v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055;
    return clampByte(encoded * 255);
  }

  /* XYZ в масштабе Y=1 для белого (матрица sRGB D65). */
  function rgbToXyz(r, g, b) {
    const rl = srgbToLinear(r);
    const gl = srgbToLinear(g);
    const bl = srgbToLinear(b);
    return [
      0.4124564 * rl + 0.3575761 * gl + 0.1804375 * bl,
      0.2126729 * rl + 0.7151522 * gl + 0.0721750 * bl,
      0.0193339 * rl + 0.1191920 * gl + 0.9503041 * bl
    ];
  }

  function xyzToRgb(xyz) {
    const x = xyz[0];
    const y = xyz[1];
    const z = xyz[2];
    const rl = 3.2404542 * x - 1.5371385 * y - 0.4985314 * z;
    const gl = -0.9692660 * x + 1.8760108 * y + 0.0415560 * z;
    const bl = 0.0556434 * x - 0.2040259 * y + 1.0572252 * z;
    return [linearToSrgb(rl), linearToSrgb(gl), linearToSrgb(bl)];
  }

  function labF(t) {
    return t > LAB_EPS ? Math.cbrt(t) : (LAB_KAPPA * t + 16) / 116;
  }

  function labFInverse(t) {
    const cubed = t * t * t;
    return cubed > LAB_EPS ? cubed : (116 * t - 16) / LAB_KAPPA;
  }

  function xyzToLab(xyz) {
    const fx = labF(xyz[0] / WHITE[0]);
    const fy = labF(xyz[1] / WHITE[1]);
    const fz = labF(xyz[2] / WHITE[2]);
    return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
  }

  function labToXyz(lab) {
    const fy = (lab[0] + 16) / 116;
    const fx = fy + lab[1] / 500;
    const fz = fy - lab[2] / 200;
    return [
      labFInverse(fx) * WHITE[0],
      labFInverse(fy) * WHITE[1],
      labFInverse(fz) * WHITE[2]
    ];
  }

  function rgbToLab(r, g, b) {
    return xyzToLab(rgbToXyz(r, g, b));
  }

  /* Oklab — то же пространство, в котором движок (algorithms.js, параметр
   * space: 'oklab') ищет ближайший цвет палитры. Превью квантизации обязано
   * считать так же, иначе оно расходится с результатом применённого шага.
   * Константы совпадают с rgbToOklab из algorithms.js. Кластеризация и ΔE
   * остаются в CIE Lab: там нужна метрика, а не совпадение с шагом. */
  function srgbChannelToLinear(value) {
    const v = value / 255;
    return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  }

  function rgbToOklab(r, g, b) {
    const lr = srgbChannelToLinear(r);
    const lg = srgbChannelToLinear(g);
    const lb = srgbChannelToLinear(b);
    const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
    const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
    const sv = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
    return [
      0.2104542553 * l + 0.793617785 * m - 0.0040720468 * sv,
      1.9779984951 * l - 2.428592205 * m + 0.4505937099 * sv,
      0.0259040371 * l + 0.7827717662 * m - 0.808675766 * sv
    ];
  }

  function labToRgb(lab) {
    return xyzToRgb(labToXyz(lab));
  }

  /* --------------------------------------------------------------- hex/rgb */
  function normalizeHex(input) {
    if (input == null) return null;
    const text = String(input).trim().replace(/^#/, '');
    if (/^[0-9a-f]{3}$/i.test(text)) {
      return '#' + text.split('').map((ch) => ch + ch).join('').toUpperCase();
    }
    if (/^[0-9a-f]{6}$/i.test(text)) return '#' + text.toUpperCase();
    return null;
  }

  function hexToRgb(input) {
    const hex = normalizeHex(input);
    if (!hex) return [0, 0, 0];
    return [
      parseInt(hex.slice(1, 3), 16),
      parseInt(hex.slice(3, 5), 16),
      parseInt(hex.slice(5, 7), 16)
    ];
  }

  function rgbToHex(r, g, b) {
    return '#' + [r, g, b]
      .map((value) => clampByte(value).toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase();
  }

  function hexToLab(hex) {
    const rgb = hexToRgb(hex);
    return rgbToLab(rgb[0], rgb[1], rgb[2]);
  }

  function labToHex(lab) {
    const rgb = labToRgb(lab);
    return rgbToHex(rgb[0], rgb[1], rgb[2]);
  }

  /* CIE76: евклидово расстояние в Lab. Единственная «перцептивная» метрика
   * модуля — RGB-расстояние перцептивным не считается и нигде так не названо. */
  function deltaE76(labA, labB) {
    const dl = labA[0] - labB[0];
    const da = labA[1] - labB[1];
    const db = labA[2] - labB[2];
    return Math.sqrt(dl * dl + da * da + db * db);
  }

  function deltaE(hexA, hexB) {
    return deltaE76(hexToLab(hexA), hexToLab(hexB));
  }

  /* -------------------------------------------------------------- HSL/HSV */
  function rgbToHsl(r, g, b) {
    const rr = clampByte(r) / 255;
    const gg = clampByte(g) / 255;
    const bb = clampByte(b) / 255;
    const max = Math.max(rr, gg, bb);
    const min = Math.min(rr, gg, bb);
    const l = (max + min) / 2;
    const d = max - min;
    if (d === 0) return { h: 0, s: 0, l };
    const s = d / (1 - Math.abs(2 * l - 1));
    let h;
    if (max === rr) h = ((gg - bb) / d) % 6;
    else if (max === gg) h = (bb - rr) / d + 2;
    else h = (rr - gg) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
    return { h, s, l };
  }

  function hslToRgb(h, s, l) {
    const hue = ((Number(h) || 0) % 360 + 360) % 360;
    const sat = clamp01(s);
    const light = clamp01(l);
    const c = (1 - Math.abs(2 * light - 1)) * sat;
    const x = c * (1 - Math.abs((hue / 60) % 2 - 1));
    const m = light - c / 2;
    let rr = 0;
    let gg = 0;
    let bb = 0;
    if (hue < 60) { rr = c; gg = x; bb = 0; }
    else if (hue < 120) { rr = x; gg = c; bb = 0; }
    else if (hue < 180) { rr = 0; gg = c; bb = x; }
    else if (hue < 240) { rr = 0; gg = x; bb = c; }
    else if (hue < 300) { rr = x; gg = 0; bb = c; }
    else { rr = c; gg = 0; bb = x; }
    return [Math.round((rr + m) * 255), Math.round((gg + m) * 255), Math.round((bb + m) * 255)];
  }

  function hexToHsl(hex) {
    const rgb = hexToRgb(hex);
    return rgbToHsl(rgb[0], rgb[1], rgb[2]);
  }

  function hslToHex(h, s, l) {
    const rgb = hslToRgb(h, s, l);
    return rgbToHex(rgb[0], rgb[1], rgb[2]);
  }

  /* ------------------------------------------------------------ светимость */
  /* Относительная светимость WCAG 2.2 — для контраста, а не для Lab. */
  function luminance(hex) {
    const rgb = hexToRgb(hex);
    return 0.2126 * srgbToLinear(rgb[0]) + 0.7152 * srgbToLinear(rgb[1]) + 0.0722 * srgbToLinear(rgb[2]);
  }

  function contrastRatio(hexA, hexB) {
    const a = luminance(hexA);
    const b = luminance(hexB);
    const hi = Math.max(a, b);
    const lo = Math.min(a, b);
    return (hi + 0.05) / (lo + 0.05);
  }

  function compareColors(hexA, hexB) {
    const a = normalizeHex(hexA);
    const b = normalizeHex(hexB);
    if (!a || !b) throw new Error('Сравнивать можно только два цвета вида #RRGGBB');
    const labA = hexToLab(a);
    const labB = hexToLab(b);
    return {
      a,
      b,
      deltaE: deltaE76(labA, labB),
      contrast: contrastRatio(a, b),
      luminance: { a: luminance(a), b: luminance(b) }
    };
  }

  /* ------------------------------------------------------- списки цветов */
  function normalizeColors(list) {
    const source = Array.isArray(list) ? list : [];
    const out = [];
    source.forEach((item) => {
      const value = item && typeof item === 'object' ? (item.hex || item.color) : item;
      const hex = normalizeHex(value);
      if (!hex) return;
      if (out.indexOf(hex) === -1) out.push(hex);
    });
    return out;
  }

  function parseHexList(text) {
    return normalizeColors(
      String(text == null ? '' : text).split(/[\s,;]+/).filter(Boolean)
    );
  }

  function toHexList(colors) {
    return normalizeColors(colors);
  }

  function entryHex(entry) {
    if (entry && typeof entry === 'object') return normalizeHex(entry.hex || entry.color);
    return normalizeHex(entry);
  }

  function entryName(entry) {
    if (entry && typeof entry === 'object' && typeof entry.name === 'string') {
      return entry.name.replace(/\s+/g, ' ').trim().slice(0, NAME_LIMIT);
    }
    return '';
  }

  /* ------------------------------------------------------------ хранилище */

  function cleanName(name, fallback) {
    const text = String(name == null ? '' : name).replace(/\s+/g, ' ').trim().slice(0, NAME_LIMIT);
    return text || fallback || 'Моя палитра';
  }

  function emptyStore() {
    return { version: STORE_VERSION, palettes: [] };
  }

  function makePaletteId(name) {
    const slug = String(name || 'palette')
      .toLowerCase()
      .replace(/[^a-zа-я0-9]+/gi, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 24);
    const stamp = Date.now().toString(36);
    const salt = Math.random().toString(36).slice(2, 6);
    return `${slug || 'palette'}-${stamp}${salt}`;
  }

  function sanitizePalette(item) {
    if (!item || typeof item !== 'object') return null;
    const colors = normalizeColors(item.colors);
    if (!colors.length) return null;
    const names = {};
    if (item.names && typeof item.names === 'object') {
      Object.keys(item.names).forEach((key) => {
        const hex = normalizeHex(key);
        if (!hex) return;
        const name = String(item.names[key] || '').replace(/\s+/g, ' ').trim().slice(0, NAME_LIMIT);
        if (name) names[hex] = name;
      });
    }
    return {
      id: String(item.id || makePaletteId(item.name)),
      name: cleanName(item.name, 'Палитра'),
      colors: colors.slice(0, MAX_COLORS),
      names,
      category: cleanName(item.category, 'Общее'),
      favorite: Boolean(item.favorite),
      created: Number(item.created) || Date.now()
    };
  }

  function sanitizeStore(raw) {
    const store = emptyStore();
    if (!raw || typeof raw !== 'object') return store;
    const list = Array.isArray(raw.palettes) ? raw.palettes : [];
    const seen = new Set();
    list.slice(0, MAX_SAVED).forEach((item) => {
      const palette = sanitizePalette(item);
      if (!palette) return;
      if (seen.has(palette.id)) palette.id = makePaletteId(palette.name);
      seen.add(palette.id);
      store.palettes.push(palette);
    });
    return store;
  }

  function findPalette(store, id) {
    const list = store && Array.isArray(store.palettes) ? store.palettes : [];
    return list.find((item) => item.id === id) || null;
  }

  function listPalettes(store, options) {
    const opts = options || {};
    const query = String(opts.query || '').trim().toLowerCase();
    const category = String(opts.category || 'all');
    const list = (store && Array.isArray(store.palettes) ? store.palettes : []).filter((item) => {
      if (query && String(item.name).toLowerCase().indexOf(query) === -1) return false;
      if (category !== 'all' && String(item.category) !== category) return false;
      if (opts.favoriteOnly && !item.favorite) return false;
      return true;
    });
    return list.slice().sort((a, b) => {
      if (Boolean(a.favorite) !== Boolean(b.favorite)) return a.favorite ? -1 : 1;
      return String(a.name).localeCompare(String(b.name), 'ru');
    });
  }

  function addPalette(store, input) {
    const base = sanitizeStore(store);
    const source = input || {};
    const palette = sanitizePalette({
      id: makePaletteId(source.name),
      name: source.name,
      colors: source.colors,
      names: source.names,
      category: source.category,
      favorite: source.favorite,
      created: Date.now()
    });
    if (!palette) throw new Error('Пустая палитра: сохранять нечего');
    const at = base.palettes.findIndex((item) => item.name.toLowerCase() === palette.name.toLowerCase());
    if (at >= 0) {
      palette.id = base.palettes[at].id;
      palette.created = base.palettes[at].created;
      base.palettes[at] = palette;
    } else {
      base.palettes.push(palette);
    }
    base.palettes = base.palettes.slice(-MAX_SAVED);
    return base;
  }

  function duplicatePalette(store, id) {
    const base = sanitizeStore(store);
    const source = findPalette(base, id);
    if (!source) return base;
    const copy = sanitizePalette({
      id: makePaletteId(source.name + '-copy'),
      name: cleanName(source.name + ' (копия)', 'Палитра (копия)'),
      colors: source.colors,
      names: source.names,
      category: source.category,
      favorite: false,
      created: Date.now()
    });
    base.palettes.push(copy);
    return base;
  }

  function renamePalette(store, id, name) {
    const base = sanitizeStore(store);
    const next = cleanName(name, null);
    if (base.palettes.some((item) => item.id !== id && item.name.toLowerCase() === next.toLowerCase())) {
      throw new Error('Палитра с таким именем уже есть');
    }
    base.palettes = base.palettes.map((item) => (
      item.id === id ? Object.assign({}, item, { name: next }) : item
    ));
    return base;
  }

  function deletePalette(store, id) {
    const base = sanitizeStore(store);
    base.palettes = base.palettes.filter((item) => item.id !== id);
    return base;
  }

  function toggleFavorite(store, id) {
    const base = sanitizeStore(store);
    base.palettes = base.palettes.map((item) => (
      item.id === id ? Object.assign({}, item, { favorite: !item.favorite }) : item
    ));
    return base;
  }

  function setCategory(store, id, category) {
    const base = sanitizeStore(store);
    const next = cleanName(category, 'Общее');
    base.palettes = base.palettes.map((item) => (
      item.id === id ? Object.assign({}, item, { category: next }) : item
    ));
    return base;
  }

  function storage() {
    try {
      const ls = root.localStorage;
      if (!ls || typeof ls.setItem !== 'function') return null;
      const probe = '__ds_palette_lab_probe__';
      ls.setItem(probe, '1');
      ls.removeItem(probe);
      return ls;
    } catch (error) {
      return null;
    }
  }

  function loadStore() {
    const ls = storage();
    if (!ls) return emptyStore();
    try {
      return sanitizeStore(JSON.parse(ls.getItem(STORE_KEY) || 'null'));
    } catch (error) {
      return emptyStore();
    }
  }

  function saveStore(store) {
    const ls = storage();
    if (!ls) return false;
    try {
      ls.setItem(STORE_KEY, JSON.stringify(sanitizeStore(store)));
      return true;
    } catch (error) {
      return false;
    }
  }

  /* ------------------------------------------------------- форматы GPL/JSON */
  /* Настоящий GIMP .gpl: шапка, Name/Columns, затем строки «R G B имя».
   * Парсер читает ровно эти строки, а не «любой текст с числами». */
  function toGpl(name, colors, names) {
    const list = normalizeColors(colors);
    if (!list.length) throw new Error('Пустая палитра: нечего сохранять');
    const title = cleanName(name, 'Dither Studio').slice(0, NAME_LIMIT);
    const labels = names && typeof names === 'object' ? names : {};
    const rows = list.map((hex) => {
      const rgb = hexToRgb(hex);
      const cell = (value) => String(value).padStart(3, ' ');
      const label = String(labels[hex] || hex).replace(/[\r\n\t]+/g, ' ').trim();
      return `${cell(rgb[0])} ${cell(rgb[1])} ${cell(rgb[2])}\t${label}`;
    });
    return ['GIMP Palette', `Name: ${title}`, 'Columns: 8', '#'].concat(rows).join('\n') + '\n';
  }

  function parseGplEntries(text) {
    const source = String(text == null ? '' : text);
    const lines = source.split(/\r?\n/);
    const entries = [];
    const hasHeader = /^\s*GIMP Palette/i.test(lines[0] || '');
    if (!hasHeader) {
      // Не .gpl: принимаем только hex-список, иначе это не формат палитры.
      const colors = parseHexList(source);
      if (!colors.length) throw new Error('Это не .gpl: нет шапки «GIMP Palette» и hex-цветов');
      return colors.map((hex) => ({ hex, name: '' }));
    }
    lines.slice(1).forEach((line) => {
      const trimmed = line.trim();
      if (!trimmed || trimmed.charAt(0) === '#') return;
      if (/^(Name|Columns)\s*:/i.test(trimmed)) return;
      const match = trimmed.match(/^(\d{1,3})\s+(\d{1,3})\s+(\d{1,3})(?:\s+(.*))?$/);
      if (!match) return;
      const r = Number(match[1]);
      const g = Number(match[2]);
      const b = Number(match[3]);
      if (r > 255 || g > 255 || b > 255) return;
      const hex = rgbToHex(r, g, b);
      if (entries.some((entry) => entry.hex === hex)) return;
      entries.push({ hex, name: String(match[4] || '').trim().slice(0, NAME_LIMIT) });
    });
    if (!entries.length) throw new Error('В .gpl не найдено ни одного цвета');
    return entries;
  }

  function parseGpl(text) {
    return parseGplEntries(text).map((entry) => entry.hex);
  }

  function toJson(palette) {
    const source = palette || {};
    const colors = normalizeColors(source.colors);
    if (!colors.length) throw new Error('Пустая палитра: нечего сохранять');
    const names = source.names && typeof source.names === 'object' ? source.names : {};
    const payload = {
      format: 'dither-studio-palette',
      version: STORE_VERSION,
      name: cleanName(source.name, 'Палитра'),
      colors,
      names,
      category: cleanName(source.category, 'Общее')
    };
    return JSON.stringify(payload, null, 2) + '\n';
  }

  function fromJson(text) {
    let parsed;
    try {
      parsed = JSON.parse(String(text == null ? '' : text));
    } catch (error) {
      throw new Error('JSON не разобран: ' + error.message);
    }
    if (Array.isArray(parsed)) {
      const colors = normalizeColors(parsed);
      if (!colors.length) throw new Error('В JSON нет цветов');
      return { name: 'Импорт', colors, names: {}, category: 'Общее' };
    }
    if (!parsed || typeof parsed !== 'object') throw new Error('В JSON нет объекта палитры');
    const colors = normalizeColors(parsed.colors || parsed.palette || parsed.hex);
    if (!colors.length) throw new Error('В JSON нет поля colors со списком hex');
    const names = {};
    if (parsed.names && typeof parsed.names === 'object') {
      Object.keys(parsed.names).forEach((key) => {
        const hex = normalizeHex(key);
        const label = String(parsed.names[key] || '').replace(/\s+/g, ' ').trim().slice(0, NAME_LIMIT);
        if (hex && label) names[hex] = label;
      });
    }
    return {
      name: cleanName(parsed.name, 'Импорт'),
      colors,
      names,
      category: cleanName(parsed.category, 'Общее')
    };
  }

  /* ------------------------------------------------------------- гистограмма */
  /* Пиксели собираются в корзины 5 бит на канал: представитель корзины — точное
   * среднее её пикселей, поэтому цвет не «съезжает» на округлении. */
  // 6 бит на канал (64 уровня): ровный серый градиент даёт 64 оттенка, а
  // при 5 битах палитра из 64 цветов физически не могла набрать больше 32.
  const BIN_BITS = 6;
  const BIN_SHIFT = 8 - BIN_BITS;

  function sampleBudget(quality, custom) {
    if (custom) return Math.max(256, Math.round(custom));
    return quality === 'exact' ? 400000 : 20000;
  }

  function buildHistogram(image, options) {
    if (!image || !image.data || !image.width || !image.height) {
      throw new Error('Нет изображения для палитры');
    }
    const opts = options || {};
    const width = image.width;
    const height = image.height;
    const data = image.data;
    const alphaFloor = opts.alphaFloor == null ? 128 : clamp(Math.round(Number(opts.alphaFloor)), 0, 255);
    const budget = sampleBudget(opts.quality, opts.maxPixels);
    const total = width * height;
    const step = Math.max(1, Math.ceil(Math.sqrt(total / budget)));
    const bins = new Map();
    for (let y = 0; y < height; y += step) {
      const rowStart = y * width;
      for (let x = 0; x < width; x += step) {
        const i = (rowStart + x) * 4;
        if (data[i + 3] < alphaFloor) continue;
        const r = data[i];
        const g = data[i + 1];
        const b = data[i + 2];
        const key = ((r >> BIN_SHIFT) << (2 * BIN_BITS)) | ((g >> BIN_SHIFT) << BIN_BITS) | (b >> BIN_SHIFT);
        let bin = bins.get(key);
        if (!bin) {
          bin = { r: 0, g: 0, b: 0, count: 0 };
          bins.set(key, bin);
        }
        bin.r += r;
        bin.g += g;
        bin.b += b;
        bin.count += 1;
      }
    }
    if (!bins.size) throw new Error('В изображении нет видимых пикселей');
    const saturationWeight = opts.saturationWeight == null ? 0.35 : clamp(Number(opts.saturationWeight) || 0, 0, 2);
    const entries = [];
    bins.forEach((bin) => {
      const r = bin.r / bin.count;
      const g = bin.g / bin.count;
      const b = bin.b / bin.count;
      const lab = rgbToLab(r, g, b);
      const max = Math.max(r, g, b);
      const min = Math.min(r, g, b);
      const saturation = max <= 0 ? 0 : (max - min) / max;
      entries.push({
        r,
        g,
        b,
        count: bin.count,
        lab,
        saturation,
        // Частота — база, насыщенность — поправка: цветные пятна не тонут в фоне.
        weight: bin.count * (1 + saturationWeight * saturation)
      });
    });
    return { entries, step, sampled: entries.reduce((sum, entry) => sum + entry.count, 0), alphaFloor };
  }

  function entryWeight(entry) {
    return entry.weight == null ? entry.count || 1 : entry.weight;
  }

  function entryCount(entry) {
    return entry.count || 1;
  }

  function totalWeight(list) {
    return list.reduce((sum, entry) => sum + entryWeight(entry), 0);
  }

  /* Средний цвет набора в линейном свете: смешивание в sRGB темнит, в линейном
   * — честное среднее. Возвращает hex. */
  function averageHex(list) {
    let wr = 0;
    let wg = 0;
    let wb = 0;
    let weight = 0;
    list.forEach((entry) => {
      const c = entryCount(entry);
      wr += srgbToLinear(entry.r) * c;
      wg += srgbToLinear(entry.g) * c;
      wb += srgbToLinear(entry.b) * c;
      weight += c;
    });
    if (!weight) return '#000000';
    return rgbToHex(linearToSrgb(wr / weight), linearToSrgb(wg / weight), linearToSrgb(wb / weight));
  }

  function labSpread(list) {
    let lMin = Infinity;
    let lMax = -Infinity;
    let aMin = Infinity;
    let aMax = -Infinity;
    let bMin = Infinity;
    let bMax = -Infinity;
    list.forEach((entry) => {
      const lab = entry.lab;
      if (lab[0] < lMin) lMin = lab[0];
      if (lab[0] > lMax) lMax = lab[0];
      if (lab[1] < aMin) aMin = lab[1];
      if (lab[1] > aMax) aMax = lab[1];
      if (lab[2] < bMin) bMin = lab[2];
      if (lab[2] > bMax) bMax = lab[2];
    });
    const ranges = [lMax - lMin, aMax - aMin, bMax - bMin];
    let channel = 0;
    for (let i = 1; i < ranges.length; i += 1) if (ranges[i] > ranges[channel]) channel = i;
    return { channel, range: ranges[channel] };
  }

  /* ---------------------------------------------------------------- median cut */
  /* Медианное сечение в Lab: коробка с самым широким разбросом режется по
   * медиане веса (не пополам по счёту), поэтому плотные группы не размываются. */
  function medianCutBoxes(entries, count, options) {
    const opts = options || {};
    const limit = clampCount(count);
    if (!entries.length) return [];
    let boxes = [entries.slice()];
    while (boxes.length < limit) {
      let target = null;
      let targetChannel = 0;
      let targetRange = 0;
      boxes.forEach((box) => {
        if (box.length < 2) return;
        const spread = labSpread(box);
        if (spread.range > targetRange) {
          targetRange = spread.range;
          targetChannel = spread.channel;
          target = box;
        }
      });
      if (!target || targetRange <= 1e-6) break;
      const sorted = target.slice().sort((a, b) => a.lab[targetChannel] - b.lab[targetChannel]);
      const half = totalWeight(sorted) / 2;
      let acc = 0;
      let split = 1;
      for (let i = 0; i < sorted.length - 1; i += 1) {
        acc += entryWeight(sorted[i]);
        if (acc >= half) {
          split = i + 1;
          break;
        }
      }
      split = clamp(split, 1, sorted.length - 1);
      const left = sorted.slice(0, split);
      const right = sorted.slice(split);
      boxes = boxes.filter((box) => box !== target).concat([left, right]);
    }
    return boxes.map((box) => ({
      entries: box,
      hex: averageHex(box),
      weight: totalWeight(box),
      count: box.reduce((sum, entry) => sum + entryCount(entry), 0)
    }));
  }

  function medianCut(entries, count, options) {
    return medianCutBoxes(entries, count, options).map((box) => box.hex);
  }

  /* ------------------------------------------------------------------ k-means */
  function mulberry32(seed) {
    let state = seed >>> 0;
    return function random() {
      state = (state + 0x6D2B79F5) >>> 0;
      let t = state;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function labDist2(a, b) {
    const dl = a[0] - b[0];
    const da = a[1] - b[1];
    const db = a[2] - b[2];
    return dl * dl + da * da + db * db;
  }

  /* Взвешенный k-means в Lab с k-means++ инициализацией на фиксированном seed:
   * одинаковое изображение и seed дают одинаковую палитру. */
  function kmeansClusters(entries, count, options) {
    const opts = options || {};
    const limit = clampCount(count);
    const samples = entries.slice();
    if (!samples.length) return [];
    const random = mulberry32((opts.seed == null ? 20261205 : opts.seed) >>> 0);
    const maxIterations = clamp(Math.round(Number(opts.iterations) || 24), 1, 100);
    const k = Math.min(limit, samples.length);
    const centroids = [];
    centroids.push(samples[Math.floor(random() * samples.length)].lab.slice());
    while (centroids.length < k) {
      const distances = samples.map((sample) => {
        let best = Infinity;
        centroids.forEach((centroid) => {
          const d = labDist2(sample.lab, centroid);
          if (d < best) best = d;
        });
        return best;
      });
      const total = distances.reduce((sum, value) => sum + value, 0);
      if (!(total > 1e-9)) break;
      let target = random() * total;
      let index = distances.length - 1;
      for (let i = 0; i < distances.length; i += 1) {
        target -= distances[i];
        if (target <= 0) {
          index = i;
          break;
        }
      }
      centroids.push(samples[index].lab.slice());
    }
    const kk = centroids.length;
    const assign = new Array(samples.length).fill(0);
    for (let iteration = 0; iteration < maxIterations; iteration += 1) {
      let changed = false;
      for (let i = 0; i < samples.length; i += 1) {
        let best = 0;
        let bestDistance = Infinity;
        for (let j = 0; j < kk; j += 1) {
          const d = labDist2(samples[i].lab, centroids[j]);
          if (d < bestDistance) {
            bestDistance = d;
            best = j;
          }
        }
        if (assign[i] !== best) {
          assign[i] = best;
          changed = true;
        }
      }
      const sums = [];
      for (let j = 0; j < kk; j += 1) sums.push([0, 0, 0, 0]);
      for (let i = 0; i < samples.length; i += 1) {
        const w = entryWeight(samples[i]);
        const bucket = sums[assign[i]];
        bucket[0] += samples[i].lab[0] * w;
        bucket[1] += samples[i].lab[1] * w;
        bucket[2] += samples[i].lab[2] * w;
        bucket[3] += w;
      }
      for (let j = 0; j < kk; j += 1) {
        const bucket = sums[j];
        if (bucket[3] > 0) {
          centroids[j] = [bucket[0] / bucket[3], bucket[1] / bucket[3], bucket[2] / bucket[3]];
        } else {
          // Пустой кластер переезжает в самую дальнюю точку: k не «схлопывается».
          let far = samples[0];
          let farDistance = -1;
          samples.forEach((sample) => {
            let nearest = Infinity;
            centroids.forEach((centroid) => {
              const d = labDist2(sample.lab, centroid);
              if (d < nearest) nearest = d;
            });
            if (nearest > farDistance) {
              farDistance = nearest;
              far = sample;
            }
          });
          centroids[j] = far.lab.slice();
        }
      }
      if (!changed) break;
    }
    const clusters = [];
    for (let j = 0; j < kk; j += 1) clusters.push({ entries: [], weight: 0, count: 0 });
    for (let i = 0; i < samples.length; i += 1) {
      const cluster = clusters[assign[i]];
      cluster.entries.push(samples[i]);
      cluster.weight += entryWeight(samples[i]);
      cluster.count += entryCount(samples[i]);
    }
    return clusters
      .filter((cluster) => cluster.entries.length)
      .map((cluster) => {
        const lab = cluster.entries.reduce((acc, sample) => {
          const w = entryWeight(sample);
          return [acc[0] + sample.lab[0] * w, acc[1] + sample.lab[1] * w, acc[2] + sample.lab[2] * w];
        }, [0, 0, 0]);
        const total = cluster.weight || 1;
        return {
          entries: cluster.entries,
          hex: averageHex(cluster.entries),
          weight: cluster.weight,
          count: cluster.count,
          centroid: [lab[0] / total, lab[1] / total, lab[2] / total]
        };
      });
  }

  function kmeans(entries, count, options) {
    return kmeansClusters(entries, count, options).map((cluster) => cluster.hex);
  }

  /* ------------------------------------------------------------- сортировка */
  function sortPalette(colors, mode) {
    const list = normalizeColors(colors);
    const kind = mode || 'luminance';
    const lab = new Map(list.map((hex) => [hex, hexToLab(hex)]));
    return list.slice().sort((a, b) => {
      const la = lab.get(a);
      const lb = lab.get(b);
      if (kind === 'hue') {
        const ha = hexToHsl(a).h;
        const hb = hexToHsl(b).h;
        if (Math.abs(ha - hb) > 0.5) return ha - hb;
        return la[0] - lb[0];
      }
      if (kind === 'saturation') {
        const sa = hexToHsl(a).s;
        const sb = hexToHsl(b).s;
        if (Math.abs(sa - sb) > 0.002) return sb - sa;
        return la[0] - lb[0];
      }
      return la[0] - lb[0];
    });
  }

  /* --------------------------------------------------------- слияние/похожие */
  function mergeSimilar(colors, threshold) {
    const list = normalizeColors(colors);
    const limit = threshold == null ? MERGE_THRESHOLD : Math.max(0, Number(threshold) || 0);
    const groups = [];
    list.forEach((hex) => {
      const lab = hexToLab(hex);
      let target = null;
      groups.forEach((group) => {
        if (target) return;
        if (deltaE76(group.lab, lab) < limit) target = group;
      });
      if (target) {
        target.colors.push(hex);
        target.lab = hexToLab(averageHex(target.colors.map((item) => ({
          r: hexToRgb(item)[0],
          g: hexToRgb(item)[1],
          b: hexToRgb(item)[2],
          count: 1
        }))));
      } else {
        groups.push({ lab, colors: [hex] });
      }
    });
    return groups.map((group) => (group.colors.length === 1 ? group.colors[0] : averageHex(group.colors.map((hex) => ({
      r: hexToRgb(hex)[0],
      g: hexToRgb(hex)[1],
      b: hexToRgb(hex)[2],
      count: 1
    })))));
  }

  function findSimilar(colors, hex, threshold) {
    const base = normalizeHex(hex);
    if (!base) return [];
    const limit = threshold == null ? MERGE_THRESHOLD : Math.max(0, Number(threshold) || 0);
    const baseLab = hexToLab(base);
    return normalizeColors(colors)
      .filter((item) => item !== base)
      .map((item) => ({ hex: item, deltaE: deltaE76(baseLab, hexToLab(item)) }))
      .filter((item) => item.deltaE < limit)
      .sort((a, b) => a.deltaE - b.deltaE);
  }

  /* --------------------------------------------------------------- гармонии */
  function hueHarmony(baseHex, offsets) {
    const base = normalizeHex(baseHex) || '#A62B58';
    const hsl = hexToHsl(base);
    const out = [];
    offsets.forEach((offset, index) => {
      let light = hsl.l;
      let sat = hsl.s;
      let hex = hslToHex(hsl.h + offset, sat, light);
      let guard = 0;
      while (out.indexOf(hex) !== -1 && guard < 12) {
        // Ахроматический базовый цвет не меняется от поворота тона: тогда
        // расходимся насыщенностью, а не повторяем один и тот же hex.
        if (hsl.s < 0.02 && index > 0) {
          sat = clamp(sat + 0.22, 0, 1);
          light = clamp(light + (light > 0.5 ? -0.07 : 0.07), 0.06, 0.94);
        } else {
          light = clamp(light + (light > 0.5 ? -0.08 : 0.08), 0.04, 0.96);
        }
        hex = hslToHex(hsl.h + offset, sat, light);
        guard += 1;
      }
      out.push(hex);
    });
    return out;
  }

  function monochromatic(baseHex, count) {
    const base = normalizeHex(baseHex) || '#A62B58';
    const hsl = hexToHsl(base);
    const wanted = clamp(Math.round(Number(count) || 5), 3, 8);
    const out = [base];
    const candidates = [];
    const step = 0.035;
    for (let i = 1; i <= 24; i += 1) {
      const offset = (i % 2 === 1 ? 1 : -1) * Math.ceil(i / 2) * step;
      const light = hsl.l + offset;
      if (light <= 0.02 || light >= 0.98) continue;
      candidates.push(hslToHex(hsl.h, hsl.s, light));
    }
    if (hsl.s < 0.08) {
      for (let i = 1; i <= 11; i += 1) candidates.push(hslToHex(hsl.h, i * 0.09, hsl.l));
    }
    candidates.forEach((hex) => {
      if (out.length >= wanted) return;
      if (out.indexOf(hex) === -1) out.push(hex);
    });
    return out.slice(0, wanted);
  }

  function harmony(baseHex, type, options) {
    const kind = type || 'complementary';
    const opts = options || {};
    const base = normalizeHex(baseHex) || '#A62B58';
    if (kind === 'complementary') return hueHarmony(base, [0, 180]);
    if (kind === 'analogous') return hueHarmony(base, [-30, 0, 30]);
    if (kind === 'triadic') return hueHarmony(base, [0, 120, 240]);
    if (kind === 'split-complementary') return hueHarmony(base, [0, 150, 210]);
    if (kind === 'monochromatic') return monochromatic(base, opts.count);
    throw new Error('Неизвестная гармония: ' + kind);
  }

  function harmonyTypes() {
    return HARMONY_TYPES.map((item) => Object.assign({}, item));
  }

  /* ------------------------------------------------------ извлечение палитры */
  function extractOptions(options) {
    if (typeof options === 'number') return { count: options };
    return Object.assign({}, options || {});
  }

  function extractClusters(image, options) {
    const opts = extractOptions(options);
    const count = clampCount(opts.count);
    const histogram = buildHistogram(image, opts);
    const algorithm = opts.algorithm === 'kmeans' ? 'kmeans' : 'median-cut';
    const clusters = algorithm === 'kmeans'
      ? kmeansClusters(histogram.entries, count, { seed: opts.seed, iterations: opts.iterations })
      : medianCutBoxes(histogram.entries, count, opts);
    const total = clusters.reduce((sum, cluster) => sum + cluster.count, 0) || 1;
    const result = [];
    clusters.forEach((cluster) => {
      if (result.some((item) => item.hex === cluster.hex)) return;
      result.push({
        hex: cluster.hex,
        lab: hexToLab(cluster.hex),
        count: cluster.count,
        share: cluster.count / total
      });
    });
    return { clusters: result, histogram, algorithm, sorted: sortPalette(result.map((item) => item.hex), 'luminance') };
  }

  function extractPalette(image, options) {
    return extractClusters(image, options).sorted;
  }

  function extractPaletteDetailed(image, options) {
    const info = extractClusters(image, options);
    const byHex = new Map(info.clusters.map((item) => [item.hex, item]));
    return info.sorted.map((hex) => byHex.get(hex) || { hex, lab: hexToLab(hex), count: 0, share: 0 });
  }

  /* ------------------------------------------------------------- квантизация */
  function contrastImage(image, amount) {
    const value = clamp(Number(amount) || 0, -1, 1);
    const out = new Uint8ClampedArray(image.data.length);
    const k = 1 + value;
    const data = image.data;
    for (let i = 0; i < data.length; i += 4) {
      out[i] = clampByte(((data[i] / 255 - 0.5) * k + 0.5) * 255);
      out[i + 1] = clampByte(((data[i + 1] / 255 - 0.5) * k + 0.5) * 255);
      out[i + 2] = clampByte(((data[i + 2] / 255 - 0.5) * k + 0.5) * 255);
      out[i + 3] = data[i + 3];
    }
    return { width: image.width, height: image.height, data: out };
  }

  /* Пошаговый квантизатор: одна и та же арифметика для превью по порциям и для
   * полного прохода quantize(). Превью вызывает stepRows по несколько строк за
   * кадр, поэтому интерфейс не замирает; устаревшие проходы отбрасываются по
   * token в UI, а не внутри модели. */
  function createQuantizer(image, colors, options) {
    if (!image || !image.data || !image.width || !image.height) {
      throw new Error('Нет изображения для квантизации');
    }
    const opts = options || {};
    const palette = normalizeColors(colors).slice(0, MAX_COLORS);
    if (!palette.length) throw new Error('Палитра пуста: квантизовать нечем');
    const width = image.width;
    const height = image.height;
    const source = image.data;
    const out = new Uint8ClampedArray(width * height * 4);
    const paletteRgb = palette.map((hex) => hexToRgb(hex));
    const paletteOk = paletteRgb.map((rgb) => rgbToOklab(rgb[0], rgb[1], rgb[2]));
    const dither = opts.dither === 'bayer' || opts.dither === 'floyd' ? opts.dither : 'none';
    const alphaFloor = opts.alphaFloor == null ? 1 : clamp(Math.round(Number(opts.alphaFloor)), 0, 255);
    const spread = opts.strength == null ? 1 : clamp(Number(opts.strength) || 0, 0, 1);
    const bayerStrength = spread * 64;
    const cache = new Map();
    let cursor = 0;
    let done = false;
    let errorCurrent = null;
    let errorNext = null;

    function nearestIndex(r, g, b) {
      const rr = clampByte(r);
      const gg = clampByte(g);
      const bb = clampByte(b);
      const key = (rr << 16) | (gg << 8) | bb;
      const cached = cache.get(key);
      if (cached !== undefined) return cached;
      const lab = rgbToOklab(rr, gg, bb);
      let best = 0;
      let bestDistance = Infinity;
      for (let i = 0; i < paletteOk.length; i += 1) {
        const d = labDist2(lab, paletteOk[i]);
        if (d < bestDistance) {
          bestDistance = d;
          best = i;
        }
      }
      cache.set(key, best);
      return best;
    }

    function processRow(y) {
      const rowOffset = y * width * 4;
      const bayerRow = y % 4;
      const serpentine = dither === 'floyd' && (y % 2 === 1);
      if (dither === 'floyd') {
        if (!errorCurrent) errorCurrent = new Float32Array(width * 3);
        errorNext = new Float32Array(width * 3);
      }
      for (let step = 0; step < width; step += 1) {
        const x = serpentine ? width - 1 - step : step;
        const i = rowOffset + x * 4;
        const alpha = source[i + 3];
        if (alpha < alphaFloor) continue;
        let r = source[i];
        let g = source[i + 1];
        let b = source[i + 2];
        if (dither === 'bayer') {
          const threshold = (BAYER4[bayerRow * 4 + (x % 4)] + 0.5) / 16 - 0.5;
          const shift = threshold * bayerStrength;
          r = clampByte(r + shift);
          g = clampByte(g + shift);
          b = clampByte(b + shift);
        } else if (dither === 'floyd') {
          const base = x * 3;
          r = clampByte(r + errorCurrent[base]);
          g = clampByte(g + errorCurrent[base + 1]);
          b = clampByte(b + errorCurrent[base + 2]);
        }
        const index = nearestIndex(r, g, b);
        const target = paletteRgb[index];
        out[i] = target[0];
        out[i + 1] = target[1];
        out[i + 2] = target[2];
        out[i + 3] = alpha;
        if (dither === 'floyd') {
          const errR = r - target[0];
          const errG = g - target[1];
          const errB = b - target[2];
          const base = x * 3;
          const push = (targetX, targetY, factor) => {
            if (targetX < 0 || targetX >= width) return;
            const at = targetX * 3;
            const buffer = targetY === y ? errorCurrent : errorNext;
            buffer[at] += errR * factor;
            buffer[at + 1] += errG * factor;
            buffer[at + 2] += errB * factor;
          };
          const direction = serpentine ? -1 : 1;
          push(x + direction, y, 7 / 16);
          push(x - direction, y + 1, 3 / 16);
          push(x, y + 1, 5 / 16);
          push(x + direction, y + 1, 1 / 16);
        }
      }
      if (dither === 'floyd') {
        errorCurrent = errorNext;
        errorNext = null;
      }
    }

    function stepRows(rows) {
      if (done) return true;
      const batch = clamp(Math.round(Number(rows) || 1), 1, height);
      const end = Math.min(height, cursor + batch);
      for (; cursor < end; cursor += 1) processRow(cursor);
      done = cursor >= height;
      return done;
    }

    function progress() {
      return height ? cursor / height : 1;
    }

    function getResult() {
      return { width, height, data: out };
    }

    return {
      width,
      height,
      palette,
      dither,
      stepRows,
      progress,
      getResult,
      isDone() {
        return done;
      }
    };
  }

  function quantize(image, colors, options) {
    const quantizer = createQuantizer(image, colors, options);
    quantizer.stepRows(quantizer.height);
    return quantizer.getResult();
  }

  function countUnique(data) {
    const seen = new Set();
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] === 0) continue;
      seen.add((data[i] << 16) | (data[i + 1] << 8) | data[i + 2]);
    }
    return seen.size;
  }

  /* -------------------------------------------------------------- модель API */
  const api = {
    VERSION,
    MIN_COLORS,
    MAX_COLORS,
    COUNT_PRESETS,
    MERGE_THRESHOLD,
    STORE_KEY,
    STORE_VERSION,
    NAME_LIMIT,
    ALGORITHMS,
    QUALITIES,
    DITHERS,
    HARMONY_TYPES,

    clamp,
    clampByte,
    clampCount,
    plural,
    describeCount,

    srgbToLinear,
    linearToSrgb,
    rgbToXyz,
    xyzToRgb,
    xyzToLab,
    labToXyz,
    rgbToLab,
    rgbToOklab,
    labToRgb,
    normalizeHex,
    hexToRgb,
    rgbToHex,
    hexToLab,
    labToHex,
    deltaE76,
    deltaE,
    rgbToHsl,
    hslToRgb,
    hexToHsl,
    hslToHex,
    luminance,
    contrastRatio,
    compareColors,

    normalizeColors,
    parseHexList,
    toHexList,
    entryHex,
    entryName,

    cleanName,
    emptyStore,
    makePaletteId,
    sanitizePalette,
    sanitizeStore,
    findPalette,
    listPalettes,
    addPalette,
    duplicatePalette,
    renamePalette,
    deletePalette,
    toggleFavorite,
    setCategory,
    loadStore,
    saveStore,

    toGpl,
    parseGpl,
    parseGplEntries,
    toJson,
    fromJson,

    buildHistogram,
    medianCutBoxes,
    medianCut,
    kmeansClusters,
    kmeans,
    extractPalette,
    extractPaletteDetailed,
    sortPalette,
    mergeSimilar,
    findSimilar,
    harmony,
    harmonyTypes,
    monochromatic,

    contrastImage,
    createQuantizer,
    quantize,
    countUnique
  };

  root.DSA_PALETTE_LAB = api;

  /* ------------------------------------------------------------- интерфейс */
  if (typeof root.document === 'undefined' || !root.document) return;

  const doc = root.document;

  const STYLE = `
  .pl-wrap { display: flex; flex-direction: column; gap: var(--ds-5); }
  .pl-split { display: grid; grid-template-columns: minmax(0, 1.05fr) minmax(0, 1fr); gap: var(--ds-5); align-items: start; }
  .pl-panel { display: flex; flex-direction: column; gap: var(--ds-4); padding: var(--ds-4); border: 1px solid var(--ds-line-soft); border-radius: var(--ds-r-md); background: var(--ds-paper); min-width: 0; }
  .pl-panel-head { display: flex; align-items: center; justify-content: space-between; gap: var(--ds-3); flex-wrap: wrap; }
  .pl-h { margin: 0; font: 600 var(--ds-fs-sm) / var(--ds-lh-tight) var(--ds-font); text-transform: uppercase; letter-spacing: .06em; color: var(--ds-ink-3); }
  .pl-swatches { display: grid; grid-template-columns: repeat(auto-fill, minmax(78px, 1fr)); gap: var(--ds-3); }
  .pl-swatch { display: flex; flex-direction: column; gap: 3px; padding: var(--ds-2); border: 1px solid var(--ds-line); border-radius: var(--ds-r-sm); background: var(--ds-paper); color: var(--ds-ink); text-align: left; cursor: pointer; min-height: 44px; font: inherit; }
  .pl-swatch:hover { border-color: var(--ds-line-hover); }
  .pl-swatch.is-selected { border-color: var(--ds-rose); box-shadow: 0 0 0 1px var(--ds-rose) inset; }
  .pl-swatch:focus-visible { outline: none; box-shadow: var(--ds-focus); }
  .pl-chip { display: block; height: 24px; border-radius: var(--ds-r-xs); border: 1px solid var(--ds-line); }
  .pl-hex { font: var(--ds-fs-2xs) / 1.4 var(--ds-mono); color: var(--ds-ink-2); font-variant-numeric: var(--ds-num); }
  .pl-name { font: var(--ds-fs-2xs) / 1.3 var(--ds-font); color: var(--ds-ink-3); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .pl-strip { display: flex; height: 22px; border: 1px solid var(--ds-line); border-radius: var(--ds-r-xs); overflow: hidden; }
  .pl-strip i { flex: 1 1 auto; }
  .pl-editor { display: flex; flex-direction: column; gap: var(--ds-3); padding: var(--ds-3); border: 1px dashed var(--ds-line); border-radius: var(--ds-r-sm); background: var(--ds-paper-2); }
  .pl-row { display: flex; align-items: center; gap: var(--ds-3); flex-wrap: wrap; }
  .pl-row > label { display: inline-flex; align-items: center; gap: var(--ds-2); font: var(--ds-fs-sm) / var(--ds-lh) var(--ds-font); color: var(--ds-ink-2); }
  .pl-row input[type="text"], .pl-row input[type="search"] { min-height: var(--h-ctl); padding: 0 var(--ds-3); border: 1px solid var(--ds-line-control); border-radius: var(--ds-r-sm); background: var(--ds-paper); color: var(--ds-ink); font: var(--ds-fs-sm) / var(--ds-lh) var(--ds-font); min-width: 0; }
  .pl-row input[type="color"] { width: 44px; height: var(--h-ctl); padding: 0; border: 1px solid var(--ds-line-control); border-radius: var(--ds-r-sm); background: var(--ds-paper); }
  .pl-row input[type="range"] { accent-color: var(--ds-rose); width: 120px; }
  .pl-row select { min-height: var(--h-ctl); padding: 0 var(--ds-3); border: 1px solid var(--ds-line-control); border-radius: var(--ds-r-sm); background: var(--ds-paper); color: var(--ds-ink); font: var(--ds-fs-sm) / var(--ds-lh) var(--ds-font); }
  .pl-row input:focus-visible, .pl-row select:focus-visible { outline: none; box-shadow: var(--ds-focus); }
  .pl-btns { display: flex; flex-wrap: wrap; gap: var(--ds-2); }
  .pl-btn { min-height: var(--h-ctl); }
  .pl-previews { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: var(--ds-3); }
  .pl-canvas-box { display: flex; flex-direction: column; gap: var(--ds-2); min-width: 0; }
  .pl-canvas-frame { border: 1px solid var(--ds-line); border-radius: var(--ds-r-sm); background: var(--ds-mat); display: grid; place-items: center; min-height: 168px; overflow: hidden; }
  .pl-canvas-frame canvas { display: block; max-width: 100%; height: auto; }
  .pl-cap { font: var(--ds-fs-xs) / var(--ds-lh) var(--ds-font); color: var(--ds-ink-2); text-transform: uppercase; letter-spacing: .05em; }
  .pl-meta { display: flex; flex-wrap: wrap; gap: var(--ds-4); font: var(--ds-fs-xs) / var(--ds-lh) var(--ds-mono); color: var(--ds-ink-2); font-variant-numeric: var(--ds-num); }
  .pl-saved { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: var(--ds-2); }
  .pl-saved-row { display: flex; align-items: center; gap: var(--ds-3); padding: var(--ds-2) var(--ds-3); border: 1px solid var(--ds-line-soft); border-radius: var(--ds-r-sm); background: var(--ds-paper); flex-wrap: wrap; }
  .pl-saved-row.is-current { border-color: var(--ds-rose); }
  .pl-saved-strip { flex: 0 1 96px; display: flex; height: 18px; border: 1px solid var(--ds-line); border-radius: var(--ds-r-xs); overflow: hidden; }
  .pl-saved-strip i { flex: 1 1 auto; }
  .pl-saved-info { display: flex; flex-direction: column; gap: 1px; min-width: 120px; flex: 1 1 140px; }
  .pl-saved-name { font: 600 var(--ds-fs-sm) / var(--ds-lh-tight) var(--ds-font); color: var(--ds-ink); }
  .pl-saved-meta { font: var(--ds-fs-2xs) / 1.3 var(--ds-font); color: var(--ds-ink-3); }
  .pl-empty { text-align: center; }
  /* .s26-empty/.btn задают display, поэтому атрибут hidden сам по себе их не
   * скрывает: без этого правила пустое состояние остаётся на экране. */
  .pl-wrap [hidden] { display: none !important; }
  .pl-empty p { margin: 0; }
  .pl-empty-title { font: 600 var(--ds-fs-lg) / var(--ds-lh-tight) var(--ds-font); color: var(--ds-ink); }
  .pl-details { border: 1px solid var(--ds-line-soft); border-radius: var(--ds-r-md); background: var(--ds-paper-2); padding: var(--ds-3) var(--ds-4); }
  .pl-details > summary { cursor: pointer; font: 600 var(--ds-fs-sm) / var(--ds-lh) var(--ds-font); color: var(--ds-ink-2); }
  .pl-details > summary:focus-visible { outline: none; box-shadow: var(--ds-focus); border-radius: var(--ds-r-xs); }
  .pl-details-body { display: flex; flex-direction: column; gap: var(--ds-3); padding-top: var(--ds-3); }
  .pl-textarea { width: 100%; min-height: 84px; padding: var(--ds-3); border: 1px solid var(--ds-line-control); border-radius: var(--ds-r-sm); background: var(--ds-paper); color: var(--ds-ink); font: var(--ds-fs-sm) / var(--ds-lh) var(--ds-mono); resize: vertical; }
  .pl-textarea:focus-visible { outline: none; box-shadow: var(--ds-focus); }
  .pl-file { font: var(--ds-fs-sm) / var(--ds-lh) var(--ds-font); color: var(--ds-ink-2); }
  .pl-hint { font: var(--ds-fs-xs) / var(--ds-lh) var(--ds-font); color: var(--ds-ink-3); }
  .pl-busy { color: var(--ds-rose); }
  @media (max-width: 900px) {
    .pl-split { grid-template-columns: minmax(0, 1fr); }
  }
  @media (max-width: 560px) {
    .pl-panel { padding: var(--ds-3); }
    .pl-btn, .pl-swatch, .pl-row input[type="text"], .pl-row select, .pl-row input[type="color"] { min-height: 44px; }
    .pl-previews { grid-template-columns: minmax(0, 1fr); }
    .pl-swatches { grid-template-columns: repeat(auto-fill, minmax(96px, 1fr)); }
  }
  `;

  function studio() {
    return root.DSSTUDIO || null;
  }

  function now() {
    return (root.performance && root.performance.now) ? root.performance.now() : Date.now();
  }

  function nextTick(fn) {
    if (root.requestAnimationFrame) root.requestAnimationFrame(fn);
    else root.setTimeout(fn, 16);
  }

  function stringFromError(error) {
    return error && error.message ? error.message : String(error);
  }

  /* Превью всегда уменьшенное: полное разрешение нужно движку, а не панели. */
  function reduceImage(image, maxSide) {
    if (!image || !image.width || !image.height) return null;
    const limit = Math.max(64, Math.round(Number(maxSide) || 384));
    if (image.width <= limit && image.height <= limit) return image;
    const canvas = doc.createElement('canvas');
    const scale = Math.min(1, limit / Math.max(image.width, image.height));
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    const buffer = doc.createElement('canvas');
    buffer.width = image.width;
    buffer.height = image.height;
    buffer.getContext('2d').putImageData(
      new ImageData(new Uint8ClampedArray(image.data), image.width, image.height),
      0,
      0
    );
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(buffer, 0, 0, canvas.width, canvas.height);
    return ctx.getImageData(0, 0, canvas.width, canvas.height);
  }

  function ui() {
    const el = (root.DSSTUDIO && root.DSSTUDIO.el) || null;

    const state = {
      view: null,
      image: null,
      colors: [],
      names: {},
      selected: null,
      count: 16,
      algorithm: 'median-cut',
      quality: 'fast',
      alphaFloor: 128,
      dither: 'none',
      contrast: 0,
      token: 0,
      busy: false,
      store: loadStore(),
      savedId: null,
      query: '',
      category: 'all',
      favoriteOnly: false,
      name: 'Моя палитра',
      categoryName: 'Общее',
      nodes: {}
    };

    function S() {
      const value = studio();
      if (!value) throw new Error('Каркас модулей 2.6 не подключён');
      return value;
    }

    function setStatus(text, isError) {
      if (!state.view) return;
      state.view.setStatus(text || '', isError ? 'err' : undefined);
    }

    function toast(text, kind) {
      if (studio()) studio().toast(text, kind);
    }

    /* Цвет бумаги — из токена --ds-paper: в подсказке не должно быть
     * захардкоженного hex, иначе подпись разойдётся с design.css. */
    function paperHex() {
      try {
        const styles = root.getComputedStyle ? root.getComputedStyle(doc.documentElement) : null;
        const value = styles ? styles.getPropertyValue('--ds-paper').trim() : '';
        return normalizeHex(value) || '#FCFAFB';
      } catch (error) {
        return '#FCFAFB';
      }
    }

    function setActionDisabled(id, disabled) {
      if (!state.view) return;
      const node = state.view.actions.querySelector('[data-s26-action="' + id + '"]');
      if (node) node.disabled = Boolean(disabled);
    }

    function syncActions() {
      const empty = !state.colors.length;
      ['apply', 'apply-dither', 'save', 'gpl', 'json'].forEach((id) => setActionDisabled(id, empty));
    }

    /* ------------------------------------------------------------- источник */
    function takeFrame() {
      const frame = S().sourceImage(384) || reduceImage(S().previewImage(), 384);
      if (!frame) {
        toast('Нет кадра: сначала откройте изображение', 'err');
        setStatus('Кадр не взят: в приложении нет изображения', true);
        return false;
      }
      state.image = frame;
      state.names = {};
      state.selected = null;
      state.view.setSubtitle('Кадр ' + frame.width + '×' + frame.height + ': палитра в Lab, дизеринг и экспорт');
      if (state.nodes.empty) state.nodes.empty.hidden = true;
      extract();
      return true;
    }

    function extract() {
      if (!state.image) return;
      let detailed;
      try {
        detailed = extractPaletteDetailed(state.image, {
          count: state.count,
          algorithm: state.algorithm,
          quality: state.quality,
          alphaFloor: state.alphaFloor
        });
      } catch (error) {
        setStatus('Палитра не извлеклась: ' + stringFromError(error), true);
        return;
      }
      state.colors = detailed.map((entry) => entry.hex);
      state.names = {};
      state.selected = state.colors[0] || null;
      state.savedId = null;
      renderSwatches();
      renderEditor();
      renderStrip();
      renderSaved();
      syncActions();
      schedulePreview();
      setStatus('Палитра: ' + describeCount(state.colors.length) + ' · ' +
        (state.algorithm === 'kmeans' ? 'K-Means' : 'Median Cut') +
        (state.quality === 'exact' ? ' · точно' : ' · быстро'));
    }

    /* --------------------------------------------------------------- свотчи */
    function ensureNodes() {
      return state.nodes;
    }

    function renderSwatches() {
      const grid = ensureNodes().swatches;
      if (!grid) return;
      grid.textContent = '';
      if (!state.colors.length) {
        grid.appendChild(el('p', { class: 's26-muted', text: 'Палитра пуста: возьмите кадр или добавьте цвет.' }));
        return;
      }
      state.colors.forEach((hex) => {
        const name = state.names[hex] || '';
        const label = 'Образец ' + hex + (name ? ', ' + name : '');
        const button = el('button', {
          type: 'button',
          class: 'pl-swatch' + (hex === state.selected ? ' is-selected' : ''),
          'aria-pressed': hex === state.selected ? 'true' : 'false',
          'aria-label': label,
          title: label
        }, [
          el('span', { class: 'pl-chip', style: { background: hex }, 'aria-hidden': 'true' }),
          el('span', { class: 'pl-hex', text: hex }),
          el('span', { class: 'pl-name', text: name })
        ]);
        button.addEventListener('click', () => {
          state.selected = hex;
          renderSwatches();
          renderEditor();
        });
        grid.appendChild(button);
      });
    }

    function replaceColor(from, to) {
      const at = state.colors.indexOf(from);
      if (at < 0) return;
      const twin = state.colors.indexOf(to);
      if (twin >= 0 && twin !== at) {
        // Цвет уже есть в палитре: не плодим дубликат, а убираем прежний образец.
        state.colors.splice(at, 1);
        state.selected = to;
        return;
      }
      state.colors[at] = to;
      const name = state.names[from];
      delete state.names[from];
      if (name) state.names[to] = name;
      state.selected = to;
    }

    function renderEditor() {
      const host = ensureNodes().editor;
      if (!host) return;
      host.textContent = '';
      const hex = state.selected;
      if (!hex || state.colors.indexOf(hex) === -1) {
        host.appendChild(el('p', {
          class: 's26-muted',
          text: 'Выберите образец: цвет, имя, порядок и удаление — здесь.'
        }));
        return;
      }
      const index = state.colors.indexOf(hex);
      const colorInput = el('input', {
        type: 'color',
        value: hex.toLowerCase(),
        'aria-label': 'Цвет образца ' + hex,
        class: 'pl-color'
      });
      colorInput.addEventListener('change', () => {
        const next = normalizeHex(colorInput.value);
        if (!next) return;
        replaceColor(hex, next);
        renderSwatches();
        renderEditor();
        renderStrip();
        schedulePreview();
      });
      const hexInput = el('input', {
        type: 'text',
        value: hex,
        maxlength: '7',
        'aria-label': 'HEX образца ' + hex,
        class: 'pl-hexinput',
        spellcheck: 'false',
        autocomplete: 'off'
      });
      hexInput.addEventListener('change', () => {
        const next = normalizeHex(hexInput.value);
        if (!next) {
          hexInput.value = hex;
          setStatus('HEX не разобран: нужен #RRGGBB', true);
          return;
        }
        replaceColor(hex, next);
        renderSwatches();
        renderEditor();
        renderStrip();
        schedulePreview();
      });
      const nameInput = el('input', {
        type: 'text',
        value: state.names[hex] || '',
        maxlength: String(NAME_LIMIT),
        placeholder: 'Имя образца',
        'aria-label': 'Имя образца ' + hex,
        class: 'pl-nameinput'
      });
      nameInput.addEventListener('change', () => {
        const value = nameInput.value.replace(/\s+/g, ' ').trim().slice(0, NAME_LIMIT);
        if (value) state.names[hex] = value;
        else delete state.names[hex];
        renderSwatches();
      });
      const copyButton = el('button', { type: 'button', class: 'btn secondary pl-btn', text: 'Копировать HEX' });
      copyButton.addEventListener('click', () => copyHex(hex));
      const left = el('button', { type: 'button', class: 'btn ghost pl-btn', text: '← Левее' });
      left.disabled = index === 0;
      left.addEventListener('click', () => moveColor(index, -1));
      const right = el('button', { type: 'button', class: 'btn ghost pl-btn', text: 'Правее →' });
      right.disabled = index === state.colors.length - 1;
      right.addEventListener('click', () => moveColor(index, 1));
      const remove = el('button', { type: 'button', class: 'btn ghost danger-btn pl-btn', text: 'Удалить' });
      remove.disabled = state.colors.length <= MIN_COLORS;
      remove.title = remove.disabled ? 'В палитре должно остаться минимум 2 цвета' : 'Удалить образец';
      remove.addEventListener('click', () => {
        const at = state.colors.indexOf(hex);
        if (at < 0) return;
        state.colors.splice(at, 1);
        delete state.names[hex];
        state.selected = state.colors[Math.min(at, state.colors.length - 1)] || null;
        renderSwatches();
        renderEditor();
        renderStrip();
        schedulePreview();
      });
      host.appendChild(el('div', { class: 'pl-row' }, [
        el('label', {}, ['Цвет ', colorInput]),
        el('label', {}, ['HEX ', hexInput]),
        el('label', {}, ['Имя ', nameInput])
      ]));
      host.appendChild(el('div', { class: 'pl-btns' }, [left, right, copyButton, remove]));
      host.appendChild(el('p', {
        class: 'pl-hint',
        text: 'Сравнение: ΔE ' + deltaE(state.colors[0] || hex, hex).toFixed(1) +
          ' к первому образцу · контраст к бумаге ' + contrastRatio(hex, paperHex()).toFixed(2) + ':1'
      }));
    }

    function moveColor(index, delta) {
      const to = index + delta;
      if (to < 0 || to >= state.colors.length) return;
      const list = state.colors.slice();
      const [item] = list.splice(index, 1);
      list.splice(to, 0, item);
      state.colors = list;
      renderSwatches();
      renderEditor();
      renderStrip();
    }

    function copyHex(hex) {
      const value = normalizeHex(hex) || '';
      if (!value) return;
      const clip = root.navigator && root.navigator.clipboard;
      if (clip && typeof clip.writeText === 'function') {
        clip.writeText(value).then(
          () => setStatus('HEX скопирован: ' + value),
          () => setStatus('Копирование недоступно: ' + value, true)
        );
        return;
      }
      setStatus('Копирование недоступно — HEX на экране: ' + value, true);
    }

    function renderStrip() {
      const strip = ensureNodes().strip;
      if (!strip) return;
      strip.textContent = '';
      state.colors.forEach((hex) => {
        strip.appendChild(el('i', { style: { background: hex }, 'aria-hidden': 'true' }));
      });
      strip.title = describeCount(state.colors.length);
      const info = ensureNodes().paletteInfo;
      if (info) {
        info.textContent = describeCount(state.colors.length) + ' · ' +
          (state.algorithm === 'kmeans' ? 'K-Means' : 'Median Cut');
      }
    }

    /* ------------------------------------------------------------- действия */
    function addColor() {
      const input = ensureNodes().newColor;
      const hex = normalizeHex(input && input.value);
      if (!hex) {
        setStatus('Сначала выберите цвет', true);
        return;
      }
      if (state.colors.indexOf(hex) !== -1) {
        setStatus('Такой цвет в палитре уже есть: ' + hex, true);
        return;
      }
      if (state.colors.length >= MAX_COLORS) {
        setStatus('В палитре максимум ' + MAX_COLORS + ' цветов', true);
        return;
      }
      state.colors.push(hex);
      state.selected = hex;
      renderSwatches();
      renderEditor();
      renderStrip();
      syncActions();
      schedulePreview();
      setStatus('Добавлен ' + hex);
    }

    function addHarmony() {
      if (!state.colors.length) {
        setStatus('Нужен базовый цвет', true);
        return;
      }
      const base = state.selected || state.colors[0];
      const select = ensureNodes().harmonyType;
      const kind = select ? select.value : 'complementary';
      let generated;
      try {
        generated = harmony(base, kind, { count: kind === 'monochromatic' ? 5 : undefined });
      } catch (error) {
        setStatus(stringFromError(error), true);
        return;
      }
      let added = 0;
      generated.forEach((hex) => {
        if (state.colors.indexOf(hex) !== -1) return;
        if (state.colors.length >= MAX_COLORS) return;
        state.colors.push(hex);
        added += 1;
      });
      renderSwatches();
      renderEditor();
      renderStrip();
      syncActions();
      schedulePreview();
      setStatus(added
        ? 'Гармония ' + kind + ': добавлено ' + describeCount(added)
        : 'Гармония ' + kind + ': все цвета уже в палитре');
    }

    function mergeCurrent() {
      if (state.colors.length < 2) {
        setStatus('Сливать нечего', true);
        return;
      }
      const before = state.colors.length;
      const merged = mergeSimilar(state.colors, MERGE_THRESHOLD);
      if (merged.length === before) {
        setStatus('Похожих цветов (ΔE < ' + MERGE_THRESHOLD + ') нет');
        return;
      }
      state.colors = merged;
      state.selected = merged[0] || null;
      renderSwatches();
      renderEditor();
      renderStrip();
      renderSaved();
      syncActions();
      schedulePreview();
      setStatus('Слито похожих: ' + (before - merged.length) + ' · осталось ' + describeCount(merged.length));
    }

    function sortCurrent() {
      state.colors = sortPalette(state.colors, 'luminance');
      renderSwatches();
      renderEditor();
      renderStrip();
      setStatus('Отсортировано по светимости Lab');
    }

    function applyPaletteToPipeline(withDither) {
      if (!state.colors.length) {
        setStatus('Палитра пуста', true);
        return;
      }
      const csv = toHexList(state.colors).join(',');
      const step = withDither
        ? {
          effect: 'dither.error_diffusion',
          params: {
            algorithm: 'floyd_steinberg',
            palette: 'custom',
            custom_palette: csv,
            space: 'oklab',
            strength: 1,
            pixel: 1,
            serpentine: true
          }
        }
        : {
          effect: 'color.palette',
          params: {
            palette: 'custom',
            custom_palette: csv,
            space: 'oklab'
          }
        };
      try {
        const applied = S().applySteps([step], {
          mode: 'append',
          label: withDither ? 'Палитра + дизеринг' : 'Палитра'
        });
        if (applied) {
          const message = withDither
            ? 'В Pipeline добавлен dither.error_diffusion с палитрой ' + describeCount(state.colors.length)
            : 'В Pipeline добавлен color.palette с палитрой ' + describeCount(state.colors.length);
          // Область закрывается, иначе открытый dialog глушит Ctrl+Z и отменить
          // добавленный шаг нельзя — та же причина, что была в Look Lab.
          if (state.view) {
            state.view.close();
            state.view = null;
          }
          if (typeof S().toast === 'function') S().toast(message + ' · ' + T('отмена: Ctrl+Z'));
          else S().announce(message);
        }
      } catch (error) {
        setStatus('Pipeline не принял шаг: ' + stringFromError(error), true);
      }
    }

    function saveCurrent() {
      if (!state.colors.length) {
        setStatus('Палитра пуста: сохранять нечего', true);
        return;
      }
      const nameInput = ensureNodes().saveName;
      const categoryInput = ensureNodes().saveCategory;
      const name = cleanName(nameInput ? nameInput.value : state.name, 'Моя палитра');
      const category = cleanName(categoryInput ? categoryInput.value : state.categoryName, 'Общее');
      try {
        const next = addPalette(state.store, {
          name,
          colors: state.colors,
          names: state.names,
          category,
          favorite: false
        });
        if (!saveStore(next)) {
          setStatus('Хранилище недоступно: палитра не сохранена', true);
          return;
        }
        state.store = next;
        state.name = name;
        state.categoryName = category;
        if (nameInput) nameInput.value = name;
        if (categoryInput) categoryInput.value = category;
        renderSaved();
        setStatus('Палитра сохранена: ' + name + ' · ' + describeCount(state.colors.length));
      } catch (error) {
        setStatus(stringFromError(error), true);
      }
    }

    function download(name, text, mime) {
      try {
        const blob = new Blob([text], { type: mime || 'text/plain;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const link = doc.createElement('a');
        link.href = url;
        link.download = name;
        // Ссылка в документе: без этого часть браузеров не начинает скачивание.
        doc.body.appendChild(link);
        link.click();
        link.remove();
        root.setTimeout(() => URL.revokeObjectURL(url), 1000);
        return true;
      } catch (error) {
        setStatus('Файл не сохранился: ' + stringFromError(error), true);
        return false;
      }
    }

    function exportGpl() {
      if (!state.colors.length) return;
      const nameInput = ensureNodes().saveName;
      const title = cleanName(nameInput ? nameInput.value : state.name, 'Моя палитра');
      try {
        const text = toGpl(title, state.colors, state.names);
        if (download('palette-' + slug(title) + '.gpl', text)) {
          setStatus('Экспорт GPL: ' + describeCount(state.colors.length));
        }
      } catch (error) {
        setStatus(stringFromError(error), true);
      }
    }

    function exportJson() {
      if (!state.colors.length) return;
      const nameInput = ensureNodes().saveName;
      const title = cleanName(nameInput ? nameInput.value : state.name, 'Моя палитра');
      try {
        const text = toJson({ name: title, colors: state.colors, names: state.names, category: state.categoryName });
        if (download('palette-' + slug(title) + '.json', text, 'application/json;charset=utf-8')) {
          setStatus('Экспорт JSON: ' + describeCount(state.colors.length));
        }
      } catch (error) {
        setStatus(stringFromError(error), true);
      }
    }

    function exportCss() {
      if (!state.colors.length) return;
      const lines = state.colors.map((hex, index) => `  --palette-${index + 1}: ${hex};`);
      const text = ':root {\n' + lines.join('\n') + '\n}\n';
      if (download('palette.css', text, 'text/css;charset=utf-8')) {
        setStatus('CSS-переменные выгружены: ' + describeCount(state.colors.length));
      }
    }

    function slug(text) {
      return String(text || 'palette')
        .toLowerCase()
        .replace(/[^a-zа-я0-9]+/gi, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 40) || 'palette';
    }

    function openImport() {
      const panel = ensureNodes().importPanel;
      if (!panel) return;
      panel.open = true;
      const textarea = ensureNodes().importText;
      if (textarea) textarea.focus();
    }

    function importText(text, source) {
      const raw = String(text == null ? '' : text).trim();
      if (!raw) {
        setStatus('Импорт: пустой текст', true);
        return;
      }
      let palette;
      if (raw.charAt(0) === '{' || raw.charAt(0) === '[') {
        try {
          palette = fromJson(raw);
        } catch (error) {
          setStatus(stringFromError(error), true);
          return;
        }
      } else {
        try {
          const entries = parseGplEntries(raw);
          palette = {
            name: 'Импорт',
            colors: entries.map((entry) => entry.hex),
            names: entries.reduce((acc, entry) => {
              if (entry.name && normalizeHex(entry.name) !== entry.hex) acc[entry.hex] = entry.name;
              return acc;
            }, {}),
            category: 'Общее'
          };
        } catch (error) {
          setStatus(stringFromError(error), true);
          return;
        }
      }
      state.colors = palette.colors.slice(0, MAX_COLORS);
      state.names = palette.names || {};
      state.selected = state.colors[0] || null;
      state.name = palette.name || 'Импорт';
      state.categoryName = palette.category || 'Общее';
      const nameInput = ensureNodes().saveName;
      const categoryInput = ensureNodes().saveCategory;
      if (nameInput) nameInput.value = state.name;
      if (categoryInput) categoryInput.value = state.categoryName;
      const textarea = ensureNodes().importText;
      if (textarea) textarea.value = '';
      renderSwatches();
      renderEditor();
      renderStrip();
      renderSaved();
      syncActions();
      schedulePreview();
      setStatus('Импорт (' + (source || 'текст') + '): ' + describeCount(state.colors.length));
    }

    /* -------------------------------------------------------------- превью */
    function ensureCanvases() {
      const nodes = ensureNodes();
      if (!nodes.srcCanvas) nodes.srcCanvas = el('canvas', { 'aria-label': 'Исходный кадр', role: 'img' });
      if (!nodes.quantCanvas) nodes.quantCanvas = el('canvas', { 'aria-label': 'Кадр, сведённый к палитре', role: 'img' });
      return nodes;
    }

    function drawImage(canvas, image) {
      if (!canvas) return;
      if (!image || !image.width || !image.height) {
        canvas.width = 2;
        canvas.height = 2;
        const ctx = canvas.getContext('2d');
        ctx.clearRect(0, 0, 2, 2);
        return;
      }
      canvas.width = image.width;
      canvas.height = image.height;
      const ctx = canvas.getContext('2d');
      ctx.putImageData(new ImageData(new Uint8ClampedArray(image.data), image.width, image.height), 0, 0);
    }

    function setBusy(busy) {
      state.busy = busy;
      const status = ensureNodes().previewStatus;
      if (status) status.classList.toggle('pl-busy', Boolean(busy));
      const cancel = ensureNodes().cancel;
      if (cancel) cancel.hidden = !busy;
    }

    function schedulePreview() {
      const nodes = ensureCanvases();
      state.token += 1;
      const token = state.token;
      if (!state.image) {
        drawImage(nodes.srcCanvas, null);
        drawImage(nodes.quantCanvas, null);
        setBusy(false);
        return;
      }
      drawImage(nodes.srcCanvas, state.image);
      if (!state.colors.length) {
        drawImage(nodes.quantCanvas, null);
        setBusy(false);
        return;
      }
      let quantizer;
      try {
        quantizer = createQuantizer(
          contrastImage(state.image, state.contrast),
          state.colors.slice(0, MAX_COLORS),
          { dither: state.dither, strength: 1, alphaFloor: 1 }
        );
      } catch (error) {
        setStatus('Превью не собралось: ' + stringFromError(error), true);
        return;
      }
      setBusy(true);
      setStatus('Считаю превью… 0%');
      const tick = () => {
        if (token !== state.token) return;
        const started = now();
        let finished = quantizer.isDone();
        while (!finished && now() - started < 8) {
          finished = quantizer.stepRows(8);
        }
        if (!finished) {
          setStatus('Считаю превью… ' + Math.round(quantizer.progress() * 100) + '%');
          nextTick(tick);
          return;
        }
        const result = quantizer.getResult();
        drawImage(nodes.quantCanvas, result);
        setBusy(false);
        const unique = countUnique(result.data);
        const ditherTitle = (DITHERS.find((item) => item.id === state.dither) || DITHERS[0]).title;
        const meta = ensureNodes().previewMeta;
        if (meta) {
          meta.textContent = result.width + '×' + result.height + ' px · ' +
            describeCount(unique) + ' в результате · ' + ditherTitle;
        }
        setStatus('Превью готово: ' + describeCount(unique) + ' в результате, ' + ditherTitle);
      };
      root.setTimeout(tick, 0);
    }

    function cancelPreview() {
      state.token += 1;
      setBusy(false);
      setStatus('Пересчёт превью отменён');
    }

    /* ------------------------------------------------------- сохранённые */
    function renderSaved() {
      const list = ensureNodes().savedList;
      if (!list) return;
      list.textContent = '';
      const palettes = listPalettes(state.store, {
        query: state.query,
        category: state.category,
        favoriteOnly: state.favoriteOnly
      });
      const categories = new Set(['all']);
      state.store.palettes.forEach((item) => categories.add(item.category));
      const filter = ensureNodes().categoryFilter;
      if (filter) {
        filter.textContent = '';
        Array.from(categories).forEach((category) => {
          filter.appendChild(el('option', {
            value: category,
            text: category === 'all' ? 'Все категории' : category
          }));
        });
        // Состояние фильтра — источник правды: после перерисовки список не «сбрасывается».
        state.category = categories.has(state.category) ? state.category : 'all';
        filter.value = state.category;
      }
      const search = ensureNodes().search;
      if (search && search.value !== state.query) search.value = state.query;
      if (!palettes.length) {
        list.appendChild(el('li', {
          class: 's26-muted',
          text: state.store.palettes.length
            ? 'Ничего не найдено по фильтру.'
            : 'Своих палитр пока нет: соберите палитру и нажмите «Сохранить палитру».'
        }));
        return;
      }
      palettes.forEach((palette) => {
        const row = el('li', { class: 'pl-saved-row' + (palette.id === state.savedId ? ' is-current' : '') });
        const strip = el('div', { class: 'pl-saved-strip', 'aria-hidden': 'true' });
        palette.colors.slice(0, 12).forEach((hex) => strip.appendChild(el('i', { style: { background: hex } })));
        const info = el('div', { class: 'pl-saved-info' }, [
          el('span', { class: 'pl-saved-name', text: palette.name }),
          el('span', {
            class: 'pl-saved-meta',
            text: describeCount(palette.colors.length) + ' · ' + palette.category +
              (palette.favorite ? ' · избранное' : '')
          })
        ]);
        const load = el('button', { type: 'button', class: 'btn secondary pl-btn', text: 'Загрузить' });
        load.addEventListener('click', () => {
          state.colors = palette.colors.slice(0, MAX_COLORS);
          state.names = Object.assign({}, palette.names || {});
          state.selected = state.colors[0] || null;
          state.savedId = palette.id;
          state.name = palette.name;
          state.categoryName = palette.category;
          const nameInput = ensureNodes().saveName;
          const categoryInput = ensureNodes().saveCategory;
          if (nameInput) nameInput.value = palette.name;
          if (categoryInput) categoryInput.value = palette.category;
          renderSwatches();
          renderEditor();
          renderStrip();
          renderSaved();
          syncActions();
          schedulePreview();
          setStatus('Загружена палитра: ' + palette.name);
        });
        const star = el('button', {
          type: 'button',
          class: 'btn ghost pl-btn',
          text: palette.favorite ? '★' : '☆',
          'aria-pressed': palette.favorite ? 'true' : 'false',
          'aria-label': (palette.favorite ? 'Убрать из избранного: ' : 'В избранное: ') + palette.name,
          title: 'Избранное'
        });
        star.addEventListener('click', () => {
          const next = toggleFavorite(state.store, palette.id);
          if (!saveStore(next)) {
            setStatus('Хранилище недоступно', true);
            return;
          }
          state.store = next;
          renderSaved();
          setStatus((findPalette(next, palette.id) || {}).favorite ? 'В избранном: ' + palette.name : 'Убрано из избранного');
        });
        const duplicate = el('button', { type: 'button', class: 'btn ghost pl-btn', text: 'Дублировать' });
        duplicate.addEventListener('click', () => {
          const next = duplicatePalette(state.store, palette.id);
          if (!saveStore(next)) {
            setStatus('Хранилище недоступно', true);
            return;
          }
          state.store = next;
          renderSaved();
          setStatus('Палитра продублирована: ' + palette.name);
        });
        const remove = el('button', { type: 'button', class: 'btn ghost danger-btn pl-btn', text: 'Удалить' });
        remove.addEventListener('click', () => {
          if (typeof root.confirm === 'function' && !root.confirm(T('Удалить палитру «' + palette.name + '»?'))) return;
          const next = deletePalette(state.store, palette.id);
          if (!saveStore(next)) {
            setStatus('Хранилище недоступно', true);
            return;
          }
          state.store = next;
          if (state.savedId === palette.id) state.savedId = null;
          renderSaved();
          setStatus('Палитра удалена: ' + palette.name);
        });
        row.appendChild(strip);
        row.appendChild(info);
        row.appendChild(el('div', { class: 'pl-btns' }, [load, star, duplicate, remove]));
        list.appendChild(row);
      });
    }

    /* ------------------------------------------------------------- разметка */
    function buildToolbar(bar) {
      const countSelect = el('select', { class: 'pl-count', 'aria-label': 'Количество цветов' });
      COUNT_PRESETS.forEach((value) => {
        countSelect.appendChild(el('option', { value: String(value), text: String(value) }));
      });
      countSelect.value = String(state.count);
      countSelect.addEventListener('change', () => {
        state.count = clampCount(countSelect.value);
        extract();
      });

      const algorithmSelect = el('select', { class: 'pl-algorithm', 'aria-label': 'Алгоритм извлечения' });
      ALGORITHMS.forEach((item) => algorithmSelect.appendChild(el('option', { value: item.id, text: item.title })));
      algorithmSelect.value = state.algorithm;
      algorithmSelect.addEventListener('change', () => {
        state.algorithm = algorithmSelect.value;
        extract();
      });

      const qualitySelect = el('select', { class: 'pl-quality', 'aria-label': 'Режим извлечения' });
      QUALITIES.forEach((item) => qualitySelect.appendChild(el('option', { value: item.id, text: item.title })));
      qualitySelect.value = state.quality;
      qualitySelect.addEventListener('change', () => {
        state.quality = qualitySelect.value;
        extract();
      });

      const takeButton = el('button', { type: 'button', class: 'btn accent pl-btn', text: 'Взять текущий кадр' });
      takeButton.addEventListener('click', () => takeFrame());

      const ditherSelect = el('select', { class: 'pl-dither', 'aria-label': 'Алгоритм дизеринга в превью' });
      DITHERS.forEach((item) => ditherSelect.appendChild(el('option', { value: item.id, text: item.title })));
      ditherSelect.value = state.dither;
      ditherSelect.addEventListener('change', () => {
        state.dither = ditherSelect.value;
        schedulePreview();
      });

      const contrastInput = el('input', {
        type: 'range',
        min: '-1',
        max: '1',
        step: '0.05',
        value: String(state.contrast),
        class: 'pl-contrast',
        'aria-label': 'Контраст превью'
      });
      const contrastValue = el('span', { class: 's26-value', text: state.contrast.toFixed(2) });
      contrastInput.addEventListener('input', () => {
        contrastValue.textContent = Number(contrastInput.value).toFixed(2);
      });
      contrastInput.addEventListener('change', () => {
        state.contrast = Number(contrastInput.value) || 0;
        schedulePreview();
      });

      [
        el('label', { class: 's26-field' }, [el('span', { text: 'Цветов' }), countSelect]),
        el('label', { class: 's26-field' }, [el('span', { text: 'Алгоритм' }), algorithmSelect]),
        el('label', { class: 's26-field' }, [el('span', { text: 'Режим' }), qualitySelect]),
        takeButton,
        el('label', { class: 's26-field' }, [el('span', { text: 'Дизеринг' }), ditherSelect]),
        el('label', { class: 's26-field' }, [el('span', { text: 'Контраст' }), contrastInput, contrastValue])
      ].forEach((node) => bar.appendChild(node));
    }

    function buildPanels(view) {
      const body = view.body;
      const wrap = el('div', { class: 'pl-wrap' });

      const empty = el('div', { class: 's26-empty pl-empty' }, [
        el('p', { class: 'pl-empty-title', text: 'Кадр ещё не взят' }),
        el('p', {
          class: 's26-muted',
          text: 'Откройте изображение в приложении и нажмите «Взять текущий кадр»: палитра соберётся в Lab, без изменения проекта.'
        })
      ]);
      const emptyButton = el('button', { type: 'button', class: 'btn accent pl-btn', text: 'Взять текущий кадр' });
      emptyButton.addEventListener('click', () => takeFrame());
      empty.appendChild(emptyButton);
      state.nodes.empty = empty;

      const split = el('div', { class: 'pl-split' });

      /* --- панель палитры --- */
      const paletteInfo = el('span', { class: 's26-muted' });
      state.nodes.paletteInfo = paletteInfo;
      const palettePanel = el('section', { class: 'pl-panel', 'aria-label': 'Палитра' }, [
        el('div', { class: 'pl-panel-head' }, [
          el('h3', { class: 'pl-h', text: 'Палитра' }),
          paletteInfo
        ])
      ]);
      const swatches = el('div', { class: 'pl-swatches', role: 'group', 'aria-label': 'Образцы палитры' });
      state.nodes.swatches = swatches;
      palettePanel.appendChild(swatches);

      const strip = el('div', { class: 'pl-strip', 'aria-hidden': 'true' });
      state.nodes.strip = strip;
      palettePanel.appendChild(strip);

      const editor = el('div', { class: 'pl-editor' });
      state.nodes.editor = editor;
      palettePanel.appendChild(editor);

      const newColor = el('input', {
        type: 'color',
        value: '#A62B58',
        'aria-label': 'Новый цвет',
        class: 'pl-newcolor'
      });
      state.nodes.newColor = newColor;
      const addButton = el('button', { type: 'button', class: 'btn secondary pl-btn', text: 'Добавить цвет' });
      addButton.addEventListener('click', addColor);

      const mergeButton = el('button', { type: 'button', class: 'btn secondary pl-btn', text: 'Слить похожие (ΔE < 4)' });
      mergeButton.addEventListener('click', mergeCurrent);
      const sortButton = el('button', { type: 'button', class: 'btn secondary pl-btn', text: 'Сортировать по светимости' });
      sortButton.addEventListener('click', sortCurrent);

      const harmonySelect = el('select', { class: 'pl-harmony', 'aria-label': 'Тип гармонии' });
      HARMONY_TYPES.forEach((item) => harmonySelect.appendChild(el('option', { value: item.id, text: item.title })));
      state.nodes.harmonyType = harmonySelect;
      const harmonyButton = el('button', { type: 'button', class: 'btn secondary pl-btn', text: 'Собрать гармонию' });
      harmonyButton.addEventListener('click', addHarmony);

      palettePanel.appendChild(el('div', { class: 'pl-btns' }, [
        el('label', { class: 's26-field' }, [el('span', { text: 'Новый цвет' }), newColor, addButton])
      ]));
      palettePanel.appendChild(el('div', { class: 'pl-btns' }, [mergeButton, sortButton]));
      palettePanel.appendChild(el('div', { class: 'pl-btns' }, [
        el('label', { class: 's26-field' }, [el('span', { text: 'Гармония' }), harmonySelect, harmonyButton])
      ]));

      /* --- панель превью --- */
      const previewStatus = el('span', { class: 's26-muted' });
      state.nodes.previewStatus = previewStatus;
      const previewPanel = el('section', { class: 'pl-panel', 'aria-label': 'Preview Dithering' }, [
        el('div', { class: 'pl-panel-head' }, [
          el('h3', { class: 'pl-h', text: 'Preview Dithering' }),
          previewStatus
        ])
      ]);
      const srcCanvas = el('canvas', { 'aria-label': 'Исходный кадр', role: 'img' });
      const quantCanvas = el('canvas', { 'aria-label': 'Кадр, сведённый к палитре', role: 'img' });
      state.nodes.srcCanvas = srcCanvas;
      state.nodes.quantCanvas = quantCanvas;
      const previews = el('div', { class: 'pl-previews' }, [
        el('div', { class: 'pl-canvas-box' }, [
          el('span', { class: 'pl-cap', text: 'Исходник' }),
          el('div', { class: 'pl-canvas-frame' }, [srcCanvas])
        ]),
        el('div', { class: 'pl-canvas-box' }, [
          el('span', { class: 'pl-cap', text: 'Палитра' }),
          el('div', { class: 'pl-canvas-frame' }, [quantCanvas])
        ])
      ]);
      previewPanel.appendChild(previews);
      const previewMeta = el('div', { class: 'pl-meta' });
      state.nodes.previewMeta = previewMeta;
      previewPanel.appendChild(previewMeta);
      const cancel = el('button', { type: 'button', class: 'btn ghost pl-btn', text: 'Отменить пересчёт', hidden: true });
      state.nodes.cancel = cancel;
      cancel.addEventListener('click', cancelPreview);
      previewPanel.appendChild(cancel);
      previewPanel.appendChild(el('p', {
        class: 'pl-hint',
        text: 'Превью считается порциями: интерфейс не блокируется, устаревшие результаты отбрасываются.'
      }));

      split.appendChild(palettePanel);
      split.appendChild(previewPanel);
      wrap.appendChild(empty);
      wrap.appendChild(split);

      /* --- сохранённые палитры и импорт --- */
      const savedPanel = el('section', { class: 'pl-panel', 'aria-label': 'Свои палитры' }, [
        el('div', { class: 'pl-panel-head' }, [el('h3', { class: 'pl-h', text: 'Свои палитры' })])
      ]);
      const saveName = el('input', {
        type: 'text',
        value: state.name,
        maxlength: String(NAME_LIMIT),
        'aria-label': 'Название палитры',
        class: 'pl-savename'
      });
      const saveCategory = el('input', {
        type: 'text',
        value: state.categoryName,
        maxlength: String(NAME_LIMIT),
        'aria-label': 'Категория палитры',
        class: 'pl-savecategory'
      });
      state.nodes.saveName = saveName;
      state.nodes.saveCategory = saveCategory;
      const saveButton = el('button', { type: 'button', class: 'btn accent pl-btn', text: 'Сохранить палитру' });
      saveButton.addEventListener('click', saveCurrent);

      const search = el('input', {
        type: 'search',
        placeholder: 'Поиск по имени',
        'aria-label': 'Поиск своих палитр',
        class: 'pl-search'
      });
      state.nodes.search = search;
      search.addEventListener('input', () => {
        state.query = search.value;
        renderSaved();
      });
      const categoryFilter = el('select', { class: 'pl-catfilter', 'aria-label': 'Фильтр по категории' });
      state.nodes.categoryFilter = categoryFilter;
      categoryFilter.addEventListener('change', () => {
        state.category = categoryFilter.value;
        renderSaved();
      });
      const favoriteToggle = el('button', {
        type: 'button',
        class: 'btn toggle-btn pl-btn',
        text: 'Избранное',
        'aria-pressed': state.favoriteOnly ? 'true' : 'false'
      });
      favoriteToggle.addEventListener('click', () => {
        state.favoriteOnly = !state.favoriteOnly;
        favoriteToggle.setAttribute('aria-pressed', state.favoriteOnly ? 'true' : 'false');
        renderSaved();
      });

      const list = el('ul', { class: 'pl-saved' });
      state.nodes.savedList = list;

      savedPanel.appendChild(el('div', { class: 'pl-btns' }, [
        el('label', { class: 's26-field' }, [el('span', { text: 'Имя' }), saveName]),
        el('label', { class: 's26-field' }, [el('span', { text: 'Категория' }), saveCategory]),
        saveButton
      ]));
      savedPanel.appendChild(el('div', { class: 'pl-btns' }, [search, categoryFilter, favoriteToggle]));
      savedPanel.appendChild(list);
      savedPanel.appendChild(el('p', {
        class: 'pl-hint',
        text: 'Свои палитры хранятся отдельно: ключ localStorage «' + STORE_KEY + '», палитры приложения не меняются.'
      }));

      const importPanel = el('details', { class: 'pl-details' }, [
        el('summary', { text: 'Импорт и экспорт: .gpl, .json, hex-список или вставка текста' })
      ]);
      state.nodes.importPanel = importPanel;
      const importBody = el('div', { class: 'pl-details-body' });
      const fileInput = el('input', {
        type: 'file',
        accept: '.gpl,.json,.txt,text/plain',
        class: 'pl-file',
        'aria-label': 'Файл палитры .gpl или .json'
      });
      fileInput.addEventListener('change', () => {
        const file = fileInput.files && fileInput.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = () => importText(String(reader.result || ''), file.name);
        reader.onerror = () => setStatus('Файл не прочитан: ' + file.name, true);
        reader.readAsText(file, 'utf-8');
      });
      const textarea = el('textarea', {
        class: 'pl-textarea',
        placeholder: 'GIMP Palette… / {"colors":["#A62B58"]} / #A62B58, #1F1519',
        'aria-label': 'Текст палитры для импорта'
      });
      state.nodes.importText = textarea;
      const importButton = el('button', { type: 'button', class: 'btn secondary pl-btn', text: 'Импортировать текст' });
      importButton.addEventListener('click', () => importText(textarea.value, 'текст'));
      importBody.appendChild(fileInput);
      importBody.appendChild(textarea);
      const cssButton = el('button', { type: 'button', class: 'btn ghost pl-btn', text: 'CSS-переменные' });
      cssButton.addEventListener('click', exportCss);
      importBody.appendChild(el('div', { class: 'pl-btns' }, [importButton, cssButton]));
      importPanel.appendChild(importBody);
      wrap.appendChild(savedPanel);
      wrap.appendChild(importPanel);

      body.appendChild(wrap);
    }

    /* --------------------------------------------------------------- команды */
    function open() {
      const S = studio();
      if (!S) return null;
      if (state.view && state.view.dialog.open) {
        state.view.close();
        state.view = null;
        return null;
      }
      S.css('palette-lab', STYLE);
      const view = S.openWorkspace({
        id: 'palette-lab',
        title: 'Smart Palette Lab',
        subtitle: 'Палитра из кадра в Lab, гармонии, дизеринг и экспорт GPL/JSON',
        size: 'full',
        toolbar: true,
        actions: [
          { id: 'apply', label: 'Применить к Pipeline', accent: true, onClick: () => applyPaletteToPipeline(false) },
          { id: 'apply-dither', label: 'С дизерингом', onClick: () => applyPaletteToPipeline(true) },
          { id: 'save', label: 'Сохранить палитру', onClick: saveCurrent },
          { id: 'gpl', label: 'Экспорт GPL', onClick: exportGpl },
          { id: 'json', label: 'Экспорт JSON', onClick: exportJson },
          { id: 'import', label: 'Импорт', onClick: openImport }
        ]
      });
      state.view = view;
      buildToolbar(view.toolbar);
      buildPanels(view);
      view.dialog.addEventListener('close', () => {
        state.token += 1;
        state.view = null;
      });
      if (state.image) {
        view.setSubtitle('Кадр ' + state.image.width + '×' + state.image.height +
          ': палитра в Lab, дизеринг и экспорт');
      }
      renderSwatches();
      renderEditor();
      renderStrip();
      renderSaved();
      syncActions();
      state.nodes.empty.hidden = Boolean(state.image);
      if (!state.image) {
        setStatus('Кадр не взят: нажмите «Взять текущий кадр»');
      } else {
        schedulePreview();
      }
      return view;
    }

    return {
      open,
      takeFrame,
      importText,
      state
    };
  }

  let instance = null;

  function openPaletteLab() {
    const S = studio();
    if (!S) return null;
    if (!instance) instance = ui();
    return instance.open();
  }

  root.DSA_PALETTE_LAB.open = openPaletteLab;

  if (root.DSSTUDIO && root.DSSTUDIO.registerModule) {
    root.DSSTUDIO.registerModule({
      id: 'palette-lab',
      title: 'Smart Palette Lab',
      description: 'Палитра из кадра в Lab: median cut и k-means, гармонии, дизеринг, GPL/JSON.',
      icon: '▤',
      order: 20,
      open: () => openPaletteLab()
    });
  }
})(typeof self !== 'undefined' ? self : this);
