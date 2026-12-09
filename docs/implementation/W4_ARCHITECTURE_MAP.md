# W4-A: Карта фактической архитектуры Dither Studio

> Статус документа: **Обновлён по итогам W4-B.1–W4-B.5**. Отражает фактическую архитектуру репозитория после консолидации.

---

## 1. Реальные границы Web и Desktop

Репозиторий содержит **два независимых приложения с разными циклами релизов**, общим форматом проекта `.dstudio` (версия формата `2`) и набором паритетных проверок.

| Измерение | Web-приложение (`docs/app/`) | Windows Desktop (`ditherstudio/`) |
|---|---|---|
| **Стек** | Vanilla JS (43 файла, IIFE/UMD-глобалы), HTML, CSS, Web Worker | Python >= 3.11, PySide6, NumPy, Pillow, Numba |
| **Текущая версия кода** | `2.6.0` (`package.json`, `pro.js`, `start-screen.js`, `palette-lab.js`, `release_links.cjs`) | `2.0.0` (`ditherstudio/version.py`, `pyproject.toml`, `CHANGELOG.md`) |
| **Публичный релиз** | `web-v2.6.0` (GitHub Pages: `docs/app/`) | `v1.1.0` (`release_links.cjs`, `README*.md`, ссылки на ZIP и установщик) |
| **Объём эффектов / пресетов** | 63 эффекта, 9 категорий, 28 палитр, 99 пресетов | 32 эффекта, 20 встроенных пресетов |
| **Сборка / Деплой** | Статика без сборщика (прямой хостинг `docs/` на GitHub Pages) | PyInstaller (`DitherStudio.spec`, `tools/build_exe.ps1`, `build_release.ps1`, `.github/workflows/release.yml`) |
| **Точка пересечения** | Общий формат `.dstudio` (проверяется в `tests/web/project.test.cjs`), эталонные JSON-снимки `tests/web/desktop-effects.json` и `desktop-presets.json`, общие проверки счётчиков (`tools/check_doc_counts.py`) |

**Вывод о границах:** на уровне исполняемого кода Web и Desktop полностью изолированы (нет общего runtime-кода). Связь проходит только через спецификацию `.dstudio`, паритетные JSON-фикстуры в `tests/web/` и документацию. Desktop в рамках W4 не затрагивается.

---

## 2. Карта каталогов репозитория

| Каталог | Назначение и тип содержимого | Отслеживается в Git | Объём | Активное приложение / роль |
|---|---|---|---|---|
| `docs/app/` | **Исходный код Web-приложения** (HTML, 4 CSS, 43 JS) | Да (48 файлов) | 2.36 МБ | **Да** — продуктивный код GitHub Pages |
| `ditherstudio/` | **Исходный код Windows Desktop** (`core/`, `gui/`, `assets/`, `cli.py`) | Да | 2.11 МБ | **Да** — Desktop-приложение (вне периметра правок W4) |
| `docs/` (корень) | **Лендинг и документация Web**: `index.html`, `site.css`, `site.js`, `i18n.js`, `landing-i18n.js`, генерируемые `EFFECTS.md` / `WEB_FACTS.md`, скриншоты | Да | ~11.07 МБ (без подпапок) | **Да** — лендинг и справочники (исторические отчёты перенесены в `docs/archive/`) |
| `docs/archive/` | Архив отчётов фаз и редизайнов (`phases/`, `reports/`, `README.md`) | Да (10 файлов) | 0.19 МБ | **Нет** — исторический архив |
| `docs/launch/` | Промо-лендинг запуска (`index.html`, `ru/index.html`, медиа) | Да (70 файлов) | 12.11 МБ | Активный промо-раздел (ссылки проверяются, но вне `check_doc_counts.py`) |
| `docs/implementation/` | Отчёты фаз W2/W4 (`README.md`) и уникальные визуальные доказательства | Да (655 файлов) | **90.92 МБ** | **Справочно-архивный** (313 точных дублей удалены в W4-B.1) |
| `docs/project/`, `docs/audit/`, `docs/audits/` | Планы, аудиты 2.5/2.6/3.0, ретроспективы, `ROADMAP.md` | Да (~29 файлов) | ~0.63 МБ | **Нет** — исторические документы |
| `docs/qa/` | Сводки QA (`TEST_MATRIX.md`, `QA_SCREENS.md`, `REGRESSION_REPORT.md` и др.; `*.png`/`*.webp` в `.gitignore`) | Да (19 текстовых из 73) | 0.20 МБ в Git (16.72 МБ локально) | **Нет** — отчёты и локальный кеш скриншотов QA |
| `docs/screenshots/`, `docs/gallery/`, `docs/ref-video/` | Скриншоты (`before/` и др.), галерея, референсы видео | Да (60 файлов) | 22.08 МБ | Смешанно: часть используется лендингом/README, `before/` и старые — исторические |
| `docs/RELEASES/` | Заметки к релизам (`1.1.0.md`, `2.0.0.md`) | Да (2 файла) | 0.01 МБ | Актуальные релизные материалы |
| `tests/web/` | **Unit- и контрактные тесты Web** (57 `*.test.cjs`, 127 тестов, 4 JSON-фикстуры, `README-PARITY.md`) | Да (62 файла) | 0.73 МБ | **Да** — запускаются в CI (`web` job) и `npm run test:unit` |
| `tests/` (корень, `golden/`, `fixtures/`, `tmp/`) | Pytest-тесты Desktop, эталонные изображения, временные прогоны (`tmp/` в `.gitignore`) | Частично (`tmp/` игнорируется) | 0.56 МБ в Git | **Да** (Desktop CI) |
| `tools/` | **Активные скрипты сборки, CI, QA и генерации фактов** | Да (41 файл) | 0.42 МБ | **Да** — активная инфраструктура (`ci.yml`, `release.yml`, `package.json`) |
| `tools/archive/` | Одноразовые этапные и устаревшие скрипты (`README.md`) | Да (17 файлов) | 0.53 МБ | **Нет** — исторический архив (исключён из CI path-фильтров) |
| `marketing/` | Пресс-кит, GIF, видео, генераторы медиа (`marketing/launch/tools/`, 22 скрипта) | Частично (153 файла, `.cache/` и `.mp4` в `.gitignore`) | 23.45 МБ в Git (559 МБ локально) | Маркетинговые материалы |
| `.github/` | CI (`ci.yml`), сборка Windows (`release.yml`), шаблоны issues | Да (7 файлов) | 0.03 МБ | **Да** — оркестрация проверок |
| Локальные артефакты в корне | `.venv/`, `.tmp/` (370 МБ), `dist/` (298 МБ), `build/` (50 МБ), `release/` (402 МБ), `pip-*`, `pytest-of-news-`, `tmpif7g3gve`, `build_release_1110.log`, `CURRENT_TASK.md` | Нет (в `.gitignore`) | >1.5 ГБ локально | Локальные временные/сборочные каталоги |

---

## 3. Архитектура Web-приложения (`docs/app/`)

### 3.1. Точка входа и порядок загрузки (`docs/app/index.html`)

Веб-приложение не использует сборщик и загружает 4 CSS-файла и 40 из 43 JS-модулей последовательно через теги `<link>` и `<script>` в глобальную область `window` (ещё 3 файла — `worker.js`, `blue-noise.js`, `cache.js` — работают в контексте Web Worker).

```mermaid
flowchart TD
    HTML["index.html (DOM + 285 IDs)"] --> CSS["CSS-слой: app.css → design.css → modules.css → studio26.css"]
    HTML --> I18N["i18n: ../i18n.js → i18n-app.js → i18n-modules.js → (в конце) i18n-studio26.js"]
    HTML --> CORE["Ядро алгоритмов и данных: color-core.js → algorithms.js → palettes.js → masklib.js → transform.js → tint.js"]
    HTML --> MODELS["Модели и экспорт: codec.js → zip.js → project.js → project-repair.js → storage.js → vector.js → pdf.js → separations.js → presets-model.js → export-plan.js → batch-model.js → motion.js → audio.js → webm-muxer.js → packs.js"]
    HTML --> SHELL["Оболочка UI (2.0–2.5): app.js (DSAPP) → pro.js (DSPRO, DSEXPORT, DSMASK) → timeline.js (DSA_TIMELINE) → palette-studio.js"]
    HTML --> S26["Слой Studio 2.6: studio26.js (DSSTUDIO) → cmd-palette.js → start-screen.js → look-lab.js → palette-lab.js → mask-brush.js → snapshots.js → showcase.js"]
    CORE --> WORKER["worker.js (importScripts: color-core.js, blue-noise.js, algorithms.js, cache.js, tint.js)"]
```

### 3.2. Модули `docs/app/*.js`: назначение, глобалы и потребители

| Слой | Файл (размер) | Экспорт / Глобал | Ответственность и потребители |
|---|---|---|---|
| **i18n** | `../i18n.js` (33 КБ), `i18n-app.js` (124 КБ), `i18n-modules.js` (6.8 КБ), `i18n-studio26.js` (40 КБ) | `window.DS_I18N` | Словарь RU→EN (последовательно дополняется через `i18n.add`). Есть пересечение ключей (84 дубля) и отдельные `EN_STRINGS` внутри `start-screen.js` и `cmd-palette.js`. |
| **Ядро рендера** | `color-core.js` (40 КБ), `algorithms.js` (361 КБ), `blue-noise.js` (29 КБ), `cache.js` (7 КБ), `tint.js` (3.9 КБ), `worker.js` (6.6 КБ) | `DSA_COLOR`, `DSA`, `BLUE_NOISE`, `DSA_CACHE`, `DS_TINT` | 63 эффекта, 9 категорий, 28 палитр, цветовые пространства, LRU-кэш префиксов стека. `blue-noise.js` и `cache.js` загружаются только в `worker.js` через `importScripts`. |
| **Маски и геометрия** | `masklib.js` (15 КБ), `transform.js` (35 КБ), `compare.js` (3.2 КБ), `histogram.js` (6.2 КБ) | `DSA_MASKS`, `DSTRANSFORM`, `DSA_COMPARE`, `DSA_HIST` | Математические/растровые маски, кроп/перспектива, сравнение, гистограмма. Используются в `app.js`, `pro.js`, `mask-brush.js`, `snapshots.js`. |
| **Кодеки и проект** | `codec.js` (60 КБ), `zip.js` (19 КБ), `project.js` (51 КБ), `project-repair.js` (13 КБ), `storage.js` (7.5 КБ) | `DSCODEC`, `DSZIP`, `DSPROJECT`, `DSA_PROJECT_REPAIR`, `DSSTORE` | 16-bit/EXIF, ZIP, формат `.dstudio`, восстановление битых проектов, IndexedDB/localStorage. |
| **Экспорт и печать** | `vector.js` (22 КБ), `pdf.js` (6.3 КБ), `separations.js` (7.2 КБ), `export-plan.js` (14.5 КБ), `batch-model.js` (7.1 КБ) | `DSA_VECTOR`, `DSA_PDF`, `DSA_SEPARATIONS`, `DSA_EXPORT_PLAN`, `DSA_BATCH_MODEL` | SVG, PDF, цветоделение CMYK/RGB, расчёт пачки. Потребитель — `pro.js`. |
| **Анимация и звук** | `motion.js` (20 КБ), `audio.js` (17 КБ), `webm-muxer.js` (12.7 КБ), `timeline.js` (122 КБ) | `DSA_MOTION`, `DSA_AUDIO`, `DSA_WEBM_MUXER`, `DSA_TIMELINE` | Ключевые кадры, BPM, аудио-реактивность, сборка WebM, док-панель Timeline (`#timelineDockHost`). |
| **Пресеты и палитры (2.0–2.5)** | `palettes.js` (11 КБ), `palette-studio.js` (17 КБ), `presets-model.js` (9.4 КБ), `preset-gallery.js` (4.4 КБ), `thumbs.js` (4.6 КБ), `packs.js` (5.9 КБ) | `DSA_PALETTES`, `DSA_PALETTE_STUDIO`, `DSA_PRESETS_MODEL`, `DSA_GALLERY`, `DSA_THUMBS`, `DSA_PACKS` | Редактор палитр 2.5 (`palette-studio.js` — до сих пор вызывается из `app.js:7203`), модель пресетов/паков, геометрия галереи 2.5. |
| **Основная оболочка** | `app.js` (384 КБ, 8490 строк), `pro.js` (207 КБ, 4716 строк) | `DSAPP`, `DSPRO`, `DSEXPORT`, `DSMASK` | `app.js`: состояние, стек, инспектор, библиотека, пресеты (`PRESETS`), темы, базовый рендер. `pro.js`: расширенный экспорт, проекты, пачка, мобильные шторки и диалоги. |
| **Слой Studio 2.6** | `studio26.js` (17 КБ), `cmd-palette.js` (43 КБ), `start-screen.js` (85 КБ), `look-lab.js` (65 КБ), `palette-lab.js` (108 КБ), `mask-brush.js` (46 КБ), `snapshots.js` (46 КБ), `showcase.js` (59 КБ) | `DSSTUDIO`, `DSA_CMDPAL`, `DSA_START`, `DSA_LOOKLAB`, `DSA_PALETTE_LAB`, `DSA_MASK_BRUSH`, `DSA_SNAPSHOTS`, `DSA_SHOWCASE` | Надстройка 2.6: полноэкранные рабочие области поверх оболочки, палитра команд, стартовый экран, генератор стилей, новый редактор палитр (`palette-lab.js`), кисть масок, снимки, витрина. Большинство инжектируют собственный `<style data-s26="...">`. |

### 3.3. Неочевидные зависимости между каталогами

1. **`tests/web/` ↔ `docs/app/app.js` (хрупкое чтение исходника):** `tools/docs_facts.cjs` и `tests/web/effect-counter.test.cjs` парсят текст `app.js` (скобочным парсером / regex), вырезая литералы `PRESETS`, `THEMES` и тела функций. Любой рефакторинг синтаксиса или имён функций в `app.js` может сломать эти скрипты без падения браузерного UI.
2. **`docs/app/app.js` ↔ `tools/*.py` (контракт `DSAPP`):** 27 скриптов в `tools/` вызывают внутренние методы `window.DSAPP` (например, `clearWorkspace`, `renderFullResult`, `setEngine` и др.), которые не вызываются другими JS-модулями самого приложения.
3. **`docs/app/index.html` ↔ `tools/docs_facts.cjs`:** список `<script src="...">` в `index.html` парсится генератором фактов как индекс модулей Web-приложения.
4. **`docs/app/pro.js` ↔ `timeline.js`:** `pro.js` закрывает док-панель Timeline через явный метод `window.DSA_TIMELINE.close()` (ручная эмуляция `<dialog>` API в `timeline.js` удалена в W4-B.2).
5. **Web ↔ Desktop через `.venv` / `DITHER_STUDIO_PYTHON`:** тест `tests/web/project.test.cjs:483` запускает Python-интерпретатор (по умолчанию `.venv\Scripts\python.exe` или переменную окружения `DITHER_STUDIO_PYTHON`) для проверки совместимости `.dstudio` с `ditherstudio.core.project.Project`.

---

## 4. Источники истины (текущее состояние)

| Сущность | Фактический источник истины | Дублирование и расхождения |
|---|---|---|
| **Эффекты (63 Web / 32 Desktop), категории (9), палитры (28)** | Web: `docs/app/algorithms.js` (`DSA`); Desktop: `ditherstudio/core/effects.py` → `tests/web/desktop-effects.json` | Хорошо автоматизировано через `tools/gen_effects_doc.cjs` и `tools/check_doc_counts.py`. Ручной дубль обнаружен в `PACKAGING.md:26` («31 эффект» вместо 32). |
| **Пресеты (99 Web / 20 Desktop)** | Web: `const PRESETS` в `docs/app/app.js`; Desktop: `ditherstudio/core/presets.py` → `tests/web/desktop-presets.json` | Вынесение `PRESETS` в отдельный модуль-данных отсутствует; `docs_facts.cjs` вырезает их парсером из `app.js`. |
| **Версия Desktop (`2.0.0`)** | `ditherstudio/version.py` | Проверяется `tools/check_version.py` (`version.py`, `pyproject.toml`, `CHANGELOG.md`). |
| **Публичный релиз Windows (`1.1.0`)** | `tools/release_links.cjs` (`WINDOWS.version`) | Упоминается в `README.md`, `README_RU.md`, `PACKAGING.md`, `docs/index.html`, `docs/launch/`. |
| **Версия Web (`2.6.0`)** | **Единого источника нет** | Захардкожена минимум в 6 точках кода (`package.json`, `tools/release_links.cjs`, `pro.js:21`, `start-screen.js:24`, `palette-lab.js:25`, `docs/app/index.html`) + в документации. Автоматической сверки консистентности `2.6.0` нет. |
| **Режимы смешивания (`BLEND_MODES`)** | `docs/app/algorithms.js:2110` (композитинг слоёв) и `docs/app/motion.js:8` (анимационные дорожки) | Разные сущности с одинаковым именем константы (разделение обосновано). |
