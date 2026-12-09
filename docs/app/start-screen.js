/* Dither Studio Web — стартовый экран 2.6.
 *
 * Что здесь есть:
 *  - чистая модель (window.DSA_START): шесть демопроектов с настоящими шагами
 *    пайплайна, детерминированные генераторы демо-картинок (mulberry32, без
 *    DOM, без сети, без чужих ассетов) и форматирование недавних проектов;
 *  - стартовый экран (#startScreen): шапка с логотипом-плиткой, недавние
 *    проекты из локального хранилища DSSTORE, карточки модулей 2.6, сетка
 *    демо и подсказки из пяти шагов;
 *  - показ только когда документа нет: если открыт настоящий файл (или
 *    проект), экран не появляется и не мешает работе.
 *
 * Файл подключается после studio26.js и app.js. Чужие файлы не правит:
 * разметка строится из JS, стили — DSSTUDIO.css('start-screen', ...).
 * В node (тесты) остаётся только чистая модель: без document DOM-часть
 * не выполняется.
 */
(function (root) {
  'use strict';

  const doc = root.document || null;
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const TILE_SYMBOL = '#ds-tile';
  const VERSION = '2.6.0';
  const VERSION_LABEL = 'WEB 2.6';
  const ONBOARDING_KEY = 'ds.onboarding.done';
  const SUBTITLE = 'Версия ' + VERSION + ' · 63 эффекта дизеринга, печати, ретро и глитча · изображения не покидают компьютер';
  const DEMO_WIDTH = 900;
  const DEMO_HEIGHT = 675;
  const THUMB_WIDTH = 264;
  const THUMB_HEIGHT = 198;

  /* ======================================================== числа и цвета */

  function clamp(value, min, max) {
    const number = Number(value);
    if (!Number.isFinite(number)) return min;
    if (number < min) return min;
    if (number > max) return max;
    return number;
  }

  /* Детерминированный генератор: одно и то же демо рисуется одинаково при
   * каждом открытии страницы, иначе миниатюра не совпадала бы с результатом. */
  function mulberry32(seed) {
    let state = (Number(seed) || 0) >>> 0;
    return function random() {
      state = (state + 0x6D2B79F5) >>> 0;
      let t = state;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function hexToRgb(hex) {
    const raw = String(hex == null ? '' : hex).trim().replace(/^#/, '');
    const full = raw.length === 3 ? raw.charAt(0) + raw.charAt(0) + raw.charAt(1) + raw.charAt(1) + raw.charAt(2) + raw.charAt(2) : raw;
    if (!/^[0-9a-fA-F]{6}$/.test(full)) return [0, 0, 0];
    const value = parseInt(full, 16);
    return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
  }

  function pad2(value) {
    return (value < 10 ? '0' : '') + value;
  }

  /* ============================================================ поверхность
   * Крошечный программный растеризатор: демо рисуются кодом в Uint8ClampedArray,
   * поэтому одинаково работают в браузере и в тестах и не тянут ни одного
   * внешнего файла. Координаты нормализованные (0..1). */

  function createSurface(width, height, background) {
    const w = Math.max(8, Math.min(2048, Math.round(Number(width) || THUMB_WIDTH)));
    const h = Math.max(8, Math.min(2048, Math.round(Number(height) || THUMB_HEIGHT)));
    const surface = { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) };
    fill(surface, background);
    return surface;
  }

  function fill(surface, hex) {
    const rgb = hexToRgb(hex);
    const data = surface.data;
    for (let index = 0; index < data.length; index += 4) {
      data[index] = rgb[0];
      data[index + 1] = rgb[1];
      data[index + 2] = rgb[2];
      data[index + 3] = 255;
    }
  }

  function blendAt(surface, index, rgb, alpha) {
    if (!(alpha > 0)) return;
    const data = surface.data;
    if (alpha >= 1) {
      data[index] = rgb[0];
      data[index + 1] = rgb[1];
      data[index + 2] = rgb[2];
      data[index + 3] = 255;
      return;
    }
    data[index] += (rgb[0] - data[index]) * alpha;
    data[index + 1] += (rgb[1] - data[index + 1]) * alpha;
    data[index + 2] += (rgb[2] - data[index + 2]) * alpha;
    data[index + 3] = 255;
  }

  function rect(surface, u0, v0, u1, v1, color, alpha) {
    const rgb = hexToRgb(color);
    const amount = alpha == null ? 1 : alpha;
    const w = surface.width;
    const h = surface.height;
    const x0 = Math.max(0, Math.floor(Math.min(u0, u1) * w));
    const x1 = Math.min(w - 1, Math.ceil(Math.max(u0, u1) * w));
    const y0 = Math.max(0, Math.floor(Math.min(v0, v1) * h));
    const y1 = Math.min(h - 1, Math.ceil(Math.max(v0, v1) * h));
    for (let y = y0; y <= y1; y += 1) {
      for (let x = x0; x <= x1; x += 1) blendAt(surface, (y * w + x) * 4, rgb, amount);
    }
  }

  function oval(surface, cu, cv, ru, rv, color, alpha, feather) {
    const rgb = hexToRgb(color);
    const amount = alpha == null ? 1 : alpha;
    const w = surface.width;
    const h = surface.height;
    const cx = cu * w;
    const cy = cv * h;
    const rx = Math.max(0.5, ru * w);
    const ry = Math.max(0.5, rv * h);
    const edge = feather == null ? 1 : Math.max(0.5, feather);
    const scale = Math.min(rx, ry);
    const x0 = Math.max(0, Math.floor(cx - rx - 1));
    const x1 = Math.min(w - 1, Math.ceil(cx + rx + 1));
    const y0 = Math.max(0, Math.floor(cy - ry - 1));
    const y1 = Math.min(h - 1, Math.ceil(cy + ry + 1));
    for (let y = y0; y <= y1; y += 1) {
      const ny = (y + 0.5 - cy) / ry;
      for (let x = x0; x <= x1; x += 1) {
        const nx = (x + 0.5 - cx) / rx;
        const d = Math.sqrt(nx * nx + ny * ny);
        const coverage = clamp(((1 - d) * scale) / edge + 0.5, 0, 1);
        if (coverage > 0) blendAt(surface, (y * w + x) * 4, rgb, amount * coverage);
      }
    }
  }

  /* Круг: радиус считается от меньшей стороны, поэтому при любом соотношении
   * сторон форма остаётся круглой. */
  function disc(surface, cu, cv, radius, color, alpha, feather) {
    const rgb = hexToRgb(color);
    const amount = alpha == null ? 1 : alpha;
    const w = surface.width;
    const h = surface.height;
    const cx = cu * w;
    const cy = cv * h;
    const r = Math.max(0.5, radius * Math.min(w, h));
    const edge = feather == null ? 1 : Math.max(0.5, feather);
    const x0 = Math.max(0, Math.floor(cx - r - 1));
    const x1 = Math.min(w - 1, Math.ceil(cx + r + 1));
    const y0 = Math.max(0, Math.floor(cy - r - 1));
    const y1 = Math.min(h - 1, Math.ceil(cy + r + 1));
    for (let y = y0; y <= y1; y += 1) {
      for (let x = x0; x <= x1; x += 1) {
        const dist = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
        const coverage = clamp((r - dist) / edge + 0.5, 0, 1);
        if (coverage > 0) blendAt(surface, (y * w + x) * 4, rgb, amount * coverage);
      }
    }
  }

  function ring(surface, cu, cv, radius, thickness, color, alpha) {
    const rgb = hexToRgb(color);
    const amount = alpha == null ? 1 : alpha;
    const w = surface.width;
    const h = surface.height;
    const cx = cu * w;
    const cy = cv * h;
    const r = radius * Math.min(w, h);
    const half = Math.max(0.5, thickness / 2);
    const x0 = Math.max(0, Math.floor(cx - r - half - 1));
    const x1 = Math.min(w - 1, Math.ceil(cx + r + half + 1));
    const y0 = Math.max(0, Math.floor(cy - r - half - 1));
    const y1 = Math.min(h - 1, Math.ceil(cy + r + half + 1));
    for (let y = y0; y <= y1; y += 1) {
      for (let x = x0; x <= x1; x += 1) {
        const dist = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
        const coverage = clamp(half - Math.abs(dist - r) + 0.5, 0, 1);
        if (coverage > 0) blendAt(surface, (y * w + x) * 4, rgb, amount * coverage);
      }
    }
  }

  function strokePx(surface, x0, y0, x1, y1, thickness, color, alpha) {
    const rgb = hexToRgb(color);
    const amount = alpha == null ? 1 : alpha;
    const w = surface.width;
    const h = surface.height;
    const half = Math.max(0.5, thickness / 2);
    const dx = x1 - x0;
    const dy = y1 - y0;
    const lengthSq = dx * dx + dy * dy || 1;
    const px0 = Math.max(0, Math.floor(Math.min(x0, x1) - half - 1));
    const px1 = Math.min(w - 1, Math.ceil(Math.max(x0, x1) + half + 1));
    const py0 = Math.max(0, Math.floor(Math.min(y0, y1) - half - 1));
    const py1 = Math.min(h - 1, Math.ceil(Math.max(y0, y1) + half + 1));
    for (let y = py0; y <= py1; y += 1) {
      for (let x = px0; x <= px1; x += 1) {
        const pointX = x + 0.5;
        const pointY = y + 0.5;
        const t = clamp(((pointX - x0) * dx + (pointY - y0) * dy) / lengthSq, 0, 1);
        const dist = Math.hypot(pointX - (x0 + dx * t), pointY - (y0 + dy * t));
        const coverage = clamp(half - dist + 0.5, 0, 1);
        if (coverage > 0) blendAt(surface, (y * w + x) * 4, rgb, amount * coverage);
      }
    }
  }

  function gradient(surface, u0, v0, u1, v1, fromHex, toHex, axis) {
    const from = hexToRgb(fromHex);
    const to = hexToRgb(toHex);
    const w = surface.width;
    const h = surface.height;
    const x0 = Math.max(0, Math.floor(Math.min(u0, u1) * w));
    const x1 = Math.min(w - 1, Math.ceil(Math.max(u0, u1) * w));
    const y0 = Math.max(0, Math.floor(Math.min(v0, v1) * h));
    const y1 = Math.min(h - 1, Math.ceil(Math.max(v0, v1) * h));
    const horizontal = axis === 'h';
    const span = Math.max(1, horizontal ? x1 - x0 : y1 - y0);
    for (let y = y0; y <= y1; y += 1) {
      for (let x = x0; x <= x1; x += 1) {
        const t = clamp((horizontal ? x - x0 : y - y0) / span, 0, 1);
        const rgb = [
          from[0] + (to[0] - from[0]) * t,
          from[1] + (to[1] - from[1]) * t,
          from[2] + (to[2] - from[2]) * t
        ];
        blendAt(surface, (y * w + x) * 4, rgb, 1);
      }
    }
  }

  /* Штриховка внутри рамки (в пикселях): расстояние до семейства параллельных
   * линий считается аналитически, поэтому штрих никогда не вылезает за рамку. */
  function hatchBox(surface, x0, y0, x1, y1, spacing, thickness, angle, color, alpha) {
    const rgb = hexToRgb(color);
    const amount = alpha == null ? 1 : alpha;
    const w = surface.width;
    const h = surface.height;
    const rad = (angle * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    const gap = Math.max(1, spacing);
    const half = Math.max(0.4, thickness / 2);
    const px0 = Math.max(0, Math.floor(Math.min(x0, x1)));
    const px1 = Math.min(w - 1, Math.ceil(Math.max(x0, x1)));
    const py0 = Math.max(0, Math.floor(Math.min(y0, y1)));
    const py1 = Math.min(h - 1, Math.ceil(Math.max(y0, y1)));
    for (let y = py0; y <= py1; y += 1) {
      for (let x = px0; x <= px1; x += 1) {
        const projection = (x + 0.5) * cos + (y + 0.5) * sin;
        const local = ((projection % gap) + gap) % gap;
        const coverage = clamp(half - Math.abs(local - gap / 2) + 0.5, 0, 1);
        if (coverage > 0) blendAt(surface, (y * w + x) * 4, rgb, amount * coverage);
      }
    }
  }

  function grain(surface, amount, seed) {
    const strength = clamp(amount, 0, 1) * 110;
    if (!(strength > 0)) return;
    const random = mulberry32(seed);
    const data = surface.data;
    for (let index = 0; index < data.length; index += 4) {
      const delta = (random() - 0.5) * strength;
      data[index] += delta;
      data[index + 1] += delta;
      data[index + 2] += delta;
    }
  }

  /* Гребень холма: колонки заливаются от вычисленной линии вниз. */
  function ridge(surface, base, amplitude, frequency, phase, color) {
    const rgb = hexToRgb(color);
    const w = surface.width;
    const h = surface.height;
    for (let x = 0; x < w; x += 1) {
      const u = x / Math.max(1, w - 1);
      const wave = Math.sin(u * frequency * Math.PI * 2 + phase) +
        0.45 * Math.sin(u * frequency * 2.7 * Math.PI * 2 + phase * 1.7) +
        0.2 * Math.sin(u * frequency * 5.3 * Math.PI * 2 + phase * 0.6);
      const top = clamp(base + amplitude * wave, 0, 1);
      const start = Math.max(0, Math.round(top * h));
      for (let y = start; y < h; y += 1) blendAt(surface, (y * w + x) * 4, rgb, 1);
    }
  }

  function tree(surface, cu, baseV, size, color) {
    rect(surface, cu - 0.006, baseV - size * 0.55, cu + 0.006, baseV, color, 1);
    disc(surface, cu, baseV - size * 0.55, size * 0.30, color, 1);
    disc(surface, cu - size * 0.18, baseV - size * 0.78, size * 0.24, color, 1);
    disc(surface, cu + size * 0.18, baseV - size * 0.78, size * 0.24, color, 1);
    disc(surface, cu, baseV - size * 0.98, size * 0.22, color, 1);
  }

  /* ============================================================== генераторы
   * Каждая композиция осмысленна под свой эффект: газете нужны колонки и
   * плашка, Game Boy — крупный силуэт из простых форм, стипплингу — плавный
   * градиент, глитчу — цветные полосы и блоки, гравировке — пейзаж. */

  /* 1. Ризограф: бумага, две краски, чёрная типографика. */
  function drawRisoPoster(surface, seed) {
    fill(surface, '#F5EFE2');
    const ink = '#1E1A16';
    const red = '#E2452F';
    const blue = '#1F4E8C';
    rect(surface, 0.07, 0.06, 0.60, 0.088, ink, 1);
    rect(surface, 0.07, 0.098, 0.44, 0.126, ink, 1);
    rect(surface, 0.07, 0.136, 0.52, 0.158, ink, 0.8);
    disc(surface, 0.37, 0.52, 0.30, red, 1);
    disc(surface, 0.66, 0.60, 0.26, blue, 0.85);
    disc(surface, 0.37, 0.52, 0.115, '#F5EFE2', 1);
    disc(surface, 0.37, 0.52, 0.06, red, 1);
    const random = mulberry32(seed);
    for (let i = 0; i < 120; i += 1) {
      const u = 0.52 + random() * 0.42;
      const v = 0.06 + random() * 0.66;
      disc(surface, u, v, 0.005 + random() * 0.008, blue, 0.3 + random() * 0.35);
    }
    rect(surface, 0.545, 0.06, 0.552, 0.78, ink, 0.28);
    rect(surface, 0, 0.845, 1, 1, ink, 1);
    rect(surface, 0.07, 0.885, 0.50, 0.905, '#F5EFE2', 1);
    rect(surface, 0.07, 0.915, 0.33, 0.933, '#F5EFE2', 0.75);
    rect(surface, 0.62, 0.885, 0.93, 0.902, '#F5EFE2', 0.55);
    grain(surface, 0.06, seed);
  }

  /* 2. Винтажная газета: шапка, заголовок, три колонки, снимок в рамке. */
  function drawVintageNewspaper(surface, seed) {
    const w = surface.width;
    const h = surface.height;
    fill(surface, '#F3ECDD');
    const ink = '#1B1712';
    const grey = '#8A8172';
    const random = mulberry32(seed);
    rect(surface, 0.05, 0.035, 0.95, 0.115, ink, 1);
    rect(surface, 0.068, 0.052, 0.40, 0.080, '#F3ECDD', 1);
    rect(surface, 0.068, 0.086, 0.26, 0.101, '#F3ECDD', 0.8);
    rect(surface, 0.62, 0.052, 0.93, 0.068, '#F3ECDD', 0.45);
    rect(surface, 0.62, 0.078, 0.82, 0.094, '#F3ECDD', 0.3);
    rect(surface, 0.05, 0.126, 0.95, 0.1300, ink, 0.75);
    rect(surface, 0.05, 0.135, 0.95, 0.1372, ink, 0.4);
    rect(surface, 0.05, 0.152, 0.60, 0.202, ink, 1);
    rect(surface, 0.05, 0.212, 0.48, 0.254, ink, 1);
    rect(surface, 0.05, 0.264, 0.26, 0.281, '#A2603F', 0.9);
    rect(surface, 0.05, 0.290, 0.60, 0.2945, ink, 0.5);
    const columns = [[0.05, 0.27], [0.365, 0.27], [0.68, 0.265]];
    columns.forEach((column) => {
      const x0 = column[0];
      const columnWidth = column[1];
      let y = 0.305;
      while (y < 0.545) {
        if (random() < 0.12) {
          y += 0.019;
          continue;
        }
        rect(surface, x0, y, x0 + columnWidth * (0.55 + random() * 0.45), y + 0.0075, grey, 0.7);
        y += 0.0185;
      }
    });
    // снимок: градиент, штриховка, силуэт и рамка
    gradient(surface, 0.05, 0.565, 0.52, 0.925, '#6E6455', '#D6CBB1', 'v');
    hatchBox(surface, 0.05 * w, 0.565 * h, 0.52 * w, 0.925 * h, 5, 1, 38, ink, 0.3);
    disc(surface, 0.30, 0.745, 0.070, '#3E382C', 0.9);
    rect(surface, 0.05, 0.565, 0.52, 0.578, ink, 1);
    rect(surface, 0.05, 0.912, 0.52, 0.925, ink, 1);
    rect(surface, 0.05, 0.565, 0.063, 0.925, ink, 1);
    rect(surface, 0.507, 0.565, 0.52, 0.925, ink, 1);
    rect(surface, 0.05, 0.938, 0.43, 0.9455, grey, 0.65);
    // рекламный блок в правой колонке
    rect(surface, 0.55, 0.575, 0.95, 0.60, ink, 1);
    rect(surface, 0.56, 0.582, 0.94, 0.593, '#F3ECDD', 0.85);
    rect(surface, 0.56, 0.607, 0.94, 0.760, '#E7DDC7', 1);
    rect(surface, 0.585, 0.640, 0.90, 0.652, ink, 0.85);
    rect(surface, 0.585, 0.670, 0.86, 0.681, ink, 0.6);
    rect(surface, 0.585, 0.700, 0.91, 0.711, ink, 0.4);
    let y2 = 0.79;
    while (y2 < 0.93) {
      rect(surface, 0.55, y2, 0.55 + 0.40 * (0.5 + random() * 0.5), y2 + 0.0075, grey, 0.6);
      y2 += 0.0185;
    }
    grain(surface, 0.05, seed);
  }

  /* 3. Game Boy: крупный портрет из простых форм + «экранная» рамка. */
  function drawGameboyPortrait(surface, seed) {
    const dark = '#24320F';
    const mid = '#4E6A22';
    const light = '#8BAC0F';
    gradient(surface, 0, 0, 0, 1, '#D8E5B8', '#9BBC0F', 'v');
    oval(surface, 0.50, 0.44, 0.42, 0.46, '#C7DCA6', 0.45, 12);
    rect(surface, 0, 0.02, 1, 0.045, dark, 0.85);
    rect(surface, 0, 0.955, 1, 0.98, dark, 0.85);
    rect(surface, 0.02, 0.02, 0.045, 0.98, dark, 0.85);
    rect(surface, 0.955, 0.02, 0.98, 0.98, dark, 0.85);
    oval(surface, 0.50, 1.05, 0.44, 0.30, dark, 1, 2);
    disc(surface, 0.30, 0.33, 0.145, dark, 1);
    disc(surface, 0.70, 0.33, 0.145, dark, 1);
    disc(surface, 0.50, 0.29, 0.205, dark, 1);
    oval(surface, 0.50, 0.47, 0.165, 0.205, '#6E8A34', 1, 2);
    rect(surface, 0.44, 0.63, 0.56, 0.74, '#5E7A2A', 1);
    disc(surface, 0.437, 0.445, 0.025, dark, 1);
    disc(surface, 0.563, 0.445, 0.025, dark, 1);
    rect(surface, 0.400, 0.398, 0.472, 0.408, dark, 0.9);
    rect(surface, 0.528, 0.398, 0.600, 0.408, dark, 0.9);
    rect(surface, 0.494, 0.455, 0.506, 0.508, mid, 1);
    rect(surface, 0.452, 0.552, 0.548, 0.559, dark, 0.95);
    oval(surface, 0.44, 0.375, 0.055, 0.065, '#DDEBB4', 0.5, 6);
    // воротник: две линии от плеч к центру груди — читается как одежда
    const side = Math.min(surface.width, surface.height);
    strokePx(surface, 0.40 * surface.width, 0.735 * surface.height, 0.50 * surface.width, 0.815 * surface.height, 0.022 * side, light, 0.95);
    strokePx(surface, 0.60 * surface.width, 0.735 * surface.height, 0.50 * surface.width, 0.815 * surface.height, 0.022 * side, light, 0.95);
    grain(surface, 0.04, seed);
  }

  /* 4. Стипплинг: объёмная сфера со световым градиентом и мягкой тенью. */
  function drawStippleIllustration(surface, seed) {
    const w = surface.width;
    const h = surface.height;
    const side = Math.min(w, h);
    gradient(surface, 0, 0, 0, 1, '#F2ECDF', '#BDB4A2', 'v');
    disc(surface, 0.27, 0.22, 0.62, '#FBF6EA', 0.5, 40);
    disc(surface, 0.80, 0.30, 0.24, '#DCD3C2', 0.85, 6);
    oval(surface, 0.54, 0.845, 0.30, 0.055, '#877F6F', 0.55, 14);
    // черешок и лист уходят за сферу: рисуем их до неё
    rect(surface, 0.489, 0.225, 0.511, 0.340, '#4E4030', 1);
    disc(surface, 0.552, 0.262, 0.045, '#5E6B3A', 1, 3);
    const cx = 0.50 * w;
    const cy = 0.52 * h;
    const radius = 0.26 * side;
    const light = [-0.42, -0.5, 0.76];
    for (let y = Math.max(0, Math.floor(cy - radius - 2)); y <= Math.min(h - 1, Math.ceil(cy + radius + 2)); y += 1) {
      for (let x = Math.max(0, Math.floor(cx - radius - 2)); x <= Math.min(w - 1, Math.ceil(cx + radius + 2)); x += 1) {
        const nx = (x + 0.5 - cx) / radius;
        const ny = (y + 0.5 - cy) / radius;
        const d2 = nx * nx + ny * ny;
        if (d2 > 1.1) continue;
        const d = Math.sqrt(d2);
        const coverage = clamp((1 - d) * radius + 0.5, 0, 1);
        if (coverage <= 0) continue;
        const nz = Math.sqrt(Math.max(0, 1 - Math.min(1, d2)));
        const lambert = Math.max(0, nx * light[0] + ny * light[1] + nz * light[2]);
        const rim = Math.pow(1 - nz, 2.5) * 0.35;
        // Тон держим в средних значениях: стипплинг рисует точками только
        // тёмную часть, и почти белый объект потерял бы силуэт.
        const tone = clamp(0.02 + 0.92 * Math.pow(lambert, 1.35) + rim * 0.5, 0, 1);
        const shade = [
          30 + (150 - 30) * tone,
          26 + (144 - 26) * tone,
          20 + (128 - 20) * tone
        ];
        blendAt(surface, (y * w + x) * 4, shade, coverage);
      }
    }
    disc(surface, 0.40, 0.34, 0.035, '#FFFDF4', 0.85, 3);
    grain(surface, 0.03, seed);
  }

  /* 5. Глитч: цветные полосы, битые блоки и «разъехавшийся» портрет. */
  function drawExperimentalGlitch(surface, seed) {
    const random = mulberry32(seed);
    fill(surface, '#0B0B12');
    const bands = [
      [0.08, 0.22, '#FF2E63'],
      [0.26, 0.38, '#08F7FE'],
      [0.42, 0.54, '#F5D300'],
      [0.58, 0.70, '#FE53BB'],
      [0.74, 0.83, '#F2F2F2']
    ];
    bands.forEach((band) => {
      const shift = (random() - 0.5) * 0.16;
      rect(surface, 0.03 + shift, band[0], 0.97 + shift, band[1], band[2], 0.92);
    });
    rect(surface, 0.60, 0.28, 0.84, 0.74, '#F5F3EE', 1);
    for (let i = 0; i < 8; i += 1) {
      const y = 0.30 + i * 0.055;
      rect(surface, 0.60, y, 0.84, y + 0.016, '#0B0B12', 1);
    }
    oval(surface, 0.72, 0.44, 0.055, 0.105, '#FE53BB', 1, 2);
    oval(surface, 0.72, 0.70, 0.115, 0.05, '#FE53BB', 1, 2);
    const palette = ['#08F7FE', '#FF2E63', '#F5D300', '#F2F2F2'];
    for (let i = 0; i < 28; i += 1) {
      const u = random();
      const v = random() * 0.55;
      const height = 0.05 + random() * 0.42;
      const color = palette[Math.floor(random() * palette.length) % palette.length];
      rect(surface, u, v, u + 0.004 + random() * 0.018, v + height, color, 0.3 + random() * 0.45);
    }
    hatchBox(surface, 0, 0.44 * surface.height, surface.width, 0.50 * surface.height, 9, 3, 28, '#08F7FE', 0.4);
  }

  /* 6. Гравировка: штриховой пейзаж — небо, холмы, деревья, трава. */
  function drawEngravingLandscape(surface, seed) {
    const w = surface.width;
    const h = surface.height;
    const random = mulberry32(seed);
    gradient(surface, 0, 0, 0, 0.78, '#FFFDF6', '#C9C2B0', 'v');
    // Солнце чуть темнее неба и с тёмным ободком: гравюра строит штрих по
    // яркости, и белый диск на белом небе исчез бы совсем.
    disc(surface, 0.72, 0.21, 0.078, '#E6DDC6', 1);
    ring(surface, 0.72, 0.21, 0.081, 2.2, '#4A4438', 0.9);
    ring(surface, 0.72, 0.21, 0.118, 1.6, '#8C8578', 0.5);
    ring(surface, 0.72, 0.21, 0.158, 1.4, '#8C8578', 0.3);
    oval(surface, 0.24, 0.160, 0.17, 0.030, '#E6E0D0', 0.6, 10);
    oval(surface, 0.38, 0.125, 0.11, 0.022, '#EFEADB', 0.5, 10);
    oval(surface, 0.60, 0.100, 0.13, 0.020, '#E6E0D0', 0.4, 10);
    ridge(surface, 0.58, 0.045, 2.2, 0.4, '#B7AF9C');
    ridge(surface, 0.66, 0.040, 3.4, 1.9, '#8C8578');
    ridge(surface, 0.75, 0.035, 4.6, 3.1, '#5C5548');
    tree(surface, 0.15, 0.955, 0.115, '#2B251D');
    tree(surface, 0.27, 0.985, 0.075, '#332C22');
    for (let i = 0; i < 140; i += 1) {
      const u = random();
      const height = 0.02 + random() * 0.05;
      rect(surface, u, 0.945 - height, u + 0.0018, 0.945, '#3B342A', 0.65);
    }
    strokePx(surface, 0.42 * w, 0.160 * h, 0.45 * w, 0.145 * h, 1.4, '#5C5548', 0.8);
    strokePx(surface, 0.45 * w, 0.145 * h, 0.48 * w, 0.160 * h, 1.4, '#5C5548', 0.8);
    grain(surface, 0.03, seed);
  }

  const GENERATORS = {
    'risograph-poster': drawRisoPoster,
    'vintage-newspaper': drawVintageNewspaper,
    'gameboy-portrait': drawGameboyPortrait,
    'stipple-illustration': drawStippleIllustration,
    'experimental-glitch': drawExperimentalGlitch,
    'engraving-landscape': drawEngravingLandscape
  };

  /* ================================================================== модель */

  const DEMOS = [
    {
      id: 'risograph-poster',
      title: 'Risograph Poster',
      description: 'Постер в две краски: плотный растр ризографа, фактура бумаги и тёплый тон.',
      palette: ['#F5EFE2', '#E2452F', '#1F4E8C', '#1E1A16', '#D8CBB4'],
      seed: 20261201,
      steps: [
        {
          effect: 'print.riso_multi',
          params: {
            channels: 2, ink1: '#E2452F', ink2: '#1F4E8C', ink3: '#F2C14E', ink4: '#1A1A1A',
            angle1: 15, angle2: 75, angle3: 45, angle4: 0, frequency: 12, ink_density: 0.65,
            registration_x: 1.4, registration_y: 0.8, paper: '#F5EFE2', grain: 0.15, seed: 11
          }
        },
        { effect: 'color.tone', params: { exposure: 0.05, contrast: 0.12, gamma: 0.98, saturation: 1.08 } },
        {
          effect: 'print.paper',
          params: {
            fiber_scale: 2.4, grain: 0.3, roughness: 0.35, stains: 0.12, contrast: 0.05,
            brightness: 0.03, color: '#EFE6D3', seed: 5, strength: 0.45
          }
        }
      ]
    },
    {
      id: 'vintage-newspaper',
      title: 'Vintage Newspaper',
      description: 'Газетная полоса: шапка, крупный заголовок, три колонки и снимок в рамке.',
      palette: ['#F3ECDD', '#1B1712', '#8A8172', '#C9BEA6', '#A2603F'],
      seed: 19480512,
      steps: [
        { effect: 'color.levels', params: { black: 0.06, white: 0.94, gamma: 1.08, channel: 'all' } },
        {
          effect: 'halftone.am',
          params: {
            cell: 5, angle: 45, shape: 'round', dot_gain: 0.14, samples: 2,
            ink: '#1B1712', paper: '#F3ECDD'
          }
        },
        {
          effect: 'print.paper',
          params: {
            fiber_scale: 3, grain: 0.26, roughness: 0.3, stains: 0.18, contrast: 0,
            brightness: 0.02, color: '#EFE3CB', seed: 12, strength: 0.4
          }
        }
      ]
    },
    {
      id: 'gameboy-portrait',
      title: 'Game Boy Portrait',
      description: 'Портрет из простых форм и четыре зелёных тона DMG с сеткой LCD-экрана.',
      palette: ['#0F380F', '#306230', '#8BAC0F', '#9BBC0F', '#C7DCA6'],
      seed: 1989,
      steps: [
        {
          effect: 'dither.ordered',
          params: {
            matrix: 8, palette: 'gameboy', colors: 4, custom_palette: '#000000,#FFFFFF',
            space: 'rgb', strength: 1, pixel: 2
          }
        },
        { effect: 'retro.lcd', params: { block: 4, grid: 0.3, ghost: 0.18, glow: 0.32 } },
        { effect: 'color.tone', params: { exposure: 0.04, contrast: 0.14, gamma: 1, saturation: 1 } }
      ]
    },
    {
      id: 'stipple-illustration',
      title: 'Stipple Illustration',
      description: 'Объёмная форма со световым градиентом: плотность точек держит тон и тень.',
      palette: ['#F6F1E6', '#111111', '#5C5850', '#A9A296', '#DCD3C2'],
      seed: 20261115,
      steps: [
        { effect: 'color.grayscale', params: { method: 'luminance' } },
        { effect: 'color.levels', params: { black: 0.02, white: 0.98, gamma: 1.05, channel: 'all' } },
        {
          effect: 'print.stipple',
          params: {
            dot_size: 1.9, density: 0.62, spacing: 3, threshold: 0.48, contrast: 0.28,
            distribution: 'jitter', randomness: 0.4, seed: 17, dot_shape: 'round',
            invert: false, ink: '#111111', paper: '#F6F1E6'
          }
        },
        {
          effect: 'print.paper',
          params: {
            fiber_scale: 2.6, grain: 0.22, roughness: 0.28, stains: 0.1, contrast: 0.02,
            brightness: 0.02, color: '#F1E7D2', seed: 8, strength: 0.3
          }
        }
      ]
    },
    {
      id: 'experimental-glitch',
      title: 'Experimental Glitch',
      description: 'Цветные полосы, сдвиг каналов и битые блоки — управляемый цифровой сбой.',
      palette: ['#0B0B12', '#FF2E63', '#08F7FE', '#FE53BB', '#F5D300', '#F2F2F2'],
      seed: 404,
      steps: [
        { effect: 'glitch.channel_shift', params: { offset: 9, angle: 0, mode: 'rb' } },
        {
          effect: 'glitch.slice',
          params: { count: 14, thickness: 26, offset: 64, direction: 'horizontal', wrap: true, seed: 23 }
        },
        {
          effect: 'glitch.block_displace',
          params: { count: 8, block_size: 64, offset: 120, wrap: true, seed: 41 }
        },
        { effect: 'retro.posterize', params: { levels: 6, dither: 0.05 } }
      ]
    },
    {
      id: 'engraving-landscape',
      title: 'Engraving',
      description: 'Штриховой пейзаж: линии идут по яркости, небо светлое, склоны тёмные.',
      palette: ['#FBF6EC', '#141414', '#8C8578', '#3A342B', '#D9CFBB'],
      seed: 1832,
      steps: [
        { effect: 'color.levels', params: { black: 0.04, white: 0.96, gamma: 1.06, channel: 'all' } },
        {
          effect: 'print.engraving',
          params: {
            line_density: 20, angle_primary: 35, angle_secondary: 125, crosshatch: 0.6,
            stroke_width: 1, contrast: 0.8, threshold: 0.62, texture: 0.14,
            direction: 'luminance', ink: '#141414', paper: '#FBF6EC'
          }
        },
        {
          effect: 'print.paper',
          params: {
            fiber_scale: 2.8, grain: 0.22, roughness: 0.25, stains: 0.08, contrast: 0.02,
            brightness: 0.02, color: '#F1E7D2', seed: 8, strength: 0.28
          }
        }
      ]
    }
  ];

  const ONBOARDING = [
    {
      title: 'Открыть изображение',
      text: 'Кнопка «Создать» или перетащите файл в окно редактора. PNG, JPEG, WebP, TIFF и BMP открываются локально — картинка не уходит в сеть.'
    },
    {
      title: 'Добавить эффект',
      text: 'Библиотека слева: 63 эффекта дизеринга, растра, печати, иллюстрации, ретро и глитча. Клик по карточке добавляет шаг, параметры открываются справа.'
    },
    {
      title: 'Ограничить маской',
      text: 'Нарисуйте маску на холсте и назначьте её шагу — эффект будет работать только внутри области, остальное останется оригиналом.'
    },
    {
      title: 'Взять пресет',
      text: '«Пресеты» — готовые наборы шагов под печать и экран. Ctrl+K открывает Command Palette, если модуль подключён.'
    },
    {
      title: 'Экспортировать',
      text: '«Экспорт» (Ctrl+E): формат, DPI и профиль. Проект .dstudio сохраняет источник и стек — «Проект» → «Сохранить».'
    }
  ];

  function demoById(id) {
    const key = String(id == null ? '' : id);
    for (let index = 0; index < DEMOS.length; index += 1) {
      if (DEMOS[index].id === key) return DEMOS[index];
    }
    return DEMOS[0];
  }

  /* Демо-картинка: чистые пиксели, без DOM и без сети. */
  function demoImage(id, width, height) {
    const demo = demoById(id);
    const surface = createSurface(width, height, '#FCFAFB');
    const draw = GENERATORS[demo.id] || drawRisoPoster;
    draw(surface, demo.seed);
    return { width: surface.width, height: surface.height, data: surface.data };
  }

  /* ==================================================== недавние проекты */

  function formatWhen(stamp, now, language) {
    const english = language === 'en';
    const value = Number(stamp);
    const reference = Number.isFinite(Number(now)) ? Number(now) : Date.now();
    if (!Number.isFinite(value) || value <= 0) return english ? 'no date' : 'без даты';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return english ? 'no date' : 'без даты';
    const ref = new Date(reference);
    const time = pad2(date.getHours()) + ':' + pad2(date.getMinutes());
    if (date.getFullYear() === ref.getFullYear() && date.getMonth() === ref.getMonth() && date.getDate() === ref.getDate()) {
      return (english ? 'today ' : 'сегодня ') + time;
    }
    const today = new Date(ref.getFullYear(), ref.getMonth(), ref.getDate()).getTime();
    const that = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
    if (today - that === 86400000) return (english ? 'yesterday ' : 'вчера ') + time;
    return pad2(date.getDate()) + '.' + pad2(date.getMonth() + 1) + ' ' + time;
  }

  function formatPixels(width, height) {
    const w = Number(width);
    const h = Number(height);
    if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) return '';
    return Math.round(w) + '×' + Math.round(h);
  }

  function formatBytes(bytes) {
    const value = Number(bytes);
    if (!Number.isFinite(value) || value <= 0) return '';
    if (value < 1024) return Math.round(value) + ' Б';
    if (value < 1024 * 1024) return (value / 1024).toFixed(1).replace('.', ',') + ' КБ';
    return (value / (1024 * 1024)).toFixed(1).replace('.', ',') + ' МБ';
  }

  function stepsWord(count, language) {
    if (language === 'en') return count + (count === 1 ? ' step' : ' steps');
    const mod10 = count % 10;
    const mod100 = count % 100;
    if (mod100 >= 11 && mod100 <= 14) return count + ' шагов';
    if (mod10 === 1) return count + ' шаг';
    if (mod10 >= 2 && mod10 <= 4) return count + ' шага';
    return count + ' шагов';
  }

  /* Список недавних: чистое форматирование, до трёх строк. Принимает ровно то,
   * что отдаёт DSSTORE.listProjects — id, name, sourceName, updated, width,
   * height, steps, bytes (bytes опционален). Третий аргумент — язык подписей
   * ('ru' по умолчанию): переводится только слово «шаг» и дата, формат чисел
   * остаётся прежним. */
  function recentProjects(list, now, language) {
    const rows = Array.isArray(list) ? list.slice(0, 3) : [];
    const reference = Number.isFinite(Number(now)) ? Number(now) : Date.now();
    return rows.map((entry) => {
      const row = entry && typeof entry === 'object' ? entry : {};
      const steps = Math.max(0, Math.round(Number(row.steps) || 0));
      const when = formatWhen(row.updated || row.created, reference, language);
      const size = formatPixels(row.width, row.height);
      const parts = [];
      if (steps) parts.push(stepsWord(steps, language));
      if (size) parts.push(size);
      parts.push(when);
      const bytes = formatBytes(row.bytes);
      if (bytes) parts.push(bytes);
      return {
        id: row.id == null ? null : String(row.id),
        name: String(row.name || row.sourceName || (language === 'en' ? 'Project' : 'Проект')),
        when: when,
        size: size,
        steps: steps,
        meta: parts.join(' · ')
      };
    });
  }

  root.DSA_START = {
    VERSION: VERSION,
    VERSION_LABEL: VERSION_LABEL,
    DEMOS: DEMOS,
    ONBOARDING: ONBOARDING,
    demoById: demoById,
    demoImage: demoImage,
    recentProjects: recentProjects,
    formatWhen: formatWhen,
    formatBytes: formatBytes,
    formatPixels: formatPixels,
    mulberry32: mulberry32,
    hexToRgb: hexToRgb,
    // show/hide нужны другим модулям 2.6: стартовый экран закрывается, когда
    // пользователь открывает рабочую область из лончера или маску на холсте.
    show,
    hide,
    isVisible: () => visible
  };

  /* В node (тесты) дальше идёт только DOM — его там нет. */
  if (!doc) return;

  /* ====================================================================== UI */

  function studio() {
    return root.DSSTUDIO || null;
  }

  function app() {
    return root.DSAPP || null;
  }

  const CSS_TEXT = [
    '#startScreen.ss {',
    '  position: fixed;',
    '  inset: 0;',
    '  z-index: 200;',
    '  overflow: auto;',
    '  -webkit-overflow-scrolling: touch;',
    '  overscroll-behavior: contain;',
    '  padding: var(--ds-6);',
    '  padding-bottom: calc(var(--ds-8) + env(safe-area-inset-bottom, 0px));',
    '  color: var(--ds-ink);',
    '  background:',
    '    radial-gradient(120% 80% at 12% -10%, var(--ds-rose-soft) 0%, rgba(251, 230, 238, 0) 62%),',
    '    linear-gradient(180deg, var(--ds-paper) 0%, var(--ds-paper-2) 58%, var(--ds-paper-3) 100%);',
    '  font: var(--ds-fs-md) / var(--ds-lh) var(--ds-font);',
    '}',
    '#startScreen.ss[hidden] { display: none; }',
    '#startScreen.ss:focus-visible { outline: none; }',
    '.ss-scroll { width: min(1180px, 100%); margin: 0 auto; display: flex; flex-direction: column; gap: var(--ds-7); }',
    '.ss-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--ds-5); }',
    '.ss-brand { display: flex; align-items: center; gap: var(--ds-5); min-width: 0; }',
    '.ss-tile { display: block; flex: none; border-radius: var(--ds-r-lg); box-shadow: var(--ds-shadow-2); }',
    '.ss-title { display: flex; flex-wrap: wrap; align-items: center; gap: var(--ds-5); margin: 0; font-size: var(--ds-fs-2xl); line-height: var(--ds-lh-tight); font-weight: 650; letter-spacing: -.01em; }',
    '.ss-badge { padding: 4px 10px; border-radius: var(--ds-r-pill); background: var(--ds-rose); color: var(--ds-on-rose); font-size: var(--ds-fs-2xs); font-weight: 600; letter-spacing: .12em; text-transform: uppercase; }',
    '.ss-sub { margin: 3px 0 0; font-size: var(--ds-fs-sm); color: var(--ds-ink-2); }',
    '.ss-acts { display: flex; flex-wrap: wrap; gap: var(--ds-4); }',
    '.ss .btn { min-height: 38px; }',
    '.ss-section { display: flex; flex-direction: column; gap: var(--ds-5); }',
    '.ss-section[hidden] { display: none; }',
    '.ss-section-head { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: var(--ds-4); }',
    '.ss-h2 { margin: 0; font-size: var(--ds-fs-xl); line-height: var(--ds-lh-tight); font-weight: 620; }',
    '.ss-note { margin: 0; font-size: var(--ds-fs-sm); color: var(--ds-ink-2); }',
    '.ss-recent { display: grid; grid-template-columns: repeat(auto-fill, minmax(250px, 1fr)); gap: var(--ds-4); }',
    '.ss-recent-item { display: flex; align-items: center; gap: var(--ds-5); width: 100%; min-height: 60px; padding: var(--ds-4); border: 1px solid var(--ds-line); border-radius: var(--ds-r-lg); background: var(--ds-paper); color: inherit; font: inherit; text-align: left; cursor: pointer; transition: border-color .16s var(--ds-ease), box-shadow .16s var(--ds-ease); }',
    '.ss-recent-item:hover { border-color: var(--ds-line-hover); box-shadow: var(--ds-shadow-2); }',
    '.ss-recent-thumb { flex: none; width: 44px; height: 44px; border: 1px solid var(--ds-line); border-radius: var(--ds-r-md); background: var(--ds-paper-3) center / cover no-repeat; }',
    '.ss-recent-text { display: flex; flex-direction: column; gap: 2px; min-width: 0; }',
    '.ss-recent-name { overflow: hidden; font-size: var(--ds-fs-md); font-weight: 600; text-overflow: ellipsis; white-space: nowrap; }',
    '.ss-recent-meta { font-size: var(--ds-fs-xs); color: var(--ds-ink-2); }',
    '.ss-empty { grid-column: 1 / -1; margin: 0; padding: var(--ds-6); border: 1px dashed var(--ds-line); border-radius: var(--ds-r-lg); color: var(--ds-ink-2); font-size: var(--ds-fs-sm); }',
    '.ss-explore { display: grid; grid-template-columns: repeat(auto-fill, minmax(240px, 1fr)); gap: var(--ds-4); }',
    '.ss-explore-card { display: flex; align-items: flex-start; gap: var(--ds-5); min-height: 44px; padding: var(--ds-5); border: 1px solid var(--ds-line); border-radius: var(--ds-r-lg); background: var(--ds-paper); color: inherit; font: inherit; text-align: left; cursor: pointer; transition: border-color .16s var(--ds-ease), box-shadow .16s var(--ds-ease); }',
    '.ss-explore-card:hover { border-color: var(--ds-line-hover); box-shadow: var(--ds-shadow-2); }',
    '.ss-explore-icon { flex: none; display: grid; place-items: center; width: 32px; height: 32px; border-radius: var(--ds-r-md); background: var(--ds-rose-soft); color: var(--ds-rose); font-size: var(--ds-fs-lg); }',
    '.ss-explore-text { display: flex; flex-direction: column; gap: 2px; min-width: 0; }',
    '.ss-explore-title { font-size: var(--ds-fs-md); font-weight: 620; }',
    '.ss-explore-desc { font-size: var(--ds-fs-sm); color: var(--ds-ink-2); }',
    '.ss-demos { display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: var(--ds-5); }',
    '.ss-demo { display: flex; flex-direction: column; padding: 0; overflow: hidden; border: 1px solid var(--ds-line); border-radius: var(--ds-r-lg); background: var(--ds-paper); color: inherit; font: inherit; text-align: left; cursor: pointer; box-shadow: var(--ds-shadow-1); transition: transform .16s var(--ds-ease), box-shadow .16s var(--ds-ease), border-color .16s var(--ds-ease); }',
    '.ss-demo:hover { transform: translateY(-2px); border-color: var(--ds-line-hover); box-shadow: var(--ds-shadow-3); }',
    '.ss-demo-media { display: block; aspect-ratio: 4 / 3; background: var(--ds-mat); }',
    '.ss-demo-media canvas { display: block; width: 100%; height: 100%; }',
    '.ss-demo-body { display: flex; flex-direction: column; gap: var(--ds-3); padding: var(--ds-5); }',
    '.ss-demo-title { font-size: var(--ds-fs-lg); font-weight: 620; }',
    '.ss-demo-text { font-size: var(--ds-fs-sm); color: var(--ds-ink-2); }',
    '.ss-demo-pal { display: flex; flex-wrap: wrap; gap: var(--ds-2); }',
    '.ss-swatch { width: 18px; height: 18px; border: 1px solid rgba(31, 21, 25, .14); border-radius: var(--ds-r-xs); }',
    '.ss-demo-meta { font-family: var(--ds-mono); font-size: var(--ds-fs-2xs); color: var(--ds-ink-3); }',
    '.ss-onboard { display: flex; flex-direction: column; gap: var(--ds-4); padding: var(--ds-6); border: 1px solid var(--ds-line); border-left: 3px solid var(--ds-rose); border-radius: var(--ds-r-lg); background: var(--ds-paper); box-shadow: var(--ds-shadow-1); }',
    '.ss-onboard[hidden] { display: none; }',
    '.ss-step { font-size: var(--ds-fs-2xs); font-weight: 600; letter-spacing: .08em; text-transform: uppercase; color: var(--ds-rose); }',
    '.ss-onboard-title { margin: var(--ds-2) 0 0; font-size: var(--ds-fs-lg); line-height: var(--ds-lh-tight); }',
    '.ss-onboard-text { margin: 0; max-width: 68ch; font-size: var(--ds-fs-sm); color: var(--ds-ink-2); }',
    '.ss-onboard-acts { display: flex; flex-wrap: wrap; align-items: center; gap: var(--ds-4); }',
    '.ss-dots { display: flex; gap: var(--ds-3); margin: 0; padding: 0; list-style: none; }',
    '.ss-dots li { width: 22px; height: 4px; border-radius: var(--ds-r-pill); background: var(--ds-line); }',
    '.ss-dots li.is-on { background: var(--ds-rose); }',
    '.ss-foot { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--ds-4); padding-top: var(--ds-4); border-top: 1px solid var(--ds-line-soft); font-size: var(--ds-fs-xs); color: var(--ds-ink-3); }',
    '.ss-foot .btn { flex: 0 0 auto; color: var(--ds-ink-2); }',
    '.ss :focus-visible { outline: none; box-shadow: var(--ds-focus); border-radius: var(--ds-r-sm); }',
    '@media (max-width: 760px) {',
    '  #startScreen.ss { padding: var(--ds-5) var(--ds-4); }',
    '  .ss-recent, .ss-explore, .ss-demos { grid-template-columns: 1fr; }',
    '  .ss-title { font-size: var(--ds-fs-xl); }',
    '  .ss .btn, .ss-recent-item, .ss-explore-card, .ss-demo { min-height: 44px; }',
    '  .ss-acts { width: 100%; }',
    '  .ss-acts .btn { flex: 1 1 140px; }',
    '  .ss-section-head { flex-direction: column; align-items: flex-start; gap: var(--ds-2); }',
    '}',
    '@media (prefers-reduced-motion: reduce) {',
    '  .ss-demo, .ss-recent-item, .ss-explore-card { transition: none; }',
    '  .ss-demo:hover { transform: none; }',
    '}'
  ].join('\n');

  /* Английские подписи стартового экрана. Словарь приложения (i18n-app.js)
   * переводит оболочку, но не знает наших строк; DS_I18N.add() — точка
   * расширения для модулей. Ключи берутся только те, которых в словаре
   * приложения нет, чтобы не переписать чужие подписи. */
  const EN_STRINGS = {
    [SUBTITLE]: 'Version ' + VERSION + ' · 63 dithering, print, retro and glitch effects · images never leave your computer',
    'Создать': 'Create',
    'Проекты': 'Projects',
    'В редактор': 'To editor',
    'Продолжить последний': 'Continue last',
    'Далее': 'Next',
    'Пропустить': 'Skip',
    'Понятно': 'Got it',
    'Обзор': 'Explore',
    'Демо: шесть демопроектов': 'Discover: six demo projects',
    'Открыть демо-проект.': 'Open the demo project.',
    'Модули 2.6: показываются только подключённые': '2.6 modules: only the connected ones are listed',
    'Клик открывает кадр и сразу применяет стек — отменить можно кнопкой «Вернуть»': 'A click opens the frame and applies the stack — undo with “Revert”',
    'Esc или «В редактор» — вернуться к холсту. Демо не сохраняются: «Проект» → «Сохранить», если нужен файл .dstudio.':
      'Esc or “To editor” returns to the canvas. Demos are not saved: use “Project” → “Save” if you need a .dstudio file.',
    'Пока нет сохранённых проектов. Демо ниже открываются без сохранения — «Проект» → «Сохранить проект» добавит файл сюда.':
      'No saved projects yet. The demos below open without saving — “Project” → “Save project” adds a file here.',
    'Стартовый экран': 'Start screen',
    'Недавние проекты, демо и быстрый вход': 'Recent projects, demos and a quick start',
    'Стартовый экран: демо, недавние проекты и подсказки': 'Start screen: demos, recent projects and hints',
    'Подсказки закрыты — открыть снова можно через «Студия» → «Стартовый экран»':
      'Hints closed — reopen via “Studio” → “Start screen”',
    'Подсказки закрыты — открыть снова можно кнопкой «Показать подсказки»':
      'Hints closed — reopen them with the “Show hints” button',
    'Показать подсказки': 'Show hints',
    'Вернуться к подсказкам': 'Back to the hints',
    'Кисть, контуры и заливка прямо на холсте.': 'Brush, outlines and fill directly on the canvas.',
    'Снимки стека: сохранить, сравнить и вернуть состояние.':
      'Stack snapshots: save, compare and restore a state.',
    'Готовые раскладки для показа работы.': 'Ready-made layouts to present the work.',
    'Недавние проекты недоступны': 'Recent projects are unavailable',
    'Демо не открыто: сброс текущего стека отменён': 'Demo not opened: resetting the current stack was cancelled',
    'Демо открыто, эффекты не применились': 'Demo opened, but the effects were not applied',
    'Девять вариантов кадра, Lock, Remix и контактный лист.': 'Nine variants of the frame, Lock, Remix and a contact sheet.',
    'Палитры, гармонии и порядок цветов под кадр.': 'Palettes, harmonies and colour order for the frame.',
    'Ctrl+K — любое действие по имени, без поиска по меню.': 'Ctrl+K — any action by name, no menu hunting.',
    'Постер в две краски: плотный растр ризографа, фактура бумаги и тёплый тон.':
      'Two-ink poster: dense risograph screen, paper texture and a warm tone.',
    'Газетная полоса: шапка, крупный заголовок, три колонки и снимок в рамке.':
      'Newspaper page: masthead, big headline, three columns and a framed photo.',
    'Портрет из простых форм и четыре зелёных тона DMG с сеткой LCD-экрана.':
      'A portrait of simple shapes in four DMG greens with an LCD grid.',
    'Объёмная форма со световым градиентом: плотность точек держит тон и тень.':
      'A volumetric form with a light gradient: dot density carries tone and shadow.',
    'Цветные полосы, сдвиг каналов и битые блоки — управляемый цифровой сбой.':
      'Colour bands, channel shifts and broken blocks — a controlled digital failure.',
    'Штриховой пейзаж: линии идут по яркости, небо светлое, склоны тёмные.':
      'Engraved landscape: lines follow luminance, the sky stays light, the slopes go dark.',
    'Открыть изображение': 'Open an image',
    'Кнопка «Создать» или перетащите файл в окно редактора. PNG, JPEG, WebP, TIFF и BMP открываются локально — картинка не уходит в сеть.':
      'Use “Create” or drop a file onto the editor. PNG, JPEG, WebP, TIFF and BMP open locally — the image never leaves the machine.',
    'Добавить эффект': 'Add an effect',
    'Библиотека слева: 63 эффекта дизеринга, растра, печати, иллюстрации, ретро и глитча. Клик по карточке добавляет шаг, параметры открываются справа.':
      'The library on the left: 63 dithering, halftone, print, illustration, retro and glitch effects. A click adds a step, its parameters open on the right.',
    'Ограничить маской': 'Limit with a mask',
    'Нарисуйте маску на холсте и назначьте её шагу — эффект будет работать только внутри области, остальное останется оригиналом.':
      'Draw a mask on the canvas and assign it to a step — the effect works inside the area only, the rest stays original.',
    'Взять пресет': 'Take a preset',
    '«Пресеты» — готовые наборы шагов под печать и экран. Ctrl+K открывает Command Palette, если модуль подключён.':
      '“Presets” holds ready-made stacks for print and screen. Ctrl+K opens the Command Palette when the module is loaded.',
    'Экспортировать': 'Export',
    '«Экспорт» (Ctrl+E): формат, DPI и профиль. Проект .dstudio сохраняет источник и стек — «Проект» → «Сохранить».':
      '“Export” (Ctrl+E): format, DPI and profile. A .dstudio project keeps the source and the stack — “Project” → “Save”.',
    'Тон': 'Tone',
    'AM-растр': 'AM halftone',
    'Байер': 'Bayer',
    'LCD-экран (Game Boy)': 'LCD screen (Game Boy)',
    'Ч/б': 'Grayscale',
    'Сдвиг каналов': 'Channel shift',
    'Slice-глитч': 'Slice glitch',
    'Смещение блоков': 'Block displace',
    'Постеризация': 'Posterize'
  };

  const EN_PATTERNS = [
    [/^Шаг (\d+) из (\d+)$/, (match) => `Step ${match[1]} of ${match[2]}`],
    [/^Демо: (.+)$/, (match) => `Demo: ${match[1]}`],
    [/^Демо не нарисовалось: (.+)$/, (match) => `The demo failed to render: ${match[1]}`]
  ];

  function registerTranslations() {
    const i18n = root.DS_I18N;
    if (!i18n || typeof i18n.add !== 'function') return;
    try {
      i18n.add(EN_STRINGS, EN_PATTERNS);
    } catch (error) {
      if (root.console) root.console.warn('[Dither Studio] словарь стартового экрана не подключён:', error);
    }
  }

  function translateText(text) {
    const i18n = root.DS_I18N;
    if (!i18n || typeof i18n.t !== 'function' || !text) return text;
    try {
      return i18n.t(text);
    } catch (error) {
      return text;
    }
  }

  function uiLanguage() {
    const i18n = root.DS_I18N;
    return i18n && i18n.language === 'en' ? 'en' : 'ru';
  }

  let view = null;
  let visible = false;
  let dismissed = false;
  let watchTimer = 0;
  let watchDoc = '';
  let recentUrls = [];

  /* ------------------------------------------------------------ вспомогательное */

  function safeStorage() {
    try {
      return root.localStorage || null;
    } catch (error) {
      return null;
    }
  }

  function onboardingDone() {
    const storage = safeStorage();
    if (!storage) return false;
    try {
      return storage.getItem(ONBOARDING_KEY) === '1';
    } catch (error) {
      return false;
    }
  }

  function markOnboardingDone() {
    const storage = safeStorage();
    if (!storage) return;
    try {
      storage.setItem(ONBOARDING_KEY, '1');
    } catch (error) {
      /* приватный режим: подсказка просто покажется снова */
    }
  }

  /* Документ считается настоящим, если это не демо-пример приложения
   * («demo · test card», который app.js открывает при старте). */
  function hasRealDoc() {
    const APP = app();
    if (!APP || !APP.state || !APP.state.sourceCanvas) return false;
    return !/^demo\b/i.test(String(APP.state.sourceName || ''));
  }

  function releaseRecentUrls() {
    recentUrls.forEach((url) => {
      try {
        root.URL.revokeObjectURL(url);
      } catch (error) {
        /* URL уже отозван */
      }
    });
    recentUrls = [];
  }

  function canvasBytes(canvas) {
    return new Promise((resolve) => {
      if (!canvas || typeof canvas.toBlob !== 'function') {
        resolve(null);
        return;
      }
      try {
        canvas.toBlob((blob) => {
          if (!blob || typeof blob.arrayBuffer !== 'function') {
            resolve(null);
            return;
          }
          blob.arrayBuffer().then((buffer) => resolve(new Uint8Array(buffer))).catch(() => resolve(null));
        }, 'image/png');
      } catch (error) {
        resolve(null);
      }
    });
  }

  /* --------------------------------------------------------------- действия */

  function openFile() {
    const button = doc.getElementById('openBtn');
    if (button) {
      button.click();
      return;
    }
    const input = doc.getElementById('fileInput');
    if (input) input.click();
  }

  function openProjectSheet() {
    const pro = root.DSPRO;
    if (pro && typeof pro.openProjectDialog === 'function') {
      pro.openProjectDialog();
      return;
    }
    openFile();
  }

  /* «Создать»: пустой проект по правилам pro.js (там же подтверждение
   * несохранённых правок). Без pro.js — clearWorkspace из app.js. */
  function createProject() {
    const pro = root.DSPRO;
    if (pro && typeof pro.newProject === 'function') {
      if (pro.newProject() === false) return;
      hide(false);
      return;
    }
    const APP = app();
    if (APP && typeof APP.clearWorkspace === 'function') {
      APP.clearWorkspace();
      hide(false);
      return;
    }
    openFile();
  }

  function openRecent(id) {
    const safe = String(id == null ? '' : id).replace(/["\\]/g, '');
    hide(false);
    const host = doc.getElementById('recentProjects');
    const button = host && safe ? host.querySelector('[data-recent-open="' + safe + '"]') : null;
    if (button) {
      // pro.js слушает клики на #recentProjects и открывает проект из IndexedDB:
      // своего доступа к записи у стартового экрана нет, и дублировать загрузку
      // проекта здесь было бы второй правдой.
      button.click();
      return true;
    }
    const pro = root.DSPRO;
    if (pro && typeof pro.openProjectDialog === 'function') {
      pro.openProjectDialog();
      return true;
    }
    const S = studio();
    if (S) S.toast('Недавние проекты недоступны', 'err');
    return false;
  }

  /* Открытие демо: canvas из чистого генератора → источник → шаги пайплайна. */
  function openDemo(demo) {
    const S = studio();
    const APP = app();
    if (!S || !APP || !demo) return;
    const canvas = doc.createElement('canvas');
    try {
      S.imageToCanvas(demoImage(demo.id, DEMO_WIDTH, DEMO_HEIGHT), canvas);
    } catch (error) {
      S.toast('Демо не нарисовалось: ' + (error && error.message ? error.message : error), 'err');
      return;
    }
    // Демо-пример приложения — не документ пользователя: его стек (пресет VHS)
    // не должен требовать подтверждения «сбросить текущий стек». Настоящий
    // документ не трогаем — setSource сам спросит разрешение.
    if (!hasRealDoc()) {
      const state = APP.state;
      state.pipeline = [];
      state.selected = null;
      state.expandedStep = null;
      state.masks = [];
      state.selectedMasks = [];
      state.activeMaskId = null;
      state.global.enabled = false;
      state.global.mask = null;
    }
    hide(false);
    canvasBytes(canvas).then((bytes) => {
      if (APP.setSource(canvas, demo.title + '.png', bytes, { mime: 'image/png' }) === false) {
        S.toast('Демо не открыто: сброс текущего стека отменён', 'err');
        return;
      }
      const applied = S.applySteps(demo.steps, {
        mode: 'replace',
        label: demo.title,
        confirm: false
      });
      S.toast(applied ? 'Демо: ' + demo.title : 'Демо открыто, эффекты не применились');
      if (root.console && root.console.info) {
        root.console.info('[Dither Studio] демо:', demo.id, demo.steps.map((step) => step.effect));
      }
    });
  }

  /* ------------------------------------------------------------------ разметка */

  function tileSvg() {
    const svg = doc.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('class', 'ss-tile');
    svg.setAttribute('width', '46');
    svg.setAttribute('height', '46');
    svg.setAttribute('viewBox', '0 0 64 64');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
    const use = doc.createElementNS(SVG_NS, 'use');
    use.setAttribute('href', TILE_SYMBOL);
    svg.appendChild(use);
    return svg;
  }

  function build() {
    const S = studio();
    const el = S.el;
    const scroller = el('div', { class: 'ss-scroll' });
    const screen = el('div', {
      id: 'startScreen',
      class: 'ss',
      role: 'dialog',
      'aria-labelledby': 'ssTitle',
      'aria-modal': 'false',
      tabindex: '-1',
      hidden: true
    }, [scroller]);

    /* --- шапка --- */
    const brandText = el('div', {}, [
      el('h1', { class: 'ss-title', id: 'ssTitle' }, [
        el('span', { text: 'Dither Studio' }),
        el('span', { class: 'ss-badge', text: VERSION_LABEL })
      ]),
      el('p', {
        class: 'ss-sub',
        text: translateText(SUBTITLE)
      })
    ]);
    const header = el('header', { class: 'ss-head' }, [
      el('div', { class: 'ss-brand' }, [tileSvg(), brandText]),
      el('div', { class: 'ss-acts' }, [
        el('button', {
          class: 'btn accent', type: 'button', id: 'ssCreateBtn', text: 'Создать',
          title: 'Пустой проект', onclick: createProject
        }),
        el('button', {
          class: 'btn secondary', type: 'button', id: 'ssOpenBtn', text: 'Открыть',
          title: 'Выбрать изображение', onclick: openFile
        }),
        el('button', {
          class: 'btn ghost', type: 'button', id: 'ssProjectBtn', text: 'Проекты',
          title: 'Проекты .dstudio, недавние и сохранение', onclick: openProjectSheet
        }),
        el('button', {
          class: 'btn ghost', type: 'button', id: 'ssEditorBtn', text: 'В редактор',
          title: 'Вернуться к холсту (Esc)', onclick: () => hide(true)
        })
      ])
    ]);

    /* --- подсказки --- */
    const onboard = buildOnboarding(el);

    /* --- недавние --- */
    const recentSection = el('section', { class: 'ss-section', hidden: true });
    const recentList = el('div', { class: 'ss-recent' });
    let recentRows = [];
    const continueBtn = el('button', {
      class: 'btn secondary', type: 'button', text: 'Продолжить последний', hidden: true,
      onclick: () => {
        const first = recentRows[0];
        if (first) openRecent(first.id);
      }
    });
    recentSection.appendChild(el('div', { class: 'ss-section-head' }, [
      el('h2', { class: 'ss-h2', text: 'Недавние проекты' }),
      continueBtn
    ]));
    recentSection.appendChild(recentList);

    /* --- модули 2.6 --- */
    const exploreSection = el('section', { class: 'ss-section', hidden: true });
    const exploreList = el('div', { class: 'ss-explore' });
    exploreSection.appendChild(el('div', { class: 'ss-section-head' }, [
      el('h2', { class: 'ss-h2', text: 'Обзор' }),
      el('p', { class: 'ss-note', text: 'Модули 2.6: показываются только подключённые' })
    ]));
    exploreSection.appendChild(exploreList);

    /* --- демо --- */
    const demoSection = el('section', { class: 'ss-section' });
    const demoGrid = el('div', { class: 'ss-demos' });
    demoSection.appendChild(el('div', { class: 'ss-section-head' }, [
      el('h2', { class: 'ss-h2', text: 'Демо: шесть демопроектов' }),
      el('p', { class: 'ss-note', text: 'Клик открывает кадр и сразу применяет стек — отменить можно кнопкой «Вернуть»' })
    ]));
    demoSection.appendChild(demoGrid);
    DEMOS.forEach((demo) => demoGrid.appendChild(demoCard(el, demo)));

    const hintsBtn = el('button', {
      class: 'btn ghost',
      type: 'button',
      id: 'ssHintsBtn',
      text: 'Показать подсказки',
      title: 'Вернуться к подсказкам',
      onclick: () => onboard.reopen()
    });
    const footer = el('footer', { class: 'ss-foot' }, [
      el('span', { text: 'Esc или «В редактор» — вернуться к холсту. Демо не сохраняются: «Проект» → «Сохранить», если нужен файл .dstudio.' }),
      hintsBtn
    ]);

    [header, onboard.panel, recentSection, exploreSection, demoSection, footer].forEach((node) => scroller.appendChild(node));
    doc.body.appendChild(screen);

    return {
      root: screen,
      onboard: onboard,
      recentSection: recentSection,
      recentList: recentList,
      continueBtn: continueBtn,
      exploreSection: exploreSection,
      exploreList: exploreList,
      loadRecent: () => paintRecent(recentList, recentSection, continueBtn, (rows) => {
        recentRows = rows;
      })
    };
  }

  function demoCard(el, demo) {
    const canvas = doc.createElement('canvas');
    canvas.width = THUMB_WIDTH;
    canvas.height = THUMB_HEIGHT;
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', uiLanguage() === 'en'
      ? 'Demo thumbnail “' + translateText(demo.title) + '”'
      : 'Миниатюра демо «' + demo.title + '»');
    try {
      studio().imageToCanvas(demoImage(demo.id, THUMB_WIDTH, THUMB_HEIGHT), canvas);
    } catch (error) {
      if (root.console) root.console.warn('[Dither Studio] демо не нарисовалось:', demo.id, error);
    }
    const effects = root.DSA && root.DSA.effects ? root.DSA.effects : {};
    const meta = demo.steps.map((step) => {
      const definition = effects[step.effect];
      return translateText(definition && definition.name ? definition.name : step.effect);
    }).join(' → ');
    const palette = el('span', { class: 'ss-demo-pal', 'aria-hidden': 'true' });
    demo.palette.forEach((hex) => palette.appendChild(el('span', { class: 'ss-swatch', style: { background: hex } })));
    return el('button', {
      class: 'ss-demo',
      type: 'button',
      dataset: { demo: demo.id },
      'aria-label': translateText(demo.title) + '. ' + translateText(demo.description) + ' ' + translateText('Открыть демо-проект.'),
      onclick: () => openDemo(demo)
    }, [
      el('span', { class: 'ss-demo-media' }, [canvas]),
      el('span', { class: 'ss-demo-body' }, [
        el('span', { class: 'ss-demo-title', text: demo.title }),
        el('span', { class: 'ss-demo-text', text: demo.description }),
        palette,
        el('span', { class: 'ss-demo-meta', text: meta })
      ])
    ]);
  }

  function buildOnboarding(el) {
    let index = 0;
    const stepLabel = el('span', { class: 'ss-step', text: '' });
    const title = el('h2', { class: 'ss-onboard-title', id: 'ssOnboardTitle', text: '' });
    const text = el('p', { class: 'ss-onboard-text', text: '' });
    const dots = el('ol', { class: 'ss-dots', 'aria-hidden': 'true' });
    ONBOARDING.forEach(() => dots.appendChild(el('li', {})));
    const nextBtn = el('button', { class: 'btn accent', type: 'button', text: 'Далее', onclick: () => advance() });
    const skipBtn = el('button', { class: 'btn ghost', type: 'button', text: 'Пропустить', onclick: () => finish() });
    const panel = el('section', {
      class: 'ss-onboard',
      id: 'ssOnboard',
      'aria-labelledby': 'ssOnboardTitle',
      hidden: true
    }, [
      stepLabel,
      title,
      text,
      el('div', { class: 'ss-onboard-acts' }, [nextBtn, skipBtn, dots])
    ]);

    function render() {
      const step = ONBOARDING[index];
      stepLabel.textContent = 'Шаг ' + (index + 1) + ' из ' + ONBOARDING.length;
      title.textContent = step.title;
      text.textContent = step.text;
      nextBtn.textContent = index === ONBOARDING.length - 1 ? 'Понятно' : 'Далее';
      Array.prototype.forEach.call(dots.children, (node, position) => {
        node.classList.toggle('is-on', position <= index);
      });
    }

    function advance() {
      if (index < ONBOARDING.length - 1) {
        index += 1;
        render();
        return;
      }
      finish();
    }

    function finish() {
      markOnboardingDone();
      panel.hidden = true;
      const S = studio();
      if (S) S.toast('Подсказки закрыты — открыть снова можно кнопкой «Показать подсказки»');
    }

    render();

    return {
      panel: panel,
      refresh() {
        index = 0;
        render();
        panel.hidden = onboardingDone();
      },
      /* Повторный показ подсказок: состояние «пройдено» не сбрасываем — иначе
       * экран снова здоровался бы при каждой загрузке. */
      reopen() {
        index = 0;
        render();
        panel.hidden = false;
        if (panel.scrollIntoView) {
          try {
            panel.scrollIntoView({ block: 'nearest' });
          } catch (error) {
            /* плавная прокрутка недоступна — панель и так на экране */
          }
        }
      }
    };
  }

  /* -------------------------------------------------------- секция «недавние» */

  function loadRecentRows() {
    const store = root.DSSTORE;
    if (!store || typeof store.listProjects !== 'function') return Promise.resolve(null);
    let pending;
    try {
      pending = store.listProjects(3);
    } catch (error) {
      return Promise.resolve(null);
    }
    return Promise.resolve(pending).then((rows) => (Array.isArray(rows) ? rows : [])).catch(() => null);
  }

  function paintRecent(list, section, continueBtn, onRows) {
    // Хранилище приложения — IndexedDB (DSSTORE, база ditherstudio-web). Ключей
    // localStorage с недавними проектами нет, поэтому fallback не выдумываем:
    // нет DSSTORE — секции нет.
    return loadRecentRows().then((raw) => {
      if (!view || view.recentList !== list) return;
      if (raw === null) {
        section.hidden = true;
        if (onRows) onRows([]);
        return;
      }
      section.hidden = false;
      releaseRecentUrls();
      list.textContent = '';
      const rows = recentProjects(raw, Date.now(), uiLanguage());
      if (onRows) onRows(rows);
      continueBtn.hidden = rows.length < 1;
      if (!rows.length) {
        list.appendChild(elParagraph('Пока нет сохранённых проектов. Демо ниже открываются без сохранения — «Проект» → «Сохранить проект» добавит файл сюда.'));
        return;
      }
      rows.forEach((row, index) => {
        const source = raw[index] || {};
        const thumb = studio().el('span', { class: 'ss-recent-thumb' });
        if (source.thumbnail) {
          try {
            const url = root.URL.createObjectURL(new Blob([source.thumbnail], { type: 'image/png' }));
            recentUrls.push(url);
            thumb.style.backgroundImage = 'url("' + url + '")';
          } catch (error) {
            /* миниатюры нет — останется плашка */
          }
        }
        list.appendChild(studio().el('button', {
          class: 'ss-recent-item',
          type: 'button',
          'aria-label': uiLanguage() === 'en'
            ? 'Open project “' + row.name + '”, ' + translateText(row.meta)
            : 'Открыть проект «' + row.name + '», ' + row.meta,
          onclick: () => openRecent(row.id)
        }, [
          thumb,
          studio().el('span', { class: 'ss-recent-text' }, [
            studio().el('span', { class: 'ss-recent-name', text: row.name }),
            studio().el('span', { class: 'ss-recent-meta', text: row.meta })
          ])
        ]));
      });
    });
  }

  function elParagraph(text) {
    return studio().el('p', { class: 'ss-empty', text: text });
  }

  /* ---------------------------------------------------------- секция «Explore» */

  function moduleReady(id) {
    const S = studio();
    if (!S || typeof S.listModules !== 'function') return false;
    return S.listModules().some((module) => module && module.id === id);
  }

  function exploreCards() {
    const S = studio();
    const cards = [];
    if (root.DSA_LOOKLAB && typeof root.DSA_LOOKLAB.open === 'function') {
      cards.push({
        id: 'look-lab',
        icon: '✦',
        title: 'Look Lab',
        description: 'Девять вариантов кадра, Lock, Remix и контактный лист.',
        run: () => root.DSA_LOOKLAB.open()
      });
    }
    /* Palette Lab 2.6 — модуль palette-lab.js (DSA_PALETTE_LAB). Старый
     * Palette Studio 2.5 (DSA_PALETTE_STUDIO) остаётся запасным вариантом:
     * карточка обещала «Smart Palette Lab», а открывала другой модуль. */
    const paletteLab = root.DSA_PALETTE_LAB;
    if (paletteLab && typeof paletteLab.open === 'function') {
      cards.push({
        id: 'palette-lab',
        icon: '◐',
        title: 'Smart Palette Lab',
        description: 'Палитры, гармонии и порядок цветов под кадр.',
        run: () => paletteLab.open()
      });
    } else if (root.DSA_PALETTE_STUDIO && typeof root.DSA_PALETTE_STUDIO.open === 'function') {
      cards.push({
        id: 'palette-lab',
        icon: '◐',
        title: 'Smart Palette Lab',
        description: 'Палитры, гармонии и порядок цветов под кадр.',
        run: () => root.DSA_PALETTE_STUDIO.open()
      });
    }
    if (root.DSA_MASK_BRUSH && typeof root.DSA_MASK_BRUSH.open === 'function') {
      cards.push({
        id: 'mask-studio',
        icon: '✎',
        title: 'Brush Mask Studio',
        description: 'Кисть, контуры и заливка прямо на холсте.',
        run: () => root.DSA_MASK_BRUSH.open()
      });
    }
    if (moduleReady('command-palette')) {
      cards.push({
        id: 'command-palette',
        icon: '⌘',
        title: 'Command Palette',
        description: 'Ctrl+K — любое действие по имени, без поиска по меню.',
        run: () => S.openModule('command-palette')
      });
    } else if (root.DSA_CMD && typeof root.DSA_CMD.open === 'function') {
      cards.push({
        id: 'command-palette',
        icon: '⌘',
        title: 'Command Palette',
        description: 'Ctrl+K — любое действие по имени, без поиска по меню.',
        run: () => root.DSA_CMD.open()
      });
    }
    if (root.DSA_SNAPSHOTS && typeof root.DSA_SNAPSHOTS.open === 'function') {
      cards.push({
        id: 'snapshots',
        icon: '◫',
        title: 'Снимки',
        description: 'Снимки стека: сохранить, сравнить и вернуть состояние.',
        run: () => root.DSA_SNAPSHOTS.open()
      });
    }
    if (root.DSA_SHOWCASE && typeof root.DSA_SHOWCASE.open === 'function') {
      cards.push({
        id: 'showcase',
        icon: '◨',
        title: 'Showcase',
        description: 'Готовые раскладки для показа работы.',
        run: () => root.DSA_SHOWCASE.open()
      });
    }
    return cards;
  }

  function paintExplore(section, list) {
    const S = studio();
    const el = S.el;
    list.textContent = '';
    const cards = exploreCards();
    section.hidden = !cards.length;
    cards.forEach((card) => {
      list.appendChild(el('button', {
        class: 'ss-explore-card',
        type: 'button',
        'aria-label': translateText(card.title) + ': ' + translateText(card.description),
        onclick: () => {
          hide(false);
          card.run();
        }
      }, [
        el('span', { class: 'ss-explore-icon', 'aria-hidden': 'true', text: card.icon }),
        el('span', { class: 'ss-explore-text' }, [
          el('span', { class: 'ss-explore-title', text: card.title }),
          el('span', { class: 'ss-explore-desc', text: card.description })
        ])
      ]));
    });
  }

  /* ------------------------------------------------------- показ и скрытие */

  function focusScreen() {
    if (!view) return;
    try {
      view.root.focus({ preventScroll: true });
    } catch (error) {
      view.root.focus();
    }
  }

  function onKeydown(event) {
    if (!visible) return;
    const key = event.key;
    if (key !== 'Escape' && key !== 'Esc') return;
    // Открытый диалог закрывает Esc сам: стартовый экран под ним не трогаем.
    if (doc.querySelector('dialog[open]')) return;
    event.preventDefault();
    event.stopPropagation();
    hide(true);
  }

  /* Отпечаток открытого документа: имя, размер и байты источника. По нему
   * видно, что под стартовым экраном открыли другой файл, а не то, что
   * документ был открыт ещё до показа экрана. */
  function docToken() {
    const APP = app();
    if (!APP || !APP.state) return '';
    const s = APP.state;
    return [
      s.sourceName || '',
      s.sourceWidth || 0,
      s.sourceHeight || 0,
      s.sourceBytes ? s.sourceBytes.length : 0
    ].join('|');
  }

  function startWatch() {
    stopWatch();
    watchDoc = docToken();
    watchTimer = root.setInterval(() => {
      if (!visible) {
        stopWatch();
        return;
      }
      // Экран открыт поверх готового документа — он не должен закрываться сам;
      // прячем только когда под ним появился другой документ или диалог.
      // Command Palette — исключение: она открывается поверх старта и после Esc
      // возвращает пользователя на стартовый экран, а не в редактор.
      if (docToken() !== watchDoc) {
        hide(false);
        return;
      }
      const open = doc.querySelector('dialog[open]');
      if (open && open.dataset.s26workspace !== 'command-palette') hide(false);
    }, 700);
  }

  function stopWatch() {
    if (watchTimer) {
      root.clearInterval(watchTimer);
      watchTimer = 0;
    }
  }

  function show(options) {
    const opts = options || {};
    if (!studio()) return null;
    if (!view) view = build();
    dismissed = false;
    visible = true;
    view.root.hidden = false;
    view.onboard.refresh();
    paintExplore(view.exploreSection, view.exploreList);
    view.loadRecent();
    startWatch();
    doc.addEventListener('keydown', onKeydown, true);
    focusScreen();
    if (opts.announce) {
      const S = studio();
      if (S && S.announce) S.announce('Стартовый экран: демо, недавние проекты и подсказки');
    }
    return view.root;
  }

  function hide(byUser) {
    if (!visible) return;
    visible = false;
    dismissed = byUser !== false;
    if (view) {
      if (view.root.contains(doc.activeElement) && doc.activeElement && doc.activeElement.blur) doc.activeElement.blur();
      view.root.hidden = true;
      releaseRecentUrls();
    }
    stopWatch();
    doc.removeEventListener('keydown', onKeydown, true);
  }

  function bootCheck() {
    if (!doc || visible || dismissed) return;
    if (hasRealDoc()) return;
    const open = doc.querySelector('dialog[open]');
    if (open) {
      // Recovery или другой диалог уже открыт: ждём его закрытия, чтобы не
      // накрыть вопрос о восстановлении проекта стартовым экраном.
      open.addEventListener('close', () => setTimeout(bootCheck, 240), { once: true });
      return;
    }
    show();
  }

  function registerModule() {
    const S = studio();
    if (!S || typeof S.registerModule !== 'function') return;
    try {
      S.registerModule({
        id: 'start-screen',
        title: 'Стартовый экран',
        description: 'Недавние проекты, демо и быстрый вход',
        icon: '⌂',
        order: 1,
        open: () => show({ announce: true })
      });
    } catch (error) {
      if (root.console) root.console.warn('[Dither Studio] стартовый экран не зарегистрирован:', error);
    }
  }

  function boot() {
    const S = studio();
    if (!doc || !S) return;
    if (typeof S.css === 'function') S.css('start-screen', CSS_TEXT);
    registerTranslations();
    registerModule();
    // Экран появляется поверх приложения: app.js в boot() всегда открывает
    // демо-пример, поэтому «пустого документа» в браузере не бывает. Даём
    // подняться recovery-диалогу (DSPRO.init → checkRecovery асинхронный) и
    // пробуем несколько раз.
    setTimeout(bootCheck, 260);
    setTimeout(bootCheck, 1500);
    setTimeout(bootCheck, 3200);
    doc.addEventListener('close', () => setTimeout(bootCheck, 240), true);
  }

  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', boot, { once: true });
  else boot();
})(typeof self !== 'undefined' ? self : this);
