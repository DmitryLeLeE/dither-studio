"""Interactive wave / straight-line distortion.

The line guide in the preview writes the ``position`` parameter; the effect
itself is deterministic and works at both preview and export scale.
"""

from __future__ import annotations

import math
from typing import Any

import numpy as np

from ..image import ImageData
from ..params import Param
from .base import Effect, RenderContext

_AXES = (("vertical", "Вертикальная линия"), ("horizontal", "Горизонтальная линия"))
_MODES = (("wave", "Волна"), ("step", "Сдвиг линии"))


class WaveLineEffect(Effect):
    type_id = "distort.wave"
    name = "Волна / линия"
    category = "Distort"
    description = (
        "Волна или прямой сдвиг от подвижной оси: тяните линию на холсте, "
        "чтобы менять положение искажения."
    )
    params = (
        Param("axis", "Ось", "choice", "vertical", choices=_AXES),
        Param("mode", "Режим", "choice", "wave", choices=_MODES),
        Param("position", "Положение", "float", 0.5, 0.0, 1.0, 0.01),
        Param("amplitude", "Амплитуда, px", "float", 14.0, 0.0, 120.0, 0.5),
        Param("wavelength", "Длина волны, px", "float", 90.0, 4.0, 600.0, 1.0),
        Param("phase", "Фаза, °", "float", 0.0, 0.0, 360.0, 1.0),
        Param("spread", "Затухание", "float", 0.45, 0.0, 1.0, 0.01),
    )

    def apply(self, image: ImageData, params: dict[str, Any], ctx: RenderContext) -> ImageData:
        ctx.check_cancel()
        height, width = image.height, image.width
        amplitude = ctx.px_float(float(params["amplitude"]), 0.0)
        if amplitude <= 0.0 or width < 1 or height < 1:
            ctx.report(1.0)
            return image.copy()

        axis = params["axis"]
        vertical = axis == "vertical"
        length = width if vertical else height
        center = float(params["position"]) * length
        coords = np.arange(length, dtype=np.float32) + 0.5
        distance = coords - center
        wavelength = max(1.0, ctx.px_float(float(params["wavelength"]), 1.0))
        phase = math.radians(float(params["phase"]))
        spread = float(params["spread"])
        if spread <= 0.0:
            envelope = np.ones_like(coords)
        else:
            span = max(1.0, spread * min(width, height))
            envelope = np.clip(1.0 - np.abs(distance) / span, 0.0, 1.0)
            envelope = envelope * envelope * (3.0 - 2.0 * envelope)
        if params["mode"] == "step":
            offsets = amplitude * envelope * (coords >= center)
        else:
            offsets = amplitude * np.sin(
                (2.0 * math.pi * distance / wavelength) + phase
            ) * envelope
        rgb = _remap_axis(image.rgb, offsets, vertical)
        ctx.report(1.0)
        return self._result(image, rgb)


def _remap_axis(rgb: np.ndarray, offsets: np.ndarray, vertical: bool) -> np.ndarray:
    """Resample columns (or rows) by a per-axis subpixel offset."""

    arr = rgb if vertical else np.transpose(rgb, (1, 0, 2))
    length = arr.shape[1]
    source = np.arange(length, dtype=np.float32) + offsets.astype(np.float32)
    source = np.clip(source, 0.0, float(length - 1))
    left = np.floor(source).astype(np.int32)
    right = np.minimum(left + 1, length - 1)
    fraction = (source - left).astype(np.float32)
    result = (
        arr[:, left] * (1.0 - fraction)[None, :, None]
        + arr[:, right] * fraction[None, :, None]
    ).astype(np.float32)
    if not vertical:
        result = np.transpose(result, (1, 0, 2))
    return result


EFFECTS = (WaveLineEffect(),)
