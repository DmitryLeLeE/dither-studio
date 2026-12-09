# W4-B.1: Отчёт о критических исправлениях и безопасной очистке репозитория

> Дата: 2026-12-09
> База: `W4_ARCHITECTURE_MAP.md`, `W4_LEGACY_AUDIT.md`, `W4_CLEANUP_PLAN.md`
> Принцип: удаление только подтверждённых дублей и мёртвого кода, сохранение функциональности и Rose Quartz дизайна, без перезаписи истории Git и без смены версий.

---

## 1. Исправленные проблемы P0 и P1

### P0: Исправлен фиктивный тест пресетов (`tests/web/e1-effects-presets-qa.test.cjs`)
- **Было:** `const presets = DSA.presets || ... || []` возвращал `[]`, из-за чего проверка пресетов в `if (presets.length > 0)` молча пропускалась.
- **Сделано:** Добавлена функция `loadWebPresets()`, извлекающая реальный объект `PRESETS` из `docs/app/app.js` (с жёстким `assert` при отсутствии). Теперь тест проверяет ровно **99 пресетов**, уникальность ключей, наличие `label`/`name` и `category`, непустые `steps`, валидность каждого `effectId` через `DSA.hasEffect()`, допустимость каждого параметра относительно `DSA.defaults(effectId)`, а также наличие всех записей из `tests/web/web-only-presets.json`.
- **Побочная находка:** Выявлено, что часть пресетов (например `fine_technical_pen`) задают `name` вместо `label`; проверка учитывает `p.label || p.name`.

### P1: Устранены подтверждённые CSS-конфликты (`docs/app/design.css`)
Проверены конфликты между `app.css` и `design.css` без объединения 4 CSS-файлов и с сохранением дизайна Rose Quartz:
1. **Восстановлены мобильные tap-targets >= 44 px (`<= 900px`):** в `design.css:1658-1748` исправлены перебивавшие `app.css` значения `34–40 px` на `44 px` для `.topbar-actions .btn`, `.histbox .icon-btn`, `.stage-bar .check`, `.bar-field`, `.stage-select`, `.mask-select`, `.stage-bar .chip.tiny`, `.btn.tiny`, `.page-act`, `.page-act.back`, `.tb-btn`, `.zoom-value`, `.mode-seg .seg-btn`.
2. **Доступность `#langBtn` на узких экранах:** удалено правило `#langBtn { display: none !important; }` из `@media (max-width: 560px)` (`design.css:1814`), так как кнопка переключения языка находится внутри меню `#sidebar`.
3. **Порядок `@media` и `safe-area-inset-bottom`:** `@media (max-width: 560px)` перенесён **до** `@media (max-width: 360px)`, чтобы правила 360 px не перебивались; для `.toast` возвращён `env(safe-area-inset-bottom, 0px)`.

---

## 2. Решение по редакторам палитр (P1)

Проведено сравнение `docs/app/palette-studio.js` и `docs/app/palette-lab.js`:

| Критерий | `palette-studio.js` (`DSA_PALETTE_STUDIO`, 418 строк) | `palette-lab.js` (`DSA_PALETTE_LAB`, 2671 строка) |
|---|---|---|
| **Назначение** | Компактный модальный редактор палитры конкретного шага | Полноэкранная студия работы с палитрами (Studio 2.6) |
| **Точка входа** | `app.js:7203` (кнопка «Редактор палитры» в инспекторе шага) + fallback в `start-screen.js:1551` | `start-screen.js:1549`, Command Palette, меню Studio 2.6 |
| **Поддерживаемые операции** | Редактирование RGB/HEX/HSL, гармонии, случайная палитра, сортировка | Извлечение из кадра (median cut / k-means в Lab), квантование с дизерингом, предпросмотр на кадре, гармонии, слияние близких цветов, сортировка |
| **Импорт / экспорт** | Импорт/экспорт JSON, **экспорт 4K градиента PNG (3840×2160)** | Импорт/экспорт **GPL, JSON, CSS** |
| **Состояние** | Локальный временный массив + возврат через `onApply(nextColors)` | Постоянное хранилище в `localStorage` + применение ко всему Pipeline |
| **Зависимости и UI** | Нулевые зависимости, `<dialog id="paletteStudioDialog" class="app-dialog ps-dialog">` | Интеграция с `DSSTUDIO.openWorkspace({ size: 'full' })`, `DSAPP`, канвас предпросмотра |
| **API** | `open(initialColors, onApply)` | `open()` (без `onApply` callback) |

**Решение:** оба редактора решают **разные задачи** и не являются полными дублями. `palette-studio.js` оставлен как быстрый callback-редактор палитры шага и экспортёр 4K-градиента, а `palette-lab.js` — как полноэкранная лаборатория извлечения и квантования. Удаление `palette-studio.js` без переноса callback-режима и 4K-градиента в `palette-lab.js` привело бы к поломке кнопки редактирования палитры в инспекторе (`app.js:7203`).

---

## 3. Сокращение `docs/implementation` и архивация отчётов (P2)

- **SHA-256 инвентаризация `docs/implementation/`:**
  - До очистки: **964 файла**, **137.75 МБ**.
  - Обнаружено: **147 групп** побайтово идентичных изображений (**313 лишних копий**, **46.87 МБ**).
  - Удалено: **313 подтверждённых полных дублей** (сохранён самый ранний экземпляр каждой группы; уникальные скриншоты, финальные презентации и отчёты `W2_S0_REPORT.md`–`W2_S8_REPORT.md` сохранены).
  - После очистки: **651 файл**, **90.88 МБ** (**−46.87 МБ** и **−313 файлов** в текущем дереве; история Git не переписывалась, поэтому размер `.git` не уменьшался).
- **Архивация исторических отчётов в `docs/archive/`:**
  - `docs/WEB_PHASE_1_REPORT.md` .. `docs/WEB_PHASE_6_REPORT.md` → `docs/archive/phases/`.
  - `docs/REDESIGN_REPORT_2.3.md`, `docs/DESIGN_REFRESH.md`, `docs/FINAL_REPORT.md` → `docs/archive/reports/`.
  - Обновлены ссылки в `WEB.md`, `PROJECT_STATUS.md`, `CHANGELOG.md` и архивных отчётах.

---

## 4. Организация `tools/` (P2)

После проверки ссылок во всех `.github/workflows/*.yml`, `package.json`, `tests/` и активных скриптах `tools/` в `tools/archive/` перенесены **17 исторических / одноразовых скриптов**:
- Node/CDP-приёмки: `browser_d1_3_check.cjs`, `browser_d1_4_qa.cjs`, `browser_e1_qa.cjs`, `browser_launch_qa.cjs`.
- Одноразовые аудиты и приёмки этапов: `w2_ux_audit.py`, `web_2_5_check.py`, `web_2_5_gallery.py`, `web_2_5_gate.py`, `web_2_6_final_look_palette.py`, `web_2_6_final_mask_project.py`, `web_2_6_final_ui.py`, `web_2_6_gate.py`, `web_ux3_check.py`, `web_ux_final_check.py`.
- Устаревшие/дублирующие: `web_visual_states.py`, `web_qa_sweep.py`, `web_cache_check.py`.

Все активные скрипты CI (`ci.yml`, `release.yml`, `package.json`) и `web_a11y_check.py` оставлены в `tools/`. Ссылки обновлены в `PROJECT_STATUS.md`, `WEB.md` и `TESTING.md`.

---

## 5. Результаты очистки i18n (P2)

Проверены 84 пересекающихся ключа между `docs/i18n.js` (344), `docs/app/i18n-app.js` (1149), `docs/app/i18n-modules.js` (78) и `docs/app/i18n-studio26.js` (253):
- **63 ключа** с абсолютно идентичными EN-значениями (а с учётом внутренних повторов — **68 строк** в `i18n-app.js` и **6 строк** в `i18n-modules.js`, всего **74 строки**) удалены как 100% избыточные.
- **21 семантический конфликт** (например, `"Сглаживание"`: `"Antialiasing"` в `i18n-app.js` vs `"Easing"` в `i18n-modules.js`, `"Тон"`: `"Tint"` vs `"Tone"`) сохранён без слепого удаления для последующего контекстного разведения.

---

## 6. Источники истины и документация

- Исправлены опечатки `63 эффектовх` → `63 эффектах` в `PROJECT_STATUS.md:213` и `TESTING.md:315`.
- В `PACKAGING.md:26` уточнено, что `31 эффект` относится к релизу `1.1.0`, а в актуальном коде desktop — `32 эффекта`.
- Регенерирован `docs/WEB_FACTS.md` через `node tools/docs_facts.cjs` (обновлено число assertions в `e1-effects-presets-qa.test.cjs`: `12` → `21`).

---

## 7. Результаты проверок

| Проверка | Результат | Примечание |
|---|---|---|
| `node --test tests/web/e1-effects-presets-qa.test.cjs` | **3 passed, 0 failed** | Реальная проверка 63 эффектов и 99 пресетов |
| `node --test tests/web/i18n-studio26.test.cjs tests/web/i18n-release.test.cjs` | **3 passed, 0 failed** | 11/11 проверок словаря 2.6 без остаточной кириллицы |
| `node --test "tests/web/*.test.cjs"` | **117 passed, 1 failed** | Единственный сбой (`project.test.cjs:483`) вызван локально неисправным `.venv\Scripts\python.exe` (`PIL._imaging` DLL load failed) |
| `node tools/docs_facts.cjs --check` | **PASS (exit 0)** | `docs/WEB_FACTS.md в порядке` |
| `node tools/gen_effects_doc.cjs --check` | **PASS (exit 0)** | `docs/EFFECTS.md в порядке` |
| `node tools/check_release_links.cjs` | **PASS (exit 0)** | Offline checks passed |
| `D:\Python311\python.exe tools/check_version.py` | **PASS (exit 0)** | Desktop `2.0.0` согласован |
| `D:\Python311\python.exe tools/check_doc_counts.py` | **PASS (exit 0)** | `desktop 32, web 63, desktop presets 20, web presets 99` |
| `D:\Python311\python.exe tools/web_smoke.py` | **PASS (exit 0)** | `browser smoke: OK`, `mobile: bottom sheets OK` |
| `D:\Python311\python.exe tools/web_phase2_check.py` | **20 passed, 0 failed** | Запускался со сброшенным `HTTP_PROXY` / `HTTPS_PROXY` |
| `D:\Python311\python.exe tools/web_phase5_check.py` | **123 passed, 0 failed** | Десктоп и мобильные разрешения `390px`/`375px`, a11y, worker, кэш |

---

## 8. Список коммитов (без push)

1. `47b0713` — `fix(tests): make preset coverage assertions real`
2. `2ff7ada` — `fix(ui): resolve verified CSS cascade conflicts`
3. `6865bf6` — `chore(docs): archive legacy QA evidence`
4. `0b264f9` — `chore(tools): separate active and historical scripts`
5. `084ffa2` — `refactor(i18n): remove verified duplicate keys`
6. `562c9d3` — `docs: reconcile project facts and packaging information`

---

## 9. Оставшиеся задачи для следующих этапов W4-B

1. **JS-консолидация:** вынести `<dialog id="compareEffectsDialog">` из `#deck` (`index.html:199-214`), убрать эмуляцию dialog API на `<section id="timelineDialog">` (`timeline.js`, `pro.js`), удалить мёртвые функции (`tintIsActive`, `defaultCtx`, `randInt`, `canvasOf`, `brushMasks`) и ветку `data-tab="project"` в `pro.js`.
2. **Архитектурное разведение `app.css` и `design.css`:** устранить оставшиеся 206 пересекающихся селекторов и 27 мёртвых CSS-классов.
3. **21 семантический конфликт i18n:** развести контекстные термины (например, `"Сглаживание"`: `"Antialiasing"` vs `"Easing"`).
4. **Пробелы тестов:** добавить unit-тесты для Undo/Redo (`pushHistory`/`restoreHistory`) и починить локальное `.venv` для прохождения `project.test.cjs:483`.
