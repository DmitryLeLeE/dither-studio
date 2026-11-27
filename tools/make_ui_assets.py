"""Generate tiny UI assets (spinbox arrows) with anti-aliasing."""

from __future__ import annotations

from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "ditherstudio" / "gui" / "assets"


def make_arrow(path: Path, up: bool) -> None:
    scale = 8
    width, height = 12, 8
    image = Image.new("RGBA", (width * scale, height * scale), (0, 0, 0, 0))
    draw = ImageDraw.Draw(image)
    if up:
        points = [(2, 6), (6, 2), (10, 6)]
    else:
        points = [(2, 2), (6, 6), (10, 2)]
    draw.polygon([(x * scale, y * scale) for x, y in points], fill=(222, 227, 236, 255))
    image = image.resize((width, height), Image.Resampling.LANCZOS)
    image.save(path)


def main() -> int:
    OUT.mkdir(parents=True, exist_ok=True)
    make_arrow(OUT / "arrow_up.png", True)
    make_arrow(OUT / "arrow_down.png", False)
    print(f"written {OUT}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
