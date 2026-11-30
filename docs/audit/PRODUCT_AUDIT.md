# PRODUCT AUDIT — Dither Studio

Дата: 30.11.2026. Аудит по исходному коду и запуску, а не по README.
Версия в `ditherstudio/version.py`, ветка `main`, коммит-база `ad0ff5c`.

## 1. Что проверено

| Область | Как проверено |
|---|---|
| Ядро обработки | чтение `ditherstudio/core/*`, прогон `pytest` (661 passed) |
| Эффекты | `EFFECTS` из `core/effects/__init__.py` — **31** эффект, 6 категорий |
| Палитры | `core/palettes.py` — **13** встроенных + адаптивная + своя |
| Пресеты | `core/presets.py` — **20** встроенных + пользовательские (JSON на диске) |
| Экспорт | `core/image.py`, `core/formats.py`, `core/renderer.py` |
| Проекты | `core/project.py` (ZIP v2), `core/autosave.py` |
| CLI | `ditherstudio/cli.py` — `render`, `batch`, `presets`, `effects`, `selftest`, `uismoke`, `gui` |
| Desktop GUI | `ditherstudio/gui/*`, offscreen-скриншоты `docs/screenshot-*.png` |
| Web | `docs/app/*`, Node-тесты, `tools/web_smoke.py`, `tools/web_mask_check.py` |
| CI | `.github/workflows/ci.yml` (pytest, Node, Chromium smoke) |

## 2. Реальное состояние функций

| Функция | Статус | Доказательство | Проблемы |
|---|---|---|---|
| 31 эффект (дизеринг, растр, retro, glitch, искажение, цвет) | Fully implemented | `core/effects/*`, `tests/test_effects.py` (43 теста), golden-тесты | Нет SVG-ориентированных и «pattern»-эффектов; Halftone — 4 алгоритма |
| Pipeline шагов | Fully implemented | `core/pipeline.py`, `tests/test_pipeline.py` | — |
| Слои шага: opacity + 6 blend | Fully implemented | `core/pipeline.py::blend_arrays` | — |
| Маски шага и маска холста | Fully implemented | `core/mask.py`, `gui/mask_editor.py`, `docs/app/pro.js` | Только rect/ellipse/poly |
| Палитры (13 + адаптивная + своя hex-строка) | Implemented with limitations | `core/palettes.py` | Нет импорта/экспорта GPL/ASE, нет редактора палитры |
| Пресеты (20 + свои) | Implemented with limitations | `core/presets.py` | Нет категорий/тегов/импорта-экспорта паков в GUI |
| Raster-экспорт PNG 8/16, TIFF 8/16, JPEG, WebP, BMP | Fully implemented | `core/image.py`, `tests/test_export.py` | 16 бит — контейнер поверх float32; ICC только sRGB |
| **SVG / векторный экспорт** | **Not implemented** | нет ни одного `svg`-писателя в `core/` (только строки иконок в web) | Ключевой разрыв с конкурентом |
| PDF/EPS | Not implemented | — | Требует отдельного решения |
| Effect Explorer с превью | Not implemented | `PROJECT_STATUS.md`: «Превью эффектов не генерируются»; библиотека — список | Нет миниатюр, нет живого превью эффекта до добавления |
| Batch | Fully implemented | `core/batch.py`, `tests/test_batch.py`, CLI `batch` | Последовательно, без параллелизма |
| `.dstudio` v2, автосейв, восстановление | Fully implemented | `core/project.py`, `core/autosave.py`, `tests/test_project.py` | Нет версионирования схемы сверх v2 |
| CLI | Implemented with limitations | `cli.py`, `tests/test_cli.py` (6) | Нет SVG, нет JSON-отчёта, нет `--quiet/--verbose` |
| Сравнение до/после | Partially | `gui/preview.py`, `stage_bar` — «Сравнить» с подвижной границей; web `compare` | Нет side-by-side, blink, difference |
| Фокус-режим, панели, undo/redo | Fully implemented | `main_window.py`, `tests/test_gui.py` | История — снимки pipeline, не изображений (это правильно) |
| Цветовой конвейер | Implemented with limitations | `core/image.py::_apply_icc` — конверсия в sRGB при чтении, вывод sRGB | Нет Display P3 / AdobeRGB / CMYK-профилей; 8-бит на входе web |
| Производительность 4K | Implemented with limitations | `benchmarks/`, кэш превью | Нет тайлов; 4K CMYK ≈ 18 с |
| Web-версия | Fully implemented (паритет 31 эффект, маски, проекты) | `docs/app/*`, `tests/web/*`, Pages | 8-битный движок, полный рендер ≤24 Мп |
| Установщик | PARTIAL | `installer/*`, `DitherStudio-1.1.0-setup.exe` | Установка не проверена на чистой машине |
| Подпись кода | Not implemented | `tools/sign.ps1` | Нет сертификата |

## 3. Сильные стороны

1. Честная архитектура: ядро (`core/`) не зависит от GUI, GUI и CLI используют один и тот же рендер.
2. Тесты: 661 pytest + 6 Node-наборов + Chromium smoke; golden-тесты эффектов защищают от деградации.
3. Формат `.dstudio`: ZIP v2 со встроенным изображением, миграция v1, автосейв и восстановление.
4. Паритет desktop ↔ web по эффектам и параметрам, закреплённый `parity.test.cjs`.
5. Числовые параметры описаны декларативно (`core/params.py`), валидация на входе.
6. Безопасность данных: атомарная запись (`os.replace`), лимиты размера, файлы не покидают машину в web.

## 4. Ключевые продуктовые разрывы

| # | Разрыв | Влияние | Приоритет |
|---|---|---|---|
| 1 | Нет векторного экспорта (SVG) | Нельзя в печать, трафарет, лазер, вышивку — главный сценарий конкурента | P0 |
| 2 | Нет живых превью эффектов и пресетов | Пользователь не видит результат до добавления; библиотека «слепая» | P0 |
| 3 | Нет сравнения side-by-side / blink / difference | Сложно оценивать варианты | P1 |
| 4 | Палитры нельзя импортировать/экспортировать, нет редактора | Нельзя перенести палитру из брендбука | P1 |
| 5 | Пресеты без категорий/тегов/паков | Библиотека не масштабируется | P1 |
| 6 | Нет CMYK-профилей и P3 | Печатный сценарий ограничен | P2 |
| 7 | Нет тайловой обработки | 8K-изображения только через превью | P2 |
| 8 | Нет pattern/bitmap-эффектов (crosshatch, dot grid, line grid) | Часть спроса на «битмап» не закрыта | P1 |

## 5. Выводы

Продукт технически зрелый для статичных изображений: ядро, pipeline, маски, проекты и
тесты в хорошем состоянии. Главные пробелы — не «качество кода», а **продуктовые
сценарии**: векторный вывод, визуальный выбор эффектов и управление библиотеками
палитр/пресетов. Именно они дают наибольший прирост ценности на единицу работы, поэтому
реализация начинается с SVG (STAGE 1), затем Effect Explorer (STAGE 3) и экосистема
пресетов/палитр (STAGE 4).
