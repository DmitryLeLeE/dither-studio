"""Small numerical helpers shared by retro/glitch effects."""

from __future__ import annotations

import numpy as np


def size_unit(width: int, height: int, reference: float = 1000.0) -> float:
    """Scale factor for spatial parameters.

    Effects describe distances in pixels *at a 1000 px reference size*, so the
    same preset looks identical on a 800 px preview and a 4000 px export.  The
    old absolute-pixel behaviour made dots and scanlines vanish on large photos.
    """

    return max(1.0, float(max(int(width), int(height)))) / float(reference)


def px(value: float, width: int, height: int, *, minimum: float = 1.0) -> float:
    """Convert a reference-size distance to pixels of this image."""

    return max(float(minimum), float(value) * size_unit(width, height))


def box_blur_plane(plane: np.ndarray, radius: int, passes: int = 1) -> np.ndarray:
    """Separable box blur with edge padding (used as a cheap Gaussian)."""

    radius = int(radius)
    if radius < 1:
        return np.asarray(plane, dtype=np.float32)
    out = np.asarray(plane, dtype=np.float32)
    for _ in range(max(1, passes)):
        out = _box_axis(out, radius, axis=0)
        out = _box_axis(out, radius, axis=1)
    return out


def _box_axis(plane: np.ndarray, radius: int, axis: int) -> np.ndarray:
    size = plane.shape[axis]
    pad = [(0, 0), (0, 0)]
    pad[axis] = (radius, radius)
    padded = np.pad(plane, pad, mode="edge")
    cumulative = np.cumsum(padded, axis=axis, dtype=np.float32)
    zero_shape = list(cumulative.shape)
    zero_shape[axis] = 1
    cumulative = np.concatenate([np.zeros(zero_shape, dtype=np.float32), cumulative], axis=axis)
    window = 2 * radius + 1
    if axis == 0:
        return (cumulative[window : window + size] - cumulative[:size]) / window
    return (cumulative[:, window : window + size] - cumulative[:, :size]) / window


def shift_plane(plane: np.ndarray, dx: float, dy: float) -> np.ndarray:
    """Bilinear translate with clamped edges (positive dx shifts right)."""

    if dx == 0.0 and dy == 0.0:
        return np.asarray(plane, dtype=np.float32)
    height, width = plane.shape
    ys = np.arange(height, dtype=np.float32) - float(dy)
    xs = np.arange(width, dtype=np.float32) - float(dx)
    y0 = np.floor(ys).astype(np.int32)
    x0 = np.floor(xs).astype(np.int32)
    fy = (ys - y0)[:, None]
    fx = (xs - x0)[None, :]
    y0c = np.clip(y0, 0, height - 1)
    y1c = np.clip(y0 + 1, 0, height - 1)
    x0c = np.clip(x0, 0, width - 1)
    x1c = np.clip(x0 + 1, 0, width - 1)
    p = np.asarray(plane, dtype=np.float32)
    top = p[y0c[:, None], x0c[None, :]] * (1.0 - fx) + p[y0c[:, None], x1c[None, :]] * fx
    bottom = p[y1c[:, None], x0c[None, :]] * (1.0 - fx) + p[y1c[:, None], x1c[None, :]] * fx
    return top * (1.0 - fy) + bottom * fy


def shift_rows(plane: np.ndarray, offsets: np.ndarray) -> np.ndarray:
    """Horizontal bilinear shift, one offset per row (positive = right)."""

    height, width = plane.shape
    p = np.asarray(plane, dtype=np.float32)
    ys = np.arange(height)[:, None]
    xs = np.arange(width, dtype=np.float32)[None, :] - np.asarray(offsets, dtype=np.float32)[:, None]
    x0 = np.floor(xs).astype(np.int32)
    fx = xs - x0
    x0c = np.clip(x0, 0, width - 1)
    x1c = np.clip(x0 + 1, 0, width - 1)
    left = p[ys, x0c] * (1.0 - fx)
    right = p[ys, x1c] * fx
    return left + right


def sample_plane(
    plane: np.ndarray,
    xs: np.ndarray,
    ys: np.ndarray,
    *,
    outside: float = 0.0,
) -> np.ndarray:
    """Bilinear sample at float coordinates; outside the image gives ``outside``."""

    height, width = plane.shape
    valid = (xs >= 0.0) & (xs <= width - 1) & (ys >= 0.0) & (ys <= height - 1)
    x = np.clip(xs, 0.0, width - 1)
    y = np.clip(ys, 0.0, height - 1)
    x0 = np.floor(x).astype(np.int32)
    y0 = np.floor(y).astype(np.int32)
    x1 = np.minimum(x0 + 1, width - 1)
    y1 = np.minimum(y0 + 1, height - 1)
    fx = x - x0
    fy = y - y0
    p = np.asarray(plane, dtype=np.float32)
    top = p[y0, x0] * (1.0 - fx) + p[y0, x1] * fx
    bottom = p[y1, x0] * (1.0 - fx) + p[y1, x1] * fx
    result = top * (1.0 - fy) + bottom * fy
    if not np.all(valid):
        result = np.where(valid, result, np.float32(outside))
    return result


def radial_fraction(height: int, width: int) -> np.ndarray:
    ys = (np.arange(height, dtype=np.float32) - (height - 1) / 2.0) / max(1.0, height / 2.0)
    xs = (np.arange(width, dtype=np.float32) - (width - 1) / 2.0) / max(1.0, width / 2.0)
    return np.sqrt(xs[None, :] ** 2 + ys[:, None] ** 2).astype(np.float32)


def smoothstep(edge0: float, edge1: float, value: np.ndarray) -> np.ndarray:
    if edge1 <= edge0:
        return (value >= edge1).astype(np.float32)
    t = np.clip((value - edge0) / (edge1 - edge0), 0.0, 1.0)
    return (t * t * (3.0 - 2.0 * t)).astype(np.float32)


def apply_rgb_curve(rgb: np.ndarray, curve) -> np.ndarray:
    """Apply a callable to the RGB array in one pass and clip the result."""

    return np.clip(curve(rgb), 0.0, 1.0)


def yiq_from_rgb(rgb: np.ndarray) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    r, g, b = rgb[:, :, 0], rgb[:, :, 1], rgb[:, :, 2]
    y = 0.299 * r + 0.587 * g + 0.114 * b
    i = 0.596 * r - 0.274 * g - 0.322 * b
    q = 0.211 * r - 0.523 * g + 0.312 * b
    return y, i, q


def rgb_from_yiq(y: np.ndarray, i: np.ndarray, q: np.ndarray) -> np.ndarray:
    r = y + 0.956 * i + 0.621 * q
    g = y - 0.272 * i - 0.647 * q
    b = y - 1.106 * i + 1.703 * q
    return np.stack([r, g, b], axis=2)
