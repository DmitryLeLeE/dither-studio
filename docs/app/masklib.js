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

  /* 2.5: к геометрии добавились градиентные маски (линия и радиус) и маска
   * кистью — она хранится штрихами, а не растром, поэтому проект остаётся
   * маленьким JSON, а альфа-поле считается из штрихов в algorithms.js. */
  const GEOMETRY_KEYS = [
    'shape', 'x', 'y', 'w', 'h', 'feather', 'invert', 'points', 'parts',
    'x1', 'y1', 'x2', 'y2', 'rx', 'ry', 'strokes',
    'op', 'blur', 'black', 'white', 'gamma', 'contrast', 'scale', 'angle',
    'colors', 'color', 'tolerance', 'hue_range', 'sat_range', 'luma_range', 'strength', 'threshold'
  ];
  const SINGLE_SHAPES = [
    'rect', 'ellipse', 'poly', 'linear', 'radial', 'angular', 'reflected',
    'brush', 'luminance', 'color_range', 'edge'
  ];

  function MaskError(message) {
    const error = new Error(message);
    error.name = 'MaskError';
    return error;
  }

  /* Копия геометрии без служебных полей (id, name, sourceIds). Для
   * объединённой маски части копируются рекурсивно. */
  function geometryOf(mask) {
    const source = mask || {};
    const geometry = {};
    for (const key of GEOMETRY_KEYS) {
      if (source[key] !== undefined) geometry[key] = source[key];
    }
    if (Array.isArray(geometry.points)) geometry.points = geometry.points.map((point) => Object.assign({}, point));
    if (Array.isArray(geometry.parts)) geometry.parts = geometry.parts.map((part) => geometryOf(part));
    if (Array.isArray(geometry.strokes)) geometry.strokes = geometry.strokes.map((stroke) => Object.assign({}, stroke));
    if (Array.isArray(geometry.colors)) geometry.colors = geometry.colors.slice();
    if (Array.isArray(geometry.hue_range)) geometry.hue_range = geometry.hue_range.slice();
    if (Array.isArray(geometry.sat_range)) geometry.sat_range = geometry.sat_range.slice();
    if (Array.isArray(geometry.luma_range)) geometry.luma_range = geometry.luma_range.slice();
    return geometry;
  }

  function isGroup(mask) {
    return Boolean(mask) && mask.shape === 'group' && Array.isArray(mask.parts) && mask.parts.length > 0;
  }

  function isMask(mask) {
    if (!mask || typeof mask !== 'object') return false;
    if (SINGLE_SHAPES.includes(mask.shape)) return true;
    return isGroup(mask);
  }

  /* Части маски: у объединённой это её части, у одиночной — она сама. */
  function partsOf(mask) {
    if (isGroup(mask)) {
      const parts = [];
      for (const part of mask.parts) parts.push(...partsOf(part));
      return parts;
    }
    return isMask(mask) ? [geometryOf(mask)] : [];
  }

  /* Общая рамка набора частей: по ней считаются ручки, номер и попадание. */
  function boundingBox(parts) {
    let x0 = 1;
    let y0 = 1;
    let x1 = 0;
    let y1 = 0;
    for (const part of parts || []) {
      x0 = Math.min(x0, Number(part.x) || 0);
      y0 = Math.min(y0, Number(part.y) || 0);
      x1 = Math.max(x1, (Number(part.x) || 0) + (Number(part.w) || 0));
      y1 = Math.max(y1, (Number(part.y) || 0) + (Number(part.h) || 0));
    }
    if (x1 <= x0 || y1 <= y0) return { x: 0.1, y: 0.1, w: 0.8, h: 0.8 };
    return {
      x: Math.max(0, Math.min(x0, 0.999)),
      y: Math.max(0, Math.min(y0, 0.999)),
      w: Math.max(0.001, Math.min(1, x1) - x0),
      h: Math.max(0.001, Math.min(1, y1) - y0)
    };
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

  /* Объединённая маска: один эффект работает во всех выбранных областях.
   * Части хранятся копиями, `sourceIds` помнят, из каких масок собрана
   * группа, — по ним она обновляется, когда исходную маску правят. */
  function combineMasks(masks, ids, name, op) {
    const wanted = (ids || []).map((id) => Number(id));
    const mode = ['union', 'subtract', 'intersect', 'difference'].includes(op) ? op : 'union';
    let selected;
    if (mode === 'union') {
      selected = (masks || []).filter((mask) => wanted.includes(mask.id));
    } else {
      selected = [];
      for (const wid of wanted) {
        const found = (masks || []).find((mask) => mask.id === wid);
        if (found) selected.push(found);
      }
    }
    if (selected.length < 2) throw MaskError('combineMasks: нужно минимум две маски');
    const parts = [];
    if (mode === 'union') {
      for (const mask of selected) parts.push(...partsOf(mask));
    } else {
      for (const mask of selected) parts.push(geometryOf(mask));
    }
    const box = boundingBox(parts);
    return Object.assign(
      {
        id: nextId(masks),
        name: name || uniqueName(masks, 'Объединённая'),
        shape: 'group',
        op: mode,
        feather: 0,
        invert: false,
        parts,
        sourceIds: selected.map((mask) => mask.id)
      },
      box
    );
  }

  /* Полная копия записи библиотеки, включая id/name/sourceIds. */
  function cloneMask(mask) {
    const copy = Object.assign(geometryOf(mask), { id: mask.id, name: mask.name });
    if (Array.isArray(mask.sourceIds)) copy.sourceIds = mask.sourceIds.slice();
    return copy;
  }

  /* После правки или удаления исходной маски пересобрать группы, которые её
   * использовали. Возвращает { updated, removed } — removed это id групп,
   * у которых не осталось ни одной части. */
  function refreshGroups(masks, changedId) {
    const result = { updated: 0, removed: [] };
    for (const mask of masks || []) {
      if (!isGroup(mask) || !Array.isArray(mask.sourceIds) || !mask.sourceIds.includes(Number(changedId))) continue;
      if (!rebuildGroup(masks, mask)) {
        result.removed.push(mask.id);
        continue;
      }
      result.updated += 1;
    }
    return result;
  }

  /* Пересобрать части группы по её sourceIds. false — частей не осталось. */
  function rebuildGroup(masks, group) {
    if (!isGroup(group) || !Array.isArray(group.sourceIds)) return false;
    const parts = [];
    const sourceIds = [];
    for (const id of group.sourceIds) {
      const source = findMask(masks, id);
      if (!source) continue;
      sourceIds.push(source.id);
      parts.push(...partsOf(source));
    }
    if (!parts.length) return false;
    group.sourceIds = sourceIds;
    group.parts = parts;
    Object.assign(group, boundingBox(parts));
    return true;
  }

  /* Группа, собранная ровно из этих масок, — чтобы «Шагу» не плодил дубли. */
  function findGroupBySources(masks, ids) {
    const wanted = (ids || []).map((id) => Number(id)).sort((a, b) => a - b);
    if (wanted.length < 2) return null;
    return (masks || []).find((mask) => {
      if (!isGroup(mask) || !Array.isArray(mask.sourceIds)) return false;
      if (mask.sourceIds.length !== wanted.length) return false;
      const actual = mask.sourceIds.map((id) => Number(id)).sort((a, b) => a - b);
      return actual.every((id, index) => id === wanted[index]);
    }) || null;
  }

  /* Убрать одну исходную маску из союза. removed — союз опустел и его надо
   * удалить (шаги, которые на него ссылаются, снимут маску через removeMask). */
  function removeSource(masks, groupId, sourceId) {
    const group = findMask(masks, groupId);
    if (!isGroup(group) || !Array.isArray(group.sourceIds)) return { ok: false, removed: false };
    const target = Number(sourceId);
    if (!group.sourceIds.includes(target)) return { ok: false, removed: false };
    group.sourceIds = group.sourceIds.filter((id) => id !== target);
    const kept = rebuildGroup(masks, group);
    return { ok: true, removed: !kept };
  }

  /* Убрать часть, которой больше нет, из группы (без полной пересборки). */
  function dropPart(masks, groupId, partMaskId) {
    const group = findMask(masks, groupId);
    if (!isGroup(group) || !Array.isArray(group.sourceIds)) return false;
    group.sourceIds = group.sourceIds.filter((id) => id !== Number(partMaskId));
    return group.sourceIds.length > 0;
  }

  /* Записать новую геометрию в существующую запись библиотеки, сохранив
   * id/name/sourceIds. Лишние ключи прежней формы убираются: после смены
   * «контур → рамка» старые points не должны остаться в записи. */
  function setGeometry(target, value) {
    if (!isMask(target) || !value || typeof value !== 'object') return null;
    for (const key of GEOMETRY_KEYS) delete target[key];
    Object.assign(target, geometryOf(value));
    return target;
  }

  function walkPipelineSteps(pipeline, fn) {
    for (const step of pipeline || []) {
      if (!step) continue;
      fn(step);
      if (Array.isArray(step.children)) walkPipelineSteps(step.children, fn);
    }
  }

  /* Правка библиотечной маски расходится по всем шагам, которые на неё
   * ссылаются. Возвращает число обновлённых шагов. */
  function syncFromLibrary(masks, pipeline, id) {
    const entry = findMask(masks, id);
    if (!entry) return 0;
    let updated = 0;
    walkPipelineSteps(pipeline, (step) => {
      if (step.maskId !== entry.id) return;
      assignToStep(step, entry);
      updated += 1;
    });
    return updated;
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
    const out = [];
    walkPipelineSteps(pipeline, (step) => {
      if (step.maskId === Number(id)) out.push(step);
    });
    return Array.isArray(pipeline) ? pipeline.slice(0, 0).concat(out) : out;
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
    walkPipelineSteps(pipeline, (step) => {
      if (step === author || step.maskId !== entry.id) return;
      step.mask = geometryOf(entry);
      updated += 1;
    });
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
    isGroup,
    partsOf,
    boundingBox,
    nextId,
    uniqueName,
    createMask,
    combineMasks,
    cloneMask,
    refreshGroups,
    rebuildGroup,
    findGroupBySources,
    removeSource,
    dropPart,
    findMask,
    setGeometry,
    syncFromLibrary,
    assignToStep,
    stepsUsing,
    removeMask,
    syncFromStep,
    migrate,
    sameGeometry,
    resolve,
    GEOMETRY_KEYS,
    SINGLE_SHAPES,
    MaskError
  };
})(typeof self !== 'undefined' ? self : this);
