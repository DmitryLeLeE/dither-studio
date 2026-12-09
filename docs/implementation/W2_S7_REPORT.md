# W2 · Этап S7 — оптимизация мобильного рабочего пространства (отчёт)

Дата: 2026-12-09. Этап по плану [W2_UX_UI_ARCHITECTURE.md](W2_UX_UI_ARCHITECTURE.md) §6: «S7. Мобильный режим» + предварительная проверка WebM-экспорта S6. Статус приёмки: **PASS**. S8 не начинался.

---

## 1. Предварительная проверка WebM (S6)

Через UI выполнен реальный короткий экспорт WebM (`#tlFromCurrent`, `fps = 4`, `maxSec = 1`, `#tlExportWebm`) и проверен с помощью `ffprobe.exe`:

| Параметр | Значение |
|---|---|
| Статус в UI | `Готово (VP9 + Opus): 1200×800 (0.15 МБ)` |
| Формат (`format_name`) | `matroska,webm` |
| Видеокодек | `vp9` |
| Аудиопоток | Отсутствует в файле (экспорт выполнен без загруженной аудиодорожки; работа аудиопотока в WebM не проверялась) |
| Разрешение | `1200×800` |
| Длительность | `1.000000` с |
| Размер файла | `156 879` байт (EBML magic `1a45dfa3`) |

---

## 2. Основные проблемы мобильного интерфейса (до S7)

1. Независимое открытие `#timelineDialog` и bottom sheets (`#inspector`, `#sidebar`) могло приводить к наложению двух нижних панелей.
2. Отсутствовало закрытие открытой шторки по `Escape`.
3. В режиме `expanded` Timeline Dock под ним/поверх оставался виден `#tabbar`.
4. На `360–390 px` подпись «Библиотека» в `#tabbar` обрезалась (`Библиоте...`).
5. В альбомной ориентации (`844×390`) жёсткое правило `.stage { min-height: 300px; }` и двухстрочный `.stage-bar` с неактивным ползунком сравнения (`.compare-range:disabled`) оставляли мало места для Canvas.

---

## 3. Система управления нижними панелями, Tabbar, Inspector и Timeline

- **Взаимоисключение панелей (`pro.js`, `timeline.js`)**:
  - `openSheet()` в `pro.js` при открытии `#inspector` / `#sidebar` автоматически закрывает `#timelineDialog`, если он открыт.
  - `open()` в `timeline.js` на `<= 900 px` вызывает `DSPRO.closeSheet(true)` перед открытием Timeline Dock.
  - При `expanded` Timeline на мобильном ставится `body.tl-mobile-expanded`: `#tabbar` скрывается, а док растягивается до нижней границы (`bottom: 0; height: calc(100dvh - 48px); padding-bottom: env(safe-area-inset-bottom)`).
  - Добавлено закрытие открытого sheet по `Escape` (с возвратом фокуса на вкладку `#tabbar`).
- **Tabbar (`index.html`, `design.css`)**:
  - «Библиотека» переименована в «Эффекты»; на кнопки вкладок добавлен `aria-controls="inspector" | "sidebar"`.
- **Canvas, жесты и landscape (`design.css`)**:
  - `.stage { min-height: 120px; }` (вместо `300px`), `.compare-range:disabled { display: none; }`, `.prow input[type="range"] { touch-action: pan-y; }`.
  - В `@media (max-width: 900px) and (max-height: 500px)` (landscape `844×390`): компактная шапка `42 px`, однострочный `.stage-bar`, скрытый `.statusbar`, компактный `.tabbar` (`44 px`, иконка + текст в строку).

---

## 4. Результаты по всем 11 разрешениям (`docs/implementation/w2-s7/`)

| Размер | Навигация | Canvas | Tabbar | Timeline (compact → expanded) | Скрывает Tabbar | Sheet закрывает TL | `Esc` закрывает Sheet | `ovX` | Ошибки / `clipped` |
|---|---|---|---|---|---|---|---|---|---|
| 1920×1080 | `rail` | 600×400 | — | 210 → 518 | — | — | — | 0 | 0 / 0 |
| 1600×900 | `rail` | 600×400 | — | 210 → 432 | — | — | — | 0 | 0 / 0 |
| 1440×900 | `rail` | 600×400 | — | 210 → 432 | — | — | — | 0 | 0 / 0 |
| 1366×768 | `rail` | 600×400 | — | 210 → 369 | — | — | — | 0 | 0 / 0 |
| 1280×800 | `rail` | 600×400 | — | 210 → 384 | — | — | — | 0 | 0 / 0 |
| 1024×768 | `rail` | 600×400 | — | 210 → 369 | — | — | — | 0 | 0 / 0 |
| 768×1024 | `tabbar` | 600×400 | 58 px | 460 → 976 | `True` | `True` | `True` | 0 | 0 / 0 |
| 430×932 | `tabbar` | 406×271 | 58 px | 460 → 884 | `True` | `True` | `True` | 0 | 0 / 0 |
| 390×844 | `tabbar` | 366×244 | 58 px | 460 → 796 | `True` | `True` | `True` | 0 | 0 / 0 |
| 360×800 | `tabbar` | 336×224 | 58 px | 448 → 752 | `True` | `True` | `True` | 0 | 0 / 0 |
| 844×390 | `tabbar` | 260×173 | 44 px | 218 → 342 | `True` | `True` | `True` | 0 | 0 / 0 |

---

## 5. Интерактивные, orientation и a11y проверки (`390×844` ↔ `844×390`)

- Открытие одной шторки при открытой другой (`params` → `project`): `switch_sheets_no_overlap = True`.
- Закрытие кнопкой (`.sheet-handle`): `closed_by_handle = True`; закрытие по `Escape`: `True`.
- Переключение ориентации `390×844` → `844×390` → `390×844`: `ovX = [0, 0]`, документ и изменённое значение параметра Inspector сохраняются (`doc_preserved = True`, `param_preserved = True`).
- ARIA на `#tabbar`: у всех вкладок-шторок заданы `aria-controls` и `aria-pressed` (`tabbar_aria_ok = True`), неактивные шторки помечены `inert`.

---

## 6. Скриншоты

Папка: [w2-s7/](w2-s7/) (122 PNG + `metrics.json`).
Ключевые кадры: [360_1loaded](w2-s7/360_1loaded.png), [390_1loaded](w2-s7/390_1loaded.png), [430_1loaded](w2-s7/430_1loaded.png), [844_1loaded](w2-s7/844_1loaded.png), [844_2inspector](w2-s7/844_2inspector.png), [844_4timeline](w2-s7/844_4timeline.png).

---

## 7. Изменённые файлы

- [docs/app/index.html](../../docs/app/index.html) — подпись «Эффекты» и `aria-controls` в `#tabbar`.
- [docs/app/pro.js](../../docs/app/pro.js) — закрытие `#timelineDialog` при открытии sheet, закрытие sheet по `Escape`.
- [docs/app/timeline.js](../../docs/app/timeline.js) — закрытие sheet при открытии Timeline на мобильном, `body.tl-mobile-expanded`.
- [docs/app/design.css](../../docs/app/design.css) — `min-height: 120px` для `.stage`, скрытие `.compare-range:disabled`, `touch-action: pan-y` на слайдерах, landscape `@media (max-width: 900px) and (max-height: 500px)`.
- [docs/app/modules.css](../../docs/app/modules.css) — `body.tl-mobile-expanded` (скрытие `.tabbar` и `safe-area-inset-bottom`).
- [tools/w2_ux_audit.py](../../tools/archive/w2_ux_audit.py) — 11 разрешений и проверки мобильных шторок.
- [docs/implementation/W2_UX_UI_ARCHITECTURE.md](W2_UX_UI_ARCHITECTURE.md) — обновлён статус этапов.
- [docs/implementation/W2_S7_REPORT.md](W2_S7_REPORT.md) — данный отчёт.

---

## 8. Результаты тестирования и известные ограничения

| Проверка | Результат | Статус |
|---|---|---|
| `npm run test:unit` (с `DITHER_STUDIO_PYTHON=D:\Python311\python.exe`) | 118/118 пройдено; `WEB_FACTS.md`, `EFFECTS.md`, release links OK | VERIFIED |
| `npm run test:browser:smoke` | OK (`mobile: bottom sheets OK`) | VERIFIED |
| `tools/w2_ux_audit.py` (11 размеров) | `ovX = 0`, `errors = []`, `clipped = []` везде; взаимоисключение и `Escape` пройдены | VERIFIED |
| Короткий WebM export + `ffprobe` | `matroska,webm`, `vp9`, `1200×800`, `1.000000s`, `156879 B` | VERIFIED |
| `axe-core` | Не установлен в окружении (автопроверка доступности выполнена через ARIA/focus/target-проверки без установки новых зависимостей) | NOT VERIFIED |

**Ограничение:** на сверхмалой ширине `360×800` при 7 вкладках в `#tabbar` самая длинная подпись «Параметры» визуально сокращается с `ellipsis` («Парамет...»), остальные 6 вкладок помещаются целиком.

**Итоговый статус S7:** **PASS**.
