"""Unit tests for Stage 2-4 modules: Shape Designer, Palette Studio, Animation and Print Workflow."""

from __future__ import annotations

import numpy as np

from ditherstudio.core.animation import AnimationFrame, AnimationTimeline, KeyframedTrack
from ditherstudio.core.effects import get_effect
from ditherstudio.core.effects.base import RenderContext
from ditherstudio.core.image import ImageData
from ditherstudio.core.palette_studio import (
    build_gradient_image,
    export_palette_json,
    generate_harmony,
    generate_random_palette,
    import_palette_json,
    sort_palette,
)
from ditherstudio.core.params import default_params
from ditherstudio.core.pipeline import Pipeline
from ditherstudio.core.print_workflow import compute_ink_coverage, tiled_apply


def test_shape_designer_modes_and_shapes() -> None:
    eff = get_effect("halftone.shape_designer")
    img = ImageData(rgb=np.linspace(0.0, 1.0, 32 * 32 * 3, dtype=np.float32).reshape(32, 32, 3))
    params = default_params(eff.params)
    res_ranges = eff.apply(img, params, RenderContext())
    assert res_ranges.rgb.shape == (32, 32, 3)

    for shape in ("circle", "square", "triangle", "line", "diamond"):
        p = dict(params, mode="single", shape=shape, jitter=0.1)
        res = eff.apply(img, p, RenderContext())
        assert res.rgb.shape == (32, 32, 3)
        assert np.all((res.rgb >= 0.0) & (res.rgb <= 1.0))


def test_palette_studio_harmonies_gradient_and_json() -> None:
    triadic = generate_harmony("#FF55AA", "triadic")
    assert len(triadic) == 3
    tetradic = generate_harmony("#336699", "tetradic")
    assert len(tetradic) == 4

    rnd = generate_random_palette(6, seed=7)
    assert len(rnd) == 6
    sorted_lum = sort_palette(rnd, by="luminance")
    assert len(sorted_lum) == 6

    grad = build_gradient_image(triadic, width=128, height=16)
    assert grad.rgb.shape == (16, 128, 3)

    payload = export_palette_json("Test", triadic)
    name, loaded = import_palette_json(payload)
    assert name == "Test"
    assert loaded == triadic


def test_animation_timeline_and_keyframe_interpolation() -> None:
    pipeline = Pipeline()
    step = pipeline.add("halftone.shape_designer")
    track = KeyframedTrack(step.uid, "cell_size")
    track.add(0.0, 8.0, "linear")
    track.add(200.0, 24.0)
    assert track.evaluate(100.0) == 16.0

    frames = [
        AnimationFrame(ImageData(rgb=np.full((16, 16, 3), 0.2, dtype=np.float32)), duration_ms=100),
        AnimationFrame(ImageData(rgb=np.full((16, 16, 3), 0.8, dtype=np.float32)), duration_ms=150),
    ]
    tl = AnimationTimeline(frames=frames, tracks=[track])
    assert tl.total_duration_ms() == 250
    out0 = tl.render_frame(pipeline, 0)
    out1 = tl.render_frame(pipeline, 1)
    assert out0.duration_ms == 100
    assert out1.duration_ms == 150
    assert out0.image.rgb.shape == (16, 16, 3)


def test_print_workflow_tiled_and_ink_coverage() -> None:
    img = ImageData(rgb=np.random.default_rng(42).random((140, 140, 3), dtype=np.float32))
    out = tiled_apply(img, lambda x: x, tile_size=64, overlap=8)
    assert np.allclose(img.rgb, out.rgb)

    cov = compute_ink_coverage(img.rgb, tac_limit=300.0)
    assert 0.0 <= cov["mean_tac"] <= 400.0
    assert 0.0 <= cov["over_limit_pct"] <= 100.0
