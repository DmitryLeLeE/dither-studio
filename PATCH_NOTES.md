# Dither Studio — Пакет исправлений и улучшений

Архив содержит только изменённые и новые файлы с точными путями от корня репозитория. Все 20 эталонных golden-хешей (`tests/golden/preset_hashes.json`) сохраняют полную совместимость.

## Как применить

1. Сделайте резервный коммит или создайте ветку в локальном репозитории:
   ```powershell
   git checkout -b fix/audit-improvements
   ```
2. Распакуйте содержимое `dither-studio-improvements.zip` в корень `dither-studio` с заменой файлов.
3. Проверьте изменения и прогоните тесты:
   ```powershell
   git status
   pytest tests/test_improvements.py tests/test_pipeline.py tests/test_svg_export.py tests/test_theme.py tests/test_regression.py
   node tests/web/cache.test.cjs
   node tests/web/vector.test.cjs
   node tests/web/final-acceptance-ui.test.cjs
   ```

## Что вошло в архив

### Ядро и производительность (`ditherstudio/core/`, `ditherstudio/cli.py`)
- **`ditherstudio/core/pipeline.py`**: сохранение `step.mask` в `Pipeline.copy()` (исправляет потерю пошаговых масок при пакетной обработке и экспорте); добавлен быстрый отпечаток исходного изображения в ключ `RenderCache`.
- **`ditherstudio/core/vector.py`**: исправлено масштабирование `<path>` при `scale != 1.0` (паритет с `docs/app/vector.js`) и учёт `alpha` / `alpha_floor` в режиме `pixel`.
- **`ditherstudio/core/accelerate.py` и `ditherstudio/core/effects/halftone.py`**: параллельный Numba-кернел `am_coverage_kernel` (`prange` по строкам, без 4K временных буферов) + построчный чанкинг в NumPy-резерве; устранено дублирование Oklab-формул и добавлена быстрая ветка для 2-цветных RGB-палитр.
- **`ditherstudio/core/color.py`**: чанкинг вычислений в `_kmeans_refine()` (убирает ~200 МБ пиковых аллокаций на палитрах до 256 цветов).
- **`ditherstudio/core/previews.py` и `ditherstudio/gui/recent.py`**: разделены папки кэша `thumbs/effects` и `thumbs/projects`.
- **`ditherstudio/core/effects/base.py` и `ditherstudio/core/print_workflow.py`**: поля глобальной геометрии тайлов в `RenderContext` и безопасная функция `tiled_render_pipeline()` с автоматическим фоллбэком для глобальных эффектов.
- **`ditherstudio/cli.py`**: проброс `global_mask` из `.dstudio` в `render` и `svg`; добавлены флаги `--bit-depth`, `--dpi`, `--resize` для `render`.

### Web-версия (`docs/app/`)
- **`docs/app/blue-noise.js`**: перегенерирована нативная 64×64 rank-normalised матрица с равномерным распределением `[0, 1)` (`std ≈ 0.2887` вместо схлопнутого `0.1433`).
- **`docs/app/worker.js` и `docs/app/algorithms.js`**: исправлено повреждение кэша через detached `ArrayBuffer` при полном попадании (`plan.cached`); передача истинного `originalImage` для корректного композитинга `globalMask` с кэшированными префиксами; разделение ключей fast/full-превью по реальному размеру кадра.
- **`docs/app/app.css` и `docs/app/studio26.css`**: поддержка `prefers-reduced-motion: reduce`, `tabular-nums` для числовых счётчиков и выраженные `:focus-visible` в рамках палитры Rose Quartz.

### Desktop GUI (`ditherstudio/gui/`)
- **`ditherstudio/gui/sidebar.py`**: добавлен формат `SVG` в выпадающий список форматов.
- **`ditherstudio/gui/dialogs.py`, `main_window_export.py`, `i18n.py`**: добавлены настройки `Допуск цвета` и `Сглаживание контура` в блок векторного экспорта с английскими переводами.
- **`ditherstudio/gui/pipeline_panel.py` и `main_window_pipeline.py`**: компактные индикаторы режима смешивания, непрозрачности и маски на строках шагов; восстановление `global_mask` при применении пользовательских пресетов.
- **`ditherstudio/gui/theme.py`**: уточнённые состояния наведения/выделения строк пайплайна при полном соблюдении всех 16 порогов WCAG AA.

### Дополнительно
- **`tests/test_improvements.py`**: юнит-тесты на все исправленные проблемы.
- **`optional_algorithm_patches/`**: отдельный патч для формул амплитуды упорядоченного дизеринга и масштаба приводки Riso (требует `tools/make_golden.py`).
- **`tools/clean_repo_size.ps1`**: скрипт анализа и очистки тяжёлых QA/медиа-папок для уменьшения веса репозитория до <100 МБ.
