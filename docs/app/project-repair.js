/* Dither Studio Web — починка повреждённых проектов .dstudio (JSON).
 *
 * Проект — обычный JSON, и ломается он обычно предсказуемо: BOM или мусор
 * перед первой фигурной скобкой, висячая запятая, обрезанный хвост, шаг с
 * несуществующим эффектом, потерянные uid, версия из будущего. Задача модуля —
 * сказать, что именно не так, и собрать максимально живой проект, честно
 * перечислив потери.
 *
 * Модуль без DOM: проверяется в node.
 */
(function (root) {
  'use strict';

  const FORMAT = 'ditherstudio.project';
  const PIPELINE_FORMAT = 'ditherstudio.pipeline';
  const VERSION = 2;

  function issue(level, code, message) {
    return { level, code, message };
  }

  function isPlainObject(value) {
    return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
  }

  /* Терпимый разбор JSON: BOM, мусор перед объектом, комментарии, двойные и
   * висячие запятые, обрезанный хвост (отрезаем последний незакрытый член и
   * закрываем скобки по стеку). Возвращает объект и список исправлений. */
  function tolerantParse(text, fixes) {
    let raw = String(text == null ? '' : text);
    if (raw.charCodeAt(0) === 0xfeff) {
      raw = raw.slice(1);
      fixes.push('убран BOM в начале файла');
    }
    const start = raw.indexOf('{');
    if (start < 0) throw new Error('в файле нет JSON-объекта');
    if (start > 0) {
      raw = raw.slice(start);
      fixes.push(`отброшено ${start} лишних символов до начала объекта`);
    }
    const attempts = [{ text: raw, note: null }];
    const cleaned = raw
      .replace(/^\s*\/\/.*$/gm, '')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/,\s*,+/g, ',')
      .replace(/,+\s*([}\]])/g, '$1');
    if (cleaned !== raw) {
      attempts.push({ text: cleaned, note: 'исправлен синтаксис JSON (комментарии, запятые)' });
    }
    const closed = closeTruncated(cleaned);
    if (closed && closed !== cleaned) {
      attempts.push({ text: closed, note: 'восстановлен обрезанный хвост файла' });
    }
    let lastError = null;
    for (const attempt of attempts) {
      try {
        const parsed = JSON.parse(attempt.text);
        if (attempt.note) fixes.push(attempt.note);
        return parsed;
      } catch (error) {
        lastError = error;
      }
    }
    throw new Error(`не удалось разобрать JSON: ${lastError ? lastError.message : 'неизвестная ошибка'}`);
  }

  /* Обрезанный файл: отрезаем незакрытый член (до последней запятой вне строки)
   * и закрываем все открытые скобки в обратном порядке. */
  function closeTruncated(text) {
    const value = String(text || '').replace(/\s+$/, '');
    if (!value) return '';
    const stack = [];
    let inString = false;
    let escaped = false;
    let lastComma = -1;
    for (let index = 0; index < value.length; index += 1) {
      const ch = value[index];
      if (escaped) { escaped = false; continue; }
      if (ch === '\\') { escaped = true; continue; }
      if (ch === '"') { inString = !inString; continue; }
      if (inString) continue;
      if (ch === '{' || ch === '[') stack.push(ch === '{' ? '}' : ']');
      else if (ch === '}' || ch === ']') stack.pop();
      else if (ch === ',') lastComma = index;
    }
    if (!stack.length && !inString) return value;
    const closers = stack.slice().reverse().join('');
    const candidates = [];
    if (lastComma > 0) candidates.push(value.slice(0, lastComma) + closers);
    candidates.push(value + closers);
    for (const candidate of candidates) {
      try {
        JSON.parse(candidate);
        return candidate;
      } catch (error) {
        /* пробуем следующий вариант */
      }
    }
    return '';
  }

  function normalizeStep(raw, index, usedUids, options, issues, stepsKept) {
    if (!isPlainObject(raw)) {
      issues.push(issue('warning', 'step-not-object', `шаг ${index + 1} — не объект, пропущен`));
      return null;
    }
    const effect = typeof raw.effect === 'string' ? raw.effect : '';
    if (!effect) {
      issues.push(issue('warning', 'step-no-effect', `у шага ${index + 1} нет эффекта, пропущен`));
      return null;
    }
    const known = options.knownEffects;
    if (known && known.has && !known.has(effect)) {
      issues.push(issue('warning', 'step-unknown-effect',
        `эффект «${effect}» неизвестен этой версии — шаг ${index + 1} пропущен`));
      return null;
    }
    let uid = typeof raw.uid === 'string' && raw.uid ? raw.uid : '';
    if (!uid) {
      uid = `r${index + 1}-${Math.abs(hashText(effect)).toString(36)}`;
      issues.push(issue('info', 'step-uid-restored', `шагу ${index + 1} восстановлен идентификатор`));
    } else if (usedUids.has(uid)) {
      uid = `${uid}-r${index + 1}`;
      issues.push(issue('info', 'step-uid-duplicate', `повторяющийся идентификатор шага ${index + 1} заменён`));
    }
    usedUids.add(uid);
    const params = isPlainObject(raw.params) ? Object.assign({}, raw.params) : {};
    if (!isPlainObject(raw.params) && raw.params != null) {
      issues.push(issue('info', 'step-params-reset', `параметры шага ${index + 1} были не объектом — сброшены`));
    }
    let merged = params;
    if (options.defaults) {
      try {
        const defaults = options.defaults(effect);
        if (isPlainObject(defaults)) {
          merged = Object.assign({}, defaults, params);
          const missing = Object.keys(defaults).filter((key) => !(key in params));
          if (missing.length) {
            issues.push(issue('info', 'step-params-defaulted',
              `шаг ${index + 1}: добавлены параметры по умолчанию (${missing.length})`));
          }
        }
      } catch (error) {
        /* нет значений по умолчанию — работаем с тем, что есть */
      }
    }
    const opacity = Number(raw.opacity);
    const step = {
      uid,
      effect,
      params: merged,
      opacity: Number.isFinite(opacity) ? Math.max(0, Math.min(1, opacity)) : 1,
      blend: typeof raw.blend === 'string' && raw.blend ? raw.blend : 'normal',
      enabled: raw.enabled === false ? false : true
    };
    if (isPlainObject(raw.mask)) step.mask = raw.mask;
    if (typeof raw.label === 'string' && raw.label.trim()) step.label = raw.label.replace(/\s+/g, ' ').trim().slice(0, 60);
    stepsKept.push(step);
    return step;
  }

  function hashText(text) {
    let hash = 0;
    for (let index = 0; index < text.length; index += 1) {
      hash = (hash * 31 + text.charCodeAt(index)) | 0;
    }
    return hash;
  }

  function readPipeline(data, issues) {
    const pipeline = data.pipeline;
    if (pipeline == null) {
      issues.push(issue('warning', 'pipeline-missing', 'в проекте нет блока pipeline — будет пустой'));
      return [];
    }
    if (Array.isArray(pipeline)) {
      issues.push(issue('info', 'pipeline-array', 'pipeline записан массивом шагов — приведён к формату'));
      return pipeline;
    }
    if (!isPlainObject(pipeline)) {
      issues.push(issue('warning', 'pipeline-broken', 'блок pipeline повреждён — будет пустой'));
      return [];
    }
    if (Array.isArray(pipeline.steps)) return pipeline.steps;
    if (isPlainObject(pipeline.steps)) {
      issues.push(issue('info', 'pipeline-steps-object', 'шаги лежали объектом — собраны по номерам'));
      return Object.keys(pipeline.steps)
        .sort((a, b) => Number(a) - Number(b))
        .map((key) => pipeline.steps[key]);
    }
    issues.push(issue('warning', 'pipeline-no-steps', 'в pipeline нет списка шагов — будет пустой'));
    return [];
  }

  /* Диагностика без изменения проекта. */
  function inspect(text, options) {
    const opts = options || {};
    const issues = [];
    let data;
    try {
      data = tolerantParse(text, []);
    } catch (error) {
      return { ok: false, version: null, issues: [issue('error', 'json-broken', error.message)], steps: 0 };
    }
    if (!isPlainObject(data)) {
      return { ok: false, version: null, issues: [issue('error', 'not-object', 'корень проекта — не объект')], steps: 0 };
    }
    if (data.format !== FORMAT) {
      issues.push(issue('error', 'format-missing', `нет метки формата «${FORMAT}»`));
    }
    const version = Number(data.version);
    if (!Number.isFinite(version)) {
      issues.push(issue('error', 'version-missing', 'версия проекта не указана'));
    } else if (version > VERSION) {
      issues.push(issue('warning', 'version-newer', `версия ${version} новее поддерживаемой ${VERSION}`));
    } else if (version < 1) {
      issues.push(issue('error', 'version-invalid', `версия ${version} недопустима`));
    }
    const used = new Set();
    const kept = [];
    const rawSteps = readPipeline(isPlainObject(data) ? data : {}, issues.slice());
    rawSteps.forEach((step, index) => normalizeStep(step, index, used, opts, issues, kept));
    if (!kept.length && rawSteps.length) {
      issues.push(issue('error', 'steps-empty', 'ни один шаг не удалось прочитать'));
    }
    return {
      ok: !issues.some((item) => item.level === 'error'),
      version: Number.isFinite(version) ? version : null,
      issues,
      steps: kept.length
    };
  }

  /* Собирает рабочий проект; в fixes — что пришлось исправить. */
  function repair(text, options) {
    const opts = options || {};
    const fixes = [];
    const issues = [];
    const data = tolerantParse(text, fixes);
    if (!isPlainObject(data)) throw new Error('в файле не объект проекта');
    if (data.format !== FORMAT) {
      fixes.push(`добавлена метка формата (было: ${JSON.stringify(data.format)})`);
    }
    let version = Number(data.version);
    if (!Number.isFinite(version) || version < 1) {
      fixes.push('версия проекта восстановлена как 2');
      version = VERSION;
    } else if (version > VERSION) {
      fixes.push(`версия ${version} новее поддерживаемой — проект прочитан как версия ${VERSION}`);
      version = VERSION;
    } else if (version === 1) {
      fixes.push('проект версии 1 обновлён до версии 2');
      version = VERSION;
    }
    const used = new Set();
    const steps = [];
    const rawSteps = readPipeline(data, issues);
    rawSteps.forEach((step, index) => normalizeStep(step, index, used, opts, issues, steps));
    issues.forEach((item) => {
      if (item.level === 'warning' || item.level === 'info') fixes.push(item.message);
    });
    const project = {
      format: FORMAT,
      version: VERSION,
      created: typeof data.created === 'string' ? data.created : new Date().toISOString().slice(0, 19),
      name: typeof data.name === 'string' ? data.name : undefined,
      notes: typeof data.notes === 'string' ? data.notes : '',
      pipeline: { format: PIPELINE_FORMAT, version: VERSION, steps },
      tint: isPlainObject(data.tint) ? data.tint : null,
      global_mask: isPlainObject(data.global_mask) ? data.global_mask : null,
      masks: Array.isArray(data.masks) ? data.masks : [],
      mask_bindings: Array.isArray(data.mask_bindings) ? data.mask_bindings : [],
      workspace: isPlainObject(data.workspace) ? data.workspace : undefined,
      preview_max: Number.isFinite(Number(data.preview_max)) ? Number(data.preview_max) : undefined,
      image_path: typeof data.image_path === 'string' ? data.image_path : null
    };
    if (!steps.length && rawSteps.length) {
      throw new Error('в проекте не осталось ни одного рабочего шага');
    }
    return { project, fixes, issues, steps: steps.length };
  }

  const api = { FORMAT, VERSION, inspect, repair, tolerantParse };
  if (root) root.DSA_PROJECT_REPAIR = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof self !== 'undefined' ? self : null);
