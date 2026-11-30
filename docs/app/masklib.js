/* Dither Studio Web — библиотека масок.
 *
 * Маска — это геометрия (rect / ellipse / poly + растушёвка + инверсия).
 * Раньше она жила прямо в шаге (`step.mask`), поэтому у шага могла быть только
 * одна маска. Теперь маски хранятся списком (`state.masks`), а шаг ссылается на
 * них по `maskId`. Здесь только чистые функции: их проверяет node, а браузер
 * зовёт их же.
 */
(function (root) {
  'use strict';

  const GEOMETRY_KEYS = ['shape', 'x', 'y', 'w', 'h', 'feather', 'invert', 'points'];

  function MaskError(message) {
    const error = new Error(message);
    error.name = 'MaskError';
    return error;
  }

  /* Копия геометрии без служебных полей (id, name). */
  function geometryOf(mask) {
    const source = mask || {};
    const geometry = {};
    for (const key of GEOMETRY_KEYS) {
      if (source[key] !== undefined) geometry[key] = source[key];
    }
    if (Array.isArray(geometry.points)) geometry.points = geometry.points.map((point) => Object.assign({}, point));
    return geometry;
  }

  function isMask(mask) {
    return Boolean(mask) && typeof mask === 'object' && (mask.shape === 'rect' || mask.shape === 'ellipse' || mask.shape === 'poly');
  }

  function nextId(masks) {
    let max = 0;
    for (const mask of masks || []) max = Math.max(max, Number(mask && mask.id) || 0);
    return max + 1;
  }

  /* Имя вида «Маска 3», не повторяющее уже занятые. */
  function uniqueName(masks, base) {
    const prefix = base || 'Маска';
    const taken = new Set((masks || []).map((mask) => String(mask && mask.name)));
    let index = (masks || []).length + 1;
    while (taken.has(`${prefix} ${index}`)) index += 1;
    return `${prefix} ${index}`;
  }

  function createMask(masks, geometry, name) {
    const list = masks || [];
    return {
      id: nextId(list),
      name: name || uniqueName(list),
      ...geometryOf(geometry || { shape: 'rect', x: 0.15, y: 0.15, w: 0.7, h: 0.7, feather: 0.1, invert: false })
    };
  }

  function findMask(masks, id) {
    if (id == null) return null;
    return (masks || []).find((mask) => mask.id === Number(id)) || null;
  }

  /* Привязать маску к шагу: шаг получает maskId и копию геометрии. */
  function assignToStep(step, mask) {
    if (!step) throw MaskError('assignToStep: нужен шаг');
    if (!mask) {
      step.maskId = null;
      step.mask = null;
      return step;
    }
    step.maskId = mask.id;
    step.mask = geometryOf(mask);
    return step;
  }

  /* Шаги, которые используют маску. */
  function stepsUsing(pipeline, id) {
    return (pipeline || []).filter((step) => step && step.maskId === Number(id));
  }

  /* Удалить маску из библиотеки: шаги, которые её использовали, теряют маску. */
  function removeMask(masks, pipeline, id) {
    const list = (masks || []).filter((mask) => mask.id !== Number(id));
    for (const step of stepsUsing(pipeline, id)) {
      step.maskId = null;
      step.mask = null;
    }
    return list;
  }

  /* Переслать правку геометрии из шага в библиотеку и в другие шаги с той же
   * маской. Возвращает число обновлённых шагов (без автора). */
  function syncFromStep(masks, pipeline, author) {
    if (!author || !author.maskId || !isMask(author.mask)) return 0;
    const entry = findMask(masks, author.maskId);
    if (!entry) {
      author.maskId = null;
      return 0;
    }
    Object.assign(entry, geometryOf(author.mask), { id: entry.id, name: entry.name });
    let updated = 0;
    for (const step of pipeline || []) {
      if (!step || step === author || step.maskId !== entry.id) continue;
      step.mask = geometryOf(entry);
      updated += 1;
    }
    return updated;
  }

  /* Миграция старых проектов: `step.mask` без `maskId` → запись в библиотеке.
   * Возвращает { masks, assigned } без изменения входных объектов. */
  function migrate(pipeline, masks) {
    const library = (masks || []).map((mask) => Object.assign({}, mask));
    let assigned = 0;
    for (const step of pipeline || []) {
      if (!step || !isMask(step.mask) || step.maskId) continue;
      const same = library.find((mask) => sameGeometry(mask, step.mask));
      const mask = same || createMask(library, step.mask);
      if (!same) library.push(mask);
      step.maskId = mask.id;
      assigned += 1;
    }
    return { masks: library, assigned };
  }

  function sameGeometry(left, right) {
    const a = geometryOf(left);
    const b = geometryOf(right);
    const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
    for (const key of keys) {
      if (JSON.stringify(a[key]) !== JSON.stringify(b[key])) return false;
    }
    return true;
  }

  /* Маска для отрисовки: библиотечная запись, если шаг на неё ссылается. */
  function resolve(step, masks) {
    if (!step) return null;
    const entry = findMask(masks, step.maskId);
    if (entry) return entry;
    return isMask(step.mask) ? step.mask : null;
  }

  root.DSA_MASKS = {
    geometryOf,
    isMask,
    nextId,
    uniqueName,
    createMask,
    findMask,
    assignToStep,
    stepsUsing,
    removeMask,
    syncFromStep,
    migrate,
    sameGeometry,
    resolve,
    GEOMETRY_KEYS,
    MaskError
  };
})(typeof self !== 'undefined' ? self : this);
