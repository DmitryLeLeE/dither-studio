"""Exploration pass: render every preset and every effect on each source photo.

Output goes to marketing/launch/.cache/explore/ as labelled contact sheets, so
that the visual direction is chosen from real rendered results, not from guesses.
"""

from __future__ import annotations

import io
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

sys.path.insert(0, str(Path(__file__).resolve().parent))
from ds_driver import CACHE, ROOT, Driver, save_png  # noqa: E402

PHOTOS = ["nebula-hubble-pdm.jpg", "facade-cc0.jpg", "portrait-cc0.jpg"]
OUT = CACHE / "explore"
TILE = 260
COLS = 8
FONT = ImageFont.truetype(r"C:\Windows\Fonts\arial.ttf", 13)
FONT_SMALL = ImageFont.truetype(r"C:\Windows\Fonts\arial.ttf", 11)


def contact_sheet(items: list[tuple[str, str, bytes]], title: str, path: Path) -> Path:
    rows = (len(items) + COLS - 1) // COLS
    pad, label_h = 8, 34
    cell_w = TILE + pad * 2
    cell_h = TILE + label_h + pad * 2
    sheet = Image.new("RGB", (cell_w * COLS, cell_h * rows + 44), (18, 16, 20))
    draw = ImageDraw.Draw(sheet)
    draw.text((12, 12), title, fill=(244, 208, 224), font=FONT)
    for index, (key, label, raw) in enumerate(items):
        col, row = index % COLS, index // COLS
        x0, y0 = col * cell_w, row * cell_h + 44
        with Image.open(io.BytesIO(raw)) as im:
            im = im.convert("RGB")
            im.thumbnail((TILE, TILE), Image.LANCZOS)
            sheet.paste(im, (x0 + pad + (TILE - im.width) // 2, y0 + pad + (TILE - im.height) // 2))
        draw.text((x0 + pad, y0 + pad + TILE + 4), label[:34], fill=(226, 226, 232), font=FONT_SMALL)
        draw.text((x0 + pad, y0 + pad + TILE + 18), key[:40], fill=(150, 146, 158), font=FONT_SMALL)
    path.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(path)
    return path


def main() -> int:
    presets = [
        ("onebit_ink", "1-Bit Ink"), ("gameboy_camera", "Game Boy Camera"),
        ("newsprint", "Newsprint 45"), ("cmyk_press", "CMYK Press"),
        ("cga_title", "CGA Title"), ("vhs_1987", "VHS 1987"),
        ("datamosh", "Datamosh"), ("blue_etch", "Blue Noise Etch"),
        ("riso_two_ink", "Riso Two Ink"), ("crt_arcade", "CRT Arcade"),
        ("amber_terminal", "Amber Terminal"), ("jpeg_damage", "JPEG Damage"),
        ("portra_film", "Portra 400"), ("super8", "Super 8"),
        ("neon_noir", "Neon Noir"), ("photocopy", "Photocopy"),
        ("riso_pink", "Riso Pink"), ("thermal_cam", "Thermal Cam"),
        ("blueprint", "Blueprint"), ("newsprint_fine", "Newsprint Fine"),
        ("laser_print", "Laser Print"), ("thermal_fax", "Thermal Fax"),
        ("fax_dither", "Fax Dither"), ("cyanotype", "Cyanotype"),
        ("sepia_print", "Sepia Print"), ("pen_hatch", "Pen Hatch"),
        ("ascii_terminal", "ASCII Terminal"), ("stencil", "Stencil"),
        ("gameboy_pocket", "Game Boy Pocket"), ("vhs_tracking", "VHS Tracking"),
        ("scope_film", "Scope Film"), ("c64", "Commodore 64"),
    ]
    effect_keys = [
        "dither.error_diffusion", "dither.ordered", "dither.blue_noise", "dither.threshold",
        "dither.random", "halftone.am", "halftone.cmyk", "halftone.riso", "halftone.fm",
        "halftone.shape_designer", "pattern.chars", "pattern.crosshatch", "retro.scanlines",
        "retro.crt", "retro.vhs", "retro.lcd", "retro.film", "retro.crt_mask",
        "retro.chromatic", "retro.vignette", "retro.posterize", "retro.duotone",
        "retro.pixelate", "glitch.slice", "glitch.block_displace", "glitch.channel_shift",
        "glitch.noise", "glitch.pixel_sort", "glitch.datamosh", "glitch.jpeg",
        "color.grayscale", "color.levels", "color.tone", "color.palette", "distort.wave",
    ]
    with Driver() as drv:
        rendered_presets = {k: v for k, v in [("x", 1)]}
        del rendered_presets
        for photo in PHOTOS:
            drv.load_photo(ROOT / "marketing" / "launch" / "source-photos" / photo, max_px=900)
            print(f"--- {photo}")
            items = []
            for key, label in presets:
                raw = drv.render_preset(key)
                save_png(raw, OUT / "raw" / f"{Path(photo).stem}-preset-{key}.png")
                items.append((key, label, raw))
            contact_sheet(items, f"PRESETS on {photo}", OUT / f"presets-{Path(photo).stem}.png")
            print(f"  presets: {len(items)}")

            items = []
            for key in effect_keys:
                raw = drv.render([{"effect": key, "params": {}}])
                save_png(raw, OUT / "raw" / f"{Path(photo).stem}-effect-{key.replace('.', '_')}.png")
                items.append((key, key.split(".")[1], raw))
            contact_sheet(items, f"EFFECTS (defaults) on {photo}", OUT / f"effects-{Path(photo).stem}.png")
            print(f"  effects: {len(items)}")
        print("external requests:", drv.external_requests or "none")
        print("page errors:", drv.page_errors or "none")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
