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
```

На текущей машине: **557 passed, 0 failed, 0 skipped** за ~85 секунд
(Windows 10, Python 3.11.9, 8 ядер, Numba JIT).

## 2. Что покрыто

| Файл | Тестов | Содержание |
|---|---:|---|
| `test_image_io.py` | 13 | PNG/JPEG, альфа, grayscale, 16-бит, EXIF, ICC-путь, повреждённые файлы, лимит пикселей, отказ перезаписи |
| `test_color.py` | 11 | sRGB↔linear, Oklab round-trip, hex, палитры, nearest, median cut, blue-noise спектр |
| `test_params.py` | 8 | типы, диапазоны, неизвестные ключи, bool vs int, цвет, палитра, defaults |
| `test_pipeline.py` | 12 | редактирование, порядок, сериализация, ошибки формата/версии/uid, прогресс, отмена |
| `test_effects.py` | 163 | все 29 эффектов: форма, диапазон, детерминизм, 1×1, альфа; тон-репродукция растра, CMYK GCR, Riso, LCD, VHS, датамош, JPEG |
| `test_edge_cases.py` | 241 | каждый эффект на 1×1, 1×17, 17×1, 2×3, 3×2, 37×29, чёрном, белом, сером; прозрачный PNG; цепочки |
| `test_presets.py` | 6 | валидность и различимость 12 пресетов, пользовательские пресеты |
| `test_project.py` | 7 | round-trip, относительные пути, версии, отказ перезаписи, тон |
| `test_renderer.py` | 8 | масштаб превью, полноразмерный экспорт, альфа, отмена, прогресс |
| `test_regression.py` | 13 | 12 golden-пресетов + стабильность контрольного изображения |
| `test_cli.py` | 6 | `--version`, списки, рендер, запрет перезаписи, код возврата, тон проекта, selftest |
| `test_batch.py` | 10 | сбор файлов, рекурсия, шаблон имени, защита от коллизии, skip/overwrite, CSV, повреждённый файл, отмена, CLI batch |
| `test_gui.py` | 16 | окно и undo/redo, параметры, QImage, фоновое превью, полный 100 %, темы, страницы рельса, режим STILL, числовое поле, сброс группы, формат экспорта, тон GUI, проект с тоном, пресеты и поиск, сброс всего, сохранение темы |
| `test_tint.py` | 15 | валидация, пять режимов, альфа, превью/полный рендер, все форматы экспорта, партия, проект |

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
# 19 JS-алгоритмов, 1×1/alpha, Riemersma, палитры, pipeline
node --test tests\web\algorithms.test.cjs tests\web\tint.test.cjs

# локальный сервер с MIME для .js
python tools\serve_web.py --port 8000
```

Node-тесты: **18/18** — размеры/конечные байты всех 29 эффектов, 1×1 и
прозрачный пиксель, детерминизм Riemersma и палитра, ordered только из
палитры, порядок/disable pipeline без мутации входа, 13 палитр и отсутствие
алиасов.

Playwright-прогон (Chromium, локальный сервер):

- стартовый пример 1200×800, VHS + скан-линии, Web Worker, ~156 мс;
- добавление Байера, пресет Game Boy, сравнение, Fit/100%;
- экспорт PNG 1200×800;
- загрузка `control_photo.png` 256×192;
- 2000×1200: preview 1400×840, экспорт JPEG 2000×1200;
- сохранение pipeline в JSON; ошибок консоли нет.

`visual_check` на 390×844 и 1440×900: без horizontal overflow, console и
network errors; tap-target основных контролов — 44 px. Проверка `<img>`
пропускается, потому что изображение выводится на Canvas.

## 3. Regression / golden

`tests/fixtures/control_photo.png` — детерминированная контрольная карточка
(градиенты, диски, шум, жёсткая полоса). `tests/fixtures/control_photo_small.png`
— 128×96 для быстрых прогонов.

`tests/golden/*.png` — результаты всех 12 встроенных пресетов.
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

### Реальный прогон 27.11.2026

Машина: Windows 10, Intel64 Family 6 Model 158 (8 логических ядер), 31.8 ГБ RAM,
Python 3.11.9, NumPy 2.4.6, Numba 0.68.1. Пресеты: `gameboy_camera`
(пикселизация + Game Boy + Floyd–Steinberg) и `cmyk_press` (CMYK-растр 2×2).

| Размер | Пресет | Processing, с | Preview, с | Export, с | Peak RSS, МБ | PNG, КБ |
|---|---|---:|---:|---:|---:|---:|
| 1280×720 | Game Boy | 0.27 | 0.25 | 0.39 | 43.2 | 143 |
| 1280×720 | CMYK | 1.80 | 1.86 | 2.04 | 86.7 | 623 |
| 1920×1080 | Game Boy | 0.54 | 0.60 | 0.79 | 99.8 | 312 |
| 1920×1080 | CMYK | 4.40 | 3.33 | 4.43 | 189.9 | 1384 |
| 3840×2160 | Game Boy | 1.95 | 0.81 | 2.82 | 411.1 | 1203 |
| 3840×2160 | CMYK | 15.61 | 3.41 | 16.54 | 787.6 | 5422 |

Файлы: `benchmarks/results/benchmark_2026-11-27_192518.csv` и `.json`.

Выводы:

- 4K Game Boy укладывается в 2 секунды на 8-ядерном CPU;
- CMYK-растр — самая тяжёлая операция: 4 формы × 2×2 сэмпла, 15.6 с на 4K;
- пик 787 МБ на 4K CMYK — приемлемо для 8 ГБ, но это аргумент за тайловую
  обработку в будущем;
- превью 4K (1600 px) считается 0.8–3.4 с, поэтому интерфейс остаётся живым.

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

Фактический прогон 27.11.2026 (PyInstaller 6.22.3):

- папка `dist\DitherStudio` — 298 МБ;
- `selftest` → exit 0, PNG 128×96;
- `uismoke` → PNG 1280×800 с библиотекой, pipeline и параметрами VHS;
- обычный запуск → заголовок `Dither Studio — без изображения`;
- `_internal` содержит `blue_noise_256.png`, `arrow_up/down.png`, `qwindows.dll`,
  `qoffscreen.dll`.

`uismoke` и `selftest` доступны и из исходников:
`.\.venv\Scripts\python.exe -m ditherstudio selftest -o ...`.

## 6. CI

`.github/workflows/ci.yml` запускается на push/PR/manual и содержит два job:

- **Windows / Python 3.11** — `pip install -r requirements.txt`, `pytest -q`
  с `QT_QPA_PLATFORM=offscreen`, `QT_QPA_FONTDIR=C:\Windows\Fonts`;
- **Ubuntu / Node 22** — `node --test tests/web/algorithms.test.cjs tests/web/tint.test.cjs`;
- **Ubuntu / Chromium** — `tools/web_smoke.py`: local server, Web Worker,
  добавление эффекта, compare, включение тона (контрольная сумма холста) и
  реальный экспорт PNG.

Реальный прогон 28.11.2026: run `46121395677` — все три job **success**
(Windows 478 pytest, Ubuntu 6 Node, Ubuntu Chromium browser smoke).
После редизайна интерфейса локально: 484 pytest; затем добавлен тон —
557 pytest и 12 Node-тестов. Прогон `46177796276` (коммит `f6a9ee9`) — все три
job **success** (Windows 557 pytest, Ubuntu 12 Node, Chromium smoke с тоном).
После паритета эффектов и редизайна: 557 pytest и 18 Node-тестов; прогон
`46235881354` (коммит `89e1129`) — все три job **success**, Pages собран.

## 7. Скриншоты интерфейса

Все страницы и три темы снимаются одной командой без окна:

```powershell
.\.venv\Scripts\python.exe tools\screenshot_ui.py
```

Результат — `docs/screenshot-dark.png`, `-cream.png`, `-pink.png`,
`-library.png`, `-pipeline.png` и обновлённый `docs/screenshot-main.png`.
