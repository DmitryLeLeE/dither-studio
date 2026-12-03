/* Dither Studio Web — разделение на каналы (печатные формы).
 *
 * Для типографии нужны не цветные файлы, а отдельные формы: C, M, Y, K или
 * R, G, B. Здесь считается количество краски в каждой точке (255 — полная
 * заливка) и собирается набор пластин для вывода в серых PNG.
 *
 * Модель простая и предсказуемая: базовые каналы из RGB, затем UCR — чёрная
 * пластина забирает общий минимум, цветные уменьшаются на её величину. Это не
 * ICC-профиль и не цветопроба; честно называем это «разделение без профиля».
 *
 * Модуль без DOM: проверяется в node.
 */
(function (root) {
  'use strict';

  const MODES = ['none', 'cmyk', 'rgb'];

  function clampByte(value) {
    return value < 0 ? 0 : value > 255 ? 255 : Math.round(value);
  }

  function plate(width, height) {
    return { width, height, data: new Uint8ClampedArray(width * height * 4) };
  }

  function putGray(target, index, value) {
    const v = clampByte(value);
    target.data[index] = v;
    target.data[index + 1] = v;
    target.data[index + 2] = v;
    target.data[index + 3] = 255;
  }

  function assertImage(image) {
    if (!image || !image.data || !image.width || !image.height) {
      throw new Error('Нет изображения для разделения каналов');
    }
  }

  /* CMYK по UCR: чёрная пластина = минимум цветных, остальные уменьшаются.
   * returnPlates: c, m, y, k — количество краски (255 = 100 %). */
  function separateCmyk(image, options) {
    assertImage(image);
    const opts = options || {};
    const black = opts.black === 'none' || opts.black === 'gcr' ? opts.black : 'ucr';
    const width = image.width;
    const height = image.height;
    const c = plate(width, height);
    const m = plate(width, height);
    const y = plate(width, height);
    const k = plate(width, height);
    for (let index = 0; index < width * height * 4; index += 4) {
      const alpha = image.data[index + 3];
      if (alpha === 0) {
        putGray(c, index, 0);
        putGray(m, index, 0);
        putGray(y, index, 0);
        putGray(k, index, 0);
        continue;
      }
      // Прозрачные края считаем по цвету, а не по фону: иначе формы «шумят».
      const rr = 255 - image.data[index];
      const gg = 255 - image.data[index + 1];
      const bb = 255 - image.data[index + 2];
      const darkest = Math.min(rr, gg, bb);
      let kk = 0;
      if (black === 'ucr') kk = darkest;
      else if (black === 'gcr') kk = Math.round(darkest * 0.7);
      // UCR: цветные формы нормируются на остаток после чёрной.
      const rest = 255 - kk;
      const cc = black === 'none' ? rr : (rest > 0 ? ((rr - kk) * 255) / rest : 0);
      const mm = black === 'none' ? gg : (rest > 0 ? ((gg - kk) * 255) / rest : 0);
      const yy = black === 'none' ? bb : (rest > 0 ? ((bb - kk) * 255) / rest : 0);
      putGray(c, index, cc);
      putGray(m, index, mm);
      putGray(y, index, yy);
      putGray(k, index, black === 'none' ? 0 : kk);
    }
    return { mode: 'cmyk', black, plates: [c, m, y, k], names: ['C', 'M', 'Y', 'K'] };
  }

  /* RGB: каждая пластина — яркость одного канала (255 = максимум канала). */
  function separateRgb(image) {
    assertImage(image);
    const width = image.width;
    const height = image.height;
    const plates = [plate(width, height), plate(width, height), plate(width, height)];
    for (let index = 0; index < width * height * 4; index += 4) {
      for (let channel = 0; channel < 3; channel += 1) {
        putGray(plates[channel], index, image.data[index + channel]);
      }
    }
    return { mode: 'rgb', black: 'none', plates, names: ['R', 'G', 'B'] };
  }

  function separate(image, mode, options) {
    if (mode === 'rgb') return separateRgb(image);
    if (mode === 'cmyk') return separateCmyk(image, options);
    throw new Error(`Неизвестный режим разделения: ${mode}`);
  }

  /* Сколько краски в среднем по форме — для отчёта типографии. */
  function coverage(platesT) {
    return platesT.plates.map((item, index) => {
      let sum = 0;
      const pixels = item.width * item.height;
      for (let i = 0; i < pixels * 4; i += 4) sum += item.data[i];
      return { name: platesT.names[index], coverage: pixels ? sum / pixels / 255 : 0 };
    });
  }

  /* Суммарное покрытие краски (TAC) по всем формам: типографии нужен не
   * только средний процент, но и максимум в самой тёмной точке. */
  function tac(platesT) {
    const first = platesT.plates[0];
    const pixels = first ? first.width * first.height : 0;
    if (!pixels) return { maxPercent: 0, averagePercent: 0 };
    let max = 0;
    let sum = 0;
    for (let pixel = 0; pixel < pixels; pixel += 1) {
      const index = pixel * 4;
      let total = 0;
      for (let plateIndex = 0; plateIndex < platesT.plates.length; plateIndex += 1) {
        total += platesT.plates[plateIndex].data[index];
      }
      if (total > max) max = total;
      sum += total;
    }
    return {
      maxPercent: (max / 255) * 100,
      averagePercent: (sum / pixels / 255) * 100
    };
  }

  function reportText(platesT, options) {
    const opts = options || {};
    const rows = coverage(platesT).map((item) => (
      `${item.name}: ${(item.coverage * 100).toFixed(2)} %`
    ));
    const width = platesT.plates[0].width;
    const height = platesT.plates[0].height;
    const dpi = Number(opts.dpi) || 0;
    const physical = dpi > 0
      ? `физический размер при ${dpi} DPI: ${(width / dpi * 25.4).toFixed(1)}×${(height / dpi * 25.4).toFixed(1)} мм`
      : 'DPI не задан';
    const totals = tac(platesT);
    return [
      'Dither Studio — разделение каналов',
      `файл: ${opts.name || 'image'}`,
      `режим: ${platesT.mode.toUpperCase()}${platesT.mode === 'cmyk' ? ` (чёрная: ${platesT.black})` : ''}`,
      `размер: ${width}×${height}`,
      physical,
      'краска в среднем (255 = 100 %):',
      ...rows,
      `TAC max: ${totals.maxPercent.toFixed(1)} %${totals.maxPercent > 300 ? ' — выше нормы 300 %, уменьшите краску' : ' (норма ≤ 300 %)'}`,
      `TAC средний: ${totals.averagePercent.toFixed(1)} %`,
      'профиль не применялся: это разделение по UCR, не цветопроба'
    ].join('\n') + '\n';
  }

  root.DSA_SEPARATIONS = { MODES, separate, separateCmyk, separateRgb, coverage, tac, reportText };
})(typeof self !== 'undefined' ? self : this);
