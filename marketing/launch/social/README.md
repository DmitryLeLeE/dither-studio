<!--
FILE: marketing/launch/social/README.md
LANG: EN (index) + RU summary at the end
STATUS: READY TO PUBLISH as an internal index (this file is not posted anywhere).
ATTACH: n/a — it lists which asset each post needs.
-->

# Launch social kit — index and posting order

Everything in this folder is copy-paste text. Nothing here has been posted. Nothing here may be posted from
this repository's tooling: the owner posts from the real accounts, by hand, in the order below.

## Files

`feedback-cta.md` holds the feedback CTA blocks (button, hint line, README variant). It is part of this
folder and counted below; read it on its own terms.

| File | What it contains | Language | Status |
|---|---|---|---|
| `reddit.md` | 3 posts (r/SideProject, r/creativecoding, r/graphic_design), 9 alt titles, 6 reply kits, blocked-subreddit report | EN + short RU note | 3 posts ready; licence wording is fixed to "free for personal use" |
| `x.md` | 5-tweet thread + single post, alt text, RU variants | EN + RU | Ready |
| `instagram.md` | 4-slide carousel caption (78 words), 12 hashtags, first comment | EN + RU | Ready |
| `tiktok.md` | Short caption, 4-beat on-screen script, pinned comment | EN + RU | Ready, video not cut |
| `youtube.md` | Short title, description, 26 tags, RU version, long-form skeleton | EN + RU | Ready, video not cut |
| `linkedin.md` | Engineering-angle post (181 words), first comment | EN + RU | Ready |
| `github.md` | Discussions announcement (published as discussions/2), README hero proposal (not applied), About + 20 topics (applied) | EN + RU | Announcement live; README proposal still a proposal |

## Posting order (one platform per day, not all at once)

1. **GitHub Discussions** — the announcement is the canonical link every other post can point at.
2. **r/SideProject** — most tolerant of a launch post; use it first while the news is new.
3. **X thread** — quote-tweet nothing, link the app in tweet 1.
4. **LinkedIn** — same day as X is fine; the audiences barely overlap.
5. **r/creativecoding** — only after the code questions in the comments can be answered on the day.
6. **r/graphic_design** — last, and only with the "Sharing Work" flair and the limits block intact.
7. **Instagram carousel**, then **TikTok**, then **YouTube Short** — the video assets drive the timing.

Do not post the same day to r/SideProject and r/creativecoding: the same body text in two feeds the same week
is how a launch reads as a campaign.

## ASSETS: ready

`marketing/launch/gifs/` (4 GIF + 4 key stills), `marketing/launch/press-kit/` (logos, screenshots,
social previews) and `marketing/launch/video/` (two MP4, cover, subtitles) are committed and live on
GitHub Pages. Every asset a post asks for exists; the mapping with sizes and checksums is in
[`../press-kit/README.md`](../press-kit/README.md) and [`../STATUS.md`](../STATUS.md):

| Asset | Used by | Status |
|---|---|---|
| `gifs/classic-dithering.gif` | X tweet 1, TikTok opening | exists |
| `gifs/effects-comparison.gif` | Reddit post 1, X tweet 3, Instagram slide 2, Discussions post | exists |
| `gifs/creative-workflow.gif` | Reddit post 2, YouTube Short middle | exists |
| `press-kit/screenshots/web-mask.webp` | Reddit post 3, Instagram slide 4 | exists |
| `press-kit/screenshots/art-portrait-before.png + art-portrait-after.png` | Reddit post 1 still, Instagram cover, README hero proposal | exists |
| `press-kit/social-preview/github-1280x640.png` | X single post, LinkedIn, YouTube long-form thumbnail | exists (the repository social preview still has to be uploaded by hand in Settings) |
| `press-kit/screenshots/web-main.webp` | Reddit post 3, Instagram slide 3 | exists |

The texts are no longer media-blocked: each one is copy-paste ready together with its asset. The only
manual step left on the repository side is the social preview upload.

## Claims guardrails (check before pressing publish)

Allowed numbers: 35 web effects, 32 desktop effects, 32 web presets, 20 desktop presets, Web 2.0.0,
Windows 1.1.0, 13 palettes, 9 diffusion kernels, 7 effect categories, 6 blend modes, 80 undo steps,
15 s / 2–30 fps timeline, ZIP sizes only if quoted from the release page.

Never write: a performance number or "N× faster"; "16-bit pipeline"; "EXIF is preserved" (web writes the
orientation tag only); "signed installer"; "installation tested on a clean Windows"; "fully free, no limits";
"works on any device"; "version 2.0.1"; any testimonial, review, star count, download count or user quote that
does not exist.

Licence wording, always: **proprietary, source public, free for personal use, source-available.**
Never the two words that suggest an OSI licence — Reddit, X, LinkedIn and the repo About field are all places
where that claim gets quoted back at you.

## Self-check (kit level)

- [x] 9 files in `marketing/launch/social/`: this index, `feedback-cta.md` and 7 platform files
- [x] no file claims anything that is not in `PRODUCT_BRIEF.md`
- [x] every hyperlink is byte-identical to `PRODUCT_BRIEF.md` §8 (verified by string comparison, not by eye)
- [x] every platform file carries EN and RU, except `reddit.md` (EN only, with a short RU note, as specified)
- [x] every platform file ends with its own self-check list
- [x] no file asks anyone to upvote, follow, subscribe or "boost"; no giveaways, no engagement bait
- [x] nothing was posted to an external platform; the GitHub side (About, topics, Discussions) was published
      separately and is tracked in `../README.md` §0 and `../STATUS.md`

## Русское резюме

Комплект текстов для запуска: три поста на Reddit, тред и одиночный пост для X, карусель для Instagram,
подпись и раскадровка для TikTok, Shorts для YouTube, инженерный пост для LinkedIn, объявление в GitHub
Discussions, предложение hero-блока для README (сам README не менялся), описание репозитория и темы.

Публиковать вручную и по одному каналу в день. Все изображения, гифки и видео готовы и лежат в
`gifs/`, `press-kit/` и `video/` — у каждого поста указан нужный файл. В Reddit идём только в
r/SideProject, r/creativecoding и r/graphic_design; r/pixelart и r/glitch_art закрыты своими
правилами (запрет самопродвижения и рекламы) — это зафиксировано в `reddit.md` с цитатами правил
и ссылками.

