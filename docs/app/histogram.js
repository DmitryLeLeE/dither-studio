/* Dither Studio Web — гистограмма и статистика изображения.
 *
 * Чистый модуль без DOM: на входе {width, height, data} (RGBA), на выходе
 * по 256 корзин на яркость и на каждый канал плюс сводка. Нужен, чтобы видеть,
 * что дизеринг сделал с тонами: где срезана тень, где пересвет, узкий ли
 * диапазон. Автоуровни считаются по перцентилям, а не по крайним точкам —
 * одиночный белый пиксель не должен сжимать весь диапазон.
 */
(function (root) {
  'use strict';

  const BINS = 256;

  function HistogramError(message) {
    const error = new Error(message);
    error.name = 'HistogramError';
    return error;
  }

  function emptyBins() {
    return new Uint32Array(BINS);
  }

  function luminance(r, g, b) {
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }

  /* Гистограмма яркости и каналов. Прозрачные пиксели считаются по цвету:
   * для дизеринга важнее сами значения, а не прозрачность. */
  function compute(image) {
    if (!image || !image.data) throw HistogramError('Гистограмма: нужен объект с полем data');
    const width = Number(image.width);
    const height = Number(image.height);
    if (!(width > 0 && height > 0)) throw HistogramError('Гистограмма: нужны ширина и высота больше нуля');
    const data = image.data;
    if (data.length < width * height * 4) {
      throw HistogramError(`Гистограмма: данных меньше, чем ${width}×${height}×4`);
    }
    const luma = emptyBins();
    const red = emptyBins();
    const green = emptyBins();
    const blue = emptyBins();
    let sumLuma = 0;
    let sumR = 0;
    let sumG = 0;
    let sumB = 0;
    const total = width * height;
    for (let index = 0; index < total; index += 1) {
      const offset = index * 4;
      const r = data[offset];
      const g = data[offset + 1];
      const b = data[offset + 2];
      const value = Math.round(luminance(r, g, b));
      luma[value] += 1;
      red[r] += 1;
      green[g] += 1;
      blue[b] += 1;
      sumLuma += value;
      sumR += r;
      sumG += g;
      sumB += b;
    }
    const stats = {
      pixels: total,
      min: firstBin(luma),
      max: lastBin(luma),
      mean: round(sumLuma / total, 2),
      meanR: round(sumR / total, 2),
      meanG: round(sumG / total, 2),
      meanB: round(sumB / total, 2),
      median: percentile(luma, total, 0.5),
      clippedBlack: round((luma[0] / total) * 100, 2),
      clippedWhite: round((luma[255] / total) * 100, 2),
      range: 0,
      unique: 0
    };
    stats.range = stats.max - stats.min;
    for (let value = 0; value < BINS; value += 1) if (luma[value]) stats.unique += 1;
    return { luma, red, green, blue, stats };
  }

  function round(value, digits) {
    const factor = 10 ** digits;
    return Math.round(value * factor) / factor;
  }

  function firstBin(bins) {
    for (let value = 0; value < BINS; value += 1) if (bins[value]) return value;
    return 0;
  }

  function lastBin(bins) {
    for (let value = BINS - 1; value >= 0; value -= 1) if (bins[value]) return value;
    return 0;
  }

  /* Значение, ниже которого лежит доля part всех пикселей. */
  function percentile(bins, total, part) {
    if (!(total > 0)) return 0;
    const target = Math.max(1, Math.round(total * part));
    let seen = 0;
    for (let value = 0; value < BINS; value += 1) {
      seen += bins[value];
      if (seen >= target) return value;
    }
    return BINS - 1;
  }

  /* Автоуровни: 0,5 % самых тёмных и самых светлых пикселей отбрасываются. */
  function suggestLevels(histogram, clip) {
    const bins = histogram && histogram.luma ? histogram.luma : histogram;
    const total = histogram && histogram.stats ? histogram.stats.pixels : sum(bins);
    const share = Number.isFinite(clip) ? clip : 0.005;
    const black = percentile(bins, total, share) / 255;
    const white = percentile(bins, total, 1 - share) / 255;
    return {
      black: round(Math.min(black, Math.max(0, white - 0.01)), 3),
      white: round(Math.max(white, black + 0.01), 3)
    };
  }

  function sum(bins) {
    let total = 0;
    for (let value = 0; value < bins.length; value += 1) total += bins[value];
    return total;
  }

  /* Корзины, ужатые до нужной ширины: максимум в каждой колонке.
   * Так рисуется гистограмма без потери пиков. */
  function columns(bins, width) {
    const columnsCount = Math.max(1, Math.round(width));
    const result = new Array(columnsCount).fill(0);
    for (let x = 0; x < columnsCount; x += 1) {
      const from = Math.floor((x * BINS) / columnsCount);
      const to = Math.max(from + 1, Math.floor(((x + 1) * BINS) / columnsCount));
      let peak = 0;
      for (let value = from; value < to; value += 1) if (bins[value] > peak) peak = bins[value];
      result[x] = peak;
    }
    return result;
  }

  /* Короткая подпись для интерфейса. */
  function describe(stats) {
    if (!stats || !stats.pixels) return 'нет данных';
    const parts = [
      `яркость ${stats.min}…${stats.max}`,
      `средняя ${stats.mean}`,
      `медиана ${stats.median}`
    ];
    if (stats.clippedBlack >= 0.05) parts.push(`тени срезаны ${stats.clippedBlack} %`);
    if (stats.clippedWhite >= 0.05) parts.push(`света срезаны ${stats.clippedWhite} %`);
    if (stats.range < 40) parts.push('узкий диапазон');
    return parts.join(' · ');
  }

  root.DSA_HIST = { compute, suggestLevels, columns, describe, percentile, BINS, HistogramError };
})(typeof self !== 'undefined' ? self : this);
