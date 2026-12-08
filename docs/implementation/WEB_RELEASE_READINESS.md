# E1 — Web Product Hardening, Integration QA & Release Readiness

**Продукт:** Dither Studio Web  
**Версия:** `2.6.0`  
**Дата:** 08.12.2026  
**Визуальная тема:** Rose Quartz (светлая тема, розовый акцент; тёмной темы нет)  
**Технические опоры:** [VIDEO_STUDIO_2_0.md](file:///e:/WORK/Studio/docs/implementation/VIDEO_STUDIO_2_0.md), [PROFESSIONAL_COLOR_AUDIT.md](file:///e:/WORK/Studio/docs/implementation/PROFESSIONAL_COLOR_AUDIT.md)

---

## 1. Общий статус проекта

Веб-версия **Dither Studio Web `2.6.0`** функционально целостна и готова к ограниченному/контролируемому релизу (Release Candidate) для браузеров **Google Chrome** и **Microsoft Edge** на десктопе. Все ключевые подсистемы — 63 эффекта, 99 пресетов, Masks/Groups, Adjustment Layers, Timeline/Motion Engine, Audio/Video Studio (WebM VP9/VP8 + Opus), Professional Color (D1.1–D1.4) и проектный формат `.dstudio` — прошли автоматическую и живую браузерную верификацию без P0-блокеров.

---

## 2. Состояние Git

- **Политика сохранности:** `git reset`, `git clean`, массовые откаты, коммиты и `push` не выполнялись; все незакоммиченные наработки этапов `C1–C6.3` и `D1.0–D1.4` сохранены.
- **Сводка `git diff --stat`:** изменено `34` отслеживаемых файла (`9125 insertions`, `709 deletions`), добавлены новые модули (`color-core.js`, `audio.js`, `motion.js`, `webm-muxer.js`), отчёты в `docs/implementation/`, тестовые наборы `tests/web/` и QA-скрипты `tools/`.

---

## 3. Результаты сквозных сценариев A–E

Проверены в живом headless **Google Chrome** и **Microsoft Edge** через [browser_e1_qa.cjs](file:///e:/WORK/Studio/tools/browser_e1_qa.cjs) и модульными тестами `tests/web/`:

- **Сценарий A (Обработка изображения):** добавление эффектов, изменение параметров, Undo/Redo (`initial=3 -> add=4 -> undo=3 -> redo=4`), сравнение, зум и статичный экспорт PNG/TIFF работают без сброса параметров.
- **Сценарий B (Masks, Groups и Compositing):** создание масок (`rect`, `ellipse`, `poly`, `linear`, `radial`, `angular`, `reflected`, `brush`, `luminance`, `color_range`, `edge`), Boolean operations, вложенность групп до 4 уровней, 12 blend modes и Adjustment Layers подтверждены тестами `c5-compositing.test.cjs`, `c5-hardening.test.cjs` и `browser_e1_qa.cjs`.
- **Сценарий C (Project Workflow `.dstudio`):** сохранение и восстановление стека, масок, привязок, Timeline и `manifest.color` (`policy`, `workingSpace`, `outputSpace`, `icc_sha256` без бинарного ICC в JSON), отказ на повреждённом манифесте (`corruptRejected: true`), обратная совместимость старых `.dstudio` (`legacy-srgb`).
- **Сценарий D (Motion и Video Studio):** keyframes, 8 типов процедурного движения, 17 Motion Presets, BPM snap, аудиодорожка (offset, trim, fade, volume), WebM VP9 + Opus экспорт, а также `ffprobe`-проверка контейнера (`vp9`, `bt709`, `iec61966-2-1`, `tv` range, 24 FPS) подтверждены.
- **Сценарий E (Professional Color):** переключение `legacy-srgb` ↔ `linear-high-precision` сохраняет параметры существующих эффектов; `sRGB` и поддерживаемый `Display P3` (Canvas + PNG/TIFF) работают согласованно; `legacy-srgb` по умолчанию не изменён.

---

## 4. UX/UI-аудит

- Сохранена светлая тема Rose Quartz (`themeIsLight: true`) с розовым акцентом.
- Компактный блок «Управление цветом» встроен в боковую панель без ломки раскладки и без показа недоступных функций как рабочих (неподдерживаемый ICC и потерянный ICC выводят честное предупреждение `#colorWarning`).
- При программном вызове `DSAPP.addMask()` без UI-кликов режим редактирования маски (`maskSession`) не открывается автоматически — он открывается через UI-действие создания маски (зафиксировано как особенность API, не блокирующая UI-сценарий).

---

## 5. Responsive QA

Проверено в **Chrome** и **Edge** на 6 разрешениях ([browser_e1_qa.cjs](file:///e:/WORK/Studio/tools/browser_e1_qa.cjs)):

| Разрешение | `overflowX` | Область Canvas (`W×H`) | Экспорт видим | Примечание |
|---|---|---|---|---|
| `1920×1080` | `false` | `1230×294` / `1230×306` | `true` | Десктопная раскладка, шторка файлов сворачивается |
| `1440×900` | `false` | `808×781` | `true` | Корректное распределение панелей |
| `1366×768` | `false` | `734×619` | `true` | Нет обрезания инспектора |
| `1280×800` | `false` | `676×651` | `true` | Рабочая область достаточна |
| `1024×768` | `false` | `420×625` | `true` | Узкий десктоп без горизонтального скролла |
| `390×844` | `false` | `390×594` | `true` | Базовый просмотр/экспорт работают; сложный монтаж Timeline и Mask Brush ориентированы на desktop |

---

## 6. Accessibility (A11y)

- Проведён автоматизированный аудит всех видимых интерактивных элементов (`button`, `input`, `select`) в Chrome и Edge: **`missingLabelsCount: 0`** (у всех видимых контролов есть `aria-label`, `label[for]`, `title` или текстовое содержимое).
- Базовая навигация `Tab`, закрытие диалогов по `Escape` и разделение горячих клавиш при фокусе в полях ввода работают штатно.

---

## 7. Стабильность и ошибки

- `errors: []`, `consoleErrors: []` в **Google Chrome** и **Microsoft Edge** на всех прогонах E1 и D1.4.
- Ошибки повреждённых `.dstudio` архивов и некорректных RGBA-буферов перехватываются предсказуемо без падения вкладки.
- Временные `Float32Array` буферы чанкового пайплайна (`2 МиБ`) освобождаются сразу после завершения `applyStepsSequence`.

---

## 8. Производительность

Замеры в живом Web Worker ([browser_d1_4_qa.cjs](file:///e:/WORK/Studio/tools/browser_d1_4_qa.cjs), цепочка `color.levels → color.tone → color.curves` и смешанный стек с `dither.bayer`):

- **Chrome (`workerMs`):** `1080p Legacy = 414.5 ms`, `1080p Linear = 227.8 ms`, `1080p HP = 477.4 ms`, `1080p Linear+HP = 870.4 ms`, `1080p Mixed = 621.4 ms`, `4K Legacy = 914.5 ms`, `4K Linear+HP = 2164.6 ms`, `4K Mixed = 2425.4 ms`.
- **Edge (`workerMs`):** `1080p Legacy = 306.0 ms`, `1080p Linear = 228.9 ms`, `1080p HP = 401.7 ms`, `1080p Linear+HP = 662.1 ms`, `1080p Mixed = 584.2 ms`, `4K Legacy = 1078.8 ms`, `4K Linear+HP = 2135.4 ms`, `4K Mixed = 2219.7 ms`.
- **8K память:** благодаря чанкированию по `65536` пикселей пиковый буфер `Float32` для `color.*` составляет `2 МиБ` даже на 8K (`33.2 Мп`).

---

## 9. Покрытие эффектов и пресетов

- Проверено в [e1-effects-presets-qa.test.cjs](file:///e:/WORK/Studio/tests/web/e1-effects-presets-qa.test.cjs):
  - **63 эффекта** в **9 категориях** зарегистрированы с уникальными ID.
  - Прогнано **315 комбинаций** (`63 эффекта × 5 типов изображений`: портрет, пейзаж, мелкие детали, текст/геометрия, прозрачный PNG): все возвращают корректные размеры и конечные байты `[0..255]` без `NaN`/`Infinity`.
  - **99 пресетов** (включая `web-only-presets.json`) ссылаются только на существующие эффекты (`presets-gallery.test.cjs` + `effects-2_5.test.cjs`).

---

## 10. Результаты тестов

- `node --test tests/web/*.cjs`: **112 pass, 1 fail**.
  - Единственный сбой: `tests/web/project.test.cjs:483` (`desktop Project.load opens a project written by the web build`) из-за локальной ошибки DLL Python-окружения `.venv` (`ImportError: DLL load failed while importing _imaging: A dynamic link library (DLL) initialization routine failed`). Проверено отдельно; сам тест и ожидание не маскировались.
- `node tools/docs_facts.cjs --check` и `node tools/gen_effects_doc.cjs --check`: **exit 0** (`docs/WEB_FACTS.md` и `docs/EFFECTS.md` актуальны).

---

## 11–12. Найденные и исправленные проблемы (P0/P1/P2)

- **P0:** Критических проблем потери проектов, OOM или падений в ходе E1 не выявлено.
- **P1 (исправлены в D1.4):**
  - Тег `'XYZ '` (4 байта с пробелом) в `inspectICC` ([color-core.js](file:///e:/WORK/Studio/docs/app/color-core.js)) + обязательная проверка `wtpt`/`rTRC/gTRC/bTRC`/`rXYZ/gXYZ/bXYZ`.
  - Восстановление ICC в `decodeToCanvas` и честный статус `missing` при отсутствии источника в [pro.js](file:///e:/WORK/Studio/docs/app/pro.js) / [app.js](file:///e:/WORK/Studio/docs/app/app.js).
  - Согласование `Range = 1` (`tv`) в WebM `Colour` ([timeline.js](file:///e:/WORK/Studio/docs/app/timeline.js)).
- **P2 (задокументированы без ломки архитектуры):**
  - Десктопная кнопка `#importBtn` скрыта внутри сворачиваемой правой шторки до её открытия; на мобильном `390×844` сложный монтаж Timeline и Mask Brush остаётся desktop-ориентированным.
  - В `.venv` Windows Python 3.11 сломана инициализация DLL `PIL._imaging`, что блокирует локальный cross-check `project.test.cjs:483`.

---

## 13–14. Оставшиеся ограничения и рекомендации

- **Ограничения:** произвольные ICC (CMYK/AdobeRGB/ProPhoto) не преобразуются; 16-bit путь покрывает `color.*` цепочку и PNG/TIFF, но не 63 обычных эффекта и не `<canvas>` превью; Firefox и Safari не тестировались; `ImageData(float16)` и `WebGPU` недоступны в стандартном headless Chrome/Edge.
- **Рекомендации перед публичным продвижением:**
  1. Зафиксировать накопленные изменения `C1–E1` осмысленной серией коммитов после финального ревью.
  2. Починить/переустановить `Pillow` в `.venv` на билд-агенте для прохождения `project.test.cjs:483`.
  3. При желании заявить поддержку Firefox/Safari — провести отдельный кросс-браузерный прогон (особенно WebCodecs и P3 Canvas).

---

## Итоговая таблица готовности

| Область | Статус | Подтверждение | Оставшиеся проблемы |
|---|---|---|---|
| **Effects** | **VERIFIED** | 63/63 эффекта прошли `315` прогонов на 5 типах изображений | Нет |
| **Presets** | **VERIFIED** | 99/99 пресетов валидны (`effects-2_5`, `preset-gallery`, `e1-effects-presets-qa`) | Нет |
| **Masks/Groups** | **VERIFIED** | `c5-compositing`, `c5-hardening` + живой браузер (группы до 4 уровней, Boolean, кисти) | Программный `addMask()` без UI не включает `maskSession` |
| **Adjustment Layers** | **VERIFIED** | `color.*` в стеке и в High Precision Float32 чанках | Нет |
| **Timeline/Motion** | **VERIFIED** | `motion.test.cjs`, `timeline.test.cjs`, браузерные проверки | Сложный монтаж на `390×844` ограничен |
| **Audio/Video** | **VERIFIED** | `c6-audio.test.cjs`, живой Chrome/Edge WebM VP9 + `ffprobe` | Сквозной P3-видеоконвейер не гарантируется энкодерами |
| **Professional Color** | **VERIFIED** | `color-core`, `d1-2`, `d1-3`, `d1-4` (22/22 теста) + Chrome/Edge QA | Произвольные ICC (CMYK/AdobeRGB) — `unsupported` |
| **Project Save/Load** | **VERIFIED** | `.dstudio` round-trip (включая `manifest.color`, отказ на битых) | Локальный сбой DLL `.venv` `PIL._imaging` в `project.test.cjs:483` |
| **Static Export** | **VERIFIED** | PNG/TIFF 8/16-bit, JPEG/WebP/BMP/SVG/PDF, `MAE = 0` с Preview | 16-bit путь покрывает PNG/TIFF и `color.*` |
| **UX/UI** | **VERIFIED** | Rose Quartz светлая тема, `0` консольных ошибок | `#importBtn` в сворачиваемой шторке на десктопе |
| **Responsive** | **VERIFIED** | 6 разрешений (`1920×1080`..`390×844`), `overflowX: false` везде | Мобильный режим базовый |
| **Accessibility** | **VERIFIED** | `missingLabelsCount: 0` в Chrome и Edge | Полный WCAG-аудит скринридерами не проводился |
| **Performance** | **VERIFIED** | Worker `1080p` (`0.23–0.87 с`), `4K` (`0.91–2.43 с`), 8K чанки `2 МиБ` | Лимит источника `50 Мп` |
| **Automated Tests** | **VERIFIED (с 1 env-сбоем)** | `112 pass, 1 fail` (`project.test.cjs:483` DLL `_imaging`), `docs_facts`/`gen_effects_doc` `exit 0` | Восстановить `Pillow` в `.venv` |
