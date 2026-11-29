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
    gray16: ['#000000', '#111111', '#222222', '#333333', '#444444', '#555555', '#666666', '#777777', '#888888', '#999999', '#AAAAAA', '#BBBBBB', '#CCCCCC', '#DDDDDD', '#EEEEEE', '#FFFFFF']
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
    gray16: 'Gray 16'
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

  function nearest(r, g, b, pal) {
    let best = 0;
    let bestDistance = Infinity;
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
    const pal = palette(params.palette);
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
        const chosen = pal[nearest(r, g, b, pal)];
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
        const chosen = pal[nearest(r, g, b, pal)];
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
    const pal = palette(params.palette);
    const strength = clamp(Number(params.strength), 0, 1);
    const size = [2, 4, 8, 16].includes(Number(params.matrix)) ? Number(params.matrix) : 8;
    const matrix = BAYER_CACHE[size] || (BAYER_CACHE[size] = bayer(size));
    const amp = strength / Math.max(1, pal.length - 1);
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const i = (y * width + x) * 4;
        const offset = matrix[y % size][x % size] * amp * 255;
        const chosen = pal[nearest(img.data[i] + offset, img.data[i + 1] + offset, img.data[i + 2] + offset, pal)];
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
    const pal = palette(params.palette);
    const strength = clamp(Number(params.strength), 0, 1);
    const amp = strength / Math.max(1, pal.length - 1);
    const noise = root.BLUE_NOISE;
    const side = noise ? 64 : 0;
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const i = (y * width + x) * 4;
        const n = noise ? noise[(y % side) * side + (x % side)] : ((x * 37 + y * 17) % 101) / 101;
        const offset = (n - 0.5) * amp * 255;
        const chosen = pal[nearest(img.data[i] + offset, img.data[i + 1] + offset, img.data[i + 2] + offset, pal)];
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

  function dotMask(fx, fy, shape, radius) {
    if (shape === 'square') return Math.max(Math.abs(fx), Math.abs(fy)) <= radius ? 1 : 0;
    if (shape === 'diamond') return Math.abs(fx) + Math.abs(fy) <= radius * 1.15 ? 1 : 0;
    if (shape === 'line') return Math.abs(fy) <= radius * 0.32 ? 1 : 0;
    if (shape === 'ellipse') return (fx * fx) / 1.45 + fy * fy <= radius * radius ? 1 : 0;
    return fx * fx + fy * fy <= radius * radius ? 1 : 0;
  }

  const SHAPES = [['circle', 'Круг'], ['square', 'Квадрат'], ['diamond', 'Ромб'], ['line', 'Линия'], ['ellipse', 'Эллипс']];

  function halftoneAM(img, params, ctx) {
    const width = img.width;
    const height = img.height;
    const out = new Uint8ClampedArray(width * height * 4);
    const ink = hexToRgb(params.ink);
    const paper = hexToRgb(params.paper);
    const cell = Math.max(2, pxSize(Number(params.cell), img));
    const angle = (Number(params.angle) || 0) * Math.PI / 180;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const gain = clamp(Number(params.gain), 0.2, 3);
    const shape = params.shape || 'circle';
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const i = (y * width + x) * 4;
        const l = luma(img.data[i], img.data[i + 1], img.data[i + 2]);
        const coverage = Math.pow(clamp((1 - l) * gain, 0, 1), 0.86);
        const u = (x * cos + y * sin) / cell;
        const v = (-x * sin + y * cos) / cell;
        const fx = u - Math.floor(u) - 0.5;
        const fy = v - Math.floor(v) - 0.5;
        const radius = Math.sqrt(coverage) * 0.78;
        const dot = dotMask(fx, fy, shape, radius);
        out[i] = mix(paper[0], ink[0], dot);
        out[i + 1] = mix(paper[1], ink[1], dot);
        out[i + 2] = mix(paper[2], ink[2], dot);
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
    const angles = [15, 75, 0, 45].map((a) => a * Math.PI / 180);
    const cs = angles.map(Math.cos);
    const sn = angles.map(Math.sin);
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
          const u = (x * cs[channel] + y * sn[channel]) / cell;
          const v = (-x * sn[channel] + y * cs[channel]) / cell;
          const fx = u - Math.floor(u) - 0.5;
          const fy = v - Math.floor(v) - 0.5;
          return dotMask(fx, fy, 'circle', Math.sqrt(clamp(coverage, 0, 1)) * 0.78);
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
        out[i] = pr * 255;
        out[i + 1] = pg * 255;
        out[i + 2] = pb * 255;
        out[i + 3] = img.data[i + 3];
      }
    }
    return { width, height, data: out };
  }

  function scanlines(img, params, ctx) {
    const width = img.width;
    const height = img.height;
    const out = clone(img);
    const spacing = Math.max(2, scaled(Number(params.spacing), ctx));
    const thickness = clamp(Number(params.thickness), 0.05, 0.9);
    const opacity = clamp(Number(params.opacity), 0, 1);
    for (let y = 0; y < height; y += 1) {
      const phase = ((y * (ctx && ctx.scale ? ctx.scale : 1)) % spacing) / spacing;
      const dark = phase < thickness ? opacity : 0;
      for (let x = 0; x < width; x += 1) {
        const i = (y * width + x) * 4;
        out.data[i] *= 1 - dark;
        out.data[i + 1] *= 1 - dark;
        out.data[i + 2] *= 1 - dark;
      }
    }
    return out;
  }

  function crt(img, params, ctx) {
    const width = img.width;
    const height = img.height;
    const out = clone(img);
    const scan = scanlines(img, { spacing: params.scanlines || 4, thickness: 0.32, opacity: 0.5 }, ctx);
    out.data.set(scan.data);
    const vignette = clamp(Number(params.vignette), 0, 1);
    const mask = clamp(Number(params.mask), 0, 1);
    const cx = (width - 1) / 2;
    const cy = (height - 1) / 2;
    const maxD = Math.sqrt(cx * cx + cy * cy);
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const i = (y * width + x) * 4;
        const dx = (x - cx) / maxD;
        const dy = (y - cy) / maxD;
        const edge = Math.min(1, (dx * dx + dy * dy) * 1.7);
        const factor = 1 - vignette * edge;
        const stripe = 1 - mask * 0.18 * (x % 3 === 1 ? 1 : 0);
        out.data[i] *= factor * stripe;
        out.data[i + 1] *= factor * stripe;
        out.data[i + 2] *= factor * stripe;
      }
    }
    return out;
  }

  function vhs(img, params, ctx) {
    const width = img.width;
    const height = img.height;
    const out = clone(img);
    const source = new Uint8ClampedArray(img.data);
    const jitter = Number(params.jitter) * (ctx && ctx.scale ? ctx.scale : 1);
    const chroma = Math.max(1, Math.round(Number(params.chroma) * (ctx && ctx.scale ? ctx.scale : 1)));
    const noise = clamp(Number(params.noise), 0, 1);
    const tracking = clamp(Number(params.tracking), 0, 1);
    const random = makeRng(params.seed || 1);
    for (let y = 0; y < height; y += 1) {
      const band = random() < tracking ? (random() * 2 - 1) * jitter * 4 : 0;
      const rowShift = Math.round(Math.sin(y * 0.07 + (params.seed || 1)) * jitter + band);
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
    for (let i = 0; i < out.data.length; i += 4) {
      out.data[i] = Math.round(out.data[i] / step) * step;
      out.data[i + 1] = Math.round(out.data[i + 1] / step) * step;
      out.data[i + 2] = Math.round(out.data[i + 2] / step) * step;
    }
    return out;
  }

  function duotone(img, params) {
    const width = img.width;
    const height = img.height;
    const out = clone(img);
    const dark = hexToRgb(params.dark);
    const light = hexToRgb(params.light);
    for (let i = 0; i < out.data.length; i += 4) {
      const t = luma(out.data[i], out.data[i + 1], out.data[i + 2]);
      out.data[i] = mix(dark[0], light[0], t);
      out.data[i + 1] = mix(dark[1], light[1], t);
      out.data[i + 2] = mix(dark[2], light[2], t);
    }
    return out;
  }

  function pixelate(img, params, ctx) {
    const width = img.width;
    const height = img.height;
    const out = clone(img);
    const block = Math.max(1, Math.round(scaled(Number(params.block), ctx)));
    if (block <= 1) return out;
    for (let by = 0; by < height; by += block) {
      for (let bx = 0; bx < width; bx += block) {
        let r = 0;
        let g = 0;
        let b = 0;
        let a = 0;
        let count = 0;
        const maxY = Math.min(height, by + block);
        const maxX = Math.min(width, bx + block);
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
    const count = clamp(Math.round(Number(params.slices)), 2, 80);
    const maxShift = Math.max(1, Number(params.shift) * (ctx && ctx.scale ? ctx.scale : 1));
    const random = makeRng(params.seed || 7);
    for (let i = 0; i < count; i += 1) {
      const y0 = Math.floor(random() * height);
      const h = Math.max(1, Math.floor((0.02 + random() * 0.16) * height));
      const shift = Math.round((random() * 2 - 1) * maxShift);
      for (let y = y0; y < Math.min(height, y0 + h); y += 1) {
        for (let x = 0; x < width; x += 1) {
          const srcX = ((x + shift) % width + width) % width;
          const src = (y * width + srcX) * 4;
          const dst = (y * width + x) * 4;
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
    const dx = Math.round(Number(params.dx) * (ctx && ctx.scale ? ctx.scale : 1));
    const dy = Math.round(Number(params.dy) * (ctx && ctx.scale ? ctx.scale : 1));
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
        out.data[i + 3] = source[i + 3];
      }
    }
    return out;
  }

  function noise(img, params) {
    const width = img.width;
    const height = img.height;
    const out = clone(img);
    const amount = clamp(Number(params.amount), 0, 1) * 255;
    const random = makeRng(params.seed || 3);
    const mono = Boolean(params.mono);
    for (let i = 0; i < out.data.length; i += 4) {
      const n = (random() * 2 - 1) * amount;
      const n2 = mono ? n : (random() * 2 - 1) * amount;
      out.data[i] = clamp255(out.data[i] + n);
      out.data[i + 1] = clamp255(out.data[i + 1] + (mono ? n : n2));
      out.data[i + 2] = clamp255(out.data[i + 2] + (mono ? n : (random() * 2 - 1) * amount));
    }
    return out;
  }

  function pixelSort(img, params) {
    const width = img.width;
    const height = img.height;
    const out = clone(img);
    const threshold = clamp(Number(params.threshold), 0, 1);
    const reverse = Boolean(params.reverse);
    const direction = params.direction || 'horizontal';
    const sortRun = (pixels) => {
      pixels.sort((a, b) => reverse ? b.l - a.l : a.l - b.l);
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
          const l = luma(out.data[i], out.data[i + 1], out.data[i + 2]);
          if (l >= threshold) {
            run.push({ i, r: out.data[i], g: out.data[i + 1], b: out.data[i + 2], l });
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
          const l = luma(out.data[i], out.data[i + 1], out.data[i + 2]);
          if (l >= threshold) {
            run.push({ i, r: out.data[i], g: out.data[i + 1], b: out.data[i + 2], l });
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

  function grayscale(img, params) {
    const width = img.width;
    const height = img.height;
    const out = clone(img);
    const amount = clamp(Number(params.amount), 0, 1);
    for (let i = 0; i < out.data.length; i += 4) {
      const value = luma(out.data[i], out.data[i + 1], out.data[i + 2]) * 255;
      out.data[i] = mix(out.data[i], value, amount);
      out.data[i + 1] = mix(out.data[i + 1], value, amount);
      out.data[i + 2] = mix(out.data[i + 2], value, amount);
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
    const pal = palette(params.palette);
    for (let i = 0; i < out.data.length; i += 4) {
      const chosen = pal[nearest(out.data[i], out.data[i + 1], out.data[i + 2], pal)];
      out.data[i] = chosen[0];
      out.data[i + 1] = chosen[1];
      out.data[i + 2] = chosen[2];
    }
    return out;
  }

  const PALETTE_PARAM = {
    key: 'palette',
    label: 'Палитра',
    type: 'choice',
    default: '1bit',
    options: PALETTE_OPTIONS
  };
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
    const seed = Number(params.seed) || 7;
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
    const pal = palette(params.palette);
    const strength = clamp(Number(params.strength), 0, 1);
    const amp = (strength / Math.max(1, pal.length - 1)) * 255;
    const random = makeRng(Number(params.seed) || 1);
    for (let i = 0; i < img.data.length; i += 4) {
      const offset = (random() - 0.5) * amp;
      const chosen = pal[nearest(img.data[i] + offset, img.data[i + 1] + offset, img.data[i + 2] + offset, pal)];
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
        PALETTE_PARAM,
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
        { key: 'matrix', label: 'Матрица', type: 'choice', default: 8, options: [[2, '2×2'], [4, '4×4'], [8, '8×8'], [16, '16×16']] },
        PALETTE_PARAM,
        STRENGTH_PARAM,
        PIXEL_PARAM
      ],
      apply: ordered
    },
    'dither.blue_noise': {
      name: 'Blue-noise', category: 'Дизеринг',
      description: 'Порог по маске с подавленными низкими частотами.',
      params: [PALETTE_PARAM, STRENGTH_PARAM, PIXEL_PARAM],
      apply: blueNoise
    },
    'dither.threshold': {
      name: 'Порог', category: 'Дизеринг',
      description: 'Два цвета с настраиваемой мягкостью границы.',
      params: [
        { key: 'threshold', label: 'Порог', type: 'range', default: 0.5, min: 0, max: 1, step: 0.01 },
        { key: 'softness', label: 'Мягкость', type: 'range', default: 0, min: 0, max: 0.5, step: 0.01 },
        { key: 'ink', label: 'Чернила', type: 'color', default: '#000000' },
        { key: 'paper', label: 'Бумага', type: 'color', default: '#FFFFFF' }
      ],
      apply: threshold
    },
    'dither.random': {
      name: 'Случайный дизеринг', category: 'Дизеринг',
      description: 'Равномерный шум вместо матрицы порогов.',
      params: [PALETTE_PARAM, STRENGTH_PARAM, PIXEL_PARAM, { key: 'seed', label: 'Зерно', type: 'int', default: 1, min: 0, max: 99999, step: 1 }],
      apply: randomDither
    },
    'halftone.am': {
      name: 'AM-растр', category: 'Растр',
      description: 'Поворотный точечный растр с формой точки и dot gain.',
      params: [
        { key: 'cell', label: 'Ячейка, px', type: 'range', default: 8, min: 3, max: 40, step: 1 },
        { key: 'angle', label: 'Угол, °', type: 'range', default: 45, min: 0, max: 90, step: 1 },
        { key: 'shape', label: 'Форма', type: 'choice', default: 'circle', options: SHAPES },
        { key: 'gain', label: 'Dot gain', type: 'range', default: 1, min: 0.4, max: 2, step: 0.05 },
        { key: 'ink', label: 'Краска', type: 'color', default: '#171513' },
        { key: 'paper', label: 'Бумага', type: 'color', default: '#F3EBD9' }
      ],
      apply: halftoneAM
    },
    'halftone.cmyk': {
      name: 'CMYK-растр', category: 'Растр',
      description: 'Генерация чёрного, предел краски, четыре угла 15/75/0/45°.',
      params: [
        { key: 'cell', label: 'Ячейка, px', type: 'range', default: 12, min: 4, max: 40, step: 1 },
        { key: 'black', label: 'Генерация чёрного', type: 'range', default: 0.7, min: 0, max: 1, step: 0.05 },
        { key: 'ink_limit', label: 'Предел краски, %', type: 'range', default: 300, min: 100, max: 400, step: 10 }
      ],
      apply: halftoneCMYK
    },
    'halftone.riso': {
      name: 'Riso: две краски', category: 'Растр',
      description: 'Две краски с раздельными растрами, сдвигом приводки и зерном.',
      params: [
        { key: 'cell', label: 'Ячейка, px', type: 'range', default: 9, min: 3, max: 40, step: 1 },
        { key: 'angle1', label: 'Угол краски 1', type: 'range', default: 15, min: 0, max: 90, step: 1 },
        { key: 'angle2', label: 'Угол краски 2', type: 'range', default: 75, min: 0, max: 90, step: 1 },
        { key: 'dot_gain', label: 'Прирост точки', type: 'range', default: 0.12, min: 0, max: 1, step: 0.02 },
        { key: 'second_density', label: 'Плотность краски 2', type: 'range', default: 0.4, min: 0, max: 1, step: 0.05 },
        { key: 'misregistration', label: 'Сдвиг приводки', type: 'range', default: 2, min: 0, max: 10, step: 0.5 },
        { key: 'grain', label: 'Зерно', type: 'range', default: 0.18, min: 0, max: 1, step: 0.02 },
        { key: 'ink1', label: 'Краска 1', type: 'color', default: '#E2452F' },
        { key: 'ink2', label: 'Краска 2', type: 'color', default: '#1F4E8C' },
        { key: 'paper', label: 'Бумага', type: 'color', default: '#F5EFE2' },
        { key: 'seed', label: 'Зерно', type: 'int', default: 7, min: 0, max: 99999, step: 1 }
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
    'retro.scanlines': {
      name: 'Скан-линии', category: 'Retro',
      description: 'Тёмные строки с регулируемым шагом и плотностью.',
      params: [
        { key: 'spacing', label: 'Шаг, px', type: 'range', default: 4, min: 2, max: 16, step: 1 },
        { key: 'thickness', label: 'Толщина', type: 'range', default: 0.35, min: 0.05, max: 0.9, step: 0.05 },
        { key: 'opacity', label: 'Плотность', type: 'range', default: 0.4, min: 0, max: 1, step: 0.05 }
      ],
      apply: scanlines
    },
    'retro.crt': {
      name: 'CRT-экран', category: 'Retro',
      description: 'Скан-линии, виньетка и RGB-маска.',
      params: [
        { key: 'scanlines', label: 'Шаг линий', type: 'range', default: 4, min: 2, max: 16, step: 1 },
        { key: 'vignette', label: 'Виньетка', type: 'range', default: 0.5, min: 0, max: 1, step: 0.05 },
        { key: 'mask', label: 'RGB-маска', type: 'range', default: 0.35, min: 0, max: 1, step: 0.05 }
      ],
      apply: crt
    },
    'retro.vhs': {
      name: 'VHS', category: 'Retro',
      description: 'Дрожание строк, хроматический сдвиг, трекинг и зерно.',
      params: [
        { key: 'jitter', label: 'Дрожание, px', type: 'range', default: 2, min: 0, max: 12, step: 0.5 },
        { key: 'chroma', label: 'Сдвиг цвета, px', type: 'range', default: 2, min: 0, max: 12, step: 1 },
        { key: 'noise', label: 'Зерно', type: 'range', default: 0.08, min: 0, max: 0.4, step: 0.01 },
        { key: 'tracking', label: 'Трекинг', type: 'range', default: 0.08, min: 0, max: 0.5, step: 0.01 },
        { key: 'dropout', label: 'Выпадения', type: 'range', default: 0.35, min: 0, max: 1, step: 0.05 },
        { key: 'seed', label: 'Зерно', type: 'int', default: 11, min: 0, max: 99999, step: 1 }
      ],
      apply: vhs
    },
    'retro.lcd': {
      name: 'LCD-экран (Game Boy)', category: 'Retro',
      description: 'Крупные пиксели DMG, сетка матрицы, послесвечение и свечение.',
      params: [
        { key: 'block', label: 'Пиксель, px', type: 'range', default: 5, min: 2, max: 24, step: 1 },
        { key: 'grid', label: 'Сетка', type: 'range', default: 0.35, min: 0, max: 1, step: 0.05 },
        { key: 'ghost', label: 'Послесвечение', type: 'range', default: 0.18, min: 0, max: 1, step: 0.05 },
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
        { key: 'seed', label: 'Зерно кадра', type: 'int', default: 35, min: 0, max: 99999, step: 1 }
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
        { key: 'levels', label: 'Уровней', type: 'range', default: 5, min: 2, max: 32, step: 1 }
      ],
      apply: posterize
    },
    'retro.duotone': {
      name: 'Дуотон', category: 'Retro',
      description: 'Две краски по яркости.',
      params: [
        { key: 'dark', label: 'Тени', type: 'color', default: '#141A2E' },
        { key: 'light', label: 'Свет', type: 'color', default: '#F2A63C' }
      ],
      apply: duotone
    },
    'retro.pixelate': {
      name: 'Пикселизация', category: 'Retro',
      description: 'Средний цвет блока, без «дыр» на границах.',
      params: [
        { key: 'block', label: 'Блок, px', type: 'range', default: 4, min: 2, max: 48, step: 1 }
      ],
      apply: pixelate
    },
    'glitch.slice': {
      name: 'Slice-глитч', category: 'Glitch',
      description: 'Сдвиг случайных горизонтальных срезов.',
      params: [
        { key: 'slices', label: 'Срезов', type: 'range', default: 12, min: 2, max: 60, step: 1 },
        { key: 'shift', label: 'Сдвиг, px', type: 'range', default: 24, min: 1, max: 160, step: 1 },
        { key: 'seed', label: 'Зерно', type: 'int', default: 7, min: 0, max: 99999, step: 1 }
      ],
      apply: slice
    },
    'glitch.block_displace': {
      name: 'Смещение блоков', category: 'Glitch',
      description: 'Прямоугольные фрагменты переносятся из других мест кадра.',
      params: [
        { key: 'count', label: 'Блоков', type: 'range', default: 12, min: 1, max: 100, step: 1 },
        { key: 'block_size', label: 'Размер, px', type: 'range', default: 40, min: 8, max: 200, step: 4 },
        { key: 'offset', label: 'Смещение, px', type: 'range', default: 80, min: 1, max: 400, step: 4 },
        { key: 'wrap', label: 'Заворачивать', type: 'bool', default: true },
        { key: 'seed', label: 'Зерно', type: 'int', default: 2, min: 0, max: 99999, step: 1 }
      ],
      apply: blockDisplace
    },
    'glitch.channel_shift': {
      name: 'Сдвиг каналов', category: 'Glitch',
      description: 'Красный и синий каналы расходятся по X/Y.',
      params: [
        { key: 'dx', label: 'Сдвиг X, px', type: 'range', default: 4, min: -40, max: 40, step: 1 },
        { key: 'dy', label: 'Сдвиг Y, px', type: 'range', default: 0, min: -40, max: 40, step: 1 }
      ],
      apply: channelShift
    },
    'glitch.noise': {
      name: 'Шум', category: 'Glitch',
      description: 'Цветной или монохромный шум с зерном.',
      params: [
        { key: 'amount', label: 'Сила', type: 'range', default: 0.08, min: 0, max: 0.6, step: 0.01 },
        { key: 'mono', label: 'Монохром', type: 'bool', default: false },
        { key: 'seed', label: 'Зерно', type: 'int', default: 3, min: 0, max: 99999, step: 1 }
      ],
      apply: noise
    },
    'glitch.pixel_sort': {
      name: 'Pixel sort', category: 'Glitch',
      description: 'Сортировка ярких участков строк или столбцов.',
      params: [
        { key: 'threshold', label: 'Порог', type: 'range', default: 0.45, min: 0, max: 1, step: 0.01 },
        { key: 'direction', label: 'Ось', type: 'choice', default: 'horizontal', options: [['horizontal', 'Строки'], ['vertical', 'Столбцы']] },
        { key: 'reverse', label: 'По убыванию', type: 'bool', default: false }
      ],
      apply: pixelSort
    },
    'glitch.datamosh': {
      name: 'Датамош', category: 'Glitch',
      description: 'Макроблоки по вектору движения и цветовой хвост.',
      params: [
        { key: 'block', label: 'Макроблок, px', type: 'range', default: 48, min: 8, max: 160, step: 4 },
        { key: 'intensity', label: 'Смещение', type: 'range', default: 0.9, min: 0, max: 2, step: 0.05 },
        { key: 'smear', label: 'Хвост цвета', type: 'range', default: 0.9, min: 0, max: 1, step: 0.05 },
        { key: 'seed', label: 'Зерно', type: 'int', default: 21, min: 0, max: 99999, step: 1 }
      ],
      apply: datamosh
    },
    'glitch.jpeg': {
      name: 'JPEG-повреждение', category: 'Glitch',
      description: 'Блочные артефакты сжатия, ringing и потерянные макроблоки.',
      params: [
        { key: 'quality', label: 'Качество', type: 'range', default: 30, min: 1, max: 95, step: 1 },
        { key: 'corruption', label: 'Повреждение', type: 'range', default: 0.01, min: 0, max: 0.08, step: 0.005 },
        { key: 'seed', label: 'Зерно', type: 'int', default: 12, min: 0, max: 99999, step: 1 }
      ],
      apply: jpegDamage
    },
    'color.grayscale': {
      name: 'Ч/б', category: 'Цвет',
      description: 'Взвешенная яркость Rec. 709 с регулируемой силой.',
      params: [{ key: 'amount', label: 'Сила', type: 'range', default: 1, min: 0, max: 1, step: 0.05 }],
      apply: grayscale
    },
    'color.tone': {
      name: 'Тон', category: 'Цвет',
      description: 'Экспозиция, контраст, гамма и насыщенность.',
      params: [
        { key: 'exposure', label: 'Экспозиция', type: 'range', default: 0, min: -2, max: 2, step: 0.05 },
        { key: 'contrast', label: 'Контраст', type: 'range', default: 0, min: -0.8, max: 0.8, step: 0.05 },
        { key: 'gamma', label: 'Гамма', type: 'range', default: 1, min: 0.3, max: 2.5, step: 0.05 },
        { key: 'saturation', label: 'Насыщенность', type: 'range', default: 1, min: 0, max: 2, step: 0.05 }
      ],
      apply: tone
    },
    'color.palette_map': {
      name: 'Палитра', category: 'Цвет',
      description: 'Ближайший цвет палитры без дизеринга.',
      params: [PALETTE_PARAM],
      apply: paletteMap
    }
  };

  const categories = ['Дизеринг', 'Растр', 'Retro', 'Glitch', 'Цвет'];
  const effectIds = Object.keys(effects);

  function defaults(effect) {
    const result = {};
    effects[effect].params.forEach((param) => { result[param.key] = param.default; });
    return result;
  }

  function normalizeParams(effect, params) {
    return Object.assign(defaults(effect), params || {});
  }

  function applyPipeline(image, steps, ctx) {
    let current = {
      width: image.width,
      height: image.height,
      data: new Uint8ClampedArray(image.data)
    };
    const context = Object.assign({ scale: 1 }, ctx || {});
    for (let index = 0; index < steps.length; index += 1) {
      const step = steps[index];
      if (step.enabled === false) continue;
      const definition = effects[step.effect];
      if (!definition) continue;
      current = definition.apply(current, normalizeParams(step.effect, step.params), context);
      if (context.onProgress) context.onProgress(index + 1, steps.length);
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
    defaults,
    normalizeParams,
    applyPipeline,
    hasEffect: (id) => Boolean(effects[id])
  };
})(typeof self !== 'undefined' ? self : this);
