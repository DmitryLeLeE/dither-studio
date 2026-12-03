# Dither Studio — маркетинговый пакет запуска

Комплект материалов для публичного запуска: страница, видео, GIF, тексты, пресс-кит и
система обратной связи. Статус каждого материала — в [`STATUS.md`](STATUS.md); там же
разделены «создан», «проверен», «в Git» и «опубликован».

Дата сборки: **03.12.2026**. Пакет собран на `89dbde6`, финальная чистка и публикация —
`63b5dac`. Продукт: **Web 2.0.0**, **Windows 1.1.0**.

## 0. Опубликовано (03.12.2026)

| Что | Где | Статус |
|---|---|---|
| Страница EN | https://dmitrylelee.github.io/dither-studio/launch/ | живая, 200 OK |
| Страница RU | https://dmitrylelee.github.io/dither-studio/launch/ru/ | живая, 200 OK |
| Коммиты | `6c7b796` (пакет), `d6b82d0` (починка кодировки), `af13630` (публикация и первый отзыв), `89dbde6` (чистка скриптов), `63b5dac` (финальная чистка: локализация RU, честный скриншот Windows, соцсети) в `main` | запушены, Pages задеплоен |
| Описание репозитория | About: описание веб- и Windows-сборок, homepage → `/launch/` | применено |
| Топики | 20 шт. (dithering … webworker) | применено |
| Discussions | включены, анонс в категории Announcements: [discussions/2](https://github.com/DmitryLeLeE/dither-studio/discussions/2) | опубликован |
| Формы обратной связи | https://github.com/DmitryLeLeE/dither-studio/issues/new/choose | 4 формы + 3 ссылки-контакта видны |
| Метки | `needs-triage`, `feedback`, `ux`, `web`, `windows`, `priority-p0…p3` | созданы |
| Первый реальный отзыв | [#1 «Linux version»](https://github.com/DmitryLeLeE/dither-studio/issues/1) | размечен и отвечен, внесён в трекер |

Не опубликовано (и почему): Reddit, X, Instagram, TikTok, YouTube Shorts, LinkedIn — в этой среде
нет доступа к аккаунтам и API этих площадок, автоматический постинг не выполнялся. Тексты лежат
в `social/` и готовы к копированию. Social preview в настройках GitHub нельзя загрузить через API —
файл лежит в `press-kit/social-preview/github-1280x640.png`, загружается вручную.

---

## 1. Что готово

| Материал | Статус | Где лежит |
|---|---|---|
| Продуктовый brief (проверенные факты) | READY | [`PRODUCT_BRIEF.md`](PRODUCT_BRIEF.md) |
| Бренд-гайд и визуальная система | READY | [`BRAND_GUIDE.md`](BRAND_GUIDE.md) |
| Продуктовая страница EN + RU | PUBLISHED | https://dmitrylelee.github.io/dither-studio/launch/ · `docs/launch/index.html`, `docs/launch/ru/index.html` |
| Демо-видео 9:16, 36.4 с | READY | [`video/dither-studio-demo-9x16.mp4`](video/dither-studio-demo-9x16.mp4) |
| Короткая версия 15 с | READY | [`video/dither-studio-demo-15s.mp4`](video/dither-studio-demo-15s.mp4) |
| Обложка видео 1080×1920 | READY | [`video/cover-9x16.png`](video/cover-9x16.png) |
| Раскадровка, сценарий, субтитры | READY | `video/storyboard.md`, `video/script.md`, `video/subtitles*.srt` |
| GIF: 4 анимации + кадры | READY | `gifs/` |
| Реальные скриншоты интерфейса (EN/RU) | READY | `assets/ui/` |
| Артефакты: до/после, 10 эффектов, 6 пресетов | READY | `assets/pairs/`, `assets/showcase/`, `assets/presets/` |
| Тексты Reddit (3 поста + запасные заголовки + ответы) | READY (формулировка лицензии выправлена) | [`social/reddit.md`](social/reddit.md) |
| X, Instagram, TikTok, YouTube, LinkedIn | READY | `social/*.md` |
| Анонс для GitHub Discussions + предложение README | READY (README не тронут) | [`social/github.md`](social/github.md) |
| Пресс-кит (знак, скриншоты, описания, превью) | READY | [`press-kit/README.md`](press-kit/README.md) |
| Шаблоны Issue для обратной связи | READY (нужно включить в GitHub) | `.github/ISSUE_TEMPLATE/` |
| Трекер обратной связи | READY (одно реальное обращение, без выдумок) | [`FEEDBACK_TRACKER.md`](FEEDBACK_TRACKER.md) |
| SEO: sitemap, robots, OG/Twitter, JSON-LD | READY | `docs/sitemap.xml`, `docs/robots.txt`, `docs/launch/` |
| Отчёт QA | READY | [`qa/QA_REPORT.md`](qa/QA_REPORT.md), `qa/ASSETS.json` |
| Манифест файлов с sha256 | READY (пересобран после правок) | [`qa/ASSETS.json`](qa/ASSETS.json) |

## 2. Что изменено в существующем проекте

Минимально и точечно:

- `docs/sitemap.xml` — добавлены две записи: `/launch/` и `/launch/ru/` (+ дата).
- `docs/index.html` — в десктопную и мобильную навигацию добавлена ссылка `Launch → launch/`.
  Вёрстка, тексты, i18n и JSON-LD не тронуты.
- `docs/robots.txt` — перезаписан тем же содержимым (ссылка на sitemap), без изменений по смыслу.

Ничего в `docs/app/` (само приложение), `ditherstudio/` (движок), `README.md`, версиях или
четырёх `.patch`-файлах не менялось. Тесты репозитория, проверяющие публичные ссылки и числа,
проходят: `node --test tests/web/docs-facts.test.cjs tests/web/release-links.test.cjs
tests/web/effects-doc.test.cjs` → 3 файла, 0 падений.

## 3. Как пересобрать

```powershell
$env:PYTHONUTF8 = "1"
python marketing\launch\tools\build_assets.py        # пары, галерея эффектов, пресеты, обложка
python marketing\launch\tools\build_ui.py            # скриншоты интерфейса EN/RU + мобильный
python marketing\launch\tools\build_gifs.py          # 4 GIF + ключевые кадры
python marketing\launch\tools\build_video_assets.py  # 9:16 артефакты + запись экрана
python marketing\launch\tools\build_video.py         # оба MP4 + синтез звука
python marketing\launch\tools\build_subs.py          # SRT (EN/RU, оба ролика)
python marketing\launch\tools\build_covers.py        # обложка, OG, локапы
python marketing\launch\tools\build_presskit.py      # сборка папки press-kit
python marketing\launch\website\build_site.py        # docs/launch/ (EN + RU) и docs/launch/img
python marketing\launch\tools\build_manifest.py      # qa/ASSETS.json
```

Последняя строка — не сборка, а проверка: `python marketing\launch\tools\check_marketing.py`
сверяет кодировку, ссылки, обязательные файлы, манифест, формулировки о печати и локализацию
русской страницы; код возврата 0 — замечаний нет.

Требуется: Python 3.11 (Pillow, numpy), ffmpeg в PATH, Playwright + Chromium.
Локальный сервер поднимают сами скрипты (`tools/serve_web.py`), интернет не нужен —
исходные фото и знак уже лежат в репозитории.

## 4. Как все материалы получены

- **Изображения.** Каждый «после» — рендер веб-сборки `docs/app/` через Playwright:
  `window.DSAPP` получает реальное изображение, шаги конвейера добавляются через `makeStep`,
  результат читается из `renderFullResult()`. Штамп «live render» на GIF — не декорация.
- **Скриншоты.** Живое приложение, реальные клики и перетаскивания мышью (маска), реальные
  диалоги экспорта и пакета.
- **Видео.** Реальные рендеры + скриншоты + запись взаимодействия (`record_video_dir`),
  собранные `ffmpeg` в 1080×1920/30 fps; звук синтезирован, чужих треков нет.
- **Тексты.** Только факты из `PRODUCT_BRIEF.md`, проверенные по коду/реестрам/релизам.

## 5. Что осталось за владельцем

Сделано публикацией 03.12.2026: страница (EN+RU), коммиты в `main`, деплой Pages, About и топики,
Discussions с анонсом, метки, формы обратной связи, ответ на первый отзыв.

Осталось именно то, что нельзя сделать из этой среды:

1. **Соцсети.** Reddit, X, Instagram, TikTok, YouTube, LinkedIn — нужны аккаунты и ручная загрузка
   медиа. Тексты готовы в `social/`, к каждому посту указан файл-вложение.
2. **Social preview репозитория.** GitHub не даёт API для загрузки картинки: Settings → General →
   Social preview → загрузить `press-kit/social-preview/github-1280x640.png`.
3. **README hero-блок** — применён 03.12.2026: шапка, ссылки на страницу продукта и обратную связь,
   блок «Лицензия и обратная связь».
4. **Reddit r/graphic_design.** Формулировка зафиксирована: «free for personal use under the
   project's proprietary licence». Все три поста готовы; правила сабреддита всё равно
   перечитать перед публикацией.
5. **Локализация интерфейса.** В EN-версии приложения остаются русские строки в маске и части
   подсказок (`Режим маски`, `Выход из режима маски`, «N шага(ов)» в галерее пресетов). Это
   фактическое состояние продукта; на скриншотах оно видно. Правка i18n — отдельная задача вне
   маркетингового пакета. Страница продукта при этом локализована полностью (EN и RU).
6. **Версия.** Тэга `v2.0.1` и релиза с таким номером не существует; везде указана 2.0.0.

## 6. Ограничения среды

- Нет генератора изображений и видео-модели: всё собрано из реальных рендеров и вёрстки.
- Запись нативного Qt-окна невозможна: Windows-сборка показана реальным скриншотом из репозитория.
- TTS-сервиса нет: ролик без закадрового голоса, смысл несут титры и субтитры.
- Reddit отдаёт 403 на серверные запросы: правила сообществ прочитаны через зеркало
  (Redlib `safereddit.com`), ссылки на канонические страницы указаны в `social/reddit.md`.

## 7. Структура

```
marketing/launch/
  README.md               этот файл
  STATUS.md               единая таблица: создан / проверен / в Git / опубликован / утверждён
  FINAL_AUDIT_BASELINE.md снимок состояния до финальной чистки (git, GitHub, живые URL)
  PRODUCT_BRIEF.md        проверенные факты (единственный источник чисел)
  BRAND_GUIDE.md          палитра, типографика, логотип, правила изображений
  FEEDBACK_TRACKER.md     как собирать и разбирать обратную связь
  licenses-and-sources.md источники и права на фото/шрифты/звук
  source-photos/          три CC0/PDM исходника
  assets/                 артефакты и скриншоты (webp)
  gifs/                   четыре GIF + ключевые кадры
  video/                  два MP4, обложка, субтитры, раскадровка, сценарий, кадры
  press-kit/              знак, скриншоты, social preview, README с описаниями
  social/                 Reddit, X, Instagram, TikTok, YouTube, LinkedIn, GitHub, CTA
  website/build_site.py   генератор страницы docs/launch/ (EN + RU)
  tools/                  весь конвейер: рендер, GIF, видео, обложки, проверки;
                          check_marketing.py — финальная проверка пакета одной командой
  qa/                     отчёты проверок и манифест с sha256
  .gitignore              исключает .cache/ (532 МБ промежуточных файлов)
```
