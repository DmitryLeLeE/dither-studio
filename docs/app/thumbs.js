/* Dither Studio Web — миниатюры эффектов для библиотеки.
 *
 * Одна и та же демо-картинка для всех эффектов, чтобы их можно было сравнивать
 * между собой. Рендер крошечный (48×48), поэтому 32 миниатюры считаются за доли
 * секунды и не требуют Worker. Логика отделена от DOM: `demoImage` и
 * `renderThumb` работают в node (тесты), `toDataUrl` — уже про браузер.
 *
 * Подключается после algorithms.js.
 */
(function (root) {
  'use strict';

  const DSA = root.DSA;
  const THUMB_SIZE = 48;

  /* Детерминированная демо-картинка: градиенты, круги, полосы, тень.
   * Подходит и дизерингу (плавные переходы), и растрам (крупные плашки),
   * и глитчу (мелкие детали). */
  function demoImage(width, height) {
    const w = Math.max(8, Math.round(width || 96));
    const h = Math.max(8, Math.round(height || 96));
    const data = new Uint8ClampedArray(w * h * 4);
    const shapes = [
      [0.28, 0.30, 0.17, [247, 219, 46]],
      [0.70, 0.62, 0.20, [46, 122, 235]],
      [0.52, 0.16, 0.08, [235, 56, 71]],
      [0.84, 0.26, 0.07, [38, 217, 140]]
    ];
    for (let y = 0; y < h; y += 1) {
      const v = y / (h - 1);
      for (let x = 0; x < w; x += 1) {
        const u = x / (w - 1);
        let r = 0.16 + 0.82 * u;
        let g = 0.14 + 0.84 * v;
        let b = 0.34 + 0.34 * Math.sin(u * Math.PI * 4) * Math.cos(v * Math.PI * 3) + 0.18 * u;
        for (let s = 0; s < shapes.length; s += 1) {
          const [cx, cy, radius, colour] = shapes[s];
          const dx = u - cx;
          const dy = v - cy;
          if (dx * dx + dy * dy <= radius * radius) {
            r = colour[0] / 255;
            g = colour[1] / 255;
            b = colour[2] / 255;
          }
        }
        // тонкие полосы и тень по нижнему краю
        let shade = 1;
        if (x % Math.max(4, Math.round(w / 6)) === 0) shade *= 0.55;
        if (y % Math.max(4, Math.round(h / 6)) === 0) shade *= 0.72;
        shade *= 0.82 + 0.18 * (1 - v);
        const i = (y * w + x) * 4;
        data[i] = Math.round(Math.max(0, Math.min(1, r * shade)) * 255);
        data[i + 1] = Math.round(Math.max(0, Math.min(1, g * shade)) * 255);
        data[i + 2] = Math.round(Math.max(0, Math.min(1, b * shade)) * 255);
        data[i + 3] = 255;
      }
    }
    return { width: w, height: h, data };
  }

  /* Один эффект с параметрами по умолчанию на демо-картинке. */
  function renderThumb(effectId, size) {
    if (!DSA || typeof DSA.applyPipeline !== 'function') {
      throw new Error('DSA не загружен: thumbs.js подключается после algorithms.js');
    }
    const side = Math.max(16, Math.round(size || THUMB_SIZE));
    return renderOn(effectId, demoImage(side, side));
  }

  /* Эффект с параметрами по умолчанию на любой картинке (живое превью). */
  function renderOn(effectId, image) {
    if (!DSA || typeof DSA.applyPipeline !== 'function') {
      throw new Error('DSA не загружен: thumbs.js подключается после algorithms.js');
    }
    if (!DSA.hasEffect(effectId)) throw new Error(`Неизвестный эффект: ${effectId}`);
    const step = {
      uid: 1,
      effect: effectId,
      params: DSA.defaults(effectId),
      enabled: true,
      opacity: 1,
      blend: 'normal',
      mask: null
    };
    const result = DSA.applyPipeline(image, [step], { scale: 1 });
    return { width: result.width, height: result.height, data: result.data };
  }

  /* Браузерная часть: canvas → data URL для <img>. */
  function toDataUrl(image) {
    if (typeof document === 'undefined') return null;
    const canvas = document.createElement('canvas');
    canvas.width = image.width;
    canvas.height = image.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    const bitmap = ctx.createImageData(image.width, image.height);
    bitmap.data.set(image.data);
    ctx.putImageData(bitmap, 0, 0);
    return canvas.toDataURL('image/png');
  }

  root.DSA_THUMBS = { THUMB_SIZE, demoImage, renderThumb, renderOn, toDataUrl };
})(typeof self !== 'undefined' ? self : this);
