"""One mask for the whole pipeline: the canvas mask shared with the web build."""

from __future__ import annotations

import json

import numpy as np
import pytest

from ditherstudio.core.effects.base import RenderContext
from ditherstudio.core.mask import StepMask
from ditherstudio.core.pipeline import Pipeline, Step, composite_global_mask
from ditherstudio.core.presets import Preset, load_user_presets, save_user_preset
from ditherstudio.core.project import Project
from ditherstudio.core.renderer import render_full, render_preview
from tests.conftest import make_gradient


def _grayscale_pipeline() -> Pipeline:
    return Pipeline([Step("color.grayscale"), Step("color.tone")])


def test_global_mask_keeps_source_outside_and_effects_inside():
    image = make_gradient(40, 30)
    pipeline = _grayscale_pipeline()
    plain = pipeline.render(image, RenderContext())
    mask = StepMask(x=0.0, y=0.0, w=0.5, h=1.0)
    masked = pipeline.render(image, RenderContext(), global_mask=mask)
    np.testing.assert_allclose(masked.rgb[:, 25:], image.rgb[:, 25:], atol=1e-6)
    np.testing.assert_allclose(masked.rgb[:, :15], plain.rgb[:, :15], atol=1e-6)
    assert not np.allclose(masked.rgb[:, :15], image.rgb[:, :15])


def test_global_mask_invert_feather_and_polygon():
    image = make_gradient(30, 30)
    pipeline = _grayscale_pipeline()
    plain = pipeline.render(image, RenderContext())

    inverted = pipeline.render(
        image, RenderContext(), global_mask=StepMask(x=0.0, y=0.0, w=0.5, h=1.0, invert=True)
    )
    np.testing.assert_allclose(inverted.rgb[:, :8], image.rgb[:, :8], atol=1e-6)
    np.testing.assert_allclose(inverted.rgb[:, 22:], plain.rgb[:, 22:], atol=1e-6)

    feathered = pipeline.render(
        image,
        RenderContext(),
        global_mask=StepMask(x=0.1, y=0.1, w=0.8, h=0.8, feather=0.6),
    )
    edge = float(feathered.rgb[0, 15, 0])
    center = float(feathered.rgb[15, 15, 0])
    assert edge != center

    poly = StepMask(shape="poly", points=[(0.2, 0.2), (0.8, 0.2), (0.8, 0.8), (0.2, 0.8)])
    polygon = pipeline.render(image, RenderContext(), global_mask=poly)
    np.testing.assert_allclose(polygon.rgb[2, 2], image.rgb[2, 2], atol=1e-6)
    assert not np.allclose(polygon.rgb[15, 15], image.rgb[15, 15])


def test_global_mask_needs_at_least_one_step():
    image = make_gradient(16, 16)
    mask = StepMask(x=0.0, y=0.0, w=0.5, h=1.0)
    empty = Pipeline()
    result = empty.render(image, None, global_mask=mask)
    np.testing.assert_allclose(result.rgb, image.rgb, atol=1e-6)


def test_composite_rejects_size_mismatch():
    image = make_gradient(12, 12)
    smaller = make_gradient(6, 6)
    with pytest.raises(Exception):
        composite_global_mask(image, smaller, StepMask())


def test_renderer_passes_global_mask():
    image = make_gradient(32, 24)
    pipeline = _grayscale_pipeline()
    mask = StepMask(x=0.0, y=0.0, w=0.5, h=1.0)
    preview = render_preview(image, pipeline, max_dim=64, global_mask=mask)
    np.testing.assert_allclose(preview.image.rgb[:, 24:], preview.original.rgb[:, 24:], atol=1e-6)
    full = render_full(image, pipeline, global_mask=mask)
    np.testing.assert_allclose(full.image.rgb[:, 24:], image.rgb[:, 24:], atol=1e-6)


def test_project_roundtrip_keeps_global_mask(tmp_path):
    image = make_gradient(20, 20)
    mask = StepMask(shape="ellipse", x=0.2, y=0.1, w=0.5, h=0.6, feather=0.25)
    project = Project(
        pipeline=_grayscale_pipeline(),
        global_mask=mask,
        global_mask_enabled=True,
    )
    path = tmp_path / "canvas.dstudio"
    project.save(path, source_bytes=None, source_name=None, source_path=None)
    restored = Project.load(path)
    assert restored.global_mask is not None
    assert restored.global_mask.to_dict() == mask.to_dict()
    assert restored.global_mask_enabled is True


def test_project_reads_web_global_mask_and_omits_it_when_empty(tmp_path):
    image = make_gradient(8, 8)
    payload = {
        "format": "ditherstudio.project",
        "version": 2,
        "pipeline": _grayscale_pipeline().to_dict(),
        "tint": {},
        "global_mask": {
            "enabled": False,
            "shape": "rect",
            "x": 0.1,
            "y": 0.2,
            "w": 0.6,
            "h": 0.5,
            "feather": 0.3,
            "invert": True,
        },
    }
    project = Project.from_dict(payload)
    assert project.global_mask_enabled is False
    assert project.global_mask is not None and project.global_mask.invert is True
    # No mask -> no key, so old readers and old projects stay untouched.
    plain = Project(pipeline=_grayscale_pipeline()).to_dict()
    assert "global_mask" not in plain
    text = json.dumps(plain)
    assert "global_mask" not in text


def test_user_preset_keeps_steps_and_canvas_mask(tmp_path, monkeypatch):
    monkeypatch.setenv("APPDATA", str(tmp_path))
    pipeline = _grayscale_pipeline()
    pipeline[0].mask = StepMask(x=0.1, y=0.1, w=0.4, h=0.4)
    pipeline[0].opacity = 0.5
    mask = StepMask(x=0.0, y=0.0, w=0.5, h=1.0)
    path = save_user_preset(
        "С маской",
        pipeline,
        global_mask={"enabled": True, **mask.to_dict()},
    )
    assert path.exists()
    presets = load_user_presets()
    saved = [preset for preset in presets if preset.name == "С маской"][0]
    assert saved.global_mask is not None
    assert saved.global_mask["enabled"] is True
    restored = saved.pipeline()
    assert restored[0].mask is not None
    assert restored[0].mask.to_dict() == pipeline[0].mask.to_dict()
    assert abs(restored[0].opacity - 0.5) < 1e-6


def test_builtin_presets_have_no_global_mask():
    from ditherstudio.core.presets import BUILTIN_PRESETS

    assert all(preset.global_mask is None for preset in BUILTIN_PRESETS)
