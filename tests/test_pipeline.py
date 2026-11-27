"""Pipeline editing, serialisation, rendering and cancellation."""

from __future__ import annotations

import numpy as np
import pytest

from ditherstudio.core.effects import get_effect
from ditherstudio.core.effects.base import RenderContext
from ditherstudio.core.errors import ParamError, PipelineError, RenderCancelled
from ditherstudio.core.pipeline import Pipeline, Step
from ditherstudio.core.presets import BUILTIN_PRESETS


def test_empty_pipeline_is_identity(gradient):
    pipeline = Pipeline()
    out = pipeline.render(gradient)
    np.testing.assert_array_equal(out.rgb, gradient.rgb)
    assert out is not gradient


def test_add_remove_move_duplicate(gradient):
    pipeline = Pipeline()
    a = pipeline.add("color.tone")
    b = pipeline.add("retro.scanlines")
    c = pipeline.add("glitch.noise")
    assert [step.effect for step in pipeline] == ["color.tone", "retro.scanlines", "glitch.noise"]
    pipeline.move(c.uid, 0)
    assert [step.effect for step in pipeline] == ["glitch.noise", "color.tone", "retro.scanlines"]
    clone = pipeline.duplicate(a.uid)
    assert clone.uid != a.uid
    assert len(pipeline) == 4
    pipeline.remove(b.uid)
    assert len(pipeline) == 3
    with pytest.raises(PipelineError):
        pipeline.remove("missing")
    pipeline.set_enabled(a.uid, False)
    assert not pipeline.get(a.uid).enabled


def test_index_move_bounds():
    pipeline = Pipeline()
    a = pipeline.add("color.tone")
    pipeline.move(a.uid, 99)
    assert pipeline[0] is pipeline[0]
    pipeline.move(a.uid, -5)
    assert len(pipeline) == 1


def test_serialisation_roundtrip():
    pipeline = Pipeline()
    pipeline.add("dither.error_diffusion", {"algorithm": "atkinson", "palette": "gameboy"})
    pipeline.add("retro.scanlines", {"spacing": 6.0})
    pipeline.set_enabled(pipeline[1].uid, False)
    data = pipeline.to_dict()
    restored = Pipeline.from_dict(data)
    assert restored.to_dict() == data
    assert restored[0].uid == pipeline[0].uid
    assert restored[1].enabled is False


def test_pipeline_save_load(tmp_path):
    pipeline = Pipeline()
    pipeline.add("halftone.am")
    path = tmp_path / "pipeline.json"
    pipeline.save(path)
    restored = Pipeline.load(path)
    assert restored.to_dict() == pipeline.to_dict()
    with pytest.raises(PipelineError, match="существует"):
        pipeline.save(path)
    pipeline.save(path, overwrite=True)


def test_pipeline_rejects_bad_documents():
    with pytest.raises(PipelineError):
        Pipeline.from_dict([])
    with pytest.raises(PipelineError):
        Pipeline.from_dict({"format": "wrong", "version": 1, "steps": []})
    with pytest.raises(PipelineError):
        Pipeline.from_dict({"format": "ditherstudio.pipeline", "version": 99, "steps": []})
    with pytest.raises(PipelineError):
        Pipeline.from_dict({"format": "ditherstudio.pipeline", "version": 1, "steps": {}})
    with pytest.raises(PipelineError):
        Pipeline.from_dict(
            {
                "format": "ditherstudio.pipeline",
                "version": 1,
                "steps": [{"effect": "does.not.exist", "params": {}}],
            }
        )
    with pytest.raises(PipelineError, match="uid"):
        Pipeline(
            [
                Step("color.tone", uid="same"),
                Step("color.tone", uid="same"),
            ]
        )


def test_unknown_param_and_bad_value():
    pipeline = Pipeline()
    with pytest.raises(ParamError):
        pipeline.add("color.tone", {"nope": 1})
    with pytest.raises(ParamError):
        pipeline.add("color.tone", {"exposure": 99})
    step = pipeline.add("color.tone")
    with pytest.raises(ParamError):
        pipeline.set_params(step.uid, {"contrast": "high"})


def test_missing_params_get_defaults():
    pipeline = Pipeline.from_dict(
        {
            "format": "ditherstudio.pipeline",
            "version": 1,
            "steps": [{"effect": "color.tone", "params": {"exposure": 1.0}}],
        }
    )
    step = pipeline[0]
    assert step.params["exposure"] == 1.0
    assert step.params["contrast"] == 0.0
    assert "saturation" in step.params


def test_order_matters(photo):
    first = Pipeline()
    first.add("halftone.fm", {"dot_gain": 0.0})
    first.add("retro.duotone", {"shadow": "#102030", "highlight": "#F0E0C0"})
    second = Pipeline()
    second.add("retro.duotone", {"shadow": "#102030", "highlight": "#F0E0C0"})
    second.add("halftone.fm", {"dot_gain": 0.0})
    out_a = first.render(photo)
    out_b = second.render(photo)
    assert not np.array_equal(out_a.rgb, out_b.rgb)


def test_render_progress_and_cancel(gradient):
    pipeline = Pipeline()
    pipeline.add("color.tone")
    pipeline.add("retro.vignette")
    events: list[tuple[float, str]] = []
    pipeline.render(gradient, RenderContext(progress=lambda f, m: events.append((f, m))))
    assert events
    assert events[-1][0] == pytest.approx(1.0)
    assert all(0.0 <= value <= 1.0 for value, _ in events)
    with pytest.raises(RenderCancelled):
        pipeline.render(gradient, RenderContext(cancel=np.array([1], dtype=np.int32)))


def test_all_builtin_pipelines_render(photo):
    for preset in BUILTIN_PRESETS:
        pipeline = preset.pipeline()
        out = pipeline.render(photo)
        assert out.size == photo.size
        assert np.isfinite(out.rgb).all()


def test_duplicate_uid_roundtrip_rejected():
    data = Pipeline().to_dict()
    data["steps"] = [
        {"uid": "x", "effect": "color.tone", "enabled": True, "params": {}},
        {"uid": "x", "effect": "color.tone", "enabled": True, "params": {}},
    ]
    with pytest.raises(PipelineError):
        Pipeline.from_dict(data)
