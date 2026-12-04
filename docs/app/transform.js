/* Dither Studio Web — геометрия кадра: обрезка, поворот, отражение,
 * масштабирование и перспектива.
 *
 * Модуль чистый: ни DOM, ни canvas, ни OffscreenCanvas, ни промисов. Картинка —
 * обычный объект {width, height, data} в порядке RGBA (длина width*height*4),
 * поэтому один и тот же код работает на странице, в воркере и в тестах Node.
 *
 * Инварианты:
 *   • вход не меняется: каждая функция возвращает НОВУЮ картинку, поэтому
 *     app.js может держать кадры как значения и сравнивать их по ссылке;
 *   • в результат не попадают NaN, Infinity и индексы за границей: каждый байт
 *     пишется через byte(), где есть явная проверка Number.isFinite;
 *   • размеры целые, ≥ 1 и не больше MAX_OUTPUT_PIXELS (24 Мп), иначе
 *     TransformError с русским текстом — его показывает диалог;
 *   • интерполяция покомпонентная, без премультипликации: альфа не подмеши-
 *     вается в цвет, прозрачные края не темнеют;
 *   • положительный угол поворота — ПО ЧАСОВОЙ СТРЕЛКЕ в экранных координатах
 *     (y вниз), как у canvas.rotate(); углы нормализуются по модулю 360;
 *   • углы перспективы — TL, TR, BR, BL (левый верх, правый верх, правый низ,
 *     левый низ) в НОРМАЛИЗОВАННЫХ координатах ИСТОЧНИКА; гомография строится
 *     от единичного квадрата К ЧЕТЫРЁХУГОЛЬНИКУ, поэтому эта область источника
 *     растягивается на весь кадр результата;
 *   • порядок apply(): отражение → поворот → перспектива → размер → обрезка.
 *     Так обрезка считается в координатах уже готового кадра, а масштаб идёт
 *     последним — ресемплинг выполняется один раз.
 */
(function (root) {
  'use strict';

  var MAX_OUTPUT_PIXELS = 24000000;

  var METHODS = [
    ['nearest', 'Ближайший'],
    ['bilinear', 'Билинейная'],
    ['bicubic', 'Бикубическая'],
    ['lanczos3', 'Ланцош 3']
  ];

  var METHOD_IDS = METHODS.map(function (entry) { return entry[0]; });

  var METHOD_LABELS = {};
  METHODS.forEach(function (entry) { METHOD_LABELS[entry[0]] = entry[1]; });

  // Эталон настроек: наружу отдаётся копия, поэтому случайная правка
  // DSTRANSFORM.DEFAULTS не меняет поведение модуля.
  var BASE = {
    crop: { x: 0, y: 0, w: 1, h: 1 },
    rotate: { angle: 0, fill: '#000000', fillAlpha: 255, expand: true },
    resize: { width: 0, height: 0, method: 'bilinear', keepAspect: true },
    perspective: {
      corners: [
        { x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }
      ]
    },
    flip: { horizontal: false, vertical: false }
  };

  var HEX = /^[0-9a-fA-F]{6}$/;
  var EPSILON = 1e-9;
  var IDENTITY_CORNERS = [[0, 0], [1, 0], [1, 1], [0, 1]];
  var KERNEL_RADIUS = { bilinear: 1, bicubic: 2, lanczos3: 3 };

  // --------------------------------------------------------------- ошибки

  function TransformError(message) {
    if (!(this instanceof TransformError)) return new TransformError(message);
    this.message = String(message);
    this.name = 'TransformError';
    if (Error.captureStackTrace) Error.captureStackTrace(this, TransformError);
  }
  TransformError.prototype = Object.create(Error.prototype);
  TransformError.prototype.constructor = TransformError;

  function fail(message) {
    throw new TransformError(message);
  }

  // ------------------------------------------------------------ примитивы

  function cloneDefaults(value) {
    if (Array.isArray(value)) return value.map(cloneDefaults);
    if (value && typeof value === 'object') {
      var result = {};
      Object.keys(value).forEach(function (key) { result[key] = cloneDefaults(value[key]); });
      return result;
    }
    return value;
  }

  var DEFAULTS = cloneDefaults(BASE);

  function clamp(value, min, max) {
    return value < min ? min : value > max ? max : value;
  }

  function clampInt(value, min, max) {
    if (value < min) return min;
    if (value > max) return max;
    return value | 0;
  }

  // Единственный способ записать байт: явная проверка на конечность, округление
  // и обрезка по 0…255. Ноль остаётся нулём — никакого `|| 0` на валидном 0.
  function byte(value) {
    if (!Number.isFinite(value)) return 0;
    var rounded = Math.round(value);
    if (rounded <= 0) return 0;
    if (rounded >= 255) return 255;
    return rounded;
  }

  // Число из UI: пустое значение — это «не задано» (берём умолчание), а вот
  // NaN/Infinity/«abc» — ошибка с понятным русским текстом.
  function finite(value, name, fallback) {
    if (value === undefined || value === null || value === '') return fallback;
    var number = Number(value);
    if (!Number.isFinite(number)) fail('«' + name + '»: нужно конечное число');
    return number;
  }

  function toBool(value, fallback) {
    if (value === undefined || value === null) return Boolean(fallback);
    return Boolean(value);
  }

  function imageSize(image) {
    if (!image || typeof image !== 'object') {
      fail('Изображение: ожидается объект {width, height, data}');
    }
    var width = Number(image.width);
    var height = Number(image.height);
    if (!Number.isFinite(width) || !Number.isFinite(height) ||
        width < 1 || height < 1 || Math.floor(width) !== width || Math.floor(height) !== height) {
      fail('Изображение: ширина и высота должны быть целыми и не меньше 1');
    }
    var data = image.data;
    if (!data || typeof data.length !== 'number' || data.length < width * height * 4) {
      fail('Изображение: данных RGBA меньше, чем width*height*4');
    }
    return { width: width, height: height };
  }

  function checkOutput(width, height) {
    if (!Number.isFinite(width) || !Number.isFinite(height) ||
        width < 1 || height < 1 || Math.floor(width) !== width || Math.floor(height) !== height) {
      fail('Размер результата должен быть целым и не меньше 1×1');
    }
    if (width * height > MAX_OUTPUT_PIXELS) {
      fail('Результат ' + width + '×' + height + ' больше предела ' +
        MAX_OUTPUT_PIXELS + ' пикселей (24 Мп)');
    }
  }

  function copyOf(image, size) {
    var total = size.width * size.height * 4;
    var data = new Uint8ClampedArray(total);
    var source = image.data;
    if (typeof source.subarray === 'function') data.set(source.subarray(0, total));
    else data.set(Array.prototype.slice.call(source, 0, total));
    return { width: size.width, height: size.height, data: data };
  }

  // Копия строки байт: один проход по пикселям без промежуточных массивов.
  function copyRun(target, targetOffset, source, sourceOffset, count) {
    if (count <= 0) return;
    if (typeof source.subarray === 'function') {
      target.set(source.subarray(sourceOffset, sourceOffset + count), targetOffset);
      return;
    }
    for (var i = 0; i < count; i += 1) target[targetOffset + i] = source[sourceOffset + i];
  }

  // ---------------------------------------------------------------- цвета

  function parseHex(text) {
    var value = String(text === undefined || text === null ? BASE.rotate.fill : text).trim().replace(/^#/, '');
    if (value.length === 3) {
      value = value.charAt(0) + value.charAt(0) + value.charAt(1) + value.charAt(1) +
        value.charAt(2) + value.charAt(2);
    }
    if (!HEX.test(value)) {
      value = BASE.rotate.fill.replace(/^#/, '');
    }
    return {
      hex: '#' + value.toLowerCase(),
      rgb: [
        parseInt(value.slice(0, 2), 16),
        parseInt(value.slice(2, 4), 16),
        parseInt(value.slice(4, 6), 16)
      ]
    };
  }

  // ------------------------------------------------------------ нормализация

  function normalizeMethod(value) {
    var id = String(value === undefined || value === null ? '' : value).trim().toLowerCase();
    if (id === 'cubic') id = 'bicubic';
    if (id === 'nearest' || KERNEL_RADIUS[id]) return id;
    return BASE.resize.method;
  }

  function normalizeCrop(rect) {
    var source = rect || {};
    var x = clamp(finite(source.x, 'crop.x', BASE.crop.x), 0, 1);
    var y = clamp(finite(source.y, 'crop.y', BASE.crop.y), 0, 1);
    // Кадр не может начинаться на последнем пикселе: оставляем хотя бы 1 px.
    if (x > 1 - 1e-6) x = 1 - 1e-6;
    if (y > 1 - 1e-6) y = 1 - 1e-6;
    var w = finite(source.w, 'crop.w', BASE.crop.w);
    var h = finite(source.h, 'crop.h', BASE.crop.h);
    if (w <= 0 || h <= 0) fail('Обрезка: ширина и высота должны быть больше нуля');
    return { x: x, y: y, w: Math.min(w, 1 - x), h: Math.min(h, 1 - y) };
  }

  function normalizeRotate(rotate) {
    var source = rotate || {};
    var angle = finite(source.angle, 'rotate.angle', BASE.rotate.angle) % 360;
    if (!Number.isFinite(angle)) fail('Поворот: угол должен быть конечным числом');
    if (angle < 0) angle += 360;
    if (angle >= 360) angle -= 360;
    var fill = parseHex(source.fill);
    var fillAlpha = finite(source.fillAlpha, 'rotate.fillAlpha', BASE.rotate.fillAlpha);
    if (fillAlpha < 0 || fillAlpha > 255) {
      fail('Поворот: прозрачность заливки должна быть в диапазоне 0…255');
    }
    return {
      angle: angle,
      fill: fill.hex,
      fillAlpha: Math.round(fillAlpha),
      expand: toBool(source.expand, BASE.rotate.expand)
    };
  }

  function normalizeResize(resize) {
    var source = resize || {};
    var width = finite(source.width, 'resize.width', BASE.resize.width);
    var height = finite(source.height, 'resize.height', BASE.resize.height);
    if (width < 0 || height < 0) fail('Размер: ширина и высота не могут быть отрицательными');
    if (width > MAX_OUTPUT_PIXELS || height > MAX_OUTPUT_PIXELS) {
      fail('Размер: сторона больше предела ' + MAX_OUTPUT_PIXELS + ' пикселей');
    }
    return {
      width: width > 0 ? Math.max(1, Math.round(width)) : 0,
      height: height > 0 ? Math.max(1, Math.round(height)) : 0,
      method: normalizeMethod(source.method),
      keepAspect: toBool(source.keepAspect, BASE.resize.keepAspect)
    };
  }

  function readCorners(corners) {
    var list = corners === undefined || corners === null ? BASE.perspective.corners : corners;
    if (!Array.isArray(list) || list.length !== 4) {
      fail('Перспектива: нужны ровно 4 угла — левый верх, правый верх, правый низ, левый низ');
    }
    var result = [];
    for (var i = 0; i < 4; i += 1) {
      var point = list[i];
      if (!point || typeof point !== 'object') {
        fail('Перспектива: угол ' + (i + 1) + ' — не точка {x, y}');
      }
      var x = Number(point.x);
      var y = Number(point.y);
      if (!Number.isFinite(x) || !Number.isFinite(y)) {
        fail('Перспектива: угол ' + (i + 1) + ' — координаты должны быть числами');
      }
      result.push({ x: x, y: y });
    }
    return result;
  }

  function normalizePerspective(perspective) {
    var source = perspective || {};
    return { corners: readCorners(source.corners) };
  }

  function normalizeFlip(flip) {
    var source = flip || {};
    return {
      horizontal: toBool(source.horizontal, BASE.flip.horizontal),
      vertical: toBool(source.vertical, BASE.flip.vertical)
    };
  }

  // Полные настройки: недостающее берётся из умолчаний, мусор отсекается
  // ошибкой, NaN наружу не выходит никогда.
  function normalize(spec) {
    var source = spec || {};
    return {
      crop: normalizeCrop(source.crop),
      rotate: normalizeRotate(source.rotate),
      resize: normalizeResize(source.resize),
      perspective: normalizePerspective(source.perspective),
      flip: normalizeFlip(source.flip)
    };
  }

  // --------------------------------------------------------------- обрезка

  function cropBounds(rect, width, height) {
    var x0 = Math.round(rect.x * width);
    var y0 = Math.round(rect.y * height);
    var x1 = Math.round((rect.x + rect.w) * width);
    var y1 = Math.round((rect.y + rect.h) * height);
    if (x0 < 0) x0 = 0;
    if (y0 < 0) y0 = 0;
    if (x0 > width - 1) x0 = width - 1;
    if (y0 > height - 1) y0 = height - 1;
    if (x1 > width) x1 = width;
    if (y1 > height) y1 = height;
    // Округление может схлопнуть кадр до нуля — тогда честно оставляем 1×1.
    if (x1 <= x0) x1 = Math.min(width, x0 + 1);
    if (y1 <= y0) y1 = Math.min(height, y0 + 1);
    if (x1 <= x0) x0 = Math.max(0, x1 - 1);
    if (y1 <= y0) y0 = Math.max(0, y1 - 1);
    return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
  }

  function crop(image, rect) {
    var size = imageSize(image);
    var bounds = cropBounds(normalizeCrop(rect), size.width, size.height);
    var width = bounds.width;
    var height = bounds.height;
    var rowBytes = width * 4;
    var data = new Uint8ClampedArray(rowBytes * height);
    for (var row = 0; row < height; row += 1) {
      var from = ((bounds.y + row) * size.width + bounds.x) * 4;
      copyRun(data, row * rowBytes, image.data, from, rowBytes);
    }
    return { width: width, height: height, data: data };
  }

  // ------------------------------------------------------------ отражение

  function flip(image, options) {
    var size = imageSize(image);
    var settings = normalizeFlip(options);
    var width = size.width;
    var height = size.height;
    var mirrorX = settings.horizontal;
    var mirrorY = settings.vertical;
    var source = image.data;
    var data = new Uint8ClampedArray(width * height * 4);
    for (var y = 0; y < height; y += 1) {
      var sourceRow = (mirrorY ? height - 1 - y : y) * width * 4;
      var targetRow = y * width * 4;
      if (!mirrorX) {
        // Строка без зеркала — это обычная копия, отдаём её memcpy.
        copyRun(data, targetRow, source, sourceRow, width * 4);
        continue;
      }
      for (var x = 0; x < width; x += 1) {
        var from = sourceRow + (width - 1 - x) * 4;
        var to = targetRow + x * 4;
        data[to] = source[from];
        data[to + 1] = source[from + 1];
        data[to + 2] = source[from + 2];
        data[to + 3] = source[from + 3];
      }
    }
    return { width: width, height: height, data: data };
  }

  // ---------------------------------------------------- масштабирование

  function kernelWeight(method, distance) {
    if (distance <= 0) return 1;
    if (method === 'bilinear') return distance < 1 ? 1 - distance : 0;
    if (method === 'bicubic') {
      // Catmull-Rom (a = -0.5): резче билинейной, без заметных колец.
      if (distance < 1) return (1.5 * distance - 2.5) * distance * distance + 1;
      if (distance < 2) return ((-0.5 * distance + 2.5) * distance - 4) * distance + 2;
      return 0;
    }
    if (distance >= 3) return 0;
    var angle = Math.PI * distance;
    return 3 * Math.sin(angle) * Math.sin(angle / 3) / (angle * angle);
  }

  // Веса по одной оси. Возвращает компактные таблицы: индекс источника и вес на
  // каждый выходной пиксель. Ядро за краем кадра отбрасывается, остаток
  // нормируется — поэтому у границы нет тёмной каймы и «уползания» яркости.
  function buildAxis(srcSize, dstSize, method) {
    if (method === 'nearest') {
      var map = new Int32Array(dstSize);
      for (var i = 0; i < dstSize; i += 1) {
        map[i] = clampInt(Math.floor((i + 0.5) * srcSize / dstSize), 0, srcSize - 1);
      }
      return { taps: 1, count: null, index: map, weight: null };
    }
    var radius = KERNEL_RADIUS[method] || 1;
    var scale = srcSize / dstSize;
    // На уменьшении ядро расширяется (иначе рябь на мелких деталях), но не
    // больше 4× исходного: дальше выигрыш незаметен, а время растёт линейно.
    var stretch = scale > 1 ? Math.min(scale, 4) : 1;
    var support = radius * stretch;
    var taps = Math.max(1, Math.ceil(support * 2));
    var count = new Int32Array(dstSize);
    var index = new Int32Array(dstSize * taps);
    var weight = new Float32Array(dstSize * taps);
    for (var d = 0; d < dstSize; d += 1) {
      var centre = (d + 0.5) * scale - 0.5;
      var first = Math.floor(centre - support) + 1;
      var offset = d * taps;
      var used = 0;
      var total = 0;
      for (var k = 0; k < taps; k += 1) {
        var source = first + k;
        if (source < 0 || source >= srcSize) continue;
        var value = kernelWeight(method, Math.abs(centre - source) / stretch);
        if (!(value > 0)) continue;
        index[offset + used] = source;
        weight[offset + used] = value;
        used += 1;
        total += value;
      }
      if (used === 0 || !(total > 0)) {
        // Ядро целиком ушло за край — берём ближайший пиксель, но не пустоту.
        index[offset] = clampInt(Math.round(centre), 0, srcSize - 1);
        weight[offset] = 1;
        count[d] = 1;
        continue;
      }
      for (var k2 = 0; k2 < used; k2 += 1) weight[offset + k2] /= total;
      count[d] = used;
    }
    return { taps: taps, count: count, index: index, weight: weight };
  }

  function resize(image, options) {
    var size = imageSize(image);
    var settings = normalizeResize(options);
    var width = settings.width;
    var height = settings.height;
    var method = settings.method;
    if (width <= 0 && height <= 0) {
      width = size.width;
      height = size.height;
    } else if (width <= 0) {
      width = Math.max(1, Math.round(height * size.width / size.height));
    } else if (height <= 0) {
      height = settings.keepAspect
        ? Math.max(1, Math.round(width * size.height / size.width))
        : size.height;
    }
    checkOutput(width, height);
    if (width === size.width && height === size.height) return copyOf(image, size);

    var source = image.data;
    var srcWidth = size.width;
    var data = new Uint8ClampedArray(width * height * 4);

    if (method === 'nearest') {
      var xMap = buildAxis(srcWidth, width, 'nearest').index;
      var yMap = buildAxis(size.height, height, 'nearest').index;
      for (var y = 0; y < height; y += 1) {
        var sourceRow = yMap[y] * srcWidth * 4;
        var targetRow = y * width * 4;
        for (var x = 0; x < width; x += 1) {
          var from = sourceRow + xMap[x] * 4;
          var to = targetRow + x * 4;
          data[to] = source[from];
          data[to + 1] = source[from + 1];
          data[to + 2] = source[from + 2];
          data[to + 3] = source[from + 3];
        }
      }
      return { width: width, height: height, data: data };
    }

    var xAxis = buildAxis(srcWidth, width, method);
    var yAxis = buildAxis(size.height, height, method);
    var stride = srcWidth * 4;
    // Одна строка-аккумулятор на весь вызов: вертикальный проход сводит
    // исходные строки в неё, горизонтальный — в результат. Памяти O(srcWidth).
    var row = new Float32Array(stride);
    for (var oy = 0; oy < height; oy += 1) {
      var yOffset = oy * yAxis.taps;
      var yCount = yAxis.count[oy];
      var firstRow = yAxis.index[yOffset] * stride;
      var firstWeight = yAxis.weight[yOffset];
      var c;
      for (c = 0; c < stride; c += 1) row[c] = source[firstRow + c] * firstWeight;
      for (var k = 1; k < yCount; k += 1) {
        var rowBase = yAxis.index[yOffset + k] * stride;
        var wy = yAxis.weight[yOffset + k];
        for (c = 0; c < stride; c += 1) row[c] += source[rowBase + c] * wy;
      }
      var outRow = oy * width * 4;
      for (var ox = 0; ox < width; ox += 1) {
        var xOffset = ox * xAxis.taps;
        var xCount = xAxis.count[ox];
        var r = 0;
        var g = 0;
        var b = 0;
        var a = 0;
        for (var kx = 0; kx < xCount; kx += 1) {
          var p = xAxis.index[xOffset + kx] * 4;
          var wx = xAxis.weight[xOffset + kx];
          r += row[p] * wx;
          g += row[p + 1] * wx;
          b += row[p + 2] * wx;
          a += row[p + 3] * wx;
        }
        var at = outRow + ox * 4;
        data[at] = byte(r);
        data[at + 1] = byte(g);
        data[at + 2] = byte(b);
        data[at + 3] = byte(a);
      }
    }
    return { width: width, height: height, data: data };
  }

  // ---------------------------------------------------------------- поворот

  // Снап тригонометрии: cos(90°) в double равен 6e-17, и без снапа поворот на
  // 90° перестаёт быть точной перестановкой пикселей.
  function snap(value) {
    if (Math.abs(value) < 1e-12) return 0;
    if (Math.abs(value - 1) < 1e-12) return 1;
    if (Math.abs(value + 1) < 1e-12) return -1;
    return value;
  }

  // Точные повороты на 90/180/270: перестановка байт без ресемплинга.
  function rotateQuarter(image, size, quarter) {
    var sw = size.width;
    var sh = size.height;
    var swap = quarter === 90 || quarter === 270;
    var width = swap ? sh : sw;
    var height = swap ? sw : sh;
    checkOutput(width, height);
    var source = image.data;
    var data = new Uint8ClampedArray(width * height * 4);
    for (var y = 0; y < height; y += 1) {
      for (var x = 0; x < width; x += 1) {
        var sx;
        var sy;
        if (quarter === 90) { sx = y; sy = sh - 1 - x; }
        else if (quarter === 180) { sx = sw - 1 - x; sy = sh - 1 - y; }
        else { sx = sw - 1 - y; sy = x; }
        var to = (y * width + x) * 4;
        var from = (sy * sw + sx) * 4;
        data[to] = source[from];
        data[to + 1] = source[from + 1];
        data[to + 2] = source[from + 2];
        data[to + 3] = source[from + 3];
      }
    }
    return { width: width, height: height, data: data };
  }

  // Билинейный отсчёт в непрерывных координатах, где центр пикселя — это
  // (i + 0.5, j + 0.5). Значения кладутся в переданный буфер, чтобы не
  // создавать объект на каждый пиксель.
  function sampleBilinear(source, width, height, u, v, out) {
    var fx = clamp(u - 0.5, 0, width - 1);
    var fy = clamp(v - 0.5, 0, height - 1);
    var x0 = Math.floor(fx);
    var y0 = Math.floor(fy);
    var tx = fx - x0;
    var ty = fy - y0;
    var x1 = x0 + 1 < width ? x0 + 1 : width - 1;
    var y1 = y0 + 1 < height ? y0 + 1 : height - 1;
    var p00 = (y0 * width + x0) * 4;
    var p10 = (y0 * width + x1) * 4;
    var p01 = (y1 * width + x0) * 4;
    var p11 = (y1 * width + x1) * 4;
    var w00 = (1 - tx) * (1 - ty);
    var w10 = tx * (1 - ty);
    var w01 = (1 - tx) * ty;
    var w11 = tx * ty;
    for (var c = 0; c < 4; c += 1) {
      out[c] = source[p00 + c] * w00 + source[p10 + c] * w10 +
        source[p01 + c] * w01 + source[p11 + c] * w11;
    }
  }

  function rotate(image, options) {
    var size = imageSize(image);
    var settings = normalizeRotate(options);
    var angle = settings.angle;
    if (angle === 0) return copyOf(image, size);

    var radians = angle * Math.PI / 180;
    var cos = snap(Math.cos(radians));
    var sin = snap(Math.sin(radians));
    var quarter = 0;
    if (cos === 1) quarter = 0;
    else if (cos === 0) quarter = sin === 1 ? 90 : 270;
    else if (cos === -1) quarter = 180;
    // Расширение холста на четверть оборота — точная перестановка, без мути.
    if (settings.expand && quarter) return rotateQuarter(image, size, quarter);

    var sw = size.width;
    var sh = size.height;
    var width = sw;
    var height = sh;
    if (settings.expand) {
      width = Math.max(1, Math.ceil(Math.abs(sw * cos) + Math.abs(sh * sin) - EPSILON));
      height = Math.max(1, Math.ceil(Math.abs(sw * sin) + Math.abs(sh * cos) - EPSILON));
    }
    checkOutput(width, height);

    var fill = parseHex(settings.fill);
    var fillR = fill.rgb[0];
    var fillG = fill.rgb[1];
    var fillB = fill.rgb[2];
    var fillA = settings.fillAlpha;
    var source = image.data;
    var data = new Uint8ClampedArray(width * height * 4);
    var sample = new Float64Array(4);
    var sourceCx = sw / 2;
    var sourceCy = sh / 2;
    var outputCx = width / 2;
    var outputCy = height / 2;
    for (var y = 0; y < height; y += 1) {
      var dy = y + 0.5 - outputCy;
      for (var x = 0; x < width; x += 1) {
        var dx = x + 0.5 - outputCx;
        // Обратное вращение R(−θ): из пикселя результата — в исходный кадр.
        var u = sourceCx + (cos * dx + sin * dy);
        var v = sourceCy + (-sin * dx + cos * dy);
        var to = (y * width + x) * 4;
        if (u < 0 || v < 0 || u > sw || v > sh) {
          data[to] = byte(fillR);
          data[to + 1] = byte(fillG);
          data[to + 2] = byte(fillB);
          data[to + 3] = byte(fillA);
          continue;
        }
        sampleBilinear(source, sw, sh, u, v, sample);
        data[to] = byte(sample[0]);
        data[to + 1] = byte(sample[1]);
        data[to + 2] = byte(sample[2]);
        data[to + 3] = byte(sample[3]);
      }
    }
    return { width: width, height: height, data: data };
  }

  // ------------------------------------------------------------ перспектива

  function isIdentityCorners(corners) {
    for (var i = 0; i < 4; i += 1) {
      if (Math.abs(corners[i].x - IDENTITY_CORNERS[i][0]) > 1e-9) return false;
      if (Math.abs(corners[i].y - IDENTITY_CORNERS[i][1]) > 1e-9) return false;
    }
    return true;
  }

  // Гомография единичного квадрата в четырёхугольник: 8 неизвестных, h8 = 1,
  // линейная система 8×8, решение — метод Гаусса с выбором главного элемента.
  function homography(corners) {
    var rows = [];
    var unit = [[0, 0], [1, 0], [1, 1], [0, 1]];
    for (var i = 0; i < 4; i += 1) {
      var u = unit[i][0];
      var v = unit[i][1];
      var x = corners[i].x;
      var y = corners[i].y;
      rows.push([u, v, 1, 0, 0, 0, -u * x, -v * x, x]);
      rows.push([0, 0, 0, u, v, 1, -u * y, -v * y, y]);
    }
    for (var col = 0; col < 8; col += 1) {
      var pivot = col;
      for (var row = col + 1; row < 8; row += 1) {
        if (Math.abs(rows[row][col]) > Math.abs(rows[pivot][col])) pivot = row;
      }
      if (!(Math.abs(rows[pivot][col]) > 1e-12)) {
        fail('Перспектива: углы вырождены, преобразование не строится');
      }
      if (pivot !== col) {
        var swap = rows[pivot];
        rows[pivot] = rows[col];
        rows[col] = swap;
      }
      var divisor = rows[col][col];
      for (var k = col; k < 9; k += 1) rows[col][k] /= divisor;
      for (var r = 0; r < 8; r += 1) {
        if (r === col) continue;
        var factor = rows[r][col];
        if (factor === 0) continue;
        for (var kk = col; kk < 9; kk += 1) rows[r][kk] -= factor * rows[col][kk];
      }
    }
    var matrix = new Float64Array(9);
    for (var j = 0; j < 8; j += 1) {
      matrix[j] = rows[j][8];
      if (!Number.isFinite(matrix[j])) fail('Перспектива: матрица не построена');
    }
    matrix[8] = 1;
    return matrix;
  }

  function perspective(image, options) {
    var size = imageSize(image);
    var settings = normalizePerspective(options);
    var corners = settings.corners;
    if (isIdentityCorners(corners)) return copyOf(image, size);
    var matrix = homography(corners);
    var width = size.width;
    var height = size.height;
    var source = image.data;
    var data = new Uint8ClampedArray(width * height * 4);
    var sample = new Float64Array(4);
    for (var y = 0; y < height; y += 1) {
      var ny = (y + 0.5) / height;
      for (var x = 0; x < width; x += 1) {
        var nx = (x + 0.5) / width;
        var w = matrix[6] * nx + matrix[7] * ny + 1;
        var u = w === 0 ? 0 : (matrix[0] * nx + matrix[1] * ny + matrix[2]) / w;
        var v = w === 0 ? 0 : (matrix[3] * nx + matrix[4] * ny + matrix[5]) / w;
        if (!Number.isFinite(u)) u = 0;
        if (!Number.isFinite(v)) v = 0;
        // За пределами четырёхугольника — крайний пиксель кадра (clamp).
        sampleBilinear(source, width, height, u * width, v * height, sample);
        var to = (y * width + x) * 4;
        data[to] = byte(sample[0]);
        data[to + 1] = byte(sample[1]);
        data[to + 2] = byte(sample[2]);
        data[to + 3] = byte(sample[3]);
      }
    }
    return { width: width, height: height, data: data };
  }

  // ----------------------------------------------------------------- apply

  // Порядок зафиксирован и описан в шапке: отражение → поворот → перспектива →
  // размер → обрезка. Отсутствующие ключи пропускаются.
  function apply(image, spec) {
    var size = imageSize(image);
    var settings = spec || {};
    var current = image;
    var touched = false;
    if (settings.flip) {
      current = flip(current, settings.flip);
      touched = true;
    }
    if (settings.rotate) {
      current = rotate(current, settings.rotate);
      touched = true;
    }
    if (settings.perspective) {
      current = perspective(current, settings.perspective);
      touched = true;
    }
    if (settings.resize) {
      current = resize(current, settings.resize);
      touched = true;
    }
    if (settings.crop) {
      current = crop(current, settings.crop);
      touched = true;
    }
    return touched ? current : copyOf(image, size);
  }

  // -------------------------------------------------------------- описание

  function formatNumber(value) {
    var rounded = Math.round(value * 10) / 10;
    return String(rounded);
  }

  function sizeArgument(size) {
    if (!size) return null;
    var width = Number(size.width);
    var height = Number(size.height);
    if (!Number.isFinite(width) || !Number.isFinite(height) || width < 1 || height < 1) return null;
    return { width: width, height: height };
  }

  // Строки для панели диалога. Второй аргумент необязателен: если передан
  // кадр (или {width, height}), обрезка и размер считаются в пикселях.
  function describe(spec, size) {
    var lines = [];
    if (!spec) return lines;
    var frame = sizeArgument(size);
    if (spec.flip) {
      var flipSettings = normalizeFlip(spec.flip);
      if (flipSettings.horizontal && flipSettings.vertical) lines.push('Отражение по горизонтали и вертикали');
      else if (flipSettings.horizontal) lines.push('Отражение по горизонтали');
      else if (flipSettings.vertical) lines.push('Отражение по вертикали');
    }
    if (spec.rotate) {
      var rotateSettings = normalizeRotate(spec.rotate);
      lines.push('Поворот ' + formatNumber(rotateSettings.angle) + '°');
    }
    if (spec.perspective) {
      normalizePerspective(spec.perspective);
      lines.push('Перспектива по четырём углам');
    }
    if (spec.resize) {
      var resizeSettings = normalizeResize(spec.resize);
      var label = METHOD_LABELS[resizeSettings.method] || resizeSettings.method;
      var px = '';
      var resizeWidth = resizeSettings.width;
      var resizeHeight = resizeSettings.height;
      // Одна сторона задана — вторую считаем по пропорциям исходника.
      if (resizeWidth > 0 && resizeHeight <= 0 && frame && resizeSettings.keepAspect) {
        resizeHeight = Math.max(1, Math.round(resizeWidth * frame.height / frame.width));
      } else if (resizeHeight > 0 && resizeWidth <= 0 && frame) {
        resizeWidth = Math.max(1, Math.round(resizeHeight * frame.width / frame.height));
      }
      if (resizeWidth > 0 && resizeHeight > 0) px = resizeWidth + '×' + resizeHeight;
      lines.push(px ? 'Размер ' + px + ' · ' + label : 'Масштаб · ' + label);
    }
    if (spec.crop) {
      var cropSettings = normalizeCrop(spec.crop);
      if (frame) {
        var bounds = cropBounds(cropSettings, frame.width, frame.height);
        lines.push('Обрезка ' + bounds.width + '×' + bounds.height);
      } else {
        lines.push('Обрезка ' + formatNumber(cropSettings.w * 100) + ' % × ' +
          formatNumber(cropSettings.h * 100) + ' %');
      }
    }
    return lines;
  }

  // --------------------------------------------------------------- экспорт

  root.DSTRANSFORM = {
    DEFAULTS: DEFAULTS,
    METHODS: METHODS,
    METHOD_IDS: METHOD_IDS,
    METHOD_LABELS: METHOD_LABELS,
    MAX_OUTPUT_PIXELS: MAX_OUTPUT_PIXELS,
    TransformError: TransformError,
    crop: crop,
    resize: resize,
    flip: flip,
    rotate: rotate,
    perspective: perspective,
    apply: apply,
    describe: describe,
    normalize: normalize
  };
})(typeof self !== 'undefined' ? self : window);
