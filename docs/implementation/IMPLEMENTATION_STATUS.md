# Статус реализации

Обновлено: 29.11.2026. Ветка `main`, коммит `d6b19af`, тег и релиз `v1.0.0`, CI успешен.

## Этапы

| Stage | Статус | Доказательство |
|---|---|---|
| 0. Аудит и baseline | DONE | `docs/audits/PRODUCT_COMPLETION_AUDIT.md`; baseline 557 passed / 103,9 с; 18 Node |
| 1. Дизайн-система и UX | DONE | новые токены и QSS; `tests/test_theme.py` — все пары контраста проходят; StageBar больше не обрезает холст; QSplitter с сохранением; скриншоты розовой темы |
| 2. Сайт и презентация | DONE | 12 карточек «до/после» из реального движка (`docs/gallery/`, `tools/make_gallery.py`); розовый лендинг; мобильное меню без JS; `visual_check` PASS 390×844 и 1440×900 |
| 3. Проекты `.dstudio` | DONE | ZIP v2 + миграция v1; `tests/test_project.py`, `tests/test_autosave.py`, `tests/test_gui.py` (33 passed); recovery и недавние проекты |
| 4. Экспорт и цвет | DONE | 16-bit PNG/TIFF (собственные писатели), ICC sRGB, DPI, EXIF, resize, диалог; `tests/test_export.py` — 10 passed |
| 5. Производительность | DONE | `RenderCache` в рендере; `benchmarks/preview_cache.py`: повторный preview 0,016 с вместо 0,46 с, правка последнего шага 4,36× быстрее; полный benchmark 1080p/4K |
| 6. Pipeline: opacity/blend | DONE | `Step.opacity`, `Step.blend` (6 режимов), панель шага; `tests/test_layers.py`; маски — DEFERRED |
| 7. Новые алгоритмы | DEFERRED | вне 1.0, см. аудит §13 |
| 8. Desktop/Web parity | PARTIAL | таблица различий в `WEB.md`; 30/30 эффектов и 20/20 пресетов, но web без 16-bit/ICC/проектов/слоёв |
| 9. Установщик и release | PARTIAL | `.iss`, `build_installer.ps1`, `build_release.ps1`, `sign.ps1`; setup 1.0.0 собран и опубликован; установка на чистую Windows не проверена |
| 10. QA | DONE | 640 тестов собрано; 619 полный прогон до wave/mask, 235 точечных после; 19 Node; `visual_check` PASS 390/1440 |
| 11. Документация | DONE | README, PROJECT_STATUS, TESTING, WEB, PACKAGING, USER_GUIDE, CHANGELOG, отчёт |

## Пост-релизная полировка (29.11.2026, вторая итерация)

| Изменение | Статус | Доказательство |
|---|---|---|
| Одна розовая тема rose quartz | DONE | `THEMES` содержит только `pink`; старые настройки падают на неё; контраст в `test_theme.py` |
| `retro.film` (35 мм) | DONE | desktop `core/effects/retro.py` + web `algorithms.js`; 167 тестов эффектов, golden |
| 20 пресетов (+8) | DONE | Portra 400, Super 8, Neon Noir, Photocopy, Riso Pink, Thermal Camera, Blueprint, C64; 21 golden |
| Поиск пресетов | DONE | `PresetsPanel._search`, тест в `test_gui.py` |
| Розовый лендинг и 12 карточек | DONE | `docs/index.html`, `docs/gallery/`; `visual_check` PASS |
| Web-версия розовая | DONE | один CSS-набор, `data-theme="pink"`, 30 эффектов; Node 19 |

## Проверки, выполненные по ходу

- `pytest tests/test_autosave.py tests/test_project.py tests/test_gui.py -q` → 33 passed.
- `pytest tests/test_export.py -q` → 10 passed.
- `pytest tests/test_layers.py tests/test_pipeline.py tests/test_presets.py -q` → 27 passed.
- `tests/test_theme.py` — контраст всех пар, токены, QSS-плейсхолдеры, PNG-ассеты.
- `tools/check_version.py` → версии в `version.py`, `pyproject.toml`, `CHANGELOG.md` совпадают.
- `tools/build_installer.ps1 -SkipBuild` → setup 82,8 МБ, SHA-256; установка не проверена из-за блокировки setup средой.
- `visual_check docs/index.html` → PASS на 390×844 и 1440×900; мобильное меню открыто — тоже PASS.

## Изменённые области

- `ditherstudio/core`: `project.py`, `autosave.py`, `image.py`, `formats.py`, `pipeline.py`,
  `renderer.py`, `version.py`.
- `ditherstudio/gui`: `theme.py`, `library.py`, `main_window.py`, `preview.py`, `widgets.py`,
  `sidebar.py`, `dialogs.py`, `params_panel.py`, `worker.py`, `recent.py`.
- `docs`: лендинг, `site.css`, `site.js`, галерея, скриншоты, документы аудита/плана.
- `tools`: `make_gallery.py`, `screenshot_ui.py`, `build_installer.ps1`, `build_release.ps1`,
  `sign.ps1`, `check_version.py`; `installer/ditherstudio.iss`.

## Итоговые проверки

- `pytest -q` до wave/mask → **619 passed**, 226,23 с; после — 235 точечных passed, полный прогон не запускался по просьбе.
- Node `algorithms.test.cjs` + `tint.test.cjs` → 18 passed.
- `tests/test_export.py` → 10 passed; `tests/test_layers.py` + `test_pipeline.py` +
  `test_presets.py` → 27 passed; `test_autosave.py` + `test_project.py` +
  `test_gui.py` → 33 passed; `test_theme.py` → 6 passed.
- `benchmarks/benchmark.py` → 4 сценария 1080p/4K, CSV/JSON.
- `benchmarks/preview_cache.py` → 4,36× на правке хвоста.
- `visual_check` лендинга → PASS 390×844 и 1440×900; открытое меню — PASS.
- `tools/check_version.py` → версии совпадают.
- `tools/build_installer.ps1 -SkipBuild` → BLOCKED (exit 2), без фиктивного
  установщика.

## Что не сделано (честно)

1. Установщик собран (`release\DitherStudio-1.0.0-setup.exe`), но установка не проверена: среда блокирует запуск setup.
2. Подписи кода нет.
3. Установка ZIP/установщика на чистую Windows не проверялась; `selftest`/
   `uismoke` упакованного exe прошли на этой машине.
4. CI 46250004882 прошёл; зависимость actions от Node 20 — предупреждение.
5. Adobe-проверка 16-bit/ICC не выполнялась.
6. Маски шагов и тайловый 100% > 24 Мп — DEFERRED.
7. Yliluoma/void-and-cluster и английская локализация — DEFERRED.
