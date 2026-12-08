# W1.1 — Оптимизация запуска Playwright и устранение повторной установки браузеров

Дата: 08.12.2026

## 1. Первопричина повторной установки

1. **В CI (`.github/workflows/ci.yml`)** job `Browser smoke (Chromium)` работал на временном `ubuntu-latest` без контейнерного образа с предзагруженными браузерами и на каждом запуске выполнял:
   - `python -m pip install playwright numpy pillow` (без кэша и без образа);
   - `python -m playwright install --with-deps chromium` (полное скачивание Chromium, `chromium-headless-shell`, `ffmpeg` и установка системных пакетов через `apt-get`);
   - запуск всех 12 браузерных скриптов даже на коммитах, меняющих только документацию (`README.md`, `LICENSE.txt`, `docs/launch/`).
2. **Локально на Windows** отсутствовали `package.json` и единый launcher для браузера:
   - в скриптах `tools/web_*.py` и `tools/svg_visual_check.py` запуск был продублирован вручную (`%LOCALAPPDATA%\ms-playwright\chromium-*` или голый `playwright.chromium.launch()`, требующий скачивания `chromium_headless_shell`);
   - уже установленный в системе **Microsoft Edge** не использовался.

## 2. Какие команды вызывали установку

- `.github/workflows/ci.yml` → шаг `Install Playwright`:
  - `python -m pip install --upgrade pip`
  - `python -m pip install playwright numpy pillow`
  - `python -m playwright install --with-deps chromium`
- Локально при попытке запустить `tools/web_a11y_check.py` / `tools/svg_visual_check.py` без скачанного кэша `ms-playwright` Playwright требовал `playwright install`.

## 3. Сделанные изменения

1. **[tools/browser_launch.py](file:///e:/WORK/Studio/tools/browser_launch.py)** — единый launcher для всех браузерных скриптов:
   - на Windows использует уже установленный системный **Microsoft Edge** (`channel="msedge"`), при отсутствии Edge проверяет существующий локальный кэш `ms-playwright` без автоскачивания, а если ничего нет — выводит понятную инструкцию для ручной установки;
   - на Linux / CI запускает предзагруженный Chromium;
   - поддерживает переопределение через `--chromium`, `DITHER_STUDIO_BROWSER_PATH` и `DITHER_STUDIO_BROWSER_CHANNEL`.
2. **Обновлены все 12 браузерных проверок** (`web_smoke.py`, `web_phase1_check.py`, `web_mask_check.py`, `web_mask_edit_check.py`, `web_ui_check.py`, `web_phase2_check.py`, `web_phase3_check.py`, `web_phase4_check.py`, `web_export_exif_check.py`, `web_phase5_check.py`, `web_phase6_check.py`, `svg_visual_check.py`) для использования `launch_browser()`.
3. **[tools/run_browser_suite.py](file:///e:/WORK/Studio/tools/run_browser_suite.py)** — последовательный раннер расширенной браузерной приёмки без установки браузеров.
4. **[package.json](file:///e:/WORK/Studio/package.json)** — разделение задач на независимые команды:
   - `npm run test:unit` — юнит-тесты и проверки фактов/ссылок без браузера;
   - `npm run test:browser:smoke` — быстрый smoke test (`tools/web_smoke.py`) на системном Edge;
   - `npm run test:browser:full` — расширенная проверка всех 12 браузерных сценариев;
   - `npm run setup:browsers` — отдельная ручная команда установки Chromium при необходимости.
5. **[.github/workflows/ci.yml](file:///e:/WORK/Studio/.github/workflows/ci.yml)**:
   - добавлен job `changes`, отключающий тяжёлые `browser` и `desktop` джобы для doc-only изменений (`README*`, `LICENSE.txt`, `docs/launch/`, `docs/implementation/` и др.);
   - job `browser` переведён на официальный контейнер **`mcr.microsoft.com/playwright/python:v1.53.0-noble`** с предзагруженными Python, Playwright и системными зависимостями Chromium — `playwright install --with-deps chromium` полностью удалён.

## 4. Как запускать тесты

```powershell
# 1. Быстрые unit-тесты и проверка документации (без браузера)
$env:DITHER_STUDIO_PYTHON = 'D:\Python311\python.exe'
npm run test:unit

# 2. Быстрый локальный Browser Smoke Test (на системном Microsoft Edge)
npm run test:browser:smoke

# 3. Полная браузерная приёмка (12 скриптов)
npm run test:browser:full

# 4. Ручная установка Playwright Chromium (только если нужно на чистой машине без Edge)
npm run setup:browsers
```

*(На Windows убедитесь, что Python с установленным пакетом `playwright` находится в `PATH`, например `D:\Python311`.)*

## 5. Время этапов до и после изменений

| Этап | До (CI run `48090019030` / зависший `48092444548`) | После (локально с Edge / CI контейнер) |
|---|---|---|
| Установка npm-зависимостей | не используется (`0s`) | не используется (`0s`, нет `node_modules`) |
| Установка Playwright + скачивание браузера + системные deps | `53.0s` (успешный run) / **> 20 мин зависание** (`48092444548`) | **0s** локально (Edge `158.0.4370.61`), в CI только `pip install numpy pillow` в готовом образе `v1.53.0-noble` |
| Локальный Browser Smoke (`web_smoke.py`) | требовал ручного `--chromium` или падал без `chromium_headless_shell` | **24.39s** (запуск 1) / **21.99s** (запуск 2) |
| Полная браузерная приёмка (12 скриптов) | запускалась на каждый push, включая правки `README.md` (~6.5 мин тестов + установка) | пропускается на doc-only правках; запускается только при изменениях `docs/app/`, `tests/web/`, `tools/` |

## 6. Результаты двух последовательных запусков (`npm run test:browser:smoke`)

Оба запуска выполнены подряд на локальной машине (Windows 10/11, системный Microsoft Edge `158.0.4370.61`, `D:\Python311\python.exe`):

- **Первый запуск**: `exit=0`, общее время **`24.39s`** (`initial canvas: 1200x800`, `library counter: 63 effects`, `pipeline: 4 steps`, `export: 24302 bytes`, `project: 323757 bytes`, `mobile: bottom sheets OK`, `browser smoke: OK`). Скачивание браузеров и `npm ci` не выполнялись.
- **Второй запуск**: `exit=0`, общее время **`21.99s`**, все проверки `browser smoke: OK`. Повторная установка браузеров и зависимостей не выполнялась.
- **Unit-тесты (`npm run test:unit`)**: `118 pass, 0 fail` (`7.82s`) + `docs_facts.cjs`, `gen_effects_doc.cjs`, `check_release_links.cjs` — `PASS`.

## 7. Ограничения окружения

- GitHub-hosted раннеры (`ubuntu-latest`) по своей природе эфемерны (создаются заново на каждый job). Использование официального образа `mcr.microsoft.com/playwright/python:v1.53.0-noble` решает проблему скачивания Chromium и установки `apt`-зависимостей, однако `docker pull` самого образа и лёгкий `pip install numpy pillow` выполняются на стороне инфраструктуры GitHub Actions (проверка реального времени нового CI-прогона возможна только после `git push` по отдельному разрешению).
- На локальной машине в `PATH` по умолчанию должен присутствовать Python с установленным пакетом `playwright` (в данной среде — `D:\Python311\python.exe`).

## 8. Финальный аудит перед публикацией (W1.1.1)

### Подтверждённая совместимость версий
- Локальный Python-пакет: `playwright==1.53.0` (`D:\Python311\python.exe`).
- Контейнер CI: `mcr.microsoft.com/playwright/python:v1.53.0-noble` — наличие тега `v1.53.0-noble` подтверждено напрямую в Microsoft Container Registry (`https://mcr.microsoft.com/v2/playwright/python/tags/list`).
- В шаге `Install Python test helpers (no browser download)` устанавливаются только `numpy pillow` (`--no-cache-dir`); пакет `playwright` не переустанавливается и не обновляется поверх версии контейнера, `playwright install` полностью отсутствует.

### Проверки CI и локальной архитектуры
- **Фильтр путей `changes` в `.github/workflows/ci.yml`**: дополнен `docs/i18n.js` (подключается из `docs/app/index.html`), проверено отсутствие PCRE-конструкций в `grep -E` для совместимости с Ubuntu runner.
- **Все 12 браузерных скриптов** используют `launch_browser()` из `tools/browser_launch.py`.
- **Обработка отсутствия Edge**: проверено модульно с замоканным отсутствием Edge и локального кэша — выбрасывается `RuntimeError` с инструкцией, скачивание Chromium не запускается.
- **`ruff check`** по всем 14 новым и изменённым Python-файлам — `All checks passed!`.
- **`npm run test:unit`** — `118 pass, 0 fail` (`8.15s`), `docs_facts.cjs --check`, `gen_effects_doc.cjs --check`, `check_release_links.cjs` — `PASS`.
- **Финальные два последовательных запуска `npm run test:browser:smoke`** (системный Microsoft Edge `158.0.4370.61`, после финальной правки):
  - **Запуск 1**: `exit=0`, **`22.48s`**, `browser smoke: OK`.
  - **Запуск 2**: `exit=0`, **`23.32s`**, `browser smoke: OK`.

### Остаточные риски до реального запуска GitHub Actions
- Фактическое время `docker pull` образа `mcr.microsoft.com/playwright/python:v1.53.0-noble` и выполнение всех 12 шагов внутри контейнера в инфраструктуре GitHub Actions не могут быть измерены локально до выполнения `git push` (по отдельному разрешению).
- На GitHub-hosted runner с `container:` `GITHUB_WORKSPACE` и `127.0.0.1` порты локальных серверов `serve_web.py` работают внутри одного контейнера; потребуется однократная проверка реального CI-прогона после публикации.

### Список изменённых и новых файлов

**Изменённые:**
- `.github/workflows/ci.yml`
- `tools/web_smoke.py`
- `tools/web_phase1_check.py`
- `tools/web_mask_check.py`
- `tools/web_mask_edit_check.py`
- `tools/web_ui_check.py`
- `tools/web_phase2_check.py`
- `tools/web_phase3_check.py`
- `tools/web_phase4_check.py`
- `tools/web_export_exif_check.py`
- `tools/web_phase5_check.py`
- `tools/web_phase6_check.py`
- `tools/svg_visual_check.py`

**Новые:**
- `package.json`
- `tools/browser_launch.py`
- `tools/run_browser_suite.py`
- `docs/implementation/PLAYWRIGHT_EXECUTION_OPTIMIZATION.md`
