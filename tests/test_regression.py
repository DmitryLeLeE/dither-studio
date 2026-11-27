"""Regression tests against committed control images and preset hashes."""

from __future__ import annotations

import hashlib
import json
from pathlib import Path

import numpy as np
import pytest
from PIL import Image

from ditherstudio.core.image import resize_image
from ditherstudio.core.presets import BUILTIN_PRESETS
from tests.conftest import make_photo

GOLDEN = Path(__file__).resolve().parent / "golden"


def _data(image) -> np.ndarray:
    return np.rint(np.clip(image.rgb, 0.0, 1.0) * 255.0).astype(np.uint8)


@pytest.fixture(scope="module")
def golden_hashes() -> dict[str, str]:
    path = GOLDEN / "preset_hashes.json"
    if not path.is_file():
        pytest.fail("Нет tests/golden/preset_hashes.json — запустите tools/make_golden.py")
    return json.loads(path.read_text(encoding="utf-8"))["hashes"]


@pytest.fixture(scope="module")
def small_fixture():
    path = Path(__file__).resolve().parent / "fixtures" / "control_photo_small.png"
    if path.is_file():
        with Image.open(path) as im:
            return np.asarray(im.convert("RGB"), dtype=np.float32) / 255.0
    return resize_image(make_photo(), (128, 96)).rgb


@pytest.mark.parametrize("preset", BUILTIN_PRESETS, ids=lambda p: p.key)
def test_preset_matches_golden(preset, small_fixture, golden_hashes):
    from ditherstudio.core.image import ImageData

    image = ImageData(small_fixture.copy())
    out = preset.pipeline().render(image)
    data = _data(out)
    digest = hashlib.sha256(data.tobytes()).hexdigest()
    assert digest == golden_hashes[preset.key], (
        f"Регрессия пресета {preset.key}: хеш {digest[:12]} != {golden_hashes[preset.key][:12]}. "
        "Если изменение алгоритма намеренное — запустите tools/make_golden.py."
    )
    golden_path = GOLDEN / f"{preset.key}.png"
    with Image.open(golden_path) as im:
        golden = np.asarray(im.convert("RGB"), dtype=np.uint8)
    np.testing.assert_array_equal(data, golden)


def test_control_fixture_is_stable():
    fixture = Path(__file__).resolve().parent / "fixtures" / "control_photo.png"
    with Image.open(fixture) as im:
        data = np.asarray(im.convert("RGB"), dtype=np.uint8)
    assert data.shape == (192, 256, 3)
    assert data.std() > 20  # not a flat image
