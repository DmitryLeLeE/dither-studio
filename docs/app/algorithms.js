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

  // --------------------------------------------------------------- слои шага
  // Математика повторяет ditherstudio/core/pipeline.py: смешивание идёт в
  // sRGB-пространстве по формуле W3C, альфа берётся из результата эффекта.
  const BLEND_MODES = [
    ['normal', 'Обычный'],
    ['multiply', 'Умножение'],
    ['screen', 'Экран'],
    ['overlay', 'Перекрытие'],
    ['soft_light', 'Мягкий свет'],
    ['difference', 'Разница']
  ];
  const BLEND_KEYS = new Set(BLEND_MODES.map(([key]) => key));

  function blendValue(a, b, mode) {
    if (mode === 'multiply') return a * b;
    if (mode === 'screen') return 1 - (1 - a) * (1 - b);
    if (mode === 'overlay') return a <= 0.5 ? 2 * a * b : 1 - 2 * (1 - a) * (1 - b);
    if (mode === 'soft_light') {
      const low = a - (1 - 2 * b) * a * (1 - a);
      const d = a <= 0.25 ? ((16 * a - 12) * a + 4) * a : Math.sqrt(Math.max(a, 0));
      const high = a + (2 * b - 1) * (d - a);
      return b <= 0.5 ? low : high;
    }
    if (mode === 'difference') return Math.abs(a - b);
    return b;
  }

  function blendImage(base, top, mode, opacity) {
    const out = new Uint8ClampedArray(base.data.length);
    const amount = clamp(Number(opacity) == null || Number.isNaN(Number(opacity)) ? 1 : Number(opacity), 0, 1);
    const blend = BLEND_KEYS.has(mode) ? mode : 'normal';
    for (let i = 0; i < base.data.length; i += 4) {
      for (let c = 0; c < 3; c += 1) {
        const a = base.data[i + c] / 255;
        const b = top.data[i + c] / 255;
        const mixed = blend === 'normal' ? b : blendValue(a, b, blend);
        out[i + c] = Math.round((a * (1 - amount) + mixed * amount) * 255);
      }
      out[i + 3] = top.data[i + 3];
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

  function maskAlphaField(mask, width, height) {
    //: Объединённая маска: альфа — максимум по частям, поэтому эффект
    //: действует во всех выбранных областях одновременно. Инверсия группы
    //: применяется после объединения, инверсия части — внутри её частной альфы.
    if (mask && mask.shape === 'group' && Array.isArray(mask.parts) && mask.parts.length) {
      const union = new Float32Array(width * height);
      for (const part of mask.parts) {
        const partAlpha = maskAlphaField(part, width, height);
        for (let i = 0; i < union.length; i += 1) {
          if (partAlpha[i] > union[i]) union[i] = partAlpha[i];
        }
      }
      if (mask.invert) {
        for (let i = 0; i < union.length; i += 1) union[i] = 1 - union[i];
      }
      return union;
    }
    const x = clamp(Number(mask.x) || 0, 0, 0.999);
    const y = clamp(Number(mask.y) || 0, 0, 0.999);
    const w = clamp(Number(mask.w) || 0.001, 0.001, 1 - x);
    const h = clamp(Number(mask.h) || 0.001, 0.001, 1 - y);
    const feather = clamp(Number(mask.feather) || 0, 0, 1);
    const invert = Boolean(mask.invert);
    const ellipse = mask.shape === 'ellipse';
    const poly = mask.shape === 'poly' && Array.isArray(mask.points) && mask.points.length >= 3;
    const fadePx = feather * Math.min(width, height) * 0.5;
    // --- 2.5: линейная, радиальная и растровая маски ----------------------
    // Все три отдают такой же Float32Array(width*height) с альфой 0..1, как
    // rect/ellipse/poly, поэтому пайплайн и маски-слои их не различают.
    // Геометрия читается с самой маски (как у rect), но принимается и вложенный
    // объект geometry — на случай импорта из проекта новой версии.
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
          const ramp = smoothstep(clamp((t - 0.5 + rampWidth / 2) / rampWidth, 0, 1));
          out[py * width + px] = invert ? 1 - ramp : ramp;
        }
      }
      return out;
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
          const value = smoothstep(clamp((1 - distance) / rampWidth, 0, 1));
          out[py * width + px] = invert ? 1 - value : value;
        }
      }
      return out;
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
      if (invert) {
        for (let i = 0; i < out.length; i += 1) out[i] = 1 - out[i];
      }
      return out;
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
          alpha[py * width + px] = invert ? 1 - value : value;
        }
      }
      return alpha;
    }
    if (invert) {
      for (let i = 0; i < alpha.length; i += 1) alpha[i] = 1 - alpha[i];
    }
    return alpha;
  }

  function maskedStep(base, top, mask, opacity, blend) {
    const alpha = maskAlphaField(mask, base.width, base.height);
    const mixed = blendImage(base, top, blend, 1);
    const amount = clamp(Number(opacity) == null || Number.isNaN(Number(opacity)) ? 1 : Number(opacity), 0, 1);
    const out = new Uint8ClampedArray(base.data.length);
    for (let p = 0, i = 0; p < alpha.length; p += 1, i += 4) {
      const a = alpha[p] * amount;
      if (a <= 0) {
        out[i] = base.data[i];
        out[i + 1] = base.data[i + 1];
        out[i + 2] = base.data[i + 2];
      } else if (a >= 1) {
        out[i] = mixed.data[i];
        out[i + 1] = mixed.data[i + 1];
        out[i + 2] = mixed.data[i + 2];
      } else {
        out[i] = Math.round(base.data[i] * (1 - a) + mixed.data[i] * a);
        out[i + 1] = Math.round(base.data[i + 1] * (1 - a) + mixed.data[i + 1] * a);
        out[i + 2] = Math.round(base.data[i + 2] * (1 - a) + mixed.data[i + 2] * a);
      }
      out[i + 3] = top.data[i + 3];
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
    }
  };

  const categories = ['Дизеринг', 'Растр', 'Печать', 'Узор', 'Retro', 'Glitch', 'Цвет', 'Distort'];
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

  //: Global ("canvas") mask: everything outside stays as the untouched source,
  //: so every step of the pipeline works only inside the mask.
  function applyGlobalMask(original, processed, mask) {
    if (!mask) return processed;
    return maskedStep(original, processed, mask, 1, 'normal');
  }

  function applyPipeline(image, steps, ctx) {
    let current = {
      width: image.width,
      height: image.height,
      data: new Uint8ClampedArray(image.data)
    };
    const context = Object.assign({ scale: 1 }, ctx || {});
    const globalMask = context.globalMask || null;
    const original = globalMask
      ? { width: image.width, height: image.height, data: new Uint8ClampedArray(image.data) }
      : null;
    // startIndex > 0 — первые шаги уже посчитаны и лежат в кэше префиксов.
    const startIndex = Math.max(0, Math.min(steps.length, Number(context.startIndex) || 0));
    for (let index = startIndex; index < steps.length; index += 1) {
      const step = steps[index];
      if (step.enabled === false) {
        if (context.onStep) context.onStep(index, current);
        continue;
      }
      const effectId = resolveEffect(step.effect);
      const definition = effects[effectId];
      if (!definition) continue;
      const base = current;
      const result = definition.apply(base, normalizeParams(effectId, step.params), context);
      const opacity = step.opacity == null ? 1 : clamp(Number(step.opacity), 0, 1);
      const blend = BLEND_KEYS.has(step.blend) ? step.blend : 'normal';
      if (step.mask) {
        current = maskedStep(base, result, step.mask, opacity, blend);
      } else if (opacity < 0.999 || blend !== 'normal') {
        current = blendImage(base, result, blend, opacity);
      } else {
        current = result;
      }
      if (context.onStep) context.onStep(index, current);
      if (context.onProgress) context.onProgress(index + 1, steps.length);
    }
    if (globalMask) current = applyGlobalMask(original, current, globalMask);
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
    defaults,
    normalizeParams,
    resolveEffect,
    applyPipeline,
    applyGlobalMask,
    maskAlphaField,
    hasEffect: (id) => Boolean(effects[resolveEffect(id)])
  };
})(typeof self !== 'undefined' ? self : this);
