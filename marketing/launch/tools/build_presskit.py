"""Assemble the press kit folder from the production assets.

press-kit/
  logos/            icon, avatar, lockups (built by build_covers.py)
  screenshots/      real interface screenshots (EN), product artwork at press size
  social-preview/   GitHub 1280x640, OG 1200x630, card 1200x630
  README.md         description, links, usage rules (written by hand)
"""

from __future__ import annotations

import shutil
from pathlib import Path

from PIL import Image

LAUNCH = Path(__file__).resolve().parents[1]
ASSETS = LAUNCH / "assets"
KIT = LAUNCH / "press-kit"

SHOTS = [
    ("app-main-en.webp", "web-main.webp", "Web app: library, pipeline, step inspector"),
    ("app-presets-en.webp", "web-presets.webp", "Web app: 32 presets rendered on your frame"),
    ("app-mask-en.webp", "web-mask.webp", "Web app: mask limits an effect to one area"),
    ("app-compare-en.webp", "web-compare.webp", "Web app: before/after and difference mode"),
    ("app-export-en.webp", "web-export.webp", "Web app: export dialog with format matrix"),
    ("app-mobile-en.webp", "web-mobile.webp", "Web app: mobile layout 390x844"),
    ("windows-app.webp", "windows-app.webp", "Windows build 1.1.0 (real PySide6 screenshot)"),
]

ART = [
    ("pairs/portrait-before.webp", "art-portrait-before.png"),
    ("pairs/portrait-after.webp", "art-portrait-after.png"),
    ("pairs/facade-before.webp", "art-facade-before.png"),
    ("pairs/facade-after.webp", "art-facade-after.png"),
    ("pairs/nebula-before.webp", "art-nebula-before.png"),
    ("pairs/nebula-after.webp", "art-nebula-after.png"),
    ("hero/hero-amber.webp", "art-amber-terminal.png"),
]


def main() -> int:
    shots = KIT / "screenshots"
    shots.mkdir(parents=True, exist_ok=True)
    for source, target, _caption in SHOTS:
        src = ASSETS / "ui" / source
        if not src.exists():
            print(f"missing {src}")
            continue
        shutil.copy2(src, shots / target)
        print(f"screenshots/{target} {src.stat().st_size // 1024} KB")

    for source, target in ART:
        src = ASSETS / source
        if not src.exists():
            print(f"missing {src}")
            continue
        with Image.open(src) as im:
            im.convert("RGB").save(shots / target, "PNG", optimize=True)
        print(f"screenshots/{target} {(shots / target).stat().st_size // 1024} KB")

    total = sum(path.stat().st_size for path in KIT.rglob("*") if path.is_file())
    print(f"press-kit: {total // 1024} KB total")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
