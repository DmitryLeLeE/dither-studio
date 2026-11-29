"""Generate tiny theme-aware UI assets (combo arrows, check marks).

The colours come from ``ditherstudio.gui.theme.THEMES`` so a theme change and
its assets cannot drift apart.  Run after changing theme tokens:

    .\\.venv\\Scripts\\python.exe tools\\make_ui_assets.py
"""

from __future__ import annotations

import sys
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "ditherstudio" / "gui" / "assets"
sys.path.insert(0, str(ROOT))

from ditherstudio.gui.theme import DEFAULT_THEME, THEMES  # noqa: E402


def _rgb(color: str) -> tuple[int, int, int]:
    value = color.lstrip("#")
    return tuple(int(value[i : i + 2], 16) for i in (0, 2, 4))  # type: ignore[return-value]


def make_arrow(path: Path, color: str, up: bool) -> None:
    scale = 4
    width, height = 20, 14
    image = Image.new("RGBA", (width * scale, height * scale), (0, 0, 0, 0))
    draw = ImageDraw.Draw(image)
    if up:
        points = [(4, 10), (10, 4), (16, 10)]
    else:
        points = [(4, 4), (10, 10), (16, 4)]
    draw.polygon([(x * scale, y * scale) for x, y in points], fill=(*_rgb(color), 255))
    image = image.resize((width, height), Image.Resampling.LANCZOS)
    image.save(path)


def make_check(path: Path, color: str) -> None:
    scale = 4
    width, height = 16, 16
    image = Image.new("RGBA", (width * scale, height * scale), (0, 0, 0, 0))
    draw = ImageDraw.Draw(image)
    points = [(3.5, 8.5), (6.8, 11.8), (12.5, 4.8)]
    draw.line(
        [(x * scale, y * scale) for x, y in points],
        fill=(*_rgb(color), 255),
        width=int(2.2 * scale),
        joint="curve",
    )
    image = image.resize((width, height), Image.Resampling.LANCZOS)
    image.save(path)


def main() -> int:
    OUT.mkdir(parents=True, exist_ok=True)
    for key, tokens in THEMES.items():
        make_arrow(OUT / f"arrow_up_{key}.png", tokens["faint"], up=True)
        make_arrow(OUT / f"arrow_down_{key}.png", tokens["faint"], up=False)
        make_check(OUT / f"check_{key}.png", tokens["on_accent"])
        print(f"{key}: arrows + check")
    # Backwards-compatible neutral assets for any old references.
    neutral = THEMES[DEFAULT_THEME]
    make_arrow(OUT / "arrow_up.png", neutral["faint"], up=True)
    make_arrow(OUT / "arrow_down.png", neutral["faint"], up=False)
    print(f"written {OUT}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
