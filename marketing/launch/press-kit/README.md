# Dither Studio — Press Kit

Всё, что нужно для публикации о продукте: знак, скриншоты, описания, ссылки.
Файлы готовы к использованию как есть; ссылки проверены 03.12.2026.

## Короткое описание (до 160 символов)

**EN (157):**
> Dither Studio — photos into pixel art, halftone and glitch art in the browser. 35 effects, masks, layers, batch export. Free for personal use; Windows build.

**RU (160):**
> Dither Studio — фото в пиксель-арт, растры и глитч в браузере. 35 эффектов, маски, слои и экспорт. Бесплатно для личного использования, есть сборка для Windows.

## Полное описание (EN, 156 слов)

> Dither Studio is a studio for dithering, halftones, retro screens and glitch, shipped in two
> independent builds: a web app that runs in the browser and a native Windows application.
>
> The web build (2.0.0) has 35 effects in seven categories — nine error-diffusion kernels, ordered
> Bayer matrices up to 16×16, AM and CMYK halftones, character print, crosshatch, CRT, VHS, film,
> pixel sort, datamosh, JPEG damage, duotone — plus 32 presets, step masks, a canvas mask, six blend
> modes, `.dstudio` projects, batch processing into a ZIP with a CSV report, and export to PNG
> (8/16-bit container), TIFF, BMP, JPEG, WebP, SVG, PDF and CMYK separation plates. Everything is
> rendered locally in a Web Worker: images are never uploaded.
>
> The Windows build (1.1.0) shares the effect core, runs offline, is faster on very large files and
> copies EXIF metadata with normalised orientation.
>
> The source code is public; the licence is proprietary — free for personal use, no redistribution.

## Полное описание (RU, 152 слова)

> Dither Studio — студия дизеринга, растров, ретро-экранов и глитча в двух независимых сборках:
> веб-приложении для браузера и нативном приложении для Windows.
>
> В веб-версии (2.0.0) 35 эффектов в семи категориях: девять ядер диффузии ошибки, упорядоченный
> Байер до 16×16, AM- и CMYK-растры, печать символами, штриховка, CRT, VHS, плёнка, pixel sort,
> датамош, повреждение JPEG, дуотон. К ним — 32 пресета, маски шага и маска холста, шесть режимов
> смешивания, проекты `.dstudio`, пакетная обработка в ZIP с CSV-отчётом и экспорт в PNG
> (16-битный контейнер), TIFF, BMP, JPEG, WebP, SVG, PDF и CMYK-пластины. Рендер идёт локально в
> Web Worker: изображения не загружаются на сервер.
>
> Windows-сборка (1.1.0) использует то же ядро эффектов, работает офлайн, быстрее на больших
> файлах и копирует EXIF с нормализацией ориентации.
>
> Исходный код открыт для чтения, лицензия проприетарная: бесплатно для личного использования,
> распространение запрещено.

## Основные возможности (для врезки «features»)

- 35 эффектов / 7 категорий (веб), 32 эффекта (Windows)
- 32 пресета (веб), 20 пресетов (Windows), свои пресеты и паки JSON
- Маски шага и маска холста, объединение масок
- Слои: непрозрачность 0–100 %, шесть режимов смешивания
- Проекты `.dstudio` с изображением, конвейером и масками
- Пакетная обработка: папка → ZIP + `report.csv`
- Экспорт: PNG 8/16, TIFF, BMP, JPEG, WebP, SVG, PDF, CMYK-пластины
- Сравнение «до/после», режим разницы, режим мигания
- Timeline: ключевые кадры параметра, WebM (до 15 с, без звука)
- Локальная обработка: файл не покидает компьютер

## Файлы

```
logos/
  icon-1024.png            знак, прозрачный фон
  avatar-dark-1024.png     знак на чернилах (аватар соцсетей)
  lockup-dark.png          1600×520, знак + надпись на тёмном
  lockup-light.png         1600×520, знак + надпись на бумаге
screenshots/
  web-main.webp            библиотека, конвейер, инспектор
  web-presets.webp         32 пресета на кадре
  web-mask.webp            маска ограничивает эффект
  web-compare.webp         сравнение «до/после»
  web-export.webp          диалог экспорта
  web-mobile.webp          мобильная раскладка 390×844
  windows-app.webp         окно Windows-сборки 1.1.0 (PySide6, реальный скриншот)
  art-*.png                артефакты: фото до и после обработки (PNG, полный размер)
social-preview/
  github-1280x640.png      social preview репозитория
  og-1200x630.png          Open Graph / Twitter card
  card-1200x630.png        та же карточка для врезок
```

Видео и GIF лежат рядом: `../video/dither-studio-demo-9x16.mp4`, `../video/dither-studio-demo-15s.mp4`,
`../video/cover-9x16.png`, `../gifs/*.gif`.

## Ссылки

- Веб-приложение: https://dmitrylelee.github.io/dither-studio/app/
- Страница запуска: https://dmitrylelee.github.io/dither-studio/launch/
- Репозиторий: https://github.com/DmitryLeLeE/dither-studio
- Windows 1.1.0 (ZIP): https://github.com/DmitryLeLeE/dither-studio/releases/download/v1.1.0/DitherStudio-1.1.0-win64.zip
- Windows 1.1.0 (setup): https://github.com/DmitryLeLeE/dither-studio/releases/download/v1.1.0/DitherStudio-1.1.0-setup.exe
- Все релизы: https://github.com/DmitryLeLeE/dither-studio/releases
- Обратная связь: https://github.com/DmitryLeLeE/dither-studio/issues/new/choose

## Правила использования материалов

- Знак и скриншоты можно публиковать в материалах о Dither Studio без изменений.
- Не перекрашивать знак, не менять пропорции, не накладывать на фотографии без подложки.
- Подписи к скриншотам: «Dither Studio web 2.0.0» / «Dither Studio for Windows 1.1.0».
- Артефакты — реальные результаты обработки; при публикации уместно указывать, что изображение
  сделано в Dither Studio. Исходные фото — CC0/PDM (см. `../licenses-and-sources.md`).
- Формулировки о лицензии: «source-available, proprietary», не «open source».
- Установщик Windows не подписан — при обзоре стоит упомянуть предупреждение SmartScreen.

## Контакт

Дмитрий Папилин · GitHub: https://github.com/DmitryLeLeE
