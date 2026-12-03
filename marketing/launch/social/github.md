<!--
FILE: marketing/launch/social/github.md
LANG: EN (primary) + RU (Discussions body kept in EN; RU template in section 4, because the repo README is
       in Russian and a bilingual announcement is the honest fit)
STATUS: NEEDS OWNER REVIEW — two items need a decision before publishing:
        (a) the README hero block is a proposal only. README.md was NOT edited, per the task rules.
        (b) the About description and topics change the public repo page; the owner applies them by hand.
ATTACH: hero block uses marketing/launch/press-kit/screenshots/art-portrait-before.png + art-portrait-after.png;
        Discussions post uses marketing/launch/gifs/effects-comparison.gif.
ASSETS ON DISK: ready — marketing/launch/gifs/, press-kit/, video/ (список — marketing/launch/README.md).
-->

# GitHub: Discussions announcement, README hero proposal, repo metadata

## 1. Discussions announcement — draft

**Category:** Announcements (create one if the repo has only General; a launch post in General reads as a
question and gets answered like one)
**Precondition:** Discussions must be enabled in Settings в†’ Features. If they are not and the owner does not
want to turn them on, post the same text as a pinned Issue with the same title and answer questions there —
do not paste the announcement into the README.
**Title (unique):** `Dither Studio 2.0.0 — 35 effects, masks, layers and .dstudio projects in the browser`

**Body (EN):**

> The web build is at 2.0.0 and the Windows build stays at 1.1.0 — the two versions are numbered
> independently and developed separately, which is worth saying up front because the numbers look like drift
> and are not.
>
> **What the browser build gives you now**
> - 35 effects in 7 categories: dithering (5), halftone (5), pattern (2), retro (11), glitch (7), colour (4),
>   distort (1). The 9 error-diffusion kernels are Floyd–Steinberg, Jarvis, Stucki, Burkes, Sierra 3/2/Lite,
>   Atkinson and Riemersma along a Hilbert curve; ordered dithering covers Bayer 2×2…16×16, blue noise,
>   threshold and random.
> - 32 presets, 13 built-in palettes, `.gpl` / `.hex` import, your own palettes saved by name.
> - Per-step masks (rectangle, ellipse, lasso, soft edge, invert), a mask library, one mask across several
>   steps, a canvas mask, and step layers with 6 blend modes.
> - `.dstudio` project files (ZIP with manifest, source, thumbnail, pipeline, masks), autosave every 30 s,
>   recovery after a crash, repair of damaged projects with a report.
> - Export: PNG 8/16, TIFF 8/16, BMP, JPEG, WebP, SVG (vector, with `region` / `pixel` modes), PDF, and CMYK
>   or RGB separations as a ZIP of plates with an ink-coverage and TAC report.
> - Batch processing from a file list or a folder, with `report.csv` and `report.txt`.
>
> **What it deliberately does not do (yet)**
> - The engine is 8-bit. 16-bit PNG/TIFF is a 16-bit container grown from 8-bit values (`v × 257`) — a
>   handoff format, not extra precision. Importing 16-bit files reduces them to 8 bits.
> - In the browser only the EXIF orientation tag is written (`Orientation=1`); other metadata is not copied.
>   The Windows build copies EXIF with orientation normalisation.
> - PDF is a single page sized from DPI: not PDF/X, no trim marks. Separations are UCR-style arithmetic, not
>   a colour-managed proof.
> - Timeline export is WebM without sound, up to 15 s, 2–30 fps.
>
> **Licence, so nobody has to guess:** the source is public and you can read it, study it and build it for
> personal non-commercial evaluation. The licence is proprietary — redistribution, selling, bundling into a
> commercial product or shipping a fork under the same name all need written permission. This is a
> source-available project, not an OSI-licensed one.
>
> Try it: https://dmitrylelee.github.io/dither-studio/app/
> Windows 1.1.0: https://github.com/DmitryLeLeE/dither-studio/releases
>
> Two things I would like argued about in the comments: whether the mask library should live in the step or
> beside it in the manifest, and whether the 8-bit engine is the right trade-off for the browser build at all.

## 2. README hero block — proposal only (README.md is not to be edited)

Current opening, for reference (`README.md` lines 1–14, unchanged):

```
# Dither Studio

[![CI](badge)](…)

**Dither Studio** — студия дизеринга, растров, retro-графики и глитча в двух версиях: **веб-приложение 2.0.0** … и
**Windows-приложение 1.1.0** …

- Репозиторий: …
- Страница проекта: …
- **Веб-версия 2.0.0:** …
- **Windows 1.1.0:** …
```

Proposed insertion — a hero image and a fact line immediately after the CI badge, before the prose paragraph.
Nothing in the existing text is deleted; this only adds what a first-time visitor needs in the first screen.

```markdown
# Dither Studio

[![CI](…)](…)

![Фото и результат рядом: исходник слева, 1-битный дизеринг справа](marketing/launch/press-kit/screenshots/art-portrait-before.png + art-portrait-after.png)

Студия дизеринга, растров, retro-графики и глитча: 35 эффектов и 32 пресета в браузере, 32 эффекта и
20 пресетов в Windows-сборке. Файлы обрабатываются локально — рендер идёт в Web Worker, на сервер ничего
РЅРµ СѓС…РѕРґРёС‚.

**Попробовать сейчас:** <https://dmitrylelee.github.io/dither-studio/app/> ·
**Windows 1.1.0:** <https://github.com/DmitryLeLeE/dither-studio/releases> В·
**Лицензия:** проприетарная, исходники открыты для чтения (`LICENSE.txt`)

> …дальше идёт текущий текст README без изменений.
```

Why this shape, in one line each: the image shows the product's output before any prose; the 35/32 and 32/20
numbers stop the two-version confusion at the first glance; the local-processing sentence is the privacy claim
in the only form that is true; the licence line prevents the "is this MIT?" issue that follows every
source-public repo.

Note for the owner: the image path above points at `marketing/launch/press-kit/`, which is not published with
the repo. If the hero is adopted, copy the PNG into `docs/` and reference it as `docs/hero-before-after.png`,
the same way `docs/screenshot-main.png` is used today.

## 3. Repository metadata

**About / description (в‰¤ 140 characters, current proposal is 135):**

> Dithering, halftone, riso and glitch studio. 35 effects in the browser, 32 in the Windows build. Source is public, licence proprietary.

Count alternative if the owner prefers no licence line (96 chars):

> Dithering, halftone, riso and glitch studio: 35 effects in the browser, 32 in the Windows build.

**Website field:** https://dmitrylelee.github.io/dither-studio/

**Topics (20, all lowercase, hyphens only):**

```
dithering, halftone, error-diffusion, image-processing, creative-coding, pixel-art, glitch-art,
risograph, cmyk, colour-separation, print-design, retro, webworker, javascript, python, pyside6, numpy,
numba, image-editor, browser-app
```

Notes: `colour-separation` is spelled British in the list only because GitHub topics are free-form; change it
to `color-separation` if the owner prefers US spelling, but do not add both. Do not add a licence-flavoured
topic such as `mit` or `gpl` — it would be a false claim on the licence, and it is the topic people check first.

## 4. RU version of the announcement (for a Discussions post in Russian, or for the Telegram-style mirror)

**Заголовок:** `Dither Studio 2.0.0 — 35 эффектов, маски, слои и проекты .dstudio в браузере`

> Веб-сборка дошла до 2.0.0, Windows-сборка осталась на 1.1.0. Версии нумеруются независимо и
> разрабатываются отдельно — говорю сразу, потому что числа выглядят как рассинхрон, но это не он.
>
> **Что есть в браузерной версии**
> - 35 эффектов в 7 категориях: дизеринг (5), растр (5), узор (2), retro (11), глитч (7), цвет (4),
>   искажение (1). Девять ядер диффузии ошибки: Floyd–Steinberg, Jarvis, Stucki, Burkes, Sierra 3/2/Lite,
>   Atkinson и Riemersma по кривой Гильберта; упорядоченный дизеринг — Байер 2×2…16×16, синий шум, порог,
>   случайный.
> - 32 пресета, 13 встроенных палитр, импорт `.gpl` / `.hex`, свои палитры по именам.
> - Маски на шаг (прямоугольник, эллипс, лассо, мягкий край, инверсия), библиотека масок, одна маска на
>   несколько шагов, маска холста, слои шага с 6 режимами смешивания.
> - Проекты `.dstudio` (ZIP с манифестом, исходником, миниатюрой, pipeline и масками), автосейв раз в 30 с,
>   восстановление после сбоя, починка повреждённых проектов с отчётом.
> - Экспорт: PNG 8/16, TIFF 8/16, BMP, JPEG, WebP, SVG (векторный, режимы `region` / `pixel`), PDF и
>   цветоделение CMYK или RGB — ZIP с пластинами и отчётом о покрытии краски и TAC.
> - Пакетная обработка по списку файлов или папке, с `report.csv` и `report.txt`.
>
> **Чего сознательно нет (пока)**
> - Движок 8-битный. 16-битный PNG/TIFF — это 16-битный контейнер, выращенный из 8-битных значений
>   (`v × 257`): формат для передачи, а не новая точность. Импорт 16-битных файлов приводится к 8 битам.
> - В браузере пишется только метка ориентации EXIF (`Orientation=1`), остальные метаданные не копируются.
>   Windows-сборка копирует EXIF с нормализацией ориентации.
> - PDF — одна страница, размер из DPI: не PDF/X, меток обрезки нет. Цветоделение — арифметика UCR, а не
>   цветопроба.
> - Timeline экспортирует WebM без звука, до 15 с, 2–30 fps.
>
> **Про лицензию, чтобы не гадали:** исходники опубликованы — их можно читать, изучать и собирать для
> личной некоммерческой оценки. Лицензия проприетарная: распространение, продажа, включение в коммерческий
> продукт и форк под тем же именем требуют письменного разрешения. Это source-available, а не OSI-лицензия.
>
> Попробовать: https://dmitrylelee.github.io/dither-studio/app/
> Windows 1.1.0: https://github.com/DmitryLeLeE/dither-studio/releases

## Self-check (github.md)

- [x] Discussions draft: title unique in the kit, category named, body has what/limits/licence/links/questions
- [x] README proposal is a proposal — README.md was read only, never edited; the change is shown as a diff-style
      block with the "before" quoted from the real file
- [x] About description 135 characters (limit 140), plus a 96-character alternative without the licence line
- [x] 20 topics, lowercase, hyphenated; no topic implies an OSI licence
- [x] numbers from the brief only: 35/32 effects, 32/20 presets, 13 palettes, 9 kernels, 7 categories,
      6 blend modes, 2×2…16×16, 15 s / 2–30 fps, autosave 30 s, `v × 257`
- [x] licence wording: source public / source-available / proprietary; no OSI-style claim in any section
- [x] RU version is a rewrite, not a translation of the EN block (different sentence order, "говорю сразу",
      "С‡С‚РѕР±С‹ РЅРµ РіР°РґР°Р»Рё")
- [x] all links identical with PRODUCT_BRIEF.md В§8
- [x] assets named by intended filename, both ready
- [x] no invented stars, forks, downloads, contributors or release dates

