"""Recent project list with cached thumbnails.

The list itself lives in ``QSettings``; thumbnails are small PNG files under
``%APPDATA%/DitherStudio/thumbs``.  A missing or unwritable cache never breaks
the menu — the project simply appears without a preview.
"""

from __future__ import annotations

import hashlib
import os
from pathlib import Path

from PySide6.QtCore import QSettings

_KEY = "recent_projects"
_LIMIT = 8


def _as_list(value) -> list[str]:
    if value is None:
        return []
    if isinstance(value, str):
        return [value] if value else []
    return [str(item) for item in value]


class RecentProjects:
    def __init__(self, settings: QSettings) -> None:
        self.settings = settings

    def paths(self) -> list[str]:
        items = _as_list(self.settings.value(_KEY))
        unique: list[str] = []
        for item in items:
            if item not in unique:
                unique.append(item)
        return unique[:_LIMIT]

    def existing(self) -> list[Path]:
        return [Path(item) for item in self.paths() if Path(item).is_file()]

    def add(self, path: str | Path) -> None:
        value = str(Path(path).resolve())
        items = [item for item in self.paths() if item != value]
        items.insert(0, value)
        self.settings.setValue(_KEY, items[:_LIMIT])

    def remove(self, path: str | Path) -> None:
        value = str(Path(path).resolve())
        self.settings.setValue(_KEY, [item for item in self.paths() if item != value])

    def clear(self) -> None:
        self.settings.setValue(_KEY, [])
        directory = thumbnails_dir()
        if directory is not None:
            for item in directory.glob("*.png"):
                try:
                    item.unlink()
                except OSError:
                    continue

    # -- thumbnails --------------------------------------------------------
    def thumbnail(self, path: str | Path) -> Path | None:
        directory = thumbnails_dir()
        if directory is None:
            return None
        candidate = directory / f"{_digest(path)}.png"
        return candidate if candidate.is_file() else None

    def store_thumbnail(self, path: str | Path, png: bytes | None) -> Path | None:
        if not png:
            return None
        directory = thumbnails_dir()
        if directory is None:
            return None
        target = directory / f"{_digest(path)}.png"
        try:
            tmp = target.with_suffix(".tmp")
            tmp.write_bytes(png)
            os.replace(tmp, target)
        except OSError:
            return None
        return target


def _digest(path: str | Path) -> str:
    return hashlib.sha1(str(Path(path).resolve()).encode("utf-8")).hexdigest()[:16]


def thumbnails_dir() -> Path | None:
    override = os.environ.get("DITHERSTUDIO_THUMBS_DIR")
    if override:
        path = Path(override)
    elif os.environ.get("APPDATA"):
        path = Path(os.environ["APPDATA"]) / "DitherStudio" / "thumbs" / "projects"
    else:
        path = Path.home() / ".ditherstudio" / "thumbs" / "projects"
    try:
        path.mkdir(parents=True, exist_ok=True)
    except OSError:
        return None
    return path
