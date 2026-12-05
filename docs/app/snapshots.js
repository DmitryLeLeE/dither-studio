/* Dither Studio Web — Pipeline Snapshots (2.6).
 *
 * Именованные снимки состояния Pipeline: сохранить текущий стек, вернуться к
 * нему, сравнить два снимка и обменяться файлом JSON.
 *
 * Хранение — Application Preference, а не Document State.
 * Снимок — это закладка рабочего места, а не часть картинки: он не входит в
 * .dstudio, не делает документ «грязным» и не меняет формат проекта. Поэтому
 * список лежит в localStorage по ключу 'ds.snapshots.<projectKey>', где
 * projectKey — state.projectId (для ещё не сохранённого файла — 'scratch').
 * Если бы снимки жили в проекте, они ломали бы совместимость формата и
 * требовали сохранения документа, чтобы пережить перезагрузку. Это осознанное
 * решение, а не недосмотр: у пользователя один список на проект, одинаковый для
 * всех вкладок, и он не путешествует вместе с файлом.
 *
 * Модель (window.DSA_SNAPSHOTS) — чистые функции без DOM: их проверяет node,
 * а браузер зовёт их же. UI-часть поднимается только при наличии DSSTUDIO.
 *
 * Подключается после studio26.js (нужны DSSTUDIO.el/css/openWorkspace и DSAPP).
 */
(function (root) {
  'use strict';

  const SCHEMA_VERSION = 1;
  const MAX_SNAPSHOTS = 20;
  const STORE_PREFIX = 'ds.snapshots.';
  const SCRATCH_KEY = 'scratch';
  const DEFAULT_NAME = 'Снимок';
  const EMPTY_TEXT = 'Снимков пока нет — сохраните текущее состояние, чтобы вернуться к нему';

  /* ------------------------------------------------------------------ утилиты */
  function isObject(value) {
    return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
  }

  /* Глубокая копия данных снимка. Значения — только JSON (числа, строки,
   * массивы, объекты), поэтому round-trip через JSON безопасен и не тащит
   * ссылки на живые объекты приложения. */
  function clone(value) {
    if (value == null) return value;
    try {
      return JSON.parse(JSON.stringify(value));
    } catch (error) {
      return null;
    }
  }

  /* Стабильная запись: порядок ключей не влияет на результат, поэтому подпись
   * одного и того же состояния не зависит от порядка полей в params. */
  function stableJson(value) {
    if (value === undefined) return 'null';
    if (value === null || typeof value !== 'object') return JSON.stringify(value);
    if (Array.isArray(value)) return '[' + value.map(stableJson).join(',') + ']';
    const keys = Object.keys(value).sort();
    const parts = [];
    for (const key of keys) {
      if (value[key] === undefined) continue;
      parts.push(JSON.stringify(key) + ':' + stableJson(value[key]));
    }
    return '{' + parts.join(',') + '}';
  }

  /* FNV-1a: короткая детерминированная подпись без зависимостей. */
  function hash(text) {
    let value = 0x811c9dc5;
    const source = String(text);
    for (let index = 0; index < source.length; index += 1) {
      value ^= source.charCodeAt(index);
      value = Math.imul(value, 0x01000193) >>> 0;
    }
    return value.toString(36).padStart(7, '0');
  }

  function numberOrNull(value) {
    if (value == null || value === '') return null;
    const number = Number(value);
    return Number.isFinite(number) ? number : null;
  }

  function unitInterval(value, fallback) {
    const number = Number(value);
    if (!Number.isFinite(number)) return fallback;
    return Math.min(1, Math.max(0, number));
  }

  /* ------------------------------------------------------------------- шаги */
  function stepsOf(source) {
    if (!source || typeof source !== 'object') return [];
    const list = Array.isArray(source.pipeline) ? source.pipeline : [];
    return list.filter((step) => step && typeof step === 'object');
  }

  function masksOf(source) {
    if (!source || typeof source !== 'object') return [];
    const list = Array.isArray(source.masks) ? source.masks : [];
    return list.filter((mask) => mask && typeof mask === 'object');
  }

  function normalizeGlobal(global) {
    if (!isObject(global)) return { enabled: false, mask: null };
    return {
      enabled: Boolean(global.enabled),
      mask: isObject(global.mask) ? clone(global.mask) : null
    };
  }

  /* Реестр известных эффектов из опций: функция, Set/Map, массив или объект
   * реестра. Нужен, чтобы шаг из чужого файла не превратился в «пустую
   * карточку» в Pipeline: неизвестный эффект отбрасывается при импорте и при
   * восстановлении, а не падает в движок. Без опции фильтра нет — старые
   * вызовы ведут себя как раньше. */
  function knownFilter(options) {
    const opts = options || {};
    const known = opts.known;
    if (typeof known === 'function') return known;
    if (known && typeof known.has === 'function') return (id) => known.has(String(id));
    if (Array.isArray(known)) {
      const set = new Set(known.map(String));
      return (id) => set.has(String(id));
    }
    if (isObject(known)) return (id) => Object.prototype.hasOwnProperty.call(known, id);
    return null;
  }

  /* Эффекты снимка, которых нет в реестре этой версии. */
  function droppedEffects(snapshot, known) {
    if (typeof known !== 'function') return [];
    const out = [];
    stepsOf(snapshot).forEach((entry) => {
      const effect = typeof entry.effect === 'string' ? entry.effect : '';
      if (!effect || known(effect)) return;
      out.push(effect);
    });
    return out;
  }

  /* Шаг снимка. `uid` не сохраняем: это идентификатор времени выполнения, при
   * восстановлении makeStep выдаёт новые, иначе снимок и живой стек спорили бы
   * за один uid. Незнакомые поля шага (на будущее) сохраняются как есть. */
  function normalizeStep(entry) {
    if (!entry || typeof entry !== 'object') return null;
    const effect = typeof entry.effect === 'string' ? entry.effect : '';
    if (!effect) return null;
    const copy = Object.assign({}, entry);
    delete copy.uid;
    copy.effect = effect;
    copy.params = isObject(entry.params) ? clone(entry.params) : {};
    copy.enabled = entry.enabled !== false;
    copy.opacity = unitInterval(entry.opacity, 1);
    copy.blend = typeof entry.blend === 'string' && entry.blend ? entry.blend : 'normal';
    copy.maskId = numberOrNull(entry.maskId);
    copy.mask = isObject(entry.mask) ? clone(entry.mask) : null;
    return copy;
  }

  /* Подпись шага: эффект и его JSON-состояние. Кроме params сюда входят
   * переопределения шага (включён, непрозрачность, режим наложения, маска),
   * иначе их правка выглядела бы как «ничего не изменилось». Интерполяции нет:
   * сравниваются только точные значения. */
  function stepSignature(entry) {
    if (!entry || typeof entry !== 'object') return '';
    return stableJson({
      effect: entry.effect || '',
      params: isObject(entry.params) ? entry.params : {},
      enabled: entry.enabled !== false,
      opacity: entry.opacity == null ? 1 : entry.opacity,
      blend: entry.blend || 'normal',
      mask: isObject(entry.mask) ? entry.mask : null,
      maskId: entry.maskId == null ? null : entry.maskId
    });
  }

  /* ---------------------------------------------------------------- проект */
  /* Ключ проекта для localStorage: сохранённый проект — свой список, новый
   * файл — общий «scratch» (снимки не должны пропадать при «Новый файл»). */
  function projectKey(state) {
    const source = state && typeof state === 'object' ? state : {};
    const id = source.projectId;
    if (id == null) return SCRATCH_KEY;
    const text = String(id).trim();
    return text ? text : SCRATCH_KEY;
  }

  function storageKey(state) {
    return STORE_PREFIX + projectKey(state);
  }

  /* ------------------------------------------------------------------ снимки */
  function signatureOf(input) {
    const source = input && typeof input === 'object' ? input : {};
    const payload = {
      pipeline: stepsOf(source).map(normalizeStep).filter(Boolean).map(stepSignature),
      masks: masksOf(source).map((mask) => clone(mask)),
      global: normalizeGlobal(source.global)
    };
    return hash(stableJson(payload));
  }

  function createSnapshot(state, options) {
    const opts = options || {};
    const source = state && typeof state === 'object' ? state : {};
    const name = String(opts.name == null ? DEFAULT_NAME : opts.name).trim() || DEFAULT_NAME;
    const at = Number.isFinite(Number(opts.now)) ? Number(opts.now) : Date.now();
    const pipeline = stepsOf(source).map(normalizeStep).filter(Boolean);
    const masks = masksOf(source).map((mask) => clone(mask)).filter(Boolean);
    const snapshot = {
      id: typeof opts.id === 'string' && opts.id ? opts.id : '',
      name,
      at,
      pipeline,
      masks,
      global: normalizeGlobal(source.global),
      activeMaskId: numberOrNull(source.activeMaskId),
      signature: ''
    };
    snapshot.signature = signatureOf(snapshot);
    if (!snapshot.id) snapshot.id = 'snap-' + hash(stableJson({ at, name, signature: snapshot.signature }));
    return snapshot;
  }

  function normalizeSnapshot(item, options) {
    if (!isObject(item)) return null;
    const known = knownFilter(options);
    const copy = Object.assign({}, item); // чужие поля из файла сохраняются
    copy.pipeline = stepsOf(item)
      .map((entry) => normalizeStep(entry))
      .filter((entry) => Boolean(entry) && (!known || known(entry.effect)));
    copy.masks = masksOf(item).map((mask) => clone(mask)).filter(Boolean);
    copy.global = normalizeGlobal(item.global);
    copy.activeMaskId = numberOrNull(item.activeMaskId);
    copy.name = typeof item.name === 'string' && item.name.trim() ? item.name.trim() : DEFAULT_NAME;
    copy.at = Number.isFinite(Number(item.at)) ? Number(item.at) : 0;
    copy.id = typeof item.id === 'string' && item.id ? item.id : 'snap-' + hash(stableJson([copy.name, copy.at, copy.pipeline]));
    // Подпись всегда считается из содержимого: файл мог быть собран руками,
    // доверять записанной подписи нельзя.
    copy.signature = signatureOf(copy);
    return copy;
  }

  /* Имя вида «Снимок 3», не повторяющее занятые. */
  function uniqueName(list, base) {
    const rows = Array.isArray(list) ? list : [];
    const prefix = String(base == null ? DEFAULT_NAME : base).trim() || DEFAULT_NAME;
    const taken = new Set(rows.map((item) => String(item && item.name)));
    let index = rows.length + 1;
    while (taken.has(prefix + ' ' + index)) index += 1;
    return prefix + ' ' + index;
  }

  /* Лимит: список хранится новыми сверху, поэтому отрезаем хвост. */
  function trim(list, max) {
    const limit = Math.round(Number(max));
    const size = limit > 0 ? limit : MAX_SNAPSHOTS;
    return (Array.isArray(list) ? list : []).filter(Boolean).slice(0, size);
  }

  function reserveId(rows, wanted) {
    const taken = new Set((rows || []).map((item) => String(item && item.id)));
    let id = String(wanted || 'snap');
    let suffix = 2;
    while (taken.has(id)) {
      id = String(wanted || 'snap') + '-' + suffix;
      suffix += 1;
    }
    return id;
  }

  function add(list, snapshot, max) {
    const rows = (Array.isArray(list) ? list : []).filter(Boolean);
    if (!snapshot || typeof snapshot !== 'object') return rows.slice();
    const entry = Object.assign({}, snapshot);
    entry.id = reserveId(rows, entry.id);
    return trim([entry].concat(rows), max);
  }

  function remove(list, id) {
    const rows = (Array.isArray(list) ? list : []).filter(Boolean);
    return rows.filter((item) => String(item && item.id) !== String(id));
  }

  function rename(list, id, name) {
    const rows = (Array.isArray(list) ? list : []).filter(Boolean);
    const next = String(name == null ? '' : name).trim();
    return rows.map((item) => {
      if (String(item && item.id) !== String(id)) return item;
      const copy = Object.assign({}, item);
      copy.name = next || String(item.name || DEFAULT_NAME);
      return copy;
    });
  }

  /* --------------------------------------------------------------------- diff */
  function sameMultiset(left, right) {
    if (left.length !== right.length) return false;
    const sortedLeft = left.slice().sort();
    const sortedRight = right.slice().sort();
    for (let index = 0; index < sortedLeft.length; index += 1) {
      if (sortedLeft[index] !== sortedRight[index]) return false;
    }
    return true;
  }

  /* Сравнение двух снимков (или снимка и живого state).
   *
   * Шаги сопоставляются по позиции: на одной позиции один и тот же эффект с
   * другой подписью — это «изменены параметры», разные эффекты — замена шага
   * (убрано + добавлено), лишние позиции — добавленные/убранные шаги. Чистая
   * перестановка шагов (тот же набор подписей в другом порядке) даёт только
   * orderChanged: параметры при этом не считаются изменёнными. */
  function diff(before, after) {
    const left = stepsOf(before);
    const right = stepsOf(after);
    const leftSigs = left.map(stepSignature);
    const rightSigs = right.map(stepSignature);
    const masksChanged = stableJson(masksOf(before)) !== stableJson(masksOf(after));
    const globalChanged = stableJson(normalizeGlobal(before && before.global))
      !== stableJson(normalizeGlobal(after && after.global));

    /* Тот же набор подписей: либо состояния совпадают, либо шаги только
     * переставлены. Ни добавленных, ни изменённых параметров тут нет. */
    if (sameMultiset(leftSigs, rightSigs)) {
      return {
        stepsAdded: [],
        stepsRemoved: [],
        paramsChanged: 0,
        masksChanged: masksChanged || globalChanged,
        orderChanged: leftSigs.join('\u0000') !== rightSigs.join('\u0000'),
        globalChanged
      };
    }

    const stepsAdded = [];
    const stepsRemoved = [];
    let paramsChanged = 0;
    const paired = Math.min(left.length, right.length);
    for (let index = 0; index < paired; index += 1) {
      if (left[index].effect === right[index].effect) {
        if (leftSigs[index] !== rightSigs[index]) paramsChanged += 1;
      } else {
        stepsRemoved.push(left[index].effect);
        stepsAdded.push(right[index].effect);
      }
    }
    for (let index = paired; index < right.length; index += 1) stepsAdded.push(right[index].effect);
    for (let index = paired; index < left.length; index += 1) stepsRemoved.push(left[index].effect);
    return {
      stepsAdded,
      stepsRemoved,
      paramsChanged,
      masksChanged: masksChanged || globalChanged,
      orderChanged: false,
      globalChanged
    };
  }

  function plural(count, one, few, many) {
    const value = Math.abs(Number(count) || 0);
    const tail = value % 100;
    if (tail >= 11 && tail <= 14) return many;
    const last = value % 10;
    if (last === 1) return one;
    if (last >= 2 && last <= 4) return few;
    return many;
  }

  /* Текст сравнения по-русски:
   * «Добавлено 2 шага: Riso, Шум. Убрано 1: Волна. Изменено параметров: 3.
   *  Маски: изменены» */
  function describeDiff(result, nameOf) {
    const data = result || {};
    const name = typeof nameOf === 'function' ? nameOf : (effect) => String(effect);
    const added = Array.isArray(data.stepsAdded) ? data.stepsAdded : [];
    const removed = Array.isArray(data.stepsRemoved) ? data.stepsRemoved : [];
    const params = Number(data.paramsChanged) || 0;
    const same = !added.length && !removed.length && !params && !data.orderChanged && !data.masksChanged;
    if (same) return 'Снимки совпадают: стек, параметры и маски не отличаются';
    const parts = [];
    if (added.length) {
      parts.push('Добавлено ' + added.length + ' ' + plural(added.length, 'шаг', 'шага', 'шагов')
        + ': ' + added.map(name).join(', '));
    }
    if (removed.length) parts.push('Убрано ' + removed.length + ': ' + removed.map(name).join(', '));
    if (params) parts.push('Изменено параметров: ' + params);
    if (data.orderChanged) parts.push('Порядок шагов: изменён');
    parts.push('Маски: ' + (data.masksChanged ? 'изменены' : 'без изменений'));
    return parts.join('. ');
  }

  /* ------------------------------------------------------------- хранилище */
  function toStore(list) {
    const rows = (Array.isArray(list) ? list : []).filter(Boolean);
    return JSON.stringify({
      version: SCHEMA_VERSION,
      savedAt: Date.now(),
      snapshots: rows.map((item) => Object.assign({}, item))
    });
  }

  /* Разбор файла/строки хранилища. Принимает и конверт {version, snapshots},
   * и голый массив; битый JSON не бросает исключение — возвращает ok:false и
   * пустой список. */
  function parseStore(json, options) {
    const known = knownFilter(options);
    const empty = (error) => ({
      version: SCHEMA_VERSION,
      savedAt: 0,
      snapshots: [],
      dropped: [],
      ok: false,
      error: error || 'данные не читаются'
    });
    const build = (rows) => ({
      // Неизвестные эффекты отбрасываются на входе: импорт чужого файла не
      // должен приносить шаги, которые движок не умеет считать.
      snapshots: rows.map((row) => normalizeSnapshot(row, { known })).filter(Boolean),
      dropped: rows.reduce((list, row) => list.concat(droppedEffects(row, known)), [])
    });
    if (json == null || json === '') return empty('пусто');
    let data = json;
    if (typeof json === 'string') {
      try {
        data = JSON.parse(json);
      } catch (error) {
        return empty('битый JSON');
      }
    }
    if (Array.isArray(data)) {
      const built = build(data);
      return {
        version: SCHEMA_VERSION,
        savedAt: 0,
        snapshots: built.snapshots,
        dropped: built.dropped,
        ok: true,
        error: ''
      };
    }
    if (!isObject(data)) return empty('ожидался объект или массив');
    const rows = Array.isArray(data.snapshots) ? data.snapshots : [];
    const version = Number.isFinite(Number(data.version)) ? Number(data.version) : SCHEMA_VERSION;
    const built = build(rows);
    return {
      version,
      savedAt: Number.isFinite(Number(data.savedAt)) ? Number(data.savedAt) : 0,
      snapshots: built.snapshots,
      dropped: built.dropped,
      ok: true,
      error: ''
    };
  }

  function fromStore(json) {
    return parseStore(json).snapshots;
  }

  /* ---------------------------------------------------------- восстановление */
  function defaultStep(effect, params) {
    return {
      uid: null,
      effect,
      params: params || {},
      enabled: true,
      opacity: 1,
      blend: 'normal',
      mask: null,
      maskId: null
    };
  }

  /* План восстановления: собирает шаги через makeStep приложения и маски через
   * DSA_MASKS, ничего не записывая в state. UI применяет план целиком, поэтому
   * порядок (шаги → маски → pushHistory → refreshAfterPipeline) остаётся в одном
   * месте, а сама сборка проверяется в node с поддельной фабрикой. */
  function planRestore(snapshot, options) {
    const opts = options || {};
    const lib = opts.masks || null;
    const factory = typeof opts.makeStep === 'function' ? opts.makeStep : defaultStep;
    const known = knownFilter(opts);
    const source = normalizeSnapshot(snapshot, { known });
    if (!source) return { pipeline: [], masks: [], global: { enabled: false, mask: null }, activeMaskId: null };
    const pipeline = [];
    for (const entry of source.pipeline) {
      if (known && !known(entry.effect)) continue;
      const created = factory(entry.effect, clone(entry.params) || {});
      if (!created || typeof created !== 'object') continue;
      created.effect = entry.effect;
      created.params = Object.assign({}, entry.params, created.params || {});
      created.enabled = entry.enabled !== false;
      created.opacity = entry.opacity;
      created.blend = entry.blend;
      created.mask = entry.mask
        ? (lib && lib.geometryOf ? lib.geometryOf(entry.mask) : clone(entry.mask))
        : null;
      created.maskId = entry.maskId;
      pipeline.push(created);
    }
    let masks = source.masks
      .map((mask) => (lib && lib.cloneMask ? lib.cloneMask(mask) : clone(mask)))
      .filter(Boolean);
    // Старые снимки (маска в шаге без maskId) чинятся той же миграцией, что и
    // проекты: шаг получает ссылку на запись библиотеки.
    if (lib && typeof lib.migrate === 'function') {
      const migrated = lib.migrate(pipeline, masks);
      masks = (migrated && Array.isArray(migrated.masks) ? migrated.masks : masks)
        .map((mask) => (lib.cloneMask ? lib.cloneMask(mask) : clone(mask)))
        .filter(Boolean);
    }
    let activeMaskId = source.activeMaskId;
    if (lib && typeof lib.findMask === 'function' && !lib.findMask(masks, activeMaskId)) activeMaskId = null;
    return {
      pipeline,
      masks,
      global: normalizeGlobal(source.global),
      activeMaskId
    };
  }

  const api = {
    SCHEMA_VERSION,
    MAX_SNAPSHOTS,
    STORE_PREFIX,
    SCRATCH_KEY,
    DEFAULT_NAME,
    EMPTY_TEXT,
    projectKey,
    storageKey,
    signatureOf,
    stepSignature,
    createSnapshot,
    normalizeSnapshot,
    uniqueName,
    trim,
    add,
    remove,
    rename,
    diff,
    describeDiff,
    plural,
    toStore,
    fromStore,
    parseStore,
    droppedEffects,
    planRestore
  };

  /* ------------------------------------------------------------------- UI */
  const STYLE = [
    '.s26-snap{display:flex;flex-direction:column;gap:10px}',
    '.s26-snap .s26-snap-list{display:flex;flex-direction:column;gap:6px;margin:0;padding:0;list-style:none}',
    '.s26-snap .s26-snap-row{border:1px solid var(--ds-line);border-radius:var(--ds-r-md);',
    'background:var(--ds-paper);font-size:var(--ds-fs-sm)}',
    '.s26-snap .s26-snap-row.is-picked{border-color:var(--ds-rose);background:var(--ds-paper-2)}',
    '.s26-snap .s26-snap-pick{display:flex;align-items:flex-start;gap:8px;width:100%;',
    'min-height:var(--h-ctl);padding:8px 10px;border:0;border-radius:inherit;background:none;',
    'color:inherit;font:inherit;text-align:left;cursor:pointer}',
    '.s26-snap .s26-snap-pick:focus-visible{outline:2px solid var(--ds-rose);outline-offset:2px}',
    '.s26-snap .s26-snap-mark{flex:0 0 auto;display:grid;place-items:center;width:18px;height:18px;',
    'margin-top:1px;border:1px solid var(--ds-line);border-radius:4px;background:var(--ds-paper);',
    'color:var(--ds-paper);font-size:11px;line-height:1}',
    '.s26-snap .s26-snap-pick[aria-pressed="true"] .s26-snap-mark{',
    'border-color:var(--ds-rose);background:var(--ds-rose)}',
    '.s26-snap .s26-snap-main{display:flex;flex-direction:column;gap:2px;min-width:0}',
    '.s26-snap .s26-snap-main strong{font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
    '.s26-snap-diff{padding:8px 10px;border:1px solid var(--ds-line);border-radius:var(--ds-r-md);',
    'background:var(--ds-paper-2);font-size:var(--ds-fs-sm);line-height:1.45}',
    '.s26-snap-diff strong{display:block;margin-bottom:4px}',
    '.s26-snap-diff p{margin:0}',
    '.s26-snap .s26-snap-note{margin:0;font-size:var(--ds-fs-sm)}',
    '.s26-snap-bar{display:flex;flex-wrap:wrap;align-items:center;gap:6px}',
    '.s26-snap-bar .s26-hint{margin-left:auto}',
    '@media (max-width:640px){',
    '.s26-snap .s26-snap-pick{padding:10px 12px}',
    '.s26-snap-bar .btn,',
    '.s26-ws[data-s26workspace="snapshots"] .s26-head-acts .btn{min-height:44px}',
    '.s26-snap-bar .s26-hint{display:none}',
    '}'
  ].join('\n');

  function studio() {
    return root.DSSTUDIO || null;
  }

  /* Нативные диалоги выходят из DOM-переводчика, поэтому строки идут через T. */
  function T(text) {
    return root.DS_I18N && typeof root.DS_I18N.t === 'function' ? root.DS_I18N.t(text) : text;
  }

  function app() {
    return root.DSAPP || null;
  }

  function readList(state) {
    let raw = null;
    try {
      raw = root.localStorage ? root.localStorage.getItem(storageKey(state)) : null;
    } catch (error) {
      raw = null; // приватный режим: снимки живут только до перезагрузки
    }
    return fromStore(raw);
  }

  function saveList(state, list) {
    try {
      if (!root.localStorage) return false;
      root.localStorage.setItem(storageKey(state), toStore(list));
      return true;
    } catch (error) {
      return false;
    }
  }

  function dateText(at) {
    if (!at) return 'без даты';
    try {
      return new Date(at).toLocaleString('ru-RU', {
        day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit'
      });
    } catch (error) {
      return 'без даты';
    }
  }

  function metaText(snapshot) {
    const steps = Array.isArray(snapshot.pipeline) ? snapshot.pipeline.length : 0;
    const masks = Array.isArray(snapshot.masks) ? snapshot.masks.length : 0;
    const head = dateText(snapshot.at) + ' · ' + steps + ' ' + plural(steps, 'шаг', 'шага', 'шагов');
    return masks ? head + ' · ' + masks + ' ' + plural(masks, 'маска', 'маски', 'масок') : head;
  }

  function open() {
    const S = studio();
    const APP = app();
    if (!S || !S.openWorkspace || !S.el) return null;
    if (!APP || !APP.state) return null;
    S.css('snapshots', STYLE);

    const el = S.el;
    const doc = root.document;
    let list = readList(APP.state);
    let picked = [];

    /* Реестр эффектов этой версии: чужой файл может принести эффект будущей
     * версии, и такой шаг нельзя ни показать, ни посчитать. */
    function effectKnown(effect) {
      const DSA = root.DSA;
      if (!DSA) return true;
      if (typeof DSA.hasEffect === 'function') return Boolean(DSA.hasEffect(effect));
      const table = DSA.effects;
      return Boolean(table && Object.prototype.hasOwnProperty.call(table, effect));
    }

    const view = S.openWorkspace({
      id: 'snapshots',
      title: 'Снимки Pipeline',
      subtitle: 'Именованные состояния стека: вернуться, сравнить и отдать файлом',
      size: 'full',
      toolbar: true,
      actions: [
        { id: 'create', label: 'Создать снимок', accent: true, onClick: () => create() },
        { id: 'import', label: 'Импорт JSON', onClick: () => pickFile() }
      ]
    });
    if (!view) return null;

    const board = el('div', { class: 's26-snap' });
    const listNode = el('ul', { class: 's26-snap-list', role: 'list' });
    const diffBox = el('div', { class: 's26-snap-diff', hidden: true, 'aria-live': 'polite' });
    board.appendChild(listNode);
    board.appendChild(diffBox);
    board.appendChild(el('p', { class: 's26-snap-note s26-muted', text:
      'Снимки живут на этом рабочем месте и привязаны к проекту: в файл .dstudio они не попадают. '
      + 'Отметьте один снимок для «Восстановить» / «Переименовать» / «Удалить», два — для «Сравнить».' }));
    view.body.appendChild(board);

    const bar = view.toolbar;
    if (bar) bar.classList.add('s26-snap-bar');
    const buttons = {};
    function tool(id, label, hint, onClick) {
      const button = el('button', {
        type: 'button',
        class: 'btn',
        text: label,
        title: hint || label,
        dataset: { s26Action: id }
      });
      button.addEventListener('click', onClick);
      buttons[id] = button;
      if (bar) bar.appendChild(button);
      return button;
    }
    tool('restore', 'Восстановить', 'Заменить текущий стек выбранным снимком', () => restoreSelection());
    tool('compare', 'Сравнить', 'Отметьте два снимка', () => compare());
    tool('rename', 'Переименовать', 'Новое имя для выбранного снимка', () => renameSelection());
    tool('delete', 'Удалить', 'Удалить выбранный снимок (с подтверждением)', () => dropSelection());
    tool('export', 'Экспорт JSON', 'Сохранить все снимки в файл', () => exportAll());
    if (bar) {
      bar.appendChild(el('span', { class: 's26-hint', text: 'Снимки не входят в проект: это закладки рабочего места' }));
    }

    /* ------------------------------------------------------------ отрисовка */
    function syncToolbar() {
      const count = picked.length;
      if (buttons.restore) buttons.restore.disabled = count === 0;
      if (buttons.compare) buttons.compare.disabled = count < 2;
      if (buttons.rename) buttons.rename.disabled = count === 0;
      if (buttons.delete) buttons.delete.disabled = count === 0;
      if (buttons.export) buttons.export.disabled = list.length === 0;
      view.setStatus(statusText());
    }

    function statusText() {
      const project = APP.state.projectName ? 'проект «' + APP.state.projectName + '»' : 'без проекта';
      return 'Снимков: ' + list.length + ' из ' + MAX_SNAPSHOTS + ' · ' + project
        + (picked.length ? ' · отмечено: ' + picked.length : '');
    }

    function find(id) {
      return list.find((item) => String(item.id) === String(id)) || null;
    }

    function selected() {
      return picked.map(find).filter(Boolean);
    }

    function row(snapshot) {
      const on = picked.indexOf(snapshot.id) >= 0;
      const item = el('li', {
        class: 's26-snap-row' + (on ? ' is-picked' : ''),
        dataset: { snapId: snapshot.id }
      }, [
        el('button', {
          type: 'button',
          class: 's26-snap-pick',
          'aria-pressed': on ? 'true' : 'false',
          title: 'Отметить «' + snapshot.name + '» (двойной щелчок — восстановить)'
        }, [
          el('span', { class: 's26-snap-mark', 'aria-hidden': 'true', text: on ? '✓' : '' }),
          el('span', { class: 's26-snap-main' }, [
            el('strong', { text: snapshot.name }),
            el('span', { class: 's26-muted', text: metaText(snapshot) })
          ])
        ])
      ]);
      const button = item.firstChild;
      button.addEventListener('click', () => pick(snapshot, !(picked.indexOf(snapshot.id) >= 0)));
      item.addEventListener('dblclick', () => {
        picked = [snapshot.id];
        render();
        restoreSelection();
      });
      return item;
    }

    function render() {
      listNode.textContent = '';
      diffBox.hidden = true;
      diffBox.textContent = '';
      if (!list.length) {
        const empty = el('li', { class: 's26-empty', text: EMPTY_TEXT });
        listNode.appendChild(empty);
      } else {
        list.forEach((snapshot) => listNode.appendChild(row(snapshot)));
      }
      syncToolbar();
    }

    function pick(snapshot, checked) {
      picked = picked.filter((id) => id !== snapshot.id);
      if (checked) {
        picked.push(snapshot.id);
        // Больше двух не нужно: сравнение парное, снимков «в фокусе» два.
        while (picked.length > 2) picked.shift();
      }
      listNode.querySelectorAll('[data-snap-id]').forEach((node) => {
        const on = picked.indexOf(node.dataset.snapId) >= 0;
        node.classList.toggle('is-picked', on);
        const button = node.querySelector('.s26-snap-pick');
        if (button) button.setAttribute('aria-pressed', on ? 'true' : 'false');
        const mark = node.querySelector('.s26-snap-mark');
        if (mark) mark.textContent = on ? '✓' : '';
      });
      view.setStatus(statusText());
      if (buttons.compare) buttons.compare.disabled = picked.length < 2;
      if (buttons.restore) buttons.restore.disabled = !picked.length;
      if (buttons.rename) buttons.rename.disabled = !picked.length;
      if (buttons.delete) buttons.delete.disabled = !picked.length;
    }

    function save() {
      if (saveList(APP.state, list)) return true;
      view.setStatus('Снимки не сохранились: localStorage недоступен', 'err');
      return false;
    }

    /* ------------------------------------------------------------- действия */
    function create() {
      const wasFull = list.length >= MAX_SNAPSHOTS;
      const snapshot = createSnapshot(APP.state, { name: uniqueName(list), now: Date.now() });
      list = add(list, snapshot, MAX_SNAPSHOTS);
      render();
      if (save() && wasFull) view.setStatus('Лимит ' + MAX_SNAPSHOTS + ': самый старый снимок убран', 'err');
      S.toast('Снимок сохранён: ' + snapshot.name);
    }

    function restoreSnapshot(snapshot, options) {
      const opts = options || {};
      if (!snapshot) return false;
      if (opts.confirm !== false) {
        const had = APP.state.pipeline.length;
        const question = 'Заменить текущий стек (' + had + ' ' + plural(had, 'шаг', 'шага', 'шагов')
          + ') снимком «' + snapshot.name + '»? Текущее состояние заменится, отменить можно кнопкой «Вернуть».';
        if (typeof root.confirm === 'function' && !root.confirm(T(question))) return false;
      }
      const plan = planRestore(snapshot, { makeStep: APP.makeStep, masks: root.DSA_MASKS, known: effectKnown });
      const lib = root.DSA_MASKS || null;
      const previous = createSnapshot(APP.state, { name: 'До восстановления', now: Date.now() });

      APP.state.pipeline = plan.pipeline;
      APP.state.selected = plan.pipeline.length ? plan.pipeline[0].uid : null;
      APP.state.masks = plan.masks;
      APP.state.selectedMasks = (Array.isArray(APP.state.selectedMasks) ? APP.state.selectedMasks : [])
        .filter((id) => (lib && lib.findMask ? lib.findMask(plan.masks, id) : false));
      APP.state.activeMaskId = plan.activeMaskId;
      if (APP.state.global) {
        APP.state.global.enabled = plan.global.enabled;
        APP.state.global.mask = plan.global.mask;
      }
      APP.pushHistory();
      APP.refreshAfterPipeline();
      if (APP.scheduleRender) APP.scheduleRender('full');
      if (APP.updateActions) APP.updateActions();
      const message = 'Снимок восстановлен: ' + snapshot.name
        + ' (' + plan.pipeline.length + ' ' + plural(plan.pipeline.length, 'шаг', 'шага', 'шагов') + ')';
      if (APP.announce) {
        APP.announce(message, false, {
          label: 'Вернуть',
          run: () => restoreSnapshot(previous, { confirm: false })
        });
      } else {
        S.toast(message);
      }
      view.setStatus(message);
      return true;
    }

    function restoreSelection() {
      const [snapshot] = selected();
      if (!snapshot) {
        view.setStatus('Отметьте снимок для восстановления', 'err');
        return;
      }
      restoreSnapshot(snapshot, {});
    }

    function compare() {
      const pair = selected();
      if (pair.length < 2) {
        view.setStatus('Для сравнения отметьте два снимка', 'err');
        return;
      }
      const effects = APP.A && APP.A.effects ? APP.A.effects : null;
      const nameOf = (effect) => {
        const def = effects ? effects[effect] : null;
        return def && def.name ? def.name : String(effect);
      };
      const result = diff(pair[0], pair[1]);
      const text = describeDiff(result, nameOf);
      diffBox.textContent = '';
      diffBox.appendChild(el('strong', { text: '«' + pair[0].name + '» → «' + pair[1].name + '»' }));
      diffBox.appendChild(el('p', { text }));
      diffBox.hidden = false;
      view.setStatus('Сравнено: «' + pair[0].name + '» и «' + pair[1].name + '»');
    }

    function renameSelection() {
      const [snapshot] = selected();
      if (!snapshot) {
        view.setStatus('Отметьте снимок, который нужно переименовать', 'err');
        return;
      }
      const answer = typeof root.prompt === 'function'
        ? root.prompt(T('Новое название снимка'), snapshot.name)
        : null;
      if (answer == null) return;
      const name = String(answer).trim();
      if (!name) {
        view.setStatus('Название не может быть пустым', 'err');
        return;
      }
      list = rename(list, snapshot.id, name);
      render();
      if (save()) view.setStatus('Снимок переименован: ' + name);
    }

    function dropSelection() {
      const [snapshot] = selected();
      if (!snapshot) {
        view.setStatus('Отметьте снимок для удаления', 'err');
        return;
      }
      const ask = 'Удалить снимок «' + snapshot.name + '»? Вернуть можно кнопкой «Вернуть» в подсказке.';
      if (typeof root.confirm === 'function' && !root.confirm(T(ask))) return;
      list = remove(list, snapshot.id);
      picked = picked.filter((id) => String(id) !== String(snapshot.id));
      render();
      const saved = save();
      const message = 'Снимок удалён: ' + snapshot.name;
      if (APP.announce) {
        APP.announce(message, false, {
          label: 'Вернуть',
          run: () => {
            list = add(list, snapshot, MAX_SNAPSHOTS);
            render();
            save();
          }
        });
      } else {
        S.toast(message);
      }
      if (saved) view.setStatus(message);
    }

    function exportAll() {
      if (!list.length) {
        view.setStatus('Экспортировать нечего: снимков нет', 'err');
        return;
      }
      try {
        const blob = new root.Blob([toStore(list)], { type: 'application/json' });
        const url = root.URL.createObjectURL(blob);
        const link = doc.createElement('a');
        const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
        link.href = url;
        link.download = 'ditherstudio-snapshots-' + projectKey(APP.state) + '-' + stamp + '.json';
        doc.body.appendChild(link);
        link.click();
        link.remove();
        root.setTimeout(() => root.URL.revokeObjectURL(url), 4000);
        view.setStatus('Экспортировано снимков: ' + list.length);
      } catch (error) {
        view.setStatus('Не удалось выгрузить файл: ' + (error && error.message ? error.message : error), 'err');
      }
    }

    function applyImport(text) {
      const parsed = parseStore(text, { known: effectKnown });
      if (!parsed.ok) {
        view.setStatus('Импорт не удался: ' + parsed.error, 'err');
        return;
      }
      if (!parsed.snapshots.length) {
        view.setStatus(parsed.dropped.length
          ? 'В файле нет снимков с известными эффектами (отброшено шагов: ' + parsed.dropped.length + ')'
          : 'В файле нет снимков', 'err');
        return;
      }
      const taken = new Set(list.map((item) => String(item && item.id)));
      const incoming = parsed.snapshots.map((snapshot, index) => {
        const base = 'import-' + String(snapshot.id || 'snap') + '-' + (index + 1);
        let id = base;
        let suffix = 2;
        while (taken.has(id)) {
          id = base + '-' + suffix;
          suffix += 1;
        }
        taken.add(id);
        return Object.assign({}, snapshot, { id });
      });
      list = trim(incoming.concat(list), MAX_SNAPSHOTS);
      const survived = list.filter((item) => incoming.some((fresh) => fresh.id === item.id)).length;
      render();
      const saved = save();
      const extra = survived < incoming.length ? ' (лимит ' + MAX_SNAPSHOTS + ', старые убраны)' : '';
      const skipped = parsed.dropped.length
        ? ' (отброшено шагов с неизвестным эффектом: ' + parsed.dropped.length + ' — ' + parsed.dropped.slice(0, 3).join(', ') + ')'
        : '';
      if (saved) view.setStatus('Импортировано: ' + survived + ' из ' + incoming.length + extra + skipped);
    }

    function pickFile() {
      const input = el('input', { type: 'file', accept: '.json,application/json', hidden: true });
      input.addEventListener('change', () => {
        const file = input.files && input.files[0];
        if (!file) {
          input.remove();
          return;
        }
        const reader = new root.FileReader();
        reader.onload = () => {
          applyImport(String(reader.result || ''));
          input.remove();
        };
        reader.onerror = () => {
          view.setStatus('Не удалось прочитать файл', 'err');
          input.remove();
        };
        reader.readAsText(file);
      });
      doc.body.appendChild(input);
      input.click();
    }

    view.dialog.addEventListener('close', () => {
      picked = [];
      diffBox.textContent = '';
    });

    render();
    return view;
  }

  root.DSA_SNAPSHOTS = Object.assign(api, { open });

  if (root.DSSTUDIO && root.DSSTUDIO.registerModule) {
    root.DSSTUDIO.registerModule({
      id: 'snapshots',
      title: 'Снимки Pipeline',
      description: 'Именованные состояния стека: вернуться к снимку, сравнить два и обменяться файлом.',
      icon: '❑',
      order: 40,
      open: () => open()
    });
  }
})(typeof self !== 'undefined' ? self : this);
