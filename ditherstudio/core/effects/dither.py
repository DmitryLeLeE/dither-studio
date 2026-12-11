"""Dithering effects: error diffusion, ordered, blue noise, random, threshold."""

from __future__ import annotations

from typing import Any

import numpy as np

from ..accelerate import error_diffuse, riemersma
from ..bluenoise import load_blue_noise, tile_noise
from ..color import luminance, nearest_palette_index
from ..errors import RenderCancelled
from ..image import ImageData
from ..palettes import resolve_palette
from ..params import Param
from ._utils import px
from .base import Effect, RenderContext, color_param_to_rgb

_PALETTE_PARAMS = (
    Param("palette", "Палитра", "palette", "1bit", help="Набор цветов результата"),
    Param(
        "colors",
        "Цветов в адаптивной палитре",
        "int",
        16,
        2,
        256,
        help="Используется только для адаптивной палитры",
        visible_if=("palette", "adaptive"),
    ),
    Param(
        "custom_palette",
        "Своя палитра (hex через запятую)",
        "text",
        "#000000,#FFFFFF",
        help="Например: #101820,#F2AA4C,#FFFFFF",
        visible_if=("palette", "custom"),
    ),
)

_SPACE_PARAM = Param(
    "space",
    "Цветовое расстояние",
    "choice",
    "rgb",
    choices=(("rgb", "RGB (классика)"), ("oklab", "Oklab (перцептивное)")),
    help="Влияет на выбор ближайшего цвета; диффузия ошибки всегда идёт в RGB",
)

_STRENGTH_PARAM = Param(
    "strength",
    "Сила дизеринга",
    "float",
    1.0,
    0.0,
    1.0,
    0.05,
    help="0 — без дизеринга, 1 — полная передача ошибки",
)

_PIXEL_PARAM = Param(
    "pixel",
    "Пиксель, px",
    "float",
    1.0,
    1.0,
    16.0,
    0.5,
    help="Размер точки при ширине 1000 px; 1 — попиксельно",
)


def _pixel_block(width: int, height: int, value: float) -> int:
    return max(1, int(round(px(float(value), width, height))))


def _block_down(rgb: np.ndarray, block: int) -> np.ndarray:
    if block <= 1:
        return rgb
    height, width = rgb.shape[:2]
    pad_y = (-height) % block
    pad_x = (-width) % block
    padded = np.pad(rgb, ((0, pad_y), (0, pad_x), (0, 0)), mode="edge")
    ph, pw = padded.shape[:2]
    return padded.reshape(ph // block, block, pw // block, block, 3).mean(axis=(1, 3))


def _block_up(rgb: np.ndarray, block: int, height: int, width: int) -> np.ndarray:
    if block <= 1:
        return rgb[:height, :width]
    return np.repeat(np.repeat(rgb, block, axis=0), block, axis=1)[:height, :width]


# name -> (offsets, weights, divisor)
_KERNELS: dict[str, tuple[list[tuple[int, int]], list[int], int]] = {
    "floyd_steinberg": (
        [(1, 0), (-1, 1), (0, 1), (1, 1)],
        [7, 3, 5, 1],
        16,
    ),
    "jarvis": (
        [(1, 0), (2, 0), (-2, 1), (-1, 1), (0, 1), (1, 1), (2, 1), (-2, 2), (-1, 2), (0, 2), (1, 2), (2, 2)],
        [7, 5, 3, 5, 7, 5, 3, 1, 3, 5, 3, 1],
        48,
    ),
    "stucki": (
        [(1, 0), (2, 0), (-2, 1), (-1, 1), (0, 1), (1, 1), (2, 1), (-2, 2), (-1, 2), (0, 2), (1, 2), (2, 2)],
        [8, 4, 2, 4, 8, 4, 2, 1, 2, 4, 2, 1],
        42,
    ),
    "burkes": (
        [(1, 0), (2, 0), (-2, 1), (-1, 1), (0, 1), (1, 1), (2, 1)],
        [8, 4, 2, 4, 8, 4, 2],
        32,
    ),
    "sierra3": (
        [(1, 0), (2, 0), (-2, 1), (-1, 1), (0, 1), (1, 1), (2, 1), (-1, 2), (0, 2), (1, 2)],
        [5, 3, 2, 4, 5, 4, 2, 2, 3, 2],
        32,
    ),
    "sierra2": (
        [(1, 0), (2, 0), (-2, 1), (-1, 1), (0, 1), (1, 1), (2, 1)],
        [4, 3, 1, 2, 3, 2, 1],
        16,
    ),
    "sierra_lite": (
        [(1, 0), (-1, 1), (0, 1)],
        [2, 1, 1],
        4,
    ),
    "atkinson": (
        [(1, 0), (2, 0), (-1, 1), (0, 1), (1, 1), (0, 2)],
        [1, 1, 1, 1, 1, 1],
        8,
    ),
}

_KERNEL_CHOICES = (
    ("floyd_steinberg", "Floyd–Steinberg"),
    ("jarvis", "Jarvis–Judice–Ninke"),
    ("stucki", "Stucki"),
    ("burkes", "Burkes"),
    ("sierra3", "Sierra (3 строки)"),
    ("sierra2", "Sierra (2 строки)"),
    ("sierra_lite", "Sierra Lite"),
    ("atkinson", "Atkinson"),
    ("riemersma", "Riemersma (кривая Гильберта)"),
)


def bayer_matrix(size: int) -> np.ndarray:
    """Return a centred Bayer threshold matrix of ``size`` x ``size``."""

    if size not in (2, 4, 8, 16):
        raise ValueError("Размер матрицы Байера должен быть 2, 4, 8 или 16")
    matrix = np.array([[0, 2], [3, 1]], dtype=np.float32)
    while matrix.shape[0] < size:
        matrix = np.block(
            [[4 * matrix, 4 * matrix + 2], [4 * matrix + 3, 4 * matrix + 1]]
        ).astype(np.float32)
    return (matrix + 0.5) / (size * size) - 0.5


def _resolve(params: dict[str, Any], rgb: np.ndarray) -> np.ndarray:
    return resolve_palette(
        params["palette"],
        custom=params.get("custom_palette", ""),
        colors=int(params.get("colors", 16)),
        source_rgb=rgb,
        seed=0,
    )


def _palette_offset_dither(
    rgb: np.ndarray,
    offsets: np.ndarray,
    palette: np.ndarray,
    space: str,
    cancel: np.ndarray | None,
) -> np.ndarray:
    adjusted = np.clip(rgb + offsets, 0.0, 1.0)
    if cancel is not None and cancel[0]:
        raise RenderCancelled
    indices = nearest_palette_index(adjusted, palette, space=space)
    return palette[indices]


class ErrorDiffusionEffect(Effect):
    type_id = "dither.error_diffusion"
    name = "Диффузия ошибки"
    category = "Dithering"
    description = (
        "Классическая диффузия ошибки квантования по соседним пикселям. "
        "Восемь растровых ядер и Riemersma по кривой Гильберта; серпантин "
        "и перцептивный выбор цвета."
    )
    params = (
        Param("algorithm", "Алгоритм", "choice", "floyd_steinberg", choices=_KERNEL_CHOICES),
        *_PALETTE_PARAMS,
        _SPACE_PARAM,
        _STRENGTH_PARAM,
        _PIXEL_PARAM,
        Param(
            "serpentine",
            "Серпантин",
            "bool",
            True,
            help="Менять направление обхода строк; Riemersma всегда идёт по кривой",
        ),
    )

    def apply(self, image: ImageData, params: dict[str, Any], ctx: RenderContext) -> ImageData:
        ctx.check_cancel()
        height, width = image.rgb.shape[:2]
        block = _pixel_block(width, height, params["pixel"])
        source = _block_down(image.rgb, block)
        palette = _resolve(params, source)
        algorithm = params["algorithm"]
        if algorithm == "riemersma":
            ctx.report(0.05)
            result, completed = riemersma(
                source,
                palette,
                queue=16,
                use_lab=params["space"] == "oklab",
                strength=float(params["strength"]),
                cancel=ctx.cancel,
            )
        else:
            offsets, raw_weights, divisor = _KERNELS[algorithm]
            ox = np.array([item[0] for item in offsets], dtype=np.int32)
            oy = np.array([item[1] for item in offsets], dtype=np.int32)
            weights = np.array(raw_weights, dtype=np.float32) / float(divisor)
            ctx.report(0.05)
            result, completed = error_diffuse(
                source,
                palette,
                offsets_x=ox,
                offsets_y=oy,
                weights=weights,
                serpentine=bool(params["serpentine"]),
                use_lab=params["space"] == "oklab",
                strength=float(params["strength"]),
                cancel=ctx.cancel,
            )
        if not completed:
            raise RenderCancelled
        ctx.report(1.0)
        return self._result(image, _block_up(result, block, height, width))


class OrderedEffect(Effect):
    type_id = "dither.ordered"
    name = "Упорядоченный дизеринг (Байер)"
    category = "Dithering"
    description = (
        "Пороговая матрица Байера 2x2…16x16. Для палитр из N цветов амплитуда "
        "нормируется по числу уровней; для 1-bit это классический Bayer."
    )
    params = (
        Param(
            "matrix",
            "Матрица",
            "choice",
            8,
            choices=((2, "2x2"), (4, "4x4"), (8, "8x8"), (16, "16x16")),
        ),
        *_PALETTE_PARAMS,
        _SPACE_PARAM,
        _STRENGTH_PARAM,
        _PIXEL_PARAM,
    )

    def apply(self, image: ImageData, params: dict[str, Any], ctx: RenderContext) -> ImageData:
        ctx.check_cancel()
        height, width = image.rgb.shape[:2]
        block = _pixel_block(width, height, params["pixel"])
        source = _block_down(image.rgb, block)
        palette = _resolve(params, source)
        sh, sw = source.shape[:2]
        matrix = bayer_matrix(int(params["matrix"]))
        tiled = np.tile(matrix, (int(np.ceil(sh / matrix.shape[0])), int(np.ceil(sw / matrix.shape[1]))))
        tiled = tiled[:sh, :sw]
        # For 1D palettes (2 colours or monochrome) divide by N-1;
        # for 3D RGB palettes scale by ~N^(1/3) so ordered dither stays visible.
        is_mono = bool(np.allclose(palette[:, 0], palette[:, 1], atol=1e-3) and np.allclose(palette[:, 1], palette[:, 2], atol=1e-3))
        levels = max(1.0, float(palette.shape[0] - 1) if (palette.shape[0] <= 2 or is_mono) else (float(palette.shape[0]) ** (1.0 / 3.0) - 1.0))
        amplitude = float(params["strength"]) / levels
        offsets = (tiled * amplitude)[:, :, None]
        result = _palette_offset_dither(source, offsets, palette, params["space"], ctx.cancel)
        ctx.report(1.0)
        return self._result(image, _block_up(result, block, height, width))


class BlueNoiseEffect(Effect):
    type_id = "dither.blue_noise"
    name = "Blue-noise дизеринг"
    category = "Dithering"
    description = (
        "Порог по маске с подавленными низкими частотами: равномерная "
        "структура без видимых клеток, ближе к стохастическому растру."
    )
    params = (
        *_PALETTE_PARAMS,
        _SPACE_PARAM,
        _STRENGTH_PARAM,
        _PIXEL_PARAM,
    )

    def apply(self, image: ImageData, params: dict[str, Any], ctx: RenderContext) -> ImageData:
        ctx.check_cancel()
        height, width = image.rgb.shape[:2]
        block = _pixel_block(width, height, params["pixel"])
        source = _block_down(image.rgb, block)
        palette = _resolve(params, source)
        sh, sw = source.shape[:2]
        noise = tile_noise(load_blue_noise(), sh, sw)
        is_mono = bool(np.allclose(palette[:, 0], palette[:, 1], atol=1e-3) and np.allclose(palette[:, 1], palette[:, 2], atol=1e-3))
        levels = max(1.0, float(palette.shape[0] - 1) if (palette.shape[0] <= 2 or is_mono) else (float(palette.shape[0]) ** (1.0 / 3.0) - 1.0))
        offsets = ((noise - 0.5) * (float(params["strength"]) / levels))[:, :, None]
        result = _palette_offset_dither(source, offsets, palette, params["space"], ctx.cancel)
        ctx.report(1.0)
        return self._result(image, _block_up(result, block, height, width))


class RandomDitherEffect(Effect):
    type_id = "dither.random"
    name = "Случайный дизеринг"
    category = "Dithering"
    description = "Равномерный шум вместо матрицы порогов; полезен для текстур и плёночного зерна."
    params = (
        *_PALETTE_PARAMS,
        _SPACE_PARAM,
        _STRENGTH_PARAM,
        _PIXEL_PARAM,
        Param("seed", "Зерно", "seed", 1, 0, 2_147_483_647),
    )

    def apply(self, image: ImageData, params: dict[str, Any], ctx: RenderContext) -> ImageData:
        ctx.check_cancel()
        height, width = image.rgb.shape[:2]
        block = _pixel_block(width, height, params["pixel"])
        source = _block_down(image.rgb, block)
        palette = _resolve(params, source)
        sh, sw = source.shape[:2]
        rng = np.random.default_rng(int(params["seed"]))
        noise = rng.random((sh, sw), dtype=np.float32)
        is_mono = bool(np.allclose(palette[:, 0], palette[:, 1], atol=1e-3) and np.allclose(palette[:, 1], palette[:, 2], atol=1e-3))
        levels = max(1.0, float(palette.shape[0] - 1) if (palette.shape[0] <= 2 or is_mono) else (float(palette.shape[0]) ** (1.0 / 3.0) - 1.0))
        offsets = ((noise - 0.5) * (float(params["strength"]) / levels))[:, :, None]
        result = _palette_offset_dither(source, offsets, palette, params["space"], ctx.cancel)
        ctx.report(1.0)
        return self._result(image, _block_up(result, block, height, width))


class ThresholdEffect(Effect):
    type_id = "dither.threshold"
    name = "Порог (2 цвета)"
    category = "Dithering"
    description = (
        "Прямое пороговое отображение яркости в два цвета. Мягкость даёт "
        "антиалиасинг на границе, не превращая результат в размытие."
    )
    params = (
        Param("threshold", "Порог", "float", 0.5, 0.0, 1.0, 0.01),
        Param("softness", "Мягкость", "float", 0.0, 0.0, 0.5, 0.01),
        Param("ink", "Цвет чернил", "color", "#000000"),
        Param("paper", "Цвет бумаги", "color", "#FFFFFF"),
    )

    def apply(self, image: ImageData, params: dict[str, Any], ctx: RenderContext) -> ImageData:
        ctx.check_cancel()
        ink = color_param_to_rgb(params["ink"])
        paper = color_param_to_rgb(params["paper"])
        lum = luminance(image.rgb)
        threshold = float(params["threshold"])
        softness = float(params["softness"])
        if softness <= 0.0:
            mask = (lum > threshold).astype(np.float32)
        else:
            edge = max(softness, 1e-4)
            mask = np.clip((lum - (threshold - edge)) / (2.0 * edge), 0.0, 1.0)
            mask = mask * mask * (3.0 - 2.0 * mask)
        result = ink[None, None, :] + (paper - ink)[None, None, :] * mask[:, :, None]
        ctx.report(1.0)
        return self._result(image, result)


EFFECTS = (
    ErrorDiffusionEffect(),
    OrderedEffect(),
    BlueNoiseEffect(),
    RandomDitherEffect(),
    ThresholdEffect(),
)
