# Dither Studio Web — baseline перед 2.5.0

Дата аудита: 04.12.2026.
Репозиторий: `E:\WORK\Studio`, ветка `main`, HEAD `563154d` (`test(web): ждать готовности кнопки экспорта и объяснять отказ`).
Незакоммиченные файлы пользователя на момент аудита — четыре `.patch` в корне:
`dither-studio-cleanup.patch`, `dither-studio-cleanup-part2.patch`, `dither-studio-ui-part3.patch`,
`web-csp-optional.patch`. Они не читались, не правились и в работу не включались.

Все числа ниже получены из кода, а не из документации: реестр эффектов и палитр — `docs/app/algorithms.js`,
пресеты и темы — `docs/app/app.js`, форматы — модули экспорта, тесты — `tests/web/*.test.cjs`.
Сводка собирается скриптом `tools/docs_facts.cjs` (файл `docs/WEB_FACTS.md` генерируется, руками не правится).

## 1. Фактические счётчики (baseline)

| Показатель | Значение | Источник |
|---|---:|---|
| Эффекты (web) | 35 | `const effects` в `algorithms.js` |
| Категории эффектов | 7 | `const categories` |
| Пресеты (web) | 32 | `const PRESETS` в `app.js` |
| Палитры дизеринга | 13 | `const PALETTES` |
| Режимы смешивания | 6 | `BLEND_MODES` + `BLEND_KEYS` в `project.js` |
| Типы масок | 4 | `rect`, `ellipse`, `poly`, `group` |
| Форматов экспорта | 7 + разделение | PNG, JPEG, TIFF, WebP, BMP, PDF, SVG + CMYK/RGB-пластины |
| Модулей в `index.html` | 27 | теги `<script src>` |
| Файлов веб-тестов | 26 | `tests/web/*.test.cjs` |
| Тестовых случаев (node) | 65 pass / 0 fail | `node --test "tests/web/*.test.cjs"` |

Категории: Дизеринг (5), Растр (5), Узор (2), Retro (11), Glitch (7), Цвет (4), Distort (1).
Только в вебе: 3 эффекта (`color.levels`, `pattern.chars`, `pattern.crosshatch`) и 12 пресетов.
Desktop-манифесты (`tests/web/desktop-effects.json`, `desktop-presets.json`) фиксируют 32 эффекта и 20 пресетов —
это регрессионный якорь паритета: любой новый веб-эффект обязан быть помечен `webOnly: true` и попасть в
`tests/web/web-only-effects.json`, иначе `tests/web/docs-facts.test.cjs` падает.

## 2. Карта архитектуры (как есть)

| Слой | Файл | Роль |
|---|---|---|
| Effect Registry | `docs/app/algorithms.js` (`const effects`) | id → `{name, category, description, params[], apply}`; параметры декларативные |
| Parameter Models | там же | `{key, label, type, default, min?, max?, step?, options?, hint?}`; `defaults()` / `normalizeParams()` |
| Processing Engine | там же | `apply(img, params, ctx)` → новый `{width, height, data}`; `ctx.scale` согласует превью и финал |
| Pipeline | там же `applyPipeline` | последовательные шаги, `enabled`, `opacity`, `blend`, `mask`, `onStep`, `startIndex` (кэш префиксов) |
| Mask alpha | там же `maskAlphaField` / `maskedStep` / `applyGlobalMask` | геометрия → `Float32Array` покрытия на кадр |
| Preview Renderer | `app.js` (`renderPreviewNow`, `scheduleRender`) | 1600 px превью, 900 px «быстрый» кадр, задержка 260 мс на качество |
| Final Renderer | `app.js` (`renderFullNow`, `exportImage`) | полный кадр, Web Worker с фолбэком в главный поток |
| Worker | `docs/app/worker.js` | импортирует `algorithms.js`; обмен `ImageData`, отмена по `generation` |
| Cache | `docs/app/cache.js` + `startIndex` | префиксы Pipeline: не пересчитывать шаги до изменившегося |
| Layer System | `app.js` (`state.pipeline`), `pro.js` (опции шага) | `opacity`, `blend`, включение, порядок, дублирование |
| Mask System | `masklib.js` (модель), `pro.js` (интерактив), `app.js` (сессии) | библиотека масок, привязка к шагу, маска холста |
| Project Serialization | `project.js` + `zip.js` | `.dstudio`, формат 2, ZIP с манифестом и исходником; v1 читается |
| Storage / Autosave | `storage.js`, `pro.js` | автосейв 30 с, восстановление после падения |
| Preset System | `app.js` (`PRESETS`), `presets-model.js`, `packs.js` | встроенные + пользовательские, паки, избранное |
| Palette System | `algorithms.js` (`PALETTES`), `palettes.js`, `palette-studio.js` | палитры дизеринга, извлечение из изображения, GPL |
| Timeline | `timeline.js` | keyframes, `ease` (linear/ease_in/ease_out/ease_in_out), loop, WebM через `MediaRecorder` |
| Export System | `codec.js`, `vector.js`, `pdf.js`, `separations.js`, `export-plan.js` | PNG/TIFF/BMP (+ чтение JPEG/WebP), SVG, PDF, пластины, матрица возможностей |
| UI Components | `app.js`, `pro.js`, `index.html` (892 строки) | оболочка 3.0, инспектор, Pipeline, диалоги |
| Design Tokens | `design.css` (:root, ~60 токенов), `modules.css` | Rose Quartz, графитовая подложка холста, шкала 4 px |

Ограничения движка, подтверждённые кодом:

- обработка 8-битная (`Uint8ClampedArray` на всём пути), 16 бит есть только в контейнере экспорта PNG/TIFF;
- маски — только геометрия (рамка, эллипс, контур, объединение); кисти и градиентов нет;
- `syncInspector()` физически перемещает DOM-узел параметров между панелями (узел один, панелей две);
- `app.css` (92 КБ) содержит стили прошлых поколений; актуальный слой — `design.css` + `modules.css`;
- Timeline не умеет GIF/APNG и не отменяет запись WebM на середине;
- ICC-профиль пишется только как метка `srgbICC`, управления профилями нет.

## 3. Проблемная матрица

Приоритеты: P0 — потеря данных или полная неработоспособность; P1 — сломан основной сценарий;
P2 — заметное ограничение UX/функциональности; P3 — полировка.

| # | Приоритет | Проблема | Где |
|---|---|---|---|
| B1 | P1 | Нет инструментов кадра: обрезки, поворота, отражения, изменения размера, перспективы. Пользователь не может кадрировать снимок, не выходя из студии | `docs/app/*` |
| B2 | P1 | Маски нельзя рисовать кистью и нет градиентных масок — локальная правка ограничена геометрией | `masklib.js`, `pro.js` |
| B3 | P1 | Нет цветокоррекции уровня «кривые» и «карта градиента» — цвет правится только тоном и дуотоном | `algorithms.js` |
| B4 | P2 | Каталог печатной графики узкий: есть растр и штриховка, нет стипплинга, ксилографии, гравюры, многоцветного ризо, фактуры бумаги, растекания краски | `algorithms.js` |
| B5 | P2 | Нет искажений оптики: дисторсии, закручивания, смещения по карте — категория Distort состоит из одного эффекта | `algorithms.js` |
| B6 | P2 | 13 палитр и 32 пресета мало для заявленных направлений (ризо, печать, ретро-консоли, кино) | `algorithms.js`, `app.js` |
| B7 | P2 | Пресеты не умеют предпросмотр на текущем изображении до применения (только живое превью эффекта в библиотеке) | `app.js` |
| B8 | P3 | Числа эффектов/пресетов/палитр в README, WEB.md и лендинге придётся синхронизировать после расширения каталога | `README.md`, `WEB.md`, `docs/index.html` |

Ни одна из проблем B1–B7 не является регрессией: это отсутствующие возможности, а не поломки.
Критических (P0) дефектов на baseline не обнаружено.

## 4. Проверки, выполненные до изменений

```
node tools/docs_facts.cjs --check     → docs/WEB_FACTS.md в порядке
node --test "tests/web/*.test.cjs"    → 65 pass, 0 fail (23.9 s)
git status --short                    → только четыре пользовательских .patch
```

Порядок работы и результаты по этапам — `docs/project/RELEASE_2_5_WORKLOG.md`.
