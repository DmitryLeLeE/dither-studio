"""Glitch art effects: channel shifts, slices, displaced blocks, pixel
sorting, noise and real JPEG databending."""

from __future__ import annotations

import io
from typing import Any

import numpy as np
from PIL import Image, UnidentifiedImageError

from ..color import luminance
from ..errors import DitherStudioError, RenderCancelled
from ..image import ImageData
from ..params import Param
from ._utils import shift_plane, shift_rows
from .base import Effect, RenderContext

_DIRECTIONS = (("horizontal", "Горизонтально"), ("vertical", "Вертикально"))


class ChannelShiftEffect(Effect):
    type_id = "glitch.channel_shift"
    name = "Сдвиг каналов"
    category = "Glitch"
    description = "Разносит R и B по заданному направлению; крайние пиксели растягиваются."
    params = (
        Param("offset", "Смещение, px", "float", 6.0, 0.0, 60.0, 0.5),
        Param("angle", "Угол, °", "float", 0.0, 0.0, 360.0, 1.0),
        Param("mode", "Каналы", "choice", "rb", choices=(("rb", "R и B"), ("r", "Только R"), ("b", "Только B"))),
    )

    def apply(self, image: ImageData, params: dict[str, Any], ctx: RenderContext) -> ImageData:
        ctx.check_cancel()
        offset = ctx.px_float(float(params["offset"]))
        angle = np.deg2rad(float(params["angle"]))
        dx = offset * float(np.cos(angle))
        dy = offset * float(np.sin(angle))
        result = image.rgb.copy()
        if params["mode"] in {"rb", "r"}:
            result[:, :, 0] = shift_plane(image.rgb[:, :, 0], dx, dy)
        if params["mode"] in {"rb", "b"}:
            result[:, :, 2] = shift_plane(image.rgb[:, :, 2], -dx, -dy)
        ctx.report(1.0)
        return self._result(image, result)


class SliceEffect(Effect):
    type_id = "glitch.slice"
    name = "Slice-глитч"
    category = "Glitch"
    description = "Случайные горизонтальные (или вертикальные) полосы со сдвигом."
    params = (
        Param("count", "Полос", "int", 8, 1, 200),
        Param("thickness", "Толщина, px", "int", 12, 1, 300),
        Param("offset", "Макс. сдвиг, px", "int", 40, 1, 400),
        Param("direction", "Направление", "choice", "horizontal", choices=_DIRECTIONS),
        Param("wrap", "Заворачивать", "bool", False),
        Param("seed", "Зерно", "seed", 1, 0, 2_147_483_647),
    )

    def apply(self, image: ImageData, params: dict[str, Any], ctx: RenderContext) -> ImageData:
        ctx.check_cancel()
        height, width = image.height, image.width
        rng = np.random.default_rng(int(params["seed"]))
        vertical = params["direction"] == "vertical"
        rgb = np.transpose(image.rgb, (1, 0, 2)).copy() if vertical else image.rgb.copy()
        length = rgb.shape[0]
        thickness = max(1, ctx.px(int(params["thickness"])))
        max_offset = max(1, ctx.px(int(params["offset"])))
        for _ in range(int(params["count"])):
            start = int(rng.integers(0, max(1, length)))
            size = int(max(1, rng.integers(1, thickness + 1)))
            end = min(length, start + size)
            offset = int(rng.integers(-max_offset, max_offset + 1))
            if offset == 0:
                continue
            if params["wrap"]:
                for channel in range(3):
                    rgb[start:end, :, channel] = np.roll(rgb[start:end, :, channel], offset, axis=1)
            else:
                for channel in range(3):
                    rgb[start:end, :, channel] = shift_rows(rgb[start:end, :, channel], np.full(end - start, offset, dtype=np.float32))
            ctx.check_cancel()
        if vertical:
            rgb = np.transpose(rgb, (1, 0, 2))
        ctx.report(1.0)
        return self._result(image, rgb)


class BlockDisplaceEffect(Effect):
    type_id = "glitch.block_displace"
    name = "Смещение блоков"
    category = "Glitch"
    description = "Прямоугольные фрагменты переносятся из других мест кадра (datamosh-логика)."
    params = (
        Param("count", "Блоков", "int", 12, 1, 200),
        Param("block_size", "Размер, px", "int", 40, 4, 400),
        Param("offset", "Смещение, px", "int", 80, 1, 600),
        Param("wrap", "Заворачивать", "bool", True),
        Param("seed", "Зерно", "seed", 2, 0, 2_147_483_647),
    )

    def apply(self, image: ImageData, params: dict[str, Any], ctx: RenderContext) -> ImageData:
        ctx.check_cancel()
        height, width = image.height, image.width
        rng = np.random.default_rng(int(params["seed"]))
        block = max(4, ctx.px(int(params["block_size"])))
        max_offset = max(1, ctx.px(int(params["offset"])))
        result = image.rgb.copy()
        for _ in range(int(params["count"])):
            bh = int(rng.integers(max(4, block // 2), block + 1))
            bw = int(rng.integers(max(4, block // 2), block + 1))
            bh, bw = min(bh, height), min(bw, width)
            y = int(rng.integers(0, max(1, height - bh + 1)))
            x = int(rng.integers(0, max(1, width - bw + 1)))
            dy = int(rng.integers(-max_offset, max_offset + 1))
            dx = int(rng.integers(-max_offset, max_offset + 1))
            sy = y + dy
            sx = x + dx
            if params["wrap"]:
                rows = (np.arange(sy, sy + bh) % height)
                cols = (np.arange(sx, sx + bw) % width)
                patch = result[np.ix_(rows, cols)]
            else:
                if sy < 0 or sx < 0 or sy + bh > height or sx + bw > width:
                    continue
                patch = result[sy : sy + bh, sx : sx + bw].copy()
            result[y : y + bh, x : x + bw] = patch
            ctx.check_cancel()
        ctx.report(1.0)
        return self._result(image, result)


class PixelSortEffect(Effect):
    type_id = "glitch.pixel_sort"
    name = "Сортировка пикселей"
    category = "Glitch"
    description = (
        "Сортирует непрерывные участки строк/столбцов по яркости или каналу. "
        "Порог задаёт, какие пиксели вообще участвуют."
    )
    params = (
        Param("direction", "Направление", "choice", "horizontal", choices=_DIRECTIONS),
        Param("key", "Ключ", "choice", "luminance", choices=(("luminance", "Яркость"), ("red", "Красный"), ("green", "Зелёный"), ("blue", "Синий"))),
        Param("low", "Нижний порог", "float", 0.1, 0.0, 1.0, 0.01),
        Param("high", "Верхний порог", "float", 0.9, 0.0, 1.0, 0.01),
        Param("max_length", "Макс. длина", "int", 120, 2, 2000),
        Param("reverse", "Обратный порядок", "bool", False),
    )

    def apply(self, image: ImageData, params: dict[str, Any], ctx: RenderContext) -> ImageData:
        ctx.check_cancel()
        low, high = float(params["low"]), float(params["high"])
        if low > high:
            low, high = high, low
        vertical = params["direction"] == "vertical"
        rgb = np.transpose(image.rgb, (1, 0, 2)).copy() if vertical else image.rgb.copy()
        if params["key"] == "luminance":
            key = luminance(rgb)
        else:
            key = rgb[:, :, {"red": 0, "green": 1, "blue": 2}[params["key"]]]
        max_length = max(2, int(params["max_length"]))
        lines = rgb.shape[0]
        for line in range(lines):
            mask = (key[line] >= low) & (key[line] <= high)
            if not mask.any():
                continue
            edges = np.flatnonzero(np.diff(np.concatenate(([0], mask.astype(np.int8), [0]))))
            for start, end in zip(edges[::2], edges[1::2]):
                cursor = int(start)
                while cursor < end:
                    stop = min(end, cursor + max_length)
                    order = np.argsort(key[line, cursor:stop], kind="stable")
                    if params["reverse"]:
                        order = order[::-1]
                    rgb[line, cursor:stop] = rgb[line, cursor:stop][order]
                    cursor = stop
            if line % 128 == 0:
                ctx.check_cancel()
        if vertical:
            rgb = np.transpose(rgb, (1, 0, 2))
        ctx.report(1.0)
        return self._result(image, rgb)


class NoiseEffect(Effect):
    type_id = "glitch.noise"
    name = "Шум"
    category = "Glitch"
    description = "Аддитивный гауссов или равномерный шум, монохромный или цветной."
    params = (
        Param("amount", "Количество", "float", 0.08, 0.0, 0.5, 0.01),
        Param("distribution", "Распределение", "choice", "gaussian", choices=(("gaussian", "Гауссов"), ("uniform", "Равномерный"))),
        Param("monochrome", "Монохромный", "bool", True),
        Param("seed", "Зерно", "seed", 3, 0, 2_147_483_647),
    )

    def apply(self, image: ImageData, params: dict[str, Any], ctx: RenderContext) -> ImageData:
        ctx.check_cancel()
        rng = np.random.default_rng(int(params["seed"]))
        amount = float(params["amount"])
        shape = (image.height, image.width, 1 if params["monochrome"] else 3)
        if params["distribution"] == "gaussian":
            noise = rng.normal(0.0, amount, shape)
        else:
            noise = (rng.random(shape) - 0.5) * (2.0 * amount)
        result = image.rgb + noise.astype(np.float32)
        ctx.report(1.0)
        return self._result(image, result)


def _decode_jpeg(data: bytes) -> np.ndarray:
    with Image.open(io.BytesIO(data)) as im:
        im.load()
        return np.asarray(im.convert("RGB"), dtype=np.float32) / 255.0


class JPEGDamageEffect(Effect):
    type_id = "glitch.jpeg"
    name = "JPEG-повреждение"
    category = "Glitch"
    description = (
        "Настоящий databending: изображение кодируется в JPEG, байты потока "
        "повреждаются и поток декодируется заново."
    )
    params = (
        Param("quality", "Качество JPEG", "int", 35, 1, 95),
        Param("corruption", "Повреждение", "float", 0.006, 0.0, 0.08, 0.001),
        Param("seed", "Зерно", "seed", 4, 0, 2_147_483_647),
    )

    def apply(self, image: ImageData, params: dict[str, Any], ctx: RenderContext) -> ImageData:
        ctx.check_cancel()
        rgb8, _ = image.to_uint8(background=None)
        if image.alpha is not None:
            # JPEG has no alpha; keep the original RGB under transparency.
            rgb8 = np.rint(np.clip(image.rgb, 0.0, 1.0) * 255.0).astype(np.uint8)
        pil = Image.fromarray(rgb8, "RGB")
        for attempt in range(3):
            buffer = io.BytesIO()
            pil.save(buffer, format="JPEG", quality=int(params["quality"]), subsampling=0)
            data = bytearray(buffer.getvalue())
            corruption = float(params["corruption"]) * (0.5**attempt)
            if corruption > 0 and len(data) > 900:
                rng = np.random.default_rng(int(params["seed"]) + attempt)
                # A few flipped bytes are enough for visible databending; a
                # percentage of the scan would destroy the whole frame.
                count = int(min(8, max(1, round(corruption * 350))))
                positions = rng.integers(800, len(data) - 4, size=count)
                bits = rng.integers(1, 256, size=count)
                for position, bit in zip(positions, bits):
                    data[int(position)] ^= int(bit)
            try:
                decoded = _decode_jpeg(bytes(data))
                deviation = float(decoded.std())
                original = float(image.rgb.std())
                if deviation >= original * 0.55 and float(decoded.mean()) > 0.02:
                    ctx.report(1.0)
                    return self._result(image, decoded)
            except (UnidentifiedImageError, OSError, ValueError):
                ctx.check_cancel()
        # Too much damage for the decoder: return a clean recompression so a
        # 1x1 image or an unlucky seed does not abort the whole pipeline.
        buffer = io.BytesIO()
        pil.save(buffer, format="JPEG", quality=int(params["quality"]), subsampling=0)
        decoded = _decode_jpeg(buffer.getvalue())
        ctx.report(1.0)
        return self._result(image, decoded)


class DatamoshEffect(Effect):
    type_id = "glitch.datamosh"
    name = "Датамош"
    category = "Glitch"
    description = (
        "Макроблоки съезжают по общему вектору движения, цвет размазывается "
        "хвостом — как при потерянных I-кадрах в сжатом видео."
    )
    params = (
        Param(
            "block",
            "Макроблок, px",
            "float",
            40.0,
            8.0,
            160.0,
            4.0,
            help="Размер блока при ширине 1000 px",
        ),
        Param("intensity", "Смещение", "float", 0.6, 0.0, 2.0, 0.05),
        Param("smear", "Хвост цвета", "float", 0.6, 0.0, 1.0, 0.05),
        Param("direction", "Направление", "choice", "horizontal", choices=_DIRECTIONS),
        Param("seed", "Зерно", "seed", 11, 0, 2_147_483_647),
    )

    def apply(self, image: ImageData, params: dict[str, Any], ctx: RenderContext) -> ImageData:
        ctx.check_cancel()
        height, width = image.height, image.width
        rng = np.random.default_rng(int(params["seed"]))
        block = max(4, ctx.px(int(params["block"])))
        vertical = params["direction"] == "vertical"
        source = np.transpose(image.rgb, (1, 0, 2)) if vertical else image.rgb
        sh, sw = source.shape[:2]
        result = source.copy()
        max_shift = max(1, int(round(block * float(params["intensity"]))))
        by = 0
        while by < sh:
            bh = min(block, sh - by)
            # One motion vector per macroblock row keeps the shift coherent.
            dy = int(rng.integers(-max_shift, max_shift + 1)) if not vertical else 0
            dx = int(rng.integers(-max_shift, max_shift + 1)) if vertical else 0
            bx = 0
            while bx < sw:
                bw = min(block, sw - bx)
                local_dx = dx + int(rng.integers(-max_shift, max_shift + 1))
                local_dy = dy + int(rng.integers(-max_shift, max_shift + 1))
                sy = (by + local_dy) % sh
                sx = (bx + local_dx) % sw
                rows = (np.arange(sy, sy + bh) % sh)
                cols = (np.arange(sx, sx + bw) % sw)
                result[by : by + bh, bx : bx + bw] = result[np.ix_(rows, cols)]
                bx += block
            by += block
            ctx.check_cancel()

        smear = float(params["smear"])
        if smear > 0.0:
            for step in range(1, 4):
                trail = np.empty_like(result)
                distance = block * smear * 1.6 * step
                for channel in range(3):
                    trail[:, :, channel] = shift_plane(
                        result[:, :, channel], distance, 0.0
                    )
                result = result * (1.0 - 0.32 * smear / step) + trail * (0.32 * smear / step)

        if vertical:
            result = np.transpose(result, (1, 0, 2))
        ctx.report(1.0)
        return self._result(image, result)


EFFECTS = (
    ChannelShiftEffect(),
    SliceEffect(),
    BlockDisplaceEffect(),
    PixelSortEffect(),
    NoiseEffect(),
    JPEGDamageEffect(),
    DatamoshEffect(),
)
