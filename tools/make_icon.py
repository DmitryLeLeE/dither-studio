"""Generate the Windows application icon (ICO + PNG) from code.

The mark is a chunky pixel heart: six columns, five rows, rose on a warm
cream tile.  The square pixels keep the dithering idea readable at 16 px,
while the rounded tile and the heart make it friendly rather than technical.
"""

from __future__ import annotations

from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "ditherstudio" / "assets"

HEART = (
    ".##.##",
    "######",
    "######",
    ".####.",
    "..##..",
)
TILE = "#FFF6F8"
MAIN = "#D94A7C"
HIGHLIGHT = "#F58AAF"
SHADE = "#B83461"


def build_icon(size: int = 1024) -> Image.Image:
    image = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    draw = ImageDraw.Draw(image)

    radius = max(3, int(size * 0.22))
    border = max(1, size // 128)
    draw.rounded_rectangle(
        [0, 0, size - 1, size - 1],
        radius=radius,
        fill=TILE,
        outline="#F0C3D2",
        width=border,
    )

    cell = max(1, int(size * 0.74 / 6))
    gap = max(0, int(cell * 0.045))
    heart_w = cell * 6
    heart_h = cell * 5
    left = (size - heart_w) // 2
    top = (size - heart_h) // 2

    for row, line in enumerate(HEART):
        for column, mark in enumerate(line):
            if mark != "#":
                continue
            if row == 0 and column in (1, 2):
                color = HIGHLIGHT
            elif row == 4:
                color = SHADE
            elif row == 1 and column == 0:
                color = HIGHLIGHT
            else:
                color = MAIN
            x = left + column * cell + gap // 2
            y = top + row * cell + gap // 2
            draw.rounded_rectangle(
                [x, y, x + cell - 1 - gap, y + cell - 1 - gap],
                radius=max(1, cell // 12),
                fill=color,
            )

    return image


def main() -> int:
    OUT.mkdir(parents=True, exist_ok=True)
    icon = build_icon()
    icon.save(OUT / "icon.png")
    icon.save(
        OUT / "icon.ico",
        sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)],
    )
    print(f"written {OUT / 'icon.ico'}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
