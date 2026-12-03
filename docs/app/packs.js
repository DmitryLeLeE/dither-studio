/* Dither Studio Web — паки пресетов: экспорт и импорт списком.
 *
 * Пак — обычный JSON с явной маркой и версией, чтобы импорт не принимал
 * случайный файл. Импорт валидирует каждую запись и не роняет уже
 * существующие пресеты: конфликт по имени получает суффикс «(2)».
 *
 * Модуль без DOM: проверяется в node.
 */
(function (root) {
  'use strict';

  const PACK_FORMAT = 'dither-studio-presets';
  const PACK_VERSION = 1;
  const MAX_PRESETS = 200;
  const MAX_LABEL = 60;

  function PackError(message) {
    const error = new Error(message);
    error.name = 'PackError';
    return error;
  }

  const cleanLabel = (value) => String(value == null ? '' : value).replace(/\s+/g, ' ').trim().slice(0, MAX_LABEL);

  function cleanStep(step, knownEffects) {
    if (!step || typeof step !== 'object') return null;
    const effect = String(step.effect || '');
    if (!effect) return null;
    if (Array.isArray(knownEffects) && knownEffects.length && knownEffects.indexOf(effect) < 0) return null;
    const params = step.params && typeof step.params === 'object' ? step.params : {};
    return Object.assign({}, step, { effect, params });
  }

  function cleanPreset(preset, knownEffects) {
    if (!preset || typeof preset !== 'object') return null;
    const label = cleanLabel(preset.label);
    if (!label) return null;
    const raw = Array.isArray(preset.raw) ? preset.raw.map((step) => cleanStep(step, knownEffects)).filter(Boolean) : [];
    if (!raw.length) return null;
    return {
      label,
      category: cleanLabel(preset.category),
      raw,
      global_mask: preset.global_mask || preset.globalMask || null
    };
  }

  /* Собирает пак из карты своих пресетов (как она лежит в localStorage). */
  function buildPack(presets, options) {
    const source = presets && typeof presets === 'object' ? presets : {};
    const items = {};
    let count = 0;
    for (const [id, preset] of Object.entries(source)) {
      const clean = cleanPreset(preset);
      if (!clean) continue;
      items[id] = clean;
      count += 1;
      if (count >= MAX_PRESETS) break;
    }
    if (!count) throw PackError('Нет своих пресетов: сохранять нечего');
    return {
      format: PACK_FORMAT,
      version: PACK_VERSION,
      created: (options && options.created) || new Date().toISOString().slice(0, 19),
      presets: items
    };
  }

  function packToText(presets, options) {
    return JSON.stringify(buildPack(presets, options), null, 1) + '\n';
  }

  /* Разбирает пак. Возвращает { presets: {id: {label, raw}}, skipped }. */
  function parsePack(text, options) {
    const opts = options || {};
    if (String(text || '').length > (opts.maxBytes || 2 * 1024 * 1024)) {
      throw PackError('Файл слишком большой для пака пресетов (предел 2 МБ)');
    }
    let data;
    try {
      data = JSON.parse(String(text || ''));
    } catch (error) {
      throw PackError('Это не JSON-пак пресетов');
    }
    if (!data || data.format !== PACK_FORMAT) {
      throw PackError('Файл не является паком Dither Studio (нет метки формата)');
    }
    if (Number(data.version) > PACK_VERSION) {
      throw PackError(`Пак новее этой версии приложения: ${data.version} > ${PACK_VERSION}`);
    }
    const source = data.presets && typeof data.presets === 'object' ? data.presets : {};
    const presets = {};
    let skipped = 0;
    let count = 0;
    for (const [id, preset] of Object.entries(source)) {
      const clean = cleanPreset(preset, opts.effects);
      if (!clean || count >= MAX_PRESETS) {
        skipped += 1;
        continue;
      }
      presets[String(id)] = clean;
      count += 1;
    }
    if (!count) throw PackError('В паке нет ни одного корректного пресета');
    return { presets, skipped };
  }

  /* Сливает пак в существующие пресеты: id не пересекаются, имена не дублируются. */
  function mergePacks(existing, incoming, options) {
    const base = Object.assign({}, existing || {});
    const taken = new Set(Object.values(base).map((preset) => String(preset.label || '').toLowerCase()));
    const usedIds = new Set(Object.keys(base));
    const stamp = (options && options.stamp) || Date.now().toString(36);
    let added = 0;
    let renamed = 0;
    for (const [id, preset] of Object.entries(incoming || {})) {
      let label = cleanLabel(preset.label) || 'Пресет';
      let suffix = 2;
      while (taken.has(label.toLowerCase())) {
        label = `${cleanLabel(preset.label).slice(0, MAX_LABEL - 4)} (${suffix})`;
        suffix += 1;
        renamed += 1;
      }
      let newId = id;
      if (usedIds.has(newId)) newId = `p${stamp}${added}`;
      while (usedIds.has(newId)) newId = `${newId}x`;
      usedIds.add(newId);
      taken.add(label.toLowerCase());
      base[newId] = { label, category: preset.category || '', raw: preset.raw, global_mask: preset.global_mask || null };
      added += 1;
    }
    return { presets: base, added, renamed };
  }

  function describePack(pack) {
    const count = Object.keys(pack.presets || {}).length;
    const names = count === 1 ? 'пресет' : 'пресетов';
    return `${count} ${names}`;
  }

  root.DSA_PACKS = {
    PACK_FORMAT,
    PACK_VERSION,
    MAX_PRESETS,
    PackError,
    buildPack,
    packToText,
    parsePack,
    mergePacks,
    describePack
  };
})(typeof self !== 'undefined' ? self : this);
