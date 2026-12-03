# Handoff — состояние проекта на 29.11.2026

**03.12.2026: релиз 2.0.0 опубликован.** Тег `v2.0.0`, заметки —
`release/RELEASE_NOTES_2.0.0.md` и `docs/RELEASES/2.0.0.md`. Версия проекта
поднята в `ditherstudio/version.py`, `pyproject.toml`, `CHANGELOG.md`,
`docs/app/pro.js` (`VERSION`) и в JSON-LD сайта. Веб-версия объявлена готовой;
настольная сборка и установщик остаются 1.1.0 и в этом релизе не пересобирались
(`python tools\check_version.py` — OK, все три источника совпадают).

**03.12.2026: WEB PHASE 6 опубликована.** Коммиты: `3c11530` (приёмка,
визуальные правки, документация), `c8342ab` (находки CI на Linux), `642f767`
(стабильный замер производительности). CI `47120171227` на `642f767` — success
(desktop 640, Node 22, ruff, version, Chromium smoke + фазы 1–6). Pages задеплоен
(`47120169170`) и проверен сквозным сценарием на живом адресе — 7/7. Отчёт:
`docs/WEB_PHASE_6_REPORT.md`.

**03.12.2026: WEB PHASE 6 завершена (приёмка и выпуск).** Новый сквозной
сценарий `tools/web_phase6_check.py` проходит пользовательский путь целиком —
**83 проверки, 0 FAIL**: первый запуск, пустое состояние и образец, загрузка,
библиотека и эффекты, параметры, Pipeline, слои, маски, сравнение, пресеты,
`.dstudio`, палитры, SVG/PDF/PNG/печатные формы, пачка, мобильные листы и
экспорт, RU/EN (включая открытые диалоги), производительность и реальный деплой
GitHub Pages. Визуальный QA — 22 скриншота в `docs/qa/phase6/`; исправлены:
тост на телефоне (перекрывал масштаб, статус и открытый лист), след прошлого
pipeline в строке состояния после очистки, сжатый селект «Маски», перенос
действий в заголовках блоков, читаемая палитра пресета, дубль DPI в заметке
экспорта, двойное «или» в пачке. CI на Linux дополнительно поймал два дефекта:
полный рендер оставлял интерфейс занятым (кнопка «Экспорт» навсегда disabled) и
ложное переполнение на 1024 px из-за шрифтовых метрик — оба исправлены.
Регрессия: smoke PASS, phase1 9/9, phase2
20/20, phase3 21/21, phase4 71/71, phase5 123/123, mask/mask_edit/ui/cache PASS,
Node-тесты 64 pass. Производительность 900×600: превью 272 мс, кэш 20 мс,
правка 144 мс, полный рендер 284 мс. Подробности —
`docs/WEB_PHASE_6_REPORT.md`.

**03.12.2026: WEB PHASE 5 завершена.** Проверены и доведены адаптивность,
производительность, Web Worker, память, доступность и локализация. Найден и
исправлен потерянный раздел: лист «Проект» на телефоне лежал в `hidden`-слоте
и был нулевого размера; открытая шторка закрывала холст целиком — теперь холст
ужимается в полосу над листом. Очередь превью отменяет устаревшие задачи
(шесть быстрых правок — два кадра вместо шести), троттлинг заменил debounce,
кэш префиксов работает с глобальной маской (180–230 мс вместо 719–745) и стал
LRU с бюджетом 32 Мп, гистограмма не блокирует поток при свёрнутой панели,
полный кадр уходит в worker без копии, а пока очередь занята считается
временное превью 900 px с возвратом к 1600 px после паузы. Доступность: `inert`/dialog для шторок,
ловушка и возврат фокуса, имена диалогов, live-статус, `progressbar`,
`aria-valuetext`, тап-таргеты ≥ 24 px, контрастные границы полей 3:1. RU/EN:
~230 новых ключей и 15 шаблонов, в EN не осталось видимого русского текста.
Проверки: `tools/web_phase5_check.py` — **123/123**, smoke PASS, phase1 9/9,
phase2 20/20, phase3 21/21, phase4 71/71, mask/mask_edit/ui PASS, Node-тесты
pass. Попутно исправлена регрессия фазы 4: применённый пресет снова отмечается
активным (подпись pipeline без `label` и без значений слоя по умолчанию).
Подробности — `docs/WEB_PHASE_5_REPORT.md`, цифры — `docs/PERFORMANCE.md`.

**03.12.2026: WEB PHASE 4 завершена.** Пресеты переведены на единую модель
(`presets-model.js`) — исправлена поломка списка/галереи после первого своего
пресета; сохраняются слои, маски и маска холста, есть категории, избранное,
переименование, удаление и проверяемые паки. Проекты `.dstudio` получили имя,
настройки холста и DPI в манифесте, отчёт о повреждении отдельным диалогом,
починку с масками и открытие без повреждённого изображения (SHA-256). Пачка:
очередь с миниатюрами и удалением, выбор пресета, DPI/фон/префикс, повтор
ошибок, отмена с сохранением готового, кириллица, бюджет памяти. Экспорт:
матрица «формат × параметр» (`export-plan.js`), размер и пропорции, физический
размер, оценка по формату/качеству, SVG учитывает размер, печать с UCR/GCR и
TAC. Проверки: `tools/web_phase4_check.py` — 71/71, `node --test
tests/web/*.test.cjs` — 64 pass, smoke/phase1–3 без регрессий. Подробности и
ограничения — `docs/WEB_PHASE_4_REPORT.md`, изменения — `CHANGELOG.md`.

**30.11 (ночь): STAGE 1 — векторный экспорт SVG.** Новый модуль
`core/vector.py` (методы `region`/`pixel`/`shape`, дыры через `evenodd`,
упрощение Дугласа–Пекера, Chaikin, лимиты), `renderer.export_svg`,
CLI-команда `svg` (14 флагов, JSON-отчёт), 26 тестов `tests/test_svg_export.py`,
визуальная проверка `tools/svg_visual_check.py` в CI (0,00 % отличий от растра
для `region --simplify 0` и `pixel`), документация `docs/VECTOR_EXPORT.md`.
`pytest`: **687 passed**. Аудит: `docs/audit/*` (5 файлов), QA: `docs/qa/*`,
отчёт этапа: `docs/FINAL_REPORT.md`. GUI-диалога SVG пока нет (CLI+API),
4K — `--method pixel --min-region 8`. **Коммит локальный, в GitHub не выложено**
(по условию задания — только с разрешения). `dist\DitherStudio` устарел (29.11).

**30.11 (вечер, продолжение): паритет с desktop.** Маска холста теперь есть и
в Windows-версии: страница «Маска» в рельсе, `MaskEditor` (`gui/mask_editor.py`),
`MaskPagePanel` (`gui/mask_page.py`), композит в
`Pipeline.render(..., global_mask=...)` → превью, 1:1, экспорт и пакет.
Проект читает и пишет `global_mask` в том же формате, что web. Свои пресеты
сохраняют полные шаги (маски, непрозрачность, blend) и маску холста. Удаление
эффекта: «Удалить шаг» и «← Эффекты» в шапке «Параметров», Delete с тостом;
после удаления последнего эффекта открывается библиотека (в web — то же, плюс
бейдж «общая» и подсветка маски при наведении). Тесты: `tests/test_canvas_mask.py`
(9), `tests/test_gui.py` (+2), `tests/test_wave_mask.py` переведён на
`MaskEditor`; полный прогон — **661 passed**. Внимание: `dist\DitherStudio\`
(portable `.exe`) собран 29.11 и **не содержит** этих правок — нужен
`tools\build_exe.ps1`.

**30.11 (вечер): веб-версия — маска холста.** Добавлена отдельная страница
«Маска» (рельс + пятая вкладка на телефоне): одна общая маска на весь pipeline,
переключатель «Работать только с маской» (композит в `applyPipeline`,
`ctx.globalMask`), «Выделить область» для быстрого размещения, «Обвести» сразу
включает произвольную форму. Маска хранится в `.dstudio` (`global_mask`),
автосейве, JSON и undo/redo. На странице эффекта
появилось удаление шага (шапка «Параметров», крестик в карточке, Delete с
тостом «Вернуть»). Коммит `8ada8e3`, Pages задеплоен; проверка —
`tools/web_mask_check.py` (desktop + mobile), добавлена в CI. Desktop получил
те же функции следом — см. блок выше.

**Статус:** Windows-приложение и веб-версия собраны и проверены. CI 1.1 —
**640 pytest passed** за 117,96 с, 19 Node-тестов, Chromium smoke; локально
235 точечных; реальные бенчмарки, portable `.exe`, GitHub Pages. 29.11 добавлены проекты `.dstudio` v2 со
встроенным изображением, автосохранение/восстановление, 16-bit/ICC/DPI/EXIF
экспорт, слои pipeline и кэш превью. Интерфейс перестроен по референсу
Dither Boy (рельс страниц, аккордеон параметров, розовая тема, FULL/LIVE/STILL).
**29.11 (вечер): веб-версия догнала desktop** — 31 эффект, 20 пресетов,
слои/маски, `.dstudio`, batch, 16-bit/ICC, мобильные sheet-панели; изменения
ещё не закоммичены. Ниже — точное состояние и направления развития
**сверх текущего объёма** (проверка установщика на чистой машине и подпись, тайловый 100% для
>24 Мп, Yliluoma, 4K WebAssembly); они не блокируют текущую версию.

## 1. Где что лежит

- Рабочая папка: `E:\WORK\Studio`
- Git: ветка `main`, remote `origin` — `git@github.com:DmitryLeLeE/dither-studio.git`.
- GitHub: <https://github.com/DmitryLeLeE/dither-studio>
- Pages: <https://dmitrylelee.github.io/dither-studio/>
- Web app: <https://dmitrylelee.github.io/dither-studio/app/>
- Release 2.0.0 (веб-версия): <https://github.com/DmitryLeLeE/dither-studio/releases/tag/v2.0.0>
- Release 1.1.0 (настольная сборка): <https://github.com/DmitryLeLeE/dither-studio/releases/tag/v1.1.0>
- Рабочее дерево: чисто; релиз 2.0.0 закоммичен и помечен тегом в `main`.
- Виртуальное окружение: `.venv` (Python 3.11.9, NumPy 2.4.6, Numba 0.68.1,
  PySide6 6.12.0, Pillow 13.0.0, pytest 9.2.0, psutil 7.2.2).
- Системный Python не изменялся.

## 2. Команды

```powershell
cd E:\WORK\Studio

# тесты desktop
.\.venv\Scripts\python.exe -m pytest -q

# тесты web-версии (Node, без npm)
node --test tests\web\*.cjs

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

- CI 1.1 → **640 passed, 0 failed, 0 skipped** (117,96 с, Windows, Python 3.11).
- Интерфейс: рельс страниц (Параметры/Библиотека/Pipeline), аккордеон параметров
  со сбросом группы, розовая тема с проверенным контрастом, режимы FULL/LIVE/STILL,
  QSplitter, фокус-режим, панель зума и undo/redo.
  Скриншоты — `docs/screenshot-{pink,library,pipeline,export,100}.png`,
  генератор — `tools\screenshot_ui.py`.
- Экспорт: 16-bit PNG/TIFF, ICC sRGB, DPI, EXIF, resize; диалог показывает только
  применимые к формату опции. 9 тестов в `test_export.py`.
- Проекты `.dstudio` v2: ZIP с manifest + image + thumbnail + metadata, миграция
  v1, автосейв раз в 30 с, восстановление, недавние с миниатюрами.
- Pipeline v2: opacity и 6 режимов blend; кэш префикса (4,36× на правке хвоста).
- 31 эффект (8 ядер диффузии + Riemersma + плёнка + волна), 13 палитр, 20 пресетов.
- 1080p Game Boy: 1,16 с обработка / 1,93 с экспорт / 194,6 МБ peak.
- 4K Game Boy: 5,54 / 5,88 с / 793,5 МБ; 4K CMYK: 18,00 / 16,50 с / 1020,3 МБ.
- GUI offscreen: превью, розовая тема, экспорт-диалог, 100 % — скриншоты сняты.
- Batch: 3 файла + вложенная папка, skip/overwrite, CSV, повреждённый файл,
  CLI `--dry-run`, GUI-диалог; 10 тестов.
- Портативная сборка: `dist\DitherStudio\DitherStudio.exe`, 298 МБ; пересобрана
  29.11.2026, `selftest` и `uismoke` прошли. ZIP/SHA — `build_release.ps1`.
- Полный 100%: до 24 Мп `1:1` запускает `render_full` в фоне, скриншот
  `docs/screenshot-100.png`; для >24 Мп — превью.
- Riemersma: 720p 1-bit — 0.757 с; 1×1, 1×17, 17×1, 3×2 и alpha.
- Web-версия: **31 эффект, 20 пресетов, слои/маски, `.dstudio`, batch,
  16-bit/ICC/DPI**, мобильные sheet-панели и таббар. Playwright: все 31 эффект
  рендерятся, desktop-проект открывается в web и наоборот, PNG16/TIFF/BMP/JPEG/
  WebP проверены Pillow, автосейв/избранное/свои пресеты переживают перезагрузку;
  `node --test tests\web\*.cjs` — algorithms 19, layers 18, codec 20, project 9,
  parity pass, tint 6; browser smoke OK; `visual_check` 390/1440 RU/EN — PASS.
- CSV/JSON: `benchmarks/results/benchmark_2026-11-29_122807.*` и
  `preview_cache_2026-11-29_122817.*`.
- CI: version + Windows/pytest + Ubuntu/Node 19 + Chromium smoke; прогон
  `46250004882` на коммите `d6b19af` — success (614 тестов), Pages задеплоен.
- Установщик: Inno Setup 6 установлен, `DitherStudio-1.1.0-setup.exe` собран; установка не проверена — среда блокирует запуск setup.

## 4. Что дальше (по приоритету)

1. **Установщик.** `Inno Setup 6.7.3` установлен, setup собран и опубликован;
   проверить установку/удаление и ассоциацию `.dstudio` на чистой машине.
   Подпись — только при наличии сертификата.
2. **Собрать ZIP и установщик** из текущего `dist`, затем проверить на чистой
   машине; `selftest`/`uismoke` уже прошли.
3. **Тайловый 100%** для изображений >24 Мп: кэш тайлов, отмена при
   панорамировании.
4. **Маски шагов pipeline** — реализованы (`core/mask.py`, `StepMask`); остаются полигональные/кистевые маски.
5. **Новые алгоритмы:** Yliluoma, void-and-cluster (Riemersma уже готов).
   Только с тестами и записью в ALGORITHMS/PROJECT_STATUS.
6. **Локализация/доступность.** Английский UI desktop готов; web и лендинг остаются на русском.
7. **Web:** 16-bit/ICC и слои шага при наличии запроса; WebAssembly-ядра для 4K.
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

16-bit PNG/TIFF, ICC/DPI/EXIF, слои и маски шага есть в обеих версиях;
остаются: нет собранного проверенного установщика и подписи, 100% для >24 Мп —
превью (до 24 Мп полный рендер), маски только прямоугольник/эллипс (без
полигонов/кисти), наивная CMYK-модель, blue-noise не void-and-cluster, ordered
для цветных палитр не Yliluoma, web-движок 8-битный (16-bit PNG/TIFF — контейнер),
импорт TIFF/BMP/PNG16 теряет глубину, EXIF только Orientation=1, batch в web
последовательный и 8-битный. CI включает Windows pytest, Node и Chromium browser
smoke. Релиз 1.1.0 запушен, CI 1.1 — 640 passed; текущая ветка — `main`.

Подробности — `PROJECT_STATUS.md`, раздел Known Issues.



