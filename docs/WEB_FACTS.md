# Веб-версия: факты из реестров

> Файл сгенерирован из реестров кода скриптом `tools/docs_facts.cjs`.
> Руками не править: числа берутся из `docs/app/algorithms.js`, `docs/app/app.js`,
> `docs/app/index.html`, модулей экспорта и `tests/web/*.json`.
> Проверка — `node tools/docs_facts.cjs --check` и `tests/web/docs-facts.test.cjs`.

## Счётчики

| Показатель | Значение | Источник |
|---|---:|---|
| Эффекты (web) | 63 | `docs/app/algorithms.js` |
| Категории эффектов | 9 | `docs/app/algorithms.js` |
| Эффекты только в вебе | 31 | пометка `webOnly` в реестре |
| Пресеты (web) | 99 | `docs/app/app.js` (`const PRESETS`) |
| Пресеты только в вебе | 79 | `tests/web/web-only-presets.json` |
| Палитры | 28 | `A.palettes` в `docs/app/algorithms.js` |
| Темы оформления | 1 | `docs/app/app.js` (`const THEMES`) |
| Эффекты (desktop) | 32 | `tests/web/desktop-effects.json` |
| Пресеты (desktop) | 20 | `tests/web/desktop-presets.json` |
| Модулей в `docs/app/index.html` | 41 | теги `<script src>` |
| Файлов веб-тестов | 57 | `tests/web/*.test.cjs` |

## Категории эффектов

| Категория | Эффектов | Из них только в вебе |
|---|---:|---:|
| Дизеринг | 5 | 0 |
| Растр | 8 | 3 |
| Печать | 10 | 10 |
| Иллюстрация | 5 | 5 |
| Узор | 3 | 3 |
| Retro | 11 | 0 |
| Glitch | 10 | 3 |
| Цвет | 7 | 4 |
| Distort | 4 | 3 |

## Пресеты

| Ключ | Название | Категория | Шагов | Только в вебе |
|---|---|---|---:|---|
| `amber_terminal` | Amber Terminal | Retro | 3 | — |
| `architectural_hatching` | architectural_hatching | Иллюстрация | 1 | да |
| `ascii_terminal` | ASCII-терминал | Узор | 2 | да |
| `bit_corrupt_xor` | Digital Corruption | Глитч | 1 | да |
| `black_relief` | Black Relief | Печать | 1 | да |
| `blue_etch` | Blue Noise Etching | Узор | 3 | — |
| `blueprint` | Blueprint | Печать | 3 | — |
| `bold_color_blocks` | Bold Color Blocks | Печать | 1 | да |
| `c64` | Commodore 64 | Retro | 2 | — |
| `candy_registration` | Candy Registration | Печать | 1 | да |
| `cga_title` | CGA Title Screen | Retro | 2 | — |
| `charcoal_study` | charcoal_study | Иллюстрация | 1 | да |
| `chroma_fragments` | Data Fragments | Глитч | 2 | да |
| `citrus_riso` | Citrus Riso | Печать | 1 | да |
| `classic_crosshatch` | classic_crosshatch | Иллюстрация | 1 | да |
| `cmyk_press` | CMYK Press | Печать | 2 | — |
| `comic_contour` | comic_contour | Иллюстрация | 1 | да |
| `concentric_rings` | Concentric Print | Печать | 1 | да |
| `contour_study` | contour_study | Иллюстрация | 1 | да |
| `copperplate_etching` | Copperplate | Печать | 1 | да |
| `crt_arcade` | CRT Arcade | Retro | 4 | — |
| `curves_contrast` | Кривые: контраст и цвет | Цвет | 2 | да |
| `cyanotype` | Цианотипия | Цвет | 3 | да |
| `dark_portrait` | dark_portrait | Иллюстрация | 1 | да |
| `datamosh` | Datamosh | Глитч | 3 | — |
| `deep_stone_litho` | deep_stone_litho | Иллюстрация | 1 | да |
| `dense_engraving_sketch` | dense_engraving_sketch | Иллюстрация | 1 | да |
| `dense_etching` | Dense Etching | Печать | 1 | да |
| `detailed_pencil` | detailed_pencil | Иллюстрация | 1 | да |
| `diamond_screen` | Geometric Screen | Печать | 1 | да |
| `displace_smear` | Смещение по карте | Эксперимент | 1 | да |
| `duotone_rosette` | Multilayer Duotone | Печать | 1 | да |
| `engraving_banknote` | Банкнота | Печать | 5 | да |
| `engraving_classic` | Классическая гравюра | Печать | 4 | да |
| `expressive_charcoal` | expressive_charcoal | Иллюстрация | 1 | да |
| `fax_dither` | Факс, диффузия 1 бит | Печать | 3 | да |
| `fine_crosshatch` | Fine Crosshatch | Печать | 1 | да |
| `fine_technical_pen` | fine_technical_pen | Иллюстрация | 1 | да |
| `gameboy_camera` | Game Boy Camera | Retro | 1 | — |
| `gameboy_pocket` | Game Boy Pocket | Retro | 2 | да |
| `gradient_duotone` | Карта градиента, дуотон | Цвет | 2 | да |
| `gradient_magma` | Карта градиента, магма | Цвет | 3 | да |
| `hb_pencil` | hb_pencil | Иллюстрация | 1 | да |
| `heavy_ink_screen` | Heavy Ink | Печать | 1 | да |
| `imperfect_screen` | Imperfect Screen | Печать | 1 | да |
| `ink_bleed_press` | Высокая печать, растекание | Печать | 4 | да |
| `jpeg_damage` | JPEG Damage | Глитч | 2 | — |
| `laser_print` | Лазерный принтер | Печать | 2 | да |
| `letterpress_deboss` | Letterpress Deboss | Печать | 1 | да |
| `limestone_print` | limestone_print | Иллюстрация | 1 | да |
| `litho_crayon` | litho_crayon | Иллюстрация | 1 | да |
| `loose_ink` | loose_ink | Иллюстрация | 1 | да |
| `midnight_riso` | Midnight Riso | Печать | 1 | да |
| `moire_chroma` | Цветной муар | Эксперимент | 2 | да |
| `moire_silk` | Муар на шёлке | Эксперимент | 3 | да |
| `moire_trilayer` | Trilayer Moiré Print | Печать | 1 | да |
| `neon_noir` | Neon Noir | Цвет | 3 | — |
| `newsprint` | Newsprint 45° | Печать | 3 | — |
| `newsprint_fine` | Газета, мелкий растр | Печать | 4 | да |
| `onebit_ink` | 1-Bit Ink | Дизеринг | 3 | — |
| `paper_zine` | Зин на бумаге | Печать | 2 | да |
| `pen_hatch` | Перо и штриховка | Узор | 3 | да |
| `photocopy` | Photocopy | Печать | 4 | — |
| `portra_film` | Portra 400 | Retro | 3 | — |
| `prism_echo` | Prism Echo | Глитч | 1 | да |
| `radial_print` | Радиальный растр | Печать | 3 | да |
| `radial_rays` | Радиальные лучи | Печать | 3 | да |
| `rgb_misalign` | RGB Misalignment | Глитч | 1 | да |
| `riso_four` | Ризо, четыре краски | Печать | 2 | да |
| `riso_pink` | Riso Pink | Печать | 2 | — |
| `riso_teal` | Ризо, бирюза и коралл | Печать | 1 | да |
| `riso_two_ink` | Riso Two Ink | Печать | 2 | — |
| `rough_linocut` | Rough Linocut | Печать | 1 | да |
| `rough_sketch` | rough_sketch | Иллюстрация | 1 | да |
| `scope_film` | Кино, широкий кадр | Retro | 2 | да |
| `selective_teal` | Выборочный цвет: бирюза | Цвет | 2 | да |
| `selective_warm` | Выборочный цвет: тёплые | Цвет | 2 | да |
| `sepia_print` | Сепия, старая книга | Цвет | 3 | да |
| `signal_lost` | Signal Lost | Глитч | 2 | да |
| `soft_charcoal` | soft_charcoal | Иллюстрация | 1 | да |
| `soft_graphite` | soft_graphite | Иллюстрация | 1 | да |
| `spiral_op_art` | Spiral Op-Art | Печать | 1 | да |
| `stencil` | Трафарет | Дизеринг | 3 | да |
| `stipple_news` | Газетный стипплинг | Печать | 3 | да |
| `stipple_portrait` | Стипплинг-портрет | Печать | 3 | да |
| `super8` | Super 8 | Retro | 3 | — |
| `swirl_grain` | Закручивание и зерно | Эксперимент | 2 | да |
| `sync_breakdown` | Sync Breakdown | Глитч | 1 | да |
| `thermal_cam` | Thermal Camera | Цвет | 4 | — |
| `thermal_fax` | Термобумага, факс | Печать | 3 | да |
| `three_ink_poster` | Three Ink Poster | Печать | 1 | да |
| `tusche_wash` | tusche_wash | Иллюстрация | 1 | да |
| `vhs_1987` | VHS 1987 | Retro | 3 | — |
| `vhs_tracking` | VHS, сбой трекинга | Retro | 2 | да |
| `vintage_ink` | vintage_ink | Иллюстрация | 1 | да |
| `vintage_screen` | Vintage Screen | Печать | 1 | да |
| `wave_engraving` | Wave Engraving | Печать | 1 | да |
| `woodcut_ink` | Ксилография | Печать | 4 | да |
| `woodcut_red` | Красная ксилография | Печать | 4 | да |

Всего пресетов: **99**, из них только в вебе: **79**. Пресетов по категориям: Retro (11), Глитч (8), Дизеринг (2), Иллюстрация (20), Печать (42), Узор (3), Цвет (9), Эксперимент (4).

## Форматы экспорта

| Модуль | Формат | Публичный API |
|---|---|---|
| `codec.js` | PNG / TIFF / BMP (+ чтение JPEG, WebP) | `sniff`, `srgbICC`, `displayP3ICC`, `encodePNG`, `encodeTIFF`, `encodeBMP`, `decodePNG`, `decodeTIFF`, `decodeBMP`, `exifOrientation1`, `estimateBytes` |
| `vector.js` | SVG Режимы: `region`, `pixel`, `shape`. | `MODES`, `MAX_ELEMENTS`, `VectorError`, `defaults`, `imageToSvg` |
| `pdf.js` | PDF | `buildPdf`, `flattenToRgb`, `toGray`, `points`, `PdfError` |
| `separations.js` | PNG-пластины CMYK/RGB + отчёт Режимы: `none`, `cmyk`, `rgb`. | `MODES`, `separate`, `separateCmyk`, `separateRgb`, `coverage`, `tac`, `reportText` |
| `timeline.js` | кадры анимации (keyframes) | `open`, `close`, `isOpen`, `evalTrack`, `ease`, `QUALITY_LIMITS`, `resolvePreviewDimensions`, `resolveExportDimensions`, `assessVideoMemory`, `estimateExportStats`, `createFrameCache`, `normalizeTimeline`, `hasData`, `exportState`, `importState`, `addKeyframe`, `removeKeyframe`, `moveKeyframe`, `duplicateKeyframe`, `getProcLayers`, `addProcLayer`, `duplicateProcLayer`, `removeProcLayer`, `moveProcLayer`, `resetProcLayer`, `listAnimatableParams`, `evaluateStateAtFrame`, `probeCodecs`, `probeWebCodecsSupport`, `estimateMemoryBytes` |

## Карта модулей

Порядок — как в `docs/app/index.html`.

| Файл | Роль (из шапки файла) |
|---|---|
| `docs/i18n.js` | Dither Studio — Russian/English UI layer for the static site and web app. |
| `docs/app/i18n-app.js` | английские строки для новых функций (проекты, экспорт, пачка, маски, слои, мобильные вкладки). Подключается после docs/i18n.js. |
| `docs/app/i18n-modules.js` | английские строки вторичных модулей (Timeline, Palette Studio, галерея пресетов). Подключается после i18n-app.js; тот же формат словаря по русской строке, что и… |
| `docs/app/color-core.js` | базовое математическое цветовое ядро (DSA_COLOR). |
| `docs/app/algorithms.js` | real image-processing algorithms for the browser. |
| `docs/app/thumbs.js` | миниатюры эффектов для библиотеки. |
| `docs/app/vector.js` | векторный экспорт SVG. |
| `docs/app/palettes.js` | палитры: извлечение из изображения и импорт GPL. |
| `docs/app/palette-studio.js` | Palette Studio: RGB/HEX/HSL, гармонии, сортировка, градиенты 4K и JSON. |
| `docs/app/motion.js` | C4 Procedural Motion Engine, Envelopes, Curves & BPM Sync. |
| `docs/app/webm-muxer.js` | C6 WebM (EBML/Matroska) Muxer. |
| `docs/app/audio.js` | C6 Audio Engine. |
| `docs/app/timeline.js` | Timeline Editor, Streaming Video Engine & High Quality Export. |
| `docs/app/compare.js` | сравнение «до/после» для холста. |
| `docs/app/histogram.js` | гистограмма и статистика изображения. |
| `docs/app/transform.js` | геометрия кадра: обрезка, поворот, отражение, масштабирование и перспектива. |
| `docs/app/masklib.js` | библиотека масок. |
| `docs/app/preset-gallery.js` | геометрия и выборка для галереи пресетов. |
| `docs/app/packs.js` | паки пресетов: экспорт и импорт списком. |
| `docs/app/presets-model.js` | единая модель пресетов. |
| `docs/app/export-plan.js` | план экспорта: что формат реально умеет. |
| `docs/app/batch-model.js` | модель пакетной обработки. |
| `docs/app/project-repair.js` | починка повреждённых проектов .dstudio (JSON). |
| `docs/app/separations.js` | разделение на каналы (печатные формы). |
| `docs/app/pdf.js` | запись PDF. |
| `docs/app/tint.js` | global tint post-process. |
| `docs/app/codec.js` | self-contained image codec (PNG / TIFF / BMP). |
| `docs/app/zip.js` | minimal ZIP reader/writer for .dstudio projects. |
| `docs/app/project.js` | .dstudio project files (format version 2). |
| `docs/app/storage.js` | локальное хранилище проектов и автосейвов. |
| `docs/app/app.js` | интерфейс и оркестрация рендера. |
| `docs/app/pro.js` | проекты, экспорт, пачки, маски и мобильные шторки. |
| `docs/app/studio26.js` | каркас модулей 2.6. |
| `docs/app/cmd-palette.js` | Command Palette (2.6). |
| `docs/app/start-screen.js` | стартовый экран 2.6. |
| `docs/app/look-lab.js` | Look Lab (2.6). |
| `docs/app/palette-lab.js` | Smart Palette Lab (2.6). |
| `docs/app/mask-brush.js` | Brush Mask Studio (2.6). |
| `docs/app/snapshots.js` | Pipeline Snapshots (2.6). |
| `docs/app/showcase.js` | 2.6: Project Showcase. |
| `docs/app/i18n-studio26.js` | английские строки модулей 2.6 (Look Lab, Smart Palette Lab, Brush Mask Studio, Command Palette, Start Screen, Snapshots, Showcase). |

## Веб-тесты

| Файл | Случаев | Утверждений | Роль |
|---|---:|---:|---|
| `algorithms.test.cjs` | 21 | 55 | Node tests for the browser algorithm core. They do not need a DOM or npm |
| `batch-model.test.cjs` | 11 | 40 | Пакетная обработка: очередь с добавлением, имена без потери кириллицы, отчёт и бюджет памяти. |
| `c1-effects.test.cjs` | 5 | 15 | C1: 5 новых алгоритмов Glitch и Halftone + 12 пресетов: детерминированность Seed, сохранение альфа-канала, крайние значения, анимация phase, интеграция с Pipeli… |
| `c2-printmaking.test.cjs` | 6 | 21 | C2 Printmaking Studio: 4 новых печатных алгоритма (Screen Print, Etching, Linocut, Letterpress) + общий материал бумаги, RGBA, Seed, Worker и .dstudio. |
| `c3-illustration.test.cjs` | 7 | 29 | C3 Illustration Studio: тесты 5 новых алгоритмов, Pipeline, Timeline, Worker и .dstudio. |
| `c5-compositing.test.cjs` | 9 | 52 | C5 Advanced Compositing Studio: blend modes, groups, advanced masks, boolean ops, adjustment layers, serialization (.dstudio), Motion Engine and cache tests. |
| `c5-hardening.test.cjs` | 8 | 32 | C5.1 Hardening: Alpha Compositing (Source-Over vs Alpha-Preserving), 12 Blend Modes, Nested Groups, Cache Invalidation, Advanced Masks, Adjustment Layers, Seria… |
| `c6-audio.test.cjs` | 10 | 65 | C6 Audio & Video Integration: unit + muxer + timeline + .dstudio serialization tests. |
| `cache.test.cjs` | 15 | 41 | Кэш префиксов pipeline: сколько шагов можно не пересчитывать. |
| `chars.test.cjs` | 10 | 24 | «Печать символами» (pattern.chars) — глифы 5×7, плотность следует за тоном. |
| `cmd-palette.test.cjs` | 20 | 66 | Command Palette: реестр команд, нечёткий поиск, недавние и сборка списка. |
| `codec.test.cjs` | 20 | 144 | Node tests for the browser image codec in docs/app/codec.js. |
| `color-core.test.cjs` | 8 | 101 | Математические тесты для docs/app/color-core.js (DSA_COLOR). |
| `compare.test.cjs` | 8 | 31 | Сравнение «до/после»: разница по каналам и статистика. |
| `d1-2-color-pipeline.test.cjs` | 5 | 33 | Тесты этапа D1.2: Color Policy, Linear-Light Compositing/Blur, High Precision, 16-bit и интеграция. |
| `d1-3-color-management.test.cjs` | 6 | 45 | Тесты этапа D1.3: ICC, Color Management, Display P3, Static Export, WebM Colour, .dstudio и 8K chunking. |
| `d1-4-final-qa.test.cjs` | 3 | 17 | D1.4 Final QA: ICC strictness, Preview vs Export MAE/PSNR consistency, .dstudio missing ICC, 8K chunk safety. |
| `docs-facts.test.cjs` | 15 | 40 | Факты о веб-версии не должны расходиться с кодом и документацией. |
| `e1-effects-presets-qa.test.cjs` | 3 | 21 | E1 QA: полное покрытие 63 эффектов и 99 пресетов на 5 типах тестовых изображений. |
| `effect-counter.test.cjs` | 8 | 21 | Счётчик библиотеки обязан идти от реестров, а не от числа в разметке. |
| `effects-2_5.test.cjs` | 36 | 166 | Dither Studio Web 2.5 — эффекты «Печать», палитры, gradient/brush-маски. |
| `effects-doc.test.cjs` | 8 | 25 | Справочник эффектов не должен расходиться с кодом. |
| `export-plan.test.cjs` | 10 | 60 | План экспорта: матрица «формат × параметр», оценка размера, физический размер, предупреждения и SVG-пределы. |
| `final-acceptance-look-palette.test.cjs` | 9 | 26 | Финальная приёмка 2.6.0: регрессии Look Lab и Smart Palette Lab. |
| `final-acceptance-mask-project.test.cjs` | 35 | 119 | Финальная приёмка 2.6.0 — регрессия на чистых функциях: - выбор маски для правки (bound > active > first brush, без fallback у шага); - сериализация штрихов кис… |
| `final-acceptance-project-masks.test.cjs` | 6 | 30 | Финальная приёмка 2.6.0: расширенные маски в формате .dstudio. |
| `final-acceptance-ui.test.cjs` | 19 | 67 | Финальная приёмка UI 2.6: чистые функции без DOM. |
| `histogram.test.cjs` | 17 | 47 | Гистограмма, автоуровни и эффект «Уровни». |
| `i18n-release.test.cjs` | 2 | 7 | Регрессионные проверки EN-локализации (C1–C3 эффекты + D1 Color Management) и отсутствия пустых/непереведённых строк в словарях. |
| `i18n-studio26.test.cjs` | 11 | 25 | i18n модулей 2.6: полнота словаря docs/app/i18n-studio26.js. |
| `layers.test.cjs` | 26 | 0 | Node tests for the step layers added to the web engine: opacity, blend modes, region masks and the wave/line distortion. No DOM, no npm |
| `look-lab.test.cjs` | 13 | 32 | Look Lab: детерминированная генерация вариантов, разброс параметров в пределах реестра, Remix и геометрия контактного листа. Модель без DOM. |
| `mask-brush.test.cjs` | 18 | 41 | Brush Mask Studio: штрихи, сглаживание, ручки градиентов и параметры непрозрачности/потока в движке масок. Модель без DOM. |
| `masklib.test.cjs` | 31 | 90 | Библиотека масок: несколько масок, привязка к шагам, миграция проектов. |
| `motion.test.cjs` | 15 | 80 | C4 Motion Design Studio: unit + integration + determinism + .dstudio tests. |
| `packs.test.cjs` | 11 | 38 | Паки пресетов: сборка, разбор, слияние и защита от мусора. |
| `palette-lab.test.cjs` | 28 | 94 | Smart Palette Lab: цветовые преобразования Lab, извлечение палитры (median cut и k-means), слияние похожих, гармонии, GPL/JSON и квантизация с дизерингом. Модел… |
| `palettes.test.cjs` | 16 | 45 | Палитры веб-версии: извлечение из изображения (median cut) и импорт GPL/hex. |
| `parity.test.cjs` | 9 | 24 | Desktop/web parity guard. |
| `pattern.test.cjs` | 10 | 29 | Штриховка (pattern.crosshatch) — первый эффект, которого пока нет в Windows-сборке. Проверяем не «не падает», а физику: белое — бумага, чёрное — сплошная краска… |
| `pdf.test.cjs` | — | 30 | Запись PDF: структура, xref, размер страницы, сжатие и распаковка обратно. |
| `preset-gallery.test.cjs` | 14 | 37 | Галерея пресетов: геометрия плиток, обрезка и фильтрация. |
| `presets-model.test.cjs` | 12 | 43 | Единая модель пресетов: миграция двух старых форматов, фильтры и подпись. |
| `project-repair.test.cjs` | 18 | 50 | Починка повреждённых проектов .dstudio. |
| `project.test.cjs` | 15 | 189 | Node tests for the browser .dstudio project module (zip.js + project.js). |
| `release-links.test.cjs` | 10 | 33 | Публичные ссылки на скачивание не должны расходиться с реальными релизами. |
| `separations.test.cjs` | 16 | 59 | Разделение на каналы: CMYK (UCR/GCR/без чёрной) и RGB. |
| `showcase.test.cjs` | 16 | 60 | Project Showcase 2.6: чистая модель карточки работы. |
| `snapshots.test.cjs` | 18 | 107 | Pipeline Snapshots: модель снимков состояния Pipeline без DOM. Проверяем копирование состояния, детерминированную подпись, round-trip хранилища, безопасный разб… |
| `start-screen.test.cjs` | 15 | 72 | Стартовый экран 2.6: чистая модель без DOM. |
| `thumbs.test.cjs` | 9 | 25 | Миниатюры эффектов в веб-версии: демо-картинка, рендер, отсутствие пустых миниатюр у всех эффектов, различимость и детерминизм. |
| `timeline.test.cjs` | 10 | 79 | Таймлайн и сериализация анимации в .dstudio: добавление/удаление/перемещение/ дублирование ключевых кадров, 5 режимов интерполяции, мульти-дорожки, неразрушающе… |
| `tint.test.cjs` | 6 | 14 | Global tint math in the browser build (docs/app/tint.js). |
| `transform.test.cjs` | 39 | 101 | Геометрия кадра (docs/app/transform.js): обрезка, масштаб, отражение, поворот, перспектива. Проверяем числа, а не отсутствие исключений: границы пикселей, точны… |
| `undo-redo.test.cjs` | 9 | 48 | Unit-тесты истории изменений (Undo/Redo) на реальном модуле docs/app/app.js. |
| `vector.test.cjs` | 11 | 30 | Векторный экспорт SVG в веб-версии: геометрия, дыры, структура, лимиты. |
| `zip-bomb.test.cjs` | 3 | 6 | Защита zip.js от «заниженного размера» в заголовке: распаковка обязана обрываться, как только данных стало больше заявленного, а не после того, как весь поток с… |

## Сверка с desktop-манифестами

Расхождений нет: реестры веба и desktop-манифесты согласованы.

- Только в вебе: 31 эффект(ов) — color.curves, color.gradient_map, color.hsl, color.levels, distort.displacement, distort.lens, distort.swirl, glitch.bit_corrupt, glitch.rgb_split, glitch.sync_tear, halftone.concentric, halftone.multilayer, halftone.radial, illustration.charcoal, illustration.crosshatching, illustration.graphite, illustration.lithography, illustration.pen_ink, pattern.chars, pattern.crosshatch, pattern.moire, print.engraving, print.etching, print.ink_bleed, print.letterpress, print.linocut, print.paper, print.riso_multi, print.screen_print, print.stipple, print.woodcut; 79 пресет(ов) — architectural_hatching, ascii_terminal, bit_corrupt_xor, black_relief, bold_color_blocks, candy_registration, charcoal_study, chroma_fragments, citrus_riso, classic_crosshatch, comic_contour, concentric_rings, contour_study, copperplate_etching, curves_contrast, cyanotype, dark_portrait, deep_stone_litho, dense_engraving_sketch, dense_etching, detailed_pencil, diamond_screen, displace_smear, duotone_rosette, engraving_banknote, engraving_classic, expressive_charcoal, fax_dither, fine_crosshatch, fine_technical_pen, gameboy_pocket, gradient_duotone, gradient_magma, hb_pencil, heavy_ink_screen, imperfect_screen, ink_bleed_press, laser_print, letterpress_deboss, limestone_print, litho_crayon, loose_ink, midnight_riso, moire_chroma, moire_silk, moire_trilayer, newsprint_fine, paper_zine, pen_hatch, prism_echo, radial_print, radial_rays, rgb_misalign, riso_four, riso_teal, rough_linocut, rough_sketch, scope_film, selective_teal, selective_warm, sepia_print, signal_lost, soft_charcoal, soft_graphite, spiral_op_art, stencil, stipple_news, stipple_portrait, swirl_grain, sync_breakdown, thermal_fax, three_ink_poster, tusche_wash, vhs_tracking, vintage_ink, vintage_screen, wave_engraving, woodcut_ink, woodcut_red.
