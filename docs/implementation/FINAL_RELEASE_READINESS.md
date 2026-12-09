# W3 · Final Release Readiness — Dither Studio (отчёт)

Дата: 2026-12-09. Итоговый статус: **READY WITH EXTERNAL LIMITATIONS**.

---

## 1. Обновлённые страницы и файлы

| Ресурс | Что исправлено в W3 |
|---|---|
| [docs/launch/img/og.png](../../docs/launch/img/og.png) | Заменена устаревшая картинка (`35 effects · 32 presets`, наезд текста) на актуальный баннер `1200×630` в Rose Quartz Light Theme (`WEB 2.6.0 · WINDOWS 1.1.0`, `63 Effects`, `99 Presets`, `28 Palettes`, `12 Blend Modes`). |
| [docs/index.html](../../docs/index.html) | `og:image` и `twitter:image` переведены с `screenshot-main.png` (где стояли ошибочные размеры `1440×900` при фактическом `1500×940`) на `https://dmitrylelee.github.io/dither-studio/launch/img/og.png` (`1200×630`). |
| [docs/app/index.html](../../docs/app/index.html) | Устранён относительный `og:image="../screenshot-main.png"` — задан абсолютный `https://dmitrylelee.github.io/dither-studio/launch/img/og.png` (`1200×630`), добавлены `og:url`, `og:site_name`, `og:image:width/height/alt` и полный набор `twitter:*` тегов. |
| [docs/app/start-screen.js](../../docs/app/start-screen.js) | Заменены устаревшие «49 эффектов» / «49 effects» на актуальные **63 эффекта** / **63 effects** (RU/EN подзаголовок и карточка библиотеки). |
| [docs/launch/ru/index.html](../../docs/launch/ru/index.html) | Исправлено согласование числительного («63 эффектов» → «63 эффекта» в метатегах, JSON-LD, карточках и FAQ). |
| [docs/sitemap.xml](../../docs/sitemap.xml) | Обновлена дата `lastmod` до `2026-12-09`. |
| [docs/implementation/SOCIAL_PREVIEW_DIAGNOSTIC.md](SOCIAL_PREVIEW_DIAGNOSTIC.md) | Зафиксирована трёхуровневая диагностика Social Preview (GitHub Repo, GitHub Pages, кеш). |

### Состояние остальных страниц (аудит W3)
- `README.md` и `README_RU.md`: уже содержат актуальные версии (`Web 2.6.0`, `Windows 1.1.0`), `63 effects` / `99 presets` / `28 palettes` / `12 Blend Modes`, ограничения, явное указание на проприетарную лицензию (без Open Source), рабочие ссылки на релиз `v1.1.0` и `web-v2.6.0`. Все изображения из README проверены на диске и присутствуют.
- `docs/launch/index.html` и `docs/launch/ru/index.html`: содержат актуальные данные Web 2.6.0, Windows 1.1.0, `canonical`, `hreflang` (`en`/`ru`/`x-default`) и JSON-LD.

---

## 2. Состояние Social Preview и первопричина

Подробно в [SOCIAL_PREVIEW_DIAGNOSTIC.md](SOCIAL_PREVIEW_DIAGNOSTIC.md):
1. **GitHub Repository (`https://github.com/DmitryLeLeE/dither-studio`)**: `og:image` и `twitter:image` указывают на `https://repository-images.githubusercontent.com/1474673273/d7e22049-6cdb-40a4-b76d-e641c992d836` (HTTP **200 OK**, `image/png`, `354 093` B, `1280×640`). Проблем со стороны GitHub нет; если внешние площадки показывают старую картинку, это кеш конкретной платформы.
2. **GitHub Pages (`/dither-studio/app/` и `/dither-studio/`)**: обнаружены и исправлены относительный `og:image` в `docs/app/index.html`, несоответствие `og:image:width/height` в `docs/index.html` и устаревший `docs/launch/img/og.png` (`35 effects`).

---

## 3. Визуальная проверка (`docs/implementation/final-presentation/`)

Проверены 4 страницы (`home`, `launch_en`, `launch_ru`, `app_start`) на 5 разрешениях (`1920×1080`, `1440×900`, `1280×800`, `768×1024`, `390×844`):
- `ovX = 0` на всех 20 проверках.
- Консольные ошибки (`pageerror`): `0`.
- Битых изображений с заданным `src`: `0` (в `app_start` зафиксирован только 1 скрытый `<img>` сравнения без `src` до открытия документа).
- Ключевые скриншоты: [home_1440x900.png](final-presentation/home_1440x900.png), [home_390x844.png](final-presentation/home_390x844.png), [launch_ru_1440x900.png](final-presentation/launch_ru_1440x900.png), [app_start_1440x900.png](final-presentation/app_start_1440x900.png).

---

## 4. Проверка публичных ссылок (HTTP)

Все 12 проверенных URL (`dmitrylelee.github.io/dither-studio/`, `/launch/`, `/launch/ru/`, `/app/`, `og.png`, `robots.txt`, `sitemap.xml`, теги `web-v2.6.0`, `v1.1.0`, файлы `DitherStudio-1.1.0-win64.zip`, `DitherStudio-1.1.0-setup.exe`, `SHA256SUMS.txt`) вернули **HTTP 200 OK**.

---

## 5. Результаты тестирования

| Проверка | Результат | Статус |
|---|---|---|
| `npm run test:unit` (с `DITHER_STUDIO_PYTHON=D:\Python311\python.exe`) | 118/118 пройдено; `WEB_FACTS.md`, `EFFECTS.md`, `check_release_links.cjs` OK | VERIFIED |
| `npm run test:browser:smoke` | `browser smoke: OK`, `mobile: bottom sheets OK` | VERIFIED |
| Визуальный аудит презентации (`final-presentation/`, 4×5) | `ovX = 0`, `errors = 0`, CTA ведут на `/app/` | VERIFIED |
| W2 Responsive & a11y (`W2_S8_REPORT.md`) | 11 разрешений `ovX = 0`, `axe-core = 0` нарушений, WebM `vp9+opus` OK | VERIFIED |
| HTTP-проверка 12 публичных URL | Все 12 вернули `200 OK` | VERIFIED |

---

## 6. Известные внешние ограничения (почему `READY WITH EXTERNAL LIMITATIONS`)

1. Обновление метатегов GitHub Pages (`docs/index.html`, `docs/app/index.html`, `docs/launch/img/og.png`) вступит в силу на живом домене `dmitrylelee.github.io` только после `git push` и автоматического деплоя GitHub Pages; после деплоя может потребоваться сброс кеша превью в мессенджерах (например, `@WebpageBot` в Telegram).
2. `DitherStudio-1.1.0-setup.exe` не имеет цифровой подписи (SmartScreen), а часть новых строк Web 2.6 в EN-режиме остаётся на русском языке (выявлено `web_a11y_check.py`).
3. Использован `READY WITH EXTERNAL LIMITATIONS` как честный статус.

---

## 7. Post-Push Verification (W3.1)

1. **SHA опубликованных коммитов**:
   - `3db6f64d21113654f855404f1fb25ad2bde45625` — `chore(release): finalize Dither Studio Web presentation` (отправлен `2026-12-09 12:00 +04:00`).
   - `6aceb0a2e65e9031cc506028cd3598cca49fadfe` — `fix(ci): align browser checks and ruff lint with W2/W3 UI` (отправлен `2026-12-09 12:28 +04:00`, приведение `ruff` и CI-проверок `web_ui_check.py`, `web_phase2_check.py`, `web_phase5_check.py`, `web_phase6_check.py` + `i18n-app.js` к архитектуре W2/W3).
2. **Состояние GitHub Actions (`CI`, run `48261114063`)**:
   - Ссылка: <https://github.com/DmitryLeLeE/dither-studio/actions/runs/48261114063>
   - `Detect changed paths`: **PASSED** (14s)
   - `Version consistency`: **PASSED** (8s)
   - `Lint (ruff)`: **PASSED** (10s)
   - `Web algorithm tests (Node 22)`: **PASSED** (15s)
   - `Desktop tests (Windows, Python 3.11)`: **PASSED** (4m30s)
   - `Browser smoke (Chromium)` (включая `web_smoke`, phase 1–6, mask, interface, 16-bit/EXIF, SVG visual): **PASSED** (7m4s)
3. **Состояние GitHub Pages deployment (run `48261122583`)**:
   - Ссылка: <https://github.com/DmitryLeLeE/dither-studio/actions/runs/48261122583>
   - Статус: **PASSED** (`build`, `deploy`, `report-build-status`).
4. **HTTP-статусы живых URL**:
   - `https://github.com/DmitryLeLeE/dither-studio` — **200 OK**
   - `https://github.com/DmitryLeLeE/dither-studio/blob/main/README_RU.md` — **200 OK**
   - `https://dmitrylelee.github.io/dither-studio/` — **200 OK**
   - `https://dmitrylelee.github.io/dither-studio/launch/` — **200 OK**
   - `https://dmitrylelee.github.io/dither-studio/launch/ru/` — **200 OK**
   - `https://dmitrylelee.github.io/dither-studio/app/` — **200 OK**
   - `https://dmitrylelee.github.io/dither-studio/launch/img/og.png` — **200 OK** (`442 447` байт, `1200×630`, SHA-256 prefix `0780e4408c9f` совпадает с локальным файлом)
   - `https://repository-images.githubusercontent.com/1474673273/d7e22049-6cdb-40a4-b76d-e641c992d836` — **200 OK** (`354 093` байт, `1280×640`)
5. **GitHub Repository Social Preview**: активен и отдаётся без авторизации (`1280×640` PNG, `WEB 2.6.0 · WINDOWS 1.1.0`, `63 Effects`, `99 Presets`, `28 Palettes`, `12 Blend Modes`).
6. **GitHub Pages Open Graph**: на всех 4 страницах (`/`, `/launch/`, `/launch/ru/`, `/app/`) выставлены абсолютный `og:image` (`.../launch/img/og.png`, `1200×630`), `twitter:card="summary_large_image"` и `canonical`; старые значения (`2.5.0`, `49 эффектов`) отсутствуют.
7. **README EN/RU на GitHub**: обе версии опубликованы, согласованы, используют актуальные версии (`2.6.0` / `1.1.0`), корректные изображения и проприетарную лицензию (без Open Source).
8. **Launch EN/RU (живой smoke)**: `1440×900`, `1280×800`, `768×1024`, `390×844` — `ovX = 0`, `errors = []`.
9. **Web App (живой smoke)**: `ovX = 0`, `errors = []`, стартовый экран отображает `63` эффекта, клик по демо-проекту загружает холст (`canvasW = 900`) и скрывает стартовый экран.
10. **Остаточные внешние ограничения**:
    - Сторонние мессенджеры и соцсети могут хранить кеш прежних превью; обновление кеша выполняется их собственными инструментами (`@WebpageBot` в Telegram, Meta Sharing Debugger, LinkedIn Post Inspector).
    - Установщик `DitherStudio-1.1.0-setup.exe` не имеет цифровой подписи кода (Windows SmartScreen).

**Итоговый статус W3.1: READY WITH EXTERNAL LIMITATIONS.**

