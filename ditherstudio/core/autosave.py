"""Crash recovery: periodic project snapshots outside the user's project.

Each snapshot is a normal ``.dstudio`` archive plus a small JSON sidecar, so a
recovered file can also be opened by hand.  The directory is configurable with
``DITHERSTUDIO_AUTOSAVE_DIR`` (tests and portable installs use it); otherwise
it lives under ``%APPDATA%/DitherStudio/autosave``.

Nothing here touches the user's project file: a broken autosave must never
corrupt a saved project.
"""

from __future__ import annotations

import hashlib
import json
import os
from dataclasses import dataclass
from datetime import datetime, timedelta
from pathlib import Path

from .errors import ProjectError
from .project import Project

AUTOSAVE_VERSION = 1


@dataclass(frozen=True)
class AutosaveInfo:
    key: str
    archive: Path
    sidecar: Path
    saved_at: datetime
    project_path: str | None
    image_name: str | None
    steps: int

    @property
    def display_name(self) -> str:
        if self.project_path:
            return Path(self.project_path).name
        if self.image_name:
            return self.image_name
        return "Без имени"


def autosave_dir() -> Path:
    override = os.environ.get("DITHERSTUDIO_AUTOSAVE_DIR")
    candidates = []
    if override:
        candidates.append(Path(override))
    appdata = os.environ.get("APPDATA")
    if appdata:
        candidates.append(Path(appdata) / "DitherStudio" / "autosave")
    candidates.append(Path.home() / ".ditherstudio" / "autosave")
    last: OSError | None = None
    for path in candidates:
        try:
            path.mkdir(parents=True, exist_ok=True)
            return path
        except OSError as exc:
            last = exc
    raise OSError(f"Не удалось создать папку автосохранения: {last}")


def autosave_key(project_path: str | Path | None) -> str:
    value = str(Path(project_path).resolve()) if project_path else "untitled"
    return hashlib.sha1(value.encode("utf-8")).hexdigest()[:16]


def write_autosave(
    project: Project,
    *,
    project_path: str | Path | None,
    image_name: str | None,
    thumbnail_png: bytes | None = None,
    source_path: str | Path | None = None,
    source_bytes: bytes | None = None,
    source_name: str | None = None,
) -> AutosaveInfo | None:
    """Write one snapshot atomically; returns ``None`` when storage is unavailable."""

    try:
        directory = autosave_dir()
    except OSError:
        return None
    key = autosave_key(project_path)
    archive = directory / f"{key}.dstudio"
    sidecar = directory / f"{key}.json"
    saved_at = datetime.now()
    try:
        project.save(
            archive,
            source_path=source_path,
            source_bytes=source_bytes,
            source_name=source_name,
            thumbnail_png=thumbnail_png,
            overwrite=True,
        )
        payload = {
            "version": AUTOSAVE_VERSION,
            "key": key,
            "saved_at": saved_at.isoformat(timespec="seconds"),
            "project_path": str(project_path) if project_path else None,
            "image_name": image_name,
            "steps": len(project.pipeline),
        }
        tmp = sidecar.with_suffix(".tmp")
        tmp.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
        os.replace(tmp, sidecar)
    except (OSError, ProjectError):
        try:
            archive.unlink(missing_ok=True)
            sidecar.unlink(missing_ok=True)
        except OSError:
            pass
        return None
    return AutosaveInfo(
        key=key,
        archive=archive,
        sidecar=sidecar,
        saved_at=saved_at,
        project_path=str(project_path) if project_path else None,
        image_name=image_name,
        steps=len(project.pipeline),
    )


def list_autosaves() -> list[AutosaveInfo]:
    try:
        directory = autosave_dir()
    except OSError:
        return []
    result: list[AutosaveInfo] = []
    for sidecar in directory.glob("*.json"):
        try:
            data = json.loads(sidecar.read_text(encoding="utf-8"))
            if data.get("version") != AUTOSAVE_VERSION:
                continue
            archive = sidecar.with_suffix(".dstudio")
            if not archive.is_file():
                continue
            saved_at = datetime.fromisoformat(str(data["saved_at"]))
            result.append(
                AutosaveInfo(
                    key=str(data.get("key") or sidecar.stem),
                    archive=archive,
                    sidecar=sidecar,
                    saved_at=saved_at,
                    project_path=data.get("project_path"),
                    image_name=data.get("image_name"),
                    steps=int(data.get("steps") or 0),
                )
            )
        except (OSError, ValueError, KeyError, TypeError):
            continue
    return sorted(result, key=lambda item: item.saved_at, reverse=True)


def latest_autosave(*, not_older_than: timedelta | None = None) -> AutosaveInfo | None:
    items = list_autosaves()
    if not items:
        return None
    latest = items[0]
    if not_older_than is not None and datetime.now() - latest.saved_at > not_older_than:
        return None
    return latest


def discard_autosave(key: str | None = None) -> None:
    """Remove one snapshot (by key) or every snapshot when ``key`` is None."""

    try:
        directory = autosave_dir()
    except OSError:
        return
    sidecars = [directory / f"{key}.json"] if key else list(directory.glob("*.json"))
    for sidecar in sidecars:
        try:
            sidecar.unlink(missing_ok=True)
            sidecar.with_suffix(".dstudio").unlink(missing_ok=True)
        except OSError:
            continue
