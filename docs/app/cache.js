/* Dither Studio Web — кэш промежуточных результатов pipeline.
 *
 * Пользователь чаще всего крутит последний параметр последнего шага. Тогда
 * шаги 1…k−1 уже посчитаны и их результат не изменился: незачем пересчитывать
 * весь конвейер. Кэш хранит кадры по «ключу префикса» (источник + шаги до i
 * включительно + масштаб + глобальная маска) и отдаёт самый длинный подходящий
 * префикс.
 *
 * Память ограничена дважды: размером одного кадра (maxPixels) и суммой кадров
 * (maxTotalPixels). Вытеснение — LRU по последнему обращению, а не порядок
 * вставки: при правке последнего шага один и тот же префикс переиспользуется
 * десятки раз и не должен вылетать из кэша первым.
 *
 * Модуль без DOM: используется и в worker.js, и в тестах.
 */
(function (root) {
  'use strict';

  const DEFAULT_ENTRIES = 12;
  const DEFAULT_MAX_PIXELS = 12 * 1000 * 1000;
  const DEFAULT_MAX_TOTAL_PIXELS = 32 * 1000 * 1000;

  function fnv1a(text) {
    let hash = 0x811c9dc5;
    for (let index = 0; index < text.length; index += 1) {
      hash ^= text.charCodeAt(index);
      hash = Math.imul(hash, 0x01000193) >>> 0;
    }
    return hash.toString(36);
  }

  /* Устойчивая сериализация: порядок ключей не влияет на результат. */
  function stableStringify(value) {
    if (value === null || typeof value !== 'object') return JSON.stringify(value);
    if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
    const keys = Object.keys(value).sort();
    return `{${keys.map((key) => `${JSON.stringify(key)}:${stableStringify(value[key])}`).join(',')}}`;
  }

  function maskSignature(mask) {
    if (!mask) return 'ng';
    return `gm${fnv1a(stableStringify(mask))}`;
  }

  /* Устойчивое описание шага: порядок ключей не влияет на результат. */
  function stepSignature(step) {
    if (!step) return 'x';
    if (step.kind === 'group' || (Array.isArray(step.children) && !step.effect)) {
      const childrenSig = Array.isArray(step.children) ? step.children.map(stepSignature).join('>') : '';
      return [
        'group',
        step.enabled === false ? 'off' : 'on',
        step.opacity == null ? 1 : step.opacity,
        step.blend || 'normal',
        step.mask ? fnv1a(stableStringify(step.mask)) : 'nm',
        fnv1a(childrenSig)
      ].join('|');
    }
    const params = step.params && typeof step.params === 'object' ? step.params : {};
    const sorted = Object.keys(params).sort().map((key) => `${key}=${JSON.stringify(params[key])}`);
    return [
      step.effect || '',
      step.enabled === false ? 'off' : 'on',
      step.opacity == null ? 1 : step.opacity,
      step.blend || 'normal',
      step.mask ? fnv1a(stableStringify(step.mask)) : 'nm',
      sorted.join(',')
    ].join('|');
  }

  /* Ключи всех префиксов: keys[i] — состояние после выполнения шага i. */
  function prefixKeys(sourceId, steps, options) {
    const opts = options || {};
    const base = `${sourceId}|${opts.scale || 1}|${maskSignature(opts.globalMask)}`;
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
    const maxTotalPixels = Math.max(
      1,
      opts.maxTotalPixels == null ? DEFAULT_MAX_TOTAL_PIXELS : opts.maxTotalPixels
    );
    const entries = new Map();
    let totalPixels = 0;
    let clock = 0;
    let hits = 0;
    let misses = 0;
    let stored = 0;
    let skipped = 0;
    let evicted = 0;

    function pixelCount(image) {
      return image && image.width && image.height ? image.width * image.height : Infinity;
    }

    function drop(key) {
      const record = entries.get(key);
      if (!record) return;
      entries.delete(key);
      totalPixels -= record.pixels;
    }

    function trim() {
      while (entries.size > limitEntries || totalPixels > maxTotalPixels) {
        let oldestKey = null;
        let oldest = Infinity;
        for (const [key, record] of entries) {
          if (record.touched < oldest) {
            oldest = record.touched;
            oldestKey = key;
          }
        }
        if (oldestKey == null) break;
        drop(oldestKey);
        evicted += 1;
      }
    }

    return {
      /* Сколько шагов можно не считать: индекс, с которого нужно продолжить. */
      plan(keys) {
        for (let index = keys.length - 1; index >= 0; index -= 1) {
          const record = entries.get(keys[index]);
          if (record) {
            hits += 1;
            record.touched = ++clock;
            return { startIndex: index + 1, image: record.image, cached: true };
          }
        }
        misses += 1;
        return { startIndex: 0, image: null, cached: false };
      },
      /* Сохраняет кадр после шага index (0-based). */
      store(keys, index, image) {
        if (!keys[index] || !image) return false;
        const pixels = pixelCount(image);
        if (pixels > maxPixels || pixels > maxTotalPixels) {
          skipped += 1;
          return false;
        }
        drop(keys[index]);
        entries.set(keys[index], { image, pixels, touched: ++clock });
        totalPixels += pixels;
        stored += 1;
        trim();
        return true;
      },
      clear() {
        entries.clear();
        totalPixels = 0;
        hits = 0;
        misses = 0;
        stored = 0;
        skipped = 0;
        evicted = 0;
      },
      stats() {
        return {
          size: entries.size,
          hits,
          misses,
          stored,
          skipped,
          evicted,
          limit: limitEntries,
          limitPixels: maxTotalPixels,
          bytes: totalPixels * 4
        };
      }
    };
  }

  root.DSA_CACHE = {
    DEFAULT_ENTRIES,
    DEFAULT_MAX_PIXELS,
    DEFAULT_MAX_TOTAL_PIXELS,
    stepSignature,
    stableStringify,
    maskSignature,
    prefixKeys,
    createPipelineCache
  };
})(typeof self !== 'undefined' ? self : this);

