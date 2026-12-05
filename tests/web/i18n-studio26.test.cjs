'use strict';

/*
 * i18n модулей 2.6: полнота словаря docs/app/i18n-studio26.js.
 *
 * Проверяется без DOM — исходники разбираются точечно:
 *  1) каждый кириллический строковый литерал из восьми модулей 2.6 покрыт
 *     словарём i18n-studio26.js, его шаблоном, словарём 2.5 (i18n-app.js,
 *     i18n-modules.js, docs/i18n.js), словарём стартового экрана
 *     (EN_STRINGS внутри start-screen.js) либо внесён в ALLOWLIST с причиной;
 *  2) в словаре нет дубликатов ключей, пустых значений и ключ = значение
 *     (кроме технических терминов);
 *  3) ни один ключ словаря не спорит с готовым переводом 2.5;
 *  4) каждый шаблон компилируется и не ловит пустую строку;
 *  5) собранные строки (SAMPLES — то, что реально попадает в DOM) переводятся
 *     целиком: в результате не остаётся кириллицы;
 *  6) фрагменты склейки из ALLOWLIST действительно участвуют в этих сборках;
 *  7) известные ограничения (KNOWN_LIMITS) ведут себя ровно так, как описано
 *     в отчёте: их не исправить правкой словаря, нужна правка модуля.
 *
 *   node tests/web/i18n-studio26.test.cjs
 */
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');

const root = path.join(__dirname, '..', '..');
const appDir = path.join(root, 'docs', 'app');
const CYRILLIC = /[\u0400-\u04FF]/;
const MODULES = [
  'studio26.js',
  'look-lab.js',
  'palette-lab.js',
  'mask-brush.js',
  'cmd-palette.js',
  'start-screen.js',
  'snapshots.js',
  'showcase.js'
];

const passes = [];
const failures = [];
function check(name, fn) {
  try {
    fn();
    passes.push(name);
    console.log(`ok   ${name}`);
  } catch (error) {
    failures.push({ name, message: error.message });
    console.error(`FAIL ${name} — ${error.message}`);
  }
}

/* --------------------------------------------------------------- разбор кода */

/* Строковые литералы с кириллицей: одинарные, двойные, шаблоны (включая
 * выражения внутри ${...}). Комментарии и регулярки пропускаются — иначе
 * кавычки внутри /.../ рвут разбор. */
function literals(source) {
  const out = [];
  let i = 0;
  let line = 1;
  let prev = '';
  const n = source.length;
  const REGEX_PREV = new Set(['(', ',', '=', ':', '[', '!', '&', '|', '?', '{', '}', ';', '+', '-', '*', '%', '~', '^', '<', '>', '\n', '']);
  while (i < n) {
    const ch = source[i];
    if (ch === '\n') { line += 1; i += 1; prev = '\n'; continue; }
    if (ch === '/' && source[i + 1] === '/') {
      while (i < n && source[i] !== '\n') i += 1;
      continue;
    }
    if (ch === '/' && source[i + 1] === '*') {
      i += 2;
      while (i < n && !(source[i] === '*' && source[i + 1] === '/')) { if (source[i] === '\n') line += 1; i += 1; }
      i += 2;
      continue;
    }
    if (ch === '/' && REGEX_PREV.has(prev)) {
      i += 1;
      let inClass = false;
      while (i < n) {
        const c = source[i];
        if (c === '\\') { i += 2; continue; }
        if (c === '[') inClass = true;
        else if (c === ']') inClass = false;
        else if (c === '/' && !inClass) { i += 1; break; }
        else if (c === '\n') line += 1;
        i += 1;
      }
      while (i < n && /[a-z]/.test(source[i])) i += 1;
      prev = 'r';
      continue;
    }
    if (ch === '"' || ch === "'" || ch === '`') {
      const quote = ch;
      const startLine = line;
      let value = '';
      let hasHole = false;
      i += 1;
      while (i < n) {
        const c = source[i];
        if (c === '\\') {
          const esc = source[i + 1];
          if (esc === 'n') value += '\n';
          else if (esc === 't') value += '\t';
          else value += esc;
          i += 2;
          continue;
        }
        if (c === quote) { i += 1; break; }
        if (quote === '`' && c === '$' && source[i + 1] === '{') {
          hasHole = true;
          const holeLine = line;
          const start = i + 2;
          let depth = 1;
          i += 2;
          while (i < n && depth > 0) {
            if (source[i] === '\n') line += 1;
            if (source[i] === '{') depth += 1;
            else if (source[i] === '}') depth -= 1;
            i += 1;
          }
          literals(source.slice(start, i - 1)).forEach((found) => {
            out.push({ line: holeLine + found.line - 1, value: found.value, hasHole: found.hasHole });
          });
          value += '${}';
          continue;
        }
        if (c === '\n') line += 1;
        value += c;
        i += 1;
      }
      if (CYRILLIC.test(value)) out.push({ line: startLine, value, hasHole });
      prev = 's';
      continue;
    }
    if (!/\s/.test(ch)) prev = ch;
    i += 1;
  }
  return out;
}

/* Служебные строки, которые подписями интерфейса не являются. */
const NOT_UI = new Set([
  'е' // нормализация «ё» → «е» в поиске Command Palette
]);

/* Стили модуля: кириллица внутри CSS-комментария в шаблонной строке. */
function isStyleText(value) {
  return value.length > 400 && value.includes('{') && value.includes('var(--ds-');
}

/* Строки, которые нельзя перевести словарём без правки модуля, и служебный
 * текст. Группы:
 *  native  — строка уходит в нативный confirm()/prompt(), до DOM не доходит;
 *  search  — синонимы поиска Command Palette, не рендерятся;
 *  nonUi   — консоль и HTML-обёртки для innerHTML;
 *  ruOnly  — ветка русского форматирования, в EN-режиме не рендерится;
 *  fragment — фрагмент склейки; тест требует, чтобы он входил в SAMPLES. */
const ALLOWLIST = [
  { group: 'native', text: 'Заменить текущий стек (${}) на «${}»? Отменить можно кнопкой «Вернуть».' },
  { group: 'native', text: 'Название пресета' },
  { group: 'native', text: 'Пересчитываю вариант ' },
  { group: 'native', text: 'Новое название снимка' },
  { group: 'native', text: 'Применить вариант «' },
  { group: 'native', text: '»? Текущий стек будет заменён, отмена — кнопкой «Вернуть».' },
  { group: 'native', text: '» станет кистевой: рамка/градиент заменяются штрихами' },
  { group: 'native', text: 'Очистить все штрихи маски «' },
  { group: 'native', text: '»? Отмена — кнопкой «Вернуть».' },
  { group: 'native', text: 'Удалить маску «' },
  { group: 'native', text: '»? Шаги, которые её использовали, останутся без маски.' },
  { group: 'native', text: 'Удалить палитру «' },
  { group: 'native', text: 'Заменить текущий стек (' },
  { group: 'native', text: ') снимком «' },
  { group: 'native', text: '»? Текущее состояние заменится, отменить можно кнопкой «Вернуть».' },
  { group: 'native', text: 'Удалить снимок «' },
  { group: 'native', text: '»? Вернуть можно кнопкой «Вернуть» в подсказке.' },

  { group: 'search', text: 'undo отмена шаг назад ctrl z' },
  { group: 'search', text: 'redo повтор вперёд ctrl shift z' },
  { group: 'search', text: 'save проект файл dstudio сохранить' },
  { group: 'search', text: 'open файл картинка загрузить ctrl o' },
  { group: 'search', text: 'export png сохранить скачать результат ctrl e' },
  { group: 'search', text: 'пример sample демо показать' },
  { group: 'search', text: 'fit вписать масштаб окно' },
  { group: 'search', text: 'zoom масштаб 100 один к одному' },
  { group: 'search', text: 'inspector панель инспектор скрыть показать' },
  { group: 'search', text: 'focus фокус режим f11' },
  { group: 'search', text: 'сравнение compare до после оригинал c' },
  { group: 'search', text: 'параметры params настройки шага страница' },
  { group: 'search', text: 'эффекты library библиотека эффектов страница' },
  { group: 'search', text: 'стек pipeline шаги очереди слои' },
  { group: 'search', text: 'маски mask страница контуры' },
  { group: 'search', text: 'looklab лаборатория, образов, варианты' },
  { group: 'search', text: 'палитра, палитры, цвета, smart palette lab цвет' },
  { group: 'search', text: 'пресеты, браузер, галерея, preset browser' },
  { group: 'search', text: 'маски, кисти, mask studio, маска' },
  { group: 'search', text: 'снимки, snapshots, состояния, версии' },
  { group: 'search', text: 'студия, studio, центр модулей' },
  { group: 'search', text: 'язык, language, ru, en, english' },
  { group: 'search', text: 'справка, помощь, help, горячие клавиши' },
  { group: 'search', text: 'showcase, витрина, постер, раскладка, шоукейс' },
  { group: 'search', text: 'старт, start screen, демо, недавние, подсказки' },
  { group: 'search', text: 'эффект' },
  { group: 'search', text: 'пресет' },

  { group: 'nonUi', text: '[Dither Studio] словарь стартового экрана не подключён:' },
  { group: 'nonUi', text: '[Dither Studio] демо:' },
  { group: 'nonUi', text: '[Dither Studio] демо не нарисовалось:' },
  { group: 'nonUi', text: '[Dither Studio] стартовый экран не зарегистрирован:' },
  { group: 'nonUi', text: '[Dither Studio] словарь палитры не подключён:' },
  { group: 'nonUi', text: '<span>Вариативность</span>' },
  { group: 'nonUi', text: '<span>Сложность</span>' },
  { group: 'nonUi', text: '<span>Превью</span>' },

  { group: 'ruOnly', text: 'Версия ' },
  { group: 'ruOnly', text: ' · 49 эффектов печати, ретро и глитча · изображения не покидают компьютер' },
  { group: 'ruOnly', text: 'сегодня ' },
  { group: 'ruOnly', text: 'вчера ' },

  { group: 'fragment', text: ' Б' },
  { group: 'fragment', text: ' КБ' },
  { group: 'fragment', text: ' МБ' },
  { group: 'fragment', text: ' шаг' },
  { group: 'fragment', text: ' шага' },
  { group: 'fragment', text: ' шагов' },
  { group: 'fragment', text: ' (добавлено)' },
  { group: 'fragment', text: ' (копия)' },
  { group: 'fragment', text: 'Демо: ' },
  { group: 'fragment', text: 'Демо не нарисовалось: ' },
  { group: 'fragment', text: 'Миниатюра демо «' },
  { group: 'fragment', text: ' Открыть демо-проект.' },
  { group: 'fragment', text: 'Шаг ' },
  { group: 'fragment', text: 'Открыть проект «' },
  { group: 'limit', text: ' шаг(ов) · ' },
  { group: 'limit', text: ' шагов · ' },
  { group: 'limit', text: ' мс' },
  { group: 'fragment', text: ' из ' },
  { group: 'fragment', text: ' вариантов готовы' },
  { group: 'fragment', text: ' · профиль ' },
  { group: 'fragment', text: 'Ошибка рендера варианта: ' },
  { group: 'fragment', text: 'Считаю варианты… ' },
  { group: 'fragment', text: 'Вариант ' },
  { group: 'fragment', text: 'Seed скопирован: ' },
  { group: 'fragment', text: 'Пресет сохранён: «' },
  { group: 'fragment', text: 'Не удалось сохранить пресет: ' },
  { group: 'fragment', text: 'Вариант «' },
  { group: 'fragment', text: '» применён — отмена: Ctrl+Z' },
  { group: 'fragment', text: ': палитра в Lab, дизеринг и экспорт' },
  { group: 'fragment', text: 'Палитра: ' },
  { group: 'fragment', text: ' · точно' },
  { group: 'fragment', text: ' · быстро' },
  { group: 'fragment', text: 'Палитра не извлеклась: ' },
  { group: 'fragment', text: 'Образец ' },
  { group: 'fragment', text: 'Цвет образца ' },
  { group: 'fragment', text: 'HEX образца ' },
  { group: 'fragment', text: 'Имя образца ' },
  { group: 'fragment', text: 'Сравнение: ΔE ' },
  { group: 'fragment', text: ' к первому образцу · контраст к бумаге ' },
  { group: 'fragment', text: 'HEX скопирован: ' },
  { group: 'fragment', text: 'Копирование недоступно: ' },
  { group: 'fragment', text: 'Копирование недоступно — HEX на экране: ' },
  { group: 'fragment', text: 'Такой цвет в палитре уже есть: ' },
  { group: 'fragment', text: 'В палитре максимум ' },
  { group: 'fragment', text: ' цветов' },
  { group: 'fragment', text: 'цвет' },
  { group: 'fragment', text: 'цвета' },
  { group: 'fragment', text: 'цветов' },
  { group: 'fragment', text: 'Добавлен ' },
  { group: 'fragment', text: 'Гармония ' },
  { group: 'fragment', text: ': добавлено ' },
  { group: 'fragment', text: ': все цвета уже в палитре' },
  { group: 'fragment', text: 'Похожих цветов (ΔE < ' },
  { group: 'fragment', text: ') нет' },
  { group: 'fragment', text: 'Слито похожих: ' },
  { group: 'fragment', text: ' · осталось ' },
  { group: 'fragment', text: 'Неизвестная гармония: ' },
  { group: 'fragment', text: 'Считаю превью… ' },
  { group: 'fragment', text: 'Превью не собралось: ' },
  { group: 'fragment', text: ' в результате · ' },
  { group: 'fragment', text: 'Превью готово: ' },
  { group: 'fragment', text: ' в результате, ' },
  { group: 'fragment', text: 'В Pipeline добавлен dither.error_diffusion с палитрой ' },
  { group: 'fragment', text: 'В Pipeline добавлен color.palette с палитрой ' },
  { group: 'fragment', text: 'Pipeline не принял шаг: ' },
  { group: 'fragment', text: 'Палитра сохранена: ' },
  { group: 'fragment', text: 'Экспорт GPL: ' },
  { group: 'fragment', text: 'Экспорт JSON: ' },
  { group: 'fragment', text: 'CSS-переменные выгружены: ' },
  { group: 'fragment', text: 'Импорт (' },
  { group: 'fragment', text: 'JSON не разобран: ' },
  { group: 'fragment', text: 'Файл не сохранился: ' },
  { group: 'fragment', text: 'Файл не прочитан: ' },
  { group: 'fragment', text: 'Загружена палитра: ' },
  { group: 'fragment', text: 'Палитра продублирована: ' },
  { group: 'fragment', text: 'Палитра удалена: ' },
  { group: 'fragment', text: ' · избранное' },
  { group: 'fragment', text: 'Убрать из избранного: ' },
  { group: 'fragment', text: 'В избранное: ' },
  { group: 'fragment', text: 'В избранном: ' },
  { group: 'fragment', text: 'Свои палитры хранятся отдельно: ключ localStorage «' },
  { group: 'fragment', text: '», палитры приложения не меняются.' },
  { group: 'fragment', text: 'Маска «' },
  { group: 'fragment', text: ' штрих(ов), покрытие ≈ ' },
  { group: 'fragment', text: 'Модуль не подключён: ' },
  { group: 'fragment', text: 'Модуль упал: ' },
  { group: 'fragment', text: 'Неизвестный эффект: ' },
  { group: 'fragment', text: 'Шаг добавлен: ' },
  { group: 'fragment', text: ' не выполнено: ' },
  { group: 'fragment', text: ' не подключён' },
  { group: 'fragment', text: 'Команда не выполнена: ' },
  { group: 'fragment', text: 'Добавлено ' },
  { group: 'fragment', text: 'Убрано ' },
  { group: 'fragment', text: 'Изменено параметров: ' },
  { group: 'fragment', text: 'Маски: ' },
  { group: 'fragment', text: 'шаг' },
  { group: 'fragment', text: 'шага' },
  { group: 'fragment', text: 'шагов' },
  { group: 'fragment', text: 'маска' },
  { group: 'fragment', text: 'маски' },
  { group: 'fragment', text: 'масок' },
  { group: 'fragment', text: 'Снимки живут на этом рабочем месте и привязаны к проекту: в файл .dstudio они не попадают. ' },
  { group: 'fragment', text: 'Отметьте один снимок для «Восстановить» / «Переименовать» / «Удалить», два — для «Сравнить».' },
  { group: 'fragment', text: 'проект «' },
  { group: 'fragment', text: 'Снимков: ' },
  { group: 'fragment', text: ' · отмечено: ' },
  { group: 'fragment', text: 'Отметить «' },
  { group: 'fragment', text: '» (двойной щелчок — восстановить)' },
  { group: 'fragment', text: 'Лимит ' },
  { group: 'fragment', text: ': самый старый снимок убран' },
  { group: 'fragment', text: 'Снимок сохранён: ' },
  { group: 'fragment', text: 'Снимок восстановлен: ' },
  { group: 'fragment', text: 'Сравнено: «' },
  { group: 'fragment', text: '» и «' },
  { group: 'fragment', text: 'Снимок переименован: ' },
  { group: 'fragment', text: 'Снимок удалён: ' },
  { group: 'fragment', text: 'Экспортировано снимков: ' },
  { group: 'fragment', text: 'Не удалось выгрузить файл: ' },
  { group: 'fragment', text: 'Импорт не удался: ' },
  { group: 'fragment', text: ' (лимит ' },
  { group: 'fragment', text: ', старые убраны)' },
  { group: 'fragment', text: 'Импортировано: ' },
  { group: 'fragment', text: 'В файле нет снимков с известными эффектами (отброшено шагов: ' },
  { group: 'fragment', text: ' (отброшено шагов с неизвестным эффектом: ' },
  { group: 'fragment', text: ' эффект(ов)' },
  { group: 'fragment', text: 'В стеке ' },
  { group: 'fragment', text: ' шаг(ов): свободные плитки показывают результат' },
  { group: 'fragment', text: 'Карточка ' },
  { group: 'fragment', text: ' готова' },
  { group: 'fragment', text: 'Сохранено: ' }
];

/* Собранные строки: ровно то, что модули показывают в DOM. Проверка ниже
 * прогоняет их через словари и шаблоны и требует, чтобы кириллицы не осталось.
 * Пользовательский контент (имена пресетов, палитр, файлов) в примерах —
 * латиницей: он не переводится по определению. */
const SAMPLES = [
  // Start screen
  'Risograph Poster. Постер в две краски: плотный растр ризографа, фактура бумаги и тёплый тон. Открыть демо-проект.',
  'Миниатюра демо «Risograph Poster»',
  'Открыть проект «Layout», 3 steps · 1200×800 · today 12:30 · 1,2 МБ',
  'Открыть проект «Layout», 3 steps · 1200×800 · today 12:30 · 640 Б',
  'Открыть проект «Layout», 3 steps · 1200×800 · today 12:30 · 1 024 КБ',
  'Шаг 2 из 5',
  'Демо: Risograph Poster',
  'Демо не нарисовалось: boom',
  // Look Lab
  '9 из 9 вариантов готовы',
  'Считаю варианты… 4/9',
  'Вариант 3',
  'Seed 4242 · профиль Баланс',
  'Seed скопирован: 4242',
  'Пресет сохранён: «Newsprint»',
  'Не удалось сохранить пресет: quota exceeded',
  'Вариант «Halftone» применён — отмена: Ctrl+Z',
  'Halftone — quality: 0.6, seed: 12',
  'Ошибка рендера варианта: out of memory',
  // Palette Lab
  'Кадр 2560×1707: палитра в Lab, дизеринг и экспорт',
  'Палитра: 8 цветов · точно',
  'Палитра: 1 цвет · быстро',
  'Палитра не извлеклась: empty',
  'Образец #A62B58, Accent',
  'Образец #A62B58',
  'Цвет образца #A62B58',
  'HEX образца #A62B58',
  'Имя образца #A62B58',
  'Сравнение: ΔE 12.4 к первому образцу · контраст к бумаге 4.51:1',
  'HEX скопирован: #A62B58',
  'Копирование недоступно: clipboard',
  'Копирование недоступно — HEX на экране: #A62B58',
  'Такой цвет в палитре уже есть: #A62B58',
  'В палитре максимум 24 цветов',
  'Добавлен #A62B58',
  'Гармония complementary: добавлено 2 цвета',
  'Гармония monochromatic: все цвета уже в палитре',
  'Похожих цветов (ΔE < 4) нет',
  'Слито похожих: 3 · осталось 6 цветов',
  'Неизвестная гармония: tetrad',
  'Считаю превью… 40%',
  'Превью не собралось: worker died',
  '8 цветов в результате · Floyd–Steinberg',
  'Превью готово: 8 цветов в результате, Floyd–Steinberg',
  'В Pipeline добавлен color.palette с палитрой 8 цветов',
  'В Pipeline добавлен dither.error_diffusion с палитрой 8 цветов',
  'Pipeline не принял шаг: unknown effect',
  'Палитра сохранена: Accent · 8 цветов',
  'Экспорт GPL: 8 цветов',
  'Экспорт JSON: 8 цветов',
  'CSS-переменные выгружены: 8 цветов',
  'Импорт (текст): 8 цветов',
  'JSON не разобран: unexpected token',
  'Файл не сохранился: quota exceeded',
  'Файл не прочитан: colors.gpl',
  'Загружена палитра: Accent',
  'Палитра продублирована: Accent',
  'Палитра удалена: Accent',
  'Accent · избранное',
  'Accent (копия)',
  'Убрать из избранного: Accent',
  'В избранное: Accent',
  'В избранном: Accent',
  'Свои палитры хранятся отдельно: ключ localStorage «ds.palettes», палитры приложения не меняются.',
  // Brush Mask Studio
  'Маска «Accent» станет кистевой: рамка/градиент заменяются штрихами',
  'Маска «Accent»: 4 штрих(ов), покрытие ≈ 32 %. Рисуйте по холсту. Размер кисти — в экранных пикселях, поэтому zoom не меняет ощущение.',
  // Studio 2.6
  'Модуль не подключён: look-lab',
  'Модуль упал: TypeError',
  'Pipeline: Newsprint (добавлено)',
  // Command Palette
  'Шаг добавлен: Газетный растр',
  'Неизвестный эффект: color.nope',
  'Look Lab не выполнено: boom',
  'Look Lab не подключён',
  'Команда не выполнена: boom',
  '3 из 12',
  // Snapshots
  'Добавлено 2 шага: Riso, Halftone. Изменено параметров: 3. Маски: изменены',
  'Маски: без изменений',
  'Убрано 1: Halftone',
  'Порядок шагов: изменён',
  '12.05.2026, 14:20 · 3 шага · 2 маски',
  '12.05.2026, 14:20 · 3 шага · 1 маска',
  '12.05.2026, 14:20 · 3 шага · 5 масок',
  'Снимков: 3 из 20 · проект «Layout» · отмечено: 2',
  'Снимков: 3 из 20 · без проекта',
  'Отметить «Snapshot 1» (двойной щелчок — восстановить)',
  'Снимки живут на этом рабочем месте и привязаны к проекту: в файл .dstudio они не попадают. Отметьте один снимок для «Восстановить» / «Переименовать» / «Удалить», два — для «Сравнить».',
  'Лимит 20: самый старый снимок убран',
  'Снимок сохранён: Snapshot 1',
  'Снимок восстановлен: Snapshot 1 (3 шага)',
  'Снимок переименован: Snapshot 2',
  'Снимок удалён: Snapshot 2',
  'Сравнено: «Snapshot 1» и «Snapshot 2»',
  'Экспортировано снимков: 3',
  'Импортировано: 3 из 5 (лимит 20, старые убраны)',
  'Импортировано: 3 из 5',
  'Импортировано: 3 из 5 (лимит 20, старые убраны) (отброшено шагов с неизвестным эффектом: 2 — color.nope, dither.nope)',
  'В файле нет снимков с известными эффектами (отброшено шагов: 2)',
  'Импорт не удался: битый JSON',
  'Не удалось выгрузить файл: quota exceeded',
  // Showcase
  'Шаг 3',
  'В стеке 3 шаг(ов): свободные плитки показывают результат',
  'Карточка 1200 × 800 готова',
  '3 эффект(ов)',
  '4 плитки',
  'с подписью',
  'Сохранено: card.png'
];

/* Известные ограничения: строку нельзя перевести словарём, нужна правка
 * модуля или движка. Здесь зафиксировано текущее (непереведённое) поведение,
 * чтобы регресс был виден. */
const KNOWN_LIMITS = [
  {
    why: 'шаблон 2.5 /^(.*?)· (\\d+) мс/ (i18n-app.js:422) перехватывает мету карточки раньше шаблона 2.6 и переводит только единицы',
    input: 'Газетный растр 45° · Riso: две краски · 3 шаг(ов) · 142 мс',
    expected: 'Газетный растр 45° · Riso: две краски · 3 шаг(ов) · 142 ms'
  },
  {
    why: 'тот же шаблон 2.5 перехватывает подпись Seed в окне деталей Look Lab',
    input: 'Seed 4242 · 3 шагов · 142 мс',
    expected: 'Seed 4242 · 3 шагов · 142 ms'
  },
  {
    why: 'вопрос уходит в нативный window.confirm(): i18n переводит DOM, поэтому в EN остаётся русский текст; лечится правкой модуля (обернуть строку в DS_I18N.t, как это делает app.js)',
    input: 'Заменить текущий стек (3) на «Newsprint»? Отменить можно кнопкой «Вернуть».',
    expected: 'Заменить текущий стек (3) на «Newsprint»? Отменить можно кнопкой «Вернуть».'
  }
];

/* ------------------------------------------------------- движок и словари */

/* Копия normalizeUnits из docs/i18n.js: единицы приводятся в английской ветке
 * всегда, даже когда строка не найдена в словаре. */
function normalizeUnits(text) {
  return text.replace(/мс/g, 'ms').replace(/Мп/g, 'MP').replace(/Кп/g, 'KP');
}

const studio = { dictionary: {}, patterns: [], t: null };

/* Мини-движок docs/i18n.js: словари по точной строке, затем шаблоны. Порядок
 * тот же, что в браузере: словари 2.5 и стартового экрана подключены раньше
 * словаря 2.6, базовый EN — последний. */
function makeTranslate(dictionaries, patterns) {
  return function translate(text) {
    if (!text) return text;
    const trimmed = String(text).trim();
    if (!trimmed) return text;
    const key = trimmed.replace(/\s+/g, ' ');
    for (const dictionary of dictionaries) {
      if (Object.prototype.hasOwnProperty.call(dictionary, key)) {
        return normalizeUnits(String(text).replace(trimmed, dictionary[key]));
      }
    }
    for (const [pattern, replacer] of patterns) {
      const match = key.match(pattern);
      if (match) return normalizeUnits(String(text).replace(trimmed, replacer(match)));
    }
    return normalizeUnits(String(text));
  };
}

/* 1. Словарь 2.6: загружаем файл в vm с заглушкой window.DS_I18N. */
const stub = {
  language: 'en',
  t: (text) => studio.t(text),
  add(dictionary, patterns) {
    Object.assign(studio.dictionary, dictionary || {});
    if (Array.isArray(patterns)) studio.patterns.push(...patterns);
  }
};
const context = { window: { DS_I18N: stub }, console };
vm.createContext(context);
vm.runInContext(fs.readFileSync(path.join(appDir, 'i18n-studio26.js'), 'utf8'), context, {
  filename: 'i18n-studio26.js'
});

/* 2. Словари и шаблоны 2.5 и собственные словари модулей (cmd-palette.js
 *    регистрирует EN_STRINGS сам при загрузке). */
function loadModuleI18n(file) {
  const dictionary = {};
  const patterns = [];
  const local = {
    language: 'ru',
    t: (text) => text,
    add(items, extra) {
      Object.assign(dictionary, items || {});
      if (Array.isArray(extra)) patterns.push(...extra);
    }
  };
  const sandbox = { window: { DS_I18N: local }, DS_I18N: local, console };
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(appDir, file), 'utf8'), sandbox, { filename: file });
  return { dictionary, patterns };
}
const appI18n = loadModuleI18n('i18n-app.js');
const modulesI18n = loadModuleI18n('i18n-modules.js');
/* cmd-palette.js регистрирует свой словарь только при наличии document,
 * поэтому его EN_STRINGS берём из исходника — как у стартового экрана. */
const cmdPaletteSource = fs.readFileSync(path.join(appDir, 'cmd-palette.js'), 'utf8');
const cmdPaletteI18n = {
  dictionary: vm.runInNewContext('(' + sliceLiteral(cmdPaletteSource, 'const EN_STRINGS = {', '}') + ')', {}),
  patterns: vm.runInNewContext('(' + sliceLiteral(cmdPaletteSource, 'const EN_PATTERNS = [', ']') + ')', {})
};

/* 3. docs/i18n.js: литерал EN и массив PATTERNS. */
const baseSource = fs.readFileSync(path.join(root, 'docs', 'i18n.js'), 'utf8');
function sliceLiteral(source, marker, close) {
  const start = source.indexOf(marker);
  assert.ok(start >= 0, `не найден «${marker}»`);
  const brace = source.indexOf('{', start);
  const bracket = source.indexOf('[', start);
  const open = brace >= 0 && brace < bracket ? '{' : '[';
  const from = source.indexOf(open, start);
  const end = source.indexOf('\n  ' + close, from);
  assert.ok(end > from, `не найден конец «${marker}»`);
  return source.slice(from, end).replace(/\s+$/, '') + close;
}
const baseDictionary = vm.runInNewContext('(' + sliceLiteral(baseSource, 'const EN = Object.freeze(', '}') + ')', {});
const basePatterns = vm.runInNewContext('(' + sliceLiteral(baseSource, 'const PATTERNS = [', ']') + ')', {
  EN: baseDictionary,
  translate: (text) => text
});

/* 4. Словарь стартового экрана (EN_STRINGS) вместе с вычисляемым ключом
 *    SUBTITLE и шаблоны EN_PATTERNS. */
const startScreenSource = fs.readFileSync(path.join(appDir, 'start-screen.js'), 'utf8');
const versionMatch = startScreenSource.match(/const VERSION = '([^']+)';/);
const subtitleMatch = startScreenSource.match(/const SUBTITLE = (.+);/);
assert.ok(versionMatch && subtitleMatch, 'в start-screen.js не найдены VERSION/SUBTITLE');
const startVersion = versionMatch[1];
const startSubtitle = vm.runInNewContext(subtitleMatch[1], { VERSION: startVersion });
const startDictionary = vm.runInNewContext(
  '(' + sliceLiteral(startScreenSource, 'const EN_STRINGS = {', '}') + ')',
  { SUBTITLE: startSubtitle, VERSION: startVersion }
);
const startPatterns = vm.runInNewContext('(' + sliceLiteral(startScreenSource, 'const EN_PATTERNS = [', ']') + ')', {});

const dictionaries = [
  appI18n.dictionary,
  modulesI18n.dictionary,
  cmdPaletteI18n.dictionary,
  startDictionary,
  studio.dictionary,
  baseDictionary
];
const patterns = [
  ...basePatterns,
  ...appI18n.patterns,
  ...modulesI18n.patterns,
  ...cmdPaletteI18n.patterns,
  ...startPatterns,
  ...studio.patterns
];
studio.t = makeTranslate(dictionaries, patterns);

const isRegExp = (value) => Object.prototype.toString.call(value) === '[object RegExp]';

/* Словари, которые движок видит раньше словаря 2.6: дублировать их ключи
 * нельзя — применится ранний, а наш станет второй правдой. */
const EARLIER_LAYERS = [
  ['i18n-app.js', appI18n.dictionary],
  ['i18n-modules.js', modulesI18n.dictionary],
  ['cmd-palette.js', cmdPaletteI18n.dictionary],
  ['start-screen.js', startDictionary],
  ['docs/i18n.js', baseDictionary]
];

function coverageBy(text) {
  const key = text.trim().replace(/\s+/g, ' ');
  if (Object.prototype.hasOwnProperty.call(studio.dictionary, key)) return 'i18n-studio26.js (словарь)';
  if (patterns.some(([pattern]) => isRegExp(pattern) && new RegExp(pattern.source, pattern.flags.replace('g', '')).test(key))) return 'шаблон';
  for (const [name, dictionary] of EARLIER_LAYERS) {
    if (Object.prototype.hasOwnProperty.call(dictionary, key)) return name;
  }
  return null;
}
function allowlistEntry(text) {
  return ALLOWLIST.find((entry) => entry.text === text) || ALLOWLIST.find((entry) => entry.text === text.trim()) || null;
}

/* --------------------------------------------------------------- проверки */

const collected = [];
for (const file of MODULES) {
  const source = fs.readFileSync(path.join(appDir, file), 'utf8');
  literals(source).forEach((item) => collected.push(Object.assign({ file }, item)));
}
const uniqueLiterals = new Map();
for (const item of collected) {
  if (!uniqueLiterals.has(item.value)) uniqueLiterals.set(item.value, []);
  uniqueLiterals.get(item.value).push(`${item.file}:${item.line}`);
}

console.log(`\nСтроковых литералов с кириллицей: ${collected.length} (уникальных ${uniqueLiterals.size})\n`);

/* 1. Каждый литерал переведён или объяснён. */
check('каждый литерал покрыт словарём, шаблоном или allowlist', () => {
  const uncovered = [];
  for (const [value, refs] of uniqueLiterals) {
    if (NOT_UI.has(value.trim()) || isStyleText(value)) continue;
    if (coverageBy(value)) continue;
    if (allowlistEntry(value)) continue;
    uncovered.push(`${JSON.stringify(value)} — ${refs.join(', ')}`);
  }
  assert.equal(uncovered.length, 0, `не покрыто (${uncovered.length}):\n    ` + uncovered.join('\n    '));
});

/* 2. Словарь: дубликаты, пустые значения, ключ = значение. */
check('в словаре нет дубликатов ключей', () => {
  const source = fs.readFileSync(path.join(appDir, 'i18n-studio26.js'), 'utf8');
  const seen = new Map();
  const duplicates = [];
  const keyPattern = /^\s{4}(?:'|")((?:[^'\\]|\\.)+)(?:'|"):/gm;
  let match = keyPattern.exec(source);
  while (match) {
    const key = match[1];
    const line = source.slice(0, match.index).split('\n').length;
    if (seen.has(key)) duplicates.push(`${key} (строки ${seen.get(key)} и ${line})`);
    else seen.set(key, line);
    match = keyPattern.exec(source);
  }
  assert.equal(duplicates.length, 0, 'дубликаты ключей: ' + duplicates.join('; '));
});

check('в словаре нет пустых значений', () => {
  const empty = Object.entries(studio.dictionary).filter(([, value]) => !String(value).trim()).map(([key]) => key);
  assert.equal(empty.length, 0, 'пустые значения: ' + empty.join('; '));
});

check('ключ ≠ значение (кроме технических терминов)', () => {
  const TECHNICAL = new Set(['Explore', 'Look Lab', 'Pipeline', 'Seed', 'Bayer', 'CMYK']);
  const same = Object.entries(studio.dictionary)
    .filter(([key, value]) => key === value && !TECHNICAL.has(key))
    .map(([key]) => key);
  assert.equal(same.length, 0, 'ключ совпадает со значением: ' + same.join('; '));
});

/* Движок смотрит словари в порядке подключения: 2.5 и стартовый экран раньше
 * 2.6. Значит, словарь 2.6 не должен дублировать их ключи — иначе получится
 * вторая правда о той же подписи, которая никогда не применится. */
check('словарь 2.6 не дублирует ключи словарей 2.5 и собственных словарей модулей', () => {
  const duplicates = [];
  for (const key of Object.keys(studio.dictionary)) {
    for (const [name, dictionary] of EARLIER_LAYERS) {
      if (Object.prototype.hasOwnProperty.call(dictionary, key)) duplicates.push(`${key} (${name})`);
    }
  }
  assert.equal(duplicates.length, 0, 'дубликаты: ' + duplicates.join('; '));
});

check('ключи словаря не расходятся с переводом ранних словарей', () => {
  const conflicts = [];
  for (const [key, value] of Object.entries(studio.dictionary)) {
    for (const [name, dictionary] of EARLIER_LAYERS) {
      if (Object.prototype.hasOwnProperty.call(dictionary, key) && dictionary[key] !== value) {
        conflicts.push(`${key}: «${value}» против «${dictionary[key]}» (${name})`);
      }
    }
  }
  assert.equal(conflicts.length, 0, 'расхождения: ' + conflicts.join('; '));
});

check('шаблоны компилируются и не ловят пустую строку', () => {
  const problems = [];
  studio.patterns.forEach((entry, index) => {
    const [pattern, replacer] = entry;
    if (!isRegExp(pattern)) problems.push(`#${index} — не регулярное выражение`);
    else if (typeof replacer !== 'function') problems.push(`#${index} — замена не функция`);
    else if (new RegExp(pattern.source, pattern.flags.replace('g', '')).test('')) problems.push(`#${index} ${pattern} ловит пустую строку`);
  });
  assert.equal(problems.length, 0, problems.join('; '));
});

/* 3. Собранные строки: ни одной кириллической буквы после перевода. */
check('собранные строки переводятся целиком, без остаточной кириллицы', () => {
  const leftover = [];
  for (const sample of SAMPLES) {
    const translated = studio.t(sample);
    if (CYRILLIC.test(translated)) leftover.push(`${JSON.stringify(sample)} → ${JSON.stringify(translated)}`);
  }
  assert.equal(leftover.length, 0, 'осталась кириллица:\n    ' + leftover.join('\n    '));
});

/* 4. Фрагменты склейки из allowlist должны участвовать в этих сборках, а
 *    фрагменты известных ограничений — в примерах KNOWN_LIMITS. */
check('фрагменты склейки из allowlist участвуют в сборках', () => {
  const orphans = ALLOWLIST
    .filter((entry) => entry.group === 'fragment')
    .filter((entry) => !SAMPLES.some((sample) => sample.includes(entry.text)))
    .map((entry) => JSON.stringify(entry.text));
  const limitOrphans = ALLOWLIST
    .filter((entry) => entry.group === 'limit')
    .filter((entry) => !KNOWN_LIMITS.some((limit) => limit.input.includes(entry.text)))
    .map((entry) => JSON.stringify(entry.text));
  assert.equal(orphans.length, 0, 'фрагменты без примера сборки: ' + orphans.join('; '));
  assert.equal(limitOrphans.length, 0, 'фрагменты ограничений без примера: ' + limitOrphans.join('; '));
});

/* 5. Известные ограничения ведут себя ровно так, как описано в отчёте. */
check('известные ограничения зафиксированы', () => {
  const drift = KNOWN_LIMITS
    .map((limit) => ({ limit, actual: studio.t(limit.input) }))
    .filter(({ limit, actual }) => actual !== limit.expected)
    .map(({ limit, actual }) => `${JSON.stringify(limit.input)} → ${JSON.stringify(actual)}, ожидалось ${JSON.stringify(limit.expected)} (${limit.why})`);
  assert.equal(drift.length, 0, 'поведение изменилось:\n    ' + drift.join('\n    '));
});

/* 6. Выборочно: числа, имена и единицы не теряются. */
check('перевод сохраняет числа, имена и единицы', () => {
  assert.equal(studio.t('9 из 9 вариантов готовы'), '9 of 9 variants ready');
  assert.match(studio.t('Карточка 1200 × 800 готова'), /1200 × 800/);
  assert.match(studio.t('Пресет сохранён: «Newsprint»'), /Newsprint/);
  assert.match(studio.t('Снимок сохранён: Snapshot 1'), /Snapshot 1/);
  assert.equal(studio.t('Импортировано: 3 из 5'), 'Imported: 3 of 5');
  assert.equal(studio.t('Палитра: 8 цветов · точно'), 'Palette: 8 colours · exact');
  assert.equal(studio.t('Палитра: 1 цвет · быстро'), 'Palette: 1 colour · fast');
  assert.equal(studio.t('12.05.2026, 14:20 · 3 шага · 2 маски'), '12.05.2026, 14:20 · 3 steps · 2 masks');
  assert.equal(studio.t('Снимков: 3 из 20 · без проекта'), 'Snapshots: 3 of 20 · no project');
  assert.equal(studio.t('Добавлено 2 шага: Riso, Halftone. Изменено параметров: 3. Маски: изменены'),
    'Added 2 steps: Riso, Halftone. Parameters changed: 3. Masks: changed');
  assert.equal(studio.t('Открыть проект «Layout», 3 steps · 1200×800 · today 12:30 · 1,2 МБ'),
    'Open the project “Layout”, 3 steps · 1200×800 · today 12:30 · 1,2 MB');
});

/* ---------------------------------------------------------------- итоги */

const uniqueKeys = [...uniqueLiterals.keys()];
const own = uniqueKeys.filter((value) => coverageBy(value) === 'i18n-studio26.js (словарь)');
const byPattern = uniqueKeys.filter((value) => coverageBy(value) === 'шаблон');
const other = uniqueKeys.filter((value) => {
  const by = coverageBy(value);
  return by && by !== 'i18n-studio26.js (словарь)' && by !== 'шаблон';
});
const allowed = uniqueKeys.filter((value) => !coverageBy(value) && (allowlistEntry(value) || NOT_UI.has(value.trim()) || isStyleText(value)));
const countGroup = (group) => allowed.filter((value) => (allowlistEntry(value) || {}).group === group).length;

console.log('\n--- итоги ---');
console.log(`ключей в словаре 2.6: ${Object.keys(studio.dictionary).length}`);
console.log(`шаблонов в 2.6: ${studio.patterns.length} (всего в движке: ${patterns.length})`);
console.log(`уникальных русских литералов: ${uniqueLiterals.size}`);
console.log(`  покрыто словарём 2.6: ${own.length}`);
console.log(`  покрыто шаблонами: ${byPattern.length}`);
console.log(`  переведено словарями 2.5 и стартового экрана: ${other.length}`);
console.log(`  в allowlist: ${allowed.length} (нативные диалоги ${countGroup('native')}, поиск ${countGroup('search')}, служебное ${countGroup('nonUi')}, только-RU ${countGroup('ruOnly')}, фрагменты склейки ${countGroup('fragment')}, CSS ${allowed.filter((value) => isStyleText(value)).length})`);
console.log(`известных ограничений: ${KNOWN_LIMITS.length}`);
console.log(`проверок: ${passes.length} ok, ${failures.length} FAIL`);

if (failures.length) {
  console.error('\nПровалы:');
  failures.forEach((failure) => console.error(`  - ${failure.name}: ${failure.message}`));
  process.exitCode = 1;
}
