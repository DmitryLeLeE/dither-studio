<!--
FILE: marketing/launch/social/github.md
LANG: EN (primary) + RU (Discussions body kept in EN; RU template in section 4, because the repo README is
       in Russian and a bilingual announcement is the honest fit)
STATUS: NEEDS OWNER REVIEW вЂ” two items need a decision before publishing:
        (a) the README hero block is a proposal only. README.md was NOT edited, per the task rules.
        (b) the About description and topics change the public repo page; the owner applies them by hand.
ATTACH: hero block uses marketing/launch/press-kit/screenshots/art-portrait-before.png + art-portrait-after.png;
        Discussions post uses marketing/launch/gifs/effects-comparison.gif.
ASSETS ON DISK: ready — marketing/launch/gifs/, press-kit/, video/ (список — marketing/launch/README.md).
-->

# GitHub: Discussions announcement, README hero proposal, repo metadata

## 1. Discussions announcement вЂ” draft

**Category:** Announcements (create one if the repo has only General; a launch post in General reads as a
question and gets answered like one)
**Precondition:** Discussions must be enabled in Settings в†’ Features. If they are not and the owner does not
want to turn them on, post the same text as a pinned Issue with the same title and answer questions there вЂ”
do not paste the announcement into the README.
**Title (unique):** `Dither Studio 2.0.0 вЂ” 35 effects, masks, layers and .dstudio projects in the browser`

**Body (EN):**

> The web build is at 2.0.0 and the Windows build stays at 1.1.0 вЂ” the two versions are numbered
> independently and developed separately, which is worth saying up front because the numbers look like drift
> and are not.
>
> **What the browser build gives you now**
> - 35 effects in 7 categories: dithering (5), halftone (5), pattern (2), retro (11), glitch (7), colour (4),
>   distort (1). The 9 error-diffusion kernels are FloydвЂ“Steinberg, Jarvis, Stucki, Burkes, Sierra 3/2/Lite,
>   Atkinson and Riemersma along a Hilbert curve; ordered dithering covers Bayer 2Г—2вЂ¦16Г—16, blue noise,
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
> - The engine is 8-bit. 16-bit PNG/TIFF is a 16-bit container grown from 8-bit values (`v Г— 257`) вЂ” a
>   handoff format, not extra precision. Importing 16-bit files reduces them to 8 bits.
> - In the browser only the EXIF orientation tag is written (`Orientation=1`); other metadata is not copied.
>   The Windows build copies EXIF with orientation normalisation.
> - PDF is a single page sized from DPI: not PDF/X, no trim marks. Separations are UCR-style arithmetic, not
>   a colour-managed proof.
> - Timeline export is WebM without sound, up to 15 s, 2вЂ“30 fps.
>
> **Licence, so nobody has to guess:** the source is public and you can read it, study it and build it for
> personal non-commercial evaluation. The licence is proprietary вЂ” redistribution, selling, bundling into a
> commercial product or shipping a fork under the same name all need written permission. This is a
> source-available project, not an OSI-licensed one.
>
> Try it: https://dmitrylelee.github.io/dither-studio/app/
> Windows 1.1.0: https://github.com/DmitryLeLeE/dither-studio/releases
>
> Two things I would like argued about in the comments: whether the mask library should live in the step or
> beside it in the manifest, and whether the 8-bit engine is the right trade-off for the browser build at all.

## 2. README hero block вЂ” proposal only (README.md is not to be edited)

Current opening, for reference (`README.md` lines 1вЂ“14, unchanged):

```
# Dither Studio

[![CI](badge)](вЂ¦)

**Dither Studio** вЂ” СЃС‚СѓРґРёСЏ РґРёР·РµСЂРёРЅРіР°, СЂР°СЃС‚СЂРѕРІ, retro-РіСЂР°С„РёРєРё Рё РіР»РёС‚С‡Р° РІ РґРІСѓС… РІРµСЂСЃРёСЏС…: **РІРµР±-РїСЂРёР»РѕР¶РµРЅРёРµ 2.0.0** вЂ¦ Рё
**Windows-РїСЂРёР»РѕР¶РµРЅРёРµ 1.1.0** вЂ¦

- Р РµРїРѕР·РёС‚РѕСЂРёР№: вЂ¦
- РЎС‚СЂР°РЅРёС†Р° РїСЂРѕРµРєС‚Р°: вЂ¦
- **Р’РµР±-РІРµСЂСЃРёСЏ 2.0.0:** вЂ¦
- **Windows 1.1.0:** вЂ¦
```

Proposed insertion вЂ” a hero image and a fact line immediately after the CI badge, before the prose paragraph.
Nothing in the existing text is deleted; this only adds what a first-time visitor needs in the first screen.

```markdown
# Dither Studio

[![CI](вЂ¦)](вЂ¦)

![Р¤РѕС‚Рѕ Рё СЂРµР·СѓР»СЊС‚Р°С‚ СЂСЏРґРѕРј: РёСЃС…РѕРґРЅРёРє СЃР»РµРІР°, 1-Р±РёС‚РЅС‹Р№ РґРёР·РµСЂРёРЅРі СЃРїСЂР°РІР°](marketing/launch/press-kit/screenshots/art-portrait-before.png + art-portrait-after.png)

РЎС‚СѓРґРёСЏ РґРёР·РµСЂРёРЅРіР°, СЂР°СЃС‚СЂРѕРІ, retro-РіСЂР°С„РёРєРё Рё РіР»РёС‚С‡Р°: 35 СЌС„С„РµРєС‚РѕРІ Рё 32 РїСЂРµСЃРµС‚Р° РІ Р±СЂР°СѓР·РµСЂРµ, 32 СЌС„С„РµРєС‚Р° Рё
20 РїСЂРµСЃРµС‚РѕРІ РІ Windows-СЃР±РѕСЂРєРµ. Р¤Р°Р№Р»С‹ РѕР±СЂР°Р±Р°С‚С‹РІР°СЋС‚СЃСЏ Р»РѕРєР°Р»СЊРЅРѕ вЂ” СЂРµРЅРґРµСЂ РёРґС‘С‚ РІ Web Worker, РЅР° СЃРµСЂРІРµСЂ РЅРёС‡РµРіРѕ
РЅРµ СѓС…РѕРґРёС‚.

**РџРѕРїСЂРѕР±РѕРІР°С‚СЊ СЃРµР№С‡Р°СЃ:** <https://dmitrylelee.github.io/dither-studio/app/> В·
**Windows 1.1.0:** <https://github.com/DmitryLeLeE/dither-studio/releases> В·
**Р›РёС†РµРЅР·РёСЏ:** РїСЂРѕРїСЂРёРµС‚Р°СЂРЅР°СЏ, РёСЃС…РѕРґРЅРёРєРё РѕС‚РєСЂС‹С‚С‹ РґР»СЏ С‡С‚РµРЅРёСЏ (`LICENSE.txt`)

> вЂ¦РґР°Р»СЊС€Рµ РёРґС‘С‚ С‚РµРєСѓС‰РёР№ С‚РµРєСЃС‚ README Р±РµР· РёР·РјРµРЅРµРЅРёР№.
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
topic such as `mit` or `gpl` вЂ” it would be a false claim on the licence, and it is the topic people check first.

## 4. RU version of the announcement (for a Discussions post in Russian, or for the Telegram-style mirror)

**Р—Р°РіРѕР»РѕРІРѕРє:** `Dither Studio 2.0.0 вЂ” 35 СЌС„С„РµРєС‚РѕРІ, РјР°СЃРєРё, СЃР»РѕРё Рё РїСЂРѕРµРєС‚С‹ .dstudio РІ Р±СЂР°СѓР·РµСЂРµ`

> Р’РµР±-СЃР±РѕСЂРєР° РґРѕС€Р»Р° РґРѕ 2.0.0, Windows-СЃР±РѕСЂРєР° РѕСЃС‚Р°Р»Р°СЃСЊ РЅР° 1.1.0. Р’РµСЂСЃРёРё РЅСѓРјРµСЂСѓСЋС‚СЃСЏ РЅРµР·Р°РІРёСЃРёРјРѕ Рё
> СЂР°Р·СЂР°Р±Р°С‚С‹РІР°СЋС‚СЃСЏ РѕС‚РґРµР»СЊРЅРѕ вЂ” РіРѕРІРѕСЂСЋ СЃСЂР°Р·Сѓ, РїРѕС‚РѕРјСѓ С‡С‚Рѕ С‡РёСЃР»Р° РІС‹РіР»СЏРґСЏС‚ РєР°Рє СЂР°СЃСЃРёРЅС…СЂРѕРЅ, РЅРѕ СЌС‚Рѕ РЅРµ РѕРЅ.
>
> **Р§С‚Рѕ РµСЃС‚СЊ РІ Р±СЂР°СѓР·РµСЂРЅРѕР№ РІРµСЂСЃРёРё**
> - 35 СЌС„С„РµРєС‚РѕРІ РІ 7 РєР°С‚РµРіРѕСЂРёСЏС…: РґРёР·РµСЂРёРЅРі (5), СЂР°СЃС‚СЂ (5), СѓР·РѕСЂ (2), retro (11), РіР»РёС‚С‡ (7), С†РІРµС‚ (4),
>   РёСЃРєР°Р¶РµРЅРёРµ (1). Р”РµРІСЏС‚СЊ СЏРґРµСЂ РґРёС„С„СѓР·РёРё РѕС€РёР±РєРё: FloydвЂ“Steinberg, Jarvis, Stucki, Burkes, Sierra 3/2/Lite,
>   Atkinson Рё Riemersma РїРѕ РєСЂРёРІРѕР№ Р“РёР»СЊР±РµСЂС‚Р°; СѓРїРѕСЂСЏРґРѕС‡РµРЅРЅС‹Р№ РґРёР·РµСЂРёРЅРі вЂ” Р‘Р°Р№РµСЂ 2Г—2вЂ¦16Г—16, СЃРёРЅРёР№ С€СѓРј, РїРѕСЂРѕРі,
>   СЃР»СѓС‡Р°Р№РЅС‹Р№.
> - 32 РїСЂРµСЃРµС‚Р°, 13 РІСЃС‚СЂРѕРµРЅРЅС‹С… РїР°Р»РёС‚СЂ, РёРјРїРѕСЂС‚ `.gpl` / `.hex`, СЃРІРѕРё РїР°Р»РёС‚СЂС‹ РїРѕ РёРјРµРЅР°Рј.
> - РњР°СЃРєРё РЅР° С€Р°Рі (РїСЂСЏРјРѕСѓРіРѕР»СЊРЅРёРє, СЌР»Р»РёРїСЃ, Р»Р°СЃСЃРѕ, РјСЏРіРєРёР№ РєСЂР°Р№, РёРЅРІРµСЂСЃРёСЏ), Р±РёР±Р»РёРѕС‚РµРєР° РјР°СЃРѕРє, РѕРґРЅР° РјР°СЃРєР° РЅР°
>   РЅРµСЃРєРѕР»СЊРєРѕ С€Р°РіРѕРІ, РјР°СЃРєР° С…РѕР»СЃС‚Р°, СЃР»РѕРё С€Р°РіР° СЃ 6 СЂРµР¶РёРјР°РјРё СЃРјРµС€РёРІР°РЅРёСЏ.
> - РџСЂРѕРµРєС‚С‹ `.dstudio` (ZIP СЃ РјР°РЅРёС„РµСЃС‚РѕРј, РёСЃС…РѕРґРЅРёРєРѕРј, РјРёРЅРёР°С‚СЋСЂРѕР№, pipeline Рё РјР°СЃРєР°РјРё), Р°РІС‚РѕСЃРµР№РІ СЂР°Р· РІ 30 СЃ,
>   РІРѕСЃСЃС‚Р°РЅРѕРІР»РµРЅРёРµ РїРѕСЃР»Рµ СЃР±РѕСЏ, РїРѕС‡РёРЅРєР° РїРѕРІСЂРµР¶РґС‘РЅРЅС‹С… РїСЂРѕРµРєС‚РѕРІ СЃ РѕС‚С‡С‘С‚РѕРј.
> - Р­РєСЃРїРѕСЂС‚: PNG 8/16, TIFF 8/16, BMP, JPEG, WebP, SVG (РІРµРєС‚РѕСЂРЅС‹Р№, СЂРµР¶РёРјС‹ `region` / `pixel`), PDF Рё
>   С†РІРµС‚РѕРґРµР»РµРЅРёРµ CMYK РёР»Рё RGB вЂ” ZIP СЃ РїР»Р°СЃС‚РёРЅР°РјРё Рё РѕС‚С‡С‘С‚РѕРј Рѕ РїРѕРєСЂС‹С‚РёРё РєСЂР°СЃРєРё Рё TAC.
> - РџР°РєРµС‚РЅР°СЏ РѕР±СЂР°Р±РѕС‚РєР° РїРѕ СЃРїРёСЃРєСѓ С„Р°Р№Р»РѕРІ РёР»Рё РїР°РїРєРµ, СЃ `report.csv` Рё `report.txt`.
>
> **Р§РµРіРѕ СЃРѕР·РЅР°С‚РµР»СЊРЅРѕ РЅРµС‚ (РїРѕРєР°)**
> - Р”РІРёР¶РѕРє 8-Р±РёС‚РЅС‹Р№. 16-Р±РёС‚РЅС‹Р№ PNG/TIFF вЂ” СЌС‚Рѕ 16-Р±РёС‚РЅС‹Р№ РєРѕРЅС‚РµР№РЅРµСЂ, РІС‹СЂР°С‰РµРЅРЅС‹Р№ РёР· 8-Р±РёС‚РЅС‹С… Р·РЅР°С‡РµРЅРёР№
>   (`v Г— 257`): С„РѕСЂРјР°С‚ РґР»СЏ РїРµСЂРµРґР°С‡Рё, Р° РЅРµ РЅРѕРІР°СЏ С‚РѕС‡РЅРѕСЃС‚СЊ. РРјРїРѕСЂС‚ 16-Р±РёС‚РЅС‹С… С„Р°Р№Р»РѕРІ РїСЂРёРІРѕРґРёС‚СЃСЏ Рє 8 Р±РёС‚Р°Рј.
> - Р’ Р±СЂР°СѓР·РµСЂРµ РїРёС€РµС‚СЃСЏ С‚РѕР»СЊРєРѕ РјРµС‚РєР° РѕСЂРёРµРЅС‚Р°С†РёРё EXIF (`Orientation=1`), РѕСЃС‚Р°Р»СЊРЅС‹Рµ РјРµС‚Р°РґР°РЅРЅС‹Рµ РЅРµ РєРѕРїРёСЂСѓСЋС‚СЃСЏ.
>   Windows-СЃР±РѕСЂРєР° РєРѕРїРёСЂСѓРµС‚ EXIF СЃ РЅРѕСЂРјР°Р»РёР·Р°С†РёРµР№ РѕСЂРёРµРЅС‚Р°С†РёРё.
> - PDF вЂ” РѕРґРЅР° СЃС‚СЂР°РЅРёС†Р°, СЂР°Р·РјРµСЂ РёР· DPI: РЅРµ PDF/X, РјРµС‚РѕРє РѕР±СЂРµР·РєРё РЅРµС‚. Р¦РІРµС‚РѕРґРµР»РµРЅРёРµ вЂ” Р°СЂРёС„РјРµС‚РёРєР° UCR, Р° РЅРµ
>   С†РІРµС‚РѕРїСЂРѕР±Р°.
> - Timeline СЌРєСЃРїРѕСЂС‚РёСЂСѓРµС‚ WebM Р±РµР· Р·РІСѓРєР°, РґРѕ 15 СЃ, 2вЂ“30 fps.
>
> **РџСЂРѕ Р»РёС†РµРЅР·РёСЋ, С‡С‚РѕР±С‹ РЅРµ РіР°РґР°Р»Рё:** РёСЃС…РѕРґРЅРёРєРё РѕРїСѓР±Р»РёРєРѕРІР°РЅС‹ вЂ” РёС… РјРѕР¶РЅРѕ С‡РёС‚Р°С‚СЊ, РёР·СѓС‡Р°С‚СЊ Рё СЃРѕР±РёСЂР°С‚СЊ РґР»СЏ
> Р»РёС‡РЅРѕР№ РЅРµРєРѕРјРјРµСЂС‡РµСЃРєРѕР№ РѕС†РµРЅРєРё. Р›РёС†РµРЅР·РёСЏ РїСЂРѕРїСЂРёРµС‚Р°СЂРЅР°СЏ: СЂР°СЃРїСЂРѕСЃС‚СЂР°РЅРµРЅРёРµ, РїСЂРѕРґР°Р¶Р°, РІРєР»СЋС‡РµРЅРёРµ РІ РєРѕРјРјРµСЂС‡РµСЃРєРёР№
> РїСЂРѕРґСѓРєС‚ Рё С„РѕСЂРє РїРѕРґ С‚РµРј Р¶Рµ РёРјРµРЅРµРј С‚СЂРµР±СѓСЋС‚ РїРёСЃСЊРјРµРЅРЅРѕРіРѕ СЂР°Р·СЂРµС€РµРЅРёСЏ. Р­С‚Рѕ source-available, Р° РЅРµ OSI-Р»РёС†РµРЅР·РёСЏ.
>
> РџРѕРїСЂРѕР±РѕРІР°С‚СЊ: https://dmitrylelee.github.io/dither-studio/app/
> Windows 1.1.0: https://github.com/DmitryLeLeE/dither-studio/releases

## Self-check (github.md)

- [x] Discussions draft: title unique in the kit, category named, body has what/limits/licence/links/questions
- [x] README proposal is a proposal вЂ” README.md was read only, never edited; the change is shown as a diff-style
      block with the "before" quoted from the real file
- [x] About description 135 characters (limit 140), plus a 96-character alternative without the licence line
- [x] 20 topics, lowercase, hyphenated; no topic implies an OSI licence
- [x] numbers from the brief only: 35/32 effects, 32/20 presets, 13 palettes, 9 kernels, 7 categories,
      6 blend modes, 2Г—2вЂ¦16Г—16, 15 s / 2вЂ“30 fps, autosave 30 s, `v Г— 257`
- [x] licence wording: source public / source-available / proprietary; no OSI-style claim in any section
- [x] RU version is a rewrite, not a translation of the EN block (different sentence order, "РіРѕРІРѕСЂСЋ СЃСЂР°Р·Сѓ",
      "С‡С‚РѕР±С‹ РЅРµ РіР°РґР°Р»Рё")
- [x] all links identical with PRODUCT_BRIEF.md В§8
- [x] assets named by intended filename, both ready
- [x] no invented stars, forks, downloads, contributors or release dates

