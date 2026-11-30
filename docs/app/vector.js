/* Dither Studio Web — векторный экспорт SVG.
 *
 * Тот же принцип, что в Windows-сборке (`ditherstudio/core/vector.py`):
 * документ состоит из настоящих `rect`/`path`/`circle`, без вложенного PNG.
 *
 *  • `pixel`  — серии одинаковых пикселей сливаются в `<rect>`; точная копия
 *               растра, компактно для пиксель-арта;
 *  • `region` — один проход по пикселям собирает границы цветов, затем контуры
 *               замыкаются, коллинеарные точки схлопываются, применяется
 *               Дуглас–Пекер; дыры идут подпути с `fill-rule="evenodd"`;
 *  • `shape`  — компактные контуры становятся `<circle>`, остальное — путь.
 *
 * Модуль не зависит от DOM: работает в node (тесты) и в браузере.
 */
(function (root) {
  'use strict';

  const MAX_ELEMENTS = 250000;
  const MAX_EDGES = 1200000;
  const MAX_LOOPS_PER_COLOR = 60000;
  const MODES = ['region', 'pixel', 'shape'];

  function VectorError(message) {
    const error = new Error(message);
    error.name = 'VectorError';
    return error;
  }

  const isHex = (value) => typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value);

  function hexToFloats(hex) {
    const clean = String(hex).replace('#', '');
    return [0, 2, 4].map((i) => parseInt(clean.slice(i, i + 2), 16) / 255);
  }

  function validate(options) {
    const o = Object.assign({}, options);
    if (!MODES.includes(o.mode)) {
      throw VectorError(`Неизвестный метод векторизации: ${o.mode} (есть ${MODES.join(', ')})`);
    }
    if (!(o.tolerance >= 1 && o.tolerance <= 64)) throw VectorError('Допуск цвета: 1…64');
    if (!(o.minRegion >= 0)) throw VectorError('Минимальная область не может быть отрицательной');
    if (!(o.simplify >= 0 && o.simplify <= 20)) throw VectorError('Упрощение контура: 0…20 px');
    if (!(o.maxColors >= 2 && o.maxColors <= 256)) throw VectorError('Число цветов: 2…256');
    if (!(o.scale >= 0.05 && o.scale <= 10)) throw VectorError('Масштаб вывода: 0,05…10');
    if (!(o.precision >= 0 && o.precision <= 4)) throw VectorError('Точность координат: 0…4 знака');
    if (o.background != null && !isHex(o.background)) {
      throw VectorError('Фон должен быть #RRGGBB или прозрачным (null)');
    }
    if (!(o.dpi >= 1 && o.dpi <= 4800)) throw VectorError('DPI: 1…4800');
    return o;
  }

  function defaults(options) {
    return Object.assign({
      mode: 'region',
      tolerance: 1,
      minRegion: 4,
      simplify: 0.6,
      maxColors: 24,
      scale: 1,
      precision: 2,
      background: '#FFFFFF',
      alphaFloor: 128,
      dpi: 96
    }, options || {});
  }

  /* Квантование: шаг удваивается, пока цветов не станет не больше предела. */
  function quantise(data, tolerance, maxColors, alphaFloor) {
    const pixels = data.length / 4;
    const keys = new Int32Array(pixels);
    let step = Math.max(1, Math.round(tolerance));
    for (;;) {
      const seen = new Set();
      for (let p = 0; p < pixels; p += 1) {
        const i = p * 4;
        if (data[i + 3] < alphaFloor) {
          keys[p] = -1;
          continue;
        }
        const r = step === 1 ? data[i] : Math.min(255, Math.round(data[i] / step) * step + (step >> 1));
        const g = step === 1 ? data[i + 1] : Math.min(255, Math.round(data[i + 1] / step) * step + (step >> 1));
        const b = step === 1 ? data[i + 2] : Math.min(255, Math.round(data[i + 2] / step) * step + (step >> 1));
        const key = (r << 16) | (g << 8) | b;
        keys[p] = key;
        seen.add(key);
      }
      if (seen.size <= maxColors) return { keys, colors: seen.size };
      if (step >= 128) return { keys: reduceToPalette(keys, maxColors), colors: maxColors };
      step = step > 1 ? step * 2 : 2;
    }
  }

  /* Оставляем самые частые цвета, остальные пиксели тянем к ближайшему из них.
   * Результат мемоизируется по ключу, поэтому сложность — число уникальных
   * цветов × предел, а не число пикселей. */
  function reduceToPalette(keys, maxColors) {
    const counts = new Map();
    for (let p = 0; p < keys.length; p += 1) {
      const key = keys[p];
      if (key < 0) continue;
      counts.set(key, (counts.get(key) || 0) + 1);
    }
    const palette = Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, maxColors)
      .map(([key]) => key);
    const memo = new Map();
    for (let p = 0; p < keys.length; p += 1) {
      const key = keys[p];
      if (key < 0) continue;
      let mapped = memo.get(key);
      if (mapped === undefined) {
        const r = (key >> 16) & 255;
        const g = (key >> 8) & 255;
        const b = key & 255;
        let best = palette[0];
        let bestDistance = Infinity;
        for (const candidate of palette) {
          const dr = r - ((candidate >> 16) & 255);
          const dg = g - ((candidate >> 8) & 255);
          const db = b - (candidate & 255);
          const distance = dr * dr + dg * dg + db * db;
          if (distance < bestDistance) {
            bestDistance = distance;
            best = candidate;
          }
        }
        mapped = best;
        memo.set(key, mapped);
      }
      keys[p] = mapped;
    }
    return keys;
  }

  const hexOf = (key) => '#' + key.toString(16).padStart(6, '0');
  const fmt = (value, precision) => {
    if (value === Math.round(value)) return String(Math.round(value));
    const text = value.toFixed(precision);
    return text.replace(/\.?0+$/, '') || '0';
  };

  function colorCounts(keys) {
    const counts = new Map();
    for (let p = 0; p < keys.length; p += 1) {
      const key = keys[p];
      if (key < 0) continue;
      counts.set(key, (counts.get(key) || 0) + 1);
    }
    return Array.from(counts.entries()).sort((a, b) => b[1] - a[1]);
  }

  /* ------------------------------------------------------------- pixel */
  function pixelLayer(keys, width, height, options) {
    const rects = [];
    let active = new Map();
    for (let y = 0; y < height; y += 1) {
      const seen = new Set();
      let x = 0;
      while (x < width) {
        const key = keys[y * width + x];
        let end = x + 1;
        while (end < width && keys[y * width + end] === key) end += 1;
        if (key >= 0) {
          const id = `${x}|${end}|${key}`;
          seen.add(id);
          const entry = active.get(id);
          if (entry) entry.y1 = y;
          else active.set(id, { y0: y, y1: y });
        }
        x = end;
      }
      for (const id of Array.from(active.keys())) {
        if (seen.has(id)) continue;
        const entry = active.get(id);
        active.delete(id);
        const [x0, x1, key] = id.split('|');
        const rect = { x: Number(x0), y: entry.y0, w: Number(x1) - Number(x0), h: entry.y1 - entry.y0 + 1, key: Number(key) };
        if (rect.w * rect.h >= Math.max(1, options.minRegion)) rects.push(rect);
      }
    }
    for (const [id, entry] of active) {
      const [x0, x1, key] = id.split('|');
      const rect = { x: Number(x0), y: entry.y0, w: Number(x1) - Number(x0), h: entry.y1 - entry.y0 + 1, key: Number(key) };
      if (rect.w * rect.h >= Math.max(1, options.minRegion)) rects.push(rect);
    }
    if (rects.length > MAX_ELEMENTS) {
      throw VectorError(`${rects.length} прямоугольников — больше предела ${MAX_ELEMENTS}: увеличьте «мин. область» или выберите метод «контуры»`);
    }
    const scale = options.scale;
    const precision = options.precision;
    const groups = new Map();
    for (const rect of rects) {
      const list = groups.get(rect.key) || [];
      list.push(`<rect x="${fmt(rect.x * scale, precision)}" y="${fmt(rect.y * scale, precision)}" width="${fmt(rect.w * scale, precision)}" height="${fmt(rect.h * scale, precision)}"/>`);
      groups.set(rect.key, list);
    }
    const body = [];
    for (const [key, list] of groups) {
      body.push(`<g fill="${hexOf(key)}">${list.join('')}</g>`);
    }
    return { body, paths: groups.size, elements: rects.length, methods: 'pixel' };
  }

  /* ------------------------------------------------------------ region */
  function collectEdges(keys, width, height) {
    const edges = new Map();
    const push = (key, x1, y1, x2, y2) => {
      let list = edges.get(key);
      if (!list) {
        list = new Map();
        edges.set(key, list);
      }
      const from = `${x1},${y1}`;
      const bucket = list.get(from);
      if (bucket) bucket.push(`${x2},${y2}`);
      else list.set(from, [`${x2},${y2}`]);
    };
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const key = keys[y * width + x];
        if (key < 0) continue;
        const up = y === 0 ? -1 : keys[(y - 1) * width + x];
        const down = y === height - 1 ? -1 : keys[(y + 1) * width + x];
        const left = x === 0 ? -1 : keys[y * width + x - 1];
        const right = x === width - 1 ? -1 : keys[y * width + x + 1];
        if (up !== key) push(key, x, y, x + 1, y);
        if (right !== key) push(key, x + 1, y, x + 1, y + 1);
        if (down !== key) push(key, x + 1, y + 1, x, y + 1);
        if (left !== key) push(key, x, y + 1, x, y);
      }
    }
    return edges;
  }

  function traceLoops(edgeMap) {
    const loops = [];
    let operations = 0;
    for (const startKey of Array.from(edgeMap.keys())) {
      let bucket = edgeMap.get(startKey);
      while (bucket && bucket.length) {
        const start = startKey.split(',').map(Number);
        const loop = [start];
        let cx = start[0];
        let cy = start[1];
        let px = cx - 1;
        let py = cy;
        let closed = false;
        let guard = 0;
        for (;;) {
          guard += 1;
          operations += 1;
          if (guard > 200000 || operations > MAX_EDGES) {
            throw VectorError('Слишком сложный контур: уменьшите детализацию или допуск цвета');
          }
          const from = `${cx},${cy}`;
          const candidates = edgeMap.get(from);
          if (!candidates || !candidates.length) break;
          const dx = cx - px;
          const dy = cy - py;
          let bestIndex = 0;
          let bestScore = -Infinity;
          for (let index = 0; index < candidates.length; index += 1) {
            const parts = candidates[index].split(',');
            const ex = Number(parts[0]) - cx;
            const ey = Number(parts[1]) - cy;
            // Правый поворот: сначала поворот по часовой, потом сохранение направления.
            const score = (dx * ey - dy * ex) * 4 + (dx * ex + dy * ey);
            if (score > bestScore) {
              bestScore = score;
              bestIndex = index;
            }
          }
          const next = candidates.splice(bestIndex, 1)[0];
          if (!candidates.length) edgeMap.delete(from);
          px = cx;
          py = cy;
          const parts = next.split(',');
          cx = Number(parts[0]);
          cy = Number(parts[1]);
          if (cx === start[0] && cy === start[1]) {
            closed = true;
            break;
          }
          loop.push([cx, cy]);
        }
        if (closed && loop.length >= 4) loops.push(loop);
      }
    }
    return loops;
  }

  function dropCollinear(loop) {
    const result = [];
    const count = loop.length;
    for (let index = 0; index < count; index += 1) {
      const [px, py] = loop[(index - 1 + count) % count];
      const [cx, cy] = loop[index];
      const [nx, ny] = loop[(index + 1) % count];
      if ((cx - px) * (ny - cy) - (cy - py) * (nx - cx) !== 0) result.push([cx, cy]);
    }
    return result.length >= 3 ? result : loop.slice();
  }

  function rdp(points, tolerance) {
    if (points.length < 3 || tolerance <= 0) return points.slice();
    const [sx, sy] = points[0];
    const [ex, ey] = points[points.length - 1];
    const vx = ex - sx;
    const vy = ey - sy;
    const length = Math.hypot(vx, vy);
    let index = 0;
    let best = -1;
    for (let i = 1; i < points.length - 1; i += 1) {
      const [px, py] = points[i];
      let distance;
      if (length < 1e-9) distance = Math.hypot(px - sx, py - sy);
      else distance = Math.abs(((px - sx) * -vy + (py - sy) * vx) / length);
      if (distance > best) {
        best = distance;
        index = i;
      }
    }
    if (best <= tolerance) return [points[0], points[points.length - 1]];
    const left = rdp(points.slice(0, index + 1), tolerance);
    const right = rdp(points.slice(index), tolerance);
    return left.slice(0, -1).concat(right);
  }

  function simplifyLoop(points, tolerance) {
    if (points.length < 5 || tolerance <= 0) return points.slice();
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const [x, y] of points) {
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
    }
    if (maxX - minX <= 2 * tolerance && maxY - minY <= 2 * tolerance) return points.slice();
    let far = 0;
    let best = -1;
    for (let i = 1; i < points.length; i += 1) {
      const distance = Math.hypot(points[i][0] - points[0][0], points[i][1] - points[0][1]);
      if (distance > best) {
        best = distance;
        far = i;
      }
    }
    if (far <= 1 || far >= points.length - 1) return points.slice();
    const first = rdp(points.slice(0, far + 1), tolerance);
    const second = rdp(points.slice(far), tolerance);
    return first.slice(0, -1).concat(second.slice(0, -1));
  }

  function shoelace(loop) {
    let area = 0;
    for (let i = 0; i < loop.length; i += 1) {
      const [x1, y1] = loop[i];
      const [x2, y2] = loop[(i + 1) % loop.length];
      area += x1 * y2 - x2 * y1;
    }
    return area / 2;
  }

  function bounds(loop) {
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    for (const [x, y] of loop) {
      if (x < x0) x0 = x;
      if (y < y0) y0 = y;
      if (x > x1) x1 = x;
      if (y > y1) y1 = y;
    }
    return [x0, y0, x1, y1];
  }

  function pathData(loops, precision, scale) {
    const parts = [];
    for (const loop of loops) {
      if (loop.length < 3) continue;
      const [x0, y0] = loop[0];
      let segment = `M${fmt(x0 * scale, precision)} ${fmt(y0 * scale, precision)}`;
      for (let i = 1; i < loop.length; i += 1) {
        segment += `L${fmt(loop[i][0] * scale, precision)} ${fmt(loop[i][1] * scale, precision)}`;
      }
      parts.push(segment + 'Z');
    }
    return parts.join('');
  }

  function regionLayers(keys, width, height, options) {
    const edges = collectEdges(keys, width, height);
    let totalEdges = 0;
    for (const map of edges.values()) totalEdges += map.size;
    if (totalEdges > MAX_EDGES) {
      throw VectorError('Слишком много границ: изображение слишком шумное для контуров. Увеличьте допуск цвета или «мин. область»');
    }
    const body = [];
    let paths = 0;
    let elements = 0;
    let usedShape = false;
    const scale = options.scale;
    const precision = options.precision;
    for (const [key, count] of colorCounts(keys)) {
      if (count < Math.max(1, options.minRegion)) continue;
      const edgeMap = edges.get(key);
      if (!edgeMap) continue;
      let loops;
      try {
        loops = traceLoops(edgeMap);
      } catch (error) {
        throw error;
      }
      if (!loops.length) continue;
      const shapes = [];
      for (const raw of loops) {
        const points = simplifyLoop(dropCollinear(raw), options.simplify);
        if (points.length < 3) continue;
        shapes.push({ points, area: Math.abs(shoelace(points)), box: bounds(points) });
      }
      // Мелкие острова отбрасываем до проверки лимита: иначе шумовой растр
      // упирается в предел из-за точек в один пиксель, которые всё равно не нужны.
      const minArea = Math.max(1, options.minRegion);
      const kept = shapes.filter((shape) => shape.area >= minArea);
      if (kept.length > MAX_LOOPS_PER_COLOR) {
        throw VectorError(
          `Цвет ${hexOf(key)}: ${kept.length} контуров — слишком мелкая детализация для метода «контуры». Выберите метод «пиксели» или увеличите «мин. область»`
        );
      }
      shapes.length = 0;
      shapes.push(...kept);
      shapes.sort((a, b) => b.area - a.area);
      const outers = [];
      const outerBoxes = [];
      const holes = [];
      for (const shape of shapes) {
        const inside = outerBoxes.some(
          (box) => box[0] <= shape.box[0] && box[1] <= shape.box[1] && box[2] >= shape.box[2] && box[3] >= shape.box[3]
        );
        if (inside) holes.push(shape.points);
        else {
          outers.push(shape.points);
          outerBoxes.push(shape.box);
        }
      }
      if (!outers.length && !holes.length) continue;

      // Дыры крепим к самому маленькому контейнеру, чтобы evenodd не заливал их.
      const groups = outers.map((outer) => ({ outer, holes: [] }));
      const outerBounds = outers.map(bounds);
      for (const hole of holes) {
        const hb = bounds(hole);
        let bestIndex = -1;
        let bestArea = Infinity;
        for (let index = 0; index < outerBounds.length; index += 1) {
          const ob = outerBounds[index];
          if (ob[0] <= hb[0] && ob[1] <= hb[1] && ob[2] >= hb[2] && ob[3] >= hb[3]) {
            const area = (ob[2] - ob[0]) * (ob[3] - ob[1]);
            if (area < bestArea) {
              bestArea = area;
              bestIndex = index;
            }
          }
        }
        if (bestIndex >= 0) groups[bestIndex].holes.push(hole);
      }

      const primitives = [];
      const keepOuters = [];
      const keepHoles = [];
      for (const group of groups) {
        const area = Math.abs(shoelace(group.outer));
        if (area < Math.max(1, options.minRegion)) continue;
        if (options.mode === 'shape' && group.holes.length === 0) {
          const [bx0, by0, bx1, by1] = bounds(group.outer);
          const bw = Math.max(1e-6, bx1 - bx0);
          const bh = Math.max(1e-6, by1 - by0);
          const squareness = area / (bw * bh);
          const radius = Math.sqrt(area / Math.PI);
          if (radius >= 1 && squareness >= 0.62) {
            usedShape = true;
            const cx = (bx0 + bx1) / 2;
            const cy = (by0 + by1) / 2;
            primitives.push(`<circle cx="${fmt(cx * scale, precision)}" cy="${fmt(cy * scale, precision)}" r="${fmt(radius * scale, precision)}"/>`);
            continue;
          }
        }
        keepOuters.push(group.outer);
        for (const hole of group.holes) keepHoles.push(hole);
      }
      if (primitives.length) {
        body.push(`<g fill="${hexOf(key)}">${primitives.join('')}</g>`);
        paths += 1;
        elements += primitives.length;
      }
      const data = pathData(keepOuters.concat(keepHoles), precision, scale);
      if (data) {
        body.push(`<path fill="${hexOf(key)}" fill-rule="evenodd" d="${data}"/>`);
        paths += 1;
        elements += keepOuters.length + keepHoles.length;
      }
    }
    return { body, paths, elements, methods: usedShape ? 'shape' : 'region' };
  }

  function documentSvg(width, height, options, body) {
    const scale = options.scale;
    const mmW = (width / options.dpi) * 25.4;
    const mmH = (height / options.dpi) * 25.4;
    const viewW = fmt(width * scale, options.precision);
    const viewH = fmt(height * scale, options.precision);
    const crisp = options.mode === 'pixel' || options.mode === 'region';
    const parts = [
      '<?xml version="1.0" encoding="UTF-8"?>',
      `<svg xmlns="http://www.w3.org/2000/svg" width="${mmW.toFixed(3)}mm" height="${mmH.toFixed(3)}mm" viewBox="0 0 ${viewW} ${viewH}" shape-rendering="${crisp ? 'crispEdges' : 'geometricPrecision'}">`,
      '<title>Dither Studio — вектор</title>'
    ];
    if (options.background) {
      parts.push(`<rect x="0" y="0" width="${viewW}" height="${viewH}" fill="${String(options.background).toLowerCase()}"/>`);
    }
    parts.push(...body);
    parts.push('</svg>');
    return parts.join('\n') + '\n';
  }

  function imageToSvg(image, options) {
    if (!image || !image.data) throw VectorError('Нет изображения для векторизации');
    const width = image.width;
    const height = image.height;
    if (!(width >= 1 && height >= 1)) throw VectorError('Пустое изображение нельзя векторизовать');
    const opts = validate(defaults(options));
    if (width * height > 40000000) throw VectorError('Изображение больше 40 Мп: уменьшите размер перед векторизацией');
    const { keys, colors } = quantise(image.data, opts.tolerance, opts.maxColors, opts.alphaFloor);
    const layer = opts.mode === 'pixel'
      ? pixelLayer(keys, width, height, opts)
      : regionLayers(keys, width, height, opts);
    const svg = documentSvg(width, height, opts, layer.body);
    return {
      svg,
      width,
      height,
      colors,
      paths: layer.paths,
      elements: layer.elements,
      methods: layer.methods,
      bytes: svg.length
    };
  }

  root.DSA_VECTOR = { MODES, MAX_ELEMENTS, VectorError, defaults, imageToSvg };
})(typeof self !== 'undefined' ? self : this);
