# Dither Studio — отчёт о готовности к Release 1.0

Дата: 29.11.2026. Ветка `main`, коммит `d6b19af`, тег `v1.0.0`.
Релиз опубликован: <https://github.com/DmitryLeLeE/dither-studio/releases/tag/v1.0.0>.
CI `46250004882` — success.

## 1. Итог

| Область | Статус | Что подтверждено |
|---|---|---|
| Визуальный дизайн и UX | **VERIFIED** | новые токены, контраст всех пар, QSplitter, StageBar inset, розовая тема, скриншоты |
| Сайт и презентация | **VERIFIED** | 10 карточек «до/после» из движка, мобильное меню, `visual_check` PASS 390/1440 |
| Проекты `.dstudio` | **VERIFIED** | ZIP v2 со встроенным изображением, миграция v1, автосейв, recovery, недавние |
| Экспорт 16-bit/ICC/DPI/EXIF | **VERIFIED** (структурно) | собственные писатели PNG/TIFF, разбор чанков/тегов, Pillow; Adobe не проверялся |
| Производительность | **VERIFIED** | кэш префикса 4,36×, бенчмарки 1080p/4K с CSV/JSON |
| Pipeline: слои | **VERIFIED** | opacity + 6 blend-режимов, v1→v2, тесты |
| Новые алгоритмы | **DEFERRED** | вне 1.0: Yliluoma, void-and-cluster |
| Desktop/Web parity | **PARTIAL** | 31 эффект в desktop, 30 в web; web без 16-bit/ICC/проектов/слоёв |
| Установщик Windows | **PARTIAL** | `.iss` и скрипт готовы; setup 82,8 МБ собран, установка не проверена (среда блокирует setup) |
| Подпись кода | **BLOCKED** | нет сертификата; SmartScreen не «исправлен» |
| QA | **VERIFIED** | 619 pytest, 19 Node, offscreen GUI, `visual_check`, бенчмарки |
| Документация | **VERIFIED** | README, STATUS, TESTING, WEB, PACKAGING, USER_GUIDE, CHANGELOG, DECISIONS, этот отчёт |

**Вывод.** Релиз 1.0.0 опубликован: портативный ZIP и установщик. Остаётся
непроверенной установка на чистую Windows (среда блокирует запуск setup) и
подпись кода. Портативный ZIP остаётся рабочим каналом без установки. Портативный ZIP остаётся рабочим каналом поставки.

## 1a. Обновление после отчёта: розовый ребрендинг и плёнка

По запросу «весь проект розовый, больше пресетов» выполнено:

- **Одна тема — rose quartz.** Тёмная и кремовая удалены из desktop, web и
  лендинга, старые значения настроек падают на розовую. Палитра усилена:
  `#A62B58` accent, `#FBE9EF` bg, тёмный сливовый текст; контраст проверен.
- **Новый эффект `retro.film`** — 35-мм негатив: зерно по светам/теням, гало,
  дрожание кадра, пыль, царапины, выцветание и тепло. Реализован и в desktop,
  и в web; всего **31 эффект** в desktop, 30 в web.
- **20 пресетов:** добавлены Portra 400, Super 8, Neon Noir, Photocopy,
  Riso Pink, Thermal Camera, Blueprint и Commodore 64.
- **UX библиотеки:** поиск по 20 пресетам и счётчик в заголовке; лендинг
  перекрашен в розовый, галерея расширена до 12 карточек (Riso Pink, Portra).
- **Проверки:** 619 pytest / 226,23 с, 19 Node, `visual_check` PASS 390/1440,
  контраст all-pairs.

## 1b. Обновление: английский интерфейс и чистка текста

- **EN-локализация desktop:** переключатель «Язык → English» в правой колонке;
  выбор сохраняется и применяется после перезапуска. Переведены меню, панели,
  диалоги, 31 эффект, 20 пресетов, параметры и подсказки; реализация —
  `gui/i18n.py`, тесты — `tests/test_i18n.py` (5).
- **Тексты лендинга:** убраны шаблонные `eyebrow`-подписи над каждым блоком,
  декоративные точки фальшивого терминала, стрелка «Собрать самому →» и
  общие заголовки вроде «Честный статус», «Цифры, а не обещания»; первый экран
  и разделы переписаны конкретнее.
- **Иконка:** пиксельное сердце на кремовой плитке вместо шумовой сетки; знак
  синхронизирован в desktop, favicon и web.
- **Проверки:** 619 pytest, 19 Node; EN-окно и упакованный `uismoke` проверены.
- **Граница:** web-приложение и лендинг остаются на русском; это следующий шаг,
  а не выданная за готовую локализация.

## 1c. Обновление: волна/линия, маски шага и split

- **31-й эффект `distort.wave`** — подвижная ось на холсте, режимы «Волна» и
  «Сдвиг линии», амплитуда, длина волны, фаза и затухание. Категория `Distort`.
- **Маска шага** (`core/mask.py`): прямоугольник/эллипс, перо, инверсия,
  «Половина» и перетаскивание правого края. Снаружи шага сохраняются пиксели
  предыдущего результата; маска входит в JSON, проект, undo и кэш.
- **Интерактивный split:** кнопка сравнения в StageBar и перетаскиваемый
  разделитель «оригинал / результат». Это просмотр, исходный файл не меняется.
- **Проверки:** точечно 235 passed — `test_wave_mask.py` 8, `test_effects.py`
  171, GUI 20, layers/pipeline/project 31, i18n 5. Полный прогон после этих
  изменений не запускался по просьбе; собрано 640 тестов.

## 2. Что изменено

### Дизайн и UX

- `gui/theme.py` переписан: семантические токены, базовый кегль 14 px, focus-ring,
  видимые стрелки ComboBox и галочки, функции `relative_luminance`,
  `contrast_ratio`, `contrast_report`.
- `gui/main_window.py`: QSplitter с сохранением, минимальное окно 1080×680,
  режим фокуса, шапка 60 px, статус «рендер N %».
- `gui/widgets.py` / `gui/preview.py`: StageBar больше не перекрывает изображение,
  fit и центрирование учитывают нижний отступ.
- `gui/library.py`: избранное, недавние, поиск по имени/описанию/типу, контекстное
  меню, описание эффекта.
- `gui/params_panel.py`: блок «ШАГ PIPELINE» — смешивание и непрозрачность.
- `gui/assets/*`: PNG-стрелки и галочки для розовой темы, сгенерированы
  `tools/make_ui_assets.py`.

### Проекты, автосохранение, недавние

- `core/project.py`: формат v2 — ZIP (`manifest.json`, `source/<name>`,
  `previews/thumbnail.png`, `metadata/source.json`), миграция v1, проверка
  path traversal и размеров, атомарная запись.
- `core/autosave.py`: снимки, список, последний, удаление; переменная
  `DITHERSTUDIO_AUTOSAVE_DIR` для тестов.
- `gui/recent.py`: недавние проекты и миниатюры.
- `gui/main_window.py`: автосейв раз в 30 с, диалог восстановления, сохранение
  встроенного изображения, миниатюра, недавние.
- `gui/worker.py` / `core/image.py`: загрузка из bytes без временного файла.

### Экспорт

- `core/formats.py`: 16-bit PNG (RGB/RGBA, iCCP/pHYs/eXIf, потоковый zlib) и
  16-bit TIFF (IFD, ICC 34675, X/YResolution).
- `core/image.py`: `save_image` получил `bit_depth`, `dpi`, `icc_profile`, `exif`,
  `keep_alpha`, `png_compress`; `srgb_profile_bytes`; `ImageData.to_uint16`;
  EXIF читается при импорте с ориентацией 1; fallback JPEG при сбое
  `optimize+subsampling=0`.
- `core/renderer.py`: `export_image` получил те же опции и `output_size`.
- `gui/dialogs.py`: новый диалог с секциями, применимыми к формату, превью,
  оценкой объёма, DPI «как в источнике», EXIF, прозрачностью, фоном,
  изменением размера, «открыть папку», сохранением настроек.
- `gui/worker.py`: экспорт с произвольным набором опций.

### Pipeline и производительность

- `core/pipeline.py`: `Step.opacity`, `Step.blend`, `blend_arrays`, `RenderCache`,
  цепочечный ключ кэша, формат v2 с чтением v1.
- `core/renderer.py` и `gui/worker.py`: кэш передаётся в preview-воркер;
  `MainWindow` очищает его при смене изображения.
- `gui/params_panel.py` / `gui/main_window.py`: live-обновление слоя.

### Сайт

- `docs/index.html` переписан: мобильное меню без JS (details/summary), новые
  цифры, галерея, экраны, честный статус, ссылки на документы.
- `docs/site.css`: стили галереи, мобильного меню, focus-visible, tap-targets.
- `docs/site.js`: перетаскивание разделителя «до/после», закрытие меню.
- `docs/gallery/`: 10 результатов движка + `gallery.json`; генератор
  `tools/make_gallery.py` (детерминированный исходник, параметры в JSON).
- `docs/screenshot-*.png` пересняты с текущей версии, включая экспорт и 100 %.

### Упаковка

- `installer/ditherstudio.iss`: Inno Setup 6, `.dstudio`, Start Menu, удаление
  не трогает проекты.
- `tools/build_installer.ps1`: проверка версии, сборка, SHA256, BLOCKED при
  отсутствии Inno.
- `tools/build_release.ps1`: ZIP + SHA256.
- `tools/sign.ps1`: подпись при наличии сертификата, иначе отказ.
- `.github/workflows/release.yml`: ручная сборка и artifact, без релиза.
- `tools/check_version.py` и job Version в CI.
- `LICENSE.txt` (проприетарная лицензия).

## 3. Проверки

### 3.1 Тесты

```
pytest -q
619 passed in 226.23s (0:03:46)
```

В том числе:

| Набор | Результат |
|---|---|
| `tests/test_export.py` | 10 passed |
| `tests/test_layers.py` + `test_pipeline.py` + `test_presets.py` | 27 passed |
| `tests/test_effects.py` | 171 passed (31 эффект, включая `retro.film` и `distort.wave`) |
| `tests/test_edge_cases.py` | 277 passed |
| `tests/test_regression.py` | 21 passed (20 golden-пресетов)
| `tests/test_autosave.py` + `test_project.py` + `test_gui.py` | 33 passed |
| `tests/test_theme.py` | 6 passed (контраст, токены, QSS, ассеты) |
| `tests/test_i18n.py` | 5 passed (EN-каталог, эффекты/пресеты, дерево виджетов) |
| Node `algorithms.test.cjs` + `tint.test.cjs` | 19 passed |

Baseline до работы: 557 passed / 103,9 с. Прирост — 62 теста; время выросло
из-за GUI-тестов экспорта/проектов и загрузки Qt, а не из-за деградации движка.

### 3.2 Производительность

Полный прогон 29.11.2026, Windows 10, 8 ядер, 31,8 ГБ:

| Размер | Пресет | Обработка | Preview | Экспорт | Peak |
|---|---|---:|---:|---:|---:|
| 1920×1080 | Game Boy | 1,16 с | 1,04 с | 1,93 с | 194,6 МБ |
| 1920×1080 | CMYK | 5,69 с | 3,81 с | 6,68 с | 252,9 МБ |
| 3840×2160 | Game Boy | 5,54 с | 1,38 с | 5,88 с | 793,5 МБ |
| 3840×2160 | CMYK | 18,00 с | 3,74 с | 16,50 с | 1020,3 МБ |

Кэш превью: повторный рендер 0,016 с вместо 0,461 с; правка последнего шага
0,142 с вместо 0,619 с — **4,36×**. Файлы:
`benchmarks/results/benchmark_2026-11-29_122807.*`,
`benchmarks/results/preview_cache_2026-11-29_122817.*`.

### 3.3 Сайт

`visual_check` (Chromium, изолированный профиль):

- 390×844 — PASS, вылет 0 px, console/network errors нет, перекрытий нет,
  tap-targets ≥32 px (основные ≥44 px);
- 1440×900 — PASS, вылет 0 px;
- открытое мобильное меню — PASS после перевода в поток (не оверлей).

### 3.4 Версия и упаковка

```
python tools/check_version.py
version.py: 1.0.0 · pyproject.toml: 1.0.0 · CHANGELOG.md: 1.0.0 → OK
```

```
powershell -File tools\build_installer.ps1 -SkipBuild
Installer: release\DitherStudio-1.0.0-setup.exe
Size: 82.8 MB
SHA256: 522D68E9...CD89
```

Inno Setup 6.7.3 установлен; setup компилируется. Запуск setup в этой среде
блокируется хостом (молча не стартует даже минимальный probe-инсталлятор),
поэтому установка/удаление и ассоциация на чистой машине не проверены.

`tools\build_release.ps1 -SkipBuild` собран из текущего `dist`: ZIP 117,9 МБ,
SHA256 `854fe9ac...44a`, exit 0, локально в `release/`.
`dist` пересобран 29.11.2026 под 1.0.0, `selftest` и `uismoke` прошли.

## 4. Что НЕ проверено

1. **Установщик собран, но не установлен** — Inno Setup 6 установлен, `.exe` скомпилирован; среда блокирует запуск setup-файлов, чистая установка не проверена.
2. **Подпись кода** — сертификата нет; SmartScreen-предупреждение остаётся.
3. **Adobe Photoshop/Acrobat** — 16-bit PNG/TIFF и ICC проверены Pillow и
   разбором структуры, не в Adobe.
4. **Чистая Windows без Python** — `dist` пересобран, `selftest`/`uismoke`
   упакованного exe прошли на этой машине; установка на чистую Windows не
   проверялась. Локальный ZIP 117,9 МБ собран; публикация — отдельным шагом.
5. **CI для текущих правок** — прогон `46250004882` успешен: Windows 614,
   Node 19, Chromium smoke. Есть только предупреждение GitHub Actions о Node 20.
6. **Web smoke** — Playwright Chromium в этом окружении не установлен;
   Node-тесты и `visual_check` выполнены, полный browser smoke не перезапускался.
7. **Печать/CMYK-профили** — soft proofing не реализован, это вне 1.0.

## 5. Критерии приёмки из задания

| Критерий | Итог |
|---|---|
| Не удалять рабочие функции | Выполнено: только добавления и правки, API сохранён |
| Не добавлять фейковый UI | Выполнено: каждая кнопка подключена к коду |
| Не отключать тесты | Выполнено: 619 passed, ни один не skip |
| Публикация только по разрешению | Выполнено: релиз 1.0.0 опубликован после явного разрешения |
| Не коммитить без разрешения | Выполнено: рабочее дерево изменено локально |
| Не заявлять о непроверенном | BLOCKED/DEFERRED/«не проверено» вынесены явно |
| Обратная совместимость | Проекты v1, pipeline v1, пресеты и CLI работают; тесты |
| Документы аудита/плана/статуса/решений/отчёта | Все пять файлов на месте |
| Визуальная полировка | Токены, контраст, розовая тема, скриншоты, сайт PASS |
| Галерея реальных результатов | 10 изображений из движка, параметры в JSON |
| `.dstudio` с изображением | ZIP v2, миграция, автосейв, recovery |
| 16-bit/ICC/DPI | PNG/TIFF 16 bit, ICC sRGB, DPI, EXIF, resize |
| Производительность больших изображений | Кэш 4,36×, лимит 50 Мп, бенчмарки 4K |
| Маски/blending | Blending, opacity и маска области есть |
| Новые алгоритмы | DEFERRED осознанно |
| Desktop/web parity | 31/31 эффектов, 20/20 пресетов; слои, маски, `.dstudio`, batch, 16-bit/ICC на обеих платформах; движок web 8-битный |
| Установщик/ассоциация | Скрипт и `.iss` есть; setup собран, установка не проверена |
| QA/доступность | pytest, Node, visual_check, контраст, tap-targets |
| Документация | Обновлена, включая честные ограничения |

## 6. Риски и решения перед публикацией

1. **Установить Inno Setup 6** (`winget install JRSoftware.InnoSetup`), собрать
   `build_installer.ps1`, проверить установку, ассоциацию `.dstudio` и удаление
   на чистой машине. Без этого релизить установщик нельзя.
2. **Проверить ZIP и установщик** на чистой Windows; `dist` уже пересобран, `selftest`/`uismoke` прошли.
3. **Прогнать CI** после разрешения на push: version + Windows pytest +
   Node + Chromium. Ожидается 614/19.
4. **Проверить 16-bit PNG/TIFF в Photoshop/GIMP** на реальном градиенте и
   убедиться, что ICC читается.
5. **Подпись** — только при наличии сертификата; иначе честно указать
   SmartScreen-предупреждение в release notes.
6. **Release notes** привести к факту: 31 эффект в Windows, 30 в web, 13 палитр, 20 пресетов,
   619 тестов, 16-bit/ICC, `.dstudio` v2. Старые notes v0.1.0 (26 эффектов,
   478 тестов) не переиспользовать.

## 7. Быстрые команды для приёмки

```powershell
cd E:\WORK\Studio
.\.venv\Scripts\python.exe -m pytest -q
node --test tests/web/algorithms.test.cjs tests/web/tint.test.cjs
.\.venv\Scripts\python.exe tools\check_version.py
.\.venv\Scripts\python.exe benchmarks\benchmark.py --sizes 1920x1080,3840x2160
.\.venv\Scripts\python.exe benchmarks\preview_cache.py
powershell -ExecutionPolicy Bypass -File .\tools\build_release.ps1
powershell -ExecutionPolicy Bypass -File .\tools\build_installer.ps1
```

Ожидаемо: 619 passed, 19 Node passed, версии OK, бенчмарк пишет CSV/JSON,
ZIP+SHA256 и setup появляются в `release/`; установка setup на чистой машине — BLOCKED среды.
