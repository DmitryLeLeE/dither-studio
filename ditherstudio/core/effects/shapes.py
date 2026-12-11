"""Shape Designer: procedural geometric dithering by luminance ranges."""

from __future__ import annotations

import numpy as np

from ..color import luminance
from ..image import ImageData
from ..params import Param
from .base import Effect, RenderContext, color_param_to_rgb

_SHAPE_CHOICES = (
    ("circle", "Круг"),
    ("square", "Квадрат"),
    ("triangle", "Треугольник"),
    ("line", "Линия"),
    ("diamond", "Ромб"),
)

_MODE_CHOICES = (
    ("single", "Единая форма"),
    ("tone_ranges", "По диапазонам яркости"),
)


def _shape_distance(fx: np.ndarray, fy: np.ndarray, shape: str) -> np.ndarray:
    """Return normalised distance field in [-0.5, 0.5]^2 where <= radius means inside."""
    if shape == "square":
        return np.maximum(np.abs(fx), np.abs(fy))
    if shape == "diamond":
        return (np.abs(fx) + np.abs(fy)) * 0.70710678
    if shape == "line":
        return np.abs(fy)
    if shape == "triangle":
        # Equilateral-like upright triangle centred around (0, 0).
        py = fy + 0.12
        d_top = np.abs(fx) * 1.15 + py * 0.65
        d_bottom = -py * 1.1
        return np.maximum(d_top, d_bottom) * 0.85
    # Default: circle
    return np.hypot(fx, fy)


class ShapeDesignerEffect(Effect):
    type_id = "halftone.shape_designer"
    name = "Shape Designer"
    category = "Halftone"
    description = (
        "Геометрический дизеринг: круги, квадраты, треугольники, линии и ромбы "
        "с привязкой к диапазонам яркости."
    )
    params = (
        Param("mode", "Режим", "choice", default="tone_ranges", choices=_MODE_CHOICES),
        Param("shape", "Форма", "choice", default="circle", choices=_SHAPE_CHOICES),
        Param("dark_shape", "Тёмные тона", "choice", default="circle", choices=_SHAPE_CHOICES),
        Param("mid_shape", "Средние тона", "choice", default="square", choices=_SHAPE_CHOICES),
        Param("light_shape", "Светлые тона", "choice", default="line", choices=_SHAPE_CHOICES),
        Param("cell_size", "Размер ячейки", "float", default=12.0, minimum=4.0, maximum=64.0, step=1.0, suffix="px"),
        Param("density", "Плотность", "float", default=1.0, minimum=0.2, maximum=2.0, step=0.05),
        Param("angle", "Угол", "float", default=0.0, minimum=-180.0, maximum=180.0, step=1.0, suffix="°"),
        Param("min_scale", "Мин. размер", "float", default=0.08, minimum=0.0, maximum=0.5, step=0.02),
        Param("max_scale", "Макс. размер", "float", default=0.48, minimum=0.1, maximum=0.75, step=0.02),
        Param("contrast", "Контраст", "float", default=1.0, minimum=0.2, maximum=3.0, step=0.05),
        Param("jitter", "Случайный сдвиг", "float", default=0.0, minimum=0.0, maximum=0.45, step=0.02),
        Param("seed", "Seed", "int", default=42, minimum=0, maximum=999999),
        Param("fg_color", "Цвет фигур", "color", default="#141414"),
        Param("bg_color", "Цвет фона", "color", default="#FFFFFF"),
    )

    def apply(self, image: ImageData, params: dict, ctx: RenderContext) -> ImageData:
        ctx.check_cancel()
        h, w = image.rgb.shape[:2]
        lum = luminance(image.rgb)
        contrast = float(params["contrast"])
        lum = np.clip((lum - 0.5) * contrast + 0.5, 0.0, 1.0)
        darkness = 1.0 - lum

        cell = max(2.0, float(params["cell_size"]) * float(ctx.scale))
        angle_rad = np.deg2rad(float(params["angle"]))
        cos_a = float(np.cos(angle_rad))
        sin_a = float(np.sin(angle_rad))

        yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
        cx = w * 0.5
        cy = h * 0.5
        rx = (xx - cx) * cos_a + (yy - cy) * sin_a
        ry = -(xx - cx) * sin_a + (yy - cy) * cos_a

        gx = np.floor(rx / cell).astype(np.int32)
        gy = np.floor(ry / cell).astype(np.int32)
        fx = (rx / cell) - gx - 0.5
        fy = (ry / cell) - gy - 0.5

        jitter = float(params["jitter"])
        if jitter > 0.0:
            seed = int(params["seed"])
            h1 = np.sin(gx * 12.9898 + gy * 78.233 + seed) * 43758.5453
            h2 = np.sin(gx * 39.346 + gy * 11.135 + seed * 1.7) * 24634.6345
            jx = (h1 - np.floor(h1) - 0.5) * jitter
            jy = (h2 - np.floor(h2) - 0.5) * jitter
            fx = fx - jx
            fy = fy - jy

        min_s = float(params["min_scale"])
        max_s = max(min_s, float(params["max_scale"]))
        density = float(params["density"])
        radius = np.clip((min_s + darkness * (max_s - min_s)) * density, 0.0, 0.75)

        ctx.check_cancel()
        mode = str(params["mode"])
        if mode == "single":
            dist = _shape_distance(fx, fy, str(params["shape"]))
        else:
            d_dark = _shape_distance(fx, fy, str(params["dark_shape"]))
            d_mid = _shape_distance(fx, fy, str(params["mid_shape"]))
            d_light = _shape_distance(fx, fy, str(params["light_shape"]))
            dist = np.where(lum < 0.33, d_dark, np.where(lum < 0.67, d_mid, d_light))

        aa = 1.0 / max(cell, 2.0)
        mask = np.clip((radius - dist) / aa + 0.5, 0.0, 1.0)[..., None]

        fg = color_param_to_rgb(params["fg_color"])[None, None, :]
        bg = color_param_to_rgb(params["bg_color"])[None, None, :]
        out_rgb = np.clip(bg * (1.0 - mask) + fg * mask, 0.0, 1.0).astype(np.float32)
        ctx.report(1.0)
        return self._result(image, out_rgb)


EFFECTS = (ShapeDesignerEffect(),)
