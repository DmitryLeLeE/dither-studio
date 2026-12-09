# W2 · Этап S2 — консолидация дизайн-токенов (отчёт)

Дата: 2026-12-09. Этап по плану [W2_UX_UI_ARCHITECTURE.md](W2_UX_UI_ARCHITECTURE.md) §6: «S2. Токены» — устранение дублирования систем токенов и унификация шкал без изменения утверждённого внешнего вида приложения. S3–S8 не начинались.

---

## 1. Какие две системы токенов существовали

1. **Наследие `app.css`** (две `:root`-секции в строках 5–44 и 2134–2146): плоские имена (`--bg`, `--surface`, `--surface_2`, `--surface_3`, `--line`, `--line_soft`, `--text`, `--muted`, `--faint`, `--accent`, `--accent_hover`, `--accent_soft`, `--on_accent`, `--canvas`, `--danger`, `--radius`, `--radius-lg`, `--sans`, `--mono`, `--topbar-h`, `--rail-w`, `--toolbar-h`, `--mat`, `--ok`, `--warn`, `--info`, `--cat-*`, `--nudge`).
2. **Каноническая система `--ds-*` в `design.css`**: семантическая палитра Rose Quartz (`--ds-ink*`, `--ds-paper*`, `--ds-field`, `--ds-mat`, `--ds-line*`, `--ds-rose*`, `--ds-danger*`, `--ds-success*`, `--ds-warning*`), шкалы отступов (`--ds-1`..`--ds-9`), типографики (`--ds-fs-2xs`..`--ds-fs-2xl`), радиусов (`--ds-r-xs`..`--ds-r-pill`), теней (`--ds-shadow-1`..`--ds-shadow-3`) и геометрии каркаса.

Кроме того, в `modules.css` использовались **неопределённые** токены (`--ds-accent`, `--ds-accent-soft`, `--ds-border`, `--ds-surface`, `--ds-surface-2`), а в `app.css` — неопределённый `--text_dim`.

---

## 2. Какие переменные дублировались и были удалены/объединены

| Категория | Дублирующиеся / старые значения | Канонический токен (`design.css`) | Решение |
|---|---|---|---|
| Colors (основные) | `--bg`, `--surface*`, `--line*`, `--text`, `--muted`, `--faint`, `--accent*`, `--on_accent`, `--canvas`, `--danger` в `app.css` | `--ds-field`, `--ds-paper*`, `--ds-line*`, `--ds-ink*`, `--ds-rose*`, `--ds-on-rose`, `--ds-mat`, `--ds-danger` | Первичные определения удалены из `app.css`; в `design.css` оставлены только алиасы совместимости (включая используемые в `app.js` `getPropertyValue`) |
| Colors (битые в `modules.css`) | `--ds-accent`, `--ds-accent-soft`, `--ds-border`, `--ds-surface*`, `--text_dim` | `--ds-rose`, `--ds-rose-soft`, `--ds-line`, `--ds-paper*`, `--ds-ink-3` | Заменены на канонические `--ds-*` |
| Colors (подложка и скролл) | `--scroll`, `--shadow*`, `--check_a/b`, `--check_n_a/b`, `--mat_*` в `app.css` | `--ds-scroll`, `--ds-shadow-ink*`, `--ds-check-*`, `--ds-mat-*` | Перенесены в `design.css`, алиасы в `design.css` |
| Неиспользуемые | `--cat-dithering/halftone/retro/glitch/color`, `--nudge`, `--ok`, `--warn`, `--info`, `--mat_line`, `--mat_dark_line` | — | Удалены после проверки отсутствия потребителей |
| Typography | 13 прямых `font-size` (`9px`..`19px` в `app.css`, `11/12px` в `modules.css`, `17px` в `studio26.css`, `13px` в `design.css`) | `--ds-fs-2xs` (10.5px), `--ds-fs-xs` (11px), `--ds-fs-sm` (12px), `--ds-fs-md` (13px), `--ds-fs-lg` (15px), `--ds-fs-xl` (18px) | Сведены к 6 токенам `--ds-fs-*` (осталось одно `.92em` для `<code>`) |
| Radius | 13 прямых значений (`1px`..`16px`, `999px`, `--radius`, `--radius-lg`) | `--ds-r-xs` (4px), `--ds-r-sm` (6px), `--ds-r-md` (9px), `--ds-r-lg` (12px), `--ds-r-pill` (999px) | Сведены к 5 токенам `--ds-r-*` (сохранены `50%` для кругов и составные `0 2px 2px 0` / `2px 2px 0 0` / `7px 0 0 7px` для сплит-углов) |
| Z-index | 18 разрозненных чисел (`2, 3, 4, 5, 6, 7, 12, 20, 30, 40, 45, 46, 50, 60, 300`) | `--ds-z-base (1)`, `--ds-z-content (2)`, `--ds-z-sticky (5)`, `--ds-z-panel (10)`, `--ds-z-dropdown (20)`, `--ds-z-overlay (40)`, `--ds-z-dialog (60)`, `--ds-z-toast (300)` | Заменены на токены `--ds-z-*`; для мобильного стека `.sheet-backdrop` / `.sheet` / `.tabbar` заданы `40 / +1 / +2` от `--ds-z-overlay` |
| Geometry | `--topbar-h`, `--rail-w`, `--toolbar-h`, `--range-h`, `--tabbar-h` в `app.css` | Те же токены в `design.css` | Базовые объявления в `app.css` удалены, оставлены только адаптивные overrides в `@media (max-width: 900px)` |

---

## 3. Итоговая каноническая система

Единственный источник истины — **`docs/app/design.css`**:
- **Colors**: Rose Quartz Light Theme (`--ds-ink*`, `--ds-paper*`, `--ds-field`, `--ds-mat*`, `--ds-line*`, `--ds-rose*`, `--ds-danger*`, `--ds-success*`, `--ds-warning*`, `--ds-check-*`, `--ds-scroll`).
- **Spacing**: 4-px сетка `--ds-1` (2px) .. `--ds-9` (32px).
- **Typography**: `--ds-fs-2xs` .. `--ds-fs-2xl`.
- **Radius**: `--ds-r-xs`, `--ds-r-sm`, `--ds-r-md`, `--ds-r-lg`, `--ds-r-pill`.
- **Z-index**: `--ds-z-base` .. `--ds-z-toast`.
- **Controls**: `--h-ctl` (30px), `--h-ctl-sm` (26px); различие по назначению и весу (`accent`, `secondary`, `ghost`, `chip`, `seg-btn`) сохранено.

---

## 4. Объём изменений

- Удалены **2** дублирующих блока `:root` из `app.css` (38 первичных определений переменных, из них 11 неиспользуемых удалены полностью, остальные перенесены/оставлены алиасами в `design.css`).
- Исправлены **6** неопределённых переменных (`--ds-accent`, `--ds-accent-soft`, `--ds-border`, `--ds-surface`, `--ds-surface-2`, `--text_dim`).
- Заменены все прямые `font-size` (кроме `.92em`), все прямые `z-index` (во всех 4 CSS-файлах — **0** голых чисел) и подавляющее большинство прямых `border-radius`.
- Новых `!important` не добавлялось.

---

## 5. Какие прямые значения остались и почему

- `.92em` (1 вхождение в `app.css`) — относительный размер моноширинного `<code>` внутри произвольного текста.
- `50%` (круглые элементы), `0`, `2px` (тонкая полоса ползунка/скролла) и асимметричные радиусы `0 2px 2px 0`, `0 3px 3px 0`, `2px 2px 0 0`, `7px 0 0 7px` (левая полоска активного элемента рельса/карточки).
- Адаптивные `@media (max-width: 900px)` переопределения `--range-h: 44px`, `--tabbar-h: 58px`, `--topbar-h: 52px` в `app.css` и динамическая переменная `--ps-color` в `modules.css` (управляется из `palette-studio.js`).

---

## 6. Изменённые файлы

- [docs/app/design.css](../../docs/app/design.css) — расширен канонический блок `--ds-*` (цвета холста/скролла, шкала `--ds-z-*`, алиасы), заменены прямые `z-index` и `font-size: 13px`.
- [docs/app/app.css](../../docs/app/app.css) — удалены дублирующие `:root`, унифицированы `font-size`, `border-radius`, `z-index`, исправлен `--text_dim`, выстроен порядок `z-index` для мобильной шторки (`--ds-z-overlay`, `+1`, `+2`).
- [docs/app/modules.css](../../docs/app/modules.css) — исправлены битые `--ds-*` ссылки, унифицированы `font-size`, `border-radius`, `z-index`.
- [docs/app/studio26.css](../../docs/app/studio26.css) — `17px` → `--ds-fs-xl`, `z-index: 300` → `--ds-z-toast`.
- [docs/implementation/W2_UX_UI_ARCHITECTURE.md](W2_UX_UI_ARCHITECTURE.md) — обновлён статус этапов.
- [docs/implementation/W2_S2_REPORT.md](W2_S2_REPORT.md) — данный отчёт.

HTML и JS не изменялись.

---

## 7. Сравнение визуальных метрик S1 → S2

Сравнение на 8 разрешениях (папка [w2-s2/](w2-s2/) против `w2-s1/after/`):

| Размер | S1 Canvas | S2 Canvas | S1 side / cins | S2 side / cins | S2 `ovX` | S2 ошибки консоли | S2 `clipped` |
|---|---|---|---|---|---|---|---|
| 1920×1080 | 600 | 600 | 300 / 330 | 300 / 330 | 0 | 0 | 0 |
| 1600×900 | 600 | 600 | 300 / 330 | 300 / 330 | 0 | 0 | 0 |
| 1440×900 | 600 | 600 | 272 / 300 | 272 / 300 | 0 | 0 | 0 |
| 1366×768 | 600 | 600 | 272 / 300 | 272 / 300 | 0 | 0 | 0 |
| 1280×800 | 600 | 600 | 264 / 280 | 264 / 280 | 0 | 0 | 0 |
| 1024×768 | 600 | 600 | — / 280 | — / 280 | 0 | 0 | 0 |
| 768×1024 | 600 | 600 | 768 / — | 768 / — | 0 | 0 | 0 |
| 390×844 | 366 | 366 | 390 / — | 390 / — | 0 | 0 | 0 |

Геометрия и внешний вид сохранились 1:1 без регрессий; ключевые скриншоты: [1920_1loaded](w2-s2/1920_1loaded.png), [1024_2library](w2-s2/1024_2library.png), [390_2library](w2-s2/390_2library.png).

---

## 8. Результаты тестов

| Проверка | Результат | Статус |
|---|---|---|
| CSS-аудит (неопределённые переменные) | `Undefined CSS vars: []` (0 неопределённых) | VERIFIED |
| CSS-аудит (шкалы) | 6 `--ds-fs-*`, 5 `--ds-r-*`, 7 `--ds-z-*`, 0 голых `z-index` | VERIFIED |
| `npm run test:unit` (с `DITHER_STUDIO_PYTHON=D:\Python311\python.exe`) | 118/118 тестов пройдено; `WEB_FACTS.md`, `EFFECTS.md`, release links OK | VERIFIED |
| `npm run test:browser:smoke` | OK (в т.ч. mobile bottom sheets) | VERIFIED |
| `tools/w2_ux_audit.py` (8 размеров) | Все 8 размеров, 0 ошибок консоли, `ovX = 0`, `clipped = 0` | VERIFIED |
| `tools/web_a11y_check.py` | Не запускался (`axe-core` не установлен) | NOT VERIFIED |

---

## 9. Остаточные проблемы

- Встроенные стили в JS-модулях (`start-screen.js`, `cmd-palette.js`, `mask-brush.js`, `timeline.js`) уже используют `--ds-*`, за исключением `z-index: 200` в `start-screen.js` и `z-index: 140` в `mask-brush.js` — их можно перевести на `var(--ds-z-dialog)` / `var(--ds-z-overlay)` при изменении этих файлов на этапах S3–S6.
- Для `tools/web_a11y_check.py` в среде отсутствует `axe-core`; минимальное решение — запускать его с `AXE_PATH` или в CI, не устанавливая пакеты локально без необходимости.
- Следующий этап по плану — **S3 (Каркас)**.
