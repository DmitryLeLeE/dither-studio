/* Dither Studio Web — .dstudio project files (format version 2).
 *
 * Mirrors ditherstudio/core/project.py literally: the same ZIP layout, the same
 * manifest field names and the same pipeline v2 step fields, so a project saved
 * in the browser opens in the desktop application and vice versa.  Version 1
 * plain-JSON projects (desktop) and the old browser JSON are still readable.
 *
 * No DOM and no npm: the module only needs window.DSZIP, TextEncoder-free
 * decoding through DSZIP.decode and crypto.subtle for SHA-256.
 */
(function (root) {
  'use strict';

  var FORMAT = 'ditherstudio.project';
  var PIPELINE_FORMAT = 'ditherstudio.pipeline';
  var VERSION = 2;
  var SOURCE_FORMAT = 'ditherstudio.source';

  var BLENDS = [
    'normal', 'multiply', 'screen', 'overlay', 'soft_light', 'hard_light',
    'darken', 'lighten', 'difference', 'exclusion', 'color_dodge', 'color_burn'
  ];
  var TINT_MODES = ['multiply', 'screen', 'overlay', 'soft', 'color'];
  var MASK_SHAPES = [
    'rect', 'ellipse', 'poly', 'linear', 'radial', 'angular', 'reflected',
    'brush', 'luminance', 'color_range', 'edge'
  ];
  var MASK_OPS = ['union', 'subtract', 'intersect', 'difference'];
  var COLOR_POLICIES = ['legacy-srgb', 'linear-compositing', 'high-precision', 'linear-high-precision'];

  var DEFAULT_TINT_COLOR = '#00D5FF';
  var DEFAULT_TINT_MODE = 'color';
  var DEFAULT_TINT_OPACITY = 0.35;
  var DEFAULT_PREVIEW_MAX = 1600;
  var PREVIEW_MIN = 256;
  var PREVIEW_MAX_LIMIT = 8192;
  var DEFAULT_APP_NAME = 'Dither Studio Web';
  var DEFAULT_APP_VERSION = '1.0.0';

  var MAX_MANIFEST_BYTES = 2 * 1024 * 1024;
  var MAX_SOURCE_BYTES = 200 * 1024 * 1024;
  var MAX_THUMBNAIL_BYTES = 4 * 1024 * 1024;
  var MAX_METADATA_BYTES = 2 * 1024 * 1024;
  // Потолок штрихов кистевой маски: 20 000 капсул покрывают кадр плотно, но не
  // дают манифесту расти до мегабайт и не превращают валидацию в тормоз.
  var MAX_MASK_STROKES = 20000;

  var ALLOWED_ROOTS = {
    'manifest.json': true,
    source: true,
    previews: true,
    metadata: true
  };

  /* ------------------------------------------------------------------ helpers */

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  function round6(value) {
    return Math.round(value * 1e6) / 1e6;
  }

  function round4(value) {
    return Math.round(value * 1e4) / 1e4;
  }

  function numberOr(value, fallback) {
    var number = typeof value === 'number' ? value : Number(value);
    return isFinite(number) ? number : fallback;
  }

  function integerOr(value, fallback) {
    var number = Number(value);
    if (!isFinite(number)) return fallback;
    return Math.trunc(number);
  }

  function pad2(value) {
    return value < 10 ? '0' + value : String(value);
  }

  function nowIso() {
    var date = new Date();
    return date.getFullYear() + '-' + pad2(date.getMonth() + 1) + '-' + pad2(date.getDate()) +
      'T' + pad2(date.getHours()) + ':' + pad2(date.getMinutes()) + ':' + pad2(date.getSeconds());
  }

  function zipModule() {
    var api = root.DSZIP;
    if (!api || typeof api.write !== 'function' || typeof api.read !== 'function') {
      throw new Error('Модуль ZIP (window.DSZIP) не загружен: сохранить проект нельзя');
    }
    return api;
  }

  function toBytes(input) {
    if (input == null) return null;
    if (ArrayBuffer.isView(input)) {
      return new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
    }
    if (typeof input.byteLength === 'number') return new Uint8Array(input);
    if (typeof input === 'string') return zipModule().encode(input);
    return null;
  }

  function decodeText(bytes) {
    return zipModule().decode(bytes);
  }

  function isZipSignature(bytes) {
    var api = root.DSZIP;
    if (api && typeof api.isZip === 'function') return api.isZip(bytes);
    if (!bytes || bytes.length < 4) return false;
    if (bytes[0] !== 0x50 || bytes[1] !== 0x4b) return false;
    return (bytes[2] === 0x03 && bytes[3] === 0x04) ||
      (bytes[2] === 0x05 && bytes[3] === 0x06) ||
      (bytes[2] === 0x07 && bytes[3] === 0x08);
  }

  /* ------------------------------------------------------------------- names */

  function isAlnum(ch) {
    return /[\p{L}\p{N}]/u.test(ch);
  }

  function baseName(text) {
    var value = String(text == null ? '' : text).replace(/\\/g, '/');
    return value.slice(value.lastIndexOf('/') + 1);
  }

  //: Same rule as project.py::_safe_name: a flat name that cannot leave source/.
  function safeName(name) {
    var candidate = baseName(name);
    var cleaned = '';
    for (var index = 0; index < candidate.length; index += 1) {
      var ch = candidate.charAt(index);
      if (isAlnum(ch) || '._- ()[]'.indexOf(ch) >= 0) cleaned += ch;
    }
    return cleaned || 'image.png';
  }

  //: Same rule as project.py::_safe_member.
  function safeMember(name) {
    if (typeof name !== 'string' || !name) return false;
    if (name.indexOf('\\') >= 0) return false;
    if (name.charAt(0) === '/') return false;
    var parts = name.split('/');
    if (!parts.length) return false;
    for (var index = 0; index < parts.length; index += 1) {
      if (parts[index] === '..') return false;
    }
    return ALLOWED_ROOTS[parts[0]] === true;
  }

  function plainObject(value) {
    return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
  }

  /* ----------------------------------------------------------------- pipeline */

  function cloneValue(value, depth) {
    if (depth > 12) return null;
    if (value === null) return null;
    var type = typeof value;
    if (type === 'number') return isFinite(value) ? value : 0;
    if (type === 'string' || type === 'boolean') return value;
    if (Array.isArray(value)) {
      return value.map(function (item) { return cloneValue(item, depth + 1); });
    }
    if (type === 'object') {
      var out = {};
      Object.keys(value).forEach(function (key) {
        var item = value[key];
        if (item === undefined || typeof item === 'function' || typeof item === 'symbol') return;
        out[key] = cloneValue(item, depth + 1);
      });
      return out;
    }
    return null;
  }

  function cloneParams(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
    var cloned = cloneValue(value, 0);
    return cloned && typeof cloned === 'object' && !Array.isArray(cloned) ? cloned : {};
  }

  function stepUid(uid, index, used) {
    var candidate = typeof uid === 'string' ? uid : '';
    if (!candidate) candidate = 's' + index;
    var unique = candidate;
    var bump = 1;
    while (used[unique]) {
      unique = candidate + '-' + bump;
      bump += 1;
    }
    used[unique] = true;
    return unique;
  }

  //: Mask clamps follow ditherstudio/core/mask.py::StepMask exactly.
  //: 2.6 adds web-only shapes (linear, radial, brush): the library block of the
  //: manifest stores them precisely, while a step mask gets a conservative
  //: bounding rect — desktop 2.0 reads step masks and does not know these shapes.
  function attachMaskPostprocess(target, source) {
    if (!target || !source) return target;
    if (source.blur !== undefined) target.blur = round6(clamp(numberOr(source.blur, 0), 0, 1));
    if (source.black !== undefined) target.black = round6(clamp(numberOr(source.black, 0), 0, 0.99));
    if (source.white !== undefined) target.white = round6(clamp(numberOr(source.white, 1), 0.01, 1));
    if (source.gamma !== undefined) target.gamma = round6(clamp(numberOr(source.gamma, 1), 0.1, 4));
    if (source.contrast !== undefined) target.contrast = round6(clamp(numberOr(source.contrast, 0), -1, 1));
    return target;
  }

  function maskToObject(value, options) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
    var forStep = Boolean(options && options.forStep);
    if (value.shape === 'group' && Array.isArray(value.parts) && value.parts.length) {
      var unionParts = [];
      value.parts.forEach(function (part) {
        var clean = maskToObject(part);
        if (clean) unionParts.push(clean);
      });
      if (!unionParts.length) return null;
      var ux0 = 1, uy0 = 1, ux1 = 0, uy1 = 0;
      unionParts.forEach(function (part) {
        ux0 = Math.min(ux0, part.x);
        uy0 = Math.min(uy0, part.y);
        ux1 = Math.max(ux1, part.x + part.w);
        uy1 = Math.max(uy1, part.y + part.h);
      });
      var groupMask = {
        shape: 'group',
        op: MASK_OPS.indexOf(value.op) >= 0 ? value.op : 'union',
        x: round6(clamp(ux0, 0, 0.999)),
        y: round6(clamp(uy0, 0, 0.999)),
        w: round6(clamp(ux1 - ux0, 0.001, 1 - clamp(ux0, 0, 0.999))),
        h: round6(clamp(uy1 - uy0, 0.001, 1 - clamp(uy0, 0, 0.999))),
        feather: round6(clamp(numberOr(value.feather, 0), 0, 1)),
        invert: Boolean(value.invert),
        parts: unionParts
      };
      return attachMaskPostprocess(groupMask, value);
    }
    var shape = MASK_SHAPES.indexOf(value.shape) >= 0 ? value.shape : 'rect';
    var x = clamp(numberOr(value.x, 0.1), 0, 0.999);
    var y = clamp(numberOr(value.y, 0.1), 0, 0.999);
    var w = clamp(numberOr(value.w, 0.8), 0.001, 1 - x);
    var h = clamp(numberOr(value.h, 0.8), 0.001, 1 - y);
    var feather = clamp(numberOr(value.feather, 0), 0, 1);
    var result = {
      shape: shape,
      x: round6(x),
      y: round6(y),
      w: round6(w),
      h: round6(h),
      feather: round6(feather),
      invert: Boolean(value.invert)
    };
    if (
      shape === 'linear' || shape === 'radial' || shape === 'angular' ||
      shape === 'reflected' || shape === 'brush' ||
      shape === 'luminance' || shape === 'color_range' || shape === 'edge'
    ) {
      var extended = extendedMaskToObject(value, shape, result, forStep);
      if (extended) return attachMaskPostprocess(extended, value);
      // Невалидная расширенная маска не должна превращаться в «всё изображение»:
      // остаётся прежнее поведение — рамка.
      result.shape = 'rect';
      return attachMaskPostprocess(result, value);
    }
    if (shape === 'poly') {
      var points = [];
      if (Array.isArray(value.points)) {
        value.points.forEach(function (point) {
          if (!Array.isArray(point) || point.length < 2) return;
          var px = Number(point[0]);
          var py = Number(point[1]);
          if (!Number.isFinite(px) || !Number.isFinite(py)) return;
          points.push([round6(clamp(px, 0, 1)), round6(clamp(py, 0, 1))]);
        });
      }
      if (points.length < 3) {
        points = [
          [result.x, result.y],
          [round6(x + w), result.y],
          [round6(x + w), round6(y + h)],
          [result.x, round6(y + h)]
        ];
      }
      var xs = points.map(function (point) { return point[0]; });
      var ys = points.map(function (point) { return point[1]; });
      var x0 = clamp(Math.min.apply(null, xs), 0, 0.999);
      var y0 = clamp(Math.min.apply(null, ys), 0, 0.999);
      var x1 = clamp(Math.max.apply(null, xs), 0, 1);
      var y1 = clamp(Math.max.apply(null, ys), 0, 1);
      result.x = round6(x0);
      result.y = round6(y0);
      result.w = round6(clamp(x1 - x0, 0.001, 1 - x0));
      result.h = round6(clamp(y1 - y0, 0.001, 1 - y0));
      result.points = points;
    }
    return result;
  }

  /* Расширенные маски 2.6: штрихи кисти, линейный и радиальный градиент.
   * Возвращает null, если данных для этой формы нет — вызывающий откатится к
   * рамке, чтобы проект оставался открываемым. */
  function extendedMaskToObject(value, shape, base, forStep) {
    if (shape === 'linear' || shape === 'reflected') {
      var x1 = clamp(numberOr(value.x1, 0), 0, 1);
      var y1 = clamp(numberOr(value.y1, shape === 'reflected' ? 0.5 : 0), 0, 1);
      var x2 = clamp(numberOr(value.x2, 1), 0, 1);
      var y2 = clamp(numberOr(value.y2, shape === 'reflected' ? 0.5 : 0), 0, 1);
      if (forStep) {
        return boundingRect(base, Math.min(x1, x2), Math.min(y1, y2), Math.max(x1, x2), Math.max(y1, y2));
      }
      return {
        shape: shape,
        x1: round6(x1),
        y1: round6(y1),
        x2: round6(x2),
        y2: round6(y2),
        x: round6(clamp(Math.min(x1, x2), 0, 0.999)),
        y: round6(clamp(Math.min(y1, y2), 0, 0.999)),
        w: round6(clamp(Math.abs(x2 - x1), 0.001, 1)),
        h: round6(clamp(Math.abs(y2 - y1), 0.001, 1)),
        feather: base.feather,
        invert: base.invert
      };
    }
    if (shape === 'angular') {
      var acx = clamp(numberOr(value.x, 0.5), 0, 1);
      var acy = clamp(numberOr(value.y, 0.5), 0, 1);
      if (forStep) return boundingRect(base, 0, 0, 1, 1);
      return {
        shape: 'angular',
        x: round6(acx),
        y: round6(acy),
        w: 1,
        h: 1,
        angle: round6(numberOr(value.angle, 0)),
        feather: base.feather,
        invert: base.invert
      };
    }
    if (shape === 'luminance') {
      if (forStep) return boundingRect(base, 0, 0, 1, 1);
      var lBlack = round6(clamp(numberOr(value.black, 0.2), 0, 0.99));
      var lWhite = round6(clamp(numberOr(value.white, 0.8), lBlack + 0.01, 1));
      return {
        shape: 'luminance',
        x: 0,
        y: 0,
        w: 1,
        h: 1,
        black: lBlack,
        white: lWhite,
        gamma: round6(clamp(numberOr(value.gamma, 1), 0.1, 4)),
        contrast: round6(clamp(numberOr(value.contrast, 0), -1, 1)),
        feather: base.feather,
        invert: base.invert
      };
    }
    if (shape === 'color_range') {
      if (forStep) return boundingRect(base, 0, 0, 1, 1);
      var colors = Array.isArray(value.colors) ? value.colors.slice(0, 16) : (value.color ? [value.color] : []);
      var cr = {
        shape: 'color_range',
        x: 0,
        y: 0,
        w: 1,
        h: 1,
        colors: colors,
        tolerance: round6(clamp(numberOr(value.tolerance, 0.2), 0.005, 1)),
        feather: base.feather,
        invert: base.invert
      };
      if (Array.isArray(value.hue_range) && value.hue_range.length === 2) cr.hue_range = value.hue_range.slice(0, 2);
      if (Array.isArray(value.sat_range) && value.sat_range.length === 2) cr.sat_range = value.sat_range.slice(0, 2);
      if (Array.isArray(value.luma_range) && value.luma_range.length === 2) cr.luma_range = value.luma_range.slice(0, 2);
      return cr;
    }
    if (shape === 'edge') {
      if (forStep) return boundingRect(base, 0, 0, 1, 1);
      return {
        shape: 'edge',
        x: 0,
        y: 0,
        w: 1,
        h: 1,
        strength: round6(clamp(numberOr(value.strength, 1.8), 0.1, 10)),
        threshold: round6(clamp(numberOr(value.threshold, 0.08), 0, 0.95)),
        feather: base.feather,
        invert: base.invert
      };
    }
    if (shape === 'radial') {
      var cx = clamp(numberOr(value.x, 0.5), 0, 1);
      var cy = clamp(numberOr(value.y, 0.5), 0, 1);
      var rx = clamp(Math.abs(numberOr(value.rx, 0.4)), 0.001, 1);
      var ry = clamp(Math.abs(numberOr(value.ry, rx)), 0.001, 1);
      if (forStep) {
        return boundingRect(base, cx - rx, cy - ry, cx + rx, cy + ry);
      }
      return {
        shape: 'radial',
        x: round6(cx),
        y: round6(cy),
        rx: round6(rx),
        ry: round6(ry),
        feather: base.feather,
        invert: base.invert
      };
    }
    // brush
    var strokes = [];
    var minX = 1;
    var minY = 1;
    var maxX = 0;
    var maxY = 0;
    var rawStrokes = Array.isArray(value.strokes) ? value.strokes : null;
    if (!rawStrokes) return null;
    rawStrokes.slice(0, MAX_MASK_STROKES).forEach(function (stroke) {
      if (!stroke || typeof stroke !== 'object') return;
      var sx0 = Number(stroke.x0);
      var sy0 = Number(stroke.y0);
      var sx1 = Number(stroke.x1);
      var sy1 = Number(stroke.y1);
      var radius = Number(stroke.r);
      if (!Number.isFinite(sx0) || !Number.isFinite(sy0) || !Number.isFinite(sx1) || !Number.isFinite(sy1)) return;
      if (!Number.isFinite(radius) || radius <= 0) return;
      var clampedRadius = clamp(radius, 0.0005, 0.5);
      strokes.push({
        x0: round6(clamp(sx0, 0, 1)),
        y0: round6(clamp(sy0, 0, 1)),
        x1: round6(clamp(sx1, 0, 1)),
        y1: round6(clamp(sy1, 0, 1)),
        r: round6(clampedRadius),
        hardness: round6(clamp(numberOr(stroke.hardness, 1), 0, 1)),
        opacity: round6(clamp(numberOr(stroke.opacity, 1), 0, 1)),
        flow: round6(clamp(numberOr(stroke.flow, 1), 0, 1)),
        erase: Boolean(stroke.erase)
      });
      minX = Math.min(minX, Math.min(sx0, sx1) - clampedRadius);
      minY = Math.min(minY, Math.min(sy0, sy1) - clampedRadius);
      maxX = Math.max(maxX, Math.max(sx0, sx1) + clampedRadius);
      maxY = Math.max(maxY, Math.max(sy0, sy1) + clampedRadius);
    });
    if (!strokes.length) return null;
    if (forStep) {
      return boundingRect(base, Math.max(0, minX), Math.max(0, minY), Math.min(1, maxX), Math.min(1, maxY));
    }
    var x0 = clamp(Math.min(minX, 1), 0, 0.999);
    var y0 = clamp(Math.min(minY, 1), 0, 0.999);
    var x1Box = clamp(Math.max(maxX, 0), 0, 1);
    var y1Box = clamp(Math.max(maxY, 0), 0, 1);
    return {
      shape: 'brush',
      x: round6(x0),
      y: round6(y0),
      w: round6(clamp(x1Box - x0, 0.001, 1)),
      h: round6(clamp(y1Box - y0, 0.001, 1)),
      feather: 0,
      invert: base.invert,
      strokes: strokes
    };
  }

  /* Рамка вокруг расширенной маски: единственное, что безопасно показать
   * desktop-версии в поле шага. */
  function boundingRect(base, left, top, right, bottom) {
    var x0 = clamp(left, 0, 0.999);
    var y0 = clamp(top, 0, 0.999);
    var x1 = clamp(right, 0, 1);
    var y1 = clamp(bottom, 0, 1);
    return {
      shape: 'rect',
      x: round6(x0),
      y: round6(y0),
      w: round6(clamp(x1 - x0, 0.001, 1 - x0)),
      h: round6(clamp(y1 - y0, 0.001, 1 - y0)),
      feather: base.feather,
      invert: base.invert
    };
  }

  function normalizeStep(raw, index, used, depth) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return { error: 'не объект JSON', effect: null };
    }
    var curDepth = Number(depth) || 0;
    var isGroupStep = raw.kind === 'group' || (Array.isArray(raw.children) && !raw.effect);
    if (isGroupStep) {
      if (curDepth >= 4) {
        return { error: 'превышена максимальная вложенность групп (4)', effect: null };
      }
      var gEnabled = raw.enabled === undefined ? true : Boolean(raw.enabled);
      var gName = typeof raw.name === 'string' ? raw.name.replace(/\s+/g, ' ').trim().slice(0, 60) : '';
      var children = [];
      var rawChildren = Array.isArray(raw.children) ? raw.children : [];
      rawChildren.forEach(function (child, cIdx) {
        var res = normalizeStep(child, cIdx, used, curDepth + 1);
        if (res.step) children.push(res.step);
      });
      var gStep = {
        uid: stepUid(raw.uid, index, used),
        kind: 'group',
        name: gName || ('Группа ' + (index + 1)),
        collapsed: Boolean(raw.collapsed),
        enabled: gEnabled,
        opacity: round6(clamp(numberOr(raw.opacity, 1), 0, 1)),
        blend: BLENDS.indexOf(raw.blend) >= 0 ? raw.blend : 'normal',
        mask: maskToObject(raw.mask, { forStep: true }),
        children: children
      };
      return { step: gStep };
    }
    var effect = typeof raw.effect === 'string' ? raw.effect : '';
    if (!effect) return { error: 'нет поля effect', effect: null };
    if (raw.params !== undefined && raw.params !== null && !plainObject(raw.params)) {
      return { error: 'params шага ' + effect + ' должен быть объектом', effect: effect };
    }
    var enabled = raw.enabled === undefined ? true : Boolean(raw.enabled);
    var label = typeof raw.label === 'string' ? raw.label.replace(/\s+/g, ' ').trim().slice(0, 60) : '';
    var step = {
      uid: stepUid(raw.uid, index, used),
      effect: effect,
      enabled: enabled,
      params: cloneParams(raw.params),
      opacity: round6(clamp(numberOr(raw.opacity, 1), 0, 1)),
      blend: BLENDS.indexOf(raw.blend) >= 0 ? raw.blend : 'normal',
      // Шаг получает безопасную рамку для web-only форм (desktop не знает brush).
      mask: maskToObject(raw.mask, { forStep: true })
    };
    if (raw.kind === 'adjustment') step.kind = 'adjustment';
    // Подпись шага — расширение веб-версии: desktop игнорирует неизвестные
    // ключи шага (allowed в Step.from_dict), поэтому формат остаётся совместим.
    if (label) step.label = label;
    return { step: step };
  }

  //: pipelineToObject -> desktop Pipeline.to_dict() shape.
  function pipelineToObject(steps) {
    var list = steps;
    if (list && typeof list === 'object' && !Array.isArray(list)) list = list.steps;
    if (!Array.isArray(list)) list = [];
    var used = Object.create(null);
    var out = [];
    list.forEach(function (raw, index) {
      var result = normalizeStep(raw, index, used);
      if (!result.step) {
        throw new Error('Шаг pipeline ' + (index + 1) + ' сохранить нельзя: ' + result.error);
      }
      out.push(result.step);
    });
    return { format: PIPELINE_FORMAT, version: 2, steps: out };
  }

  //: pipelineFromObject accepts pipeline v1/v2 objects and a bare step array.
  function pipelineFromObject(value) {
    var rawSteps = null;
    var formatVersion = 2;
    var source = value;
    if (Array.isArray(source)) {
      rawSteps = source;
      formatVersion = 1;
    } else if (source && typeof source === 'object') {
      if (source.format !== undefined && source.format !== PIPELINE_FORMAT) {
        throw new Error('Это не файл pipeline Dither Studio');
      }
      if (source.version !== undefined) {
        var version = Number(source.version);
        if (version !== 1 && version !== 2) {
          throw new Error('Версия pipeline ' + String(source.version) + ' не поддерживается (ожидается 1 или 2)');
        }
        formatVersion = version;
      }
      rawSteps = source.steps;
    } else {
      throw new Error('Pipeline должен быть объектом JSON');
    }
    if (!Array.isArray(rawSteps)) throw new Error('Поле steps должно быть массивом');

    var used = Object.create(null);
    var steps = [];
    var skipped = [];
    rawSteps.forEach(function (raw, index) {
      var result = normalizeStep(raw, index, used);
      if (result.step) steps.push(result.step);
      else skipped.push(result.effect || '(без effect)');
    });
    return { steps: steps, skipped: skipped, formatVersion: formatVersion };
  }

  /* ----------------------------------------------------------------- masks */
  /* Библиотека масок и привязки к шагам — дополнительный блок манифеста.
   * Windows-версия его не читает (маска шага остаётся в самом шаге), поэтому
   * формат проекта не меняется: web-версия сохраняет общие маски рядом. */
  function normalizeMaskEntry(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    var id = integerOr(raw.id, 0);
    if (id <= 0) return null;
    var entry = maskToObject(raw);
    if (!entry) return null;
    entry.id = id;
    var name = typeof raw.name === 'string' ? raw.name.trim() : '';
    entry.name = name ? name.slice(0, 120) : 'Mask ' + id;
    if (Array.isArray(raw.sourceIds)) {
      var sources = [];
      raw.sourceIds.forEach(function (value) {
        var sourceId = integerOr(value, 0);
        if (sourceId > 0 && sources.indexOf(sourceId) < 0) sources.push(sourceId);
      });
      if (sources.length) entry.sourceIds = sources;
    }
    return entry;
  }

  function normalizeMasks(value) {
    if (!Array.isArray(value)) return [];
    var out = [];
    var seen = Object.create(null);
    value.forEach(function (raw) {
      var entry = normalizeMaskEntry(raw);
      if (!entry || seen[entry.id]) return;
      seen[entry.id] = true;
      out.push(entry);
    });
    return out;
  }

  /* Привязка {index, maskId}: индекс шага в pipeline этого же манифеста. */
  function normalizeMaskBindings(value) {
    if (!Array.isArray(value)) return [];
    var out = [];
    var taken = Object.create(null);
    value.forEach(function (raw) {
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return;
      var index = integerOr(raw.index, -1);
      var maskId = integerOr(raw.maskId, 0);
      if (index < 0 || maskId <= 0 || taken[index]) return;
      taken[index] = true;
      out.push({ index: index, maskId: maskId });
    });
    return out;
  }

  /* --------------------------------------------------------------------- tint */

  //: Global mask: one mask for the whole pipeline plus the on/off switch.
  function normalizeGlobalMask(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
    var source = value.mask && typeof value.mask === 'object' ? value.mask : value;
    var mask = maskToObject(source);
    if (!mask) return null;
    return { enabled: value.enabled !== false, mask: mask };
  }

  function normalizeTimeline(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
    if (typeof root !== 'undefined' && root.DSA_TIMELINE && typeof root.DSA_TIMELINE.normalizeTimeline === 'function') {
      return root.DSA_TIMELINE.normalizeTimeline(value);
    }
    var easings = { linear: true, ease_in: true, ease_out: true, ease_in_out: true, hold: true, cubic_bezier: true, spring: true };
    var qualities = { preview: true, high: true, original: true };
    var fps = integerOr(value.fps, 12);
    fps = clamp(fps, 1, 60);
    var maxSec = integerOr(value.maxSec, 4);
    maxSec = clamp(maxSec, 1, 300);
    var loop = typeof value.loop === 'boolean' ? value.loop : true;
    var quality = qualities[value.quality] ? value.quality : 'preview';
    var tracks = {};
    if (value.tracks && typeof value.tracks === 'object' && !Array.isArray(value.tracks)) {
      Object.keys(value.tracks).forEach(function (key) {
        if (!key || typeof key !== 'string') return;
        var list = value.tracks[key];
        if (!Array.isArray(list)) return;
        var cleaned = [];
        for (var i = 0; i < list.length; i += 1) {
          var kf = list[i];
          if (!kf || typeof kf !== 'object') continue;
          var frame = Number(kf.frame);
          var val = Number(kf.value);
          if (!isFinite(frame) || frame < 0 || !isFinite(val)) continue;
          var easing = easings[kf.easing] ? kf.easing : 'linear';
          var entry = { frame: Math.round(frame), value: round6(val), easing: easing };
          if (easing === 'cubic_bezier' && Array.isArray(kf.bezier) && kf.bezier.length >= 4) {
            entry.bezier = kf.bezier.slice(0, 4).map(function (n) { return round6(Number(n) || 0); });
          }
          if (easing === 'spring' && kf.spring && typeof kf.spring === 'object') {
            entry.spring = Object.assign({}, kf.spring);
          }
          cleaned.push(entry);
        }
        if (cleaned.length) {
          cleaned.sort(function (a, b) { return a.frame - b.frame; });
          tracks[key] = cleaned;
        }
      });
    }
    var out = { version: 1, fps: fps, maxSec: maxSec, loop: loop, quality: quality, tracks: tracks };
    if (value.procedural && typeof value.procedural === 'object' && !Array.isArray(value.procedural)) {
      out.procedural = JSON.parse(JSON.stringify(value.procedural));
    }
    if (value.bpm && typeof value.bpm === 'object') {
      out.bpm = JSON.parse(JSON.stringify(value.bpm));
    }
    if (value.audio && typeof value.audio === 'object' && !Array.isArray(value.audio)) {
      if (typeof root !== 'undefined' && root.DSA_AUDIO && typeof root.DSA_AUDIO.normalizeAudioConfig === 'function') {
        out.audio = root.DSA_AUDIO.normalizeAudioConfig(value.audio);
      } else {
        out.audio = JSON.parse(JSON.stringify(value.audio));
      }
    }
    return out;
  }

  function normalizeHex(value) {
    var text = String(value == null ? '' : value).trim();
    if (text.charAt(0) === '#') text = text.slice(1);
    if (text.length === 3) {
      text = text.charAt(0) + text.charAt(0) + text.charAt(1) + text.charAt(1) +
        text.charAt(2) + text.charAt(2);
    }
    if (!/^[0-9a-fA-F]{6}$/.test(text)) return DEFAULT_TINT_COLOR;
    return ('#' + text).toUpperCase();
  }

  function normalizeTint(value) {
    var source = value && typeof value === 'object' ? value : {};
    var mode = TINT_MODES.indexOf(source.mode) >= 0 ? source.mode : DEFAULT_TINT_MODE;
    return {
      enabled: Boolean(source.enabled),
      color: normalizeHex(source.color),
      mode: mode,
      opacity: round4(clamp(numberOr(source.opacity, DEFAULT_TINT_OPACITY), 0, 1))
    };
  }

  function normalizePreviewMax(value) {
    var number = integerOr(value, DEFAULT_PREVIEW_MAX);
    if (number < PREVIEW_MIN || number > PREVIEW_MAX_LIMIT) return DEFAULT_PREVIEW_MAX;
    return number;
  }

  /* Настройки холста — необязательное расширение манифеста. Desktop-сборка
   * незнакомый блок игнорирует, поэтому старые проекты и обратная
   * совместимость не страдают. */
  var WORKSPACE_MATS = ['checker', 'gray', 'light', 'dark', 'pink'];

  function normalizeWorkspace(value) {
    var source = value && typeof value === 'object' ? value : {};
    return {
      mat: WORKSPACE_MATS.indexOf(source.mat) >= 0 ? source.mat : null
    };
  }

  function readProjectName(value) {
    return typeof value === 'string' && value.trim() ? value.replace(/\s+/g, ' ').trim().slice(0, 120) : null;
  }

  function readDpi(value) {
    var number = Number(value);
    return Number.isFinite(number) && number >= 1 && number <= 2400 ? Math.round(number) : null;
  }

  /* ------------------------------------------------------------------ sha-256 */

  async function sha256Hex(bytes) {
    var subtle = null;
    if (typeof crypto !== 'undefined' && crypto && crypto.subtle) subtle = crypto.subtle;
    else if (root.crypto && root.crypto.subtle) subtle = root.crypto.subtle;
    if (!subtle || typeof subtle.digest !== 'function') {
      throw new Error('crypto.subtle недоступен: SHA-256 для проекта посчитать нельзя');
    }
    var digest = new Uint8Array(await subtle.digest('SHA-256', bytes));
    var hex = '';
    for (var index = 0; index < digest.length; index += 1) {
      hex += (digest[index] < 16 ? '0' : '') + digest[index].toString(16);
    }
    return hex;
  }

  /* -------------------------------------------------------------------- build */

  function jsonBytes(value) {
    return zipModule().encode(JSON.stringify(value, null, 2));
  }

  async function build(options) {
    var opts = options || {};
    var zip = zipModule();
    var pipeline = pipelineToObject(opts.pipeline);
    var tint = normalizeTint(opts.tint);
    var globalMask = normalizeGlobalMask(opts.globalMask);
    var masks = normalizeMasks(opts.masks);
    var maskBindings = normalizeMaskBindings(opts.maskBindings);
    var timeline = normalizeTimeline(opts.timeline);
    var imagePath = typeof opts.imagePath === 'string' && opts.imagePath ? opts.imagePath : null;
    var previewMax = normalizePreviewMax(opts.previewMax);
    var notes = typeof opts.notes === 'string' ? opts.notes : (opts.notes == null ? '' : String(opts.notes));
    var created = typeof opts.created === 'string' && opts.created ? opts.created : nowIso();
    var appName = typeof opts.appName === 'string' && opts.appName ? opts.appName : DEFAULT_APP_NAME;
    var appVersion = typeof opts.appVersion === 'string' && opts.appVersion
      ? opts.appVersion : DEFAULT_APP_VERSION;
    var workspace = normalizeWorkspace(opts.workspace);
    var projectName = readProjectName(opts.name);
    var dpi = readDpi(opts.dpi);

    var sourceBytes = toBytes(opts.sourceBytes);
    if (sourceBytes && sourceBytes.length > MAX_SOURCE_BYTES) {
      throw new Error('Изображение больше 200 МБ и не может быть встроено в проект');
    }
    if (sourceBytes && !sourceBytes.length) sourceBytes = null;

    var sourceName = typeof opts.sourceName === 'string' && opts.sourceName
      ? safeName(opts.sourceName) : null;
    if (sourceBytes && !sourceName) sourceName = safeName(baseName(imagePath) || 'image.png');

    var thumbnail = toBytes(opts.thumbnailPng);
    if (thumbnail && (!thumbnail.length || thumbnail.length > MAX_THUMBNAIL_BYTES)) thumbnail = null;

    var bytes = sourceBytes || null;
    var sha256 = bytes ? await sha256Hex(bytes) : null;
    var entry = bytes ? 'source/' + sourceName : null;
    var size = bytes ? bytes.length : 0;

    var manifest = {
      format: FORMAT,
      version: VERSION,
      created: created,
      name: projectName,
      image_path: imagePath,
      preview_max: previewMax,
      notes: notes,
      workspace: workspace,
      pipeline: pipeline,
      tint: tint,
      global_mask: globalMask,
      masks: masks,
      mask_bindings: maskBindings,
      source: {
        entry: entry,
        name: sourceName,
        original_path: imagePath,
        bytes: size,
        sha256: sha256,
        dpi: dpi
      },
      thumbnail: thumbnail ? 'previews/thumbnail.png' : null,
      app: { name: appName, version: appVersion }
    };
    if (timeline) manifest.timeline = timeline;
    var colorPolicy = COLOR_POLICIES.indexOf(opts.colorPolicy) >= 0 ? opts.colorPolicy : 'legacy-srgb';
    var colorOpts = opts.color && typeof opts.color === 'object' ? opts.color : null;
    if (colorOpts && COLOR_POLICIES.indexOf(colorOpts.policy) >= 0) colorPolicy = colorOpts.policy;
    if (colorPolicy !== 'legacy-srgb') manifest.color_policy = colorPolicy;
    if (colorOpts) {
      var normSpace = function (s) { return s === 'display-p3' ? 'display-p3' : 'srgb'; };
      var iccSha = colorOpts.iccBytes ? await sha256Hex(colorOpts.iccBytes) : (typeof colorOpts.iccSha256 === 'string' ? colorOpts.iccSha256 : null);
      var colorBlock = {
        source_space: normSpace(colorOpts.sourceSpace),
        working_space: normSpace(colorOpts.workingSpace),
        output_space: normSpace(colorOpts.outputSpace),
        policy: colorPolicy,
        icc_status: typeof colorOpts.iccStatus === 'string' ? colorOpts.iccStatus : 'none',
        icc_description: typeof colorOpts.iccDescription === 'string' ? colorOpts.iccDescription.slice(0, 128) : ''
      };
      if (iccSha) colorBlock.icc_sha256 = iccSha;
      if (
        colorBlock.policy !== 'legacy-srgb' ||
        colorBlock.source_space !== 'srgb' ||
        colorBlock.working_space !== 'srgb' ||
        colorBlock.output_space !== 'srgb' ||
        colorBlock.icc_status !== 'none'
      ) {
        manifest.color = colorBlock;
      }
    }
    var metadata = {
      format: SOURCE_FORMAT,
      version: 1,
      original_path: imagePath,
      name: sourceName,
      bytes: size,
      sha256: sha256,
      dpi: dpi,
      saved: created
    };

    var entries = [{ name: 'manifest.json', data: jsonBytes(manifest) }];
    if (bytes) entries.push({ name: entry, data: bytes, compress: false });
    if (thumbnail) entries.push({ name: 'previews/thumbnail.png', data: thumbnail, compress: false });
    entries.push({ name: 'metadata/source.json', data: jsonBytes(metadata) });

    var archive = await zip.write(entries);
    var blob = null;
    if (typeof Blob === 'function') {
      blob = new Blob([archive], { type: 'application/zip' });
    }
    return { blob: blob, bytes: archive, manifest: manifest, metadata: metadata };
  }

  /* -------------------------------------------------------------------- parse */

  function projectError(message) {
    return new Error(message);
  }

  function readProjectHeader(data) {
    if (!data || typeof data !== 'object') throw projectError('Проект должен быть объектом JSON');
    if (data.format !== FORMAT) throw projectError('Это не проект Dither Studio');
    var version = data.version;
    if (version !== 1 && version !== VERSION) {
      throw projectError('Версия проекта ' + JSON.stringify(version) +
        ' не поддерживается (ожидается 1 или 2)');
    }
    return version;
  }

  function readPipelineBlock(raw, label) {
    var source = raw === undefined || raw === null ? rEmptyPipeline() : raw;
    try {
      return pipelineFromObject(source);
    } catch (error) {
      throw projectError(label + ' проекта: ' + error.message);
    }
  }

  function rEmptyPipeline() {
    return { format: PIPELINE_FORMAT, version: 2, steps: [] };
  }

  function readNotes(data) {
    return typeof data.notes === 'string' ? data.notes : '';
  }

  function readImagePath(data, keyName) {
    var value = data[keyName];
    return typeof value === 'string' && value ? value : null;
  }

  function readCreated(data) {
    return typeof data.created === 'string' ? data.created : '';
  }

  async function parseZip(bytes) {
    var zip = await zipModule().read(bytes);
    var names = zip.names;
    for (var index = 0; index < names.length; index += 1) {
      if (!safeMember(names[index])) {
        throw projectError('Недопустимый путь внутри проекта: ' + JSON.stringify(names[index]));
      }
    }
    if (!zip.has('manifest.json')) throw projectError('В проекте нет manifest.json');
    var manifestInfo = zip.info('manifest.json');
    if (manifestInfo && manifestInfo.size > MAX_MANIFEST_BYTES) {
      throw projectError('manifest.json слишком большой');
    }
    var manifestText = await zip.readText('manifest.json');
    if (manifestText.length > MAX_MANIFEST_BYTES) throw projectError('manifest.json слишком большой');
    var manifest;
    try {
      manifest = JSON.parse(manifestText.replace(/^\uFEFF/, ''));
    } catch (error) {
      throw projectError('Некорректный manifest.json: ' + error.message);
    }
    var version = readProjectHeader(manifest);
    var pipelineResult = readPipelineBlock(manifest.pipeline, 'Ошибка в pipeline');
    var source = manifest.source && typeof manifest.source === 'object' ? manifest.source : {};

    var sourceEntry = typeof source.entry === 'string' && source.entry ? source.entry : null;
    var sourceBytes = null;
    // Повреждённое изображение не должно закрывать доступ к pipeline: проект
    // без картинки открывается, а причина попадает в отчёт.
    var sourceError = null;
    if (sourceEntry) {
      if (!safeMember(sourceEntry)) {
        sourceError = 'недопустимый путь к изображению: ' + sourceEntry;
      } else if (!zip.has(sourceEntry)) {
        sourceError = 'в архиве нет записи изображения ' + sourceEntry;
      } else {
        var sourceInfo = zip.info(sourceEntry);
        if (sourceInfo && sourceInfo.size > MAX_SOURCE_BYTES) {
          sourceError = 'встроенное изображение больше предела';
        } else {
          try {
            sourceBytes = await zip.get(sourceEntry);
            if (!sourceBytes || sourceBytes.length > MAX_SOURCE_BYTES) {
              sourceError = 'встроенное изображение больше предела';
              sourceBytes = null;
            } else if (!sourceBytes.length) {
              sourceBytes = null;
            }
          } catch (error) {
            sourceBytes = null;
            sourceError = error.message;
          }
          // Манифест хранит SHA-256 изображения: несовпадение — это порча,
          // даже если ZIP-запись формально читается.
          if (sourceBytes) {
            var expectedHash = typeof source.sha256 === 'string' ? source.sha256.toLowerCase() : '';
            if (/^[0-9a-f]{64}$/.test(expectedHash)) {
              try {
                var actualHash = await sha256Hex(sourceBytes);
                if (actualHash !== expectedHash) {
                  sourceBytes = null;
                  sourceError = 'контрольная сумма изображения не совпадает с манифестом';
                }
              } catch (hashError) {
                /* без crypto.subtle проверку пропускаем, файл читается как есть */
              }
            }
          }
        }
      }
    }

    var thumbnailPng = null;
    var thumbnail = manifest.thumbnail;
    if (typeof thumbnail === 'string' && thumbnail && safeMember(thumbnail) && zip.has(thumbnail)) {
      var thumbnailInfo = zip.info(thumbnail);
      if (!thumbnailInfo || thumbnailInfo.size <= MAX_THUMBNAIL_BYTES) {
        try {
          thumbnailPng = await zip.get(thumbnail);
        } catch (error) {
          thumbnailPng = null;
        }
      }
    }

    var metadata = null;
    if (zip.has('metadata/source.json')) {
      var metadataInfo = zip.info('metadata/source.json');
      if (!metadataInfo || metadataInfo.size <= MAX_METADATA_BYTES) {
        try {
          metadata = JSON.parse((await zip.readText('metadata/source.json')).replace(/^\uFEFF/, ''));
        } catch (error) {
          metadata = null;
        }
      }
    }

    var sourceName = null;
    if (typeof source.name === 'string' && source.name) sourceName = safeName(source.name);
    else if (sourceEntry) sourceName = safeName(baseName(sourceEntry));

    var imagePath = readImagePath(manifest, 'image_path');
    if (!imagePath) imagePath = readImagePath(source, 'original_path');

    return {
      pipeline: pipelineResult.steps,
      pipelineObject: { format: PIPELINE_FORMAT, version: 2, steps: pipelineResult.steps },
      steps: pipelineResult.steps,
      skipped: pipelineResult.skipped,
      pipelineFormatVersion: pipelineResult.formatVersion,
      formatVersion: version,
      name: readProjectName(manifest.name),
      workspace: normalizeWorkspace(manifest.workspace),
      sourceDpi: readDpi(source.dpi) || readDpi(metadata && metadata.dpi),
      tint: normalizeTint(manifest.tint),
      globalMask: normalizeGlobalMask(manifest.global_mask),
      masks: normalizeMasks(manifest.masks),
      maskBindings: normalizeMaskBindings(manifest.mask_bindings),
      timeline: normalizeTimeline(manifest.timeline),
      colorPolicy: (function () {
        if (manifest.color && COLOR_POLICIES.indexOf(manifest.color.policy) >= 0) return manifest.color.policy;
        return COLOR_POLICIES.indexOf(manifest.color_policy) >= 0 ? manifest.color_policy : 'legacy-srgb';
      })(),
      color: (function () {
        var c = manifest.color && typeof manifest.color === 'object' ? manifest.color : {};
        var pol = COLOR_POLICIES.indexOf(c.policy) >= 0
          ? c.policy
          : (COLOR_POLICIES.indexOf(manifest.color_policy) >= 0 ? manifest.color_policy : 'legacy-srgb');
        var normSpace = function (s) { return s === 'display-p3' ? 'display-p3' : 'srgb'; };
        return {
          sourceSpace: normSpace(c.source_space),
          workingSpace: normSpace(c.working_space),
          outputSpace: normSpace(c.output_space),
          policy: pol,
          iccStatus: typeof c.icc_status === 'string' ? c.icc_status : 'none',
          iccDescription: typeof c.icc_description === 'string' ? c.icc_description : '',
          iccSha256: typeof c.icc_sha256 === 'string' ? c.icc_sha256 : null
        };
      })(),
      sourceBytes: sourceBytes,
      sourceError: sourceError,
      sourceName: sourceName,
      thumbnailPng: thumbnailPng,
      created: readCreated(manifest),
      imagePath: imagePath,
      notes: readNotes(manifest),
      previewMax: normalizePreviewMax(manifest.preview_max),
      legacy: false,
      metadata: metadata
    };
  }

  function parseJsonText(text) {
    var data;
    try {
      data = JSON.parse(String(text).replace(/^\uFEFF/, ''));
    } catch (error) {
      throw projectError('Некорректный JSON проекта: ' + error.message);
    }
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      throw projectError('Проект должен быть объектом JSON');
    }

    if (data.format === FORMAT) {
      var version = readProjectHeader(data);
      var pipelineResult = readPipelineBlock(data.pipeline, 'Ошибка в pipeline');
      var sourceName = typeof data.source === 'object' && data.source && typeof data.source.name === 'string'
        ? data.source.name : null;
      return {
        pipeline: pipelineResult.steps,
        pipelineObject: { format: PIPELINE_FORMAT, version: 2, steps: pipelineResult.steps },
        steps: pipelineResult.steps,
        skipped: pipelineResult.skipped,
        pipelineFormatVersion: pipelineResult.formatVersion,
        formatVersion: version,
        name: readProjectName(data.name),
        workspace: normalizeWorkspace(data.workspace),
        sourceDpi: readDpi(data.source && data.source.dpi),
        tint: normalizeTint(data.tint),
        globalMask: normalizeGlobalMask(data.global_mask),
        masks: normalizeMasks(data.masks),
        maskBindings: normalizeMaskBindings(data.mask_bindings),
        sourceBytes: null,
        sourceName: sourceName ? safeName(sourceName) : null,
        thumbnailPng: null,
        created: readCreated(data),
        imagePath: readImagePath(data, 'image_path'),
        notes: readNotes(data),
        previewMax: normalizePreviewMax(data.preview_max),
        legacy: true,
        metadata: null
      };
    }

    if (data.app === 'dither-studio-web' || Array.isArray(data.pipeline)) {
      var legacyResult = readPipelineBlock(data.pipeline, 'Ошибка в pipeline');
      var image = typeof data.image === 'string' && data.image ? data.image : null;
      return {
        pipeline: legacyResult.steps,
        pipelineObject: { format: PIPELINE_FORMAT, version: 2, steps: legacyResult.steps },
        steps: legacyResult.steps,
        skipped: legacyResult.skipped,
        pipelineFormatVersion: legacyResult.formatVersion,
        formatVersion: 1,
        name: readProjectName(data.name),
        workspace: normalizeWorkspace(data.workspace),
        sourceDpi: readDpi(data.dpi),
        tint: normalizeTint(data.tint),
        globalMask: normalizeGlobalMask(data.global_mask || data.globalMask),
        masks: normalizeMasks(data.masks),
        maskBindings: normalizeMaskBindings(data.mask_bindings),
        sourceBytes: null,
        sourceName: image ? safeName(image) : null,
        thumbnailPng: null,
        created: readCreated(data),
        imagePath: null,
        notes: '',
        previewMax: DEFAULT_PREVIEW_MAX,
        legacy: true,
        metadata: null
      };
    }

    throw projectError('Это не проект Dither Studio');
  }

  async function parse(input) {
    if (input == null) throw projectError('Пустой файл проекта');
    if (typeof input === 'string') return parseJsonText(input);
    if (input && !ArrayBuffer.isView(input) && typeof input.byteLength !== 'number' &&
        typeof input.arrayBuffer === 'function') {
      return parse(await input.arrayBuffer());
    }
    var bytes = toBytes(input);
    if (!bytes || !bytes.length) throw projectError('Пустой файл проекта');
    if (isZipSignature(bytes)) return parseZip(bytes);
    return parseJsonText(decodeText(bytes));
  }

  root.DSPROJECT = {
    FORMAT: FORMAT,
    VERSION: VERSION,
    PIPELINE_FORMAT: PIPELINE_FORMAT,
    BLENDS: BLENDS,
    TINT_MODES: TINT_MODES,
    DEFAULT_PREVIEW_MAX: DEFAULT_PREVIEW_MAX,
    MAX_SOURCE_BYTES: MAX_SOURCE_BYTES,
    MAX_THUMBNAIL_BYTES: MAX_THUMBNAIL_BYTES,
    MAX_MANIFEST_BYTES: MAX_MANIFEST_BYTES,
    safeName: safeName,
    safeMember: safeMember,
    maskToObject: maskToObject,
    normalizeMasks: normalizeMasks,
    normalizeMaskBindings: normalizeMaskBindings,
    normalizeTint: normalizeTint,
    normalizeGlobalMask: normalizeGlobalMask,
    pipelineToObject: pipelineToObject,
    pipelineFromObject: pipelineFromObject,
    build: build,
    parse: parse,
    sha256Hex: sha256Hex
  };
})(typeof self !== 'undefined' ? self : (typeof globalThis !== 'undefined' ? globalThis : this));
