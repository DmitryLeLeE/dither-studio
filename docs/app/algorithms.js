/*
 * Dither Studio Web — real image-processing algorithms for the browser.
 * This file has no DOM dependencies: the page reads effect metadata from it,
 * and the Web Worker imports it to render previews and full-resolution files.
 */
(function (root) {
  'use strict';

  const PALETTES = {
    '1bit': ['#000000', '#FFFFFF'],
    gameboy: ['#0F380F', '#306230', '#8BAC0F', '#9BBC0F'],
    c64: ['#000000', '#FFFFFF', '#883932', '#67B6BD', '#8B3F96', '#55A049', '#40318D', '#BFCE72', '#8B5429', '#574200', '#B86962', '#505050', '#787878', '#94E089', '#7869C4', '#9F9F9F'],
    cga: ['#000000', '#0000AA', '#00AA00', '#00AAAA', '#AA0000', '#AA00AA', '#AA5500', '#AAAAAA', '#555555', '#5555FF', '#55FF55', '#55FFFF', '#FF5555', '#FF55FF', '#FFFF55', '#FFFFFF'],
    pico8: ['#000000', '#1D2B53', '#7E2553', '#008751', '#AB5236', '#5F574F', '#C2C3C7', '#FFF1E8', '#FF004D', '#FFA300', '#FFEC27', '#00E436', '#29ADFF', '#83769C', '#FF77A8', '#FFCCAA'],
    zx: ['#000000', '#0000D7', '#D70000', '#D700D7', '#00D700', '#00D7D7', '#D7D700', '#D7D7D7', '#0000FF', '#FF0000', '#FF00FF', '#00FF00', '#00FFFF', '#FFFF00', '#FFFFFF'],
    nes: ['#7C7C7C', '#0000FC', '#0000BC', '#4428BC', '#940084', '#A80020', '#A81000', '#881400', '#503000', '#007800', '#006800', '#005800', '#004058', '#000000', '#BCBCBC', '#0078F8', '#0058F8', '#6844FC', '#D800CC', '#E40058', '#F83800', '#E45C10', '#AC7C00', '#00B800', '#00A800', '#00A844', '#008888', '#F8F8F8', '#3CBCFC', '#6888FC', '#9878F8', '#F878F8', '#F85898', '#F87858', '#FCA044', '#F8B800', '#B8F818', '#58D854', '#58F898', '#00E8D8', '#787878', '#FCFCFC', '#A4E4FC', '#B8B8F8', '#D8B8F8', '#F8B8F8', '#F8A4C0', '#F0D0B0', '#FCE0A8', '#F8D878', '#D8F878', '#B8F8B8', '#B8F8D8', '#00FCFC', '#F8D8F8'],
    teletext: ['#000000', '#FF0000', '#00FF00', '#FFFF00', '#0000FF', '#FF00FF', '#00FFFF', '#FFFFFF'],
    amber: ['#120A00', '#4A2C00', '#B36B00', '#FFB000'],
    green: ['#001200', '#004400', '#00A000', '#33FF33'],
    gray4: ['#000000', '#555555', '#AAAAAA', '#FFFFFF'],
    gray8: ['#000000', '#242424', '#494949', '#6D6D6D', '#929292', '#B6B6B6', '#DBDBDB', '#FFFFFF'],
    gray16: ['#000000', '#111111', '#222222', '#333333', '#444444', '#555555', '#666666', '#777777', '#888888', '#999999', '#AAAAAA', '#BBBBBB', '#CCCCCC', '#DDDDDD', '#EEEEEE', '#FFFFFF'],
    // --- 2.5: Retro Consoles -------------------------------------------------
    dmg_pocket: ['#081820', '#346856', '#88C070', '#E0F8D0'],
    virtual_boy: ['#000000', '#550000', '#AA0000', '#FF0000'],
    msx: ['#000000', '#3EB849', '#74D07D', '#5955E0', '#B95E51', '#65DBEF', '#DB6559', '#FFFFFF'],
    apple2: ['#000000', '#DD22DD', '#22DD22', '#FFFFFF', '#FF8800', '#2288FF'],
    // --- 2.5: Arcade & Neon ---------------------------------------------------
    arcade_neon: ['#0B0A1B', '#2B1B49', '#FF2E88', '#00E5FF', '#FFE95C', '#7CFFB2', '#FFFFFF'],
    synthwave: ['#120B2E', '#2B1055', '#7209B7', '#B5179E', '#F72585', '#4CC9F0', '#FEE440'],
    // --- 2.5: Film & Riso -----------------------------------------------------
    vintage_film: ['#1A1410', '#3B2C21', '#6E5540', '#A98B63', '#D8C29A', '#F2E5C9'],
    riso_fluo: ['#0E0E10', '#FF48B0', '#0078BF', '#FFE800', '#00A95C', '#F6F2E8'],
    riso_muted: ['#141214', '#3E5089', '#C64A6E', '#E2B24A', '#B8C4B0', '#F4EFE6'],
    // --- 2.5: Monochrome ------------------------------------------------------
    mono_warm: ['#120E0A', '#3A2E24', '#6F5C48', '#A89478', '#D6C6A8', '#F7EEDC'],
    mono_cool: ['#0A0F14', '#22303C', '#445A6E', '#7A94A8', '#B9C9D6', '#F0F5F8'],
    // --- 2.5: Earth -----------------------------------------------------------
    earth: ['#2A1E14', '#5A3B26', '#8A6B41', '#B39B6B', '#D9C9A3', '#8FA37A', '#4F6B4A', '#EFE6D2'],
    // --- 2.5: Experimental ----------------------------------------------------
    muted_pastel: ['#2B2A2E', '#6B6570', '#A88E8E', '#CBB9A8', '#D9D4C7', '#EDE8DE'],
    magma: ['#05030B', '#2B0F3A', '#6A1B6D', '#B12A62', '#E85D3D', '#F7C548', '#FDF6D8'],
    acid: ['#0A0F00', '#1F3B00', '#4E7A00', '#A8D400', '#D9FF00', '#F2FFB0']
  };

  const PALETTE_LABELS = {
    '1bit': '1-Bit',
    gameboy: 'Game Boy DMG',
    c64: 'Commodore 64',
    cga: 'IBM CGA',
    pico8: 'PICO-8',
    zx: 'ZX Spectrum',
    nes: 'NES',
    teletext: 'Teletext',
    amber: 'Amber CRT',
    green: 'Green CRT',
    gray4: 'Gray 4',
    gray8: 'Gray 8',
    gray16: 'Gray 16',
    // --- 2.5: Retro Consoles -------------------------------------------------
    dmg_pocket: 'Game Boy Pocket',
    virtual_boy: 'Virtual Boy',
    msx: 'MSX',
    apple2: 'Apple II',
    // --- 2.5: Arcade & Neon ---------------------------------------------------
    arcade_neon: 'Arcade Neon',
    synthwave: 'Synthwave',
    // --- 2.5: Film & Riso -----------------------------------------------------
    vintage_film: 'Vintage Film',
    riso_fluo: 'Riso Fluorescent',
    riso_muted: 'Riso Muted',
    // --- 2.5: Monochrome ------------------------------------------------------
    mono_warm: 'Моно тёплая',
    mono_cool: 'Моно холодная',
    // --- 2.5: Earth -----------------------------------------------------------
    earth: 'Земля и природа',
    // --- 2.5: Experimental ----------------------------------------------------
    muted_pastel: 'Приглушённая пастель',
    magma: 'Магма',
    acid: 'Кислота'
  };

  const PALETTE_OPTIONS = Object.keys(PALETTES).map((key) => [key, PALETTE_LABELS[key]]);
  const hexToRgb = (hex) => {
    const value = String(hex || '#000000').replace('#', '');
    return [
      parseInt(value.slice(0, 2), 16) || 0,
      parseInt(value.slice(2, 4), 16) || 0,
      parseInt(value.slice(4, 6), 16) || 0
    ];
  };
  const rgbToHex = (r, g, b) => (
    '#' + [r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('').toUpperCase()
  );
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const clamp255 = (v) => Math.max(0, Math.min(255, v));
  const luma = (r, g, b) => (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  const mix = (a, b, t) => a + (b - a) * t;

  const paletteCache = {};
  function palette(key) {
    if (!paletteCache[key]) {
      paletteCache[key] = (PALETTES[key] || PALETTES['1bit']).map(hexToRgb);
    }
    return paletteCache[key];
  }

  function parseHexList(text) {
    const tokens = String(text || '').replace(/;/g, ',').replace(/\n/g, ',').split(',').filter((token) => token.trim());
    const colors = tokens.map((token) => hexToRgb(token.trim())).filter((color) => Array.isArray(color));
    return colors.length ? colors : [hexToRgb('#000000'), hexToRgb('#FFFFFF')];
  }

  function medianCut(pixels, count) {
    if (!pixels.length) return [hexToRgb('#000000'), hexToRgb('#FFFFFF')];
    let boxes = [{ colors: pixels }];
    while (boxes.length < Math.max(2, count)) {
      let index = -1;
      let range = -1;
      let channel = 0;
      boxes.forEach((box, boxIndex) => {
        if (box.colors.length < 2) return;
        for (let c = 0; c < 3; c += 1) {
          let min = 255;
          let max = 0;
          for (let i = 0; i < box.colors.length; i += 1) {
            const value = box.colors[i][c];
            if (value < min) min = value;
            if (value > max) max = value;
          }
          if (max - min > range) {
            range = max - min;
            index = boxIndex;
            channel = c;
          }
        }
      });
      if (index < 0 || range <= 0) break;
      const box = boxes[index];
      box.colors.sort((a, b) => a[channel] - b[channel]);
      const middle = Math.floor(box.colors.length / 2);
      boxes.splice(index, 1, { colors: box.colors.slice(0, middle) }, { colors: box.colors.slice(middle) });
    }
    return boxes.map((box) => {
      let r = 0;
      let g = 0;
      let b = 0;
      box.colors.forEach((color) => {
        r += color[0];
        g += color[1];
        b += color[2];
      });
      const size = Math.max(1, box.colors.length);
      return [Math.round(r / size), Math.round(g / size), Math.round(b / size)];
    });
  }

  function adaptivePalette(img, count) {
    const total = img.width * img.height;
    const stride = Math.max(1, Math.floor(total / 20000));
    const pixels = [];
    for (let index = 0; index < total; index += stride) {
      const i = index * 4;
      pixels.push([img.data[i], img.data[i + 1], img.data[i + 2]]);
    }
    return medianCut(pixels, clamp(Math.round(count) || 16, 2, 256));
  }

  function paletteFor(params, img) {
    const key = params.palette || '1bit';
    if (key === 'custom') return parseHexList(params.custom_palette);
    if (key === 'adaptive') return adaptivePalette(img, params.colors);
    return palette(key);
  }

  function srgbToLinear(value) {
    const v = value / 255;
    return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  }

  function rgbToOklab(r, g, b) {
    const lr = srgbToLinear(r);
    const lg = srgbToLinear(g);
    const lb = srgbToLinear(b);
    const l = 0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb;
    const m = 0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb;
    const s = 0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb;
    const l_ = Math.cbrt(l);
    const m_ = Math.cbrt(m);
    const s_ = Math.cbrt(s);
    return [
      0.2104542553 * l_ + 0.793617785 * m_ - 0.0040720468 * s_,
      1.9779984951 * l_ - 2.428592205 * m_ + 0.4505937099 * s_,
      0.0259040371 * l_ + 0.7827717662 * m_ - 0.808675766 * s_
    ];
  }

  const paletteLabCache = new WeakMap();

  function nearest(r, g, b, pal, space) {
    let best = 0;
    let bestDistance = Infinity;
    if (space === 'oklab') {
      let labs = paletteLabCache.get(pal);
      if (!labs) {
        labs = pal.map((color) => rgbToOklab(color[0], color[1], color[2]));
        paletteLabCache.set(pal, labs);
      }
      const lab = rgbToOklab(r, g, b);
      for (let i = 0; i < labs.length; i += 1) {
        const dl = lab[0] - labs[i][0];
        const da = lab[1] - labs[i][1];
        const db = lab[2] - labs[i][2];
        const distance = dl * dl + da * da + db * db;
        if (distance < bestDistance) {
          bestDistance = distance;
          best = i;
        }
      }
      return best;
    }
    for (let i = 0; i < pal.length; i += 1) {
      const dr = r - pal[i][0];
      const dg = g - pal[i][1];
      const db = b - pal[i][2];
      const distance = dr * dr + dg * dg + db * db;
      if (distance < bestDistance) {
        bestDistance = distance;
        best = i;
      }
    }
    return best;
  }

  function clone(img) {
    return {
      width: img.width,
      height: img.height,
      data: new Uint8ClampedArray(img.data)
    };
  }

  function transpose(img) {
    const width = img.height;
    const height = img.width;
    const data = new Uint8ClampedArray(width * height * 4);
    for (let y = 0; y < img.height; y += 1) {
      for (let x = 0; x < img.width; x += 1) {
        const src = (y * img.width + x) * 4;
        const dst = (x * width + y) * 4;
        data[dst] = img.data[src];
        data[dst + 1] = img.data[src + 1];
        data[dst + 2] = img.data[src + 2];
        data[dst + 3] = img.data[src + 3];
      }
    }
    return { width, height, data };
  }

  function blank(img) {
    return {
      width: img.width,
      height: img.height,
      data: new Uint8ClampedArray(img.width * img.height * 4)
    };
  }

  function fromFloat(work, width, height, alphaSource) {
    const out = new Uint8ClampedArray(width * height * 4);
    for (let i = 0; i < work.length; i += 1) out[i] = work[i];
    for (let i = 3; i < out.length; i += 4) out[i] = alphaSource ? alphaSource[i] : 255;
    return { width, height, data: out };
  }

  function toFloat(img) {
    const out = new Float32Array(img.data.length);
    for (let i = 0; i < img.data.length; i += 1) out[i] = img.data[i];
    for (let i = 3; i < out.length; i += 4) out[i] = 255;
    return out;
  }

  function makeRng(seed) {
    let value = (Number(seed) || 1) >>> 0;
    return function random() {
      value += 0x6D2B79F5;
      let t = value;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function scaled(value, ctx) {
    return Math.max(1, Number(value) * (ctx && ctx.scale ? ctx.scale : 1));
  }

  // Spatial parameters are described at a 1000 px reference, exactly like the
  // desktop build, so a preset keeps its dot size on preview and export.
  function sizeUnit(img) {
    return Math.max(1, Math.max(img.width, img.height)) / 1000;
  }

  function pxSize(value, img) {
    return Math.max(1, Math.round(Number(value) * sizeUnit(img)));
  }

  function blockDown(img, block) {
    const width = Math.max(1, Math.ceil(img.width / block));
    const height = Math.max(1, Math.ceil(img.height / block));
    const data = new Uint8ClampedArray(width * height * 4);
    for (let by = 0; by < height; by += 1) {
      for (let bx = 0; bx < width; bx += 1) {
        let r = 0;
        let g = 0;
        let b = 0;
        let a = 0;
        let count = 0;
        for (let y = by * block; y < Math.min(img.height, (by + 1) * block); y += 1) {
          for (let x = bx * block; x < Math.min(img.width, (bx + 1) * block); x += 1) {
            const i = (y * img.width + x) * 4;
            r += img.data[i];
            g += img.data[i + 1];
            b += img.data[i + 2];
            a += img.data[i + 3];
            count += 1;
          }
        }
        const out = (by * width + bx) * 4;
        data[out] = r / count;
        data[out + 1] = g / count;
        data[out + 2] = b / count;
        data[out + 3] = a / count;
      }
    }
    return { width, height, data };
  }

  function blockUp(low, block, width, height) {
    const data = new Uint8ClampedArray(width * height * 4);
    for (let y = 0; y < height; y += 1) {
      const sy = Math.min(low.height - 1, Math.floor(y / block));
      for (let x = 0; x < width; x += 1) {
        const sx = Math.min(low.width - 1, Math.floor(x / block));
        const src = (sy * low.width + sx) * 4;
        const out = (y * width + x) * 4;
        data[out] = low.data[src];
        data[out + 1] = low.data[src + 1];
        data[out + 2] = low.data[src + 2];
        data[out + 3] = low.data[src + 3];
      }
    }
    return { width, height, data };
  }

  const ED_KERNELS = {
    floyd_steinberg: { offsets: [[1, 0], [-1, 1], [0, 1], [1, 1]], weights: [7, 3, 5, 1], div: 16 },
    jarvis: { offsets: [[1, 0], [2, 0], [-2, 1], [-1, 1], [0, 1], [1, 1], [2, 1], [-2, 2], [-1, 2], [0, 2], [1, 2], [2, 2]], weights: [7, 5, 3, 5, 7, 5, 3, 1, 3, 5, 3, 1], div: 48 },
    stucki: { offsets: [[1, 0], [2, 0], [-2, 1], [-1, 1], [0, 1], [1, 1], [2, 1], [-2, 2], [-1, 2], [0, 2], [1, 2], [2, 2]], weights: [8, 4, 2, 4, 8, 4, 2, 1, 2, 4, 2, 1], div: 42 },
    burkes: { offsets: [[1, 0], [2, 0], [-2, 1], [-1, 1], [0, 1], [1, 1], [2, 1]], weights: [8, 4, 2, 4, 8, 4, 2], div: 32 },
    sierra3: { offsets: [[1, 0], [2, 0], [-2, 1], [-1, 1], [0, 1], [1, 1], [2, 1], [-1, 2], [0, 2], [1, 2]], weights: [5, 3, 2, 4, 5, 4, 2, 2, 3, 2], div: 32 },
    sierra2: { offsets: [[1, 0], [2, 0], [-2, 1], [-1, 1], [0, 1], [1, 1], [2, 1]], weights: [4, 3, 1, 2, 3, 2, 1], div: 16 },
    sierra_lite: { offsets: [[1, 0], [-1, 1], [0, 1]], weights: [2, 1, 1], div: 4 },
    atkinson: { offsets: [[1, 0], [2, 0], [-1, 1], [0, 1], [1, 1], [0, 2]], weights: [1, 1, 1, 1, 1, 1], div: 8 }
  };

  function errorDiffusion(img, params, ctx) {
    const block = pxSize(Number(params.pixel) || 1, img);
    if (block > 1) {
      const low = blockDown(img, block);
      const result = errorDiffusion(low, Object.assign({}, params, { pixel: 1 }), ctx);
      return blockUp(result, block, img.width, img.height);
    }
    const width = img.width;
    const height = img.height;
    const work = toFloat(img);
    const pal = paletteFor(params, img);
    const strength = clamp(Number(params.strength), 0, 1);
    const serpentine = Boolean(params.serpentine);
    const algorithm = params.algorithm;
    const start = performance.now();

    if (algorithm === 'riemersma') {
      const queue = 16;
      const weights = new Float32Array(queue);
      let total = 0;
      for (let i = 0; i < queue; i += 1) {
        weights[i] = Math.pow(2, queue - 1 - i);
        total += weights[i];
      }
      for (let i = 0; i < queue; i += 1) weights[i] /= total;
      const errors = new Float32Array(queue * 3);
      let head = 0;
      let side = 1;
      while (side < Math.max(width, height)) side *= 2;
      const steps = side * side;
      for (let step = 0; step < steps; step += 1) {
        let x = 0;
        let y = 0;
        let t = step;
        let s = 1;
        while (s < side) {
          const rx = 1 & Math.floor(t / 2);
          const ry = 1 & (t ^ rx);
          if (ry === 0) {
            if (rx === 1) {
              x = s - 1 - x;
              y = s - 1 - y;
            }
            const swap = x;
            x = y;
            y = swap;
          }
          x += s * rx;
          y += s * ry;
          t = Math.floor(t / 4);
          s *= 2;
        }
        if (x >= width || y >= height) continue;
        let er = 0;
        let eg = 0;
        let eb = 0;
        for (let k = 0; k < queue; k += 1) {
          let slot = head - 1 - k;
          if (slot < 0) slot += queue;
          er += errors[slot * 3] * weights[k];
          eg += errors[slot * 3 + 1] * weights[k];
          eb += errors[slot * 3 + 2] * weights[k];
        }
        const offset = (y * width + x) * 4;
        const r = clamp(work[offset] + er, 0, 255);
        const g = clamp(work[offset + 1] + eg, 0, 255);
        const b = clamp(work[offset + 2] + eb, 0, 255);
        const chosen = pal[nearest(r, g, b, pal, params.space)];
        work[offset] = chosen[0];
        work[offset + 1] = chosen[1];
        work[offset + 2] = chosen[2];
        errors[head * 3] = (r - chosen[0]) * strength;
        errors[head * 3 + 1] = (g - chosen[1]) * strength;
        errors[head * 3 + 2] = (b - chosen[2]) * strength;
        head += 1;
        if (head >= queue) head = 0;
      }
      const out = fromFloat(work, width, height, img.data);
      out.elapsed = performance.now() - start;
      return out;
    }

    const kernel = ED_KERNELS[algorithm] || ED_KERNELS.floyd_steinberg;
    const offsets = kernel.offsets;
    const weights = kernel.weights.map((v) => v / kernel.div);
    for (let y = 0; y < height; y += 1) {
      const right = !serpentine || (y & 1) === 0;
      const startX = right ? 0 : width - 1;
      const endX = right ? width : -1;
      const stepX = right ? 1 : -1;
      for (let x = startX; x !== endX; x += stepX) {
        const offset = (y * width + x) * 4;
        const r = clamp(work[offset], 0, 255);
        const g = clamp(work[offset + 1], 0, 255);
        const b = clamp(work[offset + 2], 0, 255);
        const chosen = pal[nearest(r, g, b, pal, params.space)];
        work[offset] = chosen[0];
        work[offset + 1] = chosen[1];
        work[offset + 2] = chosen[2];
        const er = (r - chosen[0]) * strength;
        const eg = (g - chosen[1]) * strength;
        const eb = (b - chosen[2]) * strength;
        for (let i = 0; i < offsets.length; i += 1) {
          const dx = right ? offsets[i][0] : -offsets[i][0];
          const nx = x + dx;
          const ny = y + offsets[i][1];
          if (nx >= 0 && nx < width && ny < height) {
            const neighbor = (ny * width + nx) * 4;
            work[neighbor] += er * weights[i];
            work[neighbor + 1] += eg * weights[i];
            work[neighbor + 2] += eb * weights[i];
          }
        }
      }
    }
    const out = fromFloat(work, width, height, img.data);
    out.elapsed = performance.now() - start;
    return out;
  }

  function bayer(size) {
    let matrix = [[0, 2], [3, 1]];
    while (matrix.length < size) {
      const next = [];
      const n = matrix.length;
      for (let y = 0; y < n; y += 1) {
        next[y] = [];
        for (let x = 0; x < n; x += 1) {
          next[y][x] = matrix[y][x] * 4;
          next[y][x + n] = matrix[y][x] * 4 + 2;
          next[y + n] = next[y + n] || [];
          next[y + n][x] = matrix[y][x] * 4 + 3;
          next[y + n][x + n] = matrix[y][x] * 4 + 1;
        }
      }
      matrix = next;
    }
    return matrix.map((row) => row.map((v) => (v + 0.5) / (size * size) - 0.5));
  }

  const BAYER_CACHE = {};
  function ordered(img, params) {
    const block = pxSize(Number(params.pixel) || 1, img);
    if (block > 1) {
      const low = blockDown(img, block);
      const result = ordered(low, Object.assign({}, params, { pixel: 1 }));
      return blockUp(result, block, img.width, img.height);
    }
    const width = img.width;
    const height = img.height;
    const out = new Uint8ClampedArray(width * height * 4);
    const pal = paletteFor(params, img);
    const strength = clamp(Number(params.strength), 0, 1);
    const size = [2, 4, 8, 16].includes(Number(params.matrix)) ? Number(params.matrix) : 8;
    const matrix = BAYER_CACHE[size] || (BAYER_CACHE[size] = bayer(size));
    const amp = strength / Math.max(1, pal.length - 1);
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const i = (y * width + x) * 4;
        const offset = matrix[y % size][x % size] * amp * 255;
        const chosen = pal[nearest(img.data[i] + offset, img.data[i + 1] + offset, img.data[i + 2] + offset, pal, params.space)];
        out[i] = chosen[0];
        out[i + 1] = chosen[1];
        out[i + 2] = chosen[2];
        out[i + 3] = img.data[i + 3];
      }
    }
    return { width, height, data: out };
  }

  function blueNoise(img, params, ctx) {
    const block = pxSize(Number(params.pixel) || 1, img);
    if (block > 1) {
      const low = blockDown(img, block);
      const result = blueNoise(low, Object.assign({}, params, { pixel: 1 }), ctx);
      return blockUp(result, block, img.width, img.height);
    }
    const width = img.width;
    const height = img.height;
    const out = new Uint8ClampedArray(width * height * 4);
    const pal = paletteFor(params, img);
    const strength = clamp(Number(params.strength), 0, 1);
    const amp = strength / Math.max(1, pal.length - 1);
    const noise = root.BLUE_NOISE;
    const side = noise ? 64 : 0;
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const i = (y * width + x) * 4;
        const n = noise ? noise[(y % side) * side + (x % side)] : ((x * 37 + y * 17) % 101) / 101;
        const offset = (n - 0.5) * amp * 255;
        const chosen = pal[nearest(img.data[i] + offset, img.data[i + 1] + offset, img.data[i + 2] + offset, pal, params.space)];
        out[i] = chosen[0];
        out[i + 1] = chosen[1];
        out[i + 2] = chosen[2];
        out[i + 3] = img.data[i + 3];
      }
    }
    return { width, height, data: out };
  }

  function threshold(img, params) {
    const width = img.width;
    const height = img.height;
    const out = new Uint8ClampedArray(width * height * 4);
    const ink = hexToRgb(params.ink);
    const paper = hexToRgb(params.paper);
    const level = clamp(Number(params.threshold), 0, 1);
    const soft = clamp(Number(params.softness), 0, 0.5);
    for (let i = 0; i < img.data.length; i += 4) {
      const value = luma(img.data[i], img.data[i + 1], img.data[i + 2]);
      let t = level;
      if (soft > 0) {
        const v = clamp((value - (level - soft)) / (2 * soft), 0, 1);
        t = v * v * (3 - 2 * v);
      } else {
        t = value > level ? 1 : 0;
      }
      out[i] = mix(ink[0], paper[0], t);
      out[i + 1] = mix(ink[1], paper[1], t);
      out[i + 2] = mix(ink[2], paper[2], t);
      out[i + 3] = img.data[i + 3];
    }
    return { width, height, data: out };
  }

  function shapeDist(fx, fy, shape) {
    if (shape === 'square') return Math.max(Math.abs(fx), Math.abs(fy));
    if (shape === 'diamond') return (Math.abs(fx) + Math.abs(fy)) * 0.70710678;
    if (shape === 'line') return Math.abs(fy);
    if (shape === 'triangle') {
      const py = fy + 0.12;
      return Math.max(Math.abs(fx) * 1.15 + py * 0.65, -py * 1.1) * 0.85;
    }
    return Math.hypot(fx, fy);
  }

  function shapeDesigner(img, params, ctx) {
    const width = img.width;
    const height = img.height;
    const out = new Uint8ClampedArray(width * height * 4);
    const scale = ctx && ctx.scale ? ctx.scale : 1;
    const cell = Math.max(2, Number(params.cell_size || 12) * scale);
    const angleRad = (Number(params.angle || 0) * Math.PI) / 180;
    const cosA = Math.cos(angleRad);
    const sinA = Math.sin(angleRad);
    const contrast = Number(params.contrast || 1);
    const density = Number(params.density || 1);
    const minS = Number(params.min_scale || 0.08);
    const maxS = Math.max(minS, Number(params.max_scale || 0.48));
    const jitter = Number(params.jitter || 0);
    const seed = Number(params.seed || 42);
    const mode = params.mode || 'tone_ranges';
    const fg = hexToRgb(params.fg_color || '#141414');
    const bg = hexToRgb(params.bg_color || '#FFFFFF');
    const cx = width * 0.5;
    const cy = height * 0.5;
    const aa = 1 / Math.max(cell, 2);

    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const i = (y * width + x) * 4;
        const rawLum = luma(img.data[i], img.data[i + 1], img.data[i + 2]);
        const lum = clamp((rawLum - 0.5) * contrast + 0.5, 0, 1);
        const darkness = 1 - lum;
        const rx = (x - cx) * cosA + (y - cy) * sinA;
        const ry = -(x - cx) * sinA + (y - cy) * cosA;
        const gx = Math.floor(rx / cell);
        const gy = Math.floor(ry / cell);
        let fx = (rx / cell) - gx - 0.5;
        let fy = (ry / cell) - gy - 0.5;
        if (jitter > 0) {
          const h1 = Math.sin(gx * 12.9898 + gy * 78.233 + seed) * 43758.5453;
          const h2 = Math.sin(gx * 39.346 + gy * 11.135 + seed * 1.7) * 24634.6345;
          fx -= (h1 - Math.floor(h1) - 0.5) * jitter;
          fy -= (h2 - Math.floor(h2) - 0.5) * jitter;
        }
        const radius = clamp((minS + darkness * (maxS - minS)) * density, 0, 0.75);
        const shape = mode === 'single'
          ? (params.shape || 'circle')
          : (lum < 0.33 ? (params.dark_shape || 'circle') : (lum < 0.67 ? (params.mid_shape || 'square') : (params.light_shape || 'line')));
        const dist = shapeDist(fx, fy, shape);
        const mask = clamp((radius - dist) / aa + 0.5, 0, 1);
        out[i] = mix(bg[0], fg[0], mask);
        out[i + 1] = mix(bg[1], fg[1], mask);
        out[i + 2] = mix(bg[2], fg[2], mask);
        out[i + 3] = img.data[i + 3];
      }
    }
    return { width, height, data: out };
  }

  function dotMask(fx, fy, shape, radius) {
    if (shape === 'square') return Math.max(Math.abs(fx), Math.abs(fy)) <= radius ? 1 : 0;
    if (shape === 'diamond') return Math.abs(fx) + Math.abs(fy) <= radius * 1.15 ? 1 : 0;
    if (shape === 'line') return Math.abs(fy) <= radius * 0.32 ? 1 : 0;
    if (shape === 'ellipse') return (fx * fx) / 1.45 + fy * fy <= radius * radius ? 1 : 0;
    if (shape === 'cross') return (Math.abs(fx) <= radius * 0.34 || Math.abs(fy) <= radius * 0.34) ? 1 : 0;
    return fx * fx + fy * fy <= radius * radius ? 1 : 0;
  }

  const SHAPES = [['round', 'Круг'], ['square', 'Квадрат'], ['diamond', 'Ромб'], ['ellipse', 'Эллипс'], ['line', 'Линия'], ['cross', 'Крест']];

  function sampleOffsets(samples) {
    const count = samples === 3 ? 3 : samples === 2 ? 2 : 1;
    const offsets = [];
    for (let iy = 0; iy < count; iy += 1) {
      for (let ix = 0; ix < count; ix += 1) {
        offsets.push([(ix + 0.5) / count - 0.5, (iy + 0.5) / count - 0.5]);
      }
    }
    return offsets;
  }

  function halftoneAM(img, params, ctx) {
    const width = img.width;
    const height = img.height;
    const out = new Uint8ClampedArray(width * height * 4);
    const ink = hexToRgb(params.ink);
    const paper = hexToRgb(params.paper);
    const cell = Math.max(2, pxSize(Number(params.cell) || 8, img));
    const angle = (Number(params.angle) || 0) * Math.PI / 180;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const gain = 1 + clamp(Number(params.dot_gain) || 0, 0, 1) * 0.8;
    const shape = params.shape === 'circle' ? 'round' : (params.shape || 'round');
    const offsets = sampleOffsets(Number(params.samples) || 1);
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const i = (y * width + x) * 4;
        const l = luma(img.data[i], img.data[i + 1], img.data[i + 2]);
        const coverage = Math.pow(clamp((1 - l) * gain, 0, 1), 0.86);
        const radius = Math.sqrt(coverage) * 0.78;
        let dot = 0;
        for (let s = 0; s < offsets.length; s += 1) {
          const u = ((x + offsets[s][0]) * cos + (y + offsets[s][1]) * sin) / cell;
          const v = (-(x + offsets[s][0]) * sin + (y + offsets[s][1]) * cos) / cell;
          const fx = u - Math.floor(u) - 0.5;
          const fy = v - Math.floor(v) - 0.5;
          dot += dotMask(fx, fy, shape, radius);
        }
        dot /= offsets.length;
        out[i] = mix(paper[0], ink[0], dot);
        out[i + 1] = mix(paper[1], ink[1], dot);
        out[i + 2] = mix(paper[2], ink[2], dot);
        out[i + 3] = img.data[i + 3];
      }
    }
    return { width, height, data: out };
  }

  // Штриховка (crosshatch): гравировальная сетка линий вместо полутонов.
  // Тёмные тона собираются из двух направлений и уплотнения, светлые — бумага.
  function crosshatch(img, params) {
    const width = img.width;
    const height = img.height;
    const out = new Uint8ClampedArray(width * height * 4);
    const ink = hexToRgb(params.ink || '#111111');
    const paper = hexToRgb(params.paper || '#F7F4EC');
    const period = Math.max(1, pxSize(Number(params.spacing) || 8, img));
    const ratio = clamp(Number(params.thickness) || 0.35, 0.05, 0.9);
    const bands = Math.round(clamp(Number(params.levels) || 3, 2, 4));
    const angle = ((Number(params.angle) || 0) % 180) * Math.PI / 180;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const period2 = period * 1.6;
    const periodDense = period * 0.5;
    const frac = (value) => value - Math.floor(value);
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const i = (y * width + x) * 4;
        const tone = clamp(1 - luma(img.data[i], img.data[i + 1], img.data[i + 2]), 0, 1);
        // Света до 8% остаются бумагой: иначе штриховка «садится» даже на белое.
        const shaded = clamp((tone - 0.08) / 0.92, 0, 1);
        const band = Math.ceil(shaded * bands - 1e-9);
        const u = x * cos + y * sin;
        const v = -x * sin + y * cos;
        let mask = 0;
        if (band >= 1 && frac(u / period) < ratio) mask = 1;
        if (band >= 2 && frac(v / period2) < ratio) mask = 1;
        if (band >= 3 && frac(u / periodDense) < ratio) mask = 1;
        // Сплошная краска — только почти чёрное: иначе тени «заливаются» и штриховка исчезает.
        if (tone >= 0.98) mask = 1;
        out[i] = mix(paper[0], ink[0], mask);
        out[i + 1] = mix(paper[1], ink[1], mask);
        out[i + 2] = mix(paper[2], ink[2], mask);
        out[i + 3] = img.data[i + 3];
      }
    }
    return { width, height, data: out };
  }

  // Печать символами: точечная графика из растровых глифов 5×7.
  // Рампа строится по фактической плотности глифа, поэтому «темнее» всегда
  // значит «больше краски» — без ручной подгонки порядка букв.
  const CHAR_GLYPHS = [
    '.....|.....|.....|.....|.....|.....|.....',
    '.....|.....|.....|.....|.....|..#..|.....',
    '.....|..#..|.....|.....|..#..|.....|.....',
    '.....|.....|.....|.###.|.....|.....|.....',
    '.....|.....|.###.|.....|.###.|.....|.....',
    '.....|..#..|..#..|#####|..#..|..#..|.....',
    '.....|..#..|#.#.#|.###.|#.#.#|..#..|.....',
    '.#.#.|#####|.#.#.|#####|.#.#.|.....|.....',
    '##..#|##.#.|..#..|.#...|#..##|#..##|.....',
    '.###.|#...#|#.###|#.#.#|#.###|#...#|.###.',
    // Сплошной блок замыкает рампу: без него в глубоких тенях остаются просветы.
    '#####|#####|#####|#####|#####|#####|#####'
  ].map((source) => {
    const rows = source.split('|');
    let ink = 0;
    for (const row of rows) for (const ch of row) if (ch === '#') ink += 1;
    return { rows, ink };
  });
  // Рампа: от самой светлой (пробел) к самой плотной.
  const CHAR_RAMP = CHAR_GLYPHS.slice().sort((a, b) => a.ink - b.ink);

  function charScreen(img, params) {
    const width = img.width;
    const height = img.height;
    const out = new Uint8ClampedArray(width * height * 4);
    const ink = hexToRgb(params.ink || '#111111');
    const paper = hexToRgb(params.paper || '#F7F4EC');
    // Ячейка символа — буквальные пиксели: глиф 5×7 не должен «плыть» от размера холста.
    const cell = Math.max(5, Math.min(16, Math.round(Number(params.cell) || 8)));
    const contrast = clamp(Number(params.contrast) || 1, 0.5, 2);
    const last = CHAR_RAMP.length - 1;
    // Глиф не растягиваем: 5×7 пикселей ставим по центру ячейки, иначе
    // символы превращаются в частую сетку и перестают читаться.
    const offsetX = Math.max(0, Math.floor((cell - 5) / 2));
    const offsetY = Math.max(0, Math.floor((cell - 7) / 2));
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const i = (y * width + x) * 4;
        const l = luma(img.data[i], img.data[i + 1], img.data[i + 2]);
        const tone = clamp((1 - l) * contrast, 0, 1);
        const glyph = CHAR_RAMP[Math.round(tone * last)];
        const gx = (x % cell) - offsetX;
        const gy = (y % cell) - offsetY;
        const on = gx >= 0 && gx < 5 && gy >= 0 && gy < 7 && glyph.rows[gy][gx] === '#';
        out[i] = on ? ink[0] : paper[0];
        out[i + 1] = on ? ink[1] : paper[1];
        out[i + 2] = on ? ink[2] : paper[2];
        out[i + 3] = img.data[i + 3];
      }
    }
    return { width, height, data: out };
  }

  function halftoneCMYK(img, params) {
    const width = img.width;
    const height = img.height;
    const out = new Uint8ClampedArray(width * height * 4);
    const cell = Math.max(3, pxSize(Number(params.cell) || 10, img));
    const blackGen = clamp(Number(params.black) || 0, 0, 1);
    const limit = clamp(Number(params.ink_limit) || 300, 100, 400) / 100;
    const gain = 1 + clamp(Number(params.dot_gain) || 0, 0, 1) * 0.5;
    const paper = hexToRgb(params.paper || '#FFFFFF').map((value) => value / 255);
    const angles = [
      Number(params.angle_c) || 0,
      Number(params.angle_m) || 0,
      Number(params.angle_y) || 0,
      Number(params.angle_k) || 0
    ].map((a) => a * Math.PI / 180);
    const cs = angles.map(Math.cos);
    const sn = angles.map(Math.sin);
    const offsets = sampleOffsets(Number(params.samples) || 1);
    const absorption = [
      [1.0, 0.16, 0.04],
      [0.10, 1.0, 0.10],
      [0.04, 0.12, 1.0],
      [1.0, 1.0, 1.0]
    ];
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const i = (y * width + x) * 4;
        const r = img.data[i] / 255;
        const g = img.data[i + 1] / 255;
        const b = img.data[i + 2] / 255;
        const k = Math.min(1 - r, 1 - g, 1 - b) * blackGen;
        const inv = Math.max(1e-6, 1 - k);
        let c = clamp((1 - r - k) / inv, 0, 1);
        let m = clamp((1 - g - k) / inv, 0, 1);
        let yy = clamp((1 - b - k) / inv, 0, 1);
        const total = c + m + yy + k;
        if (total > limit) {
          const scale = clamp((limit - k) / Math.max(1e-6, c + m + yy), 0, 1);
          c *= scale;
          m *= scale;
          yy *= scale;
        }
        const density = [c, m, yy, k];
        const dots = density.map((coverage, channel) => {
          const radius = Math.sqrt(clamp(coverage * gain, 0, 1)) * 0.78;
          let hit = 0;
          for (let s = 0; s < offsets.length; s += 1) {
            const u = ((x + offsets[s][0]) * cs[channel] + (y + offsets[s][1]) * sn[channel]) / cell;
            const v = (-(x + offsets[s][0]) * sn[channel] + (y + offsets[s][1]) * cs[channel]) / cell;
            const fx = u - Math.floor(u) - 0.5;
            const fy = v - Math.floor(v) - 0.5;
            hit += dotMask(fx, fy, 'round', radius);
          }
          return hit / offsets.length;
        });
        let pr = 1;
        let pg = 1;
        let pb = 1;
        for (let plate = 0; plate < 4; plate += 1) {
          const ab = absorption[plate];
          pr *= 1 - dots[plate] * ab[0];
          pg *= 1 - dots[plate] * ab[1];
          pb *= 1 - dots[plate] * ab[2];
        }
        out[i] = pr * paper[0] * 255;
        out[i + 1] = pg * paper[1] * 255;
        out[i + 2] = pb * paper[2] * 255;
        out[i + 3] = img.data[i + 3];
      }
    }
    return { width, height, data: out };
  }

  function scanlines(img, params, ctx) {
    const width = img.width;
    const height = img.height;
    const out = clone(img);
    const scale = ctx && ctx.scale ? ctx.scale : 1;
    const spacing = Math.max(1, Number(params.spacing) * scale);
    const thickness = clamp(Number(params.thickness), 0.02, 1);
    const opacity = clamp(Number(params.opacity), 0, 1);
    const softness = clamp(Number(params.softness) || 0, 0, 1);
    const phase = clamp(Number(params.phase) || 0, 0, 1);
    const vertical = params.direction === 'vertical';
    const length = vertical ? width : height;
    const dark = new Float32Array(length);
    const half = Math.max(0.01, thickness / 2);
    for (let index = 0; index < length; index += 1) {
      const position = (((index + 0.5) / spacing + phase) % 1 + 1) % 1;
      const distance = Math.min(position, 1 - position);
      if (distance > half) {
        dark[index] = 0;
      } else if (softness <= 0) {
        dark[index] = opacity;
      } else {
        const t = clamp((half - distance) / Math.max(1e-4, half * softness), 0, 1);
        dark[index] = opacity * t * t * (3 - 2 * t);
      }
    }
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const i = (y * width + x) * 4;
        const value = 1 - (vertical ? dark[x] : dark[y]);
        out.data[i] *= value;
        out.data[i + 1] *= value;
        out.data[i + 2] *= value;
      }
    }
    return out;
  }

  function crt(img, params, ctx) {
    const width = img.width;
    const height = img.height;
    const curvature = clamp(Number(params.curvature) || 0, 0, 1);
    const bloom = clamp(Number(params.bloom) || 0, 0, 1);
    const vignette = clamp(Number(params.vignette) || 0, 0, 1);
    const source = img.data;
    const out = clone(img);
    const cx = (width - 1) / 2;
    const cy = (height - 1) / 2;
    const norm = Math.max(1, Math.hypot(cx, cy));
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const i = (y * width + x) * 4;
        let sx = x;
        let sy = y;
        if (curvature > 0) {
          const dx = (x - cx) / norm;
          const dy = (y - cy) / norm;
          const factor = 1 + curvature * 0.45 * (dx * dx + dy * dy);
          sx = clamp(cx + (x - cx) * factor, 0, width - 1);
          sy = clamp(cy + (y - cy) * factor, 0, height - 1);
        }
        const x0 = Math.floor(sx);
        const y0 = Math.floor(sy);
        const x1 = Math.min(width - 1, x0 + 1);
        const y1 = Math.min(height - 1, y0 + 1);
        const fx = sx - x0;
        const fy = sy - y0;
        const a = (y0 * width + x0) * 4;
        const b = (y0 * width + x1) * 4;
        const c = (y1 * width + x0) * 4;
        const d = (y1 * width + x1) * 4;
        for (let channel = 0; channel < 3; channel += 1) {
          out.data[i + channel] =
            source[a + channel] * (1 - fx) * (1 - fy) +
            source[b + channel] * fx * (1 - fy) +
            source[c + channel] * (1 - fx) * fy +
            source[d + channel] * fx * fy;
        }
        out.data[i + 3] = source[a + 3];
      }
    }
    if (bloom > 0) {
      const mask = new Float32Array(width * height);
      for (let y = 0; y < height; y += 1) {
        for (let x = 0; x < width; x += 1) {
          const i = (y * width + x) * 4;
          const value = luma(out.data[i], out.data[i + 1], out.data[i + 2]);
          mask[y * width + x] = Math.pow(Math.max(0, value - 0.6), 1.2);
        }
      }
      const radius = Math.max(2, Math.round(Math.min(width, height) * 0.012));
      const glow = boxBlurPlane(boxBlurPlane(mask, width, height, radius), width, height, radius);
      for (let p = 0, i = 0; p < glow.length; p += 1, i += 4) {
        const add = glow[p] * bloom * 255 * 0.9;
        out.data[i] = clamp255(out.data[i] + add);
        out.data[i + 1] = clamp255(out.data[i + 1] + add * 0.75);
        out.data[i + 2] = clamp255(out.data[i + 2] + add * 0.55);
      }
    }
    if (vignette > 0) {
      for (let y = 0; y < height; y += 1) {
        for (let x = 0; x < width; x += 1) {
          const i = (y * width + x) * 4;
          const dx = (x - cx) / norm;
          const dy = (y - cy) / norm;
          const edge = Math.min(1, (dx * dx + dy * dy) * 1.7);
          const factor = 1 - vignette * edge;
          out.data[i] *= factor;
          out.data[i + 1] *= factor;
          out.data[i + 2] *= factor;
        }
      }
    }
    return out;
  }

  function vhs(img, params, ctx) {
    const width = img.width;
    const height = img.height;
    const out = clone(img);
    const source = new Uint8ClampedArray(img.data);
    const scale = ctx && ctx.scale ? ctx.scale : 1;
    const jitter = Number(params.jitter) * scale;
    const chroma = Math.max(1, Math.round(Number(params.chroma_bleed) * scale));
    const noise = clamp(Number(params.noise), 0, 1);
    const tracking = clamp(Number(params.tracking), 0, 1);
    const seed = Number(params.seed) || 1;
    const random = makeRng(seed);
    for (let y = 0; y < height; y += 1) {
      const band = random() < tracking ? (random() * 2 - 1) * jitter * 4 : 0;
      const rowShift = Math.round(Math.sin(y * 0.07 + seed) * jitter + band);
      for (let x = 0; x < width; x += 1) {
        const i = (y * width + x) * 4;
        const sx = ((x + rowShift) % width + width) % width;
        const rx = ((sx + chroma) % width + width) % width;
        const bx = ((sx - chroma) % width + width) % width;
        const sr = (y * width + sx) * 4;
        const rr = (y * width + rx) * 4;
        const bb = (y * width + bx) * 4;
        const grain = (random() * 2 - 1) * noise * 42;
        const scan = 1 - 0.16 * ((y % 3) === 0 ? 1 : 0);
        out.data[i] = clamp255(source[rr] * scan + grain);
        out.data[i + 1] = clamp255(source[sr + 1] * scan + grain);
        out.data[i + 2] = clamp255(source[bb + 2] * scan + grain);
      }
    }
    const drop = clamp(Number(params.dropout) || 0, 0, 1);
    const switchRows = Math.max(2, Math.round(height * 0.035));
    for (let y = Math.max(0, height - switchRows); y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const i = (y * width + x) * 4;
        const grain = (random() * 2 - 1) * 70;
        out.data[i] = clamp(out.data[i] * 0.82 + grain, 0, 255);
        out.data[i + 1] = clamp(out.data[i + 1] * 0.82 + grain, 0, 255);
        out.data[i + 2] = clamp(out.data[i + 2] * 0.82 + grain, 0, 255);
      }
    }
    const drops = Math.round(width * height * 0.00004 * (0.2 + drop * 8));
    for (let n = 0; n < drops; n += 1) {
      const y = Math.floor(random() * Math.max(1, height - switchRows));
      const x0 = Math.floor(random() * width);
      const length = 1 + Math.floor(random() * Math.max(2, Math.round(width / 30)));
      const value = 170 + random() * 85;
      for (let x = x0; x < Math.min(width, x0 + length); x += 1) {
        const i = (y * width + x) * 4;
        out.data[i] = out.data[i] * 0.25 + value * 0.75;
        out.data[i + 1] = out.data[i + 1] * 0.25 + value * 0.75;
        out.data[i + 2] = out.data[i + 2] * 0.25 + value * 0.75;
      }
    }
    return out;
  }

  function hash01(x, y, seed) {
    let n = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(seed | 0, 1442695041);
    n = n ^ (n >> 13);
    n = Math.imul(n, 1274126177);
    return ((n ^ (n >> 16)) >>> 0) / 4294967295;
  }

  function boxBlurPlane(src, width, height, radius) {
    const tmp = new Float32Array(width * height);
    const out = new Float32Array(width * height);
    const r = Math.max(1, radius);
    const inv = 1 / (r * 2 + 1);
    for (let y = 0; y < height; y += 1) {
      let sum = 0;
      for (let x = -r; x <= r; x += 1) sum += src[y * width + clamp(x, 0, width - 1)];
      for (let x = 0; x < width; x += 1) {
        tmp[y * width + x] = sum * inv;
        sum += src[y * width + clamp(x + r + 1, 0, width - 1)];
        sum -= src[y * width + clamp(x - r, 0, width - 1)];
      }
    }
    for (let x = 0; x < width; x += 1) {
      let sum = 0;
      for (let y = -r; y <= r; y += 1) sum += tmp[clamp(y, 0, height - 1) * width + x];
      for (let y = 0; y < height; y += 1) {
        out[y * width + x] = sum * inv;
        sum += tmp[clamp(y + r + 1, 0, height - 1) * width + x];
        sum -= tmp[clamp(y - r, 0, height - 1) * width + x];
      }
    }
    return out;
  }

  function film(img, params, ctx) {
    const width = img.width;
    const height = img.height;
    const out = clone(img);
    const source = img.data;
    const scale = ctx && ctx.scale ? ctx.scale : 1;
    const seed = Math.round(Number(params.seed) || 35);
    const random = makeRng(seed);
    const weave = Number(params.weave) * scale;
    const grain = clamp(Number(params.grain), 0, 0.5);
    const halation = clamp(Number(params.halation), 0, 1);
    const fade = clamp(Number(params.fade), 0, 1);
    const warmth = clamp(Number(params.warmth), 0, 1);

    const mask = new Float32Array(width * height);
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const i = (y * width + x) * 4;
        const value = luma(source[i], source[i + 1], source[i + 2]);
        mask[y * width + x] = Math.pow(Math.max(0, value - 0.62), 1.25);
      }
    }
    const radius = Math.max(2, Math.round(10 * scale));
    const halo = boxBlurPlane(boxBlurPlane(mask, width, height, radius), width, height, radius);

    for (let y = 0; y < height; y += 1) {
      const dx = Math.round(weave * (
        0.55 * Math.sin(y * 0.055 + 0.4) + 0.25 * Math.sin(y * 0.29 + 1.7)
      ));
      for (let x = 0; x < width; x += 1) {
        const i = (y * width + x) * 4;
        const sx = clamp(x + dx, 0, width - 1);
        const si = (y * width + sx) * 4;
        let r = source[si];
        let g = source[si + 1];
        let b = source[si + 2];
        r *= 1 + 0.13 * warmth;
        b *= 1 - 0.11 * warmth;
        const lift = fade * 0.055 * 255;
        r = r * (1 - fade * 0.14) + lift;
        g = g * (1 - fade * 0.14) + lift;
        b = b * (1 - fade * 0.14) + lift;
        const value = luma(r, g, b);
        const glow = halo[y * width + x] * halation * 255;
        const sigma = grain * (0.10 + 0.85 * value * (1 - value)) + grain * 0.02;
        const noise = (hash01(x, y, seed) - 0.5) * 2 * sigma * 255;
        out.data[i] = clamp255(r + glow * 0.62 + noise);
        out.data[i + 1] = clamp255(g + glow * 0.30 + noise);
        out.data[i + 2] = clamp255(b + glow * 0.18 + noise * 1.05);
      }
    }

    const dust = clamp(Number(params.dust), 0, 1);
    const dustCount = Math.round(width * height * 0.000025 * (0.3 + dust * 9));
    for (let n = 0; n < dustCount; n += 1) {
      const x = Math.floor(random() * width);
      const y = Math.floor(random() * height);
      const size = 1 + Math.floor(random() * 3);
      const value = random() < 0.55 ? 13 + random() * 50 : 190 + random() * 65;
      for (let yy = y; yy < Math.min(height, y + size); yy += 1) {
        for (let xx = x; xx < Math.min(width, x + size); xx += 1) {
          const i = (yy * width + xx) * 4;
          out.data[i] = out.data[i] * 0.2 + value * 0.8;
          out.data[i + 1] = out.data[i + 1] * 0.2 + value * 0.8;
          out.data[i + 2] = out.data[i + 2] * 0.2 + value * 0.8;
        }
      }
    }

    const scratches = clamp(Number(params.scratches), 0, 1);
    const scratchCount = Math.round(scratches * 6);
    for (let n = 0; n < scratchCount; n += 1) {
      const x = Math.floor(random() * width);
      const y0 = Math.floor(random() * height);
      const length = Math.max(4, Math.floor(height * (0.15 + random() * 0.75)));
      const strength = (10 + random() * 70) * scratches;
      for (let y = y0; y < Math.min(height, y0 + length); y += 1) {
        const i = (y * width + x) * 4;
        out.data[i] = clamp255(out.data[i] + strength);
        out.data[i + 1] = clamp255(out.data[i + 1] + strength);
        out.data[i + 2] = clamp255(out.data[i + 2] + strength);
      }
    }
    return out;
  }

  function posterize(img, params) {
    const width = img.width;
    const height = img.height;
    const out = clone(img);
    const levels = clamp(Math.round(Number(params.levels)), 2, 32);
    const step = 255 / (levels - 1);
    const dither = clamp(Number(params.dither) || 0, 0, 0.5) * step;
    const seed = Number(params.seed) || 1;
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const i = (y * width + x) * 4;
        const offset = dither > 0 ? (hash01(x, y, seed) - 0.5) * dither : 0;
        for (let channel = 0; channel < 3; channel += 1) {
          out.data[i + channel] = clamp(Math.round((out.data[i + channel] + offset) / step) * step, 0, 255);
        }
      }
    }
    return out;
  }

  function duotone(img, params) {
    const width = img.width;
    const height = img.height;
    const out = clone(img);
    const shadow = hexToRgb(params.shadow || params.dark);
    const highlight = hexToRgb(params.highlight || params.light);
    const contrast = clamp(Number(params.contrast) || 1, 0.2, 3);
    const gamma = clamp(Number(params.gamma) || 1, 0.3, 3);
    for (let i = 0; i < out.data.length; i += 4) {
      const raw = luma(out.data[i], out.data[i + 1], out.data[i + 2]);
      const t = clamp(Math.pow(clamp((raw - 0.5) * contrast + 0.5, 0, 1), 1 / gamma), 0, 1);
      out.data[i] = mix(shadow[0], highlight[0], t);
      out.data[i + 1] = mix(shadow[1], highlight[1], t);
      out.data[i + 2] = mix(shadow[2], highlight[2], t);
    }
    return out;
  }

  function pixelate(img, params, ctx) {
    const width = img.width;
    const height = img.height;
    const out = clone(img);
    const block = Math.max(1, Math.round(scaled(Number(params.block), ctx)));
    if (block <= 1) return out;
    const nearest = params.mode === 'nearest';
    for (let by = 0; by < height; by += block) {
      for (let bx = 0; bx < width; bx += block) {
        const maxY = Math.min(height, by + block);
        const maxX = Math.min(width, bx + block);
        let r = 0;
        let g = 0;
        let b = 0;
        let a = 0;
        let count = 0;
        if (nearest) {
          const sy = Math.min(height - 1, by + Math.floor((maxY - by) / 2));
          const sx = Math.min(width - 1, bx + Math.floor((maxX - bx) / 2));
          const i = (sy * width + sx) * 4;
          r = img.data[i];
          g = img.data[i + 1];
          b = img.data[i + 2];
          a = img.data[i + 3];
        } else {
          for (let y = by; y < maxY; y += 1) {
            for (let x = bx; x < maxX; x += 1) {
              const i = (y * width + x) * 4;
              r += img.data[i];
              g += img.data[i + 1];
              b += img.data[i + 2];
              a += img.data[i + 3];
              count += 1;
            }
          }
          r /= count;
          g /= count;
          b /= count;
          a /= count;
        }
        for (let y = by; y < maxY; y += 1) {
          for (let x = bx; x < maxX; x += 1) {
            const i = (y * width + x) * 4;
            out.data[i] = r;
            out.data[i + 1] = g;
            out.data[i + 2] = b;
            out.data[i + 3] = a;
          }
        }
      }
    }
    return out;
  }

  function slice(img, params, ctx) {
    const width = img.width;
    const height = img.height;
    const out = clone(img);
    const source = new Uint8ClampedArray(img.data);
    const count = clamp(Math.round(Number(params.count) || 8), 1, 200);
    const scale = ctx && ctx.scale ? ctx.scale : 1;
    const maxShift = Math.max(1, Number(params.offset) * scale);
    const thickness = Math.max(1, Math.round(Number(params.thickness) * scale));
    const vertical = params.direction === 'vertical';
    const wrap = Boolean(params.wrap);
    const random = makeRng(params.seed || 1);
    const length = vertical ? width : height;
    for (let i = 0; i < count; i += 1) {
      const start = Math.floor(random() * length);
      const span = Math.max(1, Math.round(thickness * (0.5 + random())));
      const shift = Math.round((random() * 2 - 1) * maxShift);
      for (let along = start; along < Math.min(length, start + span); along += 1) {
        for (let cross = 0; cross < (vertical ? height : width); cross += 1) {
          let target = cross + shift;
          if (wrap) {
            const limit = vertical ? height : width;
            target = ((target % limit) + limit) % limit;
          } else if (target < 0 || target >= (vertical ? height : width)) {
            continue;
          }
          const sx = vertical ? along : target;
          const sy = vertical ? target : along;
          const dx = vertical ? target : along;
          const dy = vertical ? along : target;
          const src = (sy * width + sx) * 4;
          const dst = (dy * width + dx) * 4;
          out.data[dst] = source[src];
          out.data[dst + 1] = source[src + 1];
          out.data[dst + 2] = source[src + 2];
          out.data[dst + 3] = source[src + 3];
        }
      }
    }
    return out;
  }

  function channelShift(img, params, ctx) {
    const width = img.width;
    const height = img.height;
    const out = clone(img);
    const source = new Uint8ClampedArray(img.data);
    const scale = ctx && ctx.scale ? ctx.scale : 1;
    const offset = Number(params.offset) * scale;
    const angle = ((Number(params.angle) || 0) * Math.PI) / 180;
    const dx = Math.round(Math.cos(angle) * offset);
    const dy = Math.round(Math.sin(angle) * offset);
    const mode = params.mode || 'rb';
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const i = (y * width + x) * 4;
        const rx = ((x + dx) % width + width) % width;
        const ry = ((y + dy) % height + height) % height;
        const bx = ((x - dx) % width + width) % width;
        const by = ((y - dy) % height + height) % height;
        out.data[i] = source[(ry * width + rx) * 4];
        out.data[i + 1] = source[i + 1];
        out.data[i + 2] = source[(by * width + bx) * 4 + 2];
        if (mode === 'r') {
          out.data[i + 2] = source[i + 2];
        } else if (mode === 'b') {
          out.data[i] = source[i];
        }
        out.data[i + 3] = source[i + 3];
      }
    }
    return out;
  }

  function gaussianRandom(random) {
    let u = 0;
    let v = 0;
    while (u === 0) u = random();
    while (v === 0) v = random();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  }

  function noise(img, params) {
    const width = img.width;
    const height = img.height;
    const out = clone(img);
    const amount = clamp(Number(params.amount), 0, 1) * 255;
    const random = makeRng(params.seed || 3);
    const mono = params.monochrome !== false;
    const gaussian = params.distribution !== 'uniform';
    const next = () => (gaussian ? gaussianRandom(random) / 3 : random() * 2 - 1) * amount;
    for (let i = 0; i < out.data.length; i += 4) {
      const n = next();
      out.data[i] = clamp255(out.data[i] + n);
      out.data[i + 1] = clamp255(out.data[i + 1] + (mono ? n : next()));
      out.data[i + 2] = clamp255(out.data[i + 2] + (mono ? n : next()));
    }
    return out;
  }

  function pixelSort(img, params) {
    const width = img.width;
    const height = img.height;
    const out = clone(img);
    const low = clamp(Number(params.low) || 0, 0, 1);
    const high = clamp(Number(params.high) || 1, 0, 1);
    const maxLength = Math.max(2, Math.round(Number(params.max_length) || 120));
    const key = params.key || 'luminance';
    const reverse = Boolean(params.reverse);
    const direction = params.direction || 'horizontal';
    const keyOf = (r, g, b) => {
      if (key === 'red') return r / 255;
      if (key === 'green') return g / 255;
      if (key === 'blue') return b / 255;
      return luma(r, g, b);
    };
    const sortRun = (pixels) => {
      pixels.sort((a, b) => reverse ? b.k - a.k : a.k - b.k);
      pixels.forEach((pixel, index) => {
        out.data[pixel.i] = pixel.r;
        out.data[pixel.i + 1] = pixel.g;
        out.data[pixel.i + 2] = pixel.b;
      });
    };
    if (direction === 'vertical') {
      for (let x = 0; x < width; x += 1) {
        let run = [];
        for (let y = 0; y < height; y += 1) {
          const i = (y * width + x) * 4;
          const k = keyOf(out.data[i], out.data[i + 1], out.data[i + 2]);
          if (k >= low && k <= high && run.length < maxLength) {
            run.push({ i, r: out.data[i], g: out.data[i + 1], b: out.data[i + 2], k });
          } else {
            if (run.length > 1) sortRun(run);
            run = [];
          }
        }
        if (run.length > 1) sortRun(run);
      }
    } else {
      for (let y = 0; y < height; y += 1) {
        let run = [];
        for (let x = 0; x < width; x += 1) {
          const i = (y * width + x) * 4;
          const k = keyOf(out.data[i], out.data[i + 1], out.data[i + 2]);
          if (k >= low && k <= high && run.length < maxLength) {
            run.push({ i, r: out.data[i], g: out.data[i + 1], b: out.data[i + 2], k });
          } else {
            if (run.length > 1) sortRun(run);
            run = [];
          }
        }
        if (run.length > 1) sortRun(run);
      }
    }
    return out;
  }

  /* Уровни: чёрная и белая точки растягивают диапазон, гамма двигает середину.
   * Канал выбирается отдельно — можно поправить только красный, не трогая тон. */
  function levels(img, params) {
    const out = clone(img);
    const black = clamp(Number(params.black != null ? params.black : 0), 0, 0.95);
    const white = clamp(Number(params.white != null ? params.white : 1), 0.05, 1);
    const gamma = clamp(Number(params.gamma != null ? params.gamma : 1), 0.2, 5);
    const channel = params.channel || 'all';
    const lo = black * 255;
    const hi = white * 255;
    const span = Math.max(1e-6, hi - lo);
    const lut = new Uint8ClampedArray(256);
    for (let value = 0; value < 256; value += 1) {
      const t = clamp((value - lo) / span, 0, 1);
      lut[value] = Math.round(255 * Math.pow(t, 1 / gamma));
    }
    const touched = channel === 'all' ? [0, 1, 2] : [channel === 'r' ? 0 : channel === 'g' ? 1 : 2];
    for (let i = 0; i < out.data.length; i += 4) {
      for (const offset of touched) out.data[i + offset] = lut[out.data[i + offset]];
    }
    return out;
  }

  function grayscale(img, params) {
    const width = img.width;
    const height = img.height;
    const out = clone(img);
    const method = params.method || 'luminance';
    for (let i = 0; i < out.data.length; i += 4) {
      const r = out.data[i];
      const g = out.data[i + 1];
      const b = out.data[i + 2];
      let value;
      if (method === 'average') value = (r + g + b) / 3;
      else if (method === 'max') value = Math.max(r, g, b);
      else value = luma(r, g, b) * 255;
      out.data[i] = value;
      out.data[i + 1] = value;
      out.data[i + 2] = value;
    }
    return out;
  }

  function tone(img, params) {
    const width = img.width;
    const height = img.height;
    const out = clone(img);
    const exposure = Math.pow(2, Number(params.exposure) || 0);
    const contrast = Number(params.contrast) || 0;
    const gamma = Math.max(0.1, Number(params.gamma) || 1);
    const saturation = Math.max(0, Number(params.saturation) === undefined ? 1 : Number(params.saturation));
    for (let i = 0; i < out.data.length; i += 4) {
      let r = (out.data[i] / 255) * exposure;
      let g = (out.data[i + 1] / 255) * exposure;
      let b = (out.data[i + 2] / 255) * exposure;
      r = clamp((r - 0.5) * (1 + contrast) + 0.5, 0, 1);
      g = clamp((g - 0.5) * (1 + contrast) + 0.5, 0, 1);
      b = clamp((b - 0.5) * (1 + contrast) + 0.5, 0, 1);
      r = Math.pow(r, 1 / gamma);
      g = Math.pow(g, 1 / gamma);
      b = Math.pow(b, 1 / gamma);
      const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      r = mix(l, r, saturation);
      g = mix(l, g, saturation);
      b = mix(l, b, saturation);
      out.data[i] = clamp255(r * 255);
      out.data[i + 1] = clamp255(g * 255);
      out.data[i + 2] = clamp255(b * 255);
    }
    return out;
  }

  function paletteMap(img, params) {
    const width = img.width;
    const height = img.height;
    const out = clone(img);
    const pal = paletteFor(params, img);
    for (let i = 0; i < out.data.length; i += 4) {
      const chosen = pal[nearest(out.data[i], out.data[i + 1], out.data[i + 2], pal, params.space)];
      out.data[i] = chosen[0];
      out.data[i + 1] = chosen[1];
      out.data[i + 2] = chosen[2];
    }
    return out;
  }

  const PALETTE_PARAM = {
    key: 'palette',
    label: 'Палитра',
    type: 'palette',
    default: '1bit',
    options: PALETTE_OPTIONS.concat([
      ['adaptive', 'Адаптивная'],
      ['custom', 'Своя палитра']
    ])
  };
  const COLORS_PARAM = {
    key: 'colors',
    label: 'Цветов в адаптивной палитре',
    type: 'int',
    default: 16,
    min: 2,
    max: 256,
    step: 1
  };
  const CUSTOM_PALETTE_PARAM = {
    key: 'custom_palette',
    label: 'Своя палитра (hex через запятую)',
    type: 'text',
    default: '#000000,#FFFFFF'
  };
  const SPACE_PARAM = {
    key: 'space',
    label: 'Цветовое расстояние',
    type: 'choice',
    default: 'rgb',
    options: [['rgb', 'RGB (классика)'], ['oklab', 'Oklab (перцептивное)']]
  };
  const PALETTE_PARAMS = [PALETTE_PARAM, COLORS_PARAM, CUSTOM_PALETTE_PARAM];
  const STRENGTH_PARAM = {
    key: 'strength',
    label: 'Сила',
    type: 'range',
    default: 1,
    min: 0,
    max: 1,
    step: 0.05
  };
  const PIXEL_PARAM = {
    key: 'pixel',
    label: 'Пиксель, px',
    type: 'range',
    default: 1,
    min: 1,
    max: 16,
    step: 0.5
  };

  function riso(img, params) {
    const width = img.width;
    const height = img.height;
    const out = new Uint8ClampedArray(width * height * 4);
    const cell = Math.max(2, pxSize(Number(params.cell) || 6, img));
    const a1 = (Number(params.angle1) || 15) * Math.PI / 180;
    const a2 = (Number(params.angle2) || 75) * Math.PI / 180;
    const ink1 = hexToRgb(params.ink1 || '#E2452F');
    const ink2 = hexToRgb(params.ink2 || '#1F4E8C');
    const paper = hexToRgb(params.paper || '#F5EFE2');
    const gain = clamp(Number(params.dot_gain) || 0, 0, 1);
    const second = clamp(Number(params.second_density) || 0, 0, 1);
    const mis = Number(params.misregistration) || 0;
    const grain = clamp(Number(params.grain) || 0, 0, 1);
    const seed = 7;
    const hash = (x, y) => {
      let value = Math.imul(x + seed * 131, 374761393) ^ Math.imul(y + 97, 668265263);
      value = Math.imul(value ^ (value >>> 13), 1274126177);
      return ((value ^ (value >>> 16)) >>> 0) / 4294967296;
    };
    function plate(x, y, angle, tone) {
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      const u = (x * cos + y * sin) / cell;
      const v = (-x * sin + y * cos) / cell;
      return dotMask(u - Math.floor(u) - 0.5, v - Math.floor(v) - 0.5, 'circle', Math.sqrt(clamp(tone, 0, 1)) * 0.78);
    }
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const i = (y * width + x) * 4;
        const l = luma(img.data[i], img.data[i + 1], img.data[i + 2]);
        let tone = clamp(1 - l, 0, 1);
        tone = Math.pow(tone, 1 / (1 + gain));
        const cov1 = plate(x, y, a1, tone);
        const cov2 = plate(x + mis * 0.8, y - mis * 0.3, a2, Math.pow(tone, 1.35) * second);
        let r = paper[0];
        let g = paper[1];
        let b = paper[2];
        r *= 1 - cov1 * (1 - ink1[0] / 255);
        g *= 1 - cov1 * (1 - ink1[1] / 255);
        b *= 1 - cov1 * (1 - ink1[2] / 255);
        r *= 1 - cov2 * (1 - ink2[0] / 255);
        g *= 1 - cov2 * (1 - ink2[1] / 255);
        b *= 1 - cov2 * (1 - ink2[2] / 255);
        const speck = (hash(x, y) - 0.5) * grain * 26;
        out[i] = clamp(r + speck, 0, 255);
        out[i + 1] = clamp(g + speck, 0, 255);
        out[i + 2] = clamp(b + speck, 0, 255);
        out[i + 3] = img.data[i + 3];
      }
    }
    return { width, height, data: out };
  }

  function lcd(img, params) {
    const width = img.width;
    const height = img.height;
    const block = Math.max(2, pxSize(Number(params.block) || 3, img));
    const grid = clamp(Number(params.grid) || 0, 0, 1);
    const ghost = clamp(Number(params.ghost) || 0, 0, 1);
    const glow = clamp(Number(params.glow) || 0, 0, 1);
    const low = blockDown(img, block);
    const DMG = [[15, 56, 15], [48, 98, 48], [139, 172, 15], [155, 188, 15]];
    const colors = new Float32Array(low.width * low.height * 3);
    for (let y = 0; y < low.height; y += 1) {
      for (let x = 0; x < low.width; x += 1) {
        const i = (y * low.width + x) * 4;
        const l = luma(low.data[i], low.data[i + 1], low.data[i + 2]);
        const index = clamp(Math.round((1 - l) * 3), 0, 3);
        let r = DMG[index][0];
        let g = DMG[index][1];
        let b = DMG[index][2];
        if (ghost > 0 && x > 0) {
          const left = (y * low.width + x - 1) * 4;
          r = r * (1 - ghost) + low.data[left] * ghost;
          g = g * (1 - ghost) + low.data[left + 1] * ghost;
          b = b * (1 - ghost) + low.data[left + 2] * ghost;
        }
        const out = (y * low.width + x) * 3;
        colors[out] = r;
        colors[out + 1] = g;
        colors[out + 2] = b;
      }
    }
    const out = new Uint8ClampedArray(width * height * 4);
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const sx = Math.min(low.width - 1, Math.floor(x / block));
        const sy = Math.min(low.height - 1, Math.floor(y / block));
        const src = (sy * low.width + sx) * 3;
        let r = colors[src];
        let g = colors[src + 1];
        let b = colors[src + 2];
        if (glow > 0) {
          let sum = 0;
          let count = 0;
          for (let oy = -1; oy <= 1; oy += 1) {
            for (let ox = -1; ox <= 1; ox += 1) {
              const nx = clamp(sx + ox, 0, low.width - 1);
              const ny = clamp(sy + oy, 0, low.height - 1);
              const k = (ny * low.width + nx) * 3;
              sum += Math.max(0, (colors[k] + colors[k + 1] + colors[k + 2]) / 765 - 0.45);
              count += 1;
            }
          }
          const halo = (sum / count) * glow * 90;
          r += halo * 0.45;
          g += halo * 0.85;
          b += halo * 0.25;
        }
        if (grid > 0 && (x % block === 0 || y % block === 0)) {
          const factor = 1 - grid * 0.75;
          r *= factor;
          g *= factor;
          b *= factor;
        }
        const i = (y * width + x) * 4;
        out[i] = clamp(r, 0, 255);
        out[i + 1] = clamp(g, 0, 255);
        out[i + 2] = clamp(b, 0, 255);
        out[i + 3] = img.data[i + 3];
      }
    }
    return { width, height, data: out };
  }

  function datamosh(img, params) {
    if (params.direction === 'vertical') {
      return transpose(datamosh(transpose(img), Object.assign({}, params, { direction: 'horizontal' })));
    }
    const width = img.width;
    const height = img.height;
    const out = new Uint8ClampedArray(img.data);
    const block = Math.max(4, pxSize(Number(params.block) || 40, img));
    const intensity = clamp(Number(params.intensity) || 0, 0, 2);
    const smear = clamp(Number(params.smear) || 0, 0, 1);
    const random = makeRng(Number(params.seed) || 11);
    const maxShift = Math.max(1, Math.round(block * intensity));
    for (let by = 0; by < height; by += block) {
      const rowDx = Math.round((random() * 2 - 1) * maxShift);
      const rowDy = Math.round((random() * 2 - 1) * maxShift);
      for (let bx = 0; bx < width; bx += block) {
        const dx = rowDx + Math.round((random() * 2 - 1) * maxShift);
        const dy = rowDy + Math.round((random() * 2 - 1) * maxShift);
        const bh = Math.min(block, height - by);
        const bw = Math.min(block, width - bx);
        for (let y = 0; y < bh; y += 1) {
          const sy = ((by + y + dy) % height + height) % height;
          for (let x = 0; x < bw; x += 1) {
            const sx = ((bx + x + dx) % width + width) % width;
            const src = (sy * width + sx) * 4;
            const dst = ((by + y) * width + bx + x) * 4;
            out[dst] = out[src];
            out[dst + 1] = out[src + 1];
            out[dst + 2] = out[src + 2];
            out[dst + 3] = out[src + 3];
          }
        }
      }
    }
    if (smear > 0) {
      for (let pass = 1; pass <= 3; pass += 1) {
        const distance = Math.round(block * smear * 1.6 * pass);
        const amount = 0.32 * smear / pass;
        const copy = new Uint8ClampedArray(out);
        for (let y = 0; y < height; y += 1) {
          for (let x = 0; x < width; x += 1) {
            const sx = Math.min(width - 1, x + distance);
            const dst = (y * width + x) * 4;
            const src = (y * width + sx) * 4;
            for (let c = 0; c < 3; c += 1) {
              out[dst + c] = copy[dst + c] * (1 - amount) + copy[src + c] * amount;
            }
          }
        }
      }
    }
    return { width, height, data: out };
  }

  function jpegDamage(img, params) {
    const width = img.width;
    const height = img.height;
    const out = new Uint8ClampedArray(img.data);
    const quality = clamp(Number(params.quality) || 35, 1, 95);
    const severity = clamp(1 - quality / 100, 0, 1);
    const corruption = clamp(Number(params.corruption) || 0, 0, 0.08);
    const random = makeRng(Number(params.seed) || 12);
    const block = 8;
    for (let by = 0; by < height; by += block) {
      for (let bx = 0; bx < width; bx += block) {
        let r = 0;
        let g = 0;
        let b = 0;
        let count = 0;
        const yEnd = Math.min(height, by + block);
        const xEnd = Math.min(width, bx + block);
        for (let y = by; y < yEnd; y += 1) {
          for (let x = bx; x < xEnd; x += 1) {
            const i = (y * width + x) * 4;
            r += out[i];
            g += out[i + 1];
            b += out[i + 2];
            count += 1;
          }
        }
        r /= count;
        g /= count;
        b /= count;
        for (let y = by; y < yEnd; y += 1) {
          for (let x = bx; x < xEnd; x += 1) {
            const i = (y * width + x) * 4;
            const flatten = 1 - severity * 0.55;
            const ring = Math.sin((x - bx) * 1.9) * Math.sin((y - by) * 1.9) * severity * 22;
            out[i] = clamp(r + (out[i] - r) * flatten + ring, 0, 255);
            out[i + 1] = clamp(g + (out[i + 1] - g) * flatten + ring, 0, 255);
            out[i + 2] = clamp(b + (out[i + 2] - b) * flatten + ring, 0, 255);
          }
        }
        if (corruption > 0 && random() < corruption * 6) {
          const targetX = Math.floor(random() * Math.max(1, width / block)) * block;
          const targetY = Math.floor(random() * Math.max(1, height / block)) * block;
          for (let y = 0; y < Math.min(block, height - by); y += 1) {
            for (let x = 0; x < Math.min(block, width - bx); x += 1) {
              const dst = ((by + y) * width + bx + x) * 4;
              const sy = Math.min(height - 1, targetY + y);
              const sx = Math.min(width - 1, targetX + x);
              const src = (sy * width + sx) * 4;
              out[dst] = out[src];
              out[dst + 1] = out[src + 1];
              out[dst + 2] = out[src + 2];
            }
          }
        }
      }
    }
    return { width, height, data: out };
  }

  function randomDither(img, params) {
    const block = pxSize(Number(params.pixel) || 1, img);
    if (block > 1) {
      const low = blockDown(img, block);
      const result = randomDither(low, Object.assign({}, params, { pixel: 1 }));
      return blockUp(result, block, img.width, img.height);
    }
    const width = img.width;
    const height = img.height;
    const out = new Uint8ClampedArray(width * height * 4);
    const pal = paletteFor(params, img);
    const strength = clamp(Number(params.strength), 0, 1);
    const amp = (strength / Math.max(1, pal.length - 1)) * 255;
    const random = makeRng(Number(params.seed) || 1);
    for (let i = 0; i < img.data.length; i += 4) {
      const offset = (random() - 0.5) * amp;
      const chosen = pal[nearest(img.data[i] + offset, img.data[i + 1] + offset, img.data[i + 2] + offset, pal, params.space)];
      out[i] = chosen[0];
      out[i + 1] = chosen[1];
      out[i + 2] = chosen[2];
      out[i + 3] = img.data[i + 3];
    }
    return { width, height, data: out };
  }

  function halftoneFM(img, params) {
    const width = img.width;
    const height = img.height;
    const out = new Uint8ClampedArray(width * height * 4);
    const ink = hexToRgb(params.ink);
    const paper = hexToRgb(params.paper);
    const gain = clamp(Number(params.gain) || 0, 0, 1);
    const noise = root.BLUE_NOISE;
    const side = noise ? 64 : 0;
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const i = (y * width + x) * 4;
        let tone = clamp(1 - luma(img.data[i], img.data[i + 1], img.data[i + 2]), 0, 1);
        tone = Math.pow(tone, 1 / (1 + gain));
        const n = noise ? noise[(y % side) * side + (x % side)] : ((x * 37 + y * 17) % 101) / 101;
        const dot = n < tone ? 1 : 0;
        out[i] = mix(paper[0], ink[0], dot);
        out[i + 1] = mix(paper[1], ink[1], dot);
        out[i + 2] = mix(paper[2], ink[2], dot);
        out[i + 3] = img.data[i + 3];
      }
    }
    return { width, height, data: out };
  }

  function crtMask(img, params) {
    const width = img.width;
    const height = img.height;
    const out = clone(img);
    const scale = Math.max(1, pxSize(Number(params.scale) || 2, img));
    const strength = clamp(Number(params.strength) || 0, 0, 1);
    const gain = clamp(Number(params.gain) || 0, 0, 1);
    const slot = params.kind === 'slot';
    const factors = [1, 1, 1];
    for (let y = 0; y < height; y += 1) {
      const shift = slot ? (Math.floor(y / scale) % 2) * 1.5 : 0;
      for (let x = 0; x < width; x += 1) {
        const pos = ((x / scale + shift) % 3 + 3) % 3;
        for (let channel = 0; channel < 3; channel += 1) {
          let distance = Math.abs(pos - (channel + 0.5));
          distance = Math.min(distance, 3 - distance);
          const mask = clamp(1 - distance / 1.15, 0, 1);
          factors[channel] = 1 - strength * (1 - mask);
        }
        const i = (y * width + x) * 4;
        const compensation = 1 + gain * strength;
        out.data[i] = clamp(out.data[i] * factors[0] * compensation, 0, 255);
        out.data[i + 1] = clamp(out.data[i + 1] * factors[1] * compensation, 0, 255);
        out.data[i + 2] = clamp(out.data[i + 2] * factors[2] * compensation, 0, 255);
      }
    }
    return out;
  }

  function samplePixel(img, x, y) {
    const cx = clamp(Math.round(x), 0, img.width - 1);
    const cy = clamp(Math.round(y), 0, img.height - 1);
    const i = (cy * img.width + cx) * 4;
    return [img.data[i], img.data[i + 1], img.data[i + 2]];
  }

  function chromatic(img, params) {
    const width = img.width;
    const height = img.height;
    const out = clone(img);
    const offset = pxSize(Number(params.offset) || 0, img);
    if (offset <= 0) return out;
    if (params.mode === 'radial') {
      const cx = (width - 1) / 2;
      const cy = (height - 1) / 2;
      const factor = offset / Math.max(1, Math.max(width, height) / 2);
      for (let y = 0; y < height; y += 1) {
        for (let x = 0; x < width; x += 1) {
          const i = (y * width + x) * 4;
          const red = samplePixel(img, cx + (x - cx) * (1 + factor), cy + (y - cy) * (1 + factor));
          const blue = samplePixel(img, cx + (x - cx) * (1 - factor), cy + (y - cy) * (1 - factor));
          out.data[i] = red[0];
          out.data[i + 2] = blue[2];
        }
      }
      return out;
    }
    const angle = (Number(params.angle) || 0) * Math.PI / 180;
    const dx = offset * Math.cos(angle);
    const dy = offset * Math.sin(angle);
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const i = (y * width + x) * 4;
        out.data[i] = samplePixel(img, x - dx, y - dy)[0];
        out.data[i + 2] = samplePixel(img, x + dx, y + dy)[2];
      }
    }
    return out;
  }

  function vignette(img, params) {
    const width = img.width;
    const height = img.height;
    const out = clone(img);
    const strength = clamp(Number(params.strength) || 0, 0, 1);
    const radius = clamp(Number(params.radius) || 0, 0, 1);
    const softness = Math.max(0.02, Number(params.softness) || 0.5);
    const tint = hexToRgb(params.color || '#000000');
    const cx = (width - 1) / 2;
    const cy = (height - 1) / 2;
    for (let y = 0; y < height; y += 1) {
      const ny = (y - cy) / Math.max(1, height / 2);
      for (let x = 0; x < width; x += 1) {
        const nx = (x - cx) / Math.max(1, width / 2);
        const distance = Math.sqrt(nx * nx + ny * ny);
        let t = clamp((distance - radius) / softness, 0, 1);
        t = t * t * (3 - 2 * t);
        const factor = 1 - strength * t;
        const i = (y * width + x) * 4;
        out.data[i] = mix(out.data[i], tint[0], 1 - factor);
        out.data[i + 1] = mix(out.data[i + 1], tint[1], 1 - factor);
        out.data[i + 2] = mix(out.data[i + 2], tint[2], 1 - factor);
      }
    }
    return out;
  }

  function blockDisplace(img, params) {
    const width = img.width;
    const height = img.height;
    const out = new Uint8ClampedArray(img.data);
    const block = Math.max(4, pxSize(Number(params.block_size) || 40, img));
    const maxOffset = Math.max(1, pxSize(Number(params.offset) || 80, img));
    const count = clamp(Math.round(Number(params.count) || 12), 1, 200);
    const wrap = params.wrap !== false;
    const random = makeRng(Number(params.seed) || 2);
    for (let n = 0; n < count; n += 1) {
      const bw = Math.min(width, block);
      const bh = Math.min(height, block);
      const x = Math.floor(random() * Math.max(1, width - bw + 1));
      const y = Math.floor(random() * Math.max(1, height - bh + 1));
      const dx = Math.round((random() * 2 - 1) * maxOffset);
      const dy = Math.round((random() * 2 - 1) * maxOffset);
      if (!wrap && (x + dx < 0 || y + dy < 0 || x + dx + bw > width || y + dy + bh > height)) continue;
      for (let oy = 0; oy < bh; oy += 1) {
        for (let ox = 0; ox < bw; ox += 1) {
          const sy = ((y + dy + oy) % height + height) % height;
          const sx = ((x + dx + ox) % width + width) % width;
          const src = (sy * width + sx) * 4;
          const dst = ((y + oy) * width + x + ox) * 4;
          out[dst] = out[src];
          out[dst + 1] = out[src + 1];
          out[dst + 2] = out[src + 2];
          out[dst + 3] = out[src + 3];
        }
      }
    }
    return { width, height, data: out };
  }

  // --------------------------------------------------------------- политика цвета (D1.2)
  const COLOR_POLICIES = Object.freeze({
    LEGACY_SRGB: 'legacy-srgb',
    LINEAR_COMPOSITING: 'linear-compositing',
    HIGH_PRECISION: 'high-precision',
    LINEAR_HIGH_PRECISION: 'linear-high-precision'
  });

  function resolveColorPolicy(opts) {
    if (!opts) return { id: COLOR_POLICIES.LEGACY_SRGB, linear: false, highPrecision: false };
    const raw = typeof opts === 'string' ? opts : (opts.colorPolicy || opts.policy);
    let linear = raw === COLOR_POLICIES.LINEAR_COMPOSITING || raw === COLOR_POLICIES.LINEAR_HIGH_PRECISION;
    let highPrecision = raw === COLOR_POLICIES.HIGH_PRECISION || raw === COLOR_POLICIES.LINEAR_HIGH_PRECISION;
    if (typeof opts === 'object') {
      if (opts.linear === true) linear = true;
      if (opts.highPrecision === true) highPrecision = true;
    }
    let id = COLOR_POLICIES.LEGACY_SRGB;
    if (linear && highPrecision) id = COLOR_POLICIES.LINEAR_HIGH_PRECISION;
    else if (linear) id = COLOR_POLICIES.LINEAR_COMPOSITING;
    else if (highPrecision) id = COLOR_POLICIES.HIGH_PRECISION;
    return { id, linear, highPrecision };
  }

  let _fallbackU8Lut = null;
  function getColorOps() {
    if (root && root.DSA_COLOR) return root.DSA_COLOR;
    if (!_fallbackU8Lut) {
      _fallbackU8Lut = new Float32Array(256);
      for (let i = 0; i < 256; i += 1) {
        const v = i / 255;
        _fallbackU8Lut[i] = v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
      }
    }
    const linToSrgb = (v) => {
      if (!Number.isFinite(v)) return v;
      if (v <= 0) return v < 0 ? -linToSrgb(-v) : 0;
      if (v === 1) return 1;
      return v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055;
    };
    const srgbToLin = (v) => {
      if (!Number.isFinite(v)) return v;
      if (v === 0) return 0;
      if (v < 0) return -srgbToLin(-v);
      return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
    };
    const clamp01 = (v) => (Number.isNaN(v) || v <= 0 ? 0 : v >= 1 ? 1 : v);
    const qU8 = (v) => Math.round(clamp01(v) * 255);
    const qU16 = (v) => Math.round(clamp01(v) * 65535);
    return {
      srgbToLinear: srgbToLin,
      linearToSrgb: linToSrgb,
      getSrgbU8ToLinearLut: () => _fallbackU8Lut,
      clamp01,
      quantizeToU8: qU8,
      quantizeToU16: qU16,
      linearLuminanceSRGB: (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b,
      srgbU8ToLinearFloat32(input, out) {
        const dst = out || new Float32Array(input.length);
        for (let i = 0; i < input.length; i += 4) {
          dst[i] = _fallbackU8Lut[input[i] & 0xff];
          dst[i + 1] = _fallbackU8Lut[input[i + 1] & 0xff];
          dst[i + 2] = _fallbackU8Lut[input[i + 2] & 0xff];
          dst[i + 3] = (input[i + 3] & 0xff) / 255;
        }
        return dst;
      },
      linearFloat32ToSrgbU8(input, out) {
        const dst = out || new Uint8ClampedArray(input.length);
        for (let i = 0; i < input.length; i += 4) {
          dst[i] = qU8(linToSrgb(input[i]));
          dst[i + 1] = qU8(linToSrgb(input[i + 1]));
          dst[i + 2] = qU8(linToSrgb(input[i + 2]));
          dst[i + 3] = qU8(input[i + 3]);
        }
        return dst;
      },
      srgbU16ToLinearFloat32(input, out) {
        const dst = out || new Float32Array(input.length);
        for (let i = 0; i < input.length; i += 4) {
          dst[i] = srgbToLin(input[i] / 65535);
          dst[i + 1] = srgbToLin(input[i + 1] / 65535);
          dst[i + 2] = srgbToLin(input[i + 2] / 65535);
          dst[i + 3] = input[i + 3] / 65535;
        }
        return dst;
      },
      linearFloat32ToSrgbU16(input, out) {
        const dst = out || new Uint16Array(input.length);
        for (let i = 0; i < input.length; i += 4) {
          dst[i] = qU16(linToSrgb(input[i]));
          dst[i + 1] = qU16(linToSrgb(input[i + 1]));
          dst[i + 2] = qU16(linToSrgb(input[i + 2]));
          dst[i + 3] = qU16(input[i + 3]);
        }
        return dst;
      },
      u8ToFloat32(input, out) {
        const dst = out || new Float32Array(input.length);
        for (let i = 0; i < input.length; i += 1) dst[i] = (input[i] & 0xff) / 255;
        return dst;
      },
      float32ToU8(input, out) {
        const dst = out || new Uint8ClampedArray(input.length);
        for (let i = 0; i < input.length; i += 1) dst[i] = qU8(input[i]);
        return dst;
      },
      u16ToFloat32(input, out) {
        const dst = out || new Float32Array(input.length);
        for (let i = 0; i < input.length; i += 1) dst[i] = (input[i] & 0xffff) / 65535;
        return dst;
      },
      float32ToU16(input, out) {
        const dst = out || new Uint16Array(input.length);
        for (let i = 0; i < input.length; i += 1) dst[i] = qU16(input[i]);
        return dst;
      }
    };
  }

  // --------------------------------------------------------------- слои шага
  // В режиме legacy-srgb математика повторяет ditherstudio/core/pipeline.py: смешивание
  // идёт в sRGB-пространстве по формуле W3C, альфа берётся из результата эффекта.
  // В режиме linear-compositing смешивание и Alpha Compositing выполняются в линейном свете.
  const BLEND_MODES = [
    ['normal', 'Обычный'],
    ['multiply', 'Умножение'],
    ['screen', 'Экран'],
    ['overlay', 'Перекрытие'],
    ['soft_light', 'Мягкий свет'],
    ['hard_light', 'Жёсткий свет'],
    ['darken', 'Затемнение'],
    ['lighten', 'Осветление'],
    ['difference', 'Разница'],
    ['exclusion', 'Исключение'],
    ['color_dodge', 'Осветление основы'],
    ['color_burn', 'Затемнение основы']
  ];
  const BLEND_KEYS = new Set(BLEND_MODES.map(([key]) => key));

  function blendValue(a, b, mode) {
    if (mode === 'multiply') return a * b;
    if (mode === 'screen') return 1 - (1 - a) * (1 - b);
    if (mode === 'overlay') return a <= 0.5 ? 2 * a * b : 1 - 2 * (1 - a) * (1 - b);
    if (mode === 'hard_light') return b <= 0.5 ? 2 * a * b : 1 - 2 * (1 - a) * (1 - b);
    if (mode === 'soft_light') {
      const low = a - (1 - 2 * b) * a * (1 - a);
      const d = a <= 0.25 ? ((16 * a - 12) * a + 4) * a : Math.sqrt(Math.max(a, 0));
      const high = a + (2 * b - 1) * (d - a);
      return b <= 0.5 ? low : high;
    }
    if (mode === 'darken') return a < b ? a : b;
    if (mode === 'lighten') return a > b ? a : b;
    if (mode === 'difference') return Math.abs(a - b);
    if (mode === 'exclusion') return a + b - 2 * a * b;
    if (mode === 'color_dodge') return a <= 0 ? 0 : (b >= 1 ? 1 : Math.min(1, a / Math.max(1e-6, 1 - b)));
    if (mode === 'color_burn') return a >= 1 ? 1 : (b <= 0 ? 0 : Math.max(0, 1 - (1 - a) / Math.max(1e-6, b)));
    return b;
  }

  function blendFloat32(bData, tData, mode, opacity, options, out) {
    const dst = out || new Float32Array(bData.length);
    const numOp = Number(opacity);
    const amount = clamp(opacity == null || Number.isNaN(numOp) ? 1 : numOp, 0, 1);
    const blend = BLEND_KEYS.has(mode) ? mode : 'normal';
    const preserveAlpha = Boolean(options && options.preserveAlpha);
    for (let i = 0; i < bData.length; i += 4) {
      const ba = clamp(bData[i + 3], 0, 1);
      const ta = clamp(tData[i + 3], 0, 1);
      const effA = ta * amount;
      if (preserveAlpha && Math.abs(ba - ta) <= 1e-6) {
        if (ba <= 1e-6) {
          dst[i] = dst[i + 1] = dst[i + 2] = dst[i + 3] = 0;
        } else {
          for (let c = 0; c < 3; c += 1) {
            const la = bData[i + c];
            const lb = tData[i + c];
            const mixed = blend === 'normal' ? lb : blendValue(la, lb, blend);
            dst[i + c] = la * (1 - amount) + mixed * amount;
          }
          dst[i + 3] = ba;
        }
      } else {
        const outA = ba + effA * (1 - ba);
        if (outA <= 1e-6) {
          dst[i] = dst[i + 1] = dst[i + 2] = dst[i + 3] = 0;
        } else {
          const invOutA = 1 / outA;
          const wMix = ba * effA * invOutA;
          const wBase = ba * (1 - effA) * invOutA;
          const wTop = effA * (1 - ba) * invOutA;
          for (let c = 0; c < 3; c += 1) {
            const la = bData[i + c];
            const lb = tData[i + c];
            const mixed = blend === 'normal' ? lb : blendValue(la, lb, blend);
            dst[i + c] = la * wBase + lb * wTop + mixed * wMix;
          }
          dst[i + 3] = outA;
        }
      }
    }
    return dst;
  }

  function blendImageLinear(base, top, mode, opacity, options) {
    const colorOps = getColorOps();
    const isU16 = base.data instanceof Uint16Array || top.data instanceof Uint16Array;
    const out = isU16 ? new Uint16Array(base.data.length) : new Uint8ClampedArray(base.data.length);
    const numOp = Number(opacity);
    const amount = clamp(opacity == null || Number.isNaN(numOp) ? 1 : numOp, 0, 1);
    const blend = BLEND_KEYS.has(mode) ? mode : 'normal';
    const preserveAlpha = Boolean(options && options.preserveAlpha);
    const bData = base.data;
    const tData = top.data;
    const bIsU16 = bData instanceof Uint16Array;
    const tIsU16 = tData instanceof Uint16Array;
    const lut8 = !bIsU16 || !tIsU16 ? colorOps.getSrgbU8ToLinearLut() : null;
    const quantize = isU16 ? colorOps.quantizeToU16 : colorOps.quantizeToU8;
    const linToSrgb = colorOps.linearToSrgb;
    const srgbToLin = colorOps.srgbToLinear;
    const bInvMax = bIsU16 ? 1 / 65535 : 1 / 255;
    const tInvMax = tIsU16 ? 1 / 65535 : 1 / 255;

    for (let i = 0; i < bData.length; i += 4) {
      const ba = bData[i + 3] * bInvMax;
      const ta = tData[i + 3] * tInvMax;
      const effA = ta * amount;
      if (preserveAlpha && Math.abs(ba - ta) <= 1e-6) {
        if (ba <= 1e-6) {
          out[i] = out[i + 1] = out[i + 2] = out[i + 3] = 0;
        } else {
          for (let c = 0; c < 3; c += 1) {
            const la = bIsU16 ? srgbToLin(bData[i + c] * bInvMax) : lut8[bData[i + c] & 0xff];
            const lb = tIsU16 ? srgbToLin(tData[i + c] * tInvMax) : lut8[tData[i + c] & 0xff];
            const mixed = blend === 'normal' ? lb : blendValue(la, lb, blend);
            out[i + c] = quantize(linToSrgb(la * (1 - amount) + mixed * amount));
          }
          out[i + 3] = isU16 ? (bIsU16 ? bData[i + 3] : Math.round(ba * 65535)) : (bIsU16 ? Math.round(ba * 255) : bData[i + 3]);
        }
      } else {
        const outA = ba + effA * (1 - ba);
        if (outA <= 1e-6) {
          out[i] = out[i + 1] = out[i + 2] = out[i + 3] = 0;
        } else {
          const invOutA = 1 / outA;
          const wMix = ba * effA * invOutA;
          const wBase = ba * (1 - effA) * invOutA;
          const wTop = effA * (1 - ba) * invOutA;
          for (let c = 0; c < 3; c += 1) {
            const la = bIsU16 ? srgbToLin(bData[i + c] * bInvMax) : lut8[bData[i + c] & 0xff];
            const lb = tIsU16 ? srgbToLin(tData[i + c] * tInvMax) : lut8[tData[i + c] & 0xff];
            const mixed = blend === 'normal' ? lb : blendValue(la, lb, blend);
            const straightLin = la * wBase + lb * wTop + mixed * wMix;
            out[i + c] = quantize(linToSrgb(straightLin));
          }
          out[i + 3] = quantize(outA);
        }
      }
    }
    return { width: base.width, height: base.height, data: out };
  }

  function boxBlurRGBA(img, radius, options) {
    const r = Math.max(0, Math.round(Number(radius) || 0));
    if (r <= 0) {
      const CopyCtor = img.data instanceof Uint16Array ? Uint16Array : Uint8ClampedArray;
      return { width: img.width, height: img.height, data: new CopyCtor(img.data) };
    }
    const width = img.width;
    const height = img.height;
    const total = width * height;
    const policy = resolveColorPolicy(options);
    const src = img.data;
    const isU16 = src instanceof Uint16Array;
    const out = isU16 ? new Uint16Array(src.length) : new Uint8ClampedArray(src.length);
    const planeR = new Float32Array(total);
    const planeG = new Float32Array(total);
    const planeB = new Float32Array(total);
    const planeA = new Float32Array(total);
    const invMax = isU16 ? 1 / 65535 : 1 / 255;

    if (!policy.linear) {
      for (let p = 0, i = 0; p < total; p += 1, i += 4) {
        planeR[p] = src[i] * invMax;
        planeG[p] = src[i + 1] * invMax;
        planeB[p] = src[i + 2] * invMax;
        planeA[p] = src[i + 3] * invMax;
      }
      const br = boxBlurPlane(planeR, width, height, r);
      const bg = boxBlurPlane(planeG, width, height, r);
      const bb = boxBlurPlane(planeB, width, height, r);
      const ba = boxBlurPlane(planeA, width, height, r);
      const maxOut = isU16 ? 65535 : 255;
      for (let p = 0, i = 0; p < total; p += 1, i += 4) {
        out[i] = Math.round(clamp(br[p], 0, 1) * maxOut);
        out[i + 1] = Math.round(clamp(bg[p], 0, 1) * maxOut);
        out[i + 2] = Math.round(clamp(bb[p], 0, 1) * maxOut);
        out[i + 3] = Math.round(clamp(ba[p], 0, 1) * maxOut);
      }
      return { width, height, data: out };
    }

    const colorOps = getColorOps();
    const lut8 = !isU16 ? colorOps.getSrgbU8ToLinearLut() : null;
    const srgbToLin = colorOps.srgbToLinear;
    const linToSrgb = colorOps.linearToSrgb;
    const quantize = isU16 ? colorOps.quantizeToU16 : colorOps.quantizeToU8;
    for (let p = 0, i = 0; p < total; p += 1, i += 4) {
      const a = src[i + 3] * invMax;
      planeA[p] = a;
      if (a <= 0) {
        planeR[p] = 0;
        planeG[p] = 0;
        planeB[p] = 0;
      } else {
        const lr = isU16 ? srgbToLin(src[i] * invMax) : lut8[src[i] & 0xff];
        const lg = isU16 ? srgbToLin(src[i + 1] * invMax) : lut8[src[i + 1] & 0xff];
        const lb = isU16 ? srgbToLin(src[i + 2] * invMax) : lut8[src[i + 2] & 0xff];
        planeR[p] = lr * a;
        planeG[p] = lg * a;
        planeB[p] = lb * a;
      }
    }
    const br = boxBlurPlane(planeR, width, height, r);
    const bg = boxBlurPlane(planeG, width, height, r);
    const bb = boxBlurPlane(planeB, width, height, r);
    const ba = boxBlurPlane(planeA, width, height, r);
    for (let p = 0, i = 0; p < total; p += 1, i += 4) {
      const a = ba[p];
      if (a <= 1e-6) {
        out[i] = out[i + 1] = out[i + 2] = out[i + 3] = 0;
      } else {
        const invA = 1 / a;
        out[i] = quantize(linToSrgb(br[p] * invA));
        out[i + 1] = quantize(linToSrgb(bg[p] * invA));
        out[i + 2] = quantize(linToSrgb(bb[p] * invA));
        out[i + 3] = quantize(a);
      }
    }
    return { width, height, data: out };
  }

  function blendImage(base, top, mode, opacity, options) {
    if (resolveColorPolicy(options).linear) {
      return blendImageLinear(base, top, mode, opacity, options);
    }
    const out = new Uint8ClampedArray(base.data.length);
    const numOp = Number(opacity);
    const amount = clamp(opacity == null || Number.isNaN(numOp) ? 1 : numOp, 0, 1);
    const blend = BLEND_KEYS.has(mode) ? mode : 'normal';
    const preserveAlpha = Boolean(options && options.preserveAlpha);
    const bData = base.data;
    const tData = top.data;
    for (let i = 0; i < bData.length; i += 4) {
      const ba = bData[i + 3] / 255;
      const ta = tData[i + 3] / 255;
      const effA = ta * amount;
      if (preserveAlpha && bData[i + 3] === tData[i + 3]) {
        for (let c = 0; c < 3; c += 1) {
          const a = bData[i + c] / 255;
          const b = tData[i + c] / 255;
          const mixed = blend === 'normal' ? b : blendValue(a, b, blend);
          out[i + c] = Math.round((a * (1 - amount) + mixed * amount) * 255);
        }
        out[i + 3] = bData[i + 3];
      } else {
        const outA = ba + effA * (1 - ba);
        if (outA <= 1e-5) {
          out[i] = out[i + 1] = out[i + 2] = out[i + 3] = 0;
        } else {
          const wMix = (ba * effA) / outA;
          const wBase = (ba * (1 - effA)) / outA;
          const wTop = (effA * (1 - ba)) / outA;
          for (let c = 0; c < 3; c += 1) {
            const a = bData[i + c] / 255;
            const b = tData[i + c] / 255;
            const mixed = blend === 'normal' ? b : blendValue(a, b, blend);
            out[i + c] = Math.round((a * wBase + b * wTop + mixed * wMix) * 255);
          }
          out[i + 3] = Math.round(outA * 255);
        }
      }
    }
    return { width: base.width, height: base.height, data: out };
  }

  function smoothstep(value) {
    return value * value * (3 - 2 * value);
  }

  function polygonAlphaField(points, width, height) {
    const alpha = new Float32Array(width * height);
    const n = points.length;
    if (n < 3) return alpha;
    const xs = new Float64Array(n);
    const ys = new Float64Array(n);
    let minY = Infinity;
    let maxY = -Infinity;
    for (let i = 0; i < n; i += 1) {
      xs[i] = clamp(Number(points[i][0]) || 0, 0, 1) * width;
      ys[i] = clamp(Number(points[i][1]) || 0, 0, 1) * height;
      if (ys[i] < minY) minY = ys[i];
      if (ys[i] > maxY) maxY = ys[i];
    }
    const rows = [];
    const startRow = Math.max(0, Math.floor(minY));
    const endRow = Math.min(height - 1, Math.ceil(maxY));
    for (let y = startRow; y <= endRow; y += 1) {
      const sy = y + 0.5;
      rows.length = 0;
      for (let i = 0, j = n - 1; i < n; j = i, i += 1) {
        const yi = ys[i];
        const yj = ys[j];
        if ((yi <= sy && yj > sy) || (yj <= sy && yi > sy)) {
          rows.push(xs[i] + ((sy - yi) / (yj - yi)) * (xs[j] - xs[i]));
        }
      }
      if (rows.length < 2) continue;
      rows.sort((a, b) => a - b);
      for (let k = 0; k + 1 < rows.length; k += 2) {
        const x0 = Math.max(0, Math.ceil(rows[k] - 0.5));
        const x1 = Math.min(width - 1, Math.floor(rows[k + 1] - 0.5));
        for (let x = x0; x <= x1; x += 1) alpha[y * width + x] = 1;
      }
    }
    return alpha;
  }

  function postprocessMaskAlpha(alpha, mask, width, height, skipTone) {
    const blur = clamp(finiteOr(mask && mask.blur, 0), 0, 1);
    if (blur > 0) {
      const blurPx = blur * Math.min(width, height) * 0.15;
      if (blurPx >= 0.5) {
        const r = Math.max(1, Math.round(blurPx / 2));
        alpha = boxBlurPlane(boxBlurPlane(alpha, width, height, r), width, height, r);
      }
    }
    if (!skipTone && mask) {
      const hasBlack = mask.black !== undefined && Number(mask.black) !== 0;
      const hasWhite = mask.white !== undefined && Number(mask.white) !== 1;
      const hasGamma = mask.gamma !== undefined && Number(mask.gamma) !== 1;
      const hasContrast = mask.contrast !== undefined && Number(mask.contrast) !== 0;
      if (hasBlack || hasWhite || hasGamma || hasContrast) {
        const black = clamp(finiteOr(mask.black, 0), 0, 0.99);
        const white = clamp(finiteOr(mask.white, 1), black + 0.01, 1);
        const gamma = clamp(finiteOr(mask.gamma, 1), 0.1, 4);
        const contrast = clamp(finiteOr(mask.contrast, 0), -1, 1);
        const span = Math.max(1e-4, white - black);
        const cFactor = contrast >= 0 ? 1 + contrast * 3 : 1 / (1 - contrast * 0.75);
        for (let i = 0; i < alpha.length; i += 1) {
          let v = clamp((alpha[i] - black) / span, 0, 1);
          if (gamma !== 1) v = Math.pow(v, 1 / gamma);
          if (contrast !== 0) v = clamp((v - 0.5) * cFactor + 0.5, 0, 1);
          alpha[i] = v;
        }
      }
    }
    if (mask && mask.invert) {
      for (let i = 0; i < alpha.length; i += 1) alpha[i] = 1 - alpha[i];
    }
    return alpha;
  }

  function parseMaskColor(c) {
    if (Array.isArray(c) && c.length >= 3) {
      return [clamp(Number(c[0]) || 0, 0, 255), clamp(Number(c[1]) || 0, 0, 255), clamp(Number(c[2]) || 0, 0, 255)];
    }
    if (typeof c === 'string') {
      const hex = c.trim().replace(/^#/, '');
      if (hex.length === 6) {
        const r = parseInt(hex.slice(0, 2), 16);
        const g = parseInt(hex.slice(2, 4), 16);
        const b = parseInt(hex.slice(4, 6), 16);
        if (Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b)) return [r, g, b];
      }
    }
    return null;
  }

  function rgbToHsl01(r, g, b) {
    const rn = r / 255;
    const gn = g / 255;
    const bn = b / 255;
    const max = Math.max(rn, gn, bn);
    const min = Math.min(rn, gn, bn);
    const l = (max + min) * 0.5;
    if (max === min) return [0, 0, l];
    const d = max - min;
    const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    let h;
    if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
    else if (max === gn) h = (bn - rn) / d + 2;
    else h = (rn - gn) / d + 4;
    return [h / 6, s, l];
  }

  function maskAlphaField(mask, width, height, srcImage) {
    //: Объединённая маска: поддерживает булевы операции union, subtract,
    //: intersect, difference. Инверсия, размытие и уровни группы применяются после.
    if (mask && mask.shape === 'group' && Array.isArray(mask.parts) && mask.parts.length) {
      const op = String(mask.op || 'union');
      const out = maskAlphaField(mask.parts[0], width, height, srcImage);
      for (let idx = 1; idx < mask.parts.length; idx += 1) {
        const partAlpha = maskAlphaField(mask.parts[idx], width, height, srcImage);
        if (op === 'subtract') {
          for (let i = 0; i < out.length; i += 1) out[i] = Math.max(0, out[i] - partAlpha[i]);
        } else if (op === 'intersect') {
          for (let i = 0; i < out.length; i += 1) out[i] = Math.min(out[i], partAlpha[i]);
        } else if (op === 'difference') {
          for (let i = 0; i < out.length; i += 1) out[i] = Math.abs(out[i] - partAlpha[i]);
        } else {
          for (let i = 0; i < out.length; i += 1) {
            if (partAlpha[i] > out[i]) out[i] = partAlpha[i];
          }
        }
      }
      return postprocessMaskAlpha(out, mask, width, height, false);
    }
    const x = clamp(Number(mask.x) || 0, 0, 0.999);
    const y = clamp(Number(mask.y) || 0, 0, 0.999);
    const w = clamp(Number(mask.w) || 0.001, 0.001, 1 - x);
    const h = clamp(Number(mask.h) || 0.001, 0.001, 1 - y);
    const feather = clamp(Number(mask.feather) || 0, 0, 1);
    const ellipse = mask.shape === 'ellipse';
    const poly = mask.shape === 'poly' && Array.isArray(mask.points) && mask.points.length >= 3;
    const fadePx = feather * Math.min(width, height) * 0.5;
    // --- 2.5 / C5: градиентные, растровые и процедурные маски -------------
    const geo = mask.geometry && typeof mask.geometry === 'object' ? mask.geometry : mask;
    if (mask.shape === 'linear') {
      // Градиент: t — проекция пикселя на вектор p1→p2 (0..1).
      const x1 = finiteOr(geo.x1, 0);
      const y1 = finiteOr(geo.y1, 0);
      const x2 = finiteOr(geo.x2, 1);
      const y2 = finiteOr(geo.y2, 0);
      const dx = x2 - x1;
      const dy = y2 - y1;
      const lengthSq = dx * dx + dy * dy;
      const rampWidth = Math.max(clamp(finiteOr(mask.feather, 0), 0, 1), 1e-4);
      const out = new Float32Array(width * height);
      for (let py = 0; py < height; py += 1) {
        const ny = (py + 0.5) / height - y1;
        for (let px = 0; px < width; px += 1) {
          const nx = (px + 0.5) / width - x1;
          const t = lengthSq > 1e-9 ? (nx * dx + ny * dy) / lengthSq : 0;
          out[py * width + px] = smoothstep(clamp((t - 0.5 + rampWidth / 2) / rampWidth, 0, 1));
        }
      }
      return postprocessMaskAlpha(out, mask, width, height, false);
    }
    if (mask.shape === 'reflected') {
      // Отражённый градиент: 1 на оси центра (0.5 между p1 и p2) и спадает в обе стороны.
      const x1 = finiteOr(geo.x1, 0);
      const y1 = finiteOr(geo.y1, 0.5);
      const x2 = finiteOr(geo.x2, 1);
      const y2 = finiteOr(geo.y2, 0.5);
      const dx = x2 - x1;
      const dy = y2 - y1;
      const lengthSq = dx * dx + dy * dy;
      const rampWidth = Math.max(clamp(finiteOr(mask.feather, 0.4), 0, 1), 1e-4);
      const out = new Float32Array(width * height);
      for (let py = 0; py < height; py += 1) {
        const ny = (py + 0.5) / height - y1;
        for (let px = 0; px < width; px += 1) {
          const nx = (px + 0.5) / width - x1;
          const t = lengthSq > 1e-9 ? (nx * dx + ny * dy) / lengthSq : 0.5;
          const dist = Math.abs(t - 0.5) * 2;
          out[py * width + px] = smoothstep(clamp(1 - dist / rampWidth, 0, 1));
        }
      }
      return postprocessMaskAlpha(out, mask, width, height, false);
    }
    if (mask.shape === 'angular') {
      // Угловой градиент вокруг (cx, cy) с начальным углом angle (в градусах).
      const cx = finiteOr(geo.x, 0.5);
      const cy = finiteOr(geo.y, 0.5);
      const startRad = (finiteOr(geo.angle, 0) * Math.PI) / 180;
      const out = new Float32Array(width * height);
      const twoPi = Math.PI * 2;
      for (let py = 0; py < height; py += 1) {
        const dy = (py + 0.5) / height - cy;
        for (let px = 0; px < width; px += 1) {
          const dx = (px + 0.5) / width - cx;
          let ang = Math.atan2(dy, dx) - startRad;
          ang = ((ang % twoPi) + twoPi) % twoPi;
          out[py * width + px] = ang / twoPi;
        }
      }
      return postprocessMaskAlpha(out, mask, width, height, false);
    }
    if (mask.shape === 'radial') {
      // Эллипс с растушёвкой в долях радиуса: внутри 1, снаружи 0.
      const cx = finiteOr(geo.x, 0.5);
      const cy = finiteOr(geo.y, 0.5);
      const rx = Math.max(1e-4, Math.abs(finiteOr(geo.rx, 0.5)));
      const ry = Math.max(1e-4, Math.abs(finiteOr(geo.ry, finiteOr(geo.rx, 0.5))));
      const rampWidth = Math.max(clamp(finiteOr(mask.feather, 0), 0, 1), 1e-4);
      const out = new Float32Array(width * height);
      for (let py = 0; py < height; py += 1) {
        const ny = (py + 0.5) / height;
        for (let px = 0; px < width; px += 1) {
          const nx = (px + 0.5) / width;
          const distance = Math.sqrt(((nx - cx) / rx) ** 2 + ((ny - cy) / ry) ** 2);
          out[py * width + px] = smoothstep(clamp((1 - distance) / rampWidth, 0, 1));
        }
      }
      return postprocessMaskAlpha(out, mask, width, height, false);
    }
    if (mask.shape === 'luminance') {
      // Маска по яркости исходного изображения с порогами black/white, gamma, contrast и feather.
      const out = new Float32Array(width * height);
      const black = clamp(finiteOr(geo.black, 0.2), 0, 0.99);
      const white = clamp(finiteOr(geo.white, 0.8), black + 0.01, 1);
      const gamma = clamp(finiteOr(geo.gamma, 1), 0.1, 4);
      const contrast = clamp(finiteOr(geo.contrast, 0), -1, 1);
      const span = Math.max(1e-4, white - black);
      const cFactor = contrast >= 0 ? 1 + contrast * 3 : 1 / (1 - contrast * 0.75);
      const soft = clamp(finiteOr(mask.feather, 0.1), 0, 1);
      const data = srcImage && srcImage.data;
      for (let p = 0, i = 0; p < out.length; p += 1, i += 4) {
        const luma = data ? (0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]) / 255 : 0.5;
        let v = clamp((luma - black) / span, 0, 1);
        if (soft > 0) v = smoothstep(v);
        if (gamma !== 1) v = Math.pow(v, 1 / gamma);
        if (contrast !== 0) v = clamp((v - 0.5) * cFactor + 0.5, 0, 1);
        out[p] = v;
      }
      return postprocessMaskAlpha(out, mask, width, height, true);
    }
    if (mask.shape === 'color_range') {
      // Маска по цветовому диапазону: по списку цветов (пипетка) и/или диапазону Hue/Sat/Luma.
      const out = new Float32Array(width * height);
      const data = srcImage && srcImage.data;
      if (!data) return postprocessMaskAlpha(out, mask, width, height, false);
      const rawColors = Array.isArray(geo.colors) ? geo.colors : (geo.color ? [geo.color] : []);
      const targets = rawColors.map(parseMaskColor).filter(Boolean);
      const tol = clamp(finiteOr(geo.tolerance, 0.2), 0.005, 1);
      const soft = Math.max(0.01, clamp(finiteOr(mask.feather, 0.15), 0, 1));
      const hueRange = Array.isArray(geo.hue_range) && geo.hue_range.length === 2 ? geo.hue_range : null;
      const satRange = Array.isArray(geo.sat_range) && geo.sat_range.length === 2 ? geo.sat_range : null;
      const lumaRange = Array.isArray(geo.luma_range) && geo.luma_range.length === 2 ? geo.luma_range : null;
      const maxDist = tol * 441.67295593; // sqrt(255^2 * 3)
      const softDist = soft * maxDist;
      for (let p = 0, i = 0; p < out.length; p += 1, i += 4) {
        const r = data[i];
        const g = data[i + 1];
        const b = data[i + 2];
        let score = 1;
        if (targets.length) {
          let best = Infinity;
          for (let t = 0; t < targets.length; t += 1) {
            const dr = r - targets[t][0];
            const dg = g - targets[t][1];
            const db = b - targets[t][2];
            const d = Math.sqrt(dr * dr + dg * dg + db * db);
            if (d < best) best = d;
          }
          if (best <= maxDist - softDist) score = 1;
          else if (best >= maxDist + softDist) score = 0;
          else score = smoothstep(1 - (best - (maxDist - softDist)) / Math.max(1e-4, 2 * softDist));
        }
        if (score > 0 && (hueRange || satRange || lumaRange)) {
          const hsl = rgbToHsl01(r, g, b);
          if (hueRange) {
            const h0 = ((Number(hueRange[0]) || 0) % 360 + 360) % 360 / 360;
            const h1 = ((Number(hueRange[1]) || 360) % 360 + 360) % 360 / 360;
            const inside = h0 <= h1 ? (hsl[0] >= h0 && hsl[0] <= h1) : (hsl[0] >= h0 || hsl[0] <= h1);
            if (!inside) score = 0;
          }
          if (score > 0 && satRange) {
            const s0 = clamp(Number(satRange[0]) || 0, 0, 1);
            const s1 = clamp(Number(satRange[1]) ?? 1, 0, 1);
            if (hsl[1] < s0 || hsl[1] > s1) score = 0;
          }
          if (score > 0 && lumaRange) {
            const l0 = clamp(Number(lumaRange[0]) || 0, 0, 1);
            const l1 = clamp(Number(lumaRange[1]) ?? 1, 0, 1);
            if (hsl[2] < l0 || hsl[2] > l1) score = 0;
          }
        }
        out[p] = score;
      }
      return postprocessMaskAlpha(out, mask, width, height, false);
    }
    if (mask.shape === 'edge') {
      // Маска по границам (Sobel): выделяет контуры и детали.
      const out = new Float32Array(width * height);
      const data = srcImage && srcImage.data;
      if (!data) return postprocessMaskAlpha(out, mask, width, height, false);
      const lum = new Float32Array(width * height);
      for (let p = 0, i = 0; p < lum.length; p += 1, i += 4) {
        lum[p] = (0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]) / 255;
      }
      const strength = clamp(finiteOr(geo.strength, 1.8), 0.1, 10);
      const threshold = clamp(finiteOr(geo.threshold, 0.08), 0, 0.95);
      const soft = Math.max(0.02, clamp(finiteOr(mask.feather, 0.15), 0, 1));
      for (let py = 0; py < height; py += 1) {
        const ym = Math.max(0, py - 1);
        const yp = Math.min(height - 1, py + 1);
        for (let px = 0; px < width; px += 1) {
          const xm = Math.max(0, px - 1);
          const xp = Math.min(width - 1, px + 1);
          const tl = lum[ym * width + xm];
          const tc = lum[ym * width + px];
          const tr = lum[ym * width + xp];
          const ml = lum[py * width + xm];
          const mr = lum[py * width + xp];
          const bl = lum[yp * width + xm];
          const bc = lum[yp * width + px];
          const br = lum[yp * width + xp];
          const gx = (tr + 2 * mr + br) - (tl + 2 * ml + bl);
          const gy = (bl + 2 * bc + br) - (tl + 2 * tc + tr);
          const mag = Math.sqrt(gx * gx + gy * gy) * strength;
          out[py * width + px] = smoothstep(clamp((mag - threshold) / soft, 0, 1));
        }
      }
      return postprocessMaskAlpha(out, mask, width, height, false);
    }
    if (mask.shape === 'brush') {
      // Кистевая маска: штрихи-капсулы. Красим max-ом, стираем умножением на
      // (1 - coverage); обходим только рамку штриха, поэтому цена линейна по
      // закрашенной площади, а не по кадру.
      const out = new Float32Array(width * height);
      const strokes = Array.isArray(geo.strokes) ? geo.strokes : [];
      const shortSide = Math.max(1, Math.min(width, height));
      for (const stroke of strokes) {
        if (!stroke || typeof stroke !== 'object') continue;
        const nx0 = finiteOr(stroke.x0, NaN);
        const ny0 = finiteOr(stroke.y0, NaN);
        const nx1 = finiteOr(stroke.x1, nx0);
        const ny1 = finiteOr(stroke.y1, ny0);
        const radius = Math.abs(finiteOr(stroke.r, 0)) * shortSide;
        if (!Number.isFinite(nx0) || !Number.isFinite(ny0) || !Number.isFinite(nx1) || !Number.isFinite(ny1)) continue;
        if (!(radius > 0)) continue;
        const hardness = clamp(finiteOr(stroke.hardness, 1), 0, 1);
        const erase = Boolean(stroke.erase);
        // 2.6: непрозрачность и поток штриха. Ноль/отсутствие — прежнее
        // поведение (полная заливка), поэтому старые проекты считаются как
        // раньше: opacity и flow по умолчанию равны 1.
        const strength = clamp(finiteOr(stroke.opacity, 1), 0, 1) * clamp(finiteOr(stroke.flow, 1), 0, 1);
        const rampWidth = Math.max(1e-3, 1 - hardness);
        const px0 = clamp(nx0, 0, 1) * width;
        const py0 = clamp(ny0, 0, 1) * height;
        const px1 = clamp(nx1, 0, 1) * width;
        const py1 = clamp(ny1, 0, 1) * height;
        const vx = px1 - px0;
        const vy = py1 - py0;
        const lengthSq = vx * vx + vy * vy;
        const x0 = Math.max(0, Math.floor(Math.min(px0, px1) - radius));
        const x1 = Math.min(width - 1, Math.ceil(Math.max(px0, px1) + radius));
        const y0 = Math.max(0, Math.floor(Math.min(py0, py1) - radius));
        const y1 = Math.min(height - 1, Math.ceil(Math.max(py0, py1) + radius));
        for (let py = y0; py <= y1; py += 1) {
          const sy = py + 0.5 - py0;
          for (let px = x0; px <= x1; px += 1) {
            const sx = px + 0.5 - px0;
            const t = lengthSq > 1e-9 ? clamp((sx * vx + sy * vy) / lengthSq, 0, 1) : 0;
            const dx = sx - vx * t;
            const dy = sy - vy * t;
            const distance = Math.sqrt(dx * dx + dy * dy);
            if (distance >= radius) continue;
            const coverage = smoothstep(clamp((1 - distance / radius) / rampWidth, 0, 1));
            const index = py * width + px;
            if (erase) out[index] *= 1 - coverage * strength;
            else {
              const ink = coverage * strength;
              if (ink > out[index]) out[index] = ink;
            }
          }
        }
      }
      return postprocessMaskAlpha(out, mask, width, height, false);
    }
    let alpha;
    if (poly) {
      alpha = polygonAlphaField(mask.points, width, height);
      if (fadePx >= 0.5) {
        // Two box passes over a radius of ~fadePx/4 give a triangular kernel
        // about as wide as the desktop's gaussian falloff.
        const radius = Math.max(1, Math.round(fadePx / 4));
        alpha = boxBlurPlane(boxBlurPlane(alpha, width, height, radius), width, height, radius);
      }
    } else {
      alpha = new Float32Array(width * height);
      const cx = x + w / 2;
      const cy = y + h / 2;
      const rx = Math.max(0.0005, w / 2);
      const ry = Math.max(0.0005, h / 2);
      for (let py = 0; py < height; py += 1) {
        const ny = (py + 0.5) / height;
        for (let px = 0; px < width; px += 1) {
          const nx = (px + 0.5) / width;
          let edgePx;
          if (ellipse) {
            const radius = Math.sqrt(((nx - cx) / rx) ** 2 + ((ny - cy) / ry) ** 2);
            edgePx = (1 - radius) * Math.min(rx * width, ry * height);
          } else {
            const edge = Math.min(nx - x, x + w - nx, ny - y, y + h - ny);
            edgePx = edge * Math.min(width, height);
          }
          let value;
          if (fadePx <= 0) value = edgePx >= 0 ? 1 : 0;
          else value = smoothstep(clamp(edgePx / fadePx, 0, 1));
          alpha[py * width + px] = value;
        }
      }
      return postprocessMaskAlpha(alpha, mask, width, height, false);
    }
    return postprocessMaskAlpha(alpha, mask, width, height, false);
  }

  function maskedStep(base, top, mask, opacity, blend, options) {
    const alpha = maskAlphaField(mask, base.width, base.height, base);
    const mixed = blendImage(base, top, blend, 1, options);
    const amount = clamp(Number(opacity) == null || Number.isNaN(Number(opacity)) ? 1 : Number(opacity), 0, 1);
    const policy = resolveColorPolicy(options);
    if (policy.linear) {
      const colorOps = getColorOps();
      const isU16 = base.data instanceof Uint16Array || mixed.data instanceof Uint16Array;
      const out = isU16 ? new Uint16Array(base.data.length) : new Uint8ClampedArray(base.data.length);
      const bIsU16 = base.data instanceof Uint16Array;
      const mIsU16 = mixed.data instanceof Uint16Array;
      const bInvMax = bIsU16 ? 1 / 65535 : 1 / 255;
      const mInvMax = mIsU16 ? 1 / 65535 : 1 / 255;
      const lut8 = !bIsU16 || !mIsU16 ? colorOps.getSrgbU8ToLinearLut() : null;
      const srgbToLin = colorOps.srgbToLinear;
      const linToSrgb = colorOps.linearToSrgb;
      const quantize = isU16 ? colorOps.quantizeToU16 : colorOps.quantizeToU8;
      for (let p = 0, i = 0; p < alpha.length; p += 1, i += 4) {
        const a = alpha[p] * amount;
        if (a <= 0) {
          if (isU16 && !bIsU16) {
            out[i] = base.data[i] * 257;
            out[i + 1] = base.data[i + 1] * 257;
            out[i + 2] = base.data[i + 2] * 257;
            out[i + 3] = base.data[i + 3] * 257;
          } else {
            out[i] = base.data[i];
            out[i + 1] = base.data[i + 1];
            out[i + 2] = base.data[i + 2];
            out[i + 3] = base.data[i + 3];
          }
        } else if (a >= 1) {
          out[i] = mixed.data[i];
          out[i + 1] = mixed.data[i + 1];
          out[i + 2] = mixed.data[i + 2];
          out[i + 3] = mixed.data[i + 3];
        } else {
          const ba = base.data[i + 3] * bInvMax;
          const ma = mixed.data[i + 3] * mInvMax;
          const outA = ba * (1 - a) + ma * a;
          if (outA <= 1e-6) {
            out[i] = out[i + 1] = out[i + 2] = out[i + 3] = 0;
          } else {
            const wB = (ba * (1 - a)) / outA;
            const wM = (ma * a) / outA;
            for (let c = 0; c < 3; c += 1) {
              const lb = bIsU16 ? srgbToLin(base.data[i + c] * bInvMax) : lut8[base.data[i + c] & 0xff];
              const lm = mIsU16 ? srgbToLin(mixed.data[i + c] * mInvMax) : lut8[mixed.data[i + c] & 0xff];
              out[i + c] = quantize(linToSrgb(lb * wB + lm * wM));
            }
            out[i + 3] = quantize(outA);
          }
        }
      }
      return { width: base.width, height: base.height, data: out };
    }
    const out = new Uint8ClampedArray(base.data.length);
    for (let p = 0, i = 0; p < alpha.length; p += 1, i += 4) {
      const a = alpha[p] * amount;
      if (a <= 0) {
        out[i] = base.data[i];
        out[i + 1] = base.data[i + 1];
        out[i + 2] = base.data[i + 2];
        out[i + 3] = base.data[i + 3];
      } else if (a >= 1) {
        out[i] = mixed.data[i];
        out[i + 1] = mixed.data[i + 1];
        out[i + 2] = mixed.data[i + 2];
        out[i + 3] = mixed.data[i + 3];
      } else {
        out[i] = Math.round(base.data[i] * (1 - a) + mixed.data[i] * a);
        out[i + 1] = Math.round(base.data[i + 1] * (1 - a) + mixed.data[i + 1] * a);
        out[i + 2] = Math.round(base.data[i + 2] * (1 - a) + mixed.data[i + 2] * a);
        out[i + 3] = Math.round(base.data[i + 3] * (1 - a) + mixed.data[i + 3] * a);
      }
    }
    return { width: base.width, height: base.height, data: out };
  }

  // ------------------------------------------------------------------- волна
  function waveLine(img, params, ctx) {
    const scale = ctx && ctx.scale ? ctx.scale : 1;
    const amplitude = Math.max(0, Number(params.amplitude) || 0) * scale;
    if (amplitude <= 0) return clone(img);
    const width = img.width;
    const height = img.height;
    const vertical = params.axis !== 'horizontal';
    const length = vertical ? width : height;
    const center = clamp(Number(params.position) || 0, 0, 1) * length;
    const wavelength = Math.max(1, (Number(params.wavelength) || 90) * scale);
    const phase = ((Number(params.phase) || 0) * Math.PI) / 180;
    const spread = clamp(Number(params.spread) || 0, 0, 1);
    const offsets = new Float32Array(length);
    const span = spread > 0 ? Math.max(1, spread * Math.min(width, height)) : 0;
    for (let i = 0; i < length; i += 1) {
      const distance = i + 0.5 - center;
      const envelope = span <= 0 ? 1 : smoothstep(clamp(1 - Math.abs(distance) / span, 0, 1));
      offsets[i] = params.mode === 'step'
        ? amplitude * envelope * (i + 0.5 >= center ? 1 : 0)
        : amplitude * Math.sin((2 * Math.PI * distance) / wavelength + phase) * envelope;
    }
    const out = new Uint8ClampedArray(img.data.length);
    const sample = (x, y) => {
      const i = (y * width + x) * 4;
      return [img.data[i], img.data[i + 1], img.data[i + 2], img.data[i + 3]];
    };
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const source = vertical ? x + offsets[x] : y + offsets[y];
        const limit = (vertical ? width : height) - 1;
        const clamped = clamp(source, 0, limit);
        const left = Math.floor(clamped);
        const right = Math.min(left + 1, limit);
        const fraction = clamped - left;
        const a = vertical ? sample(left, y) : sample(x, left);
        const b = vertical ? sample(right, y) : sample(x, right);
        const i = (y * width + x) * 4;
        out[i] = Math.round(a[0] * (1 - fraction) + b[0] * fraction);
        out[i + 1] = Math.round(a[1] * (1 - fraction) + b[1] * fraction);
        out[i + 2] = Math.round(a[2] * (1 - fraction) + b[2] * fraction);
        out[i + 3] = Math.round(a[3] * (1 - fraction) + b[3] * fraction);
      }
    }
    return { width, height, data: out };
  }

  // ---------------------------------------------------------- ядро 2.5 (Web)
  // Общие помощники новых эффектов «Печать», цветокоррекции и геометрии.
  // Всё чистое: никакого кэша и состояния между вызовами, только типизированные
  // массивы, поэтом preview (ctx.scale < 1) и полный рендер дают один и тот же
  // рисунок.
  function finiteOr(value, fallback) {
    const number = Number(value);
    return Number.isFinite(number) ? number : fallback;
  }

  function lumaPlane(img) {
    const plane = new Float32Array(img.width * img.height);
    for (let p = 0, i = 0; p < plane.length; p += 1, i += 4) {
      plane[p] = luma(img.data[i], img.data[i + 1], img.data[i + 2]);
    }
    return plane;
  }

  function sobelMagnitude(plane, width, height) {
    const out = new Float32Array(width * height);
    for (let y = 0; y < height; y += 1) {
      const rowUp = clamp(y - 1, 0, height - 1) * width;
      const row = y * width;
      const rowDown = clamp(y + 1, 0, height - 1) * width;
      for (let x = 0; x < width; x += 1) {
        const left = clamp(x - 1, 0, width - 1);
        const right = clamp(x + 1, 0, width - 1);
        const gx = (plane[rowUp + right] + 2 * plane[row + right] + plane[rowDown + right])
          - (plane[rowUp + left] + 2 * plane[row + left] + plane[rowDown + left]);
        const gy = (plane[rowDown + left] + 2 * plane[rowDown + x] + plane[rowDown + right])
          - (plane[rowUp + left] + 2 * plane[rowUp + x] + plane[rowUp + right]);
        out[row + x] = Math.min(1, Math.sqrt(gx * gx + gy * gy));
      }
    }
    return out;
  }

  // Многооктавный value-noise на редкой сетке: сетка считается один раз, а в
  // пиксельном цикле остаётся только билинейная выборка. Детерминирован seed-ом.
  function noiseField(width, height, seed, cell, octaves) {
    const layers = [];
    let amplitude = 1;
    let total = 0;
    let size = Math.max(1, cell);
    const count = Math.max(1, Math.round(octaves) || 1);
    for (let octave = 0; octave < count; octave += 1) {
      const gw = Math.max(2, Math.ceil(width / size) + 2);
      const gh = Math.max(2, Math.ceil(height / size) + 2);
      const grid = new Float32Array(gw * gh);
      const layerSeed = (Math.round(seed) + octave * 1013) | 0;
      for (let j = 0; j < gh; j += 1) {
        for (let i = 0; i < gw; i += 1) grid[j * gw + i] = hash01(i, j, layerSeed);
      }
      layers.push({ gw, gh, grid, size, amplitude });
      total += amplitude;
      amplitude *= 0.5;
      size = Math.max(1, size / 2);
    }
    const norm = total > 0 ? 1 / total : 0;
    return function noiseAt(x, y) {
      let sum = 0;
      for (let k = 0; k < layers.length; k += 1) {
        const layer = layers[k];
        const fx = clamp(x / layer.size, 0, layer.gw - 1.0001);
        const fy = clamp(y / layer.size, 0, layer.gh - 1.0001);
        const ix = Math.floor(fx);
        const iy = Math.floor(fy);
        const tx = smoothstep(fx - ix);
        const ty = smoothstep(fy - iy);
        const top = mix(layer.grid[iy * layer.gw + ix], layer.grid[iy * layer.gw + ix + 1], tx);
        const bottom = mix(layer.grid[(iy + 1) * layer.gw + ix], layer.grid[(iy + 1) * layer.gw + ix + 1], tx);
        sum += mix(top, bottom, ty) * layer.amplitude;
      }
      return sum * norm;
    };
  }

  const WARP_EDGES = new Set(['clamp', 'transparent', 'black', 'mirror']);

  // Поле шума для варпа: считаем редкую сетку и растягиваем её билинейно.
  // На 1024×1024 это в разы дешевле выборки шума на каждый пиксель, а картина
  // смещений остаётся гладкой — шаг редкой сетки привязан к размеру ячейки.
  function fillNoiseField(target, width, height, seed, cell, octaves) {
    const step = clamp(Math.floor(Math.max(1, cell) / 6), 1, 4);
    const lowWidth = Math.max(2, Math.ceil(width / step) + 1);
    const lowHeight = Math.max(2, Math.ceil(height / step) + 1);
    const noise = noiseField(lowWidth, lowHeight, seed, Math.max(1, cell / step), octaves);
    const low = new Float32Array(lowWidth * lowHeight);
    for (let y = 0; y < lowHeight; y += 1) {
      for (let x = 0; x < lowWidth; x += 1) low[y * lowWidth + x] = noise(x, y);
    }
    const maxX = lowWidth - 1.0001;
    const maxY = lowHeight - 1.0001;
    for (let y = 0; y < height; y += 1) {
      const fy = Math.min(maxY, y / step);
      const iy = Math.floor(fy);
      const ty = fy - iy;
      const row0 = iy * lowWidth;
      const row1 = row0 + lowWidth;
      for (let x = 0; x < width; x += 1) {
        const fx = Math.min(maxX, x / step);
        const ix = Math.floor(fx);
        const tx = fx - ix;
        const top = low[row0 + ix] * (1 - tx) + low[row0 + ix + 1] * tx;
        const bottom = low[row1 + ix] * (1 - tx) + low[row1 + ix + 1] * tx;
        target[y * width + x] = top * (1 - ty) + bottom * ty;
      }
    }
    return target;
  }

  function reflectIndex(index, size) {
    if (size <= 1) return 0;
    const period = size * 2;
    let value = index % period;
    if (value < 0) value += period;
    return value < size ? value : period - 1 - value;
  }

  // Билинейная (или ближайшая) выборка с политикой края. Возвращает замыкание,
  // чтобы в пиксельном цикле не было ни одной аллокации.
  function makeSampler(img, edge, bilinear) {
    const width = img.width;
    const height = img.height;
    const data = img.data;
    const mode = WARP_EDGES.has(edge) ? edge : 'clamp';
    const tap = [0, 0, 0, 0];
    function tapAt(ix, iy) {
      let x = ix;
      let y = iy;
      if (x < 0 || x >= width || y < 0 || y >= height) {
        if (mode === 'clamp') {
          x = clamp(x, 0, width - 1);
          y = clamp(y, 0, height - 1);
        } else if (mode === 'mirror') {
          x = reflectIndex(x, width);
          y = reflectIndex(y, height);
        } else if (mode === 'black') {
          tap[0] = 0; tap[1] = 0; tap[2] = 0; tap[3] = 255;
          return;
        } else {
          tap[0] = 0; tap[1] = 0; tap[2] = 0; tap[3] = 0;
          return;
        }
      }
      const i = (y * width + x) * 4;
      tap[0] = data[i];
      tap[1] = data[i + 1];
      tap[2] = data[i + 2];
      tap[3] = data[i + 3];
    }
    return function sample(sx, sy, out) {
      if (!bilinear) {
        tapAt(Math.floor(sx), Math.floor(sy));
        out[0] = tap[0]; out[1] = tap[1]; out[2] = tap[2]; out[3] = tap[3];
        return;
      }
      const px = sx - 0.5;
      const py = sy - 0.5;
      const ix = Math.floor(px);
      const iy = Math.floor(py);
      const fx = px - ix;
      const fy = py - iy;
      // Быстрый путь: все четыре опоры внутри кадра — без вызовов и политики края.
      if (ix >= 0 && iy >= 0 && ix + 1 < width && iy + 1 < height) {
        const i00 = (iy * width + ix) * 4;
        const i10 = i00 + 4;
        const i01 = i00 + width * 4;
        const i11 = i01 + 4;
        const w00 = (1 - fx) * (1 - fy);
        const w10 = fx * (1 - fy);
        const w01 = (1 - fx) * fy;
        const w11 = fx * fy;
        out[0] = data[i00] * w00 + data[i10] * w10 + data[i01] * w01 + data[i11] * w11;
        out[1] = data[i00 + 1] * w00 + data[i10 + 1] * w10 + data[i01 + 1] * w01 + data[i11 + 1] * w11;
        out[2] = data[i00 + 2] * w00 + data[i10 + 2] * w10 + data[i01 + 2] * w01 + data[i11 + 2] * w11;
        out[3] = data[i00 + 3] * w00 + data[i10 + 3] * w10 + data[i01 + 3] * w01 + data[i11 + 3] * w11;
        return;
      }
      // Медленный путь: край кадра — здесь работает выбранная политика.
      const cx = clamp(fx, 0, 1);
      const cy = clamp(fy, 0, 1);
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      for (let oy = 0; oy < 2; oy += 1) {
        const wy = oy ? cy : 1 - cy;
        if (wy <= 0) continue;
        for (let ox = 0; ox < 2; ox += 1) {
          const weight = (ox ? cx : 1 - cx) * wy;
          if (weight <= 0) continue;
          tapAt(ix + ox, iy + oy);
          r += tap[0] * weight;
          g += tap[1] * weight;
          b += tap[2] * weight;
          a += tap[3] * weight;
        }
      }
      out[0] = r; out[1] = g; out[2] = b; out[3] = a;
    };
  }

  // --- градиентная карта ------------------------------------------------------
  const DEFAULT_GRADIENT = [
    { pos: 0, color: '#0B0B12' },
    { pos: 0.5, color: '#B03A5B' },
    { pos: 1, color: '#F6E7C1' }
  ];
  const gradientFallback = () => DEFAULT_GRADIENT.map((stop) => ({ pos: stop.pos, rgb: hexToRgb(stop.color) }));

  function parseGradientStops(value) {
    let source = value;
    if (typeof source === 'string') {
      try { source = JSON.parse(source); } catch (error) { source = null; }
    }
    const stops = [];
    if (Array.isArray(source)) {
      for (const item of source) {
        if (!item || typeof item !== 'object') continue;
        const raw = Number(item.pos != null ? item.pos : item.position);
        if (!Number.isFinite(raw)) continue;
        const colour = typeof item.color === 'string' ? item.color : (typeof item.hex === 'string' ? item.hex : null);
        if (!colour) continue;
        stops.push({ pos: clamp(raw, 0, 1), rgb: hexToRgb(colour) });
      }
    }
    if (stops.length < 2) return gradientFallback();
    stops.sort((a, b) => a.pos - b.pos);
    const unique = [];
    for (const stop of stops) {
      if (unique.length && Math.abs(unique[unique.length - 1].pos - stop.pos) < 1e-6) {
        unique[unique.length - 1] = stop;
        continue;
      }
      unique.push(stop);
    }
    return unique.length >= 2 ? unique : gradientFallback();
  }

  function buildGradientLut(stops, smooth) {
    const lut = new Float32Array(256 * 3);
    let segment = 0;
    for (let i = 0; i < 256; i += 1) {
      const t = i / 255;
      while (segment + 2 < stops.length && t > stops[segment + 1].pos) segment += 1;
      const a = stops[segment];
      const b = stops[Math.min(segment + 1, stops.length - 1)];
      const span = Math.max(1e-6, b.pos - a.pos);
      let k = clamp((t - a.pos) / span, 0, 1);
      if (smooth) k = smoothstep(k);
      lut[i * 3] = mix(a.rgb[0], b.rgb[0], k);
      lut[i * 3 + 1] = mix(a.rgb[1], b.rgb[1], k);
      lut[i * 3 + 2] = mix(a.rgb[2], b.rgb[2], k);
    }
    return lut;
  }

  // --- кривые ----------------------------------------------------------------
  const IDENTITY_CURVE = () => [[0, 0], [1, 1]];

  function parseCurvePoints(value) {
    let source = value;
    if (typeof source === 'string') {
      try { source = JSON.parse(source); } catch (error) { source = null; }
    }
    const points = [];
    if (Array.isArray(source)) {
      for (const point of source) {
        let x = NaN;
        let y = NaN;
        if (Array.isArray(point) && point.length >= 2) {
          x = Number(point[0]);
          y = Number(point[1]);
        } else if (point && typeof point === 'object') {
          x = Number(point.x != null ? point.x : point[0]);
          y = Number(point.y != null ? point.y : point[1]);
        }
        if (Number.isFinite(x) && Number.isFinite(y)) points.push([clamp(x, 0, 1), clamp(y, 0, 1)]);
      }
    }
    if (!points.length) return IDENTITY_CURVE();
    points.sort((a, b) => a[0] - b[0]);
    const unique = [];
    for (const point of points) {
      if (unique.length && Math.abs(unique[unique.length - 1][0] - point[0]) < 1e-6) {
        unique[unique.length - 1] = point;
        continue;
      }
      unique.push(point);
    }
    if (unique.length < 2) {
      const only = unique[0];
      unique.length = 0;
      unique.push([0, only[1]], [1, only[1]]);
      return unique;
    }
    if (unique[0][0] > 1e-6) unique.unshift([0, unique[0][1]]);
    const last = unique[unique.length - 1];
    if (last[0] < 1 - 1e-6) unique.push([1, last[1]]);
    return unique;
  }

  // Fritsch–Carlson: монотонные наклоны, поэтому кривая не выходит за пределы
  // соседних опорных точек (никакого звона и перелёта).
  function buildCurveLut(points, interpolation) {
    const lut = new Float32Array(256);
    const n = points.length;
    if (n < 2) {
      for (let i = 0; i < 256; i += 1) lut[i] = i / 255;
      return lut;
    }
    if (interpolation === 'linear') {
      for (let i = 0; i < 256; i += 1) {
        const x = i / 255;
        let k = 0;
        while (k + 2 < n && x > points[k + 1][0]) k += 1;
        const span = Math.max(1e-9, points[k + 1][0] - points[k][0]);
        const t = clamp((x - points[k][0]) / span, 0, 1);
        lut[i] = clamp(mix(points[k][1], points[k + 1][1], t), 0, 1);
      }
      return lut;
    }
    const delta = new Float32Array(n - 1);
    const slope = new Float32Array(n);
    for (let i = 0; i < n - 1; i += 1) {
      delta[i] = (points[i + 1][1] - points[i][1]) / Math.max(1e-9, points[i + 1][0] - points[i][0]);
    }
    slope[0] = delta[0];
    slope[n - 1] = delta[n - 2];
    for (let i = 1; i < n - 1; i += 1) slope[i] = (delta[i - 1] + delta[i]) / 2;
    for (let i = 0; i < n - 1; i += 1) {
      if (Math.abs(delta[i]) < 1e-9) {
        slope[i] = 0;
        slope[i + 1] = 0;
        continue;
      }
      const a = slope[i] / delta[i];
      const b = slope[i + 1] / delta[i];
      const magnitude = a * a + b * b;
      if (magnitude > 9) {
        const scale = 3 / Math.sqrt(magnitude);
        slope[i] = scale * a * delta[i];
        slope[i + 1] = scale * b * delta[i];
      }
    }
    for (let i = 0; i < 256; i += 1) {
      const x = i / 255;
      let k = 0;
      while (k + 2 < n && x > points[k + 1][0]) k += 1;
      const x0 = points[k][0];
      const y0 = points[k][1];
      const x1 = points[k + 1][0];
      const y1 = points[k + 1][1];
      const h = Math.max(1e-9, x1 - x0);
      const t = clamp((x - x0) / h, 0, 1);
      const t2 = t * t;
      const t3 = t2 * t;
      const value = (2 * t3 - 3 * t2 + 1) * y0
        + (t3 - 2 * t2 + t) * h * slope[k]
        + (-2 * t3 + 3 * t2) * y1
        + (t3 - t2) * h * slope[k + 1];
      lut[i] = clamp(value, 0, 1);
    }
    return lut;
  }

  function curvesLuts(curve, interpolation) {
    const master = buildCurveLut(parseCurvePoints(curve.rgb), interpolation);
    const channels = [];
    for (const key of ['r', 'g', 'b']) {
      const own = buildCurveLut(parseCurvePoints(curve[key]), interpolation);
      const combined = new Uint8Array(256);
      for (let i = 0; i < 256; i += 1) {
        const afterMaster = clamp(Math.round(clamp(master[i], 0, 1) * 255), 0, 255);
        combined[i] = clamp(Math.round(clamp(own[afterMaster], 0, 1) * 255), 0, 255);
      }
      channels.push(combined);
    }
    return channels;
  }

  // --- HSL ------------------------------------------------------------------
  function rgbToHsl(r, g, b, out) {
    const rn = r / 255;
    const gn = g / 255;
    const bn = b / 255;
    const max = Math.max(rn, gn, bn);
    const min = Math.min(rn, gn, bn);
    const l = (max + min) / 2;
    let h = 0;
    let s = 0;
    if (max !== min) {
      const d = max - min;
      s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
      if (max === rn) h = ((gn - bn) / d + (gn < bn ? 6 : 0)) / 6;
      else if (max === gn) h = ((bn - rn) / d + 2) / 6;
      else h = ((rn - gn) / d + 4) / 6;
    }
    out[0] = h * 360;
    out[1] = clamp(s, 0, 1);
    out[2] = clamp(l, 0, 1);
  }

  function hslToRgb(h, s, l, out) {
    const hue = ((h % 360) + 360) % 360 / 360;
    const sat = clamp(s, 0, 1);
    const lig = clamp(l, 0, 1);
    if (sat <= 0) {
      const grey = lig * 255;
      out[0] = grey; out[1] = grey; out[2] = grey;
      return out;
    }
    const q = lig < 0.5 ? lig * (1 + sat) : lig + sat - lig * sat;
    const p = 2 * lig - q;
    for (let c = 0; c < 3; c += 1) {
      let t = hue + (c === 0 ? 1 / 3 : c === 1 ? 0 : -1 / 3);
      if (t < 0) t += 1;
      if (t > 1) t -= 1;
      let value;
      if (t < 1 / 6) value = p + (q - p) * 6 * t;
      else if (t < 0.5) value = q;
      else if (t < 2 / 3) value = p + (q - p) * (2 / 3 - t) * 6;
      else value = p;
      out[c] = clamp(value, 0, 1) * 255;
    }
    return out;
  }

  // -------------------------------------------------------------- Печать: точка
  // Стипплинг: сетка кандидатов, тон берётся с размытой копии, размер и
  // вероятность точки растут с темнотой; минимальный шаг задаёт ячейка.
  function stipple(img, params, ctx) {
    const width = img.width;
    const height = img.height;
    const scale = ctx && ctx.scale ? ctx.scale : 1;
    const out = new Uint8ClampedArray(width * height * 4);
    const ink = hexToRgb(params.ink || '#111111');
    const paper = hexToRgb(params.paper || '#F6F1E6');
    const invert = Boolean(params.invert);
    const cell = Math.max(1, finiteOr(params.spacing, 4) * scale);
    const dotHalf = Math.max(0.3, finiteOr(params.dot_size, 2.2) * scale * 0.5);
    const density = clamp(finiteOr(params.density, 0.55), 0, 1);
    const threshold = clamp(finiteOr(params.threshold, 0.5), 0, 1);
    const contrast = clamp(finiteOr(params.contrast, 0.2), -1, 1);
    const randomness = clamp(finiteOr(params.randomness, 0.35), 0, 1);
    const shape = params.dot_shape || 'round';
    const distribution = params.distribution || 'jitter';
    const random = makeRng(Math.round(finiteOr(params.seed, 7)));
    const tonePlane = boxBlurPlane(lumaPlane(img), width, height, Math.max(1, Math.round(cell * 0.75)));
    const cols = Math.max(1, Math.ceil(width / cell));
    const rows = Math.max(1, Math.ceil(height / cell));
    const attempts = distribution === 'poisson' ? 2 : 1;
    const capacity = cols * rows * attempts;
    const dotX = new Float32Array(capacity);
    const dotY = new Float32Array(capacity);
    const dotR = new Float32Array(capacity);
    const next = new Int32Array(capacity).fill(-1);
    const heads = new Int32Array(cols * rows).fill(-1);
    const minDistance = Math.max(0.8, cell * (1.02 - randomness * 0.45));
    const jitterRange = distribution === 'grid' ? 0 : cell * randomness * 0.6;
    let count = 0;

    for (let gy = 0; gy < rows; gy += 1) {
      for (let gx = 0; gx < cols; gx += 1) {
        const centreX = clamp(Math.floor((gx + 0.5) * cell), 0, width - 1);
        const centreY = clamp(Math.floor((gy + 0.5) * cell), 0, height - 1);
        let tone = 1 - tonePlane[centreY * width + centreX];
        tone = clamp(tone - (0.5 - threshold), 0, 1);
        tone = clamp((tone - 0.5) * (1 + contrast * 1.5) + 0.5, 0, 1);
        if (invert) tone = 1 - tone;
        const root = Math.sqrt(tone);
        const radius = Math.min(cell * 0.85, Math.max(cell * 0.46 * root, dotHalf * (0.4 + 0.6 * root)));
        const accept = clamp((0.1 + 0.9 * tone) * (0.25 + 1.35 * density), 0, 1);
        for (let attempt = 0; attempt < attempts; attempt += 1) {
          const roll = random();
          if (roll > accept || radius <= 0.05) continue;
          const px = (gx + 0.5) * cell + (random() - 0.5) * jitterRange;
          const py = (gy + 0.5) * cell + (random() - 0.5) * jitterRange;
          const bx = clamp(Math.floor(px / cell), 0, cols - 1);
          const by = clamp(Math.floor(py / cell), 0, rows - 1);
          let tooClose = false;
          if (distribution === 'poisson') {
            for (let oy = -1; oy <= 1 && !tooClose; oy += 1) {
              for (let ox = -1; ox <= 1 && !tooClose; ox += 1) {
                const nx = bx + ox;
                const ny = by + oy;
                if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
                let index = heads[ny * cols + nx];
                while (index !== -1) {
                  const ddx = dotX[index] - px;
                  const ddy = dotY[index] - py;
                  if (ddx * ddx + ddy * ddy < minDistance * minDistance) {
                    tooClose = true;
                    break;
                  }
                  index = next[index];
                }
              }
            }
          }
          if (tooClose) continue;
          dotX[count] = px;
          dotY[count] = py;
          dotR[count] = radius;
          next[count] = heads[by * cols + bx];
          heads[by * cols + bx] = count;
          count += 1;
        }
      }
    }

    const coverage = new Float32Array(width * height);
    for (let d = 0; d < count; d += 1) {
      const dx0 = dotX[d];
      const dy0 = dotY[d];
      const radius = dotR[d];
      const pad = radius + 1;
      const x0 = Math.max(0, Math.floor(dx0 - pad));
      const x1 = Math.min(width - 1, Math.ceil(dx0 + pad));
      const y0 = Math.max(0, Math.floor(dy0 - pad));
      const y1 = Math.min(height - 1, Math.ceil(dy0 + pad));
      for (let y = y0; y <= y1; y += 1) {
        const py = y + 0.5 - dy0;
        for (let x = x0; x <= x1; x += 1) {
          const px = x + 0.5 - dx0;
          const distance = Math.sqrt(px * px + py * py);
          let value;
          if (shape === 'square') value = clamp(radius + 0.5 - Math.max(Math.abs(px), Math.abs(py)), 0, 1);
          else if (shape === 'diamond') value = clamp(radius + 0.7 - (Math.abs(px) + Math.abs(py)), 0, 1);
          else if (shape === 'ring') value = clamp(radius + 0.5 - distance, 0, 1) * clamp(distance - radius * 0.55 + 0.5, 0, 1);
          else value = clamp(radius + 0.5 - distance, 0, 1);
          const p = y * width + x;
          if (value > coverage[p]) coverage[p] = value;
        }
      }
    }

    for (let p = 0, i = 0; p < coverage.length; p += 1, i += 4) {
      const amount = coverage[p];
      out[i] = paper[0] + (ink[0] - paper[0]) * amount;
      out[i + 1] = paper[1] + (ink[1] - paper[1]) * amount;
      out[i + 2] = paper[2] + (ink[2] - paper[2]) * amount;
      out[i + 3] = img.data[i + 3];
    }
    return { width, height, data: out };
  }

  // ----------------------------------------------------------- Печать: ксилография
  // Направленные стамесочные штрихи: пилообразный рельеф вдоль line_angle с
  // низкочастотным гулянием, кромка рвётся по Sobel, текстура выкрашивает краску.
  function woodcut(img, params, ctx) {
    const width = img.width;
    const height = img.height;
    const scale = ctx && ctx.scale ? ctx.scale : 1;
    const out = new Uint8ClampedArray(width * height * 4);
    const ink = hexToRgb(params.ink || '#1A1614');
    const paper = hexToRgb(params.paper || '#F3EDE0');
    const invert = Boolean(params.invert);
    const threshold = clamp(finiteOr(params.threshold, 0.5), 0, 1);
    const contrast = clamp(finiteOr(params.contrast, 0.3), -1, 1);
    const inkDensity = clamp(finiteOr(params.ink_density, 0.7), 0, 1);
    const angle = finiteOr(params.line_angle, 45) * Math.PI / 180;
    const spacing = Math.max(1.5, finiteOr(params.line_spacing, 6) * scale);
    const edgeStrength = clamp(finiteOr(params.edge_strength, 0.5), 0, 1);
    const texture = clamp(finiteOr(params.texture, 0.35), 0, 1);
    const seed = Math.round(finiteOr(params.seed, 3));
    // Гуляние стамески — низкочастотное (одна октава), выкрашивание — пиксельный
    // хеш: обе выборки дешёвые, поэтому эффект остаётся в бюджете 1024×1024.
    const wobble = noiseField(width, height, seed, Math.max(2, spacing * 5), 1);
    const lumaField = lumaPlane(img);
    const edges = sobelMagnitude(lumaField, width, height);
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const step = 1 / spacing;
    const toneOffset = (1 - threshold) * 0.6;
    const span = Math.max(0.18, threshold * 0.9);

    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const p = y * width + x;
        let tone = clamp(1 - lumaField[p], 0, 1);
        tone = clamp((tone - 0.5) * (1 + contrast * 2) + 0.5, 0, 1);
        if (invert) tone = 1 - tone;
        const tone2 = smoothstep(clamp((tone - toneOffset) / span, 0, 1));
        const phase = (x * cos + y * sin) * step + (wobble(x, y) - 0.5) * 0.55;
        const saw = phase - Math.floor(phase);
        const relief = Math.abs(saw - 0.5) * 2;
        const width2 = (0.08 + 0.92 * tone2) * (0.6 + 0.4 * inkDensity);
        let stroke = clamp((width2 - relief) * 3.4, 0, 1);
        stroke = clamp(stroke - edges[p] * edgeStrength * 0.4, 0, 1);
        const drop = clamp((hash01(x, y, seed) - 0.35) / 0.65, 0, 1);
        stroke = clamp(stroke * (1 - texture * 0.5 * (1 - drop)), 0, 1);
        const i = p * 4;
        out[i] = paper[0] + (ink[0] - paper[0]) * stroke;
        out[i + 1] = paper[1] + (ink[1] - paper[1]) * stroke;
        out[i + 2] = paper[2] + (ink[2] - paper[2]) * stroke;
        out[i + 3] = img.data[i + 3];
      }
    }
    return { width, height, data: out };
  }

  // ------------------------------------------------------------- Печать: гравировка
  // Штрих непрерывно толще там, где темнее; второе семейство линий включается
  // только в тенях; «burin»-шероховатость добавляет шум к расстоянию до линии.
  function engraving(img, params, ctx) {
    const width = img.width;
    const height = img.height;
    const scale = ctx && ctx.scale ? ctx.scale : 1;
    const out = new Uint8ClampedArray(width * height * 4);
    const ink = hexToRgb(params.ink || '#141414');
    const paper = hexToRgb(params.paper || '#FBF6EC');
    const density = clamp(finiteOr(params.line_density, 12), 1, 400);
    const spacing = Math.max(1.5, (120 / density) * scale);
    const angle1 = finiteOr(params.angle_primary, 45) * Math.PI / 180;
    const angle2 = finiteOr(params.angle_secondary, 135) * Math.PI / 180;
    const crosshatch = clamp(finiteOr(params.crosshatch, 0.35), 0, 1);
    const strokeWidth = clamp(finiteOr(params.stroke_width, 1.2), 0.05, 12);
    const contrast = clamp(finiteOr(params.contrast, 0.25), -1, 1);
    const threshold = clamp(finiteOr(params.threshold, 0.55), 0, 1);
    const texture = clamp(finiteOr(params.texture, 0.2), 0, 1);
    const direction = params.direction || 'luminance';
    const lumaField = lumaPlane(img);
    const cos1 = Math.cos(angle1);
    const sin1 = Math.sin(angle1);
    const cos2 = Math.cos(angle2);
    const sin2 = Math.sin(angle2);
    const gain = clamp(strokeWidth / 1.2, 0.2, 6);
    const centreX = width * 0.5;
    const centreY = height * 0.5;
    const toneOffset = (1 - threshold) * 0.6;
    const span = Math.max(0.22, threshold * 0.8);
    const half = spacing * 0.5;

    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const p = y * width + x;
        let tone = clamp(1 - lumaField[p], 0, 1);
        tone = clamp((tone - 0.5) * (1 + contrast * 1.8) + 0.5, 0, 1);
        if (direction === 'reverse') tone = 1 - tone;
        const tone2 = smoothstep(clamp((tone - toneOffset) / span, 0, 1));
        const wobble = (hash01(x, y, 17) - 0.5) * texture * 3.2;
        // 5% волосяная линия остаётся и в самых светлых местах: доска процарапана
        // по всей площади, поэтому «дыр» без штриха в гравюре не бывает.
        const halfWidth = half * clamp(0.05 + tone2 * gain, 0, 1.02);
        let distance1;
        if (direction === 'radial') {
          const dx = x + 0.5 - centreX;
          const dy = y + 0.5 - centreY;
          const radius = Math.sqrt(dx * dx + dy * dy);
          const spokes = Math.max(6, (2 * Math.PI * radius) / spacing);
          const u = (Math.atan2(dy, dx) / (2 * Math.PI)) * spokes;
          distance1 = Math.abs(u - Math.round(u)) * spacing;
        } else {
          const u = (x * cos1 + y * sin1) / spacing;
          distance1 = Math.abs(u - Math.round(u)) * spacing;
        }
        const cover1 = clamp(halfWidth - distance1 + wobble + 0.5, 0, 1);
        const weight = crosshatch * clamp((tone2 - 0.3) / 0.7, 0, 1);
        let cover2 = 0;
        if (weight > 0.01) {
          const u2 = (x * cos2 + y * sin2) / spacing + 0.37;
          const distance2 = Math.abs(u2 - Math.round(u2)) * spacing;
          const half2 = half * clamp(tone2 * gain * weight, 0, 1);
          cover2 = clamp(half2 - distance2 + wobble + 0.5, 0, 1);
        }
        const cover = clamp(1 - (1 - cover1) * (1 - cover2 * 0.9), 0, 1);
        const i = p * 4;
        out[i] = paper[0] + (ink[0] - paper[0]) * cover;
        out[i + 1] = paper[1] + (ink[1] - paper[1]) * cover;
        out[i + 2] = paper[2] + (ink[2] - paper[2]) * cover;
        out[i + 3] = img.data[i + 3];
      }
    }
    return { width, height, data: out };
  }

  // ------------------------------------------------------- Растр: радиальный
  // Полярная решётка: кольца на radius*frequency, точки по кольцу с шагом,
  // равным радиальному, поэтому точки круглые; radial_strength сводит решётку
  // к чистым кольцам.
  function halftoneRadial(img, params, ctx) {
    const width = img.width;
    const height = img.height;
    const out = new Uint8ClampedArray(width * height * 4);
    const ink = hexToRgb(params.ink || '#111111');
    const paper = hexToRgb(params.paper || '#F7F4EC');
    const invert = Boolean(params.invert);
    const cx = clamp(finiteOr(params.center_x, 0.5), 0, 1) * width;
    const cy = clamp(finiteOr(params.center_y, 0.5), 0, 1) * height;
    const frequency = Math.max(0.5, finiteOr(params.frequency, 16));
    const rotation = finiteOr(params.rotation, 0) * Math.PI / 180;
    const radialStrength = clamp(finiteOr(params.radial_strength, 1), 0, 1);
    const shape = params.dot_shape || 'round';
    const contrast = clamp(finiteOr(params.contrast, 0), -1, 1);
    const dotScale = clamp(finiteOr(params.dot_size, 1), 0.05, 6);
    const ref = Math.max(1, 0.5 * Math.min(width, height));
    const cellPx = ref / frequency;
    const angularWeight = 0.45 + 0.55 * (1 - radialStrength);
    const tonePlane = boxBlurPlane(lumaPlane(img), width, height, Math.max(1, Math.round(cellPx * 0.4)));
    const twoPi = Math.PI * 2;

    for (let y = 0; y < height; y += 1) {
      const dy = y + 0.5 - cy;
      for (let x = 0; x < width; x += 1) {
        const dx = x + 0.5 - cx;
        const radius = Math.sqrt(dx * dx + dy * dy) / ref;
        let angle = Math.atan2(dy, dx) - rotation;
        if (angle < 0) angle += twoPi;
        const radialPhase = radius * frequency;
        const ring = Math.round(radialPhase);
        const radialFrac = radialPhase - ring;
        const cells = Math.max(3, Math.round(twoPi * radius * frequency));
        const stagger = (Math.abs(ring) % 2) ? 0.5 : 0;
        const angularPhase = (angle / twoPi) * cells + stagger;
        const angularFrac = angularPhase - Math.round(angularPhase);
        const angular = angularFrac * angularWeight;
        const distance = Math.sqrt(radialFrac * radialFrac + angular * angular);
        const p = y * width + x;
        let tone = clamp(1 - tonePlane[p], 0, 1);
        tone = clamp((tone - 0.5) * (1 + contrast * 1.5) + 0.5, 0, 1);
        if (invert) tone = 1 - tone;
        const dotRadius = 0.62 * dotScale * Math.sqrt(tone);
        let cover;
        if (shape === 'square') {
          cover = clamp((dotRadius - Math.max(Math.abs(radialFrac), Math.abs(angular))) * cellPx + 0.5, 0, 1);
        } else if (shape === 'diamond') {
          cover = clamp((dotRadius - (Math.abs(radialFrac) + Math.abs(angular)) * 0.72) * cellPx + 0.5, 0, 1);
        } else if (shape === 'line') {
          cover = clamp((dotRadius - Math.abs(radialFrac)) * cellPx + 0.5, 0, 1);
        } else {
          cover = clamp((dotRadius - distance) * cellPx + 0.5, 0, 1);
        }
        const i = p * 4;
        out[i] = paper[0] + (ink[0] - paper[0]) * cover;
        out[i + 1] = paper[1] + (ink[1] - paper[1]) * cover;
        out[i + 2] = paper[2] + (ink[2] - paper[2]) * cover;
        out[i + 3] = img.data[i + 3];
      }
    }
    return { width, height, data: out };
  }

  // ------------------------------------------------- Печать: многокрасочная ризо
  // Каждая краска — свой растр со своим углом, частотой и сдвигом приводки;
  // плотность берётся из субтрактивного разделения CMY(+K).
  function risoMulti(img, params, ctx) {
    const width = img.width;
    const height = img.height;
    const scale = ctx && ctx.scale ? ctx.scale : 1;
    const out = new Uint8ClampedArray(width * height * 4);
    const channels = Math.round(clamp(finiteOr(params.channels, 3), 2, 4));
    const cell = Math.max(2, finiteOr(params.frequency, 8) * scale);
    const density = clamp(finiteOr(params.ink_density, 0.85), 0, 1);
    const regX = finiteOr(params.registration_x, 1) * scale;
    const regY = finiteOr(params.registration_y, 0.6) * scale;
    const paper = hexToRgb(params.paper || '#F7F2E7');
    const grain = clamp(finiteOr(params.grain, 0.2), 0, 1);
    const seed = Math.round(finiteOr(params.seed, 11));
    const inkKeys = ['ink1', 'ink2', 'ink3', 'ink4'];
    const angleKeys = ['angle1', 'angle2', 'angle3', 'angle4'];
    const fallbackInks = ['#FF48B0', '#0078BF', '#FFE800', '#1A1A1A'];
    const cos = new Float32Array(4);
    const sin = new Float32Array(4);
    const inkScale = new Float32Array(12);
    for (let channel = 0; channel < 4; channel += 1) {
      const angle = finiteOr(params[angleKeys[channel]], 0) * Math.PI / 180;
      cos[channel] = Math.cos(angle);
      sin[channel] = Math.sin(angle);
      const rgb = hexToRgb(params[inkKeys[channel]] || fallbackInks[channel]);
      inkScale[channel * 3] = 1 - rgb[0] / 255;
      inkScale[channel * 3 + 1] = 1 - rgb[1] / 255;
      inkScale[channel * 3 + 2] = 1 - rgb[2] / 255;
    }
    const source = img.data;
    const tone = new Float32Array(4);

    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const i = (y * width + x) * 4;
        const c = 1 - source[i] / 255;
        const m = 1 - source[i + 1] / 255;
        const yellow = 1 - source[i + 2] / 255;
        const black = Math.min(c, m, yellow);
        if (channels === 2) {
          tone[0] = Math.max(c, m, yellow);
          tone[1] = black;
        } else if (channels === 3) {
          tone[0] = c;
          tone[1] = m;
          tone[2] = yellow;
        } else {
          tone[0] = c;
          tone[1] = m;
          tone[2] = yellow;
          tone[3] = black;
        }
        let r = paper[0];
        let g = paper[1];
        let b = paper[2];
        for (let channel = 0; channel < channels; channel += 1) {
          const amount = tone[channel];
          if (amount <= 0.002) continue;
          const ox = regX * channel;
          const oy = regY * channel;
          const u = ((x + ox) * cos[channel] + (y + oy) * sin[channel]) / cell;
          const v = (-(x + ox) * sin[channel] + (y + oy) * cos[channel]) / cell;
          const du = u - Math.floor(u) - 0.5;
          const dv = v - Math.floor(v) - 0.5;
          const distance = Math.sqrt(du * du + dv * dv);
          const radius = Math.sqrt(clamp(amount * density, 0, 1)) * 0.72;
          const cover = clamp((radius - distance) * cell + 0.5, 0, 1);
          if (cover <= 0) continue;
          r *= 1 - cover * inkScale[channel * 3];
          g *= 1 - cover * inkScale[channel * 3 + 1];
          b *= 1 - cover * inkScale[channel * 3 + 2];
        }
        const speck = (hash01(x, y, seed) - 0.5) * grain * 26;
        out[i] = clamp(r + speck, 0, 255);
        out[i + 1] = clamp(g + speck, 0, 255);
        out[i + 2] = clamp(b + speck, 0, 255);
        out[i + 3] = source[i + 3];
      }
    }
    return { width, height, data: out };
  }

  // ------------------------------------------------------------------ Узор: мурэ
  // Две синусоиды по повёрнутым осям, интерференция умножается на яркость.
  function moire(img, params, ctx) {
    const width = img.width;
    const height = img.height;
    const scale = ctx && ctx.scale ? ctx.scale : 1;
    const out = new Uint8ClampedArray(width * height * 4);
    const source = img.data;
    const angleA = finiteOr(params.angle_a, 30) * Math.PI / 180;
    const angleB = finiteOr(params.angle_b, 34) * Math.PI / 180;
    const freqA = Math.max(0.5, finiteOr(params.frequency_a, 14));
    const freqB = Math.max(0.5, finiteOr(params.frequency_b, 15));
    const zoom = clamp(finiteOr(params.scale, 1), 0.05, 8);
    const periodA = Math.max(2, (500 / freqA) * scale * zoom);
    const periodB = Math.max(2, (500 / freqB) * scale * zoom);
    const phase = (((finiteOr(params.phase, 0) % 360) + 360) % 360) * Math.PI / 180;
    const contrast = clamp(finiteOr(params.contrast, 0.6), 0, 1);
    const amplitude = clamp(finiteOr(params.amplitude, 0.7), 0, 1);
    const mode = params.blend || 'multiply';
    const cosA = Math.cos(angleA);
    const sinA = Math.sin(angleA);
    const cosB = Math.cos(angleB);
    const sinB = Math.sin(angleB);
    const kA = (Math.PI * 2) / periodA;
    const kB = (Math.PI * 2) / periodB;

    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const a = 0.5 + 0.5 * Math.sin((x * cosA + y * sinA) * kA);
        const b = 0.5 + 0.5 * Math.sin((x * cosB + y * sinB) * kB + phase);
        let field = blendValue(a, b, mode);
        field = clamp((field - 0.5) * (1 + contrast * 1.5) + 0.5, 0, 1);
        const factor = 1 - amplitude + 2 * amplitude * field;
        const i = (y * width + x) * 4;
        out[i] = clamp(source[i] * factor, 0, 255);
        out[i + 1] = clamp(source[i + 1] * factor, 0, 255);
        out[i + 2] = clamp(source[i + 2] * factor, 0, 255);
        out[i + 3] = source[i + 3];
      }
    }
    return { width, height, data: out };
  }

  // ------------------------------------------------------------ Печать: фактура
  // Многооктавные волокна вдоль seeded-направления, мелкое зерно, пятна и
  // общий тон листа; накладывается умножением, сила ограничивает вклад.
  function paperTexture(img, params, ctx) {
    const width = img.width;
    const height = img.height;
    const scale = ctx && ctx.scale ? ctx.scale : 1;
    const out = new Uint8ClampedArray(width * height * 4);
    const source = img.data;
    const fibreScale = clamp(finiteOr(params.fiber_scale, 2), 0.1, 32);
    const grain = clamp(finiteOr(params.grain, 0.35), 0, 1);
    const roughness = clamp(finiteOr(params.roughness, 0.4), 0, 1);
    const stains = clamp(finiteOr(params.stains, 0.15), 0, 1);
    const contrast = clamp(finiteOr(params.contrast, 0), -1, 1);
    const brightness = clamp(finiteOr(params.brightness, 0.04), -0.5, 0.5);
    const colour = hexToRgb(params.color || '#EFE6D3');
    const seed = Math.round(finiteOr(params.seed, 5));
    const strength = clamp(finiteOr(params.strength, 0.6), 0, 1);
    if (strength <= 0) return clone(img);
    const direction = makeRng(seed)() * Math.PI;
    const cos = Math.cos(direction);
    const sin = Math.sin(direction);
    const fibreCell = Math.max(1, fibreScale * scale * 2.4);
    const fibre = noiseField(width, height, seed, fibreCell, 2);
    // Пятна — низкая частота: считаем редкую сетку и растягиваем билинейно.
    const blotches = fillNoiseField(
      new Float32Array(width * height), width, height, seed + 313,
      Math.max(6, Math.min(width, height) * 0.12), 2
    );
    const tintR = colour[0] / 255;
    const tintG = colour[1] / 255;
    const tintB = colour[2] / 255;

    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const i = (y * width + x) * 4;
        const fibreValue = fibre(x * cos + y * sin, (-x * sin + y * cos) * 5.5);
        const blotch = blotches[y * width + x];
        const speck = hash01(x, y, seed);
        let shade = 1
          + (fibreValue - 0.5) * (0.22 + roughness * 0.35)
          + (blotch - 0.55) * stains * 0.5
          + (speck - 0.5) * grain * 0.24
          + brightness;
        shade = clamp(1 + (shade - 1) * (1 + contrast * 1.5), 0.2, 1.7);
        out[i] = clamp(source[i] * mix(1, tintR * shade, strength), 0, 255);
        out[i + 1] = clamp(source[i + 1] * mix(1, tintG * shade, strength), 0, 255);
        out[i + 2] = clamp(source[i + 2] * mix(1, tintB * shade, strength), 0, 255);
        out[i + 3] = source[i + 3];
      }
    }
    return { width, height, data: out };
  }

  // --------------------------------------------------------- Печать: растекание
  // Граница краски/бумаги по Sobel, наружу — дистанционное затухание (chamfer),
  // рваный край от волокон бумаги, мягкий размытый слой только у растекания.
  function inkBleed(img, params, ctx) {
    const width = img.width;
    const height = img.height;
    const scale = ctx && ctx.scale ? ctx.scale : 1;
    const out = new Uint8ClampedArray(width * height * 4);
    const source = img.data;
    const spread = Math.max(0.5, clamp(finiteOr(params.spread, 3), 0, 40) * scale);
    const amount = clamp(finiteOr(params.amount, 0.5), 0, 1);
    const threshold = clamp(finiteOr(params.threshold, 0.5), 0, 1);
    const edgeSoftness = clamp(finiteOr(params.edge_softness, 0.5), 0, 1);
    const absorption = clamp(finiteOr(params.absorption, 0.4), 0, 1);
    const texture = clamp(finiteOr(params.texture, 0.3), 0, 1);
    const blur = Math.max(0, finiteOr(params.blur, 1) * scale);
    const seed = Math.round(finiteOr(params.seed, 9));
    const total = width * height;
    const lumaField = lumaPlane(img);
    const inkPlane = new Float32Array(total);
    const edgeWidth = Math.max(0.02, 0.5 * (0.15 + edgeSoftness));
    for (let p = 0; p < total; p += 1) {
      const dark = 1 - lumaField[p];
      inkPlane[p] = smoothstep(clamp((dark - (1 - threshold)) / edgeWidth + 0.5, 0, 1));
    }
    const inkEdges = sobelMagnitude(inkPlane, width, height);
    const distance = new Float32Array(total).fill(1e6);
    // Затравка только по тёмным кромкам: плавный градиент неба тоже даёт
    // заметную кромку по Собелю, и растекание от неё рисовало поперечную
    // тёмную полосу через весь кадр.
    for (let p = 0; p < total; p += 1) {
      if (inkEdges[p] > 0.12 && inkPlane[p] > 0.55) distance[p] = 0;
    }
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const p = y * width + x;
        let best = distance[p];
        if (x > 0 && distance[p - 1] + 1 < best) best = distance[p - 1] + 1;
        if (y > 0 && distance[p - width] + 1 < best) best = distance[p - width] + 1;
        distance[p] = best;
      }
    }
    for (let y = height - 1; y >= 0; y -= 1) {
      for (let x = width - 1; x >= 0; x -= 1) {
        const p = y * width + x;
        let best = distance[p];
        if (x + 1 < width && distance[p + 1] + 1 < best) best = distance[p + 1] + 1;
        if (y + 1 < height && distance[p + width] + 1 < best) best = distance[p + width] + 1;
        distance[p] = best;
      }
    }
    const bleed = new Float32Array(total);
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const p = y * width + x;
        const distanceValue = distance[p] >= 1e6
          ? 1e6
          : distance[p] + (hash01(x, y, seed) - 0.5) * 2 * (0.5 + texture * 1.8);
        const reach = smoothstep(clamp(1 - distanceValue / spread, 0, 1));
        // Краска растекается от краски: в светлых участках без соседней
        // краски подтёк не появляется.
        bleed[p] = reach * amount * (0.25 + 0.75 * inkPlane[p]);
        inkPlane[p] *= 1 - absorption * 0.55;
      }
    }
    const bled = blur > 0.4 ? boxBlurPlane(bleed, width, height, Math.max(1, Math.round(blur))) : bleed;
    for (let p = 0, i = 0; p < total; p += 1, i += 4) {
      // Тон источника задаёт плотность краски, но не заливает кадр: без этого
      // множителя обычная фотография на значениях по умолчанию уходила в
      // почти чёрное пятно (замер: mean 26 вместо 60, 79 % пикселей темнее 30).
      const inkStrength = 0.3 + 0.55 * amount;
      const alpha = clamp(Math.max(inkPlane[p] * inkStrength, bled[p] * 0.9), 0, 1);
      const keep = 1 - alpha * 0.92;
      out[i] = source[i] * keep;
      out[i + 1] = source[i + 1] * keep;
      out[i + 2] = source[i + 2] * keep;
      out[i + 3] = source[i + 3];
    }
    return { width, height, data: out };
  }

  // -------------------------------------------------------- Цвет: карта градиента
  // Яркость → 256-битная LUT из опорных точек; битый градиент падает на дефолт.
  function gradientMap(img, params) {
    const width = img.width;
    const height = img.height;
    const out = new Uint8ClampedArray(width * height * 4);
    const source = img.data;
    const stops = parseGradientStops(params.gradient);
    const lut = buildGradientLut(stops, (params.interpolation || 'smooth') !== 'linear');
    const blend = clamp(finiteOr(params.blend, 1), 0, 1);
    const contrast = clamp(finiteOr(params.contrast, 0), -1, 1);
    const brightness = clamp(finiteOr(params.brightness, 0), -0.5, 0.5);
    const reverse = Boolean(params.reverse);
    for (let p = 0, i = 0; p < width * height; p += 1, i += 4) {
      let light = luma(source[i], source[i + 1], source[i + 2]);
      light = clamp((light - 0.5) * (1 + contrast * 1.5) + 0.5 + brightness, 0, 1);
      if (reverse) light = 1 - light;
      const index = Math.round(light * 255) * 3;
      out[i] = mix(source[i], lut[index], blend);
      out[i + 1] = mix(source[i + 1], lut[index + 1], blend);
      out[i + 2] = mix(source[i + 2], lut[index + 2], blend);
      out[i + 3] = source[i + 3];
    }
    return { width, height, data: out };
  }

  // ---------------------------------------------------------------- Цвет: кривые
  // Мастер-кривая rgb, затем кривая канала; монотонная интерполяция
  // Fritsch–Carlson гарантирует отсутствие выбросов.
  function colorCurves(img, params) {
    const width = img.width;
    const height = img.height;
    let curve = params.curve;
    if (typeof curve === 'string') {
      try { curve = JSON.parse(curve); } catch (error) { curve = null; }
    }
    if (!curve || typeof curve !== 'object') curve = {};
    const luts = curvesLuts(curve, params.interpolation === 'linear' ? 'linear' : 'monotone');
    const strength = clamp(finiteOr(params.strength, 1), 0, 1);
    if (strength <= 0) return clone(img);
    const out = new Uint8ClampedArray(width * height * 4);
    const source = img.data;
    for (let p = 0, i = 0; p < width * height; p += 1, i += 4) {
      const r = source[i];
      const g = source[i + 1];
      const b = source[i + 2];
      out[i] = mix(r, luts[0][r], strength);
      out[i + 1] = mix(g, luts[1][g], strength);
      out[i + 2] = mix(b, luts[2][b], strength);
      out[i + 3] = source[i + 3];
    }
    return { width, height, data: out };
  }

  // ----------------------------------------------- Цвет: выборочная коррекция HSL
  // Поворот тона, насыщенность и светлота взвешиваются угловым расстоянием до
  // целевого диапазона; preserve_luma возвращает исходную яркость.
  const HSL_TARGETS = {
    red: 0, orange: 30, yellow: 60, green: 120, cyan: 180, blue: 240, purple: 280, magenta: 320
  };

  function selectiveHsl(img, params) {
    const width = img.width;
    const height = img.height;
    const hueShift = clamp(finiteOr(params.hue, 0), -180, 180);
    const saturationShift = clamp(finiteOr(params.saturation, 0), -1, 1);
    const lightnessShift = clamp(finiteOr(params.lightness, 0), -1, 1);
    if (hueShift === 0 && saturationShift === 0 && lightnessShift === 0) return clone(img);
    const target = params.target || 'red';
    const all = target === 'all';
    const centre = all ? 0 : (HSL_TARGETS[target] != null ? HSL_TARGETS[target] : 0);
    const rangeWidth = clamp(finiteOr(params.range_width, 0.5), 0, 1);
    const feathering = clamp(finiteOr(params.feathering, 0.3), 0, 1);
    const inner = rangeWidth * 180;
    const feather = Math.max(feathering * 180, 1e-3);
    const preserve = params.preserve_luma !== false;
    const out = new Uint8ClampedArray(width * height * 4);
    const source = img.data;
    const hsl = [0, 0, 0];
    const rgb = [0, 0, 0];
    for (let p = 0, i = 0; p < width * height; p += 1, i += 4) {
      const r = source[i];
      const g = source[i + 1];
      const b = source[i + 2];
      rgbToHsl(r, g, b, hsl);
      let weight = 1;
      if (!all) {
        let delta = Math.abs(hsl[0] - centre);
        if (delta > 180) delta = 360 - delta;
        weight = 1 - smoothstep(clamp((delta - inner) / feather, 0, 1));
        if (weight <= 0) {
          out[i] = r;
          out[i + 1] = g;
          out[i + 2] = b;
          out[i + 3] = source[i + 3];
          continue;
        }
      }
      const hue = hsl[0] + hueShift * weight;
      const saturation = clamp(hsl[1] * (1 + saturationShift * weight), 0, 1);
      const lightness = clamp(hsl[2] + lightnessShift * weight * 0.5, 0, 1);
      hslToRgb(hue, saturation, lightness, rgb);
      let nr = rgb[0];
      let ng = rgb[1];
      let nb = rgb[2];
      if (preserve) {
        // Яркость возвращаем без клиппинга: затемняем пропорционально, а
        // осветляем подмешиванием белого — обе операции сохраняют luma точно.
        const before = luma(r, g, b) * 255;
        const after = luma(nr, ng, nb) * 255;
        if (after > before + 1e-3) {
          const gain = before / after;
          nr *= gain;
          ng *= gain;
          nb *= gain;
        } else if (after < before - 1e-3) {
          const amount = (before - after) / Math.max(1e-3, 255 - after);
          nr += (255 - nr) * amount;
          ng += (255 - ng) * amount;
          nb += (255 - nb) * amount;
        }
      }
      out[i] = nr;
      out[i + 1] = ng;
      out[i + 2] = nb;
      out[i + 3] = source[i + 3];
    }
    return { width, height, data: out };
  }

  // ------------------------------------------------------- Геометрия: объектив
  // Обратное отображение: k1 = подушка − бочка плюс член «рыбьего глаза»;
  // билинейная выборка с политикой края, размер кадра не меняется.
  function lensDistort(img, params, ctx) {
    const width = img.width;
    const height = img.height;
    const barrel = clamp(finiteOr(params.barrel, 0.25), 0, 1);
    const pincushion = clamp(finiteOr(params.pincushion, 0), 0, 1);
    const fisheye = clamp(finiteOr(params.fisheye, 0), 0, 1);
    const cx = clamp(finiteOr(params.center_x, 0.5), 0, 1) * width;
    const cy = clamp(finiteOr(params.center_y, 0.5), 0, 1) * height;
    const radius = clamp(finiteOr(params.radius, 1), 0.01, 4);
    const zoom = clamp(finiteOr(params.scale, 1), 0.05, 10);
    const k1 = pincushion - barrel;
    if (k1 === 0 && fisheye === 0 && zoom === 1) return clone(img);
    const ref = Math.max(1, 0.5 * Math.min(width, height) * radius);
    const sample = makeSampler(img, params.edge || 'clamp', true);
    const out = new Uint8ClampedArray(width * height * 4);
    const pixel = [0, 0, 0, 0];
    const refSq = ref * ref;
    for (let y = 0; y < height; y += 1) {
      const dy = y + 0.5 - cy;
      for (let x = 0; x < width; x += 1) {
        const dx = x + 0.5 - cx;
        const r2 = (dx * dx + dy * dy) / refSq;
        const factor = 1 + k1 * r2 + fisheye * (0.9 * r2 + 0.5 * r2 * r2);
        sample(cx + (dx * factor) / zoom, cy + (dy * factor) / zoom, pixel);
        const i = (y * width + x) * 4;
        out[i] = pixel[0];
        out[i + 1] = pixel[1];
        out[i + 2] = pixel[2];
        out[i + 3] = pixel[3];
      }
    }
    return { width, height, data: out };
  }

  // ------------------------------------------------------- Геометрия: закрутка
  // Обратный полярный варп: угол * smooth-затухание по радиусу, билинейная выборка.
  function swirlDistort(img, params, ctx) {
    const width = img.width;
    const height = img.height;
    const angle = clamp(finiteOr(params.angle, 180), -720, 720) * Math.PI / 180;
    const direction = params.direction === 'ccw' ? -1 : 1;
    const falloff = clamp(finiteOr(params.falloff, 0.6), 0, 1);
    const radius = clamp(finiteOr(params.radius, 0.6), 0.001, 10);
    if (angle === 0) return clone(img);
    const cx = clamp(finiteOr(params.center_x, 0.5), 0, 1) * width;
    const cy = clamp(finiteOr(params.center_y, 0.5), 0, 1) * height;
    const ref = Math.max(1, 0.5 * Math.min(width, height) * radius);
    const sample = makeSampler(img, params.edge || 'clamp', true);
    const source = img.data;
    const out = new Uint8ClampedArray(width * height * 4);
    const pixel = [0, 0, 0, 0];
    const exponent = 1 + falloff * 3;
    for (let y = 0; y < height; y += 1) {
      const dy = y + 0.5 - cy;
      for (let x = 0; x < width; x += 1) {
        const i = (y * width + x) * 4;
        const dx = x + 0.5 - cx;
        const distance = Math.sqrt(dx * dx + dy * dy);
        const rNorm = distance / ref;
        if (rNorm >= 1 || distance < 1e-4) {
          out[i] = source[i];
          out[i + 1] = source[i + 1];
          out[i + 2] = source[i + 2];
          out[i + 3] = source[i + 3];
          continue;
        }
        const weight = Math.pow(1 - rNorm, exponent);
        const theta = Math.atan2(dy, dx) - direction * angle * weight;
        sample(cx + distance * Math.cos(theta), cy + distance * Math.sin(theta), pixel);
        out[i] = pixel[0];
        out[i + 1] = pixel[1];
        out[i + 2] = pixel[2];
        out[i + 3] = pixel[3];
      }
    }
    return { width, height, data: out };
  }

  // ------------------------------------------------- Геометрия: смещение по карте
  // Поле смещений из шума/волн/градиента яркости/радиального градиента, затем
  // варп с выбранной интерполяцией и политикой края. Нулевое поле — тождество.
  function displacement(img, params, ctx) {
    const width = img.width;
    const height = img.height;
    const scale = ctx && ctx.scale ? ctx.scale : 1;
    const horizontal = clamp(finiteOr(params.horizontal_scale, 40), -600, 600);
    const vertical = clamp(finiteOr(params.vertical_scale, 0), -600, 600);
    const kind = params.source || 'noise';
    const zoom = clamp(finiteOr(params.scale, 1), 0.05, 8);
    const blur = Math.max(0, finiteOr(params.blur, 2) * scale);
    const strength = clamp(finiteOr(params.strength, 1), 0, 2);
    const seed = Math.round(finiteOr(params.seed, 13));
    const bilinear = (params.interpolation || 'bilinear') !== 'nearest';
    if (strength <= 0 || (horizontal === 0 && vertical === 0)) return clone(img);
    const total = width * height;
    let fieldX = new Float32Array(total);
    let fieldY = new Float32Array(total);
    if (kind === 'waves') {
      const wavelength = Math.max(2, 40 * zoom * scale);
      const wave = (Math.PI * 2) / wavelength;
      for (let y = 0; y < height; y += 1) {
        for (let x = 0; x < width; x += 1) {
          const p = y * width + x;
          fieldX[p] = Math.sin((x * 0.7 + y * 0.3) * wave);
          fieldY[p] = Math.cos((x * 0.25 - y * 0.8) * wave);
        }
      }
    } else if (kind === 'image') {
      const light = lumaPlane(img);
      for (let y = 0; y < height; y += 1) {
        const upRow = clamp(y - 1, 0, height - 1) * width;
        const row = y * width;
        const downRow = clamp(y + 1, 0, height - 1) * width;
        for (let x = 0; x < width; x += 1) {
          const left = clamp(x - 1, 0, width - 1);
          const right = clamp(x + 1, 0, width - 1);
          fieldX[row + x] = clamp((light[row + right] - light[row + left]) * 3, -1, 1);
          fieldY[row + x] = clamp((light[downRow + x] - light[upRow + x]) * 3, -1, 1);
        }
      }
    } else if (kind === 'gradient') {
      for (let y = 0; y < height; y += 1) {
        const ny = ((y + 0.5) / height - 0.5) * 2;
        for (let x = 0; x < width; x += 1) {
          const p = y * width + x;
          fieldX[p] = ((x + 0.5) / width - 0.5) * 2;
          fieldY[p] = ny;
        }
      }
    } else {
      const cell = Math.max(2, 24 * zoom * scale);
      fillNoiseField(fieldX, width, height, seed, cell, 3);
      fillNoiseField(fieldY, width, height, seed + 77, cell, 3);
      for (let p = 0; p < total; p += 1) {
        fieldX[p] = (fieldX[p] - 0.5) * 2;
        fieldY[p] = (fieldY[p] - 0.5) * 2;
      }
    }
    if (blur > 0.4) {
      const radiusPx = Math.max(1, Math.round(blur));
      fieldX = boxBlurPlane(fieldX, width, height, radiusPx);
      fieldY = boxBlurPlane(fieldY, width, height, radiusPx);
    }
    const sample = makeSampler(img, params.edge || 'clamp', bilinear);
    const out = new Uint8ClampedArray(width * height * 4);
    const pixel = [0, 0, 0, 0];
    const ampX = horizontal * scale * strength;
    const ampY = vertical * scale * strength;
    for (let y = 0; y < height; y += 1) {
      const row = y * width;
      for (let x = 0; x < width; x += 1) {
        const p = row + x;
        sample(x + 0.5 + fieldX[p] * ampX, y + 0.5 + fieldY[p] * ampY, pixel);
        const i = p * 4;
        out[i] = pixel[0];
        out[i + 1] = pixel[1];
        out[i + 2] = pixel[2];
        out[i + 3] = pixel[3];
      }
    }
    return { width, height, data: out };
  }

  function parseSingleColor(hex, fallback) {
    const parsed = parseHexList(hex);
    return parsed.length ? parsed[0] : fallback;
  }

  /* ---------- C1: 5 новых алгоритмов Glitch и Halftone ---------- */

  function glitchSyncTear(img, params) {
    const w = img.width;
    const h = img.height;
    const src = img.data;
    const out = new Uint8ClampedArray(src.length);
    const amp = clamp(Number(params.amplitude) || 0, 0, 200);
    const freq = clamp(Number(params.frequency) || 4, 0.5, 48);
    const tearProb = clamp(Number(params.tear_prob) || 0, 0, 1);
    const tearH = Math.max(1, Math.round(Number(params.tear_height) || 14));
    const roll = clamp(Number(params.roll) || 0, 0, 1);
    const blanking = clamp(Number(params.blanking) || 0, 0, 1);
    const lumaJitter = clamp(Number(params.luma_jitter) || 0, 0, 1);
    const phase = Number(params.phase) || 0;
    const wrap = params.wrap !== false;
    const rng = makeRng((Number(params.seed) || 42) + Math.round(phase * 100));

    const rollOffset = Math.round(roll * h);
    const blankH = roll > 0.001 && blanking > 0.001 ? Math.max(1, Math.round(h * 0.02 * blanking)) : 0;
    const freqStep = (freq * Math.PI * 2) / Math.max(1, h);
    const ampWave = amp * 0.45;
    const ampBand = amp * 1.4;

    let bandLeft = 0;
    let bandShift = 0;
    let bandNoise = 0;

    for (let y = 0; y < h; y += 1) {
      if (bandLeft <= 0) {
        bandLeft = Math.max(1, Math.round(tearH * (0.4 + rng() * 1.2)));
        if (rng() < tearProb) {
          bandShift = (rng() * 2 - 1) * ampBand;
          bandNoise = (rng() * 2 - 1) * lumaJitter * 255;
        } else {
          bandShift = 0;
          bandNoise = (rng() * 2 - 1) * lumaJitter * 45;
        }
      }
      bandLeft -= 1;

      const srcY = (y + rollOffset) % h;
      const srcRow = srcY * w;
      const dstRow = y * w;

      if (blankH > 0 && y < blankH) {
        for (let x = 0; x < w; x += 1) {
          const di = (dstRow + x) * 4;
          out[di] = 10;
          out[di + 1] = 8;
          out[di + 2] = 12;
          out[di + 3] = src[(srcRow + x) * 4 + 3];
        }
        continue;
      }

      const dx = Math.round(Math.sin(y * freqStep + phase) * ampWave + bandShift);
      const n0 = bandNoise;
      const n1 = bandNoise * 0.85;
      const n2 = bandNoise * 1.1;

      if (wrap) {
        let shift = dx % w;
        if (shift < 0) shift += w;
        const split = w - shift;
        for (let x = 0; x < split; x += 1) {
          const di = (dstRow + x) * 4;
          const si = (srcRow + x + shift) * 4;
          out[di] = src[si] + n0;
          out[di + 1] = src[si + 1] + n1;
          out[di + 2] = src[si + 2] + n2;
          out[di + 3] = src[si + 3];
        }
        for (let x = split; x < w; x += 1) {
          const di = (dstRow + x) * 4;
          const si = (srcRow + x - split) * 4;
          out[di] = src[si] + n0;
          out[di + 1] = src[si + 1] + n1;
          out[di + 2] = src[si + 2] + n2;
          out[di + 3] = src[si + 3];
        }
      } else {
        const xStart = Math.max(0, -dx);
        const xEnd = Math.min(w, w - dx);
        for (let x = xStart; x < xEnd; x += 1) {
          const di = (dstRow + x) * 4;
          const si = (srcRow + x + dx) * 4;
          out[di] = src[si] + n0;
          out[di + 1] = src[si + 1] + n1;
          out[di + 2] = src[si + 2] + n2;
          out[di + 3] = src[si + 3];
        }
      }
    }
    return { width: w, height: h, data: out };
  }

  function glitchRgbSplit(img, params) {
    const w = img.width;
    const h = img.height;
    const src = img.data;
    const out = new Uint8ClampedArray(src.length);
    const phase = Number(params.phase) || 0;
    const cosP = Math.cos(phase);
    const sinP = Math.sin(phase);

    const rawRx = Number(params.rx) || 0;
    const rawRy = Number(params.ry) || 0;
    const rawGx = Number(params.gx) || 0;
    const rawGy = Number(params.gy) || 0;
    const rawBx = Number(params.bx) || 0;
    const rawBy = Number(params.by) || 0;

    const rx = rawRx * cosP - rawRy * sinP;
    const ry = rawRx * sinP + rawRy * cosP;
    const gx = rawGx;
    const gy = rawGy;
    const bx = rawBx * cosP - rawBy * sinP;
    const by = rawBx * sinP + rawBy * cosP;

    const prism = clamp(Number(params.prism) || 0, -0.25, 0.25);
    const mode = params.blend_mode || 'replace';
    const mix = clamp(params.mix == null ? 1 : Number(params.mix), 0, 1);
    const cx = w * 0.5;
    const cy = h * 0.5;
    const wm1 = w - 1;
    const hm1 = h - 1;
    const invMix = 1 - mix;
    const isScreen = mode === 'screen';
    const isAdd = mode === 'add';
    const isDiff = mode === 'difference';

    for (let y = 0; y < h; y += 1) {
      const dy = y - cy;
      const gy0 = y - gy;
      const igy = gy0 <= 0 ? 0 : (gy0 >= hm1 ? hm1 : (gy0 + 0.5) | 0);
      const ryBase = y - ry - dy * prism;
      const byBase = y - by + dy * prism;
      for (let x = 0; x < w; x += 1) {
        const dx = x - cx;
        const di = (y * w + x) * 4;

        const rxs = x - rx - dx * prism;
        const irx = rxs <= 0 ? 0 : (rxs >= wm1 ? wm1 : (rxs + 0.5) | 0);
        const iry = ryBase <= 0 ? 0 : (ryBase >= hm1 ? hm1 : (ryBase + 0.5) | 0);
        const sr = src[(iry * w + irx) * 4];

        const gxs = x - gx;
        const igx = gxs <= 0 ? 0 : (gxs >= wm1 ? wm1 : (gxs + 0.5) | 0);
        const sg = src[(igy * w + igx) * 4 + 1];

        const bxs = x - bx + dx * prism;
        const ibx = bxs <= 0 ? 0 : (bxs >= wm1 ? wm1 : (bxs + 0.5) | 0);
        const iby = byBase <= 0 ? 0 : (byBase >= hm1 ? hm1 : (byBase + 0.5) | 0);
        const sb = src[(iby * w + ibx) * 4 + 2];

        const br = src[di];
        const bg = src[di + 1];
        const bb = src[di + 2];
        let nr = sr;
        let ng = sg;
        let nb = sb;

        if (isScreen) {
          nr = 255 - ((255 - br) * (255 - sr)) / 255;
          ng = 255 - ((255 - bg) * (255 - sg)) / 255;
          nb = 255 - ((255 - bb) * (255 - sb)) / 255;
        } else if (isAdd) {
          nr = br * 0.4 + sr; if (nr > 255) nr = 255;
          ng = bg * 0.4 + sg; if (ng > 255) ng = 255;
          nb = bb * 0.4 + sb; if (nb > 255) nb = 255;
        } else if (isDiff) {
          nr = br > sr ? br - sr : sr - br;
          ng = bg > sg ? bg - sg : sg - bg;
          nb = bb > sb ? bb - sb : sb - bb;
        }

        out[di] = (br * invMix + nr * mix + 0.5) | 0;
        out[di + 1] = (bg * invMix + ng * mix + 0.5) | 0;
        out[di + 2] = (bb * invMix + nb * mix + 0.5) | 0;
        out[di + 3] = src[di + 3];
      }
    }
    return { width: w, height: h, data: out };
  }

  function glitchBitCorrupt(img, params) {
    const w = img.width;
    const h = img.height;
    const src = img.data;
    const out = new Uint8ClampedArray(src);
    const block = Math.max(2, Math.round(Number(params.block) || 16));
    const density = clamp(Number(params.density) || 0, 0, 1);
    const mode = params.mode || 'xor';
    const maskBits = clamp(Math.round(Number(params.mask_bits) || 85), 1, 255);
    const intensity = clamp(params.intensity == null ? 0.8 : Number(params.intensity), 0, 1);
    const phase = Number(params.phase) || 0;
    const rng = makeRng((Number(params.seed) || 77) + Math.round(phase * 100));

    for (let by = 0; by < h; by += block) {
      const yEnd = Math.min(h, by + block);
      for (let bx = 0; bx < w; bx += block) {
        if (rng() >= density) continue;
        const xEnd = Math.min(w, bx + block);
        const opRoll = rng();
        const chMask = (Math.floor(rng() * 255) ^ maskBits) & 255;

        if (mode === 'chroma_bleed') {
          let sumR = 0;
          let sumG = 0;
          let sumB = 0;
          let count = 0;
          for (let y = by; y < yEnd; y += 1) {
            for (let x = bx; x < xEnd; x += 1) {
              const i = (y * w + x) * 4;
              sumR += src[i];
              sumG += src[i + 1];
              sumB += src[i + 2];
              count += 1;
            }
          }
          const avgR = sumR / Math.max(1, count);
          const avgG = sumG / Math.max(1, count);
          const avgB = sumB / Math.max(1, count);
          for (let y = by; y < yEnd; y += 1) {
            for (let x = bx; x < xEnd; x += 1) {
              const i = (y * w + x) * 4;
              const luma = 0.299 * src[i] + 0.587 * src[i + 1] + 0.114 * src[i + 2];
              const avgL = 0.299 * avgR + 0.587 * avgG + 0.114 * avgB;
              const cr = luma + (avgR - avgL) * 1.6;
              const cg = luma + (avgG - avgL) * 1.6;
              const cb = luma + (avgB - avgL) * 1.6;
              out[i] = clamp(Math.round(src[i] * (1 - intensity) + cr * intensity), 0, 255);
              out[i + 1] = clamp(Math.round(src[i + 1] * (1 - intensity) + cg * intensity), 0, 255);
              out[i + 2] = clamp(Math.round(src[i + 2] * (1 - intensity) + cb * intensity), 0, 255);
            }
          }
          continue;
        }

        for (let y = by; y < yEnd; y += 1) {
          for (let x = bx; x < xEnd; x += 1) {
            const i = (y * w + x) * 4;
            let r = src[i];
            let g = src[i + 1];
            let b = src[i + 2];
            if (mode === 'quantize') {
              const step = Math.max(16, Math.round((maskBits / 255) * 96));
              r = Math.round(r / step) * step;
              g = Math.round(g / step) * step;
              b = Math.round(b / step) * step;
            } else if (mode === 'plane_swap') {
              if (opRoll < 0.33) { const t = r; r = g; g = b; b = t; }
              else if (opRoll < 0.66) { const t = r; r = b; b = g; g = t; }
              else { r = 255 - r; b = b ^ (maskBits & 192); }
            } else {
              r = r ^ chMask;
              g = g ^ ((chMask >> 1) | (maskBits & 64));
              b = b ^ ((chMask << 1) & 255);
            }
            out[i] = Math.round(src[i] * (1 - intensity) + r * intensity);
            out[i + 1] = Math.round(src[i + 1] * (1 - intensity) + g * intensity);
            out[i + 2] = Math.round(src[i + 2] * (1 - intensity) + b * intensity);
          }
        }
      }
    }
    return { width: w, height: h, data: out };
  }

  function halftoneConcentric(img, params) {
    const w = img.width;
    const h = img.height;
    const src = img.data;
    const out = new Uint8ClampedArray(src.length);
    const luma = lumaPlane(img);

    const pattern = params.pattern || 'concentric';
    const period = clamp(Number(params.period) || 9, 2, 80);
    const invPeriod = 1 / period;
    const angleRad = ((Number(params.angle) || 0) * Math.PI) / 180;
    const cosA = Math.cos(angleRad);
    const sinA = Math.sin(angleRad);
    const cx = clamp(params.center_x == null ? 0.5 : Number(params.center_x), 0, 1) * w;
    const cy = clamp(params.center_y == null ? 0.5 : Number(params.center_y), 0, 1) * h;
    const minW = clamp(Number(params.min_width) || 0, 0, 1);
    const maxW = clamp(params.max_width == null ? 0.92 : Number(params.max_width), minW, 1);
    const spanW = maxW - minW;
    const gamma = clamp(Number(params.contrast) || 1.1, 0.2, 4);
    const phase = Number(params.phase) || 0;
    const ink = parseSingleColor(params.ink, [25, 19, 24]);
    const paper = parseSingleColor(params.paper, [250, 244, 246]);
    const paper0 = paper[0];
    const paper1 = paper[1];
    const paper2 = paper[2];
    const dInk0 = ink[0] - paper0;
    const dInk1 = ink[1] - paper1;
    const dInk2 = ink[2] - paper2;
    const invAa = Math.max(2, period);

    // 1024-уровневый LUT для нелинейного тона: убирает Math.pow на каждый пиксель.
    const halfLut = new Float32Array(1024);
    for (let i = 0; i < 1024; i += 1) {
      halfLut[i] = minW + spanW * Math.pow(i / 1023, gamma);
    }

    const modeCode = pattern === 'spiral' ? 1 : (pattern === 'wave_lines' ? 2 : (pattern === 'diamond_grid' ? 3 : 0));
    const invTwoPi = 1 / (Math.PI * 2);
    const waveAmp = period * 0.6;

    for (let y = 0; y < h; y += 1) {
      const dy = y - cy;
      const dy2 = dy * dy;
      let rx = -cx * cosA - dy * sinA;
      let ry = -cx * sinA + dy * cosA;
      let pIdx = y * w;
      let di = pIdx * 4;

      for (let x = 0; x < w; x += 1, pIdx += 1, di += 4) {
        let waveDist;
        if (modeCode === 0) {
          const dx = x - cx;
          const u = Math.sqrt(dx * dx + dy2) * invPeriod + phase;
          const f = u - Math.floor(u) - 0.5;
          waveDist = (f < 0 ? -f : f) * 2;
        } else if (modeCode === 1) {
          const dx = x - cx;
          const u = Math.sqrt(dx * dx + dy2) * invPeriod + Math.atan2(dy, dx) * invTwoPi * 2 + phase;
          const f = u - Math.floor(u) - 0.5;
          waveDist = (f < 0 ? -f : f) * 2;
        } else if (modeCode === 2) {
          const u = (rx + Math.sin(ry * 0.08) * waveAmp) * invPeriod + phase;
          const f = u - Math.floor(u) - 0.5;
          waveDist = (f < 0 ? -f : f) * 2;
          rx += cosA;
          ry += sinA;
        } else {
          const ux = rx * invPeriod + phase;
          const uy = ry * invPeriod + phase;
          const fx = ux - Math.floor(ux) - 0.5;
          const fy = uy - Math.floor(uy) - 0.5;
          const vx = (fx < 0 ? -fx : fx) * 2;
          const vy = (fy < 0 ? -fy : fy) * 2;
          waveDist = vx < vy ? vx : vy;
          rx += cosA;
          ry += sinA;
        }

        const d = 1 - luma[pIdx];
        const lIdx = d <= 0 ? 0 : (d >= 1 ? 1023 : (d * 1023 + 0.5) | 0);
        const rawEdge = (halfLut[lIdx] - waveDist) * invAa + 0.5;
        const edge = rawEdge <= 0 ? 0 : (rawEdge >= 1 ? 1 : rawEdge);

        out[di] = (paper0 + dInk0 * edge + 0.5) | 0;
        out[di + 1] = (paper1 + dInk1 * edge + 0.5) | 0;
        out[di + 2] = (paper2 + dInk2 * edge + 0.5) | 0;
        out[di + 3] = src[di + 3];
      }
    }
    return { width: w, height: h, data: out };
  }

  function halftoneMultilayer(img, params) {
    const w = img.width;
    const h = img.height;
    const src = img.data;
    const out = new Uint8ClampedArray(src.length);
    const luma = lumaPlane(img);

    const cell1 = clamp(Number(params.cell1) || 8, 2, 48);
    const angle1 = ((Number(params.angle1) || 15) * Math.PI) / 180;
    const shape1 = params.shape1 || 'round';
    const ink1 = parseSingleColor(params.ink1, [28, 22, 48]);

    const cell2 = clamp(Number(params.cell2) || 9, 2, 48);
    const angle2 = ((Number(params.angle2) || 60) * Math.PI) / 180;
    const shape2 = params.shape2 || 'line';
    const ink2 = parseSingleColor(params.ink2, [217, 74, 124]);

    const offX = Number(params.offset_x) || 0;
    const offY = Number(params.offset_y) || 0;
    const layer3 = clamp(Number(params.layer3) || 0, 0, 1);
    const hasL3 = layer3 > 0.01;
    const dotGain = clamp(Number(params.dot_gain) || 0.08, 0, 0.45);
    const paper = parseSingleColor(params.paper, [251, 247, 242]);

    const invC1 = 1 / cell1;
    const invC2 = 1 / cell2;
    const invC3 = 1 / ((cell1 + cell2) * 0.5);

    const c1 = Math.cos(angle1) * invC1;
    const s1 = Math.sin(angle1) * invC1;
    const c2 = Math.cos(angle2) * invC2;
    const s2 = Math.sin(angle2) * invC2;
    const angle3 = ((Number(params.angle1) + Number(params.angle2)) * 0.5 + 30) * (Math.PI / 180);
    const c3 = Math.cos(angle3) * invC3;
    const s3 = Math.sin(angle3) * invC3;

    const pR = paper[0] / 255;
    const pG = paper[1] / 255;
    const pB = paper[2] / 255;
    const i1R = ink1[0] / 255;
    const i1G = ink1[1] / 255;
    const i1B = ink1[2] / 255;
    const i2R = ink2[0] / 255;
    const i2G = ink2[1] / 255;
    const i2B = ink2[2] / 255;

    function shapeCode(name) {
      if (name === 'square') return 1;
      if (name === 'diamond') return 2;
      if (name === 'line') return 3;
      if (name === 'ellipse') return 4;
      if (name === 'cross') return 5;
      return 0;
    }
    const sc1 = shapeCode(shape1);
    const sc2 = shapeCode(shape2);

    // 1024-уровневый LUT для радиусов: убирает Math.sqrt на каждый пиксель (×3 слоя).
    const rad1Lut = new Float32Array(1024);
    const rad2Lut = new Float32Array(1024);
    const rad3Lut = new Float32Array(1024);
    for (let i = 0; i < 1024; i += 1) {
      const dark = i / 1023;
      const d1 = dark > 0.15 ? (dark - 0.15) * 1.18 : 0;
      const g1 = d1 + dotGain * d1 * (1 - d1) * 2;
      rad1Lut[i] = Math.sqrt(g1 > 1.35 ? 1.35 : g1);
      const d2 = dark * 0.95;
      const g2 = d2 + dotGain * d2 * (1 - d2) * 2;
      rad2Lut[i] = Math.sqrt(g2 > 1.35 ? 1.35 : g2);
      if (hasL3) {
        const d3 = dark * layer3;
        const g3 = d3 + dotGain * d3 * (1 - d3) * 2;
        rad3Lut[i] = Math.sqrt(g3 > 1.35 ? 1.35 : g3);
      }
    }

    const baseOx3 = offX * 0.5;
    const baseOy3 = -offY * 0.5;

    for (let y = 0; y < h; y += 1) {
      let u1 = -y * s1;
      let v1 = y * c1;
      let u2 = -offX * c2 - (y - offY) * s2;
      let v2 = -offX * s2 + (y - offY) * c2;
      let u3 = baseOx3 * c3 - (y + baseOy3) * s3;
      let v3 = baseOx3 * s3 + (y + baseOy3) * c3;
      let pIdx = y * w;
      let di = pIdx * 4;

      for (let x = 0; x < w; x += 1, pIdx += 1, di += 4) {
        const d = 1 - luma[pIdx];
        const lIdx = d <= 0 ? 0 : (d >= 1 ? 1023 : (d * 1023 + 0.5) | 0);

        const fx1 = (u1 - Math.floor(u1) - 0.5) * 2;
        const fy1 = (v1 - Math.floor(v1) - 0.5) * 2;
        const r1 = rad1Lut[lIdx];
        let cov1;
        if (sc1 === 0) cov1 = fx1 * fx1 + fy1 * fy1 <= r1 * r1 ? 1 : 0;
        else if (sc1 === 1) cov1 = (fx1 < 0 ? -fx1 : fx1) <= r1 && (fy1 < 0 ? -fy1 : fy1) <= r1 ? 1 : 0;
        else if (sc1 === 2) cov1 = (fx1 < 0 ? -fx1 : fx1) + (fy1 < 0 ? -fy1 : fy1) <= r1 * 1.15 ? 1 : 0;
        else if (sc1 === 3) cov1 = (fy1 < 0 ? -fy1 : fy1) <= r1 * 0.32 ? 1 : 0;
        else if (sc1 === 4) cov1 = (fx1 * fx1) / 1.45 + fy1 * fy1 <= r1 * r1 ? 1 : 0;
        else cov1 = ((fx1 < 0 ? -fx1 : fx1) <= r1 * 0.34 || (fy1 < 0 ? -fy1 : fy1) <= r1 * 0.34) ? 1 : 0;

        const fx2 = (u2 - Math.floor(u2) - 0.5) * 2;
        const fy2 = (v2 - Math.floor(v2) - 0.5) * 2;
        const r2 = rad2Lut[lIdx];
        let cov2;
        if (sc2 === 0) cov2 = fx2 * fx2 + fy2 * fy2 <= r2 * r2 ? 1 : 0;
        else if (sc2 === 1) cov2 = (fx2 < 0 ? -fx2 : fx2) <= r2 && (fy2 < 0 ? -fy2 : fy2) <= r2 ? 1 : 0;
        else if (sc2 === 2) cov2 = (fx2 < 0 ? -fx2 : fx2) + (fy2 < 0 ? -fy2 : fy2) <= r2 * 1.15 ? 1 : 0;
        else if (sc2 === 3) cov2 = (fy2 < 0 ? -fy2 : fy2) <= r2 * 0.32 ? 1 : 0;
        else if (sc2 === 4) cov2 = (fx2 * fx2) / 1.45 + fy2 * fy2 <= r2 * r2 ? 1 : 0;
        else cov2 = ((fx2 < 0 ? -fx2 : fx2) <= r2 * 0.34 || (fy2 < 0 ? -fy2 : fy2) <= r2 * 0.34) ? 1 : 0;

        let r = pR;
        let g = pG;
        let b = pB;
        if (cov1) { r *= i1R; g *= i1G; b *= i1B; }
        if (cov2) { r *= i2R; g *= i2G; b *= i2B; }
        if (hasL3) {
          const fx3 = (u3 - Math.floor(u3) - 0.5) * 2;
          const fy3 = (v3 - Math.floor(v3) - 0.5) * 2;
          const r3 = rad3Lut[lIdx];
          if ((fx3 < 0 ? -fx3 : fx3) + (fy3 < 0 ? -fy3 : fy3) <= r3 * 1.15) {
            r *= 0.55; g *= 0.55; b *= 0.55;
          }
          u3 += c3;
          v3 += s3;
        }

        out[di] = (r * 255 + 0.5) | 0;
        out[di + 1] = (g * 255 + 0.5) | 0;
        out[di + 2] = (b * 255 + 0.5) | 0;
        out[di + 3] = src[di + 3];

        u1 += c1;
        v1 += s1;
        u2 += c2;
        v2 += s2;
      }
    }
    return { width: w, height: h, data: out };
  }

  /* ---------- C2: Общий движок материала (бумаги) и spot-красок ---------- */

  const PAPER_CACHE_MAX_ENTRIES = 6;
  const PAPER_CACHE_MAX_BYTES = 96 * 1024 * 1024;
  const paperFieldCache = new Map();
  let paperFieldCacheBytes = 0;

  // Детерминированное поле волокон и шероховатости бумаги [0..1] (0.5 — нейтрально).
  // При paperInfluence <= 0 не строится и не влияет на результат.
  // Использует тригонометрическую факторизацию по X/Y и ограниченный LRU-кэш.
  function buildPaperField(w, h, seed, fiberScale, roughness) {
    const seedNum = Number(seed) || 19;
    const scale = clamp(Number(fiberScale) || 1, 0.3, 6);
    const rough = clamp(Number(roughness) || 0.4, 0, 1);
    const cacheKey = `${w}x${h}|${seedNum}|${scale.toFixed(4)}|${rough.toFixed(4)}`;
    const cached = paperFieldCache.get(cacheKey);
    if (cached) {
      paperFieldCache.delete(cacheKey);
      paperFieldCache.set(cacheKey, cached);
      return cached;
    }

    const len = w * h;
    const field = new Float32Array(len);
    let rngVal = (seedNum + 313) >>> 0;
    const nextRand = () => {
      rngVal += 0x6D2B79F5;
      let t = rngVal;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };

    const f1 = 0.09 / scale;
    const f2 = 0.23 / scale;
    const ph1 = nextRand() * Math.PI * 2;
    const ph2 = nextRand() * Math.PI * 2;

    const sinX1 = new Float64Array(w);
    const cosX1 = new Float64Array(w);
    const sinX2 = new Float64Array(w);
    const cosX2 = new Float64Array(w);
    for (let x = 0; x < w; x += 1) {
      const a1 = x * f1;
      const a2 = x * f2;
      sinX1[x] = Math.sin(a1);
      cosX1[x] = Math.cos(a1);
      sinX2[x] = Math.sin(a2);
      cosX2[x] = Math.cos(a2);
    }

    for (let y = 0; y < h; y += 1) {
      const sy = Math.sin(y * f1 + ph1);
      const cy = Math.cos(y * f2 + ph2);
      const syArg = sy * 1.4;
      const cSy = 0.25 * Math.cos(syArg);
      const sSy = 0.25 * Math.sin(syArg);
      const y2Arg = y * f2 + cy;
      const cY2 = 0.15 * Math.cos(y2Arg);
      const sY2 = 0.15 * Math.sin(y2Arg);
      const row = y * w;
      for (let x = 0; x < w; x += 1) {
        const fiber = 0.5 + sinX1[x] * cSy + cosX1[x] * sSy + cosX2[x] * cY2 - sinX2[x] * sY2;
        rngVal += 0x6D2B79F5;
        let t = rngVal;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        const grain = (((t ^ (t >>> 14)) >>> 0) / 4294967296 - 0.5) * rough;
        const v = fiber + grain;
        field[row + x] = v < 0 ? 0 : (v > 1 ? 1 : v);
      }
    }

    if (field.byteLength <= PAPER_CACHE_MAX_BYTES) {
      while (
        paperFieldCache.size >= PAPER_CACHE_MAX_ENTRIES ||
        (paperFieldCacheBytes + field.byteLength > PAPER_CACHE_MAX_BYTES && paperFieldCache.size > 0)
      ) {
        const oldestKey = paperFieldCache.keys().next().value;
        const oldest = paperFieldCache.get(oldestKey);
        paperFieldCache.delete(oldestKey);
        paperFieldCacheBytes -= oldest ? oldest.byteLength : 0;
      }
      paperFieldCache.set(cacheKey, field);
      paperFieldCacheBytes += field.byteLength;
    }
    return field;
  }

  // Субтрактивно-прозрачное нанесение spot-краски на основу с учётом overprint.
  function mixSpotInk(baseR, baseG, baseB, inkR, inkG, inkB, cov, opacity, overprint) {
    const a = cov * opacity;
    if (a <= 0.001) return [baseR, baseG, baseB];
    const multR = baseR * inkR;
    const multG = baseG * inkG;
    const multB = baseB * inkB;
    const overR = baseR * (1 - a) + multR * a;
    const overG = baseG * (1 - a) + multG * a;
    const overB = baseB * (1 - a) + multB * a;
    const opqR = baseR * (1 - a) + inkR * a;
    const opqG = baseG * (1 - a) + inkG * a;
    const opqB = baseB * (1 - a) + inkB * a;
    return [
      opqR * (1 - overprint) + overR * overprint,
      opqG * (1 - overprint) + overG * overprint,
      opqB * (1 - overprint) + overB * overprint
    ];
  }

  /* ---------- C2: 4 новых алгоритма Printmaking Studio ---------- */

  function printScreenPrint(img, params) {
    const w = img.width;
    const h = img.height;
    const src = img.data;
    const out = new Uint8ClampedArray(src.length);
    const luma = lumaPlane(img);

    const meshFreq = clamp(Number(params.mesh_freq) || 6, 2, 32);
    const meshAngle = ((Number(params.mesh_angle) || 22) * Math.PI) / 180;
    const density = clamp(params.ink_density == null ? 0.9 : Number(params.ink_density), 0, 1.5);
    const opacity = clamp(params.ink_opacity == null ? 0.92 : Number(params.ink_opacity), 0, 1);
    const edgeSoft = clamp(Number(params.edge_softness) || 0.25, 0.02, 1);
    const spread = clamp(Number(params.ink_spread) || 0.15, 0, 0.8);
    const covVar = clamp(Number(params.coverage_var) || 0.2, 0, 1);
    const sqDir = params.squeegee_dir || 'horizontal';
    const sqPress = clamp(params.squeegee_pressure == null ? 0.75 : Number(params.squeegee_pressure), 0.1, 1);
    const paperInf = clamp(params.paper_influence == null ? 0.35 : Number(params.paper_influence), 0, 1);
    const spot = parseSingleColor(params.spot_color, [217, 74, 124]);
    const spot2 = parseSingleColor(params.spot_color2, [26, 30, 54]);
    const paper = parseSingleColor(params.paper, [249, 244, 238]);
    const seed = Number(params.seed) || 101;

    const paperField = paperInf > 0.01 ? buildPaperField(w, h, seed, 1.2, covVar * 0.6) : null;
    const rng = makeRng(seed + 7);
    const invMesh = 1 / meshFreq;
    const cA = Math.cos(meshAngle) * invMesh;
    const sA = Math.sin(meshAngle) * invMesh;

    const pR = paper[0] / 255;
    const pG = paper[1] / 255;
    const pB = paper[2] / 255;
    const s1R = spot[0] / 255;
    const s1G = spot[1] / 255;
    const s1B = spot[2] / 255;
    const s2R = spot2[0] / 255;
    const s2G = spot2[1] / 255;
    const s2B = spot2[2] / 255;

    // Профиль давления ракеля вдоль хода прохода (имитация неравномерного прохода)
    const sqLen = sqDir === 'vertical' ? w : h;
    const sqProfile = new Float32Array(sqLen);
    let sqAcc = 0;
    for (let i = 0; i < sqLen; i += 1) {
      sqAcc = sqAcc * 0.88 + (rng() - 0.5) * 0.24;
      sqProfile[i] = clamp(sqPress + sqAcc * covVar, 0.15, 1.15);
    }

    const invSoft = 1 / Math.max(0.04, edgeSoft);
    for (let y = 0; y < h; y += 1) {
      let u = -y * sA;
      let v = y * cA;
      let pIdx = y * w;
      let di = pIdx * 4;
      const sqY = sqDir === 'horizontal' ? sqProfile[y] : 1;

      for (let x = 0; x < w; x += 1, pIdx += 1, di += 4) {
        const dark = 1 - luma[pIdx];
        const sq = sqDir === 'vertical' ? sqProfile[x] : sqY;
        const pTex = paperField ? (paperField[pIdx] - 0.5) * paperInf * 0.45 : 0;

        // Сетка трафарета: пропуск краски через ячейки сетки
        const fu = u - Math.floor(u) - 0.5;
        const fv = v - Math.floor(v) - 0.5;
        const absU = fu < 0 ? -fu : fu;
        const absV = fv < 0 ? -fv : fv;
        const meshHole = 1 - (absU > absV ? absU : absV) * (1.2 - spread * 0.6);
        const rawMask = (meshHole + spread * 0.45) * sq + pTex;
        const meshMask = rawMask <= 0 ? 0 : (rawMask >= 1 ? 1 : rawMask);

        // Двухступенчатое трафаретное разделение: светло-средние -> spot1, глубокие тени -> spot2
        const raw1 = (dark - 0.18) * invSoft * density * meshMask;
        const cov1 = raw1 <= 0 ? 0 : (raw1 >= 1 ? 1 : raw1);
        const raw2 = (dark - 0.55) * invSoft * density * meshMask;
        const cov2 = raw2 <= 0 ? 0 : (raw2 >= 1 ? 1 : raw2);

        let r = pR;
        let g = pG;
        let b = pB;
        if (cov1 > 0.002) {
          const a1 = cov1 * opacity;
          r = r * (1 - a1) + s1R * a1;
          g = g * (1 - a1) + s1G * a1;
          b = b * (1 - a1) + s1B * a1;
        }
        if (cov2 > 0.002) {
          const a2 = cov2 * opacity;
          const mR = r * s2R;
          const mG = g * s2G;
          const mB = b * s2B;
          r = r * (1 - a2) + mR * a2;
          g = g * (1 - a2) + mG * a2;
          b = b * (1 - a2) + mB * a2;
        }
        if (paperField) {
          const texTint = 1 + (paperField[pIdx] - 0.5) * paperInf * 0.14;
          r *= texTint;
          g *= texTint;
          b *= texTint;
        }

        out[di] = (r * 255 + 0.5) | 0;
        out[di + 1] = (g * 255 + 0.5) | 0;
        out[di + 2] = (b * 255 + 0.5) | 0;
        out[di + 3] = src[di + 3];
        u += cA;
        v += sA;
      }
    }
    return { width: w, height: h, data: out };
  }

  function printEtching(img, params) {
    const w = img.width;
    const h = img.height;
    const src = img.data;
    const out = new Uint8ClampedArray(src.length);
    const luma = lumaPlane(img);

    const bite = clamp(params.acid_bite == null ? 0.65 : Number(params.acid_bite), 0.1, 1.5);
    const spacing = clamp(Number(params.line_spacing) || 5, 2, 24);
    const contourWeight = clamp(params.contour_follow == null ? 0.65 : Number(params.contour_follow), 0, 1);
    const aquatint = clamp(params.aquatint == null ? 0.35 : Number(params.aquatint), 0, 1);
    const crossThresh = clamp(params.cross_threshold == null ? 0.45 : Number(params.cross_threshold), 0.05, 0.95);
    const paperInf = clamp(params.paper_influence == null ? 0.3 : Number(params.paper_influence), 0, 1);
    const ink = parseSingleColor(params.ink, [30, 24, 22]);
    const paper = parseSingleColor(params.paper, [246, 240, 228]);
    const seed = Number(params.seed) || 55;

    const paperField = paperInf > 0.01 ? buildPaperField(w, h, seed, 1.0, 0.35) : null;
    let rngVal = (seed + 19) >>> 0;
    const useAquatint = aquatint > 0.01;
    const aqMul = aquatint * 0.85;
    const aqVal = aquatint * 0.65;
    const p0 = paper[0];
    const p1 = paper[1];
    const p2 = paper[2];
    const d0 = ink[0] - p0;
    const d1 = ink[1] - p1;
    const d2 = ink[2] - p2;

    const invSp = 1 / spacing;
    const c1 = Math.cos(Math.PI / 6) * invSp;
    const s1 = Math.sin(Math.PI / 6) * invSp;
    const c2 = Math.cos(-Math.PI / 3) * invSp;
    const s2 = Math.sin(-Math.PI / 3) * invSp;

    for (let y = 0; y < h; y += 1) {
      const ym = y > 0 ? y - 1 : 0;
      const yp = y < h - 1 ? y + 1 : h - 1;
      const row = y * w;
      const rowM = ym * w;
      const rowP = yp * w;
      let u1 = -y * s1;
      let u2 = -y * s2;
      let pIdx = row;
      let di = pIdx * 4;

      for (let x = 0; x < w; x += 1, pIdx += 1, di += 4) {
        const xm = x > 0 ? x - 1 : 0;
        const xp = x < w - 1 ? x + 1 : w - 1;
        const gx = luma[row + xp] - luma[row + xm];
        const gy = luma[rowP + x] - luma[rowM + x];
        const grad = Math.sqrt(gx * gx + gy * gy);
        const rawDark = (1 - luma[pIdx]) * bite;
        const dark = rawDark <= 0 ? 0 : (rawDark >= 1 ? 1 : rawDark);

        // Контурное травление краёв + два перекрёстных штриха + зерно акватинты
        const edgeInk = grad * 2.8 * contourWeight;
        const fu1 = u1 - Math.floor(u1) - 0.5;
        const f1 = (fu1 < 0 ? -fu1 : fu1) * 2;
        const h1 = f1 < dark * 0.85 ? 1 : 0;

        let h2 = 0;
        if (dark > crossThresh) {
          const fu2 = u2 - Math.floor(u2) - 0.5;
          const f2 = (fu2 < 0 ? -fu2 : fu2) * 2;
          if (f2 < (dark - crossThresh) * 1.4) h2 = 1;
        }

        let aq = 0;
        if (useAquatint) {
          rngVal += 0x6D2B79F5;
          let t = rngVal;
          t = Math.imul(t ^ (t >>> 15), t | 1);
          t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
          const rv = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
          if (rv < dark * aqMul) aq = aqVal;
        }
        const pMod = paperField ? (paperField[pIdx] - 0.5) * paperInf * 0.25 : 0;
        const hMix = h1 * 0.72 + h2 * 0.45;
        let rawCov = edgeInk > hMix ? edgeInk : hMix;
        if (aq > rawCov) rawCov = aq;
        rawCov -= pMod;
        const cov = rawCov <= 0 ? 0 : (rawCov >= 1 ? 1 : rawCov);

        out[di] = (p0 + d0 * cov + 0.5) | 0;
        out[di + 1] = (p1 + d1 * cov + 0.5) | 0;
        out[di + 2] = (p2 + d2 * cov + 0.5) | 0;
        out[di + 3] = src[di + 3];
        u1 += c1;
        u2 += c2;
      }
    }
    return { width: w, height: h, data: out };
  }

  function printLinocut(img, params) {
    const w = img.width;
    const h = img.height;
    const src = img.data;
    const out = new Uint8ClampedArray(src.length);
    const luma = lumaPlane(img);

    const mode = params.carve_mode || 'linocut';
    const thresh = clamp(params.threshold == null ? 0.5 : Number(params.threshold), 0.1, 0.9);
    const angleRad = ((Number(params.carving_dir) || 35) * Math.PI) / 180;
    const detail = clamp(params.detail == null ? 0.65 : Number(params.detail), 0.1, 1);
    const rough = clamp(params.edge_roughness == null ? 0.35 : Number(params.edge_roughness), 0, 1);
    const strokeW = clamp(Number(params.stroke_width) || 5, 2, 24);
    const coverage = clamp(params.ink_coverage == null ? 0.92 : Number(params.ink_coverage), 0.1, 1);
    const contrast = clamp(params.contrast == null ? 1.25 : Number(params.contrast), 0.5, 2.5);
    const paperInf = clamp(params.paper_influence == null ? 0.3 : Number(params.paper_influence), 0, 1);
    const ink = parseSingleColor(params.ink, [20, 18, 22]);
    const paper = parseSingleColor(params.paper, [247, 242, 234]);
    const seed = Number(params.seed) || 33;

    const paperField = buildPaperField(w, h, seed, 1.1, 0.45);
    const invStroke = 1 / strokeW;
    const cA = Math.cos(angleRad) * invStroke;
    const sA = Math.sin(angleRad) * invStroke;
    const p0 = paper[0];
    const p1 = paper[1];
    const p2 = paper[2];
    const d0 = ink[0] - p0;
    const d1 = ink[1] - p1;
    const d2 = ink[2] - p2;

    const detailMul = detail * 2.2;
    const gougeStrength = mode === 'experimental_carving' ? 0.55 : (mode === 'woodcut_gouge' ? 0.35 : 0.22);
    const isRoughRelief = mode === 'rough_relief';
    const paperMul = paperInf * 0.16;

    for (let y = 0; y < h; y += 1) {
      const ym = y > 0 ? y - 1 : 0;
      const yp = y < h - 1 ? y + 1 : h - 1;
      const row = y * w;
      const rowM = ym * w;
      const rowP = yp * w;
      let u = -y * sA;
      let pIdx = row;
      let di = pIdx * 4;

      for (let x = 0; x < w; x += 1, pIdx += 1, di += 4) {
        const xm = x > 0 ? x - 1 : 0;
        const xp = x < w - 1 ? x + 1 : w - 1;
        const lCenter = luma[pIdx];
        const localAvg = (luma[rowM + x] + luma[rowP + x] + luma[row + xm] + luma[row + xp]) * 0.25;
        const highPass = (lCenter - localAvg) * detailMul;
        const rawVal = (lCenter - 0.5) * contrast + 0.5 + highPass;
        const val = rawVal <= 0 ? 0 : (rawVal >= 1 ? 1 : rawVal);

        // Направленные следы резца (gouge grooves) в светлых вырезанных участках
        const pTex = paperField[pIdx];
        let inkAmt = 0;

        if (val <= thresh) {
          const edgeDist = thresh - val;
          const jitter = (pTex - 0.5) * rough * 0.25;
          const rawInk = (edgeDist + 0.08 + jitter) * 8;
          inkAmt = (rawInk <= 0 ? 0 : (rawInk >= 1 ? 1 : rawInk)) * coverage;
          if (isRoughRelief && pTex <= 0.28) {
            inkAmt *= 0.45;
          }
        } else {
          // Остаточные следы резца на вырезанном фоне
          const rawNear = 1 - (val - thresh) * 3.2;
          const nearTone = rawNear <= 0 ? 0 : (rawNear >= 1 ? 1 : rawNear);
          const cutLimit = nearTone * gougeStrength + (pTex - 0.5) * rough * 0.25;
          if (cutLimit > 0) {
            const gougeWave = Math.sin(u * 6.283185307179586 + pTex * 3.5) * 0.5 + 0.5;
            if (gougeWave < cutLimit) {
              inkAmt = coverage * 0.78;
            }
          }
        }

        const pMod = 1 + (pTex - 0.5) * paperMul;
        const rOut = (p0 + d0 * inkAmt) * pMod;
        const gOut = (p1 + d1 * inkAmt) * pMod;
        const bOut = (p2 + d2 * inkAmt) * pMod;
        out[di] = rOut <= 0 ? 0 : (rOut >= 255 ? 255 : rOut);
        out[di + 1] = gOut <= 0 ? 0 : (gOut >= 255 ? 255 : gOut);
        out[di + 2] = bOut <= 0 ? 0 : (bOut >= 255 ? 255 : bOut);
        out[di + 3] = src[di + 3];
        u += cA;
      }
    }
    return { width: w, height: h, data: out };
  }

  function printLetterpress(img, params) {
    const w = img.width;
    const h = img.height;
    const src = img.data;
    const out = new Uint8ClampedArray(src.length);
    const luma = lumaPlane(img);

    const pressure = clamp(params.pressure == null ? 0.75 : Number(params.pressure), 0.1, 1.5);
    const pressVar = clamp(params.pressure_var == null ? 0.25 : Number(params.pressure_var), 0, 1);
    const deboss = clamp(params.deboss == null ? 0.65 : Number(params.deboss), 0, 1.5);
    const edgeHalo = clamp(params.edge_halo == null ? 0.5 : Number(params.edge_halo), 0, 1);
    const thresh = clamp(params.threshold == null ? 0.52 : Number(params.threshold), 0.15, 0.9);
    const paperInf = clamp(params.paper_influence == null ? 0.45 : Number(params.paper_influence), 0, 1);
    const ink = parseSingleColor(params.ink, [34, 24, 28]);
    const paper = parseSingleColor(params.paper, [247, 241, 232]);
    const seed = Number(params.seed) || 88;

    const paperField = (paperInf > 0.01 || pressVar > 0.01)
      ? buildPaperField(w, h, seed, 1.4, 0.35 + pressVar * 0.3)
      : null;
    const pR = paper[0] / 255;
    const pG = paper[1] / 255;
    const pB = paper[2] / 255;
    const dR = ink[0] / 255 - pR;
    const dG = ink[1] / 255 - pG;
    const dB = ink[2] / 255 - pB;
    const debossMul = deboss * 0.22;
    const haloMul = edgeHalo * 0.65;
    const pressVarMul = pressVar * 0.8;
    const paperInkMul = paperInf * 0.2;
    const paperShadeMul = paperInf * 0.14;

    for (let y = 0; y < h; y += 1) {
      const ym = y > 0 ? y - 1 : 0;
      const yp = y < h - 1 ? y + 1 : h - 1;
      const rowM = ym * w;
      const rowP = yp * w;
      let pIdx = y * w;
      let di = pIdx * 4;

      for (let x = 0; x < w; x += 1, pIdx += 1, di += 4) {
        const xm = x > 0 ? x - 1 : 0;
        const xp = x < w - 1 ? x + 1 : w - 1;
        const pTex = paperField ? paperField[pIdx] : 0.5;
        const pDiff = pTex - 0.5;

        // Маска печатной формы (клише) и градиент её края для тиснения (deboss)
        const rF = (thresh - luma[pIdx]) * 6.5;
        const form = rF <= 0 ? 0 : (rF >= 1 ? 1 : rF);
        const rTL = (thresh - luma[rowM + xm]) * 6.5;
        const formTL = rTL <= 0 ? 0 : (rTL >= 1 ? 1 : rTL);
        const rBR = (thresh - luma[rowP + xp]) * 6.5;
        const formBR = rBR <= 0 ? 0 : (rBR >= 1 ? 1 : rBR);
        const relief = (formTL - formBR) * debossMul;

        // Выдавливание краски к краям клише (squash / edge halo)
        const edgeBand = form * (1 - form) * 4;
        const rLP = pressure + pDiff * pressVarMul;
        const localPress = rLP <= 0.05 ? 0.05 : (rLP >= 1.3 ? 1.3 : rLP);
        const rCov = form * (0.78 * localPress + edgeBand * haloMul) - pDiff * paperInkMul;
        const inkCov = rCov <= 0 ? 0 : (rCov >= 1 ? 1 : rCov);

        const r = pR + dR * inkCov;
        const g = pG + dG * inkCov;
        const b = pB + dB * inkCov;

        const shade255 = (1 + relief + pDiff * paperShadeMul) * 255;
        out[di] = r * shade255;
        out[di + 1] = g * shade255;
        out[di + 2] = b * shade255;
        out[di + 3] = src[di + 3];
      }
    }
    return { width: w, height: h, data: out };
  }

  /* ---------- C3: Общая система Stroke Field и 5 алгоритмов Illustration Studio ---------- */

  const STROKE_CACHE_MAX_ENTRIES = 2;
  const STROKE_CACHE_MAX_BYTES = 256 * 1024 * 1024;
  const strokeFieldCache = new Map();
  let strokeFieldCacheBytes = 0;

  // 2048-элементная LUT таблица для sin(2*PI*t) в [0..1) — ускоряет генерацию штрихов в C3.
  const SIN_LUT_2048 = (() => {
    const arr = new Float32Array(2048);
    const step = (Math.PI * 2) / 2048;
    for (let i = 0; i < 2048; i += 1) arr[i] = Math.sin(i * step);
    return arr;
  })();

  function fastSinTurns(turns) {
    const idx = ((turns - Math.floor(turns)) * 2048) | 0;
    return SIN_LUT_2048[idx & 2047];
  }

  // Быстрый 1D сепарабельный box-blur с O(1) на пиксель (используется для многомасштабного анализа и тензора структуры).
  function boxBlurSeparable(src, w, h, radius, tmpOut, dstOut) {
    const r = Math.max(1, radius | 0);
    const inv = 1 / (2 * r + 1);
    const wm1 = w - 1;
    const hm1 = h - 1;

    for (let y = 0; y < h; y += 1) {
      const row = y * w;
      let acc = src[row] * (r + 1);
      for (let k = 1; k <= r; k += 1) {
        acc += src[row + (k < w ? k : wm1)];
      }
      for (let x = 0; x < w; x += 1) {
        tmpOut[row + x] = acc * inv;
        const xAdd = x + r + 1;
        const xSub = x - r;
        acc += src[row + (xAdd < w ? xAdd : wm1)] - src[row + (xSub >= 0 ? xSub : 0)];
      }
    }

    for (let x = 0; x < w; x += 1) {
      let acc = tmpOut[x] * (r + 1);
      for (let k = 1; k <= r; k += 1) {
        acc += tmpOut[(k < h ? k : hm1) * w + x];
      }
      for (let y = 0; y < h; y += 1) {
        dstOut[y * w + x] = acc * inv;
        const yAdd = y + r + 1;
        const ySub = y - r;
        acc += tmpOut[(yAdd < h ? yAdd : hm1) * w + x] - tmpOut[(ySub >= 0 ? ySub : 0) * w + x];
      }
    }
  }

  function lumaSignature(luma, len) {
    let h1 = 2166136261 >>> 0;
    let h2 = 3359036143 >>> 0;
    if (typeof Uint32Array !== 'undefined' && (luma.byteOffset & 3) === 0) {
      const u32 = new Uint32Array(luma.buffer, luma.byteOffset, len);
      for (let i = 0; i < len; i += 1) {
        const v = u32[i];
        h1 = Math.imul(h1 ^ v, 16777619) >>> 0;
        h2 = Math.imul(h2 ^ ((v >>> 16) ^ i), 2246822519) >>> 0;
      }
    } else {
      for (let i = 0; i < len; i += 1) {
        const v = (luma[i] * 65535) | 0;
        h1 = Math.imul(h1 ^ v, 16777619) >>> 0;
        h2 = Math.imul(h2 ^ (v + i), 2246822519) >>> 0;
      }
    }
    return `${len}:${h1}:${h2}`;
  }

  function clearAlgorithmCaches() {
    paperFieldCache.clear();
    paperFieldCacheBytes = 0;
    strokeFieldCache.clear();
    strokeFieldCacheBytes = 0;
  }

  function getAlgorithmCacheStats() {
    return {
      paperEntries: paperFieldCache.size,
      paperBytes: paperFieldCacheBytes,
      strokeEntries: strokeFieldCache.size,
      strokeBytes: strokeFieldCacheBytes
    };
  }

  // Вычисляет структуру изображения: многомасштабное сглаживание (lumaSmall, lumaMid),
  // градиент Собеля (gradMag) и касательное поле ориентации (dirX, dirY, coherence) из тензора структуры.
  function computeStrokeField(luma, w, h) {
    const len = w * h;
    const key = `${w}x${h}|${lumaSignature(luma, len)}`;
    const cached = strokeFieldCache.get(key);
    if (cached) {
      strokeFieldCache.delete(key);
      strokeFieldCache.set(key, cached);
      return cached;
    }

    const tmp = new Float32Array(len);
    const lumaSmall = new Float32Array(len);
    const lumaMid = new Float32Array(len);
    const gradMag = new Float32Array(len);
    const dirX = new Float32Array(len);
    const dirY = new Float32Array(len);
    const coherence = new Float32Array(len);

    if (w >= 2 && h >= 2) {
      boxBlurSeparable(luma, w, h, 1, tmp, lumaSmall);
      boxBlurSeparable(luma, w, h, 4, tmp, lumaMid);
    } else {
      lumaSmall.set(luma);
      lumaMid.set(luma);
    }

    const jxx = new Float32Array(len);
    const jxy = new Float32Array(len);
    const jyy = new Float32Array(len);

    for (let y = 0; y < h; y += 1) {
      const ym = y > 0 ? y - 1 : 0;
      const yp = y < h - 1 ? y + 1 : h - 1;
      const rowM = ym * w;
      const row = y * w;
      const rowP = yp * w;
      for (let x = 0; x < w; x += 1) {
        const xm = x > 0 ? x - 1 : 0;
        const xp = x < w - 1 ? x + 1 : w - 1;
        const p = row + x;
        const gx = (
          (lumaSmall[rowM + xp] - lumaSmall[rowM + xm]) +
          2 * (lumaSmall[row + xp] - lumaSmall[row + xm]) +
          (lumaSmall[rowP + xp] - lumaSmall[rowP + xm])
        ) * 0.25;
        const gy = (
          (lumaSmall[rowP + xm] - lumaSmall[rowM + xm]) +
          2 * (lumaSmall[rowP + x] - lumaSmall[rowM + x]) +
          (lumaSmall[rowP + xp] - lumaSmall[rowM + xp])
        ) * 0.25;
        gradMag[p] = Math.sqrt(gx * gx + gy * gy);
        jxx[p] = gx * gx;
        jxy[p] = gx * gy;
        jyy[p] = gy * gy;
      }
    }

    const sxx = new Float32Array(len);
    const sxy = new Float32Array(len);
    const syy = new Float32Array(len);
    if (w >= 2 && h >= 2) {
      boxBlurSeparable(jxx, w, h, 3, tmp, sxx);
      boxBlurSeparable(jxy, w, h, 3, tmp, sxy);
      boxBlurSeparable(jyy, w, h, 3, tmp, syy);
    } else {
      sxx.set(jxx);
      sxy.set(jxy);
      syy.set(jyy);
    }

    for (let i = 0; i < len; i += 1) {
      const a = sxx[i];
      const b = sxy[i];
      const c = syy[i];
      const diff = a - c;
      const disc = Math.sqrt(diff * diff + 4 * b * b);
      const sum = a + c;
      coherence[i] = sum > 1e-6 ? disc / (sum + 1e-5) : 0;
      if (disc > 1e-7) {
        // Аналитический касательный вектор (без atan2/cos/sin)
        const tx = diff >= 0 ? -2 * b : (diff - disc);
        const ty = diff >= 0 ? (diff + disc) : 2 * b;
        const n = Math.sqrt(tx * tx + ty * ty);
        if (n > 1e-8) {
          dirX[i] = tx / n;
          dirY[i] = ty / n;
        } else {
          dirX[i] = 0.70710678;
          dirY[i] = 0.70710678;
        }
      } else {
        dirX[i] = 0.70710678;
        dirY[i] = 0.70710678;
      }
    }

    const entry = { lumaSmall, lumaMid, gradMag, dirX, dirY, coherence };
    const entryBytes = len * 24;
    if (entryBytes <= STROKE_CACHE_MAX_BYTES) {
      while (
        strokeFieldCache.size >= STROKE_CACHE_MAX_ENTRIES ||
        (strokeFieldCacheBytes + entryBytes > STROKE_CACHE_MAX_BYTES && strokeFieldCache.size > 0)
      ) {
        const oldestKey = strokeFieldCache.keys().next().value;
        const oldest = strokeFieldCache.get(oldestKey);
        strokeFieldCache.delete(oldestKey);
        strokeFieldCacheBytes -= oldest ? oldest.lumaSmall.byteLength * 6 : 0;
      }
      strokeFieldCache.set(key, entry);
      strokeFieldCacheBytes += entryBytes;
    }
    return entry;
  }

  function smoothStep01(edge0, edge1, x) {
    const t = (x - edge0) / (edge1 - edge0);
    return t <= 0 ? 0 : (t >= 1 ? 1 : t * t * (3 - 2 * t));
  }

  function illustrationPenInk(img, params) {
    const w = img.width;
    const h = img.height;
    const src = img.data;
    const out = new Uint8ClampedArray(src.length);
    const luma = lumaPlane(img);
    const sf = computeStrokeField(luma, w, h);

    const style = params.style || 'fine_pen';
    const lineWeight = clamp(params.line_weight == null ? 1.15 : Number(params.line_weight), 0.3, 3.5);
    const contourStr = clamp(params.contour_strength == null ? 0.8 : Number(params.contour_strength), 0, 1.5);
    const detailLvl = clamp(params.detail_level == null ? 0.65 : Number(params.detail_level), 0, 1);
    const edgeSens = clamp(params.edge_sensitivity == null ? 0.55 : Number(params.edge_sensitivity), 0.05, 1);
    const localCon = clamp(params.local_contrast == null ? 0.5 : Number(params.local_contrast), 0, 1.5);
    const strokeDens = clamp(params.stroke_density == null ? 0.6 : Number(params.stroke_density), 0, 1.5);
    const irreg = clamp(params.line_irregularity == null ? 0.25 : Number(params.line_irregularity), 0, 1);
    const inkOpacity = clamp(params.ink_opacity == null ? 0.94 : Number(params.ink_opacity), 0.1, 1);
    const paperInf = clamp(params.paper_influence == null ? 0.25 : Number(params.paper_influence), 0, 1);
    const ink = parseSingleColor(params.ink, [22, 18, 20]);
    const paper = parseSingleColor(params.paper, [250, 246, 238]);
    const seed = Number(params.seed) || 141;

    const paperField = (paperInf > 0.01 || irreg > 0.01) ? buildPaperField(w, h, seed, 1.15, 0.35 + irreg * 0.35) : null;

    const isTech = style === 'technical_ink';
    const isComic = style === 'comic_ink';
    const isLoose = style === 'loose_illustration';

    const styleWeight = isComic ? 1.38 : (isTech ? 0.92 : (isLoose ? 1.1 : 0.85));
    const spacing = isTech ? 5.5 : (isComic ? 7.0 : (isLoose ? 6.5 : 4.8));
    const invSp = 1 / Math.max(2.2, spacing / (0.65 + strokeDens * 0.55));
    const sensScale = 0.8 + edgeSens * 3.4;

    const p0 = paper[0];
    const p1 = paper[1];
    const p2 = paper[2];
    const d0 = ink[0] - p0;
    const d1 = ink[1] - p1;
    const d2 = ink[2] - p2;

    const lSmall = sf.lumaSmall;
    const lMid = sf.lumaMid;
    const gMag = sf.gradMag;
    const dirX = sf.dirX;
    const dirY = sf.dirY;
    const coh = sf.coherence;

    const techAngle = 0.610865; // ~35 deg
    const tCos = Math.cos(techAngle);
    const tSin = Math.sin(techAngle);

    for (let y = 0; y < h; y += 1) {
      let pIdx = y * w;
      let di = pIdx * 4;
      for (let x = 0; x < w; x += 1, pIdx += 1, di += 4) {
        const l0 = luma[pIdx];
        const lM = lMid[pIdx];
        const pTex = paperField ? paperField[pIdx] : 0.5;
        const pNoise = (pTex - 0.5) * irreg;

        // 1. Primary contours (DoG + градиент + вариация толщины пера по тону и шуму)
        const dog = Math.max(0, lM - lSmall[pIdx]);
        const grad = gMag[pIdx];
        const rawEdge = (grad * sensScale + dog * (1.8 + localCon * 2.2)) * contourStr;
        const edgeThresh = 0.24 - lineWeight * styleWeight * 0.045 + pNoise * 0.12;
        const primary = smoothStep01(edgeThresh, edgeThresh + (isComic ? 0.08 : 0.18), rawEdge);

        // 2. Secondary internal details (тонкие внутренние линии из локального контраста)
        const detailBoost = (lM - l0) * (1.5 + localCon * 2.4) + dog * 1.4;
        const secondary = detailLvl > 0.01
          ? smoothStep01(0.11, 0.28, detailBoost * detailLvl * (0.7 + lineWeight * 0.3)) * 0.72
          : 0;

        // 3. Shading lines (штриховка пером вдоль формы или под фиксированным углом в technical_ink)
        const tone = clamp(1 - (l0 + (l0 - lM) * localCon * 0.55), 0, 1);
        let shade = 0;
        if (strokeDens > 0.01 && tone > 0.16) {
          const cVal = isTech ? 0 : coh[pIdx] * (isLoose ? 0.65 : 0.88);
          const ux = tCos * (1 - cVal) + dirX[pIdx] * cVal;
          const uy = tSin * (1 - cVal) + dirY[pIdx] * cVal;
          const phase = (x * ux + y * uy) * invSp + pNoise * 1.35;
          const frac = phase - Math.floor(phase) - 0.5;
          const dist = frac < 0 ? -frac : frac;
          const targetW = clamp((tone - 0.14) * strokeDens * 0.55 * lineWeight * styleWeight, 0.02, 0.44);
          const lineHit = 1 - smoothStep01(targetW * 0.65, targetW + 0.06, dist);
          const gapBreak = isLoose ? (pTex > 0.28 ? 1 : 0.25) : (pTex > 0.18 ? 1 : 0.55);
          shade = lineHit * gapBreak * clamp((tone - 0.14) * 1.4, 0, 1);
        }

        // 4. Texture strokes (перекрёстные штрихи тушью в глубоких тенях)
        let texStroke = 0;
        if (strokeDens > 0.01 && tone > 0.56) {
          const phase2 = (x * -tSin + y * tCos) * invSp * 1.18 - pNoise * 1.1;
          const frac2 = phase2 - Math.floor(phase2) - 0.5;
          const dist2 = frac2 < 0 ? -frac2 : frac2;
          const w2 = clamp((tone - 0.54) * strokeDens * 0.65 * lineWeight, 0.02, 0.42);
          texStroke = (1 - smoothStep01(w2 * 0.6, w2 + 0.06, dist2)) * 0.85;
        }

        const inkCov = clamp(
          Math.max(primary, secondary, shade, texStroke) * inkOpacity - (pTex - 0.5) * paperInf * 0.18,
          0,
          1
        );
        out[di] = p0 + d0 * inkCov;
        out[di + 1] = p1 + d1 * inkCov;
        out[di + 2] = p2 + d2 * inkCov;
        out[di + 3] = src[di + 3];
      }
    }
    return { width: w, height: h, data: out };
  }

  function illustrationCrosshatching(img, params) {
    const w = img.width;
    const h = img.height;
    const src = img.data;
    const out = new Uint8ClampedArray(src.length);
    const luma = lumaPlane(img);
    const sf = computeStrokeField(luma, w, h);

    const mode = params.hatch_mode || 'contour';
    const angle1 = ((Number(params.hatch_angle) || 35) * Math.PI) / 180;
    const angle2 = ((Number(params.secondary_angle) || -50) * Math.PI) / 180;
    const curvature = clamp(params.curvature == null ? 0.55 : Number(params.curvature), 0, 1.5);
    const spacing = clamp(Number(params.line_spacing) || 6, 2.5, 24);
    const lineWidth = clamp(params.line_width == null ? 0.42 : Number(params.line_width), 0.1, 1);
    const toneResp = clamp(params.tone_response == null ? 1.1 : Number(params.tone_response), 0.4, 2.2);
    const density = clamp(params.density == null ? 0.85 : Number(params.density), 0.1, 1.5);
    const crossStr = clamp(params.crosshatch_strength == null ? 0.72 : Number(params.crosshatch_strength), 0, 1);
    const edgePres = clamp(params.edge_preservation == null ? 0.65 : Number(params.edge_preservation), 0, 1);
    const irreg = clamp(params.irregularity == null ? 0.2 : Number(params.irregularity), 0, 1);
    const ink = parseSingleColor(params.ink, [20, 18, 22]);
    const paper = parseSingleColor(params.paper, [249, 245, 236]);
    const seed = Number(params.seed) || 212;

    const paperField = irreg > 0.01 ? buildPaperField(w, h, seed, 1.25, 0.35 + irreg * 0.4) : null;

    const c1 = Math.cos(angle1);
    const s1 = Math.sin(angle1);
    const c2 = Math.cos(angle2);
    const s2 = Math.sin(angle2);
    const invSp = 1 / spacing;

    const isParallel = mode === 'parallel';
    const isContour = mode === 'contour';
    const isCurved = mode === 'curved';
    const isDense = mode === 'dense_shading';
    const isLoose = mode === 'loose_sketch';

    const dirX = sf.dirX;
    const dirY = sf.dirY;
    const coh = sf.coherence;
    const gMag = sf.gradMag;
    const lMid = sf.lumaMid;

    const p0 = paper[0];
    const p1 = paper[1];
    const p2 = paper[2];
    const d0 = ink[0] - p0;
    const d1 = ink[1] - p1;
    const d2 = ink[2] - p2;

    const formFollowWeight = isParallel ? 0 : (isContour || isCurved ? 0.92 : (isLoose ? 0.65 : 0.78));

    for (let y = 0; y < h; y += 1) {
      let pIdx = y * w;
      let di = pIdx * 4;
      for (let x = 0; x < w; x += 1, pIdx += 1, di += 4) {
        const dark = Math.pow(clamp(1 - luma[pIdx], 0, 1), toneResp) * density;
        const pTex = paperField ? paperField[pIdx] : 0.5;
        const pShift = (pTex - 0.5) * irreg;

        // Вектор направления формы: плавная интерполяция между базовым углом и касательной тензора структуры
        const wForm = formFollowWeight * coh[pIdx];
        let ux = c1 * (1 - wForm) + dirX[pIdx] * wForm;
        let uy = s1 * (1 - wForm) + dirY[pIdx] * wForm;
        const uLen = Math.sqrt(ux * ux + uy * uy) || 1;
        ux /= uLen;
        uy /= uLen;

        // Искривление по локальной форме и кривизне (anti-moire: плавная фаза)
        const curveBend = isCurved || isContour
          ? (lMid[pIdx] - 0.5) * curvature * 2.2
          : (isLoose ? pShift * 1.4 : 0);

        const coord1 = (x * ux + y * uy) * invSp + curveBend + pShift * 0.9;
        const f1 = coord1 - Math.floor(coord1) - 0.5;
        const dist1 = f1 < 0 ? -f1 : f1;
        const w1 = clamp((dark - 0.08) * lineWidth * 1.15, 0.01, 0.46);
        const h1 = dark > 0.08 ? (1 - smoothStep01(w1 * 0.6, w1 + 0.07, dist1)) : 0;

        let h2 = 0;
        if (!isParallel && crossStr > 0.01 && dark > 0.34) {
          const vx = c2 * (1 - wForm * 0.6) - dirY[pIdx] * (wForm * 0.6);
          const vy = s2 * (1 - wForm * 0.6) + dirX[pIdx] * (wForm * 0.6);
          const coord2 = (x * vx + y * vy) * invSp - curveBend * 0.7 - pShift * 0.8;
          const f2 = coord2 - Math.floor(coord2) - 0.5;
          const dist2 = f2 < 0 ? -f2 : f2;
          const w2 = clamp((dark - 0.34) * lineWidth * 1.1, 0.01, 0.44);
          h2 = (1 - smoothStep01(w2 * 0.6, w2 + 0.07, dist2)) * crossStr;
        }

        let h3 = 0;
        if ((isDense || crossStr > 0.55) && dark > 0.62) {
          const coord3 = (x * 0.9659 + y * 0.2588) * invSp * 1.25 + pShift;
          const f3 = coord3 - Math.floor(coord3) - 0.5;
          const dist3 = f3 < 0 ? -f3 : f3;
          const w3 = clamp((dark - 0.62) * lineWidth * 1.2, 0.01, 0.44);
          h3 = (1 - smoothStep01(w3 * 0.6, w3 + 0.08, dist3)) * (isDense ? 0.9 : 0.65);
        }

        const edgeInk = edgePres > 0.01 ? clamp(gMag[pIdx] * 2.6 * edgePres, 0, 1) * 0.88 : 0;
        const looseMask = isLoose ? (pTex > 0.26 ? 1 : 0.35) : 1;
        const cov = clamp(Math.max(edgeInk, (h1 * 0.85 + h2 * 0.55 + h3 * 0.45) * looseMask), 0, 1);

        out[di] = p0 + d0 * cov;
        out[di + 1] = p1 + d1 * cov;
        out[di + 2] = p2 + d2 * cov;
        out[di + 3] = src[di + 3];
      }
    }
    return { width: w, height: h, data: out };
  }

  function illustrationGraphite(img, params) {
    const w = img.width;
    const h = img.height;
    const src = img.data;
    const out = new Uint8ClampedArray(src.length);
    const luma = lumaPlane(img);
    const sf = computeStrokeField(luma, w, h);

    const style = params.pencil_style || 'soft_graphite';
    const hardness = clamp(params.pencil_hardness == null ? 0.45 : Number(params.pencil_hardness), 0, 1);
    const pressure = clamp(params.pressure == null ? 0.78 : Number(params.pressure), 0.1, 1.5);
    const strokeScale = clamp(Number(params.stroke_scale) || 3.5, 1, 12);
    const strokeDir = ((Number(params.stroke_direction) || 38) * Math.PI) / 180;
    const density = clamp(params.graphite_density == null ? 0.82 : Number(params.graphite_density), 0.1, 1.5);
    const smudge = clamp(params.smudge == null ? 0.42 : Number(params.smudge), 0, 1);
    const grainAmt = clamp(params.grain == null ? 0.45 : Number(params.grain), 0, 1);
    const detailAmt = clamp(params.detail == null ? 0.65 : Number(params.detail), 0, 1);
    const paperInf = clamp(params.paper_influence == null ? 0.45 : Number(params.paper_influence), 0, 1);
    const ink = parseSingleColor(params.ink, [44, 44, 48]);
    const paper = parseSingleColor(params.paper, [247, 244, 238]);
    const seed = Number(params.seed) || 307;

    const isHard = style === 'hard_pencil';
    const isSoft = style === 'soft_graphite';
    const isSketch = style === 'sketch';
    const isDetailed = style === 'detailed';
    const isLoose = style === 'loose';

    const paperField = buildPaperField(w, h, seed, 0.8 + grainAmt * 0.6, 0.3 + grainAmt * 0.5);
    const cD = Math.cos(strokeDir);
    const sD = Math.sin(strokeDir);
    const invStroke = 1 / strokeScale;

    const gamma = 0.75 + hardness * 0.95 + (isHard ? 0.3 : (isSoft ? -0.15 : 0));
    const maxTone = clamp(pressure * density * (isHard ? 0.68 : (isSoft ? 1.05 : 0.9)), 0.15, 1);
    const powLut = new Float32Array(513);
    for (let i = 0; i <= 512; i += 1) powLut[i] = Math.pow(i / 512, gamma);

    const p0 = paper[0];
    const p1 = paper[1];
    const p2 = paper[2];
    const d0 = ink[0] - p0;
    const d1 = ink[1] - p1;
    const d2 = ink[2] - p2;

    const lMid = sf.lumaMid;
    const gMag = sf.gradMag;
    const dirX = sf.dirX;
    const dirY = sf.dirY;
    const coh = sf.coherence;
    const formMul = isSketch || isDetailed ? 0.55 : 0.25;
    const smudgeW = smudge * 0.55;
    const paperToothW = paperInf * 0.75 + grainAmt * 0.45;
    const edgeMul = (1.2 + detailAmt * 2.2) * (isHard || isDetailed ? 1.15 : 0.7) * 0.55;
    const paperShadeMul = paperInf * 0.1;

    for (let y = 0; y < h; y += 1) {
      let pIdx = y * w;
      let di = pIdx * 4;
      for (let x = 0; x < w; x += 1, pIdx += 1, di += 4) {
        const l0 = luma[pIdx];
        const lM = lMid[pIdx];
        const pTex = paperField[pIdx];

        // Сохранение светлых бликов (чистая бумага на ярких участках)
        const blendedLuma = l0 * (1 - smudgeW) + lM * smudgeW;
        const rawD = 1 - blendedLuma;
        const dClamped = rawD <= 0 ? 0 : (rawD >= 1 ? 1 : rawD);
        const dark = powLut[(dClamped * 512 + 0.5) | 0];
        const highlightMask = smoothStep01(0.05, 0.16, dark);

        // Направленные штрихи грифеля с учётом формы в sketch/detailed
        const formW = formMul * coh[pIdx];
        const ux = cD * (1 - formW) + dirX[pIdx] * formW;
        const uy = sD * (1 - formW) + dirY[pIdx] * formW;
        const uCoord = (x * ux + y * uy) * invStroke + (pTex - 0.5) * 0.85;
        const vCoord = (x * -uy + y * ux) * invStroke * 0.18;
        const strokeWave = fastSinTurns(uCoord + fastSinTurns(vCoord * 0.5) * 0.1114) * 0.5 + 0.5;

        // Графитовое зерно и взаимодействие с вершинами микрорельефа бумаги
        const tooth = 1 - (1 - pTex) * paperToothW;
        const strokeMod = isDetailed ? (0.65 + 0.35 * strokeWave) : (isLoose ? (0.35 + 0.65 * strokeWave) : (0.5 + 0.5 * strokeWave));
        const edgePencil = gMag[pIdx] * edgeMul;

        // Растушёванная база + слои штрихов + контурная проработка
        const smudgeLayer = dark * smudge * (0.65 + 0.35 * pTex);
        const strokeLayer = dark * strokeMod * tooth;
        const rawCov = ((smudgeLayer > strokeLayer ? smudgeLayer : strokeLayer) + edgePencil) * highlightMask * maxTone;
        const graphiteCov = rawCov <= 0 ? 0 : (rawCov >= 1 ? 1 : rawCov);

        const paperShade = 1 + (pTex - 0.5) * paperShadeMul;
        out[di] = (p0 + d0 * graphiteCov) * paperShade;
        out[di + 1] = (p1 + d1 * graphiteCov) * paperShade;
        out[di + 2] = (p2 + d2 * graphiteCov) * paperShade;
        out[di + 3] = src[di + 3];
      }
    }
    return { width: w, height: h, data: out };
  }

  function illustrationCharcoal(img, params) {
    const w = img.width;
    const h = img.height;
    const src = img.data;
    const out = new Uint8ClampedArray(src.length);
    const luma = lumaPlane(img);
    const sf = computeStrokeField(luma, w, h);

    const style = params.charcoal_style || 'rough_charcoal';
    const strokeSize = clamp(Number(params.stroke_size) || 9, 3, 28);
    const strokeDens = clamp(params.stroke_density == null ? 0.85 : Number(params.stroke_density), 0.1, 1.5);
    const darkness = clamp(params.darkness == null ? 1.15 : Number(params.darkness), 0.3, 1.8);
    const pressure = clamp(params.pressure == null ? 0.85 : Number(params.pressure), 0.1, 1.5);
    const smudgeRad = clamp(params.smudge_radius == null ? 0.65 : Number(params.smudge_radius), 0, 1);
    const grainScale = clamp(Number(params.grain_scale) || 1.8, 0.5, 5);
    const grainInt = clamp(params.grain_intensity == null ? 0.65 : Number(params.grain_intensity), 0, 1);
    const paperTex = clamp(params.paper_texture == null ? 0.55 : Number(params.paper_texture), 0, 1);
    const highlightPres = clamp(params.highlight_preservation == null ? 0.45 : Number(params.highlight_preservation), 0, 1);
    const ink = parseSingleColor(params.ink, [18, 16, 18]);
    const paper = parseSingleColor(params.paper, [244, 238, 228]);
    const seed = Number(params.seed) || 409;

    const isSoft = style === 'soft_charcoal';
    const isRough = style === 'rough_charcoal';
    const isSketch = style === 'charcoal_sketch';
    const isExpressive = style === 'expressive';

    // Два масштаба фактуры: крупное зерно угля + текстура бумаги
    const coarseField = buildPaperField(w, h, seed, grainScale * 1.6, 0.55 + grainInt * 0.4);
    const fineField = buildPaperField(w, h, seed + 97, 0.8, 0.4 + paperTex * 0.45);

    const invStroke = 1 / strokeSize;
    const p0 = paper[0];
    const p1 = paper[1];
    const p2 = paper[2];
    const d0 = ink[0] - p0;
    const d1 = ink[1] - p1;
    const d2 = ink[2] - p2;

    const lMid = sf.lumaMid;
    const gMag = sf.gradMag;
    const dirX = sf.dirX;
    const dirY = sf.dirY;

    const smudgeMix = clamp(smudgeRad * (isSoft ? 0.85 : 0.65), 0, 0.92);

    for (let y = 0; y < h; y += 1) {
      let pIdx = y * w;
      let di = pIdx * 4;
      for (let x = 0; x < w; x += 1, pIdx += 1, di += 4) {
        const l0 = luma[pIdx];
        const lM = lMid[pIdx];
        const cTex = coarseField[pIdx];
        const fTex = fineField[pIdx];

        // Субтрактивное сохранение бликов (клячка) + плотные тональные массы
        const tonalBase = l0 * (1 - smudgeMix) + lM * smudgeMix;
        const rawDark = clamp((1 - tonalBase) * darkness, 0, 1.4);
        const hiCutoff = 0.08 + highlightPres * 0.24;
        const hiMask = smoothStep01(hiCutoff * 0.5, hiCutoff + 0.14, 1 - tonalBase);

        // Широкие неоднородные мазки угля вдоль формы с разрывом края
        const uCoord = (x * dirX[pIdx] + y * dirY[pIdx]) * invStroke + (cTex - 0.5) * 1.6;
        const broadStroke = fastSinTurns(uCoord) * 0.5 + 0.5;
        const edgeBreak = (cTex * 0.65 + fTex * 0.35 - 0.5) * (isRough || isExpressive ? 0.55 : 0.3);

        const charcoalTooth = 1 - (1 - fTex) * paperTex * 0.72 - (1 - cTex) * grainInt * 0.42;
        const strokeWeight = isSketch ? (0.4 + 0.6 * broadStroke) : (isSoft ? 0.85 : (0.58 + 0.42 * broadStroke));
        const edgeMass = gMag[pIdx] * (isExpressive || isSketch ? 2.1 : 1.1) * (0.6 + cTex * 0.8);

        const mass = clamp((rawDark * pressure * strokeDens * strokeWeight + edgeMass * 0.45 + edgeBreak) * charcoalTooth, 0, 1);
        const cov = clamp(mass * hiMask, 0, 1);

        const paperShade = 1 + (fTex - 0.5) * paperTex * 0.12;
        out[di] = clamp((p0 + d0 * cov) * paperShade, 0, 255);
        out[di + 1] = clamp((p1 + d1 * cov) * paperShade, 0, 255);
        out[di + 2] = clamp((p2 + d2 * cov) * paperShade, 0, 255);
        out[di + 3] = src[di + 3];
      }
    }
    return { width: w, height: h, data: out };
  }

  function illustrationLithography(img, params) {
    const w = img.width;
    const h = img.height;
    const src = img.data;
    const out = new Uint8ClampedArray(src.length);
    const luma = lumaPlane(img);
    const sf = computeStrokeField(luma, w, h);

    const crayonTex = clamp(params.crayon_texture == null ? 0.65 : Number(params.crayon_texture), 0, 1);
    const grainAmt = clamp(params.grain == null ? 0.55 : Number(params.grain), 0, 1);
    const tuscheInt = clamp(params.tusche_intensity == null ? 0.6 : Number(params.tusche_intensity), 0, 1);
    const tonalRange = clamp(params.tonal_range == null ? 1.05 : Number(params.tonal_range), 0.4, 2);
    const strokeWeight = clamp(params.stroke_weight == null ? 1.0 : Number(params.stroke_weight), 0.3, 2.5);
    const edgeSoft = clamp(params.edge_softness == null ? 0.45 : Number(params.edge_softness), 0, 1);
    const stoneGrain = clamp(params.stone_grain == null ? 0.55 : Number(params.stone_grain), 0, 1);
    const inkDens = clamp(params.ink_density == null ? 0.92 : Number(params.ink_density), 0.1, 1.5);
    const ink = parseSingleColor(params.ink, [26, 24, 30]);
    const paper = parseSingleColor(params.paper, [246, 241, 232]);
    const seed = Number(params.seed) || 521;

    // Известняковая микрогрануляция камня + текстура жирного мелка
    const stoneField = buildPaperField(w, h, seed, 0.55 + stoneGrain * 0.45, 0.45 + grainAmt * 0.5);
    const washField = buildPaperField(w, h, seed + 173, 2.6, 0.3);

    const p0 = paper[0];
    const p1 = paper[1];
    const p2 = paper[2];
    const d0 = ink[0] - p0;
    const d1 = ink[1] - p1;
    const d2 = ink[2] - p2;

    const lMid = sf.lumaMid;
    const gMag = sf.gradMag;
    const dirX = sf.dirX;
    const dirY = sf.dirY;

    for (let y = 0; y < h; y += 1) {
      let pIdx = y * w;
      let di = pIdx * 4;
      for (let x = 0; x < w; x += 1, pIdx += 1, di += 4) {
        const l0 = luma[pIdx];
        const lM = lMid[pIdx];
        const sTex = stoneField[pIdx];
        const wTex = washField[pIdx];

        const softLuma = l0 * (1 - edgeSoft * 0.45) + lM * (edgeSoft * 0.45);
        const dark = Math.pow(clamp(1 - softLuma, 0, 1), 1 / tonalRange);

        // Жирный литографский мелок цепляется за вершины известняка (пороговое удержание краски)
        const stonePeak = sTex * (0.45 + stoneGrain * 0.55);
        const crayonHold = smoothStep01(0.18, 0.85, dark * (0.85 + crayonTex * 0.5) + (stonePeak - 0.42) * (0.35 + grainAmt * 0.55));
        const greaseLine = gMag[pIdx] * 1.9 * strokeWeight * (0.65 + sTex * 0.35);

        // Мягкие тушевые размывки (tusche washes) с плавными переходами и ореолами
        const tuscheWash = dark * tuscheInt * (0.7 + wTex * 0.55) * (1 - edgeSoft * 0.12);
        const crayonStroke = fastSinTurns((x * dirX[pIdx] + y * dirY[pIdx]) / (3.5 * strokeWeight) + sTex * 2.1) * 0.5 + 0.5;
        const crayonCov = crayonHold * (1 - crayonTex * 0.35 + crayonTex * 0.35 * crayonStroke);

        const inkCov = clamp(Math.max(crayonCov, tuscheWash, greaseLine) * inkDens, 0, 1);
        const stoneTint = 1 + (sTex - 0.5) * stoneGrain * 0.08;
        out[di] = clamp((p0 + d0 * inkCov) * stoneTint, 0, 255);
        out[di + 1] = clamp((p1 + d1 * inkCov) * stoneTint, 0, 255);
        out[di + 2] = clamp((p2 + d2 * inkCov) * stoneTint, 0, 255);
        out[di + 3] = src[di + 3];
      }
    }
    return { width: w, height: h, data: out };
  }

  const effects = {
    'dither.error_diffusion': {
      name: 'Диффузия ошибки',
      category: 'Дизеринг',
      description: 'Floyd–Steinberg и другие ядра, Riemersma по кривой Гильберта.',
      params: [
        {
          key: 'algorithm', label: 'Алгоритм', type: 'choice', default: 'floyd_steinberg',
          options: [
            ['floyd_steinberg', 'Floyd–Steinberg'],
            ['jarvis', 'Jarvis'],
            ['stucki', 'Stucki'],
            ['burkes', 'Burkes'],
            ['sierra3', 'Sierra 3'],
            ['sierra2', 'Sierra 2'],
            ['sierra_lite', 'Sierra Lite'],
            ['atkinson', 'Atkinson'],
            ['riemersma', 'Riemersma']
          ]
        },
        ...PALETTE_PARAMS,
        SPACE_PARAM,
        STRENGTH_PARAM,
        PIXEL_PARAM,
        { key: 'serpentine', label: 'Серпантин', type: 'bool', default: true }
      ],
      apply: errorDiffusion
    },
    'dither.ordered': {
      name: 'Байер', category: 'Дизеринг',
      description: 'Пороговая матрица 2×2…16×16.',
      params: [
        { key: 'matrix', label: 'Матрица', type: 'choice', default: 8, hint: 'Размер матрицы Байера: больше — мельче и ровнее точки.', options: [[2, '2×2'], [4, '4×4'], [8, '8×8'], [16, '16×16']] },
        ...PALETTE_PARAMS,
        SPACE_PARAM,
        STRENGTH_PARAM,
        PIXEL_PARAM
      ],
      apply: ordered
    },
    'dither.blue_noise': {
      name: 'Blue-noise', category: 'Дизеринг',
      description: 'Порог по маске с подавленными низкими частотами.',
      params: [...PALETTE_PARAMS, SPACE_PARAM, STRENGTH_PARAM, PIXEL_PARAM],
      apply: blueNoise
    },
    'dither.threshold': {
      name: 'Порог', category: 'Дизеринг',
      description: 'Два цвета с настраиваемой мягкостью границы.',
      params: [
        { key: 'threshold', label: 'Порог', type: 'range', default: 0.5, min: 0, max: 1, step: 0.01, hint: 'Порог отсечки: ниже — больше тёмных пикселей.' },
        { key: 'softness', label: 'Мягкость', type: 'range', default: 0, min: 0, max: 0.5, step: 0.01 },
        { key: 'ink', label: 'Чернила', type: 'color', default: '#000000' },
        { key: 'paper', label: 'Бумага', type: 'color', default: '#FFFFFF' }
      ],
      apply: threshold
    },
    'dither.random': {
      name: 'Случайный дизеринг', category: 'Дизеринг',
      description: 'Равномерный шум вместо матрицы порогов.',
      params: [...PALETTE_PARAMS, SPACE_PARAM, STRENGTH_PARAM, PIXEL_PARAM, { key: 'seed', label: 'Зерно', type: 'int', default: 1, min: 0, max: 2147483647, step: 1 }],
      apply: randomDither
    },
    'halftone.am': {
      name: 'AM-растр', category: 'Растр',
      description: 'Поворотный точечный растр с формой точки и dot gain.',
      params: [
        { key: 'cell', label: 'Ячейка, px', type: 'range', default: 8, min: 2, max: 64, step: 1, hint: 'Размер растровой ячейки: меньше — мельче точки, больше деталей.' },
        { key: 'angle', label: 'Угол, °', type: 'range', default: 45, min: 0, max: 180, step: 1, hint: 'Угол поворота растра: 45° не даёт муара на сетке пикселей.' },
        { key: 'shape', label: 'Форма', type: 'choice', default: 'round', options: SHAPES },
        { key: 'dot_gain', label: 'Dot gain', type: 'range', default: 0, min: 0, max: 1, step: 0.05 },
        { key: 'samples', label: 'Сглаживание', type: 'choice', default: 2, hint: 'Сглаживание краёв ячейки: 2–3× убирает пилообразность.', options: [[1, 'Выкл (1x)'], [2, '2x2'], [3, '3x3']] },
        { key: 'ink', label: 'Краска', type: 'color', default: '#111111' },
        { key: 'paper', label: 'Бумага', type: 'color', default: '#F7F4EC' }
      ],
      apply: halftoneAM
    },
    'halftone.cmyk': {
      name: 'CMYK-растр', category: 'Растр',
      description: 'Генерация чёрного, предел краски, четыре угла 15/75/0/45°.',
      params: [
        { key: 'cell', label: 'Ячейка, px', type: 'range', default: 10, min: 3, max: 64, step: 1 },
        { key: 'angle_c', label: 'Угол C', type: 'range', default: 15, min: 0, max: 180, step: 1 },
        { key: 'angle_m', label: 'Угол M', type: 'range', default: 75, min: 0, max: 180, step: 1 },
        { key: 'angle_y', label: 'Угол Y', type: 'range', default: 0, min: 0, max: 180, step: 1 },
        { key: 'angle_k', label: 'Угол K', type: 'range', default: 45, min: 0, max: 180, step: 1 },
        { key: 'black', label: 'Генерация чёрного', type: 'range', default: 0.7, min: 0, max: 1, step: 0.05 },
        { key: 'ink_limit', label: 'Предел краски, %', type: 'range', default: 300, min: 100, max: 400, step: 10 },
        { key: 'dot_gain', label: 'Прирост точки', type: 'range', default: 0.1, min: 0, max: 1, step: 0.05 },
        { key: 'samples', label: 'Сглаживание', type: 'choice', default: 2, hint: 'Сглаживание краёв ячейки: 2–3× убирает пилообразность.', options: [[1, 'Выкл (1x)'], [2, '2x2'], [3, '3x3']] },
        { key: 'paper', label: 'Бумага', type: 'color', default: '#FFFFFF' }
      ],
      apply: halftoneCMYK
    },
    'halftone.riso': {
      name: 'Riso: две краски', category: 'Растр',
      description: 'Две краски с раздельными растрами, сдвигом приводки и зерном.',
      params: [
        { key: 'cell', label: 'Ячейка, px', type: 'range', default: 6, min: 2, max: 48, step: 1 },
        { key: 'angle1', label: 'Угол краски 1', type: 'range', default: 15, min: 0, max: 180, step: 1 },
        { key: 'angle2', label: 'Угол краски 2', type: 'range', default: 75, min: 0, max: 180, step: 1 },
        { key: 'dot_gain', label: 'Прирост точки', type: 'range', default: 0.15, min: 0, max: 1, step: 0.02 },
        { key: 'second_density', label: 'Плотность краски 2', type: 'range', default: 0.5, min: 0, max: 1, step: 0.05 },
        { key: 'misregistration', label: 'Сдвиг приводки', type: 'range', default: 1.2, min: 0, max: 8, step: 0.2 },
        { key: 'grain', label: 'Зерно', type: 'range', default: 0.15, min: 0, max: 1, step: 0.02 },
        { key: 'ink1', label: 'Краска 1', type: 'color', default: '#E2452F' },
        { key: 'ink2', label: 'Краска 2', type: 'color', default: '#1F4E8C' },
        { key: 'paper', label: 'Бумага', type: 'color', default: '#F5EFE2' }
      ],
      apply: riso
    },
    'halftone.fm': {
      name: 'Стохастический растр (FM)', category: 'Растр',
      description: 'Blue-noise растр без углов и розетки.',
      params: [
        { key: 'dot_gain', label: 'Прирост точки', type: 'range', default: 0, min: 0, max: 1, step: 0.05 },
        { key: 'ink', label: 'Краска', type: 'color', default: '#111111' },
        { key: 'paper', label: 'Бумага', type: 'color', default: '#F7F4EC' }
      ],
      apply: halftoneFM
    },
    'halftone.shape_designer': {
      name: 'Shape Designer', category: 'Растр',
      description: 'Геометрический дизеринг: круги, квадраты, треугольники, линии и ромбы по диапазонам яркости.',
      params: [
        { key: 'mode', label: 'Режим', type: 'choice', default: 'tone_ranges', options: [['single', 'Единая форма'], ['tone_ranges', 'По диапазонам яркости']] },
        { key: 'shape', label: 'Форма', type: 'choice', default: 'circle', options: [['circle', 'Круг'], ['square', 'Квадрат'], ['triangle', 'Треугольник'], ['line', 'Линия'], ['diamond', 'Ромб']] },
        { key: 'dark_shape', label: 'Тёмные тона', type: 'choice', default: 'circle', options: [['circle', 'Круг'], ['square', 'Квадрат'], ['triangle', 'Треугольник'], ['line', 'Линия'], ['diamond', 'Ромб']] },
        { key: 'mid_shape', label: 'Средние тона', type: 'choice', default: 'square', options: [['circle', 'Круг'], ['square', 'Квадрат'], ['triangle', 'Треугольник'], ['line', 'Линия'], ['diamond', 'Ромб']] },
        { key: 'light_shape', label: 'Светлые тона', type: 'choice', default: 'line', options: [['circle', 'Круг'], ['square', 'Квадрат'], ['triangle', 'Треугольник'], ['line', 'Линия'], ['diamond', 'Ромб']] },
        { key: 'cell_size', label: 'Ячейка, px', type: 'range', default: 12, min: 4, max: 64, step: 1 },
        { key: 'density', label: 'Плотность', type: 'range', default: 1, min: 0.2, max: 2, step: 0.05 },
        { key: 'angle', label: 'Угол, °', type: 'range', default: 0, min: -180, max: 180, step: 1 },
        { key: 'min_scale', label: 'Мин. размер', type: 'range', default: 0.08, min: 0, max: 0.5, step: 0.02 },
        { key: 'max_scale', label: 'Макс. размер', type: 'range', default: 0.48, min: 0.1, max: 0.75, step: 0.02 },
        { key: 'contrast', label: 'Контраст', type: 'range', default: 1, min: 0.2, max: 3, step: 0.05 },
        { key: 'jitter', label: 'Случайный сдвиг', type: 'range', default: 0, min: 0, max: 0.45, step: 0.02 },
        { key: 'seed', label: 'Seed', type: 'int', default: 42, min: 0, max: 999999, step: 1 },
        { key: 'fg_color', label: 'Цвет фигур', type: 'color', default: '#141414' },
        { key: 'bg_color', label: 'Цвет фона', type: 'color', default: '#FFFFFF' }
      ],
      apply: shapeDesigner
    },
    'pattern.chars': {
      name: 'Печать символами', category: 'Узор', webOnly: true,
      description: 'Точечная графика из глифов 5×7: плотность символа следует за тоном.',
      params: [
        { key: 'cell', label: 'Ячейка, px', type: 'int', default: 8, min: 5, max: 16, step: 1 },
        { key: 'contrast', label: 'Контраст', type: 'range', default: 1, min: 0.5, max: 2, step: 0.1 },
        { key: 'ink', label: 'Краска', type: 'color', default: '#111111' },
        { key: 'paper', label: 'Бумага', type: 'color', default: '#F7F4EC' }
      ],
      apply: charScreen
    },
    'pattern.crosshatch': {
      name: 'Штриховка', category: 'Узор', webOnly: true,
      description: 'Гравировальная сетка линий: тёмные тона — крест, светлые — бумага.',
      params: [
        { key: 'spacing', label: 'Шаг штриховки, px', type: 'range', default: 8, min: 2, max: 40, step: 0.5 },
        { key: 'angle', label: 'Угол, °', type: 'range', default: 45, min: 0, max: 180, step: 1, hint: 'Угол поворота растра: 45° не даёт муара на сетке пикселей.' },
        { key: 'thickness', label: 'Толщина линии', type: 'range', default: 0.35, min: 0.05, max: 0.9, step: 0.05 },
        { key: 'levels', label: 'Плотность тонов', type: 'int', default: 3, min: 2, max: 4, step: 1 },
        { key: 'ink', label: 'Краска', type: 'color', default: '#111111' },
        { key: 'paper', label: 'Бумага', type: 'color', default: '#F7F4EC' }
      ],
      apply: crosshatch
    },
    'retro.scanlines': {
      name: 'Скан-линии', category: 'Retro',
      description: 'Тёмные строки с регулируемым шагом и плотностью.',
      params: [
        { key: 'spacing', label: 'Шаг, px', type: 'range', default: 4, min: 1, max: 64, step: 1 },
        { key: 'thickness', label: 'Толщина', type: 'range', default: 0.5, min: 0.02, max: 1, step: 0.02 },
        { key: 'opacity', label: 'Плотность', type: 'range', default: 0.45, min: 0, max: 1, step: 0.05 },
        { key: 'softness', label: 'Мягкость', type: 'range', default: 0.25, min: 0, max: 1, step: 0.05 },
        { key: 'phase', label: 'Сдвиг', type: 'range', default: 0, min: 0, max: 1, step: 0.01 },
        { key: 'direction', label: 'Направление', type: 'choice', default: 'horizontal', options: [['horizontal', 'Горизонтальные'], ['vertical', 'Вертикальные']] }
      ],
      apply: scanlines
    },
    'retro.crt': {
      name: 'CRT-экран', category: 'Retro',
      description: 'Скан-линии, виньетка и RGB-маска.',
      params: [
        { key: 'curvature', label: 'Изгиб', type: 'range', default: 0.28, min: 0, max: 1, step: 0.05 },
        { key: 'bloom', label: 'Свечение', type: 'range', default: 0.25, min: 0, max: 1, step: 0.05 },
        { key: 'vignette', label: 'Виньетка', type: 'range', default: 0.35, min: 0, max: 1, step: 0.05 }
      ],
      apply: crt
    },
    'retro.vhs': {
      name: 'VHS', category: 'Retro',
      description: 'Дрожание строк, хроматический сдвиг, трекинг и зерно.',
      params: [
        { key: 'jitter', label: 'Дрожание, px', type: 'range', default: 2, min: 0, max: 30, step: 0.5 },
        { key: 'chroma_bleed', label: 'Сдвиг цвета, px', type: 'range', default: 2, min: 0, max: 20, step: 1 },
        { key: 'tracking', label: 'Трекинг', type: 'range', default: 0.35, min: 0, max: 1, step: 0.01 },
        { key: 'dropout', label: 'Выпадения', type: 'range', default: 0.35, min: 0, max: 1, step: 0.05 },
        { key: 'noise', label: 'Зерно', type: 'range', default: 0.08, min: 0, max: 0.5, step: 0.01 },
        { key: 'seed', label: 'Зерно', type: 'int', default: 7, min: 0, max: 2147483647, step: 1 }
      ],
      apply: vhs
    },
    'retro.lcd': {
      name: 'LCD-экран (Game Boy)', category: 'Retro',
      description: 'Крупные пиксели DMG, сетка матрицы, послесвечение и свечение.',
      params: [
        { key: 'block', label: 'Пиксель, px', type: 'range', default: 3, min: 2, max: 24, step: 1 },
        { key: 'grid', label: 'Сетка', type: 'range', default: 0.25, min: 0, max: 1, step: 0.05 },
        { key: 'ghost', label: 'Послесвечение', type: 'range', default: 0.15, min: 0, max: 1, step: 0.05 },
        { key: 'glow', label: 'Свечение', type: 'range', default: 0.25, min: 0, max: 1, step: 0.05 }
      ],
      apply: lcd
    },
    'retro.film': {
      name: 'Плёнка 35 мм', category: 'Retro',
      description: 'Зерно по светам и теням, гало вокруг бликов, дрожание кадра, пыль и царапины.',
      params: [
        { key: 'grain', label: 'Зерно', type: 'range', default: 0.08, min: 0, max: 0.5, step: 0.01 },
        { key: 'halation', label: 'Гало', type: 'range', default: 0.3, min: 0, max: 1, step: 0.05 },
        { key: 'weave', label: 'Дрожание кадра, px', type: 'range', default: 0.8, min: 0, max: 10, step: 0.2 },
        { key: 'dust', label: 'Пыль', type: 'range', default: 0.25, min: 0, max: 1, step: 0.05 },
        { key: 'scratches', label: 'Царапины', type: 'range', default: 0.15, min: 0, max: 1, step: 0.05 },
        { key: 'fade', label: 'Выцветание', type: 'range', default: 0.12, min: 0, max: 1, step: 0.05 },
        { key: 'warmth', label: 'Тепло', type: 'range', default: 0.18, min: 0, max: 1, step: 0.05 },
        { key: 'seed', label: 'Зерно кадра', type: 'int', default: 35, min: 0, max: 2147483647, step: 1 }
      ],
      apply: film
    },
    'retro.crt_mask': {
      name: 'CRT-маска', category: 'Retro',
      description: 'Апертурная решётка RGB или слот-маска.',
      params: [
        { key: 'kind', label: 'Тип', type: 'choice', default: 'aperture', options: [['aperture', 'Апертурная'], ['slot', 'Слот-маска']] },
        { key: 'scale', label: 'Масштаб, px', type: 'range', default: 2, min: 1, max: 8, step: 1 },
        { key: 'strength', label: 'Сила', type: 'range', default: 0.45, min: 0, max: 1, step: 0.05 },
        { key: 'gain', label: 'Компенсация', type: 'range', default: 0.35, min: 0, max: 1, step: 0.05 }
      ],
      apply: crtMask
    },
    'retro.chromatic': {
      name: 'Хроматическая аберрация', category: 'Retro',
      description: 'Сдвиг или радиальное расхождение R/B.',
      params: [
        { key: 'mode', label: 'Режим', type: 'choice', default: 'shift', options: [['shift', 'Сдвиг'], ['radial', 'Радиальное']] },
        { key: 'offset', label: 'Смещение, px', type: 'range', default: 2, min: 0, max: 50, step: 0.5 },
        { key: 'angle', label: 'Угол, °', type: 'range', default: 0, min: 0, max: 360, step: 1 }
      ],
      apply: chromatic
    },
    'retro.vignette': {
      name: 'Виньетка', category: 'Retro',
      description: 'Радиальное затемнение с настраиваемым цветом краёв.',
      params: [
        { key: 'strength', label: 'Сила', type: 'range', default: 0.45, min: 0, max: 1, step: 0.05 },
        { key: 'radius', label: 'Начало', type: 'range', default: 0.55, min: 0, max: 1, step: 0.05 },
        { key: 'softness', label: 'Мягкость', type: 'range', default: 0.5, min: 0.02, max: 1.5, step: 0.05 },
        { key: 'color', label: 'Цвет краёв', type: 'color', default: '#000000' }
      ],
      apply: vignette
    },
    'retro.posterize': {
      name: 'Постеризация', category: 'Retro',
      description: 'Ограничение числа уровней на канал.',
      params: [
        { key: 'levels', label: 'Уровней', type: 'int', default: 4, min: 2, max: 32, step: 1 },
        { key: 'dither', label: 'Дизеринг', type: 'range', default: 0, min: 0, max: 0.5, step: 0.01 }
      ],
      apply: posterize
    },
    'retro.duotone': {
      name: 'Дуотон', category: 'Retro',
      description: 'Две краски по яркости.',
      params: [
        { key: 'shadow', label: 'Тени', type: 'color', default: '#14121F' },
        { key: 'highlight', label: 'Свет', type: 'color', default: '#F2E6C9' },
        { key: 'contrast', label: 'Контраст', type: 'range', default: 1, min: 0.2, max: 3, step: 0.05 },
        { key: 'gamma', label: 'Гамма', type: 'range', default: 1, min: 0.3, max: 3, step: 0.05 }
      ],
      apply: duotone
    },
    'retro.pixelate': {
      name: 'Пикселизация', category: 'Retro',
      description: 'Средний цвет блока, без «дыр» на границах.',
      params: [
        { key: 'block', label: 'Блок, px', type: 'int', default: 4, min: 2, max: 128, step: 1 },
        { key: 'mode', label: 'Режим', type: 'choice', default: 'average', options: [['average', 'Среднее'], ['nearest', 'Центр блока']] }
      ],
      apply: pixelate
    },
    'glitch.slice': {
      name: 'Slice-глитч', category: 'Glitch',
      description: 'Сдвиг случайных горизонтальных срезов.',
      params: [
        { key: 'count', label: 'Срезов', type: 'int', default: 8, min: 1, max: 200, step: 1 },
        { key: 'thickness', label: 'Толщина, px', type: 'int', default: 12, min: 1, max: 300, step: 1 },
        { key: 'offset', label: 'Сдвиг, px', type: 'int', default: 40, min: 1, max: 400, step: 1 },
        { key: 'direction', label: 'Направление', type: 'choice', default: 'horizontal', options: [['horizontal', 'Горизонтально'], ['vertical', 'Вертикально']] },
        { key: 'wrap', label: 'Заворачивать', type: 'bool', default: false },
        { key: 'seed', label: 'Зерно', type: 'int', default: 1, min: 0, max: 2147483647, step: 1 }
      ],
      apply: slice
    },
    'glitch.block_displace': {
      name: 'Смещение блоков', category: 'Glitch',
      description: 'Прямоугольные фрагменты переносятся из других мест кадра.',
      params: [
        { key: 'count', label: 'Блоков', type: 'int', default: 12, min: 1, max: 200, step: 1 },
        { key: 'block_size', label: 'Размер, px', type: 'int', default: 40, min: 4, max: 400, step: 4 },
        { key: 'offset', label: 'Смещение, px', type: 'int', default: 80, min: 1, max: 600, step: 4 },
        { key: 'wrap', label: 'Заворачивать', type: 'bool', default: true },
        { key: 'seed', label: 'Зерно', type: 'int', default: 2, min: 0, max: 2147483647, step: 1 }
      ],
      apply: blockDisplace
    },
    'glitch.channel_shift': {
      name: 'Сдвиг каналов', category: 'Glitch',
      description: 'Красный и синий каналы расходятся по X/Y.',
      params: [
        { key: 'offset', label: 'Смещение, px', type: 'range', default: 6, min: 0, max: 60, step: 0.5 },
        { key: 'angle', label: 'Угол, °', type: 'range', default: 0, min: 0, max: 360, step: 1 },
        { key: 'mode', label: 'Режим', type: 'choice', default: 'rb', options: [['rb', 'R и B'], ['r', 'Только R'], ['b', 'Только B']] }
      ],
      apply: channelShift
    },
    'glitch.noise': {
      name: 'Шум', category: 'Glitch',
      description: 'Цветной или монохромный шум с зерном.',
      params: [
        { key: 'amount', label: 'Сила', type: 'range', default: 0.08, min: 0, max: 0.5, step: 0.01 },
        { key: 'distribution', label: 'Распределение', type: 'choice', default: 'gaussian', options: [['gaussian', 'Гауссов'], ['uniform', 'Равномерный']] },
        { key: 'monochrome', label: 'Монохром', type: 'bool', default: true },
        { key: 'seed', label: 'Зерно', type: 'int', default: 3, min: 0, max: 2147483647, step: 1 }
      ],
      apply: noise
    },
    'glitch.pixel_sort': {
      name: 'Pixel sort', category: 'Glitch',
      description: 'Сортировка ярких участков строк или столбцов.',
      params: [
        { key: 'direction', label: 'Ось', type: 'choice', default: 'horizontal', options: [['horizontal', 'Горизонтально'], ['vertical', 'Вертикально']] },
        { key: 'key', label: 'Ключ', type: 'choice', default: 'luminance', options: [['luminance', 'Яркость'], ['red', 'Красный'], ['green', 'Зелёный'], ['blue', 'Синий']] },
        { key: 'low', label: 'Нижний порог', type: 'range', default: 0.1, min: 0, max: 1, step: 0.01 },
        { key: 'high', label: 'Верхний порог', type: 'range', default: 0.9, min: 0, max: 1, step: 0.01 },
        { key: 'max_length', label: 'Макс. длина', type: 'int', default: 120, min: 2, max: 2000, step: 1 },
        { key: 'reverse', label: 'По убыванию', type: 'bool', default: false }
      ],
      apply: pixelSort
    },
    'glitch.datamosh': {
      name: 'Датамош', category: 'Glitch',
      description: 'Макроблоки по вектору движения и цветовой хвост.',
      params: [
        { key: 'block', label: 'Макроблок, px', type: 'range', default: 40, min: 8, max: 160, step: 4 },
        { key: 'intensity', label: 'Смещение', type: 'range', default: 0.6, min: 0, max: 2, step: 0.05 },
        { key: 'smear', label: 'Хвост цвета', type: 'range', default: 0.6, min: 0, max: 1, step: 0.05 },
        { key: 'direction', label: 'Направление', type: 'choice', default: 'horizontal', options: [['horizontal', 'Горизонтально'], ['vertical', 'Вертикально']] },
        { key: 'seed', label: 'Зерно', type: 'int', default: 11, min: 0, max: 2147483647, step: 1 }
      ],
      apply: datamosh
    },
    'glitch.jpeg': {
      name: 'JPEG-повреждение', category: 'Glitch',
      description: 'Блочные артефакты сжатия, ringing и потерянные макроблоки.',
      params: [
        { key: 'quality', label: 'Качество', type: 'int', default: 35, min: 1, max: 95, step: 1 },
        { key: 'corruption', label: 'Повреждение', type: 'range', default: 0.006, min: 0, max: 0.08, step: 0.005 },
        { key: 'seed', label: 'Зерно', type: 'int', default: 4, min: 0, max: 2147483647, step: 1 }
      ],
      apply: jpegDamage
    },
    'color.grayscale': {
      name: 'Ч/б', category: 'Цвет',
      description: 'Яркость Rec. 709, среднее или максимум канала.',
      params: [
        { key: 'method', label: 'Метод', type: 'choice', default: 'luminance', options: [['luminance', 'Яркость Rec.709'], ['average', 'Среднее'], ['max', 'Максимум']] }
      ],
      apply: grayscale
    },
    'color.levels': {
      name: 'Уровни', category: 'Цвет', webOnly: true,
      description: 'Чёрная и белая точки растягивают диапазон, гамма двигает середину; можно править один канал.',
      params: [
        { key: 'black', label: 'Чёрная точка', type: 'range', default: 0, min: 0, max: 0.9, step: 0.01 },
        { key: 'white', label: 'Белая точка', type: 'range', default: 1, min: 0.1, max: 1, step: 0.01 },
        { key: 'gamma', label: 'Гамма', type: 'range', default: 1, min: 0.2, max: 5, step: 0.05 },
        { key: 'channel', label: 'Канал', type: 'choice', default: 'all', options: [['all', 'Все каналы'], ['r', 'Красный'], ['g', 'Зелёный'], ['b', 'Синий']] }
      ],
      apply: levels
    },
    'color.tone': {
      name: 'Тон', category: 'Цвет',
      description: 'Экспозиция, контраст, гамма и насыщенность.',
      params: [
        { key: 'exposure', label: 'Экспозиция', type: 'range', default: 0, min: -3, max: 3, step: 0.05 },
        { key: 'contrast', label: 'Контраст', type: 'range', default: 0, min: -1, max: 1, step: 0.05 },
        { key: 'gamma', label: 'Гамма', type: 'range', default: 1, min: 0.2, max: 3, step: 0.05 },
        { key: 'saturation', label: 'Насыщенность', type: 'range', default: 1, min: 0, max: 2, step: 0.05 }
      ],
      apply: tone
    },
    'color.palette': {
      name: 'Палитра', category: 'Цвет',
      description: 'Ближайший цвет палитры без дизеринга.',
      params: [Object.assign({}, PALETTE_PARAM, { default: 'cga' }), COLORS_PARAM, CUSTOM_PALETTE_PARAM, SPACE_PARAM],
      apply: paletteMap
    },
    'distort.wave': {
      name: 'Волна / линия', category: 'Distort',
      description: 'Волна или прямой сдвиг от подвижной оси: тяните линию на холсте, чтобы менять положение искажения.',
      params: [
        { key: 'axis', label: 'Ось', type: 'choice', default: 'vertical', options: [['vertical', 'Вертикальная линия'], ['horizontal', 'Горизонтальная линия']] },
        { key: 'mode', label: 'Режим', type: 'choice', default: 'wave', options: [['wave', 'Волна'], ['step', 'Сдвиг линии']] },
        { key: 'position', label: 'Положение', type: 'range', default: 0.5, min: 0, max: 1, step: 0.01 },
        { key: 'amplitude', label: 'Амплитуда, px', type: 'range', default: 14, min: 0, max: 120, step: 0.5 },
        { key: 'wavelength', label: 'Длина волны, px', type: 'range', default: 90, min: 4, max: 600, step: 1 },
        { key: 'phase', label: 'Фаза, °', type: 'range', default: 0, min: 0, max: 360, step: 1 },
        { key: 'spread', label: 'Затухание', type: 'range', default: 0.45, min: 0, max: 1, step: 0.01 }
      ],
      apply: waveLine
    },
    'print.stipple': {
      name: 'Стипплинг', category: 'Печать', webOnly: true,
      description: 'Точечный рисунок по яркости: точки крупнее и гуще там, где темнее.',
      params: [
        { key: 'dot_size', label: 'Размер точки, px', type: 'range', default: 2.2, min: 1, max: 12, step: 0.5 },
        { key: 'density', label: 'Плотность', type: 'range', default: 0.55, min: 0, max: 1, step: 0.05 },
        { key: 'spacing', label: 'Шаг сетки, px', type: 'range', default: 4, min: 1, max: 16, step: 0.5 },
        { key: 'threshold', label: 'Порог', type: 'range', default: 0.5, min: 0, max: 1, step: 0.01 },
        { key: 'contrast', label: 'Контраст', type: 'range', default: 0.2, min: -1, max: 1, step: 0.05 },
        { key: 'distribution', label: 'Распределение', type: 'choice', default: 'jitter', options: [['jitter', 'Разброс'], ['poisson', 'Пуассон'], ['grid', 'Сетка']] },
        { key: 'randomness', label: 'Случайность', type: 'range', default: 0.35, min: 0, max: 1, step: 0.05 },
        { key: 'seed', label: 'Зерно', type: 'int', default: 7, min: 0, max: 2147483647, step: 1 },
        { key: 'dot_shape', label: 'Форма точки', type: 'choice', default: 'round', options: [['round', 'Круг'], ['square', 'Квадрат'], ['diamond', 'Ромб'], ['ring', 'Кольцо']] },
        { key: 'invert', label: 'Инверсия', type: 'bool', default: false },
        { key: 'ink', label: 'Краска', type: 'color', default: '#111111' },
        { key: 'paper', label: 'Бумага', type: 'color', default: '#F6F1E6' }
      ],
      apply: stipple
    },
    'print.woodcut': {
      name: 'Ксилография', category: 'Печать', webOnly: true,
      description: 'Продольная гравюра: стамесочные штрихи с гулянием, скол кромки и выкрашивание краски.',
      params: [
        { key: 'threshold', label: 'Порог', type: 'range', default: 0.5, min: 0, max: 1, step: 0.01 },
        { key: 'contrast', label: 'Контраст', type: 'range', default: 0.3, min: -1, max: 1, step: 0.05 },
        { key: 'ink_density', label: 'Плотность краски', type: 'range', default: 0.7, min: 0, max: 1, step: 0.05 },
        { key: 'line_angle', label: 'Угол штриха, °', type: 'range', default: 45, min: 0, max: 180, step: 1 },
        { key: 'line_spacing', label: 'Шаг штриха, px', type: 'range', default: 6, min: 2, max: 24, step: 0.5 },
        { key: 'edge_strength', label: 'Кромка', type: 'range', default: 0.5, min: 0, max: 1, step: 0.05 },
        { key: 'texture', label: 'Текстура', type: 'range', default: 0.35, min: 0, max: 1, step: 0.05 },
        { key: 'seed', label: 'Зерно', type: 'int', default: 3, min: 0, max: 2147483647, step: 1 },
        { key: 'invert', label: 'Инверсия', type: 'bool', default: false },
        { key: 'ink', label: 'Краска', type: 'color', default: '#1A1614' },
        { key: 'paper', label: 'Бумага', type: 'color', default: '#F3EDE0' }
      ],
      apply: woodcut
    },
    'print.engraving': {
      name: 'Гравировка', category: 'Печать', webOnly: true,
      description: 'Резцовая гравюра: толщина линии непрерывно следует тону, крест — только в тенях.',
      params: [
        { key: 'line_density', label: 'Плотность линий', type: 'range', default: 12, min: 2, max: 40, step: 1 },
        { key: 'angle_primary', label: 'Угол 1, °', type: 'range', default: 45, min: 0, max: 180, step: 1 },
        { key: 'angle_secondary', label: 'Угол 2, °', type: 'range', default: 135, min: 0, max: 180, step: 1 },
        { key: 'crosshatch', label: 'Крест', type: 'range', default: 0.35, min: 0, max: 1, step: 0.05 },
        { key: 'stroke_width', label: 'Толщина штриха', type: 'range', default: 1.2, min: 0.5, max: 6, step: 0.1 },
        { key: 'contrast', label: 'Контраст', type: 'range', default: 0.25, min: -1, max: 1, step: 0.05 },
        { key: 'threshold', label: 'Порог', type: 'range', default: 0.55, min: 0, max: 1, step: 0.01 },
        { key: 'texture', label: 'Шероховатость', type: 'range', default: 0.2, min: 0, max: 1, step: 0.05 },
        { key: 'direction', label: 'Направление', type: 'choice', default: 'luminance', options: [['luminance', 'По яркости'], ['reverse', 'Инверсия'], ['radial', 'Радиально']] },
        { key: 'ink', label: 'Краска', type: 'color', default: '#141414' },
        { key: 'paper', label: 'Бумага', type: 'color', default: '#FBF6EC' }
      ],
      apply: engraving
    },
    'halftone.radial': {
      name: 'Радиальный растр', category: 'Растр', webOnly: true,
      description: 'Концентрические кольца точек вокруг подвижного центра, размер точки следует яркости.',
      params: [
        { key: 'center_x', label: 'Центр X', type: 'range', default: 0.5, min: 0, max: 1, step: 0.01 },
        { key: 'center_y', label: 'Центр Y', type: 'range', default: 0.5, min: 0, max: 1, step: 0.01 },
        { key: 'frequency', label: 'Частота колец', type: 'range', default: 12, min: 2, max: 80, step: 1 },
        { key: 'dot_size', label: 'Размер точки', type: 'range', default: 0.5, min: 0.2, max: 3, step: 0.05 },
        { key: 'rotation', label: 'Поворот, °', type: 'range', default: 0, min: 0, max: 360, step: 1 },
        { key: 'radial_strength', label: 'Радиальность', type: 'range', default: 1, min: 0, max: 1, step: 0.05 },
        { key: 'dot_shape', label: 'Форма точки', type: 'choice', default: 'round', options: [['round', 'Круг'], ['square', 'Квадрат'], ['diamond', 'Ромб'], ['line', 'Линия']] },
        { key: 'contrast', label: 'Контраст', type: 'range', default: 0, min: -1, max: 1, step: 0.05 },
        { key: 'invert', label: 'Инверсия', type: 'bool', default: false },
        { key: 'ink', label: 'Краска', type: 'color', default: '#111111' },
        { key: 'paper', label: 'Бумага', type: 'color', default: '#F7F4EC' }
      ],
      apply: halftoneRadial
    },
    'print.riso_multi': {
      name: 'Ризография, много красок', category: 'Печать', webOnly: true,
      description: 'До четырёх красок: своё разделение, угол растра и сдвиг приводки у каждой.',
      params: [
        { key: 'channels', label: 'Красок', type: 'choice', default: 3, options: [[2, '2 краски'], [3, '3 краски'], [4, '4 краски']] },
        { key: 'ink1', label: 'Краска 1', type: 'color', default: '#FF48B0' },
        { key: 'ink2', label: 'Краска 2', type: 'color', default: '#0078BF' },
        { key: 'ink3', label: 'Краска 3', type: 'color', default: '#FFE800' },
        { key: 'ink4', label: 'Краска 4', type: 'color', default: '#1A1A1A' },
        { key: 'angle1', label: 'Угол краски 1, °', type: 'range', default: 15, min: 0, max: 180, step: 1 },
        { key: 'angle2', label: 'Угол краски 2, °', type: 'range', default: 75, min: 0, max: 180, step: 1 },
        { key: 'angle3', label: 'Угол краски 3, °', type: 'range', default: 45, min: 0, max: 180, step: 1 },
        { key: 'angle4', label: 'Угол краски 4, °', type: 'range', default: 0, min: 0, max: 180, step: 1 },
        { key: 'frequency', label: 'Ячейка, px', type: 'range', default: 8, min: 2, max: 48, step: 1 },
        { key: 'ink_density', label: 'Плотность краски', type: 'range', default: 0.55, min: 0, max: 1, step: 0.05 },
        { key: 'registration_x', label: 'Приводка X, px', type: 'range', default: 1, min: -8, max: 8, step: 0.2 },
        { key: 'registration_y', label: 'Приводка Y, px', type: 'range', default: 0.6, min: -8, max: 8, step: 0.2 },
        { key: 'paper', label: 'Бумага', type: 'color', default: '#F7F2E7' },
        { key: 'grain', label: 'Зерно', type: 'range', default: 0.2, min: 0, max: 1, step: 0.02 },
        { key: 'seed', label: 'Зерно', type: 'int', default: 11, min: 0, max: 2147483647, step: 1 }
      ],
      apply: risoMulti
    },
    'pattern.moire': {
      name: 'Мурэ', category: 'Узор', webOnly: true,
      description: 'Наложение двух близких решёток: интерференция умножается на яркость.',
      params: [
        { key: 'angle_a', label: 'Угол A, °', type: 'range', default: 30, min: 0, max: 180, step: 1 },
        { key: 'angle_b', label: 'Угол B, °', type: 'range', default: 34, min: 0, max: 180, step: 1 },
        { key: 'frequency_a', label: 'Частота A', type: 'range', default: 14, min: 2, max: 80, step: 1 },
        { key: 'frequency_b', label: 'Частота B', type: 'range', default: 15, min: 2, max: 80, step: 1 },
        { key: 'phase', label: 'Фаза B, °', type: 'range', default: 0, min: 0, max: 360, step: 1 },
        { key: 'contrast', label: 'Контраст', type: 'range', default: 0.6, min: 0, max: 1, step: 0.05 },
        { key: 'amplitude', label: 'Амплитуда', type: 'range', default: 0.7, min: 0, max: 1, step: 0.05 },
        { key: 'scale', label: 'Масштаб решётки', type: 'range', default: 1, min: 0.2, max: 4, step: 0.01 },
        { key: 'blend', label: 'Смешивание', type: 'choice', default: 'multiply', options: [['multiply', 'Умножение'], ['overlay', 'Перекрытие'], ['screen', 'Экран']] }
      ],
      apply: moire
    },
    'print.paper': {
      name: 'Фактура бумаги', category: 'Печать', webOnly: true,
      description: 'Волокна, зерно и пятна листа; накладывается умножением на кадр.',
      params: [
        { key: 'fiber_scale', label: 'Масштаб волокон', type: 'range', default: 2, min: 0.5, max: 8, step: 0.1 },
        { key: 'grain', label: 'Зерно', type: 'range', default: 0.35, min: 0, max: 1, step: 0.05 },
        { key: 'roughness', label: 'Шероховатость', type: 'range', default: 0.4, min: 0, max: 1, step: 0.05 },
        { key: 'stains', label: 'Пятна', type: 'range', default: 0.15, min: 0, max: 1, step: 0.05 },
        { key: 'contrast', label: 'Контраст', type: 'range', default: 0, min: -1, max: 1, step: 0.05 },
        { key: 'brightness', label: 'Яркость', type: 'range', default: 0.04, min: -0.5, max: 0.5, step: 0.01 },
        { key: 'color', label: 'Цвет бумаги', type: 'color', default: '#EFE6D3' },
        { key: 'seed', label: 'Зерно', type: 'int', default: 5, min: 0, max: 2147483647, step: 1 },
        { key: 'strength', label: 'Сила', type: 'range', default: 0.6, min: 0, max: 1, step: 0.05 }
      ],
      apply: paperTexture
    },
    'print.ink_bleed': {
      name: 'Растекание краски', category: 'Печать', webOnly: true,
      description: 'Краска расползается от границы с бумагой: рваный край и мягкое пятно.',
      params: [
        { key: 'spread', label: 'Растекание, px', type: 'range', default: 1.5, min: 0, max: 12, step: 0.5 },
        { key: 'amount', label: 'Количество', type: 'range', default: 0.4, min: 0, max: 1, step: 0.05 },
        { key: 'threshold', label: 'Порог краски', type: 'range', default: 0.5, min: 0, max: 1, step: 0.01 },
        { key: 'edge_softness', label: 'Мягкость границы', type: 'range', default: 0.5, min: 0, max: 1, step: 0.05 },
        { key: 'absorption', label: 'Впитывание', type: 'range', default: 0.4, min: 0, max: 1, step: 0.05 },
        { key: 'texture', label: 'Текстура', type: 'range', default: 0.3, min: 0, max: 1, step: 0.05 },
        { key: 'blur', label: 'Размытие края, px', type: 'range', default: 1, min: 0, max: 6, step: 0.5 },
        { key: 'seed', label: 'Зерно', type: 'int', default: 9, min: 0, max: 2147483647, step: 1 }
      ],
      apply: inkBleed
    },
    'color.gradient_map': {
      name: 'Карта градиента', category: 'Цвет', webOnly: true,
      description: 'Яркость заменяется цветом по опорным точкам градиента.',
      params: [
        {
          key: 'gradient', label: 'Градиент', type: 'gradient',
          default: [{ pos: 0, color: '#0B0B12' }, { pos: 0.5, color: '#B03A5B' }, { pos: 1, color: '#F6E7C1' }]
        },
        { key: 'interpolation', label: 'Интерполяция', type: 'choice', default: 'smooth', options: [['linear', 'Линейная'], ['smooth', 'Сглаженная']] },
        { key: 'blend', label: 'Смешать с исходным', type: 'range', default: 1, min: 0, max: 1, step: 0.05 },
        { key: 'contrast', label: 'Контраст', type: 'range', default: 0, min: -1, max: 1, step: 0.05 },
        { key: 'brightness', label: 'Яркость', type: 'range', default: 0, min: -0.5, max: 0.5, step: 0.01 },
        { key: 'reverse', label: 'Обратить', type: 'bool', default: false }
      ],
      apply: gradientMap
    },
    'color.curves': {
      name: 'Кривые', category: 'Цвет', webOnly: true,
      description: 'Мастер-кривая и кривые R/G/B с монотонной интерполяцией.',
      params: [
        {
          key: 'curve', label: 'Кривые', type: 'curve',
          default: { rgb: [[0, 0], [1, 1]], r: [[0, 0], [1, 1]], g: [[0, 0], [1, 1]], b: [[0, 0], [1, 1]] }
        },
        { key: 'interpolation', label: 'Интерполяция', type: 'choice', default: 'monotone', options: [['monotone', 'Монотонная (Fritsch–Carlson)'], ['linear', 'Линейная']] },
        { key: 'strength', label: 'Сила', type: 'range', default: 1, min: 0, max: 1, step: 0.05 }
      ],
      apply: colorCurves
    },
    'color.hsl': {
      name: 'Выборочный цвет (HSL)', category: 'Цвет', webOnly: true,
      description: 'Поворот тона, насыщенность и светлота только в выбранном диапазоне оттенков.',
      params: [
        {
          key: 'target', label: 'Диапазон', type: 'choice', default: 'red',
          options: [
            ['all', 'Все цвета'], ['red', 'Красный'], ['orange', 'Оранжевый'], ['yellow', 'Жёлтый'],
            ['green', 'Зелёный'], ['cyan', 'Голубой'], ['blue', 'Синий'], ['purple', 'Фиолетовый'], ['magenta', 'Пурпурный']
          ]
        },
        { key: 'hue', label: 'Поворот тона, °', type: 'range', default: 0, min: -180, max: 180, step: 1 },
        { key: 'saturation', label: 'Насыщенность', type: 'range', default: 0, min: -1, max: 1, step: 0.05 },
        { key: 'lightness', label: 'Светлота', type: 'range', default: 0, min: -1, max: 1, step: 0.05 },
        { key: 'range_width', label: 'Ширина диапазона', type: 'range', default: 0.5, min: 0, max: 1, step: 0.01 },
        { key: 'feathering', label: 'Растушёвка', type: 'range', default: 0.3, min: 0, max: 1, step: 0.01 },
        { key: 'preserve_luma', label: 'Сохранять яркость', type: 'bool', default: true }
      ],
      apply: selectiveHsl
    },
    'distort.lens': {
      name: 'Дисторсия объектива', category: 'Distort', webOnly: true,
      description: 'Бочка, подушка и рыбий глаз вокруг подвижного центра, край по политике.',
      params: [
        { key: 'barrel', label: 'Бочка', type: 'range', default: 0.25, min: 0, max: 1, step: 0.01 },
        { key: 'pincushion', label: 'Подушка', type: 'range', default: 0, min: 0, max: 1, step: 0.01 },
        { key: 'fisheye', label: 'Рыбий глаз', type: 'range', default: 0, min: 0, max: 1, step: 0.01 },
        { key: 'center_x', label: 'Центр X', type: 'range', default: 0.5, min: 0, max: 1, step: 0.01 },
        { key: 'center_y', label: 'Центр Y', type: 'range', default: 0.5, min: 0, max: 1, step: 0.01 },
        { key: 'radius', label: 'Радиус охвата', type: 'range', default: 1, min: 0, max: 1, step: 0.01 },
        { key: 'scale', label: 'Масштаб', type: 'range', default: 1, min: 0.5, max: 2, step: 0.01 },
        { key: 'edge', label: 'Край', type: 'choice', default: 'clamp', options: [['clamp', 'Крайний пиксель'], ['transparent', 'Прозрачность'], ['black', 'Чёрный'], ['mirror', 'Отражение']] }
      ],
      apply: lensDistort
    },
    'distort.swirl': {
      name: 'Закручивание', category: 'Distort', webOnly: true,
      description: 'Полярная закрутка вокруг центра с плавным затуханием к краю.',
      params: [
        { key: 'center_x', label: 'Центр X', type: 'range', default: 0.5, min: 0, max: 1, step: 0.01 },
        { key: 'center_y', label: 'Центр Y', type: 'range', default: 0.5, min: 0, max: 1, step: 0.01 },
        { key: 'radius', label: 'Радиус', type: 'range', default: 0.6, min: 0, max: 1.5, step: 0.01 },
        { key: 'angle', label: 'Угол, °', type: 'range', default: 180, min: -720, max: 720, step: 1 },
        { key: 'falloff', label: 'Затухание', type: 'range', default: 0.6, min: 0, max: 1, step: 0.05 },
        { key: 'direction', label: 'Направление', type: 'choice', default: 'cw', options: [['cw', 'По часовой'], ['ccw', 'Против часовой']] },
        { key: 'edge', label: 'Край', type: 'choice', default: 'clamp', options: [['clamp', 'Крайний пиксель'], ['transparent', 'Прозрачность'], ['black', 'Чёрный']] }
      ],
      apply: swirlDistort
    },
    'distort.displacement': {
      name: 'Смещение по карте', category: 'Distort', webOnly: true,
      description: 'Кадр смещается по карте: процедурный шум, волны, яркость или градиент.',
      params: [
        { key: 'horizontal_scale', label: 'Смещение по X, px', type: 'range', default: 40, min: -200, max: 200, step: 1 },
        { key: 'vertical_scale', label: 'Смещение по Y, px', type: 'range', default: 0, min: -200, max: 200, step: 1 },
        { key: 'source', label: 'Источник карты', type: 'choice', default: 'noise', options: [['noise', 'Процедурный шум'], ['waves', 'Волны'], ['image', 'Яркость изображения'], ['gradient', 'Градиент']] },
        { key: 'scale', label: 'Масштаб карты', type: 'range', default: 1, min: 0.2, max: 4, step: 0.01 },
        { key: 'blur', label: 'Размытие карты, px', type: 'range', default: 2, min: 0, max: 8, step: 0.5 },
        { key: 'strength', label: 'Сила', type: 'range', default: 1, min: 0, max: 2, step: 0.05 },
        { key: 'edge', label: 'Край', type: 'choice', default: 'clamp', options: [['clamp', 'Крайний пиксель'], ['transparent', 'Прозрачность'], ['black', 'Чёрный'], ['mirror', 'Отражение']] },
        { key: 'interpolation', label: 'Интерполяция', type: 'choice', default: 'bilinear', options: [['nearest', 'Ближайший'], ['bilinear', 'Билинейная']] },
        { key: 'seed', label: 'Зерно', type: 'int', default: 13, min: 0, max: 2147483647, step: 1 }
      ],
      apply: displacement
    },
    'glitch.sync_tear': {
      name: 'Срыв синхронизации', category: 'Glitch', webOnly: true,
      description: 'Потеря H/V-синхронизации сигнала: волновое и полосовое смещение строк, сдвиг кадра и гасящая полоса.',
      params: [
        { key: 'amplitude', label: 'Амплитуда срыва, px', type: 'range', default: 22, min: 0, max: 120, step: 1, group: 'Синхронизация' },
        { key: 'frequency', label: 'Частота волн', type: 'range', default: 4, min: 0.5, max: 24, step: 0.5, group: 'Синхронизация' },
        { key: 'tear_prob', label: 'Вероятность разрыва', type: 'range', default: 0.25, min: 0, max: 1, step: 0.01, group: 'Синхронизация' },
        { key: 'tear_height', label: 'Высота полосы, px', type: 'int', default: 14, min: 2, max: 80, step: 1, group: 'Синхронизация' },
        { key: 'roll', label: 'Сдвиг кадра (V-sync)', type: 'range', default: 0, min: 0, max: 1, step: 0.01, group: 'Развёртка' },
        { key: 'blanking', label: 'Полоса гашения', type: 'range', default: 0.5, min: 0, max: 1, step: 0.05, group: 'Развёртка' },
        { key: 'luma_jitter', label: 'Шум яркости', type: 'range', default: 0.15, min: 0, max: 0.6, step: 0.01, group: 'Помехи' },
        { key: 'phase', label: 'Фаза', type: 'range', default: 0, min: 0, max: 6.28, step: 0.05, group: 'Помехи' },
        { key: 'wrap', label: 'Заворот краёв', type: 'bool', default: true, group: 'Помехи' },
        { key: 'seed', label: 'Зерно', type: 'int', default: 42, min: 0, max: 2147483647, step: 1, group: 'Помехи' }
      ],
      apply: glitchSyncTear
    },
    'glitch.rgb_split': {
      name: 'Расслоение RGB', category: 'Glitch', webOnly: true,
      description: 'Независимое смещение каналов R, G и B, призматический масштаб и фазовое вращение.',
      params: [
        { key: 'rx', label: 'Сдвиг R X, px', type: 'range', default: 12, min: -60, max: 60, step: 1, group: 'Канал R' },
        { key: 'ry', label: 'Сдвиг R Y, px', type: 'range', default: 0, min: -60, max: 60, step: 1, group: 'Канал R' },
        { key: 'gx', label: 'Сдвиг G X, px', type: 'range', default: 0, min: -60, max: 60, step: 1, group: 'Канал G' },
        { key: 'gy', label: 'Сдвиг G Y, px', type: 'range', default: 0, min: -60, max: 60, step: 1, group: 'Канал G' },
        { key: 'bx', label: 'Сдвиг B X, px', type: 'range', default: -12, min: -60, max: 60, step: 1, group: 'Канал B' },
        { key: 'by', label: 'Сдвиг B Y, px', type: 'range', default: 4, min: -60, max: 60, step: 1, group: 'Канал B' },
        { key: 'prism', label: 'Призма (масштаб)', type: 'range', default: 0.03, min: -0.15, max: 0.15, step: 0.005, group: 'Оптика' },
        { key: 'phase', label: 'Фаза вращения', type: 'range', default: 0, min: 0, max: 6.28, step: 0.05, group: 'Оптика' },
        { key: 'blend_mode', label: 'Режим смешивания', type: 'choice', default: 'replace', options: [['replace', 'Замена'], ['screen', 'Экран'], ['add', 'Сложение'], ['difference', 'Разница']], group: 'Вывод' },
        { key: 'mix', label: 'Интенсивность', type: 'range', default: 1, min: 0, max: 1, step: 0.01, group: 'Вывод' }
      ],
      apply: glitchRgbSplit
    },
    'glitch.bit_corrupt': {
      name: 'Битовая коррупция', category: 'Glitch', webOnly: true,
      description: 'Цифровая порча макроблоков: побитовый XOR, квантование, перестановка плоскостей и chroma bleed.',
      params: [
        { key: 'block', label: 'Размер блока, px', type: 'int', default: 16, min: 4, max: 64, step: 1, group: 'Блоки' },
        { key: 'density', label: 'Плотность сбоев', type: 'range', default: 0.35, min: 0, max: 1, step: 0.01, group: 'Блоки' },
        { key: 'mode', label: 'Тип коррупции', type: 'choice', default: 'xor', options: [['xor', 'Битовый XOR'], ['quantize', 'Квантование'], ['plane_swap', 'Перестановка RGB'], ['chroma_bleed', 'Chroma Bleed']], group: 'Повреждение' },
        { key: 'mask_bits', label: 'Битовая маска', type: 'int', default: 85, min: 1, max: 255, step: 1, group: 'Повреждение' },
        { key: 'intensity', label: 'Интенсивность', type: 'range', default: 0.8, min: 0, max: 1, step: 0.01, group: 'Повреждение' },
        { key: 'phase', label: 'Фаза', type: 'range', default: 0, min: 0, max: 10, step: 0.1, group: 'Повреждение' },
        { key: 'seed', label: 'Зерно', type: 'int', default: 77, min: 0, max: 2147483647, step: 1, group: 'Повреждение' }
      ],
      apply: glitchBitCorrupt
    },
    'halftone.concentric': {
      name: 'Волновой и кольцевой растр', category: 'Растр', webOnly: true,
      description: 'Непрерывный полутоновый растр с концентрической, спиральной, волновой или ромбовой решёткой.',
      params: [
        { key: 'pattern', label: 'Геометрия растра', type: 'choice', default: 'concentric', options: [['concentric', 'Кольца'], ['spiral', 'Спираль'], ['wave_lines', 'Волновые линии'], ['diamond_grid', 'Ромбовая сетка']], group: 'Паттерн' },
        { key: 'period', label: 'Шаг растра, px', type: 'range', default: 9, min: 3, max: 40, step: 0.5, group: 'Паттерн' },
        { key: 'angle', label: 'Угол, °', type: 'range', default: 15, min: -180, max: 180, step: 1, group: 'Паттерн' },
        { key: 'center_x', label: 'Центр X', type: 'range', default: 0.5, min: 0, max: 1, step: 0.01, group: 'Паттерн' },
        { key: 'center_y', label: 'Центр Y', type: 'range', default: 0.5, min: 0, max: 1, step: 0.01, group: 'Паттерн' },
        { key: 'min_width', label: 'Мин. толщина', type: 'range', default: 0.06, min: 0, max: 0.8, step: 0.01, group: 'Тон' },
        { key: 'max_width', label: 'Макс. толщина', type: 'range', default: 0.92, min: 0.1, max: 1, step: 0.01, group: 'Тон' },
        { key: 'contrast', label: 'Контраст (гамма)', type: 'range', default: 1.1, min: 0.4, max: 2.5, step: 0.05, group: 'Тон' },
        { key: 'phase', label: 'Фаза', type: 'range', default: 0, min: 0, max: 1, step: 0.01, group: 'Тон' },
        { key: 'ink', label: 'Краска', type: 'color', default: '#191318', group: 'Цвет' },
        { key: 'paper', label: 'Бумага', type: 'color', default: '#FAF4F6', group: 'Цвет' }
      ],
      apply: halftoneConcentric
    },
    'halftone.multilayer': {
      name: 'Многослойный растр', category: 'Растр', webOnly: true,
      description: '2–3 независимых растровых слоя с раздельными углами, частотами, формой точек и сдвигом приводки.',
      params: [
        { key: 'cell1', label: 'Шаг слоя 1, px', type: 'range', default: 8, min: 3, max: 40, step: 0.5, group: 'Слой 1' },
        { key: 'angle1', label: 'Угол слоя 1, °', type: 'range', default: 15, min: -180, max: 180, step: 1, group: 'Слой 1' },
        { key: 'shape1', label: 'Форма слоя 1', type: 'choice', default: 'round', options: SHAPES, group: 'Слой 1' },
        { key: 'ink1', label: 'Краска 1', type: 'color', default: '#1C1630', group: 'Слой 1' },
        { key: 'cell2', label: 'Шаг слоя 2, px', type: 'range', default: 9, min: 3, max: 40, step: 0.5, group: 'Слой 2' },
        { key: 'angle2', label: 'Угол слоя 2, °', type: 'range', default: 60, min: -180, max: 180, step: 1, group: 'Слой 2' },
        { key: 'shape2', label: 'Форма слоя 2', type: 'choice', default: 'line', options: SHAPES, group: 'Слой 2' },
        { key: 'ink2', label: 'Краска 2', type: 'color', default: '#D94A7C', group: 'Слой 2' },
        { key: 'offset_x', label: 'Приводка X, px', type: 'range', default: 2, min: -20, max: 20, step: 0.5, group: 'Регистрация' },
        { key: 'offset_y', label: 'Приводка Y, px', type: 'range', default: -1, min: -20, max: 20, step: 0.5, group: 'Регистрация' },
        { key: 'layer3', label: 'Третий слой (муар)', type: 'range', default: 0, min: 0, max: 1, step: 0.05, group: 'Регистрация' },
        { key: 'dot_gain', label: 'Растискивание', type: 'range', default: 0.08, min: 0, max: 0.35, step: 0.01, group: 'Печать' },
        { key: 'paper', label: 'Бумага', type: 'color', default: '#FBF7F2', group: 'Печать' }
      ],
      apply: halftoneMultilayer
    },
    'print.screen_print': {
      name: 'Шелкография', category: 'Печать', webOnly: true,
      description: 'Трафаретная печать через сетку: 2 spot-краски, проход ракеля, давление, растекание и фактура бумаги.',
      params: [
        { key: 'mesh_freq', label: 'Шаг сетки, px', type: 'range', default: 6, min: 2, max: 28, step: 0.5, group: 'Сетка' },
        { key: 'mesh_angle', label: 'Угол сетки, °', type: 'range', default: 22, min: -90, max: 90, step: 1, group: 'Сетка' },
        { key: 'ink_density', label: 'Плотность краски', type: 'range', default: 0.9, min: 0.2, max: 1.5, step: 0.02, group: 'Краска' },
        { key: 'ink_opacity', label: 'Непрозрачность', type: 'range', default: 0.92, min: 0.1, max: 1, step: 0.02, group: 'Краска' },
        { key: 'edge_softness', label: 'Мягкость краёв', type: 'range', default: 0.25, min: 0.02, max: 1, step: 0.02, group: 'Краска' },
        { key: 'ink_spread', label: 'Растекание', type: 'range', default: 0.15, min: 0, max: 0.8, step: 0.02, group: 'Краска' },
        { key: 'squeegee_dir', label: 'Ход ракеля', type: 'choice', default: 'horizontal', options: [['horizontal', 'Горизонтально'], ['vertical', 'Вертикально']], group: 'Ракель' },
        { key: 'squeegee_pressure', label: 'Давление ракеля', type: 'range', default: 0.75, min: 0.1, max: 1, step: 0.02, group: 'Ракель' },
        { key: 'coverage_var', label: 'Неоднородность', type: 'range', default: 0.2, min: 0, max: 1, step: 0.02, group: 'Ракель' },
        { key: 'paper_influence', label: 'Влияние бумаги', type: 'range', default: 0.35, min: 0, max: 1, step: 0.02, group: 'Материал' },
        { key: 'spot_color', label: 'Краска 1', type: 'color', default: '#D94A7C', group: 'Материал' },
        { key: 'spot_color2', label: 'Краска 2 (тени)', type: 'color', default: '#1A1E36', group: 'Материал' },
        { key: 'paper', label: 'Бумага', type: 'color', default: '#F9F4EE', group: 'Материал' },
        { key: 'seed', label: 'Зерно', type: 'int', default: 101, min: 0, max: 2147483647, step: 1, group: 'Материал' }
      ],
      apply: printScreenPrint
    },
    'print.etching': {
      name: 'Офорт и акватинта', category: 'Печать', webOnly: true,
      description: 'Контурное травление, перекрёстные штрихи глубоких теней и тоновая акватинта.',
      params: [
        { key: 'acid_bite', label: 'Глубина травления', type: 'range', default: 0.65, min: 0.1, max: 1.5, step: 0.02, group: 'Травление' },
        { key: 'line_spacing', label: 'Шаг штрихов, px', type: 'range', default: 5, min: 2, max: 24, step: 0.5, group: 'Травление' },
        { key: 'contour_follow', label: 'Контурные линии', type: 'range', default: 0.65, min: 0, max: 1, step: 0.02, group: 'Травление' },
        { key: 'cross_threshold', label: 'Порог перекрёста', type: 'range', default: 0.45, min: 0.05, max: 0.95, step: 0.02, group: 'Штриховка' },
        { key: 'aquatint', label: 'Зерно акватинты', type: 'range', default: 0.35, min: 0, max: 1, step: 0.02, group: 'Штриховка' },
        { key: 'paper_influence', label: 'Влияние бумаги', type: 'range', default: 0.3, min: 0, max: 1, step: 0.02, group: 'Материал' },
        { key: 'ink', label: 'Краска', type: 'color', default: '#1E1816', group: 'Материал' },
        { key: 'paper', label: 'Бумага', type: 'color', default: '#F6F0E4', group: 'Материал' },
        { key: 'seed', label: 'Зерно', type: 'int', default: 55, min: 0, max: 2147483647, step: 1, group: 'Материал' }
      ],
      apply: printEtching
    },
    'print.linocut': {
      name: 'Линогравюра и рельеф', category: 'Печать', webOnly: true,
      description: 'Рельефная печать с направленными следами резца, рваной кромкой и текстурой материала.',
      params: [
        { key: 'carve_mode', label: 'Режим резьбы', type: 'choice', default: 'linocut', options: [['linocut', 'Линогравюра'], ['woodcut_gouge', 'Резец по дереву'], ['rough_relief', 'Грубый оттиск'], ['experimental_carving', 'Экспериментальная']], group: 'Резьба' },
        { key: 'threshold', label: 'Порог рельефа', type: 'range', default: 0.5, min: 0.1, max: 0.9, step: 0.01, group: 'Резьба' },
        { key: 'carving_dir', label: 'Угол резца, °', type: 'range', default: 35, min: -180, max: 180, step: 1, group: 'Резьба' },
        { key: 'stroke_width', label: 'Шаг резца, px', type: 'range', default: 5, min: 2, max: 24, step: 0.5, group: 'Резьба' },
        { key: 'detail', label: 'Детализация', type: 'range', default: 0.65, min: 0.1, max: 1, step: 0.02, group: 'Резьба' },
        { key: 'contrast', label: 'Контраст', type: 'range', default: 1.25, min: 0.5, max: 2.5, step: 0.05, group: 'Тон' },
        { key: 'edge_roughness', label: 'Неровность края', type: 'range', default: 0.35, min: 0, max: 1, step: 0.02, group: 'Оттиск' },
        { key: 'ink_coverage', label: 'Покрытие краской', type: 'range', default: 0.92, min: 0.1, max: 1, step: 0.02, group: 'Оттиск' },
        { key: 'paper_influence', label: 'Влияние бумаги', type: 'range', default: 0.3, min: 0, max: 1, step: 0.02, group: 'Материал' },
        { key: 'ink', label: 'Краска', type: 'color', default: '#141216', group: 'Материал' },
        { key: 'paper', label: 'Бумага', type: 'color', default: '#F7F2EA', group: 'Материал' },
        { key: 'seed', label: 'Зерно', type: 'int', default: 33, min: 0, max: 2147483647, step: 1, group: 'Материал' }
      ],
      apply: printLinocut
    },
    'print.letterpress': {
      name: 'Высокая печать (Letterpress)', category: 'Печать', webOnly: true,
      description: 'Тиснение печатной формы в бумагу: рельеф оттиска, выдавливание краски по контуру и давление пресса.',
      params: [
        { key: 'threshold', label: 'Порог формы', type: 'range', default: 0.52, min: 0.15, max: 0.9, step: 0.01, group: 'Форма' },
        { key: 'pressure', label: 'Давление пресса', type: 'range', default: 0.75, min: 0.1, max: 1.5, step: 0.02, group: 'Пресс' },
        { key: 'pressure_var', label: 'Неравномерность', type: 'range', default: 0.25, min: 0, max: 1, step: 0.02, group: 'Пресс' },
        { key: 'deboss', label: 'Глубина тиснения', type: 'range', default: 0.65, min: 0, max: 1.5, step: 0.02, group: 'Пресс' },
        { key: 'edge_halo', label: 'Ореол краски', type: 'range', default: 0.5, min: 0, max: 1, step: 0.02, group: 'Краска' },
        { key: 'paper_influence', label: 'Влияние бумаги', type: 'range', default: 0.45, min: 0, max: 1, step: 0.02, group: 'Материал' },
        { key: 'ink', label: 'Краска', type: 'color', default: '#22181C', group: 'Материал' },
        { key: 'paper', label: 'Бумага', type: 'color', default: '#F7F1E8', group: 'Материал' },
        { key: 'seed', label: 'Зерно', type: 'int', default: 88, min: 0, max: 2147483647, step: 1, group: 'Материал' }
      ],
      apply: printLetterpress
    },
    'illustration.pen_ink': {
      name: 'Перо и тушь', category: 'Иллюстрация', webOnly: true,
      description: 'Многослойная графика пером и тушью: первичные контуры, внутренние детали и адаптивная штриховка по форме.',
      params: [
        { key: 'style', label: 'Стиль пера', type: 'choice', default: 'fine_pen', options: [['fine_pen', 'Тонкое перо'], ['technical_ink', 'Техническая тушь'], ['comic_ink', 'Комикс-тушь'], ['loose_illustration', 'Свободная графика']], group: 'Линии' },
        { key: 'line_weight', label: 'Толщина пера', type: 'range', default: 1.15, min: 0.3, max: 3.5, step: 0.05, group: 'Линии' },
        { key: 'contour_strength', label: 'Сила контура', type: 'range', default: 0.8, min: 0, max: 1.5, step: 0.05, group: 'Линии' },
        { key: 'edge_sensitivity', label: 'Чувствительность краёв', type: 'range', default: 0.55, min: 0.05, max: 1, step: 0.02, group: 'Линии' },
        { key: 'detail_level', label: 'Внутренние детали', type: 'range', default: 0.65, min: 0, max: 1, step: 0.02, group: 'Детали и тон' },
        { key: 'local_contrast', label: 'Локальный контраст', type: 'range', default: 0.5, min: 0, max: 1.5, step: 0.05, group: 'Детали и тон' },
        { key: 'stroke_density', label: 'Плотность штрихов', type: 'range', default: 0.6, min: 0, max: 1.5, step: 0.05, group: 'Детали и тон' },
        { key: 'line_irregularity', label: 'Неровность линии', type: 'range', default: 0.25, min: 0, max: 1, step: 0.02, group: 'Материал' },
        { key: 'ink_opacity', label: 'Плотность туши', type: 'range', default: 0.94, min: 0.1, max: 1, step: 0.02, group: 'Материал' },
        { key: 'paper_influence', label: 'Влияние бумаги', type: 'range', default: 0.25, min: 0, max: 1, step: 0.02, group: 'Материал' },
        { key: 'ink', label: 'Тушь', type: 'color', default: '#161214', group: 'Материал' },
        { key: 'paper', label: 'Бумага', type: 'color', default: '#FAF6EE', group: 'Материал' },
        { key: 'seed', label: 'Зерно', type: 'int', default: 141, min: 0, max: 2147483647, step: 1, group: 'Материал' }
      ],
      apply: illustrationPenInk
    },
    'illustration.crosshatching': {
      name: 'Контурная штриховка', category: 'Иллюстрация', webOnly: true,
      description: 'Направленная штриховка на основе тензора структуры: линии следуют геометрии и кривизне объекта без муара.',
      params: [
        { key: 'hatch_mode', label: 'Режим штриховки', type: 'choice', default: 'contour', options: [['parallel', 'Параллельная'], ['crosshatch', 'Перекрёстная'], ['contour', 'По форме'], ['curved', 'Изогнутая'], ['dense_shading', 'Плотная тень'], ['loose_sketch', 'Свободный набросок']], group: 'Геометрия' },
        { key: 'hatch_angle', label: 'Основной угол, °', type: 'range', default: 35, min: -180, max: 180, step: 1, group: 'Геометрия' },
        { key: 'secondary_angle', label: 'Второй угол, °', type: 'range', default: -50, min: -180, max: 180, step: 1, group: 'Геометрия' },
        { key: 'curvature', label: 'Кривизна штриха', type: 'range', default: 0.55, min: 0, max: 1.5, step: 0.05, group: 'Геометрия' },
        { key: 'line_spacing', label: 'Шаг штриха, px', type: 'range', default: 6, min: 2.5, max: 24, step: 0.5, group: 'Штрих и тон' },
        { key: 'line_width', label: 'Ширина штриха', type: 'range', default: 0.42, min: 0.1, max: 1, step: 0.02, group: 'Штрих и тон' },
        { key: 'tone_response', label: 'Отклик тона', type: 'range', default: 1.1, min: 0.4, max: 2.2, step: 0.05, group: 'Штрих и тон' },
        { key: 'density', label: 'Плотность теней', type: 'range', default: 0.85, min: 0.1, max: 1.5, step: 0.05, group: 'Штрих и тон' },
        { key: 'crosshatch_strength', label: 'Перекрёстный слой', type: 'range', default: 0.72, min: 0, max: 1, step: 0.02, group: 'Штрих и тон' },
        { key: 'edge_preservation', label: 'Сохранение краёв', type: 'range', default: 0.65, min: 0, max: 1, step: 0.02, group: 'Материал' },
        { key: 'irregularity', label: 'Живость штриха', type: 'range', default: 0.2, min: 0, max: 1, step: 0.02, group: 'Материал' },
        { key: 'ink', label: 'Краска', type: 'color', default: '#141216', group: 'Материал' },
        { key: 'paper', label: 'Бумага', type: 'color', default: '#F9F5EC', group: 'Материал' },
        { key: 'seed', label: 'Зерно', type: 'int', default: 212, min: 0, max: 2147483647, step: 1, group: 'Материал' }
      ],
      apply: illustrationCrosshatching
    },
    'illustration.graphite': {
      name: 'Графитный карандаш', category: 'Иллюстрация', webOnly: true,
      description: 'Имитация графита: направленные штрихи, нажим, слои тона, мягкое растушёвывание и зерно бумаги.',
      params: [
        { key: 'pencil_style', label: 'Тип карандаша', type: 'choice', default: 'soft_graphite', options: [['hard_pencil', 'Твёрдый H'], ['soft_graphite', 'Мягкий графит 4B'], ['sketch', 'Набросок'], ['detailed', 'Детальный рисунок'], ['loose', 'Свободный графит']], group: 'Карандаш' },
        { key: 'pencil_hardness', label: 'Твёрдость грифеля', type: 'range', default: 0.45, min: 0, max: 1, step: 0.02, group: 'Карандаш' },
        { key: 'pressure', label: 'Нажим', type: 'range', default: 0.78, min: 0.1, max: 1.5, step: 0.02, group: 'Карандаш' },
        { key: 'stroke_scale', label: 'Размер штриха, px', type: 'range', default: 3.5, min: 1, max: 12, step: 0.25, group: 'Штрих и растушёвка' },
        { key: 'stroke_direction', label: 'Направление, °', type: 'range', default: 38, min: -180, max: 180, step: 1, group: 'Штрих и растушёвка' },
        { key: 'graphite_density', label: 'Насыщенность графита', type: 'range', default: 0.82, min: 0.1, max: 1.5, step: 0.02, group: 'Штрих и растушёвка' },
        { key: 'smudge', label: 'Растушёвка', type: 'range', default: 0.42, min: 0, max: 1, step: 0.02, group: 'Штрих и растушёвка' },
        { key: 'grain', label: 'Зернистость', type: 'range', default: 0.45, min: 0, max: 1, step: 0.02, group: 'Бумага' },
        { key: 'detail', label: 'Детализация', type: 'range', default: 0.65, min: 0, max: 1, step: 0.02, group: 'Бумага' },
        { key: 'paper_influence', label: 'Фактура бумаги', type: 'range', default: 0.45, min: 0, max: 1, step: 0.02, group: 'Бумага' },
        { key: 'ink', label: 'Графит', type: 'color', default: '#2C2C30', group: 'Бумага' },
        { key: 'paper', label: 'Бумага', type: 'color', default: '#F7F4EE', group: 'Бумага' },
        { key: 'seed', label: 'Зерно', type: 'int', default: 307, min: 0, max: 2147483647, step: 1, group: 'Бумага' }
      ],
      apply: illustrationGraphite
    },
    'illustration.charcoal': {
      name: 'Уголь', category: 'Иллюстрация', webOnly: true,
      description: 'Рисунок углём: широкие неоднородные мазки, крупное зерно, глубокие тени, растушёвка и вычитание бликов.',
      params: [
        { key: 'charcoal_style', label: 'Техника угля', type: 'choice', default: 'rough_charcoal', options: [['soft_charcoal', 'Мягкий уголь'], ['rough_charcoal', 'Грубый уголь'], ['charcoal_sketch', 'Угольный набросок'], ['expressive', 'Экспрессивный уголь']], group: 'Уголь' },
        { key: 'stroke_size', label: 'Ширина мазка, px', type: 'range', default: 9, min: 3, max: 28, step: 0.5, group: 'Уголь' },
        { key: 'stroke_density', label: 'Плотность мазка', type: 'range', default: 0.85, min: 0.1, max: 1.5, step: 0.02, group: 'Уголь' },
        { key: 'darkness', label: 'Глубина тона', type: 'range', default: 1.15, min: 0.3, max: 1.8, step: 0.02, group: 'Уголь' },
        { key: 'pressure', label: 'Нажим', type: 'range', default: 0.85, min: 0.1, max: 1.5, step: 0.02, group: 'Уголь' },
        { key: 'smudge_radius', label: 'Растушёвка', type: 'range', default: 0.65, min: 0, max: 1, step: 0.02, group: 'Растушёвка и зерно' },
        { key: 'grain_scale', label: 'Масштаб зерна', type: 'range', default: 1.8, min: 0.5, max: 5, step: 0.1, group: 'Растушёвка и зерно' },
        { key: 'grain_intensity', label: 'Интенсивность зерна', type: 'range', default: 0.65, min: 0, max: 1, step: 0.02, group: 'Растушёвка и зерно' },
        { key: 'paper_texture', label: 'Зерно бумаги', type: 'range', default: 0.55, min: 0, max: 1, step: 0.02, group: 'Бумага' },
        { key: 'highlight_preservation', label: 'Сохранение бликов', type: 'range', default: 0.45, min: 0, max: 1, step: 0.02, group: 'Бумага' },
        { key: 'ink', label: 'Уголь', type: 'color', default: '#121012', group: 'Бумага' },
        { key: 'paper', label: 'Бумага', type: 'color', default: '#F4EEE4', group: 'Бумага' },
        { key: 'seed', label: 'Зерно', type: 'int', default: 409, min: 0, max: 2147483647, step: 1, group: 'Бумага' }
      ],
      apply: illustrationCharcoal
    },
    'illustration.lithography': {
      name: 'Литография', category: 'Иллюстрация', webOnly: true,
      description: 'Литографский камень: жирный мелок на известняковом зерне и мягкие тушевые размывки (tusche wash).',
      params: [
        { key: 'crayon_texture', label: 'Фактура мелка', type: 'range', default: 0.65, min: 0, max: 1, step: 0.02, group: 'Мелок и тушь' },
        { key: 'tusche_intensity', label: 'Размывка тушью', type: 'range', default: 0.6, min: 0, max: 1, step: 0.02, group: 'Мелок и тушь' },
        { key: 'stroke_weight', label: 'Жирность контура', type: 'range', default: 1, min: 0.3, max: 2.5, step: 0.05, group: 'Мелок и тушь' },
        { key: 'tonal_range', label: 'Тональный диапазон', type: 'range', default: 1.05, min: 0.4, max: 2, step: 0.05, group: 'Тон' },
        { key: 'edge_softness', label: 'Мягкость переходов', type: 'range', default: 0.45, min: 0, max: 1, step: 0.02, group: 'Тон' },
        { key: 'ink_density', label: 'Плотность краски', type: 'range', default: 0.92, min: 0.1, max: 1.5, step: 0.02, group: 'Тон' },
        { key: 'grain', label: 'Зерно мелка', type: 'range', default: 0.55, min: 0, max: 1, step: 0.02, group: 'Камень' },
        { key: 'stone_grain', label: 'Зерно камня', type: 'range', default: 0.55, min: 0, max: 1, step: 0.02, group: 'Камень' },
        { key: 'ink', label: 'Тушь / мелок', type: 'color', default: '#1A181E', group: 'Камень' },
        { key: 'paper', label: 'Бумага', type: 'color', default: '#F6F1E8', group: 'Камень' },
        { key: 'seed', label: 'Зерно', type: 'int', default: 521, min: 0, max: 2147483647, step: 1, group: 'Камень' }
      ],
      apply: illustrationLithography
    }
  };

  const categories = ['Дизеринг', 'Растр', 'Печать', 'Иллюстрация', 'Узор', 'Retro', 'Glitch', 'Цвет', 'Distort'];
  const effectIds = Object.keys(effects);

  const LEGACY_EFFECTS = { 'color.palette_map': 'color.palette' };

  function resolveEffect(effect) {
    return LEGACY_EFFECTS[effect] || effect;
  }

  function defaults(effect) {
    const result = {};
    const definition = effects[resolveEffect(effect)];
    if (!definition) return result;
    definition.params.forEach((param) => { result[param.key] = param.default; });
    return result;
  }

  function normalizeParams(effect, params) {
    const result = Object.assign(defaults(effect), params || {});
    const id = resolveEffect(effect);
    if (id === 'color.grayscale' && result.method == null && result.amount != null) {
      result.method = Number(result.amount) >= 0.5 ? 'luminance' : 'average';
    }
    return result;
  }

  // --------------------------------------------------- High-Precision Float32 color.* (D1.2)
  function compileCurveEval(points, interpolation) {
    const n = points.length;
    if (n < 2) return (x) => clamp(x, 0, 1);
    if (interpolation === 'linear') {
      return function evalLinear(x) {
        const cx = clamp(x, 0, 1);
        let k = 0;
        while (k + 2 < n && cx > points[k + 1][0]) k += 1;
        const span = Math.max(1e-9, points[k + 1][0] - points[k][0]);
        const t = clamp((cx - points[k][0]) / span, 0, 1);
        return clamp(mix(points[k][1], points[k + 1][1], t), 0, 1);
      };
    }
    const delta = new Float32Array(n - 1);
    const slope = new Float32Array(n);
    for (let i = 0; i < n - 1; i += 1) {
      delta[i] = (points[i + 1][1] - points[i][1]) / Math.max(1e-9, points[i + 1][0] - points[i][0]);
    }
    slope[0] = delta[0];
    slope[n - 1] = delta[n - 2];
    for (let i = 1; i < n - 1; i += 1) slope[i] = (delta[i - 1] + delta[i]) / 2;
    for (let i = 0; i < n - 1; i += 1) {
      if (Math.abs(delta[i]) < 1e-9) {
        slope[i] = 0;
        slope[i + 1] = 0;
        continue;
      }
      const a = slope[i] / delta[i];
      const b = slope[i + 1] / delta[i];
      const magnitude = a * a + b * b;
      if (magnitude > 9) {
        const scale = 3 / Math.sqrt(magnitude);
        slope[i] = scale * a * delta[i];
        slope[i + 1] = scale * b * delta[i];
      }
    }
    return function evalMonotone(x) {
      const cx = clamp(x, 0, 1);
      let k = 0;
      while (k + 2 < n && cx > points[k + 1][0]) k += 1;
      const x0 = points[k][0];
      const y0 = points[k][1];
      const x1 = points[k + 1][0];
      const y1 = points[k + 1][1];
      const h = Math.max(1e-9, x1 - x0);
      const t = clamp((cx - x0) / h, 0, 1);
      const t2 = t * t;
      const t3 = t2 * t;
      const value = (2 * t3 - 3 * t2 + 1) * y0
        + (t3 - 2 * t2 + t) * h * slope[k]
        + (-2 * t3 + 3 * t2) * y1
        + (t3 - t2) * h * slope[k + 1];
      return clamp(value, 0, 1);
    };
  }

  function evalGradient01(stops, smooth, t, outRgb) {
    const ct = clamp(t, 0, 1);
    let seg = 0;
    while (seg + 2 < stops.length && ct > stops[seg + 1].pos) seg += 1;
    const a = stops[seg];
    const b = stops[Math.min(seg + 1, stops.length - 1)];
    const span = Math.max(1e-6, b.pos - a.pos);
    let k = clamp((ct - a.pos) / span, 0, 1);
    if (smooth) k = smoothstep(k);
    outRgb[0] = mix(a.rgb[0], b.rgb[0], k) / 255;
    outRgb[1] = mix(a.rgb[1], b.rgb[1], k) / 255;
    outRgb[2] = mix(a.rgb[2], b.rgb[2], k) / 255;
  }

  const FLOAT32_COLOR_OPS = {
    'color.levels': function (src, dst, params) {
      const black = clamp(Number(params.black != null ? params.black : 0), 0, 0.95);
      const white = clamp(Number(params.white != null ? params.white : 1), 0.05, 1);
      const gamma = clamp(Number(params.gamma != null ? params.gamma : 1), 0.2, 5);
      const invGamma = 1 / gamma;
      const span = Math.max(1e-6, white - black);
      const channel = params.channel || 'all';
      const doR = channel === 'all' || channel === 'r';
      const doG = channel === 'all' || channel === 'g';
      const doB = channel === 'all' || channel === 'b';
      for (let i = 0; i < src.length; i += 4) {
        dst[i] = doR ? Math.pow(clamp((src[i] - black) / span, 0, 1), invGamma) : src[i];
        dst[i + 1] = doG ? Math.pow(clamp((src[i + 1] - black) / span, 0, 1), invGamma) : src[i + 1];
        dst[i + 2] = doB ? Math.pow(clamp((src[i + 2] - black) / span, 0, 1), invGamma) : src[i + 2];
        dst[i + 3] = src[i + 3];
      }
    },

    'color.grayscale': function (src, dst, params, isLinear) {
      const method = params.method || 'luminance';
      const colorOps = getColorOps();
      const lumaFn = isLinear
        ? colorOps.linearLuminanceSRGB
        : (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
      for (let i = 0; i < src.length; i += 4) {
        const r = src[i];
        const g = src[i + 1];
        const b = src[i + 2];
        let v;
        if (method === 'average') v = (r + g + b) / 3;
        else if (method === 'max') v = Math.max(r, g, b);
        else v = lumaFn(r, g, b);
        dst[i] = v;
        dst[i + 1] = v;
        dst[i + 2] = v;
        dst[i + 3] = src[i + 3];
      }
    },

    'color.tone': function (src, dst, params, isLinear) {
      const exposure = Math.pow(2, Number(params.exposure) || 0);
      const contrast = Number(params.contrast) || 0;
      const gamma = Math.max(0.1, Number(params.gamma) || 1);
      const invGamma = 1 / gamma;
      const saturation = Math.max(0, params.saturation === undefined ? 1 : Number(params.saturation));
      const colorOps = getColorOps();
      const lumaFn = isLinear
        ? colorOps.linearLuminanceSRGB
        : (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
      const pivot = isLinear ? 0.18 : 0.5;
      for (let i = 0; i < src.length; i += 4) {
        let r = src[i] * exposure;
        let g = src[i + 1] * exposure;
        let b = src[i + 2] * exposure;
        if (contrast !== 0) {
          r = (r - pivot) * (1 + contrast) + pivot;
          g = (g - pivot) * (1 + contrast) + pivot;
          b = (b - pivot) * (1 + contrast) + pivot;
        }
        if (gamma !== 1) {
          r = r > 0 ? Math.pow(r, invGamma) : 0;
          g = g > 0 ? Math.pow(g, invGamma) : 0;
          b = b > 0 ? Math.pow(b, invGamma) : 0;
        }
        if (saturation !== 1) {
          const l = lumaFn(r, g, b);
          r = l + (r - l) * saturation;
          g = l + (g - l) * saturation;
          b = l + (b - l) * saturation;
        }
        dst[i] = r;
        dst[i + 1] = g;
        dst[i + 2] = b;
        dst[i + 3] = src[i + 3];
      }
    },

    'color.gradient_map': function (src, dst, params, isLinear) {
      const stops = parseGradientStops(params.gradient);
      const smooth = (params.interpolation || 'smooth') !== 'linear';
      const blend = clamp(finiteOr(params.blend, 1), 0, 1);
      const contrast = clamp(finiteOr(params.contrast, 0), -1, 1);
      const brightness = clamp(finiteOr(params.brightness, 0), -0.5, 0.5);
      const reverse = Boolean(params.reverse);
      const colorOps = getColorOps();
      const lumaFn = isLinear
        ? colorOps.linearLuminanceSRGB
        : (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
      const rgb = [0, 0, 0];
      for (let i = 0; i < src.length; i += 4) {
        const sr = src[i];
        const sg = src[i + 1];
        const sb = src[i + 2];
        let light = lumaFn(sr, sg, sb);
        light = clamp((light - 0.5) * (1 + contrast * 1.5) + 0.5 + brightness, 0, 1);
        if (reverse) light = 1 - light;
        evalGradient01(stops, smooth, light, rgb);
        const tr = isLinear ? colorOps.srgbToLinear(rgb[0]) : rgb[0];
        const tg = isLinear ? colorOps.srgbToLinear(rgb[1]) : rgb[1];
        const tb = isLinear ? colorOps.srgbToLinear(rgb[2]) : rgb[2];
        dst[i] = mix(sr, tr, blend);
        dst[i + 1] = mix(sg, tg, blend);
        dst[i + 2] = mix(sb, tb, blend);
        dst[i + 3] = src[i + 3];
      }
    },

    'color.curves': function (src, dst, params) {
      let curve = params.curve;
      if (typeof curve === 'string') {
        try { curve = JSON.parse(curve); } catch (error) { curve = null; }
      }
      if (!curve || typeof curve !== 'object') curve = {};
      const interp = params.interpolation === 'linear' ? 'linear' : 'monotone';
      const strength = clamp(finiteOr(params.strength, 1), 0, 1);
      if (strength <= 0) {
        dst.set(src);
        return;
      }
      const evalM = compileCurveEval(parseCurvePoints(curve.rgb), interp);
      const evalR = compileCurveEval(parseCurvePoints(curve.r), interp);
      const evalG = compileCurveEval(parseCurvePoints(curve.g), interp);
      const evalB = compileCurveEval(parseCurvePoints(curve.b), interp);
      const LUT_N = 4096;
      const LUT_MAX = LUT_N - 1;
      const lutR = new Float32Array(LUT_N);
      const lutG = new Float32Array(LUT_N);
      const lutB = new Float32Array(LUT_N);
      for (let k = 0; k < LUT_N; k += 1) {
        const m = evalM(k / LUT_MAX);
        lutR[k] = evalR(m);
        lutG[k] = evalG(m);
        lutB[k] = evalB(m);
      }
      const sampleLut = (lut, v) => {
        if (v <= 0) return lut[0];
        if (v >= 1) return lut[LUT_MAX];
        const pos = v * LUT_MAX;
        const idx = pos | 0;
        const frac = pos - idx;
        return lut[idx] + (lut[idx + 1] - lut[idx]) * frac;
      };
      for (let i = 0; i < src.length; i += 4) {
        const r = src[i];
        const g = src[i + 1];
        const b = src[i + 2];
        dst[i] = mix(r, sampleLut(lutR, r), strength);
        dst[i + 1] = mix(g, sampleLut(lutG, g), strength);
        dst[i + 2] = mix(b, sampleLut(lutB, b), strength);
        dst[i + 3] = src[i + 3];
      }
    },

    'color.hsl': function (src, dst, params, isLinear) {
      const hueShift = clamp(finiteOr(params.hue, 0), -180, 180);
      const saturationShift = clamp(finiteOr(params.saturation, 0), -1, 1);
      const lightnessShift = clamp(finiteOr(params.lightness, 0), -1, 1);
      if (hueShift === 0 && saturationShift === 0 && lightnessShift === 0) {
        dst.set(src);
        return;
      }
      const target = params.target || 'red';
      const all = target === 'all';
      const centre = all ? 0 : (HSL_TARGETS[target] != null ? HSL_TARGETS[target] : 0);
      const inner = clamp(finiteOr(params.range_width, 0.5), 0, 1) * 180;
      const feather = Math.max(clamp(finiteOr(params.feathering, 0.3), 0, 1) * 180, 1e-3);
      const preserve = params.preserve_luma !== false;
      const colorOps = getColorOps();
      const lumaFn = isLinear
        ? colorOps.linearLuminanceSRGB
        : (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
      const hsl = [0, 0, 0];
      const rgb = [0, 0, 0];
      for (let i = 0; i < src.length; i += 4) {
        const r = src[i];
        const g = src[i + 1];
        const b = src[i + 2];
        const sr = isLinear ? colorOps.linearToSrgb(clamp(r, 0, 1)) : clamp(r, 0, 1);
        const sg = isLinear ? colorOps.linearToSrgb(clamp(g, 0, 1)) : clamp(g, 0, 1);
        const sb = isLinear ? colorOps.linearToSrgb(clamp(b, 0, 1)) : clamp(b, 0, 1);
        rgbToHsl(sr * 255, sg * 255, sb * 255, hsl);
        let weight = 1;
        if (!all) {
          let delta = Math.abs(hsl[0] - centre);
          if (delta > 180) delta = 360 - delta;
          weight = 1 - smoothstep(clamp((delta - inner) / feather, 0, 1));
          if (weight <= 0) {
            dst[i] = r;
            dst[i + 1] = g;
            dst[i + 2] = b;
            dst[i + 3] = src[i + 3];
            continue;
          }
        }
        const hue = hsl[0] + hueShift * weight;
        const sat = clamp(hsl[1] * (1 + saturationShift * weight), 0, 1);
        const lig = clamp(hsl[2] + lightnessShift * weight * 0.5, 0, 1);
        hslToRgb(hue, sat, lig, rgb);
        let nr = rgb[0] / 255;
        let ng = rgb[1] / 255;
        let nb = rgb[2] / 255;
        if (isLinear) {
          nr = colorOps.srgbToLinear(nr);
          ng = colorOps.srgbToLinear(ng);
          nb = colorOps.srgbToLinear(nb);
        }
        if (preserve) {
          const before = lumaFn(r, g, b);
          const after = lumaFn(nr, ng, nb);
          if (after > before + 1e-5) {
            const gain = before / after;
            nr *= gain;
            ng *= gain;
            nb *= gain;
          } else if (after < before - 1e-5) {
            const amount = (before - after) / Math.max(1e-5, 1 - after);
            nr += (1 - nr) * amount;
            ng += (1 - ng) * amount;
            nb += (1 - nb) * amount;
          }
        }
        dst[i] = nr;
        dst[i + 1] = ng;
        dst[i + 2] = nb;
        dst[i + 3] = src[i + 3];
      }
    }
  };

  //: Global ("canvas") mask: everything outside stays as the untouched source,
  //: so every step of the pipeline works only inside the mask.
  function applyGlobalMask(original, processed, mask, options) {
    if (!mask) return processed;
    return maskedStep(original, processed, mask, 1, 'normal', options);
  }

  const MAX_GROUP_DEPTH = 4;

  function writeFloatChunkToOut(f32Chunk, outSlice, isLinear, targetBitDepth) {
    const colorOps = getColorOps();
    if (targetBitDepth === 16) {
      if (isLinear) colorOps.linearFloat32ToSrgbU16(f32Chunk, outSlice);
      else colorOps.float32ToU16(f32Chunk, outSlice);
    } else if (isLinear) {
      colorOps.linearFloat32ToSrgbU8(f32Chunk, outSlice);
    } else {
      colorOps.float32ToU8(f32Chunk, outSlice);
    }
  }

  function liftChunkToFloat32(srcSlice, isLinear, reusedOut) {
    const colorOps = getColorOps();
    const isU16 = srcSlice instanceof Uint16Array;
    if (isLinear) {
      return isU16
        ? colorOps.srgbU16ToLinearFloat32(srcSlice, reusedOut)
        : colorOps.srgbU8ToLinearFloat32(srcSlice, reusedOut);
    }
    return isU16
      ? colorOps.u16ToFloat32(srcSlice, reusedOut)
      : colorOps.u8ToFloat32(srcSlice, reusedOut);
  }

  function applyStepsSequence(image, steps, context, depth, visited) {
    const policy = resolveColorPolicy(context);
    const outBitDepth = context && context.outputBitDepth === 16
      ? 16
      : (image.data instanceof Uint16Array ? 16 : 8);
    const CopyCtor = image.data instanceof Uint16Array ? Uint16Array : Uint8ClampedArray;
    let current = {
      width: image.width,
      height: image.height,
      data: new CopyCtor(image.data)
    };
    const startIndex = depth === 0
      ? Math.max(0, Math.min(steps.length, Number(context.startIndex) || 0))
      : 0;

    // Чанкирование для High-Precision Float32: макс. 65536 пикселей (2 МиБ на пару буферов даже для 8K)
    const CHUNK_FLOATS = 65536 * 4;
    const blendOpts = policy.linear
      ? { preserveAlpha: true, colorPolicy: policy.id }
      : { preserveAlpha: true };

    for (let index = startIndex; index < steps.length; index += 1) {
      const step = steps[index];
      if (!step || step.enabled === false) {
        if (depth === 0 && context.onStep) context.onStep(index, current);
        continue;
      }

      // Собираем максимальную серию подряд идущих FLOAT32_COLOR_OPS без маски (если не нужен пошаговый onStep)
      if (policy.highPrecision && !(depth === 0 && context.onStep)) {
        const chain = [];
        let scan = index;
        while (scan < steps.length) {
          const s = steps[scan];
          if (!s || s.enabled === false) {
            scan += 1;
            continue;
          }
          const sGroup = s.kind === 'group' || (Array.isArray(s.children) && !s.effect);
          if (sGroup || s.mask) break;
          const eid = resolveEffect(s.effect);
          const f32Op = FLOAT32_COLOR_OPS[eid];
          if (!f32Op) break;
          chain.push({
            op: f32Op,
            params: normalizeParams(eid, s.params),
            opacity: s.opacity == null ? 1 : clamp(Number(s.opacity), 0, 1),
            blend: BLEND_KEYS.has(s.blend) ? s.blend : 'normal'
          });
          scan += 1;
        }
        if (chain.length > 0) {
          const totalLen = current.data.length;
          const chunkLen = Math.min(totalLen, CHUNK_FLOATS);
          const bufA = new Float32Array(chunkLen);
          const bufB = new Float32Array(chunkLen);
          const needConvertOut = outBitDepth === 16 && !(current.data instanceof Uint16Array);
          const outData = needConvertOut ? new Uint16Array(totalLen) : current.data;
          for (let offset = 0; offset < totalLen; offset += chunkLen) {
            const end = Math.min(totalLen, offset + chunkLen);
            const sliceLen = end - offset;
            const srcSlice = current.data.subarray(offset, end);
            const outSlice = outData.subarray(offset, end);
            let fA = sliceLen === chunkLen ? bufA : bufA.subarray(0, sliceLen);
            let fB = sliceLen === chunkLen ? bufB : bufB.subarray(0, sliceLen);
            liftChunkToFloat32(srcSlice, policy.linear, fA);
            let active = fA;
            let scratch = fB;
            for (let k = 0; k < chain.length; k += 1) {
              const item = chain[k];
              item.op(active, scratch, item.params, policy.linear);
              if (item.opacity < 0.999 || item.blend !== 'normal') {
                blendFloat32(active, scratch, item.blend, item.opacity, { preserveAlpha: true }, active);
              } else {
                const tmp = active;
                active = scratch;
                scratch = tmp;
              }
            }
            writeFloatChunkToOut(active, outSlice, policy.linear, outBitDepth);
          }
          if (needConvertOut) {
            current = { width: image.width, height: image.height, data: outData };
          }
          if (depth === 0 && context.onProgress) context.onProgress(scan, steps.length);
          index = scan - 1;
          continue;
        }
      }

      const isGroup = step.kind === 'group' || (Array.isArray(step.children) && !step.effect);
      const opacity = step.opacity == null ? 1 : clamp(Number(step.opacity), 0, 1);
      const blend = BLEND_KEYS.has(step.blend) ? step.blend : 'normal';
      const base = current;
      let result = null;
      if (isGroup) {
        if (depth >= MAX_GROUP_DEPTH || visited.has(step) || !Array.isArray(step.children) || !step.children.length) {
          if (depth === 0 && context.onStep) context.onStep(index, current);
          continue;
        }
        visited.add(step);
        result = applyStepsSequence(base, step.children, context, depth + 1, visited);
        visited.delete(step);
      } else {
        const effectId = resolveEffect(step.effect);
        const definition = effects[effectId];
        if (!definition) continue;
        result = definition.apply(base, normalizeParams(effectId, step.params), context);
      }

      if (step.mask) {
        current = maskedStep(base, result, step.mask, opacity, blend, blendOpts);
      } else if (opacity < 0.999 || blend !== 'normal') {
        current = blendImage(base, result, blend, opacity, blendOpts);
      } else {
        current = result;
      }
      if (depth === 0 && context.onStep) context.onStep(index, current);
      if (depth === 0 && context.onProgress) context.onProgress(index + 1, steps.length);
    }
    return current;
  }

  function applyPipeline(image, steps, ctx) {
    const context = Object.assign({ scale: 1 }, ctx || {});
    const policy = resolveColorPolicy(context);
    const globalMask = context.globalMask || null;
    const CopyCtor = image.data instanceof Uint16Array ? Uint16Array : Uint8ClampedArray;
    const maskBase = (context.originalImage && context.originalImage.width === image.width && context.originalImage.height === image.height)
      ? context.originalImage
      : image;
    const original = globalMask
      ? { width: maskBase.width, height: maskBase.height, data: new CopyCtor(maskBase.data) }
      : null;
    let current = applyStepsSequence(image, steps || [], context, 0, new Set());
    if (globalMask) {
      const maskOpts = policy.linear ? { colorPolicy: policy.id } : undefined;
      current = applyGlobalMask(original, current, globalMask, maskOpts);
    }
    current.elapsed = current.elapsed || 0;
    return current;
  }

  root.DSA = {
    effects,
    effectIds,
    categories,
    palettes: PALETTES,
    paletteLabels: PALETTE_LABELS,
    paletteOptions: PALETTE_OPTIONS,
    blendModes: BLEND_MODES,
    COLOR_POLICIES,
    resolveColorPolicy,
    defaults,
    normalizeParams,
    resolveEffect,
    applyPipeline,
    applyGlobalMask,
    maskAlphaField,
    blendImage,
    blendFloat32,
    boxBlurRGBA,
    clearAlgorithmCaches,
    getAlgorithmCacheStats,
    hasEffect: (id) => Boolean(effects[resolveEffect(id)])
  };
})(typeof self !== 'undefined' ? self : this);
