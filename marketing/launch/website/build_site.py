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

import shutil
from html import escape
from pathlib import Path

from PIL import Image

LAUNCH = Path(__file__).resolve().parents[1]
ROOT = LAUNCH.parents[1]
ASSETS = LAUNCH / "assets"
OUT = ROOT / "docs" / "launch"
IMG = OUT / "img"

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
            "Dithering studio in your browser: 35 effects, 32 presets, masks, layers, "
            "batch processing and PNG/TIFF/SVG/PDF export. Windows build available."
        ),
        "nav": [
            ("#before-after", "Before / after"),
            ("#effects", "Effects"),
            ("#workflow", "Workflow"),
            ("#versions", "Web vs Windows"),
            ("#faq", "FAQ"),
        ],
        "nav_cta": "Open web app",
        "kicker": "DITHER STUDIO · WEB 2.0.0 · WINDOWS 1.1.0",
        "skip": "Skip to content",
        "kickers": {
            "ba": "Before / after",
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
            "Dither Studio is a browser studio for dithering, halftones, retro screens and "
            "glitch. Load a photo, stack effects, paint masks, export files for print and "
            "digital work — everything is computed on your machine."
        ),
        "hero_cta": ("Open the web app", "Download for Windows"),
        "hero_note": "No sign-up. No upload. Works in a modern browser.",
        "hero_badges": ["35 web effects", "32 presets", "masks & layers", "batch export"],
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
        "fx_title": "Ten effects, one photo each",
        "fx_lead": (
            "The library holds 35 effects in seven categories. Each card below is a real "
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
        ],
        "wf_title": "The actual workflow",
        "wf_lead": "Seven moves from photo to file. Screenshots are from the live app.",
        "wf_steps": [
            ("Import an image", "PNG, JPEG, WebP, BMP or TIFF — the file never leaves your browser."),
            ("Pick an effect", "Search the library, hover for a live preview on your frame."),
            ("Adjust parameters", "Sliders, editable fields, groups with their own reset."),
            ("Limit it with a mask", "Rectangle, ellipse or lasso; soft edge and inversion."),
            ("Stack layers", "Opacity, six blend modes, per-step masks, undo up to 80 steps."),
            ("Apply a preset", "32 built-in presets, your own presets, preset packs as JSON."),
            ("Compare and export", "Split slider, difference mode, then PNG/TIFF/SVG/PDF."),
        ],
        "wf_shots": [
            ("ui-main", "Library, pipeline and the step inspector"),
            ("ui-mask", "A mask limits the effect to one area"),
            ("ui-presets", "32 presets rendered on your own frame"),
            ("ui-compare", "Comparison slider and difference mode"),
        ],
        "feat_title": "What is inside",
        "feat_lead": "Counts come from the registries in the source code, not from the brochure.",
        "feat_items": [
            ("35 effects", "Seven categories: dithering, halftone, pattern, retro, glitch, colour, distort."),
            ("32 presets", "From 1-Bit Ink and Newsprint to Portra 400, VHS and Thermal Camera."),
            ("Masks", "Step masks and a canvas mask; several masks can be merged into one."),
            ("Layers", "Opacity 0–100 % and six blend modes per step, same maths as the desktop core."),
            ("Batch", "A folder or a file list in, one ZIP out — with a CSV report."),
            ("Comparison", "Split slider, difference mode with statistics, blink mode."),
            ("Export", "PNG 8/16, TIFF, BMP, JPEG, WebP, SVG, PDF, CMYK plates."),
            ("Projects", ".dstudio files with the image, pipeline, masks and canvas settings."),
            ("Video", "Timeline: keyframes on a parameter, export WebM (max 15 s, 2–30 fps, no audio)."),
            ("Palettes", "13 built-in, adaptive median cut, custom hex lists, .gpl import/export."),
        ],
        "versions_title": "Web and Windows are not the same build",
        "versions_lead": (
            "They share the effect core but are released independently. Pick by what you need."
        ),
        "versions": {
            "web": {
                "title": "Web 2.0.0",
                "tag": "In the browser",
                "cta": "Open the web app",
                "href": APP_URL,
                "points": [
                    "Nothing to install, works on any OS",
                    "35 effects, 32 presets",
                    "Masks, layers, projects, batch",
                    "8-bit render engine; 16-bit PNG/TIFF is a container",
                    "EXIF: orientation is reset to 1 on export",
                ],
            },
            "win": {
                "title": "Windows 1.1.0",
                "tag": "Desktop app",
                "cta": "Download the ZIP",
                "href": WIN_ZIP,
                "points": [
                    "Native Qt app, Python not required",
                    "32 effects, 20 presets",
                    "Faster on very large files",
                    "Copies EXIF metadata with orientation normalised",
                    "Unsigned installer — SmartScreen may warn",
                ],
            },
        },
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
        "presets_title": "Six of the 32 presets",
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
             "The web build has 35 effects and 32 presets; the Windows build has 32 effects and "
             "20 presets, runs natively, is faster on very large files and copies EXIF metadata. "
             "Versions are independent: web 2.0.0, Windows 1.1.0."),
            ("Can I export a transparent PNG?",
             "Yes — PNG with alpha in 8-bit. With 16-bit output the alpha channel is dropped, "
             "and the export dialog warns about it."),
            ("Does it support 16-bit images?",
             "16-bit PNG and TIFF can be exported, but the pipeline itself is 8-bit: values are "
             "expanded as v × 257, so no extra precision appears. Importing a 16-bit file also "
             "reduces it to 8 bits. A real 16-bit pipeline is not part of 2.0.x."),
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
            "Студия дизеринга в браузере: 35 эффектов, 32 пресета, маски, слои, пакетная "
            "обработка и экспорт в PNG/TIFF/SVG/PDF. Есть сборка для Windows."
        ),
        "nav": [
            ("#before-after", "До и после"),
            ("#effects", "Эффекты"),
            ("#workflow", "Как работает"),
            ("#versions", "Веб и Windows"),
            ("#faq", "Вопросы"),
        ],
        "nav_cta": "Открыть веб-версию",
        "kicker": "DITHER STUDIO · ВЕБ 2.0.0 · WINDOWS 1.1.0",
        "skip": "Перейти к содержимому",
        "kickers": {
            "ba": "До и после",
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
            "Dither Studio — студия дизеринга, растров, ретро-экранов и глитча в браузере. "
            "Загрузите фотографию, соберите конвейер эффектов, ограничьте их маской, выгрузите "
            "файл для печати или цифровой работы. Всё считается на вашем компьютере."
        ),
        "hero_cta": ("Открыть веб-версию", "Скачать для Windows"),
        "hero_note": "Без регистрации. Без загрузки на сервер. Работает в современном браузере.",
        "hero_badges": ["35 эффектов в вебе", "32 пресета", "маски и слои", "пакетный экспорт"],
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
        "fx_title": "Десять эффектов, по кадру на каждый",
        "fx_lead": (
            "В библиотеке 35 эффектов в семи категориях. Каждая карточка — реальный рендер с "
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
        ],
        "wf_title": "Как это работает на самом деле",
        "wf_lead": "Семь шагов от фотографии до файла. Скриншоты — из живого приложения.",
        "wf_steps": [
            ("Импорт изображения", "PNG, JPEG, WebP, BMP или TIFF — файл не покидает браузер."),
            ("Выбор эффекта", "Поиск по библиотеке и живое превью прямо на вашем кадре."),
            ("Настройка параметров", "Ползунки, редактируемые поля, сброс на группу."),
            ("Маска", "Прямоугольник, эллипс или лассо; мягкий край и инверсия."),
            ("Слои", "Непрозрачность, шесть режимов смешивания, маска шага, отмена действий до 80 шагов."),
            ("Пресет", "32 встроенных, свои пресеты и паки в JSON."),
            ("Сравнение и экспорт", "Ползунок «до/после», режим разницы, затем PNG/TIFF/SVG/PDF."),
        ],
        "wf_shots": [
            ("ui-main", "Библиотека, конвейер и инспектор шага"),
            ("ui-mask", "Маска ограничивает эффект одной областью"),
            ("ui-presets", "32 пресета считаются на вашем кадре"),
            ("ui-compare", "Ползунок сравнения и режим разницы"),
        ],
        "feat_title": "Что внутри",
        "feat_lead": "Числа взяты из реестров в коде, а не из рекламного текста.",
        "feat_items": [
            ("35 эффектов", "Семь категорий: дизеринг, растр, узор, retro, глитч, цвет, искажение."),
            ("32 пресета", "От 1-Bit Ink и Newsprint до Portra 400, VHS и Thermal Camera."),
            ("Маски", "Маски шага и маска холста; несколько масок можно объединить в одну."),
            ("Слои", "Непрозрачность 0–100 % и шесть режимов смешивания на шаг, та же математика, что в desktop."),
            ("Пакет", "Папка или список файлов на входе — один ZIP и CSV-отчёт на выходе."),
            ("Сравнение", "Ползунок-разделитель, режим разницы со статистикой, режим мигания."),
            ("Экспорт", "PNG 8/16, TIFF, BMP, JPEG, WebP, SVG, PDF, CMYK-пластины."),
            ("Проекты", "Файлы .dstudio с изображением, конвейером, масками и настройками холста."),
            ("Видео", "Timeline: ключевые кадры параметра, экспорт WebM (до 15 с, 2–30 fps, без звука)."),
            ("Палитры", "13 встроенных, адаптивная median cut, свои hex-списки, импорт/экспорт .gpl."),
        ],
        "versions_title": "Веб-версия и Windows — разные сборки",
        "versions_lead": "Общее ядро эффектов, но релизы независимы. Выбирайте по задаче.",
        "versions": {
            "web": {
                "title": "Веб 2.0.0",
                "tag": "В браузере",
                "cta": "Открыть веб-версию",
                "href": APP_URL,
                "points": [
                    "Ничего не устанавливать, работает на любой ОС",
                    "35 эффектов, 32 пресета",
                    "Маски, слои, проекты, пакет",
                    "Движок 8-битный; 16-битный PNG/TIFF — контейнер",
                    "EXIF: ориентация при экспорте сбрасывается в 1",
                ],
            },
            "win": {
                "title": "Windows 1.1.0",
                "tag": "Приложение",
                "cta": "Скачать ZIP",
                "href": WIN_ZIP,
                "points": [
                    "Нативное приложение на Qt, Python не нужен",
                    "32 эффекта, 20 пресетов",
                    "Быстрее на очень больших файлах",
                    "Копирует EXIF с нормализацией ориентации",
                    "Установщик без подписи — SmartScreen может предупредить",
                ],
            },
        },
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
        "presets_title": "Шесть из 32 пресетов",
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
             "В вебе 35 эффектов и 32 пресета; в Windows — 32 эффекта и 20 пресетов, нативное "
             "приложение, быстрее на очень больших файлах, копирует EXIF. Версии независимы: веб "
             "2.0.0, Windows 1.1.0."),
            ("Можно экспортировать PNG с прозрачностью?",
             "Да, 8-битный PNG с альфой. В 16-битном выводе альфа теряется — диалог экспорта об "
             "этом предупреждает."),
            ("Поддерживаются 16-битные изображения?",
             "16-битные PNG и TIFF можно выгрузить, но движок 8-битный: значения расширяются как "
             "v × 257, дополнительной точности не появляется. Импорт 16-битного файла тоже "
             "приводится к 8 битам. Полноценного 16-битного конвейера в 2.0.x нет."),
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
        "schema_features_web": '["35 effects", "32 presets", "Masks", "Layers and blend modes", "Batch processing", "PNG/TIFF/SVG/PDF export"]',
        "schema_features_win": '["32 effects", "20 presets", "Offline processing", "EXIF metadata", "SVG export"]',
        "schema_web": ("Browser studio for dithering, halftone, retro and glitch effects "
                       "with 35 effects, 32 presets, masks, layers and batch export."),
        "schema_win": ("Native Windows build of Dither Studio with 32 effects and 20 presets, "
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
        "schema_features_web": '["35 эффектов", "32 пресета", "Маски", "Слои и режимы смешивания", "Пакетная обработка", "Экспорт PNG/TIFF/SVG/PDF"]',
        "schema_features_win": '["32 эффекта", "20 пресетов", "Офлайн-обработка", "Метаданные EXIF", "Экспорт SVG"]',
        "schema_web": ("Студия дизеринга, растра, ретро и глитча в браузере: 35 эффектов, "
                       "32 пресета, маски, слои и пакетный экспорт."),
        "schema_win": ("Нативная сборка Dither Studio для Windows: 32 эффекта, 20 пресетов, "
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
        <p class="note">Web 2.0.0 · Windows 1.1.0 · <a href="{REPO}">GitHub</a></p>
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
      "softwareVersion": "2.0.0",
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
       "canonical": "%(canonical)s", "lang": "%(lang)s", "web_desc": "%(web_desc)s",
       "win_desc": "%(win_desc)s", "page_name": "%(page_name)s",
       "web_features": "%(web_features)s", "win_features": "%(win_features)s"}


def page(c: dict, sizes: dict) -> str:
    lang = c["lang"]
    canonical = f"{SITE}/launch/" if lang == "en" else f"{SITE}/launch/ru/"
    og_image = f"{SITE}/launch/img/og.png"
    nav = nav_html(c, "", c["dir"])
    schema = (SCHEMA_JS.replace("%(canonical)s", canonical).replace("%(lang)s", lang)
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







