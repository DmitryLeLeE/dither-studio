# PROJECT STATUS — Dither Studio (Web 2.6.0, Windows 1.1.0)

Обновлено: 05.12.2026. Это честный срез: **Implemented** подтверждён тестом или
реальным запуском, **Partially** — работает с названным ограничением,
**Planned/DEFERRED** — отсутствует, а не замаскирован кнопкой. Веб и Windows
релизятся независимо: 2.6.0 — версия веб-приложения, у настольной сборки свой
цикл (опубликованные файлы 1.1.0, пакет `ditherstudio` 2.0.0).

**Вердикт по Web 2.6.0: READY WITH LIMITATIONS.** Функции работают на реальных
алгоритмах и существующем реестре, старые сценарии не сломаны, тесты и
браузерный гейт зелёные, документация синхронна коду. Ограничения названы в
разделах «Известные проблемы» и `WEB.md` → «Ограничения 2.6.0» и не мешают
основным сценариям; полного 16-битного pipeline, ICC-управления и GIF/APNG
по-прежнему нет.

## Сводка

| Показатель | Значение |
|---|---|
| Версия Web | **2.6.0** (`docs/app/pro.js`); **Released**, тег [`web-v2.6.0`](https://github.com/DmitryLeLeE/dither-studio/releases/tag/web-v2.6.0), [Web App](https://dmitrylelee.github.io/dither-studio/app/), [Product Page](https://dmitrylelee.github.io/dither-studio/launch/) |
| Версия Desktop | **1.1.0** — опубликованные ZIP/установщик; пакет `ditherstudio` — **2.0.0** |
| Эффектов | 32 (desktop), **63 (web)** в 9 категориях |
| Встроенных палитр | 13 (desktop), **28 (web)** + адаптивная + своя |
| Встроенных пресетов | 20 (desktop), **99 (web)** |
| Автотестов Python | **729 passed** локально 05.12.2026 (Windows 10, Python 3.11.9, полный прогон); в CI 1.1 было 640 passed на своём коммите |
| Время полного pytest | 661,78 с — локальный прогон 05.12.2026; 559,53 с — прогон 03.12.2026; 117,96 с — CI 1.1 |
| Node-тесты веб-версии | **75 наборов**, `node --test tests/web/*.cjs` → **75 pass, 0 fail** (05.12.2026) |
| Бенчмарк 1080p Game Boy | 1,16 с обработка · 1,04 с preview · 1,93 с экспорт · 194,6 МБ peak |
| Бенчмарк 1080p CMYK | 5,69 / 3,81 / 6,68 с · 252,9 МБ |
| Бенчмарк 4K Game Boy | 5,54 / 1,38 / 5,88 с · 793,5 МБ |
| Бенчмарк 4K CMYK | 18,00 / 3,74 / 16,50 с · 1020,3 МБ |
| Кэш превью | повторный preview 0,016 с вместо 0,46 с; правка хвоста 4,36× |
| GUI | PySide6, QSplitter, розовая тема, LIVE/STILL/FULL, фокус-режим, undo/redo |
| Портативная сборка | `dist\DitherStudio\DitherStudio.exe`, one-folder, ~298 МБ на диске |
| Установщик | **PARTIAL**: `.exe` собран, установка не проверена (среда блокирует setup) |
| Веб-версия | 63 эффектов, 99 пресетов, 28 палитр, группы слоёв (вложенность до 4), 12 режимов смешивания, корректирующие слои, продвинутые и булевы маски, Motion Engine (17 motion-шаблонов, многослойная анимация), Audio & Video Studio (WebM VP9 + Opus экспорт, waveform, trim/offset/fade), инструменты кадра (обрезка, поворот, размер, перспектива), `.dstudio`, batch, 16-bit-контейнер и фиксированный ICC sRGB, DPI, RU/EN, мобильные sheet-панели, Web Worker; с 2.6 — семь модулей студии (стартовый экран, Look Lab, Palette Lab, Brush Mask Studio, Command Palette, снимки Pipeline, Showcase) |
| Приёмка веб-версии 2.6.0 | `tools/archive/web_2_6_gate.py` — **51 PASS, 0 FAIL**; скриншоты `docs/qa/release_2_6/`, отчёт `docs/qa/release_2_6/gate-report.json` |
| Приёмка веб-версии 2.5.0 (история) | `tools/archive/web_2_5_gate.py` — **105/105** (0 провалов), включая живой GitHub Pages |
| Приёмка веб-версии (фаза 6, история) | `tools/web_phase6_check.py` — **83/83** на 2.0.0 |
| Скорость веб-версии | 900×600, 3 шага: превью 272 мс, повтор из кэша 20 мс, правка 144 мс, полный рендер 284 мс |
| GPU | не требуется и не используется |

## Ключевые функции

| Feature | Status | Implementation | Проверка | Ограничение |
|---|---|---|---|---|
| Загрузка PNG/JPEG/TIFF/WebP/BMP, alpha, grayscale, 16-bit, ICC, EXIF | Implemented | `core/image.py` | `test_image_io.py` | Вход 16-bit читается; обработка идёт в float32 |
| Экспорт 8-bit PNG/JPEG/TIFF/WebP/BMP, атомарная запись | Implemented | `core/image.py` | `test_image_io.py`, `test_renderer.py` | — |
| 16-bit PNG (RGB/RGBA) и TIFF (RGB) | Implemented | `core/formats.py`, `core/image.py` | `test_export.py` (разбор чанков/тегов) | TIFF без сжатия и без альфы; Photoshop не проверялся |
| ICC sRGB, DPI, EXIF, resize при экспорте | Implemented | `core/image.py`, `gui/dialogs.py` | `test_export.py`, `test_gui.py` | Копируется EXIF, но не чужой ICC: пиксели уже в sRGB |
| Диалог экспорта по формату | Implemented | `gui/dialogs.py` | `test_export.py`, скриншот | — |
| **Векторный экспорт SVG** (region/pixel/shape) | Implemented (desktop + web) | `core/vector.py`, `core/renderer.py::export_svg`, `cli.py` (`svg`), `gui/dialogs.py` + `gui/worker.py` (`SvgManager`), `docs/app/vector.js` (web) | `tests/test_svg_export.py` (26), `tests/test_gui.py` (диалог и экспорт), `tools/svg_visual_check.py` (0,00 % отличий в Chromium), `tests/web/vector.test.cjs` (11) | 4K — только `pixel` с `min_region 8`; в вебе лимит элементов 250 000 против 400 000; прогноза размера файла до экспорта нет |
| Проект `.dstudio` v2 (ZIP: manifest + image + thumbnail) | Implemented | `core/project.py` | `test_project.py` | Лимит 200 МБ на исходник |
| Миграция старых JSON-проектов | Implemented | `core/project.py` | `test_project.py` | Ссылка на файл сохраняется как fallback |
| Автосохранение и восстановление | Implemented | `core/autosave.py`, `gui/main_window.py` | `test_autosave.py`, `test_gui.py` | Снимок раз в 30 с; отключается `DITHERSTUDIO_NO_RECOVERY=1` |
| Недавние проекты с миниатюрами | Implemented | `gui/recent.py` | `test_gui.py` | — |
| Pipeline: порядок, enable, duplicate, move | Implemented | `core/pipeline.py` | `test_pipeline.py` | — |
| Непрозрачность, blend и маска шага | Implemented | `core/pipeline.py`, `core/mask.py`, `gui/params_panel.py` | `test_layers.py`, `test_wave_mask.py` | — |
| Общая маска холста | Implemented | `core/pipeline.py` (`composite_global_mask`), `gui/mask_editor.py`, `gui/mask_page.py`, `docs/app/app.js` (`state.global`) | `tests/test_canvas_mask.py`, `tests/test_gui.py`, `tests/web/layers.test.cjs`, `tools/web_mask_check.py` | Обе версии; ключ `global_mask` в `.dstudio` |
| Кэш префикса рендера | Implemented | `core/pipeline.py` | `test_layers.py`, `benchmarks/preview_cache.py` | Только preview; 3 записи / 12 Мп |
| JSON pipeline v2 + чтение v1 | Implemented | `core/pipeline.py` | `test_pipeline.py`, `test_layers.py` | — |
| 32 эффекта (дизеринг, растры, retro, glitch, искажение, цвет) | Implemented | `core/effects/*` | 171 тест эффектов, golden | Web-версия — 63 (32 общих, 31 только в вебе), паритет параметров |
| Встроенные палитры + custom/adaptive | Implemented | `core/palettes.py` | `test_color.py` | Adaptive детерминирован по seed |
| 20 пресетов + пользовательские | Implemented | `core/presets.py` | `test_presets.py`, golden | Нет синхронизации между машинами |
| Библиотека: поиск, избранное, недавние | Implemented | `gui/library.py` | `test_gui.py` | — |
| Effect Explorer: миниатюры 32 эффектов, живое превью | Implemented (desktop) | `core/previews.py`, `gui/thumbs.py`, `gui/library.py` | `test_previews.py` (12), `test_gui.py` | Превью — для одного эффекта с дефолтами; в вебе своя библиотека миниатюр (docs/app/thumbs.js) |
| Живое превью эффекта в веб-библиотеке | Implemented (web) | `docs/app/thumbs.js` (`renderOn`), `docs/app/app.js`, `docs/app/app.css` | `tests/web/thumbs.test.cjs` (+2), браузерная проверка | Превью на уменьшенной копии (220 px) с параметрами по умолчанию; на тач-устройствах hover не работает |
| Несколько масок (web) | Implemented (web) | `docs/app/masklib.js`, `docs/app/app.js` (`renderMaskLibrary`, `assignMaskToStep`, `syncMasksFromStep`) | `tests/web/masklib.test.cjs` (31), браузерная проверка (2 маски, назначение, распространение правки, удаление) | Имена, формы и привязки масок сохраняются в `.dstudio` (`masks`, `mask_bindings`); старые проекты поднимаются миграцией из `step.mask` |
| Инспектор справа и верхняя панель (web) | Implemented (web) | `docs/app/app.js` (`syncInspector`, `syncPanel`), `docs/app/app.css` | `tools/web_ui_check.py` (в CI) | Только от 1360 px; «Тон» в левой колонке, остальное в меню «⋯» |
| Галерея пресетов на своём кадре (web) | Implemented (web) | `docs/app/preset-gallery.js`, `docs/app/app.js` | `tests/web/preset-gallery.test.cjs` (14), браузерная проверка (53 плитки) | Миниатюры считаются в главном потоке; постоянного инспектора справа пока нет |
| Параметры в списке слоёв (web) | Implemented (web) | `docs/app/app.js` (`buildInlineParams`) | браузерная проверка (раскрытие, маска, слайдер) | Точная настройка формы маски остаётся на странице «Параметры» |
| Гистограмма и «Уровни» (web) | Implemented (web) | `docs/app/histogram.js`, `docs/app/app.js` | `tests/web/histogram.test.cjs` (17), браузерная проверка | Нет кривых (только уровни); гистограмма считается по превью результата, а не по полному кадру |
| Сквозной QA-прогон интерфейса (web) | Implemented (web) | `tools/archive/web_qa_sweep.py` | `docs/qa/QA_SCREENS.md`, `docs/qa/qa-screens.json`, скриншоты | Проверяются 4 экрана и 3 диалога; спарклайны/фокус-режим и справка в прогон пока не входят |
| Справочник эффектов из кода (web) | Implemented (web) | `docs/EFFECTS.md`, `tools/gen_effects_doc.cjs` | `tests/web/effects-doc.test.cjs` (8) | Пока только веб-реестр; примеры-картинки к эффектам не приложены |
| Экспорт PDF (web) | Implemented (web) | `docs/app/pdf.js`, `docs/app/pro.js` | `tests/web/pdf.test.cjs` (11), браузерная проверка (MediaBox 192×144 pt, поток 360 000 байт) | Одна страница без PDF/X, профиля и меток обрезки; 8 бит RGB/серый; без векторной графики |
| Разделение на каналы CMYK/RGB (web) | Implemented (web) | `docs/app/separations.js`, `docs/app/pro.js` | `tests/web/separations.test.cjs` (13), браузерная проверка (ZIP, 4 PNG + отчёт) | Без ICC-профиля и без цветопробы; формы всегда 8 бит PNG; desktop этой функции пока не имеет |
| Починка повреждённых проектов (web) | Implemented (web) | `docs/app/project-repair.js`, `docs/app/pro.js` | `tests/web/project-repair.test.cjs` (17), браузерная проверка | Чинится только JSON; zip-архивы `.dstudio` не восстанавливаются |
| Кэш префиксов pipeline (web) | Implemented (web) | `docs/app/cache.js`, `docs/app/worker.js`, `docs/app/app.js` | `tests/web/cache.test.cjs` (10), `tools/archive/web_cache_check.py` | Кэш в памяти вкладки; полный рендер и экспорт кэш не используют |
| Паки пресетов: экспорт/импорт .json (web) | Implemented (web) | `docs/app/packs.js`, `docs/app/pro.js` | `tests/web/packs.test.cjs` (9), браузерная проверка | Только свои пресеты (53 встроенных не выгружаются); категорий и тегов у пресетов пока нет |
| Экспорт палитры в .gpl (web) | Implemented (web) | `docs/app/palettes.js` (`toGpl`), `docs/app/app.js` | `tests/web/palettes.test.cjs` (+1), браузерная проверка | ASE не поддерживается; имя файла берётся из названия палитры |
| Сравнение: разница и мигание (web) | Implemented (web) | `docs/app/compare.js`, `docs/app/app.js` | `tests/web/compare.test.cjs` (8), браузерная проверка | Усиление разницы фиксировано ×3 (в интерфейсе не регулируется); мигание — 600 мс |
| Свои палитры по именам (web) | Implemented (web) | `docs/app/palettes.js` (`upsertPalette`, `matchPalette`), `docs/app/app.js` | `tests/web/palettes.test.cjs` (+2), браузерная проверка (сохранение, выбор, удаление, перезагрузка) | Экспорта своих палитр в файл (GPL) пока нет; список хранится в localStorage |
| Палитры: извлечение из изображения и импорт GPL (web) | Implemented (web) | `docs/app/palettes.js`, `docs/app/app.js` | `tests/web/palettes.test.cjs` (11), браузерная проверка | ASE и сохранение своих палитр в список пока не сделаны; извлекается фиксировано 8 цветов |
| Миниатюры эффектов в веб-библиотеке | Implemented (web) | `docs/app/thumbs.js`, `docs/app/app.js`, `docs/app/app.css` | `tests/web/thumbs.test.cjs` (7), браузерная проверка (49/49) | Кэш только в памяти страницы; IndexedDB не подключён |
| Эффект «Печать символами» (`pattern.chars`), категория «Узор» | Implemented (web) | `docs/app/algorithms.js`, `docs/app/app.js` | `tests/web/chars.test.cjs` (10), браузерная проверка | Только веб; ячейка задаётся в пикселях, глифы 5×7 читаются при 100 % масштабе |
| Эффект «Штриховка» (`pattern.crosshatch`) и категория «Узор» | Implemented (web) | `docs/app/algorithms.js`, `docs/app/app.js`, `docs/app/app.css` | `tests/web/pattern.test.cjs` (11), `parity.test.cjs`, браузерная проверка | Только веб: в Windows-сборке эффекта нет (метка «веб», предупреждение при сохранении проекта) |
| Темы и контраст | Implemented | `gui/theme.py` | `test_theme.py` (все пары) | Контраст считается для токенов, не для произвольных inline-цветов |
| StageBar / QSplitter / фокус-режим | Implemented | `gui/widgets.py`, `gui/main_window.py` | `test_gui.py`, скриншоты | — |
| 100 % просмотр | Partially | `gui/preview.py`, `core/renderer.py` | GUI test | До 24 Мп полный рендер; больше — увеличенное превью, тайлов нет |
| Полный экспорт из GUI | Implemented | `gui/main_window.py`, `core/renderer.py` | `test_gui.py`, `test_export.py` | — |
| Undo/redo | Implemented | `gui/main_window.py` | `test_gui.py` | Коалесинг параметров 0,8 с |
| Batch: папка, шаблон, CSV, отмена | Implemented | `core/batch.py`, `gui/dialogs.py`, `cli.py` | `test_batch.py` | Последовательно, без параллелизма |
| CLI `render/batch/presets/effects/selftest/uismoke/gui` | Implemented | `cli.py` | `test_cli.py` | Русский вывод зависит от кодовой страницы |
| Портативная сборка PyInstaller | Implemented | `tools/build_exe.ps1` | `selftest`, `uismoke` на текущей сборке | `dist` пересобран 29.11.2026 |
| ZIP + SHA256 | Implemented | `tools/build_release.ps1`, `release.yml` | ZIP 1.1.0, SHA256 | Опубликован в Release v1.1.0 |
| Установщик Inno Setup + `.dstudio` | PARTIAL | `installer/ditherstudio.iss`, `tools/build_installer.ps1` | `DitherStudio-1.1.0-setup.exe` собран | Установка не проверена: среда блокирует запуск setup |
| Подпись кода | Planned | `tools/sign.ps1` | — | Нет сертификата; SmartScreen не «исправлен» |
| Веб-версия | Implemented | `docs/app/*` | Node-тесты, browser smoke, `visual_check` 390/1440, Pillow | Движок 8-битный; 16-bit PNG/TIFF — контейнер; импорт TIFF/BMP/16-bit теряет глубину; полный рендер до 24 Мп |
| Приёмка веб-версии (фаза 6) | Implemented (web) | `tools/web_phase6_check.py`, `docs/archive/phases/WEB_PHASE_6_REPORT.md` | 83 проверки в Chromium: весь пользовательский путь, диалоги, мобильные листы, RU/EN, производительность и живые GitHub Pages | Эталонных скриншотов в CI нет; дикторы вручную не прогонялись |
| Пресеты: единая модель, категории, избранное, паки (web) | Implemented (web) | `docs/app/presets-model.js`, `docs/app/packs.js`, `docs/app/app.js` | `tests/web/presets-model.test.cjs` (12), `packs.test.cjs` (11), `tools/web_phase4_check.py` | Только в браузере: localStorage и `.json`-паки, синхронизации между машинами нет |
| Экспорт: матрица «формат × параметр», оценка, физический размер (web) | Implemented (web) | `docs/app/export-plan.js`, `docs/app/pro.js` | `tests/web/export-plan.test.cjs` (11), `tools/web_phase4_check.py` | Без PDF/X и профилей печати; оценка размера приблизительная |
| Пачка: очередь, отчёт, повтор ошибок, отмена (web) | Implemented (web) | `docs/app/batch-model.js`, `docs/app/pro.js` | `tests/web/batch-model.test.cjs` (11), `tools/web_phase4_check.py` | Последовательно, 8 бит, один формат на пачку, до 200 файлов |
| Look Lab: девять вариантов кадра (web 2.6) | Implemented (web) | `docs/app/look-lab.js`, `docs/app/studio26.js` | `tests/web/look-lab.test.cjs` (13 проверок), `tools/archive/web_2_6_gate.py` | Считает в главном потоке порциями, без Worker; замеров 4K нет; 12 рецептов на существующих эффектах |
| Smart Palette Lab (web 2.6) | Implemented (web) | `docs/app/palette-lab.js` | `tests/web/palette-lab.test.cjs` (28), `tools/archive/web_2_6_gate.py` | Превью и шаг считают ближайший цвет в Oklab (без дизеринга совпадают пиксель в пиксель), узор дизеринга в превью мельче; ASE/ACO не поддерживаются |
| Brush Mask Studio (web 2.6) | Implemented (web) | `docs/app/mask-brush.js`, `docs/app/algorithms.js` (`maskAlphaField`) | `tests/web/mask-brush.test.cjs` (18), `tools/archive/web_2_6_gate.py` | Нет luminance/color-range selection; кисть не правит маску-группу |
| Command Palette (web 2.6) | Implemented (web) | `docs/app/cmd-palette.js` | `tests/web/cmd-palette.test.cjs` (20), `tools/archive/web_2_6_gate.py` | Команды неподключённых модулей не создаются; подписи команд переведены (EN) |
| Стартовый экран и онбординг (web 2.6) | Implemented (web) | `docs/app/start-screen.js` | `tests/web/start-screen.test.cjs` (15), `tools/archive/web_2_6_gate.py` | Показывается только когда документа нет; демо-кадр не делает документ изменённым |
| Снимки Pipeline (web 2.6) | Implemented (web) | `docs/app/snapshots.js` | `tests/web/snapshots.test.cjs` (18), `tools/archive/web_2_6_gate.py` | Application Preference в `localStorage`, в `.dstudio` не входят, лимит 20 |
| Showcase: карточка работы (web 2.6) | Implemented (web) | `docs/app/showcase.js` | `tests/web/showcase.test.cjs` (16), `tools/archive/web_2_6_gate.py` | Собирается только из текущих данных; подпись Dither Studio выключена по умолчанию |
| Адаптивность, производительность, доступность (фаза 5) | Implemented (web) | `docs/app/app.css`, `docs/app/design.css`, `docs/app/app.js`, `docs/app/pro.js`, `docs/app/cache.js`, `docs/app/worker.js` | `tools/web_phase5_check.py` (123/123), 8 разрешений 375–1920 px | Отмена рендера только до старта шага; свайп шторок не сделан |
| Лендинг и галерея | Implemented | `docs/index.html`, `docs/site.js`, `docs/i18n.js`, `docs/gallery/` | `visual_check` PASS 390/1440; Playwright EN-аудит | 12 карточек, исходник синтетический |
| Английская локализация | Implemented | `gui/i18n.py`, `docs/i18n.js`, `docs/landing-i18n.js` | `test_i18n.py`, Playwright EN | web/лендинг: переключатель EN/RU; desktop требует перезапуска |
| CI | Implemented | `.github/workflows/ci.yml`, `release.yml` | прогон `46250004882` — success | Pages задеплоен, Release собран вручную |
| GPU / сеть / телеметрия | Not used | — | — | Сознательно вне области |

## Что проверено в этот раз

### Веб-версия 2.7 (этапы A, B1, B2/B2.1 и C1, в разработке)

1. **Продуктовая презентация (Этап A)**: `docs/launch/index.html`, `docs/launch/ru/index.html` и `marketing/launch/website/build_site.py` синхронизированы с реестрами (`tools/docs_facts.cjs --json`, **63 эффектов**, **99 пресетов**, **28 палитр**); добавлены 6 направлений, таблица сравнения, ограничения и 5 реальных карточек C1; восстановлены 3 скриншота в `docs/qa/release_2_6/`.
2. **Timeline / B1 + B2 + B2.1**: интеграция с `.dstudio` и автосейвом, многодорожечный интерфейс, 5 режимов интерполяции, `evaluateStateAtFrame`, `requestAnimationFrame`-воспроизведение, потоковое декодирование без хранения всех кадров в RAM, режимы `Preview`/`High Quality`/`Original Resolution`, рендер в `worker.js` с отменой и fallback, потоковый экспорт с прогрессом и отменой (без звука).
3. **Creative Studio / C1 + C1.1**: добавлены 5 новых алгоритмов (`glitch.sync_tear`, `glitch.rgb_split`, `glitch.bit_corrupt`, `halftone.concentric`, `halftone.multilayer`), 12 новых заготовок (всего **99 пресетов**: 6 Glitch + 6 Halftone/Печать), переводы EN/RU и тесты `tests/web/c1-effects.test.cjs` (**5/5 PASS**). После оптимизации C1.1 на 1080p (Node `vm` 5 запусков): `sync_tear` — `40,3 мс` (`MAE = 0`), `concentric` — `1 105,1 мс` (`MAE ≤ 0,038`), `multilayer` — `2 150,0 мс` в Node `vm` и `164,1 мс` в Web Worker (Microsoft Edge).
4. **Printmaking Studio / C2 + C2.1**: добавлены общие функции материала/красок (`buildPaperField`, `mixSpotInk`), 4 новых алгоритма (`print.screen_print`, `print.etching`, `print.linocut`, `print.letterpress`, всего 63 эффектов до C3), 14 печатных заготовок, 4 карточки на лендинге и тесты `tests/web/c2-printmaking.test.cjs` (**7/7 PASS**). В C2.1 оптимизирован `buildPaperField()` и горячие циклы всех четырёх новых алгоритмов (`MAE = 0`): время Web Worker на 1080p в Edge/Chrome снижено с `433–479 мс` до `169–246 мс` (cold) и `85–162 мс` (warm), на 4K warm — до `347–618 мс`.
5. **Illustration Studio / C3 + C3.1**: добавлена категория «Иллюстрация», общая система `computeStrokeField()` и 5 алгоритмов (`illustration.pen_ink`, `illustration.crosshatching`, `illustration.graphite`, `illustration.charcoal`, `illustration.lithography` — всего **63 эффекта** в 9 категориях), **20 новых пресетов** (всего **99 пресетов**), EN-локализация и 5 Showcase-примеров «До / После». В C3.1 `lumaSignature()` переведена на полный хеш пикселей, добавлена очистка алгоритмических кэшей при закрытии Video Studio, подтверждён 1080p VP9 WebM экспорт всех пяти эффектов C3 и 3-шаговой комбинации через `ffprobe`/`ffmpeg` с анимацией Timeline, 4K режимы и 5 циклов очистки в Edge и Chrome. Тесты `tests/web/c3-illustration.test.cjs` (**8/8 PASS**).
6. **Motion Design Studio / C4 + C4.1 + C4.2**: добавлен `docs/app/motion.js` (`DSA_MOTION`) с 8 процедурными типами движения, 5 режимами смешивания с keyframes (включая приоритетный `override` и многослойность до 32 слоёв на одном параметре), огибающими (включая `ADSR`), кривыми `cubic_bezier`/`spring`, 5 режимами циклов, BPM-сеткой и 17 Motion Presets; интегрирован с иерархическим многослойным Timeline UI (добавление, дублирование, перестановка, сброс, удаление слоёв, два режима Motion Presets), единым evaluator (`0,009–0,095 мс/кадр` до 50 слоёв/дорожек) и `.dstudio` (`project.js`). Проверены `1920×1080` (24 FPS) и `3840×2160` WebM-экспорты (включая 3 слоя + `keyframes`) и адаптивность `1440×900`..`390×844` в Edge и Chrome; тесты `tests/web/motion.test.cjs` (**16/16 PASS**).
7. **Тесты**: `motion.test.cjs` (**16/16**), `c3-illustration.test.cjs` (**8/8**), `c2-printmaking.test.cjs` (**7/7**), `c1-effects.test.cjs` (**5/5**), `timeline.test.cjs` (**11/11**), `docs-facts.test.cjs` (**15/15**), `effect-counter.test.cjs` (**8/8**), `parity.test.cjs` (**PASS**), `effects-doc.test.cjs` (**8/8**), `release-links.test.cjs` (**10/10**). Известная проблема среды: `tests/web/project.test.cjs:483` (`desktop Project.load`) падает в `.venv\Scripts\python.exe` с `ImportError: DLL load failed while importing _imaging`.

### Веб-версия 2.6.0 (05.12.2026)

1. `tools/archive/web_2_6_gate.py` → **51 проверка, 0 провалов**: стартовый экран и шесть
   демо-проектов, лончер «Студия» (7 карточек), Look Lab (девять вариантов, их
   различие, Lock при Regenerate, обновление одной карточки, Apply to Pipeline и
   Undo, Contact Sheet), Smart Palette Lab (извлечение цветов и применение),
   Brush Mask Studio (штрихи, привязка к шагу, Undo, градиент), `Ctrl+K` и
   выполнение команды, галерея пресетов (53 плитки), снимки (создание и
   восстановление), Showcase (PNG), отсутствие ошибок консоли и упавших запросов,
   мобильные 390×844. Отчёт — `docs/qa/release_2_6/gate-report.json`.
2. `node --test tests/web/*.cjs` → **75 файлов, 75 pass, 0 fail** (было 68);
   новые наборы: look-lab 13, mask-brush 18, palette-lab 27, cmd-palette 20,
   start-screen 15, snapshots 18, showcase 16 проверок.
3. `pytest tests` → **729 passed** (0 fail); `check_version.py`,
   `check_doc_counts.py`, `docs_facts.cjs --check`, `gen_effects_doc.cjs --check` —
   без расхождений.
4. Визуальный QA: в `docs/qa/release_2_6/` 13 файлов — основной набор из 11
   скриншотов просмотрен глазами (ещё два добавлены позже: пустая палитра и
   загрузка Look Lab); по итогам исправлены закрытие Look Lab при Apply (иначе
   блокировался `Ctrl+Z`), сжатые чипы профилей, шапка на телефоне и маска поверх
   стартового экрана. Вылет на 390×844 — 0 px.
5. Совместимость: схема `.dstudio` не менялась, маски 2.5 читаются как раньше,
   новые поля штриха (`opacity`, `flow`) необязательны; round-trip проверен
   `project.test.cjs`, `project-repair.test.cjs`, `masklib.test.cjs`.

### Веб-версия 2.5.0 (04–05.12.2026, история)

1. `tools/archive/web_2_5_gate.py` → **105 проверок, 0 провалов**: 14 новых эффектов в
   рабочем процессе, инструменты кадра (обрезка, поворот, отражение, размер,
   перспектива), сохранение трансформации в `.dstudio`, кривые и карта градиента,
   сравнение превью и полного рендера, Timeline/WebM, изоляция двух проектов,
   все форматы экспорта, горячие клавиши, адаптивность, живой GitHub Pages.
   Отчёт — `docs/project/RELEASE_2_5_FINAL_GATE_REPORT.md`.
2. `node --test "tests/web/*.test.cjs"` → **68/68 pass**;
   `pytest tests` → **729 passed** (661,78 с); `docs_facts --check`,
   `gen_effects_doc --check`, `check_doc_counts.py` — без расхождений.
3. Счётчик библиотеки 2.5.1: значение берётся из реестра (`A.effectIds`,
   `allPresets()`), поиск и фильтр показывают «N из M», fallback в разметке
   нейтральный. Проверки: `tests/web/effect-counter.test.cjs` и `web_smoke.py`.
4. Визуальный QA 2.5.0: скриншоты `docs/qa/release_2_5_final/`, отчёты —
   `docs/project/RELEASE_2_5_FINAL_REPORT.md` и `RELEASE_2_5_FINAL_GATE_REPORT.md`.

### Веб-версия, фазы 4–6 (03.12.2026, история)

1. `tools/web_phase6_check.py` → **83 ok, 0 FAIL, 0 skip**: 19 сценариев задания
   одним путём (первый запуск, загрузка, библиотека, эффекты, параметры,
   Pipeline, слои, маски, сравнение, пресеты, проекты, пачка, палитры, SVG, PDF,
   растр, печатные формы, мобильный, RU/EN), диалоги экспорта/проекта/справки/
   «Ещё», мобильные листы, 1024×768 и реальный деплой GitHub Pages.
   Скриншоты — `docs/qa/phase6/`, отчёт — `docs/archive/phases/WEB_PHASE_6_REPORT.md`.
2. Регрессия: smoke PASS, phase1 9/9, phase2 20/20, phase3 21/21,
   phase4 71/71, phase5 123/123, mask/mask_edit/ui PASS, cache PASS,
   `node --test tests/web/*.cjs` — 64 pass, `docs_facts --check` и
   `check_doc_counts.py` — без расхождений.
3. Производительность (900×600, 3 шага): превью 272 мс, повтор из кэша 20 мс,
   правка параметра 144 мс, полный рендер 284 мс, heap 46 МБ.
4. Визуальный QA: 22 скриншота; исправлены тост на телефоне (перекрывал масштаб,
   статус и открытый лист), след прошлого pipeline в строке состояния,
   сжатый селект «Маски», перенос действий в заголовках блоков, читаемая палитра
   пресета в «Ещё», дубль DPI в заметке экспорта и двойное «или» в пачке.
5. CI на Linux дополнительно поймал два дефекта: полный рендер оставлял
   интерфейс занятым (кнопка «Экспорт» оставалась disabled), а проверка
   переполнения на 1024 px зависела от шрифтовых метрик. Оба исправлены,
   на каждое есть проверка в сценарии.

### Desktop 1.1.0 (до 03.12.2026)
1. CI 1.1 (`46262058565`, коммит `de8d26c`) → **640 passed** за 117,96 с;
   локальный полный прогон после wave/mask не запускался по просьбе.
2. `pytest tests/test_export.py -q` → 10 passed; 16-bit PNG/TIFF разобраны по
   чанкам/тегам, ICC/DPI/EXIF проверены через Pillow.
3. `pytest tests/test_autosave.py tests/test_project.py tests/test_gui.py -q` → 33 passed.
4. `pytest tests/test_layers.py tests/test_pipeline.py tests/test_presets.py -q` → 27 passed.
5. `tests/test_theme.py` → все пары контраста проходят, QSS без незаменённых
   плейсхолдеров, PNG-ассеты на месте.
6. `benchmarks/benchmark.py --sizes 1920x1080,3840x2160` → 4 строки, CSV/JSON.
7. `benchmarks/preview_cache.py` → 4,36× на правке последнего шага.
8. `visual_check` лендинга → PASS на 390×844 и 1440×900; меню в открытом
   состоянии проверено отдельным прогоном, тоже PASS.
9. `tools/check_version.py` → версии совпадают.
10. `tools/build_installer.ps1 -SkipBuild` → BLOCKED, exit 2, без фиктивного
    установщика.
11. После wave/mask: `pytest tests/test_wave_mask.py` → 8 passed,
    `test_effects.py` → 171 passed, `test_gui.py` + `test_layers.py` +
    `test_pipeline.py` + `test_project.py` → 51 passed, `test_i18n.py` → 5.
    Веб-аудит Playwright: 0 русских текстовых узлов и 0 русских атрибутов
    на 63 эффектовх, лендинге и в help; `visual_check` EN PASS 390/1440.
    Полный прогон локально не запускался по просьбе; CI дал 640 passed.
12. Веб-паритет: `node --test tests/web/*.cjs` → algorithms 19, layers 18,
    codec 20, project 9, parity pass, tint 6. Browser smoke: 63 эффектов,
    экспорт через диалог, `.dstudio`, мобильные панели. Playwright: все 35
    эффектов (на момент 2.0.0; в 2.5.0 — 49, проверено воротами) рендерятся
    без ошибок; desktop-проект открывается в web, web-проект
    открывается Python `Project.load`; PNG 16-bit/TIFF/BMP/JPEG/WebP проверены
    Pillow (ICC 588 Б, DPI 150–300); автосейв/восстановление, избранное и свои
    пресеты переживают перезагрузку.
13. `visual_check` web после паритета: PASS 390×844 и 1440×900, RU и EN,
    вылет 0 px, консоль/сеть чистые, тап-таргеты ≥44 px.

## Известные проблемы

1. **Установщик собран, но не проверен установкой.** Inno Setup 6 установлен,
   `DitherStudio-1.1.0-setup.exe` скомпилирован; хост не запускает setup-файлы
   (даже минимальный probe), поэтому чистая установка остаётся непроверенной.
2. **Подписи кода нет**; SmartScreen может предупреждать. Не заявляется как
   исправленное.
3. **4K CMYK** — 18 с и 1,02 ГБ peak; тайлинга и параллелизма нет.
4. **TIFF 16 bit** без сжатия и без альфы, EXIF в TIFF не копируется.
5. **100 % > 24 Мп** — увеличенное превью, не тайлы.
6. **Веб-версия**: движок 8-битный, поэтому 16-битные PNG/TIFF — контейнер
   (`v·257`), импорт TIFF/BMP/PNG16 теряет глубину, EXIF только Orientation=1.
   Функциональный паритет (эффекты, слои, маски, проекты, batch, экспорт)
   проверен тестами и Playwright; пиксельного совпадения с NumPy-движком нет.
7. **Numba** обязателен для приемлемой скорости; без него медленный Python-резерв.
8. **Английская локализация** есть для desktop, web и лендинга; desktop требует
   перезапуска, web переключается на лету.
9. **CI** после фазы 6: прогон `47120171227` на коммите `642f767` — success
   (desktop 640 passed, Node 22, ruff, version, Chromium smoke + фазы 1–6).
   Предыдущие прогоны (`46262058565`, `de8d26c`) — desktop 1.1.0. В 2.5.1
   список Node-тестов заменён маской `tests/web/*.test.cjs` (раньше 2 файла
   выпадали), а Actions подняты на Node.js 24 — прогон `47495225148` на коммите
   `726c42b` прошёл полностью (5/5 jobs, включая Browser smoke).
10. **GitHub About, Release 2.5.0 и деплой — выполнены 05.12.2026**:
    About называет 63 эффектов, Release `v2.5.0` создан без ассетов, Pages
    собран из `main`/`docs` на коммите `726c42b`.
11. **Веб-версия: числа печатаются с точкой** (`317.5×211.7 мм`), а не с
    запятой; локализация чисел не сделана. Единицы измерения переводятся.
12. **Живое превью в библиотеке — по наведению**: на тач-устройствах его нет,
    карточку нужно нажать, чтобы добавить шаг.
13. **Визуальная проверка без эталонов**: сценарии в Chromium плюс просмотр
    скриншотов `docs/qa/phase6/`, `docs/qa/release_2_5_final/` и
    `docs/qa/release_2_6/`; пиксельного сравнения с базой в CI нет. Экранные
    дикторы вручную (NVDA/VoiceOver) в этой сессии не прогонялись.
14. **Маски 2.6 — без luminance- и color-range selection.** Кисть, ластик и
    градиенты рисуют область, но выделения по яркости или диапазону цвета нет:
    в модели масок нет растровой маски. Кисть также не правит маску-группу —
    нужно открыть исходную маску.
15. **Look Lab считает варианты в главном потоке** порциями по одному на кадр:
    интерфейс не блокируется, но девять вариантов на профиле High занимают
    секунды; Worker'ы не использовались, замеров 4K нет.
16. **Превью палитры и шаг пайплайна расходятся**: превью берёт ближайший цвет в
    CIE Lab на уменьшенном кадре, движок шага считает в Oklab на полном —
    результат близкий, но не байт-в-байт, узор дизеринга в превью мельче.
17. **Перевод новых модулей 2.6 почти полный** (`tests/web/i18n-studio26.test.cjs`):
    исключения — мета-строка карточки и подпись Seed в Look Lab (переводятся не целиком) и
    нативный `window.confirm()` при замене стека (остаётся русским).
18. **Снимки Pipeline — настройки рабочего места, а не документа**: лежат в
    `localStorage` (`ds.snapshots.<project>`), в `.dstudio` не попадают и на
    другую машину не переносятся. Showcase собирает карточку только из текущих
    данных — файла-шаблона и облачной публикации нет.
19. **Не вошли в 2.6**: группы эффектов в Pipeline, canvas toolkit (пипетка,
    линейки, направляющие), пресеты рабочего пространства Essential/Creative/
    Advanced, режимы Compact/List и сравнение двух пресетов в галерее. Это
    перестройка модели Pipeline и оболочки, а не расширение; делать наполовину
    хуже, чем не делать.
20. **Один флейк изоляции**: `presets-model.test.cjs` один раз упал в параллельном
    прогоне на старте работы над 2.6 и больше не повторялся; с изменениями релиза
    не связан, но и причина не найдена.

## Что не делалось и почему

- Не создавались фиктивные кнопки и пресеты: все пункты меню подключены к коду.
- Не выдавались похожие алгоритмы за разные.
- Релиз 1.1.0 опубликован по явному разрешению; до этого push не делался.
- Не заявлялось о поддержке Photoshop/ACES/профилей печати: проверка была
  структурной (Pillow + разбор формата), не в Adobe.
- Не добавлялись сторонние фотографии в галерею: исходник сгенерирован кодом,
  чтобы не тащить чужие права в репозиторий.
