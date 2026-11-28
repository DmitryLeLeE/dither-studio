/* Dither Studio Web — global tint post-process.
 *
 * The tint is applied after the whole pipeline, exactly like the desktop
 * version: dithered black-and-white results can be colour-washed without
 * changing any dithering decision.  Kept dependency-free so the same file can
 * be used by the page and by a future worker path.
 */
(function (root) {
  'use strict';

  var MODES = [
    { id: 'multiply', label: 'Умножение' },
    { id: 'screen', label: 'Экран' },
    { id: 'overlay', label: 'Перекрытие' },
    { id: 'soft', label: 'Мягкий свет' },
    { id: 'color', label: 'Цвет' }
  ];
  var DEFAULT = { enabled: false, color: '#00d5ff', mode: 'color', opacity: 0.35 };

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  function parseHex(text) {
    var value = String(text || '').trim().replace(/^#/, '');
    if (value.length === 3) {
      value = value.split('').map(function (ch) { return ch + ch; }).join('');
    }
    if (!/^[0-9a-fA-F]{6}$/.test(value)) return [0, 213, 255];
    return [
      parseInt(value.slice(0, 2), 16),
      parseInt(value.slice(2, 4), 16),
      parseInt(value.slice(4, 6), 16)
    ];
  }

  function luminance(r, g, b) {
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }

  function normalize(tint) {
    var source = tint || {};
    var mode = MODES.some(function (entry) { return entry.id === source.mode; })
      ? source.mode
      : DEFAULT.mode;
    var opacity = Number(source.opacity);
    if (!isFinite(opacity)) opacity = DEFAULT.opacity;
    return {
      enabled: Boolean(source.enabled),
      color: source.color || DEFAULT.color,
      mode: mode,
      opacity: clamp(opacity, 0, 1)
    };
  }

  function apply(image, tint) {
    var settings = normalize(tint);
    if (!settings.enabled || settings.opacity <= 0) return image;
    var colour = parseHex(settings.color);
    var amount = settings.opacity;
    var data = new Uint8ClampedArray(image.data);
    var mode = settings.mode;
    var tintLuma = Math.max(luminance(colour[0] / 255, colour[1] / 255, colour[2] / 255), 1e-4);
    for (var index = 0; index < data.length; index += 4) {
      var r = data[index] / 255;
      var g = data[index + 1] / 255;
      var b = data[index + 2] / 255;
      var tr = colour[0] / 255;
      var tg = colour[1] / 255;
      var tb = colour[2] / 255;
      var br, bg, bb;
      if (mode === 'multiply') {
        br = r * tr; bg = g * tg; bb = b * tb;
      } else if (mode === 'screen') {
        br = 1 - (1 - r) * (1 - tr);
        bg = 1 - (1 - g) * (1 - tg);
        bb = 1 - (1 - b) * (1 - tb);
      } else if (mode === 'overlay') {
        br = r <= 0.5 ? 2 * r * tr : 1 - 2 * (1 - r) * (1 - tr);
        bg = g <= 0.5 ? 2 * g * tg : 1 - 2 * (1 - g) * (1 - tg);
        bb = b <= 0.5 ? 2 * b * tb : 1 - 2 * (1 - b) * (1 - tb);
      } else if (mode === 'soft') {
        br = soft(r, tr); bg = soft(g, tg); bb = soft(b, tb);
      } else {
        var grey = luminance(r, g, b) / tintLuma;
        br = clamp(tr * grey, 0, 1);
        bg = clamp(tg * grey, 0, 1);
        bb = clamp(tb * grey, 0, 1);
      }
      data[index] = (r * (1 - amount) + br * amount) * 255;
      data[index + 1] = (g * (1 - amount) + bg * amount) * 255;
      data[index + 2] = (b * (1 - amount) + bb * amount) * 255;
    }
    return { width: image.width, height: image.height, data: data, elapsed: image.elapsed };
  }

  function soft(base, blend) {
    if (blend <= 0.5) return base - (1 - 2 * blend) * base * (1 - base);
    var d = base <= 0.25 ? ((16 * base - 12) * base + 4) * base : Math.sqrt(base);
    return base + (2 * blend - 1) * (d - base);
  }

  root.DS_TINT = {
    MODES: MODES,
    DEFAULT: DEFAULT,
    parseHex: parseHex,
    normalize: normalize,
    apply: apply
  };
})(typeof self !== 'undefined' ? self : window);
