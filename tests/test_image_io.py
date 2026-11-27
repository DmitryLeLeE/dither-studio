"""Image loading/saving, alpha, bit depth, EXIF and failure paths."""

from __future__ import annotations

import numpy as np
import pytest
from PIL import Image

from ditherstudio.core.errors import ImageLoadError, ImageSaveError
from ditherstudio.core.image import ImageData, load_image, resize_image, save_image
from tests.conftest import assert_valid_image, make_alpha


def _rgb_bytes(height: int = 4, width: int = 5) -> np.ndarray:
    y, x = np.mgrid[0:height, 0:width]
    arr = np.stack([x * 40, y * 50, (x + y) * 20], axis=2).clip(0, 255).astype(np.uint8)
    return arr


def test_png_roundtrip_rgb(tmp_path):
    arr = _rgb_bytes()
    image = ImageData(arr.astype(np.float32) / 255.0)
    path = tmp_path / "out.png"
    save_image(image, path)
    loaded = load_image(path)
    assert loaded.size == (5, 4)
    assert loaded.alpha is None
    np.testing.assert_allclose(loaded.rgb, arr / 255.0, atol=1e-6)


def test_png_roundtrip_alpha(tmp_path):
    image = make_alpha(17, 23)
    path = tmp_path / "alpha.png"
    save_image(image, path)
    loaded = load_image(path)
    assert loaded.alpha is not None
    np.testing.assert_allclose(loaded.rgb, image.rgb, atol=2 / 255)
    np.testing.assert_allclose(loaded.alpha, image.alpha, atol=2 / 255)


def test_grayscale_source_replicates(tmp_path):
    path = tmp_path / "gray.png"
    arr = np.tile(np.linspace(0, 255, 13, dtype=np.uint8), (7, 1))
    Image.fromarray(arr, "L").save(path)
    loaded = load_image(path)
    assert_valid_image(loaded, 7, 13)
    np.testing.assert_allclose(loaded.rgb[:, :, 0], loaded.rgb[:, :, 1])
    np.testing.assert_allclose(loaded.rgb[:, :, 1], loaded.rgb[:, :, 2])


def test_16bit_png_is_scaled(tmp_path):
    path = tmp_path / "gray16.png"
    arr = np.array([[0, 32768, 65535]], dtype=np.uint16)
    Image.fromarray(arr).save(path)
    loaded = load_image(path)
    assert loaded.size == (3, 1)
    np.testing.assert_allclose(loaded.rgb[0, :, 0], [0.0, 32768 / 65535, 1.0], atol=1e-4)


def test_corrupted_file_raises(tmp_path):
    path = tmp_path / "broken.png"
    path.write_bytes(b"this is not a png")
    with pytest.raises(ImageLoadError):
        load_image(path)


def test_missing_file_raises(tmp_path):
    with pytest.raises(ImageLoadError):
        load_image(tmp_path / "nope.png")


def test_pixel_limit(tmp_path):
    path = tmp_path / "big.png"
    Image.new("RGB", (100, 100)).save(path)
    with pytest.raises(ImageLoadError, match="лимит"):
        load_image(path, max_pixels=1000)


def test_save_refuses_overwrite(tmp_path):
    image = ImageData(np.zeros((2, 2, 3), dtype=np.float32))
    path = tmp_path / "exists.png"
    path.write_bytes(b"keep")
    with pytest.raises(ImageSaveError, match="существует"):
        save_image(image, path)
    assert path.read_bytes() == b"keep"
    save_image(image, path, overwrite=True)
    assert path.stat().st_size > 4


def test_unsupported_extension(tmp_path):
    image = ImageData(np.zeros((2, 2, 3), dtype=np.float32))
    with pytest.raises(ImageSaveError, match="формат"):
        save_image(image, tmp_path / "x.xyz")


def test_jpeg_flattens_alpha(tmp_path):
    image = ImageData(
        np.tile(np.array([1.0, 0.0, 0.0], dtype=np.float32), (4, 4, 1)),
        np.zeros((4, 4), dtype=np.float32),
    )
    path = tmp_path / "flat.jpg"
    save_image(image, path, background=(1.0, 1.0, 1.0), quality=95)
    loaded = load_image(path)
    assert loaded.alpha is None
    # JPEG is lossy, but a opaque white composite must stay near white.
    assert loaded.rgb.mean() > 0.95


def test_resize_odd_and_one_pixel():
    image = ImageData(np.ones((5, 3, 3), dtype=np.float32) * 0.5)
    resized = resize_image(image, (1, 1))
    assert resized.size == (1, 1)
    np.testing.assert_allclose(resized.rgb, 0.5, atol=1e-6)
    resized2 = resize_image(image, (7, 2))
    assert resized2.size == (7, 2)
    assert_valid_image(resized2, 2, 7)


def test_exif_orientation_applied(tmp_path):
    path = tmp_path / "oriented.jpg"
    arr = np.zeros((6, 10, 3), dtype=np.uint8)
    arr[:, :5] = [255, 0, 0]
    pil = Image.fromarray(arr, "RGB")
    exif = pil.getexif()
    exif[274] = 6  # rotate 90 CW on display
    pil.save(path, exif=exif, quality=95)
    loaded = load_image(path)
    assert loaded.size == (6, 10)


def test_invalid_image_data_rejected():
    with pytest.raises(ValueError):
        ImageData(np.zeros((2, 2, 3), dtype=np.float32) + 2.0)
    with pytest.raises(ValueError):
        ImageData(np.zeros((2, 2, 3), dtype=np.float32), np.zeros((3, 3), dtype=np.float32))
    with pytest.raises(ValueError):
        ImageData(np.zeros((2, 2, 2), dtype=np.float32))
