# Changelog

Формат: [Keep a Changelog](https://keepachangelog.com/ru/1.0.0/), версии по
SemVer. Даты — локальные.

## [0.1.0] — 2026-11-27

Первый рабочий релиз: ядро, GUI, тесты, бенчмарки, документация.

### Added

- Ядро `ImageData` (float32 sRGB + alpha), загрузка PNG/JPEG/TIFF/WebP/BMP,
  EXIF-ориентация, ICC→sRGB, grayscale, 16-битные PNG, лимит 50 Мп.
- Атомарное сохранение с отказом от перезаписи; экспорт в PNG/JPEG/TIFF/WebP/BMP;
  композит альфы для JPEG/BMP.
- Цвет: sRGB↔linear, Oklab, luminance, hex-цвета, 13 палитр, median cut +
  k-means, nearest-color в RGB/Oklab.
- Диффузия ошибки: Floyd–Steinberg, Jarvis, Stucki, Burkes, Sierra 3/2/Lite,
  Atkinson + Riemersma по кривой Гильберта (очередь ошибок 16); серпантин,
  strength, adaptive/custom палитры, Oklab-выбор. Numba-ядро + Python-эталон.
- Упорядоченный дизеринг Байера 2/4/8/16; blue-noise; случайный; пороговый.
- AM-растр: 6 форм, угол, ячейка, dot gain, 1–3× supersampling; точная
  тон-репродукция через таблицы покрытия.
- CMYK-растр с углами 15/75/0/45°; FM-растр.
- Retro: скан-линии, CRT-маска, CRT-экран (геометрия, bloom, виньетка), VHS,
  хроматическая аберрация, виньетка, пикселизация, постеризация, дуотон.
- Glitch: slice, block displace, pixel sort, channel shift, noise, реальное
  повреждение JPEG-потока.
- Color: grayscale, tone (экспозиция/контраст/гамма/насыщенность), palette map.
- Pipeline с enable/disable, перестановкой, дублированием, JSON-сериализацией,
  строгой валидацией, прогрессом и отменой.
- Проекты `.dstudio` со ссылкой на изображение и относительными путями.
- 12 встроенных пресетов; пользовательские пресеты в APPDATA с fallback.
- GUI PySide6: тёмная тема, библиотека эффектов, pipeline, автогенерируемые
  параметры, zoom/pan, сравнение с оригиналом, undo/redo, drag & drop, экспорт
  с прогрессом, фоновые задачи, отмена, настройки превью.
- CLI: `render`, `batch`, `presets`, `effects`, `--overwrite`, коды возврата.
- Пакетная обработка файла/папки: рекурсия, шаблон имени, пропуск существующих,
  CSV-отчёт, отмена, GUI-диалог и фоновый менеджер.
- Портативная one-folder сборка `dist\DitherStudio\DitherStudio.exe` (PyInstaller,
  иконка, assets, Numba cache в LOCALAPPDATA); проверки `selftest` и `uismoke`.
- Web-версия на GitHub Pages (`docs/app/`): 19 JS-эффектов, 13 палитр,
  8 пресетов, pipeline, сравнение, экспорт PNG/JPEG/WebP до 24 Мп; Web Worker,
  локальная обработка, Node-тесты алгоритмов и Playwright-прогон.
- Полный 100% просмотр: при zoom ≥ 100% для изображений до 24 Мп выполняется
  фоновый `render_full`, статус «полный 100%»; больше 24 Мп — превью.
- 478 pytest-тестов: unit, edge cases, regression, CLI, GUI smoke, batch.
- 6 Node-тестов web-алгоритмов; Playwright smoke; `visual_check` 390/1440.
- GitHub Actions CI: Windows/pytest, Ubuntu/Node и Chromium browser smoke;
  badge в README.
- Golden-набор: контрольная карточка, 12 PNG и SHA-256.
- Бенчмарк 720p/1080p/4K с CSV/JSON; реальные замеры 27.11.2026.
- Документация: README, ARCHITECTURE, ALGORITHMS, USER_GUIDE, TESTING, ROADMAP,
  PROJECT_STATUS, DECISIONS.

### Known limitations

- Экспорт 8 бит; ICC не встраивается.
- 100% просмотр до 24 Мп — полный рендер; больше — превью, тайлов нет.
- CMYK-модель наивная, без печатного профиля.
- Нет установщика/деинсталлятора и подписи кода; портативная папка работает.
- Пакетный режим последовательный (без параллельных воркеров).
- Blue-noise — спектральная маска, не void-and-cluster.
- Упорядоченный дизеринг цветных палитр — не Yliluoma.
- 4K CMYK: ~15.6 с и ~788 МБ пика.

### Verification

- `pytest -q` → 478 passed.
- `tools/make_golden.py` → 12 golden, повторный прогон совпадает.
- `benchmarks/benchmark.py` → 6 сценариев, CSV/JSON.
- Пакетный прогон: 3 файла + вложенная папка, повторный запуск skip, CSV,
  повреждённый файл не останавливает очередь, CLI `--dry-run`/`--overwrite`.
- Собранный `.exe`: папка 298 МБ, `selftest` exit 0, `uismoke` 1280×800,
  обычный запуск с заголовком окна.
- Полный 100%: 2400×1800, `RenderResult.full=True`, QImage 2400×1800.
- Ручной offscreen-прогон GUI: открытие 900×600, три эффекта, превью 303 мс.

## [Unreleased]

Планируется: установщик Inno Setup/MSIX и подпись, тайловый просмотр 100%,
16-битный экспорт и ICC, Yliluoma, английская локализация, CI.
