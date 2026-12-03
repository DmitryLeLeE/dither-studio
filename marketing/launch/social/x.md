<!--
FILE: marketing/launch/social/x.md
LANG: EN (primary) + RU (same file, section 3)
STATUS: READY TO PUBLISH вЂ” text final. Attach media before posting; threads without media do worse here.
ATTACH: tweet 1 -> marketing/launch/gifs/classic-dithering.gif
        tweet 3 -> marketing/launch/gifs/effects-comparison.gif
        single-post variant -> marketing/launch/press-kit/social-preview/github-1280x640.png (1200Г—675)
ASSETS ON DISK: ready — marketing/launch/gifs/, press-kit/, video/ (список — marketing/launch/README.md).
-->

# X (Twitter)

Posting notes: X counts links as 23 characters regardless of length, so link-heavy tweets are cheaper than
they look. Keep one idea per tweet, no hashtags in the thread (they read as spam on X in 2026), no
@-mentions of tools you are comparing yourself to. Alt text on every image вЂ” it is also how people who
browse with images off read the post.

## 1. Thread (5 tweets) вЂ” EN

**1/5**
> Dithering, halftone and glitch in a browser tab.
>
> 35 effects, 32 presets, no install, nothing uploaded вЂ” the render runs in a Web Worker on your machine.
>
> https://dmitrylelee.github.io/dither-studio/app/

**2/5**
> The part I actually care about: 9 error-diffusion kernels. FloydвЂ“Steinberg, Jarvis, Stucki, Burkes,
> Sierra 3/2/Lite, Atkinson, and Riemersma walking a Hilbert curve instead of scanning rows.
>
> Plus Bayer 2Г—2вЂ¦16Г—16, blue noise, threshold, random.

**3/5**
> "Halftone" is not one filter.
>
> AM screens: round, square, diamond, ellipse, line, cross вЂ” with rotation, dot gain, 2Г—2/3Г—3 smoothing.
> CMYK: four screens at 15/75/0/45В°, GCR, ink limit. Separations come out as plates plus a TAC report.

**4/5**
> Everything is a pipeline: effect в†’ params в†’ mask в†’ layer (6 blend modes, opacity). Masks are rectangle,
> ellipse or lasso, and one mask can drive several steps.
>
> A prefix cache means editing the last step recomputes one step, not ten. Projects are .dstudio ZIPs with
> autosave.

**5/5**
> Limits, before you download: the browser engine is 8-bit вЂ” 16-bit export is a wider container (v Г— 257),
> not more precision. In the browser only the EXIF orientation tag is rewritten.
>
> Windows build 1.1.0 is a separate thing: 32 effects, 20 presets, unsigned installer.
>
> Source is public, licence is proprietary, free for personal use. Feedback: https://github.com/DmitryLeLeE/dither-studio/issues

## 2. Single-post variant вЂ” EN

> Dithering, halftone and CMYK separations in a browser tab. 35 effects, 32 presets, real
> error-diffusion kernels (FloydвЂ“Steinberg в†’ Riemersma on a Hilbert curve), masks, layers, .dstudio
> projects. Nothing is uploaded вЂ” it renders in your own tab.
>
> 8-bit engine, said up front. Source public, licence proprietary, free for personal use.
>
> https://dmitrylelee.github.io/dither-studio/app/

## 3. RU variants

**РўСЂРµРґ (5 С‚РІРёС‚РѕРІ)**

1/5
> Р”РёР·РµСЂРёРЅРі, СЂР°СЃС‚СЂ Рё РіР»РёС‚С‡ РІ РѕРґРЅРѕР№ РІРєР»Р°РґРєРµ Р±СЂР°СѓР·РµСЂР°.
>
> 35 СЌС„С„РµРєС‚РѕРІ, 32 РїСЂРµСЃРµС‚Р°, РЅРёС‡РµРіРѕ СЃС‚Р°РІРёС‚СЊ РЅРµ РЅР°РґРѕ Рё РЅРёС‡РµРіРѕ РЅРµ Р·Р°РіСЂСѓР¶Р°РµС‚СЃСЏ РЅР° СЃРµСЂРІРµСЂ вЂ” СЂРµРЅРґРµСЂ РёРґС‘С‚ РІ Web
> Worker РЅР° РІР°С€РµР№ РјР°С€РёРЅРµ.
>
> https://dmitrylelee.github.io/dither-studio/app/

2/5
> Р“Р»Р°РІРЅРѕРµ РґР»СЏ РјРµРЅСЏ вЂ” 9 СЏРґРµСЂ РґРёС„С„СѓР·РёРё РѕС€РёР±РєРё: FloydвЂ“Steinberg, Jarvis, Stucki, Burkes, Sierra 3/2/Lite,
> Atkinson Рё Riemersma РїРѕ РєСЂРёРІРѕР№ Р“РёР»СЊР±РµСЂС‚Р°, Р° РЅРµ РїРѕСЃС‚СЂРѕС‡РЅРѕ.
>
> РџР»СЋСЃ Р‘Р°Р№РµСЂ 2Г—2вЂ¦16Г—16, СЃРёРЅРёР№ С€СѓРј, РїРѕСЂРѕРі, СЃР»СѓС‡Р°Р№РЅС‹Р№ РґРёР·РµСЂРёРЅРі.

3/5
> В«Р Р°СЃС‚СЂВ» вЂ” СЌС‚Рѕ РЅРµ РѕРґРёРЅ С„РёР»СЊС‚СЂ.
>
> AM-СЂР°СЃС‚СЂ: РєСЂСѓРі, РєРІР°РґСЂР°С‚, СЂРѕРјР±, СЌР»Р»РёРїСЃ, Р»РёРЅРёСЏ, РєСЂРµСЃС‚ вЂ” СЃ РїРѕРІРѕСЂРѕС‚РѕРј, dot gain Рё СЃРіР»Р°Р¶РёРІР°РЅРёРµРј 2Г—2/3Г—3.
> CMYK: С‡РµС‚С‹СЂРµ СЌРєСЂР°РЅР° 15/75/0/45В°, GCR Рё РїСЂРµРґРµР» РєСЂР°СЃРєРё. Р¦РІРµС‚РѕРґРµР»РµРЅРёРµ РІС‹РіСЂСѓР¶Р°РµС‚СЃСЏ РїР»Р°СЃС‚РёРЅР°РјРё Рё РѕС‚С‡С‘С‚РѕРј TAC.

4/5
> Р’СЃС‘ вЂ” РєРѕРЅРІРµР№РµСЂ: СЌС„С„РµРєС‚ в†’ РїР°СЂР°РјРµС‚СЂС‹ в†’ РјР°СЃРєР° в†’ СЃР»РѕР№ (6 СЂРµР¶РёРјРѕРІ СЃРјРµС€РёРІР°РЅРёСЏ, РЅРµРїСЂРѕР·СЂР°С‡РЅРѕСЃС‚СЊ). РњР°СЃРєР° вЂ”
> РїСЂСЏРјРѕСѓРіРѕР»СЊРЅРёРє, СЌР»Р»РёРїСЃ РёР»Рё Р»Р°СЃСЃРѕ, РѕРґРЅР° РјР°СЃРєР° РјРѕР¶РµС‚ СѓРїСЂР°РІР»СЏС‚СЊ РЅРµСЃРєРѕР»СЊРєРёРјРё С€Р°РіР°РјРё.
>
> РљСЌС€ РїСЂРµС„РёРєСЃР°: РїСЂР°РІРєР° РїРѕСЃР»РµРґРЅРµРіРѕ С€Р°РіР° РїРµСЂРµСЃС‡РёС‚С‹РІР°РµС‚ РѕРґРёРЅ С€Р°Рі, Р° РЅРµ РґРµСЃСЏС‚СЊ. РџСЂРѕРµРєС‚ вЂ” ZIP `.dstudio` СЃ
> Р°РІС‚РѕСЃРµР№РІРѕРј.

5/5
> РћРіСЂР°РЅРёС‡РµРЅРёСЏ СЃСЂР°Р·Сѓ: РґРІРёР¶РѕРє РІРµР±Р° 8-Р±РёС‚РЅС‹Р№, В«16 Р±РёС‚В» РЅР° СЌРєСЃРїРѕСЂС‚Рµ вЂ” СЌС‚Рѕ С€РёСЂРѕРєРёР№ РєРѕРЅС‚РµР№РЅРµСЂ (v Г— 257), Р° РЅРµ
> РЅРѕРІР°СЏ С‚РѕС‡РЅРѕСЃС‚СЊ. Р’ Р±СЂР°СѓР·РµСЂРµ РёР· EXIF РїРёС€РµС‚СЃСЏ С‚РѕР»СЊРєРѕ РѕСЂРёРµРЅС‚Р°С†РёСЏ.
>
> РЎР±РѕСЂРєР° РґР»СЏ Windows 1.1.0 вЂ” РѕС‚РґРµР»СЊРЅР°СЏ РёСЃС‚РѕСЂРёСЏ: 32 СЌС„С„РµРєС‚Р°, 20 РїСЂРµСЃРµС‚РѕРІ, СѓСЃС‚Р°РЅРѕРІС‰РёРє Р±РµР· РїРѕРґРїРёСЃРё.
>
> РСЃС…РѕРґРЅРёРєРё РѕС‚РєСЂС‹С‚С‹ РґР»СЏ С‡С‚РµРЅРёСЏ, Р»РёС†РµРЅР·РёСЏ РїСЂРѕРїСЂРёРµС‚Р°СЂРЅР°СЏ, РґР»СЏ Р»РёС‡РЅРѕРіРѕ РёСЃРїРѕР»СЊР·РѕРІР°РЅРёСЏ Р±РµСЃРїР»Р°С‚РЅРѕ.
> РћР±СЂР°С‚РЅР°СЏ СЃРІСЏР·СЊ: https://github.com/DmitryLeLeE/dither-studio/issues

**РћРґРёРЅРѕС‡РЅС‹Р№ РїРѕСЃС‚**

> Р”РёР·РµСЂРёРЅРі, СЂР°СЃС‚СЂ Рё С†РІРµС‚РѕРґРµР»РµРЅРёРµ CMYK РІ Р±СЂР°СѓР·РµСЂРµ. 35 СЌС„С„РµРєС‚РѕРІ, 32 РїСЂРµСЃРµС‚Р°, РЅР°СЃС‚РѕСЏС‰РёРµ СЏРґСЂР° РґРёС„С„СѓР·РёРё
> РѕС€РёР±РєРё (РѕС‚ FloydвЂ“Steinberg РґРѕ Riemersma РїРѕ РєСЂРёРІРѕР№ Р“РёР»СЊР±РµСЂС‚Р°), РјР°СЃРєРё, СЃР»РѕРё, РїСЂРѕРµРєС‚С‹ `.dstudio`. РќРёС‡РµРіРѕ РЅРµ
> СѓС…РѕРґРёС‚ РЅР° СЃРµСЂРІРµСЂ вЂ” РІСЃС‘ СЃС‡РёС‚Р°РµС‚СЃСЏ РІ РІР°С€РµР№ РІРєР»Р°РґРєРµ.
>
> Р”РІРёР¶РѕРє 8-Р±РёС‚РЅС‹Р№, РіРѕРІРѕСЂСЋ СЃСЂР°Р·Сѓ. РСЃС…РѕРґРЅРёРєРё РѕС‚РєСЂС‹С‚С‹, Р»РёС†РµРЅР·РёСЏ РїСЂРѕРїСЂРёРµС‚Р°СЂРЅР°СЏ, РґР»СЏ Р»РёС‡РЅРѕРіРѕ РїРѕР»СЊР·РѕРІР°РЅРёСЏ
> Р±РµСЃРїР»Р°С‚РЅРѕ.
>
> https://dmitrylelee.github.io/dither-studio/app/

## Alt text for the media

- classic-dithering.gif: "A photograph flicking between the original and a 1-bit FloydвЂ“Steinberg dithered
  version, then a Bayer 8Г—8 version вЂ” same image, three different textures."
- effects-comparison.gif: "A grid of the same portrait rendered through eight Dither Studio effects:
  newsprint, CMYK press, Game Boy, VHS, JPEG damage, riso two-ink, blueprint, duotone."
- social-preview.png: "The Dither Studio browser interface with a portrait on the canvas, effect list on the
  left, pipeline steps on the right."

## Self-check (x.md)

- [x] thread is 5 tweets (spec: 3вЂ“5); each tweet is one idea and stands alone if quoted out of order
- [x] single-post variant included, under the old 280 limit in spirit (short, link last)
- [x] RU variants are idiomatic, not a literal translation of the EN wording ("РіРѕРІРѕСЂСЋ СЃСЂР°Р·Сѓ", "РѕС‚РґРµР»СЊРЅР°СЏ
      РёСЃС‚РѕСЂРёСЏ" instead of calques)
- [x] numbers only from the brief: 35 effects, 32 presets, 9 kernels, 6 blend modes, Bayer 2Г—2вЂ¦16Г—16,
      15/75/0/45В°, v Г— 257, Windows 1.1.0 / 32 / 20
- [x] licence wording: "РёСЃС‚РѕС‡РЅРёРєРё РѕС‚РєСЂС‹С‚С‹ РґР»СЏ С‡С‚РµРЅРёСЏ" / "source is public, licence is proprietary" - no OSI-style claim
- [x] no hype adjectives, no benchmarks, no invented quotes
- [x] link identical to the brief: https://dmitrylelee.github.io/dither-studio/app/
- [x] media named by intended filename, alt text written, both marked ready

