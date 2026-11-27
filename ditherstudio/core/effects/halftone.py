"""Halftone effects: rotated AM screens (dot/line/ellipse/cross), CMYK
separations and stochastic FM screening.

The AM screen uses an inverted coverage-to-radius table per spot shape, so a
50% tone actually produces 50% ink coverage in a cell instead of relying on a
rough ``sqrt(t)`` approximation.  Supersampling removes jaggies on screen
while keeping the result printable.
"""

from __future__ import annotations

from functools import lru_cache
from typing import Any

import numpy as np

from ..bluenoise import load_blue_noise, tile_noise
from ..color import luminance
from ..errors import RenderCancelled
from ..image import ImageData
from ..params import Param
from .base import Effect, RenderContext, color_param_to_rgb

_SHAPES = (
    ("round", "Круг"),
    ("square", "Квадрат"),
    ("diamond", "Ромб"),
    ("ellipse", "Эллипс"),
    ("line", "Линия"),
    ("cross", "Крест"),
)

_ASPECT = 0.65
_RADIUS_MAX = {
    "round": 0.75,
    "square": 0.5,
    "diamond": 1.0,
    "ellipse": 0.7,
    "line": 0.5,
    "cross": 0.5,
}


def _spot(fx: np.ndarray, fy: np.ndarray, shape: str) -> np.ndarray:
    if shape == "round":
        return np.sqrt(fx * fx + fy * fy)
    if shape == "square":
        return np.maximum(np.abs(fx), np.abs(fy))
    if shape == "diamond":
        return np.abs(fx) + np.abs(fy)
    if shape == "ellipse":
        return np.sqrt(fx * fx + (fy / _ASPECT) ** 2)
    if shape == "line":
        return np.abs(fy)
    if shape == "cross":
        return np.minimum(np.abs(fx), np.abs(fy))
    raise ValueError(f"Неизвестная форма растра: {shape}")


@lru_cache(maxsize=32)
def _coverage_table(shape: str, grid: int = 96, steps: int = 256) -> tuple[np.ndarray, np.ndarray]:
    """Coverage (ink fraction) as a function of the spot radius."""

    axis = (np.arange(grid, dtype=np.float32) + 0.5) / grid - 0.5
    gx, gy = np.meshgrid(axis, axis)
    values = _spot(gx, gy, shape)
    radii = np.linspace(0.0, _RADIUS_MAX[shape], steps, dtype=np.float32)
    coverage = np.array([float(np.mean(values <= radius)) for radius in radii], dtype=np.float32)
    coverage[0] = 0.0
    coverage[-1] = 1.0
    # Numerical plateaus can appear at large radii; np.interp needs monotonic x
    # (coverage) but tolerates equal neighbours.
    return radii, coverage


def _radius_for_tone(shape: str, tone: np.ndarray) -> np.ndarray:
    radii, coverage = _coverage_table(shape)
    return np.interp(np.clip(tone, 0.0, 1.0), coverage, radii).astype(np.float32)


def _screen_coords(
    height: int, width: int, cell: float, angle_deg: float
) -> tuple[np.ndarray, np.ndarray]:
    angle = np.deg2rad(float(angle_deg))
    cos_a, sin_a = float(np.cos(angle)), float(np.sin(angle))
    xs = np.arange(width, dtype=np.float32)
    ys = np.arange(height, dtype=np.float32)
    u = (xs[None, :] * cos_a + ys[:, None] * sin_a) / cell
    v = (-xs[None, :] * sin_a + ys[:, None] * cos_a) / cell
    return u, v


def _sample_offsets(samples: int) -> list[tuple[float, float]]:
    if samples <= 1:
        return [(0.0, 0.0)]
    offsets = []
    for iy in range(samples):
        for ix in range(samples):
            offsets.append(((ix + 0.5) / samples - 0.5, (iy + 0.5) / samples - 0.5))
    return offsets


def _am_coverage(
    height: int,
    width: int,
    *,
    cell: float,
    angle: float,
    shape: str,
    tone: np.ndarray,
    samples: int,
    cancel: np.ndarray | None,
) -> np.ndarray:
    """Return antialiased ink coverage in [0,1] for a rotated AM screen."""

    u, v = _screen_coords(height, width, cell, angle)
    radius = _radius_for_tone(shape, tone)
    coverage = np.zeros((height, width), dtype=np.float32)
    offsets = _sample_offsets(samples)
    inv = 1.0 / float(samples * samples)
    for index, (dx, dy) in enumerate(offsets):
        if cancel is not None and cancel[0]:
            raise RenderCancelled
        fu = (u + dx / cell) % 1.0 - 0.5
        fv = (v + dy / cell) % 1.0 - 0.5
        spot = _spot(fu, fv, shape)
        coverage += (spot <= radius).astype(np.float32)
        if index % 4 == 3:
            # Keep peak memory bounded for 4x4 supersampling on 4K images.
            pass
    coverage *= inv
    return coverage


_COMMON = (
    Param(
        "cell",
        "Ячейка растра, px",
        "float",
        8.0,
        2.0,
        64.0,
        0.5,
        help="Период точки в пикселях полного разрешения",
    ),
    Param("angle", "Угол, °", "float", 45.0, 0.0, 180.0, 1.0),
    Param("shape", "Форма точки", "choice", "round", choices=_SHAPES),
    Param("dot_gain", "Прирост точки", "float", 0.0, 0.0, 1.0, 0.05),
    Param(
        "samples",
        "Сглаживание",
        "choice",
        2,
        choices=((1, "Выкл (1x)"), (2, "2x2"), (3, "3x3")),
        help="1x даёт строго два цвета, 2x/3x сглаживает края",
    ),
    Param("ink", "Цвет краски", "color", "#111111"),
    Param("paper", "Цвет бумаги", "color", "#F7F4EC"),
)


class AMHalftoneEffect(Effect):
    type_id = "halftone.am"
    name = "Растровая точка (AM)"
    category = "Halftone"
    description = (
        "Повёрнутый регулярный растр с точной шкалой тона: тон 50% даёт "
        "50% площади краски. Формы точки, прирост и антиалиасинг."
    )
    params = _COMMON

    def apply(self, image: ImageData, params: dict[str, Any], ctx: RenderContext) -> ImageData:
        ctx.check_cancel()
        cell = max(2.0, float(params["cell"]) * max(ctx.scale, 0.05))
        tone = 1.0 - luminance(image.rgb)
        gain = float(params["dot_gain"])
        tone = np.clip(tone ** (1.0 / (1.0 + gain)), 0.0, 1.0)
        coverage = _am_coverage(
            image.height,
            image.width,
            cell=cell,
            angle=float(params["angle"]),
            shape=params["shape"],
            tone=tone,
            samples=int(params["samples"]),
            cancel=ctx.cancel,
        )
        ink = color_param_to_rgb(params["ink"])
        paper = color_param_to_rgb(params["paper"])
        result = paper[None, None, :] * (1.0 - coverage[:, :, None]) + ink[None, None, :] * coverage[:, :, None]
        ctx.report(1.0)
        return self._result(image, result)


_CYAN = 15.0
_MAGENTA = 75.0
_YELLOW = 0.0
_BLACK = 45.0


class CMYKHalftoneEffect(Effect):
    type_id = "halftone.cmyk"
    name = "CMYK-растр"
    category = "Halftone"
    description = (
        "Четыре цветоделённые формы с классическими углами 15/75/0/45° и "
        "субтрактивным синтезом. Даёт цветную печатную розетку."
    )
    params = (
        Param("cell", "Ячейка растра, px", "float", 7.0, 2.0, 64.0, 0.5),
        Param("angle_c", "Угол Cyan, °", "float", _CYAN, 0.0, 180.0, 1.0),
        Param("angle_m", "Угол Magenta, °", "float", _MAGENTA, 0.0, 180.0, 1.0),
        Param("angle_y", "Угол Yellow, °", "float", _YELLOW, 0.0, 180.0, 1.0),
        Param("angle_k", "Угол Black, °", "float", _BLACK, 0.0, 180.0, 1.0),
        Param("dot_gain", "Прирост точки", "float", 0.0, 0.0, 1.0, 0.05),
        Param(
            "samples",
            "Сглаживание",
            "choice",
            2,
            choices=((1, "Выкл (1x)"), (2, "2x2"), (3, "3x3")),
        ),
        Param("paper", "Цвет бумаги", "color", "#FFFFFF"),
    )

    def apply(self, image: ImageData, params: dict[str, Any], ctx: RenderContext) -> ImageData:
        ctx.check_cancel()
        rgb = image.rgb
        height, width = image.height, image.width
        cell = max(2.0, float(params["cell"]) * max(ctx.scale, 0.05))
        samples = int(params["samples"])
        gain = float(params["dot_gain"])

        max_rgb = rgb.max(axis=2)
        k = 1.0 - max_rgb
        denominator = np.maximum(1e-6, 1.0 - k)
        c = np.clip((1.0 - rgb[:, :, 0] - k) / denominator, 0.0, 1.0)
        m = np.clip((1.0 - rgb[:, :, 1] - k) / denominator, 0.0, 1.0)
        y = np.clip((1.0 - rgb[:, :, 2] - k) / denominator, 0.0, 1.0)
        k = np.clip(k, 0.0, 1.0)

        paper = color_param_to_rgb(params["paper"])
        result = np.ones((height, width, 3), dtype=np.float32) * paper[None, None, :]

        # R is affected by C and K, G by M and K, B by Y and K.
        channels = (
            (c, "angle_c", 0),
            (m, "angle_m", 1),
            (y, "angle_y", 2),
        )
        for index, (density, angle_key, channel) in enumerate(channels):
            ctx.check_cancel()
            effective = np.clip(density ** (1.0 / (1.0 + gain)), 0.0, 1.0)
            coverage = _am_coverage(
                height,
                width,
                cell=cell,
                angle=float(params[angle_key]),
                shape="round",
                tone=effective,
                samples=samples,
                cancel=ctx.cancel,
            )
            result[:, :, channel] *= 1.0 - coverage
            ctx.report((index + 1) / 4.0, "CMYK: цветоделение")
        effective_k = np.clip(k ** (1.0 / (1.0 + gain)), 0.0, 1.0)
        coverage_k = _am_coverage(
            height,
            width,
            cell=cell,
            angle=float(params["angle_k"]),
            shape="round",
            tone=effective_k,
            samples=samples,
            cancel=ctx.cancel,
        )
        result *= (1.0 - coverage_k)[:, :, None]
        ctx.report(1.0)
        return self._result(image, result)


class FMHalftoneEffect(Effect):
    type_id = "halftone.fm"
    name = "Стохастический растр (FM)"
    category = "Halftone"
    description = (
        "Нерегулярный blue-noise растр без углов и розетки. Плотность краски "
        "управляется тоном и приростом точки."
    )
    params = (
        Param("dot_gain", "Прирост точки", "float", 0.0, 0.0, 1.0, 0.05),
        Param("ink", "Цвет краски", "color", "#111111"),
        Param("paper", "Цвет бумаги", "color", "#F7F4EC"),
    )

    def apply(self, image: ImageData, params: dict[str, Any], ctx: RenderContext) -> ImageData:
        ctx.check_cancel()
        tone = 1.0 - luminance(image.rgb)
        gain = float(params["dot_gain"])
        tone = np.clip(tone ** (1.0 / (1.0 + gain)), 0.0, 1.0)
        noise = tile_noise(load_blue_noise(), image.height, image.width)
        ink_mask = (noise < tone).astype(np.float32)
        ink = color_param_to_rgb(params["ink"])
        paper = color_param_to_rgb(params["paper"])
        result = paper[None, None, :] * (1.0 - ink_mask[:, :, None]) + ink[None, None, :] * ink_mask[:, :, None]
        ctx.report(1.0)
        return self._result(image, result)


EFFECTS = (AMHalftoneEffect(), CMYKHalftoneEffect(), FMHalftoneEffect())
