/* Dither Studio Web — план экспорта: что формат реально умеет.
 *
 * Диалог экспорта раньше показывал все поля сразу и читал значения, которые
 * выбранный формат не поддерживает. Отсюда два класса ошибок: неподдерживаемый
 * параметр молча игнорировался (глубина у JPEG), а скрытый параметр продолжал
 * действовать (каналы CMYK отменяли выбранный SVG и подменяли файл ZIP-архивом).
 * Здесь одна таблица возможностей формата и одна функция `resolve`, которая
 * приводит настройки к тому, что действительно будет записано.
 *
 * Модуль без DOM: проверяется в node.
 */
(function (root) {
  'use strict';

  const MAX_DIMENSION = 20000;
  const MAX_SOURCE_PIXELS = 50000000;
  const MAX_SVG_PIXELS = 40000000;
  const SVG_WARN_PIXELS = 4000000;
  const MAX_DPI = 2400;
  const MAX_PHYSICAL_MM = 200000;

  /* `depth` — какие глубины пишет энкодер; `alpha` — хранит ли формат альфу
   * (у TIFF только 8 бит), `icc`/`exif`/`dpi` — реально ли пишутся метаданные,
   * `channels` — можно ли выгружать печатные формы, `vector` — SVG. */
  const FORMATS = {
    png: {
      label: 'PNG', ext: 'png', mime: 'image/png',
      depth: [8, 16], alpha: true, icc: true, exif: true, dpi: true,
      quality: false, channels: true, raster: true, vector: false
    },
    jpeg: {
      label: 'JPEG', ext: 'jpg', mime: 'image/jpeg',
      depth: [8], alpha: false, icc: true, exif: true, dpi: true,
      quality: true, channels: true, raster: true, vector: false
    },
    webp: {
      label: 'WebP', ext: 'webp', mime: 'image/webp',
      depth: [8], alpha: true, icc: false, exif: false, dpi: false,
      quality: true, channels: true, raster: true, vector: false
    },
    tiff: {
      label: 'TIFF', ext: 'tif', mime: 'image/tiff',
      depth: [8, 16], alpha: true, icc: true, exif: false, dpi: true,
      quality: false, channels: true, raster: true, vector: false
    },
    bmp: {
      label: 'BMP', ext: 'bmp', mime: 'image/bmp',
      depth: [8], alpha: false, icc: false, exif: false, dpi: true,
      quality: false, channels: true, raster: true, vector: false
    },
    pdf: {
      label: 'PDF', ext: 'pdf', mime: 'application/pdf',
      depth: [8], alpha: false, icc: false, exif: false, dpi: true,
      quality: false, channels: false, raster: true, vector: false
    },
    svg: {
      label: 'SVG', ext: 'svg', mime: 'image/svg+xml',
      depth: [8], alpha: true, icc: false, exif: false, dpi: true,
      quality: false, channels: false, raster: false, vector: true
    }
  };

  const FORMAT_IDS = Object.keys(FORMATS);
  const CHANNEL_MODES = ['none', 'cmyk', 'rgb'];

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  function integer(value, fallback) {
    const number = Math.round(Number(value));
    return Number.isFinite(number) ? number : fallback;
  }

  function normalizeHex(value, fallback) {
    const match = /^#?([0-9a-f]{6})$/i.exec(String(value || '').trim());
    return match ? '#' + match[1].toLowerCase() : fallback;
  }

  function capabilities(format) {
    return FORMATS[format] || FORMATS.png;
  }

  /* Настройки из формы → то, что будет записано. Всё неподдерживаемое здесь
   * отключается, а не остаётся висеть в объекте. */
  function resolve(settings, sourceDpi) {
    const source = settings || {};
    const format = FORMATS[source.format] ? source.format : 'png';
    const caps = FORMATS[format];
    const width = clamp(integer(source.width, 1), 1, MAX_DIMENSION);
    const height = clamp(integer(source.height, 1), 1, MAX_DIMENSION);
    const depth = caps.depth.indexOf(Number(source.depth)) >= 0 ? Number(source.depth) : 8;
    const quality = clamp(integer(source.quality, 92), 30, 100);
    const alphaWanted = source.alpha === 'keep';
    // 16-битные PNG/TIFF пишутся без альфы: кодек расширяет 8-битные сэмплы,
    // и прозрачность в таком файле не сохранить. Лучше подмешать фон и сказать
    // об этом, чем молча потерять альфу.
    const alpha = Boolean(alphaWanted && caps.alpha && depth === 8);
    const dpiWanted = source.dpiSource
      ? (Number(sourceDpi) || Number(source.dpi) || 72)
      : (Number(source.dpi) || 72);
    const dpi = clamp(integer(dpiWanted, 72), 1, MAX_DPI);
    const channelsRaw = CHANNEL_MODES.indexOf(source.channels) >= 0 ? source.channels : 'none';
    const channels = caps.channels ? channelsRaw : 'none';
    const black = source.black === 'gcr' || source.black === 'none' ? source.black : 'ucr';
    const vector = {
      mode: ['region', 'pixel', 'shape'].indexOf(source.vector && source.vector.mode) >= 0
        ? source.vector.mode : 'region',
      maxColors: clamp(integer(source.vector && source.vector.maxColors, 16), 2, 256),
      simplify: Math.max(0, Math.min(20, Number(source.vector && source.vector.simplify) || 0)),
      minRegion: clamp(integer(source.vector && source.vector.minRegion, 4), 0, 64),
      tolerance: clamp(integer(source.vector && source.vector.tolerance, 1), 1, 64)
    };
    return {
      format,
      caps,
      ext: caps.ext,
      mime: caps.mime,
      width,
      height,
      pixels: width * height,
      depth,
      quality,
      alpha,
      alphaRequested: alphaWanted,
      background: normalizeHex(source.background, '#ffffff'),
      dpi,
      dpiSource: Boolean(source.dpiSource),
      icc: Boolean(source.icc) && caps.icc,
      exif: Boolean(source.exif) && caps.exif,
      keepAspect: source.keepAspect !== false,
      channels,
      channelsRequested: channelsRaw,
      black,
      vector,
      separations: channels !== 'none',
      sourceWidth: Math.max(0, integer(source.sourceWidth, 0)),
      sourceHeight: Math.max(0, integer(source.sourceHeight, 0))
    };
  }

  function physicalSize(width, height, dpi) {
    const dots = clamp(Number(dpi) || 72, 1, MAX_DPI);
    const mmWidth = (Number(width) / dots) * 25.4;
    const mmHeight = (Number(height) / dots) * 25.4;
    return {
      widthMm: Math.min(MAX_PHYSICAL_MM, mmWidth),
      heightMm: Math.min(MAX_PHYSICAL_MM, mmHeight),
      widthIn: mmWidth / 25.4,
      heightIn: mmHeight / 25.4,
      dpi: dots
    };
  }

  function physicalText(width, height, dpi) {
    const size = physicalSize(width, height, dpi);
    return `${size.widthMm.toFixed(1)}×${size.heightMm.toFixed(1)} мм · ${size.dpi} DPI`;
  }

  /* Оценка размера файла. Раньше она не зависела ни от формата, ни от качества
   * и для JPEG ошибалась в 8 раз. Коэффициенты подобраны по реальным файлам
   * кодека (тесты проверяют допуск, а не точность до байта). */
  function estimateBytes(settings) {
    const plan = settings && settings.caps ? settings : resolve(settings, settings && settings.sourceDpi);
    if (plan.separations) return null;
    if (plan.format === 'svg') return null;
    const bytesPerPixel = (plan.alpha ? 4 : 3) * (plan.depth === 16 ? 2 : 1);
    const raw = plan.width * plan.height * bytesPerPixel;
    const quality = plan.quality / 100;
    let ratio;
    if (plan.format === 'bmp') ratio = 1;
    else if (plan.format === 'tiff') ratio = 1;
    else if (plan.format === 'pdf') ratio = 0.45;
    else if (plan.format === 'jpeg') ratio = 0.018 + 0.055 * quality * quality;
    else if (plan.format === 'webp') ratio = 0.008 + 0.035 * quality * quality;
    else ratio = plan.depth === 16 ? 0.62 : 0.55;
    const overhead = (plan.icc ? 4096 : 0) + (plan.exif ? 1024 : 0) + 512;
    return Math.max(1, Math.round(raw * ratio + overhead));
  }

  function svgPreflight(plan) {
    if (plan.format !== 'svg') return null;
    if (plan.pixels > MAX_SVG_PIXELS) {
      return {
        level: 'error',
        text: `SVG: ${(plan.pixels / 1e6).toFixed(1)} Мп — больше предела 40 Мп. Уменьшите размер (поле «Ширина» работает и для SVG) или экспортируйте растр.`
      };
    }
    const hints = [];
    if (plan.pixels > SVG_WARN_PIXELS) {
      hints.push(`${(plan.pixels / 1e6).toFixed(1)} Мп: построение контуров займёт секунды и может дать файл в десятки мегабайт`);
    }
    if (plan.vector.mode === 'pixel' && plan.pixels > 2000000) {
      hints.push('метод «Пиксели» на таком размере даст миллионы прямоугольников');
    }
    if (!hints.length) return null;
    return { level: 'warn', text: hints.join('; ') + '. Продолжить можно, но вкладка будет занята.' };
  }

  /* Предупреждения и ошибки до запуска. `source` — размер исходного кадра. */
  function warnings(plan, source) {
    const list = [];
    if (plan.pixels > MAX_SOURCE_PIXELS) {
      list.push({ level: 'error', text: `Итог ${(plan.pixels / 1e6).toFixed(1)} Мп больше предела 50 Мп. Уменьшите размер.` });
    }
    const svg = svgPreflight(plan);
    if (svg) list.push(svg);
    if (source && source.width && source.height
        && (source.width !== plan.width || source.height !== plan.height)) {
      const scale = plan.width / source.width;
      list.push({
        level: 'info',
        text: `Масштаб ${Math.round(scale * 100)} %: изображение уменьшается/увеличивается после дизеринга — паттерн может измениться. Для точного результата задайте размер до обработки.`
      });
    }
    if (plan.format === 'tiff' && plan.depth === 16 && plan.alphaRequested) {
      list.push({ level: 'warn', text: 'Альфа в 16-битном TIFF не сохраняется: прозрачные пиксели будут подмешаны к фону.' });
    }
    if (plan.format === 'png' && plan.depth === 16 && plan.alphaRequested) {
      list.push({ level: 'warn', text: 'Альфа в 16-битном PNG не сохраняется: выберите 8 бит для прозрачности.' });
    }
    if (plan.format === 'jpeg' && plan.alphaRequested) {
      list.push({ level: 'warn', text: 'JPEG не хранит альфу: прозрачность подмешивается к фону.' });
    }
    if (plan.format === 'tiff') {
      list.push({ level: 'info', text: 'TIFF пишется без сжатия: файл будет крупным (оценка это учитывает).' });
    }
    if (plan.depth === 16) {
      list.push({ level: 'info', text: '16 бит: значения расширены из 8-битного рендера (×257), новой информации не появляется.' });
    }
    return list;
  }

  function blockingWarning(plan, source) {
    return warnings(plan, source).find((item) => item.level === 'error') || null;
  }

  function note(plan) {
    const caps = plan.caps;
    const physical = physicalText(plan.width, plan.height, plan.dpi);
    if (plan.channels !== 'none') {
      const plates = plan.channels === 'cmyk' ? 4 : 3;
      const black = plan.channels === 'cmyk'
        ? `, чёрная: ${plan.black === 'gcr' ? 'GCR 70 %' : plan.black === 'none' ? 'без чёрной' : 'UCR'}`
        : '';
      return `ZIP: ${plates} серых PNG (${plan.channels.toUpperCase()}${black}) + отчёт о покрытии краски и TAC. ` +
        `Каждая форма 8 бит, ${plan.dpi} DPI, ${physical}. Профиль не применяется.`;
    }
    if (plan.format === 'svg') {
      return `SVG: вектор без вложенного растра. ${physical}. ` +
        (plan.alpha ? 'Прозрачность сохраняется (без подложки).' : `Фон ${plan.background} подмешивается.`) +
        ' Размер в пикселях задаёт viewBox.';
    }
    if (plan.format === 'pdf') {
      return `PDF: одна страница ${physical} (deflate). Прозрачность подмешана к фону. Это не PDF/X: без профиля и меток обрезки.`;
    }
    if (plan.format === 'webp') {
      return `WebP: ${plan.alpha ? 'альфа сохраняется' : 'фон подмешан'}, качество ${plan.quality}. ` +
        'DPI и ICC браузер в WebP атрибутами экспорта не задаёт.';
    }
    if (!caps.alpha) {
      return `${caps.label}: альфа не поддерживается — прозрачные пиксели подмешаны к фону ${plan.background}. ${physical}.`;
    }
    if (!plan.alpha) {
      return `${caps.label}: фон ${plan.background} подмешан, альфа не сохраняется. ${physical}.`;
    }
    const meta = [];
    if (plan.icc) meta.push('ICC sRGB');
    if (plan.exif) meta.push('EXIF');
    // DPI уже есть в physical («… мм · 72 DPI»): второй раз он создавал шум.
    const metaText = meta.length ? `${meta.join(', ')}; ` : '';
    return `${caps.label}: альфа сохраняется; ${metaText}${physical}.`;
  }

  function fileBaseSize(plan) {
    return `${plan.width}x${plan.height}`;
  }

  root.DSA_EXPORT_PLAN = {
    FORMATS,
    FORMAT_IDS,
    CHANNEL_MODES,
    MAX_DIMENSION,
    MAX_SOURCE_PIXELS,
    MAX_SVG_PIXELS,
    SVG_WARN_PIXELS,
    MAX_DPI,
    capabilities,
    resolve,
    physicalSize,
    physicalText,
    estimateBytes,
    svgPreflight,
    warnings,
    blockingWarning,
    note,
    fileBaseSize,
    normalizeHex
  };
})(typeof self !== 'undefined' ? self : this);
