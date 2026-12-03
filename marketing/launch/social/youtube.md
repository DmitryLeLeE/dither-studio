<!--
FILE: marketing/launch/social/youtube.md
LANG: EN (primary) + RU
STATUS: READY TO PUBLISH — copy final; the video itself is not cut yet.
ATTACH: vertical 9:16 Short. Recommended source order: marketing/launch/gifs/classic-dithering.gif (0–3 s)
        -> effects-comparison.gif (3–9 s) -> creative-workflow.gif (9–15 s) -> masks-and-layers.gif (15–22 s).
        Thumbnail for the long-form version: marketing/launch/press-kit/social-preview/github-1280x640.png.
ASSETS ON DISK: ready — marketing/launch/gifs/, press-kit/, video/ (список — marketing/launch/README.md).
-->

# YouTube

Posting notes: Shorts are found through the title and the first line of the description, not through tags, but
tags still help the "similar videos" shelf. Keep `#Shorts` in the title or the first description line or the
upload will not be treated as a Short. No clickbait arrows, no fake "FREE?!".

## 1. Short — title (EN, 75 characters)

> 35 dithering effects in your browser — no install, nothing uploaded #Shorts

**Title alternatives (3):**
1. `Photo в†’ newsprint, Game Boy, CMYK halftone: 35 effects in a browser tab #Shorts`
2. `Real dithering, not a filter: 9 diffusion kernels in one browser tab #Shorts`
3. `CMYK halftone at 15/75/0/45° in a browser — dithering tool tour #Shorts`

## 2. Short — description (EN)

> Dither Studio is a dithering studio that runs in a browser tab: 35 effects and 32 presets for error
> diffusion, halftone, riso, retro screens and glitch. Nothing is uploaded — the render happens in a Web
> Worker on your machine.
>
> Try it: https://dmitrylelee.github.io/dither-studio/app/
> Source (public, proprietary licence): https://github.com/DmitryLeLeE/dither-studio
> Windows build 1.1.0 (32 effects, 20 presets, unsigned installer): https://github.com/DmitryLeLeE/dither-studio/releases
>
> What you see in the video: Floyd–Steinberg and Riemersma diffusion, Bayer 8×8, CMYK halftone with screen
> angles 15/75/0/45В°, and a per-step mask.
>
> Honest limits: the browser engine is 8-bit, so 16-bit PNG/TIFF export is a wider container (v Г— 257) and not
> more precision; in the browser only the EXIF orientation tag is rewritten. The native build is Windows
> 10/11 x64 only.
>
> #Shorts #dithering #halftone

## 3. Short — tags (comma separated, 345 characters)

`dither studio, dithering, dithering tool, halftone, cmyk halftone, riso print, risograph, pixel art tool,
glitch art, jpeg damage, datamosh, error diffusion, floyd steinberg, bayer dithering, blue noise, retro
screen, crt effect, vhs effect, duotone, print design, zine design, browser app, web app, creative coding,
image processing, no install`

## 4. RU version

**Заголовок (79 символов):**
> 35 эффектов дизеринга в браузере — без установки, ничего не загружается #Shorts

**Описание:**
> Dither Studio — студия дизеринга, растров и глитча, которая работает во вкладке браузера: 35 эффектов и
> 32 пресета для диффузии ошибки, полутонового растра, ризо, retro-экранов и глитча. Ничего не уходит на
> сервер: рендер идёт в Web Worker на вашем компьютере.
>
> Попробовать: https://dmitrylelee.github.io/dither-studio/app/
> Исходники (публичный репозиторий, лицензия проприетарная): https://github.com/DmitryLeLeE/dither-studio
> Сборка для Windows 1.1.0 (32 эффекта, 20 пресетов, установщик без подписи): https://github.com/DmitryLeLeE/dither-studio/releases
>
> В видео: диффузия Floyd–Steinberg и Riemersma, Байер 8×8, CMYK-растр с углами 15/75/0/45° и маска на шаг.
>
> Честно про пределы: движок веба 8-битный, поэтому 16-битный PNG/TIFF — широкий контейнер (v × 257), а не
> новая точность; в браузере из EXIF пишется только ориентация. Нативная сборка — только Windows 10/11 x64.
>
> #Shorts #дизеринг #растр

**Теги:** те же, плюс `дизеринг, полутоновый растр, ризо, глитч, пиксель-арт, обработка изображений`.

## 5. Long-form description skeleton (if the Short does well)

Same paragraph 1–2 as above, then: what is in the web version (35 effects / 7 categories / 32 presets / 13
palettes / masks / layers / .dstudio projects / batch / export formats), what is in the Windows build
(32 effects, 20 presets, EXIF copied with orientation normalisation, CLI), and the limits block copied
verbatim from section 2. Chapters are pointless under ten minutes — skip them.

## Self-check (youtube.md)

- [x] EN title 75 chars (limit 100), `#Shorts` present; RU title 79 chars
- [x] 3 alternative titles, none repeated anywhere else in the kit
- [x] description first two lines can stand alone in search results
- [x] tags comma-separated, 345 characters (limit 500), no competitor channel names
- [x] three links, all copy-paste identical with PRODUCT_BRIEF.md В§8
- [x] limits stated in the description, not only on the site
- [x] RU version idiomatic ("Честно про пределы", "новая точность") rather than translated syntax
- [x] licence wording: "публичный репозиторий, лицензия проприетарная" - no OSI-style claim
- [x] no metrics, no invented view counts, no "best dithering tool" claim
- [x] media named by intended filename, all ready

