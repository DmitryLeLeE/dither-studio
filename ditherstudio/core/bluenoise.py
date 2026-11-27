"""Blue-noise mask generation and loading.

The shipped mask is generated once by ``tools/make_assets.py`` with a
spectral high-pass filter and rank normalisation.  If the asset is missing the
same deterministic generator runs at runtime, so previews never depend on a
file that was accidentally excluded from a build.
"""

from __future__ import annotations

from functools import lru_cache
from pathlib import Path

import numpy as np
from PIL import Image

BLUE_NOISE_SIZE = 256
BLUE_NOISE_SEED = 20240117


def generate_blue_noise(size: int = BLUE_NOISE_SIZE, seed: int = BLUE_NOISE_SEED) -> np.ndarray:
    """Return a float32 mask in [0,1) with suppressed low frequencies."""

    if size < 8:
        raise ValueError("Размер blue-noise должен быть не меньше 8")
    rng = np.random.default_rng(seed)
    white = rng.standard_normal((size, size)).astype(np.float32)
    spectrum = np.fft.fftshift(np.fft.fft2(white))
    fy = np.fft.fftshift(np.fft.fftfreq(size))[:, None]
    fx = np.fft.fftshift(np.fft.fftfreq(size))[None, :]
    radius = np.sqrt(fx * fx + fy * fy)
    # Gaussian high-pass: zero at DC, almost one at Nyquist.
    high_pass = 1.0 - np.exp(-((radius / 0.10) ** 2))
    filtered = np.real(np.fft.ifft2(np.fft.ifftshift(spectrum * high_pass)))
    # Rank transform turns any distribution into a perfectly uniform mask.
    order = np.argsort(filtered, axis=None, kind="stable")
    ranks = np.empty(size * size, dtype=np.float32)
    ranks[order] = np.linspace(0.0, 1.0, size * size, endpoint=False, dtype=np.float32)
    return ranks.reshape(size, size)


def _asset_path() -> Path:
    return Path(__file__).resolve().parent.parent / "assets" / "blue_noise_256.png"


@lru_cache(maxsize=1)
def load_blue_noise() -> np.ndarray:
    path = _asset_path()
    if path.is_file():
        with Image.open(path) as im:
            arr = np.asarray(im.convert("L"), dtype=np.float32) / 255.0
        if arr.shape == (BLUE_NOISE_SIZE, BLUE_NOISE_SIZE):
            return np.ascontiguousarray(arr)
    return generate_blue_noise()


def tile_noise(mask: np.ndarray, height: int, width: int) -> np.ndarray:
    mask = np.asarray(mask, dtype=np.float32)
    reps_y = int(np.ceil(height / mask.shape[0]))
    reps_x = int(np.ceil(width / mask.shape[1]))
    tiled = np.tile(mask, (reps_y, reps_x))
    return tiled[:height, :width]
