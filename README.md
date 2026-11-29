# Dither Studio

[![CI](https://github.com/DmitryLeLeE/dither-studio/actions/workflows/ci.yml/badge.svg)](https://github.com/DmitryLeLeE/dither-studio/actions/workflows/ci.yml)

**Dither Studio** — самостоятельное Windows-приложение для профессиональной обработки
изображений: dithering, halftone, retro graphics и glitch art. Ядро на Python/NumPy с
JIT-ускорением Numba, интерфейс на PySide6, GPU не требуется.

- Репозиторий: <https://github.com/DmitryLeLeE/dither-studio>
- Страница проекта: <https://dmitrylelee.github.io/dither-studio/>
- **Веб-версия:** <https://dmitrylelee.github.io/dither-studio/app/>
- Готовая сборка: <https://github.com/DmitryLeLeE/dither-studio/releases/latest>

![Главное окно Dither Studio](docs/screenshot-main.png)

## Интерфейс

Окно построено как студия: узкий рельс страниц слева, инспектор, холст с нижней
панелью и правая колонка с импортом, пресетами и оформлением.

- **Страницы рельса:** «Параметры», «Библиотека» (30 эффектов с поиском),
  «Pipeline» (порядок и включение шагов).
- **Параметры** сгруппированы в цветные сворачиваемые полосы («Основные»,
  «Цвет и палитра», «Переключатели», «Случайность») со сбросом на группу;
  у каждого числа — слайдер и редактируемое поле значения.
- **Режимы рендера** в нижней панели холста: `LIVE` — пересчёт на каждое
  изменение, `STILL` — только по отпусканию слайдера или Enter, `FULL` —
  полноразмерный рендер 100 % (до 24 Мп).
- **Розовая тема** — единственная фирменная тема проекта: rose quartz,
  контрастные токены, светлый холст и акцентная роза.
- **Правая колонка:** свой знак-плитка, «Импорт»/«Экспорт» с выбором формата,
  блок «Тон» (цвет, режим, непрозрачность), список пресетов со свотчами палитры,
  оформление и общий сброс.

![Розовая тема Dither Studio](docs/screenshot-pink.png)

Дизайн-спека и токены — [DESIGN_REFRESH.md](docs/DESIGN_REFRESH.md).

## Веб-версия

В браузере доступны **30 эффектов** и **20 пресетов**: дизеринг, AM/CMYK,
retro, glitch и цвет. Pipeline, сравнение с оригиналом, Fit/100% и экспорт
PNG/JPEG/WebP в полном разрешении. Preview и экспорт считаются в Web Worker,
изображение не покидает компьютер.

Открыть: <https://dmitrylelee.github.io/dither-studio/app/>.
Архитектура и ограничения — в [WEB.md](WEB.md). Локальный запуск:
`python tools\serve_web.py --port 8000`.

![Веб-версия Dither Studio](docs/screenshot-web.png)

## Что уже работает

- **30 эффектов** с математически различными алгоритмами: 8 ядер диффузии
  ошибки + Riemersma по кривой Гильберта, упорядоченный Байер 2×2…16×16,
  blue-noise, случайный и пороговый дизеринг.
- **Растры**: повёрнутый AM-растр (круг, квадрат, ромб, эллипс, линия, крест),
  CMYK-цветоделение с углами 15/75/0/45°, стохастический FM-растр.
- **Retro**: скан-линии, CRT-маска, CRT-геометрия со свечением, VHS, плёнка
  35 мм (зерно, гало, пыль, царапины, дрожание кадра), хроматическая аберрация,
  виньетка, пикселизация, постеризация, дуотон.
- **Glitch**: slice, смещение блоков, сортировка пикселей, сдвиг каналов, шум и
  настоящее повреждение JPEG-потока.
- **Pipeline** с включением/выключением и перестановкой шагов, непрозрачностью
  и режимами смешивания каждого шага, строгой валидацией параметров и
  JSON-сериализацией. Кэш префикса ускоряет правку последнего шага.
- **Проекты `.dstudio`** — ZIP-контейнер с манифестом, встроенным изображением,
  миниатюрой и pipeline. Проект открывается на другой машине без исходника;
  старые JSON-проекты читаются. Автосохранение раз в 30 секунд, восстановление
  после сбоя, список недавних проектов с миниатюрами.
- **Студийный интерфейс**: рельс страниц, аккордеон параметров со сбросом на
  группу, розовую тему, режимы `LIVE`/`STILL`/`FULL`, редактируемые поля значений,
  зум и панорама холста, режим фокуса, QSplitter с запоминанием раскладки.
- **Пакетная обработка** папки или одного файла: рекурсивный обход, шаблон имени,
  пропуск существующих результатов, CSV-отчёт и отмена.
- **Портативная сборка** `dist\DitherStudio\DitherStudio.exe` (one-folder,
  PyInstaller) — запуск без установленного Python; проверена `selftest` и
  offscreen-скриншотом GUI.
- **20 встроенных пресетов** и сохранение собственных: от печати и Riso до
  плёночных Portra/Super 8, VHS, CRT, thermal и C64.
- **Неблокирующий интерфейс**: превью и экспорт считаются в фоновых потоках,
  отменяются, устаревшие результаты отбрасываются.
- **Просмотр 100%**: для изображений до 24 Мп — реальные полноразмерные пиксели,
  для больших — превью с явным предупреждением.
- **Экспорт всегда в полном разрешении**: PNG/JPEG/TIFF/WebP/BMP, альфа,
  16 бит на канал для PNG/TIFF, встроенный ICC sRGB, DPI, копирование EXIF,
  изменение размера, атомарная запись и запрет перезаписи без подтверждения.
- **Глобальный тон**: цвет, пять режимов наложения (умножение, экран,
  перекрытие, мягкий свет, цвет) и непрозрачность. Накладывается после всего
  pipeline — в превью, экспорте и пакетной обработке — и сохраняется в проекте.
- **Полный набор автотестов** (unit, edge cases, regression, CLI, GUI smoke,
  batch, tint, экспорт, проекты) — все проходят.
- Реальные бенчмарки 1280×720, 1920×1080, 3840×2160 с CSV/JSON и отдельный
  замер кэша превью.

## Требования

- Windows 10/11 x64.
- Для исходников и сборки — Python 3.11 (проект проверен на 3.11.9).
  Для готовой папки `dist\DitherStudio` Python не нужен.
- 8 ГБ ОЗУ и больше; для 4K рекомендуется 16 ГБ.
- Обычный CPU. GPU не нужен и не используется.
- Свободное место: около 1 ГБ на виртуальное окружение и ~300 МБ на сборку.

## Установка

Зависимости ставятся **только в локальное виртуальное окружение**, системный Python
не изменяется.

```powershell
cd E:\WORK\Studio
powershell -ExecutionPolicy Bypass -File .\setup.ps1
```

Если PyPI недоступен, укажите зеркало:

```powershell
powershell -ExecutionPolicy Bypass -File .\setup.ps1 -IndexUrl https://mirrors.aliyun.com/pypi/simple/
```

Ручной вариант:

```powershell
py -3.11 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
```

### Сборка портативной версии

```powershell
.\.venv\Scripts\python.exe -m pip install pyinstaller
powershell -ExecutionPolicy Bypass -File .\tools\build_exe.ps1
```

Результат — `dist\DitherStudio\DitherStudio.exe` (one-folder, ~298 МБ) —
запускается без Python. Сборка не коммитится в Git; скрипт воспроизводит её на
машине с Python 3.11. ZIP и SHA256 — `tools\build_release.ps1`; установщик —
`tools\build_installer.ps1` (нужен Inno Setup 6, иначе скрипт честно завершится
с кодом 2). Подробности и проверка — [PACKAGING.md](PACKAGING.md).

## Запуск

```powershell
.\run.bat
```

Или запустите готовую сборку:

```powershell
.\dist\DitherStudio\DitherStudio.exe
```

Или с консолью для диагностики:

```powershell
.\run-debug.bat
```

Можно передать файл сразу:

```powershell
.\run.bat "C:\Photos\photo.jpg"
```

## CLI

```powershell
# Список эффектов и пресетов
.\.venv\Scripts\python.exe -m ditherstudio effects
.\.venv\Scripts\python.exe -m ditherstudio presets

# Обработка пресетом
.\.venv\Scripts\python.exe -m ditherstudio render `
  -i photo.jpg -o photo_gameboy.png --preset gameboy_camera

# Свой pipeline или проект
.\.venv\Scripts\python.exe -m ditherstudio render -i photo.jpg -o out.png --pipeline my.json
.\.venv\Scripts\python.exe -m ditherstudio render -o out.png --project work.dstudio

# Пакетная обработка папки
.\.venv\Scripts\python.exe -m ditherstudio batch -i C:\Photos -o C:\Photos_out `
  --preset gameboy_camera --recursive --report C:\Photos_out\report.csv

# Только план, без записи
.\.venv\Scripts\python.exe -m ditherstudio batch -i C:\Photos -o C:\Photos_out --preset newsprint --dry-run
```

CLI никогда не перезаписывает файл без `--overwrite`, как и GUI без подтверждения.

## Тесты и бенчмарки

```powershell
.\.venv\Scripts\python.exe -m pytest -q
.\.venv\Scripts\python.exe benchmarks\benchmark.py
```

Результаты бенчмарка пишутся в `benchmarks/results/*.csv` и `*.json`.

## Структура

```
ditherstudio/core/      движок без Qt: изображение, цвет, палитры, эффекты, pipeline
ditherstudio/gui/       PySide6: окно, темы, виджеты студии, панели, фоновые задачи
tests/                  pytest: unit, edge, regression, CLI, GUI
benchmarks/             реальные замеры времени и памяти
tools/                  генерация blue-noise, golden-изображений, ассетов, скриншотов
docs/                   скриншоты, дизайн-спека и руководство
```

## Документация

- [ARCHITECTURE.md](ARCHITECTURE.md) — архитектура и потоки данных.
- [ALGORITHMS.md](ALGORITHMS.md) — математика эффектов и параметры.
- [USER_GUIDE.md](USER_GUIDE.md) — как пользоваться программой.
- [docs/DESIGN_REFRESH.md](docs/DESIGN_REFRESH.md) — раскладка, токены розовой темы, компоненты.
- [TESTING.md](TESTING.md) — тесты, edge cases, regression, бенчмарки.
- [PACKAGING.md](PACKAGING.md) — сборка и проверка `.exe`.
- [WEB.md](WEB.md) — браузерная версия: архитектура, ограничения, тесты.
- [PROJECT_STATUS.md](PROJECT_STATUS.md) — честный статус каждой функции.
- [HANDOFF.md](HANDOFF.md) — точное состояние и инструкция для продолжения.
- [ROADMAP.md](ROADMAP.md) — что сделано и что дальше.
- [DECISIONS.md](DECISIONS.md) — архитектурные решения.
- [CHANGELOG.md](CHANGELOG.md) — история изменений.

## Ограничения текущей версии

- **Просмотр 100%** для изображений до 24 Мп рендерится в полном разрешении в
  фоне; больше 24 Мп — увеличенное превью ради контроля RAM. Экспорт всегда
  полноразмерный.
- Готового установщика в репозитории нет: скрипт и `.iss` готовы, но Inno Setup 6
  на машине сборки не установлен — статус BLOCKED, инструкция в
  [PACKAGING.md](PACKAGING.md). Подписи кода нет.
- TIFF 16 бит пишется без сжатия и без альфа-канала; EXIF в TIFF не копируется.
- Маски для отдельных шагов pipeline не реализованы (DEFERRED).
- Интерфейс на русском; английская локализация запланирована.
- ICC-профиль при чтении конвертируется в sRGB; при записи встраивается реальный
  sRGB-профиль (не копия исходного).

Подробный статус — в [PROJECT_STATUS.md](PROJECT_STATUS.md).

## Лицензия

Проприетарный проект Дмитрия Папилина. Все права защищены.
