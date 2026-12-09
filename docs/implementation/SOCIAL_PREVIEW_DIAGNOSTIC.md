# Диагностика Social Preview, Open Graph и Twitter Cards

Дата: 2026-12-09.

## 1. Уровень A — GitHub Repository (`https://github.com/DmitryLeLeE/dither-studio`)

При запросе публичной HTML-страницы репозитория с User-Agent `Twitterbot/1.0` получены следующие метатеги:

- `og:image`: `https://repository-images.githubusercontent.com/1474673273/d7e22049-6cdb-40a4-b76d-e641c992d836`
- `twitter:image`: `https://repository-images.githubusercontent.com/1474673273/d7e22049-6cdb-40a4-b76d-e641c992d836`
- `twitter:card`: `summary_large_image`
- `og:title` / `twitter:title`: `GitHub - DmitryLeLeE/dither-studio: Creative studio for dithering, halftone, printmaking, glitch & illustration. 63 effects & 99 presets in the browser (Web 2.6.0), 32 in the Windows build (1.1.0). Source public, proprietary license.`

Проверка GET-запросом без авторизации:
- HTTP статус: **200 OK**
- `Content-Type`: `image/png`
- `Content-Length`: `354093` байт (совпадает байт-в-байт с локальным `docs/launch/img/github-social-preview.png`)
- Размеры изображения: **1280×640 px**

**Вывод по уровню A:** Актив Social Preview в настройках GitHub загружен и отдаётся без авторизации с кодом 200 OK. Проблемы доставки со стороны GitHub нет. Если внешние соцсети или мессенджеры показывают старое превью для ссылки на репозиторий, причина — в кеше соответствующей внешней платформы.

---

## 2. Уровень B — GitHub Pages (`https://dmitrylelee.github.io/dither-studio/...`)

Фактическая проверка опубликованных страниц:

| Страница | Статус | Проблема до W3 |
|---|---|---|
| `/dither-studio/` | 200 OK | `og:image` указывает на `screenshot-main.png` (фактически `1500×940`), тогда как в метатегах указаны `og:image:width="1440"` и `og:image:height="900"` (несоответствие размеров); кроме того, страница показывает устаревшую версию Web 2.5.0 и 49 эффектов / 53 пресета (в локальном `docs/index.html` нужно проверить и синхронизировать). |
| `/dither-studio/launch/` | 200 OK | Использует `og.png` (`1200×630`, HTTP 200). Проверить актуальность описания/версий. |
| `/dither-studio/launch/ru/` | 200 OK | Использует `og.png` (`1200×630`, HTTP 200). Проверить актуальность описания/версий. |
| `/dither-studio/app/` | 200 OK | **Дефект**: `og:image` имеет **относительный путь** `../screenshot-main.png` вместо абсолютного URL; отсутствуют `og:url`, `og:image:width`, `og:image:height`, `og:image:alt`, а также полный блок `twitter:card` / `twitter:title` / `twitter:description` / `twitter:image`. |

Проверка изображений GitHub Pages:
- `https://dmitrylelee.github.io/dither-studio/launch/img/og.png` → **200 OK**, `image/png`, `314 215` байт, **1200×630 px** (оптимальный формат 1.91:1 для OG и Twitter Cards).
- `https://dmitrylelee.github.io/dither-studio/screenshot-main.png` → **200 OK**, `image/png`, `557 920` байт, **1500×940 px**.

---

## 3. Уровень C — Кеширование и план исправлений

1. В `docs/index.html` и `docs/app/index.html` использовать единый абсолютный URL `https://dmitrylelee.github.io/dither-studio/launch/img/og.png` с точными размерами `1200×630` и `og:image:alt`, `og:url`, а также полным набором `twitter:*` тегов (`summary_large_image`).
2. После деплоя GitHub Pages для сброса кеша внешних площадок (если потребуется) использовать официальные инструменты:
   - Telegram: `@WebpageBot` (`/updatepreview`)
   - Facebook / Meta: Sharing Debugger (`developers.facebook.com/tools/debug/`)
   - LinkedIn: Post Inspector (`linkedin.com/post-inspector/`)
3. Настройки репозитория GitHub и файл `docs/launch/img/github-social-preview.png` (1280×640) оставляются без изменений.
