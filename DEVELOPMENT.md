# Руководство разработчика Dither Studio

Этот документ описывает структуру репозитория, настройку окружения, тестовые уровни и ежедневный рабочий процесс для **Dither Studio**.

---

## 1. Архитектура репозитория

Репозиторий содержит два независимых приложения с общим форматом проекта `.dstudio` (v2):

- `docs/app/` — **Web-приложение (`2.6.0`)**: статический Vanilla JS (43 модуля, IIFE/UMD), HTML и 4 CSS-файла без шага сборки, публикуется на GitHub Pages из `main /docs`.
- `ditherstudio/` — **Windows Desktop (`2.0.0`)**: Python >= 3.11, PySide6, NumPy, Pillow, Numba (`core/`, `gui/`, `cli.py`).
- `docs/` — лендинг, промо-страницы `docs/launch/`, автогенерируемые `docs/EFFECTS.md` и `docs/WEB_FACTS.md`, а также архив исторических отчётов в [`docs/archive/`](docs/archive/README.md) и индекс архитектуры в [`docs/implementation/`](docs/implementation/README.md).
- `tests/` — тесты Desktop (`pytest`) и `tests/web/` (57 `*.test.cjs` + эталонные JSON-фикстуры паритета).
- `tools/` — активные скрипты сборки, CI, QA и генерации фактов; исторические одноразовые скрипты вынесены в [`tools/archive/`](tools/archive/README.md).

---

## 2. Требования к окружению

- **Node.js 22+** (для `node --test`, `tools/docs_facts.cjs`, `tools/gen_effects_doc.cjs`, `tools/check_release_links.cjs`).
- **Python 3.11+** (для `pytest`, `ruff`, локального веб-сервера и Playwright QA-скриптов).
- **Браузер для локального QA (Windows):** системный Microsoft Edge (`tools/browser_launch.py` автоматически использует `channel="msedge"`, без скачивания Chromium). На Linux/CI используется готовый контейнер `mcr.microsoft.com/playwright/python`.

---

## 3. Первоначальная установка

### Для разработки Web и QA

1. Убедитесь, что установлены `node` (v22+) и `python` (3.11+).
2. Для браузерных проверок нужен Python-пакет `playwright` (и `pillow` для ряда проверок):
   ```powershell
   python -m pip install playwright pillow
   ```
3. Устанавливать Chromium отдельно на Windows не требуется (используется установленный Microsoft Edge). Если Edge отсутствует, браузер ставится вручную:
   ```powershell
   npm run setup:browsers
   ```

### Для разработки Windows Desktop

```powershell
powershell -ExecutionPolicy Bypass -File .\setup.ps1
```

Скрипт создаст `.venv`, установит зависимости из `requirements.txt` и проверит импорты (`numpy`, `PIL`, `numba`, `PySide6`, `pytest`, `psutil`).

> Если локальный `.venv` повреждён или нужно указать конкретный интерпретатор для кросс-проверок `.dstudio` в `tests/web/project.test.cjs`, задайте переменную окружения:
> ```powershell
> $env:DITHER_STUDIO_PYTHON = "D:\Python311\python.exe"
> ```

---

## 4. Запуск Web локально

Файлы `docs/app/` нельзя открывать по `file://` из-за Web Worker и CORS. Запустите локальный сервер:

```powershell
npm run serve:web
```

Приложение будет доступно по адресу `http://127.0.0.1:8000/app/`.

---

## 5. Тестовые уровни и команды

### Unit-тесты (Web) и проверка фактов

Быстрые тесты логики (эффекты, пресеты, `.dstudio`, Undo/Redo, Timeline, Motion, Audio, i18n, композитинг, маски, цветоуправление) + проверка консистентности документации и ссылок:

```powershell
npm run test:unit
```

Отдельные проверки документации и релизных ссылок:

```powershell
npm run qa:docs     # Проверка docs/WEB_FACTS.md и docs/EFFECTS.md
npm run qa:links    # Офлайн-проверка релизных ссылок
```

### Browser Smoke (обязательная быстрая проверка)

Проверяет загрузку приложения, холст, библиотеку, Pipeline, сравнение, тон, экспорт, `.dstudio`, мобильные шторки и отсутствие ошибок консоли:

```powershell
npm run test:browser:smoke
```

### Полный Browser Suite (Functional + Visual)

Последовательно запускает все 12 активных браузерных проверок (`web_smoke`, `web_phase1..6_check`, `web_mask_check`, `web_mask_edit_check`, `web_ui_check`, `web_export_exif_check`, `svg_visual_check`):

```powershell
npm run test:browser:full
```

### Responsive / A11y Audit

Проверка адаптивной вёрстки (десктоп и мобильные разрешения `390×844` / `375×812`), доступности, Web Worker и кэша:

```powershell
npm run qa:responsive
```

Для снятия метрик и скриншотов на всех 11 контрольных разрешениях (`1920×1080` .. `360×800`, `844×390`) можно запустить архивный аудит:

```powershell
python tools/archive/w2_ux_audit.py --root . --out .tmp/ux-audit
```

### Тесты Desktop и линтер

```powershell
ruff check .
python -m pytest -q
```

---

## 6. Исторические инструменты и архив

- `tools/archive/` — одноразовые приёмочные и этапные скрипты (`web_2_5_*`, `web_2_6_*`, `browser_*_qa.cjs`, `w2_ux_audit.py`, `web_visual_states.py`, `web_qa_sweep.py`, `web_cache_check.py`). Не входят в CI.
- `docs/archive/` — архивные отчёты прошлых фаз (`WEB_PHASE_1..6_REPORT.md`, `REDESIGN_REPORT_2.3.md`, `DESIGN_REFRESH.md`, `FINAL_REPORT.md`).

---

## 7. Как работает GitHub Actions

- **`.github/workflows/ci.yml`** (запускается на `push` в `main` и `pull_request`):
  - `changes` — определяет затронутые пути; изменения в `tools/archive/` не запускают тяжёлые `browser` и `desktop` джобы.
  - `version` — сверяет `ditherstudio/version.py`, `pyproject.toml` и `CHANGELOG.md` (`tools/check_version.py`).
  - `lint` — запускает `ruff check .`.
  - `desktop` — прогоняет `pytest -q` и `tools/check_doc_counts.py` на `windows-latest` (если менялся Desktop).
  - `web` — прогоняет `node --test "tests/web/*.test.cjs"` и `tools/check_release_links.cjs` (офлайн и `--live`).
  - `browser` — прогоняет все 12 браузерных проверок в контейнере `mcr.microsoft.com/playwright/python:v1.53.0-noble` (если менялся Web).
- **`.github/workflows/release.yml`** — ручной `workflow_dispatch` для сборки Windows `.exe` / ZIP через PyInstaller и расчёта `SHA256SUMS.txt`.

---

## 8. Чек-лист перед коммитом

1. Проверить `git status` и `git diff` (убедиться, что нет временных файлов, скриншотов из `.tmp/` или секретов).
2. При правках Web JS/CSS/HTML:
   - `npm run test:unit`
   - `npm run test:browser:smoke`
   - `npm run qa:responsive` (если затронуты вёрстка или стили)
3. При правках Python / `tools/`:
   - `ruff check .`
   - `python tools/check_version.py` и `python tools/check_doc_counts.py` (если менялись версии или состав эффектов/пресетов).
4. При изменении реестров `algorithms.js`, `PRESETS` или тестов `tests/web/*.test.cjs` — обновить факты командой `node tools/docs_facts.cjs` (и при необходимости `node tools/gen_effects_doc.cjs`).
