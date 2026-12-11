"""Colour maths, palette matching and adaptive palette generation.

Processing happens in sRGB-encoded floats because that is what classic
dithering kernels expect.  Perceptual operations (palette matching and
adaptive palettes) can optionally use Oklab.
"""

from __future__ import annotations

from typing import Iterable, Sequence

import numpy as np

# sRGB <-> linear light (IEC 61966-2-1).
_SRGB_A = 0.055


def srgb_to_linear(value: np.ndarray | float) -> np.ndarray:
    arr = np.asarray(value, dtype=np.float32)
    low = arr / 12.92
    high = ((arr + _SRGB_A) / (1.0 + _SRGB_A)) ** 2.4
    return np.where(arr <= 0.04045, low, high).astype(np.float32)


def linear_to_srgb(value: np.ndarray | float) -> np.ndarray:
    arr = np.asarray(value, dtype=np.float32)
    low = arr * 12.92
    high = 1.055 * np.power(np.maximum(arr, 0.0), 1.0 / 2.4) - 0.055
    return np.where(arr <= 0.0031308, low, high).astype(np.float32)


_RGB_TO_LMS = np.array(
    [
        [0.4122214708, 0.5363325363, 0.0514459929],
        [0.2119034982, 0.6806995451, 0.1073969566],
        [0.0883024619, 0.2817188376, 0.6299787005],
    ],
    dtype=np.float32,
)
_LMS_TO_LAB = np.array(
    [
        [0.2104542553, 0.7936177850, -0.0040720468],
        [1.9779984951, -2.4285922050, 0.4505937099],
        [0.0259040371, 0.7827717662, -0.8086757660],
    ],
    dtype=np.float32,
)
_LAB_TO_LMS = np.array(
    [
        [1.0, 0.3963377774, 0.2158037573],
        [1.0, -0.1055613458, -0.0638541728],
        [1.0, -0.0894841775, -1.2914855480],
    ],
    dtype=np.float32,
)
_LMS_TO_RGB = np.linalg.inv(_RGB_TO_LMS).astype(np.float32)


def rgb_to_oklab(rgb: np.ndarray) -> np.ndarray:
    """Convert an sRGB array (..., 3) in [0,1] to Oklab."""

    arr = np.asarray(rgb, dtype=np.float32)
    linear = srgb_to_linear(arr)
    lms = linear @ _RGB_TO_LMS.T
    lms_ = np.cbrt(np.maximum(lms, 1e-12))
    return (lms_ @ _LMS_TO_LAB.T).astype(np.float32)


def oklab_to_rgb(lab: np.ndarray) -> np.ndarray:
    arr = np.asarray(lab, dtype=np.float32)
    lms_ = arr @ _LAB_TO_LMS.T
    lms = lms_**3
    linear = lms @ _LMS_TO_RGB.T
    return np.clip(linear_to_srgb(linear), 0.0, 1.0)


def luminance(rgb: np.ndarray) -> np.ndarray:
    """Rec.709 relative luminance of sRGB-encoded values (perceptual grey)."""

    arr = np.asarray(rgb, dtype=np.float32)
    return (
        0.2126 * arr[..., 0] + 0.7152 * arr[..., 1] + 0.0722 * arr[..., 2]
    ).astype(np.float32)


def parse_hex_color(text: str) -> tuple[float, float, float]:
    """Parse ``#RGB`` or ``#RRGGBB`` into three floats."""

    value = str(text).strip()
    if value.startswith("#"):
        value = value[1:]
    if len(value) == 3:
        value = "".join(ch * 2 for ch in value)
    if len(value) != 6:
        raise ValueError(f"Недопустимый цвет: {text!r}")
    try:
        rgb = tuple(int(value[i : i + 2], 16) / 255.0 for i in (0, 2, 4))
    except ValueError as exc:
        raise ValueError(f"Недопустимый цвет: {text!r}") from exc
    return rgb  # type: ignore[return-value]


def color_to_hex(rgb: Sequence[float]) -> str:
    values = np.clip(np.asarray(rgb, dtype=np.float32), 0.0, 1.0)
    ints = np.rint(values * 255.0).astype(int)
    return "#{:02X}{:02X}{:02X}".format(*ints)


def parse_hex_palette(text: str) -> np.ndarray:
    """Parse a comma/space/newline separated list of hex colours."""

    tokens = [token for token in str(text).replace(";", ",").replace("\n", ",").split(",") if token.strip()]
    if not tokens:
        raise ValueError("Палитра пуста")
    colors = np.array([parse_hex_color(token) for token in tokens], dtype=np.float32)
    return colors


def validate_palette(palette: np.ndarray, *, min_colors: int = 1) -> np.ndarray:
    arr = np.asarray(palette, dtype=np.float32)
    if arr.ndim != 2 or arr.shape[1] != 3:
        raise ValueError("Палитра должна иметь форму (N, 3)")
    if arr.shape[0] < min_colors:
        raise ValueError(f"В палитре должно быть не меньше {min_colors} цветов")
    if not np.isfinite(arr).all():
        raise ValueError("Палитра содержит NaN")
    return np.clip(arr, 0.0, 1.0)


def _distance_space(colors: np.ndarray, space: str) -> np.ndarray:
    if space == "rgb":
        return colors
    if space == "oklab":
        return rgb_to_oklab(colors)
    raise ValueError(f"Неизвестное цветовое пространство: {space}")


def nearest_palette_index(
    rgb: np.ndarray,
    palette: np.ndarray,
    *,
    space: str = "rgb",
    chunk: int = 1 << 18,
) -> np.ndarray:
    """Return the index of the nearest palette entry for every pixel.

    Work is chunked so that a 4K image does not allocate a full
    ``(pixels, palette)`` distance matrix at once.
    """

    arr = np.asarray(rgb, dtype=np.float32)
    pal = validate_palette(palette)
    if arr.ndim != 3 or arr.shape[2] != 3:
        raise ValueError("rgb должен иметь форму (H, W, 3)")
    height, width = arr.shape[:2]
    flat = arr.reshape(-1, 3)
    pal_space = _distance_space(pal, space).astype(np.float32)
    pal_norm = np.einsum("ij,ij->i", pal_space, pal_space)
    out = np.empty(flat.shape[0], dtype=np.int32)
    step = max(4096, int(chunk))
    for start in range(0, flat.shape[0], step):
        block = flat[start : start + step]
        block_space = _distance_space(block, space).astype(np.float32)
        distances = (
            np.einsum("ij,ij->i", block_space, block_space)[:, None]
            - 2.0 * (block_space @ pal_space.T)
            + pal_norm[None, :]
        )
        out[start : start + block.shape[0]] = np.argmin(distances, axis=1)
    return out.reshape(height, width)


def map_to_palette(rgb: np.ndarray, palette: np.ndarray, *, space: str = "rgb") -> np.ndarray:
    """Replace every pixel with its nearest palette colour (no dithering)."""

    pal = validate_palette(palette)
    indices = nearest_palette_index(rgb, pal, space=space)
    return pal[indices]


def _sample_pixels(rgb: np.ndarray, max_samples: int, seed: int) -> np.ndarray:
    flat = np.asarray(rgb, dtype=np.float32).reshape(-1, 3)
    if flat.shape[0] <= max_samples:
        return flat
    rng = np.random.default_rng(seed)
    indices = rng.choice(flat.shape[0], size=max_samples, replace=False)
    return flat[np.sort(indices)]


def median_cut_palette(
    rgb: np.ndarray,
    colors: int,
    *,
    max_samples: int = 200_000,
    seed: int = 0,
    refine: bool = True,
    refine_iterations: int = 8,
) -> np.ndarray:
    """Build an adaptive palette with median cut + optional k-means.

    Splitting is done in Oklab and the resulting centres are converted back to
    sRGB, which avoids the strong blue bias of naive RGB median cut on photos.
    The result is deterministic for a given seed and sample cap.
    """

    if colors < 2 or colors > 256:
        raise ValueError("Число цветов должно быть от 2 до 256")
    sample = _sample_pixels(rgb, max_samples, seed)
    labs = rgb_to_oklab(sample)
    boxes: list[np.ndarray] = [np.arange(labs.shape[0], dtype=np.int32)]
    while len(boxes) < colors:
        # Split the box with the largest weighted extent in Oklab.
        best_index = -1
        best_score = -1.0
        best_axis = 0
        for index, members in enumerate(boxes):
            if members.size < 2:
                continue
            values = labs[members]
            ranges = values.max(axis=0) - values.min(axis=0)
            axis = int(np.argmax(ranges))
            score = float(ranges[axis]) * np.sqrt(members.size)
            if score > best_score:
                best_score, best_index, best_axis = score, index, axis
        if best_index < 0 or best_score <= 1e-7:
            break
        members = boxes.pop(best_index)
        values = labs[members, best_axis]
        order = np.argsort(values, kind="stable")
        members = members[order]
        middle = members.size // 2
        boxes.append(members[:middle])
        boxes.append(members[middle:])

    centres = np.array([labs[members].mean(axis=0) for members in boxes], dtype=np.float32)
    if refine and centres.shape[0] >= 2:
        centres = _kmeans_refine(labs, centres, iterations=refine_iterations)
    palette = oklab_to_rgb(centres)
    palette = _dedupe(np.clip(palette, 0.0, 1.0))
    # Stable, human-friendly order (dark to light).
    palette = palette[np.argsort(luminance(palette), kind="stable")]
    return palette.astype(np.float32)


def _kmeans_refine(
    labs: np.ndarray,
    centres: np.ndarray,
    *,
    iterations: int,
    chunk: int = 32_768,
) -> np.ndarray:
    centres = centres.astype(np.float32).copy()
    k = centres.shape[0]
    total = labs.shape[0]
    step = max(4096, int(chunk))
    for _ in range(max(1, iterations)):
        centre_norm = np.einsum("ij,ij->i", centres, centres)
        sums = np.zeros((k, 3), dtype=np.float64)
        counts = np.zeros(k, dtype=np.int64)
        for start in range(0, total, step):
            block = labs[start : start + step]
            distances = (
                np.einsum("ij,ij->i", block, block)[:, None]
                - 2.0 * (block @ centres.T)
                + centre_norm[None, :]
            )
            assignment = np.argmin(distances, axis=1)
            counts += np.bincount(assignment, minlength=k)
            for channel in range(3):
                sums[:, channel] += np.bincount(
                    assignment, weights=block[:, channel], minlength=k
                )
        changed = False
        for index in range(k):
            if counts[index] > 0:
                mean = (sums[index] / counts[index]).astype(np.float32)
                if not np.allclose(mean, centres[index], atol=1e-6):
                    centres[index] = mean
                    changed = True
        if not changed:
            break
    return centres


def _dedupe(palette: np.ndarray, tolerance: float = 0.5 / 255.0) -> np.ndarray:
    kept: list[np.ndarray] = []
    for color in palette:
        if not any(np.linalg.norm(color - other) <= tolerance for other in kept):
            kept.append(color)
    return np.asarray(kept, dtype=np.float32)


def palette_from_colors(colors: Iterable[Sequence[float]]) -> np.ndarray:
    return validate_palette(np.asarray(list(colors), dtype=np.float32))
