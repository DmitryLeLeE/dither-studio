/* Dither Studio Web — сравнение «до/после» для холста.
 *
 * Разница считается по каналам RGB с усилением: без усиления изменения от
 * дизеринга почти не видны (пиксели скачут на 1–3 уровня — глаз не ловит).
 * Модуль без DOM: проверяется в node.
 */
(function (root) {
  'use strict';

  const DEFAULT_GAIN = 3;

  function CompareError(message) {
    const error = new Error(message);
    error.name = 'CompareError';
    return error;
  }

  function assertPair(a, b) {
    if (!a || !a.data) throw CompareError('Нет результата для сравнения');
    if (!b || !b.data) throw CompareError('Нет оригинала для сравнения');
    if (a.width !== b.width || a.height !== b.height) {
      throw CompareError(`Размеры не совпадают: ${a.width}×${a.height} против ${b.width}×${b.height}`);
    }
  }

  /* Абсолютная разница по каналам, усиленная gain и обрезанная в 0…255. */
  function difference(result, original, options) {
    assertPair(result, original);
    const opts = options || {};
    const gain = opts.gain == null ? DEFAULT_GAIN : Math.max(1, Math.min(16, Number(opts.gain) || 1));
    const size = result.width * result.height;
    const out = new Uint8ClampedArray(size * 4);
    for (let p = 0; p < size; p += 1) {
      const i = p * 4;
      const dr = Math.abs(result.data[i] - original.data[i]);
      const dg = Math.abs(result.data[i + 1] - original.data[i + 1]);
      const db = Math.abs(result.data[i + 2] - original.data[i + 2]);
      out[i] = Math.min(255, dr * gain);
      out[i + 1] = Math.min(255, dg * gain);
      out[i + 2] = Math.min(255, db * gain);
      out[i + 3] = 255;
    }
    return { width: result.width, height: result.height, data: out };
  }

  /* Числа для панели: средняя и максимальная разница, доля изменённых пикселей. */
  function stats(result, original) {
    assertPair(result, original);
    const size = result.width * result.height;
    let sum = 0;
    let max = 0;
    let changed = 0;
    for (let p = 0; p < size; p += 1) {
      const i = p * 4;
      const delta = Math.max(
        Math.abs(result.data[i] - original.data[i]),
        Math.abs(result.data[i + 1] - original.data[i + 1]),
        Math.abs(result.data[i + 2] - original.data[i + 2])
      );
      sum += delta;
      if (delta > max) max = delta;
      if (delta > 0) changed += 1;
    }
    return {
      mean: sum / size,
      max,
      changedFraction: changed / size,
      pixels: size
    };
  }

  function describeStats(value) {
    if (!value) return '—';
    const percent = Math.round(value.changedFraction * 1000) / 10;
    return `средняя ${value.mean.toFixed(1)} · макс ${value.max} · изменено ${percent}%`;
  }

  root.DSA_COMPARE = { DEFAULT_GAIN, CompareError, difference, stats, describeStats };
})(typeof self !== 'undefined' ? self : this);
