# W4-A: План безопасной консолидации (W4-B)

> Статус документа: **W4-A (План на согласование)**.
> Выполнение этапов **W4-B** начинается только после ревью и подтверждения отчётов W4-A.
> **Главный принцип:** каждый блок изменений — отдельный логический шаг с обязательным прогоном проверок. Массовое удаление за один проход запрещено.

---

## Целевая архитектура CSS (предложение без создания лишних файлов)

Объединять 4 файла в один монолит **не нужно**, но необходимо развести их ответственность так, чтобы исчезли 206 пересекающихся селекторов и каскадные конфликты:

1. **`design.css` (подключается 1-м!):** исключительно дизайн-токены (`:root`), цветовые переменные Rose Quartz, типографика, базовый reset и универсальные примитивы (`.btn`, `.chip`, `.check`, `.switch`, `.seg`). Никаких переопределений конкретных панелей и `@media` от оболочки.
2. **`app.css` (подключается 2-м):** раскладка рабочего пространства (`#shell`, `.topbar`, `.rail`, `#inspector`, `.stage`, `.stage-bar`, `.canvas-dock`, `#tabbar`), диалоги, статус-бар и **единая** сетка `@media`-брейкпоинтов (`<= 1280px`, `<= 900px`, `<= 560px`, `<= 360px` в правильном убывающем порядке) с жёстким соблюдением тап-таргетов >= 44 px.
3. **`modules.css` (подключается 3-м):** изолированные стили подсистем (`.tl-*` Timeline, `.ps-*` Palette Studio, `.tf-*` Transform, Motion/Audio/Masks).
4. **`studio26.css` (подключается 4-м):** каркас полноэкранных студий 2.6 (`.s26-*`) и поэтапный перенос туда инлайнового CSS из `DSSTUDIO.css()` (или строгая фиксация префикса `.s26-*`).

---

## Последовательность этапов W4-B

### Этап 1. Исправление критических пробелов в тестах и источниках истины (P0, P1)
- **Действия:**
  1. Починить `tests/web/e1-effects-presets-qa.test.cjs`: обеспечить реальную загрузку/передачу 99 пресетов, убрать silent no-op.
  2. Вынести Web-версию (`2.6.0`) в единый источник истины (или добавить проверку в `tools/check_version.py` / новый тест в `tests/web/`), сверяющий `package.json`, `tools/release_links.cjs`, `pro.js`, `start-screen.js`, `palette-lab.js`, `docs/app/index.html`.
  3. Добавить unit-тесты на Undo/Redo (`pushHistory`/`restoreHistory`) в `tests/web/`.
  4. Исправить опечатки в `PROJECT_STATUS.md:213`, `TESTING.md:315` («63 эффектовх») и `PACKAGING.md:26` («31 эффект» → «32 эффекта»); расширить `check_doc_counts.py` и `check_release_links.cjs` на `README_RU.md`, `PACKAGING.md`, `docs/launch/*.html`.
- **Проверка после этапа:** `npm run test:unit`, `python tools/check_version.py`, `python tools/check_doc_counts.py`.

### Этап 2. Удаление подтверждённого мёртвого JS-кода и очистка i18n (P2)
- **Действия:**
  1. Проверить и удалить неиспользуемые функции: `tintIsActive` (`app.js:979`), `defaultCtx` (`cmd-palette.js:144`), `randInt` и `canvasOf` (`look-lab.js:43, 628`), `brushMasks` (`mask-brush.js:376`), мёртвый фоллбэк `#sourceCanvas` (`timeline.js:2059`).
  2. Удалить 84 дублирующихся ключа перевода из `i18n-app.js` / `i18n-modules.js` / `i18n-studio26.js` (сверкой приоритета загрузки словарей `docs/i18n.js` → `i18n-app.js` → `i18n-modules.js` → `i18n-studio26.js`).
- **Проверка после этапа:** `npm run test:unit`, `tests/web/i18n-studio26.test.cjs`, `tests/web/i18n-release.test.cjs`, `npm run test:browser:smoke`.

### Этап 3. Устранение дублирующейся логики в JS (P1, P2)
- **Действия:**
  1. Устранить дублирование бизнес-функций: переиспользовать `normalizeStep` (`presets-model.js` / `project-repair.js`), `parseHexList` / `normalizeHex` / `medianCut` / `srgbToLinear` (`color-core.js` / `palettes.js`) там, где модули уже загружаются вместе.
  2. **Спорный компонент (требует согласования):** `palette-studio.js` (2.5) vs `palette-lab.js` (2.6). Решить: либо переключить `app.js:7203` на `DSA_PALETTE_LAB` (в режиме редактирования палитры) и вывести `palette-studio.js` из активного кода, либо зафиксировать `palette-studio.js` как лёгкий инспекторский диалог, убрав дублирующие цветовые хелперы.
  3. **Спорный компонент (требует согласования):** `timeline.js` (эмуляция `.showModal()`, `.close()`, `.open` на `<section id="timelineDialog">`). Убрать мёртвые вызовы из `pro.js:4100-4101`, перевести внутренние вызовы на `open()`/`closeDock()`, проверив предварительно все тесты в `tools/`.
- **Проверка после этапа:** `npm run test:unit`, `python tools/web_phase1_check.py`, `python tools/web_phase4_check.py`, `python tools/web_2_6_final_look_palette.py`.

### Этап 4. Консолидация HTML/DOM и UI-компонентов (P1, P2, P3)
- **Действия:**
  1. Вынести `<dialog id="compareEffectsDialog">` из `#deck` к остальным `<dialog>` в конец `<body>`.
  2. Убрать мёртвую ветку `data-tab="project"` в `pro.js:4091-4093, 4120` и упростить перенос `#sidebar` / `#sidebarSlot`.
  3. Устранить скрытые и явные дубли контролов в `index.html` (согласовать удаление `#focusChk` или `#focusBtn`, скрытых `#importBtn`/`#exportSide`, лишних кнопок `.json` в `#projectDialog`).
  4. Очистить 7 неиспользуемых классов и 3 неиспользуемых ID (`histBody`, `toneDock`, `aboutLink`) в `index.html`.
  5. Унифицировать тосты (`#toast` vs `#s26Toasts`) или чётко зафиксировать единый рендер через `DSSTUDIO.toast`, а также выровнять строки параметров (`.prow` / `.fmt-row` / `.field`).
- **Проверка после этапа:** `npm run test:unit`, `python tools/web_ui_check.py`, `python tools/web_phase2_check.py`, `python tools/web_phase3_check.py`.

### Этап 5. Консолидация и очистка CSS (P1, P2)
- **Действия:**
  1. Поменять порядок подключения в `index.html`: `design.css` → `app.css` → `modules.css` → `studio26.css`.
  2. Перенести токены в `design.css`, а дублирующие правила оболочки — в `app.css` (устранить 206 пересечений и 134+62+15+9 внутренних дублей).
  3. **Исправить критические баги мобильного CSS:** вернуть тап-таргеты `>= 44px` на `<= 900px` (`design.css:1658-1748`), удалить `#langBtn { display: none !important; }` (`design.css:1814`), поставить `@media (max-width: 360px)` **после** `@media (max-width: 560px)`, вернуть `env(safe-area-inset-bottom)` для `.toast`.
  4. Удалить 27 подтверждённых мёртвых CSS-классов и `#headerExport` (после повторного grep по всему `docs/app/`, `tests/web/`, `tools/`).
- **Проверка после этапа:** `python tools/web_phase5_check.py`, `python tools/web_phase6_check.py --skip-live`, визуальная проверка на `1440px`, `900px`, `390px`, `360px` без ошибок консоли.

### Этап 6. Организация `tools/` и QA-инфраструктуры (P1, P2)
- **Действия:**
  1. Разделить `tools/` на логические подпапки (например: `tools/build/`, `tools/ci/`, `tools/qa/`, `tools/archive/`), предварительно обновив пути в `.github/workflows/ci.yml`, `release.yml` и `package.json`.
  2. Вывести в архив (или удалить после согласования) устаревшие скрипты: `web_visual_states.py`, `web_qa_sweep.py`, `web_cache_check.py`, а разовые `web_2_5_*`, `web_2_6_final_*`, `browser_*_qa.cjs` перенести в `tools/archive/` (или объединить недостающие проверки в `ci.yml`).
  3. Убрать хардкод пути `E:\video\ffmpeg\bin\` в `tools/record_real_demo.cjs` (заменить на `process.env.FFMPEG_PATH || 'ffmpeg'`).
  4. Зафиксировать зависимости: добавить `package-lock.json` (если используется `node_modules`) и согласовать версию `playwright==1.53.0` между `ci.yml` и `requirements.txt` / отдельным `requirements-qa.txt`.
- **Проверка после этапа:** полный прогон `npm run test:unit`, `npm run test:browser:smoke`, `python tools/run_browser_suite.py` (без повторной установки Playwright!).

### Этап 7. Архивирование документации и очистка тяжёлых ресурсов (P0, P2)
- **Действия:**
  1. Организовать архив исторической документации (`docs/archive/`): перенести туда `docs/WEB_PHASE_1..6_REPORT.md`, `docs/REDESIGN_REPORT_2.3.md`, `docs/DESIGN_REFRESH.md`, `docs/FINAL_REPORT.md`, старые отчёты из `docs/audit/`, `docs/audits/`, `docs/project/`, `docs/implementation/`. Оставить README простой точкой входа.
  2. Проверить ссылки во всех `*.md` и `*.html` перед перемещением/удалением тяжёлых медиафайлов.
  3. Удалить из актуального дерева Git подтверждённые дубли и устаревшие скриншоты этапов (`docs/implementation/w2-s0-baseline`, `w2-shots`, `w2-s1..s8` — до 137 МБ; `docs/screenshots/before/` — 5.85 МБ), сохранив все ссылки в `README*.md`, `docs/index.html`, `docs/launch/` и не переписывая историю Git.
- **Проверка после этапа:** `node tools/check_release_links.cjs`, `python tools/check_doc_counts.py`, `npm run test:unit`, сборка и проверка GitHub Pages (`docs/`).

---

## Обязательные гейты приёмки для каждого этапа W4-B
1. Отсутствие битых ссылок на DOM IDs, функции, классы и файлы.
2. `npm run test:unit` (0 упавших тестов, без skip).
3. `python tools/web_smoke.py` и релевантные `web_phase*_check.py` (0 ошибок консоли).
4. Проверка CSS-переменных и мобильной вёрстки на `390px` / `360px` (тап-таргеты >= 44 px, доступный `#langBtn`).
5. Проверка `docs/` на готовность к публикации на GitHub Pages.
