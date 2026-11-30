"""Project container: v2 archive, v1 migration and archive validation."""

from __future__ import annotations

import json
import zipfile

import numpy as np
import pytest

from ditherstudio.core.errors import ProjectError
from ditherstudio.core.image import ImageData, load_image_bytes, save_image
from ditherstudio.core.pipeline import Pipeline
from ditherstudio.core.project import Project


def _make_image(path):
    image = ImageData(np.full((8, 12, 3), 0.3, dtype=np.float32))
    save_image(image, path)
    return path.read_bytes()


def test_project_v2_embeds_image_and_pipeline(tmp_path):
    image_path = tmp_path / "source.png"
    original = _make_image(image_path)
    pipeline = Pipeline()
    pipeline.add("dither.error_diffusion", {"palette": "gameboy"})
    project = Project(pipeline=pipeline, image_path=str(image_path), preview_max=1600)
    path = tmp_path / "project.dstudio"
    project.save(path, thumbnail_png=b"\x89PNG-thumb")
    assert path.is_file() and zipfile.is_zipfile(path)

    with zipfile.ZipFile(path) as archive:
        names = set(archive.namelist())
        assert {"manifest.json", "metadata/source.json", "previews/thumbnail.png"} <= names
        assert "source/source.png" in names
        assert archive.read("source/source.png") == original
        manifest = json.loads(archive.read("manifest.json"))
    assert manifest["format"] == "ditherstudio.project"
    assert manifest["version"] == 2
    assert manifest["source"]["bytes"] == len(original)
    assert manifest["pipeline"]["steps"][0]["effect"] == "dither.error_diffusion"

    loaded = Project.load(path)
    assert loaded.pipeline.to_dict() == pipeline.to_dict()
    assert loaded.preview_max == 1600
    assert loaded.embedded is True
    assert loaded.source_bytes == original
    assert loaded.image_name == "source.png"
    assert loaded.thumbnail_png == b"\x89PNG-thumb"
    image = load_image_bytes(loaded.source_bytes, name=loaded.image_name)
    assert image.size == (12, 8)


def test_project_opens_without_original_file(tmp_path):
    image_path = tmp_path / "source.png"
    _make_image(image_path)
    path = tmp_path / "portable.dstudio"
    Project(image_path=str(image_path)).save(path)
    image_path.unlink()
    loaded = Project.load(path)
    assert not image_path.exists()
    assert loaded.embedded
    assert load_image_bytes(loaded.source_bytes).size == (12, 8)


def test_project_v1_json_still_loads(tmp_path):
    image_path = tmp_path / "source.png"
    _make_image(image_path)
    legacy = {
        "format": "ditherstudio.project",
        "version": 1,
        "image_path": "source.png",
        "preview_max": 1200,
        "notes": "старый проект",
        "pipeline": Pipeline().to_dict(),
        "tint": {"enabled": False, "color": "#FFFFFF", "mode": "color", "opacity": 0.5},
    }
    path = tmp_path / "legacy.dstudio"
    path.write_text(json.dumps(legacy, ensure_ascii=False), encoding="utf-8")
    loaded = Project.load(path)
    assert loaded.image_path == str(image_path.resolve())
    assert loaded.preview_max == 1200
    assert loaded.notes == "старый проект"
    assert loaded.embedded is False
    # Saving upgrades the same path to the archive format.
    loaded.save(path, overwrite=True)
    assert zipfile.is_zipfile(path)


def test_project_without_image(tmp_path):
    project = Project(pipeline=Pipeline(), image_path=None)
    path = tmp_path / "empty.dstudio"
    project.save(path)
    loaded = Project.load(path)
    assert loaded.image_path is None
    assert loaded.embedded is False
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


def test_project_rejects_archive_with_escaping_path(tmp_path):
    path = tmp_path / "evil.dstudio"
    with zipfile.ZipFile(path, "w") as archive:
        archive.writestr("manifest.json", json.dumps({"format": "ditherstudio.project", "version": 2}))
        archive.writestr("../evil.png", b"data")
    with pytest.raises(ProjectError, match="Недопустимый путь"):
        Project.load(path)


def test_project_missing_embedded_image_is_reported(tmp_path):
    path = tmp_path / "broken.dstudio"
    manifest = {
        "format": "ditherstudio.project",
        "version": 2,
        "source": {"entry": "source/missing.png", "name": "missing.png"},
        "pipeline": Pipeline().to_dict(),
    }
    with zipfile.ZipFile(path, "w") as archive:
        archive.writestr("manifest.json", json.dumps(manifest))
    with pytest.raises(ProjectError, match="нет встроенного изображения"):
        Project.load(path)

def test_project_keeps_merged_mask_parts(tmp_path):
    """Объединённая маска (несколько областей) переживает сохранение проекта."""

    from ditherstudio.core.mask import StepMask

    image_path = tmp_path / "source.png"
    _make_image(image_path)
    pipeline = Pipeline()
    step = pipeline.add("dither.error_diffusion", {"palette": "gameboy"})
    step.mask = StepMask(
        shape="group",
        parts=[
            StepMask(shape="rect", x=0.1, y=0.2, w=0.3, h=0.3),
            StepMask(shape="ellipse", x=0.5, y=0.35, w=0.3, h=0.3),
        ],
    )
    project = Project(pipeline=pipeline, image_path=str(image_path))
    path = tmp_path / "merged.dstudio"
    project.save(path)

    loaded = Project.load(path)
    mask = loaded.pipeline.steps[0].mask
    assert mask is not None
    assert mask.shape == "group"
    assert len(mask.parts) == 2
    assert mask.parts[0].shape == "rect"
    assert mask.parts[1].shape == "ellipse"
    assert loaded.pipeline.to_dict() == pipeline.to_dict()
    # Альфа объединения покрывает обе области и пуста между ними.
    alpha = mask.alpha(40, 20)
    assert alpha[8, 6] > 0.0
    assert alpha[8, 30] > 0.0
    assert alpha[18, 20] == 0.0
