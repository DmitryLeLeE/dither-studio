# W4-C: Финальный акт приёмки архитектурной очистки Dither Studio

> Дата: 2026-12-09
> Ветка: `main` (локальный `HEAD` перед добавлением этого акта: `c04dfca`, +21 коммит поверх `origin/main`)
> Итоговый статус: **READY WITH LIMITATIONS**

---

## 1. Состояние Git и список коммитов W4 (без `push`)

- **Ветка:** `main` (история Git не переписывалась, теги и релизы не изменялись, `push` не выполнялся).
- **Общий diff относительно `origin/main` (на `c04dfca`):** `398 files changed, 1952 insertions(+), 1421 deletions(-)`.
- **Список коммитов W4-B.1–W4-B.5:**
  1. `47b0713` — `fix(tests): make preset coverage assertions real`
  2. `2ff7ada` — `fix(ui): resolve verified CSS cascade conflicts`
  3. `6865bf6` — `chore(docs): archive legacy QA evidence`
  4. `0b264f9` — `chore(tools): separate active and historical scripts`
  5. `084ffa2` — `refactor(i18n): remove verified duplicate keys`
  6. `562c9d3` — `docs: reconcile project facts and packaging information`
  7. `e919ac7` — `docs: add W4-B.1 cleanup report`
  8. `0323567` — `refactor(app): remove obsolete DOM and compatibility paths`
  9. `48cab5f` — `refactor(i18n): resolve remaining semantic key collisions`
  10. `6f3c282` — `docs: add W4-B.2 consolidation report`
  11. `df19215` — `refactor(css): consolidate cascade and component ownership`
  12. `8dae5b8` — `fix(tools): extend start-screen wait window in web_smoke`
  13. `e7959f8` — `test(history): add undo redo unit coverage`
  14. `1a4fa9a` — `fix(timeline): use openDock on initial timeline mount`
  15. `49aefb7` — `docs: add W4-B.3 CSS and Undo/Redo report`
  16. `d1accef` — `refactor(qa): consolidate active browser tooling`
  17. `ea0fea8` — `ci: exclude tools/archive from workflow path filters`
  18. `8cf3254` — `docs(dev): add development workflow guide`
  19. `6b4ce36` — `docs: add W4-B.4 tooling and QA report`
  20. `e221507` — `docs: fix archived links and add repository indexes`
  21. `c04dfca` — `docs: finalize W4 architecture map and W4-B.5 report`

---

## 2. Результаты полной последовательной проверки (п. 3)

| № | Проверка | Результат | Примечание |
|---|---|---|---|
| 1 | `npm run test:unit` (`DITHER_STUDIO_PYTHON=D:\Python311\python.exe`) | **PASS (127/127)** | Включает 99 пресетов (`e1-effects-presets-qa.test.cjs`) и 9 тестов Undo/Redo (`undo-redo.test.cjs`) |
| 2 | `npm run qa:docs` | **PASS** | `docs/WEB_FACTS.md` и `docs/EFFECTS.md` согласованы с кодом |
| 3 | `npm run qa:links` | **PASS** | Офлайн-проверка релизных ссылок пройдена |
| 4 | `D:\Python311\python.exe -m ruff check .` | **PASS** | 0 ошибок по всему репозиторию |
| 5 | `D:\Python311\python.exe tools/check_version.py` | **PASS** | Desktop `2.0.0` согласован (`version.py`, `pyproject.toml`, `CHANGELOG.md`) |
| 6 | `D:\Python311\python.exe tools/check_doc_counts.py` | **PASS** | `desktop 32, web 63, desktop presets 20, web presets 99` |
| 7 | `npm run test:browser:smoke` (`tools/web_smoke.py`) | **PASS** | `browser smoke: OK` |
| 8 | `D:\Python311\python.exe tools/web_phase2_check.py` | **PASS (20/20)** | Layout, инспектор, шторки, 0 ошибок консоли |
| 9 | `D:\Python311\python.exe tools/web_phase3_check.py` | **PASS (21/21)** | Маски, Undo/Redo, сравнение эффектов, параметры |
| 10 | `D:\Python311\python.exe tools/web_phase4_check.py` | **PASS (71/71)** | Пресеты, `.dstudio`, палитры, пачка, Timeline, SVG |
| 11 | `D:\Python311\python.exe tools/web_phase5_check.py` | **PASS (123/123)** | Десктоп/мобильные (390/375 px), a11y, RU/EN, worker, кэш |
| 12 | `D:\Python311\python.exe tools/web_phase6_check.py --skip-live` | **PASS (76/76)** | E2E сценарии без живого URL (до публикации на Pages) |
| 13 | Desktop `pytest` suite | **NOT VERIFIED** | В `D:\Python311` отсутствует `PySide6`; в локальном `.venv` повреждён `PIL._imaging` DLL |
| 14 | CSS consistency audit (`audit_css_metrics.cjs`) | **PASS** | **19** конфликтов свойств (было 556), 0 мёртвых селекторов |
| 15 | GitHub Pages (`docs/`) | **PASS (готов)** | `docs/.nojekyll`, `docs/index.html`, `docs/app/index.html` на месте, шаг сборки не требуется |

---

## 3. Проверка отсутствия регрессий и актуальной архитектуры

- **Сохранённая функциональность (VERIFIED):** 63 эффекта, 99 пресетов, 28 палитр, 12 blend modes, оба редактора палитр (`palette-studio.js` в инспекторе + `palette-lab.js` в Studio 2.6), маски и Boolean operations, группы, Color Management, Timeline Dock, Motion Engine, Audio Engine, WebM export, `.dstudio` (проверено в `project.test.cjs` через `D:\Python311\python.exe`), Undo/Redo.
- **Сравнение с W4-A:**
  - Файлов в `git ls-files`: `1 655` → `1 354` (с учётом новых индексов и отчётов); `docs/implementation/`: `137.75 МБ` → `90.92 МБ` (−313 точных дублей).
  - Активный `tools/`: `58` → `41` файл (+ `17` в `tools/archive/`), устранены 10 дублей `wait_for_server`.
  - CSS-конфликты: `556` → `19` (−96.6%), `app.css` уменьшен на 30.7%.
  - Дубли i18n: `84` → `0`.
  - Unit-тесты: `118` (с фиктивной проверкой пресетов) → `127` (с реальной проверкой 99 пресетов и 9 тестами Undo/Redo).
- **Навигация нового разработчика:** `README.md` / `README_RU.md` → `DEVELOPMENT.md` → `docs/implementation/README.md` (плюс `docs/archive/README.md` и `tools/archive/README.md`).

---

## 4. Остаточные проблемы и обоснование статуса

- **Единственное ограничение:** локальный прогон Desktop `pytest` (`NOT VERIFIED` из-за отсутствия `PySide6` в `D:\Python311` и битого `PIL._imaging` в `.venv`). Код `ditherstudio/` в рамках W4 не изменялся, а CI workflow (`desktop` job на `windows-latest`) проверит его автоматически после push.
- **Статус:** **`READY WITH LIMITATIONS`** — Web-приложение, тесты, документация, инструменты и CI полностью готовы к публикации (`git push`).
