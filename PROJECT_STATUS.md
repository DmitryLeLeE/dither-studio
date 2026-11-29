# PROJECT STATUS — Dither Studio 0.1.0

Обновлено: 28.11.2026. Это честный срез: всё, что помечено **Implemented**,
проверено тестом или реальным запуском. **Partially** означает работающую
функцию с явно названным ограничением. **Planned** — отсутствует, а не
замаскировано кнопкой.

## Сводка

| Показатель | Значение |
|---|---|
| Версия | 0.1.0 |
| Эффектов | 29 |
| Встроенных палитр | 13 |
| Встроенных пресетов | 12 |
| Автотестов | 557 passed, 0 failed, 0 skipped |
| Время тестов | ~40 с (Windows 10, Python 3.11.9, 8 ядер) |
| Бенчмарк 4K Game Boy | 1.95 с обработка, 2.82 с экспорт, 411 МБ peak |
| Бенчмарк 4K CMYK | 15.61 с обработка, 16.54 с экспорт, 788 МБ peak |
| GUI | PySide6, рельс страниц, три темы, режимы LIVE/STILL/FULL, фоновые задачи, отмена, undo/redo |
| Портативная сборка | `dist\DitherStudio\DitherStudio.exe`, one-folder, ~298 МБ |
| Веб-версия | `docs/app/`, 29 эффектов, 12 пресетов, Web Worker, экспорт |
| GPU | не требуется и не используется |

## Функции

| Feature | Status | Implementation | Tests | Result | Known Issues |
|---|---|---|---|---|---|
| Загрузка изображений (PNG/JPEG/TIFF/WebP/BMP, alpha, grayscale, 16-bit, ICC, EXIF) | Implemented | `core/image.py` | `test_image_io.py` (13) | OK | 16-bit читается, но выход 8-bit; ICC при записи не встраивается |
| Сохранение/экспорт, атомарная запись, запрет перезаписи | Implemented | `core/image.py` | `test_image_io.py`, `test_renderer.py` | OK | Только 8-bit; DPI не сохраняется |
| sRGB↔linear, Oklab, luminance | Implemented | `core/color.py` | `test_color.py` | round-trip ≤2e-3 | — |
| 13 встроенных палитр + custom/adaptive | Implemented | `core/palettes.py`, `core/color.py` | `test_color.py` | OK | Adaptive — median cut + k-means, детерминирован по seed |
| Диффузия ошибки, 8 ядер + Riemersma | Implemented | `core/accelerate.py`, `effects/dither.py` | 141 тест эффектов, tone/палитра | OK, бит-в-бит с Python-эталоном | Последовательная; Oklab-поиск медленнее RGB; Riemersma идёт по кривой, serpentine игнорируется |
| Упорядоченный Байер 2/4/8/16 | Implemented | `effects/dither.py` | `test_bayer_matrices`, палитры | OK | Для цветных палитр — сдвиг перед nearest, не Yliluoma |
| Blue-noise дизеринг | Implemented | `core/bluenoise.py`, `effects/dither.py` | спектр, tile, эффект | OK | Спектральная маска, не void-and-cluster |
| Случайный и пороговый дизеринг | Implemented | `effects/dither.py` | эффекты, binary | OK | — |
| AM-растр (6 форм, углы, dot gain, 1–3× AA) | Implemented | `effects/halftone.py` | тон-репродукция, формы, углы | 50% тон → 49.99% краски | Внутриячеечное слияние точек приближённое |
| CMYK-растр (4 формы, углы, субтрактивный синтез) | Implemented | `effects/halftone.py` | цветность, детерминизм | OK | Наивная CMYK-модель, без ICC/GCR |
| FM-растр | Implemented | `effects/halftone.py` | binary | OK | — |
| Retro: скан-линии, CRT-маска, CRT-экран, VHS, аберрация, виньетка, пикселизация, постеризация, дуотон | Implemented | `effects/retro.py` | 138 тестов эффектов | OK | VHS — художественная модель, не эмуляция формата |
| Glitch: slice, block displace, pixel sort, channel shift, noise, JPEG damage | Implemented | `effects/glitch.py` | 138 тестов эффектов | OK | При недекодируемом JPEG — чистая перекодировка (описано) |
| Grayscale / tone / palette map | Implemented | `effects/colorops.py` | 138 тестов эффектов | OK | — |
| Pipeline: порядок, enable, duplicate, move | Implemented | `core/pipeline.py` | `test_pipeline.py` (12) | OK | — |
| Строгая валидация параметров | Implemented | `core/params.py` | `test_params.py` (8), pipeline | OK | Неизвестный ключ — ошибка, отсутствующий — default |
| JSON-сериализация pipeline | Implemented | `core/pipeline.py` | round-trip, bad docs | OK | Версия 1 |
| Проект `.dstudio` (pipeline + ссылка) | Implemented | `core/project.py` | `test_project.py` (7) | OK | Изображение не встраивается; тон хранится в проекте |
| 12 встроенных пресетов | Implemented | `core/presets.py` | `test_presets.py`, golden | OK | — |
| Пользовательские пресеты | Implemented | `core/presets.py` | round-trip, delete | OK | Нет синхронизации между машинами |
| GUI: рельс страниц, инспектор-аккордеон, холст, правая колонка | Implemented | `gui/main_window.py`, `gui/widgets.py`, `gui/sidebar.py`, `gui/params_panel.py` | `test_gui.py` (16) | OK (offscreen, скриншоты трёх тем) | Русский UI; окно рассчитано на ширину от 1100 px |
| Глобальный тон (цвет, режим, непрозрачность) | Implemented | `core/tint.py`, `gui/sidebar.py`, `docs/app/tint.js` | `test_tint.py` (15), `tests/web/tint.test.cjs` (6), GUI test | OK | Пост-обработка; в вебе считается на главном потоке |
| Темы: тёмная, кремовая, розовая + сброс | Implemented | `gui/theme.py` | GUI test | OK, выбор запоминается | Токены вручную, автоматической проверки контраста нет |
| Режимы рендера FULL / LIVE / STILL | Implemented | `gui/main_window.py` | GUI test | OK | FULL ограничен 24 Мп, как и 100 % |
| Фоновый рендер превью, debounce, отмена, generation | Implemented | `gui/worker.py` | GUI smoke, ручной прогон | OK | При отмене ждём до 3 с при закрытии |
| Полноразмерный экспорт из GUI | Implemented | `gui/main_window.py`, `core/renderer.py` | renderer + GUI | OK | Экспорт не использует превью |
| Undo/redo | Implemented | `gui/main_window.py` | GUI test | OK | Коалесинг правок параметров 0.8 с |
| Сравнение с оригиналом | Implemented | `gui/preview.py` | ручной прогон, screenshot | OK | Сравнивается превью, не 100% тайл |
| Zoom/pan, fit, 100% | Partially | `gui/preview.py`, `core/renderer.py` | GUI test | OK | 100% до 24 Мп — полный рендер; больше — увеличенное превью, тайлов нет |
| Drag & drop изображений/проектов | Implemented | `gui/main_window.py` | ручной прогон | OK | — |
| CLI `render/presets/effects/batch/selftest/uismoke` | Implemented | `cli.py` | `test_cli.py` (5), `test_batch.py` (10) | OK | Русский вывод зависит от кодовой страницы консоли |
| Unit/edge/regression tests | Implemented | `tests/` | 557 | 0 failed, 0 skipped | Покрытие не измерялось отдельным инструментом |
| Бенчмарки 720p/1080p/4K | Implemented | `benchmarks/benchmark.py` | реальный прогон | CSV/JSON сохранены | Числа зависят от машины |
| Документация (README, ARCHITECTURE, ALGORITHMS, USER_GUIDE, TESTING, PACKAGING, ROADMAP, CHANGELOG, DECISIONS, STATUS) | Implemented | корень проекта | ручная проверка | OK | — |
| Портативная сборка `.exe` (one-folder) | Implemented | `tools/build_exe.ps1`, `tools/launcher.py`, `tools/make_icon.py` | ручная: `selftest`, `uismoke`, обычный запуск | 298 МБ, selftest exit 0, GUI 1280×800, окно с заголовком | Нет подписи кода; первый JIT дольше |
| Веб-версия на GitHub Pages | Implemented | `docs/app/*`, `docs/index.html` | Playwright + `visual_check` | 29 эффектов, 12 пресетов, Web Worker, PNG/JPEG/WebP | 24 Мп; нет batch/TIFF/ICC; tap-target местами 32–36 px |
| Установщик Inno Setup/MSIX + деинсталлятор | Planned | — | — | — | Портативная папка уже работает |
| Пакетная обработка папки/файла | Implemented | `core/batch.py`, `gui/dialogs.py`, `gui/worker.py`, `cli.py` | `test_batch.py` (10) | OK: рекурсия, шаблон, skip/overwrite, CSV, отмена | Нет параллельной обработки; файлы идут последовательно |
| Точный 100% тайловый просмотр | Planned | — | — | — | — |
| 16-bit экспорт и ICC-профиль | Planned | — | — | — | — |
| Yliluoma / void-and-cluster | Planned | — | — | — | — |
| Английская локализация | Planned | — | — | — | — |
| CI на GitHub Actions | Implemented | `.github/workflows/ci.yml` | push/PR/manual | Windows: 557 pytest; Linux: 18 Node; Chromium: smoke | Установка зависимостей и Chromium в CI занимает минуты |
| GPU-рендер | Not used | — | — | — | Сознательно вне области |
| Сетевые функции | Not used | — | — | — | Приложение полностью локальное |

## Проверки текущего этапа

Выполнено 27.11.2026:

1. `pytest -q` → **557 passed**.
2. `tools/make_golden.py` → 12 golden-файлов, хеши совпадают при повторном прогоне.
3. `benchmarks/benchmark.py` → 6 сценариев, CSV/JSON в `benchmarks/results/`.
4. Ручной запуск GUI offscreen: открытие изображения, 3 эффекта, превью 0.3 с,
   скриншот; экспорт через CLI.
5. Проверка, что все 29 эффектов применяются к 1×1, чёрному, белому, серому,
   прозрачному и нечётным размерам.
6. Пакетная обработка: 3 файла + вложенная папка, повторный запуск пропускает
   существующие, CSV-отчёт, повреждённый файл не останавливает очередь, CLI
   `batch --dry-run`/`--overwrite`, GUI-диалог и фоновый менеджер.
7. Портативная сборка: `tools\build_exe.ps1` → 298 МБ; `DitherStudio.exe`
   `selftest` (exit 0, PNG 128×96), `uismoke` (PNG 1280×800), обычный запуск
   (заголовок «Dither Studio — без изображения»).
8. Полный 100%: изображение 2400×1800, first preview scaled, затем `1:1` →
   `RenderResult.full=True`, QImage 2400×1800; тест
   `test_actual_size_requests_full_resolution_preview`, скриншот
   `docs/screenshot-100.png`.
9. Riemersma: 720p 1-bit — 0.757 с; 1×1, 1×17, 17×1, 3×2 и alpha;
   результат содержит только цвета палитры.
10. Веб-версия: Playwright — стартовый пример 1200×800, VHS+скан-линии,
    добавление эффекта, пресет, сравнение, экспорт PNG 1200×800; большое
    изображение 2000×1200 → preview 1400×840, экспорт JPEG 2000×1200;
    загрузка PNG 256×192; сохранение pipeline JSON; ошибок консоли нет.
    `visual_check` 390×844 и 1440×900 — без horizontal overflow, console
    и network errors; остаются minor tap-target предупреждения.

## Известные проблемы

1. **100% просмотр** изображений до 24 Мп рендерится в полном разрешении
   (отдельный фоновый `render_full`, статус «полный 100%»); для изображений
   больше 24 Мп показывается увеличенное превью, чтобы не исчерпать RAM.
   Тайлового рендера нет; экспорт всегда полноразмерный.
2. **CMYK 4K** — 15.6 с и 788 МБ пика. Нет тайлинга и параллелизма.
3. **8-битный экспорт**: 16-битные входы теряют глубину.
4. **ICC** при сохранении не встраивается; дисплей считается sRGB.
5. **JPEG damage**: если повреждённый поток не декодируется, эффект возвращает
   чистую перекодировку. Это graceful degradation, а не «всегда глитч».
6. **Blue-noise** — спектральная маска, не void-and-cluster.
7. **Упорядоченный дизеринг цветных палитр** — не оптимальное смешение
   Йлилуомы.
8. **Нет установщика/деинсталлятора и подписи кода**; портативная папка
   `dist\DitherStudio` работает без Python, но SmartScreen может предупредить.
9. **Русский интерфейс** без переключения языка.
10. **CI workflow отсутствует**; GitHub remote и Pages настроены, но workflow
    не добавлен.
11. **Ограничение 50 Мп** на вход; больше — отказ с сообщением.
12. **DPI/метаданные** не сохраняются при экспорте.
13. **Numba** обязателен для приемлемой скорости; без него включается медленный
    Python-резерв (корректный, но непригодный для 4K).
14. **Web-версия** — полный паритет: 29 эффектов, лимит 24 Мп, нет batch/TIFF/ICC и
    JPEG-corruption. Tap-target основных контролов на мобильном — 44 px.

## Что не делалось и почему

- Не создавались фиктивные пресеты и кнопки: все пункты меню и элементы
  управления подключены к реальным действиям.
- Не выдавались одинаковые алгоритмы за разные: ядра диффузии отличаются
  весами; ordered/blue-noise/random/threshold — разные механизмы.
- Не сохранялся уменьшенный preview как экспорт: `export_image` всегда вызывает
  `render_full`.
- Не устанавливались зависимости в системный Python: используется `.venv`.
- GPU не обязателен: все вычисления на CPU.
