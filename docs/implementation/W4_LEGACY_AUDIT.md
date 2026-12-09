# W4-A: Аудит legacy-кода, дублирований и технических долгов

> Статус документа: **W4-A (Audit Only)**. Никаких удалений или правок кода не производилось.
> Обозначения достоверности: **VERIFIED** — подтверждено прямым чтением кода или выводом команды; **INFERRED** — вывод на основе статического поиска (требует проверки перед удалением).

---

## Сводка по приоритетам

- **P0 (Критические риски, фиктивные проверки, раздувание Git):** 2 проблемы.
- **P1 (Архитектурная неоднородность, конфликты CSS, поломка тап-таргетов, дублирующаяся логика, пробелы покрытия):** 10 проблем.
- **P2 (Мёртвые селекторы/блоки, локальный мёртвый код, дубли утилит/UI, хрупкие тесты, организация инструментов/документации):** 14 проблем.
- **P3 (Косметика, мелкие устаревшие комментарии, стиль тест-раннера):** 5 проблем.

---

## 1. Находки уровня P0

### P0-1. Silent no-op проверка 99 пресетов в `tests/web/e1-effects-presets-qa.test.cjs`
- **Файл / участок:** `tests/web/e1-effects-presets-qa.test.cjs:90-105` (**VERIFIED**)
- **Доказательство:** Тест заявляет проверку всех 63 эффектов и 99 пресетов, но ищет пресеты в `DSA.presets || (APP.DSA_PRESETS && APP.DSA_PRESETS.presets) || []`, не загружая `docs/app/app.js` (где объявлен `const PRESETS`). В результате `presets.length === 0`, блок `if (presets.length > 0)` молча пропускается.
- **Реальное влияние:** Регрессия пресетов не ловится на этапе unit-тестов (ложная уверенность в покрытии).
- **Рекомендуемое решение:** Вынести данные `PRESETS` (или подключить их чтение через `presets-model.js` / чистый data-файл) и сделать проверку `presets.length === 99` жёсткой.
- **Риск изменения:** Низкий (при условии синхронизации с `tools/docs_facts.cjs`).

### P0-2. Раздувание Git-репозитория историческими скриншотами и медиа
- **Файлы / каталоги:** `docs/implementation/` (961 файл, **137.70 МБ** — 58% всех 1655 отслеживаемых файлов Git), `docs/screenshots/` (41 файл, **18.79 МБ**), корневые `docs/screenshot-*.png` (~10+ МБ), `marketing/` (153 файла, **23.45 МБ**) (**VERIFIED** via `git ls-files`).
- **Доказательство:** При размере самого приложения `docs/app/` в **2.36 МБ** (48 файлов) в `docs/implementation/w2-s0-baseline/` и `w2-shots/` лежат побайтовые дубли скриншотов (например, `1920_1loaded.png` по 1497.4 КБ, `1920_2mask.png` по 1418.7 КБ).
- **Реальное влияние:** Замедление клонирования и GitHub Pages деплоя, загромождение структуры репозитория.
- **Рекомендуемое решение:** В рамках W4-B не переписывать историю Git, но перенести или удалить подтверждённые дубли и устаревшие скриншоты этапов (`w2-s0-baseline`, `w2-shots`, `w2-s1..s8`) из актуального дерева (вынести в GitHub Release по аналогии с `docs/qa/*.png` или в отдельный архив). Скриншоты, на которые ссылаются `README.md`, `README_RU.md`, `docs/index.html`, `docs/launch/`, **не трогать**.
- **Риск удаления:** Средний — перед удалением каждого изображения необходимо проверить ссылки во всех `*.md` и `*.html`.

---

## 2. Находки уровня P1

### P1-1. Конфликт CSS: `design.css` ломает мобильные тап-таргеты 44 px, заданные в `app.css`
- **Файлы / участки:** `docs/app/app.css:2003-2066` vs `docs/app/design.css:1658-1748` (`@media (max-width: 900px)`) (**VERIFIED**).
- **Доказательство:** `app.css` специально увеличивает `.topbar-actions .btn`, `.icon-btn`, `.tb-btn`, `.seg-btn`, `.zoom-value`, `.chip.tiny`, `.btn.tiny`, `.page-act`, `.check` до `min-height: 44px`. Подключённый позже `design.css` перебивает их обратно на `34–40px` (например, `.topbar-actions .btn` → `36px`, `.stage-bar .check` → `34px`, `.tb-btn` → `38px`).
- **Реальное влияние:** Нарушение стандарта доступности (кликабельные зоны < 44 px на 390 px).
- **Рекомендуемое решение:** При консолидации CSS оставить единый мобильный блок правил с `min-height: 44px` без обратного перебивания.
- **Риск изменения:** Средний (требует визуальной проверки на `390px` и `360px` через `visual-qa` / Playwright).

### P1-2. Скрытая кнопка переключения языка `#langBtn` на экранах <= 560 px
- **Файл / участок:** `docs/app/design.css:1814` (`@media (max-width: 560px) { #langBtn { display: none !important; } }`) vs `docs/app/index.html:507` (**VERIFIED**).
- **Доказательство:** `#langBtn` был перенесён из шапки внутрь `#sidebar` → «Оформление», но правило в `design.css:1814` продолжает скрывать его на узких экранах через `!important`.
- **Реальное влияние:** На смартфонах (360/390 px) пользователь не может переключить язык интерфейса даже внутри меню.
- **Рекомендуемое решение:** Удалить `#langBtn { display: none !important; }` из `design.css:1814`.
- **Риск изменения:** Низкий.

### P1-3. Два конкурирующих редактора палитр: `palette-studio.js` (2.5) и `palette-lab.js` (2.6)
- **Файлы / участки:** `docs/app/palette-studio.js` (`DSA_PALETTE_STUDIO`, 418 строк) vs `docs/app/palette-lab.js` (`DSA_PALETTE_LAB`, 2671 строка), `docs/app/app.js:7201-7203`, `docs/app/start-screen.js:1540-1558` (**VERIFIED**).
- **Доказательство:** В `start-screen.js:1540` `DSA_PALETTE_LAB` уже заменил `DSA_PALETTE_STUDIO` (в комментарии явно указано: «Старый Palette Studio 2.5 остаётся запасным вариантом»). Однако в основном инспекторе `app.js:7203` при редактировании палитры до сих пор открывается старый `DSA_PALETTE_STUDIO`.
- **Реальное влияние:** Разные UX-паттерны, разное оформление, дублирование логики `hexToRgb`, `rgbToHsl`, `hslToRgb`, `rgbToHex`, `clamp` в обоих модулях.
- **Рекомендуемое решение:** Переключить `app.js:7203` на `DSA_PALETTE_LAB` (если он поддерживает callback-режим редактирования пользовательской палитры) или чётко зафиксировать роль `palette-studio.js` как компактного modal-редактора до переноса его callback-сценария в `palette-lab.js`.
- **Риск изменения:** Средний (необходимо проверить сценарий редактирования палитры из инспектора и браузерные тесты `tools/web_2_6_final_look_palette.py`).

### P1-4. Несогласованное разделение `app.css` (96 КБ) и `design.css` (82 КБ) + 206 пересечений селекторов
- **Файлы:** `docs/app/app.css`, `docs/app/design.css`, `docs/app/modules.css`, `docs/app/studio26.css`, `docs/app/index.html:29-36` (**VERIFIED**).
- **Доказательство:** `app.css` подключён раньше `design.css`, но использует `--ds-*` токены, объявленные в `design.css`. При этом `design.css` содержит не только токены, но и 206 повторных определений селекторов поверх `app.css`, дублируя базовые классы (`.topbar`, `.btn`, `.chip`, `.check`, `.toast`, `.dialog-head` и др.) и `@media`-правила. Дополнительно 6 модулей 2.6 (`cmd-palette.js`, `mask-brush.js`, `palette-lab.js`, `showcase.js`, `snapshots.js`, `start-screen.js`) инжектируют CSS в `<head>` через `DSSTUDIO.css()`.
- **Реальное влияние:** Сложно понять, где определено итоговое свойство элемента; высокий риск регрессий при правках (пример — поломка 44 px тап-таргетов).
- **Рекомендуемое решение:** Выделить в `design.css` исключительно дизайн-токены (`:root`), базовый сброс и общие примитивы, а дублирующие переопределения перенести в единый канонический слой `app.css` (подробнее в `W4_CLEANUP_PLAN.md`).
- **Риск изменения:** Высокий без пошагового visual QA (обязателен прогон `web_phase2_check.py`, `web_phase5_check.py`, `visual-qa`).

### P1-5. `<dialog id="compareEffectsDialog">` внутри `<div class="deck" id="deck">`
- **Файл / участок:** `docs/app/index.html:199-214` (**VERIFIED**).
- **Доказательство:** Диалог расположен между секциями `.page-library` и `.page-stack` внутри инспектора `#deck`, тогда как остальные 9 `<dialog>` размещены на верхнем уровне `<body>`.
- **Реальное влияние:** Нарушает семантику и DOM-структуру вкладок инспектора.
- **Рекомендуемое решение:** Перенести `<dialog id="compareEffectsDialog">` к остальным диалогам в конец `<body>`.
- **Риск изменения:** Низкий (если селекторы в JS/CSS не завязаны на `#deck #compareEffectsDialog` — по проверке используется только `#compareEffectsDialog`).

### P1-6. Искусственная эмуляция `<dialog>` API на док-панели Timeline
- **Файлы / участки:** `docs/app/timeline.js:753-772, 1032, 2776, 2814` и `docs/app/pro.js:4100-4101` (**VERIFIED**).
- **Доказательство:** Timeline давно переведён в док-панель `<section id="timelineDialog" class="tl-dock tl-dialog">` внутри `#timelineDockHost`, но `timeline.js:762-772` вручную вешает на `<section>` свойства `.open`, `.showModal()`, `.close()`, а `pro.js:4100-4101` проверяет `tl.open` и вызывает `tl.close()` при открытии мобильных шторок.
- **Реальное влияние:** Вводит в заблуждение архитектурой «псевдо-диалога» (ID `timelineDialog` и класс `.tl-dialog` при фактическом `<section>`).
- **Рекомендуемое решение:** Ввести явные методы `DSA_TIMELINE.isOpen()` / `DSA_TIMELINE.close()` (с сохранением thin alias только если на `#timelineDialog.open`/`.close()` завязаны внешние тесты в `tools/` — предварительно проверить).
- **Риск изменения:** Низкий/Средний (нужно проверить `tools/web_phase*.py` и `tests/web/timeline.test.cjs` на обращения к `#timelineDialog`).

### P1-7. Пробел в unit-тестах: Undo / Redo и мобильная навигация
- **Файлы:** `tests/web/` (**VERIFIED**).
- **Доказательство:** В `tests/web/` нет ни одного unit-теста для стека истории Undo/Redo (`pushHistory`/`restoreHistory`), кроме проверки наличия пункта в `cmd-palette.test.cjs`. Мобильная навигация также проверяется только в тяжёлых Playwright-скриптах.
- **Реальное влияние:** Логика Undo/Redo защищена только E2E-скриптами и не тестируется быстрыми `node --test`.
- **Рекомендуемое решение:** Добавить unit-тест для модели истории/отката без DOM или с минимальным моком.

### P1-8. Отсутствие единого источника истины и чекера для Web-версии `2.6.0`
- **Файлы:** `package.json`, `tools/release_links.cjs`, `docs/app/pro.js:21`, `docs/app/start-screen.js:24`, `docs/app/palette-lab.js:25`, `docs/app/index.html` (meta), `docs/index.html`, `docs/launch/*.html`, `README*.md` (**VERIFIED**).
- **Доказательство:** `tools/check_version.py` проверяет только Desktop `2.0.0`. Web-версия `2.6.0` захардкожена минимум в 6 местах кода и не сверяется в CI.
- **Реальное влияние:** Риск рассинхронизации версии при следующих обновлениях Web.

### P1-9. Три параллельных стека браузерных проверок в `tools/` (>600 КБ кода с пересечениями)
- **Файлы:** `tools/web_phase1..6_check.py`, `tools/web_2_5_*.py`, `tools/web_2_6_final_*.py`, `tools/web_ux*.py`, `tools/w2_ux_audit.py`, `tools/browser_*_qa.cjs` (**VERIFIED**).
- **Доказательство:** 12 скриптов в CI дублируются по тематике 14 одноразовыми приёмочными скриптами (95 КБ `web_2_6_final_look_palette.py`, 86 КБ `web_2_6_final_mask_project.py`, 67 КБ `web_2_5_gate.py` и др.), которые не входят в `ci.yml`.
- **Реальное влияние:** Неясно, какие скрипты являются актуальным стандартом приёмки, а какие — архивом прошлых этапов.

### P1-10. Опечатки и устаревшие счётчики в документации (`PROJECT_STATUS.md`, `TESTING.md`, `PACKAGING.md`)
- **Файлы / участки:** `PROJECT_STATUS.md:213` («`на 63 эффектовх`»), `TESTING.md:315` («`на всех 63 эффектовх`»), `PACKAGING.md:26` («`31 эффект`» вместо 32) (**VERIFIED**).
- **Доказательство:** Следствие массовой текстовой замены и пропуска `PACKAGING.md` в `tools/check_doc_counts.py`.

---

## 3. Находки уровня P2

### P2-1. Пережиток старой мобильной шторки `#sidebar`, `#sidebarSlot` и мёртвой ветки `data-tab="project"`
- **Файлы / участки:** `docs/app/index.html:451-522`, `docs/app/app.js:1592-1616`, `docs/app/pro.js:4091-4093, 4120` (**VERIFIED**).
- **Доказательство:** В `#tabbar` нет вкладки `data-tab="project"`. Ветка `openSheetName === 'sidebar'` в `pro.js` недостижима через UI, а `#sidebarSlot` и `syncPanel()` постоянно перемещают `#sidebar` между `#shell` и `#moreBody`.
- **Рекомендация:** Упростить перенос `#sidebar` и убрать мёртвую ветку `data-tab="project"` в `pro.js`.
- **Риск:** Средний (проверить `web_phase2_check.py` / `web_phase5_check.py`).

### P2-2. Скрытые дубли кнопок и двойной переключатель в UI
- **Файлы / участки:**
  - `docs/app/index.html:508-513`: одновременно `<button id="focusBtn">` и `<label><input id="focusChk">` для одного и того же фокус-режима (**VERIFIED**).
  - `docs/app/index.html:461-462` + `docs/app/design.css:728-729`: кнопки `#importBtn` и `#exportSide` в `#sidebar` скрываются через `display: none` (**VERIFIED**).
  - `docs/app/index.html:233-234` (`#saveProjectBtn`, `#loadProjectBtn`) дублируют `#pipelineSaveJson`, `#pipelineLoadJson` в `#projectDialog` (`L729-731`) (**VERIFIED**).

### P2-3. Массовое дублирование JS-утилит между модулями
- **Файлы:** `docs/app/*.js` (**VERIFIED**).
- **Доказательство:**
  - `clamp` объявлена независимо в **11 файлах** (`audio.js`, `export-plan.js`, `look-lab.js`, `mask-brush.js`, `motion.js`, `palette-studio.js`, `project.js`, `showcase.js`, `start-screen.js`, `tint.js`, `transform.js`).
  - `normalizeStep` — в **5 файлах** (`look-lab.js`, `presets-model.js`, `project-repair.js`, `project.js`, `snapshots.js`).
  - `parseHexList`, `hexToRgb` — по **4 файла**; `rgbToHex`, `rgbToHsl`, `hslToRgb`, `medianCut`, `srgbToLinear`, `mulberry32`, `toBytes`, `ascii`, `luminance`, `normalizeHex` — по **3 файла**.
- **Оценка:** Ввиду отсутствия сборщика и изоляции IIFE-модулей (часть из которых тестируется в Node поодиночке), часть утилит вроде `clamp` допустимо оставить локальными, но **бизнес-логика** (`normalizeStep`, `parseHexList`/`normalizeHex`, `medianCut`, `srgbToLinear`) должна использовать единые источники (`color-core.js`, `palettes.js`, `presets-model.js`).

### P2-4. Локальный мёртвый код и несуществующие DOM-ссылки в JS
- **Файлы / участки:**
  - `docs/app/app.js:979` — `function tintIsActive()` (1 вхождение во всём репозитории — нигде не вызывается) (**VERIFIED**).
  - `docs/app/cmd-palette.js:144` — `function defaultCtx()` (1 вхождение во всём репозитории) (**VERIFIED**).
  - `docs/app/look-lab.js:43, 628` — `function randInt()`, `function canvasOf()` (по 1 вхождению во всём репозитории) (**VERIFIED**).
  - `docs/app/mask-brush.js:376` — `function brushMasks()` (1 вхождение во всём репозитории) (**VERIFIED**).
  - `docs/app/timeline.js:2059` — `document.getElementById('sourceCanvas') || document.getElementById('canvas')`: элемент `#sourceCanvas` не существует ни в HTML, ни в JS (**VERIFIED**).

### P2-5. Мёртвые CSS-селекторы и дубли внутри CSS-файлов
- **Доказательство (**VERIFIED**):**
  - Найдено **27 мёртвых CSS-классов** и **1 мёртвый ID** (`#headerExport`, `.stage-top`, `.canvas-toolbar`, `.stage-field*`, `.stage-gap`, `.stage-info`, `.stage-name`, `.zoombox`, `.theme-grid`, `.token-preview`, `.fx-add`, `.fx-applied-dot`, `.fx-glyph`, `.fx-remove`, `.fx-small`, `.help-foot`, `.page-sub`, `.prow-num`, `.prow-value`, `.resize-block`, `.sb-export`, `.lang-btn`, `.params-reset-foot`, `.mask-color-*`, `.s26-split`).
  - Точные дубли селекторов внутри одного файла: `app.css` (134), `design.css` (62), `modules.css` (15), `studio26.css` (9).
  - Конфликты `@media`: в `design.css:1800-1821` `@media (max-width: 360px)` стоит **до** `@media (max-width: 560px)` и перебивается им; правила скрытого `.rail` дублируются на `<=900px` (`design.css:1670-1684`); `.toast` теряет `env(safe-area-inset-bottom)` в `design.css:1758`.

### P2-6. Неоднородность UI-компонентов
- **Доказательство (**VERIFIED**):**
  - **2 системы тостов:** `#toast` (`app.js`/`app.css`) и `#s26Toasts` (`studio26.js`/`studio26.css`).
  - **4 паттерна строк параметров:** `.prow`, `.fmt-row`, `.field`, `.tl-field`/`.ps-field`/`.s26-field`.
  - **Кнопки:** пересечение `.page-act` и `.btn.tiny`, разные стили кнопок закрытия `✕` в диалогах.
  - **Табы:** `.seg`/`.seg-btn` в оболочке vs `.tf-tabs`/`.tf-tab` в диалоге трансформации.

### P2-7. Дублирование ключей в 4 файлах i18n
- **Файлы:** `docs/i18n.js` (352 ключа), `docs/app/i18n-app.js` (1149), `docs/app/i18n-modules.js` (78), `docs/app/i18n-studio26.js` (253) (**VERIFIED**).
- **Доказательство:** **84 ключа** дублируются между файлами (преимущественно `i18n.js` ↔ `i18n-app.js`), плюс `start-screen.js` и `cmd-palette.js` содержат собственные локальные словари `EN_STRINGS`.

### P2-8. Слепые зоны `check_doc_counts.py` и `check_release_links.cjs`
- **Доказательство:** Не проверяются `README_RU.md`, `PACKAGING.md` (в `check_doc_counts.py`) и `docs/launch/index.html`, `docs/launch/ru/index.html` (**VERIFIED**).

### P2-9. Хрупкие тесты, завязанные на внутренний текст `app.js`
- **Файлы:** `tests/web/effect-counter.test.cjs:35,46-48,71`, `preset-gallery.test.cjs`, `cmd-palette.test.cjs`, `i18n-studio26.test.cjs` (**VERIFIED**).
- **Доказательство:** Тесты режут тело функций `app.js` регулярными выражениями и проверяют точные строки кода вместо поведения.

### P2-10. Отсутствие lockfiles и расхождение зависимостей Playwright
- **Файлы:** `package.json`, `requirements.txt`, `pyproject.toml`, `.github/workflows/ci.yml:160` (**VERIFIED**).
- **Доказательство:** Нет `package-lock.json`; `playwright==1.53.0` используется в CI, но не зафиксирован в `requirements.txt`/`pyproject.toml`.

### P2-11. Устаревшие скрипты в `tools/` и хардкод локального пути
- **Файлы:** `tools/web_visual_states.py` (привязан к `2.3-*.png`), `tools/web_qa_sweep.py` (генерирует устаревший `QA_SCREENS.md`), `tools/web_a11y_check.py`, `tools/record_real_demo.cjs:384-385` (хардкод `E:\video\ffmpeg\bin\ffmpeg.exe`) (**VERIFIED**).

### P2-12. Исторические отчёты в корне `docs/` и разрозненные каталоги отчётов
- **Файлы:** `docs/WEB_PHASE_1..6_REPORT.md`, `docs/REDESIGN_REPORT_2.3.md`, `docs/DESIGN_REFRESH.md`, `docs/FINAL_REPORT.md`, `docs/audit/`, `docs/audits/`, `docs/project/`, `docs/implementation/` (**VERIFIED**).

---

## 4. Находки уровня P3

- **P3-1:** 7 неиспользуемых классов в `docs/app/index.html` (`page-params`, `page-library`, `page-stack`, `page-color`, `sb-danger`, `stat-dims`, `field-hint`) и 3 неиспользуемых ID (`histBody`, `toneDock`, `aboutLink`) (**VERIFIED**).
- **P3-2:** Заглушка в `docs/app/index.html:506` («Розовая тема. Другие темы отключены.») и `data-theme="pink"` (**VERIFIED**).
- **P3-3:** 46 из 56 тестов в `tests/web/*.test.cjs` используют самописные `process.exit(1)` вместо `node:test` (**VERIFIED**).
- **P3-4:** Устаревший docstring в `tools/check_doc_counts.py:15` (`49 web`, `53 presets`) (**VERIFIED**).
- **P3-5:** `tools/web_cache_check.py` дублирует проверки `tests/web/cache.test.cjs` (**VERIFIED**).

---

## 5. Что НЕ нужно удалять (подтверждённые контракты)

1. **`blue-noise.js` и `cache.js`** — отсутствуют в `<script>` в `index.html`, но загружаются в `worker.js` через `importScripts`.
2. **Методы `window.DSAPP`** — многие не вызываются из других модулей `docs/app/*.js`, но активно используются в **27 скриптах `tools/`** (включая `ci.yml`).
3. **`compareEffectsTitle`, `exportTitle`, `projectTitle`, `batchTitle`, `presetTitle`, `transformTitle`, `recoveryTitle`, `helpTitle`** — нужны для `aria-labelledby` диалогов; **`tfPx0..tfPy3`** — для динамического биндинга в `app.js`.
4. **Два `BLEND_MODES`** (`algorithms.js:2110` и `motion.js:8`) — разные доменные сущности.
5. **Разделение кнопок `.rail-btn`, `.tab-btn`, `.tb-btn` и индикаторов `#renderBadge`, `#statusDot`, `#dirtyDot`** — функционально обосновано.
