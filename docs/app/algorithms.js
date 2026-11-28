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
    const cell = Math.max(2, scaled(Number(params.cell), ctx));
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

  function halftoneCMYK(img, params, ctx) {
    const width = img.width;
    const height = img.height;
    const out = new Uint8ClampedArray(width * height * 4);
    const cell = Math.max(2, scaled(Number(params.cell), ctx));
    const angles = [15, 75, 0, 45].map((a) => a * Math.PI / 180);
    const cs = angles.map(Math.cos);
    const sn = angles.map(Math.sin);
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const i = (y * width + x) * 4;
        const r = img.data[i] / 255;
        const g = img.data[i + 1] / 255;
        const b = img.data[i + 2] / 255;
        const k = 1 - Math.max(r, g, b);
        const inv = 1 - k;
        const channels = inv <= 1e-6 ? [0, 0, 0, 1] : [
          (1 - r - k) / inv,
          (1 - g - k) / inv,
          (1 - b - k) / inv,
          k
        ];
        const dots = channels.map((coverage, channel) => {
          const u = (x * cs[channel] + y * sn[channel]) / cell;
          const v = (-x * sn[channel] + y * cs[channel]) / cell;
          const fx = u - Math.floor(u) - 0.5;
          const fy = v - Math.floor(v) - 0.5;
          return dotMask(fx, fy, 'circle', Math.sqrt(clamp(coverage, 0, 1)) * 0.78);
        });
        const black = dots[3];
        out[i] = (1 - dots[0]) * (1 - black) * 255;
        out[i + 1] = (1 - dots[1]) * (1 - black) * 255;
        out[i + 2] = (1 - dots[2]) * (1 - black) * 255;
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
        STRENGTH_PARAM
      ],
      apply: ordered
    },
    'dither.blue_noise': {
      name: 'Blue-noise', category: 'Дизеринг',
      description: 'Порог по маске с подавленными низкими частотами.',
      params: [PALETTE_PARAM, STRENGTH_PARAM],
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
    'halftone.am': {
      name: 'AM-растр', category: 'Растр',
      description: 'Поворотный точечный растр с формой точки и dot gain.',
      params: [
        { key: 'cell', label: 'Ячейка, px', type: 'range', default: 7, min: 3, max: 30, step: 1 },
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
      description: 'Четыре краски на углах 15/75/0/45°.',
      params: [
        { key: 'cell', label: 'Ячейка, px', type: 'range', default: 8, min: 3, max: 30, step: 1 }
      ],
      apply: halftoneCMYK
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
        { key: 'seed', label: 'Зерно', type: 'int', default: 11, min: 0, max: 99999, step: 1 }
      ],
      apply: vhs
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
