"""Autosave snapshots: write, list, recover and discard."""

from __future__ import annotations

import json

import numpy as np

from ditherstudio.core import autosave
from ditherstudio.core.image import ImageData, save_image
from ditherstudio.core.pipeline import Pipeline
from ditherstudio.core.project import Project


def _project(tmp_path):
    image_path = tmp_path / "source.png"
    save_image(ImageData(np.full((8, 8, 3), 0.4, dtype=np.float32)), image_path)
    pipeline = Pipeline()
    pipeline.add("dither.ordered", {"matrix": 4})
    return Project(pipeline=pipeline, image_path=str(image_path)), image_path


def test_autosave_roundtrip_and_discard(tmp_path, monkeypatch):
    monkeypatch.setenv("DITHERSTUDIO_AUTOSAVE_DIR", str(tmp_path / "autosave"))
    project, image_path = _project(tmp_path)
    target = tmp_path / "work.dstudio"
    info = autosave.write_autosave(
        project,
        project_path=target,
        image_name=image_path.name,
        source_bytes=image_path.read_bytes(),
        source_name=image_path.name,
    )
    assert info is not None
    assert info.archive.is_file() and info.sidecar.is_file()
    assert info.key == autosave.autosave_key(target)

    latest = autosave.latest_autosave()
    assert latest is not None and latest.key == info.key
    recovered = Project.load(latest.archive)
    assert recovered.embedded is True
    assert recovered.pipeline[0].effect == "dither.ordered"

    autosave.discard_autosave(info.key)
    assert autosave.latest_autosave() is None


def test_autosave_skips_broken_sidecar(tmp_path, monkeypatch):
    directory = tmp_path / "autosave"
    directory.mkdir()
    monkeypatch.setenv("DITHERSTUDIO_AUTOSAVE_DIR", str(directory))
    (directory / "broken.json").write_text("{oops", encoding="utf-8")
    (directory / "stale.json").write_text(
        json.dumps({"version": 1, "key": "stale", "saved_at": "2026-01-01T10:00:00"}),
        encoding="utf-8",
    )
    assert autosave.list_autosaves() == []


def test_autosave_discards_everything(tmp_path, monkeypatch):
    monkeypatch.setenv("DITHERSTUDIO_AUTOSAVE_DIR", str(tmp_path / "autosave"))
    project, image_path = _project(tmp_path)
    data = image_path.read_bytes()
    for index in range(2):
        autosave.write_autosave(
            project,
            project_path=tmp_path / f"p{index}.dstudio",
            image_name=image_path.name,
            source_bytes=data,
            source_name=image_path.name,
        )
    assert len(autosave.list_autosaves()) == 2
    autosave.discard_autosave()
    assert autosave.list_autosaves() == []
