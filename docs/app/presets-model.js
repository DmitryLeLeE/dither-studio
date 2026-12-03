/* Dither Studio Web — единая модель пресетов.
 *
 * До этой модели в приложении жили две несовместимые записи в одном ключе
 * `presets.custom`: список пресетов писал `{label, steps: [[effect, params]]}`,
 * а диалог сохранения — `{label, raw: [{effect, params, …}]}`. Вторая запись
 * ломала отрисовку списка (`preset.steps.length` у undefined), а первая теряла
 * слои, маски и глобальную маску. Здесь один канон — `raw` — и миграция старых
 * записей без потери данных.
 *
 * Модуль без DOM: проверяется в node.
 */
(function (root) {
  'use strict';

  const CATEGORY_CUSTOM = 'Мои пресеты';
  const MAX_PRESETS = 200;
  const MAX_LABEL = 60;
  const BLEND_KEYS = ['normal', 'multiply', 'screen', 'overlay', 'soft_light', 'difference'];

  function isPlainObject(value) {
    return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
  }

  function clone(value) {
    if (value == null) return value;
    if (typeof structuredClone === 'function') {
      try {
        return structuredClone(value);
      } catch (error) {
        /* несериализуемое значение — уходим в JSON */
      }
    }
    try {
      return JSON.parse(JSON.stringify(value));
    } catch (error) {
      return Object.assign({}, value);
    }
  }

  function cleanText(value, limit) {
    return String(value == null ? '' : value).replace(/\s+/g, ' ').trim().slice(0, limit || MAX_LABEL);
  }

  function clampOpacity(value) {
    const number = Number(value);
    if (!Number.isFinite(number)) return 1;
    return Math.max(0, Math.min(1, number));
  }

  /* Один шаг: принимает и `[effect, params]`, и объект из serializePipeline. */
  function normalizeStep(entry) {
    if (Array.isArray(entry)) {
      const effect = cleanText(entry[0], 80);
      if (!effect) return null;
      return {
        effect,
        params: isPlainObject(entry[1]) ? clone(entry[1]) : {},
        enabled: true,
        opacity: 1,
        blend: 'normal',
        mask: null
      };
    }
    if (!isPlainObject(entry)) return null;
    const effect = cleanText(entry.effect, 80);
    if (!effect) return null;
    return {
      effect,
      params: isPlainObject(entry.params) ? clone(entry.params) : {},
      enabled: entry.enabled !== false,
      opacity: clampOpacity(entry.opacity),
      blend: BLEND_KEYS.indexOf(entry.blend) >= 0 ? entry.blend : 'normal',
      mask: isPlainObject(entry.mask) ? clone(entry.mask) : null
    };
  }

  function rawSteps(preset) {
    if (!isPlainObject(preset)) return [];
    const source = Array.isArray(preset.raw) && preset.raw.length
      ? preset.raw
      : (Array.isArray(preset.steps) ? preset.steps : []);
    return source.map(normalizeStep).filter(Boolean);
  }

  /* Канонический пресет. `steps` остаётся производным полем: списки и галерея
   * читают его, но источник истины — `raw`. */
  function normalizePreset(preset, options) {
    if (!isPlainObject(preset)) return null;
    const label = cleanText(preset.label);
    if (!label) return null;
    const raw = rawSteps(preset);
    if (!raw.length) return null;
    const custom = Boolean((options && options.custom) || preset.custom);
    const category = cleanText(preset.category) || (custom ? CATEGORY_CUSTOM : '');
    const global = preset.global_mask !== undefined ? preset.global_mask : preset.globalMask;
    return {
      label,
      category,
      custom,
      raw,
      steps: raw.map((step) => [step.effect, step.params]),
      global_mask: isPlainObject(global) ? clone(global) : null,
      favorite: Boolean(preset.favorite),
      created: typeof preset.created === 'string' ? preset.created : null
    };
  }

  /* Миграция карты из localStorage. Старая запись без `raw` не теряется:
   * эффект и параметры переезжают в канон, а `migrated` говорит, что запись
   * стоит перезаписать. */
  function normalizeMap(map, options) {
    const presets = {};
    const migrated = [];
    const dropped = [];
    let count = 0;
    Object.entries(isPlainObject(map) ? map : {}).forEach(([key, value]) => {
      if (count >= (options && options.max) || count >= MAX_PRESETS) {
        dropped.push(key);
        return;
      }
      const preset = normalizePreset(value, { custom: true });
      if (!preset) {
        dropped.push(key);
        return;
      }
      if (!isPlainObject(value) || (!Array.isArray(value.raw) && Array.isArray(value.steps))) migrated.push(key);
      presets[key] = preset;
      count += 1;
    });
    return { presets, migrated, dropped };
  }

  /* Обратная запись в localStorage — только канонические поля. */
  function toStored(preset) {
    const clean = normalizePreset(preset, { custom: true });
    if (!clean) return null;
    return {
      label: clean.label,
      category: clean.category,
      custom: true,
      raw: clean.raw,
      global_mask: clean.global_mask,
      created: clean.created || new Date().toISOString().slice(0, 19)
    };
  }

  function categories(presets) {
    const seen = [];
    Object.values(presets || {}).forEach((preset) => {
      if (!preset || !preset.category) return;
      if (seen.indexOf(preset.category) < 0) seen.push(preset.category);
    });
    const customIndex = seen.indexOf(CATEGORY_CUSTOM);
    if (customIndex > 0) {
      seen.splice(customIndex, 1);
      seen.unshift(CATEGORY_CUSTOM);
    }
    return seen;
  }

  function matchesQuery(preset, query) {
    if (!query) return true;
    const haystack = [
      preset.label,
      preset.category,
      preset.raw.map((step) => step.effect).join(' '),
      preset.raw.map((step) => step.effect.split('.').pop()).join(' ')
    ].join(' ').toLowerCase();
    return query.split(/\s+/).every((word) => haystack.indexOf(word) >= 0);
  }

  /* Список для интерфейса. `favorites` — Set ключей (или массив). */
  function filterPresets(presets, options) {
    const opts = options || {};
    const query = cleanText(opts.query, 120).toLowerCase();
    const category = opts.category && opts.category !== 'all' ? opts.category : null;
    const favorites = opts.favorites && typeof opts.favorites.has === 'function'
      ? opts.favorites : new Set(opts.favorites || []);
    const onlyFavorites = Boolean(opts.favoritesOnly);
    return Object.entries(isPlainObject(presets) ? presets : {})
      .filter(([key, preset]) => {
        if (!preset || !preset.label || !Array.isArray(preset.raw) || !preset.raw.length) return false;
        if (category && preset.category !== category) return false;
        if (onlyFavorites && !favorites.has(key)) return false;
        if (!matchesQuery(preset, query)) return false;
        return true;
      })
      .slice(0, opts.max || MAX_PRESETS)
      .map(([key, preset]) => ({
        key,
        label: preset.label,
        category: preset.category || '',
        steps: preset.raw.length,
        custom: Boolean(preset.custom),
        favorite: favorites.has(key)
      }));
  }

  /* Подпись конфигурации для подсветки активного пресета. Нормализатор
   * параметров передаёт приложение (движок знает значения по умолчанию). */
  function signature(preset, normalizeParams) {
    const clean = normalizePreset(preset, { custom: true });
    if (!clean) return '';
    const normalize = typeof normalizeParams === 'function' ? normalizeParams : (effect, params) => params;
    return JSON.stringify(clean.raw.map((step) => [
      step.effect,
      normalize(step.effect, step.params),
      step.enabled !== false,
      // Значения по умолчанию приводим к тому же виду, что отдаёт
      // serializePipeline(): иначе применённый пресет не считается активным,
      // потому что в записи нет opacity/blend, а в pipeline есть 1/normal.
      step.opacity == null ? 1 : step.opacity,
      step.blend || 'normal',
      step.mask || null
    ]));
  }

  /* Стабильный id для новой записи: время + случайный хвост, чтобы две
   * палитры/пресета, созданные в одну миллисекунду, не совпали. */
  function makeId(seed) {
    const base = String(seed || 'preset').toLowerCase().replace(/[^a-zа-я0-9]+/gi, '-').replace(/^-+|-+$/g, '');
    return `${base || 'preset'}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  }

  root.DSA_PRESETS_MODEL = {
    CATEGORY_CUSTOM,
    MAX_PRESETS,
    MAX_LABEL,
    BLEND_KEYS,
    normalizeStep,
    normalizePreset,
    normalizeMap,
    toStored,
    categories,
    filterPresets,
    signature,
    makeId,
    clone
  };
})(typeof self !== 'undefined' ? self : this);
