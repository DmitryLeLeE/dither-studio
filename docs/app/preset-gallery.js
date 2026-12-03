/* Dither Studio Web — геометрия и выборка для галереи пресетов.
 *
 * Галерея показывает каждый пресет на кадре пользователя: миниатюры считаются
 * из копии источника, обрезанной по центру под плитку. Здесь только чистые
 * функции — размер плиток, рамка обрезки, фильтрация по категории и поиску, —
 * чтобы их можно было проверить в node без DOM.
 */
(function (root) {
  'use strict';

  const TILE_WIDTH = 168;
  const TILE_HEIGHT = 112;
  const MAX_TILES = 64;

  function GalleryError(message) {
    const error = new Error(message);
    error.name = 'GalleryError';
    return error;
  }

  /* Размер источника для миниатюр: плитка в 2× для экранов с высокой
   * плотностью, но не больше самого кадра. */
  function tileSize(sourceWidth, sourceHeight, scale) {
    const factor = Number(scale) > 0 ? Number(scale) : 2;
    const width = Math.min(Number(sourceWidth) || 0, Math.round(TILE_WIDTH * factor));
    if (!(width > 0)) throw GalleryError('Галерея: ширина источника должна быть больше нуля');
    const ratio = (Number(sourceHeight) || 0) / (Number(sourceWidth) || 1);
    const height = Math.max(1, Math.round(width * Math.min(1, Math.max(0.2, ratio))));
    return { width, height };
  }

  /* Рамка обрезки по центру под пропорции плитки. */
  function cropRect(sourceWidth, sourceHeight, tileWidth, tileHeight) {
    const sw = Number(sourceWidth);
    const sh = Number(sourceHeight);
    const tw = Number(tileWidth);
    const th = Number(tileHeight);
    if (!(sw > 0 && sh > 0 && tw > 0 && th > 0)) throw GalleryError('Галерея: нужны положительные размеры');
    const targetRatio = tw / th;
    const sourceRatio = sw / sh;
    let width = sw;
    let height = sh;
    if (sourceRatio > targetRatio) {
      width = Math.round(sh * targetRatio);
    } else if (sourceRatio < targetRatio) {
      height = Math.round(sw / targetRatio);
    }
    return {
      x: Math.round((sw - width) / 2),
      y: Math.round((sh - height) / 2),
      width: Math.max(1, width),
      height: Math.max(1, height)
    };
  }

  /* Категории в порядке первого появления; «Все» добавляет интерфейс. */
  function categories(presets) {
    const seen = [];
    for (const preset of Object.values(presets || {})) {
      const category = preset && preset.category;
      if (category && !seen.includes(category)) seen.push(category);
    }
    return seen;
  }

  /* Фильтр по категории и подстроке имени (без учёта регистра). Понимает и
   * канон `raw`, и старые записи со `steps`: список не должен падать из-за
   * формата одной записи. */
  function filterPresets(presets, options) {
    const opts = options || {};
    const query = String(opts.query || '').toLowerCase().trim();
    const category = opts.category && opts.category !== 'all' ? opts.category : null;
    return Object.entries(presets || {})
      .filter(([, preset]) => {
        if (!preset) return false;
        const hasRaw = Array.isArray(preset.raw) && preset.raw.length;
        const hasSteps = Array.isArray(preset.steps) && preset.steps.length;
        if (!hasRaw && !hasSteps) return false;
        if (category && preset.category !== category) return false;
        if (query && !String(preset.label || '').toLowerCase().includes(query)) return false;
        return true;
      })
      .slice(0, MAX_TILES)
      .map(([key, preset]) => {
        const count = Array.isArray(preset.raw) ? preset.raw.length : preset.steps.length;
        return { key, label: preset.label, category: preset.category || '', steps: count };
      });
  }

  root.DSA_GALLERY = {
    tileSize,
    cropRect,
    categories,
    filterPresets,
    TILE_WIDTH,
    TILE_HEIGHT,
    MAX_TILES,
    GalleryError
  };
})(typeof self !== 'undefined' ? self : this);
