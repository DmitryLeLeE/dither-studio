"""Build the marketing image set from real Dither Studio renders.

Every "after" image is rendered by the product's own web build (docs/app) through
`ds_driver.Driver`. Source photos are CC0 / public-domain files listed in
`marketing/launch/licenses-and-sources.md`.

Outputs:
    marketing/launch/assets/pairs/*.webp          before/after pairs (interactive slider)
    marketing/launch/assets/showcase/*.webp       effect gallery cards
    marketing/launch/assets/presets/*.webp        preset strip
    marketing/launch/assets/hero/*.webp           hero artwork
    marketing/launch/assets/ui/*.webp             real interface screenshots
"""

from __future__ import annotations

import sys
from pathlib import Path

from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parent))
from ds_driver import CACHE, ROOT, Driver, save_png  # noqa: E402

LAUNCH = ROOT / "marketing" / "launch"
PHOTOS = LAUNCH / "source-photos"
ASSETS = LAUNCH / "assets"
CROPS = CACHE / "crops"

# Доля кадра, которую берём из исходника: центр с небольшим сдвигом, чтобы
# композиция не резала голову/шпиль.
CROP_ANCHOR = {"portrait": (0.5, 0.42), "facade": (0.5, 0.45), "nebula": (0.5, 0.5)}


def crop_to(subject: str, size: tuple[int, int]) -> Path:
    """Crop the source photo to the target aspect ratio, scale to exact pixels."""

    src = {
        "portrait": PHOTOS / "portrait-cc0.jpg",
        "facade": PHOTOS / "facade-cc0.jpg",
        "nebula": PHOTOS / "nebula-hubble-pdm.jpg",
    }[subject]
    CROPS.mkdir(parents=True, exist_ok=True)
    dst = CROPS / f"{subject}-{size[0]}x{size[1]}.jpg"
    if dst.exists() and dst.stat().st_mtime >= src.stat().st_mtime:
        return dst
    with Image.open(src) as im:
        im = im.convert("RGB")
        target_ratio = size[0] / size[1]
        width, height = im.size
        ratio = width / height
        if ratio > target_ratio:  # слишком широкий — режем бока
            new_w = round(height * target_ratio)
            ax, _ = CROP_ANCHOR[subject]
            left = round((width - new_w) * ax)
            im = im.crop((left, 0, left + new_w, height))
        else:  # слишком высокий — режем верх/низ
            new_h = round(width / target_ratio)
            _, ay = CROP_ANCHOR[subject]
            top = round((height - new_h) * ay)
            im = im.crop((0, top, width, top + new_h))
        im = im.resize(size, Image.LANCZOS)
        im.save(dst, "JPEG", quality=95, subsampling=0)
    return dst


def save_webp(png: bytes, path: Path, photo_like: bool = False, quality: int = 90) -> Path:
    """Dithered artwork is stored lossless when that is affordable.

    A 1-bit render compresses to a few dozen KB losslessly, while film grain and
    glitch noise explode to a megabyte — for those the smallest decent lossy
    encode wins. Rule: try lossless, q92, q85; keep the first under 320 KB,
    otherwise the smallest of the three.
    """

    path.parent.mkdir(parents=True, exist_ok=True)
    from io import BytesIO

    with Image.open(BytesIO(png)) as im:
        im = im.convert("RGB")
        candidates: list[tuple[int, bytes]] = []
        buffer = BytesIO()
        im.save(buffer, "WEBP", lossless=True, method=5)
        candidates.append((buffer.tell(), buffer.getvalue()))
        for q in (92, 85):
            buffer = BytesIO()
            im.save(buffer, "WEBP", quality=q, method=5)
            candidates.append((buffer.tell(), buffer.getvalue()))
        chosen = next((c for c in candidates if c[0] <= 320_000), min(candidates, key=lambda c: c[0]))
        path.write_bytes(chosen[1])
    return path


PAIR_SIZE = (1000, 750)
SHOWCASE_SIZE = (900, 675)
PRESET_SIZE = (640, 480)
HERO_SIZE = (1200, 900)

BEFORE_AFTER = [
    {
        "key": "portrait",
        "title_en": "1-Bit Ink",
        "title_ru": "1-Bit Ink",
        "note_en": "9 error-diffusion kernels, Atkinson here",
        "steps": [
            ["color.grayscale", {"mode": "luma"}],
            ["dither.error_diffusion", {"algorithm": "atkinson", "palette": "1bit",
                                       "strength": 1, "pixel": 2, "serpentine": True}],
        ],
    },
    {
        "key": "facade",
        "title_en": "Amber Terminal",
        "title_ru": "Amber Terminal",
        "note_en": "Duotone + ordered dither + scanlines",
        "steps": "preset:amber_terminal",
    },
    {
        "key": "nebula",
        "title_en": "Neon Noir",
        "title_ru": "Neon Noir",
        "note_en": "Palette mapping with a pink axis",
        "steps": "preset:neon_noir",
    },
]

SHOWCASE = [
    ("error-diffusion", "portrait", "Error diffusion", "Диффузия ошибки", "Dithering",
     [["color.grayscale", {"mode": "luma"}],
      ["dither.error_diffusion", {"algorithm": "floyd_steinberg", "palette": "1bit",
                                  "strength": 1, "pixel": 1, "serpentine": True}]]),
    ("ordered-bayer", "facade", "Ordered (Bayer 4×4)", "Байер 4×4", "Dithering",
     [["dither.ordered", {"matrix": 4, "palette": "1bit"}]]),
    ("halftone-am", "portrait", "AM halftone", "AM-растр", "Halftone",
     [["halftone.am", {"cell": 6, "angle": 45, "shape": "round", "samples": 2}]]),
    ("halftone-cmyk", "facade", "CMYK halftone", "CMYK-растр", "Halftone",
     [["halftone.cmyk", {"cell": 8, "black": 0.7, "ink_limit": 300}]]),
    ("crosshatch", "portrait", "Crosshatch", "Штриховка", "Pattern",
     [["pattern.crosshatch", {"spacing": 5, "angle": 45, "thickness": 0.45, "levels": 4}]]),
    ("chars", "facade", "Character print", "Печать символами", "Pattern",
     [["pattern.chars", {"cell": 8, "contrast": 1.2}]]),
    ("crt", "facade", "CRT screen", "CRT-экран", "Retro",
     [["retro.scanlines", {"spacing": 3, "softness": 0.4}],
      ["retro.crt", {"curvature": 0.3, "bloom": 0.5, "vignette": 0.45}]]),
    ("vhs", "portrait", "VHS", "VHS", "Retro",
     [["retro.vhs", {"jitter": 5, "chroma_bleed": 6, "tracking": 0.5, "dropout": 0.2, "noise": 0.1}]]),
    ("pixel-sort", "nebula", "Pixel sort", "Pixel sort", "Glitch",
     [["glitch.pixel_sort", {"direction": "horizontal", "key": "luminance",
                             "low": 0.2, "high": 0.75, "max_length": 320}]]),
    ("duotone", "nebula", "Duotone", "Дуотон", "Color",
     [["retro.duotone", {"shadow": "#3B0F2E", "highlight": "#F7C8DA", "contrast": 1.15}]]),
]

PRESET_STRIP = ["onebit_ink", "newsprint", "amber_terminal", "riso_two_ink",
                "blueprint", "neon_noir"]


def render_steps_for(drv: Driver, spec) -> bytes:
    if isinstance(spec, str) and spec.startswith("preset:"):
        return drv.render_preset(spec.split(":", 1)[1])
    return drv.render(spec)


def main() -> int:
    manifest: dict[str, list[str]] = {"pairs": [], "showcase": [], "presets": [], "hero": []}
    with Driver() as drv:
        # ---- before / after pairs
        for item in BEFORE_AFTER:
            subject = item["key"]
            crop = crop_to(subject, PAIR_SIZE)
            drv.load_photo(crop)
            raw_before = (ASSETS / "pairs" / f"{subject}-before.webp")
            save_webp(crop.read_bytes(), raw_before, photo_like=True, quality=90)
            raw = render_steps_for(drv, item["steps"])
            after = save_webp(raw, ASSETS / "pairs" / f"{subject}-after.webp")
            manifest["pairs"].append(f"{subject}: {raw_before.name} / {after.name}")
            print(f"pair {subject}: {drv.last_render}")

        # ---- showcase cards
        for key, subject, title_en, title_ru, category, steps in SHOWCASE:
            crop = crop_to(subject, SHOWCASE_SIZE)
            drv.load_photo(crop)
            raw = drv.render(steps)
            out = save_webp(raw, ASSETS / "showcase" / f"{key}.webp")
            manifest["showcase"].append(f"{key}: {title_en} / {title_ru} / {category} / {out.name}")
            print(f"showcase {key}: {drv.last_render} -> {out.stat().st_size} bytes")

        # ---- preset strip
        crop = crop_to("facade", PRESET_SIZE)
        drv.load_photo(crop)
        for key in PRESET_STRIP:
            raw = drv.render_preset(key)
            out = save_webp(raw, ASSETS / "presets" / f"{key}.webp")
            manifest["presets"].append(f"{key}: {out.name}")
            print(f"preset {key}: {drv.last_render} -> {out.stat().st_size} bytes")

        # ---- hero artwork (facade, big)
        crop = crop_to("facade", HERO_SIZE)
        drv.load_photo(crop)
        raw = drv.render_preset("cmyk_press")
        out = save_webp(raw, ASSETS / "hero" / "hero-art.webp")
        manifest["hero"].append(out.name)
        print(f"hero: {drv.last_render} -> {out.stat().st_size} bytes")

        print("external requests:", drv.external_requests or "none")
        print("page errors:", drv.page_errors or "none")

    for key, rows in manifest.items():
        print(f"[{key}] {len(rows)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
