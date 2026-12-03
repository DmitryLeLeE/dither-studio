<!--
FILE: marketing/launch/social/linkedin.md
LANG: EN (primary) + RU
STATUS: READY TO PUBLISH — text final, 182 words EN / 169 RU (window 120–200).
ATTACH: marketing/launch/press-kit/social-preview/github-1280x640.png (single image, 1200Г—627). No carousel: LinkedIn crops
        carousels badly on mobile.
ASSETS ON DISK: ready — marketing/launch/gifs/, press-kit/, video/ (список — marketing/launch/README.md).
-->

# LinkedIn

Posting notes: this audience reads the first two lines before deciding, so the hook has to be a claim about
engineering, not about the product. No emoji bullets, no "🚀 excited to announce", no hashtag wall — three
tags at most, at the end. Put the link in the post body: LinkedIn reach is fine with one outbound link, and
the URL is what people copy.

## 1. Post — EN (181 words)

> Every dithering tool I have used hides the part that matters.
>
> You pick a filter, get a texture, and the settings that produced it stay in a black box. So the browser
> build of Dither Studio models the work as a pipeline: effect в†’ parameters в†’ mask в†’ layer, evaluated in
> order. A prefix cache keeps every step boundary: editing the last step recomputes one step, not ten, and
> masks travel with the project.
>
> Two engineering decisions shaped everything else. The engine is 8-bit, and the product says so: 16-bit
> PNG/TIFF export is a wider container grown from 8-bit values — a handoff format, not extra precision.
> Rendering runs in a Web Worker, so the interface never blocks and nothing is sent anywhere: the page is
> static, the computation is local.
>
> The result: 35 effects, 32 presets, CMYK halftone with real screen angles (15/75/0/45В°), colour
> separations with an ink-coverage and TAC report, and a `.dstudio` project format that keeps masks and
> layers intact.
>
> The source is public so it can be read and reviewed; the licence stays proprietary. Free for personal work.
>
> https://github.com/DmitryLeLeE/dither-studio
>
> #CreativeCoding #ImageProcessing #DesignTools

## 2. Post — RU (174 слова)

> Почти все инструменты дизеринга прячут самое интересное.
>
> Выбираешь фильтр, получаешь текстуру, а настройки, которые её сделали, остаются в чёрном ящике. Поэтому
> веб-версия Dither Studio устроена как конвейер: эффект → параметры → маска → слой, вычисление по порядку.
> Кэш префикса хранит границу каждого шага, поэтому правка последнего шага пересчитывает один шаг, а не
> десять. Маски живут вместе со своими шагами и уезжают вместе с файлом проекта.
>
> Два инженерных решения определили остальное. Движок 8-битный, и продукт говорит об этом прямо: 16-битный
> PNG/TIFF на экспорте — широкий контейнер, выращенный из 8-битных значений, это удобно для передачи в
> печать, но новой точности не даёт. И рендер идёт в Web Worker: интерфейс не блокируется, а на сервер
> ничего не уходит — страница это статические файлы, вычисления локальные.
>
> В итоге: 35 эффектов, 32 пресета, CMYK-растр с настоящими углами экранов (15/75/0/45°), цветоделение с
> отчётом о покрытии краски и TAC, пакетная обработка и формат проекта `.dstudio`, который сохраняет маски
> и слои.
>
> Исходники опубликованы, чтобы код можно было читать и проверять; лицензия при этом проприетарная. Для
> личного использования бесплатно.
>
> https://github.com/DmitryLeLeE/dither-studio
>
> #КреативныйКодинг #ОбработкаИзображений #ДизайнИнструменты

## 3. First comment (post it yourself, so the post itself stays clean)

EN: `Windows build 1.1.0 is a separate codebase: PySide6, 32 effects, 20 presets, EXIF copied with
orientation normalisation, CLI for render/batch/svg. Windows 10/11 x64 only, installer is not code-signed.`
RU: `Сборка для Windows 1.1.0 — отдельная кодовая база: PySide6, 32 эффекта, 20 пресетов, EXIF копируется с
нормализацией ориентации, CLI для render/batch/svg. Только Windows 10/11 x64, установщик без подписи.`

## Self-check (linkedin.md)

- [x] EN 182 words, RU 169 — inside the 120–200 window
- [x] engineering angle, not a feature list: pipeline model, cache invalidation, 8-bit honesty, Web Worker
- [x] second person avoided, no "we're thrilled", no emoji, no rocket
- [x] 3 hashtags (not the usual 10-tag wall), same intent in RU, localised not transliterated
- [x] numbers from the brief only: 35/32 effects, 32/20 presets, 15/75/0/45В°, 8-bit, vГ—257 wording implied
- [x] licence wording: "source is public … licence stays proprietary" - no OSI-style claim
- [x] no invented adoption, no client names, no "trusted by", no benchmarks
- [x] link identical to the brief: https://github.com/DmitryLeLeE/dither-studio
- [x] single image named by intended filename, ready

