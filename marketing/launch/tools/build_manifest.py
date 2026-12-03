"""Manifest of the marketing deliverables: size, sha256, dimensions for media.

Skips the working cache (`.cache/`) on purpose: it holds hundreds of megabytes of
intermediate frames that are rebuilt from the scripts in `tools/`.
"""

from __future__ import annotations

import hashlib
import json
from pathlib import Path

from PIL import Image

LAUNCH = Path(__file__).resolve().parents[1]
OUT = LAUNCH / "qa" / "ASSETS.json"
SKIP_DIRS = {".cache", "qa", "__pycache__", ".tmp"}
# these two regenerate or verify the manifest itself: listing them would make the
# manifest change every time they are edited
SKIP_FILES = {"tools/build_manifest.py", "tools/check_marketing.py"}
MEDIA_EXT = {".png", ".webp", ".jpg", ".jpeg", ".gif", ".mp4"}


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1 << 20), b""):
            digest.update(chunk)
    return digest.hexdigest()


def describe(path: Path) -> dict:
    entry = {"path": str(path.relative_to(LAUNCH)).replace("\\", "/"),
             "bytes": path.stat().st_size, "sha256": sha256(path)}
    if path.suffix.lower() in MEDIA_EXT:
        if path.suffix.lower() == ".mp4":
            entry["kind"] = "video"
        else:
            try:
                with Image.open(path) as im:
                    entry["width"], entry["height"] = im.size
                    entry["kind"] = "animation" if path.suffix.lower() == ".gif" else "image"
                    if path.suffix.lower() == ".gif":
                        entry["frames"] = getattr(im, "n_frames", 1)
            except Exception:  # noqa: BLE001
                entry["kind"] = "unknown"
    return entry


def main() -> int:
    files = []
    for path in sorted(LAUNCH.rglob("*")):
        if not path.is_file():
            continue
        relative = path.relative_to(LAUNCH).parts
        if relative[0] in SKIP_DIRS or any(part in SKIP_DIRS for part in relative[:-1]):
            continue
        if path.relative_to(LAUNCH).as_posix() in SKIP_FILES:
            continue
        files.append(describe(path))
    data = {"root": "marketing/launch", "files": files,
            "total_bytes": sum(item["bytes"] for item in files),
            "count": len(files)}
    OUT.write_text(json.dumps(data, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"{OUT.relative_to(LAUNCH)}: {data['count']} files, "
          f"{data['total_bytes'] / 1048576:.1f} MB")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
