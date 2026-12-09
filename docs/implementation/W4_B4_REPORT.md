# W4-B.4: Отчёт о консолидации инструментов, зависимостей и QA-инфраструктуры

> Дата: 2026-12-09
> База: `W4_ARCHITECTURE_MAP.md`, `W4_LEGACY_AUDIT.md`, `W4_CLEANUP_PLAN.md`, `W4_B1_REPORT.md`, `W4_B2_REPORT.md`, `W4_B3_REPORT.md`

---

## 1. Карта активных инструментов `tools/` (41 файл)

| Категория | Файлы | Точка запуска | Зависимости | Статус |
|---|---|---|---|---|
| **QA-инфраструктура** | `browser_launch.py`, `run_browser_suite.py`, `serve_web.py`, `web_qa.py` | Импортируются браузерными тестами / `npm run test:browser:full`, `serve:web` | Python 3.11+, Playwright (для `browser_launch.py`) | **Active** (объединён `wait_for_server`) |
| **Browser Smoke & Functional** | `web_smoke.py`, `web_phase1_check.py`, `web_phase2_check.py`, `web_phase3_check.py`, `web_phase4_check.py`, `web_phase6_check.py`, `web_mask_check.py`, `web_mask_edit_check.py`, `web_ui_check.py`, `web_export_exif_check.py`, `svg_visual_check.py` | `.github/workflows/ci.yml`, `run_browser_suite.py`, `npm run test:browser:*` | Python 3.11+, Playwright, Pillow (часть проверок) | **Active** |
| **Visual / Responsive & A11y** | `web_phase5_check.py`, `web_a11y_check.py` | `ci.yml` / `npm run qa:responsive` / локальный аудит `axe-core` | Playwright, `node_modules/axe-core` (для `web_a11y_check.py`) | **Active** |
| **CI Consistency & Docs** | `check_version.py`, `check_doc_counts.py`, `check_release_links.cjs`, `release_links.cjs`, `docs_facts.cjs`, `gen_effects_doc.cjs` | `ci.yml`, `npm run test:unit`, `qa:docs`, `qa:links` | Node 22+ / Python 3.11+ | **Active** |
| **Build & Release (Desktop)** | `build_exe.ps1`, `build_installer.ps1`, `build_release.ps1`, `launcher.py`, `refresh-checksums.ps1`, `sign.ps1`, `make_assets.py`, `make_icon.py`, `make_ui_assets.py` | `.github/workflows/release.yml` / локальная сборка Windows | PowerShell, PyInstaller, Inno Setup, Pillow | **Active** |
| **Dev Utilities & Media** | `make_gallery.py`, `make_golden.py`, `screenshot_ui.py`, `web_landing_shots.py`, `export_media.py`, `color_core_bench.cjs`, `d1_2_color_bench.cjs`, `capture_launch_media.cjs`, `record_real_demo.cjs` | Ручной запуск при разработке и обновлении медиа | Node / Python / FFmpeg (через `FFMPEG_PATH` / `PATH`) | **Active** |

### Консолидация браузерного QA
- В `tools/browser_launch.py` добавлена единая функция `wait_for_server(port, timeout=20.0, path="/app/")` с `urllib.request.ProxyHandler({})` — это устранило **11 дублирующих реализаций** в `web_smoke.py` и `web_*_check.py` и решило проблему сбоев за прокси `HTTP_PROXY`/`HTTPS_PROXY`.
- В `tools/web_smoke.py` удалён локальный дубль `dismiss_start_screen` (используется `tools.web_qa.dismiss_start_screen`) и мёртвый `_find_chromium`.
- В `tools/record_real_demo.cjs` удалён жёстко зашитый локальный путь `E:\video\ffmpeg\bin\` (заменён на `process.env.FFMPEG_PATH || 'ffmpeg'` и `FFPROBE_PATH || 'ffprobe'`).

---

## 2. Архив инструментов `tools/archive/` (17 файлов)

- **Исторические приёмки и аудиты фаз:** `browser_d1_3_check.cjs`, `browser_d1_4_qa.cjs`, `browser_e1_qa.cjs`, `browser_launch_qa.cjs`, `w2_ux_audit.py` (использовался в W4-B.3 для 11 разрешений), `web_2_5_check.py`, `web_2_5_gallery.py`, `web_2_5_gate.py`, `web_2_6_final_look_palette.py`, `web_2_6_final_mask_project.py`, `web_2_6_final_ui.py`, `web_2_6_gate.py`, `web_ux3_check.py`, `web_ux_final_check.py`.
- **Устаревшие / дублирующие:** `web_visual_states.py` (привязан к `2.3-*.png`), `web_qa_sweep.py`, `web_cache_check.py` (дублирует `tests/web/cache.test.cjs`).
- **Проверка:** ни один из 17 файлов не вызывается из `ci.yml`, `release.yml`, `package.json` или активных скриптов.

---

## 3. Структура тестовых уровней

1. **Unit (`tests/web/*.test.cjs`, `npm run test:unit`):** 57 файлов, **127 тестов** (включая 99 пресетов и 9 тестов Undo/Redo) + проверка фактов (`docs_facts.cjs --check`, `gen_effects_doc.cjs --check`, `check_release_links.cjs`). Длительность полного прогона: **~12.4 с**.
2. **Browser Smoke (`npm run test:browser:smoke`):** `tools/web_smoke.py` — загрузка, холст, библиотека, Pipeline, сравнение, тон, экспорт, `.dstudio`, мобильные шторки, консоль.
3. **Browser Functional (`npm run test:browser:full`):** последовательный запуск 12 скриптов (`web_phase1..6_check`, `web_mask*`, `web_ui_check`, `web_export_exif_check`, `svg_visual_check`) без повторной установки браузера.
4. **Visual / Responsive (`npm run qa:responsive`):** `tools/web_phase5_check.py` (десктоп + 390/375 px, a11y, worker, кэш) и опционально `tools/archive/w2_ux_audit.py` для 11 разрешений.

---

## 4. Команды `package.json`

Сохранены все 4 существующие команды и добавлены 4 понятные команды для ежедневной работы:
- `test:unit`, `test:browser:smoke`, `test:browser:full`, `setup:browsers` (без изменения семантики);
- `qa:docs` (`docs_facts.cjs --check && gen_effects_doc.cjs --check`);
- `qa:links` (`check_release_links.cjs`);
- `qa:responsive` (`python tools/web_phase5_check.py`);
- `serve:web` (`python tools/serve_web.py --port 8000`).

---

## 5. Аудит Python-окружения и зависимостей

- **`requirements.txt` и `pyproject.toml`:** содержат минимальные зависимости Desktop (`numpy>=1.26,<3`, `pillow>=10.2`, `numba>=0.59`, `PySide6>=6.6`, `pytest>=8.0`, `psutil>=5.9`) + `ruff>=0.6` в `[project.optional-dependencies] dev`. Зависимости Web QA (`playwright==1.53.0`) намеренно не смешаны с Desktop и ставятся отдельно в `ci.yml` (внутри контейнера `playwright/python:v1.53.0-noble`).
- **Диагностика `.venv`:** установлено, что в `D:\Python311\python.exe` (Python 3.11.9, Pillow 13.0.0) `PIL._imaging` импортируется штатно; в локальной папке `.venv` (тоже Python 3.11.9, Pillow 13.0.0) повреждена загрузка `_imaging.cp311-win_amd64.pyd` (отсутствует `pillow.libs` / битая установка). Код проекта не менялся ради обхода локального `.venv` — в `DEVELOPMENT.md` документирована переменная `DITHER_STUDIO_PYTHON`.

---

## 6. Изменения CI (`.github/workflows/ci.yml`)

- В job `changes` для `run_browser` и `run_desktop` исключён каталог `^tools/archive/` (`grep -v '^tools/archive/'`), чтобы изменения архивных скриптов не запускали 30-минутный браузерный контейнер и 25-минутную сборку Windows. Все реальные проверки и версии контейнера сохранены.

---

## 7. Документация для разработчика

- Создан `DEVELOPMENT.md` (архитектура, требования, установка, локальный запуск Web, 4 тестовых уровня, архивные инструменты, схема GitHub Actions, чек-лист перед коммитом).
- В `README.md` и `README_RU.md` добавлены ссылки на `DEVELOPMENT.md`.

---

## 8. Результаты проверок

| Проверка | Результат |
|---|---|
| `npm run test:unit` (`DITHER_STUDIO_PYTHON=D:\Python311\python.exe`) | **127 passed, 0 failed** (~12.4 с) |
| `npm run qa:docs` | **PASS** (`WEB_FACTS.md` и `EFFECTS.md` в порядке) |
| `npm run qa:links` | **PASS** (offline checks passed) |
| `D:\Python311\python.exe -m ruff check .` | **All checks passed!** (0 ошибок) |
| `D:\Python311\python.exe tools/check_version.py` | **PASS** (`2.0.0` согласован) |
| `D:\Python311\python.exe tools/check_doc_counts.py` | **PASS** (`32 / 63 / 20 / 99`) |
| `D:\Python311\python.exe tools/web_smoke.py` | **PASS** (`browser smoke: OK`) |
| `D:\Python311\python.exe tools/web_phase2_check.py` | **20 passed, 0 failed** (без сброса `HTTP_PROXY`) |

---

## 9. Список коммитов (без `push`)

1. `d1accef` — `refactor(qa): consolidate active browser tooling`
2. `ea0fea8` — `ci: exclude tools/archive from workflow path filters`
3. `8cf3254` — `docs(dev): add development workflow guide`

---

## 10. Оставшиеся проблемы

- Локальное `.venv` пользователя требует пересоздания (`setup.ps1`) для починки бинарника Pillow `_imaging`.
- Обязательства по `package-lock.json` / `requirements.lock`: `node_modules/` используется только локально для опционального `axe-core`, поэтому `package-lock.json` не создавался.
