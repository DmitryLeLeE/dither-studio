/* Dither Studio Web — палитры: извлечение из изображения и импорт GPL.
 *
 * Извлечение — медианное сечение (median cut): детерминированное, без k-means
 * со случайной инициализацией, поэтому одинаковое изображение всегда даёт одну
 * и ту же палитру. Импорт понимает GIMP/Inkscape `.gpl` и простой список hex.
 *
 * Модуль без DOM: работает в node (тесты) и в браузере.
 */
(function (root) {
  'use strict';

  const MAX_COLORS = 256;

  function PaletteError(message) {
    const error = new Error(message);
    error.name = 'PaletteError';
    return error;
  }

  const clampByte = (value) => Math.max(0, Math.min(255, Math.round(value)));
  const toHex = (r, g, b) => (
    '#' + [r, g, b].map((v) => clampByte(v).toString(16).padStart(2, '0')).join('').toUpperCase()
  );

  /* ------------------------------------------------------------------ hex */
  function parseHexList(text) {
    const list = String(text || '')
      .split(/[\s,;]+/)
      .map((token) => token.trim())
      .filter(Boolean)
      .map((token) => {
        const value = token.replace('#', '');
        if (!/^[0-9a-fA-F]{6}$/.test(value) && !/^[0-9a-fA-F]{3}$/.test(value)) return null;
        const full = value.length === 3
          ? value.split('').map((ch) => ch + ch).join('')
          : value;
        return '#' + full.toUpperCase();
      })
      .filter(Boolean);
    return unique(list);
  }

  function unique(list) {
    const seen = new Set();
    const out = [];
    for (const color of list) {
      const key = String(color).toUpperCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(key);
    }
    return out;
  }

  /* ------------------------------------------------------------------ GPL */
  function parseGpl(text) {
    const lines = String(text || '').split(/\r?\n/);
    if (!lines.length || !/^\s*GIMP Palette/i.test(lines[0])) {
      const fallback = parseHexList(text);
      if (fallback.length) return fallback;
      throw PaletteError('Это не .gpl: первая строка должна начинаться с «GIMP Palette»');
    }
    const colors = [];
    for (const line of lines.slice(1)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#') || /^(Name|Columns)\s*:/i.test(trimmed)) continue;
      const match = trimmed.match(/^(\d{1,3})\s+(\d{1,3})\s+(\d{1,3})(?:\s+.*)?$/);
      if (!match) continue;
      const [r, g, b] = [Number(match[1]), Number(match[2]), Number(match[3])];
      if (r > 255 || g > 255 || b > 255) continue;
      colors.push(toHex(r, g, b));
    }
    if (!colors.length) throw PaletteError('В .gpl не найдено ни одного цвета');
    return unique(colors);
  }

  /* ------------------------------------------------------------- median cut */
  function medianCut(pixels, count) {
    const limit = Math.max(2, Math.min(MAX_COLORS, Math.round(count || 8)));
    let boxes = [{ pixels }];
    while (boxes.length < limit) {
      let target = null;
      let targetRange = -1;
      for (const box of boxes) {
        if (box.pixels.length < 2) continue;
        const range = widestChannel(box.pixels).range;
        if (range > targetRange) {
          targetRange = range;
          target = box;
        }
      }
      if (!target || targetRange <= 0) break;
      const { channel } = widestChannel(target.pixels);
      target.pixels.sort((a, b) => a[channel] - b[channel]);
      // Режем по самому большому «провалу» в значениях канала: так плотные
      // группы цветов не размываются пополам ради ровного счёта.
      let split = Math.floor(target.pixels.length / 2);
      let widestGap = 0;
      for (let index = 1; index < target.pixels.length; index += 1) {
        const gap = target.pixels[index][channel] - target.pixels[index - 1][channel];
        if (gap > widestGap) {
          widestGap = gap;
          split = index;
        }
      }
      if (split <= 0 || split >= target.pixels.length) split = Math.floor(target.pixels.length / 2);
      const left = { pixels: target.pixels.slice(0, split) };
      const right = { pixels: target.pixels.slice(split) };
      boxes = boxes.filter((box) => box !== target).concat([left, right]);
    }
    return boxes
      .filter((box) => box.pixels.length)
      .map((box) => {
        let r = 0;
        let g = 0;
        let b = 0;
        for (const pixel of box.pixels) {
          r += pixel[0];
          g += pixel[1];
          b += pixel[2];
        }
        const n = box.pixels.length;
        return toHex(r / n, g / n, b / n);
      });
  }

  function widestChannel(pixels) {
    let rMin = 255;
    let rMax = 0;
    let gMin = 255;
    let gMax = 0;
    let bMin = 255;
    let bMax = 0;
    for (const pixel of pixels) {
      if (pixel[0] < rMin) rMin = pixel[0];
      if (pixel[0] > rMax) rMax = pixel[0];
      if (pixel[1] < gMin) gMin = pixel[1];
      if (pixel[1] > gMax) gMax = pixel[1];
      if (pixel[2] < bMin) bMin = pixel[2];
      if (pixel[2] > bMax) bMax = pixel[2];
    }
    const ranges = [rMax - rMin, gMax - gMin, bMax - bMin];
    const channel = ranges.indexOf(Math.max(...ranges));
    return { channel, range: ranges[channel] };
  }

  /* Палитра изображения. Пиксели прореживаются по сетке, чтобы 4K не тормозил. */
  function extractPalette(image, count, options) {
    if (!image || !image.data) throw PaletteError('Нет изображения для палитры');
    const opts = options || {};
    const limit = Math.max(2, Math.min(MAX_COLORS, Math.round(count || 8)));
    const width = image.width;
    const height = image.height;
    const total = width * height;
    const step = Math.max(1, Math.floor(Math.sqrt(total / (opts.samples || 20000))));
    const alphaFloor = opts.alphaFloor == null ? 128 : opts.alphaFloor;
    const pixels = [];
    for (let y = 0; y < height; y += step) {
      for (let x = 0; x < width; x += step) {
        const i = (y * width + x) * 4;
        if (image.data[i + 3] < alphaFloor) continue;
        pixels.push([image.data[i], image.data[i + 1], image.data[i + 2]]);
      }
    }
    if (!pixels.length) throw PaletteError('В изображении нет видимых пикселей');
    const colors = medianCut(pixels, limit);
    // Светлые и тёмные края важнее середины: сортируем по яркости для удобства.
    return colors.slice().sort((a, b) => lumaOf(a) - lumaOf(b));
  }

  function lumaOf(hex) {
    const value = hex.replace('#', '');
    return 0.2126 * parseInt(value.slice(0, 2), 16)
      + 0.7152 * parseInt(value.slice(2, 4), 16)
      + 0.0722 * parseInt(value.slice(4, 6), 16);
  }

  function toHexList(colors) {
    return unique(colors || []);
  }

  function toCsv(colors) {
    return unique(colors || []).join(',');
  }

  function describe(colors) {
    const count = (colors || []).length;
    const last = count % 10;
    const pair = count % 100;
    const word = last === 1 && pair !== 11 ? 'цвет'
      : (last >= 2 && last <= 4 && (pair < 12 || pair > 14) ? 'цвета' : 'цветов');
    return `${count} ${word}`;
  }

  /* Текст .gpl: его же читает parseGpl — формат замкнут на себя. */
  function toGpl(name, colors) {
    const list = unique(colors || []);
    if (!list.length) throw PaletteError('Пустая палитра: нечего сохранять');
    const title = String(name || 'Dither Studio').replace(/[\r\n]+/g, ' ').slice(0, PALETTE_NAME_LIMIT);
    const rows = list.map((color) => {
      const value = color.replace('#', '');
      const rgb = [0, 2, 4].map((index) => parseInt(value.slice(index, index + 2), 16));
      const cell = (number) => String(number).padStart(3, ' ');
      return `${cell(rgb[0])} ${cell(rgb[1])} ${cell(rgb[2])}\t${color.toUpperCase()}`;
    });
    return ['GIMP Palette', `Name: ${title}`, 'Columns: 8', '#'].concat(rows).join('\n') + '\n';
  }

  /* --------------------------------------------------- свои палитры */

  const PALETTE_NAME_LIMIT = 40;

  function cleanName(name) {
    return String(name || '').replace(/\s+/g, ' ').trim().slice(0, PALETTE_NAME_LIMIT) || 'Своя палитра';
  }

  function makePaletteId(seed) {
    const base = String(seed || 'paleta').toLowerCase().replace(/[^a-zа-я0-9]+/gi, '-').replace(/^-+|-+$/g, '');
    return `${base || 'paleta'}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  }

  /* Добавляет палитру или заменяет одноимённую (имя — ключ для человека). */
  function upsertPalette(list, name, colors) {
    const palette = {
      id: makePaletteId(name),
      name: cleanName(name),
      colors: unique(colors || [])
    };
    if (!palette.colors.length) throw PaletteError('Пустая палитра: сохранять нечего');
    const others = (list || []).filter((item) => item.name.toLowerCase() !== palette.name.toLowerCase());
    const previous = (list || []).find((item) => item.name.toLowerCase() === palette.name.toLowerCase());
    if (previous) palette.id = previous.id;
    return others.concat([palette]);
  }

  function removePalette(list, id) {
    return (list || []).filter((item) => item.id !== id);
  }

  function findPalette(list, id) {
    return (list || []).find((item) => item.id === id) || null;
  }

  /* Переименование без создания дубликата: имя остаётся ключом для человека,
   * поэтому занятое имя отклоняется с понятной ошибкой. */
  function renamePalette(list, id, name) {
    const target = findPalette(list, id);
    if (!target) return (list || []).slice();
    const next = cleanName(name);
    if ((list || []).some((item) => item.id !== id && item.name.toLowerCase() === next.toLowerCase())) {
      throw PaletteError('Палитра с таким именем уже есть');
    }
    return (list || []).map((item) => (item.id === id ? Object.assign({}, item, { name: next }) : item));
  }

  /* Ищет свою палитру, совпадающую с текущим набором цветов (для подсветки). */
  function matchPalette(list, colors) {
    const target = unique(colors || []).join(',');
    if (!target) return null;
    return (list || []).find((item) => unique(item.colors || []).join(',') === target) || null;
  }

  root.DSA_PALETTES = {
    PALETTE_NAME_LIMIT,
    cleanName,
    makePaletteId,
    upsertPalette,
    removePalette,
    renamePalette,
    findPalette,
    matchPalette,
    MAX_COLORS,
    PaletteError,
    parseHexList,
    parseGpl,
    toGpl,
    extractPalette,
    toHexList,
    toCsv,
    describe,
    unique
  };
})(typeof self !== 'undefined' ? self : this);
