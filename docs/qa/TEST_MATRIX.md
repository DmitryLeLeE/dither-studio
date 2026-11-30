# TEST MATRIX

Состояние на 30.11.2026, после STAGE 1 (векторный экспорт).
Данные получены прогоном `pytest` и `node --test` в этом репозитории.

## Python (pytest) — 687 тестов

| Файл | Тестов | Что проверяет |
|---|---|---|
| `tests/test_svg_export.py` | **26** | геометрия контуров и дыр, точность площади, `pixel`-серии, `min_region`, `shape`-круги, валидация опций, лимиты, атомарная запись, маска холста в SVG, CLI (`svg`, отчёт, отказ от перезаписи), отсутствие вложенного растра |
| `tests/test_effects.py` | 43 | каждый эффект: значения, крайние случаи, детерминизм |
| `tests/test_wave_mask.py` | 17 | маски шага, редактор маски, волна |
| `tests/test_canvas_mask.py` | 9 | маска холста в ядре, проекте, пресетах, рендерере |
| `tests/test_gui.py` | 24 | окно, страницы, удаление шага, маска холста в GUI, диалог SVG и фоновый `SvgManager`, экспорт |
| `tests/test_image_io.py` | 13 | чтение/запись, 16 бит, ICC/DPI/EXIF |
| `tests/test_tint.py` | 13 | глобальный тон |
| `tests/test_pipeline.py` | 12 | шаги, порядок, кэш, ошибки |
| `tests/test_color.py` | 11 | палитры, адаптивная палитра, цветовые преобразования |
| `tests/test_batch.py` | 10 | пакетно: имена, отчёт, отмена, ошибки |
| `tests/test_export.py` | 10 | форматы, качество, атомарность |
| `tests/test_project.py` | 10 | `.dstudio` v1/v2, миграция, повреждённые файлы |
| `tests/test_edge_cases.py` | 10 | 1×1, прозрачность, крайние параметры |
| `tests/test_layers.py` | 9 | прозрачность и режимы смешивания |
| `tests/test_params.py` | 8 | нормализация и валидация параметров |
| `tests/test_renderer.py` | 8 | превью/полный рендер, масштаб |
| `tests/test_cli.py` | 6 | CLI subprocess: версия, списки, рендер, batch, selftest |
| `tests/test_presets.py` | 6 | встроенные и пользовательские пресеты |
| `tests/test_theme.py` | 6 | токены темы, контраст |
| `tests/test_i18n.py` | 5 | переводы RU/EN, отсутствие «сырых» ключей |
| `tests/test_autosave.py` | 3 | автосейв и восстановление |
| `tests/test_regression.py` | 2 | golden-снимки эффектов |

## JavaScript (node --test) — 6 наборов

| Файл | Что проверяет |
|---|---|
| `tests/web/algorithms.test.cjs` | 19 проверок алгоритмов web-версии |
| `tests/web/layers.test.cjs` | слои, маски, маска холста (24) |
| `tests/web/codec.test.cjs` | кодеки PNG/TIFF/JPEG/WebP |
| `tests/web/project.test.cjs` | `.dstudio` v2, `global_mask` |
| `tests/web/parity.test.cjs` | паритет эффектов/пресетов desktop ↔ web |
| `tests/web/tint.test.cjs` | тон в браузере |

## Браузерные проверки (Playwright/Chromium)

| Инструмент | Что проверяет |
|---|---|
| `tools/web_smoke.py` | загрузка, пайплайн, сравнение, экспорт, проект, мобильные листы |
| `tools/web_mask_check.py` | страница «Маска», композит, «Обвести», удаление шага (1440 и 390) |
| `tools/svg_visual_check.py` | SVG в Chromium против растра: 0,00 % для `region --simplify 0` и `pixel` |

## Пробелы покрытия (осознанно не закрыты в этом этапе)

1. Нет визуальной регрессии по эффектам на наборе «портрет/пейзаж/архитектура/шум» — только golden-снимки значений.
2. Нет тестов на 6K/8K (тайловой рендер ещё не реализован).
3. SVG-экспорт в GUI не имеет теста, потому что в GUI ещё нет кнопки (CLI+API покрыты).
4. Цветовые профили (Display P3/AdobeRGB/CMYK) не тестируются — не реализованы.
