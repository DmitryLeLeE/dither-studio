# Repository Presentation, Bilingual Documentation & Licensing Audit (F1)

Дата: 08.12.2026
Релиз: **Dither Studio Web 2.6.0** (тег `web-v2.6.0`) · **Windows 1.1.0** (тег `v1.1.0`)

---

## 1. Структура нового `README.md` (English, основной документ)

1. Переключатель языка (`English | Русский`) + логотип (`ditherstudio/assets/icon.png`) + заголовок и tagline + статусные бейджи + прямые CTA-ссылки + главный скриншот (`docs/launch/screenshots/01-main-workspace.png`).
2. **What Is Dither Studio** — позиционирование продукта и разделение независимых веток релизов (Web 2.6.0 и Windows 1.1.0).
3. **Main Features** — ключевые возможности (63 эффекта в 9 категориях, 99 пресетов, 28 палитр, 12 Blend Modes, модули студии 2.6).
4. **Showcase** — 3-колоночная витрина (`03-halftone-printmaking.png`, `04-glitch-illustration.png`, `05-masks-groups.png`).
5. **Before / After** — живая GIF-анимация (`docs/launch/before-after.gif`) и режим сравнения (`02-dithering-compare.png`).
6. **Web and Windows Builds** — таблица сравнения и таблица прямых ссылок на скачивание (`v1.1.0` ZIP, installer, `SHA256SUMS.txt` и Web App).
7. **Core Capabilities** — подробный разбор возможностей (Dithering & Halftone, Printmaking & Illustration, Masks & Geometry, Batch, Video & Motion).
8. **Quick Start** — Web App, Windows Portable, запуск из исходников, CLI.
9. **Project Format & Export** — `.dstudio` v2, растровый, векторный и печатный экспорт.
10. **Browser Support** — подтверждённая совместимость с desktop Chrome и Edge, ограничения мобильной раскладки, нетестированные браузеры.
11. **Limitations** — честный список ограничений (8-bit базовый движок, ICC, EXIF, PDF/CMYK, Brush Mask Studio, Look Lab / Palette Lab, i18n-исключения, отсутствие GIF/APNG и Linux/macOS сборок, неподписанный установщик).
12. **Documentation** — таблица ссылок на документацию.
13. **License** — проприетарный статус, пояснение, что репозиторий не является Open Source, ссылки на `LICENSE.txt` и `THIRD_PARTY_NOTICES.md`.
14. **Feedback / Issues / Discussions**.

## 2. Структура `README_RU.md` (полноценная русская версия)

Полностью симметрична `README.md` (те же 14 разделов, переключатель `English | Русский`, изображения, таблицы, бейджи, ограничения, ссылки на `docs/launch/ru/` и русифицированные описания с соблюдением буквы «Ё»).

## 3. Список обновлённых документов

- `README.md` — переведён на профессиональный английский, приведён к структуре презентации продукта с актуальными счётчиками (63 / 99 / 28 / 9 / 12).
- `README_RU.md` — создан как полноценная русская версия.
- `PROJECT_STATUS.md` — статус Web 2.6.0 обновлён на `Released` со ссылками на `web-v2.6.0`, Web App и Product Page; исправлены устаревшие счётчики (`58` → `63`, `79` → `99`, `49` → `63`, `8 категорий` → `9 категорий`).
- `WEB.md` — исправлены устаревшие счётчики (`49` → `63`, `53` → `99`, `17 своих` → `31 свой`).
- `docs/WEB_FACTS.md` — перегенерирован штатным скриптом `node tools/docs_facts.cjs`.
- `tools/release_links.cjs` — `WEB.releasePage` обновлён с `v2.0.0` на `web-v2.6.0`.
- `tests/web/docs-facts.test.cjs` — расширен для одновременной проверки английского `README.md` и русского `README_RU.md`.
- `LICENSE.txt` и `THIRD_PARTY_NOTICES.md` — структурирована проприетарная лицензия и вынесены уведомления о сторонних компонентах.

## 4. Используемые badges и их URL

| Бейдж | URL изображения | Назначение |
|---|---|---|
| **CI** | `https://github.com/DmitryLeLeE/dither-studio/actions/workflows/ci.yml/badge.svg` | Реальный статус `.github/workflows/ci.yml` (`200 OK`) |
| **Web Release** | `https://img.shields.io/badge/Web%20Release-2.6.0-d94a7c?style=flat-square` | Ссылка на `releases/tag/web-v2.6.0` (`200 OK`) |
| **Web App** | `https://img.shields.io/badge/Web%20App-Live%20Online-2b7a78?style=flat-square` | Ссылка на `dmitrylelee.github.io/dither-studio/app/` (`200 OK`) |
| **Windows Build** | `https://img.shields.io/badge/Windows%20Build-v1.1.0-3a4a6b?style=flat-square` | Ссылка на `releases/tag/v1.1.0` (`200 OK`) |
| **Browser** | `https://img.shields.io/badge/Browser-Chrome%20%26%20Edge%20tested-4c6ef5?style=flat-square` | Якорь на раздел совместимости браузеров (`200 OK`) |
| **License** | `https://img.shields.io/badge/License-Proprietary-5f5560?style=flat-square` | Ссылка на `LICENSE.txt`, без ложного Open Source (`200 OK`) |

## 5. Social Preview image

- Путь: `docs/launch/img/github-social-preview.png`
- Размеры: **1280×640 px** (официальная рекомендация GitHub)
- Формат: **PNG**
- Вес: **345.8 KB** (< 1 MB)
- Дизайн: палитра Rose Quartz, фирменный пиксельный логотип, название **Dither Studio**, tagline, плашки `63 Effects`, `99 Presets`, `28 Palettes`, `12 Blend Modes`, реальный скриншот интерфейса 2.6.0 и 3 реальных результата (`Error Diffusion`, `CMYK Halftone`, `Linocut Print`).

## 6. Open Graph metadata

Проверены и дополнены недостающим `og:image:alt` три публичные страницы:
- `docs/launch/index.html` (`en_US`, `og:image` → `https://dmitrylelee.github.io/dither-studio/launch/img/og.png`, `1200×630`, `200 OK`).
- `docs/launch/ru/index.html` (`ru_RU`, `og:image` → `https://dmitrylelee.github.io/dither-studio/launch/img/og.png`, `1200×630`, `200 OK`).
- `docs/index.html` (`ru_RU`, `og:image` → `https://dmitrylelee.github.io/dither-studio/screenshot-main.png`, `1440×900`, `200 OK`).

## 7. GitHub About description и Topics

- **About description** (обновлён через `gh repo edit`):
  `Creative studio for dithering, halftone, printmaking, glitch & illustration. 63 effects & 99 presets in the browser (Web 2.6.0), 32 in the Windows build (1.1.0). Source public, proprietary license.`
- **Website URL**: `https://dmitrylelee.github.io/dither-studio/launch/`
- **Topics**: подтверждено наличие всех целевых топиков (`dithering`, `halftone`, `image-processing`, `creative-tools`, `printmaking`, `digital-art`, `browser-app`, `creative-coding`, `glitch-art`, а также релевантных технических тегов `pyside6`, `python`, `javascript`, `cmyk`, `color-separation`, `error-diffusion`, `image-editor`, `pixel-art`, `print-design`, `retro`, `risograph`, `webworker`).

## 8. Результат аудита лицензии

- В `pyproject.toml` указан корректный тип `license = { text = "Proprietary" }`, ложных SPDX-идентификаторов OSI (MIT/Apache/GPL) в метаданных проекта нет.
- Веб-приложение (`docs/app/*`) не имеет сторонних runtime-зависимостей (чистый JS/CSS/HTML, собственные кодеки, системные шрифты).
- Windows-сборка использует `numpy` (BSD-3-Clause), `Pillow` (MIT-CMU), `numba` (BSD-2-Clause), `PySide6/Qt` (LGPL-3.0, динамическая линковка).
- Ассеты в `ditherstudio/assets/` и `ditherstudio/gui/assets/` являются собственными ресурсами проекта.

## 9. Изменения `LICENSE.txt`

Без изменения разрешений и запретов текст структурирован по разделам (`Scope and Public Source Notice`, `Permitted Uses`, `Restrictions`, `Disclaimer of Warranty and Limitation of Liability`, `Third-Party Components`):
- явно указана применимость ко всем частям проекта (Web, Windows, документация, ассеты);
- добавлен явный дисклеймер `Public Source Notice` о том, что открытый исходный код не делает проект Open Source;
- сохранены `Copyright (c) 2026 Dmitry Papilin. All rights reserved.` и ссылка на `THIRD_PARTY_NOTICES.md`.

## 10. Third-party notices

Создан файл `THIRD_PARTY_NOTICES.md` с разделением на:
- Web Application (`docs/app/`): отсутствие сторонних runtime-зависимостей;
- Windows Desktop Build (`ditherstudio/`): `NumPy`, `Pillow`, `Numba`, `PySide6 / Qt 6`;
- Development & Testing Tools (не поставляются в сборках): `pytest`, `psutil`, `ruff`, `playwright`.

## 11. Исправленные 404 и ссылки

- Проверены ссылки на `qa/release_2_6/01.png`, `02.png`, `07.png`: в `docs/index.html` они уже заменены на реальные файлы `qa/release_2_6/01-start-screen.png`, `02-look-lab.png`, `07-showcase.png`.
- В `README.md` и `README_RU.md` убраны ссылки на отсутствовавшие/устаревшие пути `marketing/launch/...` и добавлен точный URL для `SHA256SUMS.txt`.
- Все 50+ локальных ссылок и изображений в `docs/index.html`, `docs/launch/index.html`, `docs/launch/ru/index.html`, а также 7 изображений и 13 локальных ссылок в `README.md` / `README_RU.md` проверены скриптом — пропущенных файлов нет.

## 12. Результаты всех тестов

| Проверка | Результат | Примечание |
|---|---|---|
| `node tools/docs_facts.cjs --check` | **PASS** | `docs/WEB_FACTS.md` синхронизирован |
| `node tools/gen_effects_doc.cjs --check` | **PASS** | `docs/EFFECTS.md` в порядке |
| `node tools/check_release_links.cjs` | **PASS** | Офлайн-проверка публичных ссылок |
| `node tools/check_release_links.cjs --live` | **PASS** | Все релизы, ассеты и URL GitHub Pages отдают `200 OK` |
| `python tools/check_doc_counts.py` | **PASS** | `desktop 32/20`, `web 63/99` согласованы |
| `python tools/check_version.py` | **PASS** | `2.0.0` согласована |
| `node tests/web/docs-facts.test.cjs` | **PASS** | 15/15 проверок пройдено |
| `node --test "tests/web/*.test.cjs"` (`DITHER_STUDIO_PYTHON=D:\Python311\python.exe`) | **118 pass, 0 fail** | Полный прогон включая `project.test.cjs` |
| Проверка живых бейджей и OG-изображений | **PASS** | Все 11 URL вернули HTTP `200` |

## 13. Оставшиеся ручные действия в GitHub Settings

1. **Загрузить Social Preview**: открыть `https://github.com/DmitryLeLeE/dither-studio/settings` → раздел **Social preview** → **Edit** → **Upload an image...** → выбрать `docs/launch/img/github-social-preview.png` (API GitHub не позволяет устанавливать это изображение программно).
2. После проверки изменений выполнить `git add`, `git commit` и `git push`.

## 14. Список изменённых и новых файлов

**Изменённые:**
- `README.md`
- `LICENSE.txt`
- `PROJECT_STATUS.md`
- `WEB.md`
- `docs/WEB_FACTS.md`
- `docs/index.html`
- `docs/launch/index.html`
- `docs/launch/ru/index.html`
- `tools/release_links.cjs`
- `tests/web/docs-facts.test.cjs`

**Новые:**
- `README_RU.md`
- `THIRD_PARTY_NOTICES.md`
- `docs/launch/img/github-social-preview.png`
- `docs/implementation/REPOSITORY_PRESENTATION_AUDIT.md`
