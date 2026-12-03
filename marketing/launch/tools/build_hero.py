"""Render the hero artwork at 4:3 for the launch page (character print on a photo)."""

from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from build_assets import crop_to, save_webp  # noqa: E402
from ds_driver import ROOT, Driver  # noqa: E402

LAUNCH = ROOT / "marketing" / "launch"
ASSETS = LAUNCH / "assets"


def main() -> int:
    with Driver() as drv:
        crop = crop_to("facade", (1200, 900))
        drv.load_photo(crop)
        variants = {
            "hero-chars": [["pattern.chars", {"cell": 9, "contrast": 1.15}]],
            "hero-amber": "preset:amber_terminal",
            "hero-crosshatch": [["pattern.crosshatch", {"spacing": 6, "thickness": 0.45,
                                                        "levels": 4}]],
        }
        for name, steps in variants.items():
            raw = (drv.render_preset(steps.split(":", 1)[1]) if isinstance(steps, str)
                   else drv.render(steps))
            out = save_webp(raw, ASSETS / "hero" / f"{name}.webp")
            print(f"{out.name}: {out.stat().st_size // 1024} KB")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
