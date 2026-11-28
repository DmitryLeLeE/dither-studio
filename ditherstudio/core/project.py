"""Project files: image reference + pipeline + view settings.

The image itself is referenced, not embedded: projects stay small, and the
original file is never modified.  A relative image path is resolved against
the project directory, so a folder can be moved together.
"""

from __future__ import annotations

import json
import os
from dataclasses import dataclass, field
from datetime import datetime
from pathlib import Path
from typing import Any, Mapping

from .errors import ProjectError
from .pipeline import Pipeline
from .tint import Tint
from ..version import PROJECT_FORMAT_VERSION

PROJECT_FORMAT = "ditherstudio.project"


@dataclass
class Project:
    pipeline: Pipeline = field(default_factory=Pipeline)
    image_path: str | None = None
    preview_max: int = 1600
    notes: str = ""
    path: str | None = None
    tint: Tint = field(default_factory=Tint)

    def to_dict(self) -> dict[str, Any]:
        return {
            "format": PROJECT_FORMAT,
            "version": PROJECT_FORMAT_VERSION,
            "created": datetime.now().isoformat(timespec="seconds"),
            "image_path": self.image_path,
            "preview_max": int(self.preview_max),
            "notes": self.notes,
            "pipeline": self.pipeline.to_dict(),
            "tint": self.tint.to_dict(),
        }

    @classmethod
    def from_dict(cls, data: Mapping[str, Any], *, base_dir: Path | None = None) -> "Project":
        if not isinstance(data, Mapping):
            raise ProjectError("Проект должен быть объектом JSON")
        if data.get("format") != PROJECT_FORMAT:
            raise ProjectError("Это не проект Dither Studio")
        if data.get("version") != PROJECT_FORMAT_VERSION:
            raise ProjectError(
                f"Версия проекта {data.get('version')!r} не поддерживается "
                f"(ожидается {PROJECT_FORMAT_VERSION})"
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
        return cls(
            pipeline=pipeline,
            image_path=image_path,
            preview_max=preview_max,
            notes=notes,
            tint=tint,
        )

    def save(self, path: str | Path, *, overwrite: bool = False) -> Path:
        p = Path(path)
        if p.exists() and not overwrite:
            raise ProjectError(f"Файл уже существует: {p}")
        if not p.parent.is_dir():
            raise ProjectError(f"Папка не существует: {p.parent}")
        # Store relative paths when the image lives next to the project.
        payload = self.to_dict()
        if self.image_path:
            image = Path(self.image_path)
            try:
                payload["image_path"] = str(image.resolve().relative_to(p.parent.resolve()))
            except ValueError:
                payload["image_path"] = str(image)
        text = json.dumps(payload, ensure_ascii=False, indent=2) + "\n"
        tmp = p.parent / f".{p.name}.tmp-{os.getpid()}"
        try:
            tmp.write_text(text, encoding="utf-8")
            os.replace(tmp, p)
        except OSError as exc:
            try:
                tmp.unlink(missing_ok=True)
            except OSError:
                pass
            raise ProjectError(f"Не удалось сохранить проект: {exc}") from exc
        self.path = str(p)
        return p

    @classmethod
    def load(cls, path: str | Path) -> "Project":
        p = Path(path)
        try:
            text = p.read_text(encoding="utf-8")
        except OSError as exc:
            raise ProjectError(f"Не удалось прочитать проект: {exc}") from exc
        try:
            data = json.loads(text)
        except json.JSONDecodeError as exc:
            raise ProjectError(f"Некорректный JSON проекта: {exc}") from exc
        project = cls.from_dict(data, base_dir=p.parent)
        project.path = str(p)
        return project
