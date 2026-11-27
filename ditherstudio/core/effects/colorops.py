"""Tonal and palette utilities that complement the stylised effects."""

from __future__ import annotations

from typing import Any

import numpy as np

from ..color import (
    linear_to_srgb,
    luminance,
    map_to_palette,
    srgb_to_linear,
)
from ..image import ImageData
from ..palettes import resolve_palette
from ..params import Param
from .base import Effect, RenderContext


class GrayscaleEffect(Effect):
    type_id = "color.grayscale"
    name = "Оттенки серого"
    category = "Color"
    description = "Перевод в серый по Rec.709, среднему или максимуму каналов."
    params = (
        Param(
            "method",
            "Метод",
            "choice",
            "luminance",
            choices=(
                ("luminance", "Яркость Rec.709"),
                ("average", "Среднее"),
                ("max", "Максимум"),
            ),
        ),
    )

    def apply(self, image: ImageData, params: dict[str, Any], ctx: RenderContext) -> ImageData:
        ctx.check_cancel()
        if params["method"] == "luminance":
            gray = luminance(image.rgb)
        elif params["method"] == "average":
            gray = image.rgb.mean(axis=2)
        else:
            gray = image.rgb.max(axis=2)
        result = np.repeat(gray[:, :, None], 3, axis=2)
        ctx.report(1.0)
        return self._result(image, result)


class ToneEffect(Effect):
    type_id = "color.tone"
    name = "Экспозиция и контраст"
    category = "Color"
    description = (
        "Экспозиция в линейном свете, контраст вокруг средней точки, гамма и "
        "насыщенность. Полезно как подготовка перед дизерингом."
    )
    params = (
        Param("exposure", "Экспозиция, EV", "float", 0.0, -3.0, 3.0, 0.1),
        Param("contrast", "Контраст", "float", 0.0, -1.0, 1.0, 0.05),
        Param("gamma", "Гамма", "float", 1.0, 0.2, 3.0, 0.05),
        Param("saturation", "Насыщенность", "float", 1.0, 0.0, 2.0, 0.05),
    )

    def apply(self, image: ImageData, params: dict[str, Any], ctx: RenderContext) -> ImageData:
        ctx.check_cancel()
        rgb = image.rgb
        if params["exposure"] != 0.0:
            rgb = linear_to_srgb(srgb_to_linear(rgb) * float(2.0 ** params["exposure"]))
        contrast = float(params["contrast"])
        if contrast > 0:
            factor = 1.0 / max(0.05, 1.0 - contrast)
        else:
            factor = 1.0 + contrast
        rgb = (rgb - 0.5) * factor + 0.5
        if params["gamma"] != 1.0:
            rgb = np.power(np.clip(rgb, 0.0, 1.0), float(params["gamma"]))
        saturation = float(params["saturation"])
        if saturation != 1.0:
            gray = luminance(rgb)[:, :, None]
            rgb = gray + (rgb - gray) * saturation
        ctx.report(1.0)
        return self._result(image, rgb)


class PaletteMapEffect(Effect):
    type_id = "color.palette"
    name = "Палитра (без дизеринга)"
    category = "Color"
    description = "Заменяет каждый пиксель ближайшим цветом палитры, без диффузии ошибки."
    params = (
        Param("palette", "Палитра", "palette", "cga"),
        Param("colors", "Цветов в адаптивной", "int", 16, 2, 256, visible_if=("palette", "adaptive")),
        Param(
            "custom_palette",
            "Своя палитра (hex)",
            "text",
            "#000000,#FFFFFF",
            visible_if=("palette", "custom"),
        ),
        Param(
            "space",
            "Цветовое расстояние",
            "choice",
            "rgb",
            choices=(("rgb", "RGB"), ("oklab", "Oklab")),
        ),
    )

    def apply(self, image: ImageData, params: dict[str, Any], ctx: RenderContext) -> ImageData:
        ctx.check_cancel()
        palette = resolve_palette(
            params["palette"],
            custom=params["custom_palette"],
            colors=int(params["colors"]),
            source_rgb=image.rgb,
        )
        result = map_to_palette(image.rgb, palette, space=params["space"])
        ctx.report(1.0)
        return self._result(image, result)


EFFECTS = (GrayscaleEffect(), ToneEffect(), PaletteMapEffect())
