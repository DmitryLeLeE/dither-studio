"""Project file persistence and relative image paths."""

from __future__ import annotations

import json

import numpy as np
import pytest
from PIL import Image

from ditherstudio.core.errors import ProjectError
from ditherstudio.core.image import ImageData, save_image
from ditherstudio.core.pipeline import Pipeline
from ditherstudio.core.project import Project


def _make_image(path):
    image = ImageData(np.full((8, 12, 3), 0.3, dtype=np.float32))
    save_image(image, path)


def test_project_roundtrip(tmp_path):
    image_path = tmp_path / "source.png"
    _make_image(image_path)
    pipeline = Pipeline()
    pipeline.add("dither.error_diffusion", {"palette": "gameboy"})
    project = Project(pipeline=pipeline, image_path=str(image_path), preview_max=1600)
    path = tmp_path / "project.dstudio"
    project.save(path)
    assert path.is_file()
    raw = json.loads(path.read_text(encoding="utf-8"))
    assert raw["image_path"] == "source.png"
    loaded = Project.load(path)
    assert loaded.pipeline.to_dict() == pipeline.to_dict()
    assert loaded.image_path == str(image_path.resolve())
    assert loaded.preview_max == 1600


def test_project_without_image(tmp_path):
    project = Project(pipeline=Pipeline(), image_path=None)
    path = tmp_path / "empty.dstudio"
    project.save(path)
    loaded = Project.load(path)
    assert loaded.image_path is None
    assert loaded.pipeline.is_empty


def test_project_refuses_overwrite(tmp_path):
    project = Project()
    path = tmp_path / "p.dstudio"
    project.save(path)
    with pytest.raises(ProjectError, match="существует"):
        project.save(path)
    project.save(path, overwrite=True)


def test_project_bad_documents(tmp_path):
    path = tmp_path / "bad.dstudio"
    path.write_text("{}", encoding="utf-8")
    with pytest.raises(ProjectError):
        Project.load(path)
    path.write_text("{broken", encoding="utf-8")
    with pytest.raises(ProjectError):
        Project.load(path)


def test_project_bad_preview_max(tmp_path):
    path = tmp_path / "p.dstudio"
    path.write_text(
        json.dumps(
            {
                "format": "ditherstudio.project",
                "version": 1,
                "image_path": None,
                "preview_max": 10,
                "pipeline": Pipeline().to_dict(),
            }
        ),
        encoding="utf-8",
    )
    with pytest.raises(ProjectError, match="preview_max"):
        Project.load(path)


def test_project_pipeline_error_wrapped(tmp_path):
    path = tmp_path / "p.dstudio"
    path.write_text(
        json.dumps(
            {
                "format": "ditherstudio.project",
                "version": 1,
                "image_path": None,
                "pipeline": {"format": "wrong"},
            }
        ),
        encoding="utf-8",
    )
    with pytest.raises(ProjectError, match="pipeline"):
        Project.load(path)
