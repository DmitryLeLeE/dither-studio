"""Preview scaling, full-resolution export, cancel and progress."""

from __future__ import annotations

import numpy as np
import pytest
from PIL import Image

from ditherstudio.core.errors import ImageSaveError, RenderCancelled
from ditherstudio.core.image import ImageData, load_image
from ditherstudio.core.pipeline import Pipeline
from ditherstudio.core.renderer import (
    export_image,
    new_cancel_flag,
    preview_scale,
    render_full,
    render_preview,
)
from tests.conftest import make_photo


def _pipeline() -> Pipeline:
    pipeline = Pipeline()
    pipeline.add("dither.ordered", {"palette": "gameboy"})
    pipeline.add("retro.vignette", {"strength": 0.2})
    return pipeline


def test_preview_scale_math():
    assert preview_scale(800, 600, 1600) == 1.0
    assert preview_scale(3200, 2400, 1600) == 0.5
    assert preview_scale(100, 4000, 1600) == 0.4
    with pytest.raises(ValueError):
        preview_scale(100, 100, 4)


def test_preview_preserves_aspect_and_uses_scale():
    image = make_photo(200, 300)
    result = render_preview(image, _pipeline(), max_dim=100)
    assert result.scale == pytest.approx(100 / 300)
    assert result.image.size == (100, 67)
    assert result.original.size == (100, 67)
    assert result.image.size == result.original.size
    assert result.elapsed >= 0
    assert result.full is False


def test_preview_does_not_use_full_buffer_for_export(tmp_path):
    image = make_photo(96, 128)
    pipeline = _pipeline()
    preview = render_preview(image, pipeline, max_dim=32)
    assert preview.image.width == 32
    full = render_full(image, pipeline)
    assert full.full is True
    assert full.image.size == (128, 96)
    target = tmp_path / "full.png"
    exported = export_image(image, pipeline, target, overwrite=False)
    assert exported.size == (128, 96)
    loaded = load_image(target)
    assert loaded.size == (128, 96)
    assert target.is_file()


def test_export_refuses_existing(tmp_path):
    image = make_photo(16, 16)
    target = tmp_path / "x.png"
    target.write_bytes(b"keep")
    with pytest.raises(ImageSaveError):
        export_image(image, _pipeline(), target)
    assert target.read_bytes() == b"keep"


def test_export_alpha_preserved(tmp_path):
    rgb = np.full((16, 20, 3), 0.4, dtype=np.float32)
    alpha = np.linspace(0, 1, 20, dtype=np.float32)[None, :].repeat(16, axis=0)
    image = ImageData(rgb, alpha)
    target = tmp_path / "alpha.png"
    export_image(image, Pipeline(), target)
    loaded = load_image(target)
    assert loaded.alpha is not None
    np.testing.assert_allclose(loaded.alpha, alpha, atol=2 / 255)


def test_render_cancel():
    image = make_photo(64, 64)
    cancel = new_cancel_flag()
    cancel[0] = 1
    with pytest.raises(RenderCancelled):
        render_full(image, _pipeline(), cancel=cancel)
    with pytest.raises(RenderCancelled):
        render_preview(image, _pipeline(), cancel=cancel)


def test_progress_is_monotonic_and_complete():
    image = make_photo(48, 64)
    events: list[float] = []
    render_full(image, _pipeline(), progress=lambda f, _m: events.append(f))
    assert events
    assert events == sorted(events)
    assert events[-1] == pytest.approx(1.0)


def test_export_reports_size_and_times(tmp_path):
    image = make_photo(32, 40)
    result = export_image(image, Pipeline(), tmp_path / "out.png")
    assert result.size == (40, 32)
    assert result.path.is_file()
    assert result.elapsed >= result.render_elapsed >= 0
