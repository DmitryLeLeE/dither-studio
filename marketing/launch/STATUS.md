# Dither Studio — состояние маркетингового пакета

Единая таблица статусов. Заполнена по фактам, проверенным 03.12.2026 командами, а не по памяти
документов.

Обозначения — разные вещи, их нельзя смешивать:

- **Created** — файл существует в рабочем дереве.
- **Tested** — проверен технически (ffprobe, Pillow, `visual_check`, `claim_check`, HTTP-код).
- **Committed** — лежит в Git (`git ls-files`).
- **Published** — доступен по публичному URL (GitHub Pages, GitHub UI).
- **Approved** — владелец посмотрел и разрешил публиковать как есть. Этот столбец ставит человек,
  не агент: пустое значение означает «ждёт утверждения», а не «плохо».

## 1. Продуктовые страницы

| Материал | Created | Tested | Committed | Published | Approved |
|---|---|---|---|---|---|
| Product Page EN (`docs/launch/index.html`) | да | да: `visual_check` 390×844 и 1440×900, 0 ошибок консоли и сети | да | да: `https://dmitrylelee.github.io/dither-studio/launch/` → 200 | ждёт |
| Product Page RU (`docs/launch/ru/index.html`) | да | да: тот же прогон + проверка локализации | да | да: `…/launch/ru/` → 200 | ждёт |
| SEO-обвязка (canonical, hreflang, OG, JSON-LD) | да | да: JSON-LD разбирается, `inLanguage` совпадает с языком страницы | да | да | ждёт |

Правки 03.12.2026 (локализация RU, печатные формулировки, честный скриншот Windows) вошли
в коммит `63b5dac` и опубликованы: Pages пересобран, `/launch/` и `/launch/ru/` отдают новую
версию (проверено живыми запросами и `visual_check`).

## 2. Видео и анимация

| Материал | Created | Tested | Committed | Published | Approved |
|---|---|---|---|---|---|
| Основной ролик 9:16, 36.4 с | да | да: `ffprobe` h264/yuv420p 1080×1920, 30 fps, aac 48 кГц | да | частично: файл открыт в репозитории, на странице не встроен | ждёт |
| Короткий ролик 15 с | да | да: те же параметры, 450 кадров | да | частично: файл в репозитории | ждёт |
| Обложка 1080×1920 + кадры раскадровки | да | да: Pillow, размеры совпадают | да | нет | ждёт |
| Субтитры SRT (EN/RU, оба ролика) | да | да: UTF-8 без BOM, ≤ 42 символа в строке, тайминги монотонны | да | нет (в видео не вшиты — загружаются отдельно) | ждёт |
| GIF: 4 анимации (720×596, loop=0) | да | да: 6–8 кадров, 5.1–6.3 с, подписи читаемы | да | частично: файлы в репозитории, на странице не показаны | ждёт |

## 3. Пресс-кит

| Материал | Created | Tested | Committed | Published | Approved |
|---|---|---|---|---|---|
| Логотип, иконка, аватар, локапы | да | да: размеры сверены Pillow | да | да: файлы в репозитории | ждёт |
| Скриншоты (веб EN/RU, мобильный, Windows 1.1.0) | да | да: реальные кадры, `windows-app.webp` — настоящий PySide6-снимок | да | да | ждёт |
| Social preview 1200×630 и 1280×640 | да | да | да | да (файл); в настройках GitHub — **руками** | ждёт |
| Описания (короткое/длинное, EN/RU) | да | да: числа сверены с кодом | да | да | ждёт |

## 4. Тексты для площадок

| Материал | Created | Tested | Committed | Published | Approved |
|---|---|---|---|---|---|
| Reddit: 3 поста + заголовки + ответы | да | да: кодировка, ссылки, `claim_check` | да | **нет** — публикует владелец вручную | ждёт |
| X: тред + одиночный пост | да | да | да | **нет** | ждёт |
| Instagram: карусель | да | да | да | **нет** | ждёт |
| TikTok: подпись + раскадровка | да | да | да | **нет** | ждёт |
| YouTube Shorts: название, описание, теги | да | да | да | **нет** | ждёт |
| LinkedIn: инженерный пост | да | да | да | **нет** | ждёт |
| GitHub Discussions: анонс | да | да: ссылки, изображения, версии | да | да: [discussions/2](https://github.com/DmitryLeLeE/dither-studio/discussions/2) | применён |

## 5. Обратная связь и документация

| Материал | Created | Tested | Committed | Published | Approved |
|---|---|---|---|---|---|
| 4 формы Issue + `config.yml` (3 контакта) | да | да: YAML разобран, chooser отдаёт 200 | да | да | применён |
| Метки (`needs-triage`, `feedback`, `ux`, `web`, `windows`, `priority-p0…p3`) | да | да: `gh label list` — 9 созданных на месте | — | да | применён |
| `FEEDBACK_TRACKER.md` | да | да: сверен с `gh issue list --state all` | да | да | ждёт |
| README пакета, PRODUCT_BRIEF, BRAND_GUIDE, press-kit README | да | да: статусы сверены с фактами | да | да | ждёт |
| Манифест `qa/ASSETS.json` | да | да: 130 файлов, sha256 пересчитан после правок | да | да | ждёт |

## 6. GitHub About

| Поле | Значение | Состояние |
|---|---|---|
| Description | «Dithering, halftone, riso and glitch studio. 35 effects in the browser, 32 in the Windows build. Source is public, licence proprietary.» | применено через API |
| Website | `https://dmitrylelee.github.io/dither-studio/launch/` | применено, ссылка открывается (200) |
| Topics | 20 шт., включая `dithering`, `image-processing`, `pixel-art`, `halftone`, `creative-tools`, `web-app`-эквивалент `browser-app`, `digital-art`, `retro`, `javascript` | применено через API (лимит GitHub — 20) |

## 7. Что осталось за владельцем

1. Публикация в соцсетях — аккаунты и ручная загрузка медиа.
2. Social preview репозитория — Settings → General → Social preview.
3. README hero-блок — предложение в `social/github.md` §2, README намеренно не менялся.
4. Утверждение текстов (столбец Approved).
