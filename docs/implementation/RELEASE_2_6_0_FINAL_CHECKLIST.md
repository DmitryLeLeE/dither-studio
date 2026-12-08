# E2.2 — Dither Studio Web 2.6.0 Release Candidate Final Checklist

**Ветка:** `main`  
**HEAD:** `36cb1d0` (`fix: кросс-платформенные проверки документации, прокси в QA-скриптах и гигиена веб-UI`)  
**Версия:** `2.6.0` (без изменений)  
**Статус:** Готово к финальному коммиту и контролируемой публикации (без автоматического commit/push/release).

---

## 1. Сводка Git Diff

- Изменено отслеживаемых файлов: `36` (`README.md`, `docs/`, `tests/web/`, `tools/`, `.github/ISSUE_TEMPLATE/general_feedback.yml`, `marketing/launch/website/build_site.py`, корневые `.md`).
- Новые (untracked) файлы и каталоги: модули `docs/app/` (`audio.js`, `color-core.js`, `motion.js`, `webm-muxer.js`), отчёты `docs/implementation/`, тестовые наборы `tests/web/`, launch-медиа (`docs/launch/screenshots/`, `docs/launch/video/`, `docs/launch/before-after.gif`, `docs/launch/img/fx-*.webp`, `marketing/launch/assets/showcase/*.webp`) и локальные QA/bench-скрипты `tools/`.
- Windows-приложение (`ditherstudio/`), секреты, токены и пароли не затронуты.

---

## 2. Группы изменений

1. **Основной веб-код:** `docs/app/index.html`, `docs/app/app.js`, `docs/app/pro.js`, `docs/app/project.js`, `docs/app/worker.js`, `docs/app/cache.js`, `docs/app/masklib.js`, `docs/app/modules.css`, `docs/app/i18n-app.js`, `docs/app/i18n-modules.js`.
2. **Эффекты и алгоритмы:** `docs/app/algorithms.js` (63 эффекта, 9 категорий, 12 blend modes, вложенные группы до 4 уровней, маски по яркости/краям/цвету, булевы операции), `docs/app/codec.js` (16-bit PNG/TIFF + `displayP3ICC()`).
3. **Video Studio:** `docs/app/motion.js`, `docs/app/audio.js`, `docs/app/webm-muxer.js`, `docs/app/timeline.js` (VP9/VP8 + Opus, EBML `Cues` и `Colour`).
4. **Professional Color:** `docs/app/color-core.js` (`DSA_COLOR`), политики `legacy-srgb` (default), `linear-compositing`, `high-precision`, `linear-high-precision`, чанкирование `65536` пкс (`2 МиБ` пик), `inspectICC`/`extractJpegICC`, P3 Canvas.
5. **Tests:** `tests/web/c1-effects.test.cjs`, `c2-printmaking.test.cjs`, `c3-illustration.test.cjs`, `c5-compositing.test.cjs`, `c5-hardening.test.cjs`, `c6-audio.test.cjs`, `color-core.test.cjs`, `d1-2-color-pipeline.test.cjs`, `d1-3-color-management.test.cjs`, `d1-4-final-qa.test.cjs`, `e1-effects-presets-qa.test.cjs`, `motion.test.cjs`, `timeline.test.cjs`, а также поддержка `DITHER_STUDIO_PYTHON` в `tests/web/project.test.cjs`.
6. **Documentation:** `README.md`, `ARCHITECTURE.md`, `CHANGELOG.md`, `PROJECT_STATUS.md`, `TESTING.md`, `USER_GUIDE.md`, `WEB.md`, `docs/EFFECTS.md`, `docs/WEB_FACTS.md`, `docs/implementation/VIDEO_STUDIO_2_0.md`, `PROFESSIONAL_COLOR_AUDIT.md`, `WEB_RELEASE_READINESS.md`, `RELEASE_2_6_0_FINAL_CHECKLIST.md`.
7. **Launch Assets:** `docs/launch/index.html`, `docs/launch/ru/index.html`, `docs/launch/styles.css`, `docs/launch/LAUNCH_PACKAGE.md`, `docs/launch/before-after.gif`, `docs/launch/screenshots/01..06.png`, `docs/launch/video/dither-studio-9x16.mp4` (тизер), `docs/launch/video/dither-studio-demo-9x16.mp4` (реальная запись), `docs/launch/img/fx-*.webp`, `marketing/launch/assets/showcase/*.webp`, `marketing/launch/website/build_site.py`.
8. **GitHub Workflows & Templates:** `.github/ISSUE_TEMPLATE/general_feedback.yml` (обновлён для `Web 2.6.0`).

---

## 3. Pillow Test Environment Recovery

- В локальном `.venv` (Python 3.11.9) не инициализируются нативные DLL (`PIL._imaging`, `_ctypes`).
- В `tests/web/project.test.cjs:481` добавлена кроссплатформенная поддержка переменной окружения `DITHER_STUDIO_PYTHON` (по умолчанию сохранён `.venv/Scripts/python.exe`, без хардкода локальных путей).
- При `DITHER_STUDIO_PYTHON=D:\Python311\python.exe` тест `project.test.cjs:483` (`desktop Project.load opens a project written by the web build`) проходит полностью (**15/15 PASS**).

---

## 4. Результат полного Test Suite

- `node --test tests/web/*.cjs` (с `DITHER_STUDIO_PYTHON=D:\Python311\python.exe`): **116 pass, 0 fail**.
- `node tools/docs_facts.cjs --check`: **exit 0**.
- `node tools/gen_effects_doc.cjs --check`: **exit 0**.
- `node tools/check_release_links.cjs`: **Release links: offline checks passed.**

---

## 5. Проверка Launch Assets

- **Chrome & Edge (`browser_launch_qa.cjs`):** обе страницы (`docs/launch/` EN и `docs/launch/ru/`) прошли проверку без ошибок JS (`errors: []`), все **47/47** изображений загружены (`brokenImages: []` в Chrome и Edge на EN и RU), `gifLoaded: true`, `overflowX: false` на `1920×1080`, `1440×900`, `1280×800`, `390×844`.
- **FFmpeg/FFprobe декодирование:** `before-after.gif` (`720×480`, 15 FPS, 32 КБ, `gif_decode=0`), тизер `dither-studio-9x16.mp4` (`1080×1920`, H.264, 30 FPS, 22.03 с, 562 КБ, `mp4_decode=0`), реальное демо `dither-studio-demo-9x16.mp4` (`1080×1920`, H.264, 30 FPS, 23.60 с, 848 КБ, `demo_mp4_decode=0`).

---

## 6. Проверка GitHub Pages

- Согласно `.github/workflows/ci.yml` (`web` и `browser` jobs) и структуре репозитория, сайт публикуется из каталога `docs/` (Web App — `/app/`, Landing — `/launch/` и `/launch/ru/`).
- Все пути в `docs/launch/` относительные (`screenshots/`, `before-after.gif`, `img/`, `../`), конфликтов с `/app/` нет, дополнительный workflow не требуется.

---

## 7–8. Проверка README, Release Draft и Public Claims

- `README.md`, `docs/launch/index.html`, `docs/launch/ru/index.html` и черновики в `docs/launch/LAUNCH_PACKAGE.md` согласованы с фактическим кодом: **63 эффекта**, **99 пресетов**, **9 категорий**, **12 blend modes**, Motion/Audio/Video (WebM VP9/VP8 + Opus), `Legacy sRGB` по умолчанию, `Float32` только для `color.*`, 16-bit PNG/TIFF для поддерживаемых операций, ICC только `sRGB` и `Display P3` (matrix/TRC), тестирование на desktop Chrome и Edge (Firefox/Safari, WebGPU, произвольные ICC и полноценный мобильный монтаж не заявляются).

---

## 9. Инвентаризация файлов (Release Manifest)

- **Обязательные исходники:** `docs/app/*` (включая `color-core.js`, `audio.js`, `motion.js`, `webm-muxer.js`, обновлённые `algorithms.js`, `app.js`, `pro.js`, `project.js`, `codec.js`, `timeline.js`, `worker.js`, `index.html`).
- **Документация:** `README.md`, `CHANGELOG.md`, `docs/EFFECTS.md`, `docs/WEB_FACTS.md`, `docs/implementation/*.md`, корневые `.md`.
- **Тесты:** `tests/web/*.cjs`, `tests/web/*.json`.
- **Launch Assets (обязательные для Pages):** `docs/launch/index.html`, `docs/launch/ru/index.html`, `docs/launch/styles.css`, `docs/launch/before-after.gif`, `docs/launch/screenshots/01..06.png`, `docs/launch/img/fx-*.webp`, `.github/ISSUE_TEMPLATE/general_feedback.yml`.
- **Демонстрационные видео (опционально в Git / для соцсетей и Release):** `docs/launch/video/dither-studio-9x16.mp4` (`562 КБ`), `docs/launch/video/dither-studio-demo-9x16.mp4` (`848 КБ`), `docs/launch/LAUNCH_PACKAGE.md`.
- **Локальные инструменты QA (вспомогательные скрипты в `tools/`):** `tools/browser_d1_3_check.cjs`, `tools/browser_d1_4_qa.cjs`, `tools/browser_e1_qa.cjs`, `tools/browser_launch_qa.cjs`, `tools/capture_launch_media.cjs`, `tools/record_real_demo.cjs`, `tools/color_core_bench.cjs`, `tools/d1_2_color_bench.cjs` (при желании можно не включать в публичный коммит или оставить в `tools/` как reproducible QA-скрипты).

---

## 10. Рекомендуемая структура логических коммитов

1. `feat(web): add C1-C6 effects, motion engine, audio/video studio and compositing` (`docs/app/*`, `tests/web/c1..c6,motion,timeline`)
2. `feat(color): add D1 color-core, linear compositing, Float32 color.* and ICC/Display P3` (`docs/app/color-core.js`, `algorithms.js`, `codec.js`, `pro.js`, `project.js`, `tests/web/color-core..d1-4`)
3. `docs(launch): add E1/E2 launch pages, screenshots, before/after GIF, demo MP4 and release checklist` (`README.md`, `docs/launch/*`, `docs/implementation/*`, `.github/ISSUE_TEMPLATE/general_feedback.yml`, `docs/WEB_FACTS.md`, `docs/EFFECTS.md`)

---

## 11–12. Ограничения и итог публикации (`E2.4.1`)

- **Ограничения:** базовые 63 эффекта и `<canvas>` превью работают в 8-bit; 16-bit поддерживается только в `color.*` цепочках; произвольные ICC помечаются `unsupported`; Firefox/Safari не тестировались; мобильный режим (`390×844`) не заменяет полноценный desktop-level workflow; локальный `.venv` требует переустановки `Pillow` (обходится через `DITHER_STUDIO_PYTHON`).
- **Фактическая публикация (08.12.2026):**
  - Коммиты в `main`: `439e59d` (Web App 2.6.0), `790d83e` (Public Launch Package), `8425273` (Showcase assets), `10a0c21` (CI/i18n/counts fix), `f865f76` (Pipeline/shell EN i18n fix).
  - Тег `web-v2.6.0` (`75220e4a725d32d506be1435c23c2e99a1568d82`) -> `f865f76`; прежний тег `v2.6.0` (`30a5d13` -> `1ed8301`) и прежний Release `v2.6.0` сохранены без изменений.
  - CI (`48087262998`): `Version consistency`, `Web algorithm tests`, `Lint (ruff)`, `Desktop tests`, `Browser smoke` — все `success`.
  - GitHub Pages (`48087261677`): `success` (`https://dmitrylelee.github.io/dither-studio/`, `/app/`, `/launch/`, `/launch/ru/`).
  - GitHub Release: <https://github.com/DmitryLeLeE/dither-studio/releases/tag/web-v2.6.0>.
  - Посты Reddit остаются в черновиках `docs/launch/LAUNCH_PACKAGE.md` для ручной публикации.
