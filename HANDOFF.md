# Handoff — состояние проекта на 28.11.2026

**Статус:** Windows-приложение и веб-версия собраны и проверены. 557 pytest,
18 Node-тестов web-алгоритмов, Playwright smoke, реальные бенчмарки,
portable `.exe` и GitHub Pages. Интерфейс перестроен по референсу Dither Boy
(рельс страниц, аккордеон параметров, три темы, режимы FULL/LIVE/STILL).
Ниже — точное состояние и направления развития
**сверх текущего объёма** (установщик, тайловый 100% для >24 Мп, 16-bit/ICC,
Yliluoma, локализация, 4K WebAssembly); они не блокируют текущую версию.

## 1. Где что лежит

- Рабочая папка: `E:\WORK\Studio`
- Git: ветка `main`, remote `origin` — `git@github.com:DmitryLeLeE/dither-studio.git`.
- GitHub: <https://github.com/DmitryLeLeE/dither-studio>
- Pages: <https://dmitrylelee.github.io/dither-studio/>
- Web app: <https://dmitrylelee.github.io/dither-studio/app/>
- Release: <https://github.com/DmitryLeLeE/dither-studio/releases/tag/v0.1.0>
- Рабочее дерево: чистое (`git status --short` пусто) после коммита web-версии.
- Виртуальное окружение: `.venv` (Python 3.11.9, NumPy 2.4.6, Numba 0.68.1,
  PySide6 6.12.0, Pillow 13.0.0, pytest 9.2.0, psutil 7.2.2).
- Системный Python не изменялся.

## 2. Команды

```powershell
cd E:\WORK\Studio

# тесты desktop
.\.venv\Scripts\python.exe -m pytest -q

# тесты web-алгоритмов (Node, без npm)
node --test tests\web\algorithms.test.cjs

# локальная web-версия с правильным MIME для .js
python tools\serve_web.py --port 8000
# http://127.0.0.1:8000/app/

# браузерный smoke (офлайн — указать локальный Chromium)
.\.venv\Scripts\python.exe tools\web_smoke.py `
  --chromium "$env:LOCALAPPDATA\ms-playwright\chromium-1234\chrome-win64\chrome.exe"
# либо: node tests\web\algorithms.test.cjs (обход запрета spawn в песочнице)

# приложение
.\run.bat
.\run-debug.bat          # с консолью, для traceback

# CLI
.\.venv\Scripts\python.exe -m ditherstudio effects
.\.venv\Scripts\python.exe -m ditherstudio presets
.\.venv\Scripts\python.exe -m ditherstudio render -i in.png -o out.png --preset newsprint
.\.venv\Scripts\python.exe -m ditherstudio batch -i in_folder -o out_folder --preset newsprint --recursive --report out_folder\report.csv

# бенчмарк
.\.venv\Scripts\python.exe benchmarks\benchmark.py

# golden после намеренного изменения алгоритма
.\.venv\Scripts\python.exe tools\make_golden.py

# сборка .exe
powershell -ExecutionPolicy Bypass -File .\tools\build_exe.ps1
```

## 3. Проверенное состояние

- `pytest -q` → **557 passed, 0 failed, 0 skipped** (~85 с).
- Интерфейс: рельс страниц (Параметры/Библиотека/Pipeline), аккордеон параметров
  со сбросом группы, три темы (тёмная/кремовая/розовая) с мгновенным
  переключением, режимы FULL/LIVE/STILL, панель зума и undo/redo на холсте,
  правая колонка с импортом/экспортом и пресетами со свотчами.
  Скриншоты — `docs/screenshot-{dark,cream,pink,library,pipeline}.png`,
  генератор — `tools\screenshot_ui.py`.
- Формат экспорта из правой колонки подставляется в диалог (тест
  `test_export_dialog_preselects_format`).
- 29 эффектов (8 ядер диффузии + Riemersma), 13 палитр, 12 пресетов.
- 4K Game Boy: 1.95 с обработка / 2.82 с экспорт / 411 МБ peak.
- 4K CMYK: 15.61 с / 16.54 с / 788 МБ peak.
- GUI offscreen: открытие 1200×800, пресет VHS, превью 535 мс, screenshot
  `docs/screenshot-main.png`.
- Batch: 3 файла + вложенная папка, skip/overwrite, CSV, повреждённый файл,
  CLI `--dry-run`, GUI-диалог; 10 тестов.
- Портативная сборка: `dist\DitherStudio\DitherStudio.exe`, 298 МБ;
  `selftest` exit 0 (128×96), `uismoke` (1280×800), обычный запуск —
  заголовок «Dither Studio — без изображения».
- Полный 100%: для изображений до 24 Мп `1:1` запускает `render_full` в фоне,
  `RenderResult.full=True`; тест на 2400×1800, скриншот `docs/screenshot-100.png`.
  Для >24 Мп — превью.
- Riemersma: 720p 1-bit — 0.757 с; 1×1, 1×17, 17×1, 3×2 и alpha; 557 тестов.
- Web-версия: 29 эффектов, 12 пресетов; новый макет (рельс, аккордеон, три темы,
  FULL/LIVE/STILL, правая колонка, блок тона). Дизайн 2026: нейтральные
  поверхности, один акцент, радиусы 4–6 px, без капслока и цветных полос.
  Playwright smoke 28.11.2026:
  стартовый VHS+scanlines 1200×800, добавление эффекта → 3 шага, сравнение,
  включение тона меняет холст, экспорт PNG 141 457 байт, ошибок консоли нет;
  `node --test` (алгоритмы + тон) — 18/18; `visual_check` 390/1440 — PASS,
  вылет 0 px, tap-target ≥44 px.
- CSV/JSON бенчмарка: `benchmarks/results/benchmark_2026-11-27_192518.*`.
- CI: push/PR запускает Windows/pytest, Ubuntu/Node и Chromium browser smoke;
  прогон `46234253052` (коммит `394da3e`) — все три job **success**,
  Pages собран из `394da3e`.

## 4. Что дальше (по приоритету)

1. **Stage 10 — установщик.** Inno Setup/MSIX, деинсталлятор, ассоциация
   `.dstudio`, подпись кода (SmartScreen). Портативная one-folder сборка уже
   готова: `tools\build_exe.ps1`, проверки `selftest`/`uismoke`.
2. **Stage 12 — тайловый 100%.** Для изображений до 24 Мп уже есть полный
   фоновый рендер; нужен тайловый путь для большего размера, кэш и отмена при
   панорамировании.
3. **Stage 13 — 16-bit + ICC.** Отдельный путь сохранения; не ломать 8-битный.
4. **Stage 14 — новые алгоритмы.** Yliluoma, void-and-cluster (Riemersma уже
   готов). Только с тестами и записью в ALGORITHMS/PROJECT_STATUS; не
   переименовывать существующие.
5. **Stage 15 — локализация/доступность.**
6. **Stage 16 — плагины эффектов.**
7. **Stage 17 — web:** основные tap-target 44 px; Node- и Chromium-smoke в CI;
   добавить WebAssembly-ядра для 4K и визуальный regression screenshot.
   Сейчас 29 эффектов и 24 Мп.
8. **Параллельный batch** — опционально: сейчас очередь последовательная
   ради контроля RAM.

## 5. Правила, которые нельзя нарушать

- Оригиналы не изменять; экспорт/проект/пресет — без перезаписи без
  подтверждения.
- Экспорт всегда `render_full`, не превью.
- GUI не считает пиксели в главном потоке.
- Неизвестные параметры/эффекты — ошибка, отсутствующие — defaults.
- Все случайные эффекты детерминированы по `seed`.
- Не выдавать заглушки за реализацию: статус в `PROJECT_STATUS.md`.
- После изменения алгоритма — осознанно обновить golden и `CHANGELOG.md`.
- `.ps1` с кириллицей — UTF-8 BOM (сейчас setup.ps1 без кириллицы).
- Зависимости — только в `.venv`.

## 6. Где менять

| Задача | Файлы |
|---|---|
| Новый эффект | `ditherstudio/core/effects/<category>.py`, `effects/__init__.py` |
| Параметры/валидация | `core/params.py`, объявление `Param` в эффекте |
| Pipeline/проект | `core/pipeline.py`, `core/project.py` |
| Batch | `core/batch.py`, `gui/worker.py` (`BatchManager`), `gui/dialogs.py` (`BatchDialog`) |
| Web UI | `docs/app/index.html`, `docs/app/app.css`, `docs/app/app.js` |
| Виджеты студии | `gui/widgets.py` (рельс, segmented, stage bar, тумблер, свотчи) |
| Правая колонка | `gui/sidebar.py` |
| Тон (пост-обработка) | `core/tint.py`, `gui/sidebar.py`, `docs/app/tint.js` |
| Темы | `gui/theme.py` (токены + stylesheet), `tools/screenshot_ui.py` |
| Web-алгоритмы | `docs/app/algorithms.js`, `docs/app/worker.js`, `docs/app/blue-noise.js` |
| Web-тесты | `tests/web/algorithms.test.cjs`, `tools/serve_web.py`, `WEB.md` |
| Сборка `.exe` | `tools/build_exe.ps1`, `tools/launcher.py`, `tools/make_icon.py`, `PACKAGING.md` |
| Превью/потоки | `core/renderer.py`, `gui/worker.py`, `gui/main_window.py` |
| Интерфейс | `gui/*.py`, `gui/theme.py` |
| Тесты | `tests/`, фикстуры — `tests/fixtures`, golden — `tests/golden` |
| Документация | корень: README, ARCHITECTURE, ALGORITHMS, TESTING, PACKAGING, STATUS, DECISIONS |

## 7. Известные ограничения (не баги, зафиксированы)

8-битный экспорт, нет ICC при записи, 100% для >24 Мп — превью (до 24 Мп полный
рендер), нет установщика и подписи (портативная папка есть), наивная CMYK-модель,
blue-noise не void-and-cluster, ordered для цветных палитр не Yliluoma, только
русский UI, CI workflow есть (Playwright в CI пока нет), лимит 50 Мп, batch
последовательный; web — 29 эффектов, 24 Мп, нет TIFF/ICC/batch.

Подробности — `PROJECT_STATUS.md`, раздел Known Issues.
