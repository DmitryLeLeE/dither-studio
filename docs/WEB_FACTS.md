# Веб-версия: факты из реестров

> Файл сгенерирован из реестров кода скриптом `tools/docs_facts.cjs`.
> Руками не править: числа берутся из `docs/app/algorithms.js`, `docs/app/app.js`,
> `docs/app/index.html`, модулей экспорта и `tests/web/*.json`.
> Проверка — `node tools/docs_facts.cjs --check` и `tests/web/docs-facts.test.cjs`.

## Счётчики

| Показатель | Значение | Источник |
|---|---:|---|
| Эффекты (web) | 49 | `docs/app/algorithms.js` |
| Категории эффектов | 8 | `docs/app/algorithms.js` |
| Эффекты только в вебе | 17 | пометка `webOnly` в реестре |
| Пресеты (web) | 53 | `docs/app/app.js` (`const PRESETS`) |
| Пресеты только в вебе | 33 | `tests/web/web-only-presets.json` |
| Палитры | 28 | `A.palettes` в `docs/app/algorithms.js` |
| Темы оформления | 1 | `docs/app/app.js` (`const THEMES`) |
| Эффекты (desktop) | 32 | `tests/web/desktop-effects.json` |
| Пресеты (desktop) | 20 | `tests/web/desktop-presets.json` |
| Модулей в `docs/app/index.html` | 37 | теги `<script src>` |
| Файлов веб-тестов | 42 | `tests/web/*.test.cjs` |

## Категории эффектов

| Категория | Эффектов | Из них только в вебе |
|---|---:|---:|
| Дизеринг | 5 | 0 |
| Растр | 6 | 1 |
| Печать | 6 | 6 |
| Узор | 3 | 3 |
| Retro | 11 | 0 |
| Glitch | 7 | 0 |
| Цвет | 7 | 4 |
| Distort | 4 | 3 |

## Пресеты

| Ключ | Название | Категория | Шагов | Только в вебе |
|---|---|---|---:|---|
| `amber_terminal` | Amber Terminal | Retro | 3 | — |
| `ascii_terminal` | ASCII-терминал | Узор | 2 | да |
| `blue_etch` | Blue Noise Etching | Узор | 3 | — |
| `blueprint` | Blueprint | Печать | 3 | — |
| `c64` | Commodore 64 | Retro | 2 | — |
| `cga_title` | CGA Title Screen | Retro | 2 | — |
| `cmyk_press` | CMYK Press | Печать | 2 | — |
| `crt_arcade` | CRT Arcade | Retro | 4 | — |
| `curves_contrast` | Кривые: контраст и цвет | Цвет | 2 | да |
| `cyanotype` | Цианотипия | Цвет | 3 | да |
| `datamosh` | Datamosh | Глитч | 3 | — |
| `displace_smear` | Смещение по карте | Эксперимент | 1 | да |
| `engraving_banknote` | Банкнота | Печать | 5 | да |
| `engraving_classic` | Классическая гравюра | Печать | 4 | да |
| `fax_dither` | Факс, диффузия 1 бит | Печать | 3 | да |
| `gameboy_camera` | Game Boy Camera | Retro | 1 | — |
| `gameboy_pocket` | Game Boy Pocket | Retro | 2 | да |
| `gradient_duotone` | Карта градиента, дуотон | Цвет | 2 | да |
| `gradient_magma` | Карта градиента, магма | Цвет | 3 | да |
| `ink_bleed_press` | Высокая печать, растекание | Печать | 4 | да |
| `jpeg_damage` | JPEG Damage | Глитч | 2 | — |
| `laser_print` | Лазерный принтер | Печать | 2 | да |
| `moire_chroma` | Цветной муар | Эксперимент | 2 | да |
| `moire_silk` | Муар на шёлке | Эксперимент | 3 | да |
| `neon_noir` | Neon Noir | Цвет | 3 | — |
| `newsprint` | Newsprint 45° | Печать | 3 | — |
| `newsprint_fine` | Газета, мелкий растр | Печать | 4 | да |
| `onebit_ink` | 1-Bit Ink | Дизеринг | 3 | — |
| `paper_zine` | Зин на бумаге | Печать | 2 | да |
| `pen_hatch` | Перо и штриховка | Узор | 3 | да |
| `photocopy` | Photocopy | Печать | 4 | — |
| `portra_film` | Portra 400 | Retro | 3 | — |
| `radial_print` | Радиальный растр | Печать | 3 | да |
| `radial_rays` | Радиальные лучи | Печать | 3 | да |
| `riso_four` | Ризо, четыре краски | Печать | 2 | да |
| `riso_pink` | Riso Pink | Печать | 2 | — |
| `riso_teal` | Ризо, бирюза и коралл | Печать | 1 | да |
| `riso_two_ink` | Riso Two Ink | Печать | 2 | — |
| `scope_film` | Кино, широкий кадр | Retro | 2 | да |
| `selective_teal` | Выборочный цвет: бирюза | Цвет | 2 | да |
| `selective_warm` | Выборочный цвет: тёплые | Цвет | 2 | да |
| `sepia_print` | Сепия, старая книга | Цвет | 3 | да |
| `stencil` | Трафарет | Дизеринг | 3 | да |
| `stipple_news` | Газетный стипплинг | Печать | 3 | да |
| `stipple_portrait` | Стипплинг-портрет | Печать | 3 | да |
| `super8` | Super 8 | Retro | 3 | — |
| `swirl_grain` | Закручивание и зерно | Эксперимент | 2 | да |
| `thermal_cam` | Thermal Camera | Цвет | 4 | — |
| `thermal_fax` | Термобумага, факс | Печать | 3 | да |
| `vhs_1987` | VHS 1987 | Retro | 3 | — |
| `vhs_tracking` | VHS, сбой трекинга | Retro | 2 | да |
| `woodcut_ink` | Ксилография | Печать | 4 | да |
| `woodcut_red` | Красная ксилография | Печать | 4 | да |

Всего пресетов: **53**, из них только в вебе: **33**. Пресетов по категориям: Retro (11), Глитч (2), Дизеринг (2), Печать (22), Узор (3), Цвет (9), Эксперимент (4).

## Форматы экспорта

| Модуль | Формат | Публичный API |
|---|---|---|
| `codec.js` | PNG / TIFF / BMP (+ чтение JPEG, WebP) | `sniff`, `srgbICC`, `encodePNG`, `encodeTIFF`, `encodeBMP`, `decodePNG`, `decodeTIFF`, `decodeBMP`, `exifOrientation1`, `estimateBytes` |
| `vector.js` | SVG Режимы: `region`, `pixel`, `shape`. | `MODES`, `MAX_ELEMENTS`, `VectorError`, `defaults`, `imageToSvg` |
| `pdf.js` | PDF | `buildPdf`, `flattenToRgb`, `toGray`, `points`, `PdfError` |
| `separations.js` | PNG-пластины CMYK/RGB + отчёт Режимы: `none`, `cmyk`, `rgb`. | `MODES`, `separate`, `separateCmyk`, `separateRgb`, `coverage`, `tac`, `reportText` |
| `timeline.js` | кадры анимации (keyframes) | `open`, `evalTrack`, `ease` |

## Карта модулей

Порядок — как в `docs/app/index.html`.

| Файл | Роль (из шапки файла) |
|---|---|
| `docs/i18n.js` | Dither Studio — Russian/English UI layer for the static site and web app. |
| `docs/app/i18n-app.js` | английские строки для новых функций (проекты, экспорт, пачка, маски, слои, мобильные вкладки). Подключается после docs/i18n.js. |
| `docs/app/i18n-modules.js` | английские строки вторичных модулей (Timeline, Palette Studio, галерея пресетов). Подключается после i18n-app.js; тот же формат словаря по русской строке, что и… |
| `docs/app/algorithms.js` | real image-processing algorithms for the browser. |
| `docs/app/thumbs.js` | миниатюры эффектов для библиотеки. |
| `docs/app/vector.js` | векторный экспорт SVG. |
| `docs/app/palettes.js` | палитры: извлечение из изображения и импорт GPL. |
| `docs/app/palette-studio.js` | Palette Studio: RGB/HEX/HSL, гармонии, сортировка, градиенты 4K и JSON. |
| `docs/app/timeline.js` | Timeline Editor, Keyframe Animation & Local Video Processing. |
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
| `cache.test.cjs` | 15 | 41 | Кэш префиксов pipeline: сколько шагов можно не пересчитывать. |
| `chars.test.cjs` | 10 | 24 | «Печать символами» (pattern.chars) — глифы 5×7, плотность следует за тоном. |
| `cmd-palette.test.cjs` | 20 | 66 | Command Palette: реестр команд, нечёткий поиск, недавние и сборка списка. |
| `codec.test.cjs` | 20 | 144 | Node tests for the browser image codec in docs/app/codec.js. |
| `compare.test.cjs` | 8 | 31 | Сравнение «до/после»: разница по каналам и статистика. |
| `docs-facts.test.cjs` | 14 | 31 | Факты о веб-версии не должны расходиться с кодом и документацией. |
| `effect-counter.test.cjs` | 8 | 21 | Счётчик библиотеки обязан идти от реестров, а не от числа в разметке. |
| `effects-2_5.test.cjs` | 36 | 165 | Dither Studio Web 2.5 — эффекты «Печать», палитры, gradient/brush-маски. |
| `effects-doc.test.cjs` | 8 | 25 | Справочник эффектов не должен расходиться с кодом. |
| `export-plan.test.cjs` | 10 | 60 | План экспорта: матрица «формат × параметр», оценка размера, физический размер, предупреждения и SVG-пределы. |
| `final-acceptance-look-palette.test.cjs` | 9 | 26 | Финальная приёмка 2.6.0: регрессии Look Lab и Smart Palette Lab. |
| `final-acceptance-mask-project.test.cjs` | 35 | 119 | Финальная приёмка 2.6.0 — регрессия на чистых функциях: - выбор маски для правки (bound > active > first brush, без fallback у шага); - сериализация штрихов кис… |
| `final-acceptance-project-masks.test.cjs` | 6 | 30 | Финальная приёмка 2.6.0: расширенные маски в формате .dstudio. |
| `final-acceptance-ui.test.cjs` | 19 | 67 | Финальная приёмка UI 2.6: чистые функции без DOM. |
| `histogram.test.cjs` | 17 | 47 | Гистограмма, автоуровни и эффект «Уровни». |
| `i18n-studio26.test.cjs` | 11 | 25 | i18n модулей 2.6: полнота словаря docs/app/i18n-studio26.js. |
| `layers.test.cjs` | 26 | 0 | Node tests for the step layers added to the web engine: opacity, blend modes, region masks and the wave/line distortion. No DOM, no npm |
| `look-lab.test.cjs` | 13 | 32 | Look Lab: детерминированная генерация вариантов, разброс параметров в пределах реестра, Remix и геометрия контактного листа. Модель без DOM. |
| `mask-brush.test.cjs` | 18 | 41 | Brush Mask Studio: штрихи, сглаживание, ручки градиентов и параметры непрозрачности/потока в движке масок. Модель без DOM. |
| `masklib.test.cjs` | 31 | 90 | Библиотека масок: несколько масок, привязка к шагам, миграция проектов. |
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
| `tint.test.cjs` | 6 | 14 | Global tint math in the browser build (docs/app/tint.js). |
| `transform.test.cjs` | 39 | 101 | Геометрия кадра (docs/app/transform.js): обрезка, масштаб, отражение, поворот, перспектива. Проверяем числа, а не отсутствие исключений: границы пикселей, точны… |
| `vector.test.cjs` | 11 | 30 | Векторный экспорт SVG в веб-версии: геометрия, дыры, структура, лимиты. |
| `zip-bomb.test.cjs` | 3 | 6 | Защита zip.js от «заниженного размера» в заголовке: распаковка обязана обрываться, как только данных стало больше заявленного, а не после того, как весь поток с… |

## Сверка с desktop-манифестами

Расхождений нет: реестры веба и desktop-манифесты согласованы.

- Только в вебе: 17 эффект(ов) — color.curves, color.gradient_map, color.hsl, color.levels, distort.displacement, distort.lens, distort.swirl, halftone.radial, pattern.chars, pattern.crosshatch, pattern.moire, print.engraving, print.ink_bleed, print.paper, print.riso_multi, print.stipple, print.woodcut; 33 пресет(ов) — ascii_terminal, curves_contrast, cyanotype, displace_smear, engraving_banknote, engraving_classic, fax_dither, gameboy_pocket, gradient_duotone, gradient_magma, ink_bleed_press, laser_print, moire_chroma, moire_silk, newsprint_fine, paper_zine, pen_hatch, radial_print, radial_rays, riso_four, riso_teal, scope_film, selective_teal, selective_warm, sepia_print, stencil, stipple_news, stipple_portrait, swirl_grain, thermal_fax, vhs_tracking, woodcut_ink, woodcut_red.
