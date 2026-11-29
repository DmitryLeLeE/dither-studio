"""Pipeline layers: opacity, blend modes, prefix cache and v1 migration."""

from __future__ import annotations

import numpy as np
import pytest

from ditherstudio.core.effects import EFFECTS, Effect
from ditherstudio.core.effects.base import RenderContext
from ditherstudio.core.errors import PipelineError
from ditherstudio.core.image import ImageData
from ditherstudio.core.pipeline import (
    BLEND_MODES,
    Pipeline,
    RenderCache,
    Step,
    blend_arrays,
)


def _image(value: float = 0.2, height: int = 8, width: int = 8) -> ImageData:
    return ImageData(np.full((height, width, 3), value, dtype=np.float32))


def _gradient() -> ImageData:
    y, x = np.mgrid[0:8, 0:8].astype(np.float32)
    rgb = np.stack([x / 7.0, y / 7.0, np.full_like(x, 0.5)], axis=2)
    return ImageData(rgb)


@pytest.fixture
def fill_effect(monkeypatch):
    """A controllable effect registered for the duration of one test."""

    class Fill(Effect):
        type_id = "test.fill"
        name = "Test fill"
        category = "Color"
        description = ""
        params = ()
        calls = 0
        value = 0.9

        def apply(self, image, params, ctx):
            type(self).calls += 1
            return image.with_rgb(np.full_like(image.rgb, type(self).value))

    EFFECTS[Fill.type_id] = Fill()
    try:
        yield Fill
    finally:
        EFFECTS.pop(Fill.type_id, None)


def test_blend_math_for_every_mode():
    base = np.full((2, 2, 3), 0.25, dtype=np.float32)
    top = np.full((2, 2, 3), 0.75, dtype=np.float32)
    for key, _label in BLEND_MODES:
        result = blend_arrays(base, top, key, 1.0)
        assert result.shape == base.shape
        assert np.isfinite(result).all()
        assert 0.0 <= float(result.min()) and float(result.max()) <= 1.0
    assert np.allclose(blend_arrays(base, top, "multiply", 1.0), 0.1875)
    assert np.allclose(blend_arrays(base, top, "screen", 1.0), 0.8125)
    assert np.allclose(blend_arrays(base, top, "difference", 1.0), 0.5)
    assert np.allclose(blend_arrays(base, top, "normal", 0.5), 0.5)
    assert np.allclose(blend_arrays(base, top, "normal", 0.0), base)


def test_step_layers_survive_serialisation():
    pipeline = Pipeline()
    step = pipeline.add("color.tone", {"contrast": 0.2}, opacity=0.4, blend="screen")
    raw = pipeline.to_dict()
    assert raw["version"] == 2
    assert raw["steps"][0]["opacity"] == pytest.approx(0.4)
    assert raw["steps"][0]["blend"] == "screen"
    restored = Pipeline.from_dict(raw)
    assert restored[0].opacity == pytest.approx(0.4)
    assert restored[0].blend == "screen"
    assert restored[0].uid == step.uid


def test_pipeline_v1_without_layers_still_loads():
    legacy = {
        "format": "ditherstudio.pipeline",
        "version": 1,
        "steps": [{"effect": "color.tone", "params": {"contrast": 0.1}}],
    }
    pipeline = Pipeline.from_dict(legacy)
    assert pipeline[0].opacity == 1.0
    assert pipeline[0].blend == "normal"


def test_invalid_layer_values_are_rejected():
    with pytest.raises(PipelineError, match="opacity"):
        Step(effect="color.tone", opacity=1.5)
    with pytest.raises(PipelineError, match="смешивания"):
        Step(effect="color.tone", blend="add")
    raw = {"format": "ditherstudio.pipeline", "version": 2, "steps": []}
    raw["steps"].append({"effect": "color.tone", "blend": "add"})
    with pytest.raises(PipelineError, match="смешивания"):
        Pipeline.from_dict(raw)


def test_opacity_mixes_effect_with_input():
    from ditherstudio.core.color import luminance

    image = _gradient()
    pipeline = Pipeline()
    pipeline.add("color.grayscale", opacity=0.5)
    result = pipeline.render(image, RenderContext())
    gray = np.repeat(luminance(image.rgb)[:, :, None], 3, axis=2)
    expected = image.rgb * 0.5 + gray * 0.5
    assert np.allclose(result.rgb, expected, atol=1e-5)


def test_multiply_blend_with_white_keeps_input(fill_effect):
    fill_effect.value = 1.0
    image = _gradient()
    pipeline = Pipeline()
    pipeline.add("test.fill", blend="multiply")
    result = pipeline.render(image, RenderContext())
    assert np.allclose(result.rgb, image.rgb, atol=1e-6)


def test_render_cache_reuses_prefix_and_invalidates_tail(fill_effect):
    image = _image()
    pipeline = Pipeline()
    first = pipeline.add("test.fill")
    second = pipeline.add("test.fill")
    cache = RenderCache()
    pipeline.render(image, RenderContext(), cache)
    assert fill_effect.calls == 2
    pipeline.render(image, RenderContext(), cache)
    assert fill_effect.calls == 2  # both steps came from the cache

    second.opacity = 0.5  # only the tail changes
    pipeline.render(image, RenderContext(), cache)
    assert fill_effect.calls == 3

    first.opacity = 0.5  # the prefix changes, so both run again
    pipeline.render(image, RenderContext(), cache)
    assert fill_effect.calls == 5

    cache.clear()
    pipeline.render(image, RenderContext(), cache)
    assert fill_effect.calls == 7


def test_cache_is_bounded():
    cache = RenderCache(max_entries=2)
    cache.put("a", _image())
    cache.put("b", _image())
    cache.put("c", _image())
    assert len(cache) == 2
    assert cache.get("a") is None
    assert cache.get("c") is not None


def test_cache_respects_total_pixel_budget():
    cache = RenderCache(max_entries=10, max_pixels=100)
    cache.put("a", _image(height=8, width=8))  # 64 px
    cache.put("b", _image(height=8, width=8))  # 64 px, total 128 > 100
    assert len(cache) == 1
    assert cache.get("a") is None
    assert cache.get("b") is not None
