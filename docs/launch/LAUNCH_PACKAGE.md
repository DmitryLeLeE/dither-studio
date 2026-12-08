# E2 — Dither Studio Web 2.6.0 Public Launch Package

**Версия:** `2.6.0` (опубликовано для desktop Chrome и Edge)  
**Web App:** <https://dmitrylelee.github.io/dither-studio/app/>  
**Product Page:** <https://dmitrylelee.github.io/dither-studio/launch/> (EN) / <https://dmitrylelee.github.io/dither-studio/launch/ru/> (RU)  
**GitHub:** <https://github.com/DmitryLeLeE/dither-studio>  
**GitHub Release:** <https://github.com/DmitryLeLeE/dither-studio/releases/tag/web-v2.6.0> (тег `web-v2.6.0` -> `f865f76`, объект `75220e4a725d32d506be1435c23c2e99a1568d82`; прежний релиз `v2.6.0` на `1ed8301` сохранён без изменений)  
**Статус готовности:** веб-релиз опубликован (`CI #48087262998` и `pages-build-deployment #48087261677` — `success`); посты в соцсетях и Reddit остаются черновиками для ручной публикации.

---

## 1. Структура публичной страницы (`docs/launch/`)

Сохранена светлая дизайн-система **Rose Quartz** (`styles.css`), существующий URL приложения `/app/` не изменён.
- **EN:** [index.html](file:///e:/WORK/Studio/docs/launch/index.html) · **RU:** [ru/index.html](file:///e:/WORK/Studio/docs/launch/ru/index.html)
- **Секции:** Hero (`Open the web app` + GitHub/Windows CTA) → Before/After (`#before-after`) → Disciplines (`#disciplines`) → Effects (`#effects`) → Workflow (`#workflow`, обновлено: `before-after.gif` + 6 реальных скриншотов 2.6.0) → Features (`#features`, актуализированы 9 категорий, 12 blend modes, Motion/Audio/Video, Professional Color) → Web vs Windows (`#versions`) → Privacy (`#privacy`) → Presets (`#presets`) → Feedback (`#feedback`) → FAQ (`#faq`) → Final CTA (`#start`).

---

## 2. Подготовленные скриншоты (`docs/launch/screenshots/`, 1440×900 PNG, Chrome)

1. `01-main-workspace.png` — основной интерфейс (Rose Quartz, библиотека, холст, инспектор).
2. `02-dithering-compare.png` — Dithering (`dither.floyd_steinberg` + ползунок сравнения до/после).
3. `03-halftone-printmaking.png` — Printmaking и CMYK Halftone (`print.linocut` + `halftone.cmyk`).
4. `04-glitch-illustration.png` — Illustration и Glitch (`illustration.pen_ink` + `glitch.rgb_split`).
5. `05-masks-groups.png` — вложенные группы и 12 Blend Modes (`overlay`, `opacity: 0.85`).
6. `06-color-management.png` — панель «Управление цветом» (`Display P3`, `sRGB`, `Linear + Float32`).

---

## 3. Before / After GIF (`docs/launch/before-after.gif`)

- **Параметры (проверено `ffprobe`):** `720×480`, `15 fps`, `66 frames`, `4.40 s`, бесконечный цикл (`loop=0`), размер `~32 КБ`.
- **Содержание:** реальный демо-кадр приложения с плавным переходом `wipeleft` в `dither.floyd_steinberg` (`gameboy` palette).

---

## 4. Вертикальное демо-видео 9:16 (`docs/launch/video/dither-studio-9x16.mp4`)

- **Параметры (проверено `ffprobe`):** `1080×1920` (9:16), H.264 High (`avc1`, `yuv420p`), `30 fps`, длительность `22.03 s` (`661` кадров), `faststart`, размер `575 332 Б` (~562 КБ).
- **Монтаж:** реальные скриншоты `01..06` в эстетике Rose Quartz (`#FFF6F8`) с крупными титрами ключевых модулей и ссылкой на приложение.

---

## 5. Изменения `README.md`

- Исправлено число категорий с «восьми» на **9 категорий**, обновлена таблица сравнения Web vs Windows (`63 и 99` вместо `49 и 53`).
- Добавлены описания вложенных групп (до 4 уровней), 12 blend modes, масок по яркости/краям/цвету, процедурного Motion Engine, аудиодорожки (WebM VP9/VP8 + Opus) и Professional Color с честным указанием ограничений.
- Встроены `docs/launch/before-after.gif` и `docs/launch/screenshots/01-main-workspace.png`.

---

## 6. GitHub Release Draft (`v2.6.0`, НЕ опубликован)

### Заголовок: `Dither Studio Web 2.6.0 — Motion, Audio/Video WebM & Professional Color`

### Changelog
- **63 эффекта и 99 пресетов в 9 категориях** (включая Printmaking и Illustration).
- **Advanced Compositing:** вложенные группы до 4 уровней, 12 Blend Modes, Adjustment Layers, маски по яркости, цвету, краям, градиенты и булевы операции.
- **Motion & Audio/Video Studio:** 8 процедурных типов движения, 17 Motion Presets, BPM-сетка, декодирование аудио (AAC/Opus/Vorbis/MP3), offset/trim/fade/volume и экспорт WebM (VP9/VP8 + Opus) прямо в браузере.
- **Professional Color:** обратная совместимость через `Legacy sRGB` по умолчанию, опциональный `Linear-Light` композитинг, `Float32` для цепочек `color.*` с чанковой защитой памяти для 8K (`2 МиБ`), 16-bit PNG/TIFF для поддерживаемых операций, инспекция ICC (`sRGB` / `Display P3`) и Display P3 Canvas preview при поддержке браузера.
- **Studio 2.6:** Look Lab 3×3, Smart Palette Lab (CIE Lab), Brush Mask Studio, Command Palette (`Ctrl+K`), Snapshots и Showcase.

### GitHub Discussion Announcement (черновик)
> **Dither Studio Web 2.6.0 (Release Candidate для Chrome и Edge)**  
> Представляем крупное обновление браузерной студии: 63 эффекта, 99 пресетов, вложенные группы и 12 режимов смешивания, процедурный Motion Engine со звуковым таймлайном (экспорт WebM VP9 + Opus), а также опциональный Linear/Float32 цветовой конвейер и 16-bit PNG/TIFF для цветокоррекции.  
> Попробовать в браузере (без регистрации и загрузки на сервер): https://dmitrylelee.github.io/dither-studio/app/  
> Будем рады отзывам в Issues (шаблон General Feedback)!

---

## 7. Reddit Launch Materials (черновики, НЕ опубликованы)

### Вариант A — Технический (для r/webdev, r/javascript, r/graphicsprogramming)
**Title:** *I built a local-first browser image & animation studio (63 effects, WebCodecs VP9+Opus WebM muxer, hybrid Float32 color pipeline) — Dither Studio Web 2.6.0*  
**Body:**  
Hi everyone! Over the past months I’ve been building **Dither Studio Web** — a browser-based creative tool for dithering, halftone, printmaking, glitch and procedural animation that runs 100% locally in Web Workers (no backend, no uploads, no analytics).  
Some technical details from the v2.6.0 push:  
- **Hybrid Color Core (`color-core.js`):** Keeps `legacy-srgb` as the strict default for backward compatibility with existing presets, while allowing opt-in `linear-compositing` and chunked `Float32` processing (65k-pixel chunks = 2 MiB temp peak even on 8K) for `color.*` chains and 16-bit PNG/TIFF export.  
- **Custom WebM Muxer + WebCodecs:** Encodes VP9/VP8 video and Opus audio directly in the browser with EBML `Cues` and `Colour` metadata (`bt709` / `srgb` transfer).  
- **Compositing & Motion:** 4-level nested groups, 12 blend modes, brush/gradient/luminance/edge masks, plus a deterministic procedural motion engine with BPM sync.  
Tested primarily on desktop Chrome & Edge. Live app: https://dmitrylelee.github.io/dither-studio/app/ | Repo: https://github.com/DmitryLeLeE/dither-studio  
Would love technical feedback or edge-case reports!

### Вариант B — Creative Workflow (для r/PixelArt, r/graphic_design, r/creativecoding)
**Title:** *Free browser studio for Floyd-Steinberg dithering, CMYK halftone, linocut, glitch & WebM animation (no sign-up, runs locally)*  
**Body:**  
I wanted a fast, distraction-free browser studio where you can stack dithering, printmaking (linocut, etching, risograph), illustration and glitch effects without uploading photos to any server.  
In **Dither Studio Web 2.6.0**, you can:  
- Try 63 effects & 99 presets (or explore 9 variations at once in Look Lab)  
- Paint masks with a brush/gradient or stack nested groups with 12 blend modes  
- Animate parameters on a timeline with procedural motion + audio and export directly to WebM or SVG/PDF/PNG/TIFF.  
Try it directly in Chrome/Edge: https://dmitrylelee.github.io/dither-studio/app/ — feedback is very welcome!

### Короткое описание (GitHub / Social Bio)
> Browser-based creative studio for dithering, halftone, printmaking, glitch, procedural motion and WebM video — 63 effects, 99 presets, local Web Worker processing, `.dstudio` projects.

---

## 8. Feedback Mechanism

- Используются GitHub Issues (без сторонних аналитик и трекеров): обновлён [.github/ISSUE_TEMPLATE/general_feedback.yml](file:///e:/WORK/Studio/.github/ISSUE_TEMPLATE/general_feedback.yml) (`Web 2.6.0`, тип использования, браузер и разрешение, без сбора персональных данных).
- CTA на странице `docs/launch/` ведёт на `issues/new/choose` и GitHub Discussions.

---

## 9. Проверка публичных утверждений (Product Claims)

| Утверждение | Классификация | Фактическое состояние |
|---|---|---|
| 63 эффекта, 99 пресетов, 9 категорий, 28 палитр | **Полностью поддерживается** | Подтверждено реестрами `algorithms.js` и тестами `e1-effects-presets-qa` |
| Web Workers, Look Lab, Smart Palette Lab, Brush Mask Studio, `.dstudio` | **Полностью поддерживается** | Проверено в Chrome и Edge без консольных ошибок |
| Timeline, Motion Engine, Audio/Video WebM (VP9/VP8 + Opus) | **Полностью поддерживается** | Подтверждено `ffprobe` и тестами C6/E1 |
| Linear Compositing, Float32 `color.*`, 16-bit PNG/TIFF | **Частично (для `color.*` и PNG/TIFF)** | 63 базовых эффекта и `<canvas>` превью работают в 8-bit; явно указано в README и `launch/` |
| Display P3 Preview/Export и ICC (`sRGB` / `Display P3`) | **Частично (matrix/TRC + P3 Canvas)** | Произвольные ICC (CMYK/AdobeRGB) помечаются `unsupported` |
| Мобильный интерфейс `390×844` | **Ограниченно** | Базовый просмотр/экспорт работают без `overflowX`; сложный монтаж — desktop-only |
| Firefox, Safari, WebGPU, `ImageData(float16)` | **Не поддерживается / не проверялось** | Не заявляются как поддерживаемые |

---

## 10–11. Результаты тестов и оставшиеся задачи

- **Автотесты (`node --test tests/web/*.cjs`):** `115 pass, 1 fail` — единственный сбой `tests/web/project.test.cjs:483` из-за локальной ошибки DLL `PIL._imaging` / `_ctypes` в `.venv` Python 3.11.9.
- **Документация (`docs_facts --check`, `gen_effects_doc --check`):** `exit 0`.
- **Браузерная проверка (`launch/` EN/RU и `/app/`):** подтверждена в Chrome и Edge.
- **Перед публичным запуском:**
  1. Ревью и коммит накопленных изменений ветки `C1–E2`.
  2. Починка/переустановка Python `Pillow` на CI/локальной среде.
  3. Ручная публикация GitHub Release `v2.6.0` и постов на Reddit.

---

## 12. Изменённые и созданные файлы этапа E2

- Созданы: `docs/launch/screenshots/01..06.png`, [before-after.gif](file:///e:/WORK/Studio/docs/launch/before-after.gif), [dither-studio-9x16.mp4](file:///e:/WORK/Studio/docs/launch/video/dither-studio-9x16.mp4), [capture_launch_media.cjs](file:///e:/WORK/Studio/tools/capture_launch_media.cjs), [LAUNCH_PACKAGE.md](file:///e:/WORK/Studio/docs/launch/LAUNCH_PACKAGE.md).
- Обновлены: [docs/launch/index.html](file:///e:/WORK/Studio/docs/launch/index.html), [docs/launch/ru/index.html](file:///e:/WORK/Studio/docs/launch/ru/index.html), [README.md](file:///e:/WORK/Studio/README.md), [general_feedback.yml](file:///e:/WORK/Studio/.github/ISSUE_TEMPLATE/general_feedback.yml).

---

## 13. Итоги E2.1 — Public Launch Final QA & Real Interaction Demo

### Классификация медиаматериалов
- **Готово к публикации:**
  - `docs/launch/index.html` (EN) и `docs/launch/ru/index.html` (RU): 0 ошибок JS, 47/47 изображений загружены в Chrome (`brokenImages: []`), `overflowX: false` на `1920×1080`, `1440×900`, `1280×800`, `390×844` в Chrome и Edge; SEO-теги (`title`, `description`, `canonical`, `og:*`, `favicon`, `hreflang`) подтверждены.
  - `docs/launch/screenshots/01..06.png`: 6 реальных скриншотов Chrome (`1440×900`).
  - `docs/launch/before-after.gif`: `720×480`, `15 fps`, `66` кадров, `4.40 s`, `32 КБ`, `ffmpeg -v error` decode exit `0`.
  - `docs/launch/video/dither-studio-demo-9x16.mp4` (**реальная запись взаимодействия** через Chrome CDP `Page.startScreencast`): `1080×1920` (9:16), H.264 High, `30 fps`, `23.60 s`, `708` кадров, без лишних аудиодорожек, `868 441 Б`, `ffmpeg -v error` decode exit `0`.
  - `README.md` и `.github/ISSUE_TEMPLATE/general_feedback.yml` (валидный GitHub YAML без табуляций).
- **Готово как тизер:**
  - `docs/launch/video/dither-studio-9x16.mp4` (`1080×1920`, H.264, `30 fps`, `22.03 s`, `575 332 Б`, `ffmpeg -v error` decode exit `0`) — feature montage из 6 реальных скриншотов; не выдаётся за запись живого экрана.
- **Требует дополнительной подготовки (внешние/средовые задачи):**
  - В `.venv` Python 3.11.9 повреждена загрузка DLL `PIL._imaging` / `_ctypes`, при этом системный `D:\Python311\python.exe` импортирует `PIL._imaging` и `ditherstudio.core.project.Project` успешно (`SYS_PILLOW_OK`, `CORE_IMPORT_OK`). Для 100% прохождения `project.test.cjs:483` нужно пересоздать/починить `.venv` на хосте.
  - Необходимо вручную выполнить commit/push и опубликовать GitHub Release `v2.6.0` и посты Reddit.
