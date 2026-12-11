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

from ..accelerate import HAS_NUMBA, am_coverage_fast
from ..bluenoise import load_blue_noise, tile_noise
from ..color import luminance
from ..errors import RenderCancelled
from ..image import ImageData
from ..params import Param
from .base import Effect, RenderContext, color_param_to_rgb
from ._utils import px, shift_plane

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

    radius = _radius_for_tone(shape, tone)
    if HAS_NUMBA:
        coverage, completed = am_coverage_fast(
            radius,
            cell=cell,
            angle_deg=angle,
            shape=shape,
            samples=samples,
            aspect=_ASPECT,
            cancel=cancel,
        )
        if not completed:
            raise RenderCancelled
        return coverage

    # Row-banded NumPy path avoids multi-frame float32 allocations on 4K CMYK.
    angle_rad = np.deg2rad(float(angle))
    cos_a, sin_a = float(np.cos(angle_rad)), float(np.sin(angle_rad))
    xs = np.arange(width, dtype=np.float32)
    offsets = _sample_offsets(samples)
    inv = np.float32(1.0 / float(samples * samples))
    coverage = np.zeros((height, width), dtype=np.float32)
    band = 256
    for y0 in range(0, height, band):
        if cancel is not None and cancel[0]:
            raise RenderCancelled
        y1 = min(height, y0 + band)
        ys = np.arange(y0, y1, dtype=np.float32)
        u = (xs[None, :] * cos_a + ys[:, None] * sin_a) / cell
        v = (-xs[None, :] * sin_a + ys[:, None] * cos_a) / cell
        rad_band = radius[y0:y1]
        acc = np.zeros((y1 - y0, width), dtype=np.float32)
        for dx, dy in offsets:
            if cancel is not None and cancel[0]:
                raise RenderCancelled
            fu = (u + dx / cell) % 1.0 - 0.5
            fv = (v + dy / cell) % 1.0 - 0.5
            acc += (_spot(fu, fv, shape) <= rad_band).astype(np.float32)
        coverage[y0:y1] = acc * inv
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
        help="Период точки при ширине 1000 px; масштабируется под изображение",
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
        cell = px(params["cell"], image.width, image.height, minimum=2.0)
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
        "Цветоделение с генерацией чёрного и пределом краски, четыре растровые "
        "формы под углами 15/75/0/45° и субтрактивный синтез с розеткой."
    )
    params = (
        Param(
            "cell",
            "Ячейка растра, px",
            "float",
            10.0,
            3.0,
            64.0,
            0.5,
            help="Период точки при ширине 1000 px",
        ),
        Param("angle_c", "Угол Cyan, °", "float", _CYAN, 0.0, 180.0, 1.0),
        Param("angle_m", "Угол Magenta, °", "float", _MAGENTA, 0.0, 180.0, 1.0),
        Param("angle_y", "Угол Yellow, °", "float", _YELLOW, 0.0, 180.0, 1.0),
        Param("angle_k", "Угол Black, °", "float", _BLACK, 0.0, 180.0, 1.0),
        Param(
            "black",
            "Генерация чёрного",
            "float",
            0.7,
            0.0,
            1.0,
            0.05,
            help="0 — только CMY, 1 — максимальная замена CMY чёрным",
        ),
        Param(
            "ink_limit",
            "Предел краски, %",
            "float",
            300.0,
            100.0,
            400.0,
            10.0,
            help="Суммарная краска C+M+Y+K; лишнее убирается из CMY",
        ),
        Param("dot_gain", "Прирост точки", "float", 0.1, 0.0, 1.0, 0.05),
        Param(
            "samples",
            "Сглаживание",
            "choice",
            2,
            choices=((1, "Выкл (1x)"), (2, "2x2"), (3, "3x3")),
        ),
        Param("paper", "Цвет бумаги", "color", "#FFFFFF"),
    )

    #: How strongly each ink absorbs red, green and blue (0 = no absorption).
    _ABSORPTION = {
        "c": (1.0, 0.16, 0.04),
        "m": (0.10, 1.0, 0.10),
        "y": (0.04, 0.12, 1.0),
        "k": (1.0, 1.0, 1.0),
    }

    def apply(self, image: ImageData, params: dict[str, Any], ctx: RenderContext) -> ImageData:
        ctx.check_cancel()
        rgb = np.clip(image.rgb, 0.0, 1.0)
        height, width = image.height, image.width
        cell = px(params["cell"], width, height, minimum=3.0)
        samples = int(params["samples"])
        gain = float(params["dot_gain"])

        c0 = 1.0 - rgb[:, :, 0]
        m0 = 1.0 - rgb[:, :, 1]
        y0 = 1.0 - rgb[:, :, 2]
        k = np.minimum(np.minimum(c0, m0), y0) * float(params["black"])
        k = np.clip(k, 0.0, 1.0)
        denominator = np.maximum(1e-6, 1.0 - k)
        c = np.clip((c0 - k) / denominator, 0.0, 1.0)
        m = np.clip((m0 - k) / denominator, 0.0, 1.0)
        y = np.clip((y0 - k) / denominator, 0.0, 1.0)

        limit = float(params["ink_limit"]) / 100.0
        total = c + m + y + k
        overflow = total > limit
        if np.any(overflow):
            cmy = np.maximum(c + m + y, 1e-6)
            scale = np.clip((limit - k) / cmy, 0.0, 1.0)
            c = np.where(overflow, c * scale, c)
            m = np.where(overflow, m * scale, m)
            y = np.where(overflow, y * scale, y)

        paper = color_param_to_rgb(params["paper"])
        result = np.ones((height, width, 3), dtype=np.float32) * paper[None, None, :]
        plates = (
            (c, "angle_c", "c"),
            (m, "angle_m", "m"),
            (y, "angle_y", "y"),
            (k, "angle_k", "k"),
        )
        for index, (density, angle_key, key) in enumerate(plates):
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
            absorption = np.asarray(self._ABSORPTION[key], dtype=np.float32)
            result *= 1.0 - coverage[:, :, None] * absorption[None, None, :]
            ctx.report((index + 1) / 4.0, "CMYK: цветоделение")
        ctx.report(1.0)
        return self._result(image, np.clip(result, 0.0, 1.0))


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


class RisoEffect(Effect):
    type_id = "halftone.riso"
    name = "Riso: две краски"
    category = "Halftone"
    description = (
        "Две краски на бумаге: основная форма держит полутона, вторая добавляет "
        "плотность и оттенок. Сдвиг приводки и зерно дают живой ризограф."
    )
    params = (
        Param(
            "cell",
            "Ячейка растра, px",
            "float",
            6.0,
            2.0,
            48.0,
            0.5,
            help="Период точки при ширине 1000 px",
        ),
        Param("angle1", "Угол краски 1, °", "float", 15.0, 0.0, 180.0, 1.0),
        Param("angle2", "Угол краски 2, °", "float", 75.0, 0.0, 180.0, 1.0),
        Param("dot_gain", "Прирост точки", "float", 0.15, 0.0, 1.0, 0.05),
        Param(
            "second_density",
            "Плотность краски 2",
            "float",
            0.5,
            0.0,
            1.0,
            0.05,
            help="Сколько второй краски ложится в тени",
        ),
        Param("misregistration", "Сдвиг приводки, px", "float", 1.2, 0.0, 8.0, 0.1),
        Param("grain", "Зерно бумаги", "float", 0.15, 0.0, 1.0, 0.02),
        Param("ink1", "Краска 1", "color", "#E2452F"),
        Param("ink2", "Краска 2", "color", "#1F4E8C"),
        Param("paper", "Бумага", "color", "#F5EFE2"),
    )

    def apply(self, image: ImageData, params: dict[str, Any], ctx: RenderContext) -> ImageData:
        ctx.check_cancel()
        height, width = image.height, image.width
        cell = px(params["cell"], width, height, minimum=2.0)
        samples = 2
        gain = float(params["dot_gain"])
        tone = np.clip(1.0 - luminance(image.rgb), 0.0, 1.0)
        noise = tile_noise(load_blue_noise(), height, width)
        grain = float(params["grain"])
        if grain > 0.0:
            tone = np.clip(tone + (noise - 0.5) * grain * 0.35, 0.0, 1.0)
        tone = np.clip(tone ** (1.0 / (1.0 + gain)), 0.0, 1.0)

        coverage1 = _am_coverage(
            height,
            width,
            cell=cell,
            angle=float(params["angle1"]),
            shape="round",
            tone=tone,
            samples=samples,
            cancel=ctx.cancel,
        )
        second = float(params["second_density"])
        coverage2 = _am_coverage(
            height,
            width,
            cell=cell,
            angle=float(params["angle2"]),
            shape="round",
            tone=np.clip(tone ** 1.35 * second, 0.0, 1.0),
            samples=samples,
            cancel=ctx.cancel,
        )
        dx = px(params["misregistration"], width, height, minimum=0.0) if float(params["misregistration"]) > 0.0 else 0.0
        if dx > 0.0:
            coverage1 = shift_plane(coverage1, -dx * 0.5, dx * 0.2)
            coverage2 = shift_plane(coverage2, dx * 0.8, -dx * 0.3)

        paper = color_param_to_rgb(params["paper"])
        ink1 = color_param_to_rgb(params["ink1"])
        ink2 = color_param_to_rgb(params["ink2"])
        result = np.ones((height, width, 3), dtype=np.float32) * paper[None, None, :]
        result *= 1.0 - coverage1[:, :, None] * (1.0 - ink1)[None, None, :]
        result *= 1.0 - coverage2[:, :, None] * (1.0 - ink2)[None, None, :]
        if grain > 0.0:
            result *= (1.0 + (noise - 0.5) * grain * 0.18)[:, :, None]
        ctx.report(1.0)
        return self._result(image, np.clip(result, 0.0, 1.0))


EFFECTS = (AMHalftoneEffect(), CMYKHalftoneEffect(), FMHalftoneEffect(), RisoEffect())
