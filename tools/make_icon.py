"""Generate the Windows application icon (ICO + PNG) from code."""

from __future__ import annotations

from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "ditherstudio" / "assets"


def build_icon(size: int = 1024) -> Image.Image:
    image = Image.new("RGB", (size, size), "#2A151E")
    draw = ImageDraw.Draw(image)
    steps = 16
    step = size // steps
    gap = max(1, step // 12)
    for row in range(steps):
        for column in range(steps):
            value = (column + row) / (2.0 * steps)
            threshold = ((column * 3 + row * 7) % 16) / 16.0
            on = value + 0.2 > threshold
            color = "#E86A9A" if on else "#4A2733"
            x = column * step + gap
            y = row * step + gap
            draw.rectangle([x, y, x + step - 2 * gap, y + step - 2 * gap], fill=color)
    border = max(2, size // 48)
    draw.rectangle(
        [border // 2, border // 2, size - 1 - border // 2, size - 1 - border // 2],
        outline="#E86A9A",
        width=border,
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
