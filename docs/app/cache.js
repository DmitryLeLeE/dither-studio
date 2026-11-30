/* Dither Studio Web — кэш промежуточных результатов pipeline.
 *
 * Пользователь чаще всего крутит последний параметр последнего шага. Тогда
 * шаги 1…k−1 уже посчитаны и их результат не изменился: незачем пересчитывать
 * весь конвейер. Кэш хранит кадры по «ключу префикса» (источник + шаги до i
 * включительно + масштаб + маска) и отдаёт самый длинный подходящий префикс.
 *
 * Модуль без DOM: используется и в worker.js, и в тестах.
 */
(function (root) {
  'use strict';

  const DEFAULT_ENTRIES = 12;
  const DEFAULT_MAX_PIXELS = 12 * 1000 * 1000;

  function fnv1a(text) {
    let hash = 0x811c9dc5;
    for (let index = 0; index < text.length; index += 1) {
      hash ^= text.charCodeAt(index);
      hash = Math.imul(hash, 0x01000193) >>> 0;
    }
    return hash.toString(36);
  }

  /* Устойчивое описание шага: порядок ключей не влияет на результат. */
  function stepSignature(step) {
    if (!step) return 'x';
    const params = step.params && typeof step.params === 'object' ? step.params : {};
    const sorted = Object.keys(params).sort().map((key) => `${key}=${JSON.stringify(params[key])}`);
    return [
      step.effect || '',
      step.enabled === false ? 'off' : 'on',
      step.opacity == null ? 1 : step.opacity,
      step.blend || 'normal',
      step.mask ? fnv1a(JSON.stringify(step.mask)) : 'nm',
      sorted.join(',')
    ].join('|');
  }

  /* Ключи всех префиксов: keys[i] — состояние после выполнения шага i. */
  function prefixKeys(sourceId, steps, options) {
    const opts = options || {};
    const base = `${sourceId}|${opts.scale || 1}|${opts.globalMask ? 'gm' : 'ng'}`;
    const keys = [];
    let chain = fnv1a(base);
    for (let index = 0; index < (steps || []).length; index += 1) {
      chain = fnv1a(`${chain};${stepSignature(steps[index])}`);
      keys.push(chain);
    }
    return keys;
  }

  function createPipelineCache(options) {
    const opts = options || {};
    const limitEntries = Math.max(1, opts.entries || DEFAULT_ENTRIES);
    const maxPixels = Math.max(0, opts.maxPixels == null ? DEFAULT_MAX_PIXELS : opts.maxPixels);
    const entries = new Map();
    let hits = 0;
    let misses = 0;
    let stored = 0;
    let skipped = 0;

    function pixelCount(image) {
      return image && image.width && image.height ? image.width * image.height : Infinity;
    }

    return {
      /* Сколько шагов можно не считать: индекс, с которого нужно продолжить. */
      plan(keys) {
        for (let index = keys.length - 1; index >= 0; index -= 1) {
          if (entries.has(keys[index])) {
            hits += 1;
            return { startIndex: index + 1, image: entries.get(keys[index]).image, cached: true };
          }
        }
        misses += 1;
        return { startIndex: 0, image: null, cached: false };
      },
      /* Сохраняет кадр после шага index (0-based). */
      store(keys, index, image) {
        if (!keys[index] || !image) return false;
        if (pixelCount(image) > maxPixels) {
          skipped += 1;
          return false;
        }
        entries.set(keys[index], { image, touched: Date.now() });
        stored += 1;
        while (entries.size > limitEntries) {
          const oldest = entries.keys().next().value;
          entries.delete(oldest);
        }
        return true;
      },
      clear() {
        entries.clear();
        hits = 0;
        misses = 0;
        stored = 0;
        skipped = 0;
      },
      stats() {
        return { size: entries.size, hits, misses, stored, skipped, limit: limitEntries };
      }
    };
  }

  root.DSA_CACHE = {
    DEFAULT_ENTRIES,
    DEFAULT_MAX_PIXELS,
    stepSignature,
    prefixKeys,
    createPipelineCache
  };
})(typeof self !== 'undefined' ? self : this);
