# Базовый аудит перед финальной чисткой — 03.12.2026

Зафиксировано до правок этого прохода. Всё ниже — из команд и HTTP-ответов, а не из предыдущих
отчётов. Предыдущие отчёты проверялись на соответствие и в нескольких местах устарели: это и было
предметом работы.

## 1. Git

| Параметр | Значение |
|---|---|
| Ветка | `main` |
| HEAD | `89dbde664ce4b8a30717e0ca632b73082958dc91` — `fix(marketing): убрать неиспользуемые импорты в скриптах пакета` |
| `origin/main` | `89dbde66…` — совпадает с HEAD (`git ls-remote origin refs/heads/main`) |
| `git status` | чисто, кроме четырёх untracked-файлов ниже |
| `git diff` | пусто |

История верхних коммитов: `89dbde6` → `af13630` (публикация и первый отзыв) → `d6b82d0`
(починка кодировки соцсетей) → `6c7b796` (сам пакет запуска) → `bdfb578` (Web 2.0.1 polish).

**Пользовательские файлы (не трогать, в staging не добавлять):**

- `dither-studio-cleanup.patch`
- `dither-studio-cleanup-part2.patch`
- `dither-studio-ui-part3.patch`
- `web-csp-optional.patch`

Все четыре остались untracked и неизменёнными.

## 2. GitHub

| Поле | Фактическое значение |
|---|---|
| Description | «Dithering, halftone, riso and glitch studio. 35 effects in the browser, 32 in the Windows build. Source is public, licence proprietary.» |
| Website | `https://dmitrylelee.github.io/dither-studio/launch/` |
| Topics | 20: browser-app, cmyk, color-separation, creative-coding, dithering, error-diffusion, glitch-art, halftone, image-editor, image-processing, javascript, numba, numpy, pixel-art, print-design, pyside6, python, retro, risograph, webworker |
| Лицензия (GitHub) | `Other` — совпадает с `LICENSE.txt` (проприетарная, исходники открыты) |
| Discussions | включены, 1 тема: #2 «Dither Studio 2.0.0 — 35 effects…», категория Announcements, комментариев 0 |
| Issues | одна: #1 «Linux version», OPEN, метки `enhancement`, `needs-triage`, 1 комментарий владельца от 03.12.2026 16:45 UTC |
| Issue-шаблоны | `bug_report.yml`, `feature_request.yml`, `general_feedback.yml`, `ux_suggestion.yml`, `config.yml` — в репозитории; chooser отдаёт 200 |
| Метки проекта | 9 созданных: `needs-triage`, `feedback`, `ux`, `web`, `windows`, `priority-p0…p3` |
| Releases | v2.0.0 (latest), v1.1.0, v1.0.0, v0.1.0. Версии 2.0.1 как релиза **нет** |
| Pages | `status: built`, источник `main` / `docs`, HTTPS включён |

**Расхождение с предыдущим аудитом:** утверждение «Issue #1 без ответа и без меток» больше не
верно — ответ и метки появились 03.12.2026 (коммит `af13630` и действие в GitHub). Трекер
`FEEDBACK_TRACKER.md` на момент аудита был ближе к правде, чем отчёт, но всё равно требовал
уточнений (приоритет p3 в таблице против отсутствия метки `priority-p3`).

## 3. Публичные страницы

| URL | Код | Размер | Last-Modified |
|---|---|---|---|
| `…/` (основной лендинг) | 200 | 38 841 B | 03.12.2026 16:51 GMT |
| `…/launch/` (EN) | 200 | 27 512 B | 03.12.2026 16:51 GMT |
| `…/launch/ru/` | 200 | 32 939 B | 03.12.2026 16:51 GMT |
| `…/app/` (приложение) | 200 | 56 668 B | 03.12.2026 16:51 GMT |

## 4. Найденные проблемы (что правилось дальше)

| # | Проблема | Где | Тяжесть |
|---|---|---|---|
| 1 | `export print-ready files` — обещание шире возможностей (PDF без PDF/X, ICC не применяется) | `docs/launch/index.html`, генератор `build_site.py` | P2 |
| 2 | RU-страница: английские кикеры `Before / after`, `Workflow`, `Features`, `Privacy`, `Presets`, `Feedback`, подписи `Before`/`After`, английские JSON-LD и alt | `docs/launch/ru/index.html` | P2 |
| 3 | `Atkison` вместо `Atkinson` | RU-страница и генератор | P2 |
| 4 | `Превратите фото` + `<br>` читается как «фотов» (текст для скринридера и копипаста) | обе страницы | P3 |
| 5 | Mojibake в соцсетях: 173 маркера в 7 файлах (`РєРЅРѕРїРєРё`, `45В°`, `в†’`, `Г—`) + удвоенный CRLF (`\r\r\n`) во всех 9 файлах | `marketing/launch/social/*.md` | P1 |
| 6 | `social/README.md` утверждал, что GIF и пресс-кит не созданы, а посты «media-blocked» | `social/README.md` §ASSETS | P1 |
| 7 | README пакета противоречил сам себе: «ничего не публиковалось» в шапке и «опубликовано» в §0; HEAD `d6b82d0` вместо `89dbde6` | `marketing/launch/README.md` | P1 |
| 8 | QA-отчёт утверждал, что страница «ещё не опубликована» | `qa/QA_REPORT.md` §6 | P1 |
| 9 | `windows-app.webp` подписан как окно Windows 1.1.0, а побайтово совпадал с веб-скриншотом (бейдж `WEB`, кнопка `Website`) | `press-kit/screenshots/`, `assets/ui/desktop-app.webp`, страница `/launch/` | P1 |
| 10 | Манифест `qa/ASSETS.json` устарел на 17 файлов, включал `__pycache__/*.pyc` | `qa/ASSETS.json` | P2 |
| 11 | Ссылка на `tools/qa_media.py` без указания, что скрипт лежит в навыке `project-release-kit` | `video/script.md` | P3 |
| 12 | Лицензионные формулировки местами шире лицензии (`free to use`, «Бесплатная веб-версия») | `social/instagram.md`, `press-kit/README.md` | P2 |

## 5. Что проверено и оказалось в порядке

- Все четыре публичных URL отдают 200; Pages собран из `main`/`docs`.
- Issues/Discussions/About/Releases соответствуют документации пакета (кроме перечисленного выше).
- Версии в текстах: Web 2.0.0 и Windows 1.1.0, релиза 2.0.1 нет ни в одном документе.
- Видео: h264 High / yuv420p, 1080×1920, 30 fps, дорожка aac 48 кГц; 36.4 с и 15.0 с.
- GIF: 720×596, бесконечный цикл, 6–8 кадров.
- Ссылки пресс-кита (7 внешних URL) отдают 200.
