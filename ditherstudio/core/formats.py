"""Minimal writers for 16-bit PNG and TIFF.

Pillow encodes 16-bit RGB PNG and TIFF as 8-bit, so a real 16-bit export needs
its own encoders.  Both writers stream pixels row by row, which keeps peak
memory close to the compressed output instead of a full raw copy.

The files are deliberately simple: uncompressed TIFF strips and PNG filter 0.
They are valid for Photoshop, GIMP, ImageMagick and Pillow; the TIFF is larger
than a compressed one, which the export dialog states explicitly.
"""

from __future__ import annotations

import struct
import zlib
from pathlib import Path
from typing import BinaryIO

import numpy as np

from .errors import ImageSaveError

_PNG_SIGNATURE = b"\x89PNG\r\n\x1a\n"


def _png_chunk(kind: bytes, payload: bytes) -> bytes:
    return (
        struct.pack(">I", len(payload))
        + kind
        + payload
        + struct.pack(">I", zlib.crc32(kind + payload) & 0xFFFFFFFF)
    )


def write_png16(
    path: Path,
    rgb: np.ndarray,
    alpha: np.ndarray | None = None,
    *,
    dpi: tuple[float, float] | None = None,
    icc: bytes | None = None,
    exif: bytes | None = None,
    compress_level: int = 6,
) -> None:
    """Write an RGB/RGBA 16-bit PNG.  ``rgb`` is ``(H, W, 3)`` uint16."""

    array = np.asarray(rgb)
    if array.dtype != np.uint16 or array.ndim != 3 or array.shape[2] != 3:
        raise ImageSaveError("16-bit PNG ожидает массив (H, W, 3) uint16")
    height, width = array.shape[:2]
    if alpha is not None:
        alpha_array = np.asarray(alpha)
        if alpha_array.shape != (height, width):
            raise ImageSaveError("Альфа-канал не совпадает по размеру с RGB")
    try:
        with open(path, "wb") as handle:
            handle.write(_PNG_SIGNATURE)
            color_type = 6 if alpha is not None else 2
            handle.write(
                _png_chunk(
                    b"IHDR",
                    struct.pack(">IIBBBBB", width, height, 16, color_type, 0, 0, 0),
                )
            )
            if icc:
                handle.write(
                    _png_chunk(b"iCCP", b"sRGB\x00\x00" + zlib.compress(icc, 6))
                )
            if dpi:
                ppm_x = max(1, int(round(float(dpi[0]) / 0.0254)))
                ppm_y = max(1, int(round(float(dpi[1]) / 0.0254)))
                handle.write(_png_chunk(b"pHYs", struct.pack(">IIB", ppm_x, ppm_y, 1)))
            if exif:
                handle.write(_png_chunk(b"eXIf", exif))
            compressor = zlib.compressobj(compress_level)
            buffer = bytearray()
            for row in range(height):
                if alpha is None:
                    line = array[row].astype(">u2", copy=False).tobytes()
                else:
                    plane = np.empty((width, 4), dtype=">u2")
                    plane[:, :3] = array[row]
                    plane[:, 3] = alpha_array[row]
                    line = plane.tobytes()
                buffer.extend(compressor.compress(b"\x00" + line))
                if len(buffer) >= 1 << 20:
                    handle.write(_png_chunk(b"IDAT", bytes(buffer)))
                    buffer.clear()
            buffer.extend(compressor.flush())
            if buffer:
                handle.write(_png_chunk(b"IDAT", bytes(buffer)))
            handle.write(_png_chunk(b"IEND", b""))
    except OSError as exc:
        raise ImageSaveError(f"Не удалось записать 16-bit PNG: {exc}") from exc


def write_tiff16(
    path: Path,
    rgb: np.ndarray,
    *,
    dpi: tuple[float, float] | None = None,
    icc: bytes | None = None,
) -> None:
    """Write an uncompressed 16-bit RGB TIFF (little-endian)."""

    array = np.asarray(rgb)
    if array.dtype != np.uint16 or array.ndim != 3 or array.shape[2] != 3:
        raise ImageSaveError("16-bit TIFF ожидает массив (H, W, 3) uint16")
    height, width = array.shape[:2]
    dpi_x, dpi_y = dpi if dpi else (72.0, 72.0)
    resolution_x = _rational(dpi_x)
    resolution_y = _rational(dpi_y)

    ifd_offset = 8
    entries: list[tuple[int, int, int, bytes]] = []

    def inline_short(tag: int, value: int) -> None:
        entries.append((tag, 3, 1, struct.pack("<H", value) + b"\x00\x00"))

    def inline_long(tag: int, value: int) -> None:
        entries.append((tag, 4, 1, struct.pack("<I", value)))

    entries.append((256, 4, 1, b""))  # width, filled below
    entries.append((257, 4, 1, b""))  # height
    bits_offset_placeholder = (258, 3, 3, b"")
    entries.append(bits_offset_placeholder)
    inline_short(259, 1)  # no compression
    inline_short(262, 2)  # RGB
    entries.append((273, 4, 1, b""))  # strip offset
    inline_short(277, 3)  # samples per pixel
    inline_long(278, height)  # rows per strip
    entries.append((279, 4, 1, struct.pack("<I", width * height * 6)))  # byte count
    x_res_placeholder = (282, 5, 1, b"")
    entries.append(x_res_placeholder)
    y_res_placeholder = (283, 5, 1, b"")
    entries.append(y_res_placeholder)
    inline_short(296, 2)  # inches
    icc_placeholder = None
    if icc:
        icc_placeholder = (34675, 7, len(icc), b"")
        entries.append(icc_placeholder)

    entries.sort(key=lambda item: item[0])
    ifd_size = 2 + len(entries) * 12 + 4
    extra_offset = ifd_offset + ifd_size
    extras = bytearray()
    offsets: dict[int, int] = {}

    def add_extra(payload: bytes) -> int:
        nonlocal extra_offset
        offset = extra_offset + len(extras)
        extras.extend(payload)
        if len(extras) % 2:
            extras.append(0)
        return offset

    offsets[258] = add_extra(struct.pack("<HHH", 16, 16, 16))
    offsets[282] = add_extra(resolution_x)
    offsets[283] = add_extra(resolution_y)
    if icc_placeholder is not None:
        offsets[34675] = add_extra(icc)
    pixels_offset = extra_offset + len(extras)
    if pixels_offset % 2:
        extras.append(0)
        pixels_offset += 1

    finalized: list[tuple[int, int, int, bytes]] = []
    for tag, kind, count, value in entries:
        if tag == 256:
            value = struct.pack("<I", width)
        elif tag == 257:
            value = struct.pack("<I", height)
        elif tag == 273:
            value = struct.pack("<I", pixels_offset)
        elif tag in offsets:
            value = struct.pack("<I", offsets[tag])
        finalized.append((tag, kind, count, value))

    try:
        with open(path, "wb") as handle:
            handle.write(b"II")
            handle.write(struct.pack("<HI", 42, ifd_offset))
            handle.write(struct.pack("<H", len(finalized)))
            for tag, kind, count, value in finalized:
                if len(value) > 4:
                    raise ImageSaveError("Внутренняя ошибка TIFF: значение не влезает в запись")
                handle.write(struct.pack("<HHI", tag, kind, count))
                handle.write(value.ljust(4, b"\x00"))
            handle.write(struct.pack("<I", 0))
            handle.write(extras)
            if handle.tell() != pixels_offset:
                raise ImageSaveError("Внутренняя ошибка TIFF: смещение пикселей")
            _write_pixels(handle, array)
    except OSError as exc:
        raise ImageSaveError(f"Не удалось записать 16-bit TIFF: {exc}") from exc


def _write_pixels(handle: BinaryIO, array: np.ndarray) -> None:
    height, width = array.shape[:2]
    row = np.empty((width, 3), dtype="<u2")
    for y in range(height):
        row[:] = array[y]
        handle.write(row.tobytes())


def _rational(value: float) -> bytes:
    value = max(1.0, float(value))
    numerator = int(round(value * 100))
    return struct.pack("<II", numerator, 100)
