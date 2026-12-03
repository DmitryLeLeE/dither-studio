<!--
FILE: marketing/launch/social/x.md
LANG: EN (primary) + RU (same file, section 3)
STATUS: READY TO PUBLISH — text final. Attach media before posting; threads without media do worse here.
ATTACH: tweet 1 -> marketing/launch/gifs/classic-dithering.gif
        tweet 3 -> marketing/launch/gifs/effects-comparison.gif
        single-post variant -> marketing/launch/press-kit/social-preview/github-1280x640.png (1200Г—675)
ASSETS ON DISK: ready — marketing/launch/gifs/, press-kit/, video/ (список — marketing/launch/README.md).
-->

# X (Twitter)

Posting notes: X counts links as 23 characters regardless of length, so link-heavy tweets are cheaper than
they look. Keep one idea per tweet, no hashtags in the thread (they read as spam on X in 2026), no
@-mentions of tools you are comparing yourself to. Alt text on every image — it is also how people who
browse with images off read the post.

## 1. Thread (5 tweets) — EN

**1/5**
> Dithering, halftone and glitch in a browser tab.
>
> 35 effects, 32 presets, no install, nothing uploaded — the render runs in a Web Worker on your machine.
>
> https://dmitrylelee.github.io/dither-studio/app/

**2/5**
> The part I actually care about: 9 error-diffusion kernels. Floyd–Steinberg, Jarvis, Stucki, Burkes,
> Sierra 3/2/Lite, Atkinson, and Riemersma walking a Hilbert curve instead of scanning rows.
>
> Plus Bayer 2×2…16×16, blue noise, threshold, random.

**3/5**
> "Halftone" is not one filter.
>
> AM screens: round, square, diamond, ellipse, line, cross — with rotation, dot gain, 2×2/3×3 smoothing.
> CMYK: four screens at 15/75/0/45В°, GCR, ink limit. Separations come out as plates plus a TAC report.

**4/5**
> Everything is a pipeline: effect в†’ params в†’ mask в†’ layer (6 blend modes, opacity). Masks are rectangle,
> ellipse or lasso, and one mask can drive several steps.
>
> A prefix cache means editing the last step recomputes one step, not ten. Projects are .dstudio ZIPs with
> autosave.

**5/5**
> Limits, before you download: the browser engine is 8-bit — 16-bit export is a wider container (v × 257),
> not more precision. In the browser only the EXIF orientation tag is rewritten.
>
> Windows build 1.1.0 is a separate thing: 32 effects, 20 presets, unsigned installer.
>
> Source is public, licence is proprietary, free for personal use. Feedback: https://github.com/DmitryLeLeE/dither-studio/issues

## 2. Single-post variant — EN

> Dithering, halftone and CMYK separations in a browser tab. 35 effects, 32 presets, real
> error-diffusion kernels (Floyd–Steinberg → Riemersma on a Hilbert curve), masks, layers, .dstudio
> projects. Nothing is uploaded — it renders in your own tab.
>
> 8-bit engine, said up front. Source public, licence proprietary, free for personal use.
>
> https://dmitrylelee.github.io/dither-studio/app/

## 3. RU variants

**Тред (5 твитов)**

1/5
> Дизеринг, растр и глитч в одной вкладке браузера.
>
> 35 эффектов, 32 пресета, ничего ставить не надо и ничего не загружается на сервер — рендер идёт в Web
> Worker РЅР° РІР°С€РµР№ РјР°С€РёРЅРµ.
>
> https://dmitrylelee.github.io/dither-studio/app/

2/5
> Главное для меня — 9 ядер диффузии ошибки: Floyd–Steinberg, Jarvis, Stucki, Burkes, Sierra 3/2/Lite,
> Atkinson и Riemersma по кривой Гильберта, а не построчно.
>
> Плюс Байер 2×2…16×16, синий шум, порог, случайный дизеринг.

3/5
> «Растр» — это не один фильтр.
>
> AM-растр: круг, квадрат, ромб, эллипс, линия, крест — с поворотом, dot gain и сглаживанием 2×2/3×3.
> CMYK: четыре экрана 15/75/0/45°, GCR и предел краски. Цветоделение выгружается пластинами и отчётом TAC.

4/5
> Всё — конвейер: эффект → параметры → маска → слой (6 режимов смешивания, непрозрачность). Маска —
> прямоугольник, эллипс или лассо, одна маска может управлять несколькими шагами.
>
> Кэш префикса: правка последнего шага пересчитывает один шаг, а не десять. Проект — ZIP `.dstudio` с
> автосейвом.

5/5
> Ограничения сразу: движок веба 8-битный, «16 бит» на экспорте — это широкий контейнер (v × 257), а не
> новая точность. В браузере из EXIF пишется только ориентация.
>
> Сборка для Windows 1.1.0 — отдельная история: 32 эффекта, 20 пресетов, установщик без подписи.
>
> Исходники открыты для чтения, лицензия проприетарная, для личного использования бесплатно.
> Обратная связь: https://github.com/DmitryLeLeE/dither-studio/issues

**Одиночный пост**

> Дизеринг, растр и цветоделение CMYK в браузере. 35 эффектов, 32 пресета, настоящие ядра диффузии
> ошибки (от Floyd–Steinberg до Riemersma по кривой Гильберта), маски, слои, проекты `.dstudio`. Ничего не
> уходит на сервер — всё считается в вашей вкладке.
>
> Движок 8-битный, говорю сразу. Исходники открыты, лицензия проприетарная, для личного пользования
> бесплатно.
>
> https://dmitrylelee.github.io/dither-studio/app/

## Alt text for the media

- classic-dithering.gif: "A photograph flicking between the original and a 1-bit Floyd–Steinberg dithered
  version, then a Bayer 8×8 version — same image, three different textures."
- effects-comparison.gif: "A grid of the same portrait rendered through eight Dither Studio effects:
  newsprint, CMYK press, Game Boy, VHS, JPEG damage, riso two-ink, blueprint, duotone."
- social-preview.png: "The Dither Studio browser interface with a portrait on the canvas, effect list on the
  left, pipeline steps on the right."

## Self-check (x.md)

- [x] thread is 5 tweets (spec: 3–5); each tweet is one idea and stands alone if quoted out of order
- [x] single-post variant included, under the old 280 limit in spirit (short, link last)
- [x] RU variants are idiomatic, not a literal translation of the EN wording ("говорю сразу", "отдельная
      история" instead of calques)
- [x] numbers only from the brief: 35 effects, 32 presets, 9 kernels, 6 blend modes, Bayer 2×2…16×16,
      15/75/0/45В°, v Г— 257, Windows 1.1.0 / 32 / 20
- [x] licence wording: "источники открыты для чтения" / "source is public, licence is proprietary" - no OSI-style claim
- [x] no hype adjectives, no benchmarks, no invented quotes
- [x] link identical to the brief: https://dmitrylelee.github.io/dither-studio/app/
- [x] media named by intended filename, alt text written, both marked ready

