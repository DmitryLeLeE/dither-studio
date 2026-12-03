"""Build the animated GIF set from real Dither Studio renders.

Every frame is a render of the product's own web build; the only thing added is
a caption strip with the effect name. Nothing is drawn by hand.

Output: marketing/launch/gifs/*.gif + key stills in marketing/launch/gifs/stills/
"""

from __future__ import annotations

import sys
from io import BytesIO
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

sys.path.insert(0, str(Path(__file__).resolve().parent))
from ds_driver import ROOT, Driver  # noqa: E402

LAUNCH = ROOT / "marketing" / "launch"
GIFS = LAUNCH / "gifs"
STILLS = GIFS / "stills"

W, H = 720, 540
BAR = 56
INK = (31, 21, 25)
CREAM = (247, 220, 230)
PINK = (230, 122, 160)
FONT_TITLE = ImageFont.truetype(r"C:\Windows\Fonts\arialbd.ttf", 24)
FONT_SMALL = ImageFont.truetype(r"C:\Windows\Fonts\arialbd.ttf", 15)

CROPS = LAUNCH / ".cache" / "gifs"


def crop_for(subject: str, size: tuple[int, int]) -> Path:
    from build_assets import crop_to

    CROPS.mkdir(parents=True, exist_ok=True)
    src = crop_to(subject, size)
    dst = CROPS / f"{subject}-{size[0]}x{size[1]}.jpg"
    if not dst.exists():
        dst.write_bytes(src.read_bytes())
    return dst


def compose(raw_png: bytes, caption: str, sub: str = "") -> Image.Image:
    with Image.open(BytesIO(raw_png)) as im:
        frame = im.convert("RGB").resize((W, H), Image.LANCZOS)
    canvas = Image.new("RGB", (W, H + BAR), INK)
    canvas.paste(frame, (0, 0))
    draw = ImageDraw.Draw(canvas)
    draw.text((18, H + 8), caption, fill=CREAM, font=FONT_TITLE)
    right = "Dither Studio"
    width = draw.textlength(right, font=FONT_SMALL)
    draw.text((W - 18 - width, H + 18), right, fill=PINK, font=FONT_SMALL)
    if sub:
        sub_width = draw.textlength(sub, font=FONT_SMALL)
        draw.text((W - 18 - width - 16 - sub_width, H + 18), sub, fill=(190, 170, 180),
                  font=FONT_SMALL)
    return canvas


def save_gif(frames: list[Image.Image], durations: list[int], path: Path,
             colors: int = 96) -> Path:
    path.parent.mkdir(parents=True, exist_ok=True)
    paletted = [
        frame.convert("P", palette=Image.ADAPTIVE, colors=colors, dither=Image.NONE)
        for frame in frames
    ]
    paletted[0].save(
        path,
        save_all=True,
        append_images=paletted[1:],
        duration=durations,
        loop=0,
        optimize=True,
        disposal=2,
    )
    return path


def ordered(matrix: int, pixel: int = 2, palette: str = "1bit", colors: int = 16) -> list:
    params = {"matrix": matrix, "palette": palette, "pixel": pixel}
    if palette == "adaptive":
        params["colors"] = colors
    return [["dither.ordered", params]]


def diffusion(algorithm: str, pixel: int = 2) -> list:
    return [
        ["color.grayscale", {"mode": "luma"}],
        ["dither.error_diffusion", {"algorithm": algorithm, "palette": "1bit",
                                    "strength": 1, "pixel": pixel, "serpentine": True}],
    ]


def _as_png(photo: Path) -> bytes:
    buffer = BytesIO()
    with Image.open(photo) as im:
        im.convert("RGB").save(buffer, "PNG")
    return buffer.getvalue()


def render_frame(drv: Driver, photo: Path, steps) -> bytes:
    if steps is None:
        return _as_png(photo)
    if isinstance(steps, str):
        return drv.render_preset(steps.split(":", 1)[1])
    return drv.render(steps)


def build_sequence(drv: Driver, subject: str, sequence, name: str,
                   still_index: int, still_name: str, made: list[Path]) -> None:
    photo = crop_for(subject, (W, H))
    drv.load_photo(photo)
    frames, durations = [], []
    for caption, steps, duration, sub in sequence:
        raw = render_frame(drv, photo, steps)
        frames.append(compose(raw, caption, sub))
        durations.append(duration)
    made.append(save_gif(frames, durations, GIFS / name))
    frames[still_index].save(STILLS / still_name)


def main() -> int:
    GIFS.mkdir(parents=True, exist_ok=True)
    STILLS.mkdir(parents=True, exist_ok=True)
    made: list[Path] = []
    with Driver(viewport=(1600, 1000), dpr=1.0) as drv:
        build_sequence(
            drv, "portrait",
            [
                ("Original photo", None, 900, "before"),
                ("Bayer 4×4", ordered(4), 750, "ordered dithering"),
                ("Bayer 8×8", ordered(8), 750, "ordered dithering"),
                ("Bayer 16×16", ordered(16), 750, "ordered dithering"),
                ("Floyd–Steinberg", diffusion("floyd_steinberg"), 800, "error diffusion"),
                ("Atkinson", diffusion("atkinson"), 800, "error diffusion"),
                ("Riemersma curve", diffusion("riemersma"), 800, "error diffusion"),
                ("Original photo", None, 700, "before"),
            ],
            "classic-dithering.gif", 4, "dithering-floyd.png", made,
        )

        build_sequence(
            drv, "nebula",
            [
                ("Original photo", None, 900, "same frame"),
                ("Riso two inks", "preset:riso_two_ink", 850, "halftone"),
                ("Pixel sort", [["glitch.pixel_sort", {"direction": "horizontal", "key": "luminance",
                                                       "low": 0.2, "high": 0.75, "max_length": 320}]],
                 850, "glitch"),
                ("Neon Noir", "preset:neon_noir", 850, "preset"),
                ("Blue noise etching", "preset:blue_etch", 850, "dithering"),
                ("Original photo", None, 800, "same frame"),
            ],
            "effects-comparison.gif", 1, "effects-riso.png", made,
        )

        build_sequence(
            drv, "facade",
            [
                ("Bayer 8×8 · pixel 1", ordered(8, 1), 750, "pixel scale"),
                ("Bayer 8×8 · pixel 2", ordered(8, 2), 750, "pixel scale"),
                ("Bayer 8×8 · pixel 3", ordered(8, 3), 750, "pixel scale"),
                ("Bayer 4×4 · pixel 3", ordered(4, 3), 750, "matrix size"),
                ("Bayer 16×16 · pixel 3", ordered(16, 3), 750, "matrix size"),
                ("8 colours", ordered(8, 2, "adaptive", 8), 750, "palette size"),
                ("2 colours", ordered(8, 2, "adaptive", 2), 750, "palette size"),
            ],
            "creative-workflow.gif", 5, "workflow-final.png", made,
        )

        build_sequence(
            drv, "facade",
            [
                ("1-Bit Ink", "preset:onebit_ink", 700, "preset"),
                ("Newsprint 45°", "preset:newsprint", 700, "preset"),
                ("Amber Terminal", "preset:amber_terminal", 700, "preset"),
                ("Riso Two Ink", "preset:riso_two_ink", 700, "preset"),
                ("Blueprint", "preset:blueprint", 700, "preset"),
                ("Thermal Camera", "preset:thermal_cam", 700, "preset"),
                ("VHS 1987", "preset:vhs_1987", 700, "preset"),
                ("Neon Noir", "preset:neon_noir", 700, "preset"),
            ],
            "presets-flicker.gif", 2, "presets-onebit.png", made,
        )

        print("external requests:", drv.external_requests or "none")
        print("page errors:", drv.page_errors or "none")

    for path in made:
        print(f"{path.name}: {path.stat().st_size // 1024} KB")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
