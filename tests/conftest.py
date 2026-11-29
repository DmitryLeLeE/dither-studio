"""Shared pytest fixtures and deterministic test images."""

from __future__ import annotations

import os
import sys
import tempfile
from pathlib import Path

import numpy as np
import pytest
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

_TEST_TMP = Path(__file__).resolve().parent / "tmp"
_TEST_TMP.mkdir(parents=True, exist_ok=True)
_SESSION_TMP = Path(tempfile.mkdtemp(prefix="dither-tests-", dir=_TEST_TMP))
# Keep autosave snapshots and thumbnails inside the workspace: the sandbox does
# not allow child processes to write to %APPDATA%, and a leftover snapshot must
# never trigger the recovery dialog in an unrelated test.
os.environ.setdefault("DITHERSTUDIO_AUTOSAVE_DIR", str(_SESSION_TMP / "autosave"))
os.environ.setdefault("DITHERSTUDIO_THUMBS_DIR", str(_SESSION_TMP / "thumbs"))
os.environ.setdefault("DITHERSTUDIO_NO_RECOVERY", "1")

from ditherstudio.core.image import ImageData, load_image  # noqa: E402

FIXTURES = Path(__file__).resolve().parent / "fixtures"


def make_gradient(height: int = 48, width: int = 64) -> ImageData:
    y, x = np.mgrid[0:height, 0:width].astype(np.float32)
    rgb = np.stack(
        [
            x / max(1, width - 1),
            y / max(1, height - 1),
            0.5 + 0.35 * np.sin(x / 7.0) * np.cos(y / 9.0),
        ],
        axis=2,
    )
    return ImageData(np.clip(rgb, 0.0, 1.0))


def make_photo(height: int = 192, width: int = 256) -> ImageData:
    """A deterministic photo-like test card: gradients, discs, noise."""

    y, x = np.mgrid[0:height, 0:width].astype(np.float32)
    nx = (x / max(1, width - 1)) * 2.0 - 1.0
    ny = (y / max(1, height - 1)) * 2.0 - 1.0
    base = np.stack(
        [
            0.35 + 0.35 * nx + 0.15 * np.sin(ny * 5.0),
            0.40 + 0.25 * ny + 0.20 * np.cos(nx * 4.0),
            0.45 + 0.25 * np.sin((nx + ny) * 3.0),
        ],
        axis=2,
    )
    discs = np.zeros((height, width), dtype=np.float32)
    for cx, cy, radius, value in (
        (-0.45, -0.35, 0.28, 0.55),
        (0.55, 0.25, 0.35, -0.35),
        (0.05, 0.6, 0.16, 0.4),
    ):
        mask = (nx - cx) ** 2 + (ny - cy) ** 2 <= radius**2
        discs[mask] += value
    base += discs[:, :, None]
    rng = np.random.default_rng(20240117)
    base += rng.normal(0.0, 0.025, base.shape).astype(np.float32)
    # A hard-edged bright bar makes resampling and dithering visible.
    base[height // 8 : height // 5, width // 6 : width // 2] += 0.25
    return ImageData(np.clip(base, 0.0, 1.0))


def make_alpha(height: int = 32, width: int = 32) -> ImageData:
    y, x = np.mgrid[0:height, 0:width].astype(np.float32)
    rgb = np.stack([x / width, y / height, 0.6 + 0.2 * np.sin(x / 3.0)], axis=2)
    alpha = np.clip((x / width + y / height) / 1.4, 0.0, 1.0)
    alpha[: height // 4, : width // 4] = 0.0
    return ImageData(np.clip(rgb, 0.0, 1.0), alpha)


def assert_valid_image(image: ImageData, height: int, width: int) -> None:
    assert image.rgb.shape == (height, width, 3)
    assert image.rgb.dtype == np.float32
    assert np.isfinite(image.rgb).all()
    assert float(image.rgb.min()) >= -1e-6
    assert float(image.rgb.max()) <= 1.000001
    if image.alpha is not None:
        assert image.alpha.shape == (height, width)
        assert np.isfinite(image.alpha).all()


@pytest.fixture(scope="session")
def qapp():
    from PySide6.QtWidgets import QApplication

    from ditherstudio.gui.theme import apply_theme

    app = QApplication.instance() or QApplication([])
    apply_theme(app)
    yield app


@pytest.fixture(scope="session")
def gradient() -> ImageData:
    return make_gradient()


@pytest.fixture(scope="session")
def photo() -> ImageData:
    return make_photo()


@pytest.fixture(scope="session")
def photo_small() -> ImageData:
    from ditherstudio.core.image import resize_image

    return resize_image(make_photo(), (128, 96))


@pytest.fixture(scope="session")
def alpha_image() -> ImageData:
    return make_alpha()


@pytest.fixture(scope="session")
def control_photo_path() -> Path:
    path = FIXTURES / "control_photo.png"
    if not path.is_file():
        image = make_photo()
        data, _ = image.to_uint8()
        path.parent.mkdir(parents=True, exist_ok=True)
        Image.fromarray(data, "RGB").save(path)
    return path


@pytest.fixture(scope="session")
def control_photo(control_photo_path: Path) -> ImageData:
    return load_image(control_photo_path)
