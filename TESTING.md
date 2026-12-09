# Тестирование и бенчмарки

## 1. Запуск

```powershell
# всё
.\.venv\Scripts\python.exe -m pytest -q

# только быстрые unit-тесты
.\.venv\Scripts\python.exe -m pytest tests\test_effects.py tests\test_pipeline.py -q

# GUI (Qt offscreen, без окна)
$env:QT_QPA_PLATFORM = "offscreen"
.\.venv\Scripts\python.exe -m pytest tests\test_gui.py -q

# браузерный smoke (нужен Chromium Playwright; офлайн — свой chrome.exe)
.\.venv\Scripts\python.exe tools\web_smoke.py `
  --chromium "$env:LOCALAPPDATA\ms-playwright\chromium-1234\chrome-win64\chrome.exe"

# сценарии правки масок на 1440×900 и 390×844
.\.venv\Scripts\python.exe tools\web_mask_edit_check.py `
  --chromium "$env:LOCALAPPDATA\ms-playwright\chromium-1234\chrome-win64\chrome.exe"
```

`web_mask_edit_check.py` — 12 регрессионных сценариев рабочего цикла масок:
«+ Новая» сразу открывает правку, маска не привязывается к шагу и не включает
ограничение эффекта, рисование и перемещение на холсте сразу после создания,
переключение активной маски, назначение только выбранному шагу, правка во всех
связанных шагах, смена шага без сброса правки, undo/redo создания, сохранение и
загрузка `.dstudio` с библиотекой и привязками, групповые операции и старые
проекты. Там же проверяются горизонтальный вылет, ошибки консоли и тап-таргеты;
скриншоты — `docs/qa/mask-edit/`.

Полный прогон 03.12.2026 (Windows 10, Python 3.11.9, Qt offscreen):
**729 passed, 0 failed, 0 skipped** за 559,53 секунды. CI 1.1 на своём коммите
давал 640 passed за 117,96 с — число зависит от набора тестов на дату, поэтому
публичные страницы не показывают конкретную цифру, а сообщают «полный набор,
0 fail». Node-тесты (`node --test tests/web/*.test.cjs`): 26 наборов, 65 pass,
0 fail. Новые браузерные проверки 16-bit/EXIF —
`tools/web_export_exif_check.py` (20 проверок), ссылки —
`tests/web/release-links.test.cjs` и `tools/check_release_links.cjs`.

## 2. Что покрыто

| Файл | Тестов | Содержание |
|---|---:|---|
| `test_image_io.py` | 13 | PNG/JPEG, альфа, grayscale, 16-бит, EXIF, ICC-путь, повреждённые файлы, лимит пикселей, отказ перезаписи |
| `test_export.py` | 10 | 16-bit PNG/TIFF (разбор чанков и тегов), ICC/DPI/EXIF, ориентация, resize, 16-bit только PNG/TIFF, keep_alpha, диалог |
| `test_color.py` | 11 | sRGB↔linear, Oklab round-trip, hex, палитры, nearest, median cut, blue-noise спектр |
| `test_params.py` | 8 | типы, диапазоны, неизвестные ключи, bool vs int, цвет, палитра, defaults |
| `test_pipeline.py` | 12 | редактирование, порядок, сериализация, ошибки формата/версии/uid, прогресс, отмена |
| `test_layers.py` | 9 | blend-формулы, opacity, v1→v2, невалидные значения, кэш префикса и LRU |
| `test_effects.py` | 171 | все 32 эффекта: форма, диапазон, детерминизм, 1×1, альфа; тон-репродукция растра, CMYK GCR, Riso, LCD, VHS, датамош, JPEG |
| `test_edge_cases.py` | 277 | каждый эффект на 1×1, 1×17, 17×1, 2×3, 3×2, 37×29, чёрном, белом, сером; прозрачный PNG; цепочки |
| `test_presets.py` | 6 | валидность и различимость 20 пресетов, пользовательские пресеты |
| `test_project.py` | 10 | ZIP v2, встроенное изображение, миграция v1, path traversal, лимиты, отказ перезаписи |
| `test_autosave.py` | 3 | запись, список, удаление, битый sidecar |
| `test_renderer.py` | 8 | масштаб превью, полноразмерный экспорт, альфа, отмена, прогресс |
| `test_regression.py` | 21 | 20 golden-пресетов + стабильность контрольного изображения |
| `test_cli.py` | 6 | `--version`, списки, рендер, запрет перезаписи, код возврата, тон проекта, selftest |
| `test_batch.py` | 10 | сбор файлов, рекурсия, шаблон имени, защита от коллизии, skip/overwrite, CSV, повреждённый файл, отмена, CLI batch |
| `test_gui.py` | 20 | окно и undo/redo, параметры, QImage, фоновое превью, полный 100 %, темы, страницы рельса, STILL, числовое поле, сброс группы, формат экспорта, тон, проект с тоном, пресеты и поиск, сброс всего, тема, панель/фокус, StageBar inset, избранное, проект без исходника, слои шага, автосейв |
| `test_wave_mask.py` | 8 | маска шага, half/feather, сериализация, wave-эффект и drag-оверлеи |
| `test_theme.py` | 6 | контраст всех пар, семантические токены, QSS-плейсхолдеры, PNG-ассеты тем |
| `test_i18n.py` | 5 | полнота EN-каталога, имена эффектов/пресетов, перевод дерева виджетов и английское окно |
| `test_tint.py` | 17 | валидация, пять режимов, альфа, превью/полный рендер, все форматы экспорта, партия, проект |

### Обязательные edge cases

- 1×1, 1×17, 17×1, 2×3, 3×2, нечётные 37×29.
- Очень маленькие и большие (480×640 в тесте, 4K в бенчмарке).
- Прозрачные PNG (RGBA и палитровые с `transparency`).
- Полностью чёрные и белые изображения.
- Grayscale.
- Повреждённые файлы и отсутствующие файлы.
- Отсутствующие параметры (заполняются defaults).
- Недопустимые значения (тип, диапазон, NaN, неизвестный ключ).
- Повторяющиеся операции (эффект применяется к своему результату).
- Пустой pipeline (identity, альфа сохраняется).

### Полный 100% просмотр

`test_actual_size_requests_full_resolution_preview` открывает 2400×1800,
дожидается масштабированного превью, нажимает 1:1 и проверяет, что:
`RenderResult.full=True`, QImage имеет 2400×1800, `_preview_is_full=True`.
Для изображений ≤ preview max (1600 px) уже первый `render_preview` имеет
scale 1.0 и считается полноразмерным — отдельный full-рендер не нужен.
Скриншот ручного прогона: `docs/screenshot-100.png` (2400×1800, статус
«полный 100%», 662 мс).

### Riemersma

В `test_effects.py`:
- `test_error_diffusion_uses_only_palette[riemersma]` — результат только из
  цветов палитры;
- `test_riemersma_tiny_and_alpha` — 1×1, 17×1, 1×17, 2×3, 29×37 и альфа.
Ручной замер 1280×720, 1-bit: 0.757 с; Numba и Python-эталон совпадают бит-в-бит. В golden-пресеты не входит, их хеши не
меняются.

### Пакетная обработка

`test_batch.py` проверяет:

- плоский и рекурсивный сбор, сортировку и фильтр расширений;
- `{stem}`, `{name}`, `{ext}`, `{index}`, `{preset}` и сохранение структуры папок;
- запрет записи результата поверх исходного файла;
- пропуск существующих без `overwrite` и реальную перезапись с ним;
- продолжение очереди после повреждённого файла;
- CSV-отчёт с BOM (Excel + кириллица);
- отмену до старта;
- CLI `batch --dry-run`, рендер, отчёт и повторный запуск.

Пакетная обработка идёт последовательно, по одному изображению: это осознанно
ограничивает пик RAM, но не использует все ядра. Параллельный batch — в ROADMAP.

### Web-версия

```powershell
# алгоритмы, слои/маски, кодеки, проекты, паритет с desktop, тон
node --test tests\web\*.cjs

# локальный сервер с MIME для .js
python tools\serve_web.py --port 8000
```

Node-тесты: algorithms **21**, layers **26**, codec **20**, project **11**,
parity **9** и tint **6**. Покрыто: размеры/конечные байты всех 63 эффектов, 1×1 и
прозрачный пиксель, детерминизм Riemersma и палитр, адаптивная/своя палитры,
Oklab, слои и шесть blend-режимов, маски, PNG/TIFF/BMP 8/16, ICC/DPI/EXIF,
ZIP и `.dstudio`, открытие web-проекта через Python `Project.load`, совпадение
ключей параметров и 20 пресетов с desktop.

Playwright-прогон (Chromium, локальный сервер):

- стартовый пример 1200×800, VHS + хроматическая аберрация + скан-линии;
- добавление эффекта, слои, маска, все 63 эффектов рендерятся без ошибок;
- сравнение, Fit/100%, двойной тап и sheet-панели на 390×844;
- экспорт через диалог: PNG 8/16, TIFF 8/16, BMP, JPEG, WebP; DPI 150–300,
  ICC 588 Б, TIFF BitsPerSample 16 — проверено Pillow;
- проект `.dstudio` сохраняется и открывается в Python; desktop-проект
  открывается в web;
- автосейв/восстановление, избранное и свои пресеты после перезагрузки;
- batch: файлы или папка, 2 файла, ZIP + `report.csv`, 0 ошибок; ошибок консоли нет.

`visual_check` на 390×844 и 1440×900, RU и EN: без horizontal overflow,
console и network errors; tap-target ≥44 px. Проверка `<img>` пропускается,
потому что изображение выводится на Canvas.

Финальные ворота релиза — отдельным скриптом (12 сценариев, 105 проверок):

```powershell
.\.venv\Scripts\python.exe tools\archive\web_2_5_check.py    # реестр и сценарии A/B/C, 46 проверок
.\.venv\Scripts\python.exe tools\archive\web_2_5_gate.py     # сохранение кадра, эффекты, Timeline,
                                                     # два проекта, форматы, hotkeys, 512/1080p/4K,
                                                     # путь /dither-studio/app/, 8 разрешений
.\.venv\Scripts\python.exe tools\archive\web_2_5_gallery.py  # галерея новых эффектов и пресетов на контрольном кадре
```

Скриншоты приёмки: `docs/qa/release_2_5/` (состояния 2.5.0) и
`docs/qa/release_2_5_final/` (ворота). Отчёт — `docs/project/RELEASE_2_5_FINAL_GATE_REPORT.md`.
Ворота проверяют то, чего не покрывают прошлые прогоны: побайтовое совпадение
результата после сохранения и повторного открытия проекта, изоляцию двух документов,
неизвестные/отсутствующие поля `.dstudio` и загрузку приложения по подпути Pages.

## 3. Regression / golden

`tests/fixtures/control_photo.png` — детерминированная контрольная карточка
(градиенты, диски, шум, жёсткая полоса). `tests/fixtures/control_photo_small.png`
— 128×96 для быстрых прогонов.

`tests/golden/*.png` — результаты всех 20 встроенных пресетов.
`tests/golden/preset_hashes.json` — SHA-256 этих результатов.

Проверка сравнивает и хеш, и пиксели. Любое математическое изменение, ломающее
старый результат, падает с указанием пресета и инструкцией.

Обновление **только после осознанного изменения алгоритма**:

```powershell
.\.venv\Scripts\python.exe tools\make_golden.py
```

Перед коммитом новых golden-файлов нужно глазами проверить diff (например,
открыть старые и новые PNG) и записать причину в `CHANGELOG.md`.

## 4. Бенчмарк

```powershell
.\.venv\Scripts\python.exe benchmarks\benchmark.py
```

Методика:

- изображение генерируется детерминированно в памяти (без диска);
- перед замерами — прогрев JIT на 64×64;
- **Processing Time** — `render_full` (полное разрешение);
- **Preview Processing Time** — `render_preview` с `max_dim=1600`;
- **Export Processing Time** — полный рендер + кодирование + атомарная запись;
- **Peak Memory** — максимальный прирост RSS, сэмплирование каждые 5 мс
  (`psutil`), baseline после загрузки изображения;
- каждый сценарий выполняется один раз; CSV/JSON пишутся в
  `benchmarks/results/`.

### Реальный прогон 29.11.2026

Машина: Windows 10, Intel64 Family 6 Model 158 (8 логических ядер), 31.8 ГБ RAM,
Python 3.11.9, NumPy 2.4.6, Numba 0.68.1. Пресеты: `gameboy_camera`
(пикселизация + Game Boy + Floyd–Steinberg) и `cmyk_press` (CMYK-растр 2×2).

| Размер | Пресет | Processing, с | Preview, с | Export, с | Peak RSS, МБ |
|---|---|---:|---:|---:|---:|
| 1920×1080 | Game Boy | 1.16 | 1.04 | 1.93 | 194.6 |
| 1920×1080 | CMYK | 5.69 | 3.81 | 6.68 | 252.9 |
| 3840×2160 | Game Boy | 5.54 | 1.38 | 5.88 | 793.5 |
| 3840×2160 | CMYK | 18.00 | 3.74 | 16.50 | 1020.3 |

Файлы: `benchmarks/results/benchmark_2026-11-29_122807.csv` и `.json`.
Прогон 27.11 (720p: 0,27/0,39 с Game Boy и 1,80/2,04 с CMYK) остаётся в
`benchmark_2026-11-27_192518.*`; числа зависят от нагрузки на машину.

Отдельный замер кэша превью — `benchmarks/preview_cache.py`:

| Сценарий | Без кэша | С кэшем |
|---|---:|---:|
| Первый рендер превью | 0.521 с | 0.502 с |
| Повторный рендер | 0.461 с | **0.016 с** |
| Правка последнего шага | 0.619 с | **0.142 с** |

Ускорение правки хвоста — **4,36×**; JSON/CSV:
`benchmarks/results/preview_cache_2026-11-29_122817.*`.

Выводы:

- 4K Game Boy укладывается в 6 секунд на 8-ядерном CPU;
- CMYK-растр — самая тяжёлая операция: 4 формы × 2×2 сэмпла, 18 с на 4K;
- пик 1,02 ГБ на 4K CMYK — аргумент за тайловую обработку в будущем;
- повторный preview из кэша практически бесплатен, поэтому интерфейс живой.

Числа не являются обещанием для другого железа: это фактический прогон,
сохранённый в CSV/JSON.

## 5. Проверка собранного `.exe`

Сборка — `tools\build_exe.ps1`, подробности — [PACKAGING.md](PACKAGING.md).
PyInstaller не запускается в `pytest` (это долго), но собранный бинарник
проверяется отдельными командами.

```powershell
# рендер + Numba JIT
$env:QT_QPA_PLATFORM = "offscreen"
Start-Process .\dist\DitherStudio\DitherStudio.exe `
  -ArgumentList "selftest","-o","$PWD\tests\tmp\exe_selftest.png" -Wait -NoNewWindow

# Qt, тема, шрифты, panes
& .\dist\DitherStudio\DitherStudio.exe uismoke -o "$PWD\tests\tmp\exe_ui.png"

# обычное окно
& .\dist\DitherStudio\DitherStudio.exe
```

Сборка `dist\DitherStudio` пересобрана 29.11.2026 после всех правок
(`build_exe.ps1 -SkipTests`; тесты уже прошли). Её `selftest`/`uismoke`
подтверждают упаковку и новый розовый интерфейс; полный экспорт 16-bit,
проекты v2 и слои проверяются исходными тестами, а не этой smoke-парой.

```powershell
powershell -ExecutionPolicy Bypass -File .\tools\build_exe.ps1
powershell -ExecutionPolicy Bypass -File .\tools\build_release.ps1 -SkipBuild
```

Фактический прогон 29.11.2026 (PyInstaller 6.22.3, после правок):

- папка `dist\DitherStudio` — 298 МБ;
- `selftest` → PNG 128×96, 0,36 с;
- `uismoke` → PNG 1280×800 с розовой темой, 20 пресетами и параметрами VHS;
- обычный запуск → заголовок `Dither Studio — без изображения`;
- `_internal` содержит `blue_noise_256.png`, `arrow_up/down.png`, `qwindows.dll`,
  `qoffscreen.dll`.

`uismoke` и `selftest` доступны и из исходников:
`.\.venv\Scripts\python.exe -m ditherstudio selftest -o ...`.

## 6. CI

`.github/workflows/ci.yml` запускается на push/PR/manual и содержит четыре job:

- **Version** — `python tools/check_version.py` (version.py, pyproject, CHANGELOG);
- **Windows / Python 3.11** — `pip install -r requirements.txt`, `pytest -q`
  с `QT_QPA_PLATFORM=offscreen`, `QT_QPA_FONTDIR=C:\Windows\Fonts`;
- **Ubuntu / Node 22** — `node --test tests/web/algorithms.test.cjs tests/web/tint.test.cjs`;
- **Ubuntu / Chromium** — `tools/web_smoke.py`: local server, Web Worker,
  добавление эффекта, compare, включение тона (контрольная сумма холста) и
  реальный экспорт PNG.

`release.yml` — только manual: PyInstaller-сборка, selftest упакованного exe,
ZIP + SHA256 и artifact. Релиз не создаётся и не публикуется.

Реальный прогон 28.11.2026: run `46121395677` — все три job **success**
(Windows 478 pytest, Ubuntu 6 Node, Ubuntu Chromium browser smoke).
После редизайна интерфейса локально: 484 pytest; затем добавлен тон —
557 pytest и 12 Node-тестов. Прогон `46177796276` (коммит `f6a9ee9`) — все три
job **success** (Windows 557 pytest, Ubuntu 12 Node, Chromium smoke с тоном).
После паритета эффектов и редизайна: 557 pytest и 18 Node-тестов; прогон
`46235881354` (коммит `89e1129`) — все три job **success**, Pages собран.
Финальный прогон `46250004882` (коммит `d6b19af`, тег `v1.0.0`) — все четыре
job **success**: Windows 614 pytest, Node 19, Chromium smoke, версии. Pages
задеплоен из того же коммита.

Исторический локальный прогон до wave/mask: 619 passed за 226,23 с.
CI 1.1 (`46262058565`, коммит `de8d26c`) прогнал **640 passed за 117,96 с**.
Локально после wave/mask полный прогон не запускался по просьбе; точечно
прошли 235 тестов (wave/mask 8, effects 171, GUI 20,
layers/pipeline/project 31, i18n 5). Веб-версия и лендинг проверены
Playwright на `?lang=en`: 0 русских текстовых узлов и 0 русских
title/aria-label/placeholder/alt на всех 63 эффектах.

## 7. Скриншоты интерфейса

Все страницы и единственная розовая тема снимаются одной командой без окна:

```powershell
.\.venv\Scripts\python.exe tools\screenshot_ui.py
```

Результат — `docs/screenshot-pink.png`, `-library.png`, `-pipeline.png`,
`-export.png`, `-100.png` и обновлённый `docs/screenshot-main.png`.
