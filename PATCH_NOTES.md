# Dither Studio — Полный пакет исправлений и улучшений (v3: Волна 1 + Волна 2)

Накопительный overlay-архив: содержит только изменённые и новые файлы с точными путями от корня репозитория. Все 20 эталонных golden-хешей (`tests/golden/preset_hashes.json`), контрасты WCAG AA (`tests/test_theme.py`) и счётчики команд (`tests/web/final-acceptance-ui.test.cjs`) остаются зелёными.

## Как применить

1. Создайте ветку в локальном репозитории `dither-studio`:
   ```powershell
   git checkout -b fix/audit-and-ux-v3
   ```
2. Распакуйте `dither-studio-improvements-v3.zip` в корень репозитория с заменой файлов.
3. Проверьте тесты:
   ```powershell
   pytest tests/test_improvements.py tests/test_pipeline.py tests/test_svg_export.py tests/test_theme.py tests/test_i18n.py tests/test_regression.py
   node tests/web/cache.test.cjs
   node tests/web/vector.test.cjs
   node tests/web/final-acceptance-ui.test.cjs
   ```

---

## Волна 2: Новые функции, PWA и ускорение загрузки веба

### Буфер обмена (`Ctrl+V` / `Ctrl+Shift+C`) — Desktop и Web
- **Desktop (`ditherstudio/gui/main_window.py`, `main_window_project.py`, `i18n.py`)**:
  - `Ctrl+V` («Вставить изображение»): открывает картинку или локальный файл-изображение из буфера обмена (при фокусе в текстовом поле / `QSpinBox` не перехватывает обычную вставку текста).
  - `Ctrl+Shift+C` («Копировать результат»): копирует готовое обработанное изображение прямо в буфер обмена.
- **Web (`docs/app/app.js`, `docs/app/i18n-app.js`, `docs/app/index.html`)**:
  - Глобальная вставка изображений по `Ctrl+V` (безопасно пропускает текстовый ввод и открытые диалоги).
  - `Ctrl+Shift+C` (и `Ctrl+C` при отсутствии выделенного текста вне полей ввода) рендерит и копирует результат в буфер обмена как PNG (`window.DSAPP.copyResultToClipboard()`).

### Исправление `ShapeDesignerEffect` (`ditherstudio/core/effects/shapes.py`)
- Добавлены `ctx.check_cancel()` и `ctx.report(1.0)`.
- Возврат через `self._result(image, out_rgb)` сохраняет `source_path`, `meta` (`dpi`, `exif`) и копирует `alpha` вместо передачи общей ссылки.

### Ускорение старта веба и офлайн-PWA (`docs/app/`)
- **`docs/app/index.html`**: добавлен `defer` для всех 41 внешнего скрипта (параллельная загрузка без блокировки парсинга HTML при сохранении строгого порядка выполнения), `<link rel="preload">` для `algorithms.js` и `app.js`, подключение манифеста и `apple-touch-icon`.
- **`docs/app/manifest.webmanifest` и `docs/app/icon.svg`**: полноценный W3C Web App Manifest в фирменной палитре Rose Quartz (`#FBE9EF`, `standalone`) — веб-версию можно установить как отдельное приложение.
- **`docs/app/sw.js`**: автономный Service Worker (строго same-origin, stale-while-revalidate для всех JS/CSS оболочки + network-first с кэш-фоллбэком для HTML). Автоматически активируется на HTTPS (GitHub Pages) и по флагу `?pwa=1` локально, чтобы не мешать локальной разработке и Playwright-тестам.

---

## Волна 1: Критические баги, производительность и полировка UI (также в архиве)

- **`ditherstudio/core/pipeline.py`**: сохранение `step.mask` в `Pipeline.copy()`; быстрый отпечаток исходного `ImageData` в ключе `RenderCache`.
- **`ditherstudio/core/vector.py`**: масштабирование `<path>` при `scale != 1.0` и учёт `alpha`/`alpha_floor` в режиме `pixel`.
- **`ditherstudio/core/accelerate.py` и `ditherstudio/core/effects/halftone.py`**: параллельный Numba-кернел `am_coverage_kernel` (`prange`), построчный чанкинг в NumPy-резерве, дедупликация Oklab и быстрая ветка для 2-цветных RGB-палитр.
- **`ditherstudio/core/color.py`**: чанкинг `_kmeans_refine()` без ~200 МБ временных аллокаций.
- **`ditherstudio/core/previews.py` и `ditherstudio/gui/recent.py`**: раздельные папки кэша `thumbs/effects` и `thumbs/projects`.
- **`ditherstudio/core/effects/base.py` и `ditherstudio/core/print_workflow.py`**: координаты тайлов в `RenderContext` и безопасная `tiled_render_pipeline()`.
- **`ditherstudio/cli.py`**: проброс `global_mask` из `.dstudio` в `render`/`svg`, флаги `--bit-depth`, `--dpi`, `--resize`.
- **`docs/app/blue-noise.js`**: нативная 64×64 rank-normalised матрица с равномерным распределением `[0, 1)` (`std = 0.2887`).
- **`docs/app/worker.js` и `docs/app/algorithms.js`**: защита от detached `ArrayBuffer` на кэш-хите, передача `originalImage` для `globalMask`, разделение ключей fast/full-превью по фактическому размеру кадра.
- **`ditherstudio/gui/` (`sidebar.py`, `dialogs.py`, `main_window_export.py`, `pipeline_panel.py`, `main_window_pipeline.py`, `theme.py`)**: `SVG` в списке форматов, поля «Допуск цвета» и «Сглаживание контура» в `ExportDialog`, бейджи состояния шагов в `PipelinePanel`, восстановление `global_mask` из пользовательских пресетов.
- **`docs/app/app.css` и `docs/app/studio26.css`**: `prefers-reduced-motion: reduce`, `tabular-nums`, чёткие `:focus-visible`.
- **`optional_algorithm_patches/`** и **`tools/clean_repo_size.ps1`**: опциональные алгоритмические патчи (уже применены, эталоны пересобраны; в папке — запись решения и как откатить) и скрипт очистки репозитория от тяжёлых QA-скриншотов.

## Что поправлено при применении v3 к текущему `main`

- **`RisoEffect`**: v3 откатывал масштабирование приводки (`dx = float(params["misregistration"])`) — возвращено `px(..., minimum=0.0)` из «Волны 1.5», иначе 4K снова расходится с превью в 4 раза, а эталоны `riso_*` не сходятся.
- **`main_window_pipeline.py`**: убрана неиспользуемая переменная `has_mask` (её ловит `ruff check` в CI).
- **`tests/test_improvements.py`**: сохранён тест амплитуды дизеринга на цветных палитрах (v3 его заменил своими тестами — оставлены оба набора).
- **`tools/docs_facts.cjs` и `tests/web/docs-facts.test.cjs`**: подсчёт модулей принимал только `<script src>`, а после `defer` их стало 0 — регэксп теперь допускает атрибуты.
- **`optional_algorithm_patches/README.md`**: оставлена версия «применено, эталоны пересобраны» — v3 возвращал устаревшую инструкцию «примените патч».
- Восстановлены финальные переводы строк в 24 файлах (архив их теряет).
