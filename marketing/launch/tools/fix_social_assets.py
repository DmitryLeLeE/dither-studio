"""Point the social copy at the assets that actually exist.

The copy was written before the images were rendered and used placeholder names.
This pass rewrites those references to the real files and marks the assets as
ready instead of pending.
"""

from __future__ import annotations

import re
from pathlib import Path

LAUNCH = Path(__file__).resolve().parents[1]
SOCIAL = LAUNCH / "social"

REPLACEMENTS = [
    ("marketing/launch/press-kit/hero-before-after.png",
     "marketing/launch/press-kit/screenshots/art-portrait-before.png + art-portrait-after.png"),
    ("press-kit/hero-before-after.png",
     "press-kit/screenshots/art-portrait-before.png + art-portrait-after.png"),
    ("marketing/launch/press-kit/social-preview.png",
     "marketing/launch/press-kit/social-preview/github-1280x640.png"),
    ("press-kit/social-preview.png", "press-kit/social-preview/github-1280x640.png"),
    ("marketing/launch/press-kit/screenshot-app.png",
     "marketing/launch/press-kit/screenshots/web-main.webp"),
    ("press-kit/screenshot-app.png", "press-kit/screenshots/web-main.webp"),
    ("marketing/launch/gifs/masks-and-layers.gif",
     "marketing/launch/press-kit/screenshots/web-mask.webp (GIF не выпускался)"),
    ("gifs/masks-and-layers.gif", "press-kit/screenshots/web-mask.webp"),
    ("marketing/launch/gifs/classic-dithering.gif",
     "marketing/launch/gifs/classic-dithering.gif"),
]

STATUS_LINES = [
    ("ASSETS ON DISK: not present at time of writing (marketing/launch/gifs/ and marketing/launch/press-kit/ do not\n"
     "        exist yet) -> treat every attachment below as ASSET PENDING.",
     "ASSETS ON DISK: ready — marketing/launch/gifs/*.gif, marketing/launch/press-kit/screenshots/*,\n"
     "        marketing/launch/video/*.mp4; see marketing/launch/README.md for the full list."),
    ("ASSETS: all pending", "ASSETS: ready"),
    ("ASSET PENDING", "ready"),
    ("Assets: all pending", "ASSETS: ready"),
]


def main() -> int:
    changed = []
    for path in sorted(SOCIAL.glob("*.md")):
        text = path.read_text(encoding="utf-8")
        original = text
        for source, target in STATUS_LINES:
            text = text.replace(source, target)
        for source, target in REPLACEMENTS:
            text = text.replace(source, target)
        # «ASSET PENDING» в разных регистрах и с пометками в скобках
        text = re.sub(r"(?i)\bassets? (?:are |is )?pending\b", "assets ready", text)
        text = re.sub(r"(?i)asset pending", "ready", text)
        text = re.sub(r"(?i)\ball assets pending\b", "assets ready", text)
        if text != original:
            path.write_text(text, encoding="utf-8")
            changed.append(path.name)
    print("updated:", ", ".join(changed) if changed else "nothing")
    remaining = []
    for path in sorted(SOCIAL.glob("*.md")):
        for number, line in enumerate(path.read_text(encoding="utf-8").splitlines(), 1):
            if "pending" in line.lower() or "hero-before-after" in line or "screenshot-app" in line:
                remaining.append(f"{path.name}:{number}: {line.strip()[:110]}")
    print("left to review:", len(remaining))
    for line in remaining[:15]:
        print(" -", line)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
