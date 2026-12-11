# Dither Studio — Итоговый пакет исправлений и улучшений (v4: Волны 1 + 2 + 3)

Единый накопительный overlay-архив для корня репозитория `dither-studio`. Включает все исправления ядра, ускорение рендера, веб-фиксы, буфер обмена, офлайн-PWA и финальную волну UX/UI-доработок для обеих платформ. Все 20 эталонных golden-хешей (`tests/golden/preset_hashes.json`), контрасты WCAG AA (`tests/test_theme.py`) и тесты паритета сохраняют 100% совместимость.

## Как применить

1. Создайте ветку в локальном репозитории:
   ```powershell
   git checkout -b feat/dither-studio-improvements-v4
   ```
2. Распакуйте содержимое `dither-studio-improvements-v4.zip` в корень `dither-studio` с заменой совпадающих файлов.
3. Прогоните тесты:
   ```powershell
   pytest tests/test_improvements.py tests/test_pipeline.py tests/test_svg_export.py tests/test_theme.py tests/test_i18n.py tests/test_regression.py
   node tests/web/cache.test.cjs
   node tests/web/vector.test.cjs
   node tests/web/final-acceptance-ui.test.cjs
   ```

---

## Волна 3: Профессиональный UX/UI на Desktop и Web

### Desktop (`ditherstudio/gui/`)
- **Нейтральная подложка холста (`preview.py`, `widgets.py`, `main_window.py`, `main_window_preview.py`)**: в `StageBar` добавлена кнопка «Фон» (Розовая / Серый 18% / Графит / Белая) с сохранением в `QSettings` — точная оценка баланса белого и контраста без оптического сдвига от розового фона.
- **Мгновенный Hold-to-Compare (`preview.py`)**: удержание клавиши `\` (обратный слэш) показывает чистый оригинал с компактным бейджем `ОРИГИНАЛ`, отпускание возвращает обработанный кадр.
- **Пипетка на холсте (`preview.py`, `widgets.py`, `main_window.py`, `main_window_preview.py`)**: клавиша `I`, кнопка «Пипетка» в `StageBar` или `Alt+Клик` по холсту считывают точный `#RRGGBB` пикселя, показывают координаты в строке состояния и копируют HEX в буфер обмена.
- **Живая RGB / Luma гистограмма (`ditherstudio/gui/histogram.py`, `sidebar.py`, `main_window_preview.py`)**: компактная 128-бинная гистограмма в боковой панели с переключением RGB ↔ Яркость по клику (расчёт за < 1 мс на превью).
- **Стартовый экран на пустом холсте (`preview.py`, `main_window_project.py`)**: рядом с «Открыть изображение…» появились кнопки «Вставить (Ctrl+V)» и «Открыть пример» (демо 800×600 в один клик).

### Web (`docs/app/`)
- **Кнопка палитры команд в шапке (`index.html`, `design.css`, `app.js`, `i18n-app.js`)**: заметная пилюля `Команды · Ctrl+K` в `.topbar-actions` открывает Command Palette со всеми 63 эффектами, 99 пресетами и модулями (`Look Lab`, `Palette Lab`, `Snapshots`, `Showcase`).
- **Управляемая отмена пачки (`pro.js`)**: нажатие `Esc` или закрытие `#batchDialog` во время пакетного прогона корректно выставляет `batchCancel = true`, останавливая обработку после текущего файла и сохраняя готовые результаты.
- **Пипетка на холсте (`app.js`)**: `Alt+Клик` по холсту мгновенно копирует `#RRGGBB` пикселя в буфер обмена; экспортирован метод `window.DSAPP.pickColorFromCanvas()` с поддержкой нативного `EyeDropper` API и фоллбэком по `canvas`.
- **Читаемая типографика галереи пресетов (`app.css`)**: все оставшиеся микрошрифты `8.5–10px` в плитках пресетов, шагах и датах подняты до системных токенов `var(--ds-fs-xs)` / `var(--ds-fs-2xs)`.
- **Подсказка вставки в пустом экране (`index.html`)**: явное упоминание `Ctrl+V` на `#emptyState`.

---

## Волна 2: Буфер обмена, PWA и ускорение старта (включено в архив)
- **`Ctrl+V` / `Ctrl+Shift+C`** на Desktop и Web (вставка изображений из буфера обмена и копирование готового результата).
- **Исправление `ShapeDesignerEffect`** (`ditherstudio/core/effects/shapes.py`): `ctx.check_cancel()`, `ctx.report(1.0)`, сохранение `meta`/`source_path` и копирование `alpha`.
- **Офлайн-PWA и `defer`-загрузка** (`docs/app/index.html`, `manifest.webmanifest`, `icon.svg`, `sw.js`): 41 `defer`-скрипт, `preload` ключевых скриптов, автономный Service Worker (автоактивация на HTTPS и локально через `?pwa=1`).

## Волна 1: Критические баги ядра, кэша и ускорение 4K (включено в архив)
- **`pipeline.py`**: сохранение `step.mask` в `Pipeline.copy()`, отпечаток исходного `ImageData` в `RenderCache`.
- **`vector.py`**: масштабирование `<path>` при `scale != 1.0`, учёт `alpha` в режиме `pixel`.
- **`accelerate.py` и `halftone.py`**: параллельный Numba-кернел `am_coverage_kernel` (`prange`), построчный чанкинг в NumPy-резерве, быстрая ветка 2-цветного RGB-дизеринга и дедупликация Oklab.
- **`color.py`**: чанкинг `_kmeans_refine()` без пиковых аллокаций ~200 МБ.
- **`previews.py` и `recent.py`**: раздельные кэши `thumbs/effects` и `thumbs/projects`.
- **`effects/base.py` и `print_workflow.py`**: глобальная геометрия тайлов в `RenderContext` и безопасная `tiled_render_pipeline()`.
- **`cli.py`**: проброс `global_mask` из `.dstudio` в `render`/`svg`, флаги `--bit-depth`, `--dpi`, `--resize`.
- **`docs/app/blue-noise.js`**: нативная 64×64 rank-normalised матрица `[0, 1)` (`std = 0.2887`).
- **`docs/app/worker.js` и `algorithms.js`**: защита от detached `ArrayBuffer` на кэш-хите, `originalImage` для `globalMask`, разделение ключей fast/full-превью.
- **Desktop GUI (`sidebar.py`, `dialogs.py`, `main_window_export.py`, `pipeline_panel.py`, `main_window_pipeline.py`, `theme.py`)**: `SVG` в списке форматов, «Допуск цвета» и «Сглаживание контура» в экспорте SVG, бейджи состояния шагов, восстановление `global_mask` из пресетов.
- **`optional_algorithm_patches/`** и **`tools/clean_repo_size.ps1`**: опциональные алгоритмические патчи и скрипт уменьшения размера репозитория до <100 МБ.

---

## Что поправлено при применении v4 к текущему `main`

Архив собран на снимке до PR #4 и местами откатывал уже вмерженное — при применении восстановлено:

1. **`RisoEffect` (`halftone.py`)**: v4 снова возвращал `dx = float(params["misregistration"])`, отменяя масштабирование приводки. Возвращено `px(..., minimum=0.0)`, иначе 4K расходится с превью и эталоны `riso_*` не сходятся.
2. **`main_window_pipeline.py`**: убрана повторно добавленная неиспользуемая `has_mask` (`ruff check` в CI).
3. **`tests/test_improvements.py`**: сохранён тест амплитуды дизеринга на цветных палитрах.
4. **`docs/app/i18n-app.js`**: восстановлен EN-перевод строки справки про `Ctrl+V`, добавлены переводы для `Команды (Ctrl+K)`, `Останавливаю…` и сообщения об остановке пачки; в `pro.js` подпись кнопки остановки проходит через `T()`.
5. **`optional_algorithm_patches/README.md`**: оставлена версия «применено, эталоны пересобраны».
6. Восстановлены финальные переводы строк в 29 файлах (архив их теряет).
