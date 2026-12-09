# W4-B.2: Отчёт о консолидации JavaScript, DOM и i18n

> Дата: 2026-12-09
> База: `W4_ARCHITECTURE_MAP.md`, `W4_LEGACY_AUDIT.md`, `W4_CLEANUP_PLAN.md`, `W4_B1_REPORT.md`
> Цель: устранение подтверждённого legacy в JavaScript, DOM и i18n Web-приложения без изменения алгоритмов обработки изображений и формата `.dstudio`.

---

## 1. Проверка тестовой среды (п. 1)

- При запуске `npm run test:unit` с `DITHER_STUDIO_PYTHON=D:\Python311\python.exe` получено **118 passed, 0 failed** (включая `project.test.cjs:483` — совместимость `.dstudio` с `ditherstudio.core.project.Project`).
- Подтверждено, что единичный сбой на этапе W4-B.1 был вызван исключительно неисправным локальным окружением `.venv` (`ImportError: DLL load failed while importing _imaging`), а не кодом приложения или тестами.

---

## 2. Таблица ответственности 43 модулей `docs/app/*.js` (п. 2)

| Слой | Модули | Публичные глобалы | Инициализация и слушатели | Основные потребители |
|---|---|---|---|---|
| **i18n** | `../i18n.js`, `i18n-app.js`, `i18n-modules.js`, `i18n-studio26.js` | `DS_I18N` | `DOMContentLoaded`, `MutationObserver` в `i18n.js` | Все UI-модули |
| **Ядро рендера** | `color-core.js`, `algorithms.js`, `blue-noise.js`, `cache.js`, `tint.js`, `worker.js` | `DSA_COLOR`, `DSA`, `BLUE_NOISE`, `DSA_CACHE`, `DS_TINT` | Нет глобальных слушателей (`worker.js` грузит 5 модулей через `importScripts`) | `app.js`, `pro.js`, `timeline.js`, Studio 2.6 |
| **Маски и геометрия** | `masklib.js`, `transform.js`, `compare.js`, `histogram.js` | `DSA_MASKS`, `DSTRANSFORM`, `DSA_COMPARE`, `DSA_HIST` | Без глобальных слушателей | `app.js`, `pro.js`, `mask-brush.js`, `snapshots.js` |
| **Кодеки и проекты** | `codec.js`, `zip.js`, `project.js`, `project-repair.js`, `storage.js` | `DSCODEC`, `DSZIP`, `DSPROJECT`, `DSA_PROJECT_REPAIR`, `DSSTORE` | Без глобальных слушателей | `app.js`, `pro.js`, `start-screen.js` |
| **Экспорт и печать** | `vector.js`, `pdf.js`, `separations.js`, `export-plan.js`, `batch-model.js` | `DSA_VECTOR`, `DSA_PDF`, `DSA_SEPARATIONS`, `DSA_EXPORT_PLAN`, `DSA_BATCH_MODEL` | Без глобальных слушателей | `pro.js` |
| **Анимация и звук** | `motion.js`, `audio.js`, `webm-muxer.js`, `timeline.js` | `DSA_MOTION`, `DSA_AUDIO`, `DSA_WEBM_MUXER`, `DSA_TIMELINE` | `AudioContext` (с закрытием), `window.addEventListener('ds-language')` с защитой `langHooked` | `app.js`, `pro.js`, `project.js` |
| **Пресеты и палитры 2.0–2.5** | `palettes.js`, `palette-studio.js`, `presets-model.js`, `preset-gallery.js`, `thumbs.js`, `packs.js` | `DSA_PALETTES`, `DSA_PALETTE_STUDIO`, `DSA_PRESETS_MODEL`, `DSA_GALLERY`, `DSA_THUMBS`, `DSA_PACKS` | Без глобальных слушателей | `app.js`, `pro.js`, `start-screen.js` (fallback) |
| **Оболочка UI** | `app.js`, `pro.js` | `DSAPP`, `DSPRO`, `DSEXPORT`, `DSMASK` | `boot()`, `ResizeObserver(#canvasShell)`, `DOMContentLoaded`, глобальные хоткеи и resize | Весь интерфейс и 27 скриптов `tools/` |
| **Слой Studio 2.6** | `studio26.js`, `cmd-palette.js`, `start-screen.js`, `look-lab.js`, `palette-lab.js`, `mask-brush.js`, `snapshots.js`, `showcase.js` | `DSSTUDIO`, `DSA_CMDPAL`, `DSA_START`, `DSA_LOOKLAB`, `DSA_PALETTE_LAB`, `DSA_MASK_BRUSH`, `DSA_SNAPSHOTS`, `DSA_SHOWCASE` | `registerModule`, `whenReady`/`DOMContentLoaded`, `start-screen.js` снимает `keydown` при `hide()` | Между собой через `DSSTUDIO` и `DSAPP` |

---

## 3. Удалённые compatibility API, функции и DOM-элементы (п. 3, 4)

### Удалённые compatibility wrappers и мёртвый JS-код
1. **`docs/app/timeline.js`:**
   - Удалена ручная эмуляция `<dialog>` API (`.open`, `.showModal()`, `.close()`) на `<section id="timelineDialog">` (класс `.tl-dialog` также убран).
   - Введены явные `openDock(dlg)` / `closeDock(dlg)` и публичные методы `DSA_TIMELINE.close()` и `DSA_TIMELINE.isOpen()`.
   - Удалён мёртвый фоллбэк `document.getElementById('sourceCanvas') ||` (`timeline.js:2059`) — `#sourceCanvas` не существует.
2. **`docs/app/pro.js`:**
   - Вызов `tl.open && tl.close()` в `openSheet()` заменён на `window.DSA_TIMELINE.close()`.
   - Удалена недостижимая ветка `openSheetName === 'sidebar'` / `data-tab="project"` (`pro.js:4091-4093, 4120, 4125`).
   - Удалены обращения к удалённому дублю `#focusChk` (`pro.js:4348-4349, 4553`).
3. **`docs/app/app.js`:**
   - Удалена неиспользуемая функция `tintIsActive()` (`app.js:979`).
   - Удалена привязка всегда скрытой кнопки `#exportSide` (`app.js:950, 7633-7634`).
4. **Локальный мёртвый код в модулях 2.6:**
   - `docs/app/cmd-palette.js`: удалена неиспользуемая `defaultCtx()`.
   - `docs/app/look-lab.js`: удалены неиспользуемые `randInt()` и `canvasOf()`.
   - `docs/app/mask-brush.js`: удалена неиспользуемая `brushMasks()`.

### Очистка DOM и CSS (`docs/app/index.html`, `docs/app/design.css`)
- `<dialog id="compareEffectsDialog">` перенесён из середины `<div class="deck" id="deck">` к остальным `<dialog>` в конец `<body>`.
- Удалена всегда скрытая кнопка `#exportSide` (и правило `#sidebar #exportSide` в `design.css:729`).
- Удалён дублирующий переключатель `#focusChk` (оставлена каноническая кнопка `#focusBtn` с `aria-pressed` и `F11`).
- Удалены 7 неиспользуемых классов разметки: `page-params`, `page-library`, `page-stack`, `page-color`, `sb-danger`, `stat-dims`, `field-hint`.

---

## 4. Анализ повторяющихся утилит и lifecycle (п. 5, 6)

- **`normalizeStep` в 5 файлах:** сравнение подтвердило **5 разных контрактов** (`look-lab.js` — авто-тон по статистике; `presets-model.js` — нормализация шага/кортежа пресета; `project-repair.js` — ремонт шага с журналом `issues`; `project.js` — строгая валидация `.dstudio` с группами до глубины 4; `snapshots.js` — нормализация снимка с `maskId`). Объединение в один helper нарушило бы разделение ответственности.
- **`clamp` в 11 файлах:** модули (`audio.js`, `export-plan.js`, `motion.js`, `project.js`, `tint.js`, `transform.js` и др.) тестируются в Node изолированно друг от друга без сборщика. Локальная 1-строчная `clamp` оставлена для сохранения автономности модулей.
- **Lifecycle и слушатели:** проверены `ResizeObserver` (`app.js`), `AudioContext` (`audio.js` — закрывается в `finally`, `timeline.js` — закрывается при закрытии дока), `MutationObserver` (`i18n.js`) и глобальные `addEventListener` (`start-screen.js` снимает `keydown` в `hide()`, `timeline.js` защищён флагом `langHooked`). Утечек и повторных подписок не обнаружено.

---

## 5. Разбор 21 семантического конфликта i18n (п. 8)

1. **Устранена реальная смысловая коллизия `"Сглаживание"`:**
   - В эффектах (`algorithms.js:5983, 6001`) `"Сглаживание"` означает `"Antialiasing"` (`i18n-app.js`).
   - В Timeline (`timeline.js:837`, `#tlKfEase`) `"Сглаживание"` означало `"Easing"`, но из-за порядка загрузки словарей перекрывалось `"Antialiasing"`.
   - Подпись `#tlKfEase` изменена на `"Сглаживание перехода"`, а ключ в `i18n-modules.js` — на `'Сглаживание перехода': 'Easing'`.
2. **Удалены 22 недостижимые перекрытые записи** (18 из `i18n-app.js` и 4 из `i18n-modules.js`), которые гарантированно перекрывались более ранними словарями (`i18n.js` → `i18n-app.js` → `i18n-modules.js`).
   - Итого: пересечение ключей между всеми 4 файлами i18n сведено к **0**.

---

## 6. Результаты проверок

| Проверка | Результат |
|---|---|
| `node --check` (все изменённые JS) | **PASS** |
| `npm run test:unit` (`DITHER_STUDIO_PYTHON=D:\Python311\python.exe`) | **118 passed, 0 failed** + `docs_facts.cjs --check`, `gen_effects_doc.cjs --check`, `check_release_links.cjs` |
| `D:\Python311\python.exe tools/web_smoke.py` | **PASS** (`browser smoke: OK`, `mobile: bottom sheets OK`) |
| `D:\Python311\python.exe tools/web_phase3_check.py` | **21 passed, 0 failed** (маски, undo/redo, сравнение эффектов, параметры, 0 ошибок консоли) |
| `D:\Python311\python.exe tools/web_phase4_check.py` | **71 passed, 0 failed, 0 skipped** (пресеты, `.dstudio`, палитры, пачка, Timeline/экспорт, SVG) |
| `D:\Python311\python.exe tools/web_phase5_check.py` | **123 passed, 0 failed, 0 skip** (десктоп/мобильная адаптивность, RU/EN, a11y, worker, кэш) |

---

## 7. Список коммитов (без push)

1. `0323567` — `refactor(app): remove obsolete DOM and compatibility paths` (также обновлён `docs/WEB_FACTS.md` под `DSA_TIMELINE.close`/`isOpen`)
2. `48cab5f` — `refactor(i18n): resolve remaining semantic key collisions`

---

## 8. Оставшиеся задачи (для W4-B.3)

- Архитектурное разведение `docs/app/app.css` и `docs/app/design.css` (оставшиеся 206 пересечений селекторов и 27 мёртвых CSS-классов).
- Добавление unit-тестов на стек Undo/Redo в `tests/web/`.
- Сохранены по обоснованным причинам: `#importBtn` (используется на десктопе в `#sidebar`), `#sidebarSlot` + `syncPanel()` (перенос панели на мобильных в `#moreBody`), `id="timelineDialog"` на `<section>` (селектор-якорь), `palette-studio.js` (callback-редактор инспектора + 4K градиент).
