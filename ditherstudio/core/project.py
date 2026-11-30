"""Project files: an embeddable image, pipeline, tint and view settings.

Format version 2 is a ZIP container::

    project.dstudio
      manifest.json
      source/<original name>
      previews/thumbnail.png   (optional)
      metadata/source.json

The image is embedded byte-for-byte, so a project opens on another computer
without the original file.  Version 1 (plain JSON with an image path) is still
read; saving always upgrades to version 2.  Archives are validated: entries
with absolute paths or ``..`` are refused and the uncompressed size is capped.
"""

from __future__ import annotations

import hashlib
import io
import json
import os
import zipfile
from dataclasses import dataclass, field
from datetime import datetime
from pathlib import Path, PurePosixPath
from typing import Any, Mapping

from .errors import ProjectError
from .mask import StepMask
from .pipeline import Pipeline
from .tint import Tint
from ..version import APP_NAME, PROJECT_FORMAT_VERSION, __version__

PROJECT_FORMAT = "ditherstudio.project"

#: Hard ceiling for an embedded original image (200 MB) and the manifest.
MAX_SOURCE_BYTES = 200 * 1024 * 1024
MAX_MANIFEST_BYTES = 2 * 1024 * 1024
MAX_THUMBNAIL_BYTES = 4 * 1024 * 1024

_ALLOWED_ROOTS = {"manifest.json", "source", "previews", "metadata"}


def _now() -> str:
    return datetime.now().isoformat(timespec="seconds")


def _safe_name(name: str) -> str:
    """Return a flat file name that cannot escape ``source/``."""

    candidate = PurePosixPath(str(name).replace("\\", "/")).name
    cleaned = "".join(ch for ch in candidate if ch.isalnum() or ch in "._- ()[]")
    return cleaned or "image.png"


def _safe_member(name: str) -> bool:
    path = PurePosixPath(name)
    if path.is_absolute() or ".." in path.parts or "\\" in name:
        return False
    return bool(path.parts) and path.parts[0] in _ALLOWED_ROOTS


@dataclass
class Project:
    pipeline: Pipeline = field(default_factory=Pipeline)
    image_path: str | None = None
    preview_max: int = 1600
    notes: str = ""
    path: str | None = None
    tint: Tint = field(default_factory=Tint)
    created: str = ""
    #: One mask for the whole pipeline (web calls it the canvas mask).
    global_mask: StepMask | None = None
    global_mask_enabled: bool = False
    #: Embedded original bytes for version 2 projects; ``None`` for v1.
    source_bytes: bytes | None = None
    source_name: str | None = None
    thumbnail_png: bytes | None = None

    def __post_init__(self) -> None:
        if not self.created:
            self.created = _now()

    @property
    def embedded(self) -> bool:
        return self.source_bytes is not None

    @property
    def image_name(self) -> str | None:
        if self.source_name:
            return self.source_name
        if self.image_path:
            return Path(self.image_path).name
        return None

    # -- serialisation -----------------------------------------------------
    def to_dict(self) -> dict[str, Any]:
        payload: dict[str, Any] = {
            "format": PROJECT_FORMAT,
            "version": PROJECT_FORMAT_VERSION,
            "created": self.created,
            "image_path": self.image_path,
            "preview_max": int(self.preview_max),
            "notes": self.notes,
            "pipeline": self.pipeline.to_dict(),
            "tint": self.tint.to_dict(),
        }
        if self.source_name:
            payload["source"] = {"name": self.source_name}
        if self.global_mask is not None:
            payload["global_mask"] = {
                "enabled": bool(self.global_mask_enabled),
                **self.global_mask.to_dict(),
            }
        return payload

    @classmethod
    def from_dict(cls, data: Mapping[str, Any], *, base_dir: Path | None = None) -> "Project":
        if not isinstance(data, Mapping):
            raise ProjectError("Проект должен быть объектом JSON")
        if data.get("format") != PROJECT_FORMAT:
            raise ProjectError("Это не проект Dither Studio")
        version = data.get("version")
        if version not in (1, PROJECT_FORMAT_VERSION):
            raise ProjectError(
                f"Версия проекта {version!r} не поддерживается "
                f"(ожидается 1 или {PROJECT_FORMAT_VERSION})"
            )
        pipeline_data = data.get("pipeline")
        try:
            pipeline = Pipeline.from_dict(pipeline_data) if pipeline_data else Pipeline()
        except Exception as exc:
            raise ProjectError(f"Ошибка в pipeline проекта: {exc}") from exc
        image_path = data.get("image_path")
        if image_path is not None and not isinstance(image_path, str):
            raise ProjectError("image_path должен быть строкой или null")
        if image_path and base_dir is not None and not Path(image_path).is_absolute():
            image_path = str((base_dir / image_path).resolve())
        preview_max = data.get("preview_max", 1600)
        if not isinstance(preview_max, int) or not 256 <= preview_max <= 8192:
            raise ProjectError("preview_max должен быть целым от 256 до 8192")
        notes = data.get("notes", "")
        if not isinstance(notes, str):
            raise ProjectError("notes должен быть строкой")
        try:
            tint = Tint.from_dict(data.get("tint"))
        except Exception as exc:
            raise ProjectError(f"Ошибка в тоне проекта: {exc}") from exc
        created = data.get("created")
        if created is not None and not isinstance(created, str):
            raise ProjectError("created должен быть строкой")
        source = data.get("source") or {}
        source_name = source.get("name") if isinstance(source, Mapping) else None
        global_mask = None
        global_mask_enabled = False
        raw_global = data.get("global_mask")
        if isinstance(raw_global, Mapping):
            mask_data = {key: value for key, value in raw_global.items() if key != "enabled"}
            try:
                global_mask = StepMask.from_dict(mask_data)
            except Exception as exc:
                raise ProjectError(f"Ошибка в маске холста: {exc}") from exc
            global_mask_enabled = bool(raw_global.get("enabled", True))
        return cls(
            pipeline=pipeline,
            image_path=image_path,
            preview_max=preview_max,
            notes=notes,
            tint=tint,
            created=created or "",
            source_name=str(source_name) if source_name else None,
            global_mask=global_mask,
            global_mask_enabled=global_mask_enabled,
        )

    # -- saving ------------------------------------------------------------
    def _resolve_source(
        self, source_path: str | Path | None, source_bytes: bytes | None, source_name: str | None
    ) -> tuple[bytes | None, str | None]:
        data = source_bytes if source_bytes is not None else self.source_bytes
        name = source_name or self.source_name
        path = Path(source_path) if source_path else (Path(self.image_path) if self.image_path else None)
        if data is None and path is not None and path.is_file():
            try:
                data = path.read_bytes()
            except OSError as exc:
                raise ProjectError(f"Не удалось прочитать изображение проекта: {exc}") from exc
            name = path.name
        if data is not None:
            if len(data) > MAX_SOURCE_BYTES:
                raise ProjectError(
                    f"Изображение больше {MAX_SOURCE_BYTES // (1024 * 1024)} МБ и не может "
                    "быть встроено в проект"
                )
            if not name:
                name = path.name if path is not None else "image.png"
            name = _safe_name(name)
        return data, name

    def save(
        self,
        path: str | Path,
        *,
        source_path: str | Path | None = None,
        source_bytes: bytes | None = None,
        source_name: str | None = None,
        thumbnail_png: bytes | None = None,
        overwrite: bool = False,
    ) -> Path:
        p = Path(path)
        if p.exists() and not overwrite:
            raise ProjectError(f"Файл уже существует: {p}")
        if not p.parent.is_dir():
            raise ProjectError(f"Папка не существует: {p.parent}")
        data, name = self._resolve_source(source_path, source_bytes, source_name)
        thumbnail = thumbnail_png if thumbnail_png is not None else self.thumbnail_png
        if thumbnail is not None and len(thumbnail) > MAX_THUMBNAIL_BYTES:
            thumbnail = None
        entry = f"source/{name}" if data is not None else None
        manifest = self.to_dict()
        manifest["source"] = {
            "entry": entry,
            "name": name,
            "original_path": self.image_path,
            "bytes": len(data) if data is not None else 0,
            "sha256": hashlib.sha256(data).hexdigest() if data is not None else None,
        }
        manifest["thumbnail"] = "previews/thumbnail.png" if thumbnail else None
        manifest["app"] = {"name": APP_NAME, "version": __version__}
        metadata = {
            "format": "ditherstudio.source",
            "version": 1,
            "original_path": self.image_path,
            "name": name,
            "bytes": len(data) if data is not None else 0,
            "sha256": hashlib.sha256(data).hexdigest() if data is not None else None,
            "saved": manifest["created"],
        }
        tmp = p.parent / f".{p.name}.tmp-{os.getpid()}"
        try:
            with zipfile.ZipFile(tmp, "w", compression=zipfile.ZIP_DEFLATED) as archive:
                archive.writestr("manifest.json", json.dumps(manifest, ensure_ascii=False, indent=2))
                if data is not None and entry is not None:
                    # The source is already compressed; storing it keeps save fast.
                    archive.writestr(entry, data, compress_type=zipfile.ZIP_STORED)
                if thumbnail:
                    archive.writestr(
                        "previews/thumbnail.png", thumbnail, compress_type=zipfile.ZIP_STORED
                    )
                archive.writestr(
                    "metadata/source.json", json.dumps(metadata, ensure_ascii=False, indent=2)
                )
            os.replace(tmp, p)
        except (OSError, zipfile.BadZipFile) as exc:
            try:
                tmp.unlink(missing_ok=True)
            except OSError:
                pass
            raise ProjectError(f"Не удалось сохранить проект: {exc}") from exc
        self.path = str(p)
        self.source_bytes = data
        self.source_name = name
        self.thumbnail_png = thumbnail
        return p

    # -- loading -----------------------------------------------------------
    @classmethod
    def load(cls, path: str | Path) -> "Project":
        p = Path(path)
        if not p.is_file():
            raise ProjectError(f"Файл проекта не найден: {p}")
        try:
            if zipfile.is_zipfile(p):
                project = cls._load_archive(p)
            else:
                project = cls._load_json(p)
        except ProjectError:
            raise
        except (OSError, zipfile.BadZipFile, ValueError, KeyError, TypeError) as exc:
            raise ProjectError(f"Не удалось прочитать проект {p.name}: {exc}") from exc
        project.path = str(p)
        return project

    @classmethod
    def _load_json(cls, p: Path) -> "Project":
        try:
            text = p.read_text(encoding="utf-8")
        except OSError as exc:
            raise ProjectError(f"Не удалось прочитать проект: {exc}") from exc
        try:
            data = json.loads(text)
        except json.JSONDecodeError as exc:
            raise ProjectError(f"Некорректный JSON проекта: {exc}") from exc
        return cls.from_dict(data, base_dir=p.parent)

    @classmethod
    def _load_archive(cls, p: Path) -> "Project":
        with zipfile.ZipFile(p) as archive:
            names = archive.namelist()
            for name in names:
                if not _safe_member(name):
                    raise ProjectError(f"Недопустимый путь внутри проекта: {name!r}")
            try:
                info = archive.getinfo("manifest.json")
            except KeyError:
                raise ProjectError("В проекте нет manifest.json") from None
            if info.file_size > MAX_MANIFEST_BYTES:
                raise ProjectError("manifest.json слишком большой")
            raw = archive.read("manifest.json")
            if len(raw) > MAX_MANIFEST_BYTES:
                raise ProjectError("manifest.json слишком большой")
            try:
                manifest = json.loads(raw.decode("utf-8"))
            except (UnicodeDecodeError, json.JSONDecodeError) as exc:
                raise ProjectError(f"Некорректный manifest.json: {exc}") from exc
            project = cls.from_dict(manifest, base_dir=p.parent)
            source = manifest.get("source") or {}
            entry = source.get("entry")
            data: bytes | None = None
            if entry:
                if not isinstance(entry, str) or not _safe_member(entry):
                    raise ProjectError("Недопустимый путь к изображению в проекте")
                try:
                    source_info = archive.getinfo(entry)
                except KeyError:
                    raise ProjectError(f"В проекте нет встроенного изображения: {entry}") from None
                if source_info.file_size > MAX_SOURCE_BYTES:
                    raise ProjectError("Встроенное изображение слишком большое")
                data = archive.read(entry)
                if len(data) > MAX_SOURCE_BYTES:
                    raise ProjectError("Встроенное изображение слишком большое")
            name = source.get("name") or (PurePosixPath(entry).name if entry else None)
            project.source_bytes = data
            project.source_name = _safe_name(str(name)) if name else None
            original = source.get("original_path")
            if isinstance(original, str) and original:
                project.image_path = original
            thumbnail = manifest.get("thumbnail")
            if isinstance(thumbnail, str) and thumbnail and _safe_member(thumbnail):
                try:
                    thumb_info = archive.getinfo(thumbnail)
                    if thumb_info.file_size <= MAX_THUMBNAIL_BYTES:
                        project.thumbnail_png = archive.read(thumbnail)
                except KeyError:
                    project.thumbnail_png = None
            return project
