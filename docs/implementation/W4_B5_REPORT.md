# W4-B.5: Финальный отчёт по структуре репозитория и документации

> Дата: 2026-12-09
> Завершающий этап серии **W4** (`W4-A`, `W4-B.1`, `W4-B.2`, `W4-B.3`, `W4-B.4`, `W4-B.5`).

---

## 1. Финальная структура репозитория и назначение каталогов

| Каталог | Назначение | Отслеживаемых файлов | Объём | Статус |
|---|---|---|---|---|
| `docs/app/` | **Web-приложение (`2.6.0`)**: HTML, 4 CSS, 43 JS-модуля | 48 | 2.32 МБ | Активный продуктивный код (GitHub Pages) |
| `ditherstudio/` | **Windows Desktop (`2.0.0`)**: Python core, PySide6 GUI, CLI | 67 | 0.78 МБ | Активный продуктивный код (вне периметра правок W4) |
| `docs/` (корень) | Лендинг (`index.html`), автогенерируемые `EFFECTS.md` / `WEB_FACTS.md`, медиа | 33 | 11.07 МБ | Активный сайт и справочники |
| `docs/launch/` | Промо-лендинг запуска (EN/RU) | 70 | 12.11 МБ | Активный промо-раздел |
| `docs/implementation/` | Архитектурная карта (`W4_*`), отчёты `W2_S0..S8`, индекс `README.md` и уникальные визуальные доказательства | 655 | 90.92 МБ | Справочный/исторический (дедуплицирован) |
| `docs/archive/` | Архив отчётов фаз (`phases/`) и редизайнов (`reports/`) + `README.md` | 10 | 0.19 МБ | Исторический архив |
| `docs/qa/`, `docs/audit/`, `docs/audits/`, `docs/project/` | Сводки QA и проектные заметки (`docs/qa/*.png, *.webp` в `.gitignore`) | 48 | 0.83 МБ | Исторические отчёты |
| `tools/` | Активные скрипты сборки, CI, QA (`browser_launch.py` и др.) и генерации фактов | 41 | 0.42 МБ | Активная инфраструктура |
| `tools/archive/` | Одноразовые этапные и устаревшие скрипты + `README.md` | 17 | 0.53 МБ | Исторический архив (исключён из CI path-фильтров) |
| `tests/web/` | Unit- и контрактные тесты Web (57 `*.test.cjs`, 127 тестов) + 4 JSON-фикстуры | 62 | 0.73 МБ | Активные тесты (`npm run test:unit`) |
| `tests/` (корень, `golden/`, `fixtures/`) | Pytest-тесты Desktop и эталонные изображения | 50 | 0.56 МБ | Активные тесты Desktop |
| `.github/` | CI (`ci.yml`), сборка Windows (`release.yml`), шаблоны issues | 7 | 0.03 МБ | Активная оркестрация |

---

## 2. Актуальная документация и разделение Web / Desktop

- **Точки входа:** `README.md` (EN), `README_RU.md` (RU).
- **Для разработчиков:** `DEVELOPMENT.md` (архитектура, установка, 4 тестовых уровня, команды `package.json`, CI, чек-лист).
- **Web (`2.6.0`, тег `web-v2.6.0`):** `WEB.md`, `docs/WEB_FACTS.md`, `docs/EFFECTS.md`, `docs/VECTOR_EXPORT.md`, `docs/PERFORMANCE.md`, `docs/EFFECT_EXPLORER.md`.
- **Windows Desktop (`2.0.0` в коде, публичный релиз `v1.1.0`):** `ARCHITECTURE.md`, `ALGORITHMS.md`, `PACKAGING.md`, `USER_GUIDE.md`, `docs/RELEASES/1.1.0.md`, `docs/RELEASES/2.0.0.md`.
- **Общие сведения:** `PROJECT_STATUS.md`, `TESTING.md`, `CHANGELOG.md`, `LICENSE.txt`, `THIRD_PARTY_NOTICES.md`.
- **Навигация по истории и архитектуре:** `docs/implementation/README.md`, `docs/archive/README.md`, `tools/archive/README.md`.

---

## 3. Состояние Sources of Truth и Git Hygiene

- **Эффекты (63 Web / 32 Desktop), категории (9), палитры (28):** `docs/app/algorithms.js` и `ditherstudio/core/effects.py` → проверяются автоматически `gen_effects_doc.cjs --check`, `docs_facts.cjs --check` и `check_doc_counts.py`.
- **Пресеты (99 Web / 20 Desktop):** `const PRESETS` в `docs/app/app.js` (проверяется жёстко в `e1-effects-presets-qa.test.cjs` и `docs_facts.cjs --check`).
- **Версия Desktop (`2.0.0`):** `ditherstudio/version.py` → сверяется `check_version.py` с `pyproject.toml` и `CHANGELOG.md`.
- **Релизные ссылки:** `tools/release_links.cjs` → проверяется `check_release_links.cjs`.
- **Git hygiene:** `.venv/`, `.tmp/`, `__pycache__/`, `node_modules/`, `dist/`, `build/`, `release/`, `docs/qa/*.png`, `marketing/launch/video/*.mp4` надёжно исключены в `.gitignore`; история Git не переписывалась.
- **Относительные ссылки в Markdown:** исправлены ссылки в `W2_S0_REPORT.md`..`W2_S8_REPORT.md`, `W2_UX_UI_ARCHITECTURE.md` (на `tools/archive/w2_ux_audit.py` и сохранённые оригиналы скриншотов) и `docs/archive/phases/WEB_PHASE_2_REPORT.md`.

---

## 4. Количественное сравнение: W4-A (до) vs W4-B.5 (после)

| Показатель | W4-A (до) | W4-B.5 (после) | Изменение |
|---|---|---|---|
| **Файлов в Git (`git ls-files`)** | 1 655 | 1 351 | **−304 файла** (до добавления `W4_B5_REPORT.md`) |
| **`docs/implementation/`** | 964 файла / 137.75 МБ | 655 файлов / 90.92 МБ | **−309 файлов / −46.83 МБ** (−313 дублей скриншотов) |
| **Активный `tools/`** | 58 файлов / 1.33 МБ | 41 файл / 0.42 МБ | **−17 файлов** перенесены в `tools/archive/` |
| **Конфликты CSS-свойств** | 556 (500 + 56) | 19 (14 + 5) | **−537 (−96.6%)** |
| **Мёртвые CSS-селекторы** | 28 | 0 | **−28** |
| **Объём `docs/app/app.css`** | 92 299 байт | 63 975 байт | **−28 324 байт (−30.7%)** |
| **Дубли ключей i18n** | 84 (63 точных + 21 конфликт) | 0 | **−84 (−100%)** |
| **Дубли `wait_for_server` в `tools/`** | 11 | 1 (`browser_launch.py`) | **−10** |
| **Unit-тесты (`tests/web/*.test.cjs`)** | 118 (99 пресетов = silent no-op) | **127** (99 пресетов + 9 Undo/Redo) | **+9 тестов**, устранены фиктивные assertions |

---

## 5. Результаты финальной проверки (п. 11)

| Проверка | Результат | Примечание |
|---|---|---|
| `npm run test:unit` (`DITHER_STUDIO_PYTHON=D:\Python311\python.exe`) | **127 passed, 0 failed** | Включает `undo-redo.test.cjs` и `e1-effects-presets-qa.test.cjs` |
| `npm run qa:docs` / `npm run qa:links` | **PASS** | `WEB_FACTS.md`, `EFFECTS.md` и ссылки в порядке |
| `D:\Python311\python.exe -m ruff check .` | **PASS** | 0 ошибок |
| `check_version.py` / `check_doc_counts.py` | **PASS** | `2.0.0` и `32 / 63 / 20 / 99` согласованы |
| `npm run test:browser:smoke` (`web_smoke.py`) | **PASS** | `browser smoke: OK` |
| `web_phase2_check.py` | **20 passed, 0 failed** | — |
| `web_phase3_check.py` | **21 passed, 0 failed** | — |
| `web_phase4_check.py` | **71 passed, 0 failed, 0 skipped** | — |
| `web_phase5_check.py` | **123 ok, 0 FAIL, 0 skip** | — |
| `web_phase6_check.py --skip-live` | **76 passed, 0 failed, 0 skipped** | `--skip-live`: локальная проверка дерева до деплоя на Pages |
| Responsive audit на 11 размерах (`w2_ux_audit.py`) | **Не перезапускался в B.5** | В W4-B.5 активные UI/CSS/JS не менялись; подтверждён в W4-B.3 (**11/11 PASS**) |
| GitHub Pages build | **Готов (без шага сборки)** | Присутствуют `docs/.nojekyll`, `docs/index.html`, `docs/app/index.html` |

---

## 6. Изменённые/созданные файлы на этапе W4-B.5 и ограничения

- **Созданы:** `docs/archive/README.md`, `tools/archive/README.md`, `docs/implementation/README.md`, `docs/implementation/W4_B5_REPORT.md`.
- **Обновлены:** `docs/implementation/W4_ARCHITECTURE_MAP.md`, `docs/implementation/W4_CLEANUP_PLAN.md`, `DEVELOPMENT.md`, `docs/implementation/W2_S0_REPORT.md`..`W2_S8_REPORT.md`, `docs/implementation/W2_UX_UI_ARCHITECTURE.md`, `docs/archive/phases/WEB_PHASE_2_REPORT.md`.
- **Известные ограничения:** локальное `.venv` пользователя требует пересоздания (`setup.ps1`) для починки бинарника Pillow `_imaging`; размер `.git` не уменьшался, так как история Git не переписывалась; `D:\Python311\python.exe` используется для локальных прогонов через `DITHER_STUDIO_PYTHON`.
