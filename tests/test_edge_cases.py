"""Edge cases required by the specification."""

from __future__ import annotations

import numpy as np
import pytest
from PIL import Image

from ditherstudio.core.effects import list_effects
from ditherstudio.core.effects.base import RenderContext
from ditherstudio.core.errors import PipelineError
from ditherstudio.core.image import ImageData, load_image, save_image
from ditherstudio.core.pipeline import Pipeline
from tests.conftest import make_alpha


TINY_CASES = (
    ("1x1", 1, 1),
    ("1x17", 1, 17),
    ("17x1", 17, 1),
    ("2x3", 2, 3),
    ("3x2", 3, 2),
    ("odd_37x29", 37, 29),
)


@pytest.mark.parametrize("name,width,height", TINY_CASES)
@pytest.mark.parametrize("effect", list_effects(), ids=lambda effect: effect.type_id)
def test_every_effect_on_tiny_and_odd_sizes(effect, name, width, height):
    y, x = np.mgrid[0:height, 0:width].astype(np.float32)
    rgb = np.stack(
        [
            x / max(1, width - 1) if width > 1 else np.full_like(x, 0.5),
            y / max(1, height - 1) if height > 1 else np.full_like(y, 0.5),
            np.full_like(x, 0.5),
        ],
        axis=2,
    )
    out = effect.apply(ImageData(rgb), effect.normalize(None), RenderContext())
    assert out.rgb.shape == (height, width, 3)
    assert np.isfinite(out.rgb).all()


@pytest.mark.parametrize("value", [0.0, 1.0])
@pytest.mark.parametrize("effect", list_effects(), ids=lambda effect: effect.type_id)
def test_every_effect_on_black_and_white(effect, value):
    image = ImageData(np.full((16, 16, 3), value, dtype=np.float32))
    out = effect.apply(image, effect.normalize(None), RenderContext())
    assert np.isfinite(out.rgb).all()
    assert out.rgb.min() >= -1e-6 and out.rgb.max() <= 1.000001


@pytest.mark.parametrize("effect", list_effects(), ids=lambda effect: effect.type_id)
def test_every_effect_on_grayscale(effect):
    image = ImageData(np.full((12, 20, 3), 0.5, dtype=np.float32))
    out = effect.apply(image, effect.normalize(None), RenderContext())
    assert out.rgb.shape == (12, 20, 3)


def test_transparent_png_roundtrip_and_effect(tmp_path):
    image = make_alpha(24, 32)
    path = tmp_path / "alpha.png"
    save_image(image, path)
    loaded = load_image(path)
    assert loaded.alpha is not None
    pipeline = Pipeline()
    pipeline.add("dither.ordered")
    result = pipeline.render(loaded)
    assert result.alpha is not None
    np.testing.assert_array_equal(result.alpha, loaded.alpha)


def test_large_image_pipeline(monkeypatch):
    height, width = 480, 640
    rng = np.random.default_rng(11)
    rgb = rng.random((height, width, 3), dtype=np.float32)
    image = ImageData(rgb)
    pipeline = Pipeline()
    pipeline.add("color.tone", {"contrast": 0.1})
    pipeline.add("dither.error_diffusion", {"algorithm": "floyd_steinberg", "palette": "gameboy"})
    pipeline.add("retro.scanlines", {"spacing": 4.0})
    out = pipeline.render(image)
    assert out.size == (width, height)
    assert np.isfinite(out.rgb).all()


def test_empty_pipeline_preserves_alpha(alpha_image):
    out = Pipeline().render(alpha_image)
    np.testing.assert_array_equal(out.rgb, alpha_image.rgb)
    np.testing.assert_array_equal(out.alpha, alpha_image.alpha)


def test_repeated_effect_chain():
    image = ImageData(np.full((32, 32, 3), 0.5, dtype=np.float32))
    effect = list_effects()[0]
    current = image
    for _ in range(3):
        current = effect.apply(current, effect.normalize(None), RenderContext())
        assert current.size == image.size
        assert np.isfinite(current.rgb).all()


def test_invalid_pipeline_json_reports_error(tmp_path):
    path = tmp_path / "bad.json"
    path.write_text("{ not json", encoding="utf-8")
    with pytest.raises(PipelineError):
        Pipeline.load(path)


def test_save_jpeg_to_missing_directory(tmp_path):
    from ditherstudio.core.errors import ImageSaveError

    image = ImageData(np.zeros((2, 2, 3), dtype=np.float32))
    with pytest.raises(ImageSaveError):
        save_image(image, tmp_path / "no" / "file.png")


def test_png_with_palette_transparency(tmp_path):
    path = tmp_path / "palette.png"
    pil = Image.new("P", (4, 4))
    pil.putpalette([0, 0, 0, 255, 0, 0] + [0] * 762)
    pil.info["transparency"] = 0
    pil.save(path)
    loaded = load_image(path)
    assert loaded.alpha is not None
    assert float(loaded.alpha[0, 0]) == 0.0
