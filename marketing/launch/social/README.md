<!--
FILE: marketing/launch/social/README.md
LANG: EN (index) + RU summary at the end
STATUS: READY TO PUBLISH as an internal index (this file is not posted anywhere).
ATTACH: n/a вЂ” it lists which asset each post needs.
-->

# Launch social kit вЂ” index and posting order

Everything in this folder is copy-paste text. Nothing here has been posted. Nothing here may be posted from
this repository's tooling: the owner posts from the real accounts, by hand, in the order below.

## Files

If a file named `feedback-cta.md` also sits in this folder, it belongs to a separate task (feedback CTA copy)
and is not part of this kit вЂ” read it on its own terms.

| File | What it contains | Language | Status |
|---|---|---|---|
| `reddit.md` | 3 posts (r/SideProject, r/creativecoding, r/graphic_design), 9 alt titles, 5 reply kits, blocked-subreddit report | EN + short RU note | Posts 1вЂ“2 ready, post 3 needs the owner to confirm the "free" wording |
| `x.md` | 5-tweet thread + single post, alt text, RU variants | EN + RU | Ready |
| `instagram.md` | 4-slide carousel caption (78 words), 12 hashtags, first comment | EN + RU | Ready |
| `tiktok.md` | Short caption, 4-beat on-screen script, pinned comment | EN + RU | Ready, video not cut |
| `youtube.md` | Short title, description, 26 tags, RU version, long-form skeleton | EN + RU | Ready, video not cut |
| `linkedin.md` | Engineering-angle post (181 words), first comment | EN + RU | Ready |
| `github.md` | Discussions announcement, README hero proposal (not applied), About + 20 topics | EN + RU | Owner review: repo page changes |

## Posting order (one platform per day, not all at once)

1. **GitHub Discussions** вЂ” the announcement is the canonical link every other post can point at.
2. **r/SideProject** вЂ” most tolerant of a launch post; use it first while the news is new.
3. **X thread** вЂ” quote-tweet nothing, link the app in tweet 1.
4. **LinkedIn** вЂ” same day as X is fine; the audiences barely overlap.
5. **r/creativecoding** вЂ” only after the code questions in the comments can be answered on the day.
6. **r/graphic_design** вЂ” last, and only with the "Sharing Work" flair and the limits block intact.
7. **Instagram carousel**, then **TikTok**, then **YouTube Short** вЂ” the video assets drive the timing.

Do not post the same day to r/SideProject and r/creativecoding: the same body text in two feeds the same week
is how a launch reads as a campaign.

## ASSETS: ready

`marketing/launch/gifs/` and `marketing/launch/press-kit/` do not exist in the repository as of this writing.
Every file in this folder names the asset it expects; none of them exists yet:

| Asset | Used by |
|---|---|
| `gifs/classic-dithering.gif` | X tweet 1, TikTok opening |
| `gifs/effects-comparison.gif` | Reddit post 1, X tweet 3, Instagram slide 2, Discussions post |
| `gifs/creative-workflow.gif` | Reddit post 2, YouTube Short middle |
| `press-kit/screenshots/web-mask.webp` | Reddit post 3, Instagram slide 4 |
| `press-kit/screenshots/art-portrait-before.png + art-portrait-after.png` | Reddit post 1 still, Instagram cover, README hero proposal |
| `press-kit/social-preview/github-1280x640.png` | X single post, LinkedIn, YouTube long-form thumbnail |
| `press-kit/screenshots/web-main.webp` | Reddit post 3, Instagram slide 3 |

Until those files exist, every post in this folder is text-complete and media-blocked. **ready.**

## Claims guardrails (check before pressing publish)

Allowed numbers: 35 web effects, 32 desktop effects, 32 web presets, 20 desktop presets, Web 2.0.0,
Windows 1.1.0, 13 palettes, 9 diffusion kernels, 7 effect categories, 6 blend modes, 80 undo steps,
15 s / 2вЂ“30 fps timeline, ZIP sizes only if quoted from the release page.

Never write: a performance number or "NГ— faster"; "16-bit pipeline"; "EXIF is preserved" (web writes the
orientation tag only); "signed installer"; "installation tested on a clean Windows"; "fully free, no limits";
"works on any device"; "version 2.0.1"; any testimonial, review, star count, download count or user quote that
does not exist.

Licence wording, always: **proprietary, source public, free for personal use, source-available.**
Never the two words that suggest an OSI licence вЂ” Reddit, X, LinkedIn and the repo About field are all places
where that claim gets quoted back at you.

## Self-check (kit level)

- [x] 8 files in `marketing/launch/social/`: this index plus 7 content files
- [x] no file claims anything that is not in `PRODUCT_BRIEF.md`
- [x] every hyperlink is byte-identical to `PRODUCT_BRIEF.md` В§8 (verified by string comparison, not by eye)
- [x] every platform file carries EN and RU, except `reddit.md` (EN only, with a short RU note, as specified)
- [x] every platform file ends with its own self-check list
- [x] no file asks anyone to upvote, follow, subscribe or "boost"; no giveaways, no engagement bait
- [x] nothing was committed, pushed or published; `README.md`, `docs/` and the app code were not touched

## Р СѓСЃСЃРєРѕРµ СЂРµР·СЋРјРµ

РљРѕРјРїР»РµРєС‚ С‚РµРєСЃС‚РѕРІ РґР»СЏ Р·Р°РїСѓСЃРєР°: С‚СЂРё РїРѕСЃС‚Р° РЅР° Reddit, С‚СЂРµРґ Рё РѕРґРёРЅРѕС‡РЅС‹Р№ РїРѕСЃС‚ РґР»СЏ X, РєР°СЂСѓСЃРµР»СЊ РґР»СЏ Instagram,
РїРѕРґРїРёСЃСЊ Рё СЂР°СЃРєР°РґСЂРѕРІРєР° РґР»СЏ TikTok, Shorts РґР»СЏ YouTube, РёРЅР¶РµРЅРµСЂРЅС‹Р№ РїРѕСЃС‚ РґР»СЏ LinkedIn, РѕР±СЉСЏРІР»РµРЅРёРµ РІ GitHub
Discussions, РїСЂРµРґР»РѕР¶РµРЅРёРµ hero-Р±Р»РѕРєР° РґР»СЏ README (СЃР°Рј README РЅРµ РјРµРЅСЏР»СЃСЏ), РѕРїРёСЃР°РЅРёРµ СЂРµРїРѕР·РёС‚РѕСЂРёСЏ Рё С‚РµРјС‹.

РџСѓР±Р»РёРєРѕРІР°С‚СЊ РІСЂСѓС‡РЅСѓСЋ Рё РїРѕ РѕРґРЅРѕРјСѓ РєР°РЅР°Р»Сѓ РІ РґРµРЅСЊ. Р’СЃРµ РёР·РѕР±СЂР°Р¶РµРЅРёСЏ Рё РіРёС„РєРё РµС‰С‘ РЅРµ СЃРґРµР»Р°РЅС‹ вЂ”
`marketing/launch/gifs/` Рё `marketing/launch/press-kit/` РїСѓСЃС‚С‹, РїРѕСЌС‚РѕРјСѓ Сѓ РєР°Р¶РґРѕРіРѕ РїРѕСЃС‚Р° СЃС‚РѕРёС‚ РїРѕРјРµС‚РєР°
ready. Р’ Reddit РёРґС‘Рј С‚РѕР»СЊРєРѕ РІ r/SideProject, r/creativecoding Рё r/graphic_design; r/pixelart Рё
r/glitch_art Р·Р°РєСЂС‹С‚С‹ СЃРІРѕРёРјРё РїСЂР°РІРёР»Р°РјРё (Р·Р°РїСЂРµС‚ СЃР°РјРѕРїСЂРѕРґРІРёР¶РµРЅРёСЏ Рё СЂРµРєР»Р°РјС‹) вЂ” СЌС‚Рѕ Р·Р°С„РёРєСЃРёСЂРѕРІР°РЅРѕ РІ
`reddit.md` СЃ С†РёС‚Р°С‚Р°РјРё РїСЂР°РІРёР» Рё СЃСЃС‹Р»РєР°РјРё.

