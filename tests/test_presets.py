"""Built-in and user presets."""

from __future__ import annotations

import hashlib
import os

import numpy as np
import pytest

from ditherstudio.core.pipeline import Pipeline
from ditherstudio.core.presets import (
    BUILTIN_PRESETS,
    delete_user_preset,
    get_preset,
    load_user_presets,
    save_user_preset,
)


def test_builtin_presets_are_valid_and_unique():
    keys = [preset.key for preset in BUILTIN_PRESETS]
    assert len(keys) == len(set(keys))
    assert len(keys) >= 10
    for preset in BUILTIN_PRESETS:
        assert preset.name
        assert preset.category in {"Dithering", "Halftone", "Retro", "Glitch", "Color"}
        pipeline = preset.pipeline()
        assert len(pipeline) > 0
        assert all(step.params for step in pipeline)


def test_presets_produce_distinct_results(photo_small):
    hashes = {}
    for preset in BUILTIN_PRESETS:
        out = preset.pipeline().render(photo_small)
        data = np.rint(np.clip(out.rgb, 0, 1) * 255).astype(np.uint8).tobytes()
        hashes[preset.key] = hashlib.sha256(data).hexdigest()
    assert len(set(hashes.values())) == len(hashes)


def test_get_preset():
    assert get_preset("newsprint").name == "Newsprint 45°"
    with pytest.raises(KeyError):
        get_preset("missing")


def test_user_preset_roundtrip(tmp_path, monkeypatch):
    monkeypatch.setenv("APPDATA", str(tmp_path / "appdata"))
    monkeypatch.setenv("HOME", str(tmp_path / "home"))
    pipeline = Pipeline()
    pipeline.add("color.tone", {"exposure": 0.5})
    pipeline.add("dither.ordered", {"palette": "gameboy"})
    path = save_user_preset("Мой пресет", pipeline, description="тест")
    assert path.is_file()
    loaded = load_user_presets()
    assert any(preset.name == "Мой пресет" for preset in loaded)
    user = next(preset for preset in loaded if preset.name == "Мой пресет")
    assert [(step.effect, step.params) for step in user.pipeline()] == [
        (step.effect, step.params) for step in pipeline
    ]
    assert delete_user_preset(user.key)
    assert not any(preset.key == user.key for preset in load_user_presets())


def test_user_preset_rejects_empty_name():
    with pytest.raises(ValueError):
        save_user_preset("   ", Pipeline())


def test_user_preset_rejects_silent_overwrite(tmp_path, monkeypatch):
    monkeypatch.setenv("APPDATA", str(tmp_path / "appdata"))
    pipeline = Pipeline()
    pipeline.add("color.tone")
    save_user_preset("Same", pipeline)
    with pytest.raises(FileExistsError):
        save_user_preset("Same", pipeline)
    save_user_preset("Same", pipeline, overwrite=True)
