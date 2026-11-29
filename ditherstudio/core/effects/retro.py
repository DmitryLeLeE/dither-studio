"""Retro display and print effects: scanlines, CRT mask/curvature, VHS,
chromatic aberration, pixelation, posterisation, duotone and vignette."""

from __future__ import annotations

from typing import Any

import numpy as np

from ..color import luminance
from ..errors import RenderCancelled
from ..image import ImageData
from ..params import Param
from ._utils import (
    box_blur_plane,
    radial_fraction,
    rgb_from_yiq,
    sample_plane,
    shift_plane,
    shift_rows,
    smoothstep,
    yiq_from_rgb,
)
from .base import Effect, RenderContext, color_param_to_rgb


class ScanlinesEffect(Effect):
    type_id = "retro.scanlines"
    name = "Скан-линии"
    category = "Retro"
    description = "Регулярные тёмные линии ЭЛТ-экрана с мягкими краями и фазой."
    params = (
        Param("spacing", "Период, px", "float", 4.0, 1.0, 64.0, 0.5),
        Param("thickness", "Толщина линии", "float", 0.5, 0.02, 1.0, 0.02),
        Param("opacity", "Непрозрачность", "float", 0.45, 0.0, 1.0, 0.05),
        Param("softness", "Мягкость", "float", 0.25, 0.0, 1.0, 0.05),
        Param("phase", "Фаза", "float", 0.0, 0.0, 1.0, 0.05),
        Param("direction", "Направление", "choice", "horizontal", choices=(("horizontal", "Горизонтальные"), ("vertical", "Вертикальные"))),
    )

    def apply(self, image: ImageData, params: dict[str, Any], ctx: RenderContext) -> ImageData:
        ctx.check_cancel()
        height, width = image.height, image.width
        spacing = max(2, ctx.px(float(params["spacing"])))
        axis_length = height if params["direction"] == "horizontal" else width
        coords = np.arange(axis_length, dtype=np.float32) / spacing + float(params["phase"])
        phase = coords % 1.0
        thickness = float(params["thickness"])
        softness = max(float(params["softness"]), 1e-4)
        edge0 = max(0.0, thickness - softness)
        profile = 1.0 - smoothstep(edge0, thickness, phase)
        multiplier = 1.0 - float(params["opacity"]) * profile
        if params["direction"] == "horizontal":
            result = image.rgb * multiplier[:, None, None]
        else:
            result = image.rgb * multiplier[None, :, None]
        ctx.report(1.0)
        return self._result(image, result)


class CRTMaskEffect(Effect):
    type_id = "retro.crt_mask"
    name = "CRT-маска"
    category = "Retro"
    description = "Апертурная решётка RGB или слот-маска с компенсацией яркости."
    params = (
        Param("kind", "Тип", "choice", "aperture", choices=(("aperture", "Апертурная решётка"), ("slot", "Слот-маска"))),
        Param("scale", "Масштаб, px", "float", 2.0, 1.0, 8.0, 0.5),
        Param("strength", "Сила", "float", 0.45, 0.0, 1.0, 0.05),
        Param("gain", "Компенсация яркости", "float", 0.35, 0.0, 1.0, 0.05),
    )

    def apply(self, image: ImageData, params: dict[str, Any], ctx: RenderContext) -> ImageData:
        ctx.check_cancel()
        height, width = image.height, image.width
        scale = max(1, ctx.px(float(params["scale"])))
        xs = np.arange(width, dtype=np.float32) / scale
        if params["kind"] == "slot":
            rows = np.arange(height, dtype=np.float32)[:, None] / scale
            xs = xs[None, :] + (np.floor(rows) % 2) * 1.5
            xs = np.broadcast_to(xs, (height, width))
        pos = xs % 3.0
        factors = []
        for channel in range(3):
            center = channel + 0.5
            distance = np.abs(pos - center)
            distance = np.minimum(distance, 3.0 - distance)
            mask = np.clip(1.0 - distance / 1.15, 0.0, 1.0)
            factors.append(1.0 - float(params["strength"]) * (1.0 - mask))
        masks = np.stack(factors, axis=-1).astype(np.float32)
        compensation = 1.0 + float(params["gain"]) * float(params["strength"])
        result = image.rgb * masks * compensation
        ctx.report(1.0)
        return self._result(image, result)


class ChromaticEffect(Effect):
    type_id = "retro.chromatic"
    name = "Хроматическая аберрация"
    category = "Retro"
    description = "Сдвиг или радиальное расхождение R/B-каналов, как у объектива или ЭЛТ."
    params = (
        Param("mode", "Режим", "choice", "shift", choices=(("shift", "Сдвиг"), ("radial", "Радиальное расхождение"))),
        Param("offset", "Смещение, px", "float", 2.0, 0.0, 50.0, 0.5),
        Param("angle", "Угол сдвига, °", "float", 0.0, 0.0, 360.0, 1.0),
    )

    def apply(self, image: ImageData, params: dict[str, Any], ctx: RenderContext) -> ImageData:
        ctx.check_cancel()
        offset = ctx.px_float(float(params["offset"]))
        if offset <= 0.0:
            return image.copy()
        height, width = image.height, image.width
        if params["mode"] == "shift":
            angle = np.deg2rad(float(params["angle"]))
            dx = offset * float(np.cos(angle))
            dy = offset * float(np.sin(angle))
            result = image.rgb.copy()
            result[:, :, 0] = shift_plane(image.rgb[:, :, 0], dx, dy)
            result[:, :, 2] = shift_plane(image.rgb[:, :, 2], -dx, -dy)
            ctx.report(1.0)
            return self._result(image, result)

        ys = np.arange(height, dtype=np.float32)[:, None]
        xs = np.arange(width, dtype=np.float32)[None, :]
        cx, cy = (width - 1) / 2.0, (height - 1) / 2.0
        factor = offset / max(1.0, max(width, height) / 2.0)
        result = image.rgb.copy()
        for channel, sign in ((0, 1.0), (2, -1.0)):
            scale = 1.0 + sign * factor
            sx = cx + (xs - cx) * scale
            sy = cy + (ys - cy) * scale
            sx2 = np.broadcast_to(sx, (height, width))
            sy2 = np.broadcast_to(sy, (height, width))
            result[:, :, channel] = sample_plane(image.rgb[:, :, channel], sx2, sy2)
            ctx.check_cancel()
        ctx.report(1.0)
        return self._result(image, result)


class VignetteEffect(Effect):
    type_id = "retro.vignette"
    name = "Виньетка"
    category = "Retro"
    description = "Радиальное затемнение (или тонирование) от центра к краям."
    params = (
        Param("strength", "Сила", "float", 0.45, 0.0, 1.0, 0.05),
        Param("radius", "Начало", "float", 0.55, 0.0, 1.0, 0.05),
        Param("softness", "Мягкость", "float", 0.5, 0.02, 1.5, 0.05),
        Param("color", "Цвет краёв", "color", "#000000"),
    )

    def apply(self, image: ImageData, params: dict[str, Any], ctx: RenderContext) -> ImageData:
        ctx.check_cancel()
        radius = float(params["radius"])
        softness = float(params["softness"])
        distance = radial_fraction(image.height, image.width)
        factor = 1.0 - float(params["strength"]) * smoothstep(radius, radius + softness, distance)
        tint = color_param_to_rgb(params["color"])
        result = image.rgb * factor[:, :, None] + tint[None, None, :] * (1.0 - factor[:, :, None])
        ctx.report(1.0)
        return self._result(image, result)


class PixelateEffect(Effect):
    type_id = "retro.pixelate"
    name = "Пикселизация"
    category = "Retro"
    description = "Блочное усреднение или выбор центра блока; размер в пикселях полного кадра."
    params = (
        Param("block", "Блок, px", "int", 4, 2, 128),
        Param("mode", "Метод", "choice", "average", choices=(("average", "Среднее"), ("nearest", "Центр блока"))),
    )

    def apply(self, image: ImageData, params: dict[str, Any], ctx: RenderContext) -> ImageData:
        ctx.check_cancel()
        block = max(2, ctx.px(int(params["block"])))
        height, width = image.height, image.width
        if block <= 1:
            return image.copy()
        if params["mode"] == "nearest":
            ys = (np.arange(height) // block) * block + block // 2
            xs = (np.arange(width) // block) * block + block // 2
            result = image.rgb[np.clip(ys, 0, height - 1)[:, None], np.clip(xs, 0, width - 1)[None, :]]
        else:
            pad_y = (-height) % block
            pad_x = (-width) % block
            padded = np.pad(image.rgb, ((0, pad_y), (0, pad_x), (0, 0)), mode="edge")
            ph, pw = padded.shape[:2]
            reshaped = padded.reshape(ph // block, block, pw // block, block, 3)
            means = reshaped.mean(axis=(1, 3), dtype=np.float32)
            result = np.repeat(np.repeat(means, block, axis=0), block, axis=1)[:height, :width]
        ctx.report(1.0)
        return self._result(image, result)


class PosterizeEffect(Effect):
    type_id = "retro.posterize"
    name = "Постеризация"
    category = "Retro"
    description = "Ограничение числа уровней на канал — база для CGA/EGA-эстетики."
    params = (
        Param("levels", "Уровней на канал", "int", 4, 2, 32),
        Param("dither", "Сглаживание порога", "float", 0.0, 0.0, 0.5, 0.01),
    )

    def apply(self, image: ImageData, params: dict[str, Any], ctx: RenderContext) -> ImageData:
        ctx.check_cancel()
        levels = int(params["levels"])
        small = 0.5 / max(1, levels - 1)
        softness = float(params["dither"]) * small
        scaled = image.rgb * (levels - 1)
        if softness <= 0.0:
            quantized = np.rint(scaled)
        else:
            base = np.floor(scaled)
            fraction = scaled - base
            edge = 0.5 - softness * (levels - 1)
            quantized = base + smoothstep(edge, edge + 2 * softness * (levels - 1), fraction)
        result = quantized / (levels - 1)
        ctx.report(1.0)
        return self._result(image, result)


class DuotoneEffect(Effect):
    type_id = "retro.duotone"
    name = "Дуотон"
    category = "Retro"
    description = "Двухцветный градиент по яркости: тени и света задаются отдельно."
    params = (
        Param("shadow", "Тени", "color", "#14121F"),
        Param("highlight", "Света", "color", "#F2E6C9"),
        Param("contrast", "Контраст", "float", 1.0, 0.2, 3.0, 0.05),
        Param("gamma", "Гамма", "float", 1.0, 0.3, 3.0, 0.05),
    )

    def apply(self, image: ImageData, params: dict[str, Any], ctx: RenderContext) -> ImageData:
        ctx.check_cancel()
        lum = luminance(image.rgb)
        adjusted = np.clip((lum - 0.5) * float(params["contrast"]) + 0.5, 0.0, 1.0)
        mapped = np.power(adjusted, float(params["gamma"]))
        shadow = color_param_to_rgb(params["shadow"])
        highlight = color_param_to_rgb(params["highlight"])
        result = shadow[None, None, :] + (highlight - shadow)[None, None, :] * mapped[:, :, None]
        ctx.report(1.0)
        return self._result(image, result)


class VTHeffect(Effect):
    type_id = "retro.vhs"
    name = "VHS / видеомагнитофон"
    category = "Retro"
    description = "Дрожание строк, задержка цвета, полосы трекинга, головка и выпадения."
    params = (
        Param("jitter", "Дрожание, px", "float", 2.0, 0.0, 30.0, 0.5),
        Param("chroma_bleed", "Задержка цвета, px", "float", 2.0, 0.0, 20.0, 0.5),
        Param("tracking", "Трекинг", "float", 0.35, 0.0, 1.0, 0.05),
        Param("dropout", "Выпадения", "float", 0.35, 0.0, 1.0, 0.05),
        Param("noise", "Шум", "float", 0.08, 0.0, 0.5, 0.01),
        Param("seed", "Зерно", "seed", 7, 0, 2_147_483_647),
    )

    def apply(self, image: ImageData, params: dict[str, Any], ctx: RenderContext) -> ImageData:
        ctx.check_cancel()
        height, width = image.height, image.width
        rng = np.random.default_rng(int(params["seed"]))
        jitter = ctx.px_float(float(params["jitter"]))
        tracking = float(params["tracking"])

        # Time-base error: slow wobble plus per-line noise.
        ys = np.arange(height, dtype=np.float32)
        offsets = np.zeros(height, dtype=np.float32)
        if jitter > 0:
            offsets += jitter * (
                0.55 * np.sin(ys / max(1.0, height) * np.pi * 4.0 + 0.7)
                + 0.18 * np.sin(ys * 0.37 + 1.1)
            )
            offsets += rng.normal(0.0, jitter * 0.10, height).astype(np.float32)
        band_gain = np.zeros(height, dtype=np.float32)
        if tracking > 0:
            for _ in range(int(rng.integers(2, 6))):
                thickness = int(max(2, rng.integers(2, max(3, height // 10))))
                start = int(rng.integers(0, max(1, height - thickness)))
                end = min(height, start + thickness)
                strength = tracking * width * float(rng.uniform(0.025, 0.09))
                offsets[start:end] += strength * (1.0 if rng.random() < 0.5 else -1.0)
                band_gain[start:end] = np.maximum(
                    band_gain[start:end], float(rng.uniform(0.25, 1.0))
                )

        # Head-switching noise lives in the last few percent of the frame.
        switch_rows = max(2, int(round(height * 0.035)))
        if switch_rows < height:
            offsets[-switch_rows:] += tracking * width * 0.10 * rng.normal()
        shifted = np.empty_like(image.rgb)
        for channel in range(3):
            shifted[:, :, channel] = shift_rows(image.rgb[:, :, channel], offsets)
            ctx.check_cancel()

        y, i, q = yiq_from_rgb(shifted)
        bleed = ctx.px_float(float(params["chroma_bleed"]))
        if bleed >= 0.5:
            # Colour-under: chroma lags behind luma and smears horizontally.
            i = shift_plane(i, bleed * 0.9, 0.0)
            q = shift_plane(q, bleed * 0.9, 0.0)
            radius = max(1, int(round(bleed * 0.5)))
            i = box_blur_plane(i, radius, passes=2)
            q = box_blur_plane(q, radius, passes=2)
        result = rgb_from_yiq(y, i, q)
        if band_gain.any():
            result += (band_gain * tracking * 0.14)[:, None, None]

        if switch_rows < height:
            band = result[-switch_rows:]
            band *= 0.82
            band += rng.normal(0.0, 0.28, band.shape).astype(np.float32)
            band[:, :, 0] += 0.05

        dropout = float(params["dropout"])
        count = int(width * height * 0.00004 * (0.2 + dropout * 8.0))
        for _ in range(count):
            y0 = int(rng.integers(0, max(1, height - switch_rows)))
            x0 = int(rng.integers(0, width))
            length = int(rng.integers(1, max(2, width // 30)))
            x1 = min(width, x0 + length)
            value = float(rng.uniform(0.65, 1.0))
            result[y0, x0:x1] = result[y0, x0:x1] * 0.25 + value * 0.75

        noise_amount = float(params["noise"])
        if noise_amount > 0:
            grain = rng.normal(0.0, noise_amount, (height, width, 1)).astype(np.float32)
            result = result + grain
            result[:, :, 1:] += rng.normal(0.0, noise_amount * 0.35, (height, width, 2))
        ctx.report(1.0)
        return self._result(image, result)


class CRTScreenEffect(Effect):
    type_id = "retro.crt"
    name = "CRT-экран"
    category = "Retro"
    description = "Бочкообразная геометрия, свечение и затемнение краёв — как на трубке."
    params = (
        Param("curvature", "Изгиб", "float", 0.28, 0.0, 1.0, 0.05),
        Param("bloom", "Свечение", "float", 0.25, 0.0, 1.0, 0.05),
        Param("vignette", "Затемнение краёв", "float", 0.35, 0.0, 1.0, 0.05),
    )

    def apply(self, image: ImageData, params: dict[str, Any], ctx: RenderContext) -> ImageData:
        ctx.check_cancel()
        height, width = image.height, image.width
        curvature = float(params["curvature"]) * 0.35
        if curvature > 0:
            ys = np.arange(height, dtype=np.float32)[:, None]
            xs = np.arange(width, dtype=np.float32)[None, :]
            cx, cy = (width - 1) / 2.0, (height - 1) / 2.0
            ny = (ys - cy) / max(1.0, height / 2.0)
            nx = (xs - cx) / max(1.0, width / 2.0)
            r2 = nx * nx + ny * ny
            scale = 1.0 + curvature * r2
            sx = cx + (xs - cx) * scale
            sy = cy + (ys - cy) * scale
            sx2 = np.broadcast_to(sx, (height, width))
            sy2 = np.broadcast_to(sy, (height, width))
            warped = np.empty_like(image.rgb)
            for channel in range(3):
                warped[:, :, channel] = sample_plane(image.rgb[:, :, channel], sx2, sy2, outside=0.0)
                ctx.check_cancel()
        else:
            warped = image.rgb.copy()

        result = warped
        bloom = float(params["bloom"])
        if bloom > 0:
            bright = np.clip(warped - 0.65, 0.0, 1.0)
            radius = max(1, ctx.px(6))
            glow = np.empty_like(bright)
            for channel in range(3):
                glow[:, :, channel] = box_blur_plane(bright[:, :, channel], radius, passes=2)
            result = result + glow * (bloom * 1.3)

        vignette = float(params["vignette"])
        if vignette > 0:
            distance = radial_fraction(height, width)
            factor = 1.0 - vignette * smoothstep(0.35, 1.15, distance)
            result = result * factor[:, :, None]
        ctx.report(1.0)
        return self._result(image, result)


class LCDEffect(Effect):
    type_id = "retro.lcd"
    name = "LCD-экран (Game Boy)"
    category = "Retro"
    description = "Крупные пиксели DMG, сетка матрицы, послесвечение и зелёное свечение."
    params = (
        Param(
            "block",
            "Пиксель, px",
            "float",
            3.0,
            2.0,
            24.0,
            0.5,
            help="Размер пикселя при ширине 1000 px",
        ),
        Param("grid", "Сетка", "float", 0.25, 0.0, 1.0, 0.05),
        Param("ghost", "Послесвечение", "float", 0.15, 0.0, 1.0, 0.05),
        Param("glow", "Свечение", "float", 0.25, 0.0, 1.0, 0.05),
    )

    #: Classic DMG palette, dark to light.
    _DMG = np.array(
        [[15, 56, 15], [48, 98, 48], [139, 172, 15], [155, 188, 15]], dtype=np.float32
    ) / 255.0

    def apply(self, image: ImageData, params: dict[str, Any], ctx: RenderContext) -> ImageData:
        ctx.check_cancel()
        height, width = image.height, image.width
        block = max(2, int(round(ctx.px_float(float(params["block"]), minimum=2.0))))
        pad_y = (-height) % block
        pad_x = (-width) % block
        padded = np.pad(image.rgb, ((0, pad_y), (0, pad_x), (0, 0)), mode="edge")
        ph, pw = padded.shape[:2]
        cells = padded.reshape(ph // block, block, pw // block, block, 3).mean(axis=(1, 3))
        lum = luminance(cells)
        index = np.clip(np.rint((1.0 - lum) * 3.0), 0, 3).astype(np.int32)
        pixels = self._DMG[index]
        result = np.repeat(np.repeat(pixels, block, axis=0), block, axis=1)[:height, :width]

        ghost = float(params["ghost"])
        if ghost > 0.0:
            delayed = np.empty_like(result)
            for channel in range(3):
                delayed[:, :, channel] = shift_plane(
                    result[:, :, channel], -block * 0.75, 0.0
                )
            result = result * (1.0 - ghost) + delayed * ghost

        grid = float(params["grid"])
        if grid > 0.0:
            ys = (np.arange(height) % block)[:, None]
            xs = (np.arange(width) % block)[None, :]
            line = ((ys == 0) | (xs == 0)).astype(np.float32)
            result *= 1.0 - line[:, :, None] * grid * 0.75

        glow = float(params["glow"])
        if glow > 0.0:
            bright = np.clip(luminance(result) - 0.45, 0.0, 1.0)
            radius = max(1, block)
            halo = box_blur_plane(bright, radius, passes=2)
            result = result + halo[:, :, None] * glow * np.array([0.45, 0.85, 0.25])
        ctx.report(1.0)
        return self._result(image, result)


class FilmEffect(Effect):
    type_id = "retro.film"
    name = "Плёнка 35 мм"
    category = "Retro"
    description = (
        "Негативная плёнка: зерно по светам и теням, гало вокруг бликов, "
        "нестабильность кадра, пыль и царапины."
    )
    params = (
        Param("grain", "Зерно", "float", 0.08, 0.0, 0.5, 0.01),
        Param("halation", "Гало", "float", 0.3, 0.0, 1.0, 0.05),
        Param("weave", "Дрожание кадра, px", "float", 0.8, 0.0, 10.0, 0.2),
        Param("dust", "Пыль", "float", 0.25, 0.0, 1.0, 0.05),
        Param("scratches", "Царапины", "float", 0.15, 0.0, 1.0, 0.05),
        Param("fade", "Выцветание", "float", 0.12, 0.0, 1.0, 0.05),
        Param("warmth", "Тепло", "float", 0.18, 0.0, 1.0, 0.05),
        Param("seed", "Зерно кадра", "seed", 35, 0, 2_147_483_647),
    )

    def apply(self, image: ImageData, params: dict[str, Any], ctx: RenderContext) -> ImageData:
        ctx.check_cancel()
        height, width = image.height, image.width
        rng = np.random.default_rng(int(params["seed"]))
        weave = ctx.px_float(float(params["weave"]))
        if weave > 0.0:
            ys = np.arange(height, dtype=np.float32)[:, None]
            xs = np.arange(width, dtype=np.float32)[None, :]
            dx = weave * (
                0.55 * np.sin(ys * 0.055 + 0.4) + 0.25 * np.sin(ys * 0.29 + 1.7)
            )
            dx = dx + rng.normal(0.0, weave * 0.10, (height, 1)).astype(np.float32)
            dy = weave * 0.55 * np.sin(xs * 0.017 + 1.2)
            sx = np.broadcast_to(xs + dx, (height, width))
            sy = np.broadcast_to(ys + dy, (height, width))
            warped = np.empty_like(image.rgb)
            for channel in range(3):
                warped[:, :, channel] = sample_plane(
                    image.rgb[:, :, channel], sx, sy, outside=0.0
                )
                ctx.check_cancel()
        else:
            warped = image.rgb.copy()

        result = warped.astype(np.float32)
        warmth = float(params["warmth"])
        if warmth > 0.0:
            result *= np.array(
                [1.0 + 0.13 * warmth, 1.0 + 0.01 * warmth, 1.0 - 0.11 * warmth],
                dtype=np.float32,
            )[None, None, :]

        halation = float(params["halation"])
        if halation > 0.0:
            bright = np.clip(luminance(result) - 0.62, 0.0, 1.0) ** 1.25
            radius = max(2, ctx.px(10))
            halo = box_blur_plane(bright, radius, passes=2)
            result += halo[:, :, None] * halation * np.array(
                [0.62, 0.30, 0.18], dtype=np.float32
            )

        fade = float(params["fade"])
        if fade > 0.0:
            # Lifted blacks and slightly washed colour, like an old print.
            result = result * (1.0 - fade * 0.14) + fade * 0.055
            grey = luminance(result)[:, :, None]
            result = result * (1.0 - fade * 0.18) + grey * (fade * 0.18)

        grain = float(params["grain"])
        if grain > 0.0:
            lum = np.clip(luminance(result), 0.0, 1.0)
            sigma = grain * (0.10 + 0.85 * lum * (1.0 - lum)) + grain * 0.02
            result += rng.normal(0.0, 1.0, (height, width, 1)).astype(np.float32) * sigma[
                :, :, None
            ]
            result += rng.normal(0.0, grain * 0.05, (height, width, 3)).astype(np.float32)

        dust = float(params["dust"])
        if dust > 0.0:
            count = int(width * height * 0.000025 * (0.3 + dust * 9.0))
            for _ in range(count):
                x = int(rng.integers(0, max(1, width)))
                y = int(rng.integers(0, max(1, height)))
                size = int(rng.integers(1, 4))
                value = float(rng.uniform(0.05, 0.25)) if rng.random() < 0.55 else float(
                    rng.uniform(0.75, 1.0)
                )
                x1, y1 = min(width, x + size), min(height, y + size)
                result[y:y1, x:x1] = result[y:y1, x:x1] * 0.2 + value * 0.8

        scratches = float(params["scratches"])
        if scratches > 0.0:
            count = int(max(1, round(scratches * 6)))
            for _ in range(count):
                x = int(rng.integers(0, max(1, width)))
                length = int(rng.integers(max(4, height // 8), max(5, height)))
                y0 = int(rng.integers(0, max(1, height - length)))
                strength = float(rng.uniform(0.10, 0.35)) * scratches
                result[y0 : y0 + length, x] += strength
                if x + 1 < width:
                    result[y0 : y0 + length, x + 1] += strength * 0.45
        ctx.report(1.0)
        return self._result(image, result)


EFFECTS = (
    ScanlinesEffect(),
    CRTMaskEffect(),
    ChromaticEffect(),
    VignetteEffect(),
    PixelateEffect(),
    PosterizeEffect(),
    DuotoneEffect(),
    VTHeffect(),
    CRTScreenEffect(),
    LCDEffect(),
    FilmEffect(),
)
