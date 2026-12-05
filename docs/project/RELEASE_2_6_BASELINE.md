# Dither Studio — baseline перед релизом 2.6.0

Дата аудита: 05.12.2026. Аудит выполнен в локальном клоне `E:\WORK\Studio` до
первых правок 2.6; публичные страницы не менялись.

## Git

| Что | Значение |
|---|---|
| Ветка | `main` |
| HEAD | `575b7ae` — `docs(project): публикация 2.5.0 — Release, About и прогон CI` |
| Рабочее дерево | чисто, кроме четырёх пользовательских `.patch` (untracked) |
| Пользовательские `.patch` | `dither-studio-cleanup.patch`, `dither-studio-cleanup-part2.patch`, `dither-studio-ui-part3.patch`, `web-csp-optional.patch` — не читать, не менять, не коммитить |

## Версии

| Продукт | Версия | Источник |
|---|---|---|
| Web | **2.5.0** | `docs/app/pro.js` (`const VERSION`) |
| Desktop (пакет `ditherstudio`) | 2.0.0 | `pyproject.toml`, `ditherstudio/version.py` |
| Windows-сборка | 1.1.0 | release `v1.1.0` |

Версии независимы: Web 2.6.0 не меняет Desktop и его ассеты.

## Фактические счётчики (из реестров кода)

| Показатель | Web | Источник |
|---|---:|---|
| Эффекты | **49** | `docs/app/algorithms.js` (`DSA.effectIds`) |
| Категории | **8** | `DSA.categories` |
| Встроенные пресеты | **53** | `docs/app/app.js` (`PRESETS`) |
| Палитры | **28** | `docs/app/algorithms.js` (`palettes`) |
| Node-тесты | **68 файлов** | `tests/web/*.cjs` |
| Python-тесты | **729** | `pytest --collect-only` (05.12.2026) |
| Final browser gate 2.5 | 105 проверок | `docs/project/RELEASE_2_5_FINAL_GATE_REPORT.md` |

Категории: Дизеринг (5), Растр (6), Печать (6), Узор (3), Retro (11), Glitch (7),
Цвет (7), Distort (4).

## Компоненты веб-приложения

| Слой | Файл | Назначение |
|---|---|---|
| Ядро алгоритмов | `algorithms.js` (4360 строк) | 49 эффектов, `applyPipeline`, `maskAlphaField`, палитры, blend |
| Приложение | `app.js` (7612) | состояние, превью, Pipeline, пресеты, маски, история, загрузка/сохранение |
| Профессиональный слой | `pro.js` (4408) | экспорт, batch, проект, маски на холсте, фокус, sheets |
| Проект `.dstudio` | `project.js`, `project-repair.js` | сериализация, миграции, починка |
| Маски | `masklib.js` | библиотека масок: rect/ellipse/poly/linear/radial/brush/group |
| Палитры | `palettes.js`, `palette-studio.js` | извлечение, пользовательские палитры, диалог Palette Studio |
| Пресеты | `presets-model.js`, `preset-gallery.js`, `packs.js` | канон пресета, галерея-плитки, паки |
| Timeline | `timeline.js` | кадры, видео |
| Transform | `transform.js` | кадрирование/поворот/перспектива |
| Экспорт | `codec.js`, `export-plan.js`, `pdf.js`, `vector.js`, `zip.js` | PNG/TIFF/PDF/SVG/ZIP, DPI, EXIF |
| Прочее | `compare.js`, `histogram.js`, `thumbs.js`, `storage.js`, `tint.js`, `separations.js`, `batch-model.js`, `cache.js`, `worker.js` | сравнение, гистограмма, миниатюры, хранилище, тонирование, сепарации, batch, кэш, Worker |

Данные: `state.sourceCanvas` (источник), `state.preview` (ImageData превью),
`state.pipeline` (шаги), `state.masks` (библиотека), `state.global` (маска холста),
история — снимки `{pipeline, masks, activeMaskId, maskEditMode}`.

## Что уже было в 2.5 (не дублировать в 2.6)

- Галерея пресетов считает миниатюры на кадре пользователя порциями (≈живой браузер пресетов без поиска/сравнения).
- Маски: brush-геометрия и градиенты есть в движке (`maskAlphaField`), на холсте
  правятся рамка/эллипс/полигон; кистевого рисования и ручек градиента в UI нет.
- Palette Studio: HEX/RGB/HSL, гармонии, сортировка, градиент 4K, JSON.
- 16-битный контейнер PNG/TIFF на экспорте, DPI, sRGB-профиль — без ICC-управления.

## Известные ограничения на входе в 2.6

1. Brush Mask и Gradient Mask: движок есть, полноценного рисования на холсте нет.
2. История Transform не хранится отдельной последовательностью.
3. Полного 16-bit pipeline нет (16 бит только на экспорте).
4. ICC color management отсутствует.
5. GIF/APNG не реализованы.
6. У палитр нет полноценного избранного/категорий (только пользовательские записи).
7. Мобильное поле поиска было ниже тап-таргета (исправлено в 2.5.1/UX-полировке — перепроверить).
8. `presets-model.test.cjs` один раз упал в параллельном прогоне `node --test tests/web/*.cjs`
   и прошёл отдельно и при повторе — флейк изоляции, зафиксирован в worklog.

## Проверки на момент аудита

| Проверка | Результат |
|---|---|
| `node --test tests/web/*.cjs` | 68/68 pass (второй прогон), 1 флейк в первом |
| `node tests/web/look-lab.test.cjs` | новый тест 2.6, PASS |
| `python tools/check_doc_counts.py` | расхождений нет (49 web / 53 preset) |
| `node tools/docs_facts.cjs` | WEB_FACTS.md обновлён |
| `pytest --collect-only` | 729 тестов |

## Что считается baseline для 2.6

- Ни одна существующая функция 2.5 не должна сломаться (49 эффектов, 53 пресета,
  28 палитр, Transform, экспорт, Timeline, batch, save/load, undo/redo).
- Новые модули 2.6 подключаются отдельными файлами и работают на существующем
  реестре эффектов и существующей модели масок, без параллельных подсистем.
- Формат `.dstudio` остаётся обратно совместимым; новые поля — только
  дополнительные и с безопасной миграцией.
