/* Dither Studio Web — Command Palette (2.6).
 *
 * Палитра команд: Ctrl+K открывает поле поиска по действиям, эффектам,
 * пресетам и модулям 2.6. Модель (реестр команд, нечёткий поиск, недавние)
 * не трогает DOM и проверяется в node: tests/web/cmd-palette.test.cjs.
 *
 * Правила модели:
 *  - поиск — subsequence по названию и синонимам (поле hint), Ё = Е, регистр
 *    не важен; бонус за начало слова, за совпадение в названии, штраф за
 *    разрыв; сортировка стабильная: score, затем название, затем id;
 *  - недоступные команды не прячутся: они уходят в конец с причиной
 *    (enabled/disabledReason считаются на момент поиска);
 *  - пустой запрос — сначала недавние (localStorage 'ds.cmd.recent'), затем
 *    подборка по категориям;
 *  - команды для неподключённых модулей не создаются: наличие DSA_* / DSPRO
 *    проверяется внутри buildCommands.
 *
 * Подключается после studio26.js: каркас сам перехватывает Ctrl+K и вызывает
 * open() зарегистрированного модуля. Своего глобального keydown для Ctrl+K
 * модуль не добавляет.
 */
(function (root) {
  'use strict';

  /* ------------------------------------------------------------------ модель */
  const RECENT_KEY = 'ds.cmd.recent';
  const MAX_RESULTS = 12;
  const MAX_DISABLED = 3;
  const MAX_RECENT = 8;

  /* Порядок категорий задаёт подборку пустого запроса и вес «популярности». */
  const CATEGORY_ORDER = ['Документ', 'Вид', 'Страницы', 'Модули', 'Эффекты', 'Пресеты', 'Настройки'];

  /* Границы слов: по ним считается бонус за начало слова. */
  const WORD_EDGE = /[\s\-–—.,/|_·•:;()«»"'!?+*]/;

  /* ---------------------------------------------------- английские подписи
   * Палитра строит DOM после i18n.apply(): словарь приложения не знает наших
   * строк и категорий. Ключи добавляются в общий словарь (DS_I18N.add), а
   * перевод берётся через tr() в момент отрисовки — модель остаётся на русском
   * и в node (без DS_I18N) ведёт себя как раньше. */
  const EN_STRINGS = {
    'Палитра команд': 'Command palette',
    'Поиск команды': 'Search commands',
    'Команда, эффект или пресет': 'Command, effect or preset',
    'Команды': 'Commands',
    'Ничего не найдено — попробуйте другое слово': 'Nothing found — try another word',
    '↑↓ — выбор, Enter — выполнить, Esc — закрыть': '↑↓ — move, Enter — run, Esc — close',
    'Недоступно': 'Unavailable',
    'Нет изображения': 'No image',
    'Нечего отменять': 'Nothing to undo',
    'Нечего повторять': 'Nothing to redo',
    'Документ': 'Document',
    'Вид': 'View',
    'Страницы': 'Pages',
    'Модули': 'Modules',
    'Эффекты': 'Effects',
    'Пресеты': 'Presets',
    'Настройки': 'Settings',
    'Отменить': 'Undo',
    'Повторить': 'Redo',
    'Сохранить проект': 'Save project',
    'Открыть изображение': 'Open image',
    'Экспорт PNG': 'Export PNG',
    'Открыть пример': 'Open sample',
    'Вписать в окно': 'Fit to window',
    'Масштаб 1:1': 'Zoom 1:1',
    'Инспектор': 'Inspector',
    'Фокус-режим': 'Focus mode',
    'Сравнение до/после': 'Compare before/after',
    'Параметры': 'Parameters',
    'Стек': 'Pipeline',
    'Маски': 'Masks',
    'Снимки': 'Snapshots',
    'Студия 2.6': 'Studio 2.6',
    'Showcase': 'Showcase',
    'Стартовый экран': 'Start screen',
    'Переключить язык': 'Switch language',
    'Справка': 'Help'
  };

  const EN_PATTERNS = [
    [/^(\d+) из (\d+)$/, (match) => `${match[1]} of ${match[2]}`]
  ];

  function registerTranslations() {
    const i18n = root.DS_I18N;
    if (!i18n || typeof i18n.add !== 'function') return;
    try {
      i18n.add(EN_STRINGS, EN_PATTERNS);
    } catch (error) {
      if (root.console) root.console.warn('[Dither Studio] словарь палитры не подключён:', error);
    }
  }

  function tr(text) {
    const i18n = root.DS_I18N;
    if (!i18n || typeof i18n.t !== 'function' || !text) return text;
    try {
      return i18n.t(text);
    } catch (error) {
      return text;
    }
  }

  function normalizeText(value) {
    return String(value == null ? '' : value).toLowerCase().replace(/ё/g, 'е');
  }

  function normalizeCtx(ctx) {
    const source = ctx && typeof ctx === 'object' ? ctx : {};
    return {
      hasDocument: Boolean(source.hasDocument),
      hasUndo: Boolean(source.hasUndo),
      hasRedo: Boolean(source.hasRedo),
      hasPipeline: Boolean(source.hasPipeline),
      page: String(source.page || ''),
      hasMask: Boolean(source.hasMask),
      recent: Array.isArray(source.recent)
        ? source.recent.map((id) => String(id)).slice(0, MAX_RECENT)
        : []
    };
  }

  /* Контекст из состояния приложения. Чистая функция: DOM не нужен, поэтому
   * её использует и UI, и тест. */
  function contextFromApp(stateLike) {
    const app = root.DSAPP || null;
    const state = stateLike || (app && app.state) || {};
    const history = Array.isArray(state.history) ? state.history : [];
    const index = typeof state.historyIndex === 'number' ? state.historyIndex : -1;
    return {
      hasDocument: Boolean(state.sourceCanvas),
      hasUndo: index > 0,
      hasRedo: index >= 0 && index < history.length - 1,
      hasPipeline: Array.isArray(state.pipeline) && state.pipeline.length > 0,
      page: String(state.page || ''),
      hasMask: (Array.isArray(state.masks) && state.masks.length > 0) || Boolean(state.activeMaskId),
      recent: []
    };
  }

  /* Запасной вариант для вызовов без ctx: состояние берём у приложения. */
  function defaultCtx() {
    return contextFromApp(root.DSAPP && root.DSAPP.state);
  }

  /* ------------------------------------------------------------- нечёткий поиск */
  /* Оценка вхождения token в text как subsequence. Возвращает null, если
   * символы не складываются. Числа — «внутри вида»: title и hint сравниваются
   * в разных весовых полосах, поэтому смешивать их нельзя. */
  function subsequence(text, token) {
    let ti = 0;
    let first = -1;
    let prev = -2;
    let score = 0;
    let gaps = 0;
    let edge = 0;
    let run = 0;
    for (let i = 0; i < text.length && ti < token.length; i += 1) {
      if (text.charAt(i) !== token.charAt(ti)) continue;
      if (first < 0) first = i;
      if (prev === i - 1) {
        run += 1;
        score += 4 + run * 2;
      } else {
        run = 0;
        score += 1;
        if (prev >= 0) gaps += i - prev - 1;
      }
      if (i === 0 || WORD_EDGE.test(text.charAt(i - 1))) {
        edge += 1;
        score += 12;
      }
      prev = i;
      ti += 1;
    }
    if (ti < token.length) return null;
    score -= gaps * 3;
    if (first === 0) score += 20;
    score -= Math.max(0, text.length - token.length) * 0.2;
    return { score, first, edge, gaps };
  }

  /* Синонимы в hint пишутся через запятую: «палитра, палитры, цвета». Целый
   * синоним-слово считается точным попаданием — он сильнее совпадения в
   * названии, иначе «палитра» вела бы в эффект «Палитра», а не в модуль. */
  function aliasWords(hint) {
    const words = [];
    normalizeText(hint).split(/[,;\n]+/).forEach((alias) => {
      alias.split(/\s+/).forEach((word) => {
        if (word) words.push(word);
      });
    });
    return words;
  }

  /* Совпадение запроса с командой. Все слова запроса обязаны найтись (в
   * названии или в синонимах). Полосы: 3 — точный синоним, 2 — название,
   * 1 — подстрока в синонимах; внутри полосы — свои баллы и штрафы. */
  function matchCommand(command, query) {
    if (!command) return null;
    const q = normalizeText(query).trim();
    if (!q) return null;
    const title = normalizeText(command.title);
    const hint = normalizeText(command.hint);
    const words = aliasWords(hint);
    const tokens = q.split(/\s+/).filter(Boolean);
    let score = 0;
    let bestRank = 0;
    let reason = 'hint';
    for (let i = 0; i < tokens.length; i += 1) {
      const token = tokens[i];
      const aliasAt = words.indexOf(token);
      const inTitle = subsequence(title, token);
      const inHint = aliasAt < 0 ? subsequence(hint, token) : null;
      let part = 0;
      let rank = 0;
      let why = 'hint';
      if (aliasAt >= 0) {
        rank = 3;
        part = 2000 + 40 - Math.min(39, aliasAt);
        why = 'hint';
      } else if (inTitle) {
        rank = 2;
        part = 1000 + inTitle.score;
        why = 'title';
      } else if (inHint) {
        /* Подстрока в синонимах — самая слабая полоса: пускаем только
         * «якорные» совпадения (с начала слова и без длинных разрывов),
         * иначе «палитра» вытягивала бы «Инспектор» по буквам. */
        if (inHint.edge < 1 || inHint.gaps > 4) return null;
        rank = 1;
        part = 500 + inHint.score;
        why = 'hint';
      } else {
        return null;
      }
      score += part;
      if (rank > bestRank) {
        bestRank = rank;
        reason = why;
      }
    }
    if (title === q) score += 80;
    else if (title.indexOf(q) === 0) score += 40;
    return { score: Math.round(score * 100) / 100, reason };
  }

  function compareRows(a, b) {
    if (a.enabled !== b.enabled) return a.enabled ? -1 : 1;
    if (b.score !== a.score) return b.score - a.score;
    const titleCmp = String(a.command.title).localeCompare(String(b.command.title), 'ru');
    if (titleCmp) return titleCmp;
    return String(a.command.id).localeCompare(String(b.command.id));
  }

  /* Отбор и сортировка. Возвращает [{command, score, reason, matched, enabled}]:
   * reason — причина недоступности (пустая у доступных), matched — чем команда
   * попала в список ('recent' | 'popular' | 'title' | 'hint'). */
  function filterCommands(commands, query, ctx) {
    const list = Array.isArray(commands) ? commands : [];
    const normalized = normalizeCtx(ctx);
    const q = normalizeText(query).trim();
    const rows = [];
    list.forEach((command) => {
      if (!command || !command.id) return;
      const enabled = typeof command.enabled === 'function' ? Boolean(command.enabled(normalized)) : true;
      const reason = enabled
        ? ''
        : String((typeof command.disabledReason === 'function' ? command.disabledReason(normalized) : '') || 'Недоступно');
      let score = 0;
      let matched = 'popular';
      if (!q) {
        const recentAt = normalized.recent.indexOf(String(command.id));
        if (recentAt >= 0) {
          score = 1000 - recentAt * 5;
          matched = 'recent';
        } else {
          const categoryAt = CATEGORY_ORDER.indexOf(command.category);
          score = 500 - (categoryAt < 0 ? CATEGORY_ORDER.length : categoryAt) * 10 + (Number(command.weight) || 0);
          matched = 'popular';
        }
      } else {
        const match = matchCommand(command, q);
        if (!match) return;
        score = match.score;
        matched = match.reason;
      }
      rows.push({ command, score, reason, matched, enabled });
    });
    rows.sort(compareRows);
    const ready = rows.filter((row) => row.enabled).slice(0, MAX_RESULTS);
    const blocked = rows.filter((row) => !row.enabled).slice(0, MAX_DISABLED);
    return ready.concat(blocked).map((row) => ({
      command: row.command,
      score: row.score,
      reason: row.reason,
      matched: row.matched,
      enabled: row.enabled
    }));
  }

  function readRecent(store) {
    if (!store || typeof store.getItem !== 'function') return [];
    try {
      const raw = store.getItem(RECENT_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      if (!Array.isArray(parsed)) return [];
      return parsed.map((id) => String(id)).filter(Boolean).slice(0, MAX_RECENT);
    } catch (error) {
      return [];
    }
  }

  function writeRecent(store, ids) {
    const list = [];
    (Array.isArray(ids) ? ids : []).forEach((id) => {
      const value = String(id == null ? '' : id);
      if (value && list.indexOf(value) < 0) list.push(value);
    });
    const cut = list.slice(0, MAX_RECENT);
    if (store && typeof store.setItem === 'function') {
      try {
        store.setItem(RECENT_KEY, JSON.stringify(cut));
      } catch (error) {
        /* приватный режим: недавние живут до перезагрузки */
      }
    }
    return cut;
  }

  function pushRecent(store, id) {
    return writeRecent(store, [String(id == null ? '' : id)].concat(readRecent(store)));
  }

  /* --------------------------------------------------------- команды приложения */
  function say(message, isError) {
    const S = root.DSSTUDIO;
    if (S && typeof S.announce === 'function') S.announce(message, Boolean(isError));
    else if (S && typeof S.toast === 'function') S.toast(message, isError ? 'err' : 'ok');
  }

  function clickButton(id) {
    const doc = root.document;
    if (!doc || typeof doc.getElementById !== 'function') return false;
    const node = doc.getElementById(id);
    if (!node || node.disabled === true) return false;
    if (typeof node.click !== 'function') return false;
    node.click();
    return true;
  }

  function app() {
    return root.DSAPP || null;
  }

  /* Добавление эффекта шагом стека. Порядок как в контракте: push, выделение,
   * история, перерисовка панелей, полный рендер. */
  function addEffectStep(effectId) {
    const A = root.DSA;
    const APP = app();
    if (!A || !APP || !APP.state || typeof APP.makeStep !== 'function') {
      say('Движок эффектов не загрузился', true);
      return false;
    }
    if (A.hasEffect && !A.hasEffect(effectId)) {
      say('Неизвестный эффект: ' + effectId, true);
      return false;
    }
    const step = APP.makeStep(effectId, A.defaults(effectId));
    APP.state.pipeline.push(step);
    APP.state.selected = step.uid;
    if (typeof APP.pushHistory === 'function') APP.pushHistory();
    if (typeof APP.refreshAfterPipeline === 'function') APP.refreshAfterPipeline();
    if (typeof APP.scheduleRender === 'function') APP.scheduleRender('full');
    if (typeof APP.updateActions === 'function') APP.updateActions();
    const label = A.effects && A.effects[effectId] ? A.effects[effectId].name : effectId;
    say('Шаг добавлен: ' + label);
    return true;
  }

  function applyPresetKey(key) {
    const APP = app();
    if (!APP || typeof APP.applyPreset !== 'function') return false;
    APP.applyPreset(key);
    return true;
  }

  function setPageName(page) {
    const APP = app();
    if (!APP || typeof APP.setPage !== 'function') return false;
    APP.setPage(page);
    return true;
  }

  function runSafely(label, fn) {
    try {
      return fn();
    } catch (error) {
      say(label + ' не выполнено: ' + (error && error.message ? error.message : error), true);
      return false;
    }
  }

  function openModuleSafely(label, openFn) {
    return runSafely(label, () => {
      if (typeof openFn !== 'function') {
        say(label + ' не подключён', true);
        return false;
      }
      openFn();
      return true;
    });
  }

  /* ctx нужен только на шаге отбора: enabled(ctx)/disabledReason(ctx) вызываются
   * в filterCommands. Параметр оставлен в подписи по контракту каркаса. */
  function buildCommands(ctx) {
    const commands = [];
    const A = root.DSA;
    const APP = app();
    const needImage = (value) => Boolean(value.hasDocument);

    /* эффекты: весь реестр, название — из algorithms.js */
    if (A && Array.isArray(A.effectIds) && A.effects) {
      A.effectIds.forEach((effectId) => {
        const def = A.effects[effectId] || {};
        commands.push({
          id: 'effect:' + effectId,
          title: String(def.name || effectId),
          hint: [String(effectId).replace(/\./g, ' '), def.category || '', 'эффект'].join(' '),
          category: 'Эффекты',
          shortcut: '',
          enabled: needImage,
          disabledReason: () => 'Нет изображения',
          run: () => addEffectStep(effectId)
        });
      });
    }

    /* пресеты: встроенные и свои из allPresets() */
    if (APP && typeof APP.allPresets === 'function') {
      let presets = {};
      try {
        presets = APP.allPresets() || {};
      } catch (error) {
        presets = {};
      }
      Object.keys(presets).forEach((key) => {
        const preset = presets[key] || {};
        commands.push({
          id: 'preset:' + key,
          title: String(preset.label || key),
          hint: [String(key).replace(/[:_]/g, ' '), preset.category || '', 'пресет'].join(' '),
          category: 'Пресеты',
          shortcut: '',
          enabled: needImage,
          disabledReason: () => 'Нет изображения',
          run: () => applyPresetKey(key)
        });
      });
    }

    /* документ */
    commands.push({
      id: 'doc.undo',
      title: 'Отменить',
      hint: 'undo отмена шаг назад ctrl z',
      category: 'Документ',
      shortcut: 'Ctrl+Z',
      weight: 40,
      enabled: (value) => value.hasUndo,
      disabledReason: () => 'Нечего отменять',
      run: () => {
        if (clickButton('undoBtn')) return true;
        if (!APP || typeof APP.restoreHistory !== 'function' || !APP.state) return false;
        const index = APP.state.historyIndex;
        if (!(index > 0)) return false;
        APP.restoreHistory(index - 1);
        return true;
      }
    });
    commands.push({
      id: 'doc.redo',
      title: 'Повторить',
      hint: 'redo повтор вперёд ctrl shift z',
      category: 'Документ',
      shortcut: 'Ctrl+Shift+Z',
      weight: 35,
      enabled: (value) => value.hasRedo,
      disabledReason: () => 'Нечего повторять',
      run: () => {
        if (clickButton('redoBtn')) return true;
        if (!APP || typeof APP.restoreHistory !== 'function' || !APP.state) return false;
        const index = APP.state.historyIndex;
        const total = Array.isArray(APP.state.history) ? APP.state.history.length : 0;
        if (!(index >= 0 && index < total - 1)) return false;
        APP.restoreHistory(index + 1);
        return true;
      }
    });
    commands.push({
      id: 'doc.save',
      title: 'Сохранить проект',
      hint: 'save проект файл dstudio сохранить',
      category: 'Документ',
      shortcut: '',
      weight: 30,
      enabled: () => true,
      disabledReason: () => '',
      run: () => Boolean(APP && typeof APP.saveProject === 'function' && APP.saveProject())
    });
    commands.push({
      id: 'doc.open',
      title: 'Открыть изображение',
      hint: 'open файл картинка загрузить ctrl o',
      category: 'Документ',
      shortcut: 'Ctrl+O',
      weight: 20,
      enabled: () => true,
      disabledReason: () => '',
      run: () => clickButton('openBtn')
    });
    commands.push({
      id: 'doc.export',
      title: 'Экспорт PNG',
      hint: 'export png сохранить скачать результат ctrl e',
      category: 'Документ',
      shortcut: 'Ctrl+E',
      weight: 10,
      enabled: needImage,
      disabledReason: () => 'Нет изображения',
      run: () => clickButton('exportBtn')
    });
    commands.push({
      id: 'doc.sample',
      title: 'Открыть пример',
      hint: 'пример sample демо показать',
      category: 'Документ',
      shortcut: '',
      weight: -10,
      enabled: () => true,
      disabledReason: () => '',
      run: () => Boolean(APP && typeof APP.openSample === 'function' && APP.openSample())
    });

    /* вид */
    commands.push({
      id: 'view.fit',
      title: 'Вписать в окно',
      hint: 'fit вписать масштаб окно',
      category: 'Вид',
      shortcut: 'F',
      enabled: needImage,
      disabledReason: () => 'Нет изображения',
      run: () => clickButton('fitBtn') || Boolean(APP && typeof APP.resetZoom === 'function' && APP.resetZoom())
    });
    commands.push({
      id: 'view.zoom100',
      title: 'Масштаб 1:1',
      hint: 'zoom масштаб 100 один к одному',
      category: 'Вид',
      shortcut: 'Ctrl+1',
      enabled: needImage,
      disabledReason: () => 'Нет изображения',
      run: () => {
        if (clickButton('zoom100Btn')) return true;
        if (!APP || !APP.state) return false;
        APP.state.zoom = 1;
        if (typeof APP.applyZoom === 'function') APP.applyZoom();
        return true;
      }
    });
    commands.push({
      id: 'view.inspector',
      title: 'Инспектор',
      hint: 'inspector панель инспектор скрыть показать',
      category: 'Вид',
      shortcut: '',
      enabled: () => true,
      disabledReason: () => '',
      run: () => clickButton('panelBtn')
    });
    if (root.DSPRO && typeof root.DSPRO.toggleFocus === 'function') {
      commands.push({
        id: 'view.focus',
        title: 'Фокус-режим',
        hint: 'focus фокус режим f11',
        category: 'Вид',
        shortcut: 'F11',
        enabled: () => true,
        disabledReason: () => '',
        run: () => openModuleSafely('Фокус-режим', root.DSPRO.toggleFocus)
      });
    }
    commands.push({
      id: 'view.compare',
      title: 'Сравнение до/после',
      hint: 'сравнение compare до после оригинал c',
      category: 'Вид',
      shortcut: 'C',
      enabled: needImage,
      disabledReason: () => 'Нет изображения',
      run: () => clickButton('compareChk')
    });

    /* страницы */
    commands.push({
      id: 'page.params',
      title: 'Параметры',
      hint: 'параметры params настройки шага страница',
      category: 'Страницы',
      shortcut: '',
      enabled: () => true,
      disabledReason: () => '',
      run: () => setPageName('params')
    });
    commands.push({
      id: 'page.library',
      title: 'Эффекты',
      hint: 'эффекты library библиотека эффектов страница',
      category: 'Страницы',
      shortcut: '',
      enabled: () => true,
      disabledReason: () => '',
      run: () => setPageName('library')
    });
    commands.push({
      id: 'page.pipeline',
      title: 'Стек',
      hint: 'стек pipeline шаги очереди слои',
      category: 'Страницы',
      shortcut: '',
      enabled: () => true,
      disabledReason: () => '',
      run: () => setPageName('pipeline')
    });
    commands.push({
      id: 'page.mask',
      title: 'Маски',
      hint: 'маски mask страница контуры',
      category: 'Страницы',
      shortcut: '',
      enabled: () => true,
      disabledReason: () => '',
      run: () => setPageName('mask')
    });

    /* модули 2.6: только подключённые прямо сейчас */
    const L = root.DSA_LOOKLAB;
    if (L && typeof L.open === 'function') {
      commands.push({
        id: 'module:look-lab',
        title: 'Look Lab',
        hint: 'looklab лаборатория, образов, варианты',
        category: 'Модули',
        shortcut: '',
        weight: 30,
        enabled: needImage,
        disabledReason: () => 'Нет изображения',
        run: () => openModuleSafely('Look Lab', L.open)
      });
    }
    const PL = root.DSA_PALETTE_LAB;
    if (PL && typeof PL.open === 'function') {
      commands.push({
        id: 'module:palette-lab',
        title: 'Palette Lab',
        hint: 'палитра, палитры, цвета, smart palette lab цвет',
        category: 'Модули',
        shortcut: '',
        weight: 25,
        enabled: needImage,
        disabledReason: () => 'Нет изображения',
        run: () => openModuleSafely('Palette Lab', PL.open)
      });
    }
    /* Кистевая маска экспортируется как DSA_MASK_BRUSH (файл mask-brush.js);
     * старое имя DSA_MASK_STUDIO оставлено запасным, чтобы модуль не пропадал
     * из палитры, если его переименуют обратно. */
    const MS = root.DSA_MASK_BRUSH || root.DSA_MASK_STUDIO;
    if (MS && typeof MS.open === 'function') {
      commands.push({
        id: 'module:mask-studio',
        title: 'Brush Mask Studio',
        hint: 'маски, кисти, mask studio, маска',
        category: 'Модули',
        shortcut: '',
        weight: 10,
        enabled: needImage,
        disabledReason: () => 'Нет изображения',
        run: () => openModuleSafely('Brush Mask Studio', MS.open)
      });
    }
    const SH = root.DSA_SHOWCASE;
    if (SH && typeof SH.open === 'function') {
      commands.push({
        id: 'module:showcase',
        title: 'Showcase',
        hint: 'showcase, витрина, постер, раскладка, шоукейс',
        category: 'Модули',
        shortcut: '',
        weight: 8,
        enabled: needImage,
        disabledReason: () => 'Нет изображения',
        run: () => openModuleSafely('Showcase', SH.open)
      });
    }
    const START = root.DSA_START;
    if (START && typeof START.show === 'function') {
      commands.push({
        id: 'module:start-screen',
        title: 'Стартовый экран',
        hint: 'старт, start screen, демо, недавние, подсказки',
        category: 'Модули',
        shortcut: '',
        weight: 6,
        enabled: () => true,
        disabledReason: () => '',
        run: () => openModuleSafely('Стартовый экран', () => START.show({ announce: true }))
      });
    }
    const SS = root.DSA_SNAPSHOTS;
    if (SS && typeof SS.open === 'function') {
      commands.push({
        id: 'module:snapshots',
        title: 'Снимки',
        hint: 'снимки, snapshots, состояния, версии',
        category: 'Модули',
        shortcut: '',
        weight: 5,
        enabled: () => true,
        disabledReason: () => '',
        run: () => openModuleSafely('Снимки', SS.open)
      });
    }
    const S = root.DSSTUDIO;
    if (S && typeof S.launch === 'function') {
      commands.push({
        id: 'module:studio',
        title: 'Студия 2.6',
        hint: 'студия, studio, центр модулей',
        category: 'Модули',
        shortcut: '',
        weight: 20,
        enabled: () => true,
        disabledReason: () => '',
        run: () => openModuleSafely('Студия', S.launch)
      });
    }

    /* настройки */
    commands.push({
      id: 'settings.lang',
      title: 'Переключить язык',
      hint: 'язык, language, ru, en, english',
      category: 'Настройки',
      shortcut: '',
      enabled: () => true,
      disabledReason: () => '',
      run: () => clickButton('langBtn')
    });
    commands.push({
      id: 'settings.help',
      title: 'Справка',
      hint: 'справка, помощь, help, горячие клавиши',
      category: 'Настройки',
      shortcut: 'F1',
      enabled: () => true,
      disabledReason: () => '',
      run: () => clickButton('helpBtn')
    });

    return commands;
  }

  /* -------------------------------------------------------------------- API */
  const api = {
    RECENT_KEY,
    MAX_RESULTS,
    MAX_DISABLED,
    MAX_RECENT,
    CATEGORY_ORDER,
    normalizeText,
    normalizeCtx,
    contextFromApp,
    subsequence,
    aliasWords,
    matchCommand,
    filterCommands,
    buildCommands,
    readRecent,
    writeRecent,
    pushRecent,
    addEffectStep
  };

  if (typeof root.document === 'undefined' || !root.document) {
    root.DSA_CMDPAL = api;
    return;
  }

  registerTranslations();

  /* ---------------------------------------------------------------------- UI */
  const doc = root.document;
  let instance = null;

  function studio() {
    return root.DSSTUDIO || null;
  }

  function storage() {
    try {
      return root.localStorage || null;
    } catch (error) {
      return null;
    }
  }

  function currentContext() {
    const APP = app();
    const ctx = contextFromApp(APP && APP.state);
    ctx.recent = readRecent(storage());
    return ctx;
  }

  function remember(commandId) {
    return pushRecent(storage(), commandId);
  }

  const STYLE = `
.app-dialog.cmd-pal {
  width: min(680px, calc(100vw - 24px));
  max-width: none;
  max-height: min(72vh, 640px);
  margin: 9vh auto auto;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 0;
  overflow: hidden;
  border: 1px solid var(--ds-line);
  border-radius: var(--ds-r-lg);
  background: var(--ds-paper);
  color: var(--ds-ink);
  box-shadow: var(--ds-shadow-3);
}
.app-dialog.cmd-pal[open] { display: flex; }
.app-dialog.cmd-pal::backdrop {
  background: rgba(31, 21, 25, .38);
  backdrop-filter: blur(2px);
}
.cmd-pal-title {
  position: absolute;
  width: 1px;
  height: 1px;
  margin: -1px;
  padding: 0;
  overflow: hidden;
  clip: rect(0 0 0 0);
  white-space: nowrap;
  border: 0;
}
.cmd-pal-head {
  display: flex;
  align-items: center;
  gap: var(--ds-4);
  padding: var(--ds-4) var(--ds-5);
  border-bottom: 1px solid var(--ds-line-soft);
  background: linear-gradient(180deg, var(--ds-paper), var(--ds-paper-2));
  flex: 0 0 auto;
}
.cmd-pal-mark {
  color: var(--ds-ink-3);
  font: 600 var(--ds-fs-md) / 1 var(--ds-mono);
  flex: 0 0 auto;
}
.cmd-pal-input {
  flex: 1 1 auto;
  min-width: 0;
  height: var(--h-ctl);
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--ds-ink);
  font: 500 var(--ds-fs-lg) / 1.2 var(--ds-font);
  appearance: none;
}
.cmd-pal-input::placeholder { color: var(--ds-ink-3); }
.cmd-pal-input::-webkit-search-cancel-button,
.cmd-pal-input::-webkit-search-decoration {
  -webkit-appearance: none;
  appearance: none;
  display: none;
}
.cmd-pal-input:focus,
.cmd-pal-input:focus-visible { outline: none; box-shadow: none; }
.cmd-pal-esc {
  flex: 0 0 auto;
  border: 1px solid var(--ds-line);
  border-radius: var(--ds-r-xs);
  padding: 1px 6px;
  font: 600 var(--ds-fs-2xs) / 1.6 var(--ds-mono);
  color: var(--ds-ink-3);
}
.cmd-pal-list {
  flex: 1 1 auto;
  min-height: 0;
  max-height: min(56vh, 520px);
  margin: 0;
  padding: var(--ds-2) 0;
  list-style: none;
  overflow-y: auto;
  overscroll-behavior: contain;
}
.cmd-pal-row {
  display: flex;
  align-items: center;
  gap: var(--ds-3);
  min-height: 36px;
  padding: var(--ds-2) var(--ds-5);
  cursor: pointer;
  border-left: 2px solid transparent;
}
.cmd-pal-row.is-active {
  background: var(--ds-rose-soft);
  border-left-color: var(--ds-rose);
}
.cmd-pal-row.is-off { cursor: default; color: var(--ds-ink-3); }
.cmd-pal-row.is-off.is-active { background: var(--ds-paper-3); border-left-color: var(--ds-line-control); }
.cmd-pal-name {
  font: 500 var(--ds-fs-md) / 1.3 var(--ds-font);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  flex: 1 1 auto;
  min-width: 0;
}
.cmd-pal-cat {
  flex: 0 0 auto;
  color: var(--ds-ink-3);
  font: var(--ds-fs-xs) / 1.3 var(--ds-font);
  white-space: nowrap;
}
.cmd-pal-why {
  flex: 0 0 auto;
  color: var(--ds-warning);
  font: var(--ds-fs-xs) / 1.3 var(--ds-font);
  white-space: nowrap;
}
.cmd-pal-key {
  flex: 0 0 auto;
  border: 1px solid var(--ds-line);
  border-bottom-width: 2px;
  border-radius: var(--ds-r-xs);
  padding: 0 4px;
  background: var(--ds-paper-2);
  font: 600 var(--ds-fs-2xs) / 1.7 var(--ds-mono);
  color: var(--ds-ink-2);
  white-space: nowrap;
}
.cmd-pal-empty {
  padding: var(--ds-7) var(--ds-6);
  color: var(--ds-ink-2);
  text-align: center;
  font: var(--ds-fs-sm) / var(--ds-lh) var(--ds-font);
}
.cmd-pal-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--ds-4);
  padding: var(--ds-2) var(--ds-5);
  border-top: 1px solid var(--ds-line-soft);
  background: var(--ds-paper-2);
  color: var(--ds-ink-3);
  font: var(--ds-fs-xs) / var(--ds-lh) var(--ds-font);
  flex: 0 0 auto;
  min-height: 32px;
}
.cmd-pal-count { font-variant-numeric: tabular-nums; white-space: nowrap; }
@media (max-width: 760px) {
  .app-dialog.cmd-pal {
    width: calc(100vw - 16px);
    max-height: 78vh;
    margin: 5vh auto auto;
    border-radius: var(--ds-r-lg);
    border-bottom: 1px solid var(--ds-line);
  }
  .cmd-pal-row { min-height: 44px; padding: 6px 14px; }
  .cmd-pal-input { min-height: 44px; font-size: 16px; }
  .cmd-pal-list { max-height: min(58vh, 460px); }
  .cmd-pal-cat { display: none; }
}
@media (prefers-reduced-motion: no-preference) {
  .app-dialog.cmd-pal { animation: cmd-pal-in .14s var(--ds-ease-out) both; }
}
@keyframes cmd-pal-in {
  from { opacity: 0; transform: translateY(-6px); }
  to { opacity: 1; transform: none; }
}
`;

  function open() {
    const S = studio();
    if (!S) return null;
    if (instance && instance.dialog.open) {
      instance.input.focus();
      return instance;
    }
    /* Событие close приходит задачей, а не синхронно: закрытая копия может
     * ещё висеть в DOM. Убираем её, чтобы не осталось двух диалогов. */
    Array.prototype.slice.call(doc.querySelectorAll('dialog.cmd-pal')).forEach((node) => {
      if (!node.open) node.remove();
    });
    S.css('cmd-palette', STYLE);

    const lastFocus = doc.activeElement;
    const dialog = S.el('dialog', {
      class: 'app-dialog cmd-pal',
      'aria-labelledby': 'cmdPalTitle',
      'aria-modal': 'true',
      dataset: { s26workspace: 'command-palette' }
    });
    const input = S.el('input', {
      id: 'cmdPalInput',
      class: 'cmd-pal-input',
      type: 'search',
      role: 'combobox',
      autocomplete: 'off',
      spellcheck: 'false',
      'aria-expanded': 'true',
      'aria-controls': 'cmdPalList',
      'aria-autocomplete': 'list',
      placeholder: tr('Команда, эффект или пресет'),
      'aria-label': tr('Поиск команды')
    });
    const list = S.el('ul', {
      id: 'cmdPalList',
      class: 'cmd-pal-list',
      role: 'listbox',
      'aria-label': tr('Команды')
    });
    const empty = S.el('div', {
      class: 'cmd-pal-empty',
      role: 'status',
      text: tr('Ничего не найдено — попробуйте другое слово')
    });
    const count = S.el('span', { class: 'cmd-pal-count' });
    const head = S.el('div', { class: 'cmd-pal-head' }, [
      S.el('span', { class: 'cmd-pal-mark', 'aria-hidden': 'true', text: '›' }),
      input,
      S.el('kbd', { class: 'cmd-pal-esc', text: 'Esc' })
    ]);
    const foot = S.el('div', { class: 'cmd-pal-foot' }, [
      S.el('span', { text: tr('↑↓ — выбор, Enter — выполнить, Esc — закрыть') }),
      count
    ]);
    dialog.appendChild(head);
    dialog.appendChild(list);
    dialog.appendChild(empty);
    dialog.appendChild(foot);
    const title = S.el('h2', { id: 'cmdPalTitle', class: 'cmd-pal-title', text: tr('Палитра команд') });
    dialog.appendChild(title);

    const view = {
      dialog,
      input,
      list,
      empty,
      count,
      rows: [],
      activeIndex: 0,
      lastFocus,
      close() {
        if (dialog.open) dialog.close();
      }
    };
    instance = view;

    function paint() {
      const nodes = list.children;
      for (let i = 0; i < nodes.length; i += 1) {
        const node = nodes[i];
        const active = i === view.activeIndex;
        node.classList.toggle('is-active', active);
        node.setAttribute('aria-selected', active ? 'true' : 'false');
        if (active) {
          input.setAttribute('aria-activedescendant', node.id);
          if (node.scrollIntoView) node.scrollIntoView({ block: 'nearest' });
        }
      }
      if (!nodes.length) input.removeAttribute('aria-activedescendant');
    }

    function setActive(index) {
      const total = view.rows.length;
      if (!total) {
        view.activeIndex = 0;
        return;
      }
      const next = ((index % total) + total) % total;
      if (next === view.activeIndex) return;
      view.activeIndex = next;
      paint();
    }

    function move(delta) {
      setActive(view.activeIndex + delta);
    }

    function runRow(index) {
      const row = view.rows[index];
      if (!row) return;
      if (!row.enabled) {
        S.toast(tr(row.reason || 'Недоступно'), 'err');
        return;
      }
      remember(row.command.id);
      view.close();
      setTimeout(() => {
        try {
          row.command.run();
        } catch (error) {
          S.toast('Команда не выполнена: ' + (error && error.message ? error.message : error), 'err');
          if (root.console) root.console.error(error);
        }
      }, 0);
    }

    function rowNode(row, index) {
      const node = S.el('li', {
        class: 'cmd-pal-row' + (row.enabled ? '' : ' is-off'),
        id: 'cmdPalOpt' + index,
        role: 'option',
        'aria-selected': 'false',
        'aria-disabled': row.enabled ? 'false' : 'true'
      }, [
        S.el('span', { class: 'cmd-pal-name', text: tr(row.command.title) }),
        S.el('span', { class: 'cmd-pal-cat', text: tr(row.command.category || '') }),
        row.enabled ? null : S.el('span', { class: 'cmd-pal-why', text: tr(row.reason || 'Недоступно') }),
        row.command.shortcut ? S.el('kbd', { class: 'cmd-pal-key', text: row.command.shortcut }) : null
      ]);
      node.addEventListener('click', () => runRow(index));
      node.addEventListener('mousemove', () => setActive(index));
      return node;
    }

    function refresh() {
      const ctx = currentContext();
      const all = api.buildCommands(ctx);
      const rows = api.filterCommands(all, input.value, ctx);
      view.rows = rows;
      list.textContent = '';
      rows.forEach((row, index) => list.appendChild(rowNode(row, index)));
      const hasRows = rows.length > 0;
      list.hidden = !hasRows;
      empty.hidden = hasRows;
      count.textContent = hasRows ? tr(rows.length + ' из ' + all.length) : '0';
      let start = rows.findIndex((row) => row.enabled);
      if (start < 0) start = 0;
      view.activeIndex = start;
      paint();
    }

    input.addEventListener('input', refresh);
    input.addEventListener('keydown', (event) => {
      const key = event.key;
      if (key === 'ArrowDown') {
        event.preventDefault();
        move(1);
        return;
      }
      if (key === 'ArrowUp') {
        event.preventDefault();
        move(-1);
        return;
      }
      if (key === 'Home') {
        event.preventDefault();
        setActive(0);
        return;
      }
      if (key === 'End') {
        event.preventDefault();
        setActive(view.rows.length - 1);
        return;
      }
      if (key === 'Tab') {
        // Tab не уводит фокус из поля: он листает строки, как ↑↓.
        event.preventDefault();
        move(event.shiftKey ? -1 : 1);
        return;
      }
      if (key === 'Enter') {
        event.preventDefault();
        runRow(view.activeIndex);
        return;
      }
      if (key === 'Escape') {
        event.preventDefault();
        view.close();
      }
    });

    dialog.addEventListener('cancel', (event) => {
      event.preventDefault();
      view.close();
    });
    dialog.addEventListener('click', (event) => {
      if (event.target !== dialog) return;
      const rect = dialog.getBoundingClientRect();
      const inside = event.clientX >= rect.left && event.clientX <= rect.right
        && event.clientY >= rect.top && event.clientY <= rect.bottom;
      if (!inside) view.close();
    });
    dialog.addEventListener('close', () => {
      if (instance === view) instance = null;
      if (lastFocus && lastFocus.isConnected !== false && typeof lastFocus.focus === 'function') {
        lastFocus.focus();
      }
      dialog.remove();
    });

    doc.body.appendChild(dialog);
    if (typeof dialog.showModal === 'function') dialog.showModal();
    else dialog.setAttribute('open', '');
    refresh();
    input.focus();
    return view;
  }

  root.DSA_CMDPAL = Object.assign(api, { open });

  if (root.DSSTUDIO && typeof root.DSSTUDIO.registerModule === 'function') {
    root.DSSTUDIO.registerModule({
      id: 'command-palette',
      title: 'Команды',
      description: 'Поиск действий, эффектов, пресетов и модулей — Ctrl+K',
      icon: '⌘',
      order: 5,
      open
    });
  }
})(typeof self !== 'undefined' ? self : this);
