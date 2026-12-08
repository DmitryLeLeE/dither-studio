"""Build the Dither Studio product/launch page (EN + RU) as static HTML.

Source of truth for content lives in this file; assets are copied from
marketing/launch/assets into docs/launch/img so that GitHub Pages (which serves
docs/) ships the page without any build step.

Output:
    docs/launch/index.html        (English, canonical)
    docs/launch/ru/index.html     (Russian)
    docs/launch/styles.css
    docs/launch/app.js
    docs/launch/img/*.webp
"""

from __future__ import annotations

import json
import re
import shutil
import subprocess
from html import escape
from pathlib import Path

from PIL import Image

LAUNCH = Path(__file__).resolve().parents[1]
ROOT = LAUNCH.parents[1]
ASSETS = LAUNCH / "assets"
OUT = ROOT / "docs" / "launch"
IMG = OUT / "img"


def load_facts() -> dict:
    raw = subprocess.check_output(
        ["node", str(ROOT / "tools" / "docs_facts.cjs"), "--json"],
        cwd=str(ROOT),
        text=True,
        encoding="utf-8",
    )
    facts = json.loads(raw)
    pro_js = (ROOT / "docs" / "app" / "pro.js").read_text(encoding="utf-8")
    m = re.search(r"const\s+VERSION\s*=\s*['\"]([^'\"]+)['\"]", pro_js)
    facts["web_version"] = m.group(1) if m else "2.6.0"
    facts["win_version"] = "1.1.0"
    return facts


FACTS = load_facts()
WEB_VER = FACTS["web_version"]
WIN_VER = FACTS["win_version"]
WEB_EFFECTS = FACTS["web"]["effects"]
WEB_CATS = FACTS["web"]["categories"]
WEB_PRESETS = FACTS["web"]["presets"]
WEB_PALETTES = FACTS["web"]["palettes"]
WIN_EFFECTS = FACTS["desktop"]["effects"]
WIN_PRESETS = FACTS["desktop"]["presets"]
WIN_PALETTES = 13

SITE = "https://dmitrylelee.github.io/dither-studio"
APP_URL = f"{SITE}/app/"
REPO = "https://github.com/DmitryLeLeE/dither-studio"
WIN_ZIP = f"{REPO}/releases/download/v1.1.0/DitherStudio-1.1.0-win64.zip"
WIN_SETUP = f"{REPO}/releases/download/v1.1.0/DitherStudio-1.1.0-setup.exe"
RELEASES = f"{REPO}/releases"
ISSUES = f"{REPO}/issues/new/choose"
DISCUSSIONS = f"{REPO}/discussions"

# ---------------------------------------------------------------- asset pipeline
# (source, width, mode) — mode "art" keeps every dot (lossless), "shot" is lossy.
IMAGE_PLAN = [
    ("assets/hero/hero-amber.webp", "hero-art.webp", 1200),
    ("assets/pairs/nebula-after.webp", "final-art.webp", 1000),
    ("assets/pairs/portrait-before.webp", "pair-portrait-before.webp", 1000),
    ("assets/pairs/portrait-after.webp", "pair-portrait-after.webp", 1000),
    ("assets/pairs/facade-before.webp", "pair-facade-before.webp", 1000),
    ("assets/pairs/facade-after.webp", "pair-facade-after.webp", 1000),
    ("assets/pairs/nebula-before.webp", "pair-nebula-before.webp", 1000),
    ("assets/pairs/nebula-after.webp", "pair-nebula-after.webp", 1000),
    ("assets/showcase/error-diffusion.webp", "fx-error-diffusion.webp", 900),
    ("assets/showcase/ordered-bayer.webp", "fx-ordered-bayer.webp", 900),
    ("assets/showcase/halftone-am.webp", "fx-halftone-am.webp", 900),
    ("assets/showcase/halftone-cmyk.webp", "fx-halftone-cmyk.webp", 900),
    ("assets/showcase/crosshatch.webp", "fx-crosshatch.webp", 900),
    ("assets/showcase/chars.webp", "fx-chars.webp", 900),
    ("assets/showcase/crt.webp", "fx-crt.webp", 900),
    ("assets/showcase/vhs.webp", "fx-vhs.webp", 900),
    ("assets/showcase/pixel-sort.webp", "fx-pixel-sort.webp", 900),
    ("assets/showcase/duotone.webp", "fx-duotone.webp", 900),
    ("assets/showcase/sync-tear.webp", "fx-sync-tear.webp", 900),
    ("assets/showcase/rgb-split.webp", "fx-rgb-split.webp", 900),
    ("assets/showcase/bit-corrupt.webp", "fx-bit-corrupt.webp", 900),
    ("assets/showcase/concentric.webp", "fx-concentric.webp", 900),
    ("assets/showcase/multilayer.webp", "fx-multilayer.webp", 900),
    ("assets/showcase/screen-print.webp", "fx-screen-print.webp", 900),
    ("assets/showcase/etching.webp", "fx-etching.webp", 900),
    ("assets/showcase/linocut.webp", "fx-linocut.webp", 900),
    ("assets/showcase/letterpress.webp", "fx-letterpress.webp", 900),
    ("assets/showcase/pen-ink.webp", "fx-pen-ink.webp", 900),
    ("assets/showcase/crosshatching.webp", "fx-crosshatching.webp", 900),
    ("assets/showcase/graphite.webp", "fx-graphite.webp", 900),
    ("assets/showcase/charcoal.webp", "fx-charcoal.webp", 900),
    ("assets/showcase/lithography.webp", "fx-lithography.webp", 900),
    ("assets/presets/onebit_ink.webp", "preset-onebit.webp", 640),
    ("assets/presets/newsprint.webp", "preset-newsprint.webp", 640),
    ("assets/presets/amber_terminal.webp", "preset-amber.webp", 640),
    ("assets/presets/riso_two_ink.webp", "preset-riso.webp", 640),
    ("assets/presets/blueprint.webp", "preset-blueprint.webp", 640),
    ("assets/presets/neon_noir.webp", "preset-neon.webp", 640),
    ("assets/ui/app-main-en.webp", "ui-main.webp", 1600),
    ("assets/ui/app-presets-en.webp", "ui-presets.webp", 1600),
    ("assets/ui/app-mask-en.webp", "ui-mask.webp", 1600),
    ("assets/ui/app-params-en.webp", "ui-params.webp", 1600),
    ("assets/ui/app-compare-en.webp", "ui-compare.webp", 1600),
    ("assets/ui/app-export-en.webp", "ui-export.webp", 1600),
    ("assets/ui/app-mobile-en.webp", "ui-mobile.webp", 780),
    ("assets/ui/app-main-ru.webp", "ui-main-ru.webp", 1600),
    ("assets/ui/app-presets-ru.webp", "ui-presets-ru.webp", 1600),
    ("assets/ui/app-mask-ru.webp", "ui-mask-ru.webp", 1600),
    ("assets/ui/app-params-ru.webp", "ui-params-ru.webp", 1600),
    ("assets/ui/app-compare-ru.webp", "ui-compare-ru.webp", 1600),
    ("assets/ui/app-export-ru.webp", "ui-export-ru.webp", 1600),
    ("assets/ui/app-mobile-ru.webp", "ui-mobile-ru.webp", 780),
    ("assets/ui/windows-app.webp", "ui-desktop.webp", 1600),
]

LOGO_SVG = (
    '<svg class="brand-mark" viewBox="0 0 64 64" aria-hidden="true" focusable="false">'
    '<rect width="64" height="64" rx="14" fill="#FFF6F8"/>'
    '<path d="M12 7h20v10h10V7h20v30h-10v10h-10v10H22V47H12V37H2V17h10z" fill="#D94A7C"/>'
    "</svg>"
)


def copy_images() -> dict[str, tuple[int, int]]:
    IMG.mkdir(parents=True, exist_ok=True)
    sizes: dict[str, tuple[int, int]] = {}
    for source, target, width in IMAGE_PLAN:
        src = LAUNCH / source
        if not src.exists():
            raise FileNotFoundError(src)
        with Image.open(src) as im:
            if im.width > width:
                height = round(im.height * width / im.width)
                im = im.convert("RGB").resize((width, height), Image.LANCZOS)
                im.save(IMG / target, "WEBP", quality=92, method=6)
            else:
                shutil.copy2(src, IMG / target)
                im = im.convert("RGB")
        sizes[target] = (im.width, im.height)
    return sizes


# ----------------------------------------------------------------------- content
CONTENT = {
    "en": {
        "lang": "en",
        "dir": "",
        "other": "ru",
        "other_label": "RU",
        "title": "Dither Studio — turn photos into pixel art, halftone and glitch art",
        "description": (
            f"Dithering studio in your browser (v{WEB_VER}): {WEB_EFFECTS} effects in {WEB_CATS} categories, "
            f"{WEB_PRESETS} presets, {WEB_PALETTES} palettes, Look Lab, Smart Palette Lab, Brush Mask Studio, "
            "Timeline & WebM export, and PNG/TIFF/SVG/PDF output. Windows build available."
        ),
        "nav": [
            ("#before-after", "Before / after"),
            ("#disciplines", "Disciplines"),
            ("#effects", "Effects"),
            ("#workflow", "Workflow"),
            ("#versions", "Web vs Windows"),
            ("#faq", "FAQ"),
        ],
        "nav_cta": "Open web app",
        "kicker": f"DITHER STUDIO · WEB {WEB_VER} · WINDOWS {WIN_VER}",
        "skip": "Skip to content",
        "kickers": {
            "ba": "Before / after",
            "disc": "Six creative engines",
            "fx": "Effects",
            "wf": "Workflow",
            "feat": "Features",
            "ver": "Web and Windows",
            "priv": "Privacy",
            "pres": "Presets",
            "fb": "Feedback",
            "faq": "FAQ",
        },
        "ba_labels": ("Before", "After"),
        "h1": ["Turn photos into", "pixel art."],
        "lead": (
            "Dither Studio is a browser studio for dithering, halftones, printmaking, glitch art "
            "and animation. Stack non-destructive effects, paint masks, explore 9 looks in Look Lab "
            "and export full-resolution files — everything runs locally on your machine."
        ),
        "hero_cta": ("Open the web app", "Download for Windows"),
        "hero_note": "No sign-up. No install. No server upload. Works in any modern browser.",
        "hero_badges": [
            f"{WEB_EFFECTS} web effects",
            f"{WEB_PRESETS} presets",
            f"{WEB_PALETTES} palettes",
            "Look Lab & Brush Masks",
            "Timeline & WebM",
        ],
        "hero_caption": "Amber Terminal preset · duotone, ordered dither, scanlines",
        "ba_title": "Drag the handle",
        "ba_lead": (
            "Three real renders, three different families of algorithms. Every pixel you see "
            "here came out of the app, not from Photoshop."
        ),
        "ba_items": [
            ("portrait", "1-Bit Ink", "Atkinson error diffusion · 1-bit palette",
             "pair-portrait"),
            ("facade", "Amber Terminal", "Duotone, ordered dither and scanlines",
             "pair-facade"),
            ("nebula", "Neon Noir", "Palette mapping on a pink axis", "pair-nebula"),
        ],
        "ba_hint": "Drag the pink handle, or use arrow keys",
        "disc_title": "Six disciplines in one non-destructive stack",
        "disc_lead": (
            "Each module runs on real pixel-level algorithms in a Web Worker — no fake CSS filters."
        ),
        "disc_items": [
            ("Dithering", "9 error diffusion kernels (Floyd–Steinberg, Jarvis, Stucki, Burkes, Sierra 3/2/Lite, Atkinson, Riemersma), Bayer 2×2–16×16, blue-noise, random and threshold with pixel scale & serpentine."),
            ("Halftone", "AM halftone with 6 dot shapes, angles, dot gain & AA; CMYK 15/75/0/45° with GCR and ink limit; Riso 2–4 inks with misregistration; stochastic FM & radial screens."),
            ("Glitch", "Slice, block shift, luminance pixel sorting, RGB/R-B channel shift, Gaussian/uniform noise, datamosh, and real JPEG bitstream corruption with safe fallback."),
            ("Printmaking", "Stippling pointillism, woodcut, engraving, crosshatch, 5×7 character print, moiré interference, paper texture and ink bleed."),
            ("Masks & Layers", "Rectangle, ellipse, lasso, union masks and global canvas mask; Brush Mask Studio with brush, eraser, linear/radial gradients; opacity and 6 blend modes."),
            ("Animation & Video", "Timeline with video import or frame sequence, parameter keyframes, Linear / Ease In / Ease Out / Ease In Out curves, looping and WebM export."),
        ],
        "fx_title": "Ten effects, one photo each",
        "fx_lead": (
            f"The library holds {WEB_EFFECTS} effects in {WEB_CATS} categories. Each card below is a real "
            "render with the parameters named on it."
        ),
        "fx_items": [
            ("fx-error-diffusion", "Error diffusion", "Dithering",
             "9 kernels: Floyd–Steinberg, Jarvis, Stucki, Burkes, Sierra, Atkinson, Riemersma"),
            ("fx-ordered-bayer", "Ordered (Bayer 4×4)", "Dithering",
             "Threshold matrices from 2×2 to 16×16"),
            ("fx-halftone-am", "AM halftone", "Halftone",
             "Round, square, diamond, ellipse, line and cross dots; dot gain"),
            ("fx-halftone-cmyk", "CMYK halftone", "Halftone",
             "Four screens at 15/75/0/45°, GCR and ink limit"),
            ("fx-crosshatch", "Crosshatch", "Pattern",
             "Engraving-style hatch with 2–4 density levels"),
            ("fx-chars", "Character print", "Pattern",
             "5×7 glyphs: density follows tone"),
            ("fx-crt", "CRT screen", "Retro",
             "Scanlines, curvature, bloom and vignette"),
            ("fx-vhs", "VHS", "Retro",
             "Jitter, chroma bleed, tracking and dropout"),
            ("fx-pixel-sort", "Pixel sort", "Glitch",
             "Sort by luminance inside a threshold window"),
            ("fx-duotone", "Duotone", "Color",
             "Two-colour map with contrast and gamma"),
            ("fx-sync-tear", "Sync Tear", "Glitch",
             "H/V-sync loss, sinusoidal scanlines, blanking bar & phase"),
            ("fx-rgb-split", "RGB Split", "Glitch",
             "Independent R/G/B offsets, prism scale & rotation phase"),
            ("fx-bit-corrupt", "Bit Corruption", "Glitch",
             "Macroblock XOR, quantize, plane swap & chroma bleed"),
            ("fx-concentric", "Concentric & Wave Halftone", "Halftone",
             "Continuous rings, spirals, wave lines & diamond grids"),
            ("fx-multilayer", "Multilayer Halftone", "Halftone",
             "2–3 independent screen layers with angle, shape & misregistration"),
            ("fx-screen-print", "Screen Print", "Printmaking",
             "Spot-colour mesh separation, squeegee pressure, spread & paper fibres"),
            ("fx-etching", "Etching & Aquatint", "Printmaking",
             "Contour acid bite, crosshatch shadows & aquatint grain"),
            ("fx-linocut", "Linocut & Relief", "Printmaking",
             "Directional gouge marks, edge roughness & 4 carving modes"),
            ("fx-letterpress", "Letterpress", "Printmaking",
             "Plate deboss relief, ink edge squash & press pressure variation"),
            ("fx-pen-ink", "Pen & Ink", "Illustration",
             "Multi-scale contours, internal details & adaptive form shading"),
            ("fx-crosshatching", "Form Crosshatching", "Illustration",
             "Structure-tensor direction field & curved anti-moiré hatching"),
            ("fx-graphite", "Graphite & Pencil", "Illustration",
             "Directional graphite strokes, pressure, smudge & paper tooth"),
            ("fx-charcoal", "Charcoal Drawing", "Illustration",
             "Broad charcoal masses, coarse grain & subtractive highlights"),
            ("fx-lithography", "Lithography", "Illustration",
             "Limestone grain crayon hold & soft tusche wash transitions"),
        ],
        "wf_title": "The actual workflow",
        "wf_lead": "Seven moves from photo to file. Screenshots are from the live app.",
        "wf_steps": [
            ("Import an image", "PNG, JPEG, WebP, BMP or TIFF — the file never leaves your browser."),
            ("Pick an effect", "Search the library, hover for a live preview on your frame."),
            ("Adjust parameters", "Sliders, editable fields, groups with their own reset."),
            ("Limit it with a mask", "Rectangle, ellipse or lasso; soft edge and inversion."),
            ("Stack layers", "Opacity, six blend modes, per-step masks, undo up to 80 steps."),
            ("Apply a preset or Look Lab", f"{WEB_PRESETS} built-in presets, Look Lab 3×3 variations, custom JSON packs."),
            ("Compare and export", "Split slider, difference mode, then PNG/TIFF/SVG/PDF, CMYK plates or WebM."),
        ],
        "wf_shots": [
            ("ui-main", "Library, pipeline and the step inspector"),
            ("ui-mask", "A mask limits the effect to one area"),
            ("ui-presets", f"{WEB_PRESETS} presets rendered on your own frame"),
            ("ui-compare", "Comparison slider and difference mode"),
        ],
        "feat_title": "What is inside",
        "feat_lead": "Counts come from the registries in the source code, not from the brochure.",
        "feat_items": [
            (f"{WEB_EFFECTS} effects", f"{WEB_CATS} categories: dithering, halftone, pattern, print, retro, glitch, colour, distort."),
            (f"{WEB_PRESETS} presets", "From 1-Bit Ink and Newsprint to Portra 400, VHS, Risograph and Thermal Camera."),
            (f"{WEB_PALETTES} palettes + Lab", "Smart Palette Lab: median cut & k-means in CIE Lab, harmonies, GPL/JSON import/export."),
            ("Look Lab (3×3)", "Nine real variations of your frame across 12 recipes, Lock, Remix & Contact Sheet PNG."),
            ("Brush Mask Studio", "Brush, eraser, linear/radial gradients, step & canvas masks, union & 4 view modes."),
            ("Image Transform", "Crop with aspect presets, rotate, flip, 4-method resize and 4-corner perspective."),
            ("Command Palette & Snapshots", "Ctrl+K (122 commands), up to 20 Pipeline Snapshots with diff, 80-step undo/redo."),
            ("Showcase & Projects", "5 portfolio card templates (PNG/JPEG); .dstudio ZIP projects with embedded image."),
            ("Export & Print", "PNG 8/16, TIFF, BMP, JPEG, WebP, SVG, PDF, CMYK/RGB plates, batch ZIP + CSV."),
            ("Timeline & Video", "Keyframes on effect parameters, 4 easing modes, loop, browser WebM export."),
        ],
        "versions_title": "Web and Windows are not the same build",
        "versions_lead": (
            "They share the effect core but are released independently. Pick by what you need."
        ),
        "versions": {
            "web": {
                "title": f"Web {WEB_VER}",
                "tag": "In the browser",
                "cta": "Open the web app",
                "href": APP_URL,
                "points": [
                    "Nothing to install, no sign-up, works on any OS",
                    f"{WEB_EFFECTS} effects, {WEB_PRESETS} presets, {WEB_PALETTES} palettes",
                    "Look Lab, Smart Palette Lab, Brush Mask Studio, Showcase",
                    "Image transforms, Command Palette (Ctrl+K), Pipeline Snapshots",
                    "Timeline keyframe animation & WebM export",
                ],
            },
            "win": {
                "title": f"Windows {WIN_VER}",
                "tag": "Desktop app",
                "cta": "Download the ZIP",
                "href": WIN_ZIP,
                "points": [
                    "Native Qt app, Python not required",
                    f"{WIN_EFFECTS} effects, {WIN_PRESETS} presets, {WIN_PALETTES} palettes",
                    "Faster on very large files (1080p–4K+)",
                    "Copies EXIF metadata with orientation normalised",
                    "Unsigned installer — SmartScreen may warn",
                ],
            },
        },
        "comp_title": f"Web {WEB_VER} vs Windows {WIN_VER}",
        "comp_headers": ("Capability", f"Web {WEB_VER}", f"Windows {WIN_VER}"),
        "comp_rows": [
            ("Effects", f"{WEB_EFFECTS} ({WEB_CATS} categories)", f"{WIN_EFFECTS}"),
            ("Built-in presets", f"{WEB_PRESETS}", f"{WIN_PRESETS}"),
            ("Built-in palettes", f"{WEB_PALETTES} + Smart Palette Lab", f"{WIN_PALETTES} + adaptive/custom"),
            ("Masks", "Rect, ellipse, lasso, union, Brush & Gradients", "Rect, ellipse, lasso, canvas mask"),
            ("Studio workspaces", "Look Lab, Palette Lab, Snapshots, Showcase, Ctrl+K", "Core editor + Effect Explorer"),
            ("Video & animation", "Timeline keyframes + WebM export", "—"),
            ("Export formats", "PNG/TIFF/JPEG/WebP/BMP, SVG, PDF, CMYK plates", "PNG/TIFF/JPEG/WebP/BMP, SVG"),
            ("Installation", "None (runs locally in browser)", "Portable ZIP or installer"),
        ],
        "limits_title": "Honest limitations of 2.6.0",
        "limits_items": [
            "8-bit render engine: 16-bit PNG/TIFF export uses a 16-bit container (v × 257), and importing 16-bit files reduces them to 8-bit.",
            "No ICC profile management: output uses fixed sRGB and resets EXIF orientation to 1.",
            "Timeline 2.6.0 downscales video frames to 360 px on the long side, exports WebM only (up to 15 s) and drops audio.",
            "No luminance or colour-range mask selection yet, and no pipeline effect groups yet (planned for 2.7).",
            "Studio 2.6 module dialogs (Look Lab, Palette Lab, Command Palette, Showcase) are currently in Russian; core UI and this page support EN/RU.",
            "Windows build 1.1.0 is not code-signed, so SmartScreen may show a warning.",
        ],
        "versions_note": (
            "The installer has not been tested on a clean Windows machine yet, and the build "
            "is not code-signed. The portable ZIP is the safer option."
        ),
        "privacy_title": "Your images stay on your computer",
        "privacy_body": (
            "Rendering happens in a Web Worker inside your browser tab. There is no upload "
            "endpoint, no account and no analytics: the page ships only its own scripts and "
            "images from GitHub Pages. Export, batch and project files are written straight to "
            "your disk."
        ),
        "privacy_points": [
            "No server-side processing",
            "No account, no cookies for tracking",
            "Works offline once the page is loaded",
        ],
        "presets_title": f"Six of the {WEB_PRESETS} presets",
        "feedback_title": "Tell us what breaks",
        "feedback_body": (
            "Feedback goes to GitHub Issues and Discussions: bug reports, feature requests, "
            "UX notes and first impressions. No email or name required."
        ),
        "feedback_cta": "Open a feedback form",
        "faq_title": "Questions people actually ask",
        "faq": [
            ("Is Dither Studio free?",
             "The web app is free for personal use under the project’s proprietary licence: you "
             "may use it for your own images and projects, read and study the source and build "
             "it for personal evaluation, but not redistribute it or sell it."),
            ("Does it work in a browser?",
             "Yes. The web build runs in current Chrome, Edge, Firefox and Safari on desktop "
             "and mobile; it needs a browser with Web Workers and canvas 2D."),
            ("Can I use it offline?",
             "Once the page and its scripts are loaded, rendering needs no network. A full "
             "offline install is what the Windows build is for."),
            ("What is the difference between Web and Windows?",
             f"The web build (v{WEB_VER}) has {WEB_EFFECTS} effects, {WEB_PRESETS} presets, "
             f"{WEB_PALETTES} palettes, Look Lab, Smart Palette Lab, Brush Mask Studio, Command Palette, "
             "Snapshots, Showcase and Timeline; the Windows build (v1.1.0) has "
             f"{WIN_EFFECTS} effects and {WIN_PRESETS} presets, runs natively, is faster on very large "
             "files and copies EXIF metadata. Versions are independent."),
            ("Can I export a transparent PNG?",
             "Yes — PNG with alpha in 8-bit. With 16-bit output the alpha channel is dropped, "
             "and the export dialog warns about it."),
            ("Does it support 16-bit images?",
             "16-bit PNG and TIFF can be exported, but the pipeline itself is 8-bit: values are "
             "expanded as v × 257, so no extra precision appears. Importing a 16-bit file also "
             "reduces it to 8 bits. A true 16-bit pipeline is a separate future phase."),
            ("Are my images uploaded to a server?",
             "No. There is no upload endpoint: rendering runs in your browser and the exported "
             "file is written locally."),
            ("Can I use it for pixel art?",
             "Yes. Pixel size, palette effects, ordered dithering, pixelate and the pixel-mode "
             "SVG export are all aimed at that: the engine is 8-bit and palette-driven, which is "
             "what pixel art wants."),
            ("Can I use the results commercially?",
             "Your own images and your own exports are yours to use. The licence restricts the "
             "software, not your output: you may not redistribute the app or sell it, or use the "
             "name for a fork."),
            ("Is there a Linux or macOS version?",
             "No native build: the desktop app is Windows 10/11 only. The web app runs in any "
             "modern browser on Linux and macOS."),
        ],
        "cta_title": "Create something different.",
        "cta_lead": "Open the studio, drop a photo in, pick an effect. It takes ten seconds.",
        "footer_note": "Source-available · your images stay on your machine.",
        "footer_links": [
            (APP_URL, "Web app"),
            (REPO, "GitHub"),
            (RELEASES, "Releases"),
            (ISSUES, "Feedback"),
            (f"{SITE}/", "Project page"),
        ],
    },
    "ru": {
        "lang": "ru",
        "dir": "ru/",
        "other": "en",
        "other_label": "EN",
        "title": "Dither Studio — фото в пиксель-арт, растры и глитч",
        "description": (
            f"Студия дизеринга в браузере (v{WEB_VER}): {WEB_EFFECTS} эффектов в {WEB_CATS} категориях, "
            f"{WEB_PRESETS} пресетов, {WEB_PALETTES} палитр, Look Lab, Smart Palette Lab, Brush Mask Studio, "
            "Timeline и экспорт WebM, PNG/TIFF/SVG/PDF. Есть сборка для Windows."
        ),
        "nav": [
            ("#before-after", "До и после"),
            ("#disciplines", "Направления"),
            ("#effects", "Эффекты"),
            ("#workflow", "Как работает"),
            ("#versions", "Веб и Windows"),
            ("#faq", "Вопросы"),
        ],
        "nav_cta": "Открыть веб-версию",
        "kicker": f"DITHER STUDIO · ВЕБ {WEB_VER} · WINDOWS {WIN_VER}",
        "skip": "Перейти к содержимому",
        "kickers": {
            "ba": "До и после",
            "disc": "Шесть направлений",
            "fx": "Эффекты",
            "wf": "Рабочий процесс",
            "feat": "Возможности",
            "ver": "Веб и Windows",
            "priv": "Приватность",
            "pres": "Пресеты",
            "fb": "Обратная связь",
            "faq": "Вопросы",
        },
        "ba_labels": ("До", "После"),
        "h1": ["Превратите фото", "в пиксель-арт."],
        "lead": (
            "Dither Studio — студия дизеринга, растров, печатной графики, глитча и анимации в браузере. "
            "Собирайте неразрушающий стек эффектов, рисуйте маски кистью, подбирайте варианты в Look Lab "
            "и выгружайте результат в полном разрешении. Всё считается локально на вашем компьютере."
        ),
        "hero_cta": ("Открыть веб-версию", "Скачать для Windows"),
        "hero_note": "Без регистрации. Без установки. Без загрузки на сервер. Работает в современном браузере.",
        "hero_badges": [
            f"{WEB_EFFECTS} эффектов в вебе",
            f"{WEB_PRESETS} пресетов",
            f"{WEB_PALETTES} палитр",
            "Look Lab и маски",
            "Таймлайн и WebM",
        ],
        "hero_caption": "Пресет Amber Terminal · дуотон, упорядоченный дизеринг, скан-линии",
        "ba_title": "Потяните за ручку",
        "ba_lead": (
            "Три настоящих результата из трёх разных семейств алгоритмов. Каждый пиксель здесь "
            "вывело приложение, а не Photoshop."
        ),
        "ba_items": [
            ("portrait", "1-Bit Ink", "Диффузия ошибки Atkinson, 1-битная палитра", "pair-portrait"),
            ("facade", "Amber Terminal", "Дуотон, упорядоченный дизеринг, скан-линии", "pair-facade"),
            ("nebula", "Neon Noir", "Палитра с розовой осью", "pair-nebula"),
        ],
        "ba_hint": "Тяните розовую ручку мышью или стрелками на клавиатуре",
        "disc_title": "Шесть направлений в одном неразрушающем стеке",
        "disc_lead": (
            "Каждый модуль работает на настоящих пиксельных алгоритмах в Web Worker — без декоративных имитаций."
        ),
        "disc_items": [
            ("Дизеринг", "9 ядер диффузии ошибки (Floyd–Steinberg, Jarvis, Stucki, Burkes, Sierra 3/2/Lite, Atkinson, Riemersma), Байер 2×2–16×16, blue-noise, случайный и порог с масштабом пикселя и серпантином."),
            ("Растры (Halftone)", "AM-растр с 6 формами точки, углами, dot gain и сглаживанием; CMYK 15/75/0/45° с GCR и пределом краски; ризограф на 2–4 краски со сдвигом приводки; стохастический FM и радиальный растр."),
            ("Глитч (Glitch)", "Slice, смещение блоков, сортировка пикселей по яркости, сдвиг каналов RGB и R/B, гауссов/равномерный шум, datamosh и реальное повреждение JPEG-потока с безопасным откатом."),
            ("Печать и графика", "Стипплинг-пуантилизм, ксилография, гравюра, штриховка, печать символами 5×7, интерференция муара, фактура бумаги и растекание краски."),
            ("Маски и слои", "Прямоугольник, эллипс, лассо, объединение масок и общая маска холста; Brush Mask Studio с кистью, ластиком, линейным и радиальным градиентами; непрозрачность и 6 режимов смешивания."),
            ("Анимация и видео", "Таймлайн с импортом видео или серией кадров, ключевыми кадрами параметров, кривыми Linear / Ease In / Ease Out / Ease In Out, зацикливанием и экспортом в WebM."),
        ],
        "fx_title": "Десять эффектов, по кадру на каждый",
        "fx_lead": (
            f"В библиотеке {WEB_EFFECTS} эффектов в {WEB_CATS} категориях. Каждая карточка — реальный рендер с "
            "указанными параметрами."
        ),
        "fx_items": [
            ("fx-error-diffusion", "Диффузия ошибки", "Дизеринг",
             "9 ядер: Floyd–Steinberg, Jarvis, Stucki, Burkes, Sierra, Atkinson, Riemersma"),
            ("fx-ordered-bayer", "Упорядоченный (Байер 4×4)", "Дизеринг",
             "Матрицы порогов от 2×2 до 16×16"),
            ("fx-halftone-am", "AM-растр", "Растр",
             "Точки: круг, квадрат, ромб, эллипс, линия, крест; dot gain"),
            ("fx-halftone-cmyk", "CMYK-растр", "Растр",
             "Четыре формы под углами 15/75/0/45°, GCR и предел краски"),
            ("fx-crosshatch", "Штриховка", "Узор",
             "Гравюрная штриховка с 2–4 уровнями плотности"),
            ("fx-chars", "Печать символами", "Узор",
             "Глифы 5×7: плотность следует за тоном"),
            ("fx-crt", "CRT-экран", "Retro",
             "Скан-линии, изгиб, свечение и виньетка"),
            ("fx-vhs", "VHS", "Retro",
             "Дрожание, смазывание цвета, сбой трекинга и выпадения"),
            ("fx-pixel-sort", "Pixel sort", "Glitch",
             "Сортировка по яркости внутри порогового окна"),
            ("fx-duotone", "Дуотон", "Цвет",
             "Двухцветная карта с контрастом и гаммой"),
            ("fx-sync-tear", "Срыв синхронизации", "Glitch",
             "Потеря H/V-синхронизации, полосы разрыва, сдвиг кадра и фаза"),
            ("fx-rgb-split", "Расслоение RGB", "Glitch",
             "Независимый сдвиг R/G/B, призматический масштаб и фаза"),
            ("fx-bit-corrupt", "Битовая коррупция", "Glitch",
             "Макроблочный XOR, квантование, перестановка плоскостей и chroma bleed"),
            ("fx-concentric", "Волновой и кольцевой растр", "Растр",
             "Непрерывные кольца, спираль, волновые линии и ромбовая сетка"),
            ("fx-multilayer", "Многослойный растр", "Растр",
             "2–3 независимых слоя с углами, формами точек и сдвигом приводки"),
            ("fx-screen-print", "Шелкография", "Печать",
             "Трафаретная сетка, 2 spot-краски, ход ракеля, растекание и бумага"),
            ("fx-etching", "Офорт и акватинта", "Печать",
             "Контурное травление, перекрёстные штрихи и зерно акватинты"),
            ("fx-linocut", "Линогравюра и рельеф", "Печать",
             "Направленные следы резца, рваная кромка и 4 режима резьбы"),
            ("fx-letterpress", "Высокая печать (Letterpress)", "Печать",
             "Тиснение клише в бумагу, ореол краски по краям и давление пресса"),
            ("fx-pen-ink", "Перо и тушь", "Иллюстрация",
             "Многослойные контуры, тонкие детали и штриховка по форме"),
            ("fx-crosshatching", "Штриховка по форме", "Иллюстрация",
             "Тензор структуры объекта и изогнутые штрихи без муара"),
            ("fx-graphite", "Графитный карандаш", "Иллюстрация",
             "Направленные штрихи, нажим, растушёвка и фактура бумаги"),
            ("fx-charcoal", "Уголь", "Иллюстрация",
             "Широкие тональные массы, крупное зерно и вычитание бликов"),
            ("fx-lithography", "Литография", "Иллюстрация",
             "Известняковое зерно камня, жирный мелок и размывка тушью"),
        ],
        "wf_title": "Как это работает на самом деле",
        "wf_lead": "Семь шагов от фотографии до файла. Скриншоты — из живого приложения.",
        "wf_steps": [
            ("Импорт изображения", "PNG, JPEG, WebP, BMP или TIFF — файл не покидает браузер."),
            ("Выбор эффекта", "Поиск по библиотеке и живое превью прямо на вашем кадре."),
            ("Настройка параметров", "Ползунки, редактируемые поля, сброс на группу."),
            ("Маска", "Прямоугольник, эллипс или лассо; мягкий край и инверсия."),
            ("Слои", "Непрозрачность, шесть режимов смешивания, маска шага, отмена действий до 80 шагов."),
            ("Пресет или Look Lab", f"{WEB_PRESETS} встроенных пресетов, Look Lab на 9 вариантов и паки в JSON."),
            ("Сравнение и экспорт", "Ползунок «до/после», режим разницы, затем PNG/TIFF/SVG/PDF, CMYK или WebM."),
        ],
        "wf_shots": [
            ("ui-main", "Библиотека, конвейер и инспектор шага"),
            ("ui-mask", "Маска ограничивает эффект одной областью"),
            ("ui-presets", f"{WEB_PRESETS} пресетов считаются на вашем кадре"),
            ("ui-compare", "Ползунок сравнения и режим разницы"),
        ],
        "feat_title": "Что внутри",
        "feat_lead": "Числа взяты из реестров в коде, а не из рекламного текста.",
        "feat_items": [
            (f"{WEB_EFFECTS} эффектов", f"{WEB_CATS} категорий: дизеринг, растр, узор, печать, retro, глитч, цвет, искажение."),
            (f"{WEB_PRESETS} пресетов", "От 1-Bit Ink и Newsprint до Portra 400, VHS, Risograph и Thermal Camera."),
            (f"{WEB_PALETTES} палитр + Lab", "Smart Palette Lab: median cut и k-means в CIE Lab, гармонии, импорт и экспорт GPL/JSON."),
            ("Look Lab (3×3)", "Девять реальных вариантов вашего кадра по 12 рецептам, Lock, Remix и Contact Sheet PNG."),
            ("Brush Mask Studio", "Кисть, ластик, линейный и радиальный градиенты, маски шага и холста, объединение, 4 режима показа."),
            ("Инструменты кадра", "Кадрирование с пресетами пропорций, поворот, отражение, 4 метода масштаба, перспектива по 4 углам."),
            ("Command Palette и снимки", "Ctrl+K (122 команды), до 20 снимков Pipeline со сравнением, отмена до 80 шагов."),
            ("Showcase и проекты", "5 шаблонов карточек для портфолио (PNG/JPEG); проекты .dstudio со встроенным изображением."),
            ("Экспорт и печать", "PNG 8/16, TIFF, BMP, JPEG, WebP, SVG, PDF, формы CMYK/RGB, пакетный ZIP + CSV."),
            ("Таймлайн и видео", "Ключевые кадры параметров, 4 вида плавности, зацикливание, экспорт WebM в браузере."),
        ],
        "versions_title": "Веб-версия и Windows — разные сборки",
        "versions_lead": "Общее ядро эффектов, но релизы независимы. Выбирайте по задаче.",
        "versions": {
            "web": {
                "title": f"Веб {WEB_VER}",
                "tag": "В браузере",
                "cta": "Открыть веб-версию",
                "href": APP_URL,
                "points": [
                    "Ничего не устанавливать, без регистрации, работает на любой ОС",
                    f"{WEB_EFFECTS} эффектов, {WEB_PRESETS} пресетов, {WEB_PALETTES} палитр",
                    "Look Lab, Smart Palette Lab, Brush Mask Studio, Showcase",
                    "Инструменты кадра, Command Palette (Ctrl+K), снимки Pipeline",
                    "Анимация параметров на таймлайне и экспорт WebM",
                ],
            },
            "win": {
                "title": f"Windows {WIN_VER}",
                "tag": "Приложение",
                "cta": "Скачать ZIP",
                "href": WIN_ZIP,
                "points": [
                    "Нативное приложение на Qt, Python не нужен",
                    f"{WIN_EFFECTS} эффекта, {WIN_PRESETS} пресетов, {WIN_PALETTES} палитр",
                    "Быстрее на очень больших файлах (1080p–4K+)",
                    "Копирует EXIF с нормализацией ориентации",
                    "Установщик без подписи — SmartScreen может предупредить",
                ],
            },
        },
        "comp_title": f"Сравнение: Веб {WEB_VER} и Windows {WIN_VER}",
        "comp_headers": ("Возможность", f"Веб {WEB_VER}", f"Windows {WIN_VER}"),
        "comp_rows": [
            ("Эффекты", f"{WEB_EFFECTS} ({WEB_CATS} категорий)", f"{WIN_EFFECTS}"),
            ("Встроенные пресеты", f"{WEB_PRESETS}", f"{WIN_PRESETS}"),
            ("Встроенные палитры", f"{WEB_PALETTES} + Smart Palette Lab", f"{WIN_PALETTES} + адаптивная/своя"),
            ("Маски", "Рамка, эллипс, лассо, союз, кисть и градиенты", "Рамка, эллипс, лассо, маска холста"),
            ("Рабочие модули", "Look Lab, Palette Lab, снимки, Showcase, Ctrl+K", "Базовый редактор + Effect Explorer"),
            ("Видео и анимация", "Таймлайн с ключевыми кадрами и WebM", "—"),
            ("Форматы экспорта", "PNG/TIFF/JPEG/WebP/BMP, SVG, PDF, формы CMYK", "PNG/TIFF/JPEG/WebP/BMP, SVG"),
            ("Установка", "Не нужна (локально в браузере)", "Портативный ZIP или установщик"),
        ],
        "limits_title": "Честные ограничения версии 2.6.0",
        "limits_items": [
            "Движок 8-битный: экспорт в 16-bit PNG/TIFF использует 16-битный контейнер (v × 257), а импорт 16-битных файлов понижается до 8 бит.",
            "Нет управления ICC-профилями: используется фиксированный sRGB, а при экспорте EXIF-ориентация сбрасывается в 1.",
            "В таймлайне 2.6.0 видеокадры уменьшаются до 360 px по большей стороне, выгружается только WebM (до 15 с) и без аудиодорожки.",
            "Пока нет выделения маски по яркости и диапазону цвета, а также групп эффектов в Pipeline (запланировано для 2.7).",
            "Диалоги новых студийных модулей 2.6 (Look Lab, Palette Lab, Command Palette, Showcase) пока только на русском; основной интерфейс и лендинг переведены на EN/RU.",
            "Сборка Windows 1.1.0 не имеет цифровой подписи кода — SmartScreen может показывать предупреждение.",
        ],
        "versions_note": (
            "Установщик ещё не проверялся на чистой Windows, подписи кода нет. Портативный ZIP "
            "надёжнее."
        ),
        "privacy_title": "Изображения остаются на вашем компьютере",
        "privacy_body": (
            "Рендер идёт в Web Worker внутри вкладки браузера. Нет ни точки загрузки, ни аккаунта, "
            "ни аналитики: страница отдаёт только собственные скрипты и картинки с GitHub Pages. "
            "Экспорт, пакет и проекты пишутся сразу на диск."
        ),
        "privacy_points": [
            "Никакой обработки на сервере",
            "Нет аккаунта и трекинговых cookie",
            "Работает офлайн после загрузки страницы",
        ],
        "presets_title": f"Шесть из {WEB_PRESETS} пресетов",
        "feedback_title": "Расскажите, что ломается",
        "feedback_body": (
            "Обратная связь — через GitHub Issues и Discussions: ошибки, идеи, замечания по "
            "интерфейсу и первые впечатления. Почта и имя не нужны."
        ),
        "feedback_cta": "Открыть форму обратной связи",
        "faq_title": "Вопросы, которые задают чаще всего",
        "faq": [
            ("Dither Studio бесплатна?",
             "Веб-версия бесплатна для личного использования по проприетарной лицензии проекта: "
             "можно работать со своими изображениями и проектами, читать и изучать исходники, "
             "собирать для личной оценки. Распространять и продавать приложение нельзя."),
            ("Работает ли в браузере?",
             "Да. Веб-сборка работает в актуальных Chrome, Edge, Firefox и Safari на компьютере и "
             "телефоне; нужен браузер с Web Workers и canvas 2D."),
            ("Можно ли работать офлайн?",
             "После загрузки страницы и скриптов рендер не требует сети. Полностью офлайн — это "
             "Windows-сборка."),
            ("Чем отличается веб-версия от Windows?",
             f"В вебе (v{WEB_VER}) {WEB_EFFECTS} эффектов, {WEB_PRESETS} пресетов, {WEB_PALETTES} палитр, "
             "Look Lab, Smart Palette Lab, Brush Mask Studio, Command Palette, снимки Pipeline, Showcase и "
             f"таймлайн; в Windows (v{WIN_VER}) — {WIN_EFFECTS} эффекта и {WIN_PRESETS} пресетов, нативное "
             "приложение, быстрее на очень больших файлах, копирует EXIF. Версии независимы."),
            ("Можно экспортировать PNG с прозрачностью?",
             "Да, 8-битный PNG с альфой. В 16-битном выводе альфа теряется — диалог экспорта об "
             "этом предупреждает."),
            ("Поддерживаются 16-битные изображения?",
             "16-битные PNG и TIFF можно выгрузить, но движок 8-битный: значения расширяются как "
             "v × 257, дополнительной точности не появляется. Импорт 16-битного файла тоже "
             "приводится к 8 битам. Полноценный 16-битный конвейер вынесен в отдельную будущую фазу."),
            ("Изображения загружаются на сервер?",
             "Нет. Точки загрузки не существует: рендер идёт в браузере, файл пишется локально."),
            ("Подходит для пиксель-арта?",
             "Да. Масштаб пикселя, палитровые эффекты, упорядоченный дизеринг, пикселизация и "
             "пиксельный режим SVG-экспорта рассчитаны именно на это: движок 8-битный и "
             "палитровый, как того требует пиксель-арт."),
            ("Можно использовать результаты в коммерческой работе?",
             "Ваши изображения и ваши выгрузки — ваши. Лицензия ограничивает программу, а не "
             "результат: нельзя распространять и продавать само приложение и использовать его имя "
             "для форка."),
            ("Есть версия для Linux или macOS?",
             "Нативной сборки нет: настольное приложение только для Windows 10/11. Веб-версия "
             "работает в любом современном браузере на Linux и macOS."),
        ],
        "cta_title": "Создайте что-то другое.",
        "cta_lead": "Откройте студию, бросьте фотографию, выберите эффект. Десять секунд.",
        "footer_note": "Исходники открыты для чтения, © 2026 Дмитрий Папилин. Изображения остаются у вас.",
        "footer_links": [
            (APP_URL, "Веб-версия"),
            (REPO, "GitHub"),
            (RELEASES, "Релизы"),
            (ISSUES, "Обратная связь"),
            (f"{SITE}/", "Страница проекта"),
        ],
    },
}

# Alt texts and schema strings that must follow the page language.
ALT = {
    "en": {
        "before": "{label}: original photo",
        "after": "{label}: rendered in Dither Studio",
        "fx": "{title}: real render in Dither Studio",
        "preset": "Preset {name}",
        "compare": "{label} — before and after",
        "slider": "{label}: drag to compare before and after",
        "examples": "Examples",
        "sections": "Sections",
        "links": "Links",
        "final_art": "Neon Noir preset rendered in Dither Studio",
        "schema_page": "Dither Studio — launch page",
        "schema_features_web": json.dumps([
            f"{WEB_EFFECTS} effects", f"{WEB_PRESETS} presets", f"{WEB_PALETTES} palettes",
            "Look Lab", "Smart Palette Lab", "Brush Mask Studio",
            "Timeline & WebM", "PNG/TIFF/SVG/PDF export",
        ]),
        "schema_features_win": json.dumps([
            f"{WIN_EFFECTS} effects", f"{WIN_PRESETS} presets", "Offline processing", "EXIF metadata", "SVG export",
        ]),
        "schema_web": (f"Browser studio for dithering, halftone, printmaking, glitch and animation "
                       f"with {WEB_EFFECTS} effects, {WEB_PRESETS} presets, {WEB_PALETTES} palettes, "
                       "Look Lab, Brush Mask Studio and local Web Worker rendering."),
        "schema_win": (f"Native Windows build of Dither Studio with {WIN_EFFECTS} effects and {WIN_PRESETS} presets, "
                       "EXIF-aware export and offline processing."),
    },
    "ru": {
        "before": "{label}: исходное фото",
        "after": "{label}: результат в Dither Studio",
        "fx": "{title}: реальный рендер в Dither Studio",
        "preset": "Пресет {name}",
        "compare": "{label} — до и после",
        "slider": "{label}: тяните, чтобы сравнить до и после",
        "examples": "Примеры",
        "sections": "Разделы",
        "links": "Ссылки",
        "final_art": "Пресет Neon Noir, рендер в Dither Studio",
        "schema_page": "Dither Studio — страница запуска",
        "schema_features_web": json.dumps([
            f"{WEB_EFFECTS} эффектов", f"{WEB_PRESETS} пресетов", f"{WEB_PALETTES} палитр",
            "Look Lab", "Smart Palette Lab", "Brush Mask Studio",
            "Таймлайн и WebM", "Экспорт PNG/TIFF/SVG/PDF",
        ], ensure_ascii=False),
        "schema_features_win": json.dumps([
            f"{WIN_EFFECTS} эффекта", f"{WIN_PRESETS} пресетов", "Офлайн-обработка", "Метаданные EXIF", "Экспорт SVG",
        ], ensure_ascii=False),
        "schema_web": (f"Студия дизеринга, растра, печатной графики, глитча и анимации в браузере: "
                       f"{WEB_EFFECTS} эффектов, {WEB_PRESETS} пресетов, {WEB_PALETTES} палитр, "
                       "Look Lab, Brush Mask Studio и локальный рендер."),
        "schema_win": (f"Нативная сборка Dither Studio для Windows: {WIN_EFFECTS} эффекта, {WIN_PRESETS} пресетов, "
                       "экспорт с EXIF и офлайн-обработка."),
    },
}


def alt_text(c: dict, key: str, **kwargs) -> str:
    return ALT[c["lang"]][key].format(**kwargs)


def img_tag(name: str, sizes: dict[str, tuple[int, int]], alt: str, css: str = "",
            eager: bool = False) -> str:
    width, height = sizes[name]
    loading = "eager" if eager else "lazy"
    cls = f' class="{css}"' if css else ""
    return (f'<img src="img/{name}" width="{width}" height="{height}" alt="{escape(alt, quote=True)}"'
            f' loading="{loading}" decoding="async"{cls}>')


def nav_html(c: dict, prefix: str, lang_path: str) -> str:
    links = "".join(
        f'<a href="{prefix}{href}">{escape(label)}</a>' for href, label in c["nav"]
    )
    other_lang = "ru/" if c["lang"] == "en" else "../"
    return f"""
  <header class="topbar">
    <a class="brand" href="{prefix}" aria-label="Dither Studio">
      {LOGO_SVG}<span class="brand-name">Dither<br>Studio</span>
    </a>
    <nav class="nav" aria-label="{escape(alt_text(c, 'sections'))}">{links}</nav>
    <div class="topbar-actions">
      <a class="lang" href="{other_lang}" hreflang="{c["other"]}" lang="{c["other"]}">{c["other_label"]}</a>
      <a class="btn btn-accent btn-sm" href="{APP_URL}">{escape(c["nav_cta"])}</a>
    </div>
  </header>
"""


def before_after(c: dict, sizes: dict) -> str:
    tabs = "".join(
        f'<button class="ba-tab{" is-active" if index == 0 else ""}" type="button" '
        f'data-pair="{name}" aria-pressed="{"true" if index == 0 else "false"}">'
        f'{escape(label)}</button>'
        for index, (name, label, _note, _prefix) in enumerate(c["ba_items"])
    )
    label_before, label_after = c["ba_labels"]
    panes = ""
    for index, (name, label, note, prefix) in enumerate(c["ba_items"]):
        before = img_tag(f"{prefix}-before.webp", sizes, alt_text(c, "before", label=label))
        after = img_tag(f"{prefix}-after.webp", sizes, alt_text(c, "after", label=label))
        panes += f"""
      <div class="ba-pane{" is-active" if index == 0 else ""}" data-pane="{name}" role="group"
           aria-label="{escape(alt_text(c, 'compare', label=label))}">
        <div class="ba-frame" data-slider tabindex="0" role="slider"
             aria-valuemin="0" aria-valuemax="100" aria-valuenow="52"
             aria-label="{escape(alt_text(c, 'slider', label=label))}">
          <div class="ba-before">{before}</div>
          <div class="ba-after">{after}</div>
          <div class="ba-handle" data-handle aria-hidden="true"><span></span></div>
          <span class="ba-label ba-label-before">{escape(label_before)}</span>
          <span class="ba-label ba-label-after">{escape(label_after)}</span>
        </div>
        <p class="ba-caption"><b>{escape(label)}</b><span>{escape(note)}</span></p>
      </div>"""
    return f"""
  <section class="section section-alt" id="before-after">
    <div class="wrap">
      <div class="section-head">
        <p class="kicker">01 · {escape(c["kickers"]["ba"])}</p>
        <h2>{escape(c["ba_title"])}</h2>
        <p class="lead">{escape(c["ba_lead"])}</p>
      </div>
      <div class="ba-tabs" role="tablist" aria-label="{escape(alt_text(c, 'examples'))}">{tabs}</div>
      <div class="ba-stage">{panes}</div>
      <p class="hint">{escape(c["ba_hint"])}</p>
    </div>
  </section>
"""


def disciplines_section(c: dict) -> str:
    cards = "".join(
        f'<article class="disc-card"><h3>{escape(title)}</h3><p>{escape(text)}</p></article>'
        for title, text in c["disc_items"]
    )
    return f"""
  <section class="section" id="disciplines">
    <div class="wrap">
      <div class="section-head">
        <p class="kicker">02 · {escape(c["kickers"]["disc"])}</p>
        <h2>{escape(c["disc_title"])}</h2>
        <p class="lead">{escape(c["disc_lead"])}</p>
      </div>
      <div class="disc-grid">{cards}</div>
    </div>
  </section>
"""


def effects_section(c: dict, sizes: dict) -> str:
    cards = ""
    for name, title, category, note in c["fx_items"]:
        cards += f"""
      <article class="fx-card">
        <div class="fx-media">{img_tag(name + ".webp", sizes, alt_text(c, "fx", title=title))}</div>
        <div class="fx-body">
          <span class="tag">{escape(category)}</span>
          <h3>{escape(title)}</h3>
          <p>{escape(note)}</p>
        </div>
      </article>"""
    return f"""
  <section class="section" id="effects">
    <div class="wrap">
      <div class="section-head">
        <p class="kicker">02 · {escape(c["kickers"]["fx"])}</p>
        <h2>{escape(c["fx_title"])}</h2>
        <p class="lead">{escape(c["fx_lead"])}</p>
      </div>
      <div class="fx-grid">{cards}</div>
    </div>
  </section>
"""


def workflow_section(c: dict, sizes: dict) -> str:
    steps = "".join(
        f'<li><h3>{escape(title)}</h3><p>{escape(text)}</p></li>'
        for title, text in c["wf_steps"]
    )
    shots = ""
    shot_priority = [True, True, False, False]
    for index, (name, caption) in enumerate(c["wf_shots"]):
        shots += f"""
        <figure class="wf-shot{" wf-shot-wide" if index == 0 else ""}">
          {img_tag(name + ".webp", sizes, caption, eager=shot_priority[index])}
          <figcaption>{escape(caption)}</figcaption>
        </figure>"""
    return f"""
  <section class="section section-alt" id="workflow">
    <div class="wrap">
      <div class="section-head">
        <p class="kicker">03 · {escape(c["kickers"]["wf"])}</p>
        <h2>{escape(c["wf_title"])}</h2>
        <p class="lead">{escape(c["wf_lead"])}</p>
      </div>
      <div class="wf">
        <ol class="wf-steps">{steps}</ol>
        <div class="wf-shots">{shots}</div>
      </div>
    </div>
  </section>
"""


def features_section(c: dict) -> str:
    items = "".join(
        f'<li><h3>{escape(title)}</h3><p>{escape(text)}</p></li>' for title, text in c["feat_items"]
    )
    return f"""
  <section class="section" id="features">
    <div class="wrap">
      <div class="section-head">
        <p class="kicker">04 · {escape(c["kickers"]["feat"])}</p>
        <h2>{escape(c["feat_title"])}</h2>
        <p class="lead">{escape(c["feat_lead"])}</p>
      </div>
      <ul class="feat-grid">{items}</ul>
    </div>
  </section>
"""


def versions_section(c: dict, sizes: dict) -> str:
    web = c["versions"]["web"]
    win = c["versions"]["win"]

    def panel(data: dict, shot: str) -> str:
        points = "".join(f"<li>{escape(point)}</li>" for point in data["points"])
        return f"""
        <article class="ver-card">
          {img_tag(shot, sizes, data["title"])}
          <div class="ver-body">
            <p class="tag">{escape(data["tag"])}</p>
            <h3>{escape(data["title"])}</h3>
            <ul>{points}</ul>
            <a class="btn btn-ghost" href="{data["href"]}">{escape(data["cta"])} →</a>
          </div>
        </article>"""

    comp_head = "".join(f"<th>{escape(h)}</th>" for h in c["comp_headers"])
    comp_rows = "".join(
        f"<tr><th>{escape(k)}</th><td>{escape(w)}</td><td>{escape(win_val)}</td></tr>"
        for k, w, win_val in c["comp_rows"]
    )
    limits_items = "".join(f"<li>{escape(item)}</li>" for item in c["limits_items"])
    return f"""
  <section class="section section-alt" id="versions">
    <div class="wrap">
      <div class="section-head">
        <p class="kicker">05 · {escape(c["kickers"]["ver"])}</p>
        <h2>{escape(c["versions_title"])}</h2>
        <p class="lead">{escape(c["versions_lead"])}</p>
      </div>
      <div class="ver-grid">
        {panel(web, "ui-main.webp")}
        {panel(win, "ui-desktop.webp")}
      </div>
      <div class="comp-wrap">
        <h3>{escape(c["comp_title"])}</h3>
        <div class="comp-scroll">
          <table class="comp-table">
            <thead><tr>{comp_head}</tr></thead>
            <tbody>{comp_rows}</tbody>
          </table>
        </div>
      </div>
      <div class="limits-box">
        <h3>{escape(c["limits_title"])}</h3>
        <ul class="limits-list">{limits_items}</ul>
      </div>
      <p class="note">{escape(c["versions_note"])}</p>
    </div>
  </section>
"""


def privacy_section(c: dict) -> str:
    points = "".join(f"<li>{escape(point)}</li>" for point in c["privacy_points"])
    return f"""
  <section class="section" id="privacy">
    <div class="wrap privacy">
      <div>
        <p class="kicker">06 · {escape(c["kickers"]["priv"])}</p>
        <h2>{escape(c["privacy_title"])}</h2>
        <p class="lead">{escape(c["privacy_body"])}</p>
      </div>
      <ul class="privacy-list">{points}</ul>
    </div>
  </section>
"""


def presets_section(c: dict, sizes: dict) -> str:
    names = ["1-Bit Ink", "Newsprint 45°", "Amber Terminal", "Riso Two Ink", "Blueprint", "Neon Noir"]
    files = ["preset-onebit.webp", "preset-newsprint.webp", "preset-amber.webp",
             "preset-riso.webp", "preset-blueprint.webp", "preset-neon.webp"]
    cells = "".join(
        f'<figure>{img_tag(file, sizes, alt_text(c, "preset", name=name))}<figcaption>{escape(name)}</figcaption></figure>'
        for name, file in zip(names, files)
    )
    return f"""
  <section class="section" id="presets">
    <div class="wrap">
      <div class="section-head">
        <p class="kicker">07 · {escape(c["kickers"]["pres"])}</p>
        <h2>{escape(c["presets_title"])}</h2>
      </div>
      <div class="preset-row">{cells}</div>
    </div>
  </section>
"""


def feedback_section(c: dict) -> str:
    return f"""
  <section class="section section-rose" id="feedback">
    <div class="wrap feedback">
      <div>
        <p class="kicker kicker-dark">08 · {escape(c["kickers"]["fb"])}</p>
        <h2>{escape(c["feedback_title"])}</h2>
        <p class="lead lead-dark">{escape(c["feedback_body"])}</p>
      </div>
      <a class="btn btn-dark" href="{ISSUES}">{escape(c["feedback_cta"])} →</a>
    </div>
  </section>
"""


def faq_section(c: dict) -> str:
    items = "".join(
        f'<details><summary>{escape(question)}</summary><p>{escape(answer)}</p></details>'
        for question, answer in c["faq"]
    )
    return f"""
  <section class="section" id="faq">
    <div class="wrap wrap-narrow">
      <div class="section-head">
        <p class="kicker">09 · {escape(c["kickers"]["faq"])}</p>
        <h2>{escape(c["faq_title"])}</h2>
      </div>
      <div class="faq">{items}</div>
    </div>
  </section>
"""


def final_cta(c: dict, sizes: dict) -> str:
    return f"""
  <section class="section final" id="start">
    <div class="wrap final-inner">
      {img_tag("final-art.webp", sizes, alt_text(c, "final_art"), css="final-art")}
      <div class="final-copy">
        <h2>{escape(c["cta_title"])}</h2>
        <p class="lead">{escape(c["cta_lead"])}</p>
        <div class="cta-row">
          <a class="btn btn-accent" href="{APP_URL}">{escape(c["hero_cta"][0])}</a>
          <a class="btn btn-ghost" href="{WIN_ZIP}">{escape(c["hero_cta"][1])}</a>
        </div>
        <p class="note">Web {WEB_VER} · Windows {WIN_VER} · <a href="{REPO}">GitHub</a></p>
      </div>
    </div>
  </section>
"""


def footer(c: dict) -> str:
    links = " · ".join(f'<a href="{href}">{escape(label)}</a>' for href, label in c["footer_links"])
    return f"""
  <footer class="footer">
    <div class="wrap footer-inner">
      <span>© 2026 Dmitry Papilin · Dither Studio</span>
      <nav aria-label="{escape(alt_text(c, 'links'))}">{links}</nav>
      <span>{escape(c["footer_note"])}</span>
    </div>
  </footer>
"""


SCHEMA_JS = """
{
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "SoftwareApplication",
      "name": "Dither Studio Web",
      "applicationCategory": "DesignApplication",
      "operatingSystem": "Any (web browser)",
      "softwareVersion": "%(web_ver)s",
      "url": "%(app)s",
      "description": "%(web_desc)s",
      "featureList": %(web_features)s,
      "offers": {"@type": "Offer", "price": "0", "priceCurrency": "USD"},
      "license": "%(repo)s/blob/main/LICENSE.txt",
      "isAccessibleForFree": true,
      "sameAs": ["%(repo)s"]
    },
    {
      "@type": "SoftwareApplication",
      "name": "Dither Studio for Windows",
      "applicationCategory": "DesignApplication",
      "operatingSystem": "Windows 10, Windows 11",
      "softwareVersion": "1.1.0",
      "url": "%(win)s",
      "downloadUrl": "%(zip)s",
      "description": "%(win_desc)s",
      "featureList": %(win_features)s,
      "offers": {"@type": "Offer", "price": "0", "priceCurrency": "USD"},
      "license": "%(repo)s/blob/main/LICENSE.txt",
      "isAccessibleForFree": true
    },
    {
      "@type": "WebPage",
      "name": "%(page_name)s",
      "url": "%(canonical)s",
      "inLanguage": "%(lang)s",
      "about": {"@type": "SoftwareApplication", "name": "Dither Studio"}
    }
  ]
}
""" % {"app": APP_URL, "repo": REPO, "win": RELEASES + "/tag/v1.1.0", "zip": WIN_ZIP,
       "canonical": "%(canonical)s", "lang": "%(lang)s", "web_ver": "%(web_ver)s",
       "web_desc": "%(web_desc)s", "win_desc": "%(win_desc)s", "page_name": "%(page_name)s",
       "web_features": "%(web_features)s", "win_features": "%(win_features)s"}


def page(c: dict, sizes: dict) -> str:
    lang = c["lang"]
    canonical = f"{SITE}/launch/" if lang == "en" else f"{SITE}/launch/ru/"
    og_image = f"{SITE}/launch/img/og.png"
    nav = nav_html(c, "", c["dir"])
    schema = (SCHEMA_JS.replace("%(canonical)s", canonical).replace("%(lang)s", lang)
              .replace("%(web_ver)s", WEB_VER)
              .replace("%(web_desc)s", alt_text(c, "schema_web"))
              .replace("%(win_desc)s", alt_text(c, "schema_win"))
              .replace("%(page_name)s", alt_text(c, "schema_page"))
              .replace("%(web_features)s", alt_text(c, "schema_features_web"))
              .replace("%(win_features)s", alt_text(c, "schema_features_win")))
    hero_art = img_tag("hero-art.webp", sizes, c["hero_caption"], css="hero-art", eager=True)
    badges = "".join(f"<li>{escape(badge)}</li>" for badge in c["hero_badges"])

    return f"""<!doctype html>
<html lang="{lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{escape(c["title"])}</title>
<meta name="description" content="{escape(c["description"], quote=True)}">
<link rel="canonical" href="{canonical}">
<link rel="alternate" hreflang="en" href="{SITE}/launch/">
<link rel="alternate" hreflang="ru" href="{SITE}/launch/ru/">
<link rel="alternate" hreflang="x-default" href="{SITE}/launch/">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Dither Studio">
<meta property="og:title" content="{escape(c["title"], quote=True)}">
<meta property="og:description" content="{escape(c["description"], quote=True)}">
<meta property="og:url" content="{canonical}">
<meta property="og:image" content="{og_image}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:locale" content="{'en_US' if lang == 'en' else 'ru_RU'}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="{escape(c["title"], quote=True)}">
<meta name="twitter:description" content="{escape(c["description"], quote=True)}">
<meta name="twitter:image" content="{og_image}">
<meta name="theme-color" content="#1F1519">
<link rel="icon" href="data:image/svg+xml,%3Csvg%20xmlns%3D%27http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%27%20viewBox%3D%270%200%2064%2064%27%3E%3Crect%20width%3D%2764%27%20height%3D%2764%27%20rx%3D%2714%27%20fill%3D%27%23FFF6F8%27%2F%3E%3Cpath%20d%3D%27M12%207h20v10h10V7h20v30h-10v10h-10v10H22V47H12V37H2V17h10z%27%20fill%3D%27%23D94A7C%27%2F%3E%3C%2Fsvg%3E">
<link rel="apple-touch-icon" href="img/icon-180.png">
<link rel="preload" href="img/hero-art.webp" as="image" type="image/webp">
<link rel="stylesheet" href="styles.css">
<script type="application/ld+json">{schema}</script>
</head>
<body>
<a class="skip" href="#main">{escape(c["skip"])}</a>
{nav}
<main id="main">
  <section class="hero">
    <div class="wrap hero-grid">
      <div class="hero-copy">
        <p class="kicker">{escape(c["kicker"])}</p>
        <h1>{escape(c["h1"][0])} <br><span class="accent">{escape(c["h1"][1])}</span></h1>
        <p class="lead">{escape(c["lead"])}</p>
        <div class="cta-row">
          <a class="btn btn-accent" href="{APP_URL}">{escape(c["hero_cta"][0])}</a>
          <a class="btn btn-ghost" href="{WIN_ZIP}">{escape(c["hero_cta"][1])}</a>
        </div>
        <p class="note">{escape(c["hero_note"])}</p>
        <ul class="badge-row">{badges}</ul>
      </div>
      <figure class="hero-figure">
        {hero_art}
        <figcaption>{escape(c["hero_caption"])}</figcaption>
      </figure>
    </div>
  </section>
{before_after(c, sizes)}
{disciplines_section(c)}
{effects_section(c, sizes)}
{workflow_section(c, sizes)}
{features_section(c)}
{versions_section(c, sizes)}
{privacy_section(c)}
{presets_section(c, sizes)}
{feedback_section(c)}
{faq_section(c)}
{final_cta(c, sizes)}
</main>
{footer(c)}
<script src="app.js" defer></script>
</body>
</html>
"""


STYLES = r"""
:root{
  --ink:#1F1519; --ink-2:#2A1C22; --ink-3:#3A2A31;
  --paper:#FCFAFB; --paper-2:#F4EFF1; --line:#4A333B;
  --rose:#A62B58; --rose-bright:#E67AA0; --rose-soft:#F7DCE6;
  --cream:#F7DCE6; --muted:#B79FA8;
  --font:"Segoe UI",system-ui,-apple-system,"Helvetica Neue",Arial,sans-serif;
  --mono:"Cascadia Mono",Consolas,"Lucida Console",monospace;
  --r-sm:10px; --r-md:16px; --r-lg:24px;
  --wrap:1200px;
}
*{box-sizing:border-box}
html{scroll-behavior:smooth}
body{margin:0;background:var(--ink);color:var(--cream);font-family:var(--font);
  font-size:17px;line-height:1.6;-webkit-font-smoothing:antialiased}
img{max-width:100%;height:auto;display:block}
a{color:var(--rose-bright);text-decoration:none}
a:hover{text-decoration:underline}
h1,h2,h3{line-height:1.12;margin:0 0 .5em;letter-spacing:-.02em}
h1{font-size:clamp(2.4rem,5.6vw,4.2rem);font-weight:800;text-wrap:balance}
/* Cyrillic is wider: keep the Russian headline on two lines instead of three */
html[lang="ru"] .hero h1{font-size:clamp(2.1rem,4.9vw,3.7rem)}
h2{font-size:clamp(1.8rem,3.4vw,2.9rem);font-weight:800}
h3{font-size:1.12rem;font-weight:700;margin-bottom:.35em}
p{margin:0 0 1em}
.section{scroll-margin-top:84px}
#main{scroll-margin-top:0}
.wrap{width:min(100% - 40px,var(--wrap));margin-inline:auto}
.wrap-narrow{width:min(100% - 40px,860px)}
.skip{position:absolute;left:-9999px;min-height:44px;display:inline-flex;align-items:center}
.skip:focus{left:16px;top:16px;background:var(--rose);color:#fff;padding:12px 18px;min-height:44px;display:inline-flex;align-items:center;border-radius:8px;z-index:50}

/* topbar */
.topbar{position:sticky;top:0;z-index:30;display:flex;align-items:center;gap:24px;
  padding:12px clamp(16px,4vw,40px);background:rgba(31,21,25,.92);
  backdrop-filter:blur(10px);border-bottom:1px solid var(--line)}
.brand{display:flex;align-items:center;gap:10px;color:var(--cream);font-weight:800;font-size:14px;min-height:44px}
.brand:hover{text-decoration:none}
.brand-mark{width:38px;height:38px;flex:0 0 auto}
.brand-name{line-height:1.05}
.nav{display:flex;gap:22px;margin-left:auto;font-size:15px}
.nav a{color:var(--muted)}
.nav a:hover{color:var(--cream);text-decoration:none}
.topbar-actions{display:flex;align-items:center;gap:14px}
.lang{font-family:var(--mono);font-size:13px;color:var(--muted);border:1px solid var(--line);
  padding:6px 12px;border-radius:8px;min-height:44px;min-width:44px;justify-content:center;display:inline-flex;align-items:center}
.lang:hover{color:var(--cream);border-color:var(--rose)}

/* buttons */
.btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;
  min-height:48px;padding:12px 22px;border-radius:999px;font-weight:700;font-size:16px;
  border:1px solid transparent;transition:transform .12s ease,background .16s ease,border-color .16s ease}
.btn:hover{text-decoration:none;transform:translateY(-1px)}
.btn-accent{background:var(--rose);color:#fff}
.btn-accent:hover{background:#B93A68}
.btn-ghost{border-color:var(--line);color:var(--cream);background:transparent}
.btn-ghost:hover{border-color:var(--rose-bright)}
.btn-dark{background:var(--ink);color:var(--cream)}
.btn-sm{min-height:44px;padding:10px 18px;font-size:14px}
:focus-visible{outline:3px solid var(--rose-bright);outline-offset:3px}

/* hero */
.hero{padding:clamp(36px,6vw,80px) 0 clamp(28px,4vw,56px)}
.hero-grid{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.05fr);gap:clamp(24px,4vw,56px);align-items:center}
.kicker{font-family:var(--mono);font-size:12.5px;letter-spacing:.16em;text-transform:uppercase;
  color:var(--rose-bright);margin:0 0 14px;word-break:keep-all;overflow-wrap:normal}
.kicker-dark{color:#7A1F41}
.accent{color:var(--rose-bright)}
.lead{font-size:clamp(1.02rem,1.4vw,1.18rem);color:#E4CBD5;max-width:60ch}
.hero-figure{margin:0;position:relative}
.hero-art{border-radius:var(--r-lg);border:1px solid var(--line);
  box-shadow:0 30px 80px -40px rgba(0,0,0,.9)}
.hero-figure figcaption{font-size:13px;color:var(--muted);margin-top:10px;font-family:var(--mono)}
.note{font-size:14px;color:var(--muted)}
.badge-row{display:flex;flex-wrap:wrap;gap:8px;list-style:none;padding:0;margin:20px 0 0}
.badge-row li{font-size:13px;padding:6px 12px;border:1px solid var(--line);border-radius:999px;
  color:#DCC2CC}
.cta-row{display:flex;flex-wrap:wrap;gap:12px;margin:26px 0 10px}

/* sections */
.section{padding:clamp(48px,7vw,104px) 0}
.section-alt{background:var(--ink-2);border-block:1px solid var(--line)}
.section-rose{background:var(--rose-soft);color:#3A0F22}
.section-head{max-width:70ch;margin-bottom:clamp(24px,3vw,40px)}
.hint{font-size:14px;color:var(--muted);margin-top:14px}

/* before / after */
.ba-tabs{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:18px}
.ba-tab{font:inherit;font-size:14px;padding:10px 18px;min-height:44px;border-radius:999px;cursor:pointer;
  background:transparent;border:1px solid var(--line);color:var(--muted)}
.ba-tab.is-active{background:var(--rose);border-color:var(--rose);color:#fff}
.ba-stage{position:relative}
.ba-pane{display:none}
.ba-pane.is-active{display:block}
.ba-frame{position:relative;border-radius:var(--r-md);overflow:hidden;cursor:ew-resize;
  border:1px solid var(--line);touch-action:pan-y;background:#000}
.ba-frame img{width:100%;height:auto;user-select:none;-webkit-user-drag:none}
.ba-before img{display:block;width:100%;height:auto}
.ba-after{position:absolute;inset:0;clip-path:inset(0 0 0 52%)}
.ba-after img{width:100%;height:100%;object-fit:cover}
.ba-handle{position:absolute;top:0;bottom:0;left:52%;width:3px;background:var(--rose-bright);
  transform:translateX(-50%);pointer-events:none}
.ba-handle span{position:absolute;top:50%;left:50%;width:44px;height:44px;border-radius:50%;
  transform:translate(-50%,-50%);background:var(--rose-bright);
  box-shadow:0 0 0 6px rgba(230,122,160,.25)}
.ba-label{position:absolute;top:12px;font-family:var(--mono);font-size:12px;letter-spacing:.12em;
  text-transform:uppercase;padding:5px 10px;border-radius:999px;background:rgba(31,21,25,.78);
  color:var(--cream)}
.ba-label-before{left:12px}
.ba-label-after{right:12px}
.ba-caption{display:flex;gap:12px;align-items:baseline;font-size:15px;color:var(--muted);margin-top:14px}
.ba-caption b{color:var(--cream)}

/* effects grid */
.fx-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(280px,1fr));gap:22px}
.fx-card{background:var(--ink-2);border:1px solid var(--line);border-radius:var(--r-md);overflow:hidden}
.fx-media{aspect-ratio:4/3;background:#120C0F}
.fx-media img{width:100%;height:100%;object-fit:cover}
.fx-body{padding:16px 18px 20px}
.tag{font-family:var(--mono);font-size:11.5px;letter-spacing:.14em;text-transform:uppercase;
  color:var(--rose-bright)}
.fx-body p{font-size:14px;color:var(--muted);margin:0}

/* workflow */
.wf{display:grid;grid-template-columns:minmax(0,.9fr) minmax(0,1.1fr);gap:clamp(24px,4vw,48px);align-items:start}
.wf-steps{counter-reset:step;list-style:none;padding:0;margin:0}
.wf-steps li{counter-increment:step;position:relative;padding:0 0 22px 46px;border-left:1px solid var(--line);
  margin-left:14px}
.wf-steps li:last-child{border-left-color:transparent}
.wf-steps li::before{content:counter(step);position:absolute;left:-15px;top:-2px;width:29px;height:29px;
  border-radius:50%;background:var(--rose);color:#fff;font-size:13px;font-weight:700;
  display:grid;place-items:center}
.wf-steps p{font-size:14.5px;color:var(--muted);margin:0}
.wf-shots{display:grid;grid-template-columns:1fr 1fr;gap:16px}
.wf-shot{margin:0;background:var(--ink);border:1px solid var(--line);border-radius:var(--r-sm);
  overflow:hidden}
.wf-shot-wide{grid-column:1/-1}
.wf-shot img{width:100%;height:auto}
.wf-shot figcaption{padding:10px 12px;font-size:13px;color:var(--muted)}

/* features */
.feat-grid{list-style:none;padding:0;margin:0;display:grid;
  grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:18px}
.feat-grid li{background:var(--ink-2);border:1px solid var(--line);border-radius:var(--r-sm);
  padding:18px 20px}
.feat-grid h3{font-size:15px;letter-spacing:.01em}
.feat-grid p{font-size:14px;color:var(--muted);margin:0}

/* versions */
.ver-grid{display:grid;grid-template-columns:1fr 1fr;gap:22px}
.ver-card{background:var(--ink);border:1px solid var(--line);border-radius:var(--r-md);overflow:hidden;
  display:flex;flex-direction:column}
.ver-card>img{width:100%;height:auto;border-bottom:1px solid var(--line)}
.ver-body{padding:20px 22px 24px;display:flex;flex-direction:column;gap:10px;flex:1}
.ver-body ul{margin:0;padding-left:18px;font-size:14.5px;color:var(--muted)}
.ver-body li{margin-bottom:6px}
.ver-body .btn{align-self:flex-start;margin-top:auto}

/* privacy */
.privacy{display:grid;grid-template-columns:minmax(0,1.4fr) minmax(0,.6fr);gap:32px;align-items:center}
.privacy-list{list-style:none;padding:0;margin:0;display:grid;gap:10px}
.privacy-list li{font-size:14.5px;padding:12px 16px;border:1px solid var(--line);border-radius:var(--r-sm);
  color:#DCC2CC}

/* presets */
.preset-row{display:grid;grid-template-columns:repeat(6,1fr);gap:14px}
.preset-row figure{margin:0}
.preset-row img{border-radius:var(--r-sm);border:1px solid var(--line)}
.preset-row figcaption{font-size:12.5px;color:var(--muted);margin-top:8px;font-family:var(--mono)}

/* feedback */
.feedback{display:flex;gap:32px;align-items:center;justify-content:space-between;flex-wrap:wrap}
.feedback h2{color:#3A0F22}
.lead-dark{color:#5C2438}

/* disciplines, comparison & limits */
.disc-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:16px}
.disc-card{background:var(--ink-2);border:1px solid var(--line);border-radius:var(--r-md);padding:20px 22px}
.disc-card h3{color:var(--rose-bright);margin-bottom:8px}
.disc-card p{margin:0;color:#DCC2CC;font-size:15px}
.comp-wrap{margin-top:36px}
.comp-wrap h3{font-size:1.35rem;margin-bottom:14px}
.comp-scroll{overflow-x:auto;border:1px solid var(--line);border-radius:var(--r-md);background:var(--ink-2)}
.comp-table{width:100%;border-collapse:collapse;font-size:15px;min-width:540px}
.comp-table th,.comp-table td{padding:12px 16px;text-align:left;border-bottom:1px solid var(--line)}
.comp-table thead th{background:var(--ink-3);color:var(--cream);font-weight:700}
.comp-table tbody th{color:var(--cream);font-weight:600;width:26%}
.comp-table tbody td{color:#DCC2CC}
.comp-table tbody tr:last-child th,.comp-table tbody tr:last-child td{border-bottom:0}
.limits-box{margin-top:28px;background:var(--ink-2);border:1px solid var(--line);border-radius:var(--r-md);padding:22px 24px}
.limits-box h3{margin-bottom:10px}
.limits-list{margin:0;padding-left:20px;color:#DCC2CC;font-size:15px}
.limits-list li{margin-bottom:6px}

/* faq */
.faq details{border-bottom:1px solid var(--line)}
.faq summary{cursor:pointer;font-weight:700;font-size:1.02rem;list-style:none;position:relative;
  min-height:52px;display:flex;align-items:center;padding:14px 34px 14px 0}
.faq summary::-webkit-details-marker{display:none}
.faq summary::after{content:"+";position:absolute;right:0;top:-2px;color:var(--rose-bright);
  font-size:1.4rem;line-height:1}
.faq details[open] summary::after{content:"–"}
.faq p{margin:12px 0 4px;color:var(--muted);font-size:15.5px}
#faq{padding-bottom:clamp(32px,4vw,56px)}

/* final */
.final-inner{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:clamp(24px,4vw,56px);
  align-items:center}
.final-art{border-radius:var(--r-md);border:1px solid var(--line)}
.final h2{font-size:clamp(1.9rem,3.6vw,3rem)}

/* footer */
.footer{border-top:1px solid var(--line);padding:28px 0 40px;font-size:13.5px;color:var(--muted)}
.footer-inner{display:flex;gap:14px 18px;flex-wrap:wrap;justify-content:space-between;align-items:center}
.footer nav{display:flex;flex-wrap:wrap;gap:4px 16px}
.footer a{display:inline-flex;align-items:center;justify-content:center;min-height:44px;min-width:44px}
.note a{display:inline-flex;align-items:center;justify-content:center;min-height:44px;min-width:44px}

@media (max-width:1000px){
  .hero-grid,.wf,.privacy,.ver-grid,.final-inner{grid-template-columns:1fr}
  .nav{display:none}
  .topbar-actions{margin-left:auto}
  .preset-row{grid-template-columns:repeat(3,1fr)}
}
@media (max-width:640px){
  body{font-size:16px}
  .wf-shots{grid-template-columns:1fr}
  .preset-row{grid-template-columns:repeat(2,1fr)}
  .fx-grid{grid-template-columns:1fr}
  .ba-caption{flex-direction:column;gap:4px}
  .section{padding:44px 0}
  .topbar{padding:10px 16px;gap:12px}
  .brand-name{display:none}
  .brand-mark{width:44px;height:44px}
}
@media (prefers-reduced-motion:reduce){
  html{scroll-behavior:auto}
  .btn:hover{transform:none}
}
"""

APP_JS = r"""
(function () {
  'use strict';
  var frame = null, panes = [], tabs = [];

  function setRatio(ratio) {
    if (!frame) return;
    var clamped = Math.max(0, Math.min(100, ratio));
    var after = frame.querySelector('.ba-after');
    var handle = frame.querySelector('[data-handle]');
    after.style.clipPath = 'inset(0 0 0 ' + clamped + '%)';
    handle.style.left = clamped + '%';
    frame.setAttribute('aria-valuenow', String(Math.round(clamped)));
  }

  function ratioFromEvent(event) {
    var rect = frame.getBoundingClientRect();
    var x = (event.touches ? event.touches[0].clientX : event.clientX) - rect.left;
    return (x / rect.width) * 100;
  }

  function wireFrame(node) {
    frame = node;
    var dragging = false;
    function down(event) { dragging = true; setRatio(ratioFromEvent(event)); event.preventDefault(); }
    function move(event) { if (dragging) setRatio(ratioFromEvent(event)); }
    function up() { dragging = false; }
    node.addEventListener('pointerdown', down);
    node.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    node.addEventListener('touchstart', down, { passive: false });
    node.addEventListener('touchmove', move, { passive: true });
    node.addEventListener('keydown', function (event) {
      var state = Number(node.getAttribute('aria-valuenow')) || 52;
      if (event.key === 'ArrowLeft') { setRatio(state - 4); event.preventDefault(); }
      if (event.key === 'ArrowRight') { setRatio(state + 4); event.preventDefault(); }
    });
    setRatio(52);
  }

  function activate(name) {
    panes.forEach(function (pane) {
      pane.classList.toggle('is-active', pane.getAttribute('data-pane') === name);
    });
    tabs.forEach(function (tab) {
      var on = tab.getAttribute('data-pair') === name;
      tab.classList.toggle('is-active', on);
      tab.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    var active = document.querySelector('.ba-pane.is-active [data-slider]');
    if (active) wireFrame(active);
  }

  document.addEventListener('DOMContentLoaded', function () {
    panes = Array.prototype.slice.call(document.querySelectorAll('.ba-pane'));
    tabs = Array.prototype.slice.call(document.querySelectorAll('.ba-tab'));
    tabs.forEach(function (tab) {
      tab.addEventListener('click', function () { activate(tab.getAttribute('data-pair')); });
    });
    var first = document.querySelector('.ba-pane [data-slider]');
    if (first) wireFrame(first);
  });
})();
"""


def main() -> int:
    sizes = copy_images()
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / "ru").mkdir(parents=True, exist_ok=True)
    shutil.copy2(ROOT / "docs" / "favicon.svg", OUT / "img" / "favicon.svg") if (
        ROOT / "docs" / "favicon.svg").exists() else None

    (OUT / "styles.css").write_text(STYLES, encoding="utf-8")
    (OUT / "app.js").write_text(APP_JS, encoding="utf-8")

    for lang in ("en", "ru"):
        content = CONTENT[lang]
        target = OUT / "index.html" if lang == "en" else OUT / "ru" / "index.html"
        html = page(content, sizes)
        # RU-страница живёт на уровень глубже: относительные пути к img/css надо поднять.
        # Скриншоты интерфейса тоже берём русские — на русской странице английский UI
        # смотрелся бы как чужая сборка.
        if lang == "ru":
            for name in ("main", "presets", "mask", "params", "compare", "export", "mobile"):
                html = html.replace(f"img/ui-{name}.webp", f"img/ui-{name}-ru.webp")
            html = (html.replace('href="styles.css"', 'href="../styles.css"')
                        .replace('src="app.js"', 'src="../app.js"')
                        .replace('src="img/', 'src="../img/')
                        .replace('href="img/', 'href="../img/'))
        target.write_text(html, encoding="utf-8")
        print(f"{target.relative_to(ROOT)}: {len(html)} bytes")

    # OG-картинка кладётся рядом со страницей
    preview = LAUNCH / "press-kit" / "social-preview" / "og-1200x630.png"
    if preview.exists():
        shutil.copy2(preview, OUT / "img" / "og.png")
        with Image.open(preview) as im:
            im.resize((180, 180), Image.LANCZOS).save(OUT / "img" / "icon-180.png", "PNG")
        print("og.png + icon-180.png copied")
    total = sum(path.stat().st_size for path in IMG.glob("*"))
    print(f"img/: {len(list(IMG.glob('*')))} files, {total // 1024} KB")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())







