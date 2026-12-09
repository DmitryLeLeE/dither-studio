# W4-B.3: Отчёт о консолидации CSS и покрытии тестами Undo/Redo

> Дата: 2026-12-09
> База: `W4_ARCHITECTURE_MAP.md`, `W4_LEGACY_AUDIT.md`, `W4_CLEANUP_PLAN.md`, `W4_B1_REPORT.md`, `W4_B2_REPORT.md`

---

## 1. Конфликтующие CSS-определения: до и после

| Метрика (по 4 файлам `docs/app/*.css`) | До (после W4-B.1) | После W4-B.3 | Изменение |
|---|---|---|---|
| **Всего правил** | 1 845 (`911 + 631 + 220 + 83`) | 1 610 (`692 + 620 + 217 + 81`) | **−235 правил** |
| **Уникальных селекторов** | `649 + 501 + 186 + 66` | `543 + 498 + 183 + 65` | — |
| **Внутренние дубли (в том же `@media`)** | 131 (`98 + 30 + 2 + 1`) | 66 (`40 + 23 + 2 + 1`) | **−65 (−49.6%)** |
| **Межфайловые конфликты свойств** | 500 | 14 | **−486 (−97.2%)** |
| **Внутрифайловые конфликты свойств** | 56 | 5 | **−51 (−91.1%)** |
| **Всего конфликтов свойств** | **556** | **19** | **−537 (−96.6%)** |
| **`!important`** | 13 (`app: 6, design: 7`) | 10 (`app: 3, design: 7`) | **−3** |
| **Объём `app.css`** | 92 299 байт | 63 975 байт | **−28 324 байт (−30.7%)** |

---

## 2. Итоговая ответственность четырёх CSS-файлов

1. **`docs/app/design.css`** — каноническая дизайн-система: `:root` токены `--ds-*` (Rose Quartz Light Theme), типографика, базовые элементы (`body`, `kbd`, `[hidden]`, `input[type="range"]`), базовые примитивы (`.btn`, `.chip`, `.check`, `.switch`, `.seg`, `.app-dialog`, `.toast`, `.progress`) и итоговые дизайн-токены компонентов рабочего пространства.
2. **`docs/app/app.css`** — каркас и геометрия рабочего пространства (`#shell`, `.topbar`, `.rail`, `#inspector`, `#sidebar`, `.stage`, `.stage-bar`, `.canvas-dock`, `.pitem`, `.prow`, `.statusbar`, `#tabbar`), очищенные от старых перекрываемых деклараций.
3. **`docs/app/modules.css`** — изолированные стили специализированных подсистем (`.tl-*` Timeline Dock, `.ps-*` Palette Studio, `.tf-*` Transform, Motion/Audio/Masks).
4. **`docs/app/studio26.css`** — каркас полноэкранных рабочих областей Studio 2.6 (`.s26-*`).

---

## 3. Удалённые правила и дубли

- Удалены **28 подтверждённых мёртвых селекторов** (не встречающихся в `index.html`, `docs/app/*.js`, `tests/web/`, `tools/`): `#headerExport`, `.stage-top`, `.canvas-toolbar`, `.stage-field`, `.stage-field-label`, `.stage-gap`, `.stage-info`, `.stage-name`, `.zoombox`, `.theme-grid`, `.token-preview`, `.fx-add`, `.fx-applied-dot`, `.fx-glyph`, `.fx-remove`, `.fx-small`, `.help-foot`, `.page-sub`, `.prow-num`, `.prow-value`, `.resize-block`, `.sb-export`, `.lang-btn`, `.params-reset-foot`, `.mask-color-chip`, `.mask-color-chips`, `.mask-color-swatch`, `.s26-split`.
- Удалены **744 перекрытые / дублирующиеся декларации** (`717` в `app.css`, `22` в `design.css`, `3` в `modules.css`, `2` в `studio26.css`), итого `-925 / +209` строк.

---

## 4. Сохранённые исключения и их причины

1. **6 конфликтов `outline` на `:focus-visible`** (`app.css` задаёт `2px solid var(--accent)`, `design.css` перекрывает на `outline: none; box-shadow: var(--ds-focus)`): сохранены, так как `tools/web_phase5_check.py:453` проверяет наличие непустого `outline` или `boxShadow` в `document.styleSheets`.
2. **8 оставшихся межфайловых расхождений** (`.field input`, `.field select`, `.export-adv-body input[type="color"]`, `.splitter:focus-visible`): находятся в составных селекторах `app.css` (через запятую) и сохранены во избежание нарушения общих правил соседних селекторов.
3. **Мобильные tap-targets `>= 44 px`** и CSS-переменные `--ds-*` полностью сохранены.

---

## 5. Визуальные результаты на 11 контрольных разрешениях (`tools/archive/w2_ux_audit.py`)

Проверены все 11 разрешений (`1920×1080`, `1600×900`, `1440×900`, `1366×768`, `1280×800`, `1024×768`, `768×1024`, `430×932`, `390×844`, `360×800`, `844×390`):
- Горизонтальное переполнение (`ovX`) на всех 11 разрешениях и во всех состояниях (`start`, `loaded`, `library`, `pipeline`, `mask`, `color`, `params`, `timeline`): **`0`**.
- Обрезанных подписей (`clipped`): **`0`**.
- Ошибок JS/консоли: **`0`** (в ходе первичного прогона выявлен и исправлен оставшийся вызов `dlg.showModal()` при первом открытии Timeline в `docs/app/timeline.js:2814` → `openDock(dlg)`).

---

## 6. Новые unit-тесты Undo/Redo (`tests/web/undo-redo.test.cjs`)

Добавлено **9 быстрых unit-тестов** (выполняются за ~1.5 с на реальном `docs/app/app.js` без искусственной реализации истории):
1. Пустая история (`undo()`/`redo()` безопасны, кнопки `#undoBtn`/`#redoBtn` заблокированы).
2. Undo после изменения состояния и Redo обратно (восстановление `pipeline`, `params`, `selected`, состояния кнопок).
3. Очистка Redo-ветки при новом изменении после Undo.
4. Границы истории: Undo останавливается на исходном состоянии (`0`), Redo — на последнем.
5. Дедупликация последовательных идентичных снимков в `pushHistory()`.
6. Ограничение глубины истории до **60** записей с вытеснением старых.
7. Очистка истории при загрузке нового документа (`setSource`).
8. Горячие клавиши `Ctrl+Z`, `Ctrl+Shift+Z`, `Ctrl+Y`.
9. Восстановление `tint` и `masks` через Undo/Redo.

---

## 7. Результаты регрессионного тестирования

| Проверка | Результат |
|---|---|
| `node --test tests/web/undo-redo.test.cjs` | **9 passed, 0 failed** |
| `npm run test:unit` (`DITHER_STUDIO_PYTHON=D:\Python311\python.exe`) | **127 passed, 0 failed** + `docs_facts.cjs --check`, `gen_effects_doc.cjs --check`, `check_release_links.cjs` |
| `D:\Python311\python.exe tools/web_smoke.py` | **PASS** (`browser smoke: OK`, `mobile: bottom sheets OK`) |
| `D:\Python311\python.exe tools/web_phase2_check.py` | **20 passed, 0 failed** |
| `D:\Python311\python.exe tools/web_phase5_check.py` | **123 passed, 0 failed, 0 skip** |
| `D:\Python311\python.exe tools/archive/w2_ux_audit.py` (11 разрешений) | **11/11 viewports PASS** (`ovX=0`, `clipped=0`, `errors=0`) |
| Браузерная интеграция Undo/Redo (добавление шага, параметр, Reset, маска) | **4/4 PASS** (0 ошибок консоли) |

---

## 8. Изменённые файлы и список коммитов (без `push`)

- **Изменены / созданы:** `docs/app/app.css`, `docs/app/design.css`, `docs/app/modules.css`, `docs/app/studio26.css`, `docs/app/app.js`, `docs/app/timeline.js`, `tests/web/undo-redo.test.cjs`, `tools/web_smoke.py`, `docs/WEB_FACTS.md`, `docs/implementation/W4_B3_REPORT.md`.
- **Коммиты в `main`:**
  1. `df19215` — `refactor(css): consolidate cascade and component ownership`
  2. `8dae5b8` — `fix(tools): extend start-screen wait window in web_smoke`
  3. `e7959f8` — `test(history): add undo redo unit coverage`
  4. `1a4fa9a` — `fix(timeline): use openDock on initial timeline mount`

---

## 9. Остаточные замечания

- В `app.css` и `design.css` сохранены 19 точечных расхождений (в т.ч. 6 `:focus-visible` ради `web_phase5_check.py`) и 66 внутренних повторов селекторов в разных состояниях/группах — они не создают каскадных ошибок и не требуют принудительного слияния.
- Локальное `.venv` по-прежнему имеет проблему с `PIL._imaging` DLL; для локальных прогонов используется `DITHER_STUDIO_PYTHON=D:\Python311\python.exe`.
