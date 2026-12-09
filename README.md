<div align="center">

<p><strong>English</strong> | <a href="README_RU.md">Русский</a></p>

<img src="ditherstudio/assets/icon.png" alt="Dither Studio logo" width="68" height="68">

# Dither Studio

**A creative image-processing studio for dithering, halftone, printmaking, glitch, and illustration.**

[![CI](https://github.com/DmitryLeLeE/dither-studio/actions/workflows/ci.yml/badge.svg)](https://github.com/DmitryLeLeE/dither-studio/actions/workflows/ci.yml)
[![Web Release](https://img.shields.io/badge/Web%20Release-2.6.0-d94a7c?style=flat-square)](https://github.com/DmitryLeLeE/dither-studio/releases/tag/web-v2.6.0)
[![Web App](https://img.shields.io/badge/Web%20App-Live%20Online-2b7a78?style=flat-square)](https://dmitrylelee.github.io/dither-studio/app/)
[![Windows Build](https://img.shields.io/badge/Windows%20Build-v1.1.0-3a4a6b?style=flat-square)](https://github.com/DmitryLeLeE/dither-studio/releases/tag/v1.1.0)
[![Browser](https://img.shields.io/badge/Browser-Chrome%20%26%20Edge%20tested-4c6ef5?style=flat-square)](#browser-support)
[![License](https://img.shields.io/badge/License-Proprietary-5f5560?style=flat-square)](LICENSE.txt)

[Open Web App](https://dmitrylelee.github.io/dither-studio/app/) ·
[Product Page](https://dmitrylelee.github.io/dither-studio/launch/) ·
[Web Release 2.6.0](https://github.com/DmitryLeLeE/dither-studio/releases/tag/web-v2.6.0) ·
[Windows 1.1.0](https://github.com/DmitryLeLeE/dither-studio/releases/tag/v1.1.0)

<br>

<img src="docs/launch/screenshots/01-main-workspace.png" alt="Dither Studio Web 2.6.0 main workspace" width="900">

*Non-destructive pipeline, real-time Web Worker rendering, brush masks, and print-ready export — running locally in your browser.*

</div>

---

## What Is Dither Studio

Dither Studio turns photographs, illustrations, and video frames into pixel art, halftones, risograph prints, engravings, CRT/VHS frames, and glitch compositions. Every step in the pipeline is non-destructive, reorderable, blendable, and maskable.

The project ships in **two independent release lines**:

- **Dither Studio Web (`2.6.0`, tag `web-v2.6.0`)** — static browser application running locally via Web Workers. Nothing is uploaded to a server; no sign-up or installation is required.
- **Dither Studio for Windows (`1.1.0`, tag `v1.1.0`)** — native desktop application built with Python, NumPy, Numba CPU JIT, and PySide6 (no GPU required).

## Main Features

- **63 effects across 9 categories** — error-diffusion and ordered dithering, AM/FM/CMYK/concentric halftones, screen print, etching, linocut, letterpress, pen & ink, charcoal, lithography, CRT/VHS, glitch, color grading, and geometric distortions.
- **99 presets & 28 palettes** — from 1-Bit Ink and Newsprint to Portra 400, Woodcut, and Thermal Camera, plus custom `.gpl`/hex palette import and Oklab/CIE Lab color extraction.
- **Non-destructive compositing** — nested layer groups (up to 4 levels), **12 Blend Modes**, per-step opacity, adjustment layers, and prefix render caching.
- **Studio 2.6 workflows (Web)** — Look Lab (3×3 variation grid), Smart Palette Lab, Brush Mask Studio, Command Palette (`Ctrl+K`), Start Screen with demo projects, Pipeline Snapshots, and Portfolio Showcase cards.
- **Local & private** — all rendering happens on your machine.

## Showcase

| Halftone & Printmaking | Glitch & Illustration | Masks & Layer Groups |
|---|---|---|
| <img src="docs/launch/screenshots/03-halftone-printmaking.png" alt="Halftone and printmaking showcase" width="290"> | <img src="docs/launch/screenshots/04-glitch-illustration.png" alt="Glitch and illustration showcase" width="290"> | <img src="docs/launch/screenshots/05-masks-groups.png" alt="Masks and layer groups showcase" width="290"> |

## Before / After

| Live Before / After Comparison | Split & Difference Inspector |
|---|---|
| <img src="docs/launch/before-after.gif" alt="Before and after dithering animation" width="430"> | <img src="docs/launch/screenshots/02-dithering-compare.png" alt="Dithering compare mode in Dither Studio" width="430"> |

## Web and Windows Builds

Web and Windows versions follow **independent release cycles**: `2.6.0` is the current Web release (`web-v2.6.0`), while `1.1.0` is the current Windows desktop release (`v1.1.0`, Python package `ditherstudio` `2.0.0`).

| Feature | Dither Studio Web (`2.6.0`) | Windows Desktop (`1.1.0`) |
|---|---|---|
| **Installation** | None (runs in browser) | Portable ZIP or Inno Setup installer |
| **Effects** | **63 effects** in 9 categories | **32 effects** |
| **Presets** | **99 presets** (custom packs `.json`) | **20 presets** + user presets |
| **Palettes** | **28** built-in + adaptive + custom | 13 built-in + adaptive + custom |
| **Blend Modes** | **12 Blend Modes** + nested groups | 6 blend modes |
| **Studio Tools** | Look Lab, Smart Palette Lab, Brush Mask Studio, `Ctrl+K`, Snapshots, Showcase | Effect Explorer, CLI, batch GUI |
| **Export** | PNG (8/16-bit), TIFF (8/16-bit), BMP, JPEG, WebP, SVG, PDF, CMYK/RGB plates, WebM | PNG (8/16-bit), TIFF (8/16-bit), BMP, JPEG, WebP, SVG |
| **EXIF Metadata** | `Orientation=1` only | Copied with orientation normalization |
| **Offline Use** | After initial page load | Fully offline |

### Downloads

| Target | Format | Link |
|---|---|---|
| **Web 2.6.0** | Browser App | <https://dmitrylelee.github.io/dither-studio/app/> |
| **Windows 1.1.0 · Portable** | ZIP (no Python needed) | <https://github.com/DmitryLeLeE/dither-studio/releases/download/v1.1.0/DitherStudio-1.1.0-win64.zip> |
| **Windows 1.1.0 · Installer** | `DitherStudio-1.1.0-setup.exe` | <https://github.com/DmitryLeLeE/dither-studio/releases/download/v1.1.0/DitherStudio-1.1.0-setup.exe> |
| **Checksums & All Releases** | `SHA256SUMS.txt` | <https://github.com/DmitryLeLeE/dither-studio/releases/download/v1.1.0/SHA256SUMS.txt> · [All Releases](https://github.com/DmitryLeLeE/dither-studio/releases) |

> Note: Direct Windows downloads point to tag `v1.1.0`, because Web releases (`web-v2.6.0`) do not attach `.zip` or `.exe` binaries.

## Core Capabilities

- **Dithering & Halftone**: 9 error-diffusion kernels (Floyd–Steinberg, Jarvis, Stucki, Burkes, Sierra 3/2/Lite, Atkinson, Riemersma), Bayer 2×2–16×16, blue-noise, AM/FM/radial/concentric/multilayer screens, CMYK separation screens, and two-ink Riso.
- **Printmaking & Illustration**: Screen print, etching, linocut, letterpress, stipple, woodcut, engraving, ink bleed, paper texture, pen & ink, crosshatching, graphite, charcoal, and lithography.
- **Masks & Geometry**: Rectangle, ellipse, polygon/lasso, Brush Mask Studio (freehand brush, eraser, linear/radial gradients), procedural masks (luminance, edge, color range), boolean ops, global canvas mask, and crop/rotate/perspective transforms.
- **Batch Processing**: Process multiple files into a ZIP archive with a CSV report (Web) or run recursive folder batches via GUI/CLI (Windows).
- **Video & Motion (Web)**: Keyframe timeline, procedural Motion Engine (8 motion types, 17 motion presets, BPM snap), audio track sync (offset, trim, fade, volume), and WebM export (VP9/VP8 + Opus).

## Quick Start

### Web App
Open <https://dmitrylelee.github.io/dither-studio/app/> in a desktop browser and drop an image onto the canvas or pick one of the built-in demo projects.

### Windows Portable
Download `DitherStudio-1.1.0-win64.zip`, extract the full folder, and launch `DitherStudio.exe`.

### From Source (Windows 10/11, Python 3.11)
```powershell
powershell -ExecutionPolicy Bypass -File .\setup.ps1
.\run.bat
```

### CLI (Windows Source / Package)
```powershell
.\.venv\Scripts\python.exe -m ditherstudio effects
.\.venv\Scripts\python.exe -m ditherstudio render -i photo.jpg -o out.png --preset gameboy_camera
.\.venv\Scripts\python.exe -m ditherstudio batch -i C:\Photos -o C:\Out --preset newsprint
.\.venv\Scripts\python.exe -m ditherstudio svg -i photo.jpg -o art.svg --method pixel
```

See [PACKAGING.md](PACKAGING.md) for building `.exe` and Inno Setup installers.

## Project Format & Export

- **`.dstudio` v2 Project Format**: A standard ZIP archive containing `manifest.json`, the source image, thumbnail, pipeline steps, nested groups, masks, color settings, and optional timeline state. Autosave runs every 30 seconds in the browser, with crash recovery and JSON repair tools.
- **Raster Export**: 8-bit and 16-bit PNG/TIFF, BMP, JPEG, WebP.
- **Vector & Print Export (Web)**: SVG (`region`, `pixel`, `shape` modes), single-page DPI-sized PDF, and CMYK/RGB separation plates with ink coverage and TAC report.

## Browser Support

- **Verified**: Desktop **Google Chrome** and **Microsoft Edge** (tested across automated Playwright gates and WebM/Worker benchmarks).
- **Mobile layout**: Responsive sheet panels are available for mobile viewports (390 px), though complex Timeline editing and Brush Mask Studio are designed primarily for desktop screens.
- **Not formally tested**: Mozilla Firefox and Apple Safari.

## Limitations

- **8-bit core effect engine**: True `Float32` and 16-bit pipelines are implemented for `color.*` adjustment chains and PNG/TIFF containers; Canvas previews and the remaining effects run in 8-bit.
- **ICC profiles**: Inspection and matrix/TRC conversion support `sRGB` and `Display P3`; arbitrary CMYK, Adobe RGB, or ProPhoto profiles are flagged as `unsupported`.
- **EXIF in Web**: Only `Orientation=1` is preserved; full EXIF copying with normalization is available in the Windows build.
- **PDF & Separations**: Web PDF export produces a single DPI-sized page (not PDF/X, no crop marks); CMYK separations use UCR/GCR math rather than ICC soft-proofing.
- **Brush Mask Studio (2.6)**: Paints strokes, erases, and draws gradients; luminance/color-range selection lives in the mask generator panel rather than the brush tool itself, and the brush does not directly paint group masks.
- **Look Lab & Palette Lab**: Look Lab computes its 9 variants in sliced batches on the main thread; Smart Palette Lab previews quantize on a downscaled frame in Oklab, so Bayer/Floyd–Steinberg dot patterns appear finer in preview than in full-resolution export.
- **i18n in 2.6 modules**: Core UI strings are translated, with three known exceptions (card meta string, Look Lab Seed label, and native `window.confirm()` on stack replacement).
- **No GIF/APNG export** and **no native Linux/macOS binary** (use the Web App on Linux/macOS).
- **Unsigned Windows installer**: `DitherStudio-1.1.0-setup.exe` is not code-signed and may trigger Windows SmartScreen; the portable ZIP is recommended.

## Documentation

| Document | Description |
|---|---|
| [USER_GUIDE.md](USER_GUIDE.md) | User manual and workflow guide |
| [DEVELOPMENT.md](DEVELOPMENT.md) | Developer setup, test tiers, QA tools, and CI workflow |
| [WEB.md](WEB.md) | Browser version architecture, parity, and limits |
| [docs/WEB_FACTS.md](docs/WEB_FACTS.md) | Auto-generated registry facts (effects, presets, palettes, modules, tests) |
| [docs/EFFECTS.md](docs/EFFECTS.md) | Auto-generated catalog of all 63 web effects and parameters |
| [ARCHITECTURE.md](ARCHITECTURE.md) | Desktop core & GUI architecture |
| [ALGORITHMS.md](ALGORITHMS.md) | Effect mathematics and parameter reference |
| [TESTING.md](TESTING.md) | Test suites, edge cases, and benchmarks |
| [PACKAGING.md](PACKAGING.md) | Building portable `.exe` and Inno Setup installer |
| [PROJECT_STATUS.md](PROJECT_STATUS.md) | Detailed implementation matrix and QA status |
| [CHANGELOG.md](CHANGELOG.md) | Release history and changelog |

## License

Dither Studio is **proprietary software** by Dmitry Papilin (`Copyright (c) 2026 Dmitry Papilin. All rights reserved.`).

The source code is published in this repository for reading, study, algorithm verification, and personal non-commercial evaluation. You may use the built application for your own images and creative projects. **This repository is NOT Open Source** — redistribution, commercial inclusion, selling, or using the "Dither Studio" name for forks requires prior written permission.

See [LICENSE.txt](LICENSE.txt) and [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) for full terms and third-party library licenses.

## Feedback / Issues / Discussions

- Bug reports and feature requests: [Open an Issue](https://github.com/DmitryLeLeE/dither-studio/issues/new/choose)
- Questions and artwork showcase: [GitHub Discussions](https://github.com/DmitryLeLeE/dither-studio/discussions)
