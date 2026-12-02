# Roadmap

Статусы: **Implemented** — работает и проверено тестом; **Partially** — работает,
но с явно описанным ограничением; **Planned** — не начато; **Blocked** — ждёт
внешнего решения.

## Этапы

| Stage | Содержание | Статус |
|---|---|---|
| 0 | Среда, venv, структура, git, первый запускаемый компонент | Implemented |
| 1 | ImageData, цвет, палитры, параметры, pipeline, сериализация | Implemented |
| 2 | Dithering: 8 ядер + Riemersma, Bayer, blue-noise, random, threshold | Implemented |
| 3 | Halftone: AM, CMYK, FM | Implemented |
| 4 | Retro: скан-линии, CRT, VHS, аберрация, виньетка, пикселизация, постеризация, дуотон | Implemented |
| 5 | Glitch: slice, block, pixel sort, channel shift, noise, JPEG | Implemented |
| 6 | GUI: превью, pipeline, параметры, пресеты, экспорт, undo/redo, фоновые задачи | Implemented |
| 6a | Редизайн интерфейса по референсу Dither Boy: рельс страниц, аккордеон параметров, розовая тема, FULL/LIVE/STILL, правая колонка | Implemented |
| 7 | Tests: unit, edge cases, regression, CLI, GUI, 595 тестов | Implemented |
| 8 | Бенчмарки 720p/1080p/4K, CSV/JSON | Implemented |
| 9 | Документация, PROJECT_STATUS, DECISIONS, git checkpoint | Implemented |
| 17 | Web-версия на GitHub Pages: Canvas + Web Worker, 35 эффектов, слои, маски и проекты | Implemented |
| 19 | Дизайн-система: токены, контраст, QSplitter, фокус-режим | Implemented |
| 20 | Проекты `.dstudio` v2, автосейв, восстановление, недавние | Implemented |
| 21 | Экспорт 16-bit/ICC/DPI/EXIF, диалог по формату | Implemented |
| 22 | Слои pipeline: opacity + blend, кэш префикса | Implemented |
| 23 | Сайт: галерея «до/после», мобильное меню, скриншоты | Implemented |
| 24 | Упаковка: ZIP/SHA256, `.iss`, release workflow, версия | Partially / Blocked |

## Ближайшие этапы

### Stage 10 — Упаковка (Partially / Blocked)
- [x] PyInstaller one-folder сборка `DitherStudio.exe` (298 МБ).
- [x] Иконка `.ico`, assets, `selftest`, `uismoke`, обычный запуск проверены.
- [x] Numba cache вынесен в `%LOCALAPPDATA%`.
- [x] `tools/build_release.ps1` — ZIP + SHA256; release workflow (artifact).
- [x] `installer/ditherstudio.iss` и `tools/build_installer.ps1`; ассоциация
  `.dstudio`, удаление не трогает пользовательские проекты.
- [x] Установщик собран: Inno Setup 6.7.3, setup 1.1.0 собран/опубликован.
- [ ] Установка/удаление и ассоциация `.dstudio` проверены на чистой Windows.
- [ ] Подпись кода (SmartScreen): нет сертификата, не заявляется исправленной.
- Критерий: приложение запускается двойным кликом на чистой Windows без Python —
  для портативной папки выполнено; установщик ждёт установки Inno Setup.

### Stage 11 — Пакетная обработка (Implemented)
- Очередь файлов/папки, применение пресета или текущего pipeline, шаблон имени,
  прогресс и отмена.
- Пропуск существующих без `overwrite`, CSV-отчёт, ошибки отдельных файлов не
  останавливают очередь.
- Доступно из GUI (`Ctrl+B`) и CLI (`ditherstudio batch`).
- Ограничение: последовательная обработка; параллельный batch — будущее.
- Критерий выполнен: тесты `test_batch.py` (10), CLI `--dry-run`/`--overwrite`,
  GUI-диалог и фоновый менеджер.

### Stage 12 — Точный просмотр 100% (Partially)
- [x] Полноразмерный фоновый рендер при zoom ≥ 100% для изображений до 24 Мп;
  статус «полный 100%», отмена при смене параметров/масштаба.
- [ ] Тайловый рендер для изображений больше 24 Мп, чтобы 100% работал без
  полного буфера.
- [ ] Кэш тайлов и отмена при панорамировании.
- Критерий: на 4K при 100% видны реальные пиксели экспорта — выполнено;
  для >24 Мп пока превью.

### Stage 13 — Цвет и глубина (Implemented частично)
- [x] 16-битный PNG/TIFF-экспорт (собственные писатели).
- [x] Встраивание реального ICC sRGB при сохранении.
- [x] DPI, копирование EXIF, изменение размера.
- [ ] Soft proofing CMYK и выбор печатного профиля.
- Критерий: 16-битный градиент не бандится, профиль читается — проверено
  разбором чанков/тегов и Pillow; Adobe-проверки не было.

### Stage 14 — Новые алгоритмы (Partially)
- [x] Riemersma (кривая Гильберта) — реализован и проверен.
- [ ] Yliluoma ordered dithering для произвольных палитр.
- [ ] Void-and-cluster blue-noise как альтернативная маска.
- [ ] Настраиваемые формы растра и краски CMYK.
- Критерий: каждый алгоритм имеет unit-тест и отдельную запись в ALGORITHMS.md,
  ни один не является переименованием существующего.

### Stage 15 — Доступность и локализация (Partial)
- Английская локализация desktop и переключатель языка — сделано; ждёт перевода web/лендинга.
- Полная клавиатурная навигация, aria-аналоги в Qt, контраст WCAG AA.
- Критерий: все действия доступны с клавиатуры, тексты вынесены в ресурсы.

### Stage 16 — Расширяемость (Planned)
- Пользовательские эффекты через Python-плагины с явным API.
- Критерий: сторонний эффект появляется в библиотеке без правки GUI.

### Stage 17 — Web-версия (Implemented)
- [x] Статическое приложение `docs/app/` на GitHub Pages.
- [x] 31 JS-алгоритм, 13 палитр, 20 пресетов; pipeline v2, слои и маски.
- [x] Web Worker для preview/экспорта; Canvas; сравнение, Fit/100%.
- [x] Импорт PNG/JPEG/WebP/BMP/TIFF, экспорт PNG/TIFF/BMP/JPEG/WebP,
  8/16 бит, ICC/DPI/EXIF; batch ZIP + CSV; `.dstudio` и автосейв.
- [x] Мобильная адаптация: sheet-панели, таббар, pinch-zoom, двойной тап.
- [x] Node-тесты алгоритмов, слоёв, кодеков, проектов и паритета; Playwright,
  `visual_check` 390/1440 RU/EN.
- [x] Tap-target основных контролов 44 px на мобильном.
- [ ] WebAssembly-ядра для 4K в реальном времени.
- Критерий: приложение работает на Pages без сервера и не отправляет файлы.

### Stage 18 — CI (Implemented)
- [x] GitHub Actions: Windows/pytest, Linux/Node и Ubuntu/Chromium smoke.
- [x] Browser smoke: Web Worker, эффект, compare, экспорт PNG.
- [ ] Визуальный regression screenshot в CI.
- [ ] Линтер/format-check.

## Сознательно вне области

- GPU-рендеринг: приоритет — обычный CPU, GPU не обязателен.
- Видео и анимация: продукт про изображения.
- Облачная обработка и загрузка файлов: всё локально.
- Автоматическое «улучшение» фото нейросетями: это не dithering-инструмент.

## Известные ограничения, которые не скрываются

См. [PROJECT_STATUS.md](../../PROJECT_STATUS.md), раздел Known Issues. Главные:
нет собранного установщика и подписи, 100% для >24 Мп — превью, наивная CMYK-модель, упорядоченный дизеринг цветных палитр без
Йлилуомы, TIFF 16 bit без сжатия и EXIF.
